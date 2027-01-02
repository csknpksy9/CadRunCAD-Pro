"""Tool paths: the stock is cut with them on a grid and compared with the part; programs are read back and compared with the paths."""
import base64
import math
import re
import struct

import numpy as np
import pytest
import shapely
from cam_check import Block
from test_parametric import F, circle, rect, sketch

import cam.job as J
from cam import pbq, post
from cam.holes import refs
from cam.path import arc_points
from cam.turn import Turn, seats, sized, upper

PART = [
    sketch("s1", {"std": "XY"}, rect(0, 0, 100, 60)), F("e1", "extrude", sketch="s1", h=20, op="new"),
    sketch("s2", {"f": "e1/end"}, rect(20, 15, 60, 45, "p")), F("e2", "extrude", sketch="s2", h=8, op="cut"),
    F("h1", "hole", face={"f": "e1/end"}, u=80, v=30, d=8), F("h2", "hole", face={"f": "e1/end"}, u=80, v=45, d=5, depth=10, tip=118),
    sketch("s3", {"f": "e1/end"}, circle(40, 30, 6, "i")), F("e3", "extrude", sketch="s3", h=8, op="add", flip=1),
]
DOME = [sketch("s1", {"std": "XY"}, rect(0, 0, 40, 40)), F("e1", "extrude", sketch="s1", h=8, op="new"), F("sp", "sphere", r=14, x=20, y=20, z=6), F("b", "boolean", op="union", target="e1", tools=["sp"])]
MILL = {"id": "s", "name": "Bağlama 1", "kind": "mill", "org": {"x": -1, "y": -1, "z": "part"}}
TOOLS = [
    {"id": "f50", "n": 1, "k": "face", "d": 50}, {"id": "e10", "n": 2, "k": "flat", "d": 10}, {"id": "e6", "n": 3, "k": "flat", "d": 6}, {"id": "b6", "n": 4, "k": "ball", "d": 6},
    {"id": "r8", "n": 5, "k": "bull", "d": 8, "rc": 1}, {"id": "d8", "n": 6, "k": "drill", "d": 8, "ang": 118}, {"id": "e4", "n": 7, "k": "flat", "d": 4}, {"id": "c10", "n": 8, "k": "chamfer", "d": 10, "ang": 90}, {"id": "tap", "n": 9, "k": "tap", "d": 6, "pitch": 1},
    {"id": "tm", "n": 10, "k": "tmill", "d": 6, "pitch": 1.25},
]
BY = {t["id"]: t for t in TOOLS}


def op(i, k, tool, **p):
    return {"id": i, "k": k, "tool": tool, "f": 600, "fz": 200, "s": 3000, **p}


def feature(kind, part=PART):
    return [f for f in J.recognise(part, MILL)["features"] if f["k"] == kind]


def floor():
    return feature("pocket")[0]["refs"]


def cut(part, ops, setup=MILL, c=0.5):
    r = J.compute(part, setup, ops, TOOLS)
    assert "error" not in r
    b = Block(J.job_of(part, setup)[1], c)
    for o in ops:
        q = r["ops"][o["id"]]
        assert "error" not in q, q
        b.cut(q["moves"], BY[o["tool"]])
        assert b.hit[0] < 0.01, f"{o['k']}: rapid move through material at {b.hit}"
    return b, r


def inside(b, x0, y0, x1, y1):
    P = b.P.reshape(*b.H.shape, 2)
    return (P[..., 0] > x0) & (P[..., 0] < x1) & (P[..., 1] > y0) & (P[..., 1] < y1)


def test_what_there_is_to_machine():
    f = J.recognise(PART, MILL)["features"]
    assert sorted(q["k"] for q in f) == ["hole", "hole", "outline", "pocket", "top"]
    a, b = sorted(feature("hole"), key=lambda h: h["d"])
    assert (a["d"], a["depth"], a["through"], b["d"], b["through"]) == pytest.approx((5, 10, False, 8, True))
    p = feature("pocket")[0]
    assert (p["z"], p["h"], p["corner"]) == (pytest.approx(-8), pytest.approx(8), None)
    assert [q["k"] for q in J.recognise(DOME, MILL)["features"] if q["k"] == "surface"] == ["surface"]


def test_a_part_from_face_to_holes():
    b, r = cut(PART, [
        op("a", "face", "f50", ap=2, ae=35), op("b", "pocket", "e10", refs=floor(), ap=3, ae=4, allow=0.3),
        op("c", "contour", "e6", refs=floor(), ap=8, entry="plunge"), op("d", "contour", "e10", ap=5, below=0.5),
        op("e", "helix", "e4", refs=[q for h in feature("hole") if h["d"] == 8 for q in h["refs"]], ap=1),
    ])
    assert b.gouge() < 0.01
    d = b.left()
    assert d[inside(b, 0, 0, 104, 64) & ~inside(b, 78, 43, 88, 52) & ~inside(b, 20, 15, 64, 49)].max() < 0.05  # but for the small hole and the pocket corners
    assert d[inside(b, 26, 21, 58, 43)].max() < 0.02
    assert all(q["time"] > 0 for q in r["ops"].values())


@pytest.mark.parametrize("tool,p", [("e10", {"ae": 5}), ("e10", {"ae": 8}), ("e10", {"ae": 7, "pattern": "zigzag", "dir": 30}), ("r8", {"ae": 4}), ("b6", {"ae": 2, "ap": 1})])
def test_roughing_clears_all_that_the_tool_can_reach(tool, p):
    b, _ = cut(PART, [op("a", "rough", tool, **{"ap": 4, **p})])
    assert b.gouge() < 0.01
    d = b.left()[inside(b, 0, 0, 18, 64)]
    assert d.max() < {"e10": 0.02, "r8": 1.0, "b6": 2.6}[tool]  # the round of the tool stays at the foot of the wall
    assert BY[tool]["k"] != "flat" or b.left()[inside(b, 28, 22, 34, 42)].max() < 0.02


def test_a_smaller_tool_takes_only_what_the_larger_one_left():
    big, small = op("a", "rough", "f50", ap=5, ae=20), op("b", "rough", "e10", ap=5, ae=5)
    _, whole = cut(PART, [small])
    b, rest = cut(PART, [big, {**small, "rest": 1}])
    assert b.gouge() < 0.01
    assert rest["ops"]["b"]["cut"] < 0.8 * whole["ops"]["b"]["cut"]
    assert b.left()[inside(b, 28, 22, 34, 42)].max() < 0.02


def test_low_part_beside_a_high_one_has_no_walls():
    two = [F("b", "box", l=60, w=40, h=20, x=0, y=0, z=0), F("c", "box", l=40, w=30, h=10, x=200, y=0, z=0)]
    step = [q for q in J.recognise(two, MILL)["features"] if q["k"] == "step"]
    assert len(step) == 1 and step[0]["bare"]
    assert not any(q.get("bare") for q in J.recognise(DOME, MILL)["features"])


def test_freeform_surface():
    s = {**MILL, "stock": {"side": 1, "top": 1}}
    z = -26.0  # the top of the plate under the dome of 40 x 40
    z = [q for q in J.recognise(DOME, s)["features"] if q["k"] == "step"][0]["z"]
    b, _ = cut(DOME, [op("a", "rough", "e10", ap=2, ae=5, allow=0.3, allowz=0.3, bot=z), op("b", "parallel", "b6", ae=0.4, bot=z), op("c", "waterline", "b6", ap=0.4, a0=45, bot=z)], s, 0.35)
    assert b.gouge() < 0.04  # measured upright, on slopes of almost 90 degrees
    d = b.left()
    P = b.P.reshape(*b.H.shape, 2)
    r = np.hypot(P[..., 0] - 21, P[..., 1] - 21)
    assert d[r < 8].max() < 0.03 and d[r < 12].max() < 0.12


def test_finishing_goes_down_rapidly_only_where_roughing_has_cleared():
    z = [q for q in J.recognise(DOME, MILL)["features"] if q["k"] == "step"][0]["z"]
    fine = op("b", "parallel", "b6", ae=1.5, bot=z, a1=55)  # many separate rows
    cut(DOME, [op("a", "rough", "e10", ap=7, ae=5, allow=0.3, bot=z), fine], c=0.35)
    b, _ = cut(DOME, [fine], c=0.35)
    assert b.gouge() < 0.04


def test_a_tool_that_does_not_fit_says_so():
    r = J.compute(PART, MILL, [op("a", "pocket", "f50", refs=floor(), ap=2, ae=20), op("b", "helix", "e10", refs=feature("hole")[0]["refs"]), op("c", "pocket", "e10", refs=[{"f": "gone/x"}])], TOOLS)["ops"]
    assert "sığmıyor" in r["a"]["error"] and "frezeleyemez" in r["b"]["error"] and "modelde yok" in r["c"]["error"]


def test_chamfer_keeps_its_width():
    g = [{"e": e["e"], "i": e["i"], "n": e["n"], "p": e["p"]} for e in J.cad_engine.build(PART)["bodies"][0]["edgeGroups"] if abs(e["p"][2] - 20) < 1e-6 and ("s1" in str(e["e"]) or (e["p"][0] in (0, 100) or e["p"][1] in (0, 60)))]
    assert len(g) == 4
    b, _ = cut(PART, [op("a", "chamfer", "c10", refs=g, w=1)], {**MILL, "stock": {"side": 0, "top": 0}}, 0.25)
    d = -b.left()
    P = b.P.reshape(*b.H.shape, 2)
    edge = np.minimum.reduce([P[..., 0], 100 - P[..., 0], P[..., 1], 60 - P[..., 1]])
    assert d[edge > 1.05].max() < 0.02 or d[(edge > 1.05) & (edge < 3)].max() < 0.02
    assert d[(edge > 0) & (edge < 0.2)].min() == pytest.approx(0.9, abs=0.12)


def test_an_operation_from_below():
    s = {**MILL, "flip": 1}
    f = J.recognise(PART, s)["features"]
    assert [q["k"] for q in f if q["k"] == "pocket"] == [] and len([q for q in f if q["k"] == "hole"]) == 1


# ---------- turning ----------

