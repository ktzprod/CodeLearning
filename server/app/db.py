"""SQLite storage for accounts, sessions and progress."""

import os
import sqlite3
from contextlib import contextmanager
from datetime import date
from pathlib import Path

DEFAULT_PATH = Path(__file__).resolve().parents[2] / "data" / "codelearning.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY,
    username TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS invites (
    code TEXT PRIMARY KEY,
    label TEXT NOT NULL,
    players INTEGER NOT NULL,
    used INTEGER NOT NULL DEFAULT 0,
    ends_at TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE IF NOT EXISTS sessions (
    token_hash TEXT PRIMARY KEY,
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    expires_at INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS progress (
    user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    exercise_id TEXT NOT NULL,
    code TEXT,
    hint_used INTEGER NOT NULL DEFAULT 0,
    solution_seen INTEGER NOT NULL DEFAULT 0,
    stars INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (user_id, exercise_id)
);
"""

# Added after the first version. They stay empty for accounts that are older.
NEW_USER_COLUMNS = {"consent_by": "TEXT", "consent_at": "TEXT", "privacy_version": "TEXT", "last_seen": "TEXT",
                    "admin": "INTEGER NOT NULL DEFAULT 0"}


def path():
    return Path(os.environ.get("CODELEARNING_DB", DEFAULT_PATH))


def create_tables():
    path().parent.mkdir(parents=True, exist_ok=True)
    with connect() as db:
        db.execute("PRAGMA journal_mode = WAL")
        db.executescript(SCHEMA)
        known = {row["name"] for row in db.execute("PRAGMA table_info(users)")}
        for name, kind in NEW_USER_COLUMNS.items():
            if name not in known:
                db.execute(f"ALTER TABLE users ADD COLUMN {name} {kind}")
        # Learners of before start their two years today.
        db.execute("UPDATE users SET last_seen = CURRENT_DATE WHERE last_seen IS NULL")


def find_user(db, username):
    return db.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()


def mark_seen(db, user):
    """Remember the day of the last visit, and nothing more precise."""
    if user["last_seen"] != date.today().isoformat():
        db.execute("UPDATE users SET last_seen = CURRENT_DATE WHERE id = ? AND last_seen <> CURRENT_DATE", (user["id"],))


def forget_unused(db, months):
    return db.execute("DELETE FROM users WHERE last_seen < date('now', ?)", (f"-{months} months",)).rowcount


@contextmanager
def connect():
    """One short transaction: saved on success, undone on error, always closed."""
    db = sqlite3.connect(path(), timeout=10)
    db.row_factory = sqlite3.Row
    db.execute("PRAGMA foreign_keys = ON")
    db.execute("PRAGMA synchronous = NORMAL")  # safe with WAL, and much faster
    try:
        with db:
            yield db
    finally:
        db.close()
