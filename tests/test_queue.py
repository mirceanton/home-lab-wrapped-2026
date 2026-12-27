"""The delivery rules both streams share, and how renders use them (needs TEST_REDIS_URL)."""
import asyncio
import json
import os

import pytest
import redis.asyncio as aredis

from wrapped import media
from wrapped import queue as q
from wrapped import renderer as r
from wrapped import settings as s

URL = os.environ.get("TEST_REDIS_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_REDIS_URL to run")
REPO, YEAR, VIDEO = "a/b", 2026, media.VIDEO


def with_db(test):
    """Run an async test on an empty database."""
    async def run():
        async with aredis.Redis.from_url(URL, decode_responses=True, socket_timeout=10) as db:
            await db.flushdb()
            try:
                await test(db)
            finally:
                await db.flushdb()

    asyncio.run(run())


class Work:
    """Records what it's told; `fail` raises that often first."""

    def __init__(self, fail: int = 0):
        self.fail, self.log = fail, []

    def parse(self, fields):
        return fields["job"]

    async def handle(self, job, attempt):
        self.log.append((job, attempt))
        if len(self.log) <= self.fail:
            raise RuntimeError("blip")

    async def retrying(self, job):
        self.log.append((job, "retrying"))

    async def gave_up(self, job):
        self.log.append((job, "gave up"))


THINGS = q.Queue("wrapped:things", "makers", 100)


def consumer(db, work, **options):
    c = q.Consumer(db, THINGS, "t1", work, max_attempts=3, claim_idle_ms=0, block_ms=50, **options)
    c.backoff_s = 0.05
    return c


async def until(condition):
    async with asyncio.timeout(5):
        while not condition():
            await asyncio.sleep(0.01)


def test_wiped_store_gets_its_group_back_and_the_consumer_carries_on():
    async def test(db):
        work = Work()
        c = consumer(db, work)
        running = asyncio.create_task(c.run())
        await THINGS.add(db, {"job": "before"})
        await until(lambda: ("before", 1) in work.log)
        await db.flushdb()  # Dragonfly came back empty
        await THINGS.add(db, {"job": "after"})
        await until(lambda: ("after", 1) in work.log)
        await db.flushdb()  # and again, but this time nobody adds anything
        async with asyncio.timeout(5):
            while not await db.exists(THINGS.stream):
                await asyncio.sleep(0.01)
        assert [g["name"] for g in await db.xinfo_groups(THINGS.stream)] == [THINGS.group]
        c.stopping = True
        await running

    with_db(test)


def test_retry_after_a_wipe_mid_job_brings_the_group_back(monkeypatch):
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)

    async def test(db):
        class Wiped(Work):
            async def handle(self, job, attempt):
                await db.flushdb()
                raise RuntimeError("blip")

        await THINGS.add(db, {"job": "x"})
        await consumer(db, Wiped()).step()
        assert (await db.xinfo_groups(THINGS.stream))[0]["lag"] == 1  # so KEDA sees it

    with_db(test)


def test_stopping_finishes_the_job_in_hand():
    async def test(db):
        started, finish = asyncio.Event(), asyncio.Event()

        class Slow(Work):
            async def handle(self, job, attempt):
                started.set()
                await finish.wait()
                await super().handle(job, attempt)

        work = Slow()
        c = consumer(db, work)
        running = asyncio.create_task(c.run())
        await THINGS.add(db, {"job": "x"})
        await THINGS.add(db, {"job": "y"})
        await started.wait()
        c.stopping = True
        finish.set()
        await running
        assert work.log == [("x", 1)] and await db.xlen(THINGS.stream) == 1

    with_db(test)


def test_lost_connection_while_finishing_leaves_the_entry_to_be_taken_over(monkeypatch):
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)

    async def test(db):
        work = Work(fail=1)
        c = consumer(db, work)
        await THINGS.add(db, {"job": "x"})

        async def cut(*_):
            raise aredis.ConnectionError("gone")

        with monkeypatch.context() as patch:
            patch.setattr(c, "leave", cut)
            with pytest.raises(aredis.ConnectionError):
                await c.step()
        assert await db.xlen(THINGS.stream) == 1  # neither lost nor doubled
        c.last_claim = float("-inf")
        await c.step()
        assert work.log[-1] == ("x", 2) and await db.xlen(THINGS.stream) == 0

    with_db(test)


