"""What the cost estimate is told about the bodies."""
import math

import pytest

import cad_engine
from test_parametric import F, rect, sketch


def rows(*feats):
    return cad_engine.evaluated(list(feats), "cost", {})["rows"]


def test_a_block_with_holes():
    r, = rows(sketch("s", {"std": "XY"}, *rect(0, 0, 100, 60)), F("b", "extrude", sketch="s", h=40, op="new"), F("h", "hole", face={"f": "b/end"}, u=30, v=20, d=10), F("g", "hole", face={"f": "b/end"}, u=70, v=20, d=10, depth=15))
    assert r["box"] == pytest.approx([100, 60, 40]) and "sheet" not in r and "turned" not in r
    assert sorted((h["d"], round(h["deep"])) for h in r["holes"]) == [(10, 15), (10, 40)]
    assert r["V"] == pytest.approx(240000 - math.pi * 25 * 55, rel=2e-2)


def test_a_bent_sheet_is_known_as_one():
    r, = rows(sketch("s", {"std": "XY"}, *rect(0, 0, 100, 60)), F("p", "smbase", sketch="s", t=2, r=2, op="new"), F("f", "smflange", refs=[{"e": sorted(["p/end", "p/s/l0"]), "i": 0, "n": 1}], h=20, angle=90, r=2))
    s = r["sheet"]
    assert (s["t"], s["bends"], s["starts"]) == (2, 1, 1)
    assert s["area"] * 2 == pytest.approx(r["V"], rel=0.02) and s["cut"] == pytest.approx(2 * (s["w"] + s["h"]), rel=1e-3)


def test_a_turned_part():
    r, = rows({"id": "c", "type": "cylinder", "params": {"r": 20, "h": 50}}, {"id": "d", "type": "cylinder", "params": {"r": 10, "h": 30, "z": 50}}, {"id": "u", "type": "boolean", "params": {"op": "union", "target": "c", "tools": ["d"]}})
    assert r["turned"]["d"] == pytest.approx(40) and r["turned"]["l"] == pytest.approx(80)


def test_copies_of_a_part_are_one_row():
    part = {"id": "p", "type": "part", "name": "P", "params": {"features": [{"id": "k", "type": "box", "params": {"l": 10, "w": 20, "h": 30}}]}}
    m = lambda x: [1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0]  # noqa: E731
    r, = rows(part, F("a", "component", part="p", m=m(0)), F("b", "component", part="p", m=m(50)))
    assert (r["n"], r["ids"], r["src"]) == (2, ["a", "b"], "k")