def shaft():
    P = [(0, 0), (25, 0), (25, 20), (20, 25), (20, 40), (17, 40), (17, 45), (20, 45), (20, 58), (15, 58), (15, 79), (14, 80), (5, 80), (5, 50), (0, 50)]
    return [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


LATHE = {"id": "t", "kind": "turn", "name": "Torna", "stock": {"side": 2.5, "top": 2, "low": 20}}
CUTTERS = [{"id": "cn", "n": 1, "k": "tod", "rc": 0.8, "ang": 80, "lead": 5}, {"id": "vn", "n": 2, "k": "tod", "rc": 0.4, "ang": 35, "lead": 3}, {"id": "gr", "n": 3, "k": "groove", "w": 3, "rc": 0.2},
           {"id": "dr", "n": 4, "k": "drill", "d": 9.8}, {"id": "bo", "n": 5, "k": "tid", "rc": 0.4, "ang": 55, "lead": 3}, {"id": "th", "n": 6, "k": "thread"}]
TURNING = [
    {"id": "1", "k": "tface", "tool": "cn", "ap": 1, "f": 0.2, "vc": 200}, {"id": "2", "k": "trough", "tool": "cn", "ap": 2, "allow": 0.4, "f": 0.25, "vc": 200}, {"id": "3", "k": "tfinish", "tool": "vn", "f": 0.1, "vc": 250},
    {"id": "4", "k": "groove", "tool": "gr", "z0": -40, "z1": -35, "f": 0.08, "vc": 120}, {"id": "5", "k": "tdrill", "tool": "dr", "bot": -30, "f": 0.15, "s": 1500, "q": 5},
    {"id": "6", "k": "bore", "tool": "bo", "pilot": 9.8, "bot": -30, "ap": 1, "f": 0.1, "vc": 120}, {"id": "7", "k": "borefin", "tool": "bo", "pilot": 9.8, "bot": -30, "f": 0.1, "vc": 120},
]


def lathe_points(moves):
    out, at = [], None
    for m in moves:
        for p in arc_points(m, at, True) if m[0] in (2, 3) else [tuple(m[1:4])]:
            if at:
                out.append((m[0] == 0, (at[2], at[0]), (p[2], p[0])))
            at = p
    return out


def test_turning_leaves_the_part_and_nothing_else():
    f = {q["k"]: q for q in J.recognise(shaft(), LATHE)["features"]}
    assert (f["groove"]["z0"], f["groove"]["z1"], f["groove"]["d"]) == pytest.approx((-40, -35, 34)) and f["inside"]["d"] == pytest.approx(10)
    r = J.compute(shaft(), LATHE, TURNING, CUTTERS)["ops"]
    job, tools = J.job_of(shaft(), LATHE)[1], {t["id"]: t for t in CUTTERS}
    part, raw = job.turned()["g"], shapely.box(-100, 0, 2, 27.5)
    for o in TURNING:
        assert "error" not in r[o["id"]], r[o["id"]]
        t = Turn(job, o, tools[o["tool"]])
        if o["k"] == "groove":
            shape = np.array([(0, 0), (3, 0), (3, 50), (0, 50)])
        elif o["k"] == "tdrill":
            shape = np.array([(0, -4.9), (0, 4.9), (50, 4.9), (50, -4.9)])
        else:
            shape = (t.insert() + t.rn) * [1, t.s]
            shape = np.array(shapely.convex_hull(shapely.multipoints(shape)).exterior.coords) if t.s > 0 else np.array(shapely.convex_hull(shapely.multipoints(shape)).intersection(shapely.box(-50, -9, 60, 50)).exterior.coords)
        for rapid, a, b in lathe_points(r[o["id"]]["moves"]):
            w = shapely.convex_hull(shapely.multipoints(np.vstack([shape + a, shape + b])))
            assert w.intersection(part).area < 2e-2, f"{o['k']} cuts into the part"
            assert not rapid or w.intersection(raw).area < 0.05, f"{o['k']}: rapid move through material from {a} to {b}"
            raw = raw.difference(w)
    left = raw.intersection(shapely.box(-79.9, 0, 5, 50)).difference(part.buffer(0.02))
    assert left.area < 0.6 and left.buffer(-0.1).is_empty


def test_every_diameter_at_the_middle_of_its_own_tolerance():
    found = {q["k"]: q for q in J.recognise(shaft(), LATHE)["features"]}
    job = J.job_of(shaft(), LATHE)[1]
    S = {(round(q["z1"]), q["hollow"]): (2 * q["r0"], refs(job)[q["k"]]) for q in seats(job)}
    assert len(found["outside"]["rounds"]) == 5 and len(found["inside"]["rounds"]) == 1
    want = {(-1, False): 0.00425, (-22, False): -0.004, (-35, False): -0.05, (-40, False): 0.003, (0, True): 0.0075}  # by the front end of the face
    sizes = [{"refs": [S[k][1]], "a": a} for k, a in want.items()]
    ops = [{**o, **({"sizes": sizes} if o["k"] in ("tfinish", "borefin", "groove") else {})} for o in TURNING]
    r = J.compute(shaft(), LATHE, ops, CUTTERS)["ops"]
    assert not any("error" in q or q["notes"] for q in r.values()), r
    levels = {round(a[1], 4) for o in r.values() for rapid, a, b in lathe_points(o["moves"]) if not rapid and abs(a[1] - b[1]) < 2e-4 and abs(a[0] - b[0]) > 1}  # 15.00425 may be 15.0042 at one end and 15.0043 at the other
    for k, a in want.items():
        d = S[k][0] / 2
        assert any(abs(q - (d + a)) < 2e-4 for q in levels), (k, d + a, sorted(levels))
    # what has no tolerance stays, and so do the shoulders
    g0, (g, ok) = job.turned()["g"], sized(job, sizes)
    assert ok and g.bounds[0] == g0.bounds[0] and g.bounds[2] == g0.bounds[2] and upper(g, -70) == pytest.approx(25)
    assert g.symmetric_difference(g0).area < 2.2
    gone = J.compute(shaft(), LATHE, [{**TURNING[2], "sizes": [{"refs": [{"f": "r/yok", "i": 0}], "a": 0.01}]}], CUTTERS)["ops"]["3"]
    assert "bulunamadı" in gone["notes"][0]
    for cam in ({"tools": CUTTERS, "post": "mazatrol", "mat": "Çelik"}, PBQ, {"tools": CUTTERS, "post": "fanuc"}):  # the shape of a unit, and plain moves
        t = J.program(shaft(), cam, [{**LATHE, "ops": ops[:4]}])["files"][0]["text"]
        assert all(re.search(rf"(?<!\d){d}(?!\d)", t) for d in (r"30\.00(?:85|9)", r"39\.992", r"40\.006", r"33\.9")), t


def test_lengths_at_the_middle_of_their_tolerances():
    job = J.job_of(stepped(), LATHE)[1]
    g0 = job.turned()["g"]
    top = g0.bounds[2]
    lens = [{"refs": [{"f": "r/s/" + k, "i": 0, "n": 1, "p": [0, 0, 0]}], "a": a} for k, a in (("q3", 0.05), ("q6", -0.1))]
    g, ok = sized(job, None, lens)
    assert ok
    Z0, Z1 = (sorted({round(c[0] - top, 3) for q in shapely.get_parts(x) for c in q.exterior.coords}) for x in (g0, g))
    moved = {round(b - a, 3) for a, b in zip(Z0, Z1)}
    assert len(Z0) == len(Z1) and {0.05, -0.1} <= moved and Z0[0] == Z1[0] and Z0[-1] == Z1[-1], (Z0, Z1)
    assert g.symmetric_difference(g0).area < 1.5  # radii stay
    assert not sized(job, None, [{"refs": [{"f": "r/yok", "i": 0}], "a": 0.1}])[1]


def stepped():
    P = [(0, 0), (14, 0), (15, 1), (15, 40), (19, 40), (20, 41), (20, 140), (17.5, 140), (17.5, 200), (15, 200), (15, 239), (14, 240), (0, 240)]
    return [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


@pytest.mark.parametrize("w", [3, 5])
def test_a_shoulder_towards_the_chuck_comes_out_square(w):
    setup, cutters = {**LATHE, "stock": {"side": 3, "top": 2, "low": 10}}, [{**t, "w": w} if t["id"] == "gr" else t for t in CUTTERS]
    found = [q for q in J.recognise(stepped(), setup)["features"] if q["k"] == "behind"]
    assert len(found) == 1 and found[0]["z"] == pytest.approx(-200, abs=0.05) and found[0]["d"] == pytest.approx(30, abs=0.05)
    back = {"id": "b", "k": "tback", "tool": "gr", "allow": 0.3, "f": 0.08, "vc": 120}
    job, tools = J.job_of(stepped(), setup)[1], {t["id"]: t for t in cutters}
    part = job.turned()["g"]

    def standing(ops):
        r, raw = J.compute(stepped(), setup, ops, cutters)["ops"], shapely.box(-250, 0, 2, 23)
        for o in ops:
            assert "error" not in r[o["id"]], r[o["id"]]
            shape = Turn(job, o, tools[o["tool"]]).body()
            for rapid, a, b in lathe_points(r[o["id"]]["moves"]):
                sweep = shapely.convex_hull(shapely.multipoints(np.vstack([shape + a, shape + b])))
                assert sweep.buffer(-0.21).intersection(part).area < 2e-2, f"{o['k']} cuts into the part"  # the corners of the insert are round
                assert not rapid or sweep.intersection(raw).area < 0.05, f"{o['k']}: rapid move through material from {a} to {b}"
                raw = raw.difference(sweep)
        return raw.intersection(shapely.box(-239, 0, 5, 50)).difference(part.buffer(0.02)), r

    left, r = standing(TURNING[:3])
    left = max(getattr(left, "geoms", [left]), key=lambda q: q.area)
    assert left.bounds == pytest.approx((-203.2, 15, -200, 19), abs=0.1) and "konik" in r["3"]["notes"][0]  # the cone, and it is said
    left, r = standing([*TURNING[:2], back, TURNING[2]])
    assert left.area < 0.1 and not r["3"]["notes"]


def test_groove_and_boring_know_what_was_done_before():
    groove = TURNING[3]
    far = J.compute(shaft(), LATHE, [{**groove, "z0": -43, "z1": -40}], CUTTERS)["ops"]["4"]
    assert "kanal yok" in far["error"]
    first = lambda ops: min(m[1] for m in J.compute(shaft(), LATHE, ops, CUTTERS)["ops"]["4"]["moves"] if m[0] == 0)
    assert first([groove]) > 27.5 and first([TURNING[1], TURNING[2], groove]) < 21  # bar stock: no rapid into it
    bore = {k: v for k, v in TURNING[5].items() if k != "pilot"}
    assert "ön delik" in J.compute(shaft(), LATHE, [bore], CUTTERS)["ops"]["6"]["error"]
    given, found = (J.compute(shaft(), LATHE, [TURNING[4], q], CUTTERS)["ops"]["6"] for q in (TURNING[5], bore))
    assert given["moves"] == found["moves"]


def test_thread_passes():
    r = J.compute(shaft(), LATHE, [{"id": "a", "k": "thread", "tool": "th", "d": 30, "pitch": 1.5, "z1": 0, "z0": -20, "s": 800}], CUTTERS)["ops"]["a"]
    P = [m for m in r["moves"] if m[0] == "thread"]
    assert P[-1][1] == pytest.approx(15 - 0.6134 * 1.5, abs=1e-3) and all(m[3] == -20 and m[4] == 1.5 for m in P)
    d = -np.diff([m[1] for m in P])
    assert (np.diff(d[:-1]) < 1e-3).all()  # each pass no deeper than the one before


def shouldered(undercut=0.0):
    """Ø20 over 25 mm, then Ø30 and Ø50, 85 long; undercut: the width of a groove of Ø17 before the shoulder"""
    u = [(8.5, 60), (8.5, 60 + undercut), (10, 60 + undercut)] if undercut else [(10, 60)]
    P = [(0, 0), (25, 0), (25, 30), (15, 30), (15, 60), *u, (10, 85), (0, 85)]
    return [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


def cut_thread(part, **o):
    return J.compute(part, LATHE, [{"id": "a", "k": "thread", "tool": "th", "d": 20, "pitch": 1.5, "s": 800, **o}], CUTTERS)["ops"]["a"]


def end_of(r):
    assert "error" not in r, r
    assert max(m[3] for m in r["moves"] if m[0] != "comp") > 0
    return {m[3] for m in r["moves"] if m[0] == "thread"}


def test_a_thread_stops_before_the_shoulder():
    r = cut_thread(shouldered())
    assert end_of(r) == {-21.25} and "boşaltma kanalı yok" in r["notes"][0]  # shoulder at -25, 2.5 pitches before it
    assert end_of(cut_thread(shouldered(4))) == {-23}  # the middle of the undercut
    # what is typed is what is cut, whichever of the two boxes older files have it in
    assert end_of(cut_thread(shouldered(), z0=-20)) == end_of(cut_thread(shouldered(), z0=0, z1=-20)) == end_of(cut_thread(shouldered(), z0=-20, z1=0)) == {-20}
    # a drawn thread that goes up to the shoulder is cut as far as the tool gets
    assert end_of(cut_thread(shouldered(), z0=-25, z1=0, auto=1)) == {-21.25}


@pytest.mark.parametrize("o, says", [({"z0": -85}, "omuzun içinde"), ({"z0": -25}, "omuzun içinde"), ({"z1": -10}, "malzemenin içinde"), ({"z0": 0, "z1": -40}, "omuzun içinde"), ({"z1": -40, "z0": -50}, "parçaya girer"), ({"d": 12}, "parçaya girer"), ({"z0": -25.5, "auto": 1, "z1": -30}, "omuzun içinde|parçaya girer|yer yok")])
def test_a_thread_that_would_run_into_the_part_is_refused(o, says):
    assert re.search(says, cut_thread(shouldered(), **o)["error"])
    with pytest.raises(ValueError):
        J.program(shouldered(), {"post": "fanuc", "prog": {}, "tools": CUTTERS}, [{**LATHE, "ops": [{"id": "a", "name": "Diş", "k": "thread", "tool": "th", "d": 20, "pitch": 1.5, "s": 800, **o}]}])


def necked():
    """Ø20 over 20 mm, a groove of Ø16 and 4 wide, Ø20 again over 30 mm, then Ø50"""
    P = [(0, 0), (25, 0), (25, 30), (10, 30), (10, 60), (8, 60), (8, 64), (10, 64), (10, 84), (0, 84)]
    return [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


def test_a_thread_ends_in_the_first_groove_or_on_the_section_that_was_picked():
    near, far = {"f": "r/s/q7"}, {"f": "r/s/q3"}
    assert end_of(cut_thread(necked())) == {-22}  # not on through the groove to the shoulder
    assert end_of(cut_thread(necked(), refs=[near])) == {-22}
    assert end_of(cut_thread(necked(), refs=[near], d="")) == {-22}  # the face says the diameter
    assert end_of(cut_thread(necked(), refs=[near], len=12)) == {-12} == end_of(cut_thread(necked(), len=12))
    assert "Ø20" in cut_thread(necked(), refs=[near], d=12, std="M12")["error"]
    assert "silindirik" in cut_thread(necked(), refs=[{"f": "r/s/q0"}])["error"]
    # a thinner thread on it only where finishing takes the section down first; its groove may be shallower than the thread
    thin = {"refs": [near], "d": 19.6, "std": "X", "pitch": 4, "sizes": [{"refs": [near], "a": -0.2}]}
    assert end_of(cut_thread(necked(), **thin)) <= {-21.98, -22}
    assert "Ø20" in cut_thread(necked(), **{**thin, "sizes": None})["error"]
    r = cut_thread(necked(), refs=[far], len=15)  # behind the groove: in front of it there is no room for the run in
    assert "malzemenin içinde" in r.get("error", "") or end_of(r) == {-39}


def test_an_inside_thread_stops_before_the_bottom_of_its_hole():
    r = cut_thread(shaft(), d=11, inside=1, pilot=9.8)  # a hole of Ø10, 30 deep
    (z,) = end_of(r)
    assert -30 + 2 < z < -25
    assert "omuzun içinde" in cut_thread(shaft(), d=11, inside=1, pilot=9.8, z0=-40)["error"]


@pytest.mark.parametrize("o, a, b", [({}, 0, 21.25), ({"z0": -20}, 0, 20), ({"z1": 0, "z0": -18.5}, 0, 18.5)])
def test_programs_end_the_thread_where_the_path_does(o, a, b):
    op = {"id": "a", "name": "Diş", "k": "thread", "tool": "th", "d": 20, "pitch": 1.5, "s": 800, **o}
    for post in ("fanuc", "mazak"):
        t = J.program(shouldered(), {"post": post, "prog": {}, "tools": CUTTERS}, [{**LATHE, "ops": [op]}])["files"][0]["text"]
        assert min(float(z) for z in re.findall(r"G(?:32|76)[^\n]*Z(-?[\d.]+)", t)) == -b
    t = J.program(shouldered(), {"post": "mazatrol", "prog": {}, "tools": CUTTERS}, [{**LATHE, "ops": [op]}])["files"][0]["text"]
    row = next(q for q in t.splitlines()[next(i for i, q in enumerate(t.splitlines()) if "DIS ACMA" in q):] if "20." in q and f"{b:g}" in q)
    assert row


# ---------- programs ----------

def read(text, turn=False):
    """A small control: the way points of a program in Fanuc, Siemens or Heidenhain style, straight moves and arcs only."""
    at, g, out, cc = [0.0, 0.0, 0.0], None, [], None
    for s in text.splitlines():
        s = re.sub(r"\(.*?\)|;.*", "", s)
        s = re.sub(r"^\d+ ", "", s).strip()
        if re.search(r"G28|G53|CYC|T\d|BLK|Q2|M99|PGM|TOOL", s) or not s:
            continue
        w = {k: float(v) for k, v in re.findall(r"(?<![A-Z])([XYZIJK])([+-]?(?:\d+\.?\d*|\.\d+))", s)}
        if s.startswith("CC"):
            cc = (w["X"], w["Y"])
            continue
        if s.startswith("CP"):
            a = math.radians(float(re.search(r"IPA([+-][\d.]+)", s)[1]))
            x, y = at[0] - cc[0], at[1] - cc[1]
            to = [cc[0] + x * math.cos(a) - y * math.sin(a), cc[1] + x * math.sin(a) + y * math.cos(a), at[2] + float(re.search(r"IZ([+-][\d.]+)", s)[1])]
            out.append((3 if a > 0 else 2, *to, *cc))
            at = to
            continue
        m = re.findall(r"G0*([0123])(?!\d)", s)
        g = int(m[-1]) if m else g
        if re.match(r"L ", s):
            g = 0 if "FMAX" in s else 1
        if re.match(r"C ", s):
            g = 3 if "DR+" in s else 2
        to = [w.get("X", at[0] * (2 if turn else 1)) / (2 if turn else 1), w.get("Y", at[1]), w.get("Z", at[2])]
        if not any(k in w for k in "XYZ"):
            continue
        if g in (2, 3):
            c = cc if s[0] == "C" else (at[0] + w["I"], at[2] + w["K"]) if turn else (at[0] + w["I"], at[1] + w["J"])
            assert math.dist(c, (at[0], at[2]) if turn else at[:2]) == pytest.approx(math.dist(c, (to[0], to[2]) if turn else to[:2]), abs=4e-3)
            out.append((g, *to, *c))
        elif to != at:
            out.append((g, *to))
        at = to
    return out


@pytest.mark.parametrize("post", ["fanuc", "mazak", "siemens", "heidenhain", "iso", "linuxcnc", "grbl"])
def test_programs_say_what_the_paths_say(post):
    ops = [op("a", "face", "f50", ap=2, ae=35), op("b", "pocket", "e10", refs=floor(), ap=3, ae=4, allow=0.3), op("d", "contour", "e10", ap=5, below=0.5)]
    r = J.compute(PART, MILL, ops, TOOLS)["ops"]
    f = J.program(PART, {"tools": TOOLS, "post": post}, [{**MILL, "ops": ops}])["files"]
    assert len(f) == 1 and f[0]["text"].isascii()
    got = [m for m in read(f[0]["text"]) if m[0]]
    want = [m for o in ops for m in r[o["id"]]["moves"] if m[0]]
    assert len(got) == len(want)
    for a, b in zip(got, want):
        assert a[0] == b[0] and a[1:4] == pytest.approx(b[1:4], abs=3e-3)
        assert b[0] == 1 or a[4:6] == pytest.approx(b[4:6], abs=3e-3)


@pytest.mark.parametrize("post", ["fanuc", "mazak", "siemens", "linuxcnc"])
def test_turning_programs(post):
    r = J.compute(shaft(), LATHE, TURNING[:4], CUTTERS)["ops"]
    t = J.program(shaft(), {"tools": CUTTERS, "post": post}, [{**LATHE, "ops": TURNING[:4]}])["files"][0]["text"]
    got, want = [m for m in read(t, True) if m[0]], [m for o in TURNING[:4] for m in r[o["id"]]["moves"] if m[0]]
    assert len(got) == len(want)
    for a, b in zip(got, want):
        assert (a[0], a[1], a[3]) == (b[0], pytest.approx(b[1], abs=2e-3), pytest.approx(b[3], abs=2e-3))


def test_hole_cycles():
    hole = feature("hole")[0]["refs"]
    want = {"fanuc": (r"G98 G83 X\S+ Y\S+ Z\S+ R2\. Q4\. F600\.", "M29 S500"), "siemens": (r"MCALL CYCLE83\(11,0,2,", r"CYCLE84\(.*,3,,1,0,500,500\)"), "heidenhain": ("CYCL DEF 200 DRILLING", r"Q239=\+1 ")}
    for post, pats in want.items():
        t = J.program(PART, {"tools": TOOLS, "post": post}, [{**MILL, "ops": [op("a", "drill", "d8", cycle="peck", q=4, refs=hole), op("b", "drill", "tap", cycle="tap", refs=hole, s=500)]}])["files"][0]["text"]
        for p in pats:
            assert re.search(p, t), (post, p, t)


def test_a_program_is_refused_while_an_operation_fails():
    with pytest.raises(ValueError, match="sığmıyor"):
        J.program(PART, {"tools": TOOLS, "post": "fanuc"}, [{**MILL, "ops": [op("a", "pocket", "f50", refs=floor(), ap=2, ae=20)]}])
    with pytest.raises(ValueError, match="Tornalama"):
        J.program(shaft(), {"tools": CUTTERS, "post": "heidenhain"}, [{**LATHE, "ops": TURNING[:1]}])


# ---------- tilted planes ----------

def tilted():
    """A block with one upper edge cut away at 30°, and a hole square to that slope."""
    P = [(0, 0), (80, 0), (80, 20), (80 - 20 / math.tan(math.radians(30)), 40), (0, 40)]
    return [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % 5]} for i in range(5)]), F("e1", "extrude", sketch="s1", h=50, op="new"),
            F("h1", "hole", face={"f": "e1/s/q2"}, u=-25, v=-39.28, d=8, depth=10, tip=118)]


