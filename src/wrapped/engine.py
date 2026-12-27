"""Homelab Wrapped stats engine.

Turns the git history of a home-ops style GitOps repo into a "Wrapped" report.
Only needs git, and works on bare, blobless clones (tree + commit data only).

App detection only looks at paths (see clue() and apps_in()). The common home-ops
convention comes first: a Flux Kustomization file named ks.yaml / app.ks.yaml /
*.ks.yaml, where the app is the directory that holds it and its "genre" (namespace)
is the directory above. HelmReleases, then charts and plain workloads, cover the
repos that don't use it. The year is replayed commit by commit, reading each state of
the tree on its own, so apps that change folder, layout or name stay one app (see
replay()). Names are then canonicalised (see canonical_apps) so one app is counted
once. A repo we can't read gets no app numbers at all.
"""
from __future__ import annotations

import collections
import datetime as dt
import functools
import os
import re
import subprocess

from .library import theme_of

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
RELEASE_RE = re.compile(r"(helm-?release|release|hr)([-.].*)?\.ya?ml$", re.I)
WORKLOAD_RE = re.compile(
    r"(chart|(deployment|deploy|statefulset|sts|daemonset|ds|cronjob|cron)([-.].*)?)\.ya?ml$", re.I)
FIX_RE = re.compile(r"\bfix", re.I)
SHORT_MESSAGE = 12  # "wip", "fix", "update stuff"
# This many apps leaving in one commit is a cluster split or a rebuild, not someone uninstalling apps
MOVING_DAY = 5
RENAME_RE = re.compile(r"\brenam|\brebrand", re.I)
# Words in an app's name that say what it is, not which one
GENERIC = {"operator", "controller", "gateway", "server", "exporter", "system", "mcp", "agent", "cluster",
           "app", "api", "web", "db", "config", "proxy", "crds"}
# Folders that hold manifests without deploying an app
NOT_DEPLOYED = {"components", "templates", "bootstrap", "common", "patches", "ansible", "terraform"}
# Dependency bumps pushed under a human's name (Renovate-style "update x ( 1.0 → 1.1 )"): not a late night.
BUMP_RE = re.compile(r"\bupdate\b.*(?:→|->)|^chore\(deps\)", re.I)
DEP_RE = re.compile(
    r"update (?:(?:dependency|image|helm release|chart|action|docker|module|terraform|"
    r"github action|container|helm chart) )?([\w./@-]+)", re.I)
# What DEP_RE catches in "update all non-major dependencies", "update image foo" or "update to v3"
NOT_A_DEP = re.compile(r"(all|image|images|to|digest|v?\d[\d.]*)$")
# Path segments that are never an app or a genre
NOISE = {"apps", "app", "kubernetes", "cluster", "clusters", "base", "components",
         "templates", "flux", "main", "resources", "config", "runners", "operator",
         "instance", "cluster-apps", "kustomize", "overlays", "default", "crds"}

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


# Paths repeat from commit to commit; the caches are bounded because the worker is long-lived.
@functools.lru_cache(maxsize=50_000)
def app_of(path: str) -> tuple[str, str] | None:
    """Map a ks.yaml or release file (helmrelease.yaml, hr.yaml, Chart.yaml...) path to (genre, app).

    apps/media/jellyfin/ks.yaml                 -> ('media', 'jellyfin')
    apps/media/jellyfin/app/helmrelease.yaml    -> ('media', 'jellyfin')
    apps/main/media/apps/jellyfin/ks.yaml       -> ('media', 'jellyfin')
    apps/konflate/app.ks.yaml                   -> ('konflate', 'konflate')
    apps/auth/gateway.ks.yaml                   -> None (namespace plumbing)
    apps/jellyfin/hr.yaml                       -> ('?', 'jellyfin') (no namespace level)
    """
    parts = path.split("/")[:-1]  # directories only
    is_ks = KS_RE.search(path)
    while not is_ks and parts and parts[-1] in NOISE:
        parts = parts[:-1]
    if not parts or parts[-1] in NOISE or parts[-1].startswith("."):
        return None
    app = parts[-1]
    # "default" is never an app, but it is a namespace people do deploy to
    genre = next((p for p in reversed(parts[:-1])
                  if (p == "default" or p not in NOISE) and not p.startswith(".")), None)
    if genre is None and is_ks:
        stem = path.rsplit("/", 1)[-1].split(".")[0]
        return (app, app) if len(parts) >= 2 and parts[-2] == "apps" and stem in NS_LEVEL_APP_STEMS else None
    return genre or "?", app


