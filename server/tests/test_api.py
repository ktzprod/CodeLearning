import sqlite3

import pytest
from fastapi.testclient import TestClient

from app import db, manage
from app.curriculum import curriculum

ZOE = {"username": "Zoe", "password": "banana-split", "consent": "self"}
CHAPTERS = curriculum().chapters


def solve(client, exercise_id):
    return client.post(f"/api/exercises/{exercise_id}/complete", json={"code": "print(1)"})


def test_everything_needs_a_login(client):
    first = CHAPTERS[0].exercises[0].id
    assert client.get("/api/me").status_code == 401
    assert client.get(f"/api/exercises/{first}").status_code == 401
    assert solve(client, first).status_code == 401


def test_sign_up_log_out_and_log_in(learner):
    assert learner.get("/api/me").json()["username"] == "Zoe"
    assert learner.post("/api/logout").status_code == 204
    assert learner.get("/api/me").status_code == 401
    assert learner.post("/api/login", json={**ZOE, "username": "zoe"}).json() == {"username": "Zoe"}
    assert learner.get("/api/me").status_code == 200


def test_log_out_ends_the_session_on_the_server(learner):
    token = learner.cookies["codelearning_session"]
    learner.post("/api/logout")
    learner.cookies.set("codelearning_session", token)
    assert learner.get("/api/me").status_code == 401


def test_session_cookie_is_hidden_from_scripts(client):
    cookie = client.post("/api/signup", json=ZOE).headers["set-cookie"].lower()
    assert "httponly" in cookie and "samesite=lax" in cookie


def test_names_are_unique_whatever_the_case(learner):
    assert learner.post("/api/signup", json={**ZOE, "username": "ZOE"}).status_code == 409


@pytest.mark.parametrize("body", [
    {"username": "ab", "password": "long enough", "consent": "self"},
    {"username": "has space", "password": "long enough", "consent": "self"},
    {"username": "<script>", "password": "long enough", "consent": "self"},
    {"username": "fine", "password": "short", "consent": "self"},
])
def test_bad_sign_ups_are_refused(client, body):
    assert client.post("/api/signup", json=body).status_code == 422


def test_passwords_are_not_stored(learner):
    with db.connect() as connection:
        stored = connection.execute("SELECT password FROM users").fetchone()[0]
    assert ZOE["password"] not in stored


def test_guessing_passwords_is_blocked(learner):
    wrong = {**ZOE, "password": "wrong"}
    answers = [learner.post("/api/login", json=wrong).status_code for _ in range(9)]
    assert answers == [401] * 8 + [429]
    assert learner.post("/api/login", json=ZOE).status_code == 429


def test_only_the_first_chapter_is_open_at_first(learner):
    chapters = learner.get("/api/me").json()["chapters"]
    assert [c["unlocked"] for c in chapters] == [True] + [False] * (len(CHAPTERS) - 1)
    second = CHAPTERS[1].exercises[0].id
    for answer in (learner.get(f"/api/exercises/{second}"), solve(learner, second),
                   learner.post(f"/api/exercises/{second}/solution"),
                   learner.put(f"/api/exercises/{second}/code", json={"code": ""})):
        assert answer.status_code == 403


def test_the_whole_path_unlocks_chapter_by_chapter(learner):
    for index, chapter in enumerate(CHAPTERS):
        for exercise in chapter.exercises:
            assert learner.get("/api/me").json()["chapters"][index]["complete"] is False
            answer = solve(learner, exercise.id).json()
            last = exercise is chapter.exercises[-1]
            assert answer["chapter_completed"] is last
            assert answer["loot"] == (chapter.loot if last else None)
        chapters = learner.get("/api/me").json()["chapters"]
        assert chapters[index]["complete"]
        assert sum(c["unlocked"] for c in chapters) == min(index + 2, len(CHAPTERS))
    assert learner.get("/api/me").json()["stars"] == 3 * sum(len(c.exercises) for c in CHAPTERS)


def test_solving_again_does_not_give_the_loot_twice(learner):
    for exercise in CHAPTERS[0].exercises:
        solve(learner, exercise.id)
    assert solve(learner, CHAPTERS[0].exercises[0].id).json()["chapter_completed"] is False


def test_stars_depend_on_the_help_used(learner):
    alone, hinted, shown = (e.id for e in CHAPTERS[0].exercises[:3])
    assert learner.post(f"/api/exercises/{hinted}/hint").json()["hint"]
    assert learner.post(f"/api/exercises/{shown}/solution").json()["solution"]
    assert [solve(learner, e).json()["stars"] for e in (alone, hinted, shown)] == [3, 2, 1]


def test_looking_at_the_solution_later_keeps_the_stars(learner):
    first = CHAPTERS[0].exercises[0].id
    solve(learner, first)
    learner.post(f"/api/exercises/{first}/solution")
    assert solve(learner, first).json()["stars"] == 3


def test_code_is_saved(learner):
    first = CHAPTERS[0].exercises[0].id
    assert learner.get(f"/api/exercises/{first}").json()["code"] is None
    assert learner.put(f"/api/exercises/{first}/code", json={"code": "print('é')"}).status_code == 204
    data = learner.get(f"/api/exercises/{first}").json()
    assert data["code"] == "print('é')"
    assert "solution" not in data and data["hint"] is None
    assert learner.put(f"/api/exercises/{first}/code", json={"code": "x" * 20_001}).status_code == 422


def test_learners_do_not_share_progress(learner):
    solve(learner, CHAPTERS[0].exercises[0].id)
    with TestClient(learner.app) as other:
        other.post("/api/signup", json={"username": "Max", "password": "another one", "consent": "self"})
        assert other.get("/api/me").json()["stars"] == 0


def test_unknown_addresses(learner):
    assert learner.get("/api/exercises/nope").status_code == 404
    assert learner.get("/api/nope").status_code == 404


def test_the_site_never_serves_files_outside_its_folder(learner):
    answer = learner.get("/..%2f..%2fserver%2fpyproject.toml")
    assert "codelearning-server" not in answer.text


def test_a_grown_up_can_reset_a_password(learner):
    assert manage.reset_password("zoe", "new password")
    assert learner.get("/api/me").status_code == 401
    assert learner.post("/api/login", json={**ZOE, "password": "new password"}).status_code == 200
    assert not manage.reset_password("nobody", "new password")


def test_database_refuses_orphan_progress(learner):
    with pytest.raises(sqlite3.IntegrityError), db.connect() as connection:
        connection.execute("INSERT INTO progress (user_id, exercise_id) VALUES (999, 'hello')")


def test_lessons_come_in_the_chosen_language(learner):
    assert learner.get("/api/me?lang=fr").json()["chapters"][0]["title"] == "Premiers mots"
    data = learner.get("/api/exercises/hello?lang=es").json()
    assert data["title"] == "Di hola"
    assert "¡Hola, mundo!" in data["text"]
    assert "Remplace" in learner.post("/api/exercises/hello/hint?lang=fr").json()["hint"]
    assert "¡Hola, mundo!" in learner.post("/api/exercises/hello/solution?lang=es").json()["solution"]
    assert learner.get("/api/me?lang=xx").status_code == 422


def test_loot_is_named_in_the_chosen_language(learner):
    for exercise in CHAPTERS[0].exercises:
        answer = learner.post(f"/api/exercises/{exercise.id}/complete?lang=fr", json={"code": ""}).json()
    assert answer["loot"]["name"] == "La chaussette gauche porte-bonheur"