def spin(axis, a):
    c, s = math.cos(math.radians(a)), math.sin(math.radians(a))
    return np.array({"x": [[1, 0, 0], [0, c, -s], [0, s, c]], "y": [[c, 0, s], [0, 1, 0], [-s, 0, c]], "z": [[c, -s, 0], [s, c, 0], [0, 0, 1]]}[axis])


def test_angles_of_a_tilted_plane():
    for a, b, c in [(0, 0, 0), (90, 0, 90), (0, 90, 30), (25, -40, 110), (180, 0, 45), (0, -90, 0), (35, 0, 0)]:
        R = spin("z", c) @ spin("y", b) @ spin("x", a)
        i, j, k = post.euler_zxz(R)
        assert spin("z", i) @ spin("x", j) @ spin("z", k) == pytest.approx(R, abs=1e-6)
        x, y, z = post.euler_xyz(R)
        assert spin("x", x) @ spin("y", y) @ spin("z", z) == pytest.approx(R, abs=1e-6)
        x, y, z = post.spatial(R)
        assert spin("z", z) @ spin("y", y) @ spin("x", x) == pytest.approx(R, abs=1e-6)
    assert post.spatial(spin("z", 90) @ spin("x", 90)) == pytest.approx((90, 0, 90))  # the right side of a cube, as in the example of the maker


