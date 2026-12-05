"""Renderer: share pages with link previews, per-card PNGs, and the full video.

GET  /s/{owner}/{name}/{year}/{card}            HTML with Open Graph tags, then sends people to the player at that card
POST /s/{owner}/{name}/{year}/{card}/warm       start rendering that card in the background (202)
GET  /s/{owner}/{name}/{year}/{card}/og.png     1200x630 link preview image
GET  /s/{owner}/{name}/{year}/{card}/image.png  1080x1920 story-sized PNG of the card
GET  /s/{owner}/{name}/{year}/wrapped.mp4       the whole story as a 1080x1920 video (renders on first request)

It drives the real web player in headless Chromium (?render=png|video), so the output matches what
people see. The API is never called: the browser's /api/wrapped requests are answered from the cached
result in Redis. Only Wrappeds that already exist are rendered, nothing here enqueues work.

Everything rendered lands in DATA_DIR/{owner}/{name}/{year}/ and is kept for the life of the volume,
including result.json, so a shared link still works after the Redis result has expired.
"""
from __future__ import annotations

import asyncio
import base64
import contextlib
import html
import json
import logging
import re
import shutil
import tempfile
import time
from pathlib import Path
from urllib.parse import quote, urlencode

import redis.asyncio as aredis
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response

from . import settings as s
from .api import check_year, client_ip, parse_repo

log = logging.getLogger("wrapped.renderer")

VIEWPORT = {"width": 540, "height": 960}  # 9:16 so the player takes its phone layout; 2x for PNGs
OG_SIZE = {"width": 1200, "height": 630}
MAX_CARDS = 30
CARD_SECONDS = 5  # keep in step with CARD_DURATION in web/app.js
CDN = "https://cdnjs.cloudflare.com/"  # GSAP, only needed for the animated video
FALLBACK_BG = "#17092b"

background: set[asyncio.Task] = set()


