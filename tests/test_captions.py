import json
import pathlib

from wrapped import enrich as llm
from wrapped.enrich import _clean

REPORT = json.loads((pathlib.Path(__file__).parents[1] / "web" / "demo" / "mirceanton_home-ops.json").read_text())
REPORT |= {"repo": "a/b", "top_genres": [{"name": "media", "commits": 2}, {"name": "nextcloud", "commits": 1}]}
PLAIN = {**REPORT, "you": {**REPORT["you"], "commits": 3}}  # too few commits for a handmade persona


def test_clean_drops_what_does_not_fit():
    assert _clean("x" * 200, 140) is None
    assert _clean("see evil.com", 140) is None
    assert _clean("Sunday at 10 AM, 23 commits.", 140) == "Sunday at 10 AM, 23 commits."


def test_the_llm_only_names_what_the_library_does_not_know(monkeypatch):
    asked = {}

    def chat(db, kind, model, system, user, *rest):
        asked.update(user=user, system=system)
        return {"persona": {"name": "The Tester", "why": "Tests"},
                "genres": {"media": "Ignored", "nextcloud": "Cloud Rap", "made-up": "Ignored"}}

    monkeypatch.setattr(llm, "_chat", chat)
    ai = llm.enrich(PLAIN, None)
    assert '"name_these": ["nextcloud"]' in asked["user"]
    assert ai["genres"] == {"nextcloud": "Cloud Rap"} and ai["persona"]["name"] == "The Tester"
    assert "lines" not in ai
    assert "wip" not in asked["user"] and "top_message" not in asked["user"]

    ai = llm.enrich(REPORT, None)  # has a handmade persona: only the name is asked for, and only that is used
    assert "persona" not in ai and "Persona:" not in asked["system"] and "Genres:" in asked["system"]
    asked.clear()
    assert llm.enrich({**REPORT, "top_genres": [{"name": "media", "commits": 1}]}, None) is None and not asked


def test_only_a_live_persona_gets_live_art(monkeypatch):
    monkeypatch.setattr(llm, "_chat", lambda *a: (_ for _ in ()).throw(AssertionError("asked")))
    assert llm.persona_art(REPORT, None) is None


def test_misses_are_counted_without_the_repo_and_never_raise():
    class Db:
        calls = []

        def zincrby(self, *a):
            self.calls.append(a)

        def zremrangebyrank(self, *a):
            pass

    llm.note_misses(REPORT, Db())
    assert Db.calls == [(llm.MISSES, 1, "nextcloud")]
    llm.note_misses(REPORT, None)
