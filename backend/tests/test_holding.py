"""Further clampings of a part: what is left, how it can be held, whether a tool runs into it, and the jaws made for it."""
import math

import cadquery as cq
import numpy as np
import pytest
import shapely
from test_cam import BY, CUTTERS, LATHE, MILL, PART, SHAFT, TOOLS, TURNED, TURNING, op, shaft
from test_parametric import F, circle, rect, sketch

import cad_engine
import cam.job as J
from cam import hold, remain

# a housing 100×60×30: a pocket above, a pocket below and a hole through
BOX = [
    sketch("s1", {"std": "XY"}, rect(0, 0, 100, 60)), F("e1", "extrude", sketch="s1", h=30, op="new"),
    sketch("s2", {"f": "e1/end"}, rect(20, 15, 60, 45, "p")), F("e2", "extrude", sketch="s2", h=10, op="cut"),
    sketch("s3", {"f": "e1/start"}, rect(25, -40, 75, -20, "q")), F("e3", "extrude", sketch="s3", h=8, op="cut"),
    F("h1", "hole", face={"f": "e1/end"}, u=85, v=30, d=8),
]
CLOVER = [
    sketch("s1", {"std": "XY"}, circle(0, 0, 30)), F("e1", "extrude", sketch="s1", h=12, op="new"),
    *(q for i, (x, y) in enumerate(((28, 0), (-14, 24), (-14, -24))) for q in (sketch(f"t{i}", {"std": "XY"}, circle(x, y, 14, "b")), F(f"g{i}", "extrude", sketch=f"t{i}", h=12, op="add"))),
    sketch("s5", {"f": "e1/start"}, circle(0, 0, 12, "e")), F("e5", "extrude", sketch="s5", h=5, op="cut"),
]
FIRST = {"kind": "mill", "stock": {"k": "box", "side": 2, "top": 1, "low": 8}}
TOP = ["face", "contour", "rough", "drill"]
BACK = {"kind": "mill", "flip": 1, "stock": {"k": "box", "side": 2, "top": 8}, "org": {"x": 0, "y": 0, "z": "part"}}


def after(part, groups, mach="m3", **o):
    return remain.remaining(part, groups, {"kind": mach}, **o)


def by(way):
    return {h["k"]: h for h in way["holds"]}


def test_what_one_clamping_leaves():
    r = after(BOX, [{"setup": FIRST, "ops": TOP}])
    assert {q["ref"]["f"] for q in r["left"]} == {"e1/start", "e3/end", "e3/s/q0", "e3/s/q1", "e3/s/q2", "e3/s/q3"}
    under = 100 * 60 - 50 * 20 - math.pi * 16
    assert next(q["area"] for q in r["left"] if q["ref"]["f"] == "e1/start") == pytest.approx(under, abs=0.5)
    w = r["ways"][0]
    assert w["flip"] and w["share"] == 1 and len(w["faces"]) == 6 and not r["hidden"]
    # what was below the part is now on top of it
    assert (w["setup"]["stock"]["top"], w["setup"]["stock"]["low"]) == (8, 0)
    done = after(BOX, [{"setup": FIRST, "ops": TOP}, {"setup": w["setup"], "ops": ["face", "pocket"]}])
    assert not done["left"] and not done["ways"]


def test_nothing_is_asked_for_where_a_direction_of_the_same_clamping_would_do():
    part = [*BOX, sketch("s9", {"std": "XZ"}, circle(10, 15, 3, "x")), F("e9", "extrude", sketch="s9", h=20, op="cut", symmetric=1)]
    side = {q["ref"]["f"] for q in after(part, [{"setup": FIRST, "ops": TOP}], "m5")["same"]}
    assert side and side <= {"e9/s/x", "e9/end", "e9/start"}
    assert not after(part, [{"setup": FIRST, "ops": TOP}], "m3")["same"]


def test_flat_walls_go_into_a_vise_and_round_ones_into_jaws_made_for_them():
    h = by(after(BOX, [{"setup": FIRST, "ops": TOP}])["ways"][0])
    assert next(iter(h)) == "vise" and h["vise"]["w"] == 60 and h["vise"]["a"] % 180 == 90 and not h["vise"]["special"]
    assert h["vise"]["h"] <= 29
    w = after(CLOVER, [{"setup": FIRST, "ops": ["face", "contour"]}])["ways"][0]
    h = by(w)
    assert "vise" not in h and next(iter(h)) == "soft" and h["soft"]["special"]
    assert "mag" not in by(after(CLOVER, [{"setup": FIRST, "ops": ["face", "contour"]}], steel=False)["ways"][0])


