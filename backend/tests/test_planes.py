"""Reference planes of every kind, sketches on them, and flat surfaces."""
import math

import pytest
from test_parametric import F, block, circle, one, rect, sketch
from test_refgeo import EDGE, TOP, built, near, round_wall

XY = {"std": "XY"}


def plane(feats, **p):
    return built(feats + [F("p", "plane", **p)])["frames"]["p"]


def level(fr, p):
    """How far a point stands off a plane."""
    return sum((a - b) * n for a, b, n in zip(p, fr["o"], fr["n"]))


def corner(b, at):
    """The reference of the corner of a body that stands at a place."""
    for g in b["edgeGroups"]:
        near_, far = b["edges"][g["s"] * 6:g["s"] * 6 + 3], b["edges"][(g["s"] + g["c"]) * 6 - 3:(g["s"] + g["c"]) * 6]
        for q in (near_, far):
            if math.dist(q, at) < 1e-6:
                other = next(f["f"] for h in b["edgeGroups"] if h is not g and any(math.dist(e, at) < 1e-6 for e in (b["edges"][h["s"] * 6:h["s"] * 6 + 3], b["edges"][(h["s"] + h["c"]) * 6 - 3:(h["s"] + h["c"]) * 6])) for f in b["faces"] if f["f"] in h["e"] and f["f"] not in g["e"])
                return {"e": g["e"], "i": g["i"], "n": g["n"], "p": list(at), "x": other}
    raise AssertionError(f"no corner at {at}")


def corners():
    b = one(block())
    lo, hi = b["bbox"][:3], b["bbox"][3:]
    return b, lo, hi


def test_tilted_about_an_edge_holds_the_edge():
    b, lo, hi = corners()
    g = next(g for g in b["edgeGroups"] if g["e"] == EDGE["e"])
    for angle, flip in ((30, 0), (-30, 0), (30, 1), (90, 0)):
        fr = plane(block(), kind="angle", base=TOP, axis=EDGE, angle=angle, flip=flip)
        for q in (b["edges"][g["s"] * 6:g["s"] * 6 + 3], b["edges"][g["s"] * 6 + 3:g["s"] * 6 + 6]):
            near(level(fr, q), 0)
        near(fr["n"][2], math.cos(math.radians(angle)))
    a, c = (plane(block(), kind="angle", base=TOP, axis=EDGE, angle=30, flip=f)["n"] for f in (0, 1))
    near(a[1], -c[1])


def test_tilted_about_an_edge_that_leaves_the_base():
    """An upright or slanted edge lies in the plane too."""
    B = [sketch("s", {"std": "XZ"}, {"id": "a", "t": "line", "p1": [0, 0], "p2": [40, 0]}, {"id": "b", "t": "line", "p1": [40, 0], "p2": [0, 30]}, {"id": "c", "t": "line", "p1": [0, 30], "p2": [0, 0]}), F("e1", "extrude", sketch="s", h=20)]
    slant = {"sketch": "s", "line": "b"}
    fr = plane(B, kind="angle", base=XY, axis=slant, angle=25)
    near(level(fr, (40, 0, 0)), 0)
    near(level(fr, (0, 0, 30)), 0)
    fr = plane(B, kind="angle", base=XY, axis={"axis": "Z"}, angle=30)
    near(fr["n"][2], 0)
    near(abs(fr["n"][0]), math.cos(math.radians(30)))


def test_through_points_and_lines():
    b, lo, hi = corners()
    A, B, C = (lo[0], lo[1], lo[2]), (hi[0], lo[1], lo[2]), (lo[0], hi[1], hi[2])
    refs = [corner(b, q) for q in (A, B, C)]
    fr = plane(block(), kind="points", a=refs[0], b=refs[1], c=refs[2])
    for q in (A, B, C):
        near(level(fr, q), 0)
    assert fr["n"][2] > 0
    pts = [F(k, "point", kind="xyz", x=x, y=y, z=z) for k, x, y, z in (("k", 0, 0, 5), ("l", 10, 0, 5), ("m", 20, 0, 5), ("o", 0, 9, 25))]
    built(pts + [F("p", "plane", kind="points", a={"pt": "k"}, b={"pt": "l"}, c={"pt": "m"})], ["p"])
    fr = plane(block() + pts, kind="linept", axis=EDGE, pt={"pt": "o"})
    near(level(fr, (0, 9, 25)), 0)
    built(pts + [F("p", "plane", kind="linept", axis={"axis": "X"}, pt=None)], ["p"])
    near(plane([], kind="lines", axis={"axis": "X"}, axis2={"axis": "Z"})["n"][2], 0)
    built(block() + [F("p", "plane", kind="lines", axis={"axis": "X"}, axis2={"axis": "X"})], ["p"])
    fr = plane(pts, kind="parallel", base=XY, pt={"pt": "o"})
    near(fr["o"][2], 25)
    near(fr["n"], [0, 0, 1])


