"""Domes, wrapped sketches, threads, split lines, flexing, fill patterns, bosses and lips."""
import math

import pytest

import cad_engine

BOX = {"id": "b", "type": "box", "params": {"l": 40, "w": 30, "h": 20}}
CYL = {"id": "c", "type": "cylinder", "params": {"r": 10, "h": 50}}


def F(i, kind_, **p):
    return {"id": i, "type": kind_, "params": p}


def line(i, a, b):
    return {"id": i, "t": "line", "p1": a, "p2": b}


def rect(x, y, w, h, i="r"):
    P = [(x, y), (x + w, y), (x + w, y + h), (x, y + h)]
    return [line(f"{i}{k}", P[k], P[(k + 1) % 4]) for k in range(4)]


def made(feats):
    r = cad_engine.build(feats)
    assert r["errors"] == []
    assert all(b["solid"] for b in r["bodies"])
    return r


def face(feats, test):
    for b in cad_engine.build(feats)["bodies"]:
        for f in b["faces"]:
            if test(f):
                return {k: f[k] for k in ("f", "i", "n", "p")}
    raise AssertionError("no such face")


def top(feats, z):
    return face(feats, lambda f: f["t"] == "plane" and abs(f["p"][2] - z) < 1e-6)


def side(feats, r):
    return face(feats, lambda f: f["t"] == "cylinder" and abs(f["r"] - r) < 1e-6)


def vol(r):
    return sum(b["volume"] for b in r["bodies"])


def test_dome_on_a_round_and_on_a_square_face():
    r = made([CYL, F("d", "dome", refs=[top([CYL], 50)], h=10)])
    assert vol(r) == pytest.approx(math.pi * 100 * 50 + 2 / 3 * math.pi * 1000, rel=1e-4)
    assert vol(made([CYL, F("d", "dome", refs=[top([CYL], 50)], h=4, flip=1)])) == pytest.approx(math.pi * 100 * 50 - math.pi * 4 / 6 * (300 + 16), rel=1e-4)
    r = made([BOX, F("d", "dome", refs=[top([BOX], 20)], h=6)])
    assert 24000 + 1200 * 6 * 0.25 < vol(r) < 24000 + 1200 * 6 * 0.8 and r["bodies"][0]["bbox"][5] == pytest.approx(26, abs=0.3)


@pytest.mark.parametrize("kind", ["add", "cut"])
def test_wrap_around_a_shaft(kind):
    sk = F("s", "sketch", plane={"std": "XZ", "d": 10}, curves=rect(-6, 10, 12, 8))
    r = made([CYL, sk, F("w", "wrap", sketch="s", face=side([CYL], 10), d=1, kind=kind)])
    ring = 0.5 * (12 / 10) * (121 - 100) * 8 if kind == "add" else -0.5 * (12 / 10) * (100 - 81) * 8
    assert vol(r) == pytest.approx(math.pi * 100 * 50 + ring, rel=1e-5)
    b = r["bodies"][0]
    assert any(f["f"].startswith("w/end") for f in b["faces"])
    if kind == "add":
        assert b["bbox"][1] == pytest.approx(-11, abs=1e-3)


def test_wrap_with_a_hole_in_a_bore():
    ring = [{"id": "o", "t": "circle", "c": [0, 25], "r": 5}, {"id": "i", "t": "circle", "c": [0, 25], "r": 2}]
    tube = [F("a", "box", l=60, w=60, h=50, x=-30, y=-30), F("h", "hole", x=0, y=0, d=40, target="a")]
    r = made([*tube, F("s", "sketch", plane={"std": "XZ"}, curves=ring), F("w", "wrap", sketch="s", face=side(tube, 20), d=2, kind="add")])
    assert vol(r) - vol(made(tube)) == pytest.approx(math.pi * 21 / 20 * 0.5 * (400 - 324), rel=2e-3)


