"""The api's /metrics exposes queue state and the durable yearly totals (needs TEST_REDIS_URL)."""
import asyncio
import os

import pytest
import redis.asyncio as aredis
from prometheus_client import generate_latest

from wrapped import metrics as m
from wrapped import queue as q

URL = os.environ.get("TEST_REDIS_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_REDIS_URL to run")


def test_refresh_reads_durable_totals():
    async def run():
        db = aredis.Redis.from_url(URL)
        await db.flushdb()
        await q.JOBS.ensure_group(db)
        await db.xadd(q.JOBS.stream, q.job_fields("a/b", 2026))
        await db.hincrby(m.stats_key(2026), "generated", 7)
        await db.pfadd(m.repos_key(2026), "a/b", "c/d", "a/b")
        await m.refresh_async(db, q.JOBS.stream, q.JOBS.group, q.DEAD)
        await db.flushdb()
        await db.aclose()

    asyncio.run(run())
    text = generate_latest().decode()
    assert 'wrapped_year_total{counter="generated",year="2026"} 7.0' in text
    assert 'wrapped_year_unique_repos{year="2026"} 2.0' in text
    assert "wrapped_queue_depth 1.0" in text


def test_enqueue_recreates_group_after_wipe():
    async def run():
        db = aredis.Redis.from_url(URL)
        await db.flushdb()
        await q.JOBS.add(db, q.job_fields("a/b", 2026))
        groups = await db.xinfo_groups(q.JOBS.stream)
        await db.flushdb()
        await db.aclose()
        return groups

    groups = asyncio.run(run())
    assert [g["name"] for g in groups] in ([b"workers"], ["workers"])


def test_observe_keeps_count_sum_min_max():
    async def run():
        db = aredis.Redis.from_url(URL)
        await db.flushdb()
        for v in (12.5, 4, 30):
            await m.observe_async(db, "job_seconds", v)
        await m.refresh_async(db, q.JOBS.stream, q.JOBS.group, q.DEAD)
        await db.flushdb()
        await db.aclose()

    asyncio.run(run())
    text = generate_latest().decode()
    year = m.dist_key().removeprefix(m.DIST_PREFIX)
    for stat, value in (("count", 3.0), ("sum", 46.5), ("min", 4.0), ("max", 30.0)):
        assert f'wrapped_year_dist{{metric="job_seconds",stat="{stat}",year="{year}"}} {value}' in text


def test_no_lua_anywhere():
    """Dragonfly's EVAL crashes on the cluster's CPU (no AVX), so the app must never script it."""
    import pathlib
    src = pathlib.Path(m.__file__).parent
    for path in src.glob("*.py"):
        text = path.read_text()
        assert ".eval(" not in text and ".evalsha(" not in text and "register_script" not in text, path
