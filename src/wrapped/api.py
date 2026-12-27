"""API: validate, dedupe, enqueue, report status.

POST /api/wrapped {"repo": "owner/name" | "https://github.com/owner/name", "year": 2026}
  200 {"status": "done", "repo", "year", "result"}       cached
  202 {"status": "queued" | "running", "repo", "year"}   poll GET
  400 bad input · 404 not a public repo · 413 too big · 429 rate limited · 503 queue full
GET /api/wrapped/{owner}/{name}?year=2026
  {"status": "queued" | "running" | "done" | "failed" | "unknown", "step"?, "error"?, "result"?}

Sharing (see media.py; the renderer does the rendering, nothing here starts a browser):
GET  /s/{owner}/{name}/{year}/{card}         Open Graph tags for crawlers, then the player at that card
POST /s/{owner}/{name}/{year}/{card}/warm    queue that card's link preview (202)
POST /s/{owner}/{name}/{year}/wrapped.mp4/warm  queue the video (202)
GET  /s/{owner}/{name}/{year}/wrapped.mp4    302 to the video once it exists, else 202 {"status"} and queue it
"""
from __future__ import annotations

import contextlib
import json
import logging
import re
import time

import httpx
import redis.asyncio as aredis
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import HTMLResponse, JSONResponse, RedirectResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from pydantic import BaseModel, Field

from . import settings as s
from . import media
from . import metrics as m
from . import queue as q

log = logging.getLogger("wrapped.api")

NAME = r"[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})"
REPO = r"[A-Za-z0-9._-]{1,100}"
REPO_RE = re.compile(rf"^(?:https?://)?(?:www\.)?(?:github\.com/)?({NAME})/({REPO}?)(?:\.git)?/?$")


def parse_repo(raw: str) -> str:
    m = REPO_RE.match(raw.strip())
    if not m or m.group(2) in {".", ".."}:
        raise HTTPException(400, "Paste a public GitHub repo, like github.com/owner/home-ops")
    return f"{m.group(1)}/{m.group(2)}".lower()


def check_year(year: int) -> int:
    if not s.MIN_YEAR <= year <= s.CURRENT_YEAR:
        raise HTTPException(400, f"Year must be between {s.MIN_YEAR} and {s.CURRENT_YEAR}")
    return year


class Submit(BaseModel):
    repo: str = Field(max_length=200)
    year: int = s.CURRENT_YEAR


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    app.state.db = aredis.Redis.from_url(s.REDIS_URL)
    await q.JOBS.ensure_group(app.state.db)
    headers = {"Accept": "application/vnd.github+json", "User-Agent": "homelab-wrapped"}
    if s.GITHUB_TOKEN:
        headers["Authorization"] = f"Bearer {s.GITHUB_TOKEN}"
    app.state.gh = httpx.AsyncClient(base_url="https://api.github.com", headers=headers, timeout=10,
                                     follow_redirects=True)  # renamed repos answer 301
    yield
    await app.state.gh.aclose()
    await app.state.db.aclose()


app = FastAPI(title="homelab-wrapped", lifespan=lifespan, docs_url=None, redoc_url=None)


def client_ip(req: Request) -> str:
    ip = req.headers.get(s.CLIENT_IP_HEADER, "") if s.CLIENT_IP_HEADER else ""
    ip = ip.split(",")[-1].strip()  # if it's a list, the last hop is the one our proxy added
    return ip or (req.client.host if req.client else "unknown")


async def current(db, repo: str, year: int) -> dict:
    raw = await db.get(s.result_key(repo, year))
    if raw:
        return {"status": "done", "repo": repo, "year": year, "result": json.loads(raw)}
    st = await db.get(s.status_key(repo, year))
    if st:
        return {"repo": repo, "year": year, **json.loads(st)}
    return {"status": "unknown", "repo": repo, "year": year}