def test_square_to_a_curve():
    path = [sketch("w", {"std": "XZ"}, {"id": "a", "t": "line", "p1": [0, 0], "p2": [0, 40]}, {"id": "b", "t": "arc", "c": [20, 40], "r": 20, "a0": math.pi / 2, "a1": math.pi})]
    ends = [plane(path, kind="normal", curve={"sketch": "w"}, t=t) for t in (0, 100)]
    tops = sorted(ends, key=lambda f: f["o"][2])
    near(tops[0]["o"], [0, 0, 0])
    near(abs(tops[0]["n"][2]), 1)
    near(tops[1]["o"], [20, 0, 60])
    near(abs(tops[1]["n"][0]), 1)
    fr = plane(path + [F("k", "point", kind="xyz", x=0, y=0, z=40)], kind="normal", curve={"sketch": "w"}, pt={"pt": "k"})
    near(fr["o"], [0, 0, 40])
    near(abs(fr["n"][2]), 1)
    near(abs(plane(block(), kind="normal", curve=EDGE, t=50)["n"][0]), 1)
    built(path + [F("p", "plane", kind="normal", curve={"sketch": "w"}, t=130)], ["p"])


def test_touching_a_cylinder():
    B = [sketch("s", XY, circle(10, 5, 8, "c")), F("e1", "extrude", sketch="s", h=30)]
    wall = round_wall(B)
    for angle in (0, 35, 180):
        fr = plane(B, kind="tangent", face=wall, base={"std": "YZ"}, angle=angle)
        near(level(fr, (10, 5, 0)), -8)
        near(abs(fr["n"][0]), abs(math.cos(math.radians(angle))))
    fr = plane(B, kind="tangent", face=wall, near=[10, 13, 4])
    near(fr["n"], [0, 1, 0])
    built(B + [F("p", "plane", kind="tangent", face=wall, base=XY)], ["p"])
    built(B + [F("p", "plane", kind="tangent", face={"f": "e1/end"}, base=XY)], ["p"])
    r = one(B + [F("p", "plane", kind="tangent", face=wall, base={"std": "YZ"}), sketch("t", {"plane": "p"}, circle(5, 15, 3, "h")), F("x", "extrude", sketch="t", h=6)])
    near(r["bbox"][3], 24, 1e-3)


def test_touching_a_cone():
    B = [sketch("s", {"std": "XZ"}, {"id": "a", "t": "line", "p1": [0, 0], "p2": [20, 0]}, {"id": "b", "t": "line", "p1": [20, 0], "p2": [10, 30]}, {"id": "c", "t": "line", "p1": [10, 30], "p2": [0, 30]}, {"id": "d", "t": "line", "p1": [0, 30], "p2": [0, 0]}), F("e1", "revolve", sketch="s", axis={"axis": "Z"})]
    cone = next({"f": f["f"]} for f in one(B)["faces"] if f["t"] == "cone")
    fr = plane(B, kind="tangent", face=cone, base={"std": "YZ"})
    near(level(fr, (20, 0, 0)), 0)
    near(level(fr, (10, 0, 30)), 0)


def test_between_faces_that_are_not_parallel():
    a, b = (plane([], kind="mid", base=XY, other={"std": "YZ"}, flip=f) for f in (0, 1))
    near(abs(a["n"][0]), math.sqrt(0.5))
    near(sum(x * y for x, y in zip(a["n"], b["n"])), 0)
    fr = plane(block(), kind="mid", base=TOP, other={"f": "e1/start"})
    near(fr["o"][2], 10)


def test_a_sketch_on_a_tilted_plane_adds_to_the_part():
    v = one(block())["volume"]
    B = block() + [F("p", "plane", kind="angle", base=TOP, axis=EDGE, angle=30), sketch("t", {"plane": "p"}, *rect(-8, -8, 8, 8)), F("x", "extrude", sketch="t", h=200, op="new")]
    assert len(built(B)["bodies"]) == 2 and one(block())["volume"] == pytest.approx(v)


def test_flat_surfaces():
    S = [sketch("s", XY, *rect(0, 0, 40, 30), circle(20, 15, 5, "h")), F("q", "patch", sketch="s", flat=1)]
    b = built(S)["bodies"][0]
    assert b["area"] == pytest.approx(1200 - 25 * math.pi, rel=1e-6)
    B = [sketch("s", XY, *rect(0, 0, 40, 30), circle(20, 15, 5, "h")), F("e1", "extrude", sketch="s", h=10)]
    rim = [{"e": g["e"], "i": g["i"], "n": g["n"], "p": g["p"]} for g in one(B)["edgeGroups"] if "e1/end" in g["e"]]
    r = next(b for b in built(B + [F("q", "patch", refs=rim, flat=1)])["bodies"] if b["id"] == "q")
    assert r["area"] == pytest.approx(1200 - 25 * math.pi, rel=1e-6)
    built(B + [F("q", "patch", refs=rim[:1] if rim[0]["e"][1] != "e1/s/h" else rim[1:2], flat=1)], ["q"])