@functools.lru_cache(maxsize=50_000)
def clue(path: str) -> tuple[str, tuple[str, ...], tuple[str, str]] | None:
    """What a file says about the apps in the repo, from its path alone: (kind, folder, (its folder's
    name, its own name)).

    ks        a Flux Kustomization, in the app's folder
    release   a HelmRelease, in the app's folder
    workload  a chart, a Deployment... or <app>/<app>.yaml, in the app's folder
    sibling   <app>/<app>-something.yaml: weaker, <namespace>/<namespace>-pvc.yaml looks the same
    plain     any other manifest: <namespace>/<app>.yaml may be a Kustomization, see overlays()
    """
    *dirs, name = path.split("/")
    if not dirs or not name.endswith((".yaml", ".yml")) or any(d.startswith(".") or d == "archive" for d in dirs):
        return None
    stem = name.rsplit(".", 1)[0]
    here, home = (dirs[-1], stem), tuple(dirs)
    if KS_RE.search(path):
        return "ks", home, here
    if any(d in NOT_DEPLOYED for d in dirs):
        return None
    while home and home[-1] in NOISE:
        home = home[:-1]
    if not home:
        return None
    if RELEASE_RE.match(name):
        return "release", home, here
    if WORKLOAD_RE.match(name):
        return "workload", home, here
    if stem in home and stem not in NOISE:
        return "workload", home[:len(home) - home[::-1].index(stem)], here
    if stem.startswith(home[-1] + "-") or home[-1].startswith(stem + "-"):
        return "sibling", home, here
    return "plain", home, here


@functools.lru_cache(maxsize=50_000)
def upwards(folder: tuple[str, ...]) -> tuple[tuple[str, ...], ...]:
    """The folder and every folder above it."""
    return tuple(folder[:i] for i in range(1, len(folder) + 1))


def inside(folder: tuple[str, ...], folders: set[tuple[str, ...]]) -> bool:
    return not folders.isdisjoint(upwards(folder))


def overlays(files: set[tuple[str, str]], folders: set[tuple[str, ...]]) -> set[tuple[str, str]]:
    """Apps declared by a flat Kustomization per cluster, apps/main/media/jellyfin.yaml, that
    points at the shared folder apps/base/media/jellyfin/."""
    pairs = {f[i - 1:i + 1] for f in folders for i in range(1, len(f))}
    return {(ns, app) for ns, app in files & pairs if app not in NOISE and (ns == "default" or ns not in NOISE)}


def evidence(files) -> list[set[tuple[str, str]]]:
    """Apps a tree declares as (genre, app), one set per kind of clue, best first. Each kind only
    looks outside the folders of the apps the better ones found: what's inside is part of those apps."""
    clues = [(f, *c) for f in files if (c := clue(f))]
    ks = [(f, d) for f, kind, d, _ in clues if kind == "ks"]
    # Under an apps/ folder when the repo has one: cluster-level Kustomizations
    # (cluster-apps.ks.yaml, bootstrap/, terraforms/) are not apps.
    if any("apps" in d for _, d in ks):
        ks = [(f, d) for f, d in ks if "apps" in d]
    by_ks = {d: a for f, d in ks if (a := app_of(f))}
    done = set(by_ks)
    rest = [(kind, d, here) for _, kind, d, here in clues if kind != "ks" and not inside(d, done)]

    def apps(*kinds: str) -> set[tuple[str, str]]:
        sure = {d for kind, d, _ in rest if kind in kinds and kind != "sibling" and not inside(d, done)}
        parents = {up for d in sure for up in upwards(d)[:-1]}
        siblings = {d for kind, d, _ in rest if kind in kinds and kind == "sibling" and not inside(d, done)}
        found = sure | siblings - parents
        found = {d for d in found if not inside(d[:-1], found)}
        done.update(found)
        return {a for d in found if (a := app_of("/".join(d) + "/hr.yaml"))}

    flat = overlays({here for _, _, here in rest}, {d for _, _, d, _ in clues})
    return [set(by_ks.values()), apps("release") | flat, apps("workload", "sibling")]


def weigh(found: list[set[tuple[str, str]]]) -> set[tuple[str, str]]:
    """The apps to believe out of evidence(). Repos mix conventions, above all halfway through a
    move, so every kind of clue counts, but only when it adds a fair share of apps: a few
    HelmReleases next to many ks.yaml files are sub-charts and shared bases."""
    ks, releases, workloads = found
    apps = set(ks)
    for more in (releases, workloads):
        names = {a for _, a in apps}
        if 4 * len({a for _, a in more} - names) >= len(names):
            apps |= more
    # Loose charts or Deployments alone don't tell a home-ops repo from any other one
    return apps if ks or releases or len(workloads) >= 5 else set()


