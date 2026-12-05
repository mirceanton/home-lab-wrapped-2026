import json

import pytest
from fastapi.testclient import TestClient

from wrapped import renderer as r
from wrapped import settings as s

REPORT = {"repo": "a/b", "year": 2026, "totals": {"commits": 1234, "bot_share": 61.5}}


class FakeDb:
    def __init__(self, data=None):
        self.data = dict(data or {})

    async def get(self, key):
        return self.data.get(key)

    async def set(self, key, value, **_):
        self.data.setdefault(key, value)


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setattr(s, "DATA_DIR", str(tmp_path))
    monkeypatch.setattr(s, "PUBLIC_URL", "https://wrapped.example")
    r.app.state.db = FakeDb({s.result_key("a/b", 2026): json.dumps(REPORT)})
    return TestClient(r.app), tmp_path  # no `with`: the lifespan would start Chromium


def test_describe():
    assert r.describe(REPORT) == "1,234 commits, 61.5% from bots. Make your own Homelab Wrapped and tag @mirceanton."
    assert r.describe(None).startswith("Make your own")
    assert r.describe({"totals": {"commits": "lots", "bot_share": 500}}).startswith("Make your own")


def test_share_page_has_preview_and_player_redirect(client):
    c, _ = client
    page = c.get("/s/A/B/2026/3")
    assert page.status_code == 200
    assert '<meta property="og:image" content="https://wrapped.example/s/a/b/2026/3/og.png">' in page.text
    assert '<meta name="twitter:card" content="summary_large_image">' in page.text
    assert 'content="0;url=/?repo=a%2Fb&amp;year=2026&amp;card=3"' in page.text


def test_unknown_wrapped_still_redirects_without_an_image(client):
    c, _ = client
    page = c.get("/s/x/y/2026/0")
    assert page.status_code == 200
    assert "og:image" not in page.text
    assert "repo=x%2Fy" in page.text


def test_expired_result_is_restored_from_the_volume(client):
    c, tmp = client
    (tmp / "x" / "y" / "2026").mkdir(parents=True)
    (tmp / "x" / "y" / "2026" / "result.json").write_text(json.dumps(REPORT))
    assert "og:image" in c.get("/s/x/y/2026/1").text
    assert s.result_key("x/y", 2026) in r.app.state.db.data  # back in Redis for the player


@pytest.mark.parametrize("path", ["/s/a/b/2026/30", "/s/a/b/2026/99", "/s/a/b/1999/0", "/s/a/b/2026/-1"])
def test_bad_card_or_year(client, path):
    c, _ = client
    assert c.get(path).status_code in (400, 404)


def test_html_is_escaped(client):
    page = r.share_page("https://x", "a/b", 2026, 0, {"totals": {"commits": 1}})
    assert "<script" not in page
    hostile = r.share_page('https://x"><script>', "a/b", 2026, 0, None)
    assert "<script>" not in hostile


def test_png_comes_from_the_volume_without_rendering(client):
    c, tmp = client
    where = tmp / "a" / "b" / "2026"
    where.mkdir(parents=True)
    (where / "card-2.png").write_bytes(b"story")
    (where / "og-2.png").write_bytes(b"og")
    assert c.get("/s/a/b/2026/2/og.png").content == b"og"
    assert c.get("/s/a/b/2026/2/image.png").content == b"story"


def test_video_warm_is_cheap_when_ready_or_busy(client):
    c, tmp = client
    where = tmp / "a" / "b" / "2026"
    where.mkdir(parents=True)
    (where / "wrapped.mp4").write_bytes(b"mp4")
    assert c.post("/s/a/b/2026/wrapped.mp4/warm").json() == {"status": "ready"}

    (where / "wrapped.mp4").unlink()

    async def hold():
        await r.renderer.video_lock.acquire()

    import asyncio
    asyncio.run(hold())
    try:  # another video is rendering: skip, the download will render on demand
        assert c.post("/s/a/b/2026/wrapped.mp4/warm").json() == {"status": "busy"}
    finally:
        r.renderer.video_lock.release()


def test_video_warm_unknown_wrapped(client):
    c, _ = client
    assert c.post("/s/x/y/2026/wrapped.mp4/warm").status_code == 404
