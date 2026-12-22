"""Mould halves, cores, strips along edges, middle sheets and exchanged faces."""
import cad_engine
import pytest
from test_parametric import PI, F, circle, rect, sketch

BOX = [sketch("s", {"std": "XY"}, *rect(0, 0, 60, 40)), F("b", "extrude", sketch="s", h=20)]
TOP = {"f": "b/end"}


def build(feats, errors=(), solid=True):
    r = cad_engine.build(feats)
    assert [e["id"] for e in r["errors"]] == list(errors), r["errors"]
    return {b["id"]: b for b in r["bodies"]}


def mold(feats, errors=(), **q):
    return build(feats + [F("m", "mold", **{"target": feats[1]["id"], "m": 10, "over": 15, "under": 15, **q})], errors)


def test_a_box_parts_at_its_edge():
    B = mold(BOX)
    whole = 80 * 60 * 50
    assert B["m"]["volume"] + B["m.1"]["volume"] == pytest.approx(whole - 60 * 40 * 20, rel=1e-6)
    assert B["m"]["bbox"][5] == pytest.approx(35) and B["m.1"]["bbox"][2] == pytest.approx(-15)
    assert B["m"]["bbox"][2] == pytest.approx(0, abs=1e-3)  # at the lower edge
    B = mold(BOX, plane={"std": "XY", "d": 8})
    assert B["m"]["bbox"][2] == pytest.approx(8, abs=1e-3) and B["m.1"]["bbox"][5] == pytest.approx(8, abs=1e-3)
    big = mold(BOX, shrink=2)
    assert big["m"]["volume"] + big["m.1"]["volume"] == pytest.approx((80 + 1.2) * (60 + 0.8) * (50 + 0.4) - 60 * 40 * 20 * 1.02 ** 3, rel=1e-6)


def test_a_cup_with_a_hole_in_its_floor():
    cup = BOX + [F("sh", "shell", refs=[{"f": "b/start"}], t=3), F("h", "hole", face=TOP, u=30, v=20, d=8)]
    B = mold(cup)
    part = 60 * 40 * 20 - 54 * 34 * 17 - PI * 16 * 3
    assert sum(B[k]["volume"] for k in ("m", "m.1")) == pytest.approx(80 * 60 * 50 - part, rel=1e-5)
    assert len(B) == 3
    # the core fills the inside up to the lower rim of the hole
    assert B["m.1"]["bbox"][5] == pytest.approx(17, abs=1e-3)


def test_drafted_round_and_held_parts():
    knob = [F("q", "sphere", r=15), F("c", "cylinder", r=5, h=40)]
    B = build(knob + [F("m", "mold", target="q", m=10, over=10, under=10)])
    assert B["m"]["volume"] == pytest.approx(B["m.1"]["volume"], rel=1e-4)
    side = BOX + [F("h", "hole", face={"f": "b/s/l0"}, u=30, v=10, d=6, depth=10, tip=180)]
    B = mold(side, ["m"])  # the side hole holds: a slide is left over
    assert len(B) == 4 and min(B[k]["volume"] for k in B) == pytest.approx(PI * 9 * 10, rel=1e-3)
    build(BOX + [F("m", "mold", target="b", plane={"std": "XY", "d": 90})], ["m"])


def test_core():
    B = build(BOX + [sketch("k", TOP, circle(20, 20, 5)), F("c", "core", sketch="k", target="b")])
    assert B["c"]["volume"] == pytest.approx(PI * 25 * 20, rel=1e-6) and B["b"]["volume"] == pytest.approx(48000 - PI * 500, rel=1e-6)
    B = build(BOX + [sketch("k", TOP, circle(20, 20, 5)), F("c", "core", sketch="k", target="b", b=6)])
    assert B["c"]["volume"] == pytest.approx(PI * 25 * 6, rel=1e-6)
    build(BOX + [sketch("k", TOP, circle(200, 20, 5)), F("c", "core", sketch="k", target="b", b=6)], ["c"])


def test_strips_along_edges():
    E = {"e": ["b/end", "b/s/l0"], "i": 0, "n": 1}
    B = build(BOX + [F("r", "ruled", refs=[E], d=10)])
    assert B["r"]["area"] == pytest.approx(600) and B["r"]["bbox"] == pytest.approx([0, -10, 20, 60, 0, 20], abs=1e-3)
    B = build(BOX + [F("r", "ruled", refs=[E], d=10, kind="up")])
    assert B["r"]["bbox"] == pytest.approx([0, 0, 20, 60, 0, 30], abs=1e-3)
    B = build(BOX + [F("r", "ruled", refs=[E], d=10, kind="dir", dir={"axis": "Z"}, angle=45)])
    assert B["r"]["area"] == pytest.approx(600, rel=1e-6) and B["r"]["bbox"][5] == pytest.approx(20 + 10 / 2 ** 0.5, abs=1e-3)
    rod = [F("c", "cylinder", r=10, h=30)]
    top = next(f for f in build(rod)["c"]["faces"] if f["t"] == "plane" and f["fr"]["n"][2] > 0.9)
    wall = next(f for f in build(rod)["c"]["faces"] if f["t"] == "cylinder")
    B = build(rod + [F("r", "ruled", refs=[{"e": sorted([top["f"], wall["f"]]), "i": 0, "n": 1}], d=5, other=0)])
    assert B["r"]["area"] == pytest.approx(min((PI * (225 - 100), 2 * PI * 10 * 5), key=lambda v: abs(v - B["r"]["area"])), rel=1e-4)
    sheet = [sketch("s", {"std": "XY"}, *rect(0, 0, 60, 40)), F("p", "patch", sketch="s")]
    e = next(g for g in build(sheet)["p"]["edgeGroups"] if abs(g["p"][1]) < 1e-6)
    B = build(sheet + [F("r", "ruled", refs=[{k: e[k] for k in "einp"}], d=10, join=1)])
    assert list(B) == ["p"] and B["p"]["area"] == pytest.approx(60 * 50)


def test_middle_sheet_and_new_face():
    thin = [sketch("s", {"std": "XY"}, *rect(0, 0, 60, 40)), F("b", "extrude", sketch="s", h=4)]
    B = build(thin + [F("m", "midsurf", refs=[TOP])])
    assert list(B) == ["m"] and B["m"]["area"] == pytest.approx(2400) and B["m"]["bbox"][2] == pytest.approx(2, abs=1e-3)
    tube = [sketch("s", {"std": "XY"}, circle(0, 0, 20, "o"), circle(0, 0, 16, "i")), F("b", "extrude", sketch="s", h=30)]
    B = build(tube + [F("m", "midsurf", refs=[{"f": "b/s/o"}])])
    assert B["m"]["area"] == pytest.approx(2 * PI * 18 * 30, rel=1e-3)
    slope = F("pl", "plane", kind="angle", base=TOP, axis={"e": ["b/end", "b/s/l0"], "i": 0, "n": 1}, angle=20)
    B = build(BOX + [slope, F("r", "replace", face=TOP, to={"plane": "pl"})])
    v = B["b"]["volume"]
    k = 40 * 40 / 2 * 0.36397 * 60
    assert min(abs(v - 48000 - k), abs(v - 48000 + k)) < 2
    B = build(BOX + [F("r", "replace", face=TOP, to={"std": "XY", "d": 33})])
    assert B["b"]["volume"] == pytest.approx(60 * 40 * 33)
