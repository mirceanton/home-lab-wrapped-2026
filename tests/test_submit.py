"""POST /api/wrapped against a real Redis or Dragonfly (TEST_REDIS_URL), with GitHub faked."""
import asyncio
import json
import os

import httpx
import pytest
import redis.asyncio as aredis

from wrapped import api
from wrapped import queue as q
from wrapped import settings as s

URL = os.environ.get("TEST_REDIS_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_REDIS_URL to run")
RESULT, STATUS = "wrapped:result:a/b:2026", "wrapped:status:a/b:2026"


async def public(req):
    return httpx.Response(200, json={"full_name": req.url.path.removeprefix("/repos/"), "private": False, "size": 1})


def with_api(test, github=public):
    """Run an async test with (db, submit) on an empty database."""
    async def run():
        async with (aredis.Redis.from_url(URL, decode_responses=True, socket_timeout=10) as db,
                    httpx.AsyncClient(base_url="https://api.github.com", transport=httpx.MockTransport(github)) as gh,
                    httpx.AsyncClient(base_url="http://test", transport=httpx.ASGITransport(api.app)) as client):
            api.app.state.db, api.app.state.gh = db, gh

            async def submit(repo="a/b", year=2026):
                r = await client.post("/api/wrapped", json={"repo": repo, "year": year})
                return r.status_code, r.json()

            await db.flushdb()
            try:
                await test(db, submit)
            finally:
                await db.flushdb()

    asyncio.run(run())


async def queued(db):
    return [fields["repo"] for _, fields in await db.xrange(q.JOBS.stream)]


def test_new_repo_is_queued_and_asking_again_changes_nothing():
    async def test(db, submit):
        answer = {"status": "queued", "position": 1, "repo": "a/b", "year": 2026}
        assert await submit("https://github.com/A/B") == (202, answer)
        assert 0 < await db.ttl(STATUS) <= s.JOB_TTL
        assert await submit() == (202, answer)
        assert await queued(db) == ["a/b"]
        [(_, fields)] = await db.xrange(q.JOBS.stream)
        assert fields["attempt"] == "1" and float(fields["enqueued_at"]) > 0
        await db.set(STATUS, json.dumps({"status": "running", "step": "cloning"}))
        assert (await submit())[1]["step"] == "cloning"
        assert await queued(db) == ["a/b"]

    with_api(test)


def test_cached_result_is_served_without_asking_github():
    async def test(db, submit):
        await db.set(RESULT, json.dumps({"totals": {}}))
        await db.set(STATUS, json.dumps({"status": "done"}))
        assert await submit() == (200, {"status": "done", "repo": "a/b", "year": 2026, "result": {"totals": {}}})
        assert await queued(db) == []

    with_api(test, github=lambda _: pytest.fail("GitHub isn't needed"))


@pytest.mark.parametrize("before", [None, {"status": "failed", "error": "something broke"}])
def test_two_submitters_at_once_queue_one_job(before):
    both = asyncio.Barrier(2)

    async def slow(req):  # neither gets to claim it before both have seen that it's free
        await both.wait()
        return await public(req)

    async def test(db, submit):
        if before:
            await db.set(STATUS, json.dumps(before))
        answers = await asyncio.gather(submit(), submit())
        assert [(code, body["status"]) for code, body in answers] == [(202, "queued")] * 2
        assert await queued(db) == ["a/b"]

    with_api(test, github=slow)


def test_slower_of_two_retries_does_not_queue_a_second_job():
    both = asyncio.Barrier(2)

    async def test(db, submit):
        await db.set(STATUS, json.dumps({"status": "failed", "error": "something broke"}))
        assert [code for code, _ in await asyncio.gather(submit(), submit())] == [202, 202]
        assert await queued(db) == ["a/b"]

    async def github(req):  # both saw the failure, but one only gets on once the other has queued it
        if await both.wait():
            async with aredis.Redis.from_url(URL) as db, asyncio.timeout(5):
                while not await db.xlen(q.JOBS.stream):
                    await asyncio.sleep(0.01)
        return await public(req)

    with_api(test, github=github)


def test_failed_one_can_be_tried_again():
    async def test(db, submit):
        await db.set(STATUS, json.dumps({"status": "failed", "error": "clone failed"}), ex=600)
        code, body = await submit()
        assert (code, body["status"]) == (202, "queued") and "error" not in body
        assert await queued(db) == ["a/b"]

    with_api(test)


def test_renamed_repo_goes_by_its_real_name():
    async def renamed(_):
        return httpx.Response(200, json={"full_name": "New/Name", "private": False, "size": 1})

    async def test(db, submit):
        code, body = await submit("old/name")
        assert (code, body["repo"], body["status"]) == (202, "new/name", "queued")
        assert (await submit("old/name"))[0] == 202
        assert await queued(db) == ["new/name"] and not await db.exists("wrapped:status:old/name:2026")
        await db.set("wrapped:result:new/name:2026", "{}")
        code, body = await submit("old/name")
        assert (code, body["repo"], body["status"]) == (200, "new/name", "done")

    with_api(test, github=renamed)


def test_new_jobs_are_rate_limited_per_client(monkeypatch):
    monkeypatch.setattr(s, "RATE_LIMIT_PER_HOUR", 2)

    async def test(db, submit):
        assert [(await submit(repo))[0] for repo in ("a/one", "a/two", "a/three")] == [202, 202, 429]
        assert (await submit("a/one"))[0] == 202  # already on its way: free
        assert await queued(db) == ["a/one", "a/two"]

    with_api(test)


def test_full_queue_turns_new_jobs_away(monkeypatch):
    monkeypatch.setattr(s, "MAX_QUEUE_DEPTH", 1)

    async def test(db, submit):
        assert [(await submit(repo))[0] for repo in ("a/one", "a/two")] == [202, 503]
        assert await queued(db) == ["a/one"] and not await db.exists("wrapped:status:a/two:2026")

    with_api(test)


def test_too_big_or_private_is_refused(monkeypatch):
    async def meta(req):
        private = req.url.path.endswith("private")
        return httpx.Response(200, json={"full_name": req.url.path[7:], "private": private, "size": s.MAX_REPO_KB + 1})

    async def test(db, submit):
        assert [(await submit(repo))[0] for repo in ("a/big", "a/private")] == [413, 404]
        assert await queued(db) == []

    with_api(test, github=meta)
