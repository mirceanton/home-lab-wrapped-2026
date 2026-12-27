"""The renderer drives the real player in web/ in a real browser.

Needs Chromium (CHROMIUM_PATH, or the one Playwright installed) and, for the cards that move, GSAP: the
exact file index.html asks for, checked against its SRI hash and kept in the temp directory, so only the
first run needs the internet. What is missing is skipped, or fails with BROWSER_TESTS=required (CI)."""
import asyncio
import base64
import functools
import hashlib
import http.server
import json
import os
import pathlib
import re
import struct
import tempfile
import threading
import urllib.request

import pytest

from wrapped import renderer
from wrapped import settings as s

WEB = pathlib.Path(__file__).parents[1] / "web"
REPORT = json.loads((WEB / "demo" / "mirceanton_home-ops.json").read_text())
REPO, YEAR = REPORT["repo"], REPORT["year"]
SCENE = {**REPORT, "copy": {"persona": {"name": "The Early Riser", "why": "Up before cron", "art": "02a-rooster"}}}
PERSONALITY = 9  # the personality card of these reports


def missing(what):
    if os.environ.get("BROWSER_TESTS") == "required":
        pytest.fail(what)
    pytest.skip(what)


@pytest.fixture(scope="session")
def web():
    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(WEB)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


@pytest.fixture(scope="session")
def browser():
    """Skips when there is no browser to launch."""
    pytest.importorskip("playwright")

    async def launch():
        r = renderer.Renderer()
        try:
            await r.start()
        finally:
            await r.stop()
    try:
        asyncio.run(launch())
    except Exception as e:
        missing(f"no Chromium: {str(e).splitlines()[0]}")


@pytest.fixture(scope="session")
def gsap():
    url, sri = re.search(r'src="(https://[^"]+/gsap[^"]+)"\s+integrity="sha512-([^"]+)"',
                         (WEB / "index.html").read_text()).groups()
    genuine = lambda body: base64.b64encode(hashlib.sha512(body).digest()).decode() == sri  # noqa: E731
    kept = pathlib.Path(tempfile.gettempdir()) / f"wrapped-gsap-{hashlib.sha256(sri.encode()).hexdigest()[:16]}.js"
    if kept.exists() and genuine(kept.read_bytes()):
        return kept.read_bytes()
    try:
        with urllib.request.urlopen(url, timeout=20) as response:
            body = response.read()
    except OSError as e:
        missing(f"no GSAP: {e}")
    assert genuine(body), "GSAP does not match the hash in index.html"
    kept.write_bytes(body)
    return body


@pytest.fixture
def run(web, browser, monkeypatch):
    """run(job, gsap): job(renderer) with the CDN answering `gsap` (None: blocked, "never": no answer).
    renderer.seen has what was on each page, by its URL, as its context closed."""
    monkeypatch.setattr(s, "WEB_URL", web)

    class Watched(renderer.Renderer):
        def __init__(self, gsap):
            super().__init__()
            self.gsap, self.seen = gsap, []

        async def cdn(self, route):
            if self.gsap is None:
                await route.abort()
            elif self.gsap != "never":
                await route.fulfill(body=self.gsap, content_type="text/javascript",
                                    headers={"access-control-allow-origin": "*"})

        async def context(self, *args, **options):
            ctx = await super().context(*args, **options)
            close = ctx.close

            async def look_and_close():
                for page in ctx.pages:
                    self.seen.append(await page.evaluate("""() => ({
                      colors: ((style) => [style.backgroundImage, style.color])(
                        getComputedStyle(document.getElementById("player") ?? document.body)),
                      gsap: Boolean(window.gsap),
                      theme: document.getElementById("player")?.dataset.theme,
                      art: [...document.querySelectorAll(".personality-art > *")].map((node) => node.getAttribute("class")),
                      scenes: (window.gsap?.globalTimeline.getChildren(false, false, true) ?? [])
                        .map((tl) => [tl.duration(), tl.progress()]),
                    })"""))
                await close()
            ctx.close = look_and_close
            return ctx

    def go(job, gsap):
        async def main():
            r = Watched(gsap)
            await r.start()
            try:
                return await job(r), r.seen
            finally:
                await r.stop()
        return asyncio.run(main())
    return go


def size(png):
    assert png.startswith(b"\x89PNG")
    return struct.unpack(">II", png[16:24])


def test_preview_of_a_card(run, gsap):
    png, (card, _) = run(lambda r: r.og(REPO, YEAR, 1, REPORT), gsap)
    assert size(png) == (1200, 630)
    assert card["theme"] == "commits" and card["gsap"]


def test_preview_shows_the_last_frame_of_a_persona_scene(run, gsap):
    png, (card, _) = run(lambda r: r.og(REPO, YEAR, PERSONALITY, SCENE), gsap)
    assert size(png) == (1200, 630)
    assert card["theme"] == "personality"
    assert card["art"] == ["persona-scene"]  # the scene, and no emblem next to it
    [(duration, progress)] = card["scenes"]
    assert duration > 1 and progress == 1


@pytest.mark.parametrize("card", [2, 6])  # a linear gradient with dark text, a radial one with light text
def test_preview_wears_the_colours_of_its_card(run, card):
    _, (player, preview) = run(lambda r: r.og(REPO, YEAR, card, REPORT), None)
    assert "gradient(" in player["colors"][0]
    assert preview["colors"] == player["colors"]


def test_a_colour_can_only_be_a_colour(run):
    hostile = {"background": "red } </style><script>document.title = 1</script>", "color": "url(x)"}
    png, [page] = run(lambda r: r.preview(REPO, YEAR, b"", hostile), None)
    assert size(png) == (1200, 630) and page["colors"] == ["none", "rgb(255, 250, 252)"]


def test_no_such_card(run):
    with pytest.raises(IndexError):
        run(lambda r: r.og(REPO, YEAR, 11, REPORT), None)


def test_blocked_gsap_only_costs_the_motion(run):
    async def job(r):
        ctx, page, _ = await r.video_page(REPO, YEAR, SCENE)
        await ctx.close()
        return await r.og(REPO, YEAR, PERSONALITY, SCENE)

    png, (video, card, _) = run(job, None)
    assert size(png) == (1200, 630)
    assert video["theme"] == "intro" and not video["gsap"]
    assert card["theme"] == "personality" and not card["gsap"]
    assert card["art"] and card["art"] != ["persona-scene"]  # the emblem


def test_gsap_that_never_answers_only_costs_the_motion(run):
    async def job(r):
        async def video():
            ctx, *_ = await r.video_page(REPO, YEAR, REPORT)
            await ctx.close()
        png, _ = await asyncio.gather(r.og(REPO, YEAR, 1, REPORT), video())
        return png

    png, seen = run(job, "never")
    assert size(png) == (1200, 630)
    assert {page["theme"] for page in seen} == {"commits", "intro", None}
