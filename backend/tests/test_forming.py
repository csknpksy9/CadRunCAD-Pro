"""Shapes pressed into sheet metal, corner reliefs and lofted bends."""
import math

import cad_engine
import pytest
from test_parametric import PI, F, circle, one, rect, sketch
from test_sheet import E, K, PLATE, TOP, flat

line = lambda i, a, b: {"id": i, "t": "line", "p1": a, "p2": b}  # noqa: E731
arc = lambda i, c, r, a0, a1: {"id": i, "t": "arc", "c": c, "r": r, "a0": a0, "a1": a1}  # noqa: E731


def round_rect(w, h, r, x=0, y=0):
    a, b = w / 2, h / 2
    return [line("a", [x - a + r, y - b], [x + a - r, y - b]), arc("b", [x + a - r, y - b + r], r, -PI / 2, 0), line("c", [x + a, y - b + r], [x + a, y + b - r]), arc("d", [x + a - r, y + b - r], r, 0, PI / 2),
            line("e", [x + a - r, y + b], [x - a + r, y + b]), arc("f", [x - a + r, y + b - r], r, PI / 2, PI), line("g", [x - a, y + b - r], [x - a, y - b + r]), arc("h", [x - a + r, y - b + r], r, PI, 3 * PI / 2)]


@pytest.mark.parametrize("kind,q,top", [("round", {"d": 20, "h": 6}, 8), ("rect", {"l": 40, "w": 20, "h": 6}, 8), ("louver", {"l": 40, "w": 12, "h": 6, "rc": 3}, 8), ("bridge", {"l": 40, "w": 8, "h": 6}, 8), ("collar", {"d": 12, "h": 5}, 7)])
@pytest.mark.parametrize("flip", [0, 1])
def test_pressed_shapes(kind, q, top, flip):
    f = PLATE + [F("d", "smform", face=TOP, u=50, v=30, kind=kind, r=0.5 if kind == "collar" else 1, taper=20, flip=flip, **q)]
    b, p = one(f), flat(f)
    assert b["solid"] and b["bbox"] == pytest.approx([0, 0, 2 - top if flip else 0, 100, 60, 2 if flip else top], abs=1e-3)
    # in the pattern the sheet is whole and the shape is only marked
    assert (p["w"], p["h"]) == (pytest.approx(100, abs=1e-3), pytest.approx(60, abs=1e-3)) and len(p["curves"]) == 4 and p["forms"] and not p["bends"]
    assert one(f + [F("u", "smflat", face=TOP, k=K)])["volume"] == pytest.approx(12000, rel=1e-6)


def test_a_drawn_shape_points_and_what_does_not_fit():
    f = PLATE + [sketch("q", TOP, *rect(20, 10, 60, 40)), F("d", "smform", face=TOP, kind="own", shape="q", h=5, r=1, taper=30)]
    b = one(f)
    assert b["solid"] and b["bbox"][5] == pytest.approx(7, abs=1e-3)
    f = PLATE + [F("d", "smform", face=TOP, u=20, v=30, kind="round", d=10, h=4, r=0.5, taper=10), F("l", "linear", feats=["d"], dir={"axis": "X"}, count=3, step=25)]
    b = one(f)
    assert b["solid"] and len(flat(f)["forms"]) == 3
    assert "s/form" not in str([n for x in b["faces"] for n in x.get("names", [])])
    one(PLATE + [F("d", "smform", face=TOP, u=4, v=30, kind="round", d=10, h=4, r=0.5)], ["d"])
    one(PLATE + [F("d", "smform", face=TOP, u=50, v=30, kind="round", d=10, h=2, r=3)], ["d"])


def test_forms_and_bends_together():
    f = PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=90, r=3), F("d", "smform", face=TOP, u=40, v=30, kind="louver", l=30, w=10, h=5, r=1), F("e", "smform", face={"f": "f/0/wall/out"}, u=30, v=15, kind="round", d=10, h=3, r=0.4, taper=10)]
    q = flat(f)
    assert one(f)["solid"] and len(q["bends"]) == 1 and len(q["curves"]) == 4 and q["w"] == pytest.approx(100 + PI / 2 * (3 + K * 2) + 25, abs=1e-3)


