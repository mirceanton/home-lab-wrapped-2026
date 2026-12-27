import copy
import json
import pathlib
import string

import pytest

from wrapped import library

FIXTURE = pathlib.Path(__file__).parents[1] / "web" / "demo" / "mirceanton_home-ops.json"


@pytest.fixture
def report():
    return {
        "repo": "me/home-ops", "year": 2026, "generated_at": "2026-07-01T00:00:00+00:00",
        "totals": {"commits": 1000, "bot_commits": 700, "bot_share": 70, "authors": 2},
        "you": {"name": "Me", "commits": 300},
        "top_artists": [{"name": "renovate[bot]", "commits": 700, "bot": True, "ai": False},
                        {"name": "Me", "commits": 300, "bot": False, "ai": False}],
        "top_genres": [{"name": "media", "commits": 9}, {"name": "o11y", "commits": 8},
                       {"name": "observability", "commits": 7}, {"name": "nextcloud", "commits": 6}],
        "on_repeat": [{"app": "immich", "commits": 40}, {"app": "jellyfin", "commits": 30}],
        "top_deps": [{"name": "cilium", "updates": 12}],
        "apps": {"start": 20, "end": 22, "new": 4, "removed": 2, "removed_sample": ["plex"]},
        "night_owl": {"pct": 12, "latest": {"time": "01:10", "subject": "fix: dns"}},
        "peak": {"day": "Saturday", "hour": 9, "commits": 5},
    }


def options(card, when):
    return next(g["lines"] for g in library.LIBRARY["captions"][card] if g["when"] == when)


def every(report, card):
    """All the captions a card can get, over many repo names."""
    return {library.lines({**report, "repo": f"me/{i}"}).get(card) for i in range(60)}


def test_library_only_uses_known_rules_and_slots(report):
    rules, slots = library.rules(report), library.slots(report)
    groups = [g for card in library.LIBRARY["captions"].values() for g in card]
    assert {g["when"] for g in groups} <= set(rules)
    lines = [line for g in groups for line in g["lines"]] + [x for v in library.LIBRARY["apps"].values() for x in v]
    assert {(line["kind"], tuple(line)) for line in lines if isinstance(line, dict)} == {
        ("placing", ("kind", "text")), ("aside", ("kind", "text"))}  # what the cards can draw
    lines = [line["text"] if isinstance(line, dict) else line for line in lines]
    assert {f for line in lines for _, f, _, _ in string.Formatter().parse(line) if f} <= set(slots)
    keys = [library._key(n) for g, e in library.LIBRARY["genres"].items() for n in (g, *e["aliases"])]
    assert len(keys) == len(set(keys))  # no namespace in two groups


def test_same_repo_same_copy_and_other_repos_vary(report):
    assert library.write(report) == library.write(copy.deepcopy(report))
    assert library.write({**report, "repo": "ME/Home-Ops"}) == library.write(report)
    assert every(report, "summary") == set(options("summary", "always"))
    assert len({json.dumps(library.write({**report, "year": y})) for y in range(2020, 2030)}) > 1


def test_genres(report):
    names = library.genres(report)
    assert names["media"] in library.LIBRARY["genres"]["media"]["names"]
    assert names["o11y"] != names["observability"]  # same group, never the same name twice
    assert "nextcloud" not in names and library.unknown_genres(report) == ["nextcloud"]
    report["top_genres"] = [{"name": n, "commits": 1} for n in ("Self_Hosted", "databases", "actions-runner-system")]
    assert set(library.genres(report)) == {"Self_Hosted", "databases", "actions-runner-system"}


def test_slots_are_filled(report):
    assert "Your keyboard was involved in 300 of them" in every(report, "total")
    assert "You came 2nd…\nOut of 2." in every(report, "top_artist")
    assert "Saturday, 09:00. Set your alerts accordingly." in every(report, "peak")
    assert "40 commits to immich. It was fine after 3." in every(report, "on_repeat")


def test_first_rule_that_holds_wins(report):
    report["apps"]["removed_sample"] = ["immich"]
    assert "immich got 40 commits. Then `kubectl delete`." in every(report, "on_repeat")
    report["apps"]["removed_sample"] = []
    report["on_repeat"][0] = {"app": "plex", "commits": 200}
    assert every(report, "on_repeat") == {"200 commits so the family can say it's buffering", "Your only app with an SLA"}


def test_ai_agent_on_top_is_not_called_a_cron_job(report):
    report["top_artists"][0] = {"name": "Claude", "commits": 700, "bot": False, "ai": True}
    assert "Forget AI, you got beaten by a cron job" not in every(report, "top_artist")


