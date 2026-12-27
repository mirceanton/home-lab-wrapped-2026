import datetime as dt
import os
import subprocess

import pytest

from wrapped.catalogue import app_of, apps_in, canonical_apps, same_name
from wrapped.engine import is_ai, is_bot, longest_streak, report


@pytest.mark.parametrize("path,expected", [
    ("kubernetes/apps/media/jellyfin/ks.yaml", ("media", "jellyfin")),
    ("apps/media/jellyfin/app.ks.yaml", ("media", "jellyfin")),
    ("kubernetes/apps/base/media/jellyfin/app/helmrelease.yaml", ("media", "jellyfin")),
    ("kubernetes/apps/main/media/apps/jellyfin/ks.yaml", ("media", "jellyfin")),
    ("apps/app/ks.yaml", None),
    ("apps/konflate/app.ks.yaml", ("konflate", "konflate")),
    ("apps/renovate/operator.ks.yaml", ("renovate", "renovate")),
    ("apps/auth/gateway.ks.yaml", None),
    ("apps/ai-agents/worker-pool.ks.yaml", None),
    ("kubernetes/apps/default/atuin/ks.yaml", ("default", "atuin")),
    ("cluster/apps/rook-ceph/rook-ceph/cluster/helmrelease.yaml", ("rook-ceph", "rook-ceph")),
    ("apps/jellyfin/hr-jellyfin.yaml", ("?", "jellyfin")),
])
def test_app_of(path, expected):
    assert app_of(path) == expected


def test_is_bot():
    assert is_bot("renovate[bot]") and is_bot("mr-borboto[bot]") and is_bot("bot-ross[bot]")
    assert not is_bot("Mircea") and not is_bot("Robert")


def test_is_ai():
    assert is_ai("Claude", "noreply@anthropic.com") and is_ai("Copilot", "198982749+Copilot@users.noreply.github.com")
    assert is_ai("Cursor Agent", "cursoragent@cursor.com") and is_ai("whoever", "noreply@anthropic.com")
    assert not is_ai("Ada Lovelace", "ada@example.com") and not is_ai("Claudette", "c@example.com")


def test_canonical_apps():
    c = canonical_apps({"grafana", "grafana-operator", "dragonfly-operator", "prometheus-operator-crds",
                        "flux-instance", "flux-operator"})
    assert c["grafana-operator"] == "grafana" and c["dragonfly-operator"] == "dragonfly-operator"
    assert "prometheus-operator-crds" not in c
    assert c["flux-instance"] == "flux-instance" and c["flux-operator"] == "flux-operator"


def test_streak():
    d = dt.date(2026, 1, 1)
    days = {d, d + dt.timedelta(1), d + dt.timedelta(2), d + dt.timedelta(5)}
    assert longest_streak(days) == 3


def commit(repo, files, author, when, email="a@example.com", message=None):
    for f in files:
        p = os.path.join(repo, f)
        os.makedirs(os.path.dirname(p), exist_ok=True)
        with open(p, "a") as fh:
            fh.write(when + "\n")
    env = {**os.environ, "GIT_AUTHOR_NAME": author, "GIT_AUTHOR_EMAIL": email,
           "GIT_COMMITTER_NAME": author, "GIT_COMMITTER_EMAIL": email,
           "GIT_AUTHOR_DATE": when, "GIT_COMMITTER_DATE": when}
    subprocess.run(["git", "-C", repo, "add", "-A"], check=True, env=env)
    subprocess.run(["git", "-C", repo, "commit", "-qm", message or f"update {files[0]}"], check=True, env=env)


