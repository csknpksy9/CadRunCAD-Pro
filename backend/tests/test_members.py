"""Structural members, their corners, caps, gussets and the cut list."""
import math

import cad_engine
import pytest
from test_parametric import PI, F, circle, rect, sketch

SEC = {"name": "Kutu 40x20", "curves": rect(-10, -20, 10, 20)}  # 20 wide, 40 high
W, H = 20, 40


def line(i, a, b):
    return {"id": i, "t": "line", "p1": list(a), "p2": list(b)}


def build(feats, errors=()):
    r = cad_engine.build(feats)
    assert [e["id"] for e in r["errors"]] == list(errors), r["errors"]
    assert all(b["solid"] for b in r["bodies"])
    return r["bodies"]


def vols(B):
    return [b["volume"] for b in B]


FRAME = sketch("s", {"std": "XY"}, *rect(0, 0, 500, 300))


@pytest.mark.parametrize("kind,want", [("miter", 0), ("butt1", 0), ("butt2", 0)])
def test_a_frame_has_no_gaps_and_no_overlap(kind, want):
    B = build([FRAME, F("m", "member", paths=["s"], sec=SEC, corner=kind)])
    assert [b["id"] for b in B] == ["m", "m.1", "m.2", "m.3"]
    assert sum(vols(B)) == pytest.approx((520 * 320 - 480 * 280) * H, rel=1e-6)
    assert [min(b["bbox"][k] for b in B) for k in range(3)] == pytest.approx([-10, -10, -20], abs=1e-3)
    L = sorted(b["cut"]["l"] for b in B)
    if kind == "miter":
        assert L == [320, 320, 520, 520] and all(b["cut"]["a0"] == b["cut"]["a1"] == 45 for b in B)
    else:
        assert sum(L) == pytest.approx(2 * 500 + 2 * 300) and all(b["cut"]["a0"] == b["cut"]["a1"] == 0 for b in B)
    assert {b["cut"]["name"] for b in B} == {"Kutu 40x20"}


def test_no_corner_treatment_and_where_the_line_runs():
    B = build([FRAME, F("m", "member", paths=["s"], sec=SEC, corner="none")])
    assert sorted(vols(B)) == pytest.approx([300 * W * H] * 2 + [500 * W * H] * 2)
    one = [sketch("s", {"std": "XY"}, line("a", (0, 0), (100, 0)))]
    z = {a: build(one + [F("m", "member", paths=["s"], sec=SEC, at=a)])[0]["bbox"] for a in ("c", "tl", "br", "b")}
    assert z["c"] == pytest.approx([0, -10, -20, 100, 10, 20], abs=1e-3)
    assert z["b"] == pytest.approx([0, -10, 0, 100, 10, 40], abs=1e-3)
    assert z["tl"][5] == pytest.approx(0, abs=1e-3) and z["br"][2] == pytest.approx(0, abs=1e-3)
    turned = build(one + [F("m", "member", paths=["s"], sec=SEC, angle=90, e0=5, e1=10)])[0]
    assert turned["bbox"] == pytest.approx([-5, -20, -10, 110, 20, 10], abs=1e-3)


def test_legs_and_cross_bars_stop_at_what_they_meet():
    legs = sketch("t", {"std": "XZ"}, line("a", (0, 0), (0, -400)), line("b", (500, -400), (500, 0)))
    B = build([FRAME, legs, F("m", "member", paths=["s", "t"], sec=SEC)])
    assert len(B) == 6
    assert all(b["bbox"][5] == pytest.approx(-20, abs=1e-3) and b["volume"] == pytest.approx(380 * W * H) for b in B[4:])
    tee = sketch("s", {"std": "XY"}, line("a", (0, 0), (400, 0)), line("b", (200, 0), (200, 150)))
    B = build([tee, F("m", "member", paths=["s"], sec=SEC)])
    assert vols(B) == pytest.approx([400 * W * H, 140 * W * H])
    slant = sketch("s", {"std": "XY"}, line("a", (0, 0), (400, 0)), line("b", (200, 0), (350, 150)))
    B = build([slant, F("m", "member", paths=["s"], sec=SEC)])
    assert B[1]["bbox"][1] == pytest.approx(10, abs=1e-3) and sorted([B[1]["cut"]["a0"], B[1]["cut"]["a1"]]) == [0, 45]


