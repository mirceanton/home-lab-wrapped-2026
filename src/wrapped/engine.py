"""Homelab Wrapped stats engine.

Turns the git history of a home-ops style GitOps repo into a "Wrapped" report.
Only needs git, and works on bare, blobless clones (tree + commit data only).

What the apps are and what became of them is catalogue.py's job; this is the statistics.
"""
from __future__ import annotations

import collections
import datetime as dt
import os
import re
import subprocess

from .catalogue import Catalogue
from .library import theme_of

SCHEMA_VERSION = 1

BOT_NAME_RE = re.compile(r"\[bot\]$|^renovate|^dependabot|^github-actions|^flux|-bot$|^bot-", re.I)
# Commits written by coding agents. Not bots (they don't bump deps) and not you.
AI_NAMES = {"claude", "codex", "copilot", "cursor agent", "openhands", "jules"}
AI_EMAILS = {"noreply@anthropic.com", "cursoragent@cursor.com", "openhands@all-hands.dev"}
FIX_RE = re.compile(r"\bfix", re.I)
SHORT_MESSAGE = 12  # "wip", "fix", "update stuff"
# Dependency bumps pushed under a human's name (Renovate-style "update x ( 1.0 → 1.1 )"): not a late night.
BUMP_RE = re.compile(r"\bupdate\b.*(?:→|->)|^chore\(deps\)", re.I)
DEP_RE = re.compile(
    r"update (?:(?:dependency|image|helm release|chart|action|docker|module|terraform|"
    r"github action|container|helm chart) )?([\w./@-]+)", re.I)
# What DEP_RE catches in "update all non-major dependencies", "update image foo" or "update to v3"
NOT_A_DEP = re.compile(r"(all|image|images|to|digest|v?\d[\d.]*)$")

GIT_ENV = {**os.environ, "GIT_TERMINAL_PROMPT": "0", "GIT_OPTIONAL_LOCKS": "0"}


class GitError(RuntimeError):
    pass


def git(repo: str, *args: str, timeout: int = 120) -> str:
    try:
        r = subprocess.run(["git", "-C", repo, *args], capture_output=True, text=True,
                           timeout=timeout, env=GIT_ENV)
    except subprocess.TimeoutExpired as e:
        raise GitError(f"git {args[0]} timed out") from e
    if r.returncode != 0:
        raise GitError(f"git {args[0]} failed: {r.stderr.strip()[:300]}")
    return r.stdout


def is_bot(name: str) -> bool:
    return bool(BOT_NAME_RE.search(name.strip()))


def is_ai(name: str, email: str = "") -> bool:
    email = email.strip().casefold()
    return (name.strip().casefold() in AI_NAMES or email in AI_EMAILS
            or email.endswith("+copilot@users.noreply.github.com"))


def tree(repo: str, rev: str) -> dict[str, str]:
    """Path -> blob id. The ids come from the tree itself, no blob is read."""
    rows = (row.split("\t", 1) for row in git(repo, "ls-tree", "-r", rev).splitlines()) if rev else ()
    return {path: meta.split()[2] for meta, path in rows}


def canonical_authors(commits: list[dict]) -> None:
    """Merge spellings of the same name ("Mircea-Pavel ANTON" / "Mircea-Pavel Anton"),
    keeping the most used spelling for display."""
    spellings: dict[str, collections.Counter] = collections.defaultdict(collections.Counter)
    for c in commits:
        spellings[c["author"].casefold()][c["author"]] += 1
    best = {k: v.most_common(1)[0][0] for k, v in spellings.items()}
    for c in commits:
        c["author"] = best[c["author"].casefold()]


def read_commits(repo: str, year: int) -> list[dict]:
    since, until = f"{year}-01-01T00:00:00", f"{year + 1}-01-01T00:00:00"
    # --no-renames matters: rename detection needs blobs, which a blobless clone
    # would fetch lazily one by one. --raw has the blob ids, which is enough for renames().
    log = git(repo, "log", f"--since={since}", f"--until={until}", "--no-merges", "--no-renames",
              "--format=\x1e%H\x1f%an\x1f%ae\x1f%aI\x1f%s", "--raw", "--no-abbrev", timeout=300)
    commits = []
    for chunk in log.split("\x1e")[1:]:
        head, *rows = chunk.strip("\n").split("\n")
        changes = []
        for row in filter(None, rows):  # ":100644 100644 <old blob> <new blob> M\t<path>"
            meta, path = row.split("\t", 1)
            _, _, old, new, status = meta.split()
            changes.append((status, path, old if status == "D" else new))
        sha, author, email, date, subject = head.split("\x1f", 4)
        bot = is_bot(author)
        commits.append(dict(sha=sha, author=author.strip(), date=dt.datetime.fromisoformat(date),
                            subject=subject, changes=changes, bot=bot,
                            ai=not bot and is_ai(author, email)))
    canonical_authors(commits)
    return commits


def rev_before(repo: str, when: str) -> str:
    return git(repo, "rev-list", "-1", f"--before={when}", "HEAD").strip()


def longest_streak(days: set[dt.date]) -> int:
    best = cur = 0
    prev = None
    for d in sorted(days):
        cur = cur + 1 if prev and (d - prev).days == 1 else 1
        best, prev = max(best, cur), d
    return best


