"""What keeps the machining time short: no tool in the air, no needless way down, stiff tools first, each place from its near side."""
import math

import numpy as np
import pytest
from cam_check import Block, samples
from test_cam import MILL, cut, deep, op, reaching
from test_parametric import F, circle, rect, sketch

import cam.job as J
from cam import post, reach, remain
from cam.mill import Mill

# a tube closed at the lower end, two windows on each side, and small holes that only the closed end is near to
CUP = [
    sketch("s1", {"std": "XY"}, circle(0, 0, 50, "a")), F("e1", "extrude", sketch="s1", h=160, op="new"),
    sketch("s2", {"f": "e1/end"}, circle(0, 0, 44, "b")), F("e2", "extrude", sketch="s2", h=130, op="cut"),
    sketch("s3", {"std": "XZ"}, rect(-28, 50, 28, 140, "w")), F("e3", "extrude", sketch="s3", h=120, op="cut", symmetric=1),
    sketch("s4", {"f": "e1/start"}, circle(30, 0, 1.6, "h")), F("e4", "extrude", sketch="s4", h=30, op="cut"),
]
LATHE = {"id": "t", "name": "Bağlama 1", "kind": "turn", "dir": {"std": "XY"}, "stock": {"k": "cyl", "side": 2, "top": 1, "low": 10}}
OPS = ["tface", "trough", "tfinish", "tdrill", "bore", "borefin", "partoff"]


def window(half=False):
    base = {**LATHE, "turned": 1}
    for q in J.recognise(CUP, LATHE)["sides"]:
        s = {"id": "w", "name": "Yön", "kind": "mill", "on": "t", "dir": q["ref"], "flip": q["flip"], "base": base, "reach": 1}
        w = [r for r in J.recognise(CUP, s)["features"] if r["k"] == "window" and not r.get("far")]
        if w and abs(q["n"][2]) < 1e-6:
            return s, w[0], q
    raise AssertionError("no window")


def test_a_window_is_cut_only_where_the_wall_stands():
    s, w, _ = window()
    t, o = {"id": "e16", "k": "flat", "d": 16}, op("a", "pocket", "e16", refs=w["refs"], ap=2.03, ae=7.2, allow=0.3, thru=0.5)
    r = J.compute(CUP, s, [o], [t])["ops"]["a"]
    assert "error" not in r, r
    job = J.job_of(CUP, s)[1]
    # places all through the wall, and the time at which the tool gets to each
    L = samples(r["moves"], 1.0)
    f = job.base.frame
    P = []
    for z in np.arange(60, 131, 4.0):
        for x in np.arange(-26, 27, 4.0):
            for rad in (44.3, 47.0, 49.7):
                P += [(x, side * math.sqrt(rad ** 2 - x * x), z) for side in (1, -1)]
    Q = job.mesh.put(np.array(P))
    Q = Q[Q[:, 2] > w["z"]]
    assert len(Q) > 500 and f
    d = np.hypot(Q[:, None, 0] - L[None, :, 0], Q[:, None, 1] - L[None, :, 1])
    on = (d < 7.9) & (Q[:, None, 2] > L[None, :, 2])

    assert on.any(1).all()  # nothing of the wall stays
    first = on.argmax(1)
    assert not L[first, 3].any()  # and no rapid runs into it
    way = r["cut"]
    job.setup["base"] = {**job.setup["base"], "turned": 0}  # as if the bar were solid
    assert way < 0.9 * J.measure(Mill(job, o, t).run().moves, o, "mill")["cut"]


def test_rings_are_joined_at_any_height():
    """The tool goes down once in each layer, also where its height is no round number"""
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 100, 80)), F("e1", "extrude", sketch="s1", h=30, op="new"), sketch("s2", {"f": "e1/end"}, rect(10, 10, 90, 70, "p")), F("e2", "extrude", sketch="s2", h=20, op="cut")]
    refs = next(f for f in J.recognise(part, MILL)["features"] if f["k"] == "pocket")["refs"]
    for ap in (5, 20 / 7):
        _, r = cut(part, [op("a", "pocket", "e10", refs=refs, ap=ap, ae=4.5)])
        Z = [m[3] for m in r["ops"]["a"]["moves"]]
        assert sum(1 for m in r["ops"]["a"]["moves"] if m[0] == 0) <= 3 * math.ceil(21 / ap) + 4, len(Z)


