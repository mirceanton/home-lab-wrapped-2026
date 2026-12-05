"""Rendered media: where it lives, whether it's there, and how to ask for it.

Link previews (og-{card}.png) and the story video (wrapped.mp4) are rendered by the renderer and
uploaded to a public bucket under {MEDIA_VERSION}/{owner}/{name}/{year}/. A bump of MEDIA_VERSION
moves everything to new keys, so a design change never serves stale files; the bucket's lifecycle
rule deletes the old ones.

wrapped:renders   stream, consumer group "renderers": {kind: og|video, repo, year, card}
wrapped:media:... set by the renderer once a file is uploaded (expires a day before the bucket does)
wrapped:render:.. "queued or rendering", so the same file is never queued twice
"""
from __future__ import annotations

import html
from urllib.parse import quote, urlencode

from . import settings as s

STREAM = "wrapped:renders"
GROUP = "renderers"
MAXLEN = 1000

OG_SIZE = {"width": 1200, "height": 630}
MAX_CARDS = 30
VIDEO = "wrapped.mp4"
PENDING_TTL = 15 * 60  # a render that died without clearing its flag frees the slot after this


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
    if not await db.exists(STREAM):  # Dragonfly came back empty: KEDA needs the group to see lag
        await ensure_group(db)
    await db.xadd(STREAM, job(kind, repo, year, card), maxlen=MAXLEN, approximate=True)
    return True


def request_sync(db, kind: str, repo: str, year: int, card: int = 0) -> bool:
    """request() for the worker's blocking client: queue a render once a Wrapped is final."""
    name = name_for(kind, card)
    if db.exists(ready_key(repo, year, name)):
        return False
    if not db.set(pending_key(repo, year, name), "1", ex=PENDING_TTL, nx=True):
        return False
    if not db.exists(STREAM):
        try:
            db.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
        except Exception as e:
            if "BUSYGROUP" not in str(e):
                raise
    db.xadd(STREAM, job(kind, repo, year, card), maxlen=MAXLEN, approximate=True)
    return True


async def ensure_group(db) -> None:
    try:
        await db.xgroup_create(STREAM, GROUP, id="0", mkstream=True)
    except Exception as e:
        if "BUSYGROUP" not in str(e):
            raise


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
