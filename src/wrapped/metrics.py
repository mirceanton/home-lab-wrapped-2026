"""Prometheus metrics, plus durable yearly totals and per-generation stats kept in Dragonfly.

Process counters reset whenever a pod restarts (and workers scale to zero), so the numbers that
must survive the whole year ("how many Wrappeds did we make in 2026?") are also counted in
Dragonfly under wrapped:stats:<year> and a HyperLogLog of unique repos. The api's /metrics
reads those back and exposes them as gauges.

Per-generation values (generation time, tokens per agent, queue wait, queue depth at submit) are
also folded into wrapped:dist:<year> (count/sum hash) and wrapped:dist:<year>:min|max (sorted sets), so exact min, max and average for the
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

RENDERS = Counter("wrapped_renders", "Renders finished by the renderer", ["kind", "outcome"])  # og|video, ok|skipped|retried|failed
RENDER_SECONDS = Histogram("wrapped_render_seconds", "Time to render and upload one file", ["kind"],
                           buckets=(1, 2, 5, 10, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480))
RENDER_FRAMES = Counter("wrapped_render_frames", "Video frames captured (render seconds / frames = time per frame)")
RENDER_QUEUE = Gauge("wrapped_render_queue_depth", "Renders waiting or in flight")
QUEUE_DEPTH = Gauge("wrapped_queue_depth", "Jobs waiting in the stream")
QUEUE_PENDING = Gauge("wrapped_queue_pending", "Jobs claimed by a worker but not finished")
DEAD_LETTERS = Gauge("wrapped_dead_letters", "Jobs and renders in the dead-letter stream")
TOTALS = Gauge("wrapped_year_total", "Durable per-year totals kept in Dragonfly", ["year", "counter"])
DIST = Gauge("wrapped_year_dist", "Durable per-year count/sum/min/max of per-generation values",
             ["year", "metric", "stat"])  # metric: job_seconds|art_seconds|queue_wait_seconds|queue_depth|tokens_<kind>
UNIQUE_REPOS = Gauge("wrapped_year_unique_repos", "Distinct repos wrapped (HyperLogLog estimate)", ["year"])

STATS_PREFIX = "wrapped:stats:"
REPOS_PREFIX = "wrapped:stats-repos:"
DIST_PREFIX = "wrapped:dist:"

# Tokens used by the job running in this context, per kind; the worker sets a fresh dict per job.
USAGE: contextvars.ContextVar[dict | None] = contextvars.ContextVar("wrapped_usage", default=None)

# No Lua here: Dragonfly's EVAL path dies with an illegal instruction on the cluster's CPU
# (Pentium Gold, no AVX). count/sum are hash increments; min/max are sorted sets updated with
# ZADD LT/GT, which only ever lower/raise a member's score, so all of it stays atomic.


def stats_key(year: int | None = None) -> str:
    return f"{STATS_PREFIX}{year or dt.date.today().year}"


def repos_key(year: int | None = None) -> str:
    return f"{REPOS_PREFIX}{year or dt.date.today().year}"


def dist_key(year: int | None = None) -> str:
    return f"{DIST_PREFIX}{year or dt.date.today().year}"


def _observe_pipe(pipe, metric: str, value: float) -> None:
    key = dist_key()
    pipe.hincrby(key, f"{metric}:count", 1)
    pipe.hincrbyfloat(key, f"{metric}:sum", value)
    pipe.zadd(f"{key}:min", {metric: value}, lt=True)
    pipe.zadd(f"{key}:max", {metric: value}, gt=True)


def observe(db, metric: str, value: float) -> None:
    """Fold one per-generation value into this year's durable count/sum/min/max. Never fails the caller."""
    try:
        pipe = db.pipeline(transaction=False)
        _observe_pipe(pipe, metric, float(value))
        pipe.execute()
    except Exception:
        pass


async def observe_async(db, metric: str, value: float) -> None:
    try:
        pipe = db.pipeline(transaction=False)
        _observe_pipe(pipe, metric, float(value))
        await pipe.execute()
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
        year, _, kind = key.removeprefix(DIST_PREFIX).partition(":")
        if kind in ("min", "max"):  # sorted set: member = metric, score = value
            for metric, score in await db.zrange(key, 0, -1, withscores=True):
                metric = metric.decode() if isinstance(metric, bytes) else metric
                DIST.labels(year=year, metric=metric, stat=kind).set(float(score))
            continue
        for field, value in (await db.hgetall(key)).items():
            field = field.decode() if isinstance(field, bytes) else field
            metric, _, stat = field.rpartition(":")
            DIST.labels(year=year, metric=metric, stat=stat).set(float(value))
    async for key in db.scan_iter(match=f"{REPOS_PREFIX}*"):
        key = key.decode() if isinstance(key, bytes) else key
        UNIQUE_REPOS.labels(year=key.removeprefix(REPOS_PREFIX)).set(await db.pfcount(key))