def test_report(tmp_path):
    repo = str(tmp_path)
    subprocess.run(["git", "init", "-q", repo], check=True)
    commit(repo, ["kubernetes/apps/media/plex/ks.yaml"], "Me", "2025-06-01T12:00:00+00:00")
    commit(repo, ["kubernetes/apps/media/jellyfin/ks.yaml"], "Me", "2026-03-02T02:30:00+02:00")
    commit(repo, ["kubernetes/apps/media/jellyfin/app/helmrelease.yaml"], "renovate[bot]", "2026-03-03T10:00:00+00:00")
    commit(repo, ["kubernetes/apps/media/jellyfin/app/helmrelease.yaml"], "renovate[bot]", "2026-03-04T10:00:00+00:00")
    subprocess.run(["git", "-C", repo, "rm", "-rq", "kubernetes/apps/media/plex"], check=True)
    commit(repo, ["README.md"], "ME", "2026-03-03T23:00:00+00:00")
    r = report(repo, 2026, name="me/home-ops")
    assert r["totals"]["commits"] == 4 and r["totals"]["bot_share"] == 50
    # "Me" and "ME" are one person: 2 commits, one entry in top_artists
    assert r["you"]["name"] in ("Me", "ME") and r["you"]["commits"] == 2 and r["you"]["longest_streak"] == 2
    assert sum(1 for a in r["top_artists"] if a["name"].casefold() == "me") == 1
    assert r["top_artist_is_bot"] is False  # 2 vs 2, first seen wins; at least not crashing
    assert r["apps"]["new_sample"] == ["jellyfin"] and r["apps"]["removed_sample"] == ["plex"]
    assert r["night_owl"]["commits"] == 1 and r["night_owl"]["latest"]["time"] == "02:30"
    assert r["most_bumped"][0] == {"app": "jellyfin", "commits": 2}


def test_report_ai_and_app_dedupe(tmp_path):
    repo = str(tmp_path)
    subprocess.run(["git", "init", "-q", repo], check=True)
    commit(repo, ["clusters/main/cluster-apps.ks.yaml", "apps/flux-system/flux/ks.yaml"], "Me", "2025-06-01T12:00:00+00:00")
    commit(repo, ["apps/observability/grafana/app.ks.yaml", "apps/observability/grafana-operator/app.ks.yaml",
                  "apps/observability/prometheus-operator-crds/app.ks.yaml", "apps/auth/gateway.ks.yaml",
                  "apps/konflate/app.ks.yaml", "apps/media/jellyfin/app.ks.yaml",
                  "apps/media/jellyfin/app/exporter/helm-release.yaml"], "Me", "2026-02-01T12:00:00+00:00")
    for day in range(3, 9):  # an agent out-commits you in this repo
        commit(repo, ["apps/media/jellyfin/app.ks.yaml"], "Claude", f"2026-02-0{day}T12:00:00+00:00",
               email="noreply@anthropic.com")
    r = report(repo, 2026)
    assert r["you"]["name"] == "Me" and r["you"]["commits"] == 1
    assert r["totals"]["ai_commits"] == 6 and r["totals"]["human_commits"] == 1
    assert r["top_artists"][0] == {"name": "Claude", "commits": 6, "bot": False, "ai": True}
    assert r["top_artist_is_bot"] is True
    assert r["apps"]["start"] == 0  # flux/ is noise, cluster-apps.ks.yaml is not an app
    assert sorted(r["apps"]["new_sample"]) == ["grafana", "jellyfin", "konflate"]


def test_latest_night_skips_dependency_bumps(tmp_path):
    repo = str(tmp_path)
    subprocess.run(["git", "init", "-q", repo], check=True)
    commit(repo, ["apps/ai/maker/ks.yaml"], "Me", "2026-12-16T03:57:00+02:00", message="revert(maker): drop mappings")
    commit(repo, ["apps/ai/agent/ks.yaml"], "Me", "2026-12-12T04:29:00+02:00",
           message="fix(container): update generic-agent ( 0.3.0 \u2192 0.3.1 )")
    r = report(repo, 2026)
    assert r["night_owl"]["commits"] == 2
    assert r["night_owl"]["latest"]["time"] == "03:57"
    assert r["night_owl"]["latest"]["subject"].startswith("revert(maker)")
    assert r["habits"]["fix_pct"] == 50 and r["habits"]["focus"] == {"ai": 100}


