"""Worker: take a job from the wrapped:jobs stream, clone, compute, store, clean up.

One job at a time per process. Scale by running more replicas (KEDA on stream length).
"""
from __future__ import annotations

import json
import logging
import os
import shutil
import signal
import subprocess
import tempfile
import time

import redis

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
    db.set(s.result_key(repo, year), json.dumps(result), keepttl=True)


def _record_tokens(db: redis.Redis, kind: str) -> None:
    tokens = (m.USAGE.get() or {}).get(kind)
    if tokens:
        m.JOB_TOKENS.labels(kind=kind).observe(tokens)
        m.observe(db, f"tokens_{kind}", tokens)


def prerender(db: redis.Redis, repo: str, year: int) -> None:
    """Queue the video and the first card's link preview now that the Wrapped is final, so the
    video is rendering while its owner watches the story (the player's warm call is the fallback)."""
    if not media.enabled():
        return
    try:
        media.request_sync(db, "video", repo, year)
        media.request_sync(db, "og", repo, year, 0)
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
        prerender(db, repo, year)
    finally:
        shutil.rmtree(work, ignore_errors=True)


class Worker:
    def __init__(self, db: redis.Redis, name: str, block_ms: int = 5000):
        self.db, self.name, self.stopping, self.block_ms = db, name, False, block_ms
        self.last_claim = 0.0

    def next_job(self):
        """A job left behind by a dead worker first (checked every minute), else a new one."""
        if time.monotonic() - self.last_claim > 60:
            self.last_claim = time.monotonic()
            _, claimed, *_ = self.db.xautoclaim(q.STREAM, q.GROUP, self.name, s.CLAIM_IDLE_MS, "0-0", count=1)
            if claimed:
                log.info("took over abandoned job %s", claimed[0][0])
                return claimed[0]
        res = self.db.xreadgroup(q.GROUP, self.name, {q.STREAM: ">"}, count=1, block=self.block_ms)
        return res[0][1][0] if res else None

    def done(self, entry_id) -> None:
        pipe = self.db.pipeline()
        pipe.xack(q.STREAM, q.GROUP, entry_id)
        pipe.xdel(q.STREAM, entry_id)
        pipe.execute()

    def handle(self, entry_id, fields: dict) -> None:
        try:
            repo, year = fields["repo"], int(fields["year"])
            attempt = int(fields.get("attempt", 1))
            not_before = float(fields.get("not_before", 0))
        except (KeyError, ValueError):
            log.warning("malformed job %s: %r", entry_id, fields)
            self.db.xadd(q.DEAD, {"reason": "malformed", **fields}, maxlen=1000, approximate=True)
            return self.done(entry_id)

        wait = not_before - time.time()
        if wait > 0:  # a delayed retry: put it back at the end rather than sleeping on it
            self.db.xadd(q.STREAM, fields, maxlen=q.MAXLEN, approximate=True)
            self.done(entry_id)
            time.sleep(min(wait, 1))
            return

        enqueued_at = float(fields.get("enqueued_at", 0) or 0)
        if attempt == 1 and enqueued_at:
            m.QUEUE_WAIT.observe(max(0.0, time.time() - enqueued_at))
            m.observe(self.db, "queue_wait_seconds", max(0.0, time.time() - enqueued_at))
        try:
            run_job(self.db, repo, year)
            m.JOBS.labels(outcome="done").inc()
        except (PermanentError, GitError) as e:
            log.info("failed %s %s: %s", repo, year, e)
            set_status(self.db, repo, year, "failed", s.FAILED_TTL, error=str(e))
            m.JOBS.labels(outcome="failed").inc()
            m.bump(self.db, "failed")
        except Exception:  # transient: retry later, then dead-letter
            log.exception("error %s %s (attempt %d)", repo, year, attempt)
            if attempt < s.MAX_ATTEMPTS:
                set_status(self.db, repo, year, "queued", s.JOB_TTL, step="retrying")
                self.db.xadd(q.STREAM, q.job_fields(repo, year, attempt + 1, time.time() + s.RETRY_DELAY_S),
                             maxlen=q.MAXLEN, approximate=True)
                m.JOBS.labels(outcome="retried").inc()
            else:
                m.JOBS.labels(outcome="dead").inc()
                m.bump(self.db, "failed")
                set_status(self.db, repo, year, "failed", s.FAILED_TTL, error="something broke, try again later")
                self.db.xadd(q.DEAD, {"reason": "max attempts", **fields}, maxlen=1000, approximate=True)
        self.done(entry_id)

    def run(self) -> None:
        q.ensure_group(self.db)
        log.info("worker %s ready on %s", self.name, q.STREAM)
        while not self.stopping:
            try:
                job = self.next_job()
                if job:
                    self.handle(*job)
            except (redis.ConnectionError, redis.TimeoutError) as e:
                # Dragonfly restarted or the network blipped: anything we held stays pending
                # and gets reclaimed, so just back off and carry on.
                log.warning("redis unavailable (%s), retrying in 5 s", e)
                time.sleep(5)
                try:
                    q.ensure_group(self.db)
                except redis.RedisError:
                    pass


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    db = redis.Redis.from_url(s.REDIS_URL, decode_responses=True, health_check_interval=30,
                             socket_timeout=30, socket_connect_timeout=5)
    w = Worker(db, os.environ.get("HOSTNAME") or f"worker-{os.getpid()}")
    port = int(os.environ.get("METRICS_PORT", 9000))
    if port:
        start_http_server(port)  # Prometheus scrape target while the worker is up

    def stop(*_):  # finish the current job, then exit
        log.info("stopping after the current job")
        w.stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    w.run()


if __name__ == "__main__":
    main()
