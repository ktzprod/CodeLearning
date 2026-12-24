"""Loads the lessons from content/*.toml, in file name order.

English is the original. content/<language>/ holds one file with the same name
per chapter, with everything a learner reads. Python names stay in English in
every language, like in real programs.
"""

import ast
import re
import sys
from dataclasses import dataclass, replace
from functools import cache
from pathlib import Path

if sys.version_info >= (3, 11):
    import tomllib
else:
    import tomli as tomllib

CONTENT = Path(__file__).resolve().parents[2] / "content"
LANGUAGES = ("en", "fr", "es")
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
    scene: str = ""  # Python that shows the printed "lines" when a program puts nothing on stage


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


def message_nodes(check):
    """The messages of a check: the second argument of every expect(), in order."""
    calls = [n for n in ast.walk(ast.parse(check)) if isinstance(n, ast.Call)
             and isinstance(n.func, ast.Name) and n.func.id == "expect"]
    return sorted((call.args[1] for call in calls), key=lambda n: (n.lineno, n.col_offset))


def _swap_words(code, words):
    for old, new in words.items():
        code = code.replace(old, new)
    return code


def translate_check(check, messages):
    """Put translated messages in a check, in the same order as the English ones."""
    nodes = message_nodes(check)
    if len(nodes) != len(messages):
        raise ValueError(f"The check has {len(nodes)} messages, but {len(messages)} are translated")
    # Python counts columns in bytes, so the replacing happens in bytes too.
    lines = [line.encode() for line in check.splitlines(keepends=True)]
    for node, message in reversed(list(zip(nodes, messages))):
        if node.lineno != node.end_lineno:
            raise ValueError("Keep each message of a check on one line")
        mark = "f" if isinstance(node, ast.JoinedStr) else ""
        line = lines[node.lineno - 1]
        text = f'{mark}"""{message}"""'.encode()
        lines[node.lineno - 1] = line[:node.col_offset] + text + line[node.end_col_offset:]
    return b"".join(lines).decode()


def _french_spaces(text):
    """French puts a space before ! ? : ; and it must not start a new line. Code is left alone."""
    parts = re.split(r"(```.*?```|`[^`]*`)", text, flags=re.DOTALL)
    return "".join(p if p.startswith("`") else re.sub(r" (?=[!?:;»])|(?<=«) ", "\u00a0", p) for p in parts)


def _translate(exercise, words, language):
    code = words.get("code", {})
    if language == "fr":
        words = {**words, **{part: _french_spaces(words[part]) for part in ("title", "text", "hint")}}
    return replace(
        exercise,
        title=words["title"],
        text=words["text"],
        hint=words["hint"],
        starter=_swap_words(exercise.starter, code),
        solution=_swap_words(exercise.solution, code),
        check=translate_check(_swap_words(exercise.check, code), words["messages"]),
    )


def _read(path):
    return tomllib.loads(path.read_text(encoding="utf-8"))


def load(language="en", folder=CONTENT):
    chapters = []
    for number, path in enumerate(sorted(folder.glob("*.toml")), start=1):
        data = _read(path)
        exercises = [Exercise(**item) for item in data.pop("exercise")]
        if language != "en":
            words = _read(folder / language / path.name)
            data.update(title=words["title"], summary=words["summary"],
                        loot={**data["loot"], "name": words["loot"]})
            try:
                exercises = [_translate(e, words[e.id], language) for e in exercises]
            except (KeyError, ValueError) as problem:
                raise ValueError(f"{language}/{path.name}: {problem}") from problem
        chapters.append(Chapter(number=number, exercises=tuple(exercises), **data))
    if not chapters:
        raise ValueError(f"No lessons found in {folder}")
    return Curriculum(chapters)


@cache
def curriculum(language="en"):
    return load(language)
