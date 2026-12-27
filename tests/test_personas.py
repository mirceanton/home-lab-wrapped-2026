import copy
import json
import pathlib
import re

import pytest

from wrapped import library

ROOT = pathlib.Path(__file__).parents[1]
PERSONAS = library.LIBRARY["personas"]
SCENES = {f.stem: f.read_text() for f in (ROOT / "web" / "personas").glob("*.js") if f.stem != "kit"}


@pytest.fixture
def report():
    """A year with nothing remarkable about it."""
    return {
        "repo": "me/home-ops", "year": 2026, "generated_at": "2026-12-31T00:00:00+00:00",
        "totals": {"commits": 1000, "bot_commits": 500, "bot_share": 50, "authors": 2},
        "you": {"name": "Me", "commits": 500, "longest_streak": 9},
        "top_artists": [{"name": "Me", "commits": 500, "bot": False, "ai": False}],
        "on_repeat": [{"app": "immich", "commits": 40}],
        "apps": {"start": 20, "end": 22, "new": 4, "removed": 2},
        "night_owl": {"pct": 5}, "weekend_pct": 30, "months": [42] * 12,
        "busiest_month": {"month": "May", "commits": 42},
        "habits": {"early_pct": 3, "office_pct": 30, "short_pct": 2, "fix_pct": 20, "uninstalled_pct": 8,
                   "top_message": {"text": "wip", "commits": 4}, "focus": {"media": 10, "ai": 5}},
    }


def everyone(report):
    """The personas a report can get, over many repo names."""
    return [library.persona({**report, "repo": f"me/{i}"}) for i in range(80)]


def push(report, stat, value):
    """Set one stat() of the report."""
    r, habits = copy.deepcopy(report), {"early": "early_pct", "office": "office_pct", "uninstalled": "uninstalled_pct",
                                        "short": "short_pct", "fix": "fix_pct"}
    if stat in habits:
        r["habits"][habits[stat]] = value
    elif stat in set(library.THEMES.values()):
        r["habits"]["focus"][stat] = value
    elif stat == "night":
        r["night_owl"]["pct"] = value
    elif stat == "weekend":
        r["weekend_pct"] = value
    elif stat == "bots":
        r["totals"]["bot_share"] = value
    elif stat == "streak":
        r["you"]["longest_streak"] = value
    elif stat == "top_app":
        r["on_repeat"][0]["commits"] = 5 * value
    elif stat == "month":
        r["months"][4] = 5 * value
    assert library.stats(r)[stat] == value
    return r


def test_nothing_stands_out(report):
    assert library.persona(report) == {"id": "tinkerer", "name": "The Tinkerer", "fallback": True,
                                       "why": "No pattern, just vibes and kubectl"}


@pytest.mark.parametrize("entry", [p for p in PERSONAS if not p.get("fallback")], ids=lambda p: p["id"])
def test_every_persona_wins_on_its_own_stat(report, entry):
    assert library.persona(push(report, entry["stat"], entry["from"]))["id"] == "tinkerer"
    got = everyone(push(report, entry["stat"], entry["to"]))
    assert {p["id"] for p in got} == {entry["id"]}
    assert len({p["name"] for p in got}) == len(entry["names"])  # all the options are in play
    assert len({p["why"] for p in got}) == len(entry["lines"])
    assert {p.get("art") for p in got} == set(entry["art"] or [None])


def test_a_live_persona_only_replaces_the_fallback(report):
    live = {"persona": {"name": "The Tester", "why": "Tests"}, "genres": {}}
    assert library.settle_persona(report, None) == library.settle_persona(report, {"genres": {}}) == library.persona(report)
    # "fallback" sends players from before "live" to the ai block
    assert library.settle_persona(report, live) == {"name": "The Tester", "why": "Tests", "live": True, "fallback": True}
    handmade = push(report, "night", 60)
    assert library.settle_persona(handmade, live) == library.persona(handmade)
    live["persona"]["name"] = "The Other Night Owl"
    assert library.settle_persona(report, live)["art"] == "owl"  # until its own emblem lands


def test_the_most_unusual_stat_wins(report):
    report = push(push(report, "uninstalled", 43), "night", 24)  # 32% and 45% of the way
    assert library.persona(report)["id"] == "night-owl"
    assert library.persona(push(report, "uninstalled", 55))["id"] == "uninstaller"


def test_a_handful_of_commits_is_not_a_habit(report):
    report = push(report, "night", 60)
    report["you"]["commits"] = library.MIN_COMMITS - 1
    assert library.persona(report)["fallback"]


def test_the_line_does_not_repeat_the_name(report):
    dns = [p for p in everyone(push(report, "plumbing", 60)) if p["name"] == "It Was DNS"]
    assert dns and all("DNS. You'd know" not in p["why"] for p in dns)


def test_awkward_repo_text(report):
    report["on_repeat"][0]["app"] = "a-very-long-application-name-indeed"
    assert all(len(p["name"]) <= library.MAX_NAME for p in everyone(push(report, "top_app", 40)))
    report["habits"]["top_message"] = {"text": "{0} " * 20, "commits": 9}
    assert all("{0}" not in p["why"] for p in everyone(push(report, "short", 50)))


def test_reports_from_before_the_habits_still_work():
    real = json.loads((ROOT / "web" / "demo" / "mirceanton_home-ops.json").read_text())
    real.pop("habits", None)
    assert library.persona(real)["name"]


def test_scenes_and_library_match():
    used = [art for p in PERSONAS for art in p["art"]]
    assert len(used) == len(set(used)) and set(used) - {"owl"} == set(SCENES)
    assert all(re.fullmatch(r"\d\d[a-z]-[a-z]+", name) for name in SCENES)  # what personas.js will load


def test_scenes_do_not_use_classes_the_player_styles():
    css = re.sub(r"/\*.*?\*/", "", (ROOT / "web" / "styles.css").read_text(), flags=re.S)
    styled = set(re.findall(r"\.([a-zA-Z][\w-]*)", " ".join(re.findall(r"([^{}]+)\{", css))))
    for name, code in SCENES.items():
        classes = {c for value in re.findall(r'class="([^"]*)"', code) for c in re.split(r"[^\w-]+", value) if c}
        assert not classes & styled, name


def test_scenes_play_the_same_every_time():
    for name, code in SCENES.items():
        assert not re.search(r"Math\.random|Date\b|setTimeout|setInterval|requestAnimationFrame|repeat: -1", code), name


def test_scene_ids_are_unique():
    ids = [(i, name) for name, code in SCENES.items() for i in set(re.findall(r'\bid="([^"$]+)', code))]
    assert len({i for i, _ in ids}) == len(ids), sorted(ids)