def slope_setup(part):
    base = {**MILL, "id": "base", "stock": {"side": 2, "top": 1}}
    return base, {"id": "tilt", "name": "Eğik", "kind": "mill", "dir": {"f": "e1/s/q2", "p": [62.68, -25, 30]}, "on": "base", "base": base}


def test_a_tilted_plane_shares_the_stock_of_its_clamping():
    base, tilt = slope_setup(tilted())
    r = J.recognise(tilted(), tilt)
    hole = next(f for f in r["features"] if f["k"] == "hole")
    assert hole["d"] == 8 and hole["top"] == pytest.approx(0, abs=1e-3)
    job = J.job_of(tilted(), tilt)[1]
    assert job.stock.covers(job.mesh.shadow(job.mesh.lo[2] - 1)) and job.bottom < job.mesh.lo[2]  # the part lies in the stock
    assert r["box"][5] > hole["top"] + 5


@pytest.mark.parametrize("kind", ["fanuc", "mazak", "siemens", "heidenhain"])
def test_tilted_program(kind):
    part = tilted()
    base, tilt = slope_setup(part)
    hole = next(f for f in J.recognise(part, tilt)["features"] if f["k"] == "hole")["refs"]
    S = [{**base, "ops": [op("a", "face", "f50", ap=2, ae=35)]}, {**tilt, "ops": [op("b", "drill", "d8", refs=hole), op("c", "drill", "e6", cycle="ream", refs=hole)]}]
    q = J.program(part, {"tools": TOOLS, "post": kind}, S)
    assert len(q["files"]) == 1 and any("döner eksen" in n for n in q["notes"])
    t = q["files"][0]["text"]
    # the point of the hole on the machine, through the plane that the program sets
    job, tj = J.job_of(part, base)[1], J.job_of(part, tilt)[1]
    word = {"fanuc": r"G68\.2 (.*)", "mazak": r"G68\.2 (.*)", "siemens": r'CYCLE800\(0,"",0,57,(.*?),0,0,0,-1\)', "heidenhain": r"TRANS DATUM AXIS (.*)\n\d+ PLANE SPATIAL (.*) TURN"}[kind]
    v = [float(x) for x in re.findall(r"[-+]?\d+\.?\d*", " ".join(re.search(word, t).groups()))]
    R = {"siemens": lambda a, b, c: spin("x", a) @ spin("y", b) @ spin("z", c), "heidenhain": lambda a, b, c: spin("z", c) @ spin("y", b) @ spin("x", a)}.get(kind, lambda a, b, c: spin("z", a) @ spin("x", b) @ spin("z", c))(*v[3:])
    for p in ((0, 0, 0), (3, 7, -5)):
        world = np.array([tj.frame.at(*p).toTuple()])
        assert R @ p + v[:3] == pytest.approx(job.mesh.put(world)[0], abs=2e-3)
    lines = t.splitlines()
    on, off = {"siemens": ("CYCLE800(0", "CYCLE800()"), "heidenhain": ("PLANE SPATIAL", "PLANE RESET")}.get(kind, ("G68.2", "G69"))
    state = False
    for s in lines:
        if on in s:
            assert not state
            state = True
        elif off in s:
            state = False
        assert not (state and (re.search(r"\bM6\b", s) or "TOOL CALL" in s)), "tool change in a tilted plane"
        assert not (state and kind != "siemens" and re.search(r"\bG54\b", s) and on not in s)
    assert not state


def test_tilted_planes_need_a_control_that_knows_them():
    part = tilted()
    base, tilt = slope_setup(part)
    hole = next(f for f in J.recognise(part, tilt)["features"] if f["k"] == "hole")["refs"]
    with pytest.raises(ValueError, match="eğik düzlem yok"):
        J.program(part, {"tools": TOOLS, "post": "grbl"}, [{**base, "ops": []}, {**tilt, "ops": [op("b", "drill", "d8", refs=hole)]}])


# ---------- driven tools and the Mazatrol list ----------

def flange():
    return [
        sketch("s1", {"std": "XY"}, circle(0, 0, 30)), F("e1", "extrude", sketch="s1", h=20, op="new"),
        F("h1", "hole", face={"f": "e1/end"}, u=20, v=0, d=6), F("h2", "hole", face={"f": "e1/end"}, u=0, v=20, d=6)]


@pytest.mark.parametrize("kind", ["fanuc", "siemens"])
def test_holes_beside_the_axis_with_a_driven_tool(kind):
    f = [q for q in J.recognise(flange(), LATHE)["features"] if q["k"] == "hole"]
    assert len(f) == 2 and all(q["off"] for q in f)
    T6 = {"id": "d6", "n": 9, "k": "drill", "d": 6}
    o = op("a", "drill", "d6", cycle="peck", q=5, refs=f[0]["refs"] + f[1]["refs"])
    r = J.compute(flange(), LATHE, [o], [T6])["ops"]["a"]
    t = J.program(flange(), {"tools": [T6], "post": kind, "mach": {"live": {"cw": "M133 P{s}"}}}, [{**LATHE, "ops": [o]}])["files"][0]["text"]
    assert "M133 P3000" in t
    at, ends = {"X": 0, "C": 0, "Z": 0}, set()
    for s in t.splitlines():
        if re.match(r"G[01] ", s):
            at.update({k: float(v) for k, v in re.findall(r"([XZ])(-?[\d.]+)", s)})
            c = re.search(r"C(?:=DC\()?(-?[\d.]+)", s)
            at["C"] = float(c[1]) if c else at["C"]
            if s.startswith("G1"):
                a = math.radians(at["C"])
                ends.add((round(at["X"] / 2 * math.cos(a), 2) + 0.0, round(at["X"] / 2 * math.sin(a), 2) + 0.0, at["Z"]))
    want = {(round(m[1], 2) + 0.0, round(m[2], 2) + 0.0, m[3]) for m in r["moves"] if m[0] == 1}
    assert {q[:2] for q in ends} == {q[:2] for q in want} and min(q[2] for q in ends) == pytest.approx(min(q[2] for q in want), abs=1e-3)


def test_mazatrol_list():
    ops = [{**o, "name": o["k"]} for o in TURNING]
    q = J.program(shaft(), {"tools": CUTTERS, "post": "mazatrol", "mat": "Çelik"}, [{**LATHE, "ops": ops}])
    t = q["files"][0]["text"]
    print(t)
    rows = [s.split() for s in t.splitlines()]
    at = lambda *w: next(i for i, s in enumerate(rows) if s[1:1 + len(w)] == list(w))  # noqa: E731
    assert rows[at("KNR") + 4] == ["1", "55.", "2.", "0.", "0."]  # the raw face lies on the positive side, as on the screen
    bar = at("CBK", "DIS")
    assert rows[bar][3:] == ["55.", "0.", "0.8", "0.4"] and rows[bar + 2][:3] == ["R1", "GNL", "DIS"] and rows[bar + 3][:3] == ["F2", "GNL", "DIS"]
    got = rows[bar + 5: bar + 9]
    assert got[0] == ["1", "HAT", "C", "1.", "♦", "♦", "30.", "22."]  # Ø30 with a chamfer of 1 to a depth of 22
    assert got[1] == ["2", "HAT", "♦", "♦", "40.", "55."]  # over the groove to the slope
    assert got[2][:6] == ["3", "KNK", "40.", "55.", "50.", "60."]
    assert got[3] == ["4", "HAT", "♦", "♦", "50.", "80."]
    grv = at("T.KNL", "DIS")
    assert rows[grv][3:] == ["2", "1", "3.", "5.", "0."] and rows[grv + 4] == ["1", "40.", "35.", "34.", "35."]
    assert at("CBK", "IC") and "NOTLAR" in t


