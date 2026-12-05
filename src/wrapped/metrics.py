"""Prometheus metrics, plus durable yearly totals and per-generation stats kept in Dragonfly.

Process counters reset whenever a pod restarts (and workers scale to zero), so the numbers that
must survive the whole year ("how many Wrappeds did we make in 2026?") are also counted in
Dragonfly under wrapped:stats:<year> and a HyperLogLog of unique repos. The api's /metrics
reads those back and exposes them as gauges.

Per-generation values (generation time, tokens per agent, queue wait, queue depth at submit) are
also folded into wrapped:dist:<year> as count/sum/min/max, so exact min, max and average for the
year survive restarts too. Percentiles come from the histograms, which VictoriaMetrics keeps.
"""
from __future__ import annotations

import contextvars
import datetime as dt

from prometheus_client import Counter, Gauge, Histogram

JOBS = Counter("wrapped_jobs", "Jobs finished by the worker", ["outcome"])  # done|failed|retried|dead
PHASE = Histogram("wrapped_job_phase_seconds", "Time spent per job phase", ["phase"],  # clone|stats|captions|art
                  buckets=(0.5, 1, 2, 5, 10, 20, 45, 90, 180))
QUEUE_WAIT = Histogram("wrapped_queue_wait_seconds", "Time from submit to a worker picking the job up",
                       buckets=(0.5, 1, 2, 5, 10, 30, 60, 120, 300, 600))
LLM_CALLS = Counter("wrapped_llm_calls", "LLM calls", ["kind", "model", "outcome"])  # ok|error|skipped
LLM_TOKENS = Counter("wrapped_llm_tokens", "LLM tokens used", ["kind", "model"])
JOB_SECONDS = Histogram("wrapped_job_seconds", "Generation time per Wrapped: clone to playable (art excluded)",
                        buckets=(2, 5, 10, 15, 20, 30, 45, 60, 90, 120, 180, 300))
JOB_TOKENS = Histogram("wrapped_job_llm_tokens", "LLM tokens used per generation", ["kind"],  # captions|art
                       buckets=(100, 250, 500, 750, 1000, 1500, 2000, 3000, 5000, 10000))
REQUESTS = Counter("wrapped_requests", "POST /api/wrapped outcomes", ["result"])

QUEUE_DEPTH = Gauge("wrapped_queue_depth", "Jobs waiting in the stream")
QUEUE_PENDING = Gauge("wrapped_queue_pending", "Jobs claimed by a worker but not finished")
DEAD_LETTERS = Gauge("wrapped_dead_letters", "Jobs in the dead-letter stream")
TOTALS = Gauge("wrapped_year_total", "Durable per-year totals kept in Dragonfly", ["year", "counter"])
DIST = Gauge("wrapped_year_dist", "Durable per-year count/sum/min/max of per-generation values",
             ["year", "metric", "stat"])  # metric: job_seconds|art_seconds|queue_wait_seconds|queue_depth|tokens_<kind>
UNIQUE_REPOS = Gauge("wrapped_year_unique_repos", "Distinct repos wrapped (HyperLogLog estimate)", ["year"])

STATS_PREFIX = "wrapped:stats:"
REPOS_PREFIX = "wrapped:stats-repos:"
DIST_PREFIX = "wrapped:dist:"

# Tokens used by the job running in this context, per kind; the worker sets a fresh dict per job.
USAGE: contextvars.ContextVar[dict | None] = contextvars.ContextVar("wrapped_usage", default=None)

# count/sum/min/max in one round trip, atomically
_OBSERVE = """
local k, f, v = KEYS[1], ARGV[1], tonumber(ARGV[2])
redis.call('HINCRBY', k, f .. ':count', 1)
redis.call('HINCRBYFLOAT', k, f .. ':sum', ARGV[2])
local lo = tonumber(redis.call('HGET', k, f .. ':min'))
if not lo or v < lo then redis.call('HSET', k, f .. ':min', ARGV[2]) end
local hi = tonumber(redis.call('HGET', k, f .. ':max'))
if not hi or v > hi then redis.call('HSET', k, f .. ':max', ARGV[2]) end
return 1
"""


def stats_key(year: int | None = None) -> str:
    return f"{STATS_PREFIX}{year or dt.date.today().year}"


def repos_key(year: int | None = None) -> str:
    return f"{REPOS_PREFIX}{year or dt.date.today().year}"


def dist_key(year: int | None = None) -> str:
    return f"{DIST_PREFIX}{year or dt.date.today().year}"


def observe(db, metric: str, value: float) -> None:
    """Fold one per-generation value into this year's durable count/sum/min/max. Never fails the caller."""
    try:
        db.eval(_OBSERVE, 1, dist_key(), metric, repr(float(value)))
    except Exception:
        pass


async def observe_async(db, metric: str, value: float) -> None:
    try:
        await db.eval(_OBSERVE, 1, dist_key(), metric, repr(float(value)))
    except Exception:
        pass


def bump(db, counter: str, by: int = 1) -> None:
    """Durable counter for the current calendar year. Never fails the caller."""
    try:
        db.hincrby(stats_key(), counter, by)
    except Exception:  # metrics must never break a job
        pass


def saw_repo(db, repo: str) -> None:
    try:
        db.pfadd(repos_key(), repo)
    except Exception:
        pass


async def refresh_async(db, stream: str, group: str, dead: str) -> None:
    """Pull queue state and durable totals into the gauges (api, at scrape time)."""
    QUEUE_DEPTH.set(await db.xlen(stream))
    try:
        QUEUE_PENDING.set((await db.xpending(stream, group)).get("pending", 0))
    except Exception:
        pass
    DEAD_LETTERS.set(await db.xlen(dead))
    async for key in db.scan_iter(match=f"{STATS_PREFIX}*"):
        key = key.decode() if isinstance(key, bytes) else key
        year = key.removeprefix(STATS_PREFIX)
        for field, value in (await db.hgetall(key)).items():
            field = field.decode() if isinstance(field, bytes) else field
            TOTALS.labels(year=year, counter=field).set(int(value))
    async for key in db.scan_iter(match=f"{DIST_PREFIX}*"):
        key = key.decode() if isinstance(key, bytes) else key
        year = key.removeprefix(DIST_PREFIX)
        for field, value in (await db.hgetall(key)).items():
            field = field.decode() if isinstance(field, bytes) else field
            metric, _, stat = field.rpartition(":")
            DIST.labels(year=year, metric=metric, stat=stat).set(float(value))
    async for key in db.scan_iter(match=f"{REPOS_PREFIX}*"):
        key = key.decode() if isinstance(key, bytes) else key
        UNIQUE_REPOS.labels(year=key.removeprefix(REPOS_PREFIX)).set(await db.pfcount(key))