def comb():
    """A wide pocket with three long narrow slots at one depth: the slots ask for a slender tool"""
    L = [(10, 10, 32, 60), (31, 12, 100, 17), (31, 32, 100, 37), (31, 52, 100, 57)]
    P = [sketch("s1", {"std": "XY"}, rect(0, 0, 110, 70)), F("e1", "extrude", sketch="s1", h=40, op="new")]
    return P + [q for i, b in enumerate(L) for q in (sketch(f"q{i}", {"f": "e1/end"}, rect(*b, f"p{i}")), F(f"c{i}", "extrude", sketch=f"q{i}", h=32, op="cut"))]


def test_stiff_tools_go_before_the_slender_one():
    part = comb()
    w = next(r for r in J.recognise(part, {**MILL, "reach": 1})["features"] if r["k"] == "pocket")
    last, before = w["fit"]["clear"], w["fit"]["before"]
    assert last["d"] <= 5 and last["ld"] > reach.LONG
    assert before and all(reach.rate(t) > reach.rate(last) and t["ld"] <= max(8, 0.75 * last["ld"]) for t in before)
    vals = lambda t: {"ap": t["d"] * 0.5, "ae": t["d"] * 0.45, "allow": last.get("left", 0.3), "refs": w["refs"]}  # noqa: E731
    tools = [reaching(t, f"b{i}") for i, t in enumerate(before)] + [reaching(last, "z")]
    did = [{"d": t["d"], **({"bot": t["bot"]} if t["bot"] is not None else {})} for t in before]
    first = [op(f"o{i}", "pocket", f"b{i}", **vals(t), did=did[:i], **({"bot": t["bot"]} if t["bot"] is not None else {})) for i, t in enumerate(before)]
    alone = J.compute(part, MILL, [op("z", "pocket", "z", **vals(last))], tools)["ops"]["z"]
    r = J.compute(part, MILL, [*first, op("z", "pocket", "z", **vals(last), did=did)], tools)["ops"]
    assert all("error" not in q for q in r.values()), r
    assert r["z"]["cut"] < 0.85 * alone["cut"]
    from cam_check import Block
    a, b = (Block(J.job_of(part, MILL)[1], 0.5) for _ in range(2))
    a.cut(alone["moves"], tools[-1])
    for o, t in zip([*first, {"id": "z"}], tools):
        b.cut(r[o["id"]]["moves"], t)
    assert b.gouge() < 0.01 and b.hit[0] < 0.01
    assert (b.H - a.H).max() < 0.1  # together they leave no more than the slender one alone


def test_a_usual_pocket_needs_no_more_tools():
    assert not any("before" in r["fit"] for r in J.recognise(deep(), {**MILL, "reach": 1})["features"] if r["k"] == "pocket" and r["room"] > 20 and "fit" in r)


def test_what_no_tool_reached_is_left_to_the_next_clamping():
    hole = next(r for r in J.recognise(CUP, {**LATHE, "reach": 1})["features"] if r["k"] == "hole")
    assert hole["fit"].get("why") or hole["fit"]["drill"]["hl"] > 60  # from the open end it lies at the bottom of the tube
    group = {"setup": LATHE, "ops": OPS + ["drill"]}
    seen = {q["ref"]["f"] for q in remain.remaining(CUP, [group], {"kind": "mt"})["left"]}
    told = remain.remaining(CUP, [{**group, "setup": {**LATHE, "later": hole["refs"]}}], {"kind": "mt"})
    assert hole["refs"][0]["f"] not in seen and hole["refs"][0]["f"] in {q["ref"]["f"] for q in told["left"]}
    w = told["ways"][0]
    assert w["flip"] and hole["refs"][0]["f"] in {q["ref"]["f"] for q in w["faces"]}
    back = next(r for r in J.recognise(CUP, {**LATHE, **w["setup"], "reach": 1})["features"] if r["k"] == "hole")
    assert back["fit"]["drill"]["ld"] < 20 and back["fit"]["drill"]["out"] < 50


def test_directions_of_windows_name_their_walls():
    *_, q = window()
    assert len([r for r in q["refs"] if r.get("f", "").startswith("e3/")]) >= 4


