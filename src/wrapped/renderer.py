"""Renderer: takes render jobs from the wrapped:renders stream, renders, uploads to the media bucket.

Jobs come from the api (see media.py): a link preview for one card (og) or the whole story as a
video. output.py makes the file by driving the real web player (player.py), from the cached result.
Output goes to an S3-compatible bucket (Cloudflare R2) that serves it publicly; nothing is kept
on the pod, so it scales from 0 like the workers (KEDA on the stream's lag). One job at a time.
"""
from __future__ import annotations

import asyncio
import logging
import os
import shutil
import signal
import tempfile
import time
from pathlib import Path

import redis.asyncio as aredis
from prometheus_client import start_http_server

from . import media
from . import metrics as m
from . import queue as q
from . import settings as s
from .output import Renderer
from .record import Record

log = logging.getLogger("wrapped.renderer")


class Skip(Exception):
    """Nothing to render (Wrapped expired, no such card): drop the job."""


class Store:
    """The media bucket. boto3 is blocking, so uploads run in a thread. The token can only read and
    write objects in this one bucket, so nothing here lists or creates buckets."""

    def __init__(self):
        import boto3
        from botocore.config import Config
        self.client = boto3.client("s3", endpoint_url=s.S3_ENDPOINT, aws_access_key_id=s.S3_ACCESS_KEY_ID,
                                   aws_secret_access_key=s.S3_SECRET_ACCESS_KEY, region_name="auto",
                                   config=Config(retries={"max_attempts": 3, "mode": "standard"}))

    async def put(self, key: str, body: bytes, content_type: str, download_name: str | None = None) -> None:
        extra = {"ContentType": content_type, "CacheControl": "public, max-age=31536000, immutable"}
        if download_name:  # links to the video download it instead of playing it in a tab
            extra["ContentDisposition"] = f'attachment; filename="{download_name}"'
        await asyncio.to_thread(self.client.put_object, Bucket=s.S3_BUCKET, Key=key, Body=body, **extra)


async def render_job(db, renderer: Renderer, store: Store, kind: str, repo: str, year: int, card: int) -> None:
    if kind not in ("og", "video"):
        raise Skip(f"unknown kind {kind!r}")
    name = media.name_for(kind, card)
    if await db.exists(media.ready_key(repo, year, name)):
        raise Skip("already rendered")  # its last renderer died between uploading and saying so
    report = await Record(db, repo, year).settled()  # with its persona art, not frozen with the placeholder
    if report is None:
        raise Skip("not cached any more")
    started = time.monotonic()
    if kind == "og":
        try:
            png = await asyncio.wait_for(renderer.og(repo, year, card, report), s.RENDER_TIMEOUT * 2)
        except IndexError:
            raise Skip(f"no card {card}")
        await store.put(media.object_key(repo, year, name), png, "image/png")
    else:
        scratch = Path(tempfile.mkdtemp(prefix="render-"))
        try:
            out = scratch / "wrapped.mp4"
            await asyncio.wait_for(renderer.video(repo, year, report, out), s.RENDER_VIDEO_TIMEOUT)
            await store.put(media.object_key(repo, year, name), out.read_bytes(), "video/mp4",
                            download_name=f"{repo.replace('/', '-')}-{year}-wrapped.mp4")
        finally:
            shutil.rmtree(scratch, ignore_errors=True)
    await db.set(media.ready_key(repo, year, name), "1", ex=s.MEDIA_TTL)
    m.RENDER_SECONDS.labels(kind=kind).observe(time.monotonic() - started)
    log.info("rendered %s %s %s in %.1fs", repo, year, name, time.monotonic() - started)


class Renders:
    """What the queue's consumer needs to know about rendering a file."""

    def __init__(self, db, renderer: Renderer, store: Store):
        self.db, self.renderer, self.store = db, renderer, store

    def parse(self, fields: dict) -> tuple[str, str, int, int]:
        return fields["kind"], fields["repo"], int(fields["year"]), int(fields.get("card", 0))

    async def handle(self, job, attempt: int) -> None:
        kind, repo, year, card = job
        await media.hold(self.db, repo, year, media.name_for(kind, card))
        try:
            await render_job(self.db, self.renderer, self.store, *job)
            m.RENDERS.labels(kind=kind, outcome="ok").inc()
        except Skip as e:
            log.info("skipped %s: %s", job, e)
            m.RENDERS.labels(kind=kind, outcome="skipped").inc()
        await media.release(self.db, repo, year, media.name_for(kind, card))

    async def retrying(self, job) -> None:
        kind, repo, year, card = job
        await media.hold(self.db, repo, year, media.name_for(kind, card))
        m.RENDERS.labels(kind=kind, outcome="retried").inc()

    async def gave_up(self, job) -> None:
        kind, repo, year, card = job
        await media.release(self.db, repo, year, media.name_for(kind, card))
        m.RENDERS.labels(kind=kind, outcome="failed").inc()


def consumer(db, renderer: Renderer, store: Store, name: str, **options) -> q.Consumer:
    return q.Consumer(db, media.RENDERS, name, Renders(db, renderer, store), max_attempts=media.MAX_ATTEMPTS,
                      claim_idle_ms=media.CLAIM_IDLE_MS, **options)


def main() -> None:
    logging.basicConfig(level=os.environ.get("LOG_LEVEL", "INFO"),
                        format="%(asctime)s %(levelname)s %(name)s %(message)s")
    port = int(os.environ.get("METRICS_PORT", 9000))
    if port:
        start_http_server(port)  # Prometheus scrape target while the renderer is up

    async def run():
        db = aredis.Redis.from_url(s.REDIS_URL, health_check_interval=30, socket_timeout=30,
                                   socket_connect_timeout=5)
        renderer, store = Renderer(), Store()
        w = consumer(db, renderer, store, os.environ.get("HOSTNAME") or f"renderer-{os.getpid()}")

        def stop(*_):  # finish the current render, then exit
            log.info("stopping after the current render")
            w.stopping = True

        loop = asyncio.get_running_loop()
        loop.add_signal_handler(signal.SIGTERM, stop)
        loop.add_signal_handler(signal.SIGINT, stop)
        await renderer.start()
        try:
            await w.run()
        finally:
            await renderer.stop()
        await db.aclose()

    asyncio.run(run())


if __name__ == "__main__":
    main()