def journal():
    """A shaft with a rounding of 1 at the foot of its rear shoulders, a chamfer at both ends and a keyway"""
    P = [(0, 0), (9, 0), (10, 1), (10, 29), (11, 30), (12, 30), (12, 60), (14, 60), (14, 90), (13, 91), (0, 91)]
    E = [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]
    E[3] = {"id": "q3", "t": "arc", "c": (11, 29), "r": 1, "a0": math.pi / 2, "a1": math.pi, "p1": (11, 30), "p2": (10, 29)}
    h, r = math.pi / 2, 2.5
    K = [{"id": "k0", "t": "line", "p1": (-r, 38), "p2": (-r, 52)}, {"id": "k1", "t": "arc", "c": (0, 52), "r": r, "a0": 0, "a1": 2 * h, "p1": (r, 52), "p2": (-r, 52)}, {"id": "k2", "t": "line", "p1": (r, 52), "p2": (r, 38)}, {"id": "k3", "t": "arc", "c": (0, 38), "r": r, "a0": 2 * h, "a1": 4 * h, "p1": (-r, 38), "p2": (r, 38)}]
    return [sketch("s1", {"std": "XZ"}, E), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new"), sketch("s2", {"std": "XZ", "d": 9}, K), F("k", "extrude", sketch="s2", h=10, op="cut", flip=1, target="r")]


BACK = {"id": "b", "k": "tback", "name": "Omuz", "tool": "gr", "allow": 0.2, "f": 0.08, "vc": 120}
OFF = {"id": "p", "k": "partoff", "name": "Kesme", "tool": "gr", "f": 0.05, "vc": 90}


def test_mazatrol_units_behind_the_shoulder():
    part, main = journal(), {**LATHE, "stock": {"side": 2, "top": 2, "low": 20}}
    ops = [{**o, "name": o["k"]} for o in TURNING[:3]] + [BACK, OFF]
    knl = lambda t: [(s.split()[3:], next(q.split() for q in t.splitlines()[i + 1:] if q.startswith("1 "))) for i, s in enumerate(t.splitlines()) if "T.KNL  DIS" in s]  # noqa: E731
    t = J.program(part, {"tools": CUTTERS, "post": "mazatrol"}, [{**main, "ops": ops}])["files"][0]["text"]
    print(t)
    # wall at 31 from Ø28 to Ø24, wall at 61 from Ø24 to Ø20 with its rounding, the chamfer of the end, the cut
    assert knl(t) == [(["2", "1", "3.", "63.", "0."], ["1", "28.", "31.", "24.", "31."]), (["2", "1", "3.", "33.", "0."], ["1", "24.", "61.", "20.", "61.", "R", "1."]),
                      (["2", "1", "3.", "3.", "0."], ["1", "C", "1.", "20.", "91.", "17.", "91."]), (["2", "1", "3.", "3.", "0."], ["1", "20.", "91.", "0.", "91."])]
    assert "BAR" not in t and "elle ekleyin" not in t
    q = J.program(part, PBQ, [{**main, "ops": ops}])
    k = knl(q["files"][0]["text"])
    assert [b[1:] for _, b in k] == [["28.", "31.", "24.", "31."], ["24.", "61.", "22.", "61."], ["22.", "62.", "20.", "62."], ["C", "1.", "20.", "91.", "17.", "91."], ["20.", "91.", "0.", "91."]]
    assert any("F-KSE" in n for n in q["notes"])  # the rounding is told, not cut into


@pytest.mark.parametrize("kind", ["mazatrol", "pbq"])
def test_milling_follows_the_mazatrol_program_in_a_file_of_its_own(kind):
    part, main = journal(), {**LATHE, "id": "t", "name": "Bir", "org": {"z": "stock"}, "stock": {"side": 2, "top": 2, "low": 20}}
    side = J.recognise(part, main, {"kind": "ty"})["sides"][0]
    s = {"id": "x", "name": "Yan", "kind": "mill", "on": "t", "dir": side["ref"], "flip": side["flip"], "base": {**{k: v for k, v in main.items() if k not in ("id", "name")}, "turned": 1}}
    f = next(q for q in J.recognise(part, s)["features"] if q["k"] == "pocket")
    key = op("k", "pocket", "e4", refs=f["refs"], ap=1, ae=2)
    job = J.job_of(part, s)[1]
    r = J.compute(part, s, [key], TOOLS)["ops"]["k"]["moves"]
    assert job.top == pytest.approx(f["z"] + 5, abs=0.05)  # Ø28 is the highest place, the keyway lies in Ø24
    assert max(m[3] for m in r if m[0] == 1) <= f["z"] + 3 + 0.5  # it starts cutting at Ø24
    b = Block(job, 0.25)
    b.cut(r, BY["e4"])
    assert b.gouge() < 0.03
    cam = {**PBQ, "post": kind, "mach": {**PBQ["mach"], "kind": "ty"}, "tools": CUTTERS + TOOLS}
    A = J.program(part, cam, [{**main, "ops": [{**o, "name": o["k"]} for o in TURNING[:3]] + [BACK, OFF]}, {**s, "ops": [key]}])
    turn, mill = A["files"]
    assert mill["name"].endswith("_FREZE.eia") and "O1001" in mill["text"] and "SON" in turn["text"]
    last = turn["text"].split("T.KNL  DIS")[-1]
    assert re.search(r"C 1\.\s+20\.\s+91\.\s+17\.\s+91\.", last)  # the chamfer of the end, but not the cut
    assert any("bitmiş alnıdır" in n for n in A["notes"])
    z = [float(q) for q in re.findall(r"\bZ(-?[\d.]+)", mill["text"])]
    assert min(z) == pytest.approx(-94)  # cut off behind 91 mm, counted from the finished face although the clamping counts from the raw one


# ---------- program files of the Mazatrol Smooth Ez ----------

PBQ = {"tools": CUTTERS, "post": "pbq", "mach": {"mazmat": "celik", "tmax": 2500}}


def test_mazatrol_file():
    ops = [{**o, "name": o["k"]} for o in TURNING]
    q = J.program(shaft(), PBQ, [{**LATHE, "ops": ops}])
    f, data = q["files"][0], base64.b64decode(q["files"][0]["data"])
    assert f["name"].endswith(".PBQ") and (len(data) - 52) % 100 == 0 and struct.unpack_from("<i", data, 160)[0] == len(data) - 252
    rows = [s.split() for s in f["text"].splitlines()]
    assert rows[1] == ["0", "CELIK", "55.", "0.", "80.", "2500.", "2."]
    assert [s[1] for s in rows if len(s) > 1 and s[0].isdigit() and s[1] in ("KNR", "CBK", "T.KNL", "T.MKP", "SON")] == ["KNR", "CBK", "T.KNL", "T.MKP", "CBK", "SON"]
    bar = next(i for i, s in enumerate(rows) if s[1:3] == ["CBK", "DIS"])
    assert rows[bar] == ["2", "CBK", "DIS", "55.", "0.", "0.8", "0.4"]
    assert rows[bar + 2][:7] == ["R1", "GNL", "DIS", "1.", "A", "1", "0"] and rows[bar + 2][-3:] == ["200.", "0.25", "8"]
    assert rows[bar + 3][:3] == ["F2", "GNL", "DIS"] and rows[bar + 3][-5:] == ["0.", "0.", "250.", "0.1", "8"]
    assert rows[bar + 5:bar + 9] == [["1", "HAT", "C", "1.", "♦", "♦", "30.", "22."], ["2", "HAT", "♦", "♦", "40.", "55."], ["3", "KNK", "40.", "55.", "50.", "60."], ["4", "HAT", "♦", "♦", "50.", "80."]]
    grv = next(i for i, s in enumerate(rows) if s[1:3] == ["T.KNL", "DIS"])
    assert rows[grv][3:] == ["2", "1", "3.", "5.", "0."] and rows[grv + 4] == ["1", "40.", "35.", "34.", "35."]
    assert any("tezgahta denenmedi" in n for n in q["notes"])


def test_mazatrol_file_says_what_it_cannot_write():
    face = {**TURNING[0], "name": "Alın"}
    with pytest.raises(ValueError, match="kumandadaki adını"):
        J.program(shaft(), {**PBQ, "mach": {}}, [{**LATHE, "ops": [face]}])
    with pytest.raises(ValueError, match="Diş: .*henüz görmedik"):
        J.program(shaft(), PBQ, [{**LATHE, "ops": [face, {"id": "9", "k": "thread", "name": "Diş", "tool": "th", "d": 30, "pitch": 1.5, "z0": -20, "z1": 0, "s": 500}]}])
    with pytest.raises(ValueError, match="torna"):
        J.program(PART, {**PBQ, "tools": TOOLS}, [{**MILL, "ops": [{"id": "1", "k": "face", "tool": "f50", "ap": 1, "ae": 30, "s": 3000, "f": 500}]}])
    for bad in (b"", b"PK" * 500, pbq.assemble([pbq.rec_mat("X", 1, 0, 1, 1, 0), pbq.rec_mat2(1)])[:-100] + bytes(300)):
        with pytest.raises(ValueError):
            pbq.read(bad)


def test_arcs_become_short_tapers():
    pts = [(0.0, 5.0), *pbq.bent(((0.0, 5.0), (5.0, 5.0), (5.0, 10.0)), 0.01)]  # a radius of 5
    assert pts[-1] == (5.0, 10.0) and len(pts) < 16 and all(math.dist(p, (5, 5)) == pytest.approx(5) for p in pts)
    assert all(5 - math.dist(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2), (5, 5)) <= 0.0101 for a, b in zip(pts, pts[1:]))


# ---------- open and mesh bodies, form tools ----------
def loose(kind):
    import io
    import cad_engine
    import cadquery as cq
    b = next(iter(cad_engine.build_state(PART).bodies.values())).cq()
    if kind == "mesh":
        vs, ts = b.tessellate(0.01, 0.1)
        return [F("m", "mesh", positions=[c for t in ts for i in t for c in vs[i].toTuple()])]
    f = io.BytesIO()
    cq.Compound.makeCompound(b.Faces()).exportBrep(f)
    return [F("i", "imported", brep=f.getvalue().decode())]


@pytest.mark.parametrize("kind", ["mesh", "shell"])
def test_bodies_that_are_no_solids_are_machined_too(kind):
    part = loose(kind)
    pocket = feature("pocket", part)[0]
    r = J.compute(part, MILL, [op("p", "pocket", "e10", refs=pocket["refs"], ap=4, ae=4)], TOOLS)
    assert "error" not in r["ops"]["p"] and min(m[3] for m in r["ops"]["p"]["moves"]) == pytest.approx(pocket["z"], abs=0.02)
    assert ("hole" in {f["k"] for f in J.recognise(part, MILL)["features"]}) == (kind == "shell")


# ---------- machines ----------
SHAFT = [
    sketch("s1", {"std": "XY"}, circle(0, 0, 20, "a")), F("e1", "extrude", sketch="s1", h=40, op="new"), sketch("s2", {"f": "e1/end"}, circle(0, 0, 15, "b")), F("e2", "extrude", sketch="s2", h=30, op="add"),
    sketch("s3", {"f": "e2/end"}, rect(-6, -6, 6, 6, "q")), F("e3", "extrude", sketch="s3", h=5, op="cut", flip=0),
    sketch("s4", {"std": "YZ"}, circle(0, 50, 4, "h")), F("e4", "extrude", sketch="s4", h=60, op="cut", symmetric=1),
    sketch("s5", {"f": "e1/start"}, rect(-30, 14, 30, 30, "w")), F("e5", "extrude", sketch="s5", h=30, op="cut", flip=0),
]
TURNED = {"id": "t", "name": "Torna", "kind": "turn", "stock": {"k": "cyl", "side": 2, "top": 1, "low": 10}}
PLATES = [{"id": "od", "n": 20, "k": "tod", "rc": 0.8, "ang": 80, "lead": 5, "le": 12}, {"id": "gf", "n": 21, "k": "gface", "w": 3, "dep": 10}, {"id": "th", "n": 22, "k": "thread", "pitch": 1.5}]
ROUGH = {"id": "o1", "k": "trough", "tool": "od", "f": 0.2, "vc": 200, "ap": 3}


def text(part, setups, control, mach, **o):
    r = J.program(part, {"post": control, "mach": mach, "tools": [{**t, "name": t["id"]} for t in TOOLS + PLATES], "prog": {"no": 1, **o}}, setups)
    return "\n".join(f["text"] for f in r["files"]), " ".join(r["notes"])


@pytest.fixture(scope="module")
def mill_turn():
    """The turned shaft with one more direction for the cross hole, the flat and the pocket in the front."""
    base = {**{k: v for k, v in TURNED.items() if k not in ("id", "name")}, "turned": 1}
    r = J.recognise(SHAFT, TURNED, {"kind": "mt"})
    S = [{**TURNED, "ops": [ROUGH]}]
    for i, (kind, o) in enumerate([("hole", dict(k="drill", tool="d8", cycle="drill")), ("step", dict(k="pocket", tool="e10", ap=6, ae=5)), ("pocket", dict(k="pocket", tool="e4", ap=5, ae=2))]):
        s = {"id": f"x{i}", "name": f"yon{i}", "kind": "mill", "on": "t", "dir": r["sides"][i]["ref"], "base": base}
        f = next(q for q in J.recognise(SHAFT, s, {"kind": "mt"})["features"] if q["k"] == kind)
        S.append({**s, "ops": [op(f"m{i}", o["k"], o["tool"], refs=f["refs"], **{k: v for k, v in o.items() if k not in ("k", "tool")})]})
    return r, S


def test_a_square_pocket_in_the_front_of_a_shaft_is_left_to_milling(mill_turn):
    r, _ = mill_turn
    assert len(r["sides"]) == 3 and next(f for f in r["features"] if f["k"] == "inside").get("milled")