async def github_meta(gh: httpx.AsyncClient, repo: str) -> dict:
    if s.SKIP_GITHUB_CHECK:
        return {"full_name": repo, "size": 0}
    try:
        r = await gh.get(f"/repos/{repo}", follow_redirects=True)
        if r.status_code == 401 and "Authorization" in gh.headers:
            # Revoked or rotated token: don't take the site down, fall back to anonymous (60/h)
            log.warning("GITHUB_TOKEN rejected (401), retrying without it")
            anon = gh.build_request("GET", f"/repos/{repo}")
            del anon.headers["Authorization"]
            r = await gh.send(anon, follow_redirects=True)
    except httpx.HTTPError:
        raise HTTPException(503, "Couldn't reach GitHub, try again in a minute")
    if r.status_code == 404:
        raise HTTPException(404, "That repo doesn't exist or isn't public")
    if r.status_code in (403, 429):
        raise HTTPException(503, "GitHub is rate limiting us, try again in a few minutes")
    if r.status_code != 200:
        raise HTTPException(502, "GitHub returned an error")
    meta = r.json()
    if meta.get("private") or meta.get("visibility", "public") != "public":
        raise HTTPException(404, "That repo doesn't exist or isn't public")
    return meta


@app.post("/api/wrapped")
async def submit(body: Submit, req: Request):
    try:
        resp = await _submit(body, req)
    except HTTPException as e:
        m.REQUESTS.labels(result=f"rejected_{e.status_code}").inc()
        raise
    status = resp["status"] if isinstance(resp, dict) else json.loads(resp.body)["status"]
    m.REQUESTS.labels(result="cache_hit" if status == "done" else "queued").inc()
    return resp


async def _submit(body: Submit, req: Request):
    db = req.app.state.db
    repo, year = parse_repo(body.repo), check_year(body.year)

    state = await current(db, repo, year)
    if state["status"] == "done":
        return state
    if state["status"] in ("queued", "running"):
        return JSONResponse(state, status_code=202)

    ip_key = f"wrapped:rl:{client_ip(req)}"
    n = await db.incr(ip_key)
    if n == 1:
        await db.expire(ip_key, 3600)
    if n > s.RATE_LIMIT_PER_HOUR:
        raise HTTPException(429, "Easy there. Try again in an hour")

    depth = await db.xlen(q.JOBS.stream)
    if depth >= s.MAX_QUEUE_DEPTH:
        raise HTTPException(503, "Lots of people are wrapping right now, try again soon")

    meta = await github_meta(req.app.state.gh, repo)
    canonical = meta["full_name"].lower()
    if canonical != repo:  # renamed/redirected repo: key everything by the real name
        repo = canonical
        state = await current(db, repo, year)
        if state["status"] in ("done", "queued", "running"):
            return JSONResponse(state, status_code=200 if state["status"] == "done" else 202)
    if meta.get("size", 0) > s.MAX_REPO_KB:
        raise HTTPException(413, "That repo is too big for us to wrap")

    if state["status"] == "failed":  # let people retry after a failure
        await db.delete(s.status_key(repo, year))
    # Claim the job atomically so two people pasting the same repo enqueue it once
    claimed = await db.set(s.status_key(repo, year), json.dumps({"status": "queued", "position": depth + 1}),
                           ex=s.JOB_TTL, nx=True)
    if claimed:
        await q.JOBS.add(db, q.job_fields(repo, year, enqueued_at=time.time()))
        await db.hincrby(m.stats_key(), "submitted", 1)
        await m.observe_async(db, "queue_depth", depth + 1)
        log.info("queued %s %s", repo, year)
    return JSONResponse(await current(db, repo, year), status_code=202)


@app.get("/api/wrapped/{owner}/{name}")
async def status(owner: str, name: str, req: Request, year: int = s.CURRENT_YEAR):
    repo, year = parse_repo(f"{owner}/{name}"), check_year(year)
    return await current(req.app.state.db, repo, year)


def base_url(req: Request) -> str:
    if s.PUBLIC_URL:
        return s.PUBLIC_URL
    proto = req.headers.get("x-forwarded-proto", req.url.scheme).split(",")[0].strip()
    host = req.headers.get("x-forwarded-host", req.headers.get("host", "")).split(",")[0].strip()
    return f"{proto}://{host}"


def share_target(owner: str, name: str, year: int, card: int = 0) -> tuple[str, int, int]:
    if not 0 <= card < media.MAX_CARDS:
        raise HTTPException(404, "No such card")
    return parse_repo(f"{owner}/{name}"), check_year(year), card