def test_a_sharp_corner_and_lines_drawn_either_way():
    a = math.radians(30)
    s = sketch("s", {"std": "XY"}, line("a", (300, 0), (0, 0)), line("b", (300 * math.cos(a), 300 * math.sin(a)), (0, 0)))
    B = build([s, F("m", "member", paths=["s"], sec=SEC)])
    assert vols(B) == pytest.approx([300 * W * H] * 2, rel=1e-6)
    assert B[0]["bbox"][0] == pytest.approx(-10 / math.tan(a / 2), abs=0.01)


def test_edges_round_bars_and_bends():
    tube = {"name": "Boru", "curves": [{"id": "o", "t": "circle", "c": [0, 0], "r": 10}, {"id": "i", "t": "circle", "c": [0, 0], "r": 8}]}
    block = [sketch("k", {"std": "XY"}, *rect(0, 0, 200, 100)), F("b", "extrude", sketch="k", h=80, op="new")]
    B = build(block + [F("m", "member", refs=[{"e": ["b/end", "b/s/l0"], "i": 0, "n": 1}, {"e": ["b/s/l0", "b/s/l1"], "i": 0, "n": 1}], sec=tube)])
    assert vols(B)[1:] == pytest.approx([PI * 36 * 200, PI * 36 * 80], rel=1e-5)
    arc = {"id": "c", "t": "arc", "c": [200, 50], "r": 50, "a0": -PI / 2, "a1": 0}
    s = sketch("s", {"std": "XY"}, line("a", (0, 0), (200, 0)), arc, line("b", (250, 50), (250, 200)))
    B = build([s, F("m", "member", paths=["s"], sec=tube)])
    assert vols(B) == pytest.approx([PI * 36 * 200, PI * 36 * 25 * PI, PI * 36 * 150], rel=1e-4)
    assert [b["cut"]["l"] for b in B] == pytest.approx([200, 25 * PI, 150], abs=0.01)
    single = build([F("m", "member", base={"std": "XY"}, h=750, u=10, v=5, sec=tube)])[0]
    assert single["bbox"] == pytest.approx([0, -5, 0, 20, 15, 750], abs=1e-3)


def test_caps_gussets_and_cutting_members():
    tube = {"name": "Kutu", "curves": rect(-20, -20, 20, 20) + [{**c, "id": "i" + c["id"]} for c in rect(-17, -17, 17, 17)]}
    s = sketch("s", {"std": "XZ"}, line("a", (0, 0), (0, 300)), line("b", (0, 300), (200, 300)))
    m = [s, F("m", "member", paths=["s"], sec=tube)]
    B = build(m)
    ends = [{"f": f["f"]} for b in B for f in b["faces"] if f["f"].endswith(("/start", "/end"))]
    assert len(ends) == 2
    C = build(m + [F("c", "endcap", refs=ends, t=4, inset=2)])
    assert vols(C)[2:] == pytest.approx([36 * 36 * 4] * 2)
    inside = build(m + [F("c", "endcap", refs=ends, t=4, inside=1)])
    assert sum(vols(inside)[:2]) == pytest.approx(sum(vols(B)) - 2 * 4 * (1600 - 34 * 34), rel=1e-6)
    lower = next({"f": f["f"]} for f in B[1]["faces"] if f["t"] == "plane" and f["fr"]["n"][2] < -0.99 and f["fr"]["o"][2] == pytest.approx(280, abs=1e-3))
    side = next({"f": f["f"]} for f in B[0]["faces"] if f["t"] == "plane" and f["fr"]["n"][0] > 0.99 and f["fr"]["o"][0] == pytest.approx(20, abs=1e-3))
    g = build(m + [F("g", "gusset", refs=[lower, side], t=6, a=60, b=40)])[-1]
    assert g["volume"] == pytest.approx(60 * 40 / 2 * 6) and g["bbox"] == pytest.approx([20, -3, 240, 80, 3, 280], abs=1e-3)
    g = build(m + [F("g", "gusset", refs=[lower, side], t=6, a=60, b=60, c=10, e=10)])[-1]
    assert g["volume"] == pytest.approx((60 * 60 - 50 * 50 / 2 - 0) * 6 - (10 * 10 / 2) * 6)
    cut = build(m + [F("t", "trim", target="m", tool={"std": "XY", "d": 100}, keep=[0, 0, 250])])
    assert next(b for b in cut if b["id"] == "m")["cut"]["l"] == pytest.approx(220)
    build(m + [F("g", "gusset", refs=[lower, lower])], ["g"])


def test_members_inside_parts_keep_their_row():
    part = {"id": "p", "type": "part", "params": {"features": [FRAME, F("m", "member", paths=["s"], sec=SEC)]}}
    m = [0, -1, 0, 0, 1, 0, 0, 0, 0, 0, 1, 5]
    B = build([part, F("c", "component", part="p", m=m)])
    assert len(B) == 4 and {b["cut"]["l"] for b in B} == {520, 320}
    build([F("m", "member", paths=["none"], sec=SEC)], ["m"])
    build([FRAME, F("m", "member", paths=["s"], sec={"curves": []})], ["m"])