def test_multi_tasking_machine_turns_and_mills_in_one_program(mill_turn):
    t, notes = text(SHAFT, mill_turn[1], "fanuc", {"kind": "mt"})
    assert "G96 S200" in t and "G68.2" in t and "G53.1" in t and "M6" in t and "B" in t and "G69" in t
    assert "TCP" in notes or "B ekseni" in notes
    t, _ = text(SHAFT, mill_turn[1], "siemens", {"kind": "mt"})
    assert t.count("CYCLE800(") >= 3


def test_lathe_with_driven_tools_mills_the_front_in_polar_and_refuses_what_needs_y(mill_turn):
    _, S = mill_turn
    t, _ = text(SHAFT, [S[0], S[1], S[3]], "fanuc", {"kind": "tc"})
    assert "G12.1" in t and "G13.1" in t and "G68.2" not in t
    with pytest.raises(ValueError):
        text(SHAFT, S, "fanuc", {"kind": "t2"})


BAR = [
    sketch("s1", {"std": "YZ"}, rect(0, 0, 30, 30)), F("e1", "extrude", sketch="s1", h=60, op="new"), sketch("s2", {"std": "XY"}, circle(30, 8, 4, "h")), F("e2", "extrude", sketch="s2", h=30, op="cut", flip=1),
    sketch("s3", {"std": "XZ"}, circle(30, 15, 4, "h")), F("e3", "extrude", sketch="s3", h=10, op="cut", flip=0),
]
TABLE = {**MILL, "org": {"x": -1, "y": 0, "z": "mid"}}


def test_rotary_table_turns_to_the_other_faces_and_three_axes_refuse():
    side = J.recognise(BAR, TABLE, {"kind": "m4"})["sides"][0]
    s = {"id": "x", "name": "yan", "kind": "mill", "on": "s", "dir": side["ref"], "base": {k: v for k, v in TABLE.items() if k not in ("id", "name")}}
    hole = next(f for f in J.recognise(BAR, s)["features"] if f["k"] == "hole")["refs"]
    S = [{**TABLE, "ops": [op("f", "face", "f50", ap=2, ae=35)]}, {**s, "ops": [op("h", "drill", "d8", refs=hole, cycle="drill")]}]
    t, _ = text(BAR, S, "fanuc", {"kind": "m4"})
    assert re.search(r"\bA-?90\.", t) and "G68.2" not in t
    with pytest.raises(ValueError):
        text(BAR, S, "fanuc", {"kind": "m3"})


def test_path_around_a_bar_never_cuts_into_it():
    r = J.compute(SHAFT, TURNED, [op("r", "rotary", "b6", ae=1, z0=-65, z1=-36)], TOOLS, mach={"kind": "tc"})["ops"]["r"]
    assert "error" not in r and len(r["moves"]) > 200
    t, _ = text(SHAFT, [{**TURNED, "ops": [op("r", "rotary", "b6", ae=2, z0=-65, z1=-36)]}], "fanuc", {"kind": "tc"})
    assert len(re.findall(r"C-?\d", t)) > 100


def test_five_axis_path_touches_the_dome_and_stays_out_of_it():
    z = feature("step", DOME)[0]["z"]
    r = J.compute(DOME, MILL, [op("f", "five", "b6", ae=2, bot=z, a1=70)], TOOLS, mach={"kind": "m5"})["ops"]["f"]
    assert "error" not in r, r
    M = np.array([m[1:7] for m in r["moves"] if m[0] == 5])
    assert len(M) > 100 and np.allclose(np.linalg.norm(M[:, 3:], axis=1), 1, atol=1e-3)
    centre, top = M[:, :3] + 3 * M[:, 3:], 20
    d = np.linalg.norm(centre - np.array([22, 22, 6 - top]), axis=1)  # the ball of the tool runs on a sphere of 14 + 3
    assert d.min() > 17 - 0.03 and np.median(abs(d - 17)) < 0.03
    for control, mark in (("fanuc", "G43.5"), ("siemens", "TRAORI"), ("heidenhain", "M128")):
        assert mark in text(DOME, [{**MILL, "ops": [op("f", "five", "b6", ae=3, bot=z, a1=70)]}], control, {"kind": "m5"})[0]


# ---------- turning ----------
STUB = [sketch("s1", {"std": "XY"}, circle(0, 0, 30, "a")), F("e1", "extrude", sketch="s1", h=10, op="new"), sketch("s2", {"f": "e1/end"}, circle(0, 0, 15, "b")), F("e2", "extrude", sketch="s2", h=25, op="add")]


def test_roughing_towards_the_axis_leaves_the_part_whole():
    r = J.compute(STUB, TURNED, [{**ROUGH, "dirn": "x"}], PLATES)["ops"]["o1"]
    assert "error" not in r
    assert all(m[1] >= 15 - 0.01 for m in r["moves"] if m[0] and -24.9 < m[3] < -0.1), "cuts below the shoulder diameter"


def test_canned_turning_cycles():
    ops = [{**ROUGH, "allow": 0.4}, {"id": "t", "k": "thread", "tool": "th", "d": 30, "pitch": 1.5, "z0": -20, "z1": 0, "s": 800}]
    t, _ = text(STUB, [{**TURNED, "ops": ops}], "fanuc", {"kind": "t2"}, cycles=1)
    p, q = re.search(r"G71 P(\d+) Q(\d+)", t).groups()
    assert re.search(rf"^N{p} ", t, re.M) and re.search(rf"^N{q} ", t, re.M) and t.count("G76") == 2
    assert "G71" not in text(STUB, [{**TURNED, "ops": ops}], "fanuc", {"kind": "t2"})[0]


def test_groove_in_the_face_where_the_part_has_none_is_refused():
    r = J.compute(STUB, TURNED, [{"id": "g", "k": "fgroove", "tool": "gf", "d0": 10, "d1": 20, "depth": 4, "f": 0.1}], PLATES)["ops"]["g"]
    assert r.get("error")


def steps(*segs):
    """A shaft of (length, radius) from its front backwards, along Z"""
    P, z = [(0, 0)], 0
    for n, r in segs:
        P += [(r, z), (r, z - n)]
        z -= n
    P.append((0, z))
    return [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]


@pytest.mark.parametrize("ap", [1, 1.5, 2, 3])
@pytest.mark.parametrize("segs", [((40, 15), (60, 17.5), (100, 20), (40, 15)), ((20, 10), (8, 20), (20, 12), (8, 17), (45, 10))])
def test_no_rapid_move_through_what_is_still_there_behind_a_shoulder(segs, ap):
    tools = [{"id": "r", "n": 1, "k": "tod", "rc": 0.8, "ang": 80, "lead": 5}, {"id": "v", "n": 2, "k": "tod", "rc": 0.4, "ang": 35, "lead": 3}, {"id": "c", "n": 3, "k": "groove", "w": 3, "rc": 0.2, "dep": 26}]
    ops = [{"id": "a", "k": "tface", "tool": "r", "ap": 1, "f": 0.2}, {"id": "b", "k": "trough", "tool": "r", "ap": ap, "allow": 0.4, "f": 0.2}, {"id": "c", "k": "tfinish", "tool": "v", "f": 0.1}, {"id": "d", "k": "partoff", "tool": "c", "f": 0.1}]
    part = steps(*segs)
    r, job = J.compute(part, TURNED, ops, tools), J.job_of(part, TURNED)[1]
    raw, shaft_ = shapely.box(r["box"][2], 0, r["box"][5], r["box"][3]), job.turned()["g"]
    for o, t in zip(ops, (tools[0], tools[0], tools[1], tools[2])):
        shape = np.array([(0, 0), (3, 0), (3, 60), (0, 60)]) if o["k"] == "partoff" else (q := Turn(job, o, t)).insert() + q.rn
        for rapid, a, b in lathe_points(r["ops"][o["id"]]["moves"]):
            w = shapely.convex_hull(shapely.multipoints(np.vstack([shape + a, shape + b])))
            assert not rapid or w.intersection(raw).area < 1e-3, f"{o['k']}: rapid move from {a} to {b}"
            assert w.intersection(shaft_).area < 2e-2
            raw = raw.difference(w)
    back = [q for q in ([raw] if raw.geom_type == "Polygon" else raw.geoms) if q.bounds[0] < job.part_bottom - 1]
    assert back and max(q.bounds[2] for q in back) < job.part_bottom - 2.9  # the part is off the bar


def test_the_part_is_cut_off_after_it_has_been_milled(mill_turn):
    S = mill_turn[1]
    tools = [*TOOLS, *PLATES, {"id": "co", "n": 30, "k": "groove", "w": 3, "dep": 26, "name": "co"}]
    S = [{**S[0], "ops": [*S[0]["ops"], {"id": "off", "k": "partoff", "tool": "co", "name": "KOPAR", "f": 0.1, "vc": 100}]}, *S[1:]]
    for control in ("fanuc", "siemens"):
        t = J.program(SHAFT, {"post": control, "mach": {"kind": "mt"}, "tools": [{**q, "name": q["id"]} for q in tools], "prog": {"no": 1}}, S)["files"][0]["text"]
        end = t[t.index("KOPAR"):]
        assert "G68.2" not in end and "CYCLE800(1" not in end and "G96" in end


