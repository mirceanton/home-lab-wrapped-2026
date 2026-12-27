"""App identity over a year, from plain data: no git repo needed."""
from wrapped.catalogue import Catalogue


def year(start, *steps):
    """A Catalogue from {path: blob id} and what each commit does to it, oldest first: {path: new blob id,
    or None to delete it}. A step can be (subject, changes)."""
    live, commits = dict(start), []
    for i, step in enumerate(steps):
        subject, files = step if isinstance(step, tuple) else ("wip", step)
        changes = []
        for path, blob in files.items():
            changes.append(("D", path, live.pop(path)) if blob is None
                           else ("M" if path in live else "A", path, blob))
            if blob is not None:
                live[path] = blob
        commits.insert(0, dict(sha=f"c{i}", subject=subject, changes=changes))
    return Catalogue(start, live, commits)


def ks(*apps):
    return {f"apps/{a}/ks.yaml": f"ks {a}" for a in apps}


def rm(files):
    return dict.fromkeys(files)


def test_what_came_stayed_and_left():
    c = year(ks("media/plex", "media/sonarr"), ks("ai/ollama"), ks("media/jellyfin"),
             rm(ks("ai/ollama", "media/plex")))
    assert c.known and not c.rebuilt
    assert (c.start, c.end) == ({"plex", "sonarr"}, {"sonarr", "jellyfin"})
    assert (c.new, c.kept, c.gone) == ({"jellyfin"}, {"sonarr"}, {"plex", "ollama"})
    assert c.tried == {"plex", "sonarr", "jellyfin", "ollama"} and c.moved == set()
    assert c.genre("ollama") == "ai" and c.genre("nope") == "?"


def test_a_year_without_commits():
    c = year(ks("media/plex"))
    assert c.known and c.start == c.end == c.kept == c.tried == {"plex"} and not c.new and not c.gone


def test_apps_of_a_commit():
    c = year(ks("media/plex", "media/sonarr"))
    assert c.apps_of(["apps/media/plex/app/pvc.yaml", "apps/media/plex/ks.yaml", "README.md"]) == {"plex"}
    # By name, wherever the file lives, but not in dot folders
    assert c.apps_of(["kubernetes/apps/main/media/plex.yaml", "docs/sonarr/notes.md"]) == {"plex", "sonarr"}
    assert c.apps_of([".github/plex/ci.yaml"]) == c.apps_of([]) == set()


def test_rename_by_name():
    c = year(ks("ai/mcp-flux", "ai/grafana"), {**rm(ks("ai/mcp-flux")), **ks("flux-system/flux-mcp")})
    assert c.start == c.end == c.tried == {"flux-mcp", "grafana"} and not c.gone
    assert c.apps_of(["apps/ai/mcp-flux/ks.yaml"]) == c.apps_of(["apps/flux-system/flux-mcp/ks.yaml"]) == {"flux-mcp"}
    assert c.genre("flux-mcp") == "flux-system"


def test_rename_by_files():
    def app(name, ks_blob):
        blobs = dict(ks=ks_blob, pvc="1", config="2", secret="3")
        return {f"apps/ai/{name}/{f}.yaml": b for f, b in blobs.items()}

    c = year(app("molt", "a"), {**rm(app("molt", "a")), **app("openclaw", "b")})
    assert c.start == c.end == {"openclaw"} and c.apps_of(["apps/ai/molt/pvc.yaml"]) == {"openclaw"}


def test_rename_said_in_the_subject():
    swap = {**rm(ks("ai/molt")), **ks("ai/openclaw")}
    assert year(ks("ai/molt"), ("rename molt", swap)).gone == set()
    assert year(ks("ai/molt"), ("try something else", swap)).gone == {"molt"}


def test_renamed_twice():
    c = year(ks("ai/molt"), ("rename", {**rm(ks("ai/molt")), **ks("ai/clawd")}),
             ("rename again", {**rm(ks("ai/clawd")), **ks("ai/openclaw")}))
    assert c.tried == {"openclaw"} and c.apps_of(["apps/ai/molt/ks.yaml"]) == {"openclaw"}