def test_habits(tmp_path):
    repo = str(tmp_path)
    subprocess.run(["git", "init", "-q", repo], check=True)
    for i, message in enumerate(("wip", "wip", "fix: dns", "feat(plex): move it to the other node")):
        commit(repo, ["apps/media/plex/ks.yaml"] if i else ["apps/network/cilium/ks.yaml", "apps/media/plex/ks.yaml"],
               "Me", f"2026-03-0{i + 2}T0{i + 5}:30:00+00:00", message=message)
    h = report(repo, 2026)["habits"]
    assert h["early_pct"] == 75 and h["office_pct"] == 0  # 05:30, 06:30, 07:30 and 08:30
    assert h["short_pct"] == 75 and h["fix_pct"] == 25
    assert h["top_message"] == {"text": "wip", "commits": 2}
    assert h["focus"] == {"media": 100, "plumbing": 25}


def test_a_moving_day_is_not_uninstalling(tmp_path):
    repo = str(tmp_path)
    subprocess.run(["git", "init", "-q", repo], check=True)
    apps = ["plex", "immich", "miniflux", "grafana", "homer", "gitea", "n8n", "vault"]
    commit(repo, [f"apps/default/{a}/ks.yaml" for a in apps], "Me", "2025-06-01T12:00:00+00:00")
    subprocess.run(["git", "-C", repo, "rm", "-rq", "apps/default/homer"], check=True)
    commit(repo, ["README.md"], "Me", "2026-02-01T12:00:00+00:00")
    r = report(repo, 2026)
    assert r["apps"]["removed"] == 1 and r["habits"]["uninstalled_pct"] == 12  # 1 of 8
    subprocess.run(["git", "-C", repo, "rm", "-rq", *(f"apps/default/{a}" for a in apps[:4] + ["gitea"])], check=True)
    commit(repo, ["README.md"], "Me", "2026-03-01T12:00:00+00:00", message="split the cluster")
    r = report(repo, 2026)
    assert r["apps"]["removed"] == 6 and r["habits"]["uninstalled_pct"] == 33  # homer, of the 3 that didn't move


def test_apps_that_came_and_went_mid_year(tmp_path):
    repo = str(tmp_path)
    subprocess.run(["git", "init", "-q", repo], check=True)
    commit(repo, ["apps/media/jellyfin/app.ks.yaml"], "Me", "2025-06-01T12:00:00+00:00")
    # Added and removed within the year, with a satellite, a namespace wrapper and a nested sub-app.
    commit(repo, ["apps/ai/litellm/app.ks.yaml", "apps/ai/litellm-keys/app.ks.yaml",
                  "apps/metallb-system/app.ks.yaml", "apps/media/jellyfin/exporter/app.ks.yaml"],
           "Me", "2026-02-01T12:00:00+00:00")
    commit(repo, ["apps/ai/litellm/app.ks.yaml"], "Me", "2026-02-02T12:00:00+00:00")
    for path in ("apps/ai/litellm", "apps/ai/litellm-keys", "apps/metallb-system"):
        subprocess.run(["git", "-C", repo, "rm", "-rq", path], check=True)
    commit(repo, ["apps/media/jellyfin/app.ks.yaml"], "Me", "2026-03-01T12:00:00+00:00")
    r = report(repo, 2026)
    apps = r["apps"]
    assert apps["tried"] == 2 and apps["end"] == 1 and apps["removed"] == 1
    assert apps["removed_sample"] == ["litellm"] and apps["new_sample"] == []
    assert r["on_repeat"][0] == {"app": "litellm", "commits": 3}
    assert {g["name"] for g in r["top_genres"]} == {"ai", "media"}


