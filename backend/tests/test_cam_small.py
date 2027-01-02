"""A small turned part: a hole no usual boring bar goes into, and threads that can not be cut where they are said to be."""
import math

import numpy as np
import pytest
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


def test_a_screwdriver_slot_gets_cutters_that_go_along_it():
    """A cutter as wide as the slot has no way into it: the paths would only turn at its mouth"""
    head = [*turned((0, 0), (8, 0), (8, 9), (0, 9)), sketch("s2", {"f": "r/s/q2"}, [line(10 + i, a, b) for i, (a, b) in enumerate((((-20, -0.8), (20, -0.8)), ((20, -0.8), (20, 0.8)), ((20, 0.8), (-20, 0.8)), ((-20, 0.8), (-20, -0.8))))]), F("k", "extrude", sketch="s2", h=2.2, op="cut")]
    setup = {"id": "m", "name": "Frezeleme", "kind": "mill", "org": {"z": "part"}, "stock": {"k": "cyl", "side": 0, "top": 0.5, "low": 0}}
    slot = next(r for r in J.recognise(head, {**setup, "reach": 1})["features"] if r["k"] in ("pocket", "step") and r["h"] > 2)
    fit = slot["fit"]
    assert fit["clear"]["d"] + 2 * fit["clear"].get("left", 0.3) < 1.6 and fit["wall"]["d"] < 1.6
    tools = [{"id": "a", **fit["clear"], "k": "flat"}, {"id": "b", **fit["wall"], "k": "flat"}]
    r = J.compute(head, setup, [op("1", "pocket" if slot["k"] == "pocket" else "rough", "a", refs=slot["refs"], bot=slot["z"], allow=fit["clear"].get("left", 0.3)), op("2", "contour", "b", refs=slot["refs"])], tools)["ops"]
    for q, t in ((r["1"], tools[0]), (r["2"], tools[1])):
        assert "error" not in q, q
        deep = np.array([m[1:4] for m in q["moves"] if m[0] != 0 and m[3] < slot["z"] + 0.1])
        assert np.ptp(deep[:, :2], axis=0).max() > 12  # from one end of the head to the other
    assert np.ptp(deep[:, :2], axis=0).min() + tools[1]["d"] == pytest.approx(1.6, abs=0.02)  # both walls to size


def test_a_groove_beside_a_shoulder_is_finished_to_the_end_of_its_rounding():
    P = [(0, 0), (9, 0), (9, 12.6), *[(5.6 - 0.6 * math.sin(a), 13.2 - 0.6 * math.cos(a)) for a in np.linspace(0, math.pi / 2, 9)], (5, 15), (5.5, 15.5), (5.5, 30), (0, 30)]
    pin = turned(*P)
    g = row("groove", pin)
    r = J.compute(pin, SETUP, [op("1", "groove", "g", z0=g["z0"], z1=g["z1"], f=0.05, vc=100)], [{"id": "g", "k": "groove", "w": 1, "rc": 0}])["ops"]["1"]
    assert "error" not in r, r
    low = [m for m in r["moves"] if m[0] != 0]
    assert min(m[3] for m in low) == pytest.approx(12.6 - 30, abs=0.03) and min(m[1] for m in low) == pytest.approx(5, abs=0.01)
    wall = [m[1] for m in low if m[3] < 12.6 - 30 + 0.03]
    assert max(wall) > 5.6  # above the rounding, where the turning insert has been
    assert max(m[3] for m in low) > 15.3 - 30 - 1  # and up the whole chamfer on the other side


def test_the_front_says_how_far_its_edge_goes():
    assert row("front", turned((0, 0), (9, 0), (9, 29), (8, 30), (0, 30)))["edge"] == pytest.approx({"l": 1, "h": 1}, abs=0.04)
    assert "edge" not in row("front", turned((0, 0), (9, 0), (9, 20), (6, 20), (6, 30), (0, 30)))