RAILS = [sketch("r", {"std": "XY"}, line("a", [0, 0], [1000, 0]), line("b", [0, 400], [1000, 400])), F("m", "member", paths=["r"], sec=SEC)]
SIDES = [{"f": "m/0/s/%s" % SEC["curves"][0]["id"]}, {"f": "m/1/s/%s" % SEC["curves"][0]["id"]}]


def test_crossbars():
    rails = build(RAILS)
    wide = rails[0]["bbox"][4] - rails[0]["bbox"][1]
    tube = {"name": "Boru 20x2", "curves": [circle(0, 0, 10, "o"), circle(0, 0, 8, "i")]}
    for trim in ("cope", "flat"):
        B = build(RAILS + [F("x", "subs", refs=SIDES, n=4, s0=50, s1=50, sec=tube, trim=trim)])[2:]
        assert len(B) == 4 and all(b["cut"]["l"] == pytest.approx(400 - wide, abs=1e-2) for b in B)
        assert [round((b["bbox"][0] + b["bbox"][3]) / 2) for b in B] == [50, 350, 650, 950]
        assert B[0]["volume"] == pytest.approx(PI * (100 - 64) * (400 - wide), rel=1e-4)
    top = build(RAILS + [F("x", "subs", refs=SIDES, n=1, sec=tube, level="top")])[2]
    assert top["bbox"][5] == pytest.approx(rails[0]["bbox"][5], abs=1e-2)
    cut = build(RAILS + [F("pl", "plane", base={"std": "YZ"}, d=300), F("x", "subs", refs=SIDES, plane={"plane": "pl"}, sec=SEC)])[2]
    assert (cut["bbox"][0] + cut["bbox"][3]) / 2 == pytest.approx(300, abs=1e-3)
    build(RAILS + [F("x", "subs", refs=SIDES[:1], sec=tube)], ["x"])


def test_crossbar_follows_a_round_rail():
    tube = {"name": "Boru 60x4", "curves": [circle(0, 0, 30, "o"), circle(0, 0, 26, "i")]}
    small = {"name": "Boru 40x3", "curves": [circle(0, 0, 20, "o"), circle(0, 0, 17, "i")]}
    f = [RAILS[0], F("m", "member", paths=["r"], sec=tube)]
    B = build(f + [F("x", "subs", refs=[{"f": "m/0/s/o"}, {"f": "m/1/s/o"}], n=2, s0=100, s1=100, sec=small, trim="cope")])
    q = B[2]
    assert q["solid"] and q["cut"]["l"] == pytest.approx(400 - 2 * math.sqrt(900 - 400), abs=0.05)
    flat = build(f + [F("x", "subs", refs=[{"f": "m/0/s/o"}, {"f": "m/1/s/o"}], n=2, s0=100, s1=100, sec=small, trim="flat")])[2]
    assert flat["cut"]["l"] == pytest.approx(340, abs=0.1)


def test_base_plate_and_bolts():
    f = [F("m", "member", base={"std": "XY"}, h=500, sec=SEC), F("b", "baseplate", refs=[{"f": "m/0/start"}], w=200, h=160, t=12, d=18, nx=2, ny=2, ex=30, ey=30)]
    B = build(f)
    assert B[1]["volume"] == pytest.approx(200 * 160 * 12 - 4 * PI * 81 * 12, rel=1e-6)
    assert B[1]["bbox"][2] == pytest.approx(-12) and B[1]["bbox"][5] == pytest.approx(0)
    short = build([f[0], F("b", "baseplate", refs=[{"f": "m/0/start"}], w=200, h=160, t=12, inside=1)])
    assert short[0]["bbox"][2] == pytest.approx(12) and short[1]["bbox"][2] == pytest.approx(0)
    floor = F("k", "box", l=400, w=400, h=50, x=-200, y=-200, z=-62)
    B = build([f[0], floor, F("b", "baseplate", refs=[{"f": "m/0/start"}], w=200, h=160, t=12, d=18, drill=1, deep=20)])
    k = next(b for b in B if b["id"] == "k")
    assert k["volume"] == pytest.approx(400 * 400 * 50 - 4 * PI * 81 * 20, rel=1e-6)
    build([f[0], F("b", "baseplate", refs=[{"f": "m/0/start"}], w=50, h=50, d=18, ex=30, ey=30)], ["b"])
