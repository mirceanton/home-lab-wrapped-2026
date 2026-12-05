"""Share pages and render queueing in the api, and the renderer's job handling."""
import asyncio
import json
import os

import pytest
from fastapi.testclient import TestClient

from wrapped import api, media
from wrapped import settings as s

REPORT = {"repo": "a/b", "year": 2026, "totals": {"commits": 1234, "bot_share": 61.5}}


class FakeDb:
    """Just enough of redis.asyncio for the share routes."""

    def __init__(self, data=None):
        self.data = dict(data or {})
        self.streams: dict[str, list] = {}

    async def get(self, key):
        return self.data.get(key)

    async def set(self, key, value, ex=None, nx=False, **_):
        if nx and key in self.data:
            return None
        self.data[key] = value
        return True

    async def exists(self, key):
        return int(key in self.data or key in self.streams)

    async def incrby(self, key, by):
        self.data[key] = int(self.data.get(key, 0)) + by
        return self.data[key]

    async def expire(self, *_):
        return True

    async def xgroup_create(self, stream, *_args, **_kw):
        self.streams.setdefault(stream, [])

    async def xadd(self, stream, fields, **_):
        self.streams.setdefault(stream, []).append(fields)


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(s, "PUBLIC_URL", "https://wrapped.example")
    monkeypatch.setattr(s, "MEDIA_URL", "https://media.example")
    monkeypatch.setattr(s, "MEDIA_VERSION", "7")
    db = FakeDb({s.result_key("a/b", 2026): json.dumps(REPORT)})
    api.app.state.db = db
    return TestClient(api.app), db  # no `with`: the lifespan would connect to Redis


def test_describe():
    assert media.describe(REPORT) == "1,234 commits, 61.5% from bots. Make your own Homelab Wrapped and tag @mirceanton."
    assert media.describe(None).startswith("Make your own")
    assert media.describe({"totals": {"commits": "lots", "bot_share": 500}}).startswith("Make your own")


def test_share_page_uses_the_fallback_then_queues_the_real_preview(client):
    c, db = client
    page = c.get("/s/A/B/2026/3")
    assert page.status_code == 200
    assert '<meta property="og:image" content="https://wrapped.example/assets/og.png">' in page.text
    assert '<meta name="twitter:card" content="summary_large_image">' in page.text
    assert 'content="0;url=/?repo=a%2Fb&amp;year=2026&amp;card=3"' in page.text
    assert db.streams[media.STREAM] == [media.job("og", "a/b", 2026, 3)]
    c.get("/s/a/b/2026/3")  # already queued: not again
    assert len(db.streams[media.STREAM]) == 1


def test_share_page_points_at_the_bucket_once_rendered(client):
    c, db = client
    db.data[media.ready_key("a/b", 2026, "og-3.png")] = "1"
    page = c.get("/s/a/b/2026/3")
    assert 'content="https://media.example/7/a/b/2026/og-3.png"' in page.text
    assert media.STREAM not in db.streams


def test_unknown_wrapped_still_redirects_without_an_image(client):
    c, db = client
    page = c.get("/s/x/y/2026/0")
    assert page.status_code == 200
    assert "og:image" not in page.text and "repo=x%2Fy" in page.text
    assert media.STREAM not in db.streams


@pytest.mark.parametrize("path", ["/s/a/b/2026/30", "/s/a/b/2026/99", "/s/a/b/1999/0", "/s/a/b/2026/-1"])
def test_bad_card_or_year(client, path):
    c, _ = client
    assert c.get(path).status_code in (400, 404)


def test_html_is_escaped():
    page = media.share_page("https://x", "a/b", 2026, 0, {"totals": {"commits": 1}}, "https://i")
    assert "<script" not in page
    hostile = media.share_page('https://x"><script>', "a/b", 2026, 0, None, '"><script>')
    assert "<script>" not in hostile


def test_video_is_queued_once_then_redirects_to_the_bucket(client):
    c, db = client
    assert c.post("/s/a/b/2026/wrapped.mp4/warm").json() == {"status": "rendering"}
    assert c.post("/s/a/b/2026/wrapped.mp4/warm").json() == {"status": "rendering"}
    r = c.get("/s/a/b/2026/wrapped.mp4", follow_redirects=False)
    assert r.status_code == 202 and r.json() == {"status": "rendering"}
    assert db.streams[media.STREAM] == [media.job("video", "a/b", 2026)]
    db.data[media.ready_key("a/b", 2026, "wrapped.mp4")] = "1"
    r = c.get("/s/a/b/2026/wrapped.mp4", follow_redirects=False)
    assert r.status_code == 302 and r.headers["location"] == "https://media.example/7/a/b/2026/wrapped.mp4"


def test_renders_are_rate_limited_per_client(client, monkeypatch):
    c, db = client
    monkeypatch.setattr(s, "RENDER_RATE_PER_HOUR", 6)
    assert c.post("/s/a/b/2026/0/warm").json() == {"status": "rendering"}  # cost 1
    assert c.post("/s/a/b/2026/wrapped.mp4/warm").json() == {"status": "rendering"}  # cost 5
    assert c.post("/s/a/b/2026/1/warm").json() == {"status": "limited"}
    assert c.get("/s/a/b/2026/wrapped.mp4").json() == {"status": "rendering"}  # in flight: no charge


def test_media_off_without_a_bucket(client, monkeypatch):
    c, db = client
    monkeypatch.setattr(s, "MEDIA_URL", "")
    assert "assets/og.png" in c.get("/s/a/b/2026/0").text
    assert c.post("/s/a/b/2026/wrapped.mp4/warm").json() == {"status": "off"}
    assert c.get("/s/a/b/2026/wrapped.mp4").status_code == 404
    assert media.STREAM not in db.streams


def test_expired_wrapped_is_not_rendered(client):
    c, _ = client
    assert c.post("/s/x/y/2026/wrapped.mp4/warm").status_code == 404


URL = os.environ.get("TEST_REDIS_URL")


@pytest.mark.skipif(not URL, reason="set TEST_REDIS_URL to run")
def test_renderer_uploads_marks_ready_and_frees_the_slot(monkeypatch):
    import redis.asyncio as aredis
    from wrapped import renderer as r

    class FakeRenderer:
        async def og(self, repo, year, card, report):
            if card > 5:
                raise IndexError(card)
            return b"png"

    class FakeStore:
        def __init__(self):
            self.put_calls = []

        async def put(self, key, body, content_type, download_name=None):
            self.put_calls.append((key, body, content_type))

    async def run():
        db = aredis.Redis.from_url(URL)
        await db.flushdb()
        await media.ensure_group(db)
        assert await media.request(db, "og", "a/b", 2026, 2)
        assert await media.request(db, "og", "a/b", 2026, 9)  # no such card
        await db.set(s.result_key("a/b", 2026), json.dumps(REPORT))
        store, consumer = FakeStore(), r.Consumer(db, "t1")
        consumer.last_claim = float("inf")
        for _ in range(2):
            await consumer.handle(FakeRenderer(), store, *(await consumer.next_job()))
        state = (await media.state(db, "a/b", 2026, "og-2.png"), await media.state(db, "a/b", 2026, "og-9.png"))
        left = await db.xlen(media.STREAM)
        await db.flushdb()
        await db.aclose()
        return store.put_calls, state, left

    monkeypatch.setattr(s, "MEDIA_VERSION", "7")
    puts, state, left = asyncio.run(run())
    assert puts == [("7/a/b/2026/og-2.png", b"png", "image/png")]
    assert state == ("ready", "missing")  # the bad one is dropped and can be asked for again
    assert left == 0
