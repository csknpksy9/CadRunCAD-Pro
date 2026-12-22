"""What the model is like: values that can be worked out by hand."""
import math

import pytest

import cad_engine

BOX = {"id": "b", "type": "box", "params": {"l": 40, "w": 30, "h": 20}}
CYL = {"id": "c", "type": "cylinder", "params": {"r": 10, "h": 50}}


def look(feats, kind, **p):
    return cad_engine.evaluated(feats, kind, p)


def test_thickness_of_a_box_and_a_shell():
    r = look([BOX], "thickness")
    assert r["low"]["v"] == pytest.approx(20, abs=1e-6)
    assert max(r["bodies"][0]["values"]) == pytest.approx(40, abs=1e-6)
    top = {"f": next(f["f"] for f in cad_engine.build([BOX])["bodies"][0]["faces"] if f["p"][2] == 20)}
    r = look([BOX, {"id": "s", "type": "shell", "params": {"refs": [top], "t": 2}}], "thickness")
    assert r["low"]["v"] == pytest.approx(2, abs=1e-4)


def test_draft_tells_the_faces_apart():
    cone = {"id": "k", "type": "cone", "params": {"r1": 20, "r2": 10, "h": 40}}
    r = look([cone], "draft", dir={"axis": "Z"}, limit=1)
    assert sorted(f["k"] for f in r["faces"]) == ["neg", "pos", "pos"]
    side = next(f for f in r["faces"] if f["lo"] not in (90, -90))
    assert side["lo"] == pytest.approx(math.degrees(math.atan(10 / 40)), abs=1e-3)
    assert [f["k"] for f in look([BOX], "draft", dir={"axis": "Z"})["faces"]].count("need") == 4


def test_undercut_finds_a_cross_hole_only():
    assert look([BOX], "undercut", dir={"axis": "Z"})["count"] == 0
    drill = {"id": "h", "type": "hole", "params": {"x": 0, "y": 15, "z": 10, "nx": -1, "ny": 0, "nz": 0, "d": 6, "target": "b"}}
    r = look([BOX, drill], "undercut", dir={"axis": "Z"})
    assert r["count"] >= 1 and max(r["bodies"][0]["values"]) == 2


def test_parting_line_of_a_sphere_and_a_double_cone():
    a = {"id": "k", "type": "cone", "params": {"r1": 20, "r2": 10, "h": 40}}
    b = {"id": "m", "type": "mirror", "params": {"target": "k", "plane": "XY"}}
    two = [a, {**a, "id": "k2"}, {**b, "params": {"target": "k2", "plane": "XY"}}, {"id": "u", "type": "boolean", "params": {"op": "union", "target": "k", "tools": ["k2"]}}]
    L = look(two, "undercut", dir={"axis": "Z"})["lines"]
    assert len(L) == 1 and all(abs(p[2]) < 1e-6 and math.hypot(*p[:2]) == pytest.approx(20, abs=1e-3) for p in L[0]["pts"])


def test_curvature_and_deviation():
    assert look([CYL], "curvature")["small"] == {"out": {"r": 10.0, "p": pytest.approx(look([CYL], "curvature")["small"]["out"]["p"]), "body": "c"}}
    assert {q["v"] for q in look([BOX], "deviation")["lines"]} == {90.0}
    top = {"e": None}
    e = next(g for g in cad_engine.build([BOX])["bodies"][0]["edgeGroups"] if g["p"][2] == 20)
    top = {k: e[k] for k in ("e", "i", "n", "p")}
    r = look([BOX, {"id": "f", "type": "fillet", "params": {"refs": [top], "r": 5}}], "deviation")
    assert sum(q["v"] < 0.01 for q in r["lines"]) == 2


def test_check_symmetry_and_speed():
    assert look([BOX], "check")["rows"] == []
    r = look([BOX], "symmetry")["rows"][0]["planes"]
    assert [q["count"] for q in r[:3]] == [0, 0, 0]
    hole = {"id": "h", "type": "hole", "params": {"x": 10, "y": 15, "d": 5, "target": "b"}}
    assert [q["count"] > 0 for q in look([BOX, hole], "symmetry", about=None)["rows"][0]["planes"][:3]] == [True, False, False]
    assert [q["id"] for q in look([BOX, hole], "speed")["rows"]] == ["b", "h"]


def test_inertia_and_section():
    r = look([BOX], "inertia", density=1)
    assert r["mass"] == pytest.approx(24) and r["cog"] == pytest.approx([20, 15, 10])
    assert r["I"][0][0] == pytest.approx(24 * (30**2 + 20**2) / 12) and r["I"][2][2] == pytest.approx(24 * (40**2 + 30**2) / 12)
    top = {"f": next(f["f"] for f in cad_engine.build([BOX])["bodies"][0]["faces"] if f["p"][2] == 20)}
    s = look([BOX], "section", refs=[top])
    assert s["area"] == pytest.approx(1200) and s["around"] == pytest.approx(140)
    assert s["Ix"] == pytest.approx(40 * 30**3 / 12) and s["Iy"] == pytest.approx(30 * 40**3 / 12)
    assert s["Wx"] == pytest.approx(40 * 30**2 / 6) and s["Ixy"] == pytest.approx(0, abs=1e-6)


def test_compare():
    r = look([BOX, {**BOX, "id": "b2", "params": {"l": 50, "w": 30, "h": 10}}], "compare", a="b", b="b2")
    assert r["only"] == pytest.approx([12000, 3000]) and r["common"] == pytest.approx(12000)


def test_makeable():
    drill = {"id": "h", "type": "hole", "params": {"x": 10, "y": 15, "d": 1.5, "target": "b"}}
    assert {q["k"] for q in look([BOX, drill], "makeable")["rows"]} == {"deep", "small"}
    pocket = [BOX, {"id": "p", "type": "box", "params": {"l": 20, "w": 10, "h": 10, "x": 10, "y": 10, "z": 15}}, {"id": "u", "type": "boolean", "params": {"op": "subtract", "target": "b", "tools": ["p"]}}]
    assert [q["k"] for q in look(pocket, "makeable")["rows"]].count("sharp") >= 4
    assert look([BOX], "makeable")["rows"] == []


def test_every_ray_inside_a_box_meets_the_other_side():
    v = look([BOX], "thickness")["bodies"][0]["values"]
    assert {round(x, 3) for x in v} == {20, 30, 40}


def test_thickness_of_a_round_wall_is_exact():
    e = next(f["f"] for f in cad_engine.build([CYL])["bodies"][0]["faces"] if f["p"][2] == 50)
    r = look([CYL, {"id": "s", "type": "shell", "params": {"refs": [{"f": e}], "t": 1.5}}], "thickness")
    assert r["low"]["v"] == pytest.approx(1.5, abs=1e-4)
