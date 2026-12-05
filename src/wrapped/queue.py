"""Job queue on Redis Streams (Dragonfly in production, plain Redis works too).

wrapped:jobs   stream, consumer group "workers". Each entry: repo, year, attempt, not_before.
               Workers XACK + XDEL when done, so XLEN == queued + in flight. That is also
               what KEDA's redis-streams scaler (streamLength) scales the workers on.
wrapped:dead   jobs that failed MAX_ATTEMPTS times (capped, for debugging).

A worker that dies mid-job leaves its entry pending; other workers take it over with
XAUTOCLAIM once it has been idle longer than CLAIM_IDLE_MS.
"""
from . import settings as s

STREAM = "wrapped:jobs"
DEAD = "wrapped:dead"
GROUP = "workers"


def ensure_group(db, stream: str = STREAM, group: str = GROUP) -> None:
    try:
        db.xgroup_create(stream, group, id="0", mkstream=True)
    except Exception as e:  # BUSYGROUP: already there
        if "BUSYGROUP" not in str(e):
            raise


async def ensure_group_async(db, stream: str = STREAM, group: str = GROUP) -> None:
    try:
        await db.xgroup_create(stream, group, id="0", mkstream=True)
    except Exception as e:
        if "BUSYGROUP" not in str(e):
            raise


async def enqueue_async(db, fields: dict) -> None:
    """XADD a job. If the stream is gone (Dragonfly wiped or restarted empty), recreate the
    consumer group first: KEDA reads lag from it, so without it workers never scale up from 0."""
    if not await db.exists(STREAM):
        await ensure_group_async(db)
    await db.xadd(STREAM, fields, maxlen=MAXLEN, approximate=True)


def job_fields(repo: str, year: int, attempt: int = 1, not_before: float = 0, enqueued_at: float = 0) -> dict:
    return {"repo": repo, "year": str(year), "attempt": str(attempt), "not_before": str(not_before),
            "enqueued_at": str(enqueued_at)}


MAXLEN = s.MAX_QUEUE_DEPTH * 4  # hard cap on the stream, far above the API's soft cap
