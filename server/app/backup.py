"""Daily copies of the database, and the way back from one."""

import os
import re
import sqlite3
from contextlib import closing
from datetime import datetime, timedelta, timezone
from pathlib import Path

from . import db

KEEP = 14
_NAME = re.compile(r"codelearning-\d{4}-\d\d-\d\d-\d{6}\.db")


def folder():
    return Path(os.environ.get("CODELEARNING_BACKUPS", db.path().parent / "backups"))


def _copy(source, target):
    """SQLite's own copy, which is correct even while learners are playing."""
    with closing(sqlite3.connect(source, timeout=30)) as a, closing(sqlite3.connect(target, timeout=30)) as b:
        a.backup(b)


def problem_with(path):
    """What is wrong with a copy, or None when it can be used."""
    try:
        with closing(sqlite3.connect(f"{Path(path).resolve().as_uri()}?mode=ro", uri=True)) as copy:
            answer = copy.execute("PRAGMA integrity_check").fetchone()[0]
            copy.execute("SELECT COUNT(*) FROM users").fetchone()
    except sqlite3.Error as error:
        return str(error)
    return None if answer == "ok" else answer


def all_copies():
    """Oldest first. The date is in the name."""
    return sorted(p for p in folder().glob("codelearning-*.db") if _NAME.fullmatch(p.name))


def make():
    """Make a copy, prove that it can be read, and only then remove the oldest ones."""
    folder().mkdir(parents=True, exist_ok=True)
    target = folder() / f"codelearning-{datetime.now(timezone.utc):%Y-%m-%d-%H%M%S}.db"
    unfinished = target.with_suffix(".part")
    unfinished.unlink(missing_ok=True)
    _copy(db.path(), unfinished)
    problem = problem_with(unfinished)
    if problem:
        unfinished.unlink()
        raise RuntimeError(f"The backup cannot be read: {problem}")
    unfinished.replace(target)
    for helper in ("-wal", "-shm"):  # SQLite can leave these empty files behind
        unfinished.with_name(unfinished.name + helper).unlink(missing_ok=True)
    for old in all_copies()[:-KEEP]:
        old.unlink()
    return target


def restore(path):
    """Put a copy back. The database of now is saved first, so this can be undone."""
    problem = problem_with(path)
    if problem:
        raise RuntimeError(f"This backup cannot be used: {problem}")
    before = db.path().with_name(f"before-restore-{datetime.now(timezone.utc):%Y-%m-%d-%H%M%S-%f}.db")
    if db.path().exists():
        _copy(db.path(), before)
    _copy(path, db.path())
    db.create_tables()  # an old copy may miss newer columns
    return before


def state():
    """'off' when backups were never made, 'old' when the last one is more than two days old."""
    copies = all_copies()
    if not copies:
        return "off"
    made = datetime.strptime(copies[-1].stem, "codelearning-%Y-%m-%d-%H%M%S").replace(tzinfo=timezone.utc)
    return "fresh" if datetime.now(timezone.utc) - made < timedelta(days=2) else "old"
