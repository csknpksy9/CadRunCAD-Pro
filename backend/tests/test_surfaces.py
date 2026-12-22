"""Surfaces, what is done with them, and lofts along guide curves."""
import math

import cad_engine
import pytest
from test_parametric import PI, F, block, circle, one, rect, sketch, vol

LINE = {"id": "a", "t": "line", "p1": [0, 0], "p2": [40, 0]}


def build(feats, errors=()):
    r = cad_engine.build(feats)
    assert [e["id"] for e in r["errors"]] == list(errors), r["errors"]
    return {b["id"]: b for b in r["bodies"]}


def test_sheets_from_sketches():
    s = sketch("s", {"std": "XY"}, LINE, {"id": "b", "t": "arc", "c": [40, 10], "r": 10, "a0": -PI / 2, "a1": 0})
    b = build([s, F("e", "extrude", sketch="s", h=20, op="surf")])["e"]
    assert not b["solid"] and b["volume"] == 0 and b["area"] == pytest.approx((40 + 5 * PI) * 20, rel=1e-5)
    assert sorted(f["f"] for f in b["faces"]) == ["e/s/a", "e/s/b"]
    axis = {"axis": "Y"}
    b = build([sketch("s", {"std": "XY"}, {"id": "a", "t": "line", "p1": [10, 0], "p2": [10, 30]}), F("e", "revolve", sketch="s", axis=axis, angle=180, op="surf")])["e"]
    assert b["area"] == pytest.approx(PI * 10 * 30, rel=1e-5)
    path = sketch("p", {"std": "YZ"}, {"id": "p", "t": "line", "p1": [0, 0], "p2": [0, 25]})
    assert build([sketch("s", {"std": "XY"}, LINE), path, F("e", "sweep", sketch="s", path="p", op="surf")])["e"]["area"] == pytest.approx(1000, rel=1e-5)
    top = sketch("t", {"std": "XY", "d": 30}, {"id": "c", "t": "line", "p1": [0, 0], "p2": [40, 0]})
    assert build([sketch("s", {"std": "XY"}, LINE), top, F("e", "loft", sketches=["s", "t"], op="surf")])["e"]["area"] == pytest.approx(1200, rel=1e-5)


def test_a_sheet_does_not_get_in_the_way_of_solids():
    s = sketch("s", {"std": "XY"}, {"id": "a", "t": "line", "p1": [-10, 25], "p2": [90, 25]})
    b = build(block() + [s, F("w", "extrude", sketch="s", h=30, op="surf"), F("h", "hole", face={"f": "e1/end"}, u=40, v=25, d=10)])
    assert b["e1"]["volume"] == pytest.approx(80000 - PI * 500, rel=1e-6) and b["w"]["area"] == pytest.approx(3000)


def test_offset_patch_knit_make_a_solid():
    # the open tube of a box closed by two patches is a solid again
    s = sketch("s", {"std": "XY"}, *rect(0, 0, 40, 30))
    tube = [s, F("e", "extrude", sketch="s", h=20, op="surf")]
    low, high = ([{"e": ["", f"e/s/l{i}"], "i": k, "n": 2} for i in range(4)] for k in (0, 1))
    b = build(tube + [F("a", "patch", refs=low), F("b", "patch", refs=high), F("k", "knit", targets=["e", "a", "b"])])
    assert list(b) == ["e"] and b["e"]["solid"] and b["e"]["volume"] == pytest.approx(24000)
    build(tube + [F("a", "patch", refs=low[:3])], ["a"])
    half = cad_engine.build(tube + [F("a", "patch", refs=low), F("k", "knit", targets=["e", "a"])])
    assert half["errors"][0].get("warn") and not half["bodies"][0]["solid"]
    far = build(block() + [F("o", "offsurf", refs=[{"f": "e1/end"}], d=7)])["o"]
    assert far["area"] == pytest.approx(4000) and far["bbox"][2] == pytest.approx(27, abs=1e-4)
    assert build(block() + [F("o", "offsurf", refs=[{"f": "e1/end"}, {"f": "e1/s/l0"}], d=0)])["o"]["area"] == pytest.approx(5600)


def test_a_smooth_patch_leaves_along_the_faces_beside_it():
    cone = [sketch("s", {"std": "XZ"}, {"id": "c", "t": "line", "p1": [30, 0], "p2": [20, 10]}), F("e", "revolve", sketch="s", axis={"axis": "Z"}, angle=360, op="surf")]
    edge = [dict(e=q["e"], i=q["i"], n=q["n"]) for q in build(cone)["e"]["edgeGroups"] if q["t"] == "circle" and q["r"] == 20]
    assert build(cone + [F("p", "patch", refs=edge)])["p"]["area"] == pytest.approx(PI * 400, rel=1e-4)
    dome = build(cone + [F("p", "patch", refs=edge, smooth=1)])["p"]
    assert dome["bbox"][5] > 15 and dome["area"] > PI * 400 * 1.1


