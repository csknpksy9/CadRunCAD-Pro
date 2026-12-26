"""Tabs, mitred and swept flanges, unbending and bending back, ripped corners, cuts square to the sheet, and work on corners."""
import math

import cad_engine
import pytest
from test_parametric import PI, F, circle, one, rect, sketch
from test_sheet import E, K, PLATE, TOP, flat

line = lambda i, a, b: {"id": i, "t": "line", "p1": a, "p2": b}  # noqa: E731
TRAY = PLATE + [F("f", "smflange", refs=[E(i) for i in range(4)], h=20, angle=90, r=2)]
ANGLE = PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=90, r=3)]
allow = lambda a, r, t=2: math.radians(a) * (r + K * t)  # noqa: E731


def test_tab():
    f = PLATE + [sketch("q", TOP, *rect(95, 20, 120, 40)), F("t", "smtab", sketch="q")]
    assert one(f)["volume"] == pytest.approx((6000 + 400) * 2) and flat(f)["w"] == pytest.approx(120)
    one(PLATE + [sketch("q", TOP, *rect(110, 20, 120, 40)), F("t", "smtab", sketch="q")], ["t"])
    one(PLATE + [sketch("q", TOP, *rect(10, 20, 20, 40)), F("t", "smtab", sketch="q")], ["t"])


@pytest.mark.parametrize("angle", [90, 60, 120])
@pytest.mark.parametrize("flip", [0, 1])
def test_where_a_flange_stands(angle, flip):
    x = {}
    for pos in ("inside", "outside"):
        f = PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=angle, r=3, pos=pos, flip=flip)]
        b = one(f)
        q = flat(f)
        x[pos] = b["bbox"][3]
        lean = math.tan(math.radians(min(angle, 90)) / 2)
        trim = (5 if pos == "inside" else 3) * lean
        assert q["w"] == pytest.approx(100 - trim + allow(angle, 3) + 30 - 5 * lean, abs=1e-3)
    if angle == 90:
        assert x == {"inside": pytest.approx(100, abs=1e-3), "outside": pytest.approx(102, abs=1e-3)}


def test_flanges_all_round_that_stay_inside():
    f = PLATE + [F("f", "smflange", refs=[E(i) for i in range(4)], h=20, angle=90, r=2, pos="inside")]
    assert one(f)["bbox"] == pytest.approx([0, 0, 0, 100, 60, 20], abs=1e-3)
    assert len(flat(f)["bends"]) == 4
    short = PLATE + [F("f", "smflange", refs=[E(1)], h=20, angle=90, r=2, pos="inside", g0=10, g1=10)]
    assert one(short)["bbox"][3] == pytest.approx(100, abs=1e-3) and len(flat(short)["bends"]) == 1


@pytest.mark.parametrize("p,bends,high", [({"kind": "L"}, 1, 20), ({"kind": "C", "w": 10}, 2, 20), ({"kind": "Z", "w": 10}, 2, 20), ({"kind": "L", "angle": 60}, 1, None)])
def test_miter_flange(p, bends, high):
    for edges in ([1], [1, 2], [0, 1, 2], [0, 1, 2, 3]):
        f = PLATE + [F("m", "smmiter", refs=[E(i) for i in edges], h=20, r=2, gap=0.5, **p)]
        b = one(f)
        assert len(flat(f)["bends"]) == bends * len(edges)
        if high:
            assert b["bbox"][5] == pytest.approx(high, abs=1e-3)
        low = flat(f, {"f": "p/start"})  # both sides of the sheet have the same outline
        assert one(f + [F("z", "smflat", face=TOP, k=K)])["volume"] == pytest.approx(one(f + [F("z", "smflat", face={"f": "p/start"}, k=K)])["volume"], rel=1e-5) and low["w"]
    down = one(PLATE + [F("m", "smmiter", refs=[E(1), E(2)], h=20, r=2, flip=1, **p)])
    assert down["bbox"][5] == pytest.approx(2, abs=1e-3) and down["bbox"][2] < -10


