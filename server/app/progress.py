"""Rules of the adventure: what is unlocked, and how many stars are earned."""

import json

from .curriculum import curriculum


def load(db, user_id):
    rows = db.execute("SELECT * FROM progress WHERE user_id = ?", (user_id,))
    return {row["exercise_id"]: row for row in rows}


def visible(db, user):
    """What the learner sees. For an admin everything is done, also lessons that are added later.

    Nothing is stored for this, so the admin's own progress is still there when the mark is taken away.
    """
    saved = load(db, user["id"])
    if not user["admin"]:
        return saved
    empty = {"code": None, "hint_used": 0, "solution_seen": 0}
    return {e.id: {**empty, **dict(saved.get(e.id, {})), "stars": 3}
            for chapter in curriculum().chapters for e in chapter.exercises}


def _done(saved, exercise):
    return exercise.id in saved and saved[exercise.id]["stars"] > 0


def unlocked_chapters(saved):
    """Chapter 1 is open. Each other chapter opens when the one before is complete."""
    count = 1
    for chapter in curriculum().chapters:
        if not all(_done(saved, e) for e in chapter.exercises):
            break
        count += 1
    return count


def overview(saved, language="en"):
    unlocked = unlocked_chapters(saved)
    chapters = []
    for chapter in curriculum(language).chapters:
        exercises = [
            {"id": e.id, "title": e.title, "view": e.view,
             "stars": saved[e.id]["stars"] if e.id in saved else 0}
            for e in chapter.exercises
        ]
        chapters.append({
            "number": chapter.number,
            "world": chapter.world,
            "title": chapter.title,
            "summary": chapter.summary,
            "loot": chapter.loot,
            "unlocked": chapter.number <= unlocked,
            "complete": all(e["stars"] for e in exercises),
            "exercises": exercises,
        })
    return {"chapters": chapters, "stars": sum(row["stars"] for row in saved.values())}


def stars_for(row):
    """3 stars alone, 2 with a hint, 1 after seeing the solution."""
    if row is not None and row["solution_seen"]:
        return 1
    if row is not None and row["hint_used"]:
        return 2
    return 3


def update(db, user_id, exercise_id, **values):
    """Create or change one progress row. Column names come from our own code only."""
    columns = ", ".join(values)
    marks = ", ".join("?" for _ in values)
    changes = ", ".join(f"{name} = excluded.{name}" for name in values)
    db.execute(
        f"INSERT INTO progress (user_id, exercise_id, {columns}) VALUES (?, ?, {marks})"
        f" ON CONFLICT (user_id, exercise_id) DO UPDATE SET {changes}",
        (user_id, exercise_id, *values.values()),
    )


def everything_about(db, user_id):
    """All that is stored about a learner, as readable JSON. The password hash stays here."""
    account = dict(db.execute(
        "SELECT username, created_at, last_seen, consent_by, consent_at, privacy_version, admin FROM users WHERE id = ?",
        (user_id,)).fetchone())
    rows = [dict(row) for row in db.execute(
        "SELECT exercise_id, code, stars, hint_used, solution_seen FROM progress WHERE user_id = ?", (user_id,))]
    return json.dumps({"account": account, "progress": rows}, ensure_ascii=False, indent=2)