def test_a_turned_part_is_held_by_a_seat_of_the_other_end():
    r = after(SHAFT, [{"setup": TURNED, "ops": ["tface", "trough", "tfinish"]}], "tc")
    w = r["ways"][0]
    assert w["setup"]["kind"] == "turn" and w["flip"] and w["setup"]["stock"]["side"] == 0
    assert "e1/start" in {q["ref"]["f"] for q in w["faces"]}
    c = by(w)["chuck"]
    assert c["d"] == 30 and c["h"] == pytest.approx(30, abs=0.01)  # up to the shoulder
    # with a part-off the back is only faced when it is asked for: it is not left
    assert "e1/start" not in {q["ref"]["f"] for q in after(SHAFT, [{"setup": TURNED, "ops": ["tface", "trough", "tfinish", "partoff"]}], "tc")["left"]}


def test_a_tool_that_would_cut_the_jaws_is_found():
    pocket = [f for f in J.recognise(BOX, BACK)["features"] if f["k"] == "pocket"]
    ops = [op("o", "contour", "e10", ap=5), op("p", "pocket", "e6", refs=pocket[0]["refs"], ap=2, ae=3)]
    free = J.compute(BOX, BACK, ops, TOOLS)["ops"]
    assert not any("error" in q or "clash" in q for q in free.values())
    r = J.compute(BOX, {**BACK, "hold": {"k": "vise", "h": 15, "a": 90}}, ops, TOOLS)
    hit = r["ops"]["o"]["clash"]
    assert "çene" in hit["name"] and 4 < hit["deep"] <= 15.1 and "clash" not in r["ops"]["p"]
    assert {q["name"] for q in r["fix"]} >= {"Sabit çene", "Hareketli çene"}
    S = [{**BACK, "id": "a", "name": "B", "hold": {"k": "vise", "h": 15, "a": 90}, "ops": ops[:1]}]
    cam = {"post": "fanuc", "mach": {"kind": "m3"}, "tools": [{**t, "name": t["id"]} for t in TOOLS], "prog": {"no": 1}}
    with pytest.raises(ValueError, match="bağlamaya çarpıyor"):
        J.program(BOX, cam, S)
    assert J.program(BOX, cam, [{**S[0], "ops": ops[1:]}])["files"]


def test_the_jaws_stay_with_the_part_when_the_setup_is_turned():
    for rot in (0, 30, 90):
        job = J.job_of(BOX, {**BACK, "rot": rot, "hold": {"k": "vise", "h": 15, "a": 90}})[1]
        P = job.mesh.shadow(job.mesh.lo[2] - 1)
        for q in job.held[:2]:
            assert q["P"].distance(P) < 1e-3 and q["P"].intersection(P).area < 0.1
            assert shapely.shared_paths(q["P"].buffer(0.01).exterior, P.exterior) is not None and q["P"].buffer(0.02).intersection(P.exterior).length > 95


def test_clamps_are_gone_around():
    # a plate with a step: the clamps stand on the step, the upper face is cut
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 160, 100)), F("e1", "extrude", sketch="s1", h=12, op="new"), sketch("s2", {"f": "e1/end"}, rect(40, 20, 120, 80, "u")), F("e2", "extrude", sketch="s2", h=10, op="add")]
    s = {"kind": "mill", "stock": {"k": "box", "side": 0, "top": 1}, "org": {"x": 0, "y": 0, "z": "part"}}
    up = [{"f": "e2/end", "p": [80, 50, 22]}]
    h = {q["k"]: q for q in remain.holding(part, s, up)}["clamp"]
    assert len(h["C"]) >= 2 and all(q["z"] == 12 for q in h["C"])
    job = J.job_of(part, {**s, "hold": h})[1]
    assert not job.avoid.is_empty and not job.avoid.intersects(shapely.box(-40, -30, 40, 30))
    face = [op("f", "contour", "e10", refs=[f for f in J.recognise(part, s)["features"] if f["k"] in ("outline", "step")][0]["refs"], ap=4)]
    r = J.compute(part, {**s, "hold": h}, face, TOOLS)["ops"]["f"]
    assert "clash" not in r


