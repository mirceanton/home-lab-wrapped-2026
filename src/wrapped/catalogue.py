"""Which apps a GitOps repo deploys, and what became of them over a year.

Plain data in, no git: see Catalogue, the only thing the engine needs from here.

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
import functools
import re

KS_RE = re.compile(r"(^|/)([a-z0-9-]+\.)?ks\.ya?ml$")
# A ks.yaml sitting directly in the namespace folder (apps/<ns>/app.ks.yaml) deploys an
# app named after the namespace only with one of these stems; gateway.ks.yaml,
# worker-pool.ks.yaml and friends are namespace plumbing.
NS_LEVEL_APP_STEMS = {"app", "operator", "jobs", "ks"}
RELEASE_RE = re.compile(r"(helm-?release|release|hr)([-.].*)?\.ya?ml$", re.I)
WORKLOAD_RE = re.compile(
    r"(chart|(deployment|deploy|statefulset|sts|daemonset|ds|cronjob|cron)([-.].*)?)\.ya?ml$", re.I)
# This many apps leaving in one commit is a cluster split or a rebuild, not someone uninstalling apps
MOVING_DAY = 5
RENAME_RE = re.compile(r"\brenam|\brebrand", re.I)
# Words in an app's name that say what it is, not which one
GENERIC = {"operator", "controller", "gateway", "server", "exporter", "system", "mcp", "agent", "cluster",
           "app", "api", "web", "db", "config", "proxy", "crds"}
# Folders that hold manifests without deploying an app
NOT_DEPLOYED = {"components", "templates", "bootstrap", "common", "patches", "ansible", "terraform"}
# Path segments that are never an app or a genre
NOISE = {"apps", "app", "kubernetes", "cluster", "clusters", "base", "components",
         "templates", "flux", "main", "resources", "config", "runners", "operator",
         "instance", "cluster-apps", "kustomize", "overlays", "default", "crds"}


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
        for app in before - now - new_names.keys():
            left.pop(app, None)  # it left again: keep them in the order they last left
            left[app] = c["sha"]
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


def unnest(*groups: set[tuple[str, str]]) -> list[set[tuple[str, str]]]:
    """A Kustomization nested inside another app's folder (apps/media/jellyfin/exporter/) is part of it.
    Not so in a namespace named after its main app (cert-manager/cert-manager, cert-manager/trust-manager).
    Later groups win when an app lives in two places."""
    where = {a: ns for group in groups for ns, a in sorted(group) if ns != a}

    def outer(ns: str, app: str) -> tuple[str, str]:
        path = {app}
        while ns in where and ns not in path:
            path.add(ns)
            ns, app = where[ns], ns
        return ns, app

    return [{outer(ns, a) for ns, a in group} for group in groups]


def latest_names(names: set[str], end: set[str], renamed: dict[str, str]) -> dict[str, str]:
    """Every name an app had -> its canonical name by the end of the year."""
    canon = canonical_apps(names)

    def final(name: str) -> str:
        name, was = canon[name], set()
        while name not in end and name not in was and (new := renamed.get(name)) in canon:
            was.add(name)
            if canon[new] == name:  # grafana -> grafana-operator, which would fold back into it
                return new if sum(canon.get(a) == name for a in end) == 1 else name
            name = canon[new]
        return name

    return {a: final(a) for a in canon}


class Catalogue:
    """The apps of one repo over one year, each under one name: its newest.

    Built from the tree on 1 Jan and on 31 Dec ({path: blob id}) and the commits in between, newest
    first: dicts with a sha, a subject and changes [(status, path, blob id)].

    known           False when we can't read the repo's layout: then there are no apps at all
    start, end      the apps deployed on each date
    tried           every app deployed at any point in the year
    new, kept, gone what came, stayed and left; gone includes apps that came and went in between
    moved           the gone apps that left together on a moving day, not uninstalled one by one
    rebuilt         hardly any of today's apps were there on 1 Jan
    """

    def __init__(self, start_files: dict[str, str], end_files: dict[str, str], commits: list[dict]):
        start, end = apps_in(start_files), apps_in(end_files)
        # Apps that came and went during the year only show up on the way.
        during, renamed, left = replay(start_files, commits)
        self.known = readable(start_files, start, end_files, end, during)
        if not self.known:
            start, end, during = set(), set(), set()

        during, start, end = unnest(during, start, end)
        self._canon = canon = latest_names({a for _, a in start | end | during}, {a for _, a in end}, renamed)
        # Commits are matched to apps by name so layout changes don't break it
        self._homes = {(ns, a) for ns, a in start | end | during if a in canon}
        during, start, end = ({(ns, canon[a]) for ns, a in group if a in canon} for group in (during, start, end))
        # Later wins: where it lives now, else where it was
        self._genres = {a: ns for group in (during, start, end) for ns, a in sorted(group)}

        self.start, self.end = {a for _, a in start}, {a for _, a in end}
        self.tried = self.start | self.end | {a for _, a in during}
        self.new, self.kept, self.gone = self.end - self.start, self.start & self.end, self.tried - self.end
        exits = {canon[a]: sha for a, sha in left.items() if a in canon}
        leaving = collections.Counter(exits.get(a) for a in self.gone)
        self.moved = {a for a in self.gone if a in exits and leaving[exits[a]] >= MOVING_DAY}
        self.rebuilt = bool(self.start) and len(self.kept) < 0.3 * len(self.end)

    def apps_of(self, paths) -> set[str]:
        """The apps a commit's paths belong to."""
        apps = set()
        for path in paths:
            parts = path.split("/")
            if any(p.startswith(".") for p in parts[:-1]):
                continue
            parts[-1] = parts[-1].split(".")[0]  # apps/main/media/jellyfin.yaml
            for p, sub in zip(parts, parts[1:]):
                if (p, sub) in self._homes or p in self._canon:
                    apps.add(self._canon[sub if (p, sub) in self._homes else p])
                    break
        return apps

    def genre(self, app: str) -> str:
        """The namespace it lives in, or last lived in; "?" when the repo has no namespace level."""
        return self._genres.get(app, "?")
