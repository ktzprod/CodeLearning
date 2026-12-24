"""Proves that every exercise can be solved, and that none is solved from the start."""

import ast
import re

import pytest
from runner import Runner

from app.curriculum import CONTENT, LANGUAGES, curriculum, message_nodes, translate_check

EXERCISES = [pytest.param(e, id=f"{language}-{e.id}")
             for language in LANGUAGES for chapter in curriculum(language).chapters for e in chapter.exercises]
MISSION = ("**Your mission:**", "**Ta mission\u00a0:**", "**Tu misión:**")
BUGGY_ON_PURPOSE = {"bug-hunt"}


@pytest.mark.parametrize("exercise", EXERCISES)
def test_solution_passes(exercise):
    runner = Runner()
    result = runner.run(exercise.solution)
    assert result["error"] is None
    if result["live"]:
        for _ in range(60):
            assert runner.tick(["right", "space"])["error"] is None
    verdict = Runner().check(exercise.solution, exercise.check)
    assert verdict["passed"], verdict["message"]


@pytest.mark.parametrize("exercise", EXERCISES)
def test_starter_does_not_pass_but_gives_feedback(exercise):
    verdict = Runner().check(exercise.starter, exercise.check)
    assert not verdict["passed"]
    assert verdict["message"]
    if exercise.id not in BUGGY_ON_PURPOSE:
        assert Runner().run(exercise.starter)["error"] is None
        assert "stopped with an error" not in verdict["message"], verdict["message"]


@pytest.mark.parametrize("exercise", EXERCISES)
def test_texts_are_complete(exercise):
    assert exercise.title and exercise.hint
    assert any(mission in exercise.text for mission in MISSION)


def test_the_path_goes_from_basics_to_3d():
    chapters = curriculum().chapters
    assert len(chapters) == 20
    assert [c.world for c in chapters] == ["village"] * 7 + ["arcade"] * 4 + ["jungle"] * 3 + ["galaxy"] * 6
    assert all(c.loot["emoji"] and c.loot["name"] for c in chapters)


@pytest.mark.parametrize("language", [x for x in LANGUAGES if x != "en"])
def test_every_part_is_translated(language):
    for english, other in zip(curriculum().chapters, curriculum(language).chapters):
        assert other.title != english.title
        assert other.summary != english.summary
        assert other.loot["name"] != english.loot["name"]
        assert other.loot["emoji"] == english.loot["emoji"]
        for one, two in zip(english.exercises, other.exercises):
            assert two.id == one.id
            assert two.title != one.title and two.text != one.text
            # Emoji and code examples in a lesson must survive the translation.
            assert two.text.count("```") == one.text.count("```"), two.id
            for before, after in zip(message_nodes(one.check), message_nodes(two.check)):
                assert ast.unparse(before) != ast.unparse(after), two.id
                assert _values(before) == _values(after), f"{two.id}: {ast.unparse(after)}"


def _values(message):
    """The {values} that an f-string message shows."""
    return sorted(ast.unparse(n) for n in ast.walk(message) if isinstance(n, ast.FormattedValue))


@pytest.mark.parametrize("language", [x for x in LANGUAGES if x != "en"])
def test_code_comments_are_translated(language):
    for one, two in zip(EXERCISES[:67], [e for c in curriculum(language).chapters for e in c.exercises]):
        comments = re.findall(r"# [A-Z].*", one.values[0].starter)
        assert not [c for c in comments if c in two.starter], two.id


def test_translations_have_no_leftovers():
    names = {p.name for p in CONTENT.glob("*.toml")}
    for language in ("fr", "es"):
        assert {p.name for p in (CONTENT / language).glob("*.toml")} == names


def test_a_missing_message_is_noticed():
    with pytest.raises(ValueError, match="2 messages, but 1"):
        translate_check("expect(a, 'x')\nexpect(b, 'y')", ["z"])


# Answers that are nearly right. Each one changes something in the solution.
NEARLY_RIGHT = [
    ("fox-walk", "fox.move(0, 80)", "fox.move(0, 100)"),
    ("change-variable", "power += 100\nwait(1)", "power += 100"),
    ("for-range", "range(10):\n    snail.move(30, 0)", "range(1):\n    snail.move(300, 0)"),
    ("nested-loops", "column * 50", "column * 45"),
    ("jump", "speed_y = 12", "speed_y = 11"),
    ("jump", "speed_y = 12", "speed_y = 13"),
    ("catch-game", "apple.y = TOP", "apple.y = 0"),
    ("enemy-list", "meteor.y = TOP", "meteor.y = 0"),
    ("draw-map", "40, 40, \"gray\"", "30, 30, \"gray\""),
    ("draw-map", "\"gray\"", "\"red\""),
    ("chase", "distance >= speed", "distance > 0"),
    ("state-machine", "distance < 80", "distance < 60"),
    ("state-machine", "distance > 150", "distance > 180"),
    ("first-cube", "1.5, \"white\"", "1.5, \"red\""),
    ("dot-product", "> 0.7", "> 0.5"),
    ("bounce-3d", "* 0.8", "* 0.9"),
    ("bounce-3d", "* 0.8", "* 0.7"),
]


@pytest.mark.parametrize(("exercise_id", "right", "wrong"), NEARLY_RIGHT)
def test_nearly_right_is_not_right(exercise_id, right, wrong):
    exercise = curriculum().find(exercise_id)[1]
    assert right in exercise.solution
    assert not Runner().check(exercise.solution.replace(right, wrong), exercise.check)["passed"]


def test_the_fox_may_take_another_way_to_the_pizza():
    exercise = curriculum().find("fox-walk")[1]
    start = 'pizza = Sprite("🍕", 100, 80)\nfox = Sprite("🦊", 0, 0)\n'
    steps = "fox.move(50, 0)\nfox.move(50, 0)\nfox.move(0, 50)\nfox.move(0, {})"
    assert Runner().check(start + steps.format(30), exercise.check)["passed"]
    verdict = Runner().check(start + steps.format(50), exercise.check)
    assert not verdict["passed"]
    assert "100, 100" in verdict["message"]


@pytest.mark.parametrize("words", ["", "Hello, world!", "a" * 500, "\n".join("abcdef"), "🦊 é ¡"])
def test_the_robot_says_what_is_printed(words):
    scene = curriculum().find("hello")[1].scene
    result = Runner().run(f"print({words!r})" if words else "", scene)
    assert result["error"] is None
    speech = {t["speech"] for frame in result["frames"] for t in frame["things"]}
    assert (words.split("\n")[0][:120] or "Zzz…") in speech
    assert sum(frame["seconds"] for frame in result["frames"]) < 13
