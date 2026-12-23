"""Reference geometry, curves in space, stepped holes, studs, crossing bodies, boundary solids, and copies from tables."""
import math

import cad_engine
import pytest
from test_parametric import PI, F, block, circle, one, rect, sketch, vol

TOP = {"f": "e1/end"}
HOLE = F("h", "hole", face=TOP, u=20, v=25, d=10)
EDGE = {"e": ["e1/end", "e1/s/l0"]}


def built(feats, bad=()):
    r = cad_engine.build(feats)
    assert sorted(e["id"] for e in r["errors"]) == sorted(bad), r["errors"]
    return r


def refs(feats, bad=()):
    return built(feats, bad)["refs"]


def line(i, x0, y0, x1, y1):
    return {"id": i, "t": "line", "p1": [x0, y0], "p2": [x1, y1]}


def near(a, b, tol=1e-4):
    assert a == pytest.approx(b, abs=tol)


def round_wall(feats):
    return next({"f": f["f"]} for f in one(feats)["faces"] if f["t"] == "cylinder")


# ---------- points ----------

def test_points_of_every_kind():
    B = block() + [HOLE]
    wall = round_wall(B)
    q = refs(B + [
        F("a", "point", kind="xyz", x=1, y="2", z=3),
        F("b", "point", ref=wall),
        F("c", "point", kind="edge", ref=EDGE, t=25),
        F("d", "point", kind="face", ref=TOP, u=5, v=6),
        F("e", "point", kind="cross", axis={"axis": "Z"}, plane={"std": "XY", "d": 7}),
        F("f", "point", ref=TOP),
        F("g", "point", ref={"pt": "a"}),
    ])
    near(q["a"]["p"], [1, 2, 3])
    near(q["b"]["p"][2], 10)
    near(q["c"]["p"][1:], [0, 20])
    assert q["c"]["p"][0] in (pytest.approx(20), pytest.approx(60))
    near(q["d"]["p"][2], 20)
    near(q["e"]["p"], [0, 0, 7])
    near(q["g"]["p"], [1, 2, 3])


def test_points_that_cannot_be():
    refs(block() + [F("a", "point", kind="cross", axis={"axis": "X"}, plane={"std": "XY"}), F("b", "point", kind="edge", ref=EDGE, t=120), F("c", "point"), F("d", "point", ref={"pt": "a"})], ["a", "b", "c", "d"])


# ---------- coordinate systems ----------

def test_a_coordinate_system_is_a_plane_to_draw_on():
    s = [F("k", "csys", dx=10, dy=20, dz=30, rx=90)]
    r = built(s + [sketch("s1", {"plane": "k"}, rect(0, 0, 4, 5)), F("e1", "extrude", sketch="s1", h=6)])
    assert r["refs"]["k"]["k"] == "csys"
    near(r["frames"]["k"]["n"], [0, -1, 0])
    near(r["bodies"][0]["bbox"], [10, 14, 30, 14, 20, 35])


def test_a_coordinate_system_from_edges():
    r = built(block() + [F("k", "csys", at={"std": "XY", "d": 5}, x={"axis": "Y"}, y={"axis": "X"}, fy=1), F("q", "csys", x={"axis": "X"}, y={"axis": "X"})], ["q"])
    near(r["frames"]["k"]["x"], [0, 1, 0])
    near(r["frames"]["k"]["n"], [0, 0, 1])
    near(r["frames"]["k"]["o"], [0, 0, 5])


# ---------- mass and box ----------

def test_centre_of_mass_follows_the_model_and_the_densities():
    two = block() + [sketch("s2", {"std": "XY"}, rect(180, 0, 260, 50)), F("e2", "extrude", sketch="s2", h=20, op="new")]
    near(refs(block() + [F("m", "com")] + two[2:])["m"]["p"], [130, 25, 10], 1e-3)  # it stands before the second body
    near(refs(two + [F("m", "com", rho={"e1": 3, "e2": 1})])["m"]["p"], [85, 25, 10], 1e-3)
    refs([F("m", "com")], ["m"])


def test_bounding_boxes():
    turn = F("k", "csys", rz=30)
    B = [turn, sketch("s1", {"plane": "k"}, rect(0, 0, 80, 50)), F("e1", "extrude", sketch="s1", h=20)]
    q = refs(B + [F("a", "bbox"), F("b", "bbox", kind="best"), F("c", "bbox", kind="plane", base={"plane": "k"})])
    near(sorted(q["b"]["size"]), [20, 50, 80], 1e-3)
    near(q["c"]["size"], [80, 50, 20], 1e-3)
    assert q["a"]["size"][0] == pytest.approx(80 * math.cos(math.radians(30)) + 25, abs=1e-3)
    assert len(q["a"]["at"]) == 8


def test_mate_references_must_be_there():
    q = refs(block() + [F("a", "materef", a=TOP), F("b", "materef"), F("c", "materef", a=TOP, b={"f": "nope"})], ["b", "c"])
    assert q["a"]["k"] == "materef"


# ---------- curves ----------

