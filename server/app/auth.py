"""Passwords, sessions and protection against password guessing."""

import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque

SESSION_SECONDS = 30 * 24 * 3600
_SCRYPT = {"n": 2**14, "r": 8, "p": 5}


def hash_password(password):
    salt = secrets.token_bytes(16)
    digest = hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT)
    return f"{base64.b64encode(salt).decode()}${base64.b64encode(digest).decode()}"


def password_matches(password, stored):
    salt, digest = (base64.b64decode(part) for part in stored.split("$"))
    return hmac.compare_digest(hashlib.scrypt(password.encode(), salt=salt, **_SCRYPT), digest)


# Compared against when a username does not exist, so both cases take as long.
DUMMY_HASH = hash_password(secrets.token_hex(8))


def _token_hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(db, user_id):
    """Create a session and return its token. Only a hash of it is stored."""
    token = secrets.token_urlsafe(32)
    now = int(time.time())
    db.execute("DELETE FROM sessions WHERE expires_at < ?", (now,))
    db.execute("INSERT INTO sessions VALUES (?, ?, ?)", (_token_hash(token), user_id, now + SESSION_SECONDS))
    return token


def session_user(db, token):
    if not token:
        return None
    return db.execute(
        "SELECT users.id, users.username FROM sessions JOIN users ON users.id = user_id"
        " WHERE token_hash = ? AND expires_at >= ?",
        (_token_hash(token), int(time.time())),
    ).fetchone()


def close_session(db, token):
    db.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))


class LoginGuard:
    """Blocks a username for a while after too many wrong passwords."""

    def __init__(self, tries=8, seconds=300):
        self.tries, self.seconds = tries, seconds
        self._failures = defaultdict(deque)

    def blocked(self, username):
        failures = self._failures.get(username.lower())
        if not failures:
            return False
        while failures and failures[0] < time.monotonic() - self.seconds:
            failures.popleft()
        return len(failures) >= self.tries

    def failed(self, username):
        if len(self._failures) > 10_000:
            self._failures.clear()
        self._failures[username.lower()].append(time.monotonic())

    def succeeded(self, username):
        self._failures.pop(username.lower(), None)