def report(repo: str, year: int, name: str | None = None) -> dict:
    commits = read_commits(repo, year)
    start_files = tree(repo, rev_before(repo, f"{year}-01-01T00:00:00"))
    end_files = tree(repo, rev_before(repo, f"{year + 1}-01-01T00:00:00"))
    apps = Catalogue(start_files, end_files, commits)

    bots = [c for c in commits if c["bot"]]
    ais = [c for c in commits if c["ai"]]
    ai_names = {c["author"] for c in ais}
    humans = [c for c in commits if not c["bot"] and not c["ai"]]
    authors = collections.Counter(c["author"] for c in commits)
    human_authors = collections.Counter(c["author"] for c in humans)
    you = human_authors.most_common(1)[0][0] if human_authors else None
    mine = [c for c in humans if c["author"] == you]

    hours = collections.Counter(c["date"].hour for c in mine)
    slots = collections.Counter((c["date"].strftime("%A"), c["date"].hour) for c in mine)
    months = collections.Counter(c["date"].month for c in mine)
    days = {c["date"].date() for c in mine}
    night = [c for c in mine if c["date"].hour < 5]
    weekend = sum(1 for c in mine if c["date"].weekday() >= 5)
    office = sum(1 for c in mine if c["date"].weekday() < 5 and 9 <= c["date"].hour < 18)

    touched_you, touched_bot, genre = collections.Counter(), collections.Counter(), collections.Counter()
    focus = collections.Counter()  # your commits per theme (ai, media...), a commit counts once in each
    for c in commits:
        seen = apps.apps_of(path for _, path, _ in c["changes"])
        for app in sorted(seen):
            if c["bot"]:
                touched_bot[app] += 1
            elif c["author"] == you:
                touched_you[app] += 1
                genre[apps.genre(app)] += 1
        if not c["bot"] and c["author"] == you:
            focus.update(sorted({t for app in seen if (t := theme_of(apps.genre(app)))}))

    deps = collections.Counter()
    for c in bots:
        m = DEP_RE.search(c["subject"])
        if m and (dep := m.group(1).rstrip(".,:").split("/")[-1].lower()) and not NOT_A_DEP.match(dep):
            deps[dep] += 1

    # Gone apps, the ones you spent the most commits on first
    gone = sorted(apps.gone, key=lambda a: (-touched_you[a], a))

    latest_night = max([c for c in night if not BUMP_RE.search(c["subject"])] or night,
                       key=lambda c: (c["date"].hour, c["date"].minute), default=None)
    peak = slots.most_common(1)
    n_mine = len(mine)
    pct = lambda x: round(100 * x / n_mine) if n_mine else 0  # noqa: E731
    bot_share = round(100 * len(bots) / len(commits)) if commits else 0
    subjects = collections.Counter(c["subject"].strip() for c in mine)
    top_artist = authors.most_common(1)[0] if authors else (None, 0)

    return {
        "schema": SCHEMA_VERSION,
        "repo": name or os.path.basename(os.path.abspath(repo)).removesuffix(".git"),
        "year": year,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "totals": {"commits": len(commits), "bot_commits": len(bots), "ai_commits": len(ais),
                   "human_commits": len(humans),
                   "bot_share": bot_share, "authors": len(authors)},
        "you": {"name": you, "commits": n_mine, "active_days": len(days),
                "longest_streak": longest_streak(days)},
        "top_artists": [{"name": a, "commits": n, "bot": is_bot(a), "ai": a in ai_names}
                        for a, n in authors.most_common(5)],
        "top_artist_is_bot": bool(top_artist[0]) and (is_bot(top_artist[0]) or top_artist[0] in ai_names),
        "top_genres": [{"name": g, "commits": n} for g, n in genre.most_common() if g != "?"][:5],
        "on_repeat": [{"app": a, "commits": n} for a, n in touched_you.most_common(6)],
        "most_bumped": [{"app": a, "commits": n} for a, n in touched_bot.most_common(5)],
        "top_deps": [{"name": d, "updates": n} for d, n in deps.most_common(5)],
        "apps": {"start": len(apps.start), "end": len(apps.end), "tried": len(apps.tried),
                 "survivors": len(apps.kept), "new": len(apps.new), "removed": len(gone), "rebuilt": apps.rebuilt,
                 "new_sample": sorted(apps.new)[:24], "removed_sample": gone[:24]} if apps.known else None,
        "night_owl": {"commits": len(night), "pct": pct(len(night)),
                      "latest": {"time": latest_night["date"].strftime("%H:%M"),
                                 "date": latest_night["date"].strftime("%-d %b"),
                                 "subject": latest_night["subject"][:120]} if latest_night else None},
        "peak": {"day": peak[0][0][0], "hour": peak[0][0][1], "commits": peak[0][1]} if peak else None,
        "peak_hour": hours.most_common(1)[0][0] if hours else None,
        "busiest_month": ({"month": dt.date(year, months.most_common(1)[0][0], 1).strftime("%B"),
                           "commits": months.most_common(1)[0][1]} if months else None),
        "months": [months.get(m, 0) for m in range(1, 13)],
        "hours": [hours.get(h, 0) for h in range(24)],
        "weekend_pct": pct(weekend),
        "habits": {
            "early_pct": pct(sum(1 for c in mine if 5 <= c["date"].hour < 8)),
            "office_pct": pct(office),
            "short_pct": pct(sum(1 for c in mine if len(c["subject"].strip()) <= SHORT_MESSAGE)),
            "fix_pct": pct(sum(1 for c in mine if FIX_RE.search(c["subject"]))),
            "top_message": ({"text": subjects.most_common(1)[0][0][:120], "commits": subjects.most_common(1)[0][1]}
                            if subjects else None),
            "focus": {theme: pct(n) for theme, n in focus.most_common()},
            # Apps uninstalled one by one, as opposed to the ones that left together on a moving day
            "uninstalled_pct": (round(100 * len(apps.gone - apps.moved) / max(1, len(apps.tried - apps.moved)))
                                if apps.known else None)},
    }