def test_a_dished_cavity_gets_a_bar_that_turns_its_floor_to_the_axis():
    """It narrows down to nothing: neither a reamer nor a bar that only follows a wall makes that"""
    R, zc = 14.0, 16.0 + 14.0
    P = [(0, 0), (21, 0), (21, 32), (19, 32), *[(R * math.sin(a), zc - R * math.cos(a)) for a in np.linspace(1.0, 0.0, 12)]]
    cup = turned(*P)
    q = row("inside", cup)["bowl"]
    (d, tip), (bar, lead) = q["drill"], q["bar"]
    assert d >= 8 and tip > 16 - 32 and q["l"] == pytest.approx(16, abs=0.02)
    tools = [{"id": "d", "k": "drill", "d": d, "ang": 118}, {"id": "b", "k": "tid", "ins": "D", "ang": 55, "lead": lead, "rc": 0.2, "d": bar, "out": 20}]
    p = {"pilot": d, "tip": tip, "bot": -16, "f": 0.05}
    r = J.compute(cup, SETUP, [op("1", "tdrill", "d", bot=tip), op("2", "bore", "b", allow=0.3, ap=1, **p), op("3", "borefin", "b", **p)], tools)["ops"]
    assert all("error" not in v for v in r.values()), r
    deep = min(m[3] for m in r["3"]["moves"])
    assert deep == pytest.approx(-16, abs=0.01) and min(m[1] for m in r["3"]["moves"] if m[0] and m[3] < -15.99) < 0.25  # the nose stands on the axis
    assert min(m[3] for m in r["2"]["moves"]) == pytest.approx(-15.7, abs=0.06)
    # layers from the wall inwards: whatever the back of the bar passes on the other side is cut already
    level = [(a, b) for a, b in zip(r["2"]["moves"], r["2"]["moves"][1:]) if b[0] == 1 and abs(a[3] - b[3]) < 1e-6 and abs(a[1] - b[1]) > 0.5]
    assert level and all(b[1] < a[1] for a, b in level)
    assert "bowl" not in row("inside", turned((3, 0), (12, 0), (12, 20), (6, 20), (6, 8), (3, 8))) and "bowl" not in row("inside", turned((0, 0), (12, 0), (12, 20), (5, 20), (5, 8), (0, 8)))


def test_the_parting_blade_turns_the_chamfer_behind_which_no_insert_gets():
    pin = turned((0, 0), (7.5, 0), (9, 1.5), (9, 26), (0, 26))
    assert row("outside", pin)["rim"] == pytest.approx({"l": 1.5, "h": 1.5}, abs=0.04)
    r = J.compute(pin, SETUP, [op("1", "partoff", "c", rim=1, f=0.05)], [{"id": "c", "k": "groove", "w": 3, "rc": 0.2}])["ops"]["1"]
    way = [(m[3] + 3, m[1]) for m in r["moves"] if m[0] == 1]
    assert any(abs(z + 24.5) < 0.25 and abs(x - 9) < 0.25 for z, x in way)
    at = way.index(min(way, key=lambda q: abs(q[1] - 7.5) + 10 * abs(q[0] + 26)))
    assert at < len(way) - 1 and way[-1][1] < 0  # the chamfer first, then off


@pytest.mark.parametrize("side", [1.5, 2, 3])
def test_the_last_roughing_pass_runs_the_whole_length(side):
    """The pass at the allowance lies on the line the insert may not cross; it ended after the nose radius there and left all to the finishing cut"""
    feats, rc = turned((0, 0), (11, 0), (11, 47), (0, 47)), 0.4
    tool = {"id": "a", "k": "tod", "rc": 0.8, "ang": 80, "lead": 5, "ins": "C", "le": 12}
    fine = {"id": "v", "k": "tod", "rc": rc, "ang": 35, "lead": 3, "ins": "V", "le": 16}
    r = J.compute(feats, {**SETUP, "stock": {**SETUP["stock"], "side": side}}, [op("1", "trough", "a", allow=0.4), op("2", "tfinish", "v")], [tool, fine])["ops"]
    long = [b[1] for a, b in zip(r["1"]["moves"], r["1"]["moves"][1:]) if b[0] == 1 and a[1] == b[1] and a[3] > 0 and b[3] < -46]
    assert min(long) == pytest.approx(11.4)
    last = min(m[3] for m in r["2"]["moves"] if m[0] == 1)
    assert -47 - rc - 0.5 < last <= -47 - rc  # past the end, where the bar goes on: no rounding of the nose is left at the cut
