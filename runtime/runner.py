"""Runs learners' code, keeps games ticking and checks answers.

The same file runs in the browser (inside Pyodide) and in the server's tests,
so every exercise can be proven solvable without opening a browser.
"""

import ast
import builtins
import contextlib
import io
import json
import random
import traceback

import stage as stage_module
from stage import LEARNER_FILE, PUBLIC, StageError, stage

MAX_OUTPUT = 8000


class NotYet(Exception):
    """The answer is not right yet. The message tells the learner why."""


class _Output(io.StringIO):
    def write(self, text):
        room = MAX_OUTPUT - self.tell()
        if room <= 0:
            return len(text)
        if len(text) > room:
            text = text[:room] + "\n… (too much to show)"
        return super().write(text)


# --- friendly errors -------------------------------------------------------

_HINTS = {
    "IndentationError": "Check the spaces at the start of the line. Code inside a block needs 4 spaces.",
    "NameError": "Python does not know this name. Check the spelling, and that you created it first.",
    "TypeError": "Two things do not fit together here, like adding a number to words.",
    "ValueError": "The kind of value is right, but Python cannot use this one.",
    "IndexError": "You asked for a place that is not in the list. Remember that lists start at 0.",
    "KeyError": "This key is not in the dictionary.",
    "AttributeError": "This thing has no part with that name. Check the spelling after the dot.",
    "ZeroDivisionError": "Nobody can divide by zero, not even a computer!",
    "RecursionError": "A function keeps calling itself and never stops.",
    "ModuleNotFoundError": "Python cannot find that module. Check the spelling after import.",
    "UnboundLocalError": "The function changes a variable from outside. Add a line with 'global' and its name.",
    "SyntaxError": "Python cannot read this line. Look for a missing bracket, quote or colon.",
    "EOFError": "input() does not work here. Put the value in a variable instead.",
}


def _explain(error):
    if isinstance(error, SyntaxError):
        line = error.lineno
        message = error.msg
    else:
        lines = [f.lineno for f in traceback.extract_tb(error.__traceback__)
                 if f.filename == LEARNER_FILE]
        line = lines[-1] if lines else None
        message = str(error)
    name = type(error).__name__
    if isinstance(error, StageError):
        return {"type": "Oops", "message": message, "hint": "", "line": line}
    hint = next((_HINTS[c.__name__] for c in type(error).__mro__ if c.__name__ in _HINTS), "")
    return {"type": name, "message": message, "hint": hint, "line": line}


# --- running ---------------------------------------------------------------

def _no_input(prompt=""):
    raise EOFError("input() is not available on the stage")


def _fresh_namespace():
    stage.reset()
    names = {**PUBLIC, "camera": stage.camera}
    safe_builtins = {**vars(builtins), "input": _no_input}
    return {"__name__": "__main__", "__builtins__": safe_builtins, **names}


def _execute(tree_or_source, namespace, output):
    code = compile(tree_or_source, LEARNER_FILE, "exec")
    with contextlib.redirect_stdout(output):
        exec(code, namespace)


def _variables(namespace):
    """The learner's own simple variables, for the 'memory' panel."""
    shown = []
    for name, value in list(namespace.items()):
        if name.startswith("_") or PUBLIC.get(name, stage) is value or name == "camera":
            continue
        if isinstance(value, (int, float, str, bool, list, dict, tuple, set, type(None), stage_module.Thing)):
            try:
                text = repr(round(value, 3) if isinstance(value, float) else value)
            except Exception:
                text = "?"
            shown.append({"name": name, "value": text if len(text) <= 60 else text[:59] + "…",
                          "type": type(value).__name__})
    return shown[:20]


class Runner:
    def __init__(self):
        self.namespace = {}

    def run(self, source):
        """Run a whole program. Returns everything the page needs to show it."""
        output = _Output()
        error = None
        self.namespace = _fresh_namespace()
        try:
            _execute(source, self.namespace, output)
        except (Exception, SystemExit) as problem:
            error = _explain(problem)
        final = self._final_frame()
        if final is not None:
            stage.frames.append(final)
        live = error is None and callable(self.namespace.get("update"))
        stage.live = live
        return {
            "output": output.getvalue(),
            "error": error,
            "frames": stage.frames,
            "variables": _variables(self.namespace),
            "live": live,
        }

    def tick(self, keys):
        """Advance a game by one step."""
        output = _Output()
        error = None
        stage.keys = set(keys)
        try:
            with contextlib.redirect_stdout(output):
                self.namespace["update"]()
        except (Exception, SystemExit) as problem:
            error = _explain(problem)
        return {
            "output": output.getvalue(),
            "error": error,
            "frame": self._final_frame(),
            "variables": _variables(self.namespace),
        }

    @staticmethod
    def _final_frame():
        try:
            return stage.snapshot()
        except StageError:
            return None

    def check(self, source, check_source):
        """Run a program, then its exercise's check. Returns passed and a message."""
        try:
            attempt = Attempt(source)
            exec(compile(check_source, "<check>", "exec"), attempt.tools())
        except NotYet as reason:
            return {"passed": False, "message": str(reason)}
        except (Exception, SystemExit) as problem:
            details = _explain(problem)
            where = f" (line {details['line']})" if details["line"] else ""
            return {"passed": False,
                    "message": f"Your code stopped with an error{where}: {details['message']} {details['hint']}".strip()}
        return {"passed": True, "message": "It works!"}