def test_satellites_fold_into_their_app():
    c = year({**ks("ai/litellm", "ai/litellm-keys", "db/dragonfly-operator"),
              **ks("db/prometheus-operator-crds", "metallb-system/metallb-system")})
    assert c.end == {"litellm", "dragonfly-operator"}
    assert c.apps_of(["apps/ai/litellm-keys/ks.yaml"]) == {"litellm"}


def test_renamed_to_what_would_be_its_own_satellite():
    c = year(ks("ai/grafana"), {**rm(ks("ai/grafana")), **ks("ai/grafana-operator")})
    assert c.start == c.end == c.tried == {"grafana-operator"}
    assert c.apps_of(["apps/ai/grafana/ks.yaml"]) == {"grafana-operator"}


def test_nested_app_is_part_of_the_outer_one():
    c = year(ks("media/jellyfin", "media/jellyfin/exporter"))
    assert c.end == {"jellyfin"} and c.genre("jellyfin") == "media"
    assert c.apps_of(["apps/media/jellyfin/exporter/ks.yaml"]) == {"jellyfin"}


def test_namespace_named_after_its_main_app():
    c = year(ks("cert-manager/cert-manager", "cert-manager/trust-manager"))
    assert c.end == {"cert-manager", "trust-manager"}
    assert c.apps_of(["apps/cert-manager/trust-manager/ks.yaml"]) == {"trust-manager"}
    assert c.apps_of(["apps/cert-manager/cert-manager/ks.yaml"]) == {"cert-manager"}


def test_new_layout_and_namespace_same_apps():
    old = ks("media/plex", "media/sonarr")
    c = year(old, {**rm(old), **{f"kubernetes/apps/base/tv/{a}/helmrelease.yaml": a for a in ("plex", "sonarr")}})
    assert c.start == c.end == c.tried == {"plex", "sonarr"} and c.genre("plex") == "tv"


def test_moving_day():
    names = ["plex", "immich", "miniflux", "grafana", "gitea", "n8n", "vault", "homer"]
    apps = ks(*(f"default/{a}" for a in names))
    c = year(apps, rm(ks("default/homer")), rm(ks(*(f"default/{a}" for a in names[:5]))))
    assert c.gone == {*names[:5], "homer"} and c.moved == set(names[:5])
    c = year(apps, rm(ks(*(f"default/{a}" for a in names[:4]))))  # four is still uninstalling
    assert len(c.gone) == 4 and c.moved == set()


def test_rebuilt():
    c = year(ks("media/plex"), ks("ai/ollama", "ai/molt", "db/dragonfly"))
    assert c.rebuilt and c.kept == {"plex"}
    assert not year({"README.md": "r"}, ks("ai/ollama")).rebuilt  # nothing to rebuild


def test_unknown_layout_has_no_apps():
    c = year({"docker/homelab/compose.media.yaml": "a", "ansible/roles/plex/tasks/main.yaml": "b"})
    assert not c.known and not c.tried and not c.gone and not c.rebuilt
    assert c.apps_of(["ansible/roles/plex/tasks/main.yaml"]) == set()


def test_moved_to_an_unknown_layout():
    names = ["plex", "sonarr", "radarr", "lidarr", "bazarr", "tautulli", "loki"]
    old = ks(*(f"media/{a}" for a in names[1:]))
    c = year({**ks("media/plex"), **old}, {**rm(old), **{f"modules/platform/{a}.tf": a for a in names[1:]}})
    assert not c.known and c.start == c.end == c.gone == c.moved == set()
    assert c.apps_of(["apps/media/plex/ks.yaml"]) == set()


def test_an_app_left_when_the_last_of_its_names_did():
    """Leaving with a crowd, coming back and being uninstalled is uninstalling, whatever the hash seed."""
    satellites = ks("ai/grafana", *(f"ai/grafana-{x}" for x in "abcdefgh"))
    crowd = ks("media/plex", "media/sonarr", "media/radarr", "media/lidarr", "media/bazarr")
    c = year({**ks("ai/ollama"), **satellites, **crowd}, rm({**satellites, **crowd}), ks("ai/grafana-c"), rm(ks("ai/grafana-c")))
    assert "grafana" in {a.split("-")[0] for a in c.gone}
    assert c.moved == {"plex", "sonarr", "radarr", "lidarr", "bazarr"}
