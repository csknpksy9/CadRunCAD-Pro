"""Work on the faces of a finished part, areas of a sketch, thin walls, ribs, helices, splitting and patterns along a path."""
import math

import cad_engine
import cadquery as cq
import pytest
from test_parametric import PI, F, block, circle, one, rect, sketch, vol

HOLE = F("h", "hole", face={"f": "e1/end"}, u=20, v=25, d=10)
TOP, ROUND = {"f": "e1/end"}, {"f": "h/s/0.1"}


def wall_of_hole(feats):
    return next({"f": f["f"]} for f in one(feats)["faces"] if f["t"] == "cylinder")


def test_a_face_is_pushed_and_pulled():
    assert vol(block() + [HOLE, F("m", "moveface", refs=[TOP], d=5)]) == pytest.approx((4000 - PI * 25) * 25, rel=1e-6)
    assert vol(block() + [HOLE, F("m", "moveface", refs=[TOP], d=5, flip=1)]) == pytest.approx((4000 - PI * 25) * 15, rel=1e-6)
    w = wall_of_hole(block() + [HOLE])
    assert vol(block() + [HOLE, F("m", "moveface", refs=[w], d=1)]) == pytest.approx((4000 - PI * 16) * 20, rel=1e-6)  # the wall comes into the hole
    # the moved face is still the same face to what comes after
    b = one(block() + [F("m", "moveface", refs=[TOP], d=5), F("f", "fillet", refs=[{"e": ["e1/end", "e1/s/l0"]}], r=2)])
    assert b["bbox"][5] == pytest.approx(25) and b["volume"] == pytest.approx(100000 - (1 - PI / 4) * 4 * 80, rel=1e-6)


def test_moving_a_face_of_a_leaning_body_keeps_the_lean():
    s = [sketch("s1", {"std": "XY"}, rect(0, 0, 80, 50)), F("e1", "extrude", sketch="s1", h=20, taper=10)]
    b = one(s + [F("m", "moveface", refs=[TOP], d=5)])
    assert b["volume"] == pytest.approx(vol([s[0], F("e1", "extrude", sketch="s1", h=25, taper=10)]), rel=1e-5)


def test_holes_and_fillets_are_removed_by_their_faces():
    assert vol(block() + [HOLE, F("x", "delface", refs=[wall_of_hole(block() + [HOLE])])]) == pytest.approx(80000)
    f = block() + [F("f", "fillet", refs=[{"e": ["e1/end", "e1/s/l0"]}], r=3)]
    r = next({"f": q["f"]} for q in one(f)["faces"] if q["t"] == "cylinder")
    assert vol(f + [F("x", "delface", refs=[r])]) == pytest.approx(80000)
    one(block() + [F("x", "delface", refs=[TOP])], ["x"])


def test_areas_between_crossing_curves():
    s = sketch("s", {"std": "XY"}, circle(0, 0, 10, "a"), circle(12, 0, 10, "b"))
    got = cad_engine.areas([s], "s")
    assert len(got) == 3
    lens = 2 * 100 * math.acos(0.6) - 6 * math.sqrt(400 - 144)
    size = {round(vol([s, F("e", "extrude", sketch="s", h=1, areas=[g["p"]])]), 2) for g in got}
    assert size == {round(lens, 2), round(PI * 100 - lens, 2)}
    assert vol([s, F("e", "extrude", sketch="s", h=1, areas=[g["p"] for g in got])]) == pytest.approx(200 * PI - lens, rel=1e-6)
    names = {f["f"] for f in one([s, F("e", "extrude", sketch="s", h=1, areas=[g["p"] for g in got])])["faces"]}
    assert names == {"e/start", "e/end", "e/s/a", "e/s/b"}
    assert vol([s, F("e", "extrude", sketch="s", h=1)]) == pytest.approx(200 * PI - lens, rel=1e-6)  # none chosen: all of them
    one([*block(), s, F("e", "extrude", sketch="s", h=1, areas=[[500, 500]])], ["e"])