class Renderer:
    def __init__(self):
        self.pw = None
        self.browser = None
        self.slots = asyncio.Semaphore(s.RENDER_CONCURRENCY)
        self.video_lock = asyncio.Lock()  # videos take ~1 min of most of the CPU: one at a time
        self.inflight: dict[Path, asyncio.Task] = {}

    async def start(self) -> None:
        from playwright.async_api import async_playwright
        self.pw = await async_playwright().start()
        self.browser = await self.pw.chromium.launch(executable_path=s.CHROMIUM_PATH or None,
                                                     args=["--no-sandbox", "--disable-dev-shm-usage"])

    async def stop(self) -> None:
        if self.browser:
            await self.browser.close()
        if self.pw:
            await self.pw.stop()

    async def once(self, target: Path, make):
        """One render per output file at a time; everyone asking for it meanwhile waits for the same one."""
        task = self.inflight.get(target)
        if task is None:
            task = asyncio.create_task(make())
            self.inflight[target] = task
            task.add_done_callback(lambda _: self.inflight.pop(target, None))
        return await asyncio.shield(task)

    def player_url(self, repo: str, year: int, mode: str, card: int | None = None) -> str:
        query = {"render": mode, "repo": repo, "year": year}
        if card is not None:
            query["card"] = card
        return f"{s.WEB_URL}/?{urlencode(query)}"

    async def context(self, report: dict | None, repo: str, year: int, **options):
        """A browser context that can only reach the player, answers its API calls from `report`,
        and (optionally) fetches GSAP."""
        allow_cdn = options.pop("allow_cdn", False)
        # The player's CSP (no inline styles, no eval) is for visitors. Here it would block the
        # link-preview page's inline <style> (set_content keeps the player's CSP) and Playwright's
        # wait_for_function, which evaluates strings. The route handler below is the real fence.
        ctx = await self.browser.new_context(bypass_csp=True, **options)

        async def handle(route):
            url = route.request.url
            if url == s.WEB_URL or url.startswith(s.WEB_URL + "/"):
                if report is not None and url[len(s.WEB_URL):].startswith("/api/wrapped"):
                    await route.fulfill(json={"status": "done", "repo": repo, "year": year, "result": report})
                else:
                    await route.continue_()
            elif allow_cdn and url.startswith(CDN):
                await route.continue_()
            elif url.startswith("data:"):
                await route.continue_()
            else:
                await route.abort()

        await ctx.route("**/*", handle)
        return ctx

    async def card_pngs(self, repo: str, year: int, card: int, report: dict) -> tuple[bytes, bytes]:
        """(story PNG, link-preview PNG) for one card."""
        async with self.slots:
            ctx = await self.context(report, repo, year, viewport=VIEWPORT, device_scale_factor=2,
                                     reduced_motion="reduce")  # reduced motion: the card appears settled
            try:
                page = await ctx.new_page()
                await page.goto(self.player_url(repo, year, "png", card), wait_until="load")
                await page.wait_for_function("window.__wrapped?.ready === true", timeout=s.RENDER_TIMEOUT * 1000)
                if card >= await page.evaluate("window.__wrapped.count"):
                    raise IndexError(card)
                await page.evaluate("document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 400)))")
                bg = await page.evaluate(
                    "getComputedStyle(document.getElementById('player')).getPropertyValue('--bg').trim()")
                story = await page.locator("#player").screenshot(type="png")
            finally:
                await ctx.close()
            return story, await self.preview(repo, year, story, bg if re.fullmatch(r"#[0-9a-fA-F]{3,8}", bg or "") else FALLBACK_BG)

    async def preview(self, repo: str, year: int, story: bytes, bg: str) -> bytes:
        """The story PNG next to a title, on the card's own colour: link previews are landscape."""
        art = base64.b64encode(story).decode()
        font = lambda family, weight, file: (  # noqa: E731
            f'@font-face {{ font-family: "{family}"; font-weight: {weight}; src: url("{s.WEB_URL}/assets/fonts/{file}"); }}')
        page_html = f"""<!doctype html><meta charset="utf-8"><style>
          {font("Inter Display", 900, "InterDisplay-Black.otf")}
          {font("JetBrains Mono", 700, "JetBrainsMono-Bold.ttf")}
          body {{ margin: 0; width: 1200px; height: 630px; box-sizing: border-box; overflow: hidden;
                 display: flex; align-items: center; gap: 72px; padding: 0 88px;
                 background: {bg}; color: #fffafc; font-family: "Inter Display", system-ui, sans-serif; }}
          img {{ height: 510px; border-radius: 26px; box-shadow: 0 18px 60px #0008; }}
          p {{ margin: 0; }}
          .eyebrow {{ font: 700 28px "JetBrains Mono", monospace; color: #d4ff3a; letter-spacing: .04em; }}
          h1 {{ margin: 18px 0 30px; font: 900 96px/.92 "Inter Display", system-ui, sans-serif; letter-spacing: -.045em; }}
          .repo {{ font: 700 34px "JetBrains Mono", monospace; overflow-wrap: anywhere; }}
          .tag {{ margin-top: 40px; font: 700 28px "JetBrains Mono", monospace; color: #d4ff3a; }}
        </style>
        <img src="data:image/png;base64,{art}" alt="">
        <div><p class="eyebrow">HOMELAB WRAPPED</p><h1>{html.escape(str(year))}</h1>
        <p class="repo">{html.escape(repo)}</p><p class="tag">Make yours · tag @mirceanton</p></div>"""
        ctx = await self.context(None, repo, year, viewport=OG_SIZE)
        try:
            page = await ctx.new_page()
            await page.goto(f"{s.WEB_URL}/", wait_until="domcontentloaded")  # same origin as the fonts
            await page.set_content(page_html, wait_until="load")
            await page.evaluate("""Promise.all([
              document.fonts.load('900 96px "Inter Display"'), document.fonts.load('700 28px "JetBrains Mono"'),
            ]).then(() => document.fonts.ready)""")
            return await page.screenshot(type="png")
        finally:
            await ctx.close()

    async def video(self, repo: str, year: int, report: dict, out: Path) -> None:
        """Records the player playing itself, then re-encodes it as H.264 that phones and socials accept."""
        async with self.video_lock, self.slots:
            tmp = Path(tempfile.mkdtemp(prefix="video-", dir=out.parent))
            try:
                ctx = await self.context(report, repo, year, viewport=VIEWPORT, record_video_dir=str(tmp),
                                         record_video_size=VIEWPORT, allow_cdn=True)
                try:
                    page = await ctx.new_page()
                    opened = time.monotonic()
                    await page.goto(self.player_url(repo, year, "video"), wait_until="load")
                    await page.wait_for_function("window.__wrapped?.ready === true", timeout=s.RENDER_TIMEOUT * 1000)
                    await page.evaluate("document.fonts.ready")
                    started = time.monotonic() - opened
                    count = await page.evaluate("window.__wrapped.count")
                    await page.wait_for_function("window.__wrapped.index === window.__wrapped.count - 1",
                                                 timeout=(count * CARD_SECONDS + 30) * 1000)
                    await asyncio.sleep(3)  # let the last card land and hold
                finally:
                    await ctx.close()  # finishes the recording
                raw = next(tmp.glob("*.webm"))
                ffmpeg = await asyncio.create_subprocess_exec(
                    "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-ss", f"{max(started - .3, 0):.2f}", "-i", str(raw),
                    "-vf", "fps=30,scale=1080:1920:flags=lanczos", "-c:v", "libx264", "-preset", "veryfast",
                    "-crf", "22", "-pix_fmt", "yuv420p", "-movflags", "+faststart", "-an", str(tmp / "out.mp4"),
                    stderr=asyncio.subprocess.PIPE)
                _, err = await ffmpeg.communicate()
                if ffmpeg.returncode:
                    raise RuntimeError(f"ffmpeg failed: {err.decode(errors='replace')[:300]}")
                (tmp / "out.mp4").replace(out)
            finally:
                shutil.rmtree(tmp, ignore_errors=True)


