"""Homelab Wrapped stats engine.

Turns the git history of a home-ops style GitOps repo into a "Wrapped" report.
Only needs git, and works on bare, blobless clones (tree + commit data only).

App detection follows the common home-ops convention: a Flux Kustomization file
named ks.yaml / app.ks.yaml / *.ks.yaml, where the app is the directory that
holds it and its "genre" (namespace) is the directory above. Repos without
ks.yaml files fall back to <ns>/<app>/app/helmrelease.yaml.
"""
from __future__ import annotations

import collections
import datetime as dt
import os
import re
import subprocess

SCHEMA_VERSION = 1

BOT_NAME_RE = re.compile(r"\[bot\]$|^renovate|^dependabot|^github-actions|^flux|-bot$|^bot-", re.I)
KS_RE = re.compile(r"(^|/)([a-z0-9-]+\.)?ks\.ya?ml$")
HR_RE = re.compile(r"(^|/)helm-?release\.ya?ml$", re.I)
DEP_RE = re.compile(
    r"update (?:(?:dependency|image|helm release|chart|action|docker|module|terraform|"
    r"github action|container|helm chart) )?([\w./@-]+)", re.I)
# Path segments that are never an app or a genre
NOISE = {"apps", "app", "kubernetes", "cluster", "clusters", "base", "components",
         "templates", "flux", "main", "resources", "config", "runners", "operator",
         "instance", "cluster-apps", "kustomize", "overlays", "default"}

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


def app_of(path: str) -> tuple[str, str] | None:
    """Map a ks.yaml or helmrelease.yaml path to (genre, app).

    apps/media/jellyfin/ks.yaml                 -> ('media', 'jellyfin')
    apps/media/jellyfin/app/helmrelease.yaml    -> ('media', 'jellyfin')
    apps/main/media/apps/jellyfin/ks.yaml       -> ('media', 'jellyfin')
    """
    parts = path.split("/")[:-1]  # directories only
    if HR_RE.search(path) and parts and parts[-1] == "app":
        parts = parts[:-1]
    if not parts or parts[-1] in NOISE or parts[-1].startswith("."):
        return None
    app = parts[-1]
    genre = next((p for p in reversed(parts[:-1]) if p not in NOISE and not p.startswith(".")), None)
    if genre is None:
        return None
    return genre, app


def apps_at(repo: str, rev: str) -> set[tuple[str, str]]:
    if not rev:
        return set()
    files = git(repo, "ls-tree", "-r", "--name-only", rev).splitlines()
    found = {app_of(f) for f in files if KS_RE.search(f) or HR_RE.search(f)}
    return {a for a in found if a}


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
    # would fetch lazily one by one.
    log = git(repo, "log", f"--since={since}", f"--until={until}", "--no-merges", "--no-renames",
              "--format=\x1e%H\x1f%an\x1f%aI\x1f%s", "--name-only", timeout=300)
    commits = []
    for chunk in log.split("\x1e")[1:]:
        head, *files = chunk.strip("\n").split("\n")
        sha, author, date, subject = head.split("\x1f", 3)
        commits.append(dict(sha=sha, author=author.strip(), date=dt.datetime.fromisoformat(date),
                            subject=subject, files=[f for f in files if f], bot=is_bot(author)))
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


def personality(night_pct: int, weekend_pct: int, bot_share: int, office_pct: int) -> dict:
    if night_pct >= 20:
        return {"name": "The Night Owl SRE", "why": f"{night_pct}% of your commits landed between midnight and 5 AM"}
    if bot_share >= 75:
        return {"name": "The Delegator", "why": f"Bots wrote {bot_share}% of the history. You just approve PRs"}
    if weekend_pct >= 40:
        return {"name": "The Weekend Warrior", "why": f"{weekend_pct}% of your commits happened on a weekend"}
    if office_pct >= 60:
        return {"name": "The Nine-to-Fiver", "why": f"{office_pct}% of your commits were during office hours. Suspicious"}
    return {"name": "The Tinkerer", "why": "No pattern, just vibes and kubectl"}


def report(repo: str, year: int, name: str | None = None) -> dict:
    commits = read_commits(repo, year)
    start = apps_at(repo, rev_before(repo, f"{year}-01-01T00:00:00"))
    end = apps_at(repo, rev_before(repo, f"{year + 1}-01-01T00:00:00"))

    bots = [c for c in commits if c["bot"]]
    humans = [c for c in commits if not c["bot"]]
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

    # Apps touched per commit, matched by name so layout changes don't break it
    app_names = {a for _, a in start | end}
    ns_of = {a: ns for ns, a in end} | {a: ns for ns, a in start if a not in {x for _, x in end}}
    touched_you, touched_bot, genre = collections.Counter(), collections.Counter(), collections.Counter()
    for c in commits:
        seen = set()
        for f in c["files"]:
            parts = f.split("/")
            if parts[0].startswith("."):
                continue
            for p in parts[:-1]:
                if p in app_names:
                    seen.add(p)
                    break
        for app in seen:
            if c["bot"]:
                touched_bot[app] += 1
            elif c["author"] == you:
                touched_you[app] += 1
                genre[ns_of.get(app, "?")] += 1

    deps = collections.Counter()
    for c in bots:
        m = DEP_RE.search(c["subject"])
        if m:
            deps[m.group(1).rstrip(".,:").split("/")[-1].lower()] += 1

    start_names, end_names = {a for _, a in start}, {a for _, a in end}
    new, gone = sorted(end_names - start_names), sorted(gone_ for gone_ in start_names - end_names)
    kept = start_names & end_names
    rebuilt = bool(start_names) and len(kept) < 0.3 * len(end_names)

    latest_night = max(night, key=lambda c: (c["date"].hour, c["date"].minute), default=None)
    peak = slots.most_common(1)
    n_mine = len(mine)
    pct = lambda x: round(100 * x / n_mine) if n_mine else 0  # noqa: E731
    bot_share = round(100 * len(bots) / len(commits)) if commits else 0
    top_artist = authors.most_common(1)[0] if authors else (None, 0)

    return {
        "schema": SCHEMA_VERSION,
        "repo": name or os.path.basename(os.path.abspath(repo)).removesuffix(".git"),
        "year": year,
        "generated_at": dt.datetime.now(dt.timezone.utc).isoformat(timespec="seconds"),
        "totals": {"commits": len(commits), "bot_commits": len(bots), "human_commits": len(humans),
                   "bot_share": bot_share, "authors": len(authors)},
        "you": {"name": you, "commits": n_mine, "active_days": len(days),
                "longest_streak": longest_streak(days)},
        "top_artists": [{"name": a, "commits": n, "bot": is_bot(a)} for a, n in authors.most_common(5)],
        "top_artist_is_bot": bool(top_artist[0]) and is_bot(top_artist[0]),
        "top_genres": [{"name": g, "commits": n} for g, n in genre.most_common(5) if g != "?"],
        "on_repeat": [{"app": a, "commits": n} for a, n in touched_you.most_common(6)],
        "most_bumped": [{"app": a, "commits": n} for a, n in touched_bot.most_common(5)],
        "top_deps": [{"name": d, "updates": n} for d, n in deps.most_common(5)],
        "apps": {"start": len(start_names), "end": len(end_names), "survivors": len(kept),
                 "new": len(new), "removed": len(gone), "rebuilt": rebuilt,
                 "new_sample": new[:24], "removed_sample": gone[:24]},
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
        "personality": personality(pct(len(night)), pct(weekend), bot_share, pct(office)),
    }
