"""The web player, driven in headless Chromium. Everything the renderer has to know about it is here.

    picture()   one card, settled, as people see it
    story()     the whole animated story, frame by frame
    sheet()     a page of our own, with the player's fonts at hand

The player opens on ?render=png|video&repo=&year=&card= and states its own facts in window.__wrapped
(see "render mode" in web/README.md), so its timing and colours are not copied here.
"""
from __future__ import annotations

import asyncio
import base64
import contextlib
import itertools
import logging
import time
from pathlib import Path
from typing import AsyncIterator, NamedTuple
from urllib.parse import urlencode

from . import settings as s

log = logging.getLogger("wrapped.player")

VIEWPORT = {"width": 540, "height": 960}  # 9:16 so the player takes its phone layout
CDN = "https://cdnjs.cloudflare.com/"  # GSAP: the motion, and the last frame of a persona scene
CLOCK_JS = (Path(__file__).parent / "clock.js").read_text()


class Picture(NamedTuple):
    png: bytes
    colors: dict[str, str]  # style properties: the card's background, color and --accent


class Player:
    def __init__(self):
        self.pw = None
        self.browser = None

    async def start(self) -> None:
        from playwright.async_api import async_playwright
        self.pw = await async_playwright().start()
        await self._launch()

    async def _launch(self) -> None:
        self.browser = await self.pw.chromium.launch(executable_path=s.CHROMIUM_PATH or None,
                                                     args=["--no-sandbox", "--disable-dev-shm-usage"])

    async def stop(self) -> None:
        if self.browser:
            await self.browser.close()
        if self.pw:
            await self.pw.stop()

    async def picture(self, repo: str, year: int, report: dict, card: int) -> Picture:
        """One card at 2x, after its entrance. IndexError when the story has no such card."""
        async with self._open("png", repo, year, report, card=card, device_scale_factor=2,
                              reduced_motion="reduce") as (page, facts):  # reduced motion: the card appears settled
            if card >= facts["count"]:
                raise IndexError(card)
            return Picture(await page.locator("#player").screenshot(type="png"), facts["colors"])

    @contextlib.asynccontextmanager
    async def story(self, repo: str, year: int, report: dict, fps: int, hold: float, parts: int = 1):
        """The story as `parts` runs of JPEG frames, one after the other in time. Each run has its own
        page on a virtual clock (clock.js), so they can be read in parallel and no frame depends on how
        fast. The last card holds for `hold` seconds."""
        async with contextlib.AsyncExitStack() as stack:
            pages = [await stack.enter_async_context(self._open(
                "video", repo, year, report, device_scale_factor=s.RENDER_VIDEO_SCALE)) for _ in range(parts)]
            total = round((pages[0][1]["lastCardAt"] + hold) * fps)
            bounds = [round(total * i / parts) for i in range(parts + 1)]
            yield [self._frames(page, fps, a, b) for (page, _), (a, b) in zip(pages, itertools.pairwise(bounds))]

    async def sheet(self, html: str, style: dict[str, str], size: dict[str, int]) -> bytes:
        """A PNG of our own page, served next to the player so assets/fonts/... works. `style` is set on
        the body as properties, not pasted into the HTML: a colour can't be anything but a colour."""
        async with self._context(None, viewport=size) as ctx:
            page = await ctx.new_page()
            url = f"{s.WEB_URL}/sheet"
            await page.route(url, lambda route: route.fulfill(body=html, content_type="text/html"))
            await page.goto(url, wait_until="load")
            await page.evaluate("""(style) => {
              for (const [name, value] of Object.entries(style)) document.body.style.setProperty(name, value);
              return Promise.all([...document.fonts].map((font) => font.load()));
            }""", style)
            return await page.screenshot(type="png")

    async def _frames(self, page, fps: int, start: int, stop: int) -> AsyncIterator[bytes]:
        """Frames [start, stop). The page plays (without capturing) up to start."""
        cdp = await page.context.new_cdp_session(page)
        await page.evaluate(f"window.__clock.begin({fps})")
        if start:
            await page.evaluate(f"window.__clock.to({start - 1})")
        for n in range(start, stop):
            await page.evaluate(f"window.__clock.to({n})")
            shot = await cdp.send("Page.captureScreenshot",
                                  {"format": "jpeg", "quality": 92, "optimizeForSpeed": True})
            yield base64.b64decode(shot["data"])

    @contextlib.asynccontextmanager
    async def _open(self, mode: str, repo: str, year: int, report: dict, card: int = 0, **options):
        """The player with this story on screen, and the facts it states about it."""
        answer = {"status": "done", "repo": repo, "year": year, "result": report}
        async with self._context(answer, viewport=VIEWPORT, **options) as ctx:
            if mode == "video":
                await ctx.add_init_script(script=CLOCK_JS)
            page = await ctx.new_page()
            query = urlencode({"render": mode, "repo": repo, "year": year, "card": card})
            await page.goto(f"{s.WEB_URL}/?{query}", wait_until="domcontentloaded")
            deadline = time.monotonic() + s.RENDER_TIMEOUT
            while not (facts := await page.evaluate("window.__wrapped ?? null")):
                if time.monotonic() > deadline:
                    raise TimeoutError("the player never got ready")
                await asyncio.sleep(0.05)  # not wait_for_function: it polls on the page's own, stopped, clock
            yield page, facts

    @contextlib.asynccontextmanager
    async def _context(self, answer: dict | None, **options):
        """A browser context that can only reach the player and GSAP, and gets `answer` from the API."""
        # The player's CSP (no eval) is for visitors. Here it would block page.evaluate. The route
        # handler below is the real fence.
        if not self.browser.is_connected():  # it crashed (out of memory, say): the next render gets a new one
            log.warning("the browser died, starting another")
            await self._launch()
        ctx = await self.browser.new_context(bypass_csp=True, **options)

        async def handle(route):
            url = route.request.url
            if answer is not None and url.startswith(f"{s.WEB_URL}/api/wrapped"):
                await route.fulfill(json=answer)
            elif url.startswith((f"{s.WEB_URL}/", "data:")):
                await route.continue_()
            elif url.startswith(CDN):
                await self.cdn(route)
            else:
                await route.abort()

        try:
            await ctx.route("**/*", handle)
            ctx.on("requestfailed", lambda request: request.url.startswith(CDN) and log.warning(
                "rendering without GSAP: %s", request.failure))
            yield ctx
        finally:
            await ctx.close()

    async def cdn(self, route) -> None:
        await route.continue_()
