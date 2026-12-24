"""The web server: accounts, lessons and progress. It also serves the built website."""

import mimetypes
import os
import sqlite3
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Annotated, Literal

from fastapi import Cookie, Depends, FastAPI, HTTPException, Response
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from . import auth, db, progress
from .curriculum import LANGUAGES, curriculum

SITE = Path(os.environ.get("CODELEARNING_SITE", Path(__file__).resolve().parents[2] / "web" / "dist")).resolve()
COOKIE = "codelearning_session"
SECURE_COOKIE = os.environ.get("CODELEARNING_HTTPS") == "1"

# Windows and older Pythons do not know these types, and browsers refuse to run
# scripts and WebAssembly that are sent with the wrong one.
for extension, kind in {".js": "text/javascript", ".mjs": "text/javascript", ".wasm": "application/wasm"}.items():
    mimetypes.add_type(kind, extension)


@asynccontextmanager
async def lifespan(_app):
    for language in LANGUAGES:
        curriculum(language)  # fail at start, not on the first visit, when a lesson is broken
    db.create_tables()
    yield


app = FastAPI(title="CodeLearning", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)
guard = auth.LoginGuard()


class SignUp(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_-]{3,20}$")
    password: str = Field(min_length=8, max_length=200)


class LogIn(BaseModel):
    username: str = Field(max_length=50)
    password: str = Field(max_length=200)


class Code(BaseModel):
    code: str = Field(max_length=20_000)


# Errors carry a short code. The website turns it into a sentence in the learner's language.
#
# These are plain functions, so FastAPI runs them in threads and slow password
# hashing never blocks the other learners.

def current_user(codelearning_session: Annotated[str | None, Cookie()] = None):
    with db.connect() as connection:
        user = auth.session_user(connection, codelearning_session)
    if user is None:
        raise HTTPException(401, "login_needed")
    return user


User = Annotated[sqlite3.Row, Depends(current_user)]
Language = Literal["en", "fr", "es"]


def start_session(response, connection, user_id):
    response.set_cookie(
        COOKIE, auth.open_session(connection, user_id), max_age=auth.SESSION_SECONDS,
        httponly=True, samesite="lax", secure=SECURE_COOKIE,
    )


@app.post("/api/signup", status_code=201)
def sign_up(body: SignUp, response: Response):
    password = auth.hash_password(body.password)
    try:
        with db.connect() as connection:
            user_id = connection.execute(
                "INSERT INTO users (username, password) VALUES (?, ?)", (body.username, password)
            ).lastrowid
            start_session(response, connection, user_id)
    except sqlite3.IntegrityError:
        raise HTTPException(409, "name_taken") from None
    return {"username": body.username}


@app.post("/api/login")
def log_in(body: LogIn, response: Response):
    if guard.blocked(body.username):
        raise HTTPException(429, "too_many_tries")
    with db.connect() as connection:
        user = connection.execute("SELECT * FROM users WHERE username = ?", (body.username,)).fetchone()
        matches = auth.password_matches(body.password, user["password"] if user else auth.DUMMY_HASH)
        if user is None or not matches:
            guard.failed(body.username)
            raise HTTPException(401, "wrong_password")
        guard.succeeded(body.username)
        start_session(response, connection, user["id"])
    return {"username": user["username"]}


@app.post("/api/logout", status_code=204)
def log_out(response: Response, codelearning_session: Annotated[str | None, Cookie()] = None):
    if codelearning_session:
        with db.connect() as connection:
            auth.close_session(connection, codelearning_session)
    response.delete_cookie(COOKIE)


@app.get("/api/me")
def me(user: User, lang: Language = "en"):
    with db.connect() as connection:
        saved = progress.load(connection, user["id"])
    return {"username": user["username"], **progress.overview(saved, lang)}


def open_exercise(connection, user, exercise_id, language="en"):
    """Find an exercise and refuse it while its chapter is locked."""
    found = curriculum(language).find(exercise_id)
    if found is None:
        raise HTTPException(404, "no_such_exercise")
    chapter, exercise = found
    saved = progress.load(connection, user["id"])
    if chapter.number > progress.unlocked_chapters(saved):
        raise HTTPException(403, "chapter_locked")
    return chapter, exercise, saved


@app.get("/api/exercises/{exercise_id}")
def read_exercise(exercise_id: str, user: User, lang: Language = "en"):
    with db.connect() as connection:
        chapter, exercise, saved = open_exercise(connection, user, exercise_id, lang)
    row = saved.get(exercise.id)
    return {
        "id": exercise.id,
        "title": exercise.title,
        "view": exercise.view,
        "text": exercise.text,
        "starter": exercise.starter,
        "check": exercise.check,
        "chapter": chapter.number,
        "code": row["code"] if row else None,
        "stars": row["stars"] if row else 0,
        "hint": exercise.hint if row and row["hint_used"] else None,
        "next": curriculum().after(exercise.id),
    }


@app.put("/api/exercises/{exercise_id}/code", status_code=204)
def save_code(exercise_id: str, body: Code, user: User):
    with db.connect() as connection:
        open_exercise(connection, user, exercise_id)
        progress.update(connection, user["id"], exercise_id, code=body.code)


@app.post("/api/exercises/{exercise_id}/hint")
def show_hint(exercise_id: str, user: User, lang: Language = "en"):
    with db.connect() as connection:
        _, exercise, _ = open_exercise(connection, user, exercise_id, lang)
        progress.update(connection, user["id"], exercise_id, hint_used=1)
    return {"hint": exercise.hint}


@app.post("/api/exercises/{exercise_id}/solution")
def show_solution(exercise_id: str, user: User, lang: Language = "en"):
    with db.connect() as connection:
        _, exercise, _ = open_exercise(connection, user, exercise_id, lang)
        progress.update(connection, user["id"], exercise_id, solution_seen=1)
    return {"solution": exercise.solution}


@app.post("/api/exercises/{exercise_id}/complete")
def complete(exercise_id: str, body: Code, user: User, lang: Language = "en"):
    """Record a solved exercise. The check itself runs in the learner's browser."""
    with db.connect() as connection:
        chapter, _, saved = open_exercise(connection, user, exercise_id, lang)
        row = saved.get(exercise_id)
        was_complete = all(e.id in saved and saved[e.id]["stars"] for e in chapter.exercises)
        stars = max(row["stars"] if row else 0, progress.stars_for(row))
        progress.update(connection, user["id"], exercise_id, code=body.code, stars=stars)
        saved = progress.load(connection, user["id"])
    is_complete = all(e.id in saved and saved[e.id]["stars"] for e in chapter.exercises)
    return {
        "stars": stars,
        "chapter_completed": is_complete and not was_complete,
        "loot": chapter.loot if is_complete and not was_complete else None,
    }


@app.get("/api/{path:path}")
def unknown_api(path: str):
    raise HTTPException(404, "not_found")


@app.get("/{path:path}", include_in_schema=False)
def site(path: str):
    """Serve the built website. Unknown addresses get the page, which has its own routes."""
    file = (SITE / path).resolve()
    if path and file.is_relative_to(SITE) and file.is_file():
        # File names in assets/ contain a hash of their content, so they never change.
        cache = "public, max-age=31536000, immutable" if path.startswith("assets/") else "no-cache"
        return FileResponse(file, headers={"Cache-Control": cache})
    if not (SITE / "index.html").is_file():
        raise HTTPException(503, "The website is not built yet. Run: npm run build")
    if "." in path.rsplit("/", 1)[-1]:
        raise HTTPException(404, "File not found.")
    return FileResponse(SITE / "index.html", headers={"Cache-Control": "no-cache"})