def apps_in(files) -> set[tuple[str, str]]:
    """The apps a tree deploys, as (genre, app)."""
    return weigh(evidence(files))


def tree(repo: str, rev: str) -> dict[str, str]:
    """Path -> blob id. The ids come from the tree itself, no blob is read."""
    rows = (row.split("\t", 1) for row in git(repo, "ls-tree", "-r", rev).splitlines()) if rev else ()
    return {path: meta.split()[2] for meta, path in rows}


def apps_at(repo: str, rev: str) -> set[tuple[str, str]]:
    return apps_in(tree(repo, rev))


def same_name(a: str, b: str) -> bool:
    """mcp-flux / flux-mcp, gatus / gatus-sidecar, cloudflared / cloudflare-tunnel, jellyseerr / seerr:
    one name's words all show up in the other. Sharing only a word like "operator" doesn't count."""
    if a.replace("-", "") == b.replace("-", ""):
        return True
    few, many = sorted((set(a.split("-")), set(b.split("-"))), key=len)

    def alike(p: str, q: str) -> bool:
        short, long = sorted((p, q), key=len)
        if len(short) < 5 or short in GENERIC:
            return p == q
        extra = len(long) - len(short)  # 3+ letters: ollama is not llama
        return long.startswith(short) and extra <= 1 or (
            len(few) == len(many) and extra >= 3 and (long.startswith(short) or long.endswith(short)))

    return bool(few - GENERIC) and all(any(alike(p, q) for q in many) for p in few)


def renames(gone: set[str], came: set[str], commit: dict, live: dict[str, str]) -> dict[str, str]:
    """Which of the apps that left in a commit are the ones that arrived in it, under a new name.

    Two signs, both free on a blobless clone: the names say the same thing, or most of the old
    folder's files show up unchanged (same blob id) in the new one. Files other apps also have, like
    a stock kustomization.yaml, prove nothing. Replacing plex with jellyfin shows neither."""
    def files(app: str, status: str) -> list[str]:
        return [blob for s, path, blob in commit["changes"] if s == status and app in path.split("/")]

    pairs = []
    for new in came:
        added = set(files(new, "A"))
        stock = {b for path, b in live.items() if new not in path.split("/")}
        for old in gone:
            had = [b for b in files(old, "D") if b not in stock]
            kept = sum(b in added for b in had)
            share = kept / len(had) if had else 0
            if same_name(old, new) or kept >= 2 and share >= 0.6:
                x, y = set(old.split("-")), set(new.split("-"))
                pairs.append((share + same_name(old, new) + len(x & y) / len(x | y), old, new))
    if not pairs and len(gone) == len(came) == 1 and RENAME_RE.search(commit["subject"]):
        return dict(zip(gone, came))
    out: dict[str, str] = {}
    pairs.sort(reverse=True)
    for merge in (False, True):  # one new name each, then let what's left join (foo-a + foo-b -> foo)
        for _, old, new in pairs:
            if old not in out and (merge or new not in out.values()):
                out[old] = new
    return out


def replay(start: dict[str, str],
           commits: list[dict]) -> tuple[set[tuple[str, str]], dict[str, str], dict[str, str]]:
    """Walk the year from the start tree: every (genre, app) seen, {old name: latest name}, and
    {app: the last commit it left in}."""
    live, found, renamed, left = dict(start), evidence(start), {}, {}
    seen = weigh(found)
    before = {a for apps in found for _, a in apps}
    for c in reversed(commits):
        moved = False
        for status, path, blob in c["changes"]:
            if status == "D":
                moved |= live.pop(path, None) is not None
            elif status == "A" or path in live:
                moved |= path not in live
                live[path] = blob
        if not moved:
            continue
        found = evidence(live)
        seen |= weigh(found)
        # Every clue here, not just the ones weigh() believes: halfway through a move the app's
        # new folder may be one of the few that already use the new layout.
        now = {a for apps in found for _, a in apps}
        new_names = renames(before - now, now - before, c, live) if before - now and now - before else {}
        left |= dict.fromkeys(before - now - new_names.keys(), c["sha"])
        for old, new in new_names.items():
            renamed = {k: new if v == old else v for k, v in renamed.items() if k != new} | {old: new}
        before = now
    return seen, renamed, left