def keyed():
    """A stepped shaft along X with a keyway on two of its seats"""
    P, x = [(0, 0)], 0
    for n, r in ((40, 15), (100, 20), (60, 17.5), (40, 15)):
        P += [(x, r), (x + n, r)]
        x += n
    P.append((x, 0))
    F_ = [sketch("s", {"std": "XY"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s", axis={"axis": "X"}, op="new")]
    for k, a, b, w, d in (("1", 52, 128, 12, 15), ("2", 150, 190, 10, 12.5)):
        r, h = w / 2, math.pi / 2
        E = [{"id": k + "0", "t": "line", "p1": (a, -r), "p2": (b, -r)}, {"id": k + "1", "t": "arc", "c": (b, 0), "r": r, "a0": -h, "a1": h, "p1": (b, -r), "p2": (b, r)}, {"id": k + "2", "t": "line", "p1": (b, r), "p2": (a, r)}, {"id": k + "3", "t": "arc", "c": (a, 0), "r": r, "a0": h, "a1": 3 * h, "p1": (a, r), "p2": (a, -r)}]
        F_ += [sketch("k" + k, {"std": "XY", "d": d}, E), F("K" + k, "extrude", sketch="k" + k, h=8, op="cut", flip=1, target="r")]
    return F_


def test_keyways_on_a_lathe_without_a_y_axis():
    part, main = keyed(), {**TURNED, "dir": {"std": "YZ"}}
    side = J.recognise(part, main, {"kind": "tc"})["sides"]
    assert len(side) == 1
    s = {"id": "x", "name": "yan", "kind": "mill", "on": "t", "dir": side[0]["ref"], "flip": side[0]["flip"], "base": {**{k: v for k, v in main.items() if k not in ("id", "name")}, "turned": 1}}
    keys = [f for f in J.recognise(part, s)["features"] if f["k"] == "pocket"]
    assert sorted((f["room"], f["corner"]) for f in keys) == [(10, 5), (12, 6)]
    tools = {12: {"id": "k12", "n": 40, "k": "flat", "d": 12, "name": "k12"}, 10: {"id": "k10", "n": 41, "k": "flat", "d": 10, "name": "k10"}}
    ops = [op(f"k{f['room']:g}", "slot", tools[f["room"]]["id"], refs=f["refs"], ap=3) for f in keys]
    r, b = J.compute(part, s, ops, list(tools.values())), Block(J.job_of(part, s)[1], 0.5)
    for o, f in zip(ops, keys):
        m = r["ops"][o["id"]]["moves"]
        assert min(q[3] for q in m) == pytest.approx(f["z"], abs=1e-3)
        b.cut(m, tools[f["room"]])
        assert b.hit[0] < 0.01
    assert b.gouge() < 0.03
    cam = {"post": "fanuc", "mach": {"kind": "tc"}, "tools": [{**t, "name": t["id"]} for t in PLATES + list(tools.values())], "prog": {"no": 1}}
    t = J.program(part, cam, [{**main, "ops": [ROUGH]}, {**s, "ops": ops}])["files"][0]["text"]
    assert t.count("G19") == 2 and not re.search(r"^[^(]*Y-?\d", t, re.M)
    listed = J.program(part, {**cam, "post": "mazatrol"}, [{**main, "ops": [ROUGH]}, {**s, "ops": ops}])
    assert len(listed["files"]) == 2 and any("yan" in n and "Mazatrol" in n for n in listed["notes"])


def bite(b, z, moves, r, step=0.4):
    """The largest angle over which the rim of a cutter stands in material while it feeds on level z, on a grid of its own."""
    from cam_check import samples
    c = 0.1
    x0, y0, x1, y1 = b
    M = np.ones((int((x1 - x0) / c) + 1, int((y1 - y0) / c) + 1), bool)
    a, worst, n = np.linspace(0, 2 * math.pi, 180, endpoint=False), [], math.ceil(r / c) + 1
    I, K = np.meshgrid(np.arange(-n, n + 1), np.arange(-n, n + 1), indexing="ij")
    S = samples(moves, step)
    for i, (x, y, h, rapid) in enumerate(S):
        if h > z + 1e-3:
            level = False
        else:
            level = i and S[i - 1][2] < z + 1e-3
        u, v = np.round((x + (r + 0.05) * np.cos(a) - x0) / c).astype(int), np.round((y + (r + 0.05) * np.sin(a) - y0) / c).astype(int)
        ok = (u >= 0) & (v >= 0) & (u < M.shape[0]) & (v < M.shape[1])
        if level and not rapid:
            worst.append(M[u[ok], v[ok]].sum() * 2.0)
        ci, ck = round((x - x0) / c), round((y - y0) / c)
        q = np.hypot((ci + I) * c + x0 - x, (ck + K) * c + y0 - y) <= r
        p, w = (ci + I)[q], (ck + K)[q]
        ok = (p >= 0) & (w >= 0) & (p < M.shape[0]) & (w < M.shape[1])
        if h <= z + 1e-3:
            M[p[ok], w[ok]] = False
    return np.array(worst)


SLOT = [sketch("s1", {"std": "XY"}, rect(0, 0, 80, 40)), F("e1", "extrude", sketch="s1", h=20, op="new"), sketch("s2", {"f": "e1/end"}, rect(-5, 12, 60, 28, "p")), F("e2", "extrude", sketch="s2", h=12, op="cut")]


@pytest.mark.parametrize("part,box,z", [(PART, (20, 15, 60, 45), -8), (SLOT, (0, 12, 60, 28), -12)])
def test_trochoidal_clearing_never_stands_in_full_material(part, box, z):
    ref = feature("pocket", part)[0]["refs"] if part is PART else [{"f": "e2/end"}]
    o = op("a", "pocket", "e10", refs=ref, ap=30, ae=1.5, allow=0.2)
    got = {}
    for k in ("offset", "troch"):
        b, r = cut(part, [{**o, "pattern": k}])
        assert b.gouge() < 0.02
        got[k] = b, bite(box, z, r["ops"]["a"]["moves"], 5.0), r["ops"]["a"]
    (b0, w0, r0), (b1, w1, r1) = got["offset"], got["troch"]
    m = inside(b1, *box)
    assert b1.left(m).max() <= b0.left(m).max() + 0.05 and abs(b1.left(m).mean() - b0.left(m).mean()) < 0.05
    full = lambda w: float((w[60:] > 125).mean())  # noqa: E731  # without the way in
    assert full(w0) > 0.15 and full(w1) < 0.03 and r1["time"] < 3 * r0["time"]


SUB = {"id": "t2", "name": "Arka", "kind": "turn", "flip": 1, "sub": "t", "after": 1, "wcs": 55, "stock": {"k": "cyl", "side": 2, "top": 0.5, "low": 0}}


def handover():
    off = {"id": "po", "k": "partoff", "tool": "gc", "f": 0.08, "vc": 90, "bot": -70.5, "smax": 2000}
    return [{**TURNED, "ops": [ROUGH, off]}, {**SUB, "ops": [{"id": "tf", "k": "tface", "tool": "od", "f": 0.2, "vc": 200, "ap": 1}]}]


def test_the_second_spindle_takes_the_part_before_it_is_cut_off(monkeypatch):
    monkeypatch.setitem(BY, "gc", None)
    PLATES.append({"id": "gc", "n": 23, "k": "cutoff", "w": 3, "dep": 25})
    try:
        S, sub = handover(), {"touch": -400, "grip": 12}
        t, notes = text(SHAFT, S, "fanuc", {"kind": "tc", "sub": sub})
        L = t.splitlines()
        at = lambda w: next(i for i, q in enumerate(L) if w in q)  # noqa: E731
        assert at("M111") < at("G199") < at("B-395") < at("B-412") < at("M110") < at("T2323") < at("G198") < at("G14") < at("G55") < at("G15") < at("M30")
        assert t.count("M30") == 1 and t.count("%") == 2 and "denenmedi" in notes
        x, z = [float(q) for q in re.search(r"T2020(?:.|\n)*?G0 X([-\d.]+) Z([-\d.]+)", "\n".join(L[at("G14"):])).groups()]
        assert z > 0
        with pytest.raises(ValueError, match="karşı aynayı"):
            text(SHAFT, S, "siemens", {"kind": "tc", "sub": sub})
        t, _ = text(SHAFT, S, "siemens", {"kind": "tc", "sub": {**sub, "open2": "M170", "close2": "M171"}})
        assert t.index("COUPON(S3,S1)") < t.index("Z2=-412") < t.index("M171") < t.index("COUPOF(S3,S1)") < t.index("MIRROR Z0") < t.index("G55")
        t, notes = text(SHAFT, S, "mazak", {"kind": "tc", "sub": {**sub, "open2": "M1", "close2": "M2", "sync": "M3", "unsync": "M4", "swap": "M900", "back": "M901"}})
        assert "ters işaret" in notes and re.search(r"M900\n(?:.|\n)*?Z-10\.5", t)
        with pytest.raises(ValueError, match="çubuktan ayrılmalı"):
            text(SHAFT, [{**S[0], "ops": [ROUGH]}, S[1]], "fanuc", {"kind": "tc", "sub": sub})
        r = J.compute(SHAFT, S[1], S[1]["ops"], PLATES, {"kind": "tc"})
        assert max(r["handed"][0][0::2]) == pytest.approx(0.5) and max(r["handed"][0][1::2]) == pytest.approx(20, abs=0.02)
    finally:
        PLATES.pop()


def test_a_probe_sets_the_zero_and_checks_sizes():
    TOOLS.append({"id": "pr", "n": 30, "k": "probe", "d": 6, "l": 50})
    try:
        S = {**MILL, "ops": []}
        top, bore = {"f": "e1/end"}, next(h for h in feature("hole") if h["d"] == 8)["refs"]
        o = op("p", "probe", "pr", refs=[top], fz=1000, name="sifir")
        r = J.compute(PART, S, [o], TOOLS)["ops"]["p"]
        q = r["probe"]["L"][0]
        assert (q["k"], q["at"]) == ("z", pytest.approx(0)) and not shapely.box(20, 15, 60, 45).contains(shapely.Point(q["x"], q["y"]))
        low = min(m[3] for m in r["moves"])
        assert low == pytest.approx(0)
        t, notes = text(PART, [{**S, "ops": [o]}], "fanuc", {"kind": "m3"})
        assert "G65 P9811 Z0. S1" in t and t.index("P9832") < t.index("P9811") < t.index("P9833") and "Renishaw" in notes and "M3" not in t.replace("M30", "")
        t, _ = text(PART, [{**S, "ops": [o]}], "heidenhain", {"kind": "m3"})
        assert "TCH PROBE 417" in t and "Q333=+0 ;DATUM" in t
        t, _ = text(PART, [{**S, "ops": [o]}], "siemens", {"kind": "m3"})
        assert "MEAS=1 G1 Z-5" in t and "$P_UIFR[1,Z,TR]=$P_UIFR[1,Z,TR]+R5" in t and t.index("GOTOF PROB_YOK") < t.index("PROB_YOK:")
        t, _ = text(PART, [{**S, "ops": [o]}], "linuxcnc", {"kind": "m3"})
        assert "G38.2 Z-5." in t and "G10 L2 P1 Z[#5223+#105]" in t
        with pytest.raises(ValueError, match="GRBL"):
            text(PART, [{**S, "ops": [o]}], "grbl", {"kind": "m3"})
        w = {**o, "refs": [top, {"f": "e1/s/l3"}, {"f": "e1/s/l0"}]}  # all three axes at once
        L = J.compute(PART, S, [w], TOOLS)["ops"]["p"]["probe"]["L"]
        assert [(q["k"], round(q["at"], 3), q["way"]) for q in L] == [("z", 0, -1), ("x", 2, 1), ("y", 2, 1)] and (L[1]["x"], L[1]["z"]) == pytest.approx((-1, -5))
        t, _ = text(PART, [{**S, "ops": [w]}], "siemens", {"kind": "m3"})
        assert "R5=R1+3-2" in t and "MEAS=1 G1 X4 " in t
        t, _ = text(PART, [{**S, "ops": [w]}], "heidenhain", {"kind": "m3"})
        assert t.count("TCH PROBE 419") == 2 and "Q272=1 " in t and "Q267=+1" in t and "Q261=-2 " in t
        note = lambda *L: " ".join(J.compute(PART, S, L, TOOLS)["ops"]["p"]["notes"])  # noqa: E731
        assert "henüz işlenmedi" in note(o) and "henüz işlenmedi" not in note({**o, "allow": 1}) and "henüz işlenmedi" not in note(op("f", "face", "f50", ap=2), o)
        c = {**o, "refs": bore, "act": "check", "tol": 0.05}
        t, _ = text(PART, [{**S, "ops": [c]}], "fanuc", {"kind": "m3"})
        assert "G65 P9814 D8. H0.05" in t
        t, _ = text(PART, [{**S, "ops": [c]}], "heidenhain", {"kind": "m3"})
        assert "TCH PROBE 421" in t and "Q275=8.0500" in t and "Q273=+82" in t
        t, _ = text(PART, [{**S, "ops": [c]}], "linuxcnc", {"kind": "m3"})
        # the numbers of the four touches, worked out as the control would
        v = {101: 83.02, 102: 80.98, 103: 33.02, 104: 30.98}
        for k, e in re.findall(r"#(10[567])=\[(.+)\]\n", t):
            v[int(k)] = eval(re.sub(r"#(\d+)", lambda m: str(v[int(m[1])]), e).replace("[", "(").replace("]", ")"))
        assert v[105] == pytest.approx(0) and v[106] == pytest.approx(0) and v[107] == pytest.approx(0.04)
    finally:
        TOOLS.pop()


def test_file_names_keep_part_and_clamping():
    from cam.post import stem
    cam = {"prog": {"name": "Çok uzun adı olan tahrik mili, soldaki parça 0001"}}
    a, b = (stem(cam, {"name": f"Bağlama {i}"}) for i in (1, 2))
    assert a != b and a.endswith("_BAGLAMA_1") and len(a) <= 40
    assert stem({"prog": {"name": "Mil 7"}}, {"name": "Bağlama 1"}, 28) == "MIL_7_BAGLAMA_1"


# ---------- tools worked out from the part ----------
def deep():
    """A block with a wide and a narrow deep pocket, a slit, a thin deep slot, and a hole of 1 mm through 50"""
    P = [sketch("s1", {"std": "XY"}, rect(0, 0, 80, 60)), F("e1", "extrude", sketch="s1", h=50, op="new")]
    for i, (x0, x1, h) in enumerate([(6, 34, 30), (44, 50, 30), (60, 60.2, 10), (66, 66.8, 25)]):
        P += [sketch(f"q{i}", {"f": "e1/end"}, rect(x0, 6, x1, 54, f"p{i}")), F(f"c{i}", "extrude", sketch=f"q{i}", h=h, op="cut")]
    return P + [F("h1", "hole", face={"f": "e1/end"}, u=72, v=30, d=1)]


def fitted(part, setup=MILL):
    return [r for r in J.recognise(part, {**setup, "reach": 1})["features"] if "fit" in r]


def reaching(q, i="t"):
    """A tool of the server's answer as the screen sends it, with what is above its cutting part"""
    top = q.get("ln") or q["l"]
    neck = [[q["dn"] / 2, q["l"], top]] if q.get("ln") else []
    return {"id": i, "n": 1, "k": "flat", "d": q["d"], "l": q["l"], "rest": [*neck, [q["ds"] / 2, top, q["out"]], [q["hd"] / 2, q["out"], q["out"] + q["hl"]]]}


def test_tools_come_from_the_room_that_the_part_leaves():
    rows = {(r["k"], r.get("room")): r["fit"] for r in fitted(deep())}
    wide, slot = rows["pocket", 28.0], rows["pocket", 6.0]
    assert wide["clear"]["d"] == 16 and "ln" not in wide["clear"]
    assert slot["clear"]["d"] < 6 and slot["clear"]["ln"] > 30 and slot["clear"]["dn"] < slot["clear"]["d"]
    assert rows["pocket", 0.2]["why"] == "dar"
    assert rows["pocket", 0.8]["why"] == "derin" and rows["pocket", 0.8]["ld"] > 16
    assert rows["hole", None]["why"] == "derin"


def test_the_tools_reach_the_floor_without_touching_the_part():
    part = deep()
    for r in fitted(part):
        for k in ("clear", "wall"):
            if k in r["fit"]:
                t = reaching(r["fit"][k])
                o = op("a", "pocket" if k == "clear" else "contour", "t", refs=r["refs"], ap=2, ae=t["d"] * 0.4, allow=0.3 if k == "clear" else 0)
                q = J.compute(part, MILL, [o], [t])["ops"]["a"]
                assert "error" not in q, q
                assert not [n for n in q["notes"] if "değiyor" in n], (r["room"], k, q["notes"])


def test_small_holes_in_line_are_drilled_from_both_sides():
    """A square tube with a hole of 2 mm across both of its walls"""
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 40, 40)), F("e1", "extrude", sketch="s1", h=30, op="new"),
            sketch("s2", {"f": "e1/end"}, rect(5, 5, 35, 35, "p")), F("e2", "extrude", sketch="s2", h=30, op="cut"),
            sketch("s3", {"std": "XZ"}, circle(20, 15, 1)), F("e3", "extrude", sketch="s3", h=60, op="cut", sym=1)]
    s = J.recognise(part, MILL)["sides"]
    n = [q["n"] for q in s if q["holes"]]
    assert sorted(round(q[1]) for q in n) == [-1, 1]
    q = next(q for q in s if q["holes"])
    r = next(r for r in fitted(part, {**MILL, "id": "t", "dir": q["ref"], "flip": q["flip"]}) if r["k"] == "hole")
    assert r["fit"]["near"] and r["fit"]["far"] and 5 < r["fit"]["depth"] < 8
    assert r["fit"]["drill"]["l"] < 15


