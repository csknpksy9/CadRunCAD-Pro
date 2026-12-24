"""Parts placed in an assembly, what mates hold on to, and parts that run into each other."""
import json
import math
import sys
from pathlib import Path

import numpy as np
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))
import cad_engine as eng  # noqa: E402

F = lambda i, t, **p: {"id": i, "type": t, "name": i, "params": p}
PLATE = [F("sk", "sketch", plane={"std": "XY"}, curves=[
    {"id": f"l{i}", "t": "line", "p1": a, "p2": b} for i, (a, b) in enumerate([([0, 0], [40, 0]), ([40, 0], [40, 30]), ([40, 30], [0, 30]), ([0, 30], [0, 0])])
] + [{"id": "c", "t": "circle", "c": [10, 10], "r": 5}]), F("ex", "extrude", sketch="sk", h=8, op="new")]
PIN = [F("cy", "cylinder", r=5, h=20)]
AT = lambda x=0, y=0, z=0: [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z]
TURNED = lambda x=0, y=0, z=0: [0, -1, 0, x, 1, 0, 0, y, 0, 0, 1, z]  # a quarter turn about Z
PARTS = [F("P", "part", features=PLATE), F("Q", "part", features=PIN)]


def build(*feats):
    return eng.build(list(feats))


def body(r, i):
    return next(b for b in r["bodies"] if b["id"] == i)


def test_components_share_their_part():
    r = build(*PARTS, F("a", "component", part="P", m=AT()), F("b", "component", part="P", m=TURNED(100, 5, 0)))
    assert r["errors"] == [] and [b["id"] for b in r["bodies"]] == ["a", "b"]
    a, b = r["bodies"]
    assert a["volume"] == b["volume"] == pytest.approx((40 * 30 - math.pi * 25) * 8, abs=0.01)
    assert b["bbox"] == pytest.approx([70, 5, 0, 100, 45, 8])
    top = next(f for f in b["faces"] if f["f"] == "b/ex/end")
    assert top["fr"]["n"] == pytest.approx([0, 0, 1]) and top["fr"]["o"][2] == pytest.approx(8)
    side = next(f for f in b["faces"] if f["f"] == "b/ex/s/l0")
    assert side["fr"]["n"] == pytest.approx([1, 0, 0])
    # picture and shape agree
    P = [b["positions"][i:i + 3] for i in range(0, len(b["positions"]), 3)]
    assert max(p[0] for p in P) == pytest.approx(100) and min(p[1] for p in P) == pytest.approx(5)


def test_mates_see_places_inside_the_part():
    hole, pin = {"f": "b/ex/s/c", "i": 0, "n": 1}, next(f for f in build(*PIN)["bodies"][0]["faces"] if f["t"] == "cylinder")
    m = lambda at: build(*PARTS, F("b", "component", part="P", m=at), F("q", "component", part="Q", m=AT(3, 4, 5)), F("m1", "mate", k="concentric", a=hole, b={"f": "q/" + pin["f"], "i": 0, "n": 1}), F("m2", "mate", k="coincident", a={"std": "XY"}, b={"std": "XY", "c": "q"}))
    r, s = m(AT()), m(TURNED(50, 60, 70))
    assert r["errors"] == [] and r["mates"] == s["mates"]  # given in the space of each part, so moving changes nothing
    a, b = r["mates"]["m1"]
    assert (a["c"], a["t"], a["r"]) == ("b", "axis", 5) and a["p"][:2] == pytest.approx([10, 10]) and b["c"] == "q"
    assert r["mates"]["m2"][0]["c"] is None and r["mates"]["m2"][1]["n"] == pytest.approx([0, 0, 1])
    lost = build(*PARTS, F("b", "component", part="P", m=AT()), F("m1", "mate", k="coincident", a={"f": "b/ex/none"}, b={"std": "XY"}))
    assert [e["id"] for e in lost["errors"]] == ["m1"]


def test_features_of_the_assembly_work_on_components():
    top = {"f": "b/ex/end", "i": 0, "n": 1}
    r = build(*PARTS, F("b", "component", part="P", m=TURNED(50, 60, 70)), F("h", "hole", face=top, u=35, v=80, d=6, depth=0, kind="simple"),
              F("s", "sketch", plane=top, curves=[], points=[]), F("f", "fillet", refs=[{"e": ["b/ex/end", "b/ex/s/l1"], "i": 0, "n": 1}], r=2))
    assert r["errors"] == [], r["errors"]
    assert r["frames"]["s"]["o"][2] == pytest.approx(78)
    assert body(r, "b")["volume"] < (40 * 30 - math.pi * 25) * 8 - math.pi * 9 * 8 + 1


