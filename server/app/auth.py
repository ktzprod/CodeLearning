"""Passwords, sessions and protection against password guessing."""

import base64
import hashlib
import hmac
import secrets
import time
from collections import defaultdict, deque
from threading import Lock

from zxcvbn import zxcvbn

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
        "SELECT users.id, users.username, users.last_seen, users.privacy_version, users.admin"
        " FROM sessions JOIN users ON users.id = user_id"
        " WHERE token_hash = ? AND expires_at >= ?",
        (_token_hash(token), int(time.time())),
    ).fetchone()


# Words that the list of common passwords misses.
_KNOWN = ("codelearning", "pyxelia", "contraseña", "contrasena", "motdepasse", "azerty")


def is_easy(password, username):
    """True for passwords that a guessing program tries first, such as 12345678."""
    return zxcvbn(password[:72], user_inputs=[username, *_KNOWN])["score"] < 2


def set_password(db, user_id, password):
    """Also logs the learner out everywhere, in case somebody else knew the old password."""
    db.execute("UPDATE users SET password = ? WHERE id = ?", (hash_password(password), user_id))
    db.execute("DELETE FROM sessions WHERE user_id = ?", (user_id,))


def close_session(db, token):
    db.execute("DELETE FROM sessions WHERE token_hash = ?", (_token_hash(token),))


class Limit:
    """Allows a number of tries for each key, such as a name or an address, in a period."""

    def __init__(self, tries, seconds):
        self.tries, self.seconds = tries, seconds
        self._times = defaultdict(deque)
        self._lock = Lock()

    def allow(self, key):
        """Count one try. False when there were too many already."""
        now = time.monotonic()
        with self._lock:
            if len(self._times) > 10_000:
                self._forget_old(now)
            times = self._times[key]
            while times and times[0] <= now - self.seconds:
                times.popleft()
            if len(times) >= self.tries:
                return False
            times.append(now)
            return True

    def forgive(self, key):
        """Take back the last try, because it was a good one."""
        with self._lock:
            if self._times.get(key):
                self._times[key].pop()

    def reset(self, key=None):
        with self._lock:
            if key is None:
                self._times.clear()
            else:
                self._times.pop(key, None)

    def _forget_old(self, now):
        for key in [k for k, times in self._times.items() if not times or times[-1] <= now - self.seconds]:
            del self._times[key]


class LoginGuard:
    """Slows down password guessing.

    A class or a family often shares one address, so an address may try more often
    than one name. Somebody else's wrong passwords only block a name for their own
    address, unless there are very many.
    """

    def __init__(self):
        self.name_here = Limit(8, 300)
        self.name_anywhere = Limit(100, 3600)
        self.address = Limit(100, 300)

    def _limits(self, username, address):
        name = username.lower()
        return (self.address, address), (self.name_here, (name, address)), (self.name_anywhere, name)

    def allow(self, username, address):
        """Count a try before the password is checked, so tries at the same time count too."""
        return all(limit.allow(key) for limit, key in self._limits(username, address))

    def succeeded(self, username, address):
        for limit, key in self._limits(username, address):
            limit.forgive(key)
        self.name_here.reset((username.lower(), address))

    def reset(self):
        for limit in (self.name_here, self.name_anywhere, self.address):
            limit.reset()
