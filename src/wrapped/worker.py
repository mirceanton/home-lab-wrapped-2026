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

from . import settings as s
from . import queue as q
from .engine import GIT_ENV, GitError, report
from .enrich import enrich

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


def run_job(db: redis.Redis, repo: str, year: int) -> None:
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
        set_status(db, repo, year, "running", s.JOB_TTL, step="writing")
        ai = enrich(result, db)
        if ai:
            result["ai"] = ai
        db.set(s.result_key(repo, year), json.dumps(result), ex=s.RESULT_TTL)
        set_status(db, repo, year, "done", s.RESULT_TTL)
        log.info("done %s %s clone=%.1fs stats=%.1fs commits=%d", repo, year, t1 - t0,
                 time.monotonic() - t1, result["totals"]["commits"])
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

        try:
            run_job(self.db, repo, year)
        except (PermanentError, GitError) as e:
            log.info("failed %s %s: %s", repo, year, e)
            set_status(self.db, repo, year, "failed", s.FAILED_TTL, error=str(e))
        except Exception:  # transient: retry later, then dead-letter
            log.exception("error %s %s (attempt %d)", repo, year, attempt)
            if attempt < s.MAX_ATTEMPTS:
                set_status(self.db, repo, year, "queued", s.JOB_TTL, step="retrying")
                self.db.xadd(q.STREAM, q.job_fields(repo, year, attempt + 1, time.time() + s.RETRY_DELAY_S),
                             maxlen=q.MAXLEN, approximate=True)
            else:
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

    def stop(*_):  # finish the current job, then exit
        log.info("stopping after the current job")
        w.stopping = True

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    w.run()


if __name__ == "__main__":
    main()