def test_a_step_level_with_what_is_known_stays_in_the_shadow():
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 60, 60)), F("e1", "extrude", sketch="s1", h=10, op="new"),
            sketch("s2", {"f": "e1/end"}, rect(20, 20, 40, 40, "q")), F("e2", "extrude", sketch="s2", h=10, op="add")]
    M = J.job_of(part, MILL)[1].mesh
    top = float(M.hi[2])
    for z in (top - 5, top - 10, top - 12):  # a level exactly on the step, then one below it
        M.shadow(z)
    assert M.shadow(top - 12).area == pytest.approx(3600, abs=0.1)


def test_tools_of_holes_keep_the_holder_away_down_to_the_bottom():
    """A hole close to a high wall: the holder follows the tip below the face"""
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 60, 40)), F("e1", "extrude", sketch="s1", h=20, op="new"),
            sketch("s2", {"f": "e1/end"}, rect(0, 0, 30, 40, "q")), F("e2", "extrude", sketch="s2", h=60, op="add"), F("h1", "hole", face={"f": "e1/end"}, u=38, v=20, d=6)]
    r = next(r for r in fitted(part) if r["k"] == "hole")
    for kind, t in (("drill", r["fit"]["drill"]), ("spot", r["fit"]["spot"])):
        top = t["l"]
        rest = [[t.get("ds", t["d"]) / 2, top, t["out"]], [t["hd"] / 2, t["out"], t["out"] + t["hl"]]]
        tool = {"id": "t", "n": 1, "k": kind, "d": t["d"], "l": t["l"], "a": 90 if kind == "spot" else 118, "rest": rest}
        q = J.compute(part, MILL, [op("a", "drill", "t", refs=r["refs"], cycle="spot" if kind == "spot" else "drill")], [tool])["ops"]["a"]
        assert not q.get("error") and not [n for n in q["notes"] if "değiyor" in n], (kind, t, q)


def test_the_cone_of_a_drilled_hole_is_no_narrower_hole():
    P = [(0, 0), (10, 0), (10, 40), (4, 40), (4, 28), (0, 25.6)]
    part = [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": P[i], "p2": P[(i + 1) % len(P)]} for i in range(len(P))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]
    hole = next(r for r in J.recognise(part, LATHE)["features"] if r["k"] == "inside")
    assert (hole["d"], hole["big"]) == (8.0, 8.0) and hole["l"] == pytest.approx(12, abs=1e-3) and hole["z"] == pytest.approx(-14.4, abs=0.02)


def rounded(x0, y0, x1, y1, r):
    def arc(i, x, y, a):
        return {"id": i, "t": "arc", "c": [x, y], "r": r, "a0": a, "a1": a + math.pi / 2}

    def line(i, a, b):
        return {"id": i, "t": "line", "p1": a, "p2": b}
    return [line("a", [x0 + r, y0], [x1 - r, y0]), line("b", [x1, y0 + r], [x1, y1 - r]), line("c", [x1 - r, y1], [x0 + r, y1]), line("d", [x0, y1 - r], [x0, y0 + r]),
            arc("e", x1 - r, y0 + r, -math.pi / 2), arc("f", x1 - r, y1 - r, 0), arc("g", x0 + r, y1 - r, math.pi / 2), arc("h", x0 + r, y0 + r, math.pi)]


def sleeve(*cuts):
    P = [sketch("s1", {"std": "XY"}, circle(0, 0, 31, "a"), circle(0, 0, 24, "b")), F("t", "extrude", sketch="s1", h=90, op="new")]
    for i, (c, flip) in enumerate(cuts):
        P += [sketch(f"w{i}", {"std": "XZ"}, c), F(f"c{i}", "extrude", sketch=f"w{i}", op="cut", h=50, flip=flip)]
    return P


@pytest.mark.parametrize("shape, corner", [(rounded(-9, 30, 9, 62, 4), 4), (rect(-9, 30, 9, 62), None)])
def test_openings_through_the_wall_of_a_tube(shape, corner):
    part, mach = sleeve((shape, 0), (shape, 1)), {"kind": "mt"}
    base = {"id": "t", "kind": "turn", "dir": {"std": "XY"}, "stock": {"k": "cyl", "side": 1, "top": 1}}
    sides = J.recognise(part, base, mach)["sides"]
    assert sorted(q["n"][1] for q in sides if q["holes"]) == [-1, 1]
    for q in sides:
        tilt = {"id": "m", "kind": "mill", "dir": q["ref"], "flip": q["flip"], "base": {**base, "turned": True}, "clear": 10}
        rows = [r for r in J.recognise(part, {**tilt, "reach": 1}, mach)["features"] if r["k"] == "window"]
        near = [r for r in rows if not r.get("far")]
        assert len(near) == 1 and near[0]["corner"] == corner and near[0]["room"] == pytest.approx(18, abs=0.02) and len(rows) == 2
        r = near[0]
        assert r["fit"]["clear"] and r["fit"]["wall"]["d"] <= 2 * (corner or 6)
        b, got = cut(part, [op("p", "pocket", "e6", refs=r["refs"], thru=0.5, allow=0.3), op("c", "contour", "e6", refs=r["refs"], thru=0.5)], tilt)
        assert min(m[3] for m in got["ops"]["c"]["moves"]) == pytest.approx(r["z"] - 0.5, abs=1e-3)


def test_a_plate_with_an_opening_has_one_and_a_blind_pocket_none():
    plate = [sketch("s1", {"std": "XY"}, rect(0, 0, 90, 60)), F("t", "extrude", sketch="s1", h=14, op="new"), sketch("w", {"std": "XY"}, rounded(20, 15, 50, 40, 5)), F("c", "extrude", sketch="w", op="cut", h=30, flip=1)]
    assert [r["k"] for r in J.recognise(plate, MILL)["features"]].count("window") == 1
    blind = [*plate[:2], sketch("w", {"f": "t/end"}, rounded(20, 15, 50, 40, 5)), F("c", "extrude", sketch="w", op="cut", h=6)]
    kinds = [r["k"] for r in J.recognise(blind, MILL)["features"]]
    assert "window" not in kinds and "pocket" in kinds


def test_a_reamer_on_the_axis_goes_down_once_and_comes_out_at_its_feed():
    s = {"id": "s1", "kind": "turn", "dir": {"std": "XY"}, "stock": {"k": "cyl", "side": 2, "top": 1, "low": 0}}
    P = [(0, 0), (10, 0), (10, 30), (3, 30), (3, 12), (0, 10)]
    feats = [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": p, "p2": q} for i, (p, q) in enumerate(zip(P, P[1:] + P[:1]))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new")]
    o = {"id": "a", "k": "tdrill", "tool": "r", "cycle": "ream", "bot": -18, "s": 300, "f": 0.1}
    r = J.compute(feats, s, [o], [{"id": "r", "k": "ream", "d": 6, "l": 40}])["ops"]["a"]
    assert [(m[0], m[3]) for m in r["moves"] if m[0] == 1] == [(1, -18.0), (1, 2.0)]