def test_miter_flange_stands_where_asked():
    for pos, x in (("inside", 100), ("outside", 102), ("out", 104)):
        f = PLATE + [F("m", "smmiter", refs=[E(1), E(2)], h=20, r=2, gap=0.5, pos=pos, kind="L")]
        assert one(f)["bbox"][3] == pytest.approx(x, abs=1e-3)
        assert len(flat(f)["bends"]) == 2


def test_miter_flange_from_a_drawn_profile():
    prof = sketch("q", {"std": "XZ"}, line("a", [100, 2], [115, 2]), line("b", [115, 2], [115, 25]), line("c", [115, 25], [130, 25]))
    f = PLATE + [prof, F("m", "smmiter", refs=[E(1), E(2)], r=2, gap=0.5, sketch="q")]
    b = one(f)
    assert len(flat(f)["bends"]) == 4 and b["bbox"][3] == pytest.approx(130, abs=1e-3)
    up = sketch("q", {"std": "XZ"}, line("a", [100, 2], [100, 25]))
    f = PLATE + [up, F("m", "smmiter", refs=[E(1)], r=2, sketch="q")]
    assert one(f)["bbox"][3] == pytest.approx(102, abs=1e-3) and len(flat(f)["bends"]) == 1
    one(PLATE + [sketch("q", {"std": "XY"}, line("a", [100, 2], [100, 25])), F("m", "smmiter", refs=[E(1)], r=2, sketch="q")], ["m"])


def test_swept_flange():
    prof = sketch("q", {"std": "XZ"}, line("a", [0, 0], [30, 0]), line("b", [30, 0], [30, 20]))
    path = sketch("w", {"std": "XY"}, line("a", [0, 0], [0, 80]))
    b = one([prof, path, F("s", "smswept", sketch="q", path="w", t=2, r=3)])
    assert b["bbox"][4] == pytest.approx(80, abs=1e-3)
    top = next({"f": q["f"]} for q in b["faces"] if q["t"] == "plane" and abs(q["fr"]["n"][2]) > 0.99 and q["p"][0] < 20)
    assert len(flat([prof, path, F("s", "smswept", sketch="q", path="w", t=2, r=3)], top)["bends"]) == 1
    curved = sketch("w", {"std": "XY"}, {"id": "a", "t": "arc", "c": [-100, 0], "r": 100, "a0": 0, "a1": 1})
    assert one([prof, curved, F("s", "smswept", sketch="q", path="w", t=2, r=3)])["solid"]


# ---------- unbending ----------

@pytest.mark.parametrize("base", [ANGLE, TRAY, PLATE + [F("f", "smhem", refs=[E(1)], kind="open", h=10, gap=2)]])
def test_unfold_and_fold_again(base):
    was = one(base)
    u = base + [F("u", "smunfold", face=TOP, k=K)]
    laid = one(u)
    assert laid["bbox"][5] - laid["bbox"][2] == pytest.approx(2, abs=1e-4)
    back = one(u + [F("d", "smfold")])
    assert back["volume"] == pytest.approx(was["volume"], rel=1e-5) and back["bbox"] == pytest.approx(was["bbox"], abs=1e-3)
    assert {q["f"] for q in back["faces"]} == {q["f"] for q in was["faces"]}
    one(base + [F("d", "smfold")], ["d"])


def test_a_cut_across_a_bend_made_flat():
    f = ANGLE + [F("u", "smunfold", face=TOP, k=K), sketch("q", TOP, circle(103, 30, 8)), F("c", "extrude", sketch="q", op="cut", end="sym", h=50)]
    assert one(f + [F("d", "smfold")])["solid"]
    q = flat(f + [F("d", "smfold")])
    assert len({round(b["p1"][0], 3) for b in q["bends"]}) == 1  # the hole leaves two pieces of one bend
    want = ((100 + allow(90, 3) + 25) * 60 - PI * 64) * 2
    assert one(f)["volume"] == pytest.approx(want, rel=1e-6)
    # bent and laid flat again it still has the same round hole
    assert one(f + [F("d", "smfold"), F("z", "smflat", face=TOP, k=K)])["volume"] == pytest.approx(want, rel=1e-4)


