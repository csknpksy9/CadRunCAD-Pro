"""Getting a model ready for analysis, and analyses run through the queue."""
import math
import time

import cad_engine
import cadquery as cq
import jobs
import prepare
import pytest
import simulate
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.TopoDS import TopoDS_Face, TopoDS_Shell, TopoDS_Solid
from test_parametric import F, block, circle, rect, sketch
from test_simulate import STEEL, hold, load


def small(feats, **p):
    return cad_engine.with_state(feats, lambda st: prepare.small(st, p))


def volume(feats):
    r = cad_engine.build(feats)
    assert not r["errors"], r["errors"]
    return sum(b["volume"] for b in r["bodies"])


def test_face_cut_by_a_plane_or_a_sketch():
    top = {"f": "e1/end"}
    half = [*block(), F("p", "splitface", refs=[top], about={"std": "YZ", "d": 30})]
    r = cad_engine.build(half)
    assert not r["errors"] and r["bodies"][0]["volume"] == pytest.approx(80000)
    parts = [f for f in r["bodies"][0]["faces"] if f["f"] == "e1/end"]
    assert len(parts) == 2 and [f["n"] for f in parts] == [2, 2] and len(r["bodies"][0]["faces"]) == 7
    spot = [*block(), sketch("k", {**top}, circle(40, 25, 8)), F("p", "splitface", refs=[top], sketch="k")]
    b = cad_engine.build(spot)
    assert not b["errors"] and len([f for f in b["bodies"][0]["faces"] if f["f"] == "e1/end"]) == 2
    ring = next(g for g in b["bodies"][0]["edgeGroups"] if g["t"] == "circle")
    assert ring["r"] == pytest.approx(8)
    # a load on the spot alone
    ref = next({k: f[k] for k in "fin"} | {"p": f["p"]} for f in b["bodies"][0]["faces"] if f["f"] == "e1/end" and math.dist(f["p"], (40, 25, 20)) < 0.01 and f["c"] > 0)
    st = cad_engine.build_state(spot)
    out, _ = simulate.solve(st, {"type": "static", "bodies": {"e1": STEEL}, "fixtures": [hold({"f": "e1/start"})], "loads": [load("pressure", ref, v=10)], "mesh": {"level": "coarse"}})
    total = -out["summary"]["load"][2]
    assert total == pytest.approx(10 * math.pi * 64, rel=0.01) or total == pytest.approx(10 * (4000 - math.pi * 64), rel=0.01)
    miss = cad_engine.build([*block(), F("p", "splitface", refs=[top], about={"std": "YZ", "d": 300})])
    assert [e["id"] for e in miss["errors"]] == ["p"]


def test_small_holes_and_roundings_go():
    f = [*block(), F("h", "hole", face={"f": "e1/end"}, u=15, v=10, d=4), F("g", "hole", face={"f": "e1/end"}, u=60, v=30, d=20), F("t", "hole", face={"f": "e1/end"}, u=30, v=40, d=5, depth=8), F("r", "fillet", refs=[{"e": ["e1/s/l0", "e1/s/l1"], "i": 0, "n": 1}], r=2)]
    L = small(f, hole=6, fillet=3)
    assert sorted((q["kind"], q["size"]) for q in L) == [("fillet", 2), ("hole", 4), ("hole", 5)]
    assert len(next(q for q in L if q["size"] == 5)["refs"]) == 2  # with its pointed bottom
    clean = volume([*f, F("d", "delface", refs=[r for q in L for r in q["refs"]])])
    assert clean == pytest.approx(80000 - math.pi * 100 * 20, rel=1e-6)
    assert small(f, hole=1, fillet=1) == []


def test_check_finds_trouble():
    fine = cad_engine.with_state(block(), prepare.check)
    assert fine == []
    f = [*block(), sketch("s2", {"std": "XY"}, rect(70, 0, 120, 20, "m")), F("e2", "extrude", sketch="s2", h=10, op="new"), sketch("s3", {"std": "XY"}, rect(200, 0, 260, 0.01, "q")), F("e3", "extrude", sketch="s3", h=10, op="new")]
    L = cad_engine.with_state(f, prepare.check)
    assert any(q["bad"] and q.get("other") == "e2" and "2000" in q["text"] for q in L)
    assert any(q["body"] == "e3" and not q["bad"] and q["refs"] for q in L)


def wait(jid):
    for _ in range(600):
        r = jobs.look(jid)
        if r["state"] not in ("waiting", "running"):
            return r
        time.sleep(0.1)
    raise AssertionError("still running")


def test_queue():
    study = {"type": "static", "bodies": {"e1": STEEL}, "fixtures": [hold({"f": "e1/start"})], "loads": [load("pressure", {"f": "e1/end"}, v=10)], "mesh": {"level": "coarse"}}
    a, b, c = jobs.start(block(), study), jobs.start(block(), {**study, "fixtures": []}), jobs.start(block(), study)
    jobs.stop(c)
    done, failed = wait(a), wait(b)
    assert done["result"]["summary"]["vm"] > 1 and jobs.cut(a, {"o": [40, 0, 0], "n": [1, 0, 0], "field": "vm"})["nodes"] > 0
    assert failed["state"] == "failed" and "tutulmuyor" in failed["text"]
    assert wait(c)["state"] == "stopped"
    with pytest.raises(KeyError):
        jobs.look("none")
    mesh = wait(jobs.start(block(), {**study, "only": "mesh"}))
    assert mesh["result"]["type"] == "mesh" and mesh["result"]["summary"]["elements"] > 100


def test_a_face_bounded_the_wrong_way_round():
    """Files can hold such a face. The mesher would never end on it, so it is named instead."""
    box = cq.Workplane().box(20, 30, 10).val()
    faces, make = box.Faces(), BRep_Builder()
    bad, top = TopoDS_Face(), faces[5]
    make.MakeFace(bad, BRep_Tool.Surface_s(top.wrapped), 1e-6)
    make.Add(bad, top.outerWire().wrapped.Reversed())
    shell, solid = TopoDS_Shell(), TopoDS_Solid()
    make.MakeShell(shell)
    for f in [cq.Face(bad), *faces[:5]]:
        make.Add(shell, f.wrapped)
    make.MakeSolid(solid)
    make.Add(solid, shell)
    st = cad_engine.build_state([{"id": "i", "type": "imported", "params": {"brep": cad_engine._brep_text(cq.Solid(solid))}}])
    assert any(q["bad"] and "sınırı ters" in q["text"] and len(q["refs"]) == 1 for q in prepare.check(st))
    with pytest.raises(ValueError, match="sınırı ters"):
        simulate.solve(st, {"type": "modal", "bodies": {b: STEEL for b in st.bodies}, "mesh": {"level": "coarse"}})