async def cached_report(db, repo: str, year: int) -> dict | None:
    raw = await db.get(s.result_key(repo, year))
    return json.loads(raw) if raw else None


async def queue_render(req: Request, kind: str, repo: str, year: int, card: int = 0) -> str:
    """ready | rendering | limited | off. Rate limited per client IP, but only for new renders."""
    db = req.app.state.db
    if not media.enabled():
        return "off"
    state = await media.state(db, repo, year, media.name_for(kind, card))
    if state != "missing":
        return state
    if await cached_report(db, repo, year) is None:
        raise HTTPException(404, "That Wrapped isn't cached any more")
    key = f"wrapped:rl:render:{client_ip(req)}"
    cost = 5 if kind == "video" else 1
    n = await db.incrby(key, cost)
    if n == cost:
        await db.expire(key, 3600)
    if n > s.RENDER_RATE_PER_HOUR:
        return "limited"
    await media.request(db, kind, repo, year, card)
    return "rendering"


@app.get("/s/{owner}/{name}/{year}/{card:int}", response_class=HTMLResponse)
async def share(owner: str, name: str, year: int, card: int, req: Request):
    repo, year, card = share_target(owner, name, year, card)
    db = req.app.state.db
    report = await cached_report(db, repo, year)
    image = None
    if report is not None:
        if media.enabled() and await media.state(db, repo, year, media.og_name(card)) == "ready":
            image = media.public_url(repo, year, media.og_name(card))
        else:
            image = f"{base_url(req)}/assets/og.png"  # generic until this card's preview is rendered
            if media.enabled():  # a crawler is asking: have the real one ready for the next
                await media.request(db, "og", repo, year, card)
    # Unknown or expired: still send people on, the player builds it fresh.
    return HTMLResponse(media.share_page(base_url(req), repo, year, card, report, image),
                        headers={"Cache-Control": "public, max-age=300"})


@app.post("/s/{owner}/{name}/{year}/{card:int}/warm", status_code=202)
async def warm_card(owner: str, name: str, year: int, card: int, req: Request):
    repo, year, card = share_target(owner, name, year, card)
    return {"status": await queue_render(req, "og", repo, year, card)}


@app.post("/s/{owner}/{name}/{year}/wrapped.mp4/warm", status_code=202)
async def warm_video(owner: str, name: str, year: int, req: Request):
    """The player calls this a few cards in, so the video is usually ready by the summary card."""
    repo, year, _ = share_target(owner, name, year)
    return {"status": await queue_render(req, "video", repo, year)}


@app.get("/s/{owner}/{name}/{year}/wrapped.mp4")
async def video(owner: str, name: str, year: int, req: Request):
    repo, year, _ = share_target(owner, name, year)
    state = await queue_render(req, "video", repo, year)
    if state == "ready":
        return RedirectResponse(media.public_url(repo, year, media.VIDEO), status_code=302)
    if state == "off":
        raise HTTPException(404, "Videos are off")
    if state == "limited":
        raise HTTPException(429, "Easy there. Try again in an hour")
    return JSONResponse({"status": state}, status_code=202)


@app.get("/metrics", include_in_schema=False)
async def metrics(req: Request):
    """Prometheus scrape target. Not routed publicly: the gateway only forwards /api/."""
    try:
        await m.refresh_async(req.app.state.db, q.JOBS.stream, q.JOBS.group, q.DEAD)
        m.RENDER_QUEUE.set(await req.app.state.db.xlen(media.RENDERS.stream))
    except Exception as e:  # still serve process metrics if Dragonfly is down
        log.warning("metrics refresh failed: %s", e)
    return Response(generate_latest(), media_type=CONTENT_TYPE_LATEST)


@app.get("/healthz")
async def healthz(req: Request):
    await req.app.state.db.ping()
    return {"ok": True}


def main() -> None:
    import uvicorn
    logging.basicConfig(level="INFO")
    uvicorn.run(app, host="0.0.0.0", port=8000, proxy_headers=True, forwarded_allow_ips="*")


if __name__ == "__main__":
    main()
