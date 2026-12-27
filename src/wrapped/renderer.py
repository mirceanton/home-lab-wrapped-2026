"""Renderer: takes render jobs from the wrapped:renders stream, renders, uploads to the media bucket.

Jobs come from the api (see media.py): a link preview for one card (og) or the whole story as a
video. It drives the real web player in headless Chromium (?render=png|video), so the output
matches what people see (the video frame by frame on a virtual clock, see clock.js), and answers the player's /api/wrapped calls from the cached result.
Output goes to an S3-compatible bucket (Cloudflare R2) that serves it publicly; nothing is kept
on the pod, so it scales from 0 like the workers (KEDA on the stream's lag). One job at a time.
"""
from __future__ import annotations

import asyncio
import base64
import html
import logging
import os
import shutil
import signal
import tempfile
import time
from pathlib import Path
from urllib.parse import urlencode

import redis.asyncio as aredis
from prometheus_client import start_http_server

from . import media
from . import metrics as m
from . import queue as q
from . import settings as s
from .record import Record

log = logging.getLogger("wrapped.renderer")

VIEWPORT = {"width": 540, "height": 960}  # 9:16 so the player takes its phone layout; 2x for PNGs
OG_SIZE = media.OG_SIZE
CARD_SECONDS = 5  # keep in step with CARD_DURATION in web/app.js
CDN = "https://cdnjs.cloudflare.com/"  # GSAP: the motion, and the last frame of a persona scene
FPS = 30
END_HOLD = 3  # seconds the last card holds before the video ends
VIDEO_SIZE = (1080, 1920)
CLOCK_JS = (Path(__file__).parent / "clock.js").read_text()


class Skip(Exception):
    """Nothing to render (Wrapped expired, no such card): drop the job."""