renderer = Renderer()


@contextlib.asynccontextmanager
async def lifespan(app: FastAPI):
    Path(s.DATA_DIR).mkdir(parents=True, exist_ok=True)
    app.state.db = aredis.Redis.from_url(s.REDIS_URL)
    await renderer.start()
    yield
    await renderer.stop()
    await app.state.db.aclose()


app = FastAPI(title="homelab-wrapped-renderer", lifespan=lifespan, docs_url=None, redoc_url=None)


def folder(repo: str, year: int) -> Path:
    root = Path(s.DATA_DIR).resolve()
    path = (root / repo / str(year)).resolve()
    if root not in path.parents:  # parse_repo already restricts the characters; belt and braces
        raise HTTPException(400, "Bad repo")
    return path


def target(owner: str, name: str, year: int) -> tuple[str, int, Path]:
    repo, year = parse_repo(f"{owner}/{name}"), check_year(year)
    return repo, year, folder(repo, year)


def check_card(card: int) -> int:
    if not 0 <= card < MAX_CARDS:
        raise HTTPException(404, "No such card")
    return card


async def load_report(db, repo: str, year: int, where: Path) -> dict | None:
    """The Wrapped: from Redis, else from the copy kept next to the PNGs (put back into Redis for the player)."""
    raw = await db.get(s.result_key(repo, year))
    if raw:
        return json.loads(raw)
    kept = where / "result.json"
    if kept.exists():
        raw = kept.read_text()
        await db.set(s.result_key(repo, year), raw, ex=s.RESULT_TTL, nx=True)
        return json.loads(raw)
    return None


async def settled_report(db, repo: str, year: int, where: Path) -> dict:
    """Like load_report, but wait for the persona art so it isn't frozen into a PNG as the placeholder."""
    deadline = time.monotonic() + 90
    while True:
        report = await load_report(db, repo, year, where)
        if report is None:
            raise HTTPException(404, "That Wrapped isn't cached any more")
        if report.get("art_status") != "pending":
            return report
        if time.monotonic() > deadline:
            raise HTTPException(503, "Still pressing the vinyl, try again in a minute")
        await asyncio.sleep(3)


async def allow_render(req: Request, cost: int = 1) -> None:
    db = req.app.state.db
    key = f"wrapped:rl:render:{client_ip(req)}"
    n = await db.incrby(key, cost)
    if n == cost:
        await db.expire(key, 3600)
    if n > s.RENDER_RATE_PER_HOUR:
        raise HTTPException(429, "Easy there. Try again in an hour")