# --- checking --------------------------------------------------------------

class _Replace(ast.NodeTransformer):
    """Swaps the first top-level value of chosen variables, to try other inputs."""

    def __init__(self, values):
        self.values = dict(values)

    def visit_Module(self, node):
        for statement in node.body:
            if isinstance(statement, ast.Assign) and len(statement.targets) == 1:
                target = statement.targets[0]
                if isinstance(target, ast.Name) and target.id in self.values:
                    value = ast.parse(repr(self.values.pop(target.id)), mode="eval").body
                    statement.value = value
        for name in self.values:
            raise NotYet(f"Keep a variable called {name} in your program.")
        return ast.fix_missing_locations(node)


_SYNTAX = {
    "if": ast.If, "else": ast.If, "for": ast.For, "while": ast.While, "def": ast.FunctionDef,
    "return": ast.Return, "class": ast.ClassDef, "and": ast.And, "or": ast.Or, "not": ast.Not,
    "f-string": ast.JoinedStr, "list": ast.List, "dict": ast.Dict,
}


class Attempt:
    """One learner's program, with the tools that checks use to examine it."""

    def __init__(self, source):
        self.source = source
        self.tree = ast.parse(source, LEARNER_FILE)
        self.rerun()

    def rerun(self, **values):
        """Run the program again, with other starting values for some variables."""
        tree = _Replace(values).visit(ast.parse(self.source, LEARNER_FILE))
        random.seed(7)
        output = _Output()
        self.ns = _fresh_namespace()
        _execute(tree, self.ns, output)
        self.output = output.getvalue()
        self.lines = [line.strip() for line in self.output.strip().splitlines()]
        self.frames = stage.frames + [stage.snapshot()]
        stage.live = True
        return self

    def tools(self):
        return {
            "me": self, "expect": self.expect, "get": self.get, "call": self.call,
            "uses": self.uses, "things": self.things, "play": self.play, "rerun": self.rerun,
            "close": self.close, "said": self.said, "touching": stage_module.touching,
            "stage": stage,
        }

    @staticmethod
    def expect(condition, message):
        if not condition:
            raise NotYet(message)

    def get(self, name):
        if name not in self.ns:
            raise NotYet(f"I cannot find anything called {name}. Did you create it?")
        return self.ns[name]

    def call(self, name, *args):
        function = self.get(name)
        if not callable(function):
            raise NotYet(f"{name} should be a function. Start it with: def {name}(")
        with contextlib.redirect_stdout(io.StringIO()):
            return function(*args)

    def uses(self, word):
        kind = _SYNTAX[word]
        nodes = [n for n in ast.walk(self.tree) if isinstance(n, kind)]
        if word == "else":
            nodes = [n for n in nodes if n.orelse]
        return bool(nodes)

    @staticmethod
    def things(kind=None, picture=None):
        """Visible things, optionally only of one kind or with one picture."""
        return [t for t in stage.things if t.visible
                and (kind is None or t.kind == kind)
                and (picture is None or getattr(t, "picture", None) == picture)]

    def said(self):
        """Everything said on the stage, in order."""
        words, latest = [], {}
        for frame in self.frames:
            for thing in frame["things"]:
                if thing["speech"] and latest.get(thing["id"]) != thing["speech"]:
                    words.append(thing["speech"])
                latest[thing["id"]] = thing["speech"]
        return words

    def play(self, ticks=1, keys=()):
        """Play a game for some ticks while holding some keys."""
        update = self.ns.get("update")
        if not callable(update):
            raise NotYet("Your game needs a function called update(). It runs again and again.")
        stage.keys = {keys} if isinstance(keys, str) else set(keys)
        with contextlib.redirect_stdout(io.StringIO()):
            for _ in range(ticks):
                update()
                stage.snapshot()

    @staticmethod
    def close(a, b, tolerance=0.01):
        try:
            pairs = list(zip(a, b)) if hasattr(a, "__iter__") else [(a, b)]
            if hasattr(a, "__len__") and hasattr(b, "__len__") and len(a) != len(b):
                return False
            return all(abs(x - y) <= tolerance for x, y in pairs)
        except TypeError:
            return False


# --- the browser talks to the runner in JSON ---------------------------------

_runner = Runner()


def run_json(source):
    return json.dumps(_runner.run(source))


def tick_json(keys_json):
    return json.dumps(_runner.tick(json.loads(keys_json)))


def check_json(source, check_source):
    return json.dumps(_runner.check(source, check_source))
