"""Queue/worker behaviour against a real Redis or Dragonfly (TEST_REDIS_URL), skipped otherwise."""
import os
import time

import pytest
import redis

from wrapped import queue as q
from wrapped import settings as s
from wrapped import worker as w

URL = os.environ.get("TEST_REDIS_URL")
pytestmark = pytest.mark.skipif(not URL, reason="set TEST_REDIS_URL to run")


@pytest.fixture
def db():
    r = redis.Redis.from_url(URL, decode_responses=True, socket_timeout=10)
    r.flushdb()
    q.ensure_group(r)
    yield r
    r.flushdb()


def test_transient_failure_retries_then_dead_letters(db, monkeypatch):
    calls = []

    def boom(_db, repo, year):
        calls.append(repo)
        raise RuntimeError("network blip")

    monkeypatch.setattr(w, "run_job", boom)
    monkeypatch.setattr(s, "MAX_ATTEMPTS", 2)
    monkeypatch.setattr(s, "RETRY_DELAY_S", 0)
    worker = w.Worker(db, "t1", block_ms=100)
    worker.last_claim = time.monotonic()  # skip the reclaim pass
    db.xadd(q.STREAM, q.job_fields("a/b", 2026))
    for _ in range(4):
        job = worker.next_job()
        if job:
            worker.handle(*job)
    assert calls == ["a/b", "a/b"]
    assert db.xlen(q.STREAM) == 0 and db.xlen(q.DEAD) == 1
    assert '"failed"' in db.get(s.status_key("a/b", 2026))


def test_permanent_failure_does_not_retry(db, monkeypatch):
    def gone(*_):
        raise w.PermanentError("repository not found or not public")

    monkeypatch.setattr(w, "run_job", gone)
    worker = w.Worker(db, "t1", block_ms=100)
    worker.last_claim = time.monotonic()
    db.xadd(q.STREAM, q.job_fields("a/gone", 2026))
    worker.handle(*worker.next_job())
    assert db.xlen(q.STREAM) == 0 and db.xlen(q.DEAD) == 0
    assert "not found" in db.get(s.status_key("a/gone", 2026))


def test_job_from_dead_worker_is_reclaimed(db, monkeypatch):
    done = []
    monkeypatch.setattr(w, "run_job", lambda _db, repo, year: done.append(repo))
    monkeypatch.setattr(s, "CLAIM_IDLE_MS", 0)
    db.xadd(q.STREAM, q.job_fields("a/orphan", 2026))
    db.xreadgroup(q.GROUP, "crashed", {q.STREAM: ">"}, count=1)  # taken, never acked
    worker = w.Worker(db, "rescuer", block_ms=100)
    worker.handle(*worker.next_job())
    assert done == ["a/orphan"]
    assert db.xlen(q.STREAM) == 0 and db.xpending(q.STREAM, q.GROUP)["pending"] == 0


def test_delayed_retry_waits(db, monkeypatch):
    done = []
    monkeypatch.setattr(w, "run_job", lambda _db, repo, year: done.append(repo))
    worker = w.Worker(db, "t1", block_ms=100)
    worker.last_claim = time.monotonic()
    db.xadd(q.STREAM, q.job_fields("a/later", 2026, attempt=2, not_before=time.time() + 0.5))
    worker.handle(*worker.next_job())
    assert done == [] and db.xlen(q.STREAM) == 1
    time.sleep(0.6)
    worker.handle(*worker.next_job())
    assert done == ["a/later"] and db.xlen(q.STREAM) == 0


def test_art_is_patched_in_after_done_and_totals_survive(db, monkeypatch):
    from wrapped import enrich as llm
    from wrapped import metrics as m

    art = {"palette": ["#000000", "#ffffff"], "shapes": [], "motion": "pop"}
    monkeypatch.setattr(llm, "persona_art", lambda result, _db: art)
    result = {"totals": {"commits": 3}, "ai": {"persona": {"name": "The Tester", "why": "tests"}},
              "art_status": "pending"}
    db.set(s.result_key("a/b", 2026), "{}", ex=100)
    w.add_art(db, "a/b", 2026, result)
    import json
    stored = json.loads(db.get(s.result_key("a/b", 2026)))
    assert stored["art_status"] == "done"
    assert stored["ai"]["persona"]["art"] == art
    assert 0 < db.ttl(s.result_key("a/b", 2026)) <= 100  # TTL kept
    assert db.hget(m.stats_key(), "art_generated") == "1"

    monkeypatch.setattr(llm, "persona_art", lambda result, _db: (_ for _ in ()).throw(RuntimeError("x")))
    w.add_art(db, "a/b", 2026, dict(result))
    assert json.loads(db.get(s.result_key("a/b", 2026)))["art_status"] == "failed"
    assert db.hget(m.stats_key(), "art_failed") == "1"


def test_tokens_per_generation_are_recorded(db, monkeypatch):
    from wrapped import enrich as llm
    from wrapped import metrics as m

    def fake_art(result, _db):
        m.USAGE.get()["art"] = 900  # what _chat does with the response's usage
        return {"palette": ["#000000", "#ffffff"], "shapes": [], "motion": "pop"}

    monkeypatch.setattr(llm, "persona_art", fake_art)
    db.set(s.result_key("a/b", 2026), "{}", ex=100)
    m.USAGE.set({})
    w.add_art(db, "a/b", 2026, {"ai": {"persona": {}}})
    dist = db.hgetall(m.dist_key())
    assert dist["tokens_art:count"] == "1" and db.zscore(m.dist_key() + ":max", "tokens_art") == 900
    assert dist["art_seconds:count"] == "1"


def test_finished_wrapped_queues_its_video_and_preview_once(db, monkeypatch):
    from wrapped import media

    monkeypatch.setattr(s, "MEDIA_URL", "https://media.example")
    w.prerender(db, "a/b", 2026)
    w.prerender(db, "a/b", 2026)  # a rerun while they're pending queues nothing new
    jobs = [fields for _, fields in db.xrange(media.STREAM)]
    assert jobs == [media.job("video", "a/b", 2026), media.job("og", "a/b", 2026, 0)]

    monkeypatch.setattr(s, "MEDIA_URL", "")
    db.delete(media.STREAM, media.pending_key("c/d", 2026, media.VIDEO))
    w.prerender(db, "c/d", 2026)  # media off: nothing to render into
    assert not db.exists(media.STREAM)