def test_a_wide_hole_is_opened_with_a_large_drill_and_finished_in_pieces():
    part = [*CUP[:4], sketch("s9", {"f": "e1/start"}, circle(0, 0, 7, "c")), F("e9", "extrude", sketch="s9", h=30, op="cut")]
    inside = next(r for r in J.recognise(part, LATHE)["features"] if r["k"] == "inside")
    D, z, below = inside["mouth"][0]
    assert (D, below) == (50, pytest.approx(14, abs=0.01)) and z == pytest.approx(-130, abs=1)
    bar, thin = {"id": "B", "k": "tid", "d": 32, "rc": 0.8, "ang": 80, "lead": 5, "out": 140}, {"id": "b", "k": "tid", "d": 8, "rc": 0.2, "ang": 55, "lead": 3}
    o = lambda i, k, t, **p: {"id": i, "k": k, "tool": t, "f": 0.2, "vc": 160, "ap": 2, **p}  # noqa: E731
    r = J.compute(part, LATHE, [o("1", "bore", "B", pilot=40, bot=z, allow=0.3), o("2", "bore", "b", pilot=13, bot=-160, **{"from": z}, ap=0.3), o("3", "borefin", "b", pilot=13, bot=-160, **{"from": z})], [bar, thin])["ops"]
    assert all("error" not in q for q in r.values()), r
    deepest = min(m[3] for m in r["1"]["moves"])
    assert deepest >= z - 0.01
    for i in "23":
        X = [abs(m[1]) for m in r[i]["moves"] if m[0] != 0 and m[3] < z - 1]
        assert X and max(X) < 7.01 and not [m for m in r[i]["moves"] if m[0] != 0 and m[3] > z + 2]  # the small bar does not run through the wide part again


def test_finishing_comes_at_the_end_of_the_clamping():
    L = [({"k": "trough"}, 0, None), ({"k": "tfinish"}, 0, None), ({"k": "partoff"}, 0, None), ({"k": "pocket"}, 0, 1), ({"k": "contour"}, 0, 1), ({"k": "drill", "cycle": "ream"}, 0, 1)]
    assert [q[0]["k"] for q in post.ordered(L, True)] == ["trough", "pocket", "tfinish", "contour", "drill", "partoff"]
    assert [q[0]["k"] for q in post.ordered(L, False)] == ["trough", "tfinish", "pocket", "contour", "drill", "partoff"]
    assert [q[0]["k"] for q in post.ordered(L[:3], True)] == ["trough", "tfinish", "partoff"]




def test_a_turned_floor_with_holes_in_it_is_no_pocket():
    drilled = [*CUP, sketch("s5", {"f": "e1/start"}, *(circle(32 * c, 32 * s, 6, f"k{i}") for i, (c, s) in enumerate([(0, 1), (-1, 0), (0, -1)]))), F("e5", "extrude", sketch="s5", h=30, op="cut")]
    top = {"id": "x", "kind": "mill", "on": "t", "dir": {"std": "XY"}, "base": {**LATHE, "turned": 1}}
    R = J.recognise(drilled, top)["features"]
    assert sum(r["k"] == "hole" for r in R) == 4 and not any(r["k"] in ("pocket", "step") for r in R)


def test_a_wall_is_finished_only_where_it_stands():
    part = [  # a wide pocket, and a smaller one going deeper out of its middle
        sketch("s1", {"std": "XY"}, rect(-70, -45, 70, 45, "a")), F("e1", "extrude", sketch="s1", h=70, op="new"),
        sketch("s2", {"f": "e1/end"}, rect(-55, -32, 55, 32, "b")), F("e2", "extrude", sketch="s2", h=36, op="cut"),
        sketch("s3", {"f": "e2/end"}, rect(-30, -32, 24, 15, "c")), F("e3", "extrude", sketch="s3", h=24, op="cut"),
    ]
    tools = [{"id": "r", "k": "flat", "d": 12}, {"id": "f", "k": "flat", "d": 10}]
    wide, deep_ = [{"f": "e2/end", "i": 0}], [{"f": "e3/end", "i": 0}]
    rough = [op("a", "pocket", "r", refs=wide, ap=4, ae=5, allow=0.3), op("b", "pocket", "r", refs=deep_, ap=4, ae=5, allow=0.3)]
    made = []
    for skin in (0, 0.3):
        ops = [*rough, op("c", "contour", "f", refs=deep_, ap=3, skin=skin)]
        r = J.compute(part, MILL, ops, tools)["ops"]
        b = Block(J.job_of(part, MILL)[1], 0.5)
        for o in ops:
            assert "error" not in r[o["id"]], r
            b.cut(r[o["id"]]["moves"], next(t for t in tools if t["id"] == o["tool"]))
            assert b.hit[0] < 0.01, b.hit  # no rapid move through material
        assert b.gouge() < 0.05
        made.append((r["c"]["cut"], b.left()))
    (long_, before), (short, after) = made
    assert short < 0.75 * long_
    P = b.P.reshape(*b.H.shape, 2)
    hole = (P[..., 0] > -30) & (P[..., 0] < 24) & (P[..., 1] > -32) & (P[..., 1] < 15)
    assert after[hole].max() < before[hole].max() + 0.05 and (after[hole] > 0.1).sum() <= (before[hole] > 0.1).sum() + 2
