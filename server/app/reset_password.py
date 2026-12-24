"""Give a learner a new password. There is no email, so a grown-up does it here.

Usage:  uv run --directory server python -m app.reset_password <username>
"""

import getpass
import sys

from . import auth, db


def reset(username, password):
    with db.connect() as connection:
        user = connection.execute("SELECT id FROM users WHERE username = ?", (username,)).fetchone()
        if user is None:
            return False
        connection.execute("UPDATE users SET password = ? WHERE id = ?", (auth.hash_password(password), user["id"]))
        connection.execute("DELETE FROM sessions WHERE user_id = ?", (user["id"],))
    return True


if __name__ == "__main__":
    if len(sys.argv) != 2:
        sys.exit(__doc__)
    new_password = getpass.getpass("New password (8 characters or more): ")
    if len(new_password) < 8:
        sys.exit("That password is too short.")
    sys.exit(0 if reset(sys.argv[1], new_password) else "There is no learner with that name.")
