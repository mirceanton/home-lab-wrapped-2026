"""Rendered media: where it lives, whether it's there, and how to ask for it.

Link previews (og-{card}.png) and the story video (wrapped.mp4) are rendered by the renderer and
uploaded to a public bucket under {MEDIA_VERSION}/{owner}/{name}/{year}/. A bump of MEDIA_VERSION
moves everything to new keys, so a design change never serves stale files; the bucket's lifecycle
rule deletes the old ones.

wrapped:renders   stream, consumer group "renderers": {kind: og|video, repo, year, card}
wrapped:media:... set by the renderer once a file is uploaded (expires a day before the bucket does)
wrapped:render:.. "queued, rendering or waiting for a retry", so the same file is never queued twice
"""
from __future__ import annotations

import html
from urllib.parse import quote, urlencode

from . import queue as q
from . import settings as s

RENDERS = q.Queue("wrapped:renders", "renderers", 1000)
MAX_ATTEMPTS = 2  # a video costs minutes of CPU, so one more try and that's it
CLAIM_IDLE_MS = 10 * 60 * 1000  # a renderer that died mid-video leaves its job for another

OG_SIZE = {"width": 1200, "height": 630}
MAX_CARDS = 30
VIDEO = "wrapped.mp4"
PENDING_TTL = 15 * 60  # from the last sign of life; longer than CLAIM_IDLE_MS, so a dead renderer's job keeps its slot


def enabled() -> bool:
    return bool(s.MEDIA_URL)


def og_name(card: int) -> str:
    return f"og-{card}.png"


def object_key(repo: str, year: int, name: str) -> str:
    return f"{s.MEDIA_VERSION}/{repo}/{year}/{name}"


def public_url(repo: str, year: int, name: str) -> str:
    return f"{s.MEDIA_URL}/{quote(object_key(repo, year, name))}"


def ready_key(repo: str, year: int, name: str) -> str:
    return f"wrapped:media:{s.MEDIA_VERSION}:{repo}:{year}:{name}"


def pending_key(repo: str, year: int, name: str) -> str:
    return f"wrapped:render:{s.MEDIA_VERSION}:{repo}:{year}:{name}"


def job(kind: str, repo: str, year: int, card: int = 0) -> dict:
    return {"kind": kind, "repo": repo, "year": str(year), "card": str(card)}


def name_for(kind: str, card: int) -> str:
    return VIDEO if kind == "video" else og_name(card)


async def state(db, repo: str, year: int, name: str) -> str:
    """ready | rendering | missing"""
    if await db.exists(ready_key(repo, year, name)):
        return "ready"
    if await db.exists(pending_key(repo, year, name)):
        return "rendering"
    return "missing"


async def request(db, kind: str, repo: str, year: int, card: int = 0) -> bool:
    """Queue a render unless it's done or already queued. True if this call queued it."""
    name = name_for(kind, card)
    if await db.exists(ready_key(repo, year, name)):
        return False
    if not await db.set(pending_key(repo, year, name), "1", ex=PENDING_TTL, nx=True):
        return False
    await RENDERS.add(db, job(kind, repo, year, card))
    return True


async def hold(db, repo: str, year: int, name: str) -> None:
    """Keep the slot taken for another PENDING_TTL: a render is starting, or will be tried again."""
    await db.set(pending_key(repo, year, name), "1", ex=PENDING_TTL)


async def release(db, repo: str, year: int, name: str) -> None:
    """The render is over, whatever came of it: from now on it can be asked for again."""
    await db.delete(pending_key(repo, year, name))


def describe(report: dict | None) -> str:
    totals = (report or {}).get("totals") or {}
    commits, bots = totals.get("commits"), totals.get("bot_share")
    line = ""
    if isinstance(commits, int) and commits > 0:
        line = f"{commits:,} commits"
        if isinstance(bots, (int, float)) and 0 <= bots <= 100:
            line += f", {bots:g}% from bots"
        line += ". "
    return f"{line}Make your own Homelab Wrapped and tag @mirceanton."


def share_page(base: str, repo: str, year: int, card: int, report: dict | None, image: str | None) -> str:
    """Open Graph tags for crawlers, then a redirect to the player at that card for people."""
    me = f"{base}/s/{quote(repo)}/{year}/{card}"
    player = f"/?{urlencode({'repo': repo, 'year': year, 'card': card})}"
    title = f"{repo} · {year} Homelab Wrapped"
    tags = {
        "og:type": "website", "og:site_name": "Homelab Wrapped", "og:title": title,
        "og:description": describe(report), "og:url": me, "twitter:card": "summary_large_image",
        "twitter:title": title, "twitter:description": describe(report),
    }
    if image:
        tags |= {"og:image": image, "og:image:type": "image/png", "og:image:width": str(OG_SIZE["width"]),
                 "og:image:height": str(OG_SIZE["height"]), "og:image:alt": f"{repo}, {year} Homelab Wrapped",
                 "twitter:image": image}
    meta = "\n".join(
        f'<meta {"name" if k.startswith("twitter:") else "property"}="{k}" content="{html.escape(v, quote=True)}">'
        for k, v in tags.items())
    return f"""<!doctype html>
<html lang="en"><head><meta charset="utf-8"><title>{html.escape(title)}</title>
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="description" content="{html.escape(describe(report), quote=True)}">
{meta}
<meta http-equiv="refresh" content="0;url={html.escape(player, quote=True)}">
</head><body><p><a href="{html.escape(player, quote=True)}">Open {html.escape(title)}</a></p></body></html>"""
