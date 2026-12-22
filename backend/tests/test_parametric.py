"""Sketch based features on parts whose volume can be worked out by hand, and references that survive a change of size."""
import math
import os
import sys

import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import cad_engine  # noqa: E402

PI = math.pi


def rect(x0, y0, x1, y1, p="l"):
    P = [(x0, y0), (x1, y0), (x1, y1), (x0, y1)]
    return [{"id": f"{p}{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % 4]} for i in range(4)]


def circle(x, y, r, i="c"):
    return {"id": i, "t": "circle", "c": [x, y], "r": r}


def F(fid, kind_, /, **p):
    return {"id": fid, "type": kind_, "params": p}


def sketch(fid, plane, *curves, **p):
    return F(fid, "sketch", plane=plane, curves=[c for q in curves for c in (q if isinstance(q, list) else [q])], **p)


def block(w=80, d=50, h=20):
    return [sketch("s1", {"std": "XY"}, rect(0, 0, w, d)), F("e1", "extrude", sketch="s1", h=h, op="new")]


def one(feats, errors=()):
    r = cad_engine.build(feats)
    assert [e["id"] for e in r["errors"]] == list(errors), r["errors"]
    assert len(r["bodies"]) == 1 and r["bodies"][0]["solid"]
    return r["bodies"][0]


def vol(feats):
    return one(feats)["volume"]


HOLE = F("h", "hole", face={"f": "e1/end"}, u=15, v=10, d=6)


def test_extrude_ends():
    s = block()[0]
    assert vol(block()) == pytest.approx(80000)
    assert vol([s, F("e", "extrude", sketch="s1", h=10, h2=5)]) == pytest.approx(60000)
    b = one([s, F("e", "extrude", sketch="s1", h=10, end="sym")])
    assert (b["bbox"][2], b["bbox"][5]) == pytest.approx((-5, 5))
    b = one([s, F("e", "extrude", sketch="s1", h=10, flip=1)])
    assert (b["bbox"][2], b["bbox"][5]) == pytest.approx((-10, 0))
    a = 2 * 20 * math.tan(math.radians(5))
    top = (80 - a) * (50 - a)
    assert vol([s, F("e", "extrude", sketch="s1", h=20, taper=5)]) == pytest.approx(20 / 6 * (4000 + top + 4 * (80 - a / 2) * (50 - a / 2)), rel=1e-6)


def test_extrude_up_to_a_face():
    f = block() + [sketch("s", {"std": "XY", "d": 60}, circle(20, 20, 5)), F("e", "extrude", sketch="s", end="face", upto={"f": "e1/end"})]
    assert vol(f) == pytest.approx(80000 + PI * 25 * 40, rel=1e-6)


def test_holes_and_islands_in_a_sketch():
    s = sketch("s", {"std": "XY"}, rect(0, 0, 100, 100), circle(50, 50, 30), circle(50, 50, 10, "i"))
    r = cad_engine.build([s, F("e", "extrude", sketch="s", h=1)])
    assert r["bodies"][0]["volume"] == pytest.approx(10000 - PI * 900 + PI * 100, rel=1e-6)


def test_fillet_and_chamfer_follow_their_edges():
    """The goal of the stage: another width, height and hole, and everything built on them comes along."""
    def part(w, h, r):
        return block(w, 50, h) + [
            sketch("s2", {"f": "e1/end"}, circle(w / 2, 25, r)), F("e2", "extrude", sketch="s2", op="cut", end="all"),
            F("f1", "fillet", r=5, refs=[{"e": ["e1/s/l0", "e1/s/l1"], "i": 0, "n": 1, "p": [80, 0, 10]}]),
            F("c1", "chamfer", d=1, refs=[{"e": ["e1/end", "e2/s/c"], "i": 0, "n": 1, "p": [48, 25, 20]}])]
    for w, h, r in ((80, 20, 8), (123, 35, 11), (30, 4, 6)):
        cone = PI * ((r + 1) ** 3 - r ** 3) / 3 - PI * r * r
        assert vol(part(w, h, r)) == pytest.approx(w * 50 * h - PI * r * r * h - (25 - PI * 25 / 4) * h - cone, rel=1e-5)


def test_names_survive_an_earlier_feature():
    fillet = F("f", "fillet", r=2, refs=[{"e": ["e1/end", "e1/s/l2"], "i": 0, "n": 1}])
    plain = vol(block() + [fillet])
    slot = [sketch("s2", {"f": "e1/s/l0"}, rect(10, 5, 20, 15, "q")), F("e2", "extrude", sketch="s2", op="cut", h=4)]
    assert vol(block() + slot + [fillet]) == pytest.approx(plain - 400)


def test_an_edge_cut_in_two_is_told_apart():
    slot = [sketch("s2", {"f": "e1/s/l0"}, rect(30, 5, 50, 30, "q")), F("e2", "extrude", sketch="s2", op="cut", end="all")]
    b = one(block() + slot)
    left, right = sorted((g for g in b["edgeGroups"] if set(g["e"]) == {"e1/end", "e1/s/l0"}), key=lambda g: g["p"][0])
    assert (left["n"], left["i"], right["i"]) == (2, 0, 1)
    wide = block(100) + slot + [F("f", "fillet", r=1, refs=[{k: right[k] for k in ("e", "i", "n", "p")}])]
    r = [f for f in one(wide)["faces"] if f["f"].startswith("f/b/")]
    assert len(r) == 1 and r[0]["p"][0] > 50


def test_features_that_can_not_be_built_are_reported_and_left_out():
    f = block() + [F("f", "fillet", r=50, refs=[{"f": "e1/end"}]), F("g", "fillet", r=1, refs=[{"e": ["x/end", "y/end"]}]), HOLE]
    assert one(f, ["f", "g"])["volume"] == pytest.approx(80000 - PI * 9 * 20)
    r = cad_engine.build(block() + [sketch("s", {"std": "XY"}, circle(0, 0, 5), circle(5, 0, 5, "d")), F("e", "extrude", sketch="s")])
    assert "TRIM" in r["errors"][0]["message"]
    r = cad_engine.build([sketch("s", {"std": "XY"}, rect(0, 0, 9, 9)[:3]), F("e", "extrude", sketch="s")])
    assert "kapalı" in r["errors"][0]["message"]


def test_one_lost_edge_does_not_stop_the_fillet():
    r = cad_engine.build(block() + [F("f", "fillet", r=2, refs=[{"e": ["e1/s/l0", "e1/s/l1"]}, {"e": ["gone/end", "e1/end"]}])])
    assert r["errors"][0]["warn"] and r["bodies"][0]["volume"] == pytest.approx(80000 - (4 - PI) * 20, rel=1e-6)


def test_hole_kinds():
    base = block()
    assert vol(base + [HOLE]) == pytest.approx(80000 - PI * 9 * 20)
    assert vol(base + [F("h", "hole", face={"f": "e1/end"}, u=15, v=10, d=6, depth=10, tip=118)]) == pytest.approx(80000 - PI * 9 * (10 + 3 / math.tan(math.radians(59)) / 3), rel=1e-6)
    assert vol(base + [F("h", "hole", face={"f": "e1/end"}, u=15, v=10, d=6, kind="cbore", cd=11, ch=6)]) == pytest.approx(80000 - PI * (9 * 14 + 5.5 ** 2 * 6), rel=1e-6)
    assert vol(base + [F("h", "hole", face={"f": "e1/end"}, u=15, v=10, d=6, kind="csink", cd=12, ca=90)]) == pytest.approx(80000 - PI * (9 * 17 + (36 + 9 + 18) * 3 / 3), rel=1e-6)
    pts = sketch("p", {"f": "e1/end"}, points=[{"id": "a", "p": [10, 10]}, {"id": "b", "p": [70, 40]}])
    assert vol(base + [pts, F("h", "hole", sketch="p", d=6)]) == pytest.approx(80000 - 2 * PI * 9 * 20)


def test_patterns_and_mirror():
    base, bore = block(), PI * 9 * 20
    lin = F("L", "linear", feats=["h"], dir={"axis": "X"}, count=3, step=25, dir2={"e": ["e1/end", "e1/s/l1"]}, count2=2, step2=30)
    assert vol(base + [HOLE, lin]) == pytest.approx(80000 - 6 * bore)
    centre = [sketch("c", {"f": "e1/end"}, circle(40, 25, 4)), F("m", "extrude", sketch="c", op="cut", end="all")]
    ring = F("C", "circular", feats=["h"], axis={"f": "m/s/c"}, count=2)
    assert vol(base + centre + [HOLE, ring]) == pytest.approx(80000 - PI * 16 * 20 - 2 * bore)
    mid = F("pl", "plane", kind="mid", base={"f": "e1/s/l1"}, other={"f": "e1/s/l3"})
    b = one(base + [HOLE, mid, F("M", "mirror", feats=["h"], about={"plane": "pl"})])
    assert sorted(round(f["p"][0], 3) for f in b["faces"] if f["t"] == "cylinder") == [15, 65]
    assert vol(base + [F("M", "mirror", target="e1", about={"f": "e1/s/l1"})]) == pytest.approx(160000)


def test_shell_and_draft():
    assert vol(block() + [F("s", "shell", t=2, refs=[{"f": "e1/end"}])]) == pytest.approx(80000 - 76 * 46 * 18)
    b = one(block() + [F("d", "draft", angle=5, neutral={"f": "e1/start"}, refs=[{"f": "e1/s/l0"}])])
    assert abs(b["volume"] - 80000) == pytest.approx(80 * 20 * 20 * math.tan(math.radians(5)) / 2, rel=1e-6)


def test_shell_beside_fillets():
    """Shapes on which the kernel fails or silently does nothing at its first try."""
    q = 1 - PI / 4
    lid = F("k", "shell", refs=[{"f": "e1/end"}], t=2)
    upright = [{"e": [f"e1/s/l{i}", f"e1/s/l{(i + 1) % 4}"]} for i in range(4)]
    front = F("f", "fillet", refs=[{"e": ["e1/end", "e1/s/l0"]}], r=3)
    assert vol([*block(), front, lid]) == pytest.approx(80000 - q * 9 * 80 - (76 * 46 * 16 - q * 76) - 76 * 45 * 2, rel=1e-6)
    assert vol([*block(), front, F("c", "chamfer", refs=[upright[3]], d=2), lid]) < 20000
    assert vol([*block(), F("f", "fillet", refs=upright, r=1), lid]) == pytest.approx(80000 - 4 * q * 20 - 76 * 46 * 18, rel=1e-6)
    assert vol([*block(), F("c", "chamfer", refs=upright, d=1), lid]) == pytest.approx(80000 - 40 - 76 * 46 * 18, rel=1e-6)
    b = one([*block(), F("f", "fillet", refs=upright, r=2), lid], ["k"])  # as thick as the fillet: 0.001 thinner, and told so
    assert b["volume"] == pytest.approx(80000 - 16 * q * 20 - 76 * 46 * 18, rel=1e-3)
    inner = [f["f"] for f in b["faces"] if f["f"].startswith("k/i/")]
    assert {"k/i/e1/start", "k/i/e1/s/l0"} <= set(inner)
    assert vol([*block(), front, F("k", "shell", refs=[{"f": "e1/end"}], t=2, out=1)]) > 15000


def test_size_of_a_part_is_exact():
    b = one(block() + [HOLE])
    assert b["bbox"] == pytest.approx([0, 0, 0, 80, 50, 20], abs=1e-5)


def test_revolve_about_the_centre_line_of_the_sketch():
    s = sketch("s", {"std": "XZ"}, rect(10, 0, 20, 30), axes=[{"id": "a", "p1": [0, 0], "p2": [0, 10]}])
    assert vol([s, F("r", "revolve", sketch="s")]) == pytest.approx(PI * 300 * 30)
    assert vol([s, F("r", "revolve", sketch="s", angle=90, sym=1)]) == pytest.approx(PI * 75 * 30)
    over = sketch("s", {"std": "XZ"}, rect(-5, 0, 20, 30), axes=[{"id": "a", "p1": [0, 0], "p2": [0, 10]}])
    assert "eksenin" in cad_engine.build([over, F("r", "revolve", sketch="s")])["errors"][0]["message"]


def test_sweep_and_loft():
    path = [{"id": "a", "t": "line", "p1": [0, 0], "p2": [0, 40]}, {"id": "b", "t": "arc", "c": [20, 40], "r": 20, "a0": PI / 2, "a1": PI},
            {"id": "e", "t": "line", "p1": [20, 60], "p2": [50, 60]}]
    f = [sketch("s", {"std": "XY"}, circle(0, 0, 5), circle(0, 0, 3, "d")), sketch("p", {"std": "XZ"}, path), F("w", "sweep", sketch="s", path="p")]
    assert vol(f) == pytest.approx(PI * 16 * (70 + 10 * PI), rel=1e-6)
    f = [sketch("a", {"std": "XY"}, rect(-20, -20, 20, 20)), sketch("b", {"std": "XY", "d": 30}, rect(-10, -10, 10, 10)), F("l", "loft", sketches=["a", "b"], ruled=1)]
    assert vol(f) == pytest.approx(30 / 3 * (1600 + 400 + 800), rel=1e-6)


def test_spline_side_is_one_face():
    n = {"id": "n", "t": "nurbs", "deg": 3, "cv": [[0, 0], [10, 20], [30, 20], [40, 0]], "kn": [0, 0, 0, 0, 1, 1, 1, 1]}
    b = one([sketch("s", {"std": "XY"}, n, {"id": "l", "t": "line", "p1": [40, 0], "p2": [0, 0]}), F("e", "extrude", sketch="s", h=10)])
    assert sorted(f["f"] for f in b["faces"]) == ["e/end", "e/s/l", "e/s/n", "e/start"]


def test_model_edges_in_a_sketch_follow_the_model():
    ref = {"e": ["e1/end", "e1/s/l0"], "i": 0, "n": 1, "p": [40, 0, 20]}
    f = lambda w: block(w) + [sketch("s", {"f": "e1/end"}, ext=[{"id": "x", "ref": ref}])]  # noqa: E731
    assert cad_engine.build(f(80))["ext"]["s"]["x"] == {"t": "line", "p1": [0, 0], "p2": [80, 0]}
    assert cad_engine.build(f(95))["ext"]["s"]["x"]["p2"] == [95, 0]
    assert sorted(c["t"] for c in cad_engine.project(block() + [HOLE], {"f": "e1/end"}, [{"f": "e1/end"}])) == ["circle"] + ["line"] * 4


def test_only_what_changed_is_built_again(monkeypatch):
    done, make = [], cad_engine.make_feature
    monkeypatch.setattr(cad_engine, "make_feature", lambda f, *a: (done.append(f["id"]), make(f, *a))[1])
    f = block(77.7) + [HOLE, F("f", "fillet", r=2, refs=[{"e": ["e1/s/l0", "e1/s/l1"]}])]
    vol(f)
    assert done == ["s1", "e1", "h", "f"]
    done.clear()
    f[3]["params"]["r"] = 3
    vol(f)
    assert done == ["f"]


def test_merged_bodies_and_exports():
    two = block() + [sketch("s", {"std": "XY", "d": 100}, circle(20, 20, 5)), F("e", "extrude", sketch="s", h=10)]
    assert len(cad_engine.build(two)["bodies"]) == 2
    join = two + [sketch("t", {"f": "e1/end"}, circle(20, 20, 3)), F("j", "extrude", sketch="t", h=85)]
    r = cad_engine.build(join)
    assert len(r["bodies"]) == 1 and r["owners"] == {"e1": "e1", "e": "e1", "j": "e1"}
    assert cad_engine.export(join, "step")[0].startswith(b"ISO-10303-21")
