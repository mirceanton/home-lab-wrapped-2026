"""The handmade copy: personas, genre names and card captions, picked from library.json.

Every slot has a few options. Which one a Wrapped gets depends only on the repo, the year and the
slot, so a re-run after the cache expired, the video and the link previews all say the same thing.

To add a line, add it to library.json. A caption group shows when its "when" (a rule in
rules()) holds, first match wins. {slots} are filled from slots(); a line whose slot is missing, or
is a count below 2, is skipped, so no line has to deal with "1 commits".

What a line is, is said and never read off its words. Most are captions; {"kind", "text"} is one the player
gives its own spot: a "placing" (where you came, newline, out of how many) is staged under the top
artist, an "aside" goes next to the time of the latest-night commit.

A persona has a "stat" (see stats()) and two values of it: "from", where it starts to be unusual, and
"to", where it defines the repo. Those come from 32 popular home-ops repos. The persona furthest along
its own scale wins; its name, line and animation (web/personas/<art>.js) are picked separately.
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
MAX_NAME = 40
MIN_COMMITS = 10  # fewer of yours than this and every percentage is noise


def _key(namespace: str) -> str:
    """Spellings that mean the same namespace: Self-Hosted / selfhosted, database / databases-system."""
    name = re.sub(r"-(system|ns)$", "", namespace.strip().lower())
    return re.sub(r"[-_. ]", "", name).removesuffix("s")


GROUP_OF = {_key(name): group for group, entry in LIBRARY["genres"].items() for name in (group, *entry["aliases"])}


# Which kind of work a genre is, for the personas
THEMES = {"ai": "ai", "observability": "observability", "media": "media", "downloads": "media",
          **dict.fromkeys(("kube", "network", "storage", "cert-manager", "dns", "flux", "vpn"), "plumbing")}


def theme_of(namespace: str) -> str | None:
    return THEMES.get(GROUP_OF.get(_key(namespace), ""))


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


def _place(r: dict) -> int | None:
    """Where you came among the top artists. Older reports can spell you in two cases."""
    you = (r["you"]["name"] or "").strip().lower()
    return next((i for i, a in enumerate(r["top_artists"], 1) if you and a["name"].strip().lower() == you), None)


def slots(r: dict) -> dict:
    totals, you, apps = r["totals"], r["you"], r.get("apps") or {}
    top = (r.get("on_repeat") or [{}])[0]
    dep = (r.get("top_deps") or [{}])[0]
    peak = r.get("peak") or {}
    latest = (r.get("night_owl") or {}).get("latest") or {}
    generated = dt.date.fromisoformat(r["generated_at"][:10])
    days = generated.timetuple().tm_yday if generated.year == r["year"] else 365
    place = _place(r)
    subject = latest.get("subject") or ""
    return {
        "commits": totals["commits"], "yours": you["commits"], "authors": totals["authors"],
        "bot_share": totals["bot_share"],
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
        "some_removed": bool(apps) and apps["removed"] > 0,
        "latest_after_3": "03:00" <= ((night.get("latest") or {}).get("time") or "") < "05:00",
        "hardly_any_nights": (night.get("pct") or 0) <= 1,
        "peak_in_office_hours": peak.get("day") in WEEKDAYS and 9 <= peak["hour"] < 18,
    }


def stats(r: dict) -> dict[str, float]:
    """What the personas are scored on: percentages, except the streak in days."""
    yours, habits = r["you"]["commits"] or 1, r.get("habits") or {}
    focus, repeat = habits.get("focus") or {}, r.get("on_repeat") or []
    return {
        "night": (r.get("night_owl") or {}).get("pct") or 0,
        "early": habits.get("early_pct") or 0,
        "weekend": r.get("weekend_pct") or 0,
        "office": habits.get("office_pct") or 0,
        "bots": r["totals"]["bot_share"],
        "uninstalled": habits.get("uninstalled_pct") or 0,
        "streak": r["you"].get("longest_streak") or 0,
        **{theme: focus.get(theme) or 0 for theme in set(THEMES.values())},
        "top_app": 100 * repeat[0]["commits"] / yours if repeat else 0,
        "short": habits.get("short_pct") or 0,
        "fix": habits.get("fix_pct") or 0,
        "month": 100 * max(r.get("months") or [0]) / yours,
    }


def persona(report: dict) -> dict:
    """The persona that fits best. "fallback" is set when nothing stands out and a live one may do better."""
    values, best, score = stats(report), None, 0.0
    for entry in LIBRARY["personas"]:
        if entry.get("fallback"):
            continue
        reached = (values[entry["stat"]] - entry["from"]) / (entry["to"] - entry["from"])
        if reached > score:
            best, score = entry, reached
    if best is None or report["you"]["commits"] < MIN_COMMITS:
        best = next(p for p in LIBRARY["personas"] if p.get("fallback"))

    pct = round(values.get(best.get("stat"), 0))
    message = (report.get("habits") or {}).get("top_message") or {}
    text = message.get("text") or ""
    fill = slots(report) | {
        "pct": pct, "rest": 100 - pct, "streak": values["streak"],
        "month": (report.get("busiest_month") or {}).get("month"),
        "message": text if 0 < len(text) <= 40 else None, "message_commits": message.get("commits"),
    }

    def pick(slot: str, options: list[str]) -> str | None:
        return options[_index(report, f"persona:{slot}", len(options))] if options else None

    name = pick("name", [n for n in (_fill(line, fill) for line in best["names"]) if n and len(n) <= MAX_NAME])
    # "It Was DNS" doesn't need "It was DNS. You'd know." under it
    lines = [x for x in (_fill(line, fill) for line in best["lines"]) if x and name.lower() not in x.lower()]
    out = {"id": best["id"], "name": name, "why": pick("line", lines), "art": pick("art", best["art"])}
    return {k: v for k, v in out.items() if v} | ({"fallback": True} if best.get("fallback") else {})


def _fill(line: str, values: dict) -> str | None:
    used = {field for _, field, _, _ in string.Formatter().parse(line) if field}
    if any(values[f] is None or isinstance(values[f], int) and values[f] < 2 for f in used):
        return None
    text = line.format(**{f: f"{values[f]:,}" if isinstance(values[f], int) else values[f] for f in used})
    return text if len(text) <= MAX_LINE else None


def captions(report: dict) -> dict[str, dict]:
    """One {text, kind} per card. A card nothing fits is left out and goes without."""
    values, holds, out = slots(report), rules(report), {}
    for card, groups in LIBRARY["captions"].items():
        for group in groups:
            if not holds[group["when"]]:
                continue
            options = LIBRARY["apps"][values["app"]] if group["when"] == "top_app_known" else group["lines"]
            options = [o if isinstance(o, dict) else {"kind": "caption", "text": o} for o in options]
            fitting = [o | {"text": text} for o in options if (text := _fill(o["text"], values))]
            if fitting:
                out[card] = fitting[_index(report, card, len(fitting))]
                break
    return out


def lines(report: dict) -> dict[str, str]:
    return {card: line["text"] for card, line in captions(report).items()}


def settle_persona(report: dict, ai: dict | None) -> dict:
    """The handmade persona, unless nothing stood out and a live one was written for this repo."""
    handmade, live = persona(report), (ai or {}).get("persona")
    if not (live and handmade.get("fallback")):
        return handmade
    # "fallback" stays: a player from before "live" existed needs it to go and look in the ai block
    out = {"name": live["name"], "why": live["why"], "live": True, "fallback": True}
    return out | ({"art": "owl"} if "night owl" in live["name"].lower() else {})


def write(report: dict, ai: dict | None = None) -> dict:
    """The report's "copy" block: everything the cards say, with what enrich() found filled in."""
    return {"persona": settle_persona(report, ai),
            "lines": lines(report),
            "kinds": {card: line["kind"] for card, line in captions(report).items() if line["kind"] != "caption"},
            "genres": {**((ai or {}).get("genres") or {}), **genres(report)}}
