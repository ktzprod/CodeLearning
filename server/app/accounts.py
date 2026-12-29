"""Everything about a learner's account: sign up, log in, change, take along and delete."""

import os
import sqlite3
from typing import Annotated, Literal

from fastapi import APIRouter, Cookie, Depends, HTTPException, Request, Response
from pydantic import AfterValidator, BaseModel, Field

from . import auth, db, invites, progress

COOKIE = "codelearning_session"
HTTPS = os.environ.get("CODELEARNING_HTTPS") == "1"
# Change this date when the privacy page changes, so we know what each family agreed to.
PRIVACY_VERSION = "2026-12-29"

router = APIRouter(prefix="/api")
guard = auth.LoginGuard()
# A whole school can share one address, so this stops robots and not a class.
sign_ups = auth.Limit(int(os.environ.get("CODELEARNING_SIGNUPS_PER_HOUR", "60")), 3600)


def _storable(text):
    text.encode()  # half of an emoji cannot be stored, and is a ValueError here
    return text


Text = Annotated[str, AfterValidator(_storable)]
OldPassword = Annotated[Text, Field(max_length=200)]
NewPassword = Annotated[Text, Field(min_length=8, max_length=200)]


class SignUp(BaseModel):
    username: str = Field(pattern=r"^[A-Za-z0-9_-]{3,20}$")
    password: NewPassword
    invite: Text = Field(default="", max_length=40)
    # Who agreed to the privacy page: a learner of 15 or more, or a parent together with a younger one.
    consent: Literal["self", "parent"]


class Agreement(BaseModel):
    consent: Literal["self", "parent"]


class LogIn(BaseModel):
    username: Text = Field(max_length=50)
    password: OldPassword


class ChangePassword(BaseModel):
    password: OldPassword
    new_password: NewPassword


class Confirmation(BaseModel):
    password: OldPassword


def agreed(user):
    """Did this learner, or a parent, agree to the privacy page of today?"""
    return user["privacy_version"] == PRIVACY_VERSION


def current_user(codelearning_session: Annotated[str | None, Cookie()] = None):
    with db.connect() as connection:
        user = auth.session_user(connection, codelearning_session)
        if user is None:
            raise HTTPException(401, "login_needed")
        db.mark_seen(connection, user)
    return user


def _address(request: Request):
    """Behind a proxy, uvicorn fills in the visitor's own address (see --forwarded-allow-ips)."""
    return request.client.host if request.client else ""


User = Annotated[sqlite3.Row, Depends(current_user)]


def _player(user: User):
    if not agreed(user):
        raise HTTPException(403, "consent_needed")
    return user


# A learner who may play. Lessons ask for this one, so nothing is stored without an agreement.
Player = Annotated[sqlite3.Row, Depends(_player)]
Address = Annotated[str, Depends(_address)]


def _start_session(response, connection, user_id):
    response.set_cookie(
        COOKIE, auth.open_session(connection, user_id), max_age=auth.SESSION_SECONDS,
        httponly=True, samesite="lax", secure=HTTPS,
    )


def _refuse_easy(password, username):
    if auth.is_easy(password, username):
        raise HTTPException(422, "easy_password")


def _check_password(username, password, visitor):
    """Return the account, or refuse. Used at the door and before every important change."""
    if not guard.allow(username, visitor):
        raise HTTPException(429, "too_many_tries")
    with db.connect() as connection:
        user = connection.execute("SELECT * FROM users WHERE username = ?", (username,)).fetchone()
    matches = auth.password_matches(password, user["password"] if user else auth.DUMMY_HASH)
    if user is None or not matches:
        raise HTTPException(403, "not_your_password")
    guard.succeeded(username, visitor)
    return user


@router.get("/site")
def about_site():
    """What visitors may know before they log in."""
    return {
        "invites": invites.needed(),
        "owner": os.environ.get("CODELEARNING_OWNER", ""),
        "contact": os.environ.get("CODELEARNING_CONTACT", ""),
        "host": os.environ.get("CODELEARNING_HOST", ""),
        "tunnel": os.environ.get("CODELEARNING_TUNNEL", ""),
    }


@router.post("/signup", status_code=201)
def sign_up(body: SignUp, response: Response, visitor: Address):
    if not sign_ups.allow(visitor):
        raise HTTPException(429, "too_many_players")
    _refuse_easy(body.password, body.username)
    password = auth.hash_password(body.password)
    try:
        with db.connect() as connection:
            # In one transaction, so a refused name does not use up the invitation.
            if invites.needed() and not invites.use(connection, body.invite):
                raise HTTPException(403, "bad_invite")
            user_id = connection.execute(
                "INSERT INTO users (username, password, consent_by, consent_at, privacy_version, last_seen)"
                " VALUES (?, ?, ?, CURRENT_TIMESTAMP, ?, CURRENT_DATE)",
                (body.username, password, body.consent, PRIVACY_VERSION),
            ).lastrowid
            _start_session(response, connection, user_id)
    except sqlite3.IntegrityError:
        raise HTTPException(409, "name_taken") from None
    return {"username": body.username}


@router.post("/login")
def log_in(body: LogIn, response: Response, visitor: Address):
    try:
        user = _check_password(body.username, body.password, visitor)
    except HTTPException as refusal:
        # Never tell whether the name exists.
        if refusal.status_code == 429:
            raise
        raise HTTPException(401, "wrong_password") from None
    with db.connect() as connection:
        _start_session(response, connection, user["id"])
    return {"username": user["username"]}


@router.post("/logout", status_code=204)
def log_out(response: Response, codelearning_session: Annotated[str | None, Cookie()] = None):
    if codelearning_session:
        with db.connect() as connection:
            auth.close_session(connection, codelearning_session)
    response.delete_cookie(COOKIE)


@router.post("/account/consent", status_code=204)
def agree(body: Agreement, user: User):
    with db.connect() as connection:
        connection.execute(
            "UPDATE users SET consent_by = ?, consent_at = CURRENT_TIMESTAMP, privacy_version = ? WHERE id = ?",
            (body.consent, PRIVACY_VERSION, user["id"]))


@router.post("/account/password", status_code=204)
def change_password(body: ChangePassword, user: User, response: Response, visitor: Address):
    _check_password(user["username"], body.password, visitor)
    _refuse_easy(body.new_password, user["username"])
    with db.connect() as connection:
        auth.set_password(connection, user["id"], body.new_password)  # logs out every device
        _start_session(response, connection, user["id"])


@router.get("/account/data")
def take_data_along(user: User):
    """Everything stored about the learner, without the password hash."""
    with db.connect() as connection:
        data = progress.everything_about(connection, user["id"])
    return Response(data, media_type="application/json", headers={
        "Content-Disposition": 'attachment; filename="pyxelia.json"'})


@router.post("/account/delete", status_code=204)
def delete_account(body: Confirmation, user: User, response: Response, visitor: Address):
    _check_password(user["username"], body.password, visitor)
    with db.connect() as connection:
        connection.execute("DELETE FROM users WHERE id = ?", (user["id"],))  # and with it, all its rows
    response.delete_cookie(COOKIE)