def test_an_assembly_inside_an_assembly():
    sub = [*PARTS, F("x", "component", part="P", m=AT()), F("y", "component", part="Q", m=AT(10, 10, 0))]
    r = build(F("S", "part", features=sub), F("u", "component", part="S", m=AT(0, 0, 100)), F("v", "component", part="S", m=TURNED()))
    assert r["errors"] == [] and [b["id"] for b in r["bodies"]] == ["u", "u/y", "v", "v/y"]
    assert body(r, "u/y")["bbox"][2] == pytest.approx(100, abs=1e-3)
    assert all(f["f"].startswith("u/y/cy/") for f in body(r, "u/y")["faces"])
    m = build(F("S", "part", features=sub), F("u", "component", part="S", m=AT(0, 0, 100)), F("m", "mate", k="coincident", a={"f": "u/x/ex/end"}, b={"std": "XY"}))
    assert m["errors"] == [] and m["mates"]["m"][0]["p"][2] == pytest.approx(8)


def test_wrong_placing_and_broken_parts_are_reported():
    r = build(*PARTS, F("a", "component", part="P", m=[2, 0, 0, 0, 0, 2, 0, 0, 0, 0, 2, 0]), F("b", "component", part="none"))
    assert [e["id"] for e in r["errors"]] == ["a", "b"]
    r = build(F("P", "part", features=[*PLATE, F("f", "fillet", refs=[{"e": ["ex/end", "ex/s/l0"]}], r=99)]), F("a", "component", part="P", m=AT()))
    assert [e["id"] for e in r["errors"]] == ["a"] and len(r["bodies"]) == 1


def test_clashes():
    feats = lambda x, z: [*PARTS, F("a", "component", part="P", m=AT()), F("q", "component", part="Q", m=AT(x, 10, z))]
    assert eng.clashes(feats(10, 0)) == []  # the pin just fills the hole
    hit = eng.clashes(feats(30, 0))
    assert len(hit) == 1 and hit[0]["volume"] == pytest.approx(math.pi * 25 * 8, rel=1e-3)
    near = eng.clashes(feats(30, 8.3), 0.5)
    assert near[0]["gap"] == pytest.approx(0.3) and eng.clashes(feats(30, 8.3)) == []


def test_many_copies_are_quick():
    import time
    feats = [*PARTS, *(F(f"k{i}", "component", part="P", m=AT(50 * i)) for i in range(300))]
    t = time.time()
    assert len(build(*feats)["bodies"]) == 300
    assert time.time() - t < 5


def test_step_keeps_the_names_of_components():
    data, errors = eng.export([*PARTS, F("Kapak", "component", part="P", m=AT()), F("Mil", "component", part="Q", m=AT(0, 0, 50))], "step")
    assert errors == [] and b"'Kapak'" in data and b"'Mil'" in data
    from drawing import drawing
    v = drawing([*PARTS, F("a", "component", part="P", m=TURNED(100, 5, 0))], [{"id": "v", "n": [0, 0, 1], "x": [1, 0, 0]}])
    assert v


def test_the_other_hand_of_a_part():
    m = [-1, 0, 0, -10, 0, 1, 0, 0, 0, 0, 1, 0]  # mirrored in a plane square to X
    mate = F("m", "mate", a={"f": "a/ex/s/c", "i": 0, "n": 1}, b={"f": "a/ex/s/l1", "i": 0, "n": 1})
    r = build(*PARTS, F("a", "component", part="P", m=m), mate)
    b, = r["bodies"]
    assert r["errors"] == [] and b["volume"] == pytest.approx((40 * 30 - math.pi * 25) * 8, abs=0.01)
    assert b["bbox"] == pytest.approx([-50, 0, 0, -10, 30, 8])
    hole = next(f for f in b["faces"] if f["t"] == "cylinder")
    assert (hole["f"], hole["ax"]["o"][0]) == ("a/ex/s/c", pytest.approx(-20))
    side = next(f for f in b["faces"] if f["f"] == "a/ex/s/l1")
    assert side["fr"]["n"] == pytest.approx([-1, 0, 0])
    # what a mate holds on to is told in the space of the part, as for any other component
    g = r["mates"]["m"]
    assert g[0]["p"][:2] == pytest.approx([10, 10]) and g[1]["n"] == pytest.approx([1, 0, 0])
    data, _ = eng.export([*PARTS, F("a", "component", part="P", m=m)], "step")
    assert data


def test_a_mate_holds_a_corner():
    ref = {"e": ["a/ex/end", "a/ex/s/l0"], "i": 0, "n": 1, "x": "a/ex/s/l1"}
    r = build(*PARTS, F("a", "component", part="P", m=TURNED(100, 5, 0)), F("m", "mate", a=ref, b={"std": "XY"}))
    assert r["errors"] == [] and r["mates"]["m"][0] == {"c": "a", "t": "point", "p": pytest.approx([40, 0, 8]), "r": 0}
    r = build(*PARTS, F("a", "component", part="P"), F("m", "mate", a={**ref, "x": "a/ex/s/l2"}, b={"std": "XY"}))
    assert len(r["errors"]) == 1