@pytest.mark.parametrize("part, setup, k", [(BOX, BACK, "soft"), (CLOVER, BACK, "soft"), (CLOVER, BACK, "nest"), (SHAFT, {**TURNED, "flip": 1}, "chuck"), (SHAFT, {**TURNED, "flip": 1}, "pie")])
def test_the_part_fits_into_what_is_made_for_it(part, setup, k):
    h = {"k": k, "h": 8, "a": 20 if k == "soft" else 0, "d": 30}
    q = remain.fixture(part, {**setup, "hold": h})
    s = cad_engine._brep_from_text(q["brep"])
    b = s.BoundingBox()
    assert b.zmin == pytest.approx(0, abs=1e-6)
    assert s.isValid() and s.Volume() == pytest.approx(q["volume"], abs=0.1)
    own = region(q["own"])
    # the outline of the part's lowest 8 mm lies in the opening, and close to it
    low = s.intersect(cq.Workplane("XY").box(400, 400, 7.98, centered=(True, True, False)).translate((0, 0, 0.01)).val())
    P, T = low.tessellate(0.01, 0.1)
    P = np.array([p.toTuple()[:2] for p in P])
    assert max(own.distance(shapely.Point(p)) for p in P) < 0.02
    assert shapely.MultiPoint(P).convex_hull.area > 0.97 * (own.convex_hull.area if k == "chuck" else shapely.MultiPoint(P).convex_hull.area)


def region(loops):
    out = hold.EMPTY
    for L in loops:
        if L[0]["t"] == "circle":
            p = shapely.Point(L[0]["c"]).buffer(L[0]["r"], quad_segs=90)
        else:
            C = []
            for c in L:
                if c["t"] == "line":
                    C += [c["p1"], c["p2"]]
                else:
                    a0, w = c["a0"], (c["a1"] - c["a0"]) % (2 * math.pi)
                    t = np.linspace(a0, a0 + w, 40)[:: -1 if c.get("rev") else 1]
                    C += [(c["c"][0] + c["r"] * math.cos(a), c["c"][1] + c["r"] * math.sin(a)) for a in t]
            p = shapely.Polygon(C).buffer(0)
        assert p.is_valid
        out = out.symmetric_difference(p)
    return out


def test_standard_holding_needs_no_drawing():
    with pytest.raises(ValueError, match="standart"):
        remain.fixture(BOX, {**BACK, "hold": {"k": "vise", "h": 10}})


def test_a_first_clamping_needs_material_below_the_part():
    assert remain.holding(BOX, FIRST)[0]["h"] == 7 and "low" not in remain.holding(BOX, FIRST)[0]
    bare = remain.holding(BOX, {**FIRST, "stock": {"k": "box", "low": 0}})  # the way of holding says what has to be left below for it
    assert bare[0]["k"] == "vise" and bare[0]["low"] == 8 and bare[0]["h"] == 7 and all(q["low"] >= 3 for q in bare)
    assert remain.holding(SHAFT, TURNED)[0]["k"] == "chuck"
    assert BY


def test_what_the_jaws_cover_is_told():
    r = after(BOX, [{"setup": FIRST, "ops": TOP}], options=False, then={**BACK, "hold": {"k": "vise", "h": 15, "a": 90}})
    assert r["left"] and not any(q.get("hid") for q in r["left"])
    r = after(SHAFT, [{"setup": TURNED, "ops": ["tface", "trough", "tfinish"]}], "mt", options=False, then={**TURNED, "flip": 1, "hold": {"k": "pie", "h": 30}})
    assert "e4/s/h" in {q["ref"]["f"] for q in r["left"] if q.get("hid")} and "e1/start" not in {q["ref"]["f"] for q in r["left"] if q.get("hid")}
    r = after(SHAFT, [{"setup": TURNED, "ops": ["tface", "trough", "tfinish"]}], "mt", options=False, then={**TURNED, "flip": 1, "hold": {"k": "chuck", "h": 15, "d": 30}})
    assert not any(q.get("hid") for q in r["left"])  # the cross hole stays above the jaws