def test_thread_on_a_shaft_and_in_a_hole():
    r = made([CYL, F("t", "thread", face=side([CYL], 10), pitch=2.5)])
    # material left by the ISO profile: groove area times the way of its centroid
    H = 0.5412658774 * 2.5
    assert vol(made([CYL])) - vol(r) == pytest.approx((0.875 + 0.25) / 2 * 2.5 * H * 2 * math.pi * (10 - H * 0.4) * 20, rel=0.02)
    plate = [F("a", "box", l=30, w=30, h=12, x=-15, y=-15), F("h", "hole", x=0, y=0, d=8.5, target="a")]
    q = made([*plate, F("t", "thread", face=side(plate, 4.25))])
    H = 0.5412658774 * 1.5  # a hole for M10
    assert vol(made(plate)) - vol(q) == pytest.approx((0.75 + 0.125) / 2 * 1.5 * H * 2 * math.pi * (4.25 + H * 0.4) * 8, rel=0.03)


def test_thread_stops_at_a_shoulder():
    bolt = [CYL, F("k", "cylinder", r=16, h=8, z=-8), F("u", "boolean", op="union", target="c", tools=["k"])]
    r = made([*bolt, F("t", "thread", face=side(bolt, 10), pitch=2.5)])
    head = next(f for f in r["bodies"][0]["faces"] if f["t"] == "plane" and abs(f["p"][2]) < 1e-6)
    assert head and vol(r) < vol(made(bolt)) - 500


def test_split_line_by_sketch_and_plane():
    sk = F("s", "sketch", plane={"std": "XY", "d": 60}, curves=[{"id": "o", "t": "circle", "c": [20, 15], "r": 5}])
    r = made([BOX, sk, F("p", "splitline", sketch="s", refs=[top([BOX], 20)])])
    assert vol(r) == pytest.approx(24000) and len(r["bodies"][0]["faces"]) == 7
    r = made([BOX, F("p", "splitline", tool={"std": "XY", "d": 8}, target="b")])
    assert len(r["bodies"][0]["faces"]) == 10 and vol(r) == pytest.approx(24000)
    r = made([CYL, F("p", "splitline", tool={"std": "XY", "d": 20}, target="c")])
    assert sorted(f["t"] for f in r["bodies"][0]["faces"]) == ["cylinder", "cylinder", "plane", "plane"]


BAR = F("b", "box", l=10, w=10, h=100, x=-5, y=-5)


@pytest.mark.parametrize("kind,v,check", [
    ("bend", 90, lambda b: b["bbox"][3] == pytest.approx(200 / math.pi, abs=0.05)),
    ("twist", 90, lambda b: b["bbox"][3] == pytest.approx(5 * math.sqrt(2), abs=0.02)),
    ("taper", -0.5, None), ("stretch", 20, lambda b: b["bbox"][5] == pytest.approx(120, abs=1e-3)),
])
def test_flex(kind, v, check):
    b = made([BAR, F("f", "flex", target="b", base={"std": "XY"}, kind=kind, v=v)])["bodies"][0]
    want = {"bend": 10000, "twist": 10000, "taper": 10000 * (1 + 0.5 + 0.25) / 3, "stretch": 12000}[kind]
    assert b["volume"] == pytest.approx(want, rel=2e-3)
    assert len(b["faces"]) == 6 and (check is None or check(b))


def test_flex_between_two_heights_keeps_the_ends_straight_and_holes_open():
    f = [BAR, F("h", "hole", x=-5, y=0, z=80, nx=-1, ny=0, nz=0, d=4, target="b"), F("f", "flex", target="b", base={"std": "XY"}, kind="bend", v=60, a=20, b=60)]
    b = made(f)["bodies"][0]
    assert b["volume"] == pytest.approx(10000 - math.pi * 4 * 10, rel=3e-3)


def test_fill_pattern_of_holes():
    P = [BOX, F("h", "hole", face=top([BOX], 20), u=20, v=15, d=3)]
    r = made([*P, F("f", "fillpat", feats=["h"], face=top([BOX], 20), step=6, margin=3, kind="square")])
    holes = [f for f in r["bodies"][0]["faces"] if f["t"] == "cylinder"]
    assert len(holes) == 5 * 5 and vol(r) == pytest.approx(24000 - 25 * math.pi * 2.25 * 20, rel=1e-6)


