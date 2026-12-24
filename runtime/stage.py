"""The stage: what learners' programs draw on.

Every program gets these names for free (see ``PUBLIC``). Nothing here talks to
the browser. Actions are recorded as *frames*, plain dictionaries that the web
page plays back in 2D or 3D. That keeps the module testable with normal Python.

Coordinates are the same in 2D and 3D: x goes right, y goes up, z comes towards
you. In 2D the middle of the stage is (0, 0), with x from -200 to 200 and y
from -150 to 150.
"""

import math
import sys

from messages import tell

LEARNER_FILE = "<your code>"
MAX_FRAMES = 1500
MAX_THINGS = 600

# What a cube or a ball can look like in 3D. Drawn in web/src/stage/looks.ts.
LOOKS = ("spaceship", "rocket", "drone", "robot", "car", "tank", "tree", "crystal", "asteroid", "planet", "star", "coin",
         "grass", "rock", "neon", "metal", "glass")
MAX_BURSTS = 20

LEFT, RIGHT, TOP, BOTTOM = -200, 200, 150, -150


class StageError(Exception):
    """A mistake in how the stage is used, worded for the learner."""


def _number(name, value):
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise StageError(tell("not_a_number", name=name, value=value))
    if not math.isfinite(value):
        raise StageError(tell("too_big", name=name))
    return value


def _learner_line():
    """The line of learner code that is running now, or None."""
    frame = sys._getframe(1)
    while frame is not None:
        if frame.f_code.co_filename == LEARNER_FILE:
            return frame.f_lineno
        frame = frame.f_back
    return None


class Stage:
    """Everything one run of a program has put on the stage."""

    def __init__(self):
        self.reset()

    def reset(self):
        self.things = []
        self.frames = []
        self.keys = set()
        self.scenery = "day"
        self.live = False
        self.next_id = 1
        self.bursts = []
        self.next_burst = 1
        self.camera = Camera()

    def add(self, thing):
        if len(self.things) >= MAX_THINGS:
            raise StageError(tell("stage_full", count=MAX_THINGS))
        thing._id = self.next_id
        self.next_id += 1
        self.things.append(thing)

    def burst(self, thing):
        if len(self.bursts) < MAX_BURSTS:
            _, height, _ = thing._size()
            self.bursts.append({"id": self.next_burst, "x": thing.x, "y": thing.y, "z": thing.z,
                                "size": height, "color": str(thing.color)})
            self.next_burst += 1

    def snapshot(self, seconds=0.0):
        bursts, self.bursts = self.bursts, []  # each one is shown once
        return {
            "bursts": bursts,
            "things": [t._describe() for t in self.things if t.visible],
            "camera": self.camera._describe(),
            "background": self.scenery,
            "seconds": seconds,
            "line": _learner_line(),
        }

    def record(self, seconds):
        # Inside update() the page asks for a snapshot after every tick instead.
        if self.live:
            return
        if len(self.frames) >= MAX_FRAMES:
            raise StageError(tell("long_show"))
        self.frames.append(self.snapshot(seconds))


class Camera:
    """The eye that looks at a 3D world."""

    def __init__(self):
        self.x, self.y, self.z = 6, 6, 10
        self.target = (0, 0, 0)

    def move_to(self, x, y, z):
        self.x, self.y, self.z = x, y, z
        stage.record(0.3)

    def look_at(self, x, y=None, z=None):
        """Look at a point, or at a thing: ``camera.look_at(hero)``."""
        if isinstance(x, Thing):
            x, y, z = x.x, x.y, x.z
        self.target = (_number("x", x), _number("y", y), _number("z", z))

    def _describe(self):
        return {
            "x": _number("camera.x", self.x),
            "y": _number("camera.y", self.y),
            "z": _number("camera.z", self.z),
            "target": list(self.target),
        }


class Thing:
    """Anything that can be seen on the stage."""

    kind = "thing"

    def __init__(self, x=0, y=0, z=0, color="tomato"):
        self.x, self.y, self.z = x, y, z
        self.color = color
        self.angle = 0
        self.visible = True
        self.speech = ""
        stage.add(self)

    # --- actions that take time, so the learner can watch them ---

    def move(self, dx=0, dy=0, dz=0):
        self.x += _number("move()", dx)
        self.y += _number("move()", dy)
        self.z += _number("move()", dz)
        stage.record(0.3)

    def go_to(self, x, y, z=None):
        self.x, self.y = _number("x", x), _number("y", y)
        if z is not None:
            self.z = _number("z", z)
        stage.record(0.3)

    def turn(self, degrees):
        self.angle += _number("turn()", degrees)
        stage.record(0.3)

    def say(self, words):
        self.speech = str(words)[:120]
        stage.record(1.0)

    # --- instant changes ---

    def hide(self):
        self.visible = False

    def show(self):
        self.visible = True

    def remove(self):
        self.visible = False
        if self in stage.things:
            stage.things.remove(self)

    def _size(self):
        """Width, height and depth, used for drawing and for touching()."""
        return (1, 1, 1)

    def _describe(self):
        w, h, d = self._size()
        return {
            "id": self._id,
            "kind": self.kind,
            "x": _number("x", self.x),
            "y": _number("y", self.y),
            "z": _number("z", self.z),
            "w": _number("width", w),
            "h": _number("height", h),
            "d": _number("depth", d),
            "angle": _number("angle", self.angle),
            "color": str(self.color),
            "text": "",
            "look": "",
            "speech": self.speech,
        }

    def __repr__(self):
        return f"{type(self).__name__}(x={self.x}, y={self.y})"