# --- renders ---


class FakeRenderer:
    def __init__(self, fail: int = 0):
        self.fail, self.calls = fail, 0

    async def video(self, repo, year, report, out):
        self.calls += 1
        if self.calls <= self.fail:
            raise RuntimeError("browser crashed")
        out.write_bytes(b"mp4")


class FakeStore:
    async def put(self, *_, **__):
        pass


async def queue_video(db):
    await db.set(f"wrapped:result:{REPO}:{YEAR}", json.dumps({"repo": REPO}))
    assert await media.request(db, "video", REPO, YEAR)
    # Just short of expiring, to see that a retry keeps the slot for longer than the first try had left.
    await db.expire(media.pending_key(REPO, YEAR, VIDEO), 5)


def renders(db, renderer):
    c = r.consumer(db, renderer, FakeStore(), "t1", block_ms=50)
    c.last_claim = float("inf")
    return c


def test_failed_render_is_retried_and_keeps_its_slot(monkeypatch):
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)

    async def test(db):
        await queue_video(db)
        c = renders(db, FakeRenderer(fail=1))
        await c.step()
        assert await media.state(db, REPO, YEAR, VIDEO) == "rendering"
        assert await db.ttl(media.pending_key(REPO, YEAR, VIDEO)) > 5
        assert not await media.request(db, "video", REPO, YEAR)  # nobody can queue it twice meanwhile
        assert await db.xlen(media.RENDERS.stream) == 1
        await c.step()
        assert await media.state(db, REPO, YEAR, VIDEO) == "ready"
        assert not await db.exists(media.pending_key(REPO, YEAR, VIDEO), q.DEAD)
        assert await db.xlen(media.RENDERS.stream) == 0

    with_db(test)


def test_render_that_keeps_failing_is_given_up_and_can_be_asked_for_again(monkeypatch):
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)

    async def test(db):
        await queue_video(db)
        renderer = FakeRenderer(fail=99)
        c = renders(db, renderer)
        for _ in range(4):
            await c.step()
        assert renderer.calls == media.MAX_ATTEMPTS == 2
        assert await db.xlen(media.RENDERS.stream) == 0
        [(_, dead)] = await db.xrange(q.DEAD)
        assert (dead["kind"], dead["reason"], dead["stream"]) == ("video", "max attempts", media.RENDERS.stream)
        assert await media.state(db, REPO, YEAR, VIDEO) == "missing"
        assert await media.request(db, "video", REPO, YEAR)

    with_db(test)


def test_render_that_kills_its_renderer_is_given_up(monkeypatch):
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)
    monkeypatch.setattr(media, "CLAIM_IDLE_MS", 0)

    async def test(db):
        await queue_video(db)
        renderer = FakeRenderer()
        for state in ("rendering", "missing"):
            assert await db.xreadgroup(media.RENDERS.group, "crashed", {media.RENDERS.stream: ">"}, count=1)
            await renders(db, renderer).take_over()
            assert await media.state(db, REPO, YEAR, VIDEO) == state
        assert renderer.calls == 0
        assert await db.xlen(media.RENDERS.stream) == 0 and await db.xlen(q.DEAD) == 1

    with_db(test)


def test_skipped_and_malformed_renders_are_dropped():
    async def test(db):
        assert await media.request(db, "video", REPO, YEAR)  # its Wrapped isn't cached: Skip
        await db.xadd(media.RENDERS.stream, {"kind": "video", "repo": REPO})
        c = renders(db, FakeRenderer())
        await c.step()
        assert await media.state(db, REPO, YEAR, VIDEO) == "missing" and await db.xlen(q.DEAD) == 0
        await c.step()
        assert [f["reason"] for _, f in await db.xrange(q.DEAD)] == ["malformed"]
        assert await db.xlen(media.RENDERS.stream) == 0

    with_db(test)
