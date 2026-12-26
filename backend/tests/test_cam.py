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
    levels = {round(a[1], 4) for o in r.values() for rapid, a, b in lathe_points(o["moves"]) if not rapid and abs(a[1] - b[1]) < 1e-6 and abs(a[0] - b[0]) > 1}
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
    bar = next(i for i, s in enumerate(rows) if s[1:3] == ["BAR", "OUT"])
    got = [s for s in rows[bar + 2: bar + 7]]
    assert got[0][:4] == ["1", "LIN", "C", "1."] and got[0][-3:-1] == ["30.", "22."]  # Ø30 with a chamfer of 1 to a depth of 22
    assert got[1][1] == "LIN" and got[1][-3:-1] == ["40.", "55."]  # over the groove to the slope
    assert got[2][1] == "TPR" and got[2][2:6] == ["40.", "55.", "50.", "60."]
    assert got[3][-3:-1] == ["50.", "80."]
    grv = next(i for i, s in enumerate(rows) if s[1:3] == ["GRV", "OUT"])
    assert rows[grv + 2][1:5] == ["40.", "35.", "34.", "35."]
    assert any(s[1:3] == ["BAR", "IN"] for s in rows) and "NOTLAR" in t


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
        J.program(shaft(), PBQ, [{**LATHE, "ops": [face, {"id": "9", "k": "thread", "name": "Diş", "tool": "th", "d": 50, "pitch": 1.5, "z0": -78, "z1": -62, "s": 500}]}])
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