class Renderer:
    def __init__(self):
        self.pw = None
        self.browser = None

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

    def player_url(self, repo: str, year: int, mode: str, card: int | None = None) -> str:
        query = {"render": mode, "repo": repo, "year": year}
        if card is not None:
            query["card"] = card
        return f"{s.WEB_URL}/?{urlencode(query)}"

    async def context(self, report: dict | None, repo: str, year: int, **options):
        """A browser context that can only reach the player and GSAP, and answers the player's API
        calls from `report`."""
        # The player's CSP (no inline styles, no eval) is for visitors. Here it would block
        # Playwright's wait_for_function, which evaluates strings. The route handler below is the real fence.
        ctx = await self.browser.new_context(bypass_csp=True, **options)

        async def handle(route):
            url = route.request.url
            if url == s.WEB_URL or url.startswith(s.WEB_URL + "/"):
                if report is not None and url[len(s.WEB_URL):].startswith("/api/wrapped"):
                    await route.fulfill(json={"status": "done", "repo": repo, "year": year, "result": report})
                else:
                    await route.continue_()
            elif url.startswith(CDN):
                await self.cdn(route)
            elif url.startswith("data:"):
                await route.continue_()
            else:
                await route.abort()

        await ctx.route("**/*", handle)
        ctx.on("requestfailed", lambda request: request.url.startswith(CDN) and log.warning(
            "rendering without GSAP: %s", request.failure))
        return ctx

    async def cdn(self, route) -> None:
        await route.continue_()

    async def og(self, repo: str, year: int, card: int, report: dict) -> bytes:
        """The 1200x630 link preview for one card: the card as people see it, next to a title."""
        ctx = await self.context(report, repo, year, viewport=VIEWPORT, device_scale_factor=2,
                                 reduced_motion="reduce")  # reduced motion: the card appears settled
        try:
            page = await ctx.new_page()
            await page.goto(self.player_url(repo, year, "png", card), wait_until="domcontentloaded")
            await page.wait_for_function("window.__wrapped?.ready === true", timeout=s.RENDER_TIMEOUT * 1000)
            if card >= await page.evaluate("window.__wrapped.count"):
                raise IndexError(card)
            await page.evaluate("document.fonts.ready.then(() => new Promise((r) => setTimeout(r, 400)))")
            colors = await page.evaluate("""() => {
              const style = getComputedStyle(document.getElementById("player"));
              return { background: style.background, color: style.color, "--accent": style.getPropertyValue("--accent") };
            }""")
            story = await page.locator("#player").screenshot(type="png")
        finally:
            await ctx.close()
        return await self.preview(repo, year, story, colors)

    async def preview(self, repo: str, year: int, story: bytes, colors: dict[str, str]) -> bytes:
        """The story PNG next to a title, in the card's own colours: link previews are landscape."""
        art = base64.b64encode(story).decode()
        font = lambda family, weight, file: (  # noqa: E731
            f'@font-face {{ font-family: "{family}"; font-weight: {weight}; src: url("{s.WEB_URL}/assets/fonts/{file}"); }}')
        page_html = f"""<!doctype html><meta charset="utf-8"><style>
          {font("Inter Display", 900, "InterDisplay-Black.otf")}
          {font("JetBrains Mono", 700, "JetBrainsMono-Bold.ttf")}
          body {{ margin: 0; width: 1200px; height: 630px; box-sizing: border-box; overflow: hidden;
                 display: flex; align-items: center; gap: 72px; padding: 0 88px;
                 background: #17092b; color: #fffafc; --accent: #d4ff3a; font-family: "Inter Display", system-ui, sans-serif; }}
          img {{ height: 510px; border-radius: 26px; box-shadow: 0 18px 60px #0008; }}
          p {{ margin: 0; }}
          .eyebrow {{ font: 700 28px "JetBrains Mono", monospace; color: var(--accent); letter-spacing: .04em; }}
          h1 {{ margin: 18px 0 30px; font: 900 96px/.92 "Inter Display", system-ui, sans-serif; letter-spacing: -.045em; }}
          .repo {{ font: 700 34px "JetBrains Mono", monospace; overflow-wrap: anywhere; }}
          .tag {{ margin-top: 40px; font: 700 28px "JetBrains Mono", monospace; color: var(--accent); }}
        </style>
        <img src="data:image/png;base64,{art}" alt="">
        <div><p class="eyebrow">HOMELAB WRAPPED</p><h1>{html.escape(str(year))}</h1>
        <p class="repo">{html.escape(repo)}</p><p class="tag">Make yours · tag @mirceanton</p></div>"""
        ctx = await self.context(None, repo, year, viewport=OG_SIZE)
        try:
            page = await ctx.new_page()
            url = f"{s.WEB_URL}/preview"  # not a real page: ours, on the same origin as the fonts
            await page.route(url, lambda route: route.fulfill(body=page_html, content_type="text/html"))
            await page.goto(url, wait_until="load")
            # Set as style properties, not pasted into the page: a value can't be anything but its own colour.
            await page.evaluate("""(colors) => {
              for (const [name, value] of Object.entries(colors)) document.body.style.setProperty(name, value);
            }""", colors)
            await page.evaluate("""Promise.all([
              document.fonts.load('900 96px "Inter Display"'), document.fonts.load('700 28px "JetBrains Mono"'),
            ]).then(() => document.fonts.ready)""")
            return await page.screenshot(type="png")
        finally:
            await ctx.close()

    async def video(self, repo: str, year: int, report: dict, out: Path) -> None:
        """Steps the player through the story frame by frame on a virtual clock (clock.js) and pipes
        the frames into ffmpeg. Nothing waits on real time, so it takes as long as the CPU needs:
        every frame is exact, and more pages (RENDER_VIDEO_WORKERS) render chunks in parallel."""
        tmp = Path(tempfile.mkdtemp(prefix="video-", dir=out.parent))
        try:
            workers = max(1, s.RENDER_VIDEO_WORKERS)
            pages = [await self.video_page(repo, year, report)]
            try:
                count = await pages[0][1].evaluate("window.__wrapped.count")
                total = round(((count - 1) * CARD_SECONDS + END_HOLD) * FPS)
                bounds = [round(total * i / workers) for i in range(workers + 1)]
                chunks = [(bounds[i], bounds[i + 1], tmp / f"part-{i}.mp4") for i in range(workers)]
                for _ in chunks[1:]:
                    pages.append(await self.video_page(repo, year, report))
                await asyncio.gather(*(self.frames(page, cdp, a, b, path)
                                       for (_, page, cdp), (a, b, path) in zip(pages, chunks)))
            finally:
                for ctx, *_ in pages:
                    await ctx.close()
            m.RENDER_FRAMES.inc(total)
            if workers == 1:
                chunks[0][2].replace(out)
            else:  # same encoder settings and a keyframe at each start, so the parts join without re-encoding
                listing = tmp / "parts.txt"
                listing.write_text("".join(f"file '{path.name}'\n" for *_, path in chunks))
                await run_ffmpeg("-f", "concat", "-safe", "0", "-i", str(listing), "-c", "copy",
                                 "-movflags", "+faststart", str(out))
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    async def video_page(self, repo: str, year: int, report: dict):
        """A page with the story on its first card, fonts loaded, and the clock at frame 0."""
        ctx = await self.context(report, repo, year, viewport=VIEWPORT, device_scale_factor=s.RENDER_VIDEO_SCALE)
        try:
            await ctx.add_init_script(script=CLOCK_JS)
            page = await ctx.new_page()
            await page.goto(self.player_url(repo, year, "video"), wait_until="domcontentloaded")
            deadline = time.monotonic() + s.RENDER_TIMEOUT
            while not await page.evaluate("window.__wrapped?.ready === true"):
                if time.monotonic() > deadline:
                    raise TimeoutError("the player never got ready")
                await asyncio.sleep(0.1)
            await page.evaluate("document.fonts.ready")
            await page.evaluate(f"window.__clock.begin({FPS})")
            return ctx, page, await ctx.new_cdp_session(page)
        except BaseException:
            await ctx.close()
            raise

    async def frames(self, page, cdp, start: int, stop: int, path: Path) -> None:
        """Frames [start, stop) into an H.264 file. The page plays (without capturing) up to start."""
        ffmpeg = await asyncio.create_subprocess_exec(
            "ffmpeg", "-nostdin", "-loglevel", "error", "-y", "-f", "image2pipe", "-framerate", str(FPS),
            "-c:v", "mjpeg", "-i", "-", "-vf", f"scale={VIDEO_SIZE[0]}:{VIDEO_SIZE[1]}:flags=lanczos:out_range=tv,format=yuv420p",
            "-color_range", "tv",
            "-c:v", "libx264", "-preset", "veryfast", "-crf", "22", "-pix_fmt", "yuv420p",
            "-movflags", "+faststart", "-an", str(path),
            stdin=asyncio.subprocess.PIPE, stderr=asyncio.subprocess.PIPE)
        try:
            if start:
                await page.evaluate(f"window.__clock.to({start - 1})")
            for n in range(start, stop):
                await page.evaluate(f"window.__clock.to({n})")
                shot = await cdp.send("Page.captureScreenshot",
                                      {"format": "jpeg", "quality": 92, "optimizeForSpeed": True})
                ffmpeg.stdin.write(base64.b64decode(shot["data"]))
                await ffmpeg.stdin.drain()
            ffmpeg.stdin.close()
            _, err = await ffmpeg.communicate()
        except BaseException:
            ffmpeg.kill()
            await ffmpeg.wait()
            raise
        if ffmpeg.returncode:
            raise RuntimeError(f"ffmpeg failed: {err.decode(errors='replace')[:300]}")


