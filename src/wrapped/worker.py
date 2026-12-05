"""Worker: consume wrapped.jobs, clone, compute, store, clean up.

One job at a time per process (prefetch 1). Scale by running more replicas.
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

import pika
import redis

from . import settings as s
from .broker import declare_pika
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


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    db = redis.Redis.from_url(s.REDIS_URL)
    params = pika.URLParameters(s.AMQP_URL)
    params.heartbeat = 600  # a clone + stats run must not starve the heartbeat
    conn = pika.BlockingConnection(params)
    ch = conn.channel()
    declare_pika(ch)
    ch.basic_qos(prefetch_count=1)

    def on_message(ch, method, props, body):
        attempt = int((props.headers or {}).get("x-attempt", 1))
        try:
            job = json.loads(body)
            repo, year = job["repo"], int(job["year"])
        except (ValueError, KeyError, TypeError):
            log.warning("malformed job, dead-lettering: %r", body[:200])
            ch.basic_nack(method.delivery_tag, requeue=False)
            return
        try:
            run_job(db, repo, year)
        except (PermanentError, GitError) as e:
            log.info("failed %s %s: %s", repo, year, e)
            set_status(db, repo, year, "failed", s.FAILED_TTL, error=str(e))
        except Exception as e:  # transient: retry with delay, then dead-letter
            log.exception("error %s %s (attempt %d)", repo, year, attempt)
            if attempt < s.MAX_ATTEMPTS:
                set_status(db, repo, year, "queued", s.JOB_TTL, step="retrying")
                ch.basic_publish(s.EXCHANGE, "retry", body, pika.BasicProperties(
                    delivery_mode=2, content_type="application/json",
                    headers={"x-attempt": attempt + 1}))
            else:
                set_status(db, repo, year, "failed", s.FAILED_TTL, error="something broke, try again later")
                ch.basic_nack(method.delivery_tag, requeue=False)
                return
        ch.basic_ack(method.delivery_tag)

    def stop(*_):
        ch.stop_consuming()

    signal.signal(signal.SIGTERM, stop)
    signal.signal(signal.SIGINT, stop)
    ch.basic_consume(s.QUEUE, on_message)
    log.info("worker ready, consuming %s", s.QUEUE)
    ch.start_consuming()
    conn.close()


if __name__ == "__main__":
    main()