@pytest.mark.parametrize("files,expected", [
    # HelmReleases under apps/base, one flat Kustomization per app and cluster; litellm has no HelmRelease
    (["kubernetes/apps/base/media/plex/app/helmrelease.yaml", "kubernetes/apps/base/media/plex/kometa/helmrelease.yaml",
      "kubernetes/apps/base/llm/litellm/litellmproxy.yaml", "kubernetes/apps/main/llm/litellm.yaml",
      "kubernetes/apps/main/media/plex.yaml", "kubernetes/apps/main/media/kustomization.yaml",
      "kubernetes/components/replacements/ks.yaml", "kubernetes/components/anubis/helmrelease.yaml"],
     {("media", "plex"), ("llm", "litellm")}),
    # Halfway to that layout: some apps still have a ks.yaml per cluster
    (["kubernetes/main/apps/vpn/gateway-vpn/ks.yaml", "kubernetes/main/apps/vpn/gateway-vpn/app/helmrelease.yaml",
      "kubernetes/apps/base/default/echo/helmrelease.yaml", "kubernetes/apps/network/default/echo.yaml"],
     {("vpn", "gateway-vpn"), ("default", "echo")}),
    # <root>/<ns>/<app>/, the release named after its app
    (["kubernetes/default/plex/plex.yaml", "kubernetes/default/sonarr/sonarr.yaml", "kubernetes/default/sonarr/pvc.yaml",
      "kubernetes/monitoring/grafana/operator/grafana-operator.yaml", "kubernetes/monitoring/grafana/instance/grafana.yaml",
      "kubernetes/kube-system/cilium/cilium.yaml", "kubernetes/cert-manager/cert-manager.yaml",
      "kubernetes/monitoring/prometheus-rules/oom.yaml", "kubernetes/monitoring/namespace.yaml"],
     {("default", "plex"), ("default", "sonarr"), ("monitoring", "grafana"), ("kube-system", "cilium"),
      ("?", "cert-manager")}),
    # The same without a root folder
    (["media/plex/plex.yaml", "media/sonarr/sonarr-anime.yaml", "media/sonarr/sonarr-series.yaml",
      "media/seerr-kids/seerr.yaml", "social/synapse/synapse.yaml", "kube-system/dynamic-dns/cronjob.yaml",
      "kube-system/nfs-pv/plex-pv.yaml", "kube-system/volsync/ks.yaml", "setup/README.md"],
     {("media", "plex"), ("media", "sonarr"), ("media", "seerr-kids"), ("social", "synapse"),
      ("kube-system", "dynamic-dns"), ("kube-system", "volsync")}),
    # hr.yaml, plain workloads, single-app namespaces and a namespace-level PVC
    (["cluster/media/ks.yaml", "cluster/media/radarr/hr.yaml", "cluster/media/recyclarr/cronjob.yaml",
      "cluster/vaultwarden/hr.yaml", "cluster/metallb/app/hr.yaml", "cluster/metallb/config/ip-pool.yaml",
      "cluster/logging/logging-pvc.yaml", "cluster/logging/fluent-bit/ds.yaml", "cluster/common/patches/hr.yaml"],
     {("media", "radarr"), ("media", "recyclarr"), ("?", "vaultwarden"), ("?", "metallb"), ("logging", "fluent-bit")}),
    # Argo CD: charts in <ns>/<app>/
    (["cluster/apps/bazarr/Chart.yaml", "cluster/apps/bazarr/values.yaml", "cluster/apps/deluge/deployment.yaml",
      "cluster/system/kured/Chart.yaml", "cluster/system/kured/templates/externalsecret.yaml",
      "cluster/platform/vault/Chart.yaml", "cluster/platform/jenkins/jenkins.yaml", "cluster/bootstrap/root/Chart.yaml",
      "ansible/roles/docker/docker.yaml"],
     {("?", "bazarr"), ("?", "deluge"), ("system", "kured"), ("platform", "vault"), ("platform", "jenkins")}),
    # No namespace level
    (["apps/immich/hr-immich.yaml", "apps/immich/hr-redis.yaml", "apps/loki/hr-loki.yaml", "cluster-apps/immich.yaml",
      "base/production/flux-system/flux-operator/hr-flux-operator.yaml"],
     {("?", "immich"), ("?", "loki"), ("flux-system", "flux-operator")}),
    # HelmReleases in <app>/base/, Kustomizations under a name of their own
    (["cluster/apps/default/autobrr/base/helmrelease.yaml", "cluster/apps/default/autobrr/fluxtomization.yaml",
      "cluster/apps/cert-manager/trust-manager/base/helmrelease.yaml", "cluster/apps/default/namespace.yaml"],
     {("default", "autobrr"), ("cert-manager", "trust-manager")}),
    # A cluster folder named like a namespace, and an archive
    (["k8s/media/apps/media/plex/ks.yaml", "k8s/media/apps/databases/pgadmin/ks.yaml",
      ".archive/apps/media/emby/ks.yaml", "archive/media/kodi/ks.yaml"],
     {("media", "plex"), ("databases", "pgadmin")}),
    # Docker and Ansible, no Kubernetes
    (["docker/homelab/compose.media.yaml", "docker/net/compose.yaml", "ansible/roles/docker/tasks/main.yaml"], set()),
])
def test_layouts(files, expected):
    assert apps_in(files) == expected