def test_only_the_chosen_bend_opens():
    f = ANGLE + [F("g", "smflange", refs=[{"e": ["f/0/end", "f/0/wall/in"], "i": 0, "n": 1}], h=15, angle=90, r=3)]
    whole = flat(f)["w"]
    b = one(f + [F("u", "smunfold", face=TOP, k=K, refs=[{"f": "f/0/bend/in"}])])
    assert b["bbox"][5] > 10 and b["bbox"][3] > 125
    b = one(f + [F("u", "smunfold", face=TOP, k=K, refs=[{"f": "g/0/bend/out"}])])
    assert b["bbox"][5] > 35
    b = one(f + [F("u", "smunfold", face=TOP, k=K)])
    assert b["bbox"][3] == pytest.approx(whole, abs=1e-3)
    r = one(f + [F("u", "smunfold", face=TOP, k=K), F("d", "smfold")])
    assert r["bbox"] == pytest.approx(one(f)["bbox"], abs=1e-3)


# ---------- a hollowed block made into a sheet ----------

BOX = [sketch("s", {"std": "XY"}, *rect(0, 0, 80, 50)), F("e", "extrude", sketch="s", h=30, op="new"), F("h", "shell", t=2, refs=[{"f": "e/end"}])]
CORNER = lambda i: {"e": sorted([f"e/s/l{i}", f"e/s/l{(i + 1) % 4}"]), "i": 0, "n": 1}  # noqa: E731


@pytest.mark.parametrize("way", ["a", "b", "both"])
def test_ripped_box_with_bends(way):
    f = BOX + [F("r", "smrip", refs=[CORNER(i) for i in range(4)], gap=0.4, way=way)]
    one(f)
    f += [F("b", "sminsert", face={"f": "e/start"}, r=1.5)]
    b = one(f)
    assert b["bbox"] == pytest.approx([0, 0, 0, 80, 50, 30], abs=1e-2)
    q = flat(f, {"f": "e/start"})
    assert len(q["bends"]) == 4
    side = 26.5 + allow(90, 1.5) + 0
    assert q["w"] == pytest.approx(80 - 7 + 2 * side, abs=1e-2)


def test_bends_without_ripping_first():
    q = flat(BOX + [F("b", "sminsert", face={"f": "e/start"}, r=2)], {"f": "e/start"})
    assert len(q["bends"]) == 4
    solid = BOX[:2] + [F("b", "sminsert", face={"f": "e/start"}, r=2)]
    one(solid, ["b"])


# ---------- cuts square to the sheet ----------

def test_normal_cut():
    f = PLATE + [F("f", "smflange", refs=[E(1)], h=40, angle=45, r=3)]
    c = sketch("q", {"std": "XY", "d": 60}, *rect(110, 20, 118, 40))
    a, b = one(f + [c, F("n", "smnormal", sketch="q")]), one(f)
    # the opening in the slanted wall: as wide as seen from above, plus what the thickness hides from either side
    assert b["volume"] - a["volume"] == pytest.approx(20 * 2 * (8 * math.sqrt(2) + 2), rel=1e-3)
    q = flat(f + [c, F("n", "smnormal", sketch="q")])
    assert len(q["curves"]) == 8
    over = sketch("q", {"std": "XY", "d": 60}, *rect(90, 20, 118, 40))
    assert one(f + [over, F("n", "smnormal", sketch="q")])["solid"] and len(flat(f + [over, F("n", "smnormal", sketch="q")])["curves"]) == 8
    plain = sketch("q", {"std": "XY"}, circle(50, 30, 5))
    assert one(PLATE + [plain, F("n", "smnormal", sketch="q")])["volume"] == pytest.approx(12000 - PI * 50, rel=1e-6)


# ---------- work on the bent sheet ----------

def ends_of(b, *n):
    """The narrow ends of the walls, facing n."""
    return [{"f": q["f"], "i": q["i"], "n": q["n"], "p": q["p"]} for q in b["faces"] if q["t"] == "plane" and q["f"].startswith("f/") and q["fr"]["n"] == pytest.approx(n, abs=1e-6)]