def length(p):
    return sum(math.dist(a, b) for a, b in zip(p, p[1:]))


def test_a_curve_pressed_onto_a_round_face():
    S = [sketch("s1", {"std": "XY"}, [circle(0, 0, 20, "c")]), F("e1", "extrude", sketch="s1", h=50), sketch("s2", {"std": "XZ"}, [line("l", -10, 10, 10, 40)])]
    wall = round_wall(S[:2])
    for flip, sign in ((0, None), (1, None)):
        r = built(S + [F("p", "projcurve", sketch="s2", refs=[wall], flip=flip)])["paths"]["p"]
        pts = r["pts"] if isinstance(r, dict) else r
        assert all(math.hypot(q[0], q[1]) == pytest.approx(20, abs=1e-3) for q in pts)
        assert length(pts) == pytest.approx(math.hypot(2 * 20 * math.asin(0.5), 30), rel=0.01)
        assert sign is None


def test_two_sketches_make_a_curve_and_it_carries_a_pipe():
    S = [sketch("a", {"std": "XY"}, [line("l", 0, 0, 30, 30)]), sketch("b", {"std": "XZ"}, [line("m", 0, 0, 30, 40)])]
    r = built(S + [F("p", "projcurve", kind="sketch", sketch="a", other="b"), F("t", "sweep", path="p", round=1, d=4)])
    assert len(r["bodies"]) == 1
    assert r["bodies"][0]["volume"] == pytest.approx(4 * PI * math.sqrt(900 + 900 + 1600), rel=1e-3)


def test_joined_edges_and_points():
    e2 = {"e": ["e1/end", "e1/s/l1"]}
    r = built(block() + [
        F("c", "compcurve", refs=[EDGE, e2]), F("x", "compcurve", refs=[EDGE, {"e": ["e1/start", "e1/s/l1"]}]),
        F("p1", "point", kind="xyz"), F("p2", "point", kind="xyz", x=10, y=5), F("p3", "point", kind="xyz", x=20, z=9),
        F("q", "refcurve", pts=[{"pt": "p1"}, {"pt": "p2"}, {"pt": "p3"}]), F("w", "refcurve", pts=[{"pt": "p1"}]),
    ], ["x", "w"])
    P = {k: (v["pts"] if isinstance(v, dict) else v) for k, v in r["paths"].items()}
    assert length(P["c"]) == pytest.approx(130)
    assert min(math.dist(q, (10, 5, 0)) for q in P["q"]) < 0.2 and math.dist(P["q"][-1], (20, 0, 9)) < 1e-3


def test_a_flat_spiral():
    r = built([F("s", "helix", kind="flat", base={"std": "XY"}, r=10, pitch=5, turns=3), F("b", "helix", kind="flat", base={"std": "XY"}, r=10, pitch=-5, turns=3)], ["b"])
    P = r["paths"]["s"]
    P = P["pts"] if isinstance(P, dict) else P
    near([math.hypot(*P[0][:2]), math.hypot(*P[-1][:2])], [10, 25], 1e-3)
    assert length(P) == pytest.approx(2 * PI * 17.5 * 3, rel=0.01)


# ---------- holes and studs ----------

def test_a_hole_stepped_from_both_sides():
    full = vol(block())
    v = lambda **p: full - vol(block() + [F("h", "advhole", face=TOP, u=40, v=25, **p)])  # noqa: E731
    bore = {"k": "cbore", "d": 18, "h": 5}
    assert v(near=[bore, {"k": "straight", "d": 10, "h": 0}]) == pytest.approx(PI * (81 * 5 + 25 * 15), rel=1e-6)
    assert v(near=[bore, {"d": 10}], far=[{"k": "cbore", "d": 14, "h": 4}]) == pytest.approx(PI * (81 * 5 + 25 * 11 + 49 * 4), rel=1e-6)
    sink = {"k": "csink", "d": 20, "a": 90}
    cone = PI / 3 * 5 * (100 + 50 + 25)
    assert v(near=[bore, {"d": 10}], far=[sink, {"d": 10}]) == pytest.approx(PI * (81 * 5 + 25 * 10) + cone, rel=1e-6)
    assert v(near=[{"k": "tap", "d": 10, "h": 12}], tip=0) == pytest.approx(PI * 4.25 ** 2 * 12, rel=1e-6)
    assert v(near=[{"k": "taper", "d": 12, "d2": 8, "h": 9}], tip=0) == pytest.approx(PI / 3 * 9 * (36 + 24 + 16), rel=1e-6)


def test_stepped_holes_that_cannot_be():
    for near_, far in ([], []), ([{"k": "csink", "d": 20}], []), ([{"k": "cbore", "d": 18, "h": 15}, {"d": 10}], [{"k": "cbore", "d": 14, "h": 9}]):
        one(block() + [F("h", "advhole", face=TOP, u=40, v=25, near=near_, far=far)], ["h"])


