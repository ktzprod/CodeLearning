"""Loads the lessons from content/*.toml, in file name order."""

import sys
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

if sys.version_info >= (3, 11):
    import tomllib
else:
    import tomli as tomllib

CONTENT = Path(__file__).resolve().parents[2] / "content"
WORLDS = ("village", "arcade", "jungle", "galaxy")


@dataclass(frozen=True)
class Exercise:
    id: str
    title: str
    view: str
    text: str
    starter: str
    solution: str
    check: str
    hint: str


@dataclass(frozen=True)
class Chapter:
    number: int
    world: str
    title: str
    summary: str
    loot: dict
    exercises: tuple[Exercise, ...]


class Curriculum:
    def __init__(self, chapters):
        self.chapters = tuple(chapters)
        self._where = {}
        for chapter in self.chapters:
            if chapter.world not in WORLDS:
                raise ValueError(f"Chapter {chapter.number} has an unknown world: {chapter.world}")
            for exercise in chapter.exercises:
                if exercise.id in self._where:
                    raise ValueError(f"Two exercises are called {exercise.id}")
                if exercise.view not in ("2d", "3d"):
                    raise ValueError(f"{exercise.id} has an unknown view: {exercise.view}")
                self._where[exercise.id] = (chapter, exercise)

    def find(self, exercise_id):
        """Return (chapter, exercise), or None when there is no such exercise."""
        return self._where.get(exercise_id)

    def after(self, exercise_id):
        """The id of the exercise that follows in the learning path, or None."""
        order = list(self._where)
        index = order.index(exercise_id) + 1
        return order[index] if index < len(order) else None


def load(folder=CONTENT):
    chapters = []
    for number, path in enumerate(sorted(folder.glob("*.toml")), start=1):
        data = tomllib.loads(path.read_text(encoding="utf-8"))
        exercises = tuple(Exercise(**item) for item in data.pop("exercise"))
        chapters.append(Chapter(number=number, exercises=exercises, **data))
    if not chapters:
        raise ValueError(f"No lessons found in {folder}")
    return Curriculum(chapters)


@lru_cache(maxsize=1)
def curriculum():
    return load()