async def run_ffmpeg(*args: str) -> None:
    proc = await asyncio.create_subprocess_exec("ffmpeg", "-nostdin", "-loglevel", "error", "-y", *args,
                                                stderr=asyncio.subprocess.PIPE)
    _, err = await proc.communicate()
    if proc.returncode:
        raise RuntimeError(f"ffmpeg failed: {err.decode(errors='replace')[:300]}")


class Store:
    """The media bucket. boto3 is blocking, so uploads run in a thread. The token can only read and
    write objects in this one bucket, so nothing here lists or creates buckets."""

    def __init__(self):
        import boto3
        from botocore.config import Config
        self.client = boto3.client("s3", endpoint_url=s.S3_ENDPOINT, aws_access_key_id=s.S3_ACCESS_KEY_ID,
                                   aws_secret_access_key=s.S3_SECRET_ACCESS_KEY, region_name="auto",
                                   config=Config(retries={"max_attempts": 3, "mode": "standard"}))

    async def put(self, key: str, body: bytes, content_type: str, download_name: str | None = None) -> None:
        extra = {"ContentType": content_type, "CacheControl": "public, max-age=31536000, immutable"}
        if download_name:  # links to the video download it instead of playing it in a tab
            extra["ContentDisposition"] = f'attachment; filename="{download_name}"'
        await asyncio.to_thread(self.client.put_object, Bucket=s.S3_BUCKET, Key=key, Body=body, **extra)


