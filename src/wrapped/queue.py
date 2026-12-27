"""Job queues on Redis Streams (Dragonfly in production, plain Redis works too).

wrapped:jobs     consumer group "workers", {repo, year, attempt, not_before, enqueued_at}: Wrappeds to make
wrapped:renders  consumer group "renderers", {kind, repo, year, card}: files to render (see media.py)
wrapped:dead     entries of either stream that were malformed or used up their attempts (capped, for debugging)

Finished entries are XACKed + XDELed, so XLEN == queued + in flight. That is also what KEDA's
redis-streams scaler scales the workers on (the renderers scale on the group's lag).

Both streams follow the same rules, all of them here:
- A handler that raises gets another try after RETRY_DELAY_S, up to the consumer's max_attempts, then the
  entry is dead-lettered. `attempt` and `not_before` on the entry carry that; missing means a first try, now.
- A consumer that dies mid-job leaves its entry pending. Once it has been idle for claim_idle_ms another
  consumer takes it over (XAUTOCLAIM) and counts it as a failed attempt. So a job that kills whatever
  runs it (out of memory, say) runs out of attempts like any other.
- An entry leaves the stream in the same MULTI that puts its retry or dead letter in, so a crash in
  between can't lose it.
- Redis going away or coming back empty is waited out, and the group recreated.
"""
from __future__ import annotations

import asyncio
import logging
import time
from dataclasses import dataclass

import redis

from . import settings as s

log = logging.getLogger("wrapped.queue")

DEAD = "wrapped:dead"
CLAIM_EVERY_S = 60


@dataclass(frozen=True)
class Queue:
    stream: str
    group: str
    maxlen: int  # hard cap on the stream

    async def ensure_group(self, db) -> None:
        try:
            await db.xgroup_create(self.stream, self.group, id="0", mkstream=True)
        except redis.ResponseError as e:  # BUSYGROUP: already there
            if "BUSYGROUP" not in str(e):
                raise

    async def add(self, db, fields: dict) -> None:
        """The group first, in case Dragonfly came back empty: KEDA reads lag from it, so without it
        nothing ever scales up from 0."""
        await self.ensure_group(db)
        await db.xadd(self.stream, fields, maxlen=self.maxlen, approximate=True)


JOBS = Queue("wrapped:jobs", "workers", s.MAX_QUEUE_DEPTH * 4)  # far above the API's soft cap


def job_fields(repo: str, year: int, attempt: int = 1, not_before: float = 0, enqueued_at: float = 0) -> dict:
    return {"repo": repo, "year": str(year), "attempt": str(attempt), "not_before": str(not_before),
            "enqueued_at": str(enqueued_at)}


def _text(v):
    return v.decode() if isinstance(v, bytes) else v


class Consumer:
    """Takes entries off a queue one at a time and gives them to `work`, which has:

    parse(fields) -> job               KeyError or ValueError if the entry is malformed
    async handle(job, attempt)         returns when there's nothing left to do, raises to get another try
    async retrying(job)                it will be tried again (it raised, or its consumer died)
    async gave_up(job)                 it won't: that was the last attempt
    """

    def __init__(self, db, queue: Queue, name: str, work, *, max_attempts: int, claim_idle_ms: int,
                 block_ms: int = 5000):
        self.db, self.queue, self.name, self.work = db, queue, name, work
        self.max_attempts, self.claim_idle_ms, self.block_ms = max_attempts, claim_idle_ms, block_ms
        self.stopping = False
        self.backoff_s = 5
        self.last_claim = float("-inf")

    async def run(self) -> None:
        """Until `stopping` is set; the job in hand is finished first."""
        ready = False
        while not self.stopping:
            try:
                if not ready:
                    await self.queue.ensure_group(self.db)
                    log.info("%s ready on %s", self.name, self.queue.stream)
                    ready = True
                await self.step()
            except redis.RedisError as e:
                # Dragonfly restarted (maybe empty: NOGROUP) or the network blipped: anything we held
                # stays pending and gets taken over, so just back off and carry on.
                log.warning("redis trouble (%s), retrying in %s s", e, self.backoff_s)
                ready = False
                await asyncio.sleep(self.backoff_s)

    async def step(self) -> bool:
        """Handle one entry, if one turns up within block_ms. Every minute, take over abandoned ones first."""
        if time.monotonic() - self.last_claim > CLAIM_EVERY_S:
            self.last_claim = time.monotonic()
            await self.take_over()
        res = await self.db.xreadgroup(self.queue.group, self.name, {self.queue.stream: ">"}, count=1,
                                       block=self.block_ms)
        if not res:
            return False
        await self.deliver(*res[0][1][0])
        return True

    async def take_over(self) -> None:
        _, entries, *_ = await self.db.xautoclaim(self.queue.stream, self.queue.group, self.name,
                                                  self.claim_idle_ms, "0-0", count=100)
        for entry_id, fields in entries:
            log.warning("took over abandoned entry %s: %r", entry_id, fields)
            await self.deliver(entry_id, fields, abandoned=True)

    async def deliver(self, entry_id, fields: dict, abandoned: bool = False) -> None:
        fields = {_text(k): _text(v) for k, v in (fields or {}).items()}
        try:
            job = self.work.parse(fields)
            attempt = int(fields.get("attempt", 1))
            wait = float(fields.get("not_before", 0)) - time.time()
        except (KeyError, ValueError):
            log.warning("malformed entry %s: %r", entry_id, fields)
            return await self.bury(entry_id, fields, "malformed")
        if abandoned:
            return await self.failed(entry_id, fields, job, attempt, "abandoned")
        if wait > 0:  # a delayed retry: put it back at the end rather than sleeping on it
            await self.requeue(entry_id, fields)
            await asyncio.sleep(min(wait, 1))
            return
        try:
            await self.work.handle(job, attempt)
        except Exception:
            log.exception("%s: attempt %d failed: %r", self.queue.stream, attempt, fields)
            return await self.failed(entry_id, fields, job, attempt, "max attempts")
        await self.leave(self.db.pipeline(), entry_id)

    async def failed(self, entry_id, fields: dict, job, attempt: int, reason: str) -> None:
        # `work` hears about it first: if we die in between, the entry is still pending and this runs again.
        if attempt < self.max_attempts:
            await self.work.retrying(job)
            await self.requeue(entry_id, {**fields, "attempt": str(attempt + 1),
                                          "not_before": str(time.time() + s.RETRY_DELAY_S)})
        else:
            await self.work.gave_up(job)
            await self.bury(entry_id, fields, reason)

    async def requeue(self, entry_id, fields: dict) -> None:
        await self.queue.ensure_group(self.db)
        pipe = self.db.pipeline()
        pipe.xadd(self.queue.stream, fields, maxlen=self.queue.maxlen, approximate=True)
        await self.leave(pipe, entry_id)

    async def bury(self, entry_id, fields: dict, reason: str) -> None:
        pipe = self.db.pipeline()
        pipe.xadd(DEAD, {**fields, "reason": reason, "stream": self.queue.stream}, maxlen=1000, approximate=True)
        await self.leave(pipe, entry_id)

    async def leave(self, pipe, entry_id) -> None:
        """Take the entry off the stream, together with whatever `pipe` already holds (one MULTI)."""
        pipe.xack(self.queue.stream, self.queue.group, entry_id)
        pipe.xdel(self.queue.stream, entry_id)
        await pipe.execute()