PIN = [(0, 0), (5, 0), (5, 14), (3.8, 14), (3.8, 15.6), (5, 15.6), (5, 24), (3, 24), (3, 25), (5, 25), (5, 34), (0, 34)]
PIN = [{"id": "s1", "type": "sketch", "params": {"plane": {"std": "XZ"}, "curves": [{"id": f"q{i}", "t": "line", "p1": p, "p2": PIN[(i + 1) % len(PIN)]} for i, p in enumerate(PIN)]}},
       {"id": "r", "type": "revolve", "params": {"sketch": "s1", "axis": {"axis": "Z"}, "op": "new"}}]


@pytest.mark.parametrize("k", ["chuck", "collet"])
def test_a_bar_is_held_behind_the_part(k):
    h = {q["k"]: q for q in remain.holding(PIN, TURNED)}[k]
    job = J.job_of(PIN, {**TURNED, "stock": {**TURNED["stock"], "low": h["low"]}, "hold": h})[1]
    assert max(q["z1"] for q in job.held) <= job.part_bottom - 4  # room for cutting off
    bar = shapely.Point(0, 0).buffer(6.9)
    for i, a in enumerate(job.held):
        assert a["P"].intersection(bar).area < 0.01, a["name"]
        for b in job.held[i + 1:]:  # the jaws of a thin bar do not run into each other
            assert min(a["z1"], b["z1"]) <= max(a["z0"], b["z0"]) + 1e-6 or a["P"].intersection(b["P"]).area < 0.01


def test_a_part_stands_out_of_its_jaws():
    job = J.job_of(PIN, {**TURNED, "flip": 1, "stock": {"k": "cyl", "side": 0, "top": 0.5, "low": 0}})[1]
    W = {q["k"]: q["h"] for q in hold.ways(job, [])[::-1]}
    assert {"chuck", "pie", "collet"} <= set(W) and max(W[k] for k in ("chuck", "pie", "collet")) <= 0.61 * 34


def test_a_groove_as_wide_as_its_insert():
    key, job = J.job_of(PIN, TURNED)
    r = J.one(key, job, {"id": "g", "k": "groove", "z0": -10, "z1": -9, "f": 0.05, "vc": 80}, {"id": "x", "k": "groove", "w": 1, "rc": 0.1, "dep": 5}, job.top, None)
    assert "error" not in r and min(m[1] for m in r["moves"] if m[0] in (1, 2, 3)) == pytest.approx(3, abs=0.01)


def joined(post, kind="mill"):
    mill = kind == "mill"
    part, one = (PART, MILL) if mill else (shaft(), LATHE)
    first = {**one, "id": "s1", "name": "Bağlama 1", "wcs": 54}
    then = {**one, "id": "s2", "name": "Bağlama 2", "wcs": 55, "flip": 1, "from": "s1", "hold": {"k": "soft" if mill else "pie", "h": 5}}
    ops = [op("a", "face", "f50", ap=1, ae=30)] if mill else TURNING[:1]
    return J.program(part, {"tools": TOOLS if mill else CUTTERS, "post": post}, [{**first, "ops": ops}, {**then, "ops": [{**o, "id": o["id"] + "2"} for o in ops]}])


@pytest.mark.parametrize("post,kind,stop", [("fanuc", "turn", "M00"), ("mazak", "turn", "M00"), ("siemens", "turn", "M0"), ("linuxcnc", "turn", "M0"), ("fanuc", "mill", "M00"), ("siemens", "mill", "M0"), ("heidenhain", "mill", "M0"), ("linuxcnc", "mill", "M0"), ("grbl", "mill", "M0")])
def test_the_program_stops_until_the_part_is_turned_over(post, kind, stop):
    r = joined(post, kind)
    assert len(r["files"]) == 1 and any("program" in n and "durur" in n for n in r["notes"])
    L = [q.split(" ", 1)[1] if post == "heidenhain" else q for q in r["files"][0]["text"].strip().split("\n")]
    at = L.index(stop)
    assert "M5" in L[:at] and any("DURAK" in q for q in L[:at]) and any("TERS CEVIRIN" in q for q in L[:at])  # the spindle stands still and the operator is told what to do
    cut = lambda M: [q for q in M if "F" in q and ("X" in q or "Z" in q) and q[0] != "(" and q[0] != ";"]  # noqa: E731
    assert cut(L[:at]) and cut(L[at:]) and sum(q == "M30" for q in L) == 1 and "M30" in L[at:]
    assert post == "heidenhain" or not any("G55" in q for q in L[:at] if q[0] not in "(;") and any("G55" in q for q in L[at:] if q[0] not in "(;")