async def render_job(db, renderer: Renderer, store: Store, kind: str, repo: str, year: int, card: int) -> None:
    if kind not in ("og", "video"):
        raise Skip(f"unknown kind {kind!r}")
    name = media.name_for(kind, card)
    if await db.exists(media.ready_key(repo, year, name)):
        raise Skip("already rendered")  # its last renderer died between uploading and saying so
    report = await Record(db, repo, year).settled()  # with its persona art, not frozen with the placeholder
    if report is None:
        raise Skip("not cached any more")
    started = time.monotonic()
    if kind == "og":
        try:
            png = await asyncio.wait_for(renderer.og(repo, year, card, report), s.RENDER_TIMEOUT * 2)
        except IndexError:
            raise Skip(f"no card {card}")
        await store.put(media.object_key(repo, year, name), png, "image/png")
    else:
        scratch = Path(tempfile.mkdtemp(prefix="render-"))
        try:
            out = scratch / "wrapped.mp4"
            await asyncio.wait_for(renderer.video(repo, year, report, out), s.RENDER_VIDEO_TIMEOUT)
            await store.put(media.object_key(repo, year, name), out.read_bytes(), "video/mp4",
                            download_name=f"{repo.replace('/', '-')}-{year}-wrapped.mp4")
        finally:
            shutil.rmtree(scratch, ignore_errors=True)
    await db.set(media.ready_key(repo, year, name), "1", ex=s.MEDIA_TTL)
    m.RENDER_SECONDS.labels(kind=kind).observe(time.monotonic() - started)
    log.info("rendered %s %s %s in %.1fs", repo, year, name, time.monotonic() - started)


class Renders:
    """What the queue's consumer needs to know about rendering a file."""

    def __init__(self, db, renderer: Renderer, store: Store):
        self.db, self.renderer, self.store = db, renderer, store

    def parse(self, fields: dict) -> tuple[str, str, int, int]:
        return fields["kind"], fields["repo"], int(fields["year"]), int(fields.get("card", 0))

    async def handle(self, job, attempt: int) -> None:
        kind, repo, year, card = job
        await media.hold(self.db, repo, year, media.name_for(kind, card))
        try:
            await render_job(self.db, self.renderer, self.store, *job)
            m.RENDERS.labels(kind=kind, outcome="ok").inc()
        except Skip as e:
            log.info("skipped %s: %s", job, e)
            m.RENDERS.labels(kind=kind, outcome="skipped").inc()
        await media.release(self.db, repo, year, media.name_for(kind, card))

    async def retrying(self, job) -> None:
        kind, repo, year, card = job
        await media.hold(self.db, repo, year, media.name_for(kind, card))
        m.RENDERS.labels(kind=kind, outcome="retried").inc()

    async def gave_up(self, job) -> None:
        kind, repo, year, card = job
        await media.release(self.db, repo, year, media.name_for(kind, card))
        m.RENDERS.labels(kind=kind, outcome="failed").inc()


def consumer(db, renderer: Renderer, store: Store, name: str, **options) -> q.Consumer:
    return q.Consumer(db, media.RENDERS, name, Renders(db, renderer, store), max_attempts=media.MAX_ATTEMPTS,
                      claim_idle_ms=media.CLAIM_IDLE_MS, **options)


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    port = int(os.environ.get("METRICS_PORT", 9000))
    if port:
        start_http_server(port)  # Prometheus scrape target while the renderer is up

    async def run():
        db = aredis.Redis.from_url(s.REDIS_URL, health_check_interval=30, socket_timeout=30,
                                   socket_connect_timeout=5)
        renderer, store = Renderer(), Store()
        w = consumer(db, renderer, store, os.environ.get("HOSTNAME") or f"renderer-{os.getpid()}")

        def stop(*_):  # finish the current render, then exit
            log.info("stopping after the current render")
            w.stopping = True

        loop = asyncio.get_running_loop()
        loop.add_signal_handler(signal.SIGTERM, stop)
        loop.add_signal_handler(signal.SIGINT, stop)
        await renderer.start()
        try:
            await w.run()
        finally:
            await renderer.stop()
        await db.aclose()

    asyncio.run(run())


if __name__ == "__main__":
    main()
