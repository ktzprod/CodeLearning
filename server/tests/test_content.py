"""Proves that every exercise can be solved, and that none is solved from the start."""

import pytest
from runner import Runner

from app.curriculum import curriculum

EXERCISES = [e for chapter in curriculum().chapters for e in chapter.exercises]
BUGGY_ON_PURPOSE = {"bug-hunt"}


@pytest.mark.parametrize("exercise", EXERCISES, ids=lambda e: e.id)
def test_solution_passes(exercise):
    runner = Runner()
    result = runner.run(exercise.solution)
    assert result["error"] is None
    if result["live"]:
        for _ in range(60):
            assert runner.tick(["right", "space"])["error"] is None
    verdict = Runner().check(exercise.solution, exercise.check)
    assert verdict["passed"], verdict["message"]


@pytest.mark.parametrize("exercise", EXERCISES, ids=lambda e: e.id)
def test_starter_does_not_pass_but_gives_feedback(exercise):
    verdict = Runner().check(exercise.starter, exercise.check)
    assert not verdict["passed"]
    assert verdict["message"]
    if exercise.id not in BUGGY_ON_PURPOSE:
        assert Runner().run(exercise.starter)["error"] is None
        assert "stopped with an error" not in verdict["message"], verdict["message"]


@pytest.mark.parametrize("exercise", EXERCISES, ids=lambda e: e.id)
def test_texts_are_complete(exercise):
    assert exercise.title and exercise.hint
    assert "Your mission" in exercise.text


def test_the_path_goes_from_basics_to_3d():
    chapters = curriculum().chapters
    assert len(chapters) == 20
    assert [c.world for c in chapters] == ["village"] * 7 + ["arcade"] * 4 + ["jungle"] * 3 + ["galaxy"] * 6
    assert all(c.loot["emoji"] and c.loot["name"] for c in chapters)