class Sprite(Thing):
    """A picture made from an emoji."""

    kind = "sprite"

    def __init__(self, picture="🙂", x=0, y=0, size=40):
        self.picture = picture
        self.size = size
        super().__init__(x, y)

    def _size(self):
        return (self.size, self.size, 0)

    def _describe(self):
        return {**super()._describe(), "text": str(self.picture)}


class Box(Thing):
    """A flat rectangle. x and y are its middle."""

    kind = "box"

    def __init__(self, x=0, y=0, width=40, height=40, color="tomato"):
        self.width, self.height = width, height
        super().__init__(x, y, color=color)

    def _size(self):
        return (self.width, self.height, 0)


class Label(Thing):
    """Words on the stage, such as a score."""

    kind = "label"

    def __init__(self, text="", x=0, y=0, size=20, color="white"):
        self.text = text
        self.size = size
        super().__init__(x, y, color=color)

    def _size(self):
        return (self.size * max(1, len(str(self.text))) * 0.6, self.size, 0)

    def _describe(self):
        return {**super()._describe(), "text": str(self.text)[:120]}


class Solid(Thing):
    """Something with a volume. A look changes how it is drawn, never its size or its touching()."""

    def __init__(self, x, y, z, color, look):
        self.look = look
        super().__init__(x, y, z, color)

    @property
    def look(self):
        return self._look

    @look.setter
    def look(self, name):
        if name and name not in LOOKS:
            raise StageError(tell("unknown_look", name=name, known=", ".join(LOOKS)))
        self._look = name or ""

    def burst(self):
        """Throw sparks around, in the colour of this thing."""
        stage.burst(self)
        stage.record(0.5)

    def _describe(self):
        return {**super()._describe(), "look": self.look}


class Cube(Solid):
    """A 3D block. Give one size, or a width, height and depth."""

    kind = "cube"

    def __init__(self, x=0, y=0, z=0, size=1, color="tomato",
                 width=None, height=None, depth=None, look=""):
        self.width = size if width is None else width
        self.height = size if height is None else height
        self.depth = size if depth is None else depth
        super().__init__(x, y, z, color, look)

    def _size(self):
        return (self.width, self.height, self.depth)


class Ball(Solid):
    """A 3D ball. Its radius is half of its width."""

    kind = "ball"

    def __init__(self, x=0, y=0, z=0, radius=0.5, color="gold", look=""):
        self.radius = radius
        super().__init__(x, y, z, color, look)

    def _size(self):
        return (self.radius * 2,) * 3


stage = Stage()


def wait(seconds=0.5):
    """Hold the picture for a moment."""
    seconds = _number("wait()", seconds)
    if not 0 <= seconds <= 10:
        raise StageError(tell("wait_range"))
    stage.record(seconds)


def background(name):
    """Change the scenery: day, night, space, jungle, sea or cave."""
    known = ("day", "night", "space", "jungle", "sea", "cave")
    if name not in known:
        raise StageError(tell("unknown_background", name=name, known=", ".join(known)))
    stage.scenery = name


def key(name):
    """True while a key is held down: left, right, up, down or space."""
    known = ("left", "right", "up", "down", "space")
    if name not in known:
        raise StageError(tell("unknown_key", name=name, known=", ".join(known)))
    return name in stage.keys


def touching(a, b):
    """True when two visible things overlap."""
    if not (a.visible and b.visible):
        return False
    size_a, size_b = a._size(), b._size()
    middles = zip((a.x, a.y, a.z), (b.x, b.y, b.z), size_a, size_b)
    for index, (pa, pb, sa, sb) in enumerate(middles):
        if index == 2 and sa == 0 and sb == 0:
            continue  # two flat things: depth does not matter
        if abs(pa - pb) >= (sa + sb) / 2:
            return False
    return True


PUBLIC = {
    "Sprite": Sprite, "Box": Box, "Label": Label, "Cube": Cube, "Ball": Ball,
    "camera": None,  # replaced by the current camera on every run
    "wait": wait, "background": background, "key": key, "touching": touching,
    "LEFT": LEFT, "RIGHT": RIGHT, "TOP": TOP, "BOTTOM": BOTTOM,
}