def test_trim_and_split_with_sheets():
    s, w = sketch("s", {"std": "XY"}, LINE), sketch("w", {"std": "XY"}, {"id": "c", "t": "line", "p1": [10, -5], "p2": [10, 5]})
    two = [s, F("e", "extrude", sketch="s", h=20, op="surf"), w, F("x", "extrude", sketch="w", h=20, op="surf")]
    assert build(two + [F("t", "trim", target="e", tool={"f": "x/s/c"}, keep=[30, 0, 10])])["e"]["area"] == pytest.approx(600)
    b = build(two + [F("t", "trim", target="e", tool={"f": "x/s/c"}, keep=[2, 0, 10])])["e"]
    assert b["area"] == pytest.approx(200) and b["faces"][0]["f"] == "e/s/a"
    assert build(two + [F("t", "trim", target="e", tool={"std": "XY", "d": 5}, keep=[2, 0, 10])])["e"]["area"] == pytest.approx(600)
    arc = sketch("w", {"std": "XY"}, {"id": "c", "t": "arc", "c": [40, -10], "r": 50, "a0": 0.1, "a1": 3.0})
    b = build(block() + [arc, F("x", "extrude", sketch="w", h=40, op="surf"), F("t", "trim", target="e1", tool={"f": "x/s/c"}, keep=[40, 5, 10])])
    assert 0 < b["e1"]["volume"] < 80000 and b["e1"]["solid"]
    both = build(block() + [arc, F("x", "extrude", sketch="w", h=40, op="surf"), F("t", "trim", target="e1", tool={"f": "x/s/c"}, keep=[40, 5, 10], both=1)])
    assert sum(q["volume"] for q in both.values()) == pytest.approx(80000, rel=1e-6)


def test_thickened_sheets():
    s = sketch("s", {"std": "XY"}, LINE, {"id": "b", "t": "arc", "c": [40, 10], "r": 10, "a0": -PI / 2, "a1": 0})
    for side, r in (("mid", 10), ("out", None), ("in", None)):
        b = build([s, F("e", "extrude", sketch="s", h=20, op="surf"), F("t", "thicken", target="e", t=2, side=side)])
        assert list(b) == ["t"] and b["t"]["solid"]
        want = [(40 + PI / 2 * q) * 2 * 20 for q in ([r] if r else [9, 11])]
        assert min(abs(b["t"]["volume"] - w) for w in want) < 0.01
    assert vol(block() + [F("o", "offsurf", refs=[{"f": "e1/end"}], d=0), F("t", "thicken", target="o", t=3, op="add")]) == pytest.approx(92000)


def test_loft_follows_its_guides():
    a, b = sketch("a", {"std": "XY"}, circle(0, 0, 20, "c")), sketch("b", {"std": "XY", "d": 60}, circle(0, 0, 20, "c"))
    # two guides that bulge out to a radius of 30 half way
    bow = lambda i, s: sketch(i, {"std": "XZ"}, {"id": "g", "t": "arc", "c": [-s * 35, 30], "r": 65 + 0.0, "a0": math.asin(-30 / 65), "a1": math.asin(30 / 65)} if s > 0 else {"id": "g", "t": "arc", "c": [35, 30], "r": 65, "a0": PI - math.asin(30 / 65), "a1": PI + math.asin(30 / 65)})  # noqa: E731
    x = 65 * math.cos(math.asin(30 / 65)) - 35  # where the arcs meet the sections
    a, b = sketch("a", {"std": "XY"}, circle(0, 0, x, "c")), sketch("b", {"std": "XY", "d": 60}, circle(0, 0, x, "c"))
    q = build([a, b, bow("g1", 1), bow("g2", -1), F("l", "loft", sketches=["a", "b"], guides=["g1", "g2"])])["l"]
    assert q["solid"] and q["bbox"][3] == pytest.approx(30, abs=0.05) and q["bbox"][0] == pytest.approx(-30, abs=0.05)
    assert q["volume"] > PI * x * x * 60 * 1.1
    assert {f["f"] for f in q["faces"]} == {"l/s/c", "l/start", "l/end"}
    off = sketch("g1", {"std": "XZ"}, {"id": "g", "t": "line", "p1": [50, 0], "p2": [50, 60]})
    build([a, b, off, F("l", "loft", sketches=["a", "b"], guides=["g1"])], ["l"])


def test_guided_loft_between_rectangles_keeps_its_corners():
    a, b = sketch("a", {"std": "XY"}, *rect(-20, -15, 20, 15)), sketch("b", {"std": "XY", "d": 50}, *rect(-20, -15, 20, 15))
    g = sketch("g", {"std": "XZ"}, {"id": "g", "t": "line", "p1": [20, 0], "p2": [20, 50]})
    q = build([a, b, g, F("l", "loft", sketches=["a", "b"], guides=["g"])])["l"]
    assert q["volume"] == pytest.approx(60000, rel=1e-3) and len(q["faces"]) == 6