# ---------- the picture for the screen ----------

def unpacked(raw):
    n = int.from_bytes(raw[:8], "little")
    head, at = json.loads(raw[8:8 + n]), 8 + n
    for g in head["geos"].values():
        for k, t in (("positions", "<f4"), ("normals", "<f4"), ("indices", "<u4"), ("edges", "<f8")):
            g[k] = np.frombuffer(raw, t, g[k][1], at + g[k][0])
    return head


def test_picture_shows_what_build_says():
    text = eng._brep_text(eng.cq.Workplane().box(4, 5, 6).edges("|Z").fillet(1).val())
    inner = [F("i1", "imported", brep=text)]
    feats = [F("S", "part", features=[F("I", "part", features=inner), F("x", "component", part="I", m=TURNED(1, 2, 3)), F("y", "component", part="I", m=AT(9))]),
             F("J", "part", features=[F("i2", "imported", brep=text)]), *PARTS, F("a", "component", part="S", m=TURNED(50)), F("b", "component", part="P", m=TURNED(100, 5, 0)), F("c", "component", part="J", m=AT(0, 40)), *PIN]
    whole, seen = eng.build(feats), unpacked(eng.picture(feats))
    assert seen["errors"] == [] and seen["rest"] == 0 and len(seen["geos"]) == 3  # the same geometry under two names comes once
    assert [b["id"] for b in seen["bodies"]] == [b["id"] for b in whole["bodies"]]
    for s, w in zip(seen["bodies"], whole["bodies"]):
        g, m = seen["geos"][s["geo"]], np.reshape(s.get("m", AT()), (3, 4))
        assert np.reshape(g["positions"], (-1, 3)) @ m[:, :3].T + m[:, 3] == pytest.approx(np.reshape(w["positions"], (-1, 3)), abs=2e-4)
        assert np.reshape(g["edges"], (-1, 3)) @ m[:, :3].T + m[:, 3] == pytest.approx(np.reshape(w["edges"], (-1, 3)), abs=2e-4)
        assert g["indices"].tolist() == w["indices"]
        assert [f"{s['pre']}/{f['f']}" if s["pre"] else f["f"] for f in g["faces"]] == [f["f"] for f in w["faces"]]
        assert s["bbox"] == pytest.approx(w["bbox"], abs=2e-4) and s["cog"] == pytest.approx(w["cog"], abs=2e-4) and all(s[k] == w[k] for k in ("volume", "area", "solid", "src", "name"))
    again = unpacked(eng.picture(feats, list(seen["geos"])))
    assert again["geos"] == {} and again["bodies"] == seen["bodies"]


def test_opening_a_part_does_not_forget_the_assembly():
    many = [*PARTS, *[F(f"m{i}", "component", part="PQ"[i % 2], m=AT(50 * i)) for i in range(400)]]
    had = set(unpacked(eng.picture(many))["geos"])
    assert set(unpacked(eng.picture(PLATE, had))["geos"]) == set()  # the part alone is the one in the assembly
    assert unpacked(eng.picture(many, had))["geos"] == {}
    moved = [*many[:-1], F("m399", "component", part="Q", m=AT(0, 0, 5))]
    r = unpacked(eng.picture(moved, had))
    assert r["geos"] == {} and r["bodies"][-1]["m"][11] == 5 and r["bodies"][0]["m"] == AT()


def test_a_wrong_component_is_left_out_alone():
    feats = [*PARTS, F("a", "component", part="P", m=AT()), F("bad", "component", part="nix", m=AT()), F("b", "component", part="Q", m=AT(5))]
    r = eng.build(feats)
    assert [b["id"] for b in r["bodies"]] == ["a", "b"] and [e["id"] for e in r["errors"]] == ["bad"]


def test_a_big_model_comes_in_rounds():
    feats, had, rounds = [F(f"k{i}", "box", x=30 * i, w=10 + i / 7, d=9, h=8) for i in range(5)], [], 0
    while True:
        r = unpacked(eng.picture(feats, had, -1 if rounds == 0 else 0.001))
        rounds, had = rounds + 1, had + list(r["geos"])
        if not r["rest"]:
            break
        assert rounds < 9
    assert rounds > 1 and len(r["bodies"]) == len(had) == 5


def test_geometry_is_sent_once():
    import texts
    text = eng._brep_text(eng.cq.Workplane().box(1, 2, 3).val())
    texts.keep({"t1": text})
    feats = [F("P", "part", features=[F("i", "imported", brep={"text": "t1"})]), F("a", "component", part="P", m=AT())]
    texts.put_in(feats)
    assert eng.build(feats)["bodies"][0]["volume"] == pytest.approx(6)
    with pytest.raises(texts.Missing) as e:
        texts.put_in([F("i", "imported", brep={"text": "gone"})])
    assert e.value.args[0] == ["gone"]
