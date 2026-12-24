"""Tools for the grown-up who runs the site. There is no email, so these things happen here.

Usage:  uv run --directory server python -m app.manage <command>
"""

import argparse
import getpass
import sys
import time

from . import auth, backup, db, invites, progress

MONTHS_KEPT = 24


def reset_password(username, password):
    with db.connect() as connection:
        user = db.find_user(connection, username)
        if user:
            auth.set_password(connection, user["id"], password)
    return user is not None


def daily():
    """What the server does every day: a backup, and forgetting learners who left long ago."""
    print("Backup:", backup.make())
    with db.connect() as connection:
        print("Accounts without a visit for", MONTHS_KEPT, "months, deleted:", db.forget_unused(connection, MONTHS_KEPT))


def _parser():
    parser = argparse.ArgumentParser(prog="python -m app.manage", description="Tools for the grown-up who runs the site.")
    commands = parser.add_subparsers(dest="command", required=True, metavar="command")

    def add(name, about, *arguments):
        command = commands.add_parser(name, help=about, description=about)
        for argument, options in arguments:
            command.add_argument(argument, **options)

    learner = ("username", {"help": "the player name"})
    add("invite", "make an invitation code",
        ("label", {"help": "who it is for, such as 'Class 6B'"}),
        ("--players", {"type": int, "default": 1, "help": "how many can join with it (1)"}),
        ("--days", {"type": int, "default": 30, "help": "how long it works (30)"}))
    add("invites", "show all invitations")
    add("cancel-invite", "stop an invitation", ("code", {}))
    add("reset-password", "give a learner a new password", learner)
    add("export", "show everything stored about a learner", learner)
    add("delete", "delete a learner and all their progress", learner)
    add("admin", "open every chapter for somebody, with everything completed", learner,
        ("--off", {"action": "store_true", "help": "make them a normal learner again"}))
    add("backup", "make a copy of the database now")
    add("backups", "show all copies")
    add("restore", "put a copy back", ("file", {}))
    add("daily", "make a backup and delete accounts that nobody uses",
        ("--forever", {"action": "store_true", "help": "do it again every day"}))
    return parser


def main(arguments=None):
    wanted = _parser().parse_args(arguments)
    db.create_tables()
    if wanted.command == "reset-password":
        password = getpass.getpass("New password (8 characters or more): ")
        if len(password) < 8 or auth.is_easy(password, wanted.username):
            return "That password is too short or too easy to guess."
        return None if reset_password(wanted.username, password) else "There is no learner with that name."
    if wanted.command == "backup":
        print(backup.make())
    elif wanted.command == "backups":
        print(*backup.all_copies(), sep="\n")
    elif wanted.command == "restore":
        try:
            print("Done. The database of before is in", backup.restore(wanted.file))
        except RuntimeError as problem:
            return str(problem)
    elif wanted.command == "daily":
        while True:
            daily()
            if not wanted.forever:
                break
            sys.stdout.flush()
            time.sleep(24 * 3600)
    else:
        with db.connect() as connection:
            return _with_database(connection, wanted)
    return None


def _with_database(connection, wanted):
    if wanted.command == "invite":
        if wanted.players < 1 or wanted.days < 1:
            return "An invitation needs at least 1 player and 1 day."
        print(invites.create(connection, wanted.label, wanted.players, wanted.days))
    elif wanted.command == "invites":
        for row in invites.everyone(connection):
            code = f"{row['code'][:5]}-{row['code'][5:]}"
            print(f"{code}  {row['used']}/{row['players']} players  until {row['ends_at'][:10]}  {row['label']}")
    elif wanted.command == "cancel-invite":
        return None if invites.cancel(connection, wanted.code) else "There is no such invitation."
    else:
        user = db.find_user(connection, wanted.username)
        if user is None:
            return "There is no learner with that name."
        if wanted.command == "admin":
            connection.execute("UPDATE users SET admin = ? WHERE id = ?", (not wanted.off, user["id"]))
            print(user["username"], "is a normal learner again." if wanted.off else "is an admin now.")
        elif wanted.command == "export":
            print(progress.everything_about(connection, user["id"]))
        elif input(f"Delete {user['username']} and all their progress? Type the name again: ") == user["username"]:
            connection.execute("DELETE FROM users WHERE id = ?", (user["id"],))
            print("Deleted. Copies in the backups disappear after", backup.KEEP, "days.")
        else:
            return "The names differ, so nothing was deleted."
    return None


if __name__ == "__main__":
    sys.exit(main())