def test_few_helmreleases_next_to_kustomizations_are_ignored():
    ks = [f"kubernetes/apps/media/app{i}x/ks.yaml" for i in range(20)]
    assert len(apps_in([*ks, "kubernetes/shared/valkey/helmrelease.yaml"])) == 20


def test_same_name():
    for a, b in [("mcp-flux", "flux-mcp"), ("jellyseerr", "seerr"), ("gatus", "gatus-sidecar"), ("ha-mcp", "ha"),
                 ("cloudflared", "cloudflare-tunnel"), ("home-assistant", "homeassistant")]:
        assert same_name(a, b) and same_name(b, a)
    for a, b in [("plex", "jellyfin"), ("ollama", "llama-swap"), ("deduparr", "cleanrr"), ("openclaw", "zeroclaw"),
                 ("agentgateway", "envoy-gateway"), ("operator", "grafana-operator"), ("nextcloud", "opencloud"),
                 ("kagent-infra", "kagent-truenas"), ("nextcloud", "cnpg-i-barman-cloud")]:
        assert not same_name(a, b) and not same_name(b, a)


def init(tmp_path):
    subprocess.run(["git", "init", "-q", str(tmp_path)], check=True)
    return str(tmp_path)


def move(repo, src, dst):
    os.makedirs(os.path.dirname(os.path.join(repo, dst)), exist_ok=True)
    subprocess.run(["git", "-C", repo, "mv", src, dst], check=True)


def write(repo, folder, **files):
    os.makedirs(os.path.join(repo, folder), exist_ok=True)
    for name, text in files.items():
        with open(os.path.join(repo, folder, f"{name}.yaml"), "w") as fh:
            fh.write(text)


def test_layout_move_is_not_a_deletion(tmp_path):
    repo = init(tmp_path)
    apps = ["plex", "sonarr", "radarr", "lidarr", "bazarr", "tautulli"]
    commit(repo, [f"kubernetes/main/apps/media/{a}/{f}" for a in apps for f in ("ks.yaml", "app/helmrelease.yaml")],
           "Me", "2025-06-01T12:00:00+00:00")
    commit(repo, ["kubernetes/main/apps/media/plex/app/helmrelease.yaml"], "Me", "2026-02-01T12:00:00+00:00")
    # One app first, the rest at once, and one of them really goes away
    for i, group in enumerate((apps[:1], apps[1:5])):
        for a in group:
            move(repo, f"kubernetes/main/apps/media/{a}/app", f"kubernetes/apps/base/tv/{a}")
            move(repo, f"kubernetes/main/apps/media/{a}/ks.yaml", f"kubernetes/apps/main/tv/{a}.yaml")
        if i:
            subprocess.run(["git", "-C", repo, "rm", "-rq", "kubernetes/main/apps/media/tautulli"], check=True)
        commit(repo, ["README.md" if i else "kubernetes/apps/main/tv/plex.yaml"], "Me", f"2026-03-0{i + 1}T12:00:00+00:00")
    r = report(repo, 2026)
    assert (r["apps"]["start"], r["apps"]["end"], r["apps"]["tried"], r["apps"]["new"]) == (6, 5, 6, 0)
    assert r["apps"]["removed_sample"] == ["tautulli"]
    assert r["on_repeat"][0] == {"app": "plex", "commits": 2}  # the overlay file alone counts too
    assert r["top_genres"][0]["name"] == "tv"


