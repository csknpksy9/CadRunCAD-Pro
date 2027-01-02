"""A small turned part: a hole no usual boring bar goes into, and threads that can not be cut where they are said to be."""
from test_cam import op
from test_parametric import F, sketch

import cam.job as J
from cam.remain import remaining

SETUP = {"id": "t", "name": "Bağlama 1", "kind": "turn", "dir": {"std": "XY"}, "stock": {"k": "cyl", "side": 2, "top": 1, "low": 10}}


def line(i, a, b):
    return {"id": f"q{i}", "t": "line", "p1": list(a), "p2": list(b)}


def turned(*P):
    """A body turned around Z from its outline (radius, height)"""
    return [sketch("s1", {"std": "XZ"}, [line(i, a, b) for i, (a, b) in enumerate(zip(P, [*P[1:], P[0]]))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


PIN = turned((0, 0), (6, 0), (6, 28), (4, 28), (4, 29.5), (6, 29.5), (6, 40), (2.7, 40), (1.5, 38.8), (1.5, 30), (0, 30))


def row(k, feats=PIN):
    return next(r for r in J.recognise(feats, SETUP)["features"] if r["k"] == k)


def test_a_small_hole_with_a_wide_mouth_is_drilled_to_size_and_bored_at_the_mouth():
    h = row("inside")
    assert abs(h["d"] - 3) < 0.01 and h["big"] > 5 and abs(h["l"] - h["slim"] - 1.2) < 0.1
    tools = [{"id": "d", "k": "drill", "d": 3, "l": 30, "ang": 118}, {"id": "b", "k": "tid", "ins": "D", "ang": 55, "lead": 3, "rc": 0.1, "d": 1.9, "out": 8}]
    ops = [op("1", "tdrill", "d", bot=h["z"]), op("2", "bore", "b", pilot=3, bot=h["z"], allow=0.1, ap=0.2, f=0.03), op("3", "borefin", "b", pilot=3, bot=h["z"], f=0.03)]
    r = J.compute(PIN, SETUP, ops, tools)["ops"]
    assert all("error" not in q for q in r.values()), r
    assert max(m[1] for m in r["3"]["moves"] if m[0] == 1) > 2.4  # out along the cone of the mouth


def test_a_thread_says_which_faces_it_is_on():
    q = row("thread", [*PIN, F("th", "thread", face={"f": "r/s/q3"}, size="M8", th={"n": "M8", "d": 8, "P": 1.25, "drill": 6.8, "a": 60, "t": 0, "hi": 0.68, "ho": 0.77}, pitch=0, len=0, flip=0, left=0, real=0)])
    assert q["refs"] and not q["clear"] and not q["rear"] and q["z1"] - q["z0"] < 1.6


def test_grooves_of_a_thin_pin_count_as_turned_though_its_mesh_has_few_flats():
    thin = turned((0, 0), (2, 0), (2, 10), (1.7, 10), (1.7, 11), (2, 11.3), (2, 20), (0, 20))
    left = remaining(thin, [{"setup": SETUP, "ops": ["tface", "trough", "tfinish", "groove", "partoff"]}], options=False)["left"]
    assert left == []
