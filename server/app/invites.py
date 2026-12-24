"""Invitation codes: during the beta, only invited families and classes can join."""

import os
import re
import secrets

# Without letters and numbers that look alike.
_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"


def needed():
    return os.environ.get("CODELEARNING_INVITES") == "1"


def _clean(code):
    return re.sub(r"[^A-Z0-9]", "", code.upper())


def create(db, label, players=1, days=30):
    code = "".join(secrets.choice(_ALPHABET) for _ in range(10))
    db.execute(
        "INSERT INTO invites (code, label, players, ends_at) VALUES (?, ?, ?, datetime('now', ?))",
        (code, label, players, f"+{days} days"),
    )
    return f"{code[:5]}-{code[5:]}"


def use(db, code):
    """Take one place of an invitation. False when it does not exist, is full or is too old."""
    return db.execute(
        "UPDATE invites SET used = used + 1 WHERE code = ? AND used < players AND ends_at > CURRENT_TIMESTAMP",
        (_clean(code),),
    ).rowcount == 1


def cancel(db, code):
    return db.execute("DELETE FROM invites WHERE code = ?", (_clean(code),)).rowcount == 1


def everyone(db):
    return db.execute("SELECT * FROM invites ORDER BY created_at, code").fetchall()