def test_welded_corner():
    b = one(TRAY)
    A = min(ends_of(b, 1, 0, 0), key=lambda q: q["p"][1])
    B = min((q for q in ends_of(b, 0, -1, 0) if q["p"][0] > 99), key=lambda q: abs(q["p"][1]))
    for r in (0, 1.5):
        f = TRAY + [F("w", "smweld", refs=[A, B], r=r)]
        w = one(f)
        assert w["volume"] - b["volume"] == pytest.approx((4 * 4 - 2 * 2 - (1 - PI / 4) * r * r) * 16, rel=1e-3)
        assert flat(f)["w"] == pytest.approx(flat(TRAY)["w"], abs=1e-3) and len(flat(f)["bends"]) == 4
    one(TRAY + [F("w", "smweld", refs=[A, A])], ["w"])


def test_broken_corners():
    v = 12000
    assert one(PLATE + [F("k", "smbreak", refs=[TOP], d=5)])["volume"] == pytest.approx(v - 4 * 12.5 * 2)
    assert one(PLATE + [F("k", "smbreak", refs=[TOP], d=5, kind="round")])["volume"] == pytest.approx(v - 4 * 25 * (1 - PI / 4) * 2)
    assert one(PLATE + [F("k", "smbreak", refs=[{"e": ["p/s/l0", "p/s/l1"], "i": 0, "n": 1}], d=5)])["volume"] == pytest.approx(v - 25)
    L = [sketch("s", {"std": "XY"}, line("a", [0, 0], [60, 0]), line("b", [60, 0], [60, 20]), line("c", [60, 20], [20, 20]), line("d", [20, 20], [20, 50]), line("e", [20, 50], [0, 50]), line("f", [0, 50], [0, 0])), F("p", "smbase", sketch="s", t=2)]
    base = one(L)["volume"]
    assert one(L + [F("k", "smbreak", refs=[TOP], d=2)])["volume"] == pytest.approx(base - 5 * 4)
    assert one(L + [F("k", "smbreak", refs=[TOP], d=2, which="in")])["volume"] == pytest.approx(base + 4)
    wall = one(TRAY + [F("k", "smbreak", refs=[{"f": "f/1/wall/out"}], d=4)])
    assert one(TRAY)["volume"] - wall["volume"] == pytest.approx(2 * 8 * 2, rel=1e-6)


@pytest.mark.parametrize("kind", ["round", "square", "obround"])
def test_corner_reliefs(kind):
    f = TRAY + [F("r", "smrelief", face=TOP, kind=kind, d=4, l=8)]
    assert one(f)["volume"] < one(TRAY)["volume"] and len(flat(f)["bends"]) == 4


@pytest.mark.parametrize("kind", ["tri", "round", "rect"])
def test_bend_notches(kind):
    f = ANGLE + [F("n", "smnotch", refs=[{"f": "f/0/bend/out"}], kind=kind, w=1.5, d=1.5)]
    lost = one(ANGLE)["volume"] - one(f)["volume"]
    assert 1 < lost < 2 * 1.5 * 1.5 * 2.2
    assert len(flat(f)["bends"]) == 1 and len(flat(f)["curves"]) > 6
    assert one(TRAY + [F("n", "smnotch", refs=[TOP], kind=kind, w=1, d=1)])["solid"]


@pytest.mark.parametrize("angle", [90, 60, 120])
def test_gusset(angle):
    base = PLATE + [F("f", "smflange", refs=[E(1)], h=40, angle=angle, r=3)]
    f = base + [F("g", "smgusset", refs=[{"f": "f/0/bend/in"}], a=15, w=10, n=2)]
    b = one(f)
    assert len(b["faces"]) > len(one(base)["faces"]) + 8
    assert flat(f)["w"] == pytest.approx(flat(base)["w"], abs=1e-3) and len(flat(f)["curves"]) == 4
    one(base + [F("g", "smgusset", refs=[{"f": "f/0/bend/in"}], a=15, w=3)], ["g"])


def test_a_hole_made_after_a_gusset_stays_in_the_flat_pattern():
    f = ANGLE + [F("g", "smgusset", refs=[{"f": "f/0/bend/in"}], a=12, w=8), F("h", "hole", face=TOP, u=30, v=30, d=10)]
    assert [round(c["r"], 3) for c in flat(f)["curves"] if c["t"] == "circle"] == [5]


