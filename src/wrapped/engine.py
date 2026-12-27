"""Homelab Wrapped stats engine.

Turns the git history of a home-ops style GitOps repo into a "Wrapped" report.
Only needs git, and works on bare, blobless clones (tree + commit data only).

App detection follows the common home-ops convention: a Flux Kustomization file
named ks.yaml / app.ks.yaml / *.ks.yaml, where the app is the directory that
holds it and its "genre" (namespace) is the directory above. Repos without
ks.yaml files fall back to <ns>/<app>/app/helmrelease.yaml. App names are then
canonicalised (see canonical_apps) so one app is counted once.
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
# Commits written by coding agents. Not bots (they don't bump deps) and not you.
AI_NAMES = {"claude", "codex", "copilot", "cursor agent", "openhands", "jules"}
AI_EMAILS = {"noreply@anthropic.com", "cursoragent@cursor.com", "openhands@all-hands.dev"}
# A ks.yaml sitting directly in the namespace folder (apps/<ns>/app.ks.yaml) deploys an
# app named after the namespace only with one of these stems; gateway.ks.yaml,
# worker-pool.ks.yaml and friends are namespace plumbing.
NS_LEVEL_APP_STEMS = {"app", "operator", "jobs", "ks"}
HR_RE = re.compile(r"(^|/)helm-?release\.ya?ml$", re.I)
# Dependency bumps pushed under a human's name (Renovate-style "update x ( 1.0 → 1.1 )"): not a late night.
BUMP_RE = re.compile(r"\bupdate\b.*(?:→|->)|^chore\(deps\)", re.I)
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


def is_ai(name: str, email: str = "") -> bool:
    email = email.strip().casefold()
    return (name.strip().casefold() in AI_NAMES or email in AI_EMAILS
            or email.endswith("+copilot@users.noreply.github.com"))


def app_of(path: str) -> tuple[str, str] | None:
    """Map a ks.yaml or helmrelease.yaml path to (genre, app).

    apps/media/jellyfin/ks.yaml                 -> ('media', 'jellyfin')
    apps/media/jellyfin/app/helmrelease.yaml    -> ('media', 'jellyfin')
    apps/main/media/apps/jellyfin/ks.yaml       -> ('media', 'jellyfin')
    apps/konflate/app.ks.yaml                   -> ('konflate', 'konflate')
    apps/auth/gateway.ks.yaml                   -> None (namespace plumbing)
    """
    parts = path.split("/")[:-1]  # directories only
    if HR_RE.search(path) and parts and parts[-1] == "app":
        parts = parts[:-1]
    if not parts or parts[-1] in NOISE or parts[-1].startswith("."):
        return None
    app = parts[-1]
    genre = next((p for p in reversed(parts[:-1]) if p not in NOISE and not p.startswith(".")), None)
    if genre is None:
        stem = path.rsplit("/", 1)[-1].split(".")[0]
        if KS_RE.search(path) and len(parts) >= 2 and parts[-2] == "apps" and stem in NS_LEVEL_APP_STEMS:
            return app, app
        return None
    return genre, app


def layout(files: list[str]) -> tuple[bool, bool]:
    """How a repo declares its apps: (uses ks.yaml, keeps them under an apps/ folder)."""
    ks = [f for f in files if KS_RE.search(f)]
    return bool(ks), any("apps" in f.split("/")[:-1] for f in ks)


def apps_in(files: list[str], how: tuple[bool, bool]) -> set[tuple[str, str]]:
    uses_ks, apps_dir = how
    if uses_ks:
        # Under an apps/ folder when the repo has one: cluster-level Kustomizations
        # (cluster-apps.ks.yaml, bootstrap/, terraforms/) are not apps.
        picked = [f for f in files if KS_RE.search(f) and (not apps_dir or "apps" in f.split("/")[:-1])]
    else:
        # HelmReleases only as a fallback: next to ks.yaml they are sub-charts (crds, control-plane...)
        picked = [f for f in files if HR_RE.search(f)]
    return {a for a in map(app_of, picked) if a}


def tree(repo: str, rev: str) -> list[str]:
    return git(repo, "ls-tree", "-r", "--name-only", rev).splitlines() if rev else []


def apps_at(repo: str, rev: str) -> set[tuple[str, str]]:
    files = tree(repo, rev)
    return apps_in(files, layout(files))


def canonical_apps(names: set[str]) -> dict[str, str]:
    """One name per app: drop CRD-only bundles and namespace wrappers (apps/metallb-system/app.ks.yaml),
    and fold an app's satellites into it when it is deployed too: grafana-operator -> grafana,
    litellm-keys -> litellm, kagent-cluster-doctor -> kagent."""
    keep = {n for n in names if not n.endswith(("-crds", "-system"))}
    out = {}
    for n in keep:
        parts = n.split("-")
        base = next((b for b in ("-".join(parts[:i]) for i in range(1, len(parts))) if b in keep), n)
        out[n] = base
    return out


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
              "--format=\x1e%H\x1f%an\x1f%ae\x1f%aI\x1f%s", "--name-only", timeout=300)
    commits = []
    for chunk in log.split("\x1e")[1:]:
        head, *files = chunk.strip("\n").split("\n")
        sha, author, email, date, subject = head.split("\x1f", 4)
        bot = is_bot(author)
        commits.append(dict(sha=sha, author=author.strip(), date=dt.datetime.fromisoformat(date),
                            subject=subject, files=[f for f in files if f], bot=bot,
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


def personality(night_pct: int, weekend_pct: int, bot_share: int, office_pct: int) -> dict:
    if night_pct >= 20:
        return {"name": "The Night Owl SRE", "why": "Your uptime beats your sleep time"}
    if bot_share >= 75:
        return {"name": "The Delegator", "why": f"Bots wrote {bot_share}% of the history. You just approve PRs"}
    if weekend_pct >= 40:
        return {"name": "The Weekend Warrior", "why": f"{weekend_pct}% of your commits happened on a weekend"}
    if office_pct >= 60:
        return {"name": "The Nine-to-Fiver", "why": f"{office_pct}% of your commits were during office hours. Suspicious"}
    return {"name": "The Tinkerer", "why": "No pattern, just vibes and kubectl"}


def report(repo: str, year: int, name: str | None = None) -> dict:
    commits = read_commits(repo, year)
    start_files = tree(repo, rev_before(repo, f"{year}-01-01T00:00:00"))
    end_files = tree(repo, rev_before(repo, f"{year + 1}-01-01T00:00:00"))
    how = layout(end_files) if end_files else layout(start_files)
    start, end = apps_in(start_files, how), apps_in(end_files, how)
    # Apps that came and went during the year only show up in the commits that added or removed them.
    during = apps_in(sorted({f for c in commits for f in c["files"]}), how)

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

    # Apps touched per commit, matched by name so layout changes don't break it
    # A Kustomization nested inside another app's folder (apps/media/jellyfin/exporter/) is part of it.
    deployed = {a for _, a in start | end | during}
    start, end, during = ({(ns, a) for ns, a in group if ns == a or ns not in deployed} for group in (start, end, during))
    canon = canonical_apps({a for _, a in start | end | during})
    start = {(ns, canon[a]) for ns, a in start if a in canon}
    end = {(ns, canon[a]) for ns, a in end if a in canon}
    during = {(ns, canon[a]) for ns, a in during if a in canon}
    app_names = set(canon)
    ns_of = {}
    for ns, a in [*during, *start, *end]:  # later wins: where it lives now, else where it was
        ns_of[a] = ns
    touched_you, touched_bot, genre = collections.Counter(), collections.Counter(), collections.Counter()
    for c in commits:
        seen = set()
        for f in c["files"]:
            parts = f.split("/")
            if parts[0].startswith("."):
                continue
            for p in parts[:-1]:
                if p in app_names:
                    seen.add(canon[p])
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
    tried = start_names | end_names | {a for _, a in during}
    # Gone by the end of the year, including apps that came and went in between; the ones you
    # spent the most commits on first.
    new = sorted(end_names - start_names)
    gone = sorted(tried - end_names, key=lambda a: (-touched_you[a], a))
    kept = start_names & end_names
    rebuilt = bool(start_names) and len(kept) < 0.3 * len(end_names)

    latest_night = max([c for c in night if not BUMP_RE.search(c["subject"])] or night,
                       key=lambda c: (c["date"].hour, c["date"].minute), default=None)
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
        "totals": {"commits": len(commits), "bot_commits": len(bots), "ai_commits": len(ais),
                   "human_commits": len(humans),
                   "bot_share": bot_share, "authors": len(authors)},
        "you": {"name": you, "commits": n_mine, "active_days": len(days),
                "longest_streak": longest_streak(days)},
        "top_artists": [{"name": a, "commits": n, "bot": is_bot(a), "ai": a in ai_names}
                        for a, n in authors.most_common(5)],
        "top_artist_is_bot": bool(top_artist[0]) and (is_bot(top_artist[0]) or top_artist[0] in ai_names),
        "top_genres": [{"name": g, "commits": n} for g, n in genre.most_common(5) if g != "?"],
        "on_repeat": [{"app": a, "commits": n} for a, n in touched_you.most_common(6)],
        "most_bumped": [{"app": a, "commits": n} for a, n in touched_bot.most_common(5)],
        "top_deps": [{"name": d, "updates": n} for d, n in deps.most_common(5)],
        "apps": {"start": len(start_names), "end": len(end_names), "tried": len(tried), "survivors": len(kept),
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