def test_outline_of_an_area_runs_round_it():
    got = cad_engine.areas([sketch("s", {"std": "XY"}, rect(0, 0, 40, 30), circle(20, 15, 5))], "s")
    assert sorted(len(g["holes"]) for g in got) == [0, 1]
    P = next(g for g in got if g["holes"])["outer"]
    assert abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(P, P[1:] + P[:1]))) / 2 == pytest.approx(1200)


def test_thin_walls():
    L = [{"id": "a", "t": "line", "p1": [0, 0], "p2": [50, 0]}, {"id": "b", "t": "line", "p1": [50, 0], "p2": [50, 30]}]
    s = sketch("s", {"std": "XY"}, L)
    assert vol([s, F("e", "extrude", sketch="s", h=20, thin=2)]) == pytest.approx(80 * 2 * 20, rel=1e-6)
    assert sorted(vol([s, F("e", "extrude", sketch="s", h=20, thin=2, side=k)]) for k in ("in", "out")) == pytest.approx([78 * 40, 82 * 40])
    box = one([sketch("s", {"std": "XY"}, rect(0, 0, 50, 30)), F("e", "extrude", sketch="s", h=20, thin=2)])
    assert box["volume"] == pytest.approx((52 * 32 - 48 * 28) * 20, rel=1e-6)
    assert sum(f["f"] == "e/end" for f in box["faces"]) == 1


def test_an_extrusion_that_starts_away_from_its_sketch():
    b = one([block()[0], F("e", "extrude", sketch="s1", h=10, **{"from": 7})])
    assert (b["bbox"][2], b["bbox"][5]) == pytest.approx((7, 17))