def readable(start_files, start: set[tuple[str, str]], end_files, end: set[tuple[str, str]],
             during: set[tuple[str, str]]) -> bool:
    """False when we'd be guessing: no apps at the end, plenty of manifests but no apps at the start,
    or more than a few "removed" apps whose name is still a folder or a file at the end: they moved
    to a layout we don't know."""
    if not end or not start and sum(f.endswith("/kustomization.yaml") for f in start_files) >= 10:
        return False
    paths = [f.split("/") for f in end_files if not f.startswith(".") and "/." not in f]
    here = {p for *dirs, name in paths for p in (*dirs, name.split(".")[0])}
    apps = {a for _, a in end}
    moved = len(({a for _, a in start | during} - apps) & here)
    return moved < 5 or 2 * moved <= len(apps)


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
    start, end = apps_in(start_files), apps_in(end_files)
    # Apps that came and went during the year only show up on the way.
    during, renamed, left = replay(start_files, commits)
    known = readable(start_files, start, end_files, end, during)
    if not known:
        start, end, during, renamed = set(), set(), set(), {}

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

    # A Kustomization nested inside another app's folder (apps/media/jellyfin/exporter/) is part of it.
    # Not so in a namespace named after its main app (cert-manager/cert-manager, cert-manager/trust-manager).
    where = {a: ns for ns, a in [*sorted(during), *sorted(start), *sorted(end)] if ns != a}

    def outer(ns: str, app: str) -> tuple[str, str]:
        path = {app}
        while ns in where and ns not in path:
            path.add(ns)
            ns, app = where[ns], ns
        return ns, app

    start, end, during = ({outer(ns, a) for ns, a in group} for group in (start, end, during))
    canon = canonical_apps({a for _, a in start | end | during})
    still = {a for _, a in end}

    def final(name: str) -> str:
        """The app's name by the end of the year."""
        name, was = canon[name], set()
        while name not in still and name not in was and (new := renamed.get(name)) in canon:
            was.add(name)
            if canon[new] == name:  # grafana -> grafana-operator, which would fold back into it
                return new if sum(canon.get(a) == name for a in still) == 1 else name
            name = canon[new]
        return name

    canon = {a: final(a) for a in canon}
    # Commits are matched to apps by name so layout changes don't break it
    homes = {(ns, a) for ns, a in start | end | during if a in canon}
    start = {(ns, canon[a]) for ns, a in start if a in canon}
    end = {(ns, canon[a]) for ns, a in end if a in canon}
    during = {(ns, canon[a]) for ns, a in during if a in canon}
    ns_of = {}
    for ns, a in [*sorted(during), *sorted(start), *sorted(end)]:  # later wins: where it lives now, else where it was
        ns_of[a] = ns
    touched_you, touched_bot, genre = collections.Counter(), collections.Counter(), collections.Counter()
    focus = collections.Counter()  # your commits per theme (ai, media...), a commit counts once in each
    for c in commits:
        seen = set()
        for _, path, _ in c["changes"]:
            parts = path.split("/")
            if any(p.startswith(".") for p in parts[:-1]):
                continue
            parts[-1] = parts[-1].split(".")[0]  # apps/main/media/jellyfin.yaml
            for p, sub in zip(parts, parts[1:]):
                if (p, sub) in homes or p in canon:
                    seen.add(canon[sub if (p, sub) in homes else p])
                    break
        for app in sorted(seen):
            if c["bot"]:
                touched_bot[app] += 1
            elif c["author"] == you:
                touched_you[app] += 1
                genre[ns_of.get(app, "?")] += 1
        if not c["bot"] and c["author"] == you:
            focus.update({t for app in seen if (t := theme_of(ns_of.get(app, "?")))})

    deps = collections.Counter()
    for c in bots:
        m = DEP_RE.search(c["subject"])
        if m and (dep := m.group(1).rstrip(".,:").split("/")[-1].lower()) and not NOT_A_DEP.match(dep):
            deps[dep] += 1

    start_names, end_names = {a for _, a in start}, {a for _, a in end}
    tried = start_names | end_names | {a for _, a in during}
    # Gone by the end of the year, including apps that came and went in between; the ones you
    # spent the most commits on first.
    new = sorted(end_names - start_names)
    gone = sorted(tried - end_names, key=lambda a: (-touched_you[a], a))
    kept = start_names & end_names
    # Apps uninstalled one by one, as opposed to the ones that left together on a moving day
    exits = {canon[a]: sha for a, sha in left.items() if a in canon}
    leaving = collections.Counter(exits.get(a) for a in gone)
    moved = sum(1 for a in gone if a in exits and leaving[exits[a]] >= MOVING_DAY)
    rebuilt = bool(start_names) and len(kept) < 0.3 * len(end_names)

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
        "apps": {"start": len(start_names), "end": len(end_names), "tried": len(tried), "survivors": len(kept),
                 "new": len(new), "removed": len(gone), "rebuilt": rebuilt,
                 "new_sample": new[:24], "removed_sample": gone[:24]} if known else None,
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
            "uninstalled_pct": round(100 * (len(gone) - moved) / max(1, len(tried) - moved)) if known else None},
    }
