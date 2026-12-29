"""The tools of the grown-up: invitations, backups and rescues."""

import sqlite3

import pytest

from app import backup, db, manage


@pytest.fixture
def copies(learner, tmp_path, monkeypatch):
    monkeypatch.setenv("CODELEARNING_BACKUPS", str(tmp_path / "copies"))
    return tmp_path / "copies"


def names():
    with db.connect() as connection:
        return [row["username"] for row in connection.execute("SELECT username FROM users")]


def test_a_backup_can_be_put_back_and_undone(learner, copies, capsys):
    assert manage.main(["backup"]) is None
    copy = capsys.readouterr().out.strip()
    learner.post("/api/account/delete", json={"password": "banana-split"})
    assert names() == []
    assert manage.main(["restore", copy]) is None
    assert names() == ["Zoe"]
    assert learner.post("/api/login", json={"username": "Zoe", "password": "banana-split"}).status_code == 200
    before = next(db.path().parent.glob("before-restore-*.db"))
    assert manage.main(["restore", str(before)]) is None
    assert names() == []


def test_a_broken_copy_is_never_put_back(learner, copies, tmp_path):
    broken = tmp_path / "broken.db"
    broken.write_bytes(b"not a database" * 100)
    assert "cannot be used" in manage.main(["restore", str(broken)])
    assert "cannot be used" in manage.main(["restore", str(tmp_path / "missing.db")])
    assert not (tmp_path / "missing.db").exists()
    sqlite3.connect(tmp_path / "other.db").close()
    assert "cannot be used" in manage.main(["restore", str(tmp_path / "other.db")])
    assert names() == ["Zoe"]


def test_only_the_newest_copies_stay(copies):
    copies.mkdir()
    for day in range(1, 21):
        (copies / f"codelearning-2020-01-{day:02}-000000.db").write_bytes(b"")
    (copies / "codelearning-holiday.db").write_bytes(b"mine")
    made = backup.make()
    kept = backup.all_copies()
    assert len(kept) == backup.KEEP and kept[-1] == made
    assert (copies / "codelearning-holiday.db").exists()
    assert not list(copies.glob("*.part*"))


def test_the_monitor_sees_old_backups(client, copies):
    def state():
        return client.get("/api/health").json()
    assert state() == {"ok": True, "backup": "off"}
    copies.mkdir()
    (copies / "codelearning-2020-01-01-000000.db").write_bytes(b"")
    assert state()["backup"] == "old"
    backup.make()
    assert state()["backup"] == "fresh"


def test_the_daily_work(learner, copies, capsys):
    with db.connect() as connection:
        connection.execute("UPDATE users SET last_seen = '2020-01-01'")
    assert manage.main(["daily"]) is None
    assert "deleted: 1" in capsys.readouterr().out
    assert names() == [] and len(backup.all_copies()) == 1
    assert manage.main(["backups"]) is None
    assert "codelearning-" in capsys.readouterr().out


def test_invitations_are_made_shown_and_stopped(client, capsys):
    assert manage.main(["invite", "Class 6B", "--players", "30"]) is None
    code = capsys.readouterr().out.strip()
    assert manage.main(["invites"]) is None
    shown = capsys.readouterr().out
    assert code in shown and "0/30" in shown and "Class 6B" in shown
    assert manage.main(["cancel-invite", code]) is None
    assert manage.main(["cancel-invite", code])
    assert manage.main(["invite", "Nobody", "--players", "0"])


def test_deleting_a_learner_asks_first(learner, monkeypatch):
    monkeypatch.setattr("builtins.input", lambda _: "no")
    assert "nothing was deleted" in manage.main(["delete", "zoe"])
    assert names() == ["Zoe"]
    monkeypatch.setattr("builtins.input", lambda _: "Zoe")
    assert manage.main(["delete", "zoe"]) is None
    assert names() == []
    assert manage.main(["delete", "zoe"])


def test_a_new_password_from_the_grown_up(learner, monkeypatch):
    monkeypatch.setattr(manage.getpass, "getpass", lambda _: "12345678")
    assert manage.main(["reset-password", "zoe"])
    monkeypatch.setattr(manage.getpass, "getpass", lambda _: "purple-otter-train")
    assert manage.main(["reset-password", "zoe"]) is None
    assert learner.get("/api/me").status_code == 401
    assert learner.post("/api/login", json={"username": "Zoe", "password": "purple-otter-train"}).status_code == 200
    assert manage.main(["reset-password", "nobody"])


def test_an_admin_has_everything_completed(learner, capsys):
    learner.post("/api/exercises/hello/hint")
    learner.post("/api/exercises/hello/complete", json={"code": "print(1)"})
    before = learner.get("/api/me").json()
    assert before["admin"] is False
    last = before["chapters"][-1]["exercises"][-1]["id"]
    assert learner.get(f"/api/exercises/{last}").status_code == 403

    assert manage.main(["admin", "zoe"]) is None
    now = learner.get("/api/me").json()  # without a new login
    assert now["admin"] is True
    assert all(c["unlocked"] and c["complete"] for c in now["chapters"])
    exercises = [e for c in now["chapters"] for e in c["exercises"]]
    assert all(e["stars"] == 3 for e in exercises) and now["stars"] == 3 * len(exercises)
    assert learner.get(f"/api/exercises/{last}").status_code == 200
    assert learner.put(f"/api/exercises/{last}/code", json={"code": "x = 1"}).status_code == 204
    assert learner.get(f"/api/exercises/{last}").json()["code"] == "x = 1"
    done = learner.post(f"/api/exercises/{last}/complete", json={"code": "x = 1"})
    assert done.status_code == 200 and done.json()["chapter_completed"] is False

    assert manage.main(["admin", "zoe", "--off"]) is None
    after = learner.get("/api/me").json()
    assert after["admin"] is False and after["chapters"][0]["exercises"][0]["stars"] == 2
    assert not after["chapters"][-1]["unlocked"]
    assert manage.main(["admin", "nobody"])


def test_nobody_can_make_themselves_admin(client):
    client.post("/api/signup", json={"username": "Eve", "password": "banana-split", "consent": "self", "admin": True})
    assert client.get("/api/me").json()["admin"] is False