def corner():
    P = [(0, 0), (60, 0), (60, 10), (10, 10), (10, 60), (0, 60)]
    L = [{"id": f"l{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % 6]} for i in range(6)]
    return [sketch("s1", {"std": "XZ"}, L), F("e1", "extrude", sketch="s1", h=40, end="sym")]


def test_rib():
    s = sketch("r", {"std": "XZ"}, {"id": "l", "t": "line", "p1": [15, 45], "p2": [45, 15]})
    ok = [vol(corner() + [s, F("q", "rib", sketch="r", t=6, flip=k)]) for k in (0, 1) if not cad_engine.build(corner() + [s, F("q", "rib", sketch="r", t=6, flip=k)])["errors"]]
    assert ok == [pytest.approx(1100 * 40 + 6 * 40 * 40 / 2, rel=1e-6)]


def test_variable_fillet():
    f = lambda **p: vol(block() + [F("f", "fillet", refs=[{"e": ["e1/end", "e1/s/l0"]}], r=2, **p)])  # noqa: E731
    assert f(kind="var", r2=2) == pytest.approx(f(), rel=1e-6)
    a, b = f(kind="var", r2=5), f(kind="var", r2=5, turn=1)
    assert a == pytest.approx(b, rel=1e-6) and f() > a > vol(block() + [F("f", "fillet", refs=[{"e": ["e1/end", "e1/s/l0"]}], r=5)])


def test_rod_pipe_and_spring():
    path = sketch("p", {"std": "XZ"}, {"id": "a", "t": "line", "p1": [0, 0], "p2": [0, 40]}, {"id": "b", "t": "line", "p1": [0, 40], "p2": [30, 40]})
    assert vol([path, F("e", "sweep", path="p", round=1, d=10)]) == pytest.approx(PI * 25 * 70, rel=1e-6)
    assert vol([path, F("e", "sweep", path="p", round=1, d=10, wall=1)]) == pytest.approx(PI * 9 * 70, rel=1e-6)
    r = cad_engine.build([F("x", "helix", base={"std": "XY"}, r=15, pitch=5, turns=6), F("e", "sweep", path="x", round=1, d=3)])
    assert not r["errors"] and len(r["paths"]["x"]) > 100
    assert r["bodies"][0]["volume"] == pytest.approx(PI * 2.25 * 6 * math.hypot(2 * PI * 15, 5), rel=1e-4)
    assert r["bodies"][0]["bbox"][5] == pytest.approx(31.5, abs=0.05)


def test_split_and_scale():
    r = cad_engine.build(block() + [F("c", "split", target="e1", about={"std": "XY", "d": 5})])
    assert sorted(b["volume"] for b in r["bodies"]) == [pytest.approx(20000), pytest.approx(60000)] and not r["errors"]
    assert vol(block() + [F("c", "split", target="e1", about={"std": "XY", "d": 5}, keep="back")]) == pytest.approx(20000)
    one(block() + [F("c", "split", target="e1", about={"std": "XY", "d": 50})], ["c"])
    b = one(block() + [F("c", "scale", target="e1", k=2), F("f", "fillet", refs=[{"e": ["e1/end", "e1/s/l0"]}], r=2)])
    assert b["bbox"] == pytest.approx([-40, -25, -10, 120, 75, 30], abs=1e-5)


def test_patterns_along_a_path_and_at_points():
    path = sketch("p", {"std": "XY"}, {"id": "a", "t": "line", "p1": [20, 25], "p2": [68, 25]})
    assert vol(block() + [HOLE, path, F("q", "curvepat", feats=["h"], path="p", count=4)]) == pytest.approx(80000 - 4 * PI * 500, rel=1e-6)
    back = sketch("p", {"std": "XY"}, {"id": "a", "t": "line", "p1": [68, 25], "p2": [20, 25]})  # drawn the other way round
    assert vol(block() + [HOLE, back, F("q", "curvepat", feats=["h"], path="p", count=4)]) == pytest.approx(80000 - 4 * PI * 500, rel=1e-6)
    assert vol(block() + [HOLE, back, F("q", "curvepat", feats=["h"], path="p", count=3, even=0, step=20)]) == pytest.approx(80000 - 3 * PI * 500, rel=1e-6)
    one(block() + [HOLE, path, F("q", "curvepat", feats=["h"], path="p", count=4, even=0, step=20)], ["q"])
    # an edge of the part: the copies start beside the hole and keep its distance from the end
    edge = F("q", "curvepat", feats=["h"], refs=[{"e": ["e1/end", "e1/s/l0"]}], count=4)
    b = one(block() + [HOLE, edge])
    assert b["volume"] == pytest.approx(80000 - 4 * PI * 500, rel=1e-6)
    assert sorted(round(f["ax"]["o"][0], 3) for f in b["faces"] if f["t"] == "cylinder") == pytest.approx([20, 33.333, 46.667, 60])
    pts = F("p", "sketch", plane=TOP, curves=[], points=[{"id": str(i), "p": q} for i, q in enumerate([(20, 25), (40, 10), (70, 40)])])
    assert vol(block() + [HOLE, pts, F("q", "pointpat", feats=["h"], sketch="p")]) == pytest.approx(80000 - 3 * PI * 500, rel=1e-6)


def test_features_work_on_an_imported_part(tmp_path):
    path = tmp_path / "a.brep"
    cq.Workplane().box(40, 30, 10).faces(">Z").workplane().hole(8).val().exportBrep(str(path))
    part = F("i", "imported", brep=cad_engine.import_cad(path.read_bytes(), "brep"))
    faces = one([part])["faces"]
    top = next({"f": f["f"]} for f in faces if f["t"] == "plane" and f["fr"]["n"] == [0, 0, 1])
    rnd = next({"f": f["f"]} for f in faces if f["t"] == "cylinder")
    assert vol([part, F("x", "delface", refs=[rnd]), F("m", "moveface", refs=[top], d=5)]) == pytest.approx(40 * 30 * 15, rel=1e-6)
