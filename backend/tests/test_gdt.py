"""Sizes, tolerances, datums and colours written to STEP and read back."""
import re

import pytest

import cad_engine
import exchange
from test_parametric import F, one, rect, sketch

FEATS = [sketch("s", {"std": "XY"}, *rect(0, 0, 60, 40)), F("b", "extrude", sketch="s", h=20, op="new"), F("h", "hole", face={"f": "b/end"}, u=30, v=20, d=10)]
HOLE = next(f["f"] for f in one(FEATS)["faces"] if f["t"] == "cylinder")


def R(n):
    return {"f": n, "i": 0, "n": 1}


def row(k, refs, **o):
    return {"k": k, "refs": refs, "at": [70, 50, 30], "lines": [[[35, 20, 20], [70, 50, 30]]], "text": "x", **o}


def there(pmi, feats=FEATS, **o):
    data, _ = cad_engine.export(feats, "step", pmi, **o)
    return data, exchange.import_assembly(data, "step")


def back(*pmi, **o):
    p = next(iter(there(pmi, **o)[1]["parts"].values()))
    return p.get("pmi", [])


@pytest.mark.parametrize("up,lo,tol", [
    (0.021, -0.005, {"t": "dev", "up": 0.021, "lo": -0.005}), (0.021, 0.005, {"t": "dev", "up": 0.021, "lo": 0.005}), (-0.01, -0.03, {"t": "dev", "up": -0.01, "lo": -0.03}),
    (0.02, -0.02, {"t": "sym", "up": 0.02}), (0, -0.03, {"t": "dev", "up": 0, "lo": -0.03}), (None, None, None)])
def test_a_diameter_keeps_its_tolerance(up, lo, tol):
    e, = back(row("dia", [R(HOLE)], v=10, up=up, lo=lo))
    assert (e["k"], e["v"], e.get("tol")) == ("dia", 10, tol)
    assert e["at"] == pytest.approx([70, 50, 30])


def test_all_kinds_come_back_on_the_same_faces():
    data, a = there([
        row("datum", [R("b/start")], letter="A", text="A"), row("datum", [R("b/s/l1")], letter="B", text="B"),
        row("dist", [R("b/s/l1"), R("b/s/l3")], v=60, up=0, lo=-0.03, text="60 h7", name="60 h7"),
        row("angle", [R("b/s/l1"), R("b/s/l2")], v=90, up=0.5, lo=-0.25), row("rad", [R(HOLE)], v=5),
        row("dist", [{"e": sorted(["b/end", "b/s/l1"]), "i": 0, "n": 1}], v=60, name="[60]", boxed=True),
        row("gtol", [R(HOLE)], text="t", rows=[{"c": "⌖", "v": "Ø0,1 Ⓜ", "d": ["A", "B Ⓜ"]}, {"c": "⊥", "v": "0,05", "d": ["A"]}]), row("gtol", [R("b/end")], rows=[{"c": "⏥", "v": "0,02", "d": []}]),
        row("rough", [R("b/end")], text="Ra 3,2")])
    text = data.decode("ascii")  # nothing beyond ASCII in the file
    assert "AP242" in text and "POSITION_TOLERANCE" in text and "PERPENDICULARITY_TOLERANCE" in text and "FLATNESS_TOLERANCE" in text
    p, = a["parts"].values()
    L = p["pmi"]
    P = {e["letter"]: e for e in L if e["k"] == "datum"}
    assert P["A"]["refs"][0]["p"] == pytest.approx([30, 20, 0], abs=0.01) and set(P) == {"A", "B"}
    D = [(e["k"], e["v"], e.get("tol"), len(e["refs"])) for e in L if e["k"] in ("dist", "rad", "angle")]
    assert D == [("dist", 60, {"t": "fit", "code": "h7"}, 2), ("angle", 90, {"t": "dev", "up": 0.5, "lo": -0.25}, 2), ("rad", 5, None, 1), ("dist", 60, {"t": "ted"}, 1)]
    assert "e" in [e for e in L if e["k"] == "dist"][1]["refs"][0]
    assert [e["rows"][0] for e in L if e["k"] == "gtol"] == [{"c": "⌖", "v": "Ø0,1 Ⓜ", "d": ["A", "B"]}, {"c": "⊥", "v": "0,05", "d": ["A"]}, {"c": "⏥", "v": "0,02", "d": []}]
    # the names that the entries carry exist in the part as it is built
    names = {f["f"] for f in one(p["features"])["faces"]}
    assert all(r["f"] in names for e in L for r in e["refs"] if "f" in r)


def test_names_and_colours():
    feats = [{**f, "name": "Gövde şekli"} if f["id"] == "b" else f for f in FEATS]
    _, a = there([], feats, looks={"b": "#ff0000"}, paint=[{"ref": R("b/end"), "color": "#00ff80"}])
    p, = a["parts"].values()
    assert (p["name"], p["color"], [q["color"] for q in p["paint"]]) == ("Gövde şekli", "#ff0000", ["#00ff80"])
    assert p["paint"][0]["ref"]["p"][2] == pytest.approx(20)


def test_bodies_and_placed_parts():
    two = FEATS + [sketch("s2", {"std": "XY"}, *rect(100, 0, 120, 40)), F("c", "extrude", sketch="s2", h=5, op="new")]
    _, a = there([row("dia", [R(HOLE)], v=10), row("dist", [R("c/start"), R("c/end")], v=5, up=0.1, lo=-0.1)], two)
    got = [(e["k"], e["v"]) for p in a["parts"].values() for e in p.get("pmi", [])]
    assert len(a["components"]) == 2 and sorted(got) == [("dia", 10), ("dist", 5)]
    m = [0, -1, 0, 200, 1, 0, 0, 0, 0, 0, 1, 7]
    placed = [{"id": "p", "type": "part", "name": "P", "params": {"features": FEATS}}, F("k", "component", part="p", m=m)]
    names = [f["f"] for b in cad_engine.build(placed)["bodies"] for f in b["faces"] if f["t"] == "cylinder"]
    _, a = there([row("dia", [R(names[0])], v=10)], placed)
    p, = a["parts"].values()
    assert p["pmi"][0]["refs"][0]["p"][0] == pytest.approx(180, abs=5.01)


def test_what_other_programs_write():
    """Fits given as fits, and sizes in inches."""
    data, _ = cad_engine.export(FEATS, "step", [row("dia", [R(HOLE)], v=10, up=0.015, lo=0)])
    t = data.decode()
    n = re.search(r"(#\d+) = TOLERANCE_VALUE\(#\d+,#\d+\);", t)
    e = next(iter(exchange.import_assembly(t.replace(n[0], f"{n[1]} = LIMITS_AND_FITS('H','hole','7','');").encode(), "step")["parts"].values()))["pmi"][0]
    assert (e["v"], e["tol"]) == (10, {"t": "fit", "code": "H7"})
