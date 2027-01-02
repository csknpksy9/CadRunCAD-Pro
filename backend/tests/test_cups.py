"""Reading a drawn cup from a solid, for its drawing die."""
import math

import cad_engine
import pytest
from test_parametric import F, circle, rect, sketch


def lines(P, k="q"):
    return [{"id": f"{k}{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]


def turned(*curves, axis="Z"):
    return [sketch("s", {"std": "XZ"}, list(curves)), F("r", "revolve", sketch="s", axis={"axis": axis}, op="new")]


def arc(i, c, r, a0, a1):
    return {"id": i, "t": "arc", "c": c, "r": r, "a0": a0, "a1": a1}


def cup(d, h, S, r, dfl=0, rf=0):
    """Half a section, open towards +Z: the inside of the bottom is at Z = 0."""
    P = math.pi
    ri, ro = d / 2, d / 2 + S
    L = [("l", (0, -S), (ro - r - S, -S)), ("a", (ro - r - S, r), r + S, 1.5 * P, 2 * P)]
    if dfl:
        rim = [("l", (ro, r), (ro, h - S - rf)), ("a", (ro + rf, h - S - rf), rf, 0.5 * P, P), ("l", (ro + rf, h - S), (dfl / 2, h - S)), ("l", (dfl / 2, h - S), (dfl / 2, h)), ("l", (dfl / 2, h), (ro + rf, h)), ("a", (ro + rf, h - S - rf), rf + S, 0.5 * P, P), ("l", (ri, h - S - rf), (ri, r))]
    else:
        rim = [("l", (ro, r), (ro, h)), ("l", (ro, h), (ri, h)), ("l", (ri, h), (ri, r))]
    L += rim + [("a", (ri - r, r), r, 1.5 * P, 2 * P), ("l", (ri - r, 0), (0, 0)), ("l", (0, 0), (0, -S))]
    return turned(*[{"id": f"q{i}", "t": "line", "p1": q[1], "p2": q[2]} if q[0] == "l" else arc(f"q{i}", *q[1:]) for i, q in enumerate(L)])


def test_a_plain_cup_and_a_cup_with_a_flange():
    q = cad_engine.cup(cup(80, 50, 1.5, 6), {})
    assert q == {"d": 80, "h": 50, "S": 1.5, "r": 6, "dfl": 0, "rf": 0, "holes": 0, "bores": []}
    q = cad_engine.cup(cup(60, 25, 1, 5, 100, 6), {})
    assert q == {"d": 60, "h": 25, "S": 1, "r": 5, "dfl": 100, "rf": 6, "holes": 0, "bores": []}


def test_either_way_up_square_corners_and_holes():
    P = [(0, 0), (31, 0), (31, 30), (30, 30), (30, 1), (0, 1)]
    want = {"d": 60, "h": 29, "S": 1, "r": 0, "dfl": 0, "rf": 0, "holes": 0, "bores": []}
    assert cad_engine.cup(turned(*lines(P)), {}) == want
    assert cad_engine.cup(turned(*lines([(x, -z) for x, z in P])), {}) == want
    f = turned(*lines(P)) + [sketch("h", {"std": "XY"}, circle(0, 0, 4), circle(15, 0, 3, "c2")), F("x", "extrude", sketch="h", op="cut", h=3)]
    f[-1]["params"]["flip"] = 1
    q = cad_engine.cup(f, {})
    assert q["holes"] == 2 and (q["d"], q["h"], q["S"]) == (60, 29, 1)
    assert [(b["d"], round(math.hypot(b["x"], b["y"]), 3), b["rim"]) for b in sorted(q["bores"], key=lambda b: -b["d"])] == [(8, 0, False), (6, 15, False)]


def test_what_is_no_cup_is_said():
    box = [sketch("s", {"std": "XY"}, *rect(0, 0, 100, 60)), F("e", "extrude", sketch="s", op="new", h=5)]
    for f in (box, turned(*lines([(0, 0), (20, 0), (30, 30), (29, 30), (19, 1), (0, 1)])), turned(*lines([(0, 0), (20, 0), (20, 30), (0, 30)]))):
        with pytest.raises(ValueError, match="kap değil"):
            cad_engine.cup(f, {})
    with pytest.raises(ValueError, match="taban"):
        cad_engine.cup(turned(*lines([(0, 0), (31, 0), (31, 30), (30, 30), (30, 4), (0, 4)])), {})
    side = turned(*lines([(0, 0), (31, 0), (31, 30), (30, 30), (30, 1), (0, 1)])) + [sketch("h", {"std": "YZ"}, circle(0, 15, 3)), F("x", "extrude", sketch="h", op="cut", h=40, flip=1)]
    with pytest.raises(ValueError, match="yan duvar"):
        cad_engine.cup(side, {})
