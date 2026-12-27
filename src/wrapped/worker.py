"""Worker: take a job from the wrapped:jobs stream, clone, compute, store, clean up.

One job at a time per process. Scale by running more replicas (KEDA on stream length).
"""
from __future__ import annotations

import asyncio
import json
import logging
import os
import shutil
import signal
import subprocess
import tempfile
import time

import redis
import redis.asyncio as aredis

from prometheus_client import start_http_server

from . import enrich as llm
from . import library
from . import media
from . import metrics as m
from . import settings as s
from . import queue as q
from .engine import GIT_ENV, GitError, report

log = logging.getLogger("wrapped.worker")


class PermanentError(Exception):
    """Retrying won't help (repo gone, too big, empty)."""


def clone(repo: str, dest: str) -> None:
    url = f"https://github.com/{repo}.git"
    cmd = ["git", "-c", "credential.helper=", "-c", "core.askPass=", "clone", "--quiet", "--bare",
           "--filter=blob:none", "--single-branch", "--no-tags", url, dest]
    try:
        r = subprocess.run(cmd, capture_output=True, text=True, timeout=s.CLONE_TIMEOUT, env=GIT_ENV)
    except subprocess.TimeoutExpired as e:
        raise RuntimeError("clone timed out") from e
    if r.returncode != 0:
        err = r.stderr.lower()
        if "not found" in err or "authentication" in err or "could not read username" in err:
            raise PermanentError("repository not found or not public")
        raise RuntimeError(f"clone failed: {r.stderr.strip()[:200]}")


def set_status(db: redis.Redis, repo: str, year: int, status: str, ttl: int, **extra) -> None:
    db.set(s.status_key(repo, year), json.dumps({"status": status, **extra}), ex=ttl)


def add_art(db: redis.Redis, repo: str, year: int, result: dict) -> None:
    """Persona art comes after the Wrapped is already playable; patch it into the cached result."""
    t0 = time.monotonic()
    try:
        art = llm.persona_art(result, db)
    except Exception:  # never let the garnish fail a finished Wrapped
        log.exception("persona art failed for %s %s", repo, year)
        art = None
    m.PHASE.labels(phase="art").observe(time.monotonic() - t0)
    m.observe(db, "art_seconds", time.monotonic() - t0)
    _record_tokens(db, "art")
    m.bump(db, "art_generated" if art else "art_failed")
    result["art_status"] = "done" if art else "failed"
    if art:
        result.setdefault("ai", {}).setdefault("persona", {})["art"] = art
    # xx: if it expired while the art was being drawn, leave it gone. Writing it back would keep it forever.
    db.set(s.result_key(repo, year), json.dumps(result), keepttl=True, xx=True)


def _record_tokens(db: redis.Redis, kind: str) -> None:
    tokens = (m.USAGE.get() or {}).get(kind)
    if tokens:
        m.JOB_TOKENS.labels(kind=kind).observe(tokens)
        m.observe(db, f"tokens_{kind}", tokens)


async def prerender(db: aredis.Redis, repo: str, year: int) -> None:
    """Queue the video and the first card's link preview now that the Wrapped is final, so the
    video is rendering while its owner watches the story (the player's warm call is the fallback)."""
    if not media.enabled():
        return
    try:
        await media.request(db, "video", repo, year)
        await media.request(db, "og", repo, year, 0)
    except redis.RedisError:
        log.warning("couldn't queue renders for %s %s", repo, year, exc_info=True)


