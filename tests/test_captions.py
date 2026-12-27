from wrapped import enrich as llm
from wrapped.enrich import _clean

REPORT = {"repo": "a/b", "year": 2026, "top_genres": [{"name": "media"}, {"name": "nextcloud"}]}


def test_clean_drops_what_does_not_fit():
    assert _clean("x" * 200, 140) is None
    assert _clean("see evil.com", 140) is None
    assert _clean("Sunday at 10 AM, 23 commits.", 140) == "Sunday at 10 AM, 23 commits."


def test_the_llm_only_names_what_the_library_does_not_know(monkeypatch):
    asked = {}

    def chat(db, kind, model, system, user, *rest):
        asked["user"] = user
        return {"persona": {"name": "The Tester", "why": "Tests"},
                "genres": {"media": "Ignored", "nextcloud": "Cloud Rap", "made-up": "Ignored"}}

    monkeypatch.setattr(llm, "_chat", chat)
    ai = llm.enrich(REPORT, None)
    assert '"name_these": ["nextcloud"]' in asked["user"]
    assert ai["genres"] == {"nextcloud": "Cloud Rap"} and ai["persona"]["name"] == "The Tester"
    assert "lines" not in ai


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