def test_delete_body_boss_lip_and_axis():
    r = made([BOX, CYL, F("x", "delbody", bodies=["b"])])
    assert [b["id"] for b in r["bodies"]] == ["c"]
    r = made([BOX, F("m", "boss", face=top([BOX], 20), u=20, v=15, d=8, h=12, bore=3, ribs=4, taper=0)])
    assert r["bodies"][0]["bbox"][5] == pytest.approx(32) and vol(r) > 24000 + math.pi * (16 - 2.25) * 12
    cup = [BOX, F("s", "shell", refs=[top([BOX], 20)], t=3)]
    rim = top(cup, 20)
    assert vol(made([*cup, F("l", "lip", face=rim, w=1, h=2)])) - vol(made(cup)) == pytest.approx((36 * 26 - 34 * 24) * 2, rel=1e-6)
    assert vol(made(cup)) - vol(made([*cup, F("l", "lip", face=rim, w=1, h=2, kind="groove", gap=0.1)])) == pytest.approx((36.2 * 26.2 - 34 * 24) * 2.1, rel=1e-6)
    ax = F("a", "axis", kind="planes", a={"std": "XZ"}, b={"std": "YZ"})
    r = made([F("k", "cylinder", r=3, h=5, x=20), ax, F("p", "circular", target="k", axis={"ax": "a"}, count=4, merge=0)])
    assert len(r["bodies"]) == 4 and abs(r["axes"]["a"]["n"][2]) == 1


LETTERS = "ABCÇDEFGĞHIİJKLMNOÖPRSŞTUÜVYZabcçdefgğhıijklmnoöprsştuüvyzQWXqwx0123456789.,:-+/()=%#&"


@pytest.mark.parametrize("font", ["osifont", "Liberation Sans", "Liberation Serif"])
def test_every_letter_can_be_raised(font):
    bad = []
    for ch in LETTERS:
        sk = F("s", "sketch", plane={"std": "XY"}, curves=[], texts=[{"id": "t", "p": [0, 0], "h": 10, "s": ch, "font": font}])
        r = cad_engine.build([sk, F("e", "extrude", sketch="s", h=2)])
        if r["errors"] or not all(b["solid"] for b in r["bodies"]):
            bad.append(ch)
    assert bad == []


def test_text_cut_into_a_plate():
    t = {"id": "t", "p": [20, 10], "h": 8, "s": "ÇAĞRI", "font": "Liberation Sans", "align": "center"}
    sk = F("s", "sketch", plane={"std": "XY", "d": 20}, curves=[], texts=[t])
    r = made([BOX, sk, F("e", "extrude", sketch="s", h=1, op="cut")])
    assert 24000 - 200 < vol(r) < 24000 - 30


def test_line_in_space():
    P = [[0, 0, 0], [0, 0, 50], [40, 0, 50], [40, 30, 50]]
    r = made([F("l", "path3d", pts=P, r=10), F("w", "sweep", round=1, d=4, path="l")])
    L = 50 + 40 + 30 - 2 * 20 + math.pi * 10
    assert vol(r) == pytest.approx(math.pi * 4 * L, rel=1e-3)
    sec = {"name": "k", "curves": rect(-5, -5, 10, 10)}
    r = made([F("l", "path3d", pts=P, r=0), F("m", "member", prof={}, sec=sec, paths=["l"], corner="miter")])
    assert len(r["bodies"]) == 3 and vol(r) == pytest.approx(100 * 120, rel=1e-6)
    assert cad_engine.build([F("l", "path3d", pts=P, r=30)])["errors"]


def test_wrap_from_every_side():
    text = [{"id": "t", "p": [0, 15], "h": 10, "rot": 0, "s": "A5", "align": "center"}]
    got = []
    for plane in ({"std": "XZ"}, {"std": "XZ", "d": 40}, {"std": "XZ", "d": -40}, {"std": "YZ"}, {"std": "YZ", "d": -40}):
        r = cad_engine.build([{"id": "c", "type": "cylinder", "params": {"r": 20, "h": 40}}, {"id": "s", "type": "sketch", "params": {"plane": plane, "curves": [], "texts": text, "points": [], "axes": [], "ext": []}},
                              *({"id": f"w{k}", "type": "wrap", "params": {"sketch": "s", "face": {"f": "c/x1", "i": 0, "n": 1, "p": [0, 0, 20]}, "kind": k, "d": 1}} for k in ("add",))])
        assert r["errors"] == []
        got.append(r["bodies"][0]["volume"])
    assert min(got) > 50265.5 + 20 and max(got) - min(got) < 0.05