def test_faces_near_the_chuck_can_be_left_to_the_next_clamping():
    """A round bar with a flat pocket near the chuck and one at the front: the place is measured, and what is left on purpose counts as not made"""
    part = [sketch("s1", {"std": "XY"}, circle(0, 0, 20)), F("e1", "extrude", sketch="s1", h=100, op="new")]
    for k, z in (("near", 5), ("far", 80)):
        part += [sketch(f"s{k}", {"std": "XZ", "d": 15}, rect(-6, z, 6, z + 12, k)), F(k, "extrude", sketch=f"s{k}", h=10, op="cut", flip=1)]
    turn = {"kind": "turn", "stock": {"k": "cyl", "side": 2, "top": 1, "low": 10}, "org": {"z": "part"}}
    side = next(q for q in J.recognise(part, turn, {"kind": "mt"})["sides"] if q["n"][1] < -0.99)
    assert {q["f"].split("/")[0] for q in side["refs"]} == {"near", "far"}  # both are known by it, not only the larger one
    tilt = {"kind": "mill", "on": "a", "dir": side["ref"], "flip": side["flip"], "base": turn}
    floors = [r["refs"] for r in J.recognise(part, tilt, {"kind": "mt"})["features"] if r["k"] in ("pocket", "step")]
    at = remain.spans(part, turn, [*floors, [{"f": "gone", "i": 0}]])
    assert at["length"] == 100 and at["at"][-1] is None and sorted(at["at"][:-1]) == [[5, 17], [80, 92]]
    near = floors[[q[0] for q in at["at"][:-1]].index(5)]
    group = lambda later: [{"setup": {**turn, "later": later}, "ops": ["tface", "trough", "tfinish", "partoff"], "on": [{"setup": tilt, "ops": ["pocket"]}]}]  # noqa: E731
    left = lambda later: remain.remaining(part, group(later), {"kind": "mt"})  # noqa: E731
    assert not left([])["left"]
    r = left(near)
    assert [q["ref"]["f"] for q in r["left"]] == [near[0]["f"]] and not r["same"]
    w = next(q for q in r["ways"] if q["flip"])
    assert w["need"] == 1 and any(h["ok"] and not h["cover"] for h in w["holds"])


def test_jaws_reach_the_plate_above_a_hub_and_nothing_stands_under_its_bore():
    """A plate with a hub below and a bore through both: flat jaws hold the plate, and the parallels lie under it, beside the bore"""
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 120, 80)), F("e1", "extrude", sketch="s1", h=15, op="new"),
            sketch("s2", {"f": "e1/end"}, circle(60, 40, 25)), F("e2", "extrude", sketch="s2", h=20, op="add"),
            sketch("s3", {"std": "XY"}, circle(60, 40, 15)), F("e3", "extrude", sketch="s3", h=35, op="cut", flip=1)]
    setup = {"kind": "mill", "flip": 1, "stock": {"k": "box", "side": 0, "top": 1, "low": 0}, "org": {"x": 0, "y": 0, "z": "part"}}
    faces = [{"f": "e1/start", "i": 0}, {"f": "e3/c", "i": 0}]
    vise = next(h for h in remain.holding(part, setup, faces) if h["k"] == "vise")
    assert vise["h"] >= 20 + 7 and vise["w"] == 80
    L = J.job_of(part, {**setup, "hold": vise})[1].held
    rests = [q for q in L if q["name"] == "Paralel altlık"]
    assert len(rests) == 2 and all(q["z1"] == pytest.approx(-15, abs=0.01) for q in rests)  # under the plate, 20 above the hub
    assert all(shapely.distance(q["P"], shapely.Point(0, 0)) > 15 + 5 for q in rests)


PLATE = [  # a large plate with a pocket, bores through it and a round corner cut out
    sketch("s1", {"std": "XY"}, rect(0, 0, 420, 310)), F("e1", "extrude", sketch="s1", h=36, op="new"),
    sketch("s2", {"f": "e1/end"}, rect(90, 70, 330, 240, "p")), F("e2", "extrude", sketch="s2", h=14, op="cut"),
    sketch("s3", {"f": "e1/end"}, [*circle(45, 45, 9, "a"), *circle(375, 265, 9, "b")]), F("e3", "extrude", sketch="s3", h=40, op="cut"),
]
BLOCK = {"kind": "mill", "stock": {"k": "box", "side": 2, "top": 1, "low": 0}, "org": {"x": 0, "y": 0, "z": "part"}}