def test_you_on_top(report):
    report["top_artists"].reverse()
    assert "No features on this album" in every(report, "top_artist")
    report["top_artists"].append({"name": "Friend", "commits": 3, "bot": False, "ai": False})
    assert every(report, "top_artist") == {"You beat the bots. Took all year."}


def test_lines_that_dont_fit_the_numbers_are_skipped(report):
    report["on_repeat"][0]["commits"] = 1
    assert not any(line.startswith("1 commits") for line in every(report, "on_repeat"))
    report["top_deps"] = []
    assert every(report, "bot_favourite") == {None}
    report["apps"] = None  # unreadable layout
    assert every(report, "apps") == {None}
    report["night_owl"]["latest"] = {"time": "03:30", "subject": "x" * 100}
    assert not any("could have waited" in line for line in every(report, "night_owl"))


def kinds(report, card):
    """Caption to kind, over many repo names. None is a plain caption."""
    copies = [library.write({**report, "repo": f"me/{i}"}) for i in range(60)]
    return {c["lines"].get(card): c["kinds"].get(card) for c in copies}


def test_the_copy_says_what_a_line_is(report):
    assert kinds(report, "top_artist") == {
        "You came 2nd…\nOut of 2.": "placing",
        "Forget AI, you got beaten by a cron job": None, "Your top artist doesn't have hands": None}
    assert kinds(report, "night_owl") == {"← late, or early?": "aside"}  # the default: nothing else fits
    report["night_owl"]["latest"]["time"] = "03:30"
    assert kinds(report, "night_owl") == {
        "← late, or early?": "aside", "“fix: dns” could have waited": None, "Nothing good gets merged at 03:30": None}
    report["night_owl"]["pct"], report["night_owl"]["latest"]["time"] = 1, "01:10"
    assert set(kinds(report, "night_owl").values()) == {None}


def test_rewording_a_line_keeps_its_kind(report, monkeypatch):
    captions = copy.deepcopy(library.LIBRARY["captions"])
    captions["top_artist"][0]["lines"] = [{"kind": "placing", "text": "Silver medal\nof {authors}"}, "You came ← anyway"]
    monkeypatch.setitem(library.LIBRARY, "captions", captions)
    assert kinds(report, "top_artist") == {"Silver medal\nof 2": "placing", "You came ← anyway": None}


@pytest.mark.parametrize("names, you, place", [
    (["bot", "Me"], "Me", "2nd"),
    (["bot", "me ", "Me"], "ME", "2nd"),  # spelled in two cases: the first one counts
    (["bot", "a", "Me"], "Me", "3rd"),
    (["bot", "a", "b", "c", "Me"], "Me", "5th"),
    (["bot", "a"], "Me", None),  # outside the top five
    (["bot", ""], None, None),
])
def test_placing(report, names, you, place):
    report["you"]["name"], report["totals"]["authors"] = you, 1234
    report["top_artists"] = [{"name": n, "commits": 9, "bot": n == "bot", "ai": False} for n in names]
    assert library.slots(report)["place"] == place
    placed = [line for line, kind in kinds(report, "top_artist").items() if kind == "placing"]
    assert placed == ([f"You came {place}…\nOut of 1,234."] if place else [])


def test_ordinals():
    assert [library._ordinal(n) for n in (1, 2, 3, 4, 11, 12, 13, 21, 22, 101, 111)] == [
        "1st", "2nd", "3rd", "4th", "11th", "12th", "13th", "21st", "22nd", "101st", "111th"]


def test_every_card_with_a_default_gets_it(report):
    report["totals"] |= {"bot_share": 30}  # not many bots, not few, and not 3000 commits
    assert every(report, "total") == {"30% came from bots."}
    assert every(report, "apps") == {"Rest in /dev/null 🙏"}


def test_what_the_llm_named_is_filled_in_and_the_library_wins(report):
    ai = {"genres": {"nextcloud": "Cloud Rap", "media": "Ignored"}}
    names = library.write(report, ai)["genres"]
    assert names == {**library.genres(report), "nextcloud": "Cloud Rap"} and names["media"] != "Ignored"


def test_empty_year_and_real_report():
    real = json.loads(FIXTURE.read_text())
    assert set(library.write(real)["lines"]) >= {"total", "top_artist", "on_repeat", "summary"}
    assert library.write(real) == real["copy"]  # the demo is what the library says today
    real |= {"top_artists": [], "top_genres": [], "on_repeat": [], "top_deps": [], "peak": None, "apps": None,
             "you": {"name": None, "commits": 0}, "night_owl": {"commits": 0, "pct": 0, "latest": None}}
    library.write(real)
