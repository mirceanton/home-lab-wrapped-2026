"""The renderer drives the real player in web/ in a real browser.

Needs Chromium (CHROMIUM_PATH, or the one Playwright installed), ffmpeg and, for the cards that move, GSAP: the
exact file index.html asks for, checked against its SRI hash and kept in the temp directory, so only the
first run needs the internet. What is missing is skipped, or fails with BROWSER_TESTS=required (CI)."""
import asyncio
import base64
import contextlib
import functools
import hashlib
import http.server
import json
import os
import pathlib
import re
import shutil
import struct
import subprocess
import tempfile
import threading
import urllib.request

import pytest

from wrapped import output
from wrapped import settings as s
from wrapped.output import END_HOLD, FPS, Renderer
from wrapped.player import Player

WEB = pathlib.Path(__file__).parents[1] / "web"
REPORT = json.loads((WEB / "demo" / "mirceanton_home-ops.json").read_text())
REPO, YEAR = REPORT["repo"], REPORT["year"]
SCENE = {**REPORT, "copy": {"persona": {"name": "The Early Riser", "why": "Up before cron", "art": "02a-rooster"}}}
PERSONALITY = 9  # the personality card of these reports
SHORT = {"repo": REPO, "year": YEAR, "totals": {"commits": 1234, "bot_commits": 700, "bot_share": 56.7}}  # 3 cards


def missing(what):
    if os.environ.get("BROWSER_TESTS") == "required":
        pytest.fail(what)
    pytest.skip(what)


