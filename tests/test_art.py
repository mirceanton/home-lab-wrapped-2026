from wrapped.enrich import clean_art


def recipe(**over):
    base = {
        "palette": ["#1a0a24", "#d4ff3a", "#ff2d87"],
        "shapes": [
            {"type": "circle", "cx": 50, "cy": 55, "r": 40, "color": 1, "anim": "pulse"},
            {"type": "circle", "cx": 38, "cy": 45, "r": 9, "color": 0, "anim": "blink"},
            {"type": "circle", "cx": 62, "cy": 45, "r": 9, "color": 0, "anim": "blink"},
            {"type": "triangle", "cx": 50, "cy": 62, "r": 6, "rotate": 180, "color": 2},
        ],
        "motion": "drop",
    }
    base.update(over)
    return base


def test_valid_recipe_survives():
    art = clean_art(recipe())
    assert art["motion"] == "drop"
    assert [s["type"] for s in art["shapes"]] == ["circle", "circle", "circle", "triangle"]
    assert art["shapes"][3]["anim"] == "none"


def test_markup_and_junk_never_survive():
    art = clean_art(recipe(
        palette=["#1a0a24", "red; background:url(x)", "<script>", "#d4ff3a", "#ffffff"],
        shapes=recipe()["shapes"] + [
            {"type": "foreignObject", "html": "<img onerror=alert(1)>"},
            {"type": "circle", "cx": "50\" onload=\"x", "cy": 5, "r": 5},
            {"type": "rect", "x": 1e9, "y": -5, "w": 10, "h": 10, "color": 99, "anim": "javascript:x"},
        ],
        motion="<b>"))
    assert art["palette"] == ["#1a0a24", "#d4ff3a", "#ffffff"]
    types = [s["type"] for s in art["shapes"]]
    assert "foreignObject" not in types and types.count("circle") == 3
    rect = art["shapes"][-1]
    assert rect == {"type": "rect", "color": 0, "anim": "none", "x": 100.0, "y": 0.0, "w": 10.0,
                    "h": 10.0, "rx": 0, "rotate": 0}
    assert art["motion"] == "pop"


def test_too_little_is_rejected():
    assert clean_art(recipe(palette=["#000000"])) is None
    assert clean_art(recipe(shapes=recipe()["shapes"][:2])) is None
    assert clean_art({"palette": "nope", "shapes": "nope"}) is None


def test_at_most_four_animated_shapes():
    shapes = [{"type": "circle", "cx": 10 * i, "cy": 50, "r": 4, "color": 0, "anim": "spin"} for i in range(8)]
    art = clean_art(recipe(shapes=shapes))
    assert sum(s["anim"] != "none" for s in art["shapes"]) == 4
