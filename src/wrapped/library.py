"""The handmade copy: genre names and card captions, picked from library.json.

Every slot has a few options. Which one a Wrapped gets depends only on the repo, the year and the
slot, so a re-run after the cache expired, the video and the link previews all say the same thing.

To add a line, add it to library.json. A caption group shows when its "when" (a rule in
rules()) holds, first match wins. {slots} are filled from slots(); a line whose slot is missing, or
is a count below 2, is skipped, so no line has to deal with "1 commits".
"""
from __future__ import annotations

import datetime as dt
import hashlib
import json
import pathlib
import re
import string

LIBRARY = json.loads(pathlib.Path(__file__).with_name("library.json").read_text(encoding="utf-8"))
WEEKDAYS = {"Monday", "Tuesday", "Wednesday", "Thursday", "Friday"}
MAX_LINE = 140  # what the player shows


def _key(namespace: str) -> str:
    """Spellings that mean the same namespace: Self-Hosted / selfhosted, database / databases-system."""
    name = re.sub(r"-(system|ns)$", "", namespace.strip().lower())
    return re.sub(r"[-_. ]", "", name).removesuffix("s")


GROUP_OF = {_key(name): group for group, entry in LIBRARY["genres"].items() for name in (group, *entry["aliases"])}


def _index(report: dict, slot: str, n: int) -> int:
    seed = f"{report['repo'].lower()}:{report['year']}:{slot}"
    return int.from_bytes(hashlib.sha256(seed.encode()).digest()[:8], "big") % n


def genres(report: dict) -> dict[str, str]:
    """Display names for the top genres. A namespace the library doesn't know is left out."""
    out: dict[str, str] = {}
    for genre in report.get("top_genres") or []:
        group = GROUP_OF.get(_key(genre["name"]))
        if group is None:
            continue
        names = LIBRARY["genres"][group]["names"]
        first = _index(report, f"genre:{group}", len(names))
        # o11y and observability can both be in one top five: give the second one another name
        free = [n for n in names[first:] + names[:first] if n not in out.values()]
        if free:
            out[genre["name"]] = free[0]
    return out


def unknown_genres(report: dict) -> list[str]:
    return [g["name"] for g in report.get("top_genres") or [] if _key(g["name"]) not in GROUP_OF]


def _ordinal(n: int) -> str:
    return f"{n}" + ("th" if n % 100 in (11, 12, 13) else {1: "st", 2: "nd", 3: "rd"}.get(n % 10, "th"))


def slots(r: dict) -> dict:
    totals, you, apps = r["totals"], r["you"], r.get("apps") or {}
    top = (r.get("on_repeat") or [{}])[0]
    dep = (r.get("top_deps") or [{}])[0]
    peak = r.get("peak") or {}
    latest = (r.get("night_owl") or {}).get("latest") or {}
    generated = dt.date.fromisoformat(r["generated_at"][:10])
    days = generated.timetuple().tm_yday if generated.year == r["year"] else 365
    place = next((i for i, a in enumerate(r["top_artists"], 1) if a["name"] == you["name"]), None)
    subject = latest.get("subject") or ""
    return {
        "commits": totals["commits"], "yours": you["commits"], "authors": totals["authors"],
        "per_day": round(you["commits"] / days), "place": _ordinal(place) if place else None,
        "app": top.get("app"), "app_commits": top.get("commits"),
        "dep": dep.get("name"), "dep_updates": dep.get("updates"),
        "running": apps.get("end"), "new": apps.get("new"), "removed": apps.get("removed"),
        "time": latest.get("time"), "subject": subject if len(subject) <= 70 else None,
        "day": peak.get("day"), "hour": f"{peak['hour']:02}" if peak else None,
    }


def rules(r: dict) -> dict[str, bool]:
    totals, you, apps = r["totals"], r["you"], r.get("apps") or {}
    artists = r.get("top_artists") or [{}]
    first, alone = artists[0], not any(not a.get("bot") and not a.get("ai") for a in artists[1:])
    repeat = r.get("on_repeat") or []
    top = repeat[0] if repeat else {}
    night, peak = r.get("night_owl") or {}, r.get("peak") or {}
    return {
        "always": True,
        "mostly_bots": totals["bot_share"] >= 50,
        "hardly_any_bots": totals["bot_share"] < 20,
        "over_3000_yours": you["commits"] > 3000,
        "bot_first": bool(first.get("bot")),
        "ai_first": bool(first.get("ai")),
        "you_alone_beat_the_bots": alone and totals["bot_commits"] > 0,
        "you_alone": alone,
        "you_beat_the_bots": totals["bot_commits"] > 0,
        "top_app_deleted": top.get("app") in (apps.get("removed_sample") or []),
        "top_app_known": top.get("app") in LIBRARY["apps"],
        "top_app_dominates": len(repeat) > 1 and top["commits"] >= 3 * repeat[1]["commits"],
        "more_killed_than_kept": bool(apps) and apps["removed"] > apps["end"],
        "grew_by_10": bool(apps) and apps["end"] - apps["start"] >= 10,
        "nothing_removed": bool(apps) and apps["removed"] == 0,
        "latest_after_3": "03:00" <= ((night.get("latest") or {}).get("time") or "") < "05:00",
        "hardly_any_nights": (night.get("pct") or 0) <= 1,
        "peak_in_office_hours": peak.get("day") in WEEKDAYS and 9 <= peak["hour"] < 18,
    }


def _fill(line: str, values: dict) -> str | None:
    used = {field for _, field, _, _ in string.Formatter().parse(line) if field}
    if any(values[f] is None or isinstance(values[f], int) and values[f] < 2 for f in used):
        return None
    text = line.format(**{f: f"{values[f]:,}" if isinstance(values[f], int) else values[f] for f in used})
    return text if len(text) <= MAX_LINE else None


def lines(report: dict) -> dict[str, str]:
    """One caption per card. A card nothing fits is left out and the player uses its plain default."""
    values, holds, out = slots(report), rules(report), {}
    for card, groups in LIBRARY["captions"].items():
        for group in groups:
            if not holds[group["when"]]:
                continue
            options = LIBRARY["apps"][values["app"]] if group["when"] == "top_app_known" else group["lines"]
            fitting = [text for line in options if (text := _fill(line, values))]
            if fitting:
                out[card] = fitting[_index(report, card, len(fitting))]
                break
    return out


def write(report: dict) -> dict:
    """The report's "copy" block."""
    return {"lines": lines(report), "genres": genres(report)}
