import json
from string import Formatter

import messages
import runner
from runner import Runner


def run(source):
    return Runner().run(source)


def test_output_frames_and_variables():
    result = run('n = 2\nfox = Sprite("🦊")\nfox.move(10, 5)\nprint(n)')
    assert result["output"] == "2\n"
    assert result["frames"][0]["line"] == 3
    assert result["frames"][-1]["things"][0]["x"] == 10
    assert {"name": "n", "value": "2", "type": "int"} in result["variables"]
    assert not result["live"]


def test_runs_do_not_leak_into_each_other():
    r = Runner()
    r.run('secret = 1\nSprite("🦊")')
    result = r.run("print('secret' in globals())")
    assert result["output"] == "False\n"
    assert result["frames"][-1]["things"] == []


def test_errors_are_friendly_and_have_a_line():
    error = run("x = 1\nprint(y)")["error"]
    assert (error["type"], error["line"]) == ("NameError", 2)
    assert "spelling" in error["hint"]
    assert run("print('hi'")["error"]["type"] == "SyntaxError"
    assert run("if True:\nprint(1)")["error"]["type"] == "IndentationError"
    assert "variable" in run("input()")["error"]["hint"]


def test_error_inside_a_function_points_at_learner_code():
    assert run("def f():\n    return 1 / 0\nf()")["error"]["line"] == 2


def test_stage_mistakes_are_explained():
    assert "must be a number" in run('Sprite("🦊").move("far", 0)')["error"]["message"]
    assert "do not know the key" in run('key("banana")')["error"]["message"]
    assert "do not know the background" in run('background("moon")')["error"]["message"]
    assert "stage is full" in run("while True:\n    Ball()")["error"]["message"]
    assert "very long show" in run("while True:\n    wait(0.1)")["error"]["message"]


def test_bad_position_does_not_break_the_page():
    result = run('fox = Sprite("🦊")\nfox.x = "left"')
    json.dumps(result)
    assert result["frames"] == []


def test_output_is_limited():
    assert len(run("print('x' * 100000)")["output"]) < 9000


def test_game_ticks_with_keys():
    r = Runner()
    result = r.run('s = Sprite("🛸")\ndef update():\n    if key("right"):\n        s.x += 4\n        print(s.x)')
    assert result["live"]
    assert r.tick([])["frame"]["things"][0]["x"] == 0
    tick = r.tick(["right"])
    assert tick["frame"]["things"][0]["x"] == 4
    assert tick["output"] == "4\n"


def test_game_error_is_reported():
    r = Runner()
    r.run("def update():\n    nope()")
    assert r.tick([])["error"]["line"] == 2


def test_rerun_needs_the_variable():
    verdict = Runner().check("a = 1", "rerun(coins=3)")
    assert verdict == {"passed": False, "message": "Keep a variable called coins in your program."}


def test_check_reports_learner_errors():
    verdict = Runner().check("print(1 / 0)", "expect(True, '')")
    assert not verdict["passed"]
    assert "line 1" in verdict["message"]


def test_json_bridge():
    assert json.loads(runner.run_json("print('é')"))["output"] == "é\n"
    assert json.loads(runner.check_json("a = 1", "expect(get('a') == 1, 'no')"))["passed"]


def test_touching_in_2d_and_3d():
    source = "print(touching(Box(0,0,10,10), Box(9,0,10,10)), touching(Box(0,0,10,10), Box(10,0,10,10)))\n"
    source += "print(touching(Cube(0,0,0), Cube(0,0,0.9)), touching(Cube(0,0,0), Cube(0,0,2)))"
    assert run(source)["output"] == "True False\nTrue False\n"


def test_memory_shows_short_numbers():
    assert run("third = 1 / 3")["variables"] == [{"name": "third", "value": "0.333", "type": "float"}]


def test_messages_exist_in_every_language():
    for key, texts in messages._TEXTS.items():
        assert set(texts) == set(messages.LANGUAGES), key
        blanks = {tuple(sorted(name for _, name, _, _ in Formatter().parse(t) if name)) for t in texts.values()}
        assert len({tuple(sorted(set(b))) for b in blanks}) == 1, key


def test_errors_are_explained_in_the_learners_language():
    try:
        assert "orthographe" in json.loads(runner.run_json("nope", "fr"))["error"]["hint"]
        assert "línea 1" in json.loads(runner.check_json("nope", "expect(True, '')", "es"))["message"]
    finally:
        messages.set_language("en")


SCENE = 'for line in lines:\n    Cube(color="gold")\n    wait(0.1)'


def test_a_scene_shows_what_was_printed():
    result = Runner().run('print("a")\nprint("b")', SCENE)
    assert len(result["frames"][-1]["things"]) == 2
    assert {frame["line"] for frame in result["frames"]} == {None}
    assert result["variables"] == []


def test_a_scene_leaves_the_learners_own_things_alone():
    drawn = Runner().run('print("a")\nSprite("🦊")', SCENE)
    assert [t["kind"] for t in drawn["frames"][-1]["things"]] == ["sprite"]
    game = Runner().run('print("a")\ndef update():\n    pass', SCENE)
    assert game["live"] and game["frames"][-1]["things"] == []


def test_a_scene_survives_a_film_that_is_full():
    result = Runner().run('print("a")\nfor i in range(1500):\n    wait(0)', SCENE)
    assert result["error"] is None


def test_a_look_changes_the_picture_but_not_the_thing():
    result = Runner().run('ship = Cube(0, 0, 0, 1, "cyan", 1, 0.3, 1.2)\nship.look = "spaceship"\nBall(0, 0, 0, look="planet")')
    ship, planet = result["frames"][-1]["things"]
    assert (ship["look"], ship["kind"], ship["w"], ship["h"], ship["d"]) == ("spaceship", "cube", 1, 0.3, 1.2)
    assert (planet["look"], planet["kind"]) == ("planet", "ball")


def test_an_unknown_look_is_explained():
    error = Runner().run('Cube().look = "unicorn"')["error"]
    assert error["line"] == 1 and "spaceship" in error["message"] and "unicorn" in error["message"]


def test_sparks_fly_once():
    frames = Runner().run('ball = Ball(1, 2, 3, 0.5, "gold")\nball.burst()\nwait(1)')["frames"]
    assert [len(f["bursts"]) for f in frames] == [1, 0, 0]
    assert frames[0]["bursts"][0] == {"id": 1, "x": 1, "y": 2, "z": 3, "size": 1.0, "color": "gold"}


def test_sparks_in_a_game_are_limited():
    runner = Runner()
    runner.run('ball = Ball()\ndef update():\n    for i in range(100):\n        ball.burst()')
    assert len(runner.tick([])["frame"]["bursts"]) == 20
    assert runner.tick([])["frame"]["bursts"][0]["id"] == 21


def test_every_look_can_be_drawn():
    """The page and the runtime must know the same looks."""
    from stage import LOOKS

    from app.db import DEFAULT_PATH
    drawing = (DEFAULT_PATH.parents[1] / "web/src/stage/looks.ts").read_text(encoding="utf-8")
    assert [name for name in LOOKS if f"  {name}: " not in drawing] == []
