"""The web server: lessons and progress. It also serves the built website."""

import mimetypes
import os
import re
from contextlib import asynccontextmanager
from pathlib import Path
from typing import Literal

from fastapi import FastAPI, HTTPException, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import FileResponse, JSONResponse
from pydantic import BaseModel, Field

from . import accounts, backup, db, progress
from .accounts import HTTPS, Player, Text, User
from .curriculum import LANGUAGES, curriculum
from .shield import Shield

SITE = Path(os.environ.get("CODELEARNING_SITE", Path(__file__).resolve().parents[2] / "web" / "dist")).resolve()
SITE_FILE = re.compile(r"[A-Za-z0-9_-][A-Za-z0-9_.-]*(/[A-Za-z0-9_-][A-Za-z0-9_.-]*)*")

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
app.add_middleware(Shield, https=HTTPS)
app.include_router(accounts.router)


@app.exception_handler(RequestValidationError)
def refuse_input(_request, _error):
    """The usual answer repeats what was sent, which can be a password."""
    return JSONResponse({"detail": "invalid"}, 422)


class Code(BaseModel):
    code: Text = Field(max_length=20_000)


# Errors carry a short code. The website turns it into a sentence in the learner's language.
#
# These are plain functions, so FastAPI runs them in threads and slow password
# hashing never blocks the other learners.

Language = Literal["en", "fr", "es"]


@app.api_route("/api/health", methods=["GET", "HEAD"])
def health():
    """For the monitor: is the site working, and are there recent backups?"""
    with db.connect() as connection:
        connection.execute("SELECT 1 FROM users LIMIT 1").fetchone()
    return {"ok": True, "backup": backup.state()}


@app.get("/api/me")
def me(user: User, lang: Language = "en"):
    with db.connect() as connection:
        saved = progress.visible(connection, user)
    return {"username": user["username"], "admin": bool(user["admin"]), "consent_needed": not accounts.agreed(user), **progress.overview(saved, lang)}


def open_exercise(connection, user, exercise_id, language="en"):
    """Find an exercise and refuse it while its chapter is locked."""
    found = curriculum(language).find(exercise_id)
    if found is None:
        raise HTTPException(404, "no_such_exercise")
    chapter, exercise = found
    saved = progress.visible(connection, user)
    if chapter.number > progress.unlocked_chapters(saved):
        raise HTTPException(403, "chapter_locked")
    return chapter, exercise, saved


@app.get("/api/exercises/{exercise_id}")
def read_exercise(exercise_id: str, user: Player, lang: Language = "en"):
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
        "scene": exercise.scene,
        "chapter": chapter.number,
        "code": row["code"] if row else None,
        "stars": row["stars"] if row else 0,
        "hint": exercise.hint if row and row["hint_used"] else None,
        "next": curriculum().after(exercise.id),
    }


@app.put("/api/exercises/{exercise_id}/code", status_code=204)
def save_code(exercise_id: str, body: Code, user: Player):
    with db.connect() as connection:
        open_exercise(connection, user, exercise_id)
        progress.update(connection, user["id"], exercise_id, code=body.code)


@app.post("/api/exercises/{exercise_id}/hint")
def show_hint(exercise_id: str, user: Player, lang: Language = "en"):
    with db.connect() as connection:
        _, exercise, _ = open_exercise(connection, user, exercise_id, lang)
        progress.update(connection, user["id"], exercise_id, hint_used=1)
    return {"hint": exercise.hint}


@app.post("/api/exercises/{exercise_id}/solution")
def show_solution(exercise_id: str, user: Player, lang: Language = "en"):
    with db.connect() as connection:
        _, exercise, _ = open_exercise(connection, user, exercise_id, lang)
        progress.update(connection, user["id"], exercise_id, solution_seen=1)
    return {"solution": exercise.solution}


@app.post("/api/exercises/{exercise_id}/complete")
def complete(exercise_id: str, body: Code, user: Player, lang: Language = "en"):
    """Record a solved exercise. The check itself runs in the learner's browser."""
    with db.connect() as connection:
        chapter, _, saved = open_exercise(connection, user, exercise_id, lang)
        row = progress.load(connection, user["id"]).get(exercise_id)  # what was really earned
        was_complete = all(e.id in saved and saved[e.id]["stars"] for e in chapter.exercises)
        stars = max(row["stars"] if row else 0, progress.stars_for(row))
        progress.update(connection, user["id"], exercise_id, code=body.code, stars=stars)
        saved = progress.visible(connection, user)
    is_complete = all(e.id in saved and saved[e.id]["stars"] for e in chapter.exercises)
    return {
        "stars": stars,
        "chapter_completed": is_complete and not was_complete,
        "loot": chapter.loot if is_complete and not was_complete else None,
    }


@app.api_route("/api/{path:path}", methods=["GET", "HEAD"])
def unknown_api(path: str):
    raise HTTPException(404, "not_found")


@app.api_route("/{path:path}", methods=["GET", "HEAD"], include_in_schema=False)
def site(path: str, request: Request):
    """Serve the built website. Unknown addresses get the page, which has its own routes."""
    # Only plain names reach the disk. On Windows, a name such as \\\\computer\\file would
    # make the server connect to another computer.
    file = SITE / path if SITE_FILE.fullmatch(path) else None
    if file and file.is_file():
        # Names in assets/ contain a hash of the content, and names in pyodide/ a version, so they never change.
        cache = "public, max-age=31536000, immutable" if path.startswith(("assets/", "pyodide/")) else "no-cache"
        headers = {"Cache-Control": cache}
        small = file.with_name(file.name + ".gz")
        if small.is_file():
            headers["Vary"] = "Accept-Encoding"
            if "gzip" in request.headers.get("accept-encoding", ""):
                headers["Content-Encoding"] = "gzip"
                return FileResponse(small, headers=headers, media_type=mimetypes.guess_type(file.name)[0])
        return FileResponse(file, headers=headers)
    if not (SITE / "index.html").is_file():
        raise HTTPException(503, "The website is not built yet. Run: npm run build")
    if "." in path.rsplit("/", 1)[-1]:
        raise HTTPException(404, "File not found.")
    return FileResponse(SITE / "index.html", headers={"Cache-Control": "no-cache"})