@pytest.fixture(scope="session")
def web():
    policy = re.search(r'Content-Security-Policy "([^"]+)"', (WEB / "nginx.conf").read_text())[1]

    class Quiet(http.server.SimpleHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def end_headers(self):
            self.send_header("Content-Security-Policy", policy)
            super().end_headers()

    server = http.server.ThreadingHTTPServer(("127.0.0.1", 0), functools.partial(Quiet, directory=str(WEB)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{server.server_port}"
    server.shutdown()


@pytest.fixture(scope="session")
def browser():
    """Skips when there is no browser to launch."""
    pytest.importorskip("playwright")

    async def launch():
        player = Player()
        try:
            await player.start()
        finally:
            await player.stop()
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
    Also returns what was on each page as it closed."""
    monkeypatch.setattr(s, "WEB_URL", web)
    seen = []

    class Watched(Player):
        async def cdn(self, route):
            if self.gsap is None:
                await route.abort()
            elif self.gsap != "never":
                await route.fulfill(body=self.gsap, content_type="text/javascript",
                                    headers={"access-control-allow-origin": "*"})

        @contextlib.asynccontextmanager
        async def _context(self, *args, **options):
            async with super()._context(*args, **options) as ctx:
                self.contexts.append(ctx)
                yield ctx
                for page in ctx.pages:
                    seen.append(await page.evaluate("""() => ({
                      colors: ((style) => [style.backgroundImage, style.color])(
                        getComputedStyle(document.getElementById("player") ?? document.body)),
                      gsap: Boolean(window.gsap),
                      theme: document.getElementById("player")?.dataset.theme,
                      art: [...document.querySelectorAll(".personality-art > *")].map((node) => node.getAttribute("class")),
                      scenes: (window.gsap?.globalTimeline.getChildren(false, false, true) ?? [])
                        .map((tl) => [tl.duration(), tl.progress()]),
                    })"""))

    def go(job, gsap):
        async def main():
            player = Watched()
            player.gsap, player.contexts = gsap, []
            r = Renderer(player)
            await r.start()
            try:
                return await job(r), seen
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
    page = "<title>ours</title><body style='color: rgb(1, 2, 3)'>"
    png, [page] = run(lambda r: r.player.sheet(page, hostile, {"width": 1200, "height": 630}), None)
    assert size(png) == (1200, 630) and page["colors"] == ["none", "rgb(1, 2, 3)"]


def test_a_browser_that_died_is_replaced(run):
    async def job(r):
        cdp = await r.player.browser.new_browser_cdp_session()
        with contextlib.suppress(Exception):
            await cdp.send("Browser.crash")
        return await r.og(REPO, YEAR, 1, REPORT)

    png, _ = run(job, None)
    assert size(png) == (1200, 630)


def test_no_such_card(run):
    with pytest.raises(IndexError):
        run(lambda r: r.og(REPO, YEAR, 11, REPORT), None)


def test_blocked_gsap_only_costs_the_motion(run):
    async def job(r):
        async with r.player.story(REPO, YEAR, SCENE, fps=FPS, hold=END_HOLD) as [frames]:
            assert await anext(frames)
        return await r.og(REPO, YEAR, PERSONALITY, SCENE)

    png, (video, card, _) = run(job, None)
    assert size(png) == (1200, 630)
    assert video["theme"] == "intro" and not video["gsap"]
    assert card["theme"] == "personality" and not card["gsap"]
    assert card["art"] and card["art"] != ["persona-scene"]  # the emblem


def test_gsap_that_never_answers_only_costs_the_motion(run):
    async def job(r):
        async def video():
            async with r.player.story(REPO, YEAR, REPORT, fps=FPS, hold=END_HOLD) as [frames]:
                assert await anext(frames)
        png, _ = await asyncio.gather(r.og(REPO, YEAR, 1, REPORT), video())
        return png

    png, seen = run(job, "never")
    assert size(png) == (1200, 630)
    assert {page["theme"] for page in seen} == {"commits", "intro", None}


def test_every_card_holds_exactly_as_long(run, gsap):
    async def job(r):
        async with r.player.story(REPO, YEAR, REPORT, fps=FPS, hold=END_HOLD) as [_]:
            return await r.player.contexts[0].pages[0].evaluate("""(fps) => {
              const starts = [];
              window.__clock.begin(fps);
              for (let n = 0; n <= window.__wrapped.lastCardAt * fps; n += 1) {
                window.__clock.to(n);
                if (window.__wrapped.index === starts.length) starts.push(n);
              }
              return starts;
            }""", FPS)

    starts, _ = run(job, gsap)
    assert starts == [n * 5 * FPS for n in range(11)]


def test_the_story_is_the_same_in_any_number_of_parts(run, gsap, monkeypatch):
    monkeypatch.setattr(s, "RENDER_VIDEO_SCALE", 1)

    async def job(r):
        async def read(frames, ctx):
            # The page behind each frame, not its pixels: those can differ by a rounding in the rasteriser.
            look = "[window.__wrapped.index, document.querySelector('main').innerHTML]"
            return [(*await ctx.pages[0].evaluate(look), frame) async for frame in frames]

        async def story(parts):
            r.player.contexts.clear()
            async with r.player.story(REPO, YEAR, SHORT, fps=10, hold=3, parts=parts) as runs:
                return await asyncio.gather(*map(read, runs, r.player.contexts))
        return await story(1), await story(3)

    ([whole], parts), _ = run(job, gsap)
    assert [index for index, *_ in whole] == [0] * 50 + [1] * 50 + [2] * 30
    assert [len(part) for part in parts] == [43, 44, 43]
    joined = [frame for part in parts for frame in part]
    assert [n for n, (a, b) in enumerate(zip(whole, joined)) if a[:2] != b[:2]] == []
    assert len({frame for *_, frame in whole}) > 60  # it moves


def test_video(run, gsap, monkeypatch, tmp_path):
    if not shutil.which("ffmpeg") or not shutil.which("ffprobe"):
        missing("no ffmpeg")
    monkeypatch.setattr(s, "RENDER_VIDEO_SCALE", 1)
    monkeypatch.setattr(s, "RENDER_VIDEO_WORKERS", 2)
    monkeypatch.setattr(output, "FPS", 10)  # to be quick
    out = tmp_path / "wrapped.mp4"
    run(lambda r: r.video(REPO, YEAR, SHORT, out), gsap)
    probe = subprocess.run(["ffprobe", "-v", "error", "-count_frames", "-of", "json", "-show_entries",
                            "stream=codec_name,width,height,r_frame_rate,nb_read_frames", str(out)],
                           capture_output=True, check=True, text=True)
    [stream] = json.loads(probe.stdout)["streams"]
    # Not the whole dict: some versions of ffprobe add an empty side_data_list
    assert {"codec_name": "h264", "width": 1080, "height": 1920,
            "r_frame_rate": "10/1", "nb_read_frames": "130"}.items() <= stream.items()
    assert list(tmp_path.iterdir()) == [out]