def run_job(db: redis.Redis, repo: str, year: int) -> None:
    m.USAGE.set({})
    os.makedirs(s.SCRATCH_DIR, exist_ok=True)
    work = tempfile.mkdtemp(prefix="job-", dir=s.SCRATCH_DIR)
    try:
        set_status(db, repo, year, "running", s.JOB_TTL, step="cloning")
        t0 = time.monotonic()
        clone(repo, os.path.join(work, "repo.git"))
        t1 = time.monotonic()
        set_status(db, repo, year, "running", s.JOB_TTL, step="crunching")
        result = report(os.path.join(work, "repo.git"), year, name=repo)
        if not result["totals"]["commits"]:
            raise PermanentError(f"no commits in {year}")
        result["timing"] = {"clone_s": round(t1 - t0, 2), "stats_s": round(time.monotonic() - t1, 2)}
        m.PHASE.labels(phase="clone").observe(t1 - t0)
        m.PHASE.labels(phase="stats").observe(time.monotonic() - t1)
        set_status(db, repo, year, "running", s.JOB_TTL, step="writing")
        t2 = time.monotonic()
        result["copy"] = library.write(result)
        llm.note_misses(result, db)
        ai = llm.enrich(result, db)
        m.PHASE.labels(phase="captions").observe(time.monotonic() - t2)
        if ai:
            result["ai"] = ai
        want_art = bool(llm.API_KEY and llm.ART_MODEL and (ai or {}).get("persona"))
        if want_art:
            result["art_status"] = "pending"  # the player polls until this settles
            result["art_model"] = llm.ART_MODEL
        db.set(s.result_key(repo, year), json.dumps(result), ex=s.RESULT_TTL)
        set_status(db, repo, year, "done", s.RESULT_TTL)
        m.bump(db, "generated")
        m.JOB_SECONDS.observe(time.monotonic() - t0)
        m.observe(db, "job_seconds", time.monotonic() - t0)
        _record_tokens(db, "captions")
        m.saw_repo(db, repo)
        log.info("done %s %s clone=%.1fs stats=%.1fs commits=%d", repo, year, t1 - t0,
                 time.monotonic() - t1, result["totals"]["commits"])
        if want_art:
            add_art(db, repo, year, result)
    finally:
        shutil.rmtree(work, ignore_errors=True)


class Jobs:
    """What the queue's consumer needs to know about making a Wrapped. The job itself is blocking (git,
    LLM calls), so it runs in a thread with its own blocking client, and the queue keeps the event loop."""

    def __init__(self, db: redis.Redis, adb: aredis.Redis):
        self.db, self.adb = db, adb

    def parse(self, fields: dict) -> tuple[str, int, float]:
        return fields["repo"], int(fields["year"]), float(fields.get("enqueued_at") or 0)

    async def handle(self, job, attempt: int) -> None:
        repo, year, enqueued_at = job
        if attempt == 1 and enqueued_at:
            m.QUEUE_WAIT.observe(max(0.0, time.time() - enqueued_at))
            m.observe(self.db, "queue_wait_seconds", max(0.0, time.time() - enqueued_at))
        try:
            await asyncio.to_thread(run_job, self.db, repo, year)
        except (PermanentError, GitError) as e:
            log.info("failed %s %s: %s", repo, year, e)
            set_status(self.db, repo, year, "failed", s.FAILED_TTL, error=str(e))
            m.JOBS.labels(outcome="failed").inc()
            m.bump(self.db, "failed")
            return
        m.JOBS.labels(outcome="done").inc()
        await prerender(self.adb, repo, year)

    async def retrying(self, job) -> None:
        repo, year, _ = job
        set_status(self.db, repo, year, "queued", s.JOB_TTL, step="retrying")
        m.JOBS.labels(outcome="retried").inc()

    async def gave_up(self, job) -> None:
        repo, year, _ = job
        set_status(self.db, repo, year, "failed", s.FAILED_TTL, error="something broke, try again later")
        m.JOBS.labels(outcome="dead").inc()
        m.bump(self.db, "failed")


def consumer(db: redis.Redis, adb: aredis.Redis, name: str, **options) -> q.Consumer:
    return q.Consumer(adb, q.JOBS, name, Jobs(db, adb), max_attempts=s.MAX_ATTEMPTS,
                      claim_idle_ms=s.CLAIM_IDLE_MS, **options)


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    port = int(os.environ.get("METRICS_PORT", 9000))
    if port:
        start_http_server(port)  # Prometheus scrape target while the worker is up

    async def run():
        options = dict(decode_responses=True, health_check_interval=30, socket_timeout=30, socket_connect_timeout=5)
        db, adb = redis.Redis.from_url(s.REDIS_URL, **options), aredis.Redis.from_url(s.REDIS_URL, **options)
        w = consumer(db, adb, os.environ.get("HOSTNAME") or f"worker-{os.getpid()}")

        def stop(*_):  # finish the current job, then exit
            log.info("stopping after the current job")
            w.stopping = True

        loop = asyncio.get_running_loop()
        loop.add_signal_handler(signal.SIGTERM, stop)
        loop.add_signal_handler(signal.SIGINT, stop)
        await w.run()
        await adb.aclose()

    asyncio.run(run())


if __name__ == "__main__":
    main()