def test_studs():
    base = vol(block())
    s = {"face": TOP, "u": 40, "v": 25, "d": 10, "h": 30, "c": 0}
    assert vol(block() + [F("t", "stud", **s)]) - base == pytest.approx(PI * 25 * 30, rel=1e-6)
    b = one(block() + [F("t", "stud", **{**s, "c": 1}, tl=18, relief=1)])
    assert b["bbox"][5] == pytest.approx(50, abs=1e-3) and b["volume"] < base + PI * 25 * 30
    real = one(block() + [F("t", "stud", **{**s, "c": 1}, tl=18, real=1)])
    assert base + PI * 25 * 30 * 0.7 < real["volume"] < base + PI * 25 * 30 * 0.95
    one(block() + [F("t", "stud", **s, tl=40)], ["t"])


# ---------- regions ----------

def test_crossing_bodies_fall_into_regions():
    two = block() + [sketch("s2", {"std": "XY"}, rect(60, 10, 140, 30)), F("e2", "extrude", sketch="s2", h=30, op="new")]
    r = built(two + [F("i", "intersect", bodies=["e1", "e2"])])
    v = sorted(b["volume"] for b in r["bodies"])
    near(v, [20 * 20 * 20, 80 * 20 * 30 - 8000, 80000 - 8000], 1e-2)
    at = {round(q["v"]): q["p"] for q in r["refs"]["i"]["at"]}
    r = built(two + [F("i", "intersect", bodies=["e1", "e2"], drop=[at[8000]], merge=1)])
    assert sum(b["volume"] for b in r["bodies"]) == pytest.approx(112000)
    r = built(block() + [F("i", "intersect", bodies=["e1"], planes=[{"std": "YZ", "d": 30}])])
    near(sorted(b["volume"] for b in r["bodies"]), [30000, 50000], 1e-2)
    built(block() + [F("i", "intersect", bodies=["e1"])], ["i"])


# ---------- boundary ----------

def test_a_boundary_leaves_its_sections_square():
    S = [sketch("a", {"std": "XY"}, [circle(0, 0, 10, "c")]), sketch("b", {"std": "XY", "d": 40}, [circle(30, 0, 10, "c")])]
    free = one(S + [F("l", "boundary", sketches=["a", "b"])])
    held = one(S + [F("l", "boundary", sketches=["a", "b"], start="normal", end="normal", s0=1, s1=1)])
    assert free["volume"] == pytest.approx(PI * 100 * 40, rel=2e-3) and held["volume"] == pytest.approx(PI * 100 * 40, rel=5e-3)
    cut = vol(block() + S + [F("l", "boundary", sketches=["a", "b"], op="cut")])
    assert cut < vol(block())


# ---------- copies from tables ----------

def test_copies_at_places_in_a_table():
    B = block() + [sketch("s2", {"std": "XY", "d": 20}, [circle(10, 10, 3, "c")]), F("p", "extrude", sketch="s2", h=5)]
    v = vol(B + [F("t", "tablepat", feats=["p"], base={"std": "XY"}, pts=[[30, 10], [50, "30"], [10, 10]])])
    assert v == pytest.approx(80000 + 3 * PI * 9 * 5, rel=1e-6)
    one(B + [F("t", "tablepat", feats=["p"], base={"std": "XY"}, pts=[])], ["t"])


def test_copies_of_different_sizes():
    s, e = sketch("s2", {"std": "XY", "d": 20}, [circle(10, 10, 3, "c")]), F("p", "extrude", sketch="s2", h=5)
    inst = [[sketch("s2", {"std": "XY", "d": 20}, [circle(10 + 15 * i, 10, 3 + i, "c")]), F("p", "extrude", sketch="s2", h=5 + i)] for i in (1, 2)]
    B = block() + [s, e]
    assert vol(B + [F("w", "varpat", feats=["p"], inst=inst)]) == pytest.approx(80000 + PI * (9 * 5 + 16 * 6 + 25 * 7), rel=1e-6)
    assert "2. satır" in cad_engine.build(B + [F("w", "varpat", feats=["p"], inst=[inst[0], [s, F("p", "extrude", sketch="s2", h=-1)]])])["errors"][0]["message"]


def test_a_projected_curve_lies_where_the_face_was_clicked():
    S = [F("c", "cylinder", r=20, h=40), sketch("s", {"std": "XZ"}, [line("l", -10, 10, 10, 30)])]
    wall = round_wall(S)
    for y in (-20, 20):
        pts = built(S + [F("p", "projcurve", sketch="s", refs=[wall], near=[0, y, 20])])["paths"]["p"]
        assert all(q[1] * y > 0 for q in pts)


def test_holes_of_older_files_are_copied_with_other_sizes_too():
    old = dict(x=10, y=10, z=20, nx=0, ny=0, nz=1, depth=0, target="b")
    B = [F("b", "box", l=100, w=40, h=20), F("h", "hole", d=6, **old)]
    r = B + [F("w", "varpat", feats=["h"], inst=[[F("h", "hole", d=10, **{**old, "x": 40})]])]
    assert vol(r) == pytest.approx(80000 - PI * (9 + 25) * 20, rel=1e-6)
