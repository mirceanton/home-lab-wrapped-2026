import datetime as dt
import os
import subprocess

import pytest

from wrapped.engine import app_of, canonical_apps, is_ai, is_bot, longest_streak, report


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
])
def test_app_of(path, expected):
    assert app_of(path) == expected


def test_is_bot():
    assert is_bot("renovate[bot]") and is_bot("mr-borboto[bot]") and is_bot("bot-ross[bot]")
    assert not is_bot("Mircea") and not is_bot("Robert")


def test_is_ai():
    assert is_ai("Claude", "noreply@anthropic.com") and is_ai("Copilot", "198982749+Copilot@users.noreply.github.com")
    assert is_ai("Cursor Agent", "cursoragent@cursor.com") and is_ai("whoever", "noreply@anthropic.com")
    assert not is_ai("Devin Buhl", "devin@example.com") and not is_ai("Claudette", "c@example.com")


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
    assert r["personality"]["name"] == "The Night Owl SRE"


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