def test_rename_is_not_a_deletion(tmp_path):
    repo = init(tmp_path)
    commit(repo, ["apps/ai/mcp-flux/app.ks.yaml", "apps/ai/grafana/app.ks.yaml"], "Me", "2025-06-01T12:00:00+00:00")
    commit(repo, ["apps/ai/mcp-flux/app.ks.yaml"], "Me", "2026-01-10T12:00:00+00:00")
    # Same words, every file edited on the way
    subprocess.run(["git", "-C", repo, "rm", "-rq", "apps/ai/mcp-flux"], check=True)
    commit(repo, ["apps/flux-system/flux-mcp/app.ks.yaml"], "Me", "2026-02-01T12:00:00+00:00")
    # Nothing alike in the name, but most of the files are the same
    write(repo, "apps/ai/molt", ks="molt", pvc="disk", config="settings", secret="hush")
    commit(repo, ["README.md"], "Me", "2026-03-01T12:00:00+00:00")
    move(repo, "apps/ai/molt", "apps/ai/openclaw")
    write(repo, "apps/ai/openclaw", ks="openclaw")
    commit(repo, ["README.md"], "Me", "2026-04-01T12:00:00+00:00")
    r = report(repo, 2026)
    assert r["apps"] == {"start": 2, "end": 3, "tried": 3, "survivors": 2, "new": 1, "removed": 0, "rebuilt": False,
                         "new_sample": ["openclaw"], "removed_sample": []}
    assert {a["app"]: a["commits"] for a in r["on_repeat"]} == {"flux-mcp": 2, "openclaw": 2}


def test_same_commit_replacement_is_a_deletion(tmp_path):
    repo = init(tmp_path)
    write(repo, "apps/media/plex", ks="plex", helmrelease="plex chart", pvc="plex disk", kustomization="stock", ns="stock")
    write(repo, "apps/media/sonarr", ks="sonarr", kustomization="stock", ns="stock")
    commit(repo, ["README.md"], "Me", "2025-06-01T12:00:00+00:00")
    subprocess.run(["git", "-C", repo, "rm", "-rq", "apps/media/plex"], check=True)
    write(repo, "apps/media/jellyfin", ks="jf", helmrelease="jf chart", pvc="jf disk", kustomization="stock", ns="stock")
    commit(repo, ["README.md"], "Me", "2026-02-01T12:00:00+00:00", message="replace plex with jellyfin")
    apps = report(repo, 2026)["apps"]
    assert apps["tried"] == 3 and apps["removed_sample"] == ["plex"] and apps["new_sample"] == ["jellyfin"]


def test_namespace_named_after_its_main_app(tmp_path):
    repo = init(tmp_path)
    commit(repo, ["apps/cert-manager/cert-manager/ks.yaml", "apps/cert-manager/trust-manager/ks.yaml",
                  "apps/media/jellyfin/ks.yaml"], "Me", "2026-02-01T12:00:00+00:00")
    commit(repo, ["apps/cert-manager/trust-manager/ks.yaml"], "Me", "2026-02-02T12:00:00+00:00")
    r = report(repo, 2026)
    assert r["apps"]["new_sample"] == ["cert-manager", "jellyfin", "trust-manager"]
    assert r["on_repeat"][0] == {"app": "trust-manager", "commits": 2}


def test_no_app_numbers_for_an_unknown_layout(tmp_path):
    repo = init(tmp_path)
    commit(repo, ["docker/homelab/compose.media.yaml", "ansible/roles/plex/tasks/main.yaml"], "Me",
           "2026-02-01T12:00:00+00:00")
    r = report(repo, 2026)
    assert r["apps"] is None and r["on_repeat"] == r["top_genres"] == r["most_bumped"] == []
    assert r["totals"]["commits"] == 1


def test_no_app_numbers_after_a_move_to_an_unknown_layout(tmp_path):
    repo = init(tmp_path)
    names = ["plex", "sonarr", "radarr", "lidarr", "bazarr", "tautulli", "loki"]
    commit(repo, [f"apps/media/{a}/ks.yaml" for a in names], "Me", "2025-06-01T12:00:00+00:00")
    for a in names[1:]:
        move(repo, f"apps/media/{a}/ks.yaml", f"modules/platform/{a}.tf")
    commit(repo, ["README.md"], "Me", "2026-02-01T12:00:00+00:00")
    assert report(repo, 2026)["apps"] is None  # one app left and six deleted would be wrong