def test_tabs_and_slots():
    wall = [sketch("s2", {"std": "XZ", "d": -30}, *rect(10, -40, 90, 0)), F("w", "extrude", sketch="s2", h=2, op="new")]
    r = cad_engine.build(PLATE + wall + [F("t", "smtabslot", edge={"f": "w/s/l2"}, face={"f": "p/start"}, n=3, l=8, c=0.2)])
    assert not r["errors"]
    v = {b["id"]: b["volume"] for b in r["bodies"]}
    assert v["w"] == pytest.approx(80 * 40 * 2 + 3 * 8 * 2 * 2) and v["p"] == pytest.approx(12000 - 3 * 8.4 * 2.4 * 2)
    r = cad_engine.build(PLATE + wall + [F("t", "smtabslot", edge={"f": "w/s/l2"}, face={"f": "p/start"}, n=30, l=8, c=0.2)])
    assert [e["id"] for e in r["errors"]] == ["t"]


def test_vent():
    s = sketch("q", TOP, circle(50, 30, 20))
    b = one(PLATE + [s, F("v", "smvent", sketch="q", ribs=0)])
    assert b["volume"] == pytest.approx(12000 - PI * 400 * 2, rel=1e-6)
    ribs = one(PLATE + [s, F("v", "smvent", sketch="q", ribs=1, w=4, angle=30)])
    area = PI * 400 - 2 * (2 * math.sqrt(400 - 4) + 400 * math.asin(0.1))
    assert ribs["volume"] == pytest.approx(12000 - 2 * area, rel=1e-5)
    f = PLATE + [s, F("v", "smvent", sketch="q", ribs=3, w=2, rings=1, rw=2, r=0.5)]
    assert one(f)["volume"] > ribs["volume"] and len(flat(f)["curves"]) > 20
    own = sketch("q", TOP, *rect(20, 10, 80, 50), line("k", [20, 30], [80, 30]))
    assert one(PLATE + [own, F("v", "smvent", sketch="q", ribs=0, w=4)], ())["volume"] == pytest.approx(12000 - 2 * 60 * 36, rel=1e-6)


def test_cross_break():
    f = TRAY + [F("x", "smcross", face=TOP, angle=2, r=3)]
    assert one(f)["volume"] == pytest.approx(one(TRAY)["volume"])
    q = flat(f)
    assert [b["angle"] for b in q["bends"] if b.get("cross")] == [2, 2] and len(q["bends"]) == 6
    a = next(b for b in q["bends"] if b.get("cross"))
    assert math.dist(a["p1"], a["p2"]) == pytest.approx(math.hypot(100, 60), abs=1e-3)
    assert len(cad_engine.build(f)["paths"]["x"]) == 5


def test_flanges_one_after_another_round_a_corner():
    f = PLATE + [F("f", "smflange", refs=[E(1)], h=20, angle=90, r=2), F("g", "smflange", refs=[E(0)], h=20, angle=90, r=2)]
    assert len(flat(f)["bends"]) == 2 and one(f)["volume"] == pytest.approx(one(PLATE + [F("f", "smflange", refs=[E(0), E(1)], h=20, angle=90, r=2)])["volume"])
    f = PLATE + [F("m", "smmiter", refs=[E(1), E(2), E(3)], kind="C", h=20, w=8, r=2, gap=0.5), F("f", "smflange", refs=[E(0)], h=18, angle=90, r=2, pos="inside", g0=5, g1=5)]
    assert len(flat(f)["bends"]) == 7


def test_notches_beside_gussets_stay_at_the_ends_of_the_bend():
    f = ANGLE + [F("g", "smgusset", refs=[{"f": "f/0/bend/out"}], a=12, w=8, n=2)]
    p, q = one(f), one(f + [F("n", "smnotch", refs=[{"f": "f/0/bend/out"}], kind="rect", w=1.5, d=1)])
    alone = one(ANGLE)["volume"] - one(ANGLE + [F("n", "smnotch", refs=[{"f": "f/0/bend/out"}], kind="rect", w=1.5, d=1)])["volume"]
    assert p["volume"] - q["volume"] == pytest.approx(alone, abs=0.01)
