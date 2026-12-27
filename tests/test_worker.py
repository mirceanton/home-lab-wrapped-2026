"""Worker behaviour against a real Redis or Dragonfly (TEST_REDIS_URL), skipped otherwise."""
import asyncio
import json
import os
import subprocess
import time

import pytest
import redis
import redis.asyncio as aredis

from wrapped import queue as q
from wrapped import settings as s
from wrapped import worker as w
from wrapped.record import Record
from test_engine import commit

URL = os.environ.get("TEST_REDIS_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_REDIS_URL to run")


@pytest.fixture
def db():
    r = redis.Redis.from_url(URL, decode_responses=True, socket_timeout=10)
    r.flushdb()
    yield r
    r.flushdb()


def consume(db, steps: int = 1, reclaim: bool = False, **options) -> None:
    """Run the worker's consumer for a few steps."""
    async def run():
        adb = aredis.Redis.from_url(URL, decode_responses=True, socket_timeout=10)
        await q.JOBS.ensure_group(adb)
        worker = w.consumer(db, adb, "t1", block_ms=50, **options)
        if not reclaim:
            worker.last_claim = time.monotonic()
        for _ in range(steps):
            await worker.step()
        await adb.aclose()

    asyncio.run(run())


def crash(db) -> dict:
    """A worker takes the next job and is never heard of again. Returns the job."""
    try:
        db.xgroup_create(q.JOBS.stream, q.JOBS.group, id="0", mkstream=True)
    except redis.ResponseError:
        pass
    return db.xreadgroup(q.JOBS.group, "crashed", {q.JOBS.stream: ">"}, count=1)[0][1][0][1]


def test_transient_failure_retries_then_dead_letters(db, monkeypatch):
    calls = []

    def boom(_db, repo, year):
        calls.append(repo)
        raise RuntimeError("network blip")

    monkeypatch.setattr(w, "run_job", boom)
    monkeypatch.setattr(s, "MAX_ATTEMPTS", 2)
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)
    db.xadd(q.JOBS.stream, q.job_fields("a/b", 2026))
    consume(db, steps=4)
    assert calls == ["a/b", "a/b"]
    assert db.xlen(q.JOBS.stream) == 0 and db.xlen(q.DEAD) == 1
    assert '"failed"' in db.get("wrapped:status:a/b:2026")


def test_permanent_failure_does_not_retry(db, monkeypatch):
    def gone(*_):
        raise w.PermanentError("repository not found or not public")

    monkeypatch.setattr(w, "run_job", gone)
    db.xadd(q.JOBS.stream, q.job_fields("a/gone", 2026))
    consume(db)
    assert db.xlen(q.JOBS.stream) == 0 and db.xlen(q.DEAD) == 0
    assert "not found" in db.get("wrapped:status:a/gone:2026")


def test_job_from_dead_worker_is_reclaimed(db, monkeypatch):
    done = []
    monkeypatch.setattr(w, "run_job", lambda _db, repo, year: done.append(repo))
    monkeypatch.setattr(s, "CLAIM_IDLE_MS", 0)
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)
    db.xadd(q.JOBS.stream, {"repo": "a/orphan", "year": "2026"})  # only what every entry has ever had
    crash(db)
    consume(db, reclaim=True)
    assert done == ["a/orphan"]
    assert db.xlen(q.JOBS.stream) == 0 and db.xpending(q.JOBS.stream, q.JOBS.group)["pending"] == 0


def test_job_that_kills_its_worker_is_dead_lettered(db, monkeypatch):
    monkeypatch.setattr(w, "run_job", lambda *_: pytest.fail("the rescuer must not run a job that's out of attempts"))
    monkeypatch.setattr(s, "CLAIM_IDLE_MS", 0)
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)
    db.xadd(q.JOBS.stream, q.job_fields("a/bomb", 2026))
    attempts = []
    for attempt in (1, 2, 3):
        attempts.append(crash(db)["attempt"])
        assert db.xlen(q.JOBS.stream) == 1  # still counted while it's in flight

        async def rescue():
            adb = aredis.Redis.from_url(URL, decode_responses=True)
            await w.consumer(db, adb, "rescuer").take_over()
            await adb.aclose()

        asyncio.run(rescue())
        assert ('"retrying"' if attempt < 3 else '"failed"') in db.get("wrapped:status:a/bomb:2026")
    assert attempts == ["1", "2", "3"]
    assert db.xlen(q.JOBS.stream) == 0 and db.xpending(q.JOBS.stream, q.JOBS.group)["pending"] == 0
    [(_, dead)] = db.xrange(q.DEAD)
    assert (dead["repo"], dead["reason"], dead["stream"]) == ("a/bomb", "abandoned", q.JOBS.stream)


