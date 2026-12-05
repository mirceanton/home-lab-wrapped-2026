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
        await q.ensure_group_async(db)
        await db.xadd(q.STREAM, q.job_fields("a/b", 2026))
        await db.hincrby(m.stats_key(2026), "generated", 7)
        await db.pfadd(m.repos_key(2026), "a/b", "c/d", "a/b")
        await m.refresh_async(db, q.STREAM, q.GROUP, q.DEAD)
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
        await q.enqueue_async(db, q.job_fields("a/b", 2026))
        groups = await db.xinfo_groups(q.STREAM)
        await db.flushdb()
        await db.aclose()
        return groups

    groups = asyncio.run(run())
    assert [g["name"] for g in groups] in ([b"workers"], ["workers"])
