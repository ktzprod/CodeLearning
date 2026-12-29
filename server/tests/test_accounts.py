"""Accounts: invitations, agreement, changes, taking data along and leaving."""

import json
import re
import sqlite3

import pytest
from fastapi.testclient import TestClient

from app import accounts, db, invites, manage

ROOT = db.DEFAULT_PATH.parents[1]
ZOE = {"username": "Zoe", "password": "banana-split", "consent": "self"}
NEW = "purple-otter-train"


def rows(sql, *values):
    with db.connect() as connection:
        return [dict(row) for row in connection.execute(sql, values)]


def change(sql, *values):
    with db.connect() as connection:
        connection.execute(sql, values)


# --- agreement ---

def test_nobody_joins_without_an_agreement(client):
    assert client.post("/api/signup", json={k: v for k, v in ZOE.items() if k != "consent"}).status_code == 422
    assert client.post("/api/signup", json={**ZOE, "consent": "no"}).status_code == 422
    assert rows("SELECT * FROM users") == []


@pytest.mark.parametrize("who", ["self", "parent"])
def test_the_agreement_is_written_down(client, who):
    client.post("/api/signup", json={**ZOE, "consent": who})
    account = rows("SELECT * FROM users")[0]
    assert account["consent_by"] == who
    assert account["privacy_version"] == accounts.PRIVACY_VERSION
    assert account["consent_at"]


def test_older_accounts_agree_before_they_play(learner):
    change("UPDATE users SET privacy_version = NULL")
    assert learner.get("/api/me").json()["consent_needed"] is True
    assert learner.get("/api/exercises/hello").status_code == 403
    assert learner.put("/api/exercises/hello/code", json={"code": ""}).json() == {"detail": "consent_needed"}
    assert learner.post("/api/account/consent", json={"consent": "parent"}).status_code == 204
    assert learner.get("/api/me").json()["consent_needed"] is False
    assert learner.get("/api/exercises/hello").status_code == 200


def test_they_can_leave_without_agreeing(learner):
    change("UPDATE users SET privacy_version = 'old'")
    assert learner.get("/api/account/data").status_code == 200
    assert learner.post("/api/account/delete", json={"password": ZOE["password"]}).status_code == 204


def test_the_page_and_the_server_know_the_same_privacy_date():
    page = (ROOT / "web/src/pages/privacyTexts.ts").read_text(encoding="utf-8")
    assert re.search(r"PRIVACY_DATE = '(.+)'", page)[1] == accounts.PRIVACY_VERSION


def test_the_privacy_page_tells_the_real_periods():
    page = (ROOT / "web/src/pages/privacyTexts.ts").read_text(encoding="utf-8")
    assert page.count(f"{manage.MONTHS_KEPT} m") == 3
    assert page.count(f"{manage.backup.KEEP} ") >= 3


def test_visitors_see_who_runs_the_site(client, monkeypatch):
    assert client.get("/api/site").json() == {"invites": False, "owner": "", "contact": "", "host": "", "tunnel": ""}
    monkeypatch.setenv("CODELEARNING_OWNER", "Someone")
    assert client.get("/api/site").json()["owner"] == "Someone"


# --- invitations ---

@pytest.fixture
def invite(client, monkeypatch):
    monkeypatch.setenv("CODELEARNING_INVITES", "1")

    def make(**options):
        with db.connect() as connection:
            return invites.create(connection, "Family", **options)
    return make


def test_an_invitation_is_needed_and_can_be_full(client, invite):
    code = invite(players=2)
    assert client.get("/api/site").json()["invites"] is True

    def join(name, code):
        return client.post("/api/signup", json={**ZOE, "username": name, "invite": code})
    assert join("one", "").json() == {"detail": "bad_invite"}
    assert join("one", "AAAAA-AAAAA").status_code == 403
    assert join("one", code).status_code == 201
    assert join("ONE", code).status_code == 409  # a refused name does not use a place
    assert join("two", f" {code.lower().replace('-', ' ')} ").status_code == 201
    assert join("three", code).status_code == 403
    assert len(rows("SELECT * FROM users")) == 2


def test_an_old_or_cancelled_invitation_does_not_work(client, invite):
    old, cancelled = invite(), invite()
    change("UPDATE invites SET ends_at = '2020-01-01' WHERE code = ?", old.replace("-", ""))
    with db.connect() as connection:
        assert invites.cancel(connection, cancelled)
        assert not invites.cancel(connection, cancelled)
    for code in (old, cancelled):
        assert client.post("/api/signup", json={**ZOE, "invite": code}).status_code == 403


