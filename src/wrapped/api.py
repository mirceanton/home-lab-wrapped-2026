"""API: validate, dedupe, enqueue, report status.

POST /api/wrapped {"repo": "owner/name" | "https://github.com/owner/name", "year": 2026}
  200 {"status": "done", "repo", "year", "result"}       cached
  202 {"status": "queued" | "running", "repo", "year"}   poll GET
  400 bad input · 404 not a public repo · 413 too big · 429 rate limited · 503 queue full
GET /api/wrapped/{owner}/{name}?year=2026
  {"status": "queued" | "running" | "done" | "failed" | "unknown", "step"?, "error"?, "result"?}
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
from fastapi.responses import JSONResponse, Response
from prometheus_client import CONTENT_TYPE_LATEST, generate_latest
from pydantic import BaseModel, Field

from . import settings as s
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
    await q.ensure_group_async(app.state.db)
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

    depth = await db.xlen(q.STREAM)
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
        await q.enqueue_async(db, q.job_fields(repo, year, enqueued_at=time.time()))
        await db.hincrby(m.stats_key(), "submitted", 1)
        await m.observe_async(db, "queue_depth", depth + 1)
        log.info("queued %s %s", repo, year)
    return JSONResponse(await current(db, repo, year), status_code=202)


@app.get("/api/wrapped/{owner}/{name}")
async def status(owner: str, name: str, req: Request, year: int = s.CURRENT_YEAR):
    repo, year = parse_repo(f"{owner}/{name}"), check_year(year)
    return await current(req.app.state.db, repo, year)


@app.get("/metrics", include_in_schema=False)
async def metrics(req: Request):
    """Prometheus scrape target. Not routed publicly: the gateway only forwards /api/."""
    try:
        await m.refresh_async(req.app.state.db, q.STREAM, q.GROUP, q.DEAD)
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