def test_malformed_job_is_dead_lettered_at_once(db, monkeypatch):
    monkeypatch.setattr(w, "run_job", lambda *_: pytest.fail("nothing to run"))
    db.xadd(q.JOBS.stream, {"repo": "a/b", "year": "soon"})
    db.xadd(q.JOBS.stream, {"year": "2026"})
    consume(db, steps=2)
    assert db.xlen(q.JOBS.stream) == 0
    assert [fields["reason"] for _, fields in db.xrange(q.DEAD)] == ["malformed", "malformed"]


def test_delayed_retry_waits(db, monkeypatch):
    done = []
    monkeypatch.setattr(w, "run_job", lambda _db, repo, year: done.append(repo))
    db.xadd(q.JOBS.stream, q.job_fields("a/later", 2026, attempt=2, not_before=time.time() + 0.5))
    consume(db)
    assert done == [] and db.xlen(q.JOBS.stream) == 1
    time.sleep(0.6)
    consume(db)
    assert done == ["a/later"] and db.xlen(q.JOBS.stream) == 0


def test_art_is_patched_in_after_done_and_totals_survive(db, monkeypatch):
    from wrapped import enrich as llm
    from wrapped import metrics as m

    art = {"palette": ["#000000", "#ffffff"], "shapes": [], "motion": "pop"}
    monkeypatch.setattr(llm, "persona_art", lambda result, _db: art)
    result = {"totals": {"commits": 3}, "ai": {"persona": {"name": "The Tester", "why": "tests"}},
              "art_status": "pending"}
    db.set("wrapped:result:a/b:2026", "{}", ex=100)
    w.add_art(db, "a/b", 2026, result)
    stored = json.loads(db.get("wrapped:result:a/b:2026"))
    assert stored["art_status"] == "done"
    assert stored["ai"]["persona"]["art"] == art
    assert 0 < db.ttl("wrapped:result:a/b:2026") <= 100  # TTL kept
    assert db.hget(m.stats_key(), "art_generated") == "1"

    monkeypatch.setattr(llm, "persona_art", lambda result, _db: (_ for _ in ()).throw(RuntimeError("x")))
    w.add_art(db, "a/b", 2026, dict(result))
    assert json.loads(db.get("wrapped:result:a/b:2026"))["art_status"] == "failed"
    assert db.hget(m.stats_key(), "art_failed") == "1"


def test_art_does_not_bring_back_an_expired_result(db, monkeypatch):
    from wrapped import enrich as llm

    def slow_art(result, _db):
        db.delete("wrapped:result:a/b:2026")  # it expired while the art was being drawn
        return {"palette": ["#000000", "#ffffff"], "shapes": [], "motion": "pop"}

    monkeypatch.setattr(llm, "persona_art", slow_art)
    db.set("wrapped:result:a/b:2026", "{}", ex=100)
    w.add_art(db, "a/b", 2026, {"ai": {"persona": {}}, "art_status": "pending"})
    assert not db.exists("wrapped:result:a/b:2026")


def test_tokens_per_generation_are_recorded(db, monkeypatch):
    from wrapped import enrich as llm
    from wrapped import metrics as m

    def fake_art(result, _db):
        m.USAGE.get()["art"] = 900  # what _chat does with the response's usage
        return {"palette": ["#000000", "#ffffff"], "shapes": [], "motion": "pop"}

    monkeypatch.setattr(llm, "persona_art", fake_art)
    db.set("wrapped:result:a/b:2026", "{}", ex=100)
    m.USAGE.set({})
    w.add_art(db, "a/b", 2026, {"ai": {"persona": {}}})
    dist = db.hgetall(m.dist_key())
    assert dist["tokens_art:count"] == "1" and db.zscore(m.dist_key() + ":max", "tokens_art") == 900
    assert dist["art_seconds:count"] == "1"


def test_finished_wrapped_queues_its_video_and_preview_once(db, monkeypatch):
    from wrapped import media

    def prerender(repo, year):
        async def run():
            adb = aredis.Redis.from_url(URL)
            await w.prerender(adb, repo, year)
            await adb.aclose()

        asyncio.run(run())

    monkeypatch.setattr(s, "MEDIA_URL", "https://media.example")
    prerender("a/b", 2026)
    prerender("a/b", 2026)  # a rerun while they're pending queues nothing new
    jobs = [fields for _, fields in db.xrange(media.RENDERS.stream)]
    assert jobs == [media.job("video", "a/b", 2026), media.job("og", "a/b", 2026, 0)]

    monkeypatch.setattr(s, "MEDIA_URL", "")
    db.delete(media.RENDERS.stream, media.pending_key("c/d", 2026, media.VIDEO))
    prerender("c/d", 2026)  # media off: nothing to render into
    assert not db.exists(media.RENDERS.stream)