# --- passwords ---

@pytest.mark.parametrize("password", ["12345678", "password", "azertyuiop", "motdepasse", "contraseña", "minecraft",
                                      "zoezoezoe", "codelearning", "pyxelia1"])
def test_easy_passwords_are_refused(client, password):
    answer = client.post("/api/signup", json={**ZOE, "password": password})
    assert (answer.status_code, answer.json()["detail"]) == (422, "easy_password")


def test_a_very_long_password_works(client):
    assert client.post("/api/signup", json={**ZOE, "password": "otter train " * 16}).status_code == 201


def test_changing_the_password_logs_out_other_devices(learner):
    with TestClient(learner.app) as other:
        assert other.post("/api/login", json=ZOE).status_code == 200
        wrong = learner.post("/api/account/password", json={"password": "wrong", "new_password": NEW})
        assert (wrong.status_code, wrong.json()["detail"]) == (403, "not_your_password")
        easy = learner.post("/api/account/password", json={"password": ZOE["password"], "new_password": "12345678"})
        assert easy.json()["detail"] == "easy_password"
        right = learner.post("/api/account/password", json={"password": ZOE["password"], "new_password": NEW})
        assert right.status_code == 204
        assert learner.get("/api/me").status_code == 200
        assert other.get("/api/me").status_code == 401
        assert other.post("/api/login", json=ZOE).status_code == 401
        assert other.post("/api/login", json={**ZOE, "password": NEW}).status_code == 200


def test_the_password_cannot_be_guessed_from_the_account_page(learner):
    codes = [learner.post("/api/account/delete", json={"password": "wrong"}).status_code for _ in range(9)]
    assert codes == [403] * 8 + [429]


@pytest.mark.parametrize("path", ["password", "delete", "consent"])
def test_account_changes_need_a_login(client, path):
    body = {"password": "x", "new_password": NEW, "consent": "self"}
    assert client.post(f"/api/account/{path}", json=body).status_code == 401


# --- taking data along, and leaving ---

def test_learners_take_all_their_data_along(learner):
    learner.put("/api/exercises/hello/code", json={"code": "print('é')"})
    answer = learner.get("/api/account/data")
    assert "attachment" in answer.headers["content-disposition"]
    data = answer.json()
    assert data["account"]["username"] == "Zoe"
    assert data["progress"][0]["code"] == "print('é')"
    stored = rows("SELECT password FROM users")[0]["password"]
    assert stored not in answer.text


def test_deleting_an_account_leaves_nothing(learner):
    learner.put("/api/exercises/hello/code", json={"code": "x = 1"})
    assert learner.post("/api/account/delete", json={"password": "wrong"}).status_code == 403
    assert learner.post("/api/account/delete", json={"password": ZOE["password"]}).status_code == 204
    assert learner.get("/api/me").status_code == 401
    for table in ("users", "sessions", "progress"):
        assert rows(f"SELECT * FROM {table}") == []


def test_accounts_that_nobody_uses_are_forgotten(learner):
    with TestClient(learner.app) as other:
        other.post("/api/signup", json={**ZOE, "username": "Max"})
    change("UPDATE users SET last_seen = date('now', '-25 months') WHERE username = 'Max'")
    change("UPDATE users SET last_seen = date('now', '-23 months') WHERE username = 'Zoe'")
    with db.connect() as connection:
        assert db.forget_unused(connection, manage.MONTHS_KEPT) == 1
    learner.get("/api/me")
    assert rows("SELECT username, last_seen = CURRENT_DATE AS today FROM users") == [{"username": "Zoe", "today": 1}]


def test_a_database_of_the_first_version_still_works(tmp_path, monkeypatch, client):
    path = tmp_path / "first.db"
    with sqlite3.connect(path) as old:
        old.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE,"
                    " password TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)")
        old.execute("INSERT INTO users (username, password) VALUES ('Old', ?)", (accounts.auth.hash_password(NEW),))
    old.close()
    monkeypatch.setenv("CODELEARNING_DB", str(path))
    db.create_tables()
    db.create_tables()
    assert client.post("/api/login", json={"username": "old", "password": NEW}).status_code == 200
    assert client.get("/api/me").json()["consent_needed"] is True
    assert rows("SELECT last_seen FROM users")[0]["last_seen"]


def test_the_export_is_readable_json(learner, capsys):
    assert manage.main(["export", "zoe"]) is None
    assert json.loads(capsys.readouterr().out)["account"]["username"] == "Zoe"
