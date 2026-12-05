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
import json
import logging
import os
import re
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
from . import settings as s

log = logging.getLogger("wrapped.renderer")

VIEWPORT = {"width": 540, "height": 960}  # 9:16 so the player takes its phone layout; 2x for PNGs
OG_SIZE = media.OG_SIZE
CARD_SECONDS = 5  # keep in step with CARD_DURATION in web/app.js
CDN = "https://cdnjs.cloudflare.com/"  # GSAP, only needed for the animated video
FALLBACK_BG = "#17092b"
CLAIM_IDLE_MS = 10 * 60 * 1000  # a renderer that died mid-video leaves its job for another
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

    async def og(self, repo: str, year: int, card: int, report: dict) -> bytes:
        """The 1200x630 link preview for one card: the card as people see it, next to a title."""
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
        return await self.preview(repo, year, story, bg if re.fullmatch(r"#[0-9a-fA-F]{3,8}", bg or "") else FALLBACK_BG)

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
        ctx = await self.context(report, repo, year, viewport=VIEWPORT, device_scale_factor=s.RENDER_VIDEO_SCALE,
                                 allow_cdn=True)
        try:
            await ctx.add_init_script(script=CLOCK_JS)
            page = await ctx.new_page()
            await page.goto(self.player_url(repo, year, "video"), wait_until="load")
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


async def settled_report(db, repo: str, year: int) -> dict:
    """The cached Wrapped, once its persona art has landed (so it isn't frozen in as the placeholder)."""
    deadline = time.monotonic() + 90
    while True:
        raw = await db.get(s.result_key(repo, year))
        if not raw:
            raise Skip("not cached any more")
        report = json.loads(raw)
        if report.get("art_status") != "pending" or time.monotonic() > deadline:
            return report
        await asyncio.sleep(3)


async def render_job(db, renderer: Renderer, store: Store, fields: dict) -> None:
    kind, repo, year, card = fields["kind"], fields["repo"], int(fields["year"]), int(fields.get("card", 0))
    if kind not in ("og", "video"):
        raise Skip(f"unknown kind {kind!r}")
    name = media.name_for(kind, card)
    report = await settled_report(db, repo, year)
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


def _text(v):
    return v.decode() if isinstance(v, bytes) else v


class Consumer:
    def __init__(self, db, name: str):
        self.db, self.name, self.stopping = db, name, False
        self.last_claim = 0.0

    async def next_job(self):
        """A job left behind by a dead renderer first (checked every minute), else a new one."""
        if time.monotonic() - self.last_claim > 60:
            self.last_claim = time.monotonic()
            _, claimed, *_ = await self.db.xautoclaim(media.STREAM, media.GROUP, self.name, CLAIM_IDLE_MS,
                                                      "0-0", count=1)
            if claimed:
                return claimed[0]
        res = await self.db.xreadgroup(media.GROUP, self.name, {media.STREAM: ">"}, count=1, block=5000)
        return res[0][1][0] if res else None

    async def handle(self, renderer: Renderer, store: Store, entry_id, fields: dict) -> None:
        fields = {_text(k): _text(v) for k, v in fields.items()}
        kind = fields.get("kind", "?")
        try:
            await render_job(self.db, renderer, store, fields)
            m.RENDERS.labels(kind=kind, outcome="ok").inc()
        except Skip as e:
            log.info("skipped %s: %s", fields, e)
            m.RENDERS.labels(kind=kind, outcome="skipped").inc()
        except Exception:
            log.exception("render failed: %s", fields)
            m.RENDERS.labels(kind=kind, outcome="failed").inc()
        finally:
            # Done or not, clear the flag so a later request can queue it again.
            try:
                name = media.name_for(kind, int(fields.get("card", 0)))
                await self.db.delete(media.pending_key(fields.get("repo", ""), int(fields.get("year", 0)), name))
            except (ValueError, TypeError):
                pass
            pipe = self.db.pipeline()
            pipe.xack(media.STREAM, media.GROUP, entry_id)
            pipe.xdel(media.STREAM, entry_id)
            await pipe.execute()

    async def run(self) -> None:
        await media.ensure_group(self.db)
        renderer, store = Renderer(), Store()
        await renderer.start()
        log.info("renderer %s ready on %s", self.name, media.STREAM)
        try:
            while not self.stopping:
                try:
                    job = await self.next_job()
                    if job:
                        await self.handle(renderer, store, *job)
                except (aredis.ConnectionError, aredis.TimeoutError) as e:
                    # Dragonfly restarted: anything we held stays pending and gets reclaimed.
                    log.warning("redis unavailable (%s), retrying in 5 s", e)
                    await asyncio.sleep(5)
                    try:
                        await media.ensure_group(self.db)
                    except aredis.RedisError:
                        pass
        finally:
            await renderer.stop()


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    port = int(os.environ.get("METRICS_PORT", 9000))
    if port:
        start_http_server(port)  # Prometheus scrape target while the renderer is up

    async def run():
        db = aredis.Redis.from_url(s.REDIS_URL, health_check_interval=30, socket_timeout=30,
                                   socket_connect_timeout=5)
        consumer = Consumer(db, os.environ.get("HOSTNAME") or f"renderer-{os.getpid()}")

        def stop(*_):  # finish the current render, then exit
            log.info("stopping after the current render")
            consumer.stopping = True

        loop = asyncio.get_running_loop()
        loop.add_signal_handler(signal.SIGTERM, stop)
        loop.add_signal_handler(signal.SIGINT, stop)
        await consumer.run()
        await db.aclose()

    asyncio.run(run())


if __name__ == "__main__":
    main()