def test_worker_queues_the_renders_once_the_job_is_done(db, monkeypatch):
    from wrapped import media

    monkeypatch.setattr(s, "MEDIA_URL", "https://media.example")
    monkeypatch.setattr(w, "run_job", lambda *_: None)
    db.xadd(q.JOBS.stream, q.job_fields("a/b", 2026))
    consume(db)
    assert [f["kind"] for _, f in db.xrange(media.RENDERS.stream)] == ["video", "og"]


# --- run_job, start to finish on a local repo ---

ART = {"palette": ["#000000", "#ffffff"], "shapes": [], "motion": "pop"}
RESULT, STATUS = "wrapped:result:a/b:2026", "wrapped:status:a/b:2026"


@pytest.fixture
def local_repo(tmp_path, monkeypatch):
    """What `clone` finds instead of GitHub: one commit in 2026. LLM off."""
    from wrapped import enrich as llm

    origin = str(tmp_path / "origin")
    subprocess.run(["git", "init", "-q", origin], check=True)
    commit(origin, ["kubernetes/apps/media/plex/ks.yaml"], "Me", "2026-03-02T12:00:00+00:00")
    monkeypatch.setattr(w, "clone", lambda _repo, dest: subprocess.run(
        ["git", "clone", "-q", "--bare", origin, dest], check=True))
    monkeypatch.setattr(s, "SCRATCH_DIR", str(tmp_path / "scratch"))
    monkeypatch.setattr(llm, "enrich", lambda *_: None)
    monkeypatch.setattr(llm, "API_KEY", "")
    yield
    assert os.listdir(tmp_path / "scratch") == []  # the clone never stays behind


def test_run_job_stores_a_finished_wrapped(db, local_repo, monkeypatch):
    steps = []
    progress = Record.progress
    monkeypatch.setattr(Record, "progress", lambda self, step: (progress(self, step), steps.append(
        json.loads(db.get(STATUS)))))
    w.run_job(db, "a/b", 2026)
    assert steps == [{"status": "running", "step": step} for step in ("cloning", "crunching", "writing")]
    result = json.loads(db.get(RESULT))
    assert (result["repo"], result["year"], result["totals"]["commits"]) == ("a/b", 2026, 1)
    assert result["copy"]["persona"]["name"] and set(result["timing"]) == {"clone_s", "stats_s"}
    assert "art_status" not in result and "ai" not in result
    assert json.loads(db.get(STATUS)) == {"status": "done"}
    assert 0 < db.ttl(RESULT) <= s.RESULT_TTL and 0 < db.ttl(STATUS) <= s.RESULT_TTL


def test_job_for_a_year_without_commits_fails(db, local_repo):
    db.xadd(q.JOBS.stream, q.job_fields("a/b", 2025))
    consume(db)
    assert json.loads(db.get("wrapped:status:a/b:2025")) == {"status": "failed", "error": "no commits in 2025"}
    assert 0 < db.ttl("wrapped:status:a/b:2025") <= s.FAILED_TTL
    assert not db.exists("wrapped:result:a/b:2025") and db.xlen(q.JOBS.stream) == 0


def test_run_job_is_playable_before_its_art_lands(db, local_repo, monkeypatch):
    from wrapped import enrich as llm

    seen = {}

    def art(_result, _db):
        seen.update(json.loads(db.get(RESULT)), status=json.loads(db.get(STATUS))["status"])
        return ART

    monkeypatch.setattr(llm, "API_KEY", "key")
    monkeypatch.setattr(llm, "ART_MODEL", "painter")
    monkeypatch.setattr(llm, "enrich", lambda *_: {"persona": {"name": "The Tester", "why": "tests"}})
    monkeypatch.setattr(llm, "persona_art", art)
    w.run_job(db, "a/b", 2026)
    assert (seen["status"], seen["art_status"], seen["art_model"]) == ("done", "pending", "painter")
    result = json.loads(db.get(RESULT))
    assert result["art_status"] == "done"
    assert result["ai"]["persona"] == {"name": "The Tester", "why": "tests", "art": ART}


def test_waiting_for_the_art_to_settle(db):
    async def settled(**options):
        async with aredis.Redis.from_url(URL) as adb:
            return await Record(adb, "a/b", 2026).settled(**options)

    async def lands_later():
        waiting = asyncio.create_task(settled(poll=0.02))
        await asyncio.sleep(0.1)
        assert not waiting.done()
        Record(db, "a/b", 2026).settle_art({"totals": {}}, None)
        return await waiting

    assert asyncio.run(settled()) is None  # expired, or never there
    Record(db, "a/b", 2026).finish({"totals": {}}, art_model="painter")
    assert asyncio.run(settled(timeout=0, poll=0))["art_status"] == "pending"  # not forever
    assert asyncio.run(lands_later())["art_status"] == "failed"