@pytest.mark.parametrize("kind", ["round", "square"])
def test_corner_relief(kind):
    f = PLATE + [F("f", "smflange", refs=[E(i) for i in range(4)], h=20, angle=90, r=2)]
    v = one(f)["volume"]
    g = f + [F("c", "smrelief", face=TOP, kind=kind, d=4)]
    b, q = one(g), flat(g)
    least = 4 * 2 * (PI * 4 / 4 if kind == "round" else 4)
    assert b["solid"] and v - b["volume"] > least and len(q["bends"]) == 4
    one(PLATE + [F("c", "smrelief", face=TOP, d=4)], ["c"])


def top_face(b):
    return next({"f": n} for n in ("l/in/0", "l/out/0"))


def test_a_rolled_cone():
    """Two arcs around one axis: the pattern is a sector of a ring."""
    f = [sketch("a", {"std": "XY"}, arc("a", [0, 0], 50, 0, 1.5 * PI)), sketch("b", {"std": "XY", "d": 40}, arc("b", [0, 0], 30, 0, 1.5 * PI)), F("l", "smloft", sketches=["a", "b"], t=1)]
    b = one(f)
    q = flat(f, top_face(b), 0.5)
    slant = math.hypot(20, 40)
    area = 1.5 * PI * (50 + 30) / 2 * slant
    assert b["solid"] and b["volume"] == pytest.approx(area, rel=0.02) and len(q["bends"]) > 5
    laid = one(f + [F("u", "smflat", face=top_face(b), k=0.5)])
    assert laid["volume"] == pytest.approx(b["volume"], rel=3e-3)
    assert laid["volume"] == pytest.approx(1.5 * PI * (40 - 0.5 * 40 / slant) * slant, rel=2e-3) or laid["volume"] == pytest.approx(1.5 * PI * (40 + 0.5 * 40 / slant) * slant, rel=1e-4)


@pytest.mark.parametrize("flip", [0, 1])
def test_square_to_round(flip):
    f = [sketch("a", {"std": "XY"}, *round_rect(100, 80, 8)), sketch("b", {"std": "XY", "d": 60}, circle(*[5, 3], 25)), F("l", "smloft", sketches=["a", "b"], t=1.5, gap=1, flip=flip)]
    b = one(f)
    assert b["solid"]
    laid = one(f + [F("u", "smflat", face=top_face(b), k=0.5)])
    assert laid["volume"] == pytest.approx(b["volume"], rel=1e-4)


def test_a_hole_in_a_cone_goes_into_the_pattern():
    f = [sketch("a", {"std": "XY"}, arc("a", [0, 0], 50, 0, PI)), sketch("b", {"std": "XY", "d": 40}, arc("b", [0, 0], 30, 0, PI)), F("l", "smloft", sketches=["a", "b"], t=1)]
    v = one(f)["volume"]
    f += [sketch("h", {"std": "XZ"}, circle(*[0, 20], 5)), F("x", "extrude", sketch="h", h=200, op="cut", sym=1)]
    b = one(f)
    laid = one(f + [F("u", "smflat", face=top_face(b), k=0.5)])
    assert v - b["volume"] > 70 and laid["volume"] == pytest.approx(b["volume"], rel=2e-3)


def test_what_cannot_be_lofted():
    A = sketch("a", {"std": "XY"}, *rect(0, 0, 50, 50))
    for c in (circle(25, 25, 20), arc("b", [0, 0], 30, 0, 2)):
        r = cad_engine.build([A, sketch("b", {"std": "XY", "d": 40}, c), F("l", "smloft", sketches=["a", "b"], t=1)])
        assert [e["id"] for e in r["errors"]] == ["l"] and not r["bodies"]