def apart(L):
    """No part of what holds it stands inside another one"""
    for i, a in enumerate(L):
        for b in L[i + 1:]:
            if {a["name"], b["name"]} not in ({"Köşebent", "Saplama"}, {"Sıkma köprüsü", "Saplama"}) and min(a["z1"], b["z1"]) > max(a["z0"], b["z0"]) + 1e-6:
                assert a["P"].intersection(b["P"]).area < 0.1, (a["name"], b["name"])


def test_a_large_block_has_more_ways_than_a_vise():
    L = remain.holding(PLATE, BLOCK)
    h = {q["k"]: q for q in L}
    assert not h["vise"]["ok"] and not h["vise2"]["ok"] and L[0]["k"] == "side" and h["mag"]["ok"] and h["vac"]["ok"]
    assert "mag" not in {q["k"] for q in remain.holding(PLATE, BLOCK, steel=False)}
    wide = {q["k"]: q for q in remain.holding(PLATE, BLOCK, wide=400)}  # a vise that opens further
    assert wide["vise"]["ok"] and wide["vise2"]["ok"]
    top = [r["refs"][0] for r in J.recognise(PLATE, BLOCK)["features"] if r["k"] == "pocket"]
    for k in ("side", "vise2", "mag", "vac"):
        q = wide[k]
        s = {**BLOCK, "stock": {**BLOCK["stock"], "low": q["low"]}, "hold": q}
        job = J.job_of(PLATE, s)[1]
        apart(job.held)
        for w in job.held:  # it holds the block below the part and nowhere else
            assert w["z1"] <= job.part_bottom - 0.9 and (w["z1"] <= job.bottom + 1e-6 or w["P"].intersection(job.stock).area < 0.1), w["name"]
        r = J.compute(PLATE, s, [op("a", "contour", "e10", ap=5), op("b", "pocket", "e10", refs=top, ap=4, ae=5)], TOOLS)["ops"]
        assert not any("error" in w or "clash" in w for w in r.values()), (k, r)


def test_a_large_part_turned_over_is_pressed_from_the_side_or_lies_in_two_halves():
    s = {**BLOCK, "flip": 1, "stock": {"k": "box", "side": 0, "top": 1, "low": 0}}
    faces = [{"f": "e1/start", "i": 0}]
    h = {q["k"]: q for q in remain.holding(PLATE, s, faces)}
    assert h["side"]["ok"] and len(h["side"]["at"]) == 3 and h["frame"]["ok"] and not h["vise"]["ok"]
    for k in ("side", "frame"):
        for rot in (0, 90):
            job = J.job_of(PLATE, {**s, "rot": rot, "hold": h[k]})[1]
            P = job.mesh.shadow(job.mesh.lo[2] - 1)
            apart(job.held)
            beside = [q for q in job.held if q["z1"] > job.mesh.lo[2] + 1]
            assert beside and all(q["P"].intersection(P).area < 0.1 and q["P"].distance(P) < 0.1 for q in beside)
            assert all(q["P"].intersection(hold.openings(job)).area < 0.1 for q in job.held if q["z1"] == pytest.approx(job.mesh.lo[2], abs=0.01))  # a drill comes out into room
    q = remain.fixture(PLATE, {**s, "hold": h["frame"]})
    assert q["k"] == "frame" and q["at"] == h["frame"]["at"] and cad_engine._brep_from_text(q["brep"]).isValid()


def test_a_tall_thin_part_stands_against_an_angle_plate():
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 130, 45)), F("e1", "extrude", sketch="s1", h=170, op="new")]
    s = {**BLOCK, "stock": {"k": "box", "side": 0, "top": 1, "low": 0}}
    L = remain.holding(part, s, [{"f": "e1/end", "i": 0}])
    h = {q["k"]: q for q in L}
    assert h["angle"]["ok"] and h["angle"]["score"] > h["vise"]["score"]
    job = J.job_of(part, {**s, "hold": h["angle"]})[1]
    P = job.mesh.shadow(job.mesh.lo[2] - 1)
    assert all(q["P"].intersection(P).area < 0.1 for q in job.held if q["z1"] > job.mesh.lo[2] + 1)
    apart(job.held)
