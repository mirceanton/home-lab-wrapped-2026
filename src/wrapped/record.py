"""One Wrapped as it's kept in Dragonfly, from the moment someone asks for it until it expires.

wrapped:status:{repo}:{year}   {status: queued|running|done|failed, step?, error?, position?}
wrapped:result:{repo}:{year}   the finished report (docs/schema.md); while it's there, the Wrapped is done

    claim ──> progress ... ──> finish ──> settle_art (only if art was still being drawn)
                 │  └─> retrying ─┘
                 └────> fail ──> claim again

Every state expires by itself: queued and running after JOB_TTL, failed after FAILED_TTL, done after
RESULT_TTL.
"""
from __future__ import annotations

import asyncio
import json
import time

import redis

from . import settings as s


class Record:
    """The api and renderer hold an asyncio client and only claim and read, so those are coroutines.
    The rest is the worker's, whose job runs in a thread with a blocking client."""

    def __init__(self, db, repo: str, year: int):
        self.db, self.repo, self.year = db, repo, year
        self._status, self._result = f"wrapped:status:{repo}:{year}", f"wrapped:result:{repo}:{year}"

    # --- api and renderer ---

    async def report(self) -> dict | None:
        raw = await self.db.get(self._result)
        return json.loads(raw) if raw else None

    async def current(self) -> dict:
        """What the api answers: {status, repo, year} plus the result, or the step, error or position."""
        me = {"repo": self.repo, "year": self.year}
        report = await self.report()
        if report is not None:
            return {"status": "done", **me, "result": report}
        raw = await self.db.get(self._status)
        return {**me, **json.loads(raw)} if raw else {"status": "unknown", **me}

    async def claim(self, position: int) -> bool:
        """Mark it queued, unless it already is or is running. True for exactly one of several callers:
        that one has to add the job."""
        async with self.db.pipeline() as pipe:
            await pipe.watch(self._status)
            raw = await pipe.get(self._status)
            if raw and json.loads(raw)["status"] != "failed":  # after a failure people can ask again
                return False
            pipe.multi()
            pipe.set(self._status, json.dumps({"status": "queued", "position": position}), ex=s.JOB_TTL)
            try:
                await pipe.execute()
            except redis.WatchError:  # someone else got there first
                return False
        return True

    async def settled(self, timeout: float = 90, poll: float = 3) -> dict | None:
        """The report once its persona art has landed (or isn't going to), None if it isn't cached."""
        deadline = time.monotonic() + timeout
        while True:
            report = await self.report()
            if report is None or report.get("art_status") != "pending" or time.monotonic() > deadline:
                return report
            await asyncio.sleep(poll)

    # --- worker ---

    def progress(self, step: str) -> None:
        self._set("running", s.JOB_TTL, step=step)

    def retrying(self) -> None:
        self._set("queued", s.JOB_TTL, step="retrying")

    def fail(self, error: str) -> None:
        self._set("failed", s.FAILED_TTL, error=error)

    def finish(self, report: dict, art_model: str | None = None) -> None:
        """It's playable. With an art_model its art is still to come: the player polls until settle_art."""
        if art_model:
            report["art_status"] = "pending"
            report["art_model"] = art_model
        self.db.set(self._result, json.dumps(report), ex=s.RESULT_TTL)
        self._set("done", s.RESULT_TTL)

    def settle_art(self, report: dict, art: dict | None) -> None:
        """Patch the art, or the lack of it, into the finished report."""
        report["art_status"] = "done" if art else "failed"
        if art:
            report.setdefault("ai", {}).setdefault("persona", {})["art"] = art
        # xx: if it expired while the art was being drawn, leave it gone. Writing it back would keep it forever.
        self.db.set(self._result, json.dumps(report), keepttl=True, xx=True)

    def _set(self, status: str, ttl: int, **extra) -> None:
        self.db.set(self._status, json.dumps({"status": status, **extra}), ex=ttl)