def keep(path: Path, data: bytes) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    partial = path.with_name(path.name + ".part")
    partial.write_bytes(data)
    partial.replace(path)  # never leave half a file where a crawler might read it


async def ensure_card(req: Request, repo: str, year: int, card: int, where: Path) -> None:
    """Make sure card-N.png and og-N.png exist on the volume."""
    story, og = where / f"card-{card}.png", where / f"og-{card}.png"
    if story.exists() and og.exists():
        return
    await allow_render(req)

    async def make():
        report = await settled_report(req.app.state.db, repo, year, where)
        try:
            png, preview = await asyncio.wait_for(renderer.card_pngs(repo, year, card, report),
                                                  s.RENDER_TIMEOUT * 2)
        except IndexError:
            raise HTTPException(404, "No such card")
        except Exception:
            log.exception("render failed for %s %s card %d", repo, year, card)
            raise HTTPException(502, "Couldn't render that card")
        keep(story, png)
        keep(og, preview)
        if not (where / "result.json").exists():
            keep(where / "result.json", json.dumps(report).encode())
        log.info("rendered %s %s card %d", repo, year, card)

    await renderer.once(story, make)


def base_url(req: Request) -> str:
    if s.PUBLIC_URL:
        return s.PUBLIC_URL
    proto = req.headers.get("x-forwarded-proto", req.url.scheme).split(",")[0].strip()
    host = req.headers.get("x-forwarded-host", req.headers.get("host", "")).split(",")[0].strip()
    return f"{proto}://{host}"


def describe(report: dict | None) -> str:
    totals = (report or {}).get("totals") or {}
    commits, bots = totals.get("commits"), totals.get("bot_share")
    line = ""
    if isinstance(commits, int) and commits > 0:
        line = f"{commits:,} commits"
        if isinstance(bots, (int, float)) and 0 <= bots <= 100:
            line += f", {bots:g}% from bots"
        line += ". "
    return f"{line}Make your own Homelab Wrapped and tag @mirceanton."


