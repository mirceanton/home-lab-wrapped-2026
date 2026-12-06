from wrapped.enrich import _clean


def test_long_caption_is_cut_back_to_a_whole_sentence():
    line = "Renovate bumped renovate-operator 182 times. " + "That is not maintenance, that is a lifestyle. " * 3
    assert _clean(line, 140, trim=True) == ("Renovate bumped renovate-operator 182 times. "
                                            "That is not maintenance, that is a lifestyle. "
                                            "That is not maintenance, that is a lifestyle.")


def test_long_caption_without_a_sentence_break_is_still_dropped():
    assert _clean("x" * 200, 140, trim=True) is None
    assert _clean("Short line. " + "y" * 200, 140, trim=True) is None


def test_short_caption_is_untouched():
    assert _clean("Sunday at 10 AM, 23 commits. Church for the GitOps devout.", 140, trim=True) == \
        "Sunday at 10 AM, 23 commits. Church for the GitOps devout."
