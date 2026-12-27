"""The player has no build step and no JS tests, so check here what would only show up in the browser."""
import pathlib
import re

WEB = pathlib.Path(__file__).parents[1] / "web"
CARDS = {name: body for f in (WEB / "cards").glob("*.js")
         for name, body in re.findall(r"^export const (\w+) = \{\n(.*?)^\};", f.read_text(), flags=re.M | re.S)}


def test_every_card_is_in_the_story_and_moves():
    listed = re.search(r"^const CARDS = \[(.*)\];", (WEB / "cards.js").read_text(), flags=re.M).group(1).split(", ")
    assert len(listed) == len(set(listed)) and set(listed) == set(CARDS)
    css = (WEB / "styles.css").read_text()
    for name, body in CARDS.items():
        for part in (rf'^  theme: "{name}",', r"^  name: ", r"^  wipe: \[", r"^  draw\(", r"^  play\(m, "):
            assert re.search(part, body, flags=re.M), (name, part)
        assert f'[data-theme="{name}"]' in css, name


def test_every_import_exists_and_is_in_the_image():
    dockerfile = (WEB / "Dockerfile").read_text()
    for f in WEB.rglob("*.js"):
        for path in re.findall(r'^import .* from "(.*)";', f.read_text(), flags=re.M):
            target = (f.parent / path).resolve()
            assert target.is_file(), (f.name, path)
            folder = target.parent.relative_to(WEB.resolve())
            assert ("*.js" if folder == pathlib.Path(".") else f"COPY {folder}/ ") in dockerfile, folder