def share_page(base: str, repo: str, year: int, card: int, report: dict | None) -> str:
    me = f"{base}/s/{quote(repo)}/{year}/{card}"
    player = f"/?{urlencode({'repo': repo, 'year': year, 'card': card})}"
    title = f"{repo} · {year} Homelab Wrapped"
    tags = {
        "og:type": "website", "og:site_name": "Homelab Wrapped", "og:title": title,
        "og:description": describe(report), "og:url": me, "twitter:card": "summary_large_image",
        "twitter:title": title, "twitter:description": describe(report),
    }
    if report is not None:
        image = f"{me}/og.png"
        tags |= {"og:image": image, "og:image:type": "image/png", "og:image:width": str(OG_SIZE["width"]),
                 "og:image:height": str(OG_SIZE["height"]), "og:image:alt": f"{repo}, {year} Homelab Wrapped",
                 "twitter:image": image}
    meta = "\n".join(
        f'<meta {"name" if k.startswith("twitter:") else "property"}="{k}" content="{html.escape(v, quote=True)}">'
        for k, v in tags.items())
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{html.escape(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{html.escape(describe(report), quote=True)}">
{meta}
<meta http-equiv="refresh" content="0;url={html.escape(player, quote=True)}">
</head><body><p><a href="{html.escape(player, quote=True)}">Open {html.escape(title)}</a></p></body></html>"""


@app.get("/s/{owner}/{name}/{year}/{card:int}")
async def page(owner: str, name: str, year: int, card: int, req: Request):
    repo, year, where = target(owner, name, year)
    check_card(card)
    report = await load_report(req.app.state.db, repo, year, where)
    # Unknown or expired: still send them on, the player will build it fresh.
    return HTMLResponse(share_page(base_url(req), repo, year, card, report),
                        headers={"Cache-Control": "public, max-age=300"})


@app.post("/s/{owner}/{name}/{year}/{card:int}/warm", status_code=202)
async def warm(owner: str, name: str, year: int, card: int, req: Request):
    repo, year, where = target(owner, name, year)
    check_card(card)
    if await load_report(req.app.state.db, repo, year, where) is None:
        raise HTTPException(404, "That Wrapped isn't cached any more")

    async def go():
        try:
            await ensure_card(req, repo, year, card, where)
        except HTTPException as e:
            log.info("warm %s %s card %d: %s", repo, year, card, e.detail)
        except Exception:
            log.exception("warm failed")

    task = asyncio.create_task(go())
    background.add(task)
    task.add_done_callback(background.discard)
    return {"status": "rendering"}


async def card_file(owner: str, name: str, year: int, card: int, req: Request, kind: str) -> Response:
    repo, year, where = target(owner, name, year)
    check_card(card)
    await ensure_card(req, repo, year, card, where)
    return FileResponse(where / f"{kind}-{card}.png", media_type="image/png",
                        headers={"Cache-Control": "public, max-age=86400"})


@app.get("/s/{owner}/{name}/{year}/{card:int}/og.png")
async def og_image(owner: str, name: str, year: int, card: int, req: Request):
    return await card_file(owner, name, year, card, req, "og")


@app.get("/s/{owner}/{name}/{year}/{card:int}/image.png")
async def story_image(owner: str, name: str, year: int, card: int, req: Request):
    return await card_file(owner, name, year, card, req, "card")


def video_job(req: Request, repo: str, year: int, where: Path, out: Path):
    async def make():
        report = await settled_report(req.app.state.db, repo, year, where)
        where.mkdir(parents=True, exist_ok=True)
        try:
            await asyncio.wait_for(renderer.video(repo, year, report, out),
                                   s.RENDER_TIMEOUT + MAX_CARDS * CARD_SECONDS)
        except Exception:
            log.exception("video failed for %s %s", repo, year)
            raise HTTPException(502, "Couldn't render the video")
        if not (where / "result.json").exists():
            keep(where / "result.json", json.dumps(report).encode())
        log.info("rendered video %s %s", repo, year)
    return make


@app.post("/s/{owner}/{name}/{year}/wrapped.mp4/warm", status_code=202)
async def warm_video(owner: str, name: str, year: int, req: Request):
    """The player calls this a few cards in, so the video is usually ready by the summary card.
    Best effort: if another video is rendering it skips, and the download renders on demand."""
    repo, year, where = target(owner, name, year)
    out = where / "wrapped.mp4"
    if out.exists():
        return {"status": "ready"}
    if out in renderer.inflight:
        return {"status": "rendering"}
    if renderer.video_lock.locked():
        return {"status": "busy"}
    if await load_report(req.app.state.db, repo, year, where) is None:
        raise HTTPException(404, "That Wrapped isn't cached any more")
    try:
        await allow_render(req, cost=5)
    except HTTPException:
        return {"status": "limited"}

    async def go():
        try:
            await renderer.once(out, video_job(req, repo, year, where, out))
        except HTTPException as e:
            log.info("warm video %s %s: %s", repo, year, e.detail)
        except Exception:
            log.exception("warm video failed")

    task = asyncio.create_task(go())
    background.add(task)
    task.add_done_callback(background.discard)
    return {"status": "rendering"}


@app.get("/s/{owner}/{name}/{year}/wrapped.mp4")
async def video(owner: str, name: str, year: int, req: Request):
    repo, year, where = target(owner, name, year)
    out = where / "wrapped.mp4"
    if not out.exists():
        if out not in renderer.inflight:  # joining a render already running costs nothing
            await allow_render(req, cost=5)
        await renderer.once(out, video_job(req, repo, year, where, out))
    return FileResponse(out, media_type="video/mp4", filename=f"{repo.replace('/', '-')}-{year}-wrapped.mp4",
                        headers={"Cache-Control": "public, max-age=86400"})


@app.get("/healthz")
async def healthz(req: Request):
    await req.app.state.db.ping()
    return JSONResponse({"ok": True})


def main() -> None:
    import uvicorn
    logging.basicConfig(level="INFO")
    uvicorn.run(app, host="0.0.0.0", port=8001, proxy_headers=True, forwarded_allow_ips="*")


if __name__ == "__main__":
    main()
