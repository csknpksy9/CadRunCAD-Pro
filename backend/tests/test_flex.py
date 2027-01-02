"""The part gives way as much as the formulas of beams and tubes say"""
import math

import pytest

from cam import flex
from test_parametric import F, circle, rect, sketch

E, NU = 70000.0, 0.33
TOOLS = [{"id": "t", "k": "turn", "d": 0, "rc": 0.4, "ins": "C"}, {"id": "e", "k": "end", "d": 8, "l": 20, "z": 3}]
TURN = {"kind": "turn", "stock": {"k": "cyl", "side": 1, "top": 1, "low": 10}, "org": {"z": "part"}}


def bar(d, h, inner=0):
    s = [sketch("s1", {"std": "XY"}, circle(0, 0, d / 2)), F("e1", "extrude", sketch="s1", h=h, op="new")]
    return s + ([sketch("s2", {"std": "XY"}, circle(0, 0, inner / 2)), F("e2", "extrude", sketch="s2", h=h, op="cut", flip=1)] if inner else [])


def test_a_bar_bends_like_a_beam_held_at_one_end():
    ops = [{"id": "a", "k": "tfinish", "tool": "t", "f": 0.1, "vc": 100, "F": 200}]
    r = flex.bending(bar(20, 100), [{"setup": TURN, "ops": ops}], TOOLS, {"kind": "turn"}, E, NU)
    I = math.pi * 20 ** 4 / 64
    assert r["ops"]["a"]["u"] == pytest.approx(200 * 100 ** 3 / 3 / E / I, rel=0.08)
    assert r["ops"]["a"]["at"][2] > -3 and r["squeeze"] is None and r["full"]


def test_a_ring_between_flat_jaws_gives_way_like_the_formula_of_rings():
    vise = {"kind": "mill", "stock": {"k": "box", "side": 1, "top": 1}, "hold": {"k": "vise", "h": 20, "a": 0}}
    r = flex.bending(bar(60, 20, 54), [{"setup": vise, "ops": []}], TOOLS, {"kind": "m3"}, E, NU, N=1000)
    I = 20 * 3 ** 3 / 12
    assert r["squeeze"] == pytest.approx(0.0744 * 1000 * 28.5 ** 3 / E / I, rel=0.15)


def test_a_pocket_left_for_later_keeps_the_part_stiff():
    """Two deep pockets near the chuck: with them cut the front end gives way much more than while they are full"""
    part = bar(30, 90)
    for k, d, flip in (("a", 15, 0), ("b", -15, 1)):
        part += [sketch(f"s{k}", {"std": "XZ", "d": d}, rect(-12, 8, 12, 28, k)), F(k, "extrude", sketch=f"s{k}", h=11, op="cut", flip=flip)]
    import cam.job as J
    sides = J.recognise(part, TURN, {"kind": "mt"})["sides"]
    floors = [r for q in sides if abs(q["n"][1]) > 0.99 for r in q["refs"]]
    ops = [{"id": "a", "k": "tfinish", "tool": "t", "f": 0.1, "vc": 100, "F": 200}]
    run = lambda later, feats=part: flex.bending(feats, [{"setup": {**TURN, "later": later}, "ops": ops}], TOOLS, {"kind": "mt"}, E, NU)  # noqa: E731
    weak, firm, solid = run([]), run(floors), run([], bar(30, 90))
    assert firm["full"] and firm["ops"]["a"]["u"] == pytest.approx(solid["ops"]["a"]["u"], rel=0.08)  # another mesh of the same shape differs by about 3 %
    assert weak["ops"]["a"]["u"] > 2 * firm["ops"]["a"]["u"]


def test_the_wall_of_a_pocket_gives_way_where_the_cutter_touches_it():
    """A box with a wall of 2 mm beside a slot: its upper edge, not the solid rest"""
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 60, 40)), F("e1", "extrude", sketch="s1", h=30, op="new"),
            sketch("s2", {"f": "e1/end"}, rect(-10, 2, 70, 20, "p")), F("e2", "extrude", sketch="s2", h=20, op="cut")]
    setup = {"kind": "mill", "stock": {"k": "box", "side": 1, "top": 1}, "hold": {"k": "vise", "h": 6, "a": 90}}
    ops = [{"id": "a", "k": "contour", "tool": "e", "refs": [{"f": "e2/end"}], "ap": 5, "s": 5000, "f": 500, "F": 50}]
    r = flex.bending(part, [{"setup": setup, "ops": ops}], TOOLS, {"kind": "m3"}, E, NU)
    D = E * 2 ** 3 / 12 / (1 - NU ** 2)
    assert 0.168 * 50 * 20 ** 2 / D < r["ops"]["a"]["u"] < 5 * 0.168 * 50 * 20 ** 2 / D  # an endless wall, and softer at its free end
    assert r["ops"]["a"]["at"][2] > -1.5


def test_one_cut_along_two_floors_tells_which_of_them_gives_way():
    """Two slots at the same depth, only the first beside a thin wall: the second can keep its full cut"""
    part = [sketch("s1", {"std": "XY"}, rect(0, 0, 60, 80)), F("e1", "extrude", sketch="s1", h=30, op="new"),
            sketch("s2", {"f": "e1/end"}, rect(-10, 2, 70, 20, "p")), F("e2", "extrude", sketch="s2", h=20, op="cut"),
            sketch("s3", {"f": "e1/end"}, rect(20, 45, 40, 60, "q")), F("e3", "extrude", sketch="s3", h=10, op="cut")]
    setup = {"kind": "mill", "stock": {"k": "box", "side": 1, "top": 1}, "hold": {"k": "vise", "h": 6, "a": 90}}
    ops = [{"id": "a", "k": "contour", "tool": "e", "refs": [{"f": "e2/end"}, {"f": "e3/end"}], "ap": 5, "s": 5000, "f": 500, "F": 50}]
    r = flex.bending(part, [{"setup": setup, "ops": ops}], TOOLS, {"kind": "m3"}, E, NU)["ops"]["a"]
    assert r["by"][0] == pytest.approx(r["u"], rel=1e-3) and r["by"][1] < 0.2 * r["u"], r


def test_many_places_left_beside_the_chuck_leave_a_firm_root(monkeypatch):
    """What the kernel can not close counts as the thick stub it still is: nearly the solid bar, far from the weak finished shape"""
    part = bar(30, 90)
    for k, d, flip in (("a", 15, 0), ("b", -15, 1)):
        part += [sketch(f"s{k}", {"std": "XZ", "d": d}, rect(-12, 2, 12, 28, k)), F(k, "extrude", sketch=f"s{k}", h=11, op="cut", flip=flip)]
    import cam.job as J
    floors = [r for q in J.recognise(part, TURN, {"kind": "mt"})["sides"] if abs(q["n"][1]) > 0.99 for r in q["refs"]]
    ops = [{"id": "a", "k": "tfinish", "tool": "t", "f": 0.1, "vc": 100, "F": 200}]
    run = lambda later, feats=part: flex.bending(feats, [{"setup": {**TURN, "later": later}, "ops": ops}], TOOLS, {"kind": "mt"}, E, NU)  # noqa: E731
    solid = run([], bar(30, 90))["ops"]["a"]["u"]
    monkeypatch.setattr(flex, "FILL", 0)
    firm = run(floors)
    assert firm["full"] and firm["ops"]["a"]["u"] == pytest.approx(solid, rel=0.15)


def test_a_bar_is_still_thick_while_it_is_roughed():
    setup = {**TURN, "stock": {"k": "cyl", "d": 30, "top": 1, "low": 10}}
    ops = [{"id": k, "k": k, "tool": "t", "f": 0.1, "vc": 100, "F": 200, **o} for k, o in (("tface", {}), ("trough", {"ap": 2, "allow": 0.5}), ("tfinish", {}), ("groove", {"z0": -40, "z1": -30}))]
    r = flex.bending(bar(20, 100), [{"setup": setup, "ops": ops}], TOOLS, {"kind": "turn"}, E, NU)["ops"]
    u = lambda d: 200 * 100 ** 3 / 3 / E / (math.pi * d ** 4 / 64)  # noqa: E731
    assert [r[k]["u"] for k in ("tface", "trough", "tfinish")] == pytest.approx([u(30), u(25), u(21)], rel=0.2)
    second = flex.bending(bar(20, 100), [{"setup": {**setup, "from": "x"}, "ops": ops[1:2]}], TOOLS, {"kind": "turn"}, E, NU)["ops"]
    assert second["trough"]["u"] == pytest.approx(u(20), rel=0.12)  # handed over, so turned already


def test_a_bar_with_two_long_small_holes_is_meshed():
    P = [(0, 0), (24, 0), (24, 60), (18, 60), (18, 150), (0, 150)]
    part = [sketch("s1", {"std": "XZ"}, [{"id": f"q{i}", "t": "line", "p1": p, "p2": q} for i, (p, q) in enumerate(zip(P, P[1:] + P[:1]))]), F("r", "revolve", sketch="s1", axis={"axis": "Z"}, op="new"),
            sketch("s2", {"std": "XY"}, circle(0, 0, 4, "a"), circle(12, 0, 2.25, "b")), F("h", "extrude", sketch="s2", h=400, op="cut", end="sym")]
    ops = [{"id": "a", "k": "tfinish", "tool": "t", "f": 0.1, "vc": 100, "F": 100}]
    r = flex.bending(part, [{"setup": {**TURN, "flip": 1}, "ops": ops}], TOOLS, {"kind": "turn"}, E, NU)
    assert 0 < r["ops"]["a"]["u"] < 1


def test_a_cut_made_before_the_windows_meets_a_firmer_part():
    """A sleeve whose front end stands on a few posts once the windows are cut: roughing and what is finished at once come before that"""
    part = bar(50, 90, 40) + [sketch("sa", {"std": "XZ", "d": 30}, rect(-14, 20, 14, 70, "a")), F("a", "extrude", sketch="sa", h=60, op="cut"),
                              sketch("sb", {"std": "YZ", "d": 30}, rect(-14, 20, 14, 70, "b")), F("b", "extrude", sketch="sb", h=60, op="cut")]
    op = lambda i, k, t, F_, **x: {"id": i, "k": k, "tool": t, "f": 0.1, "vc": 100, "F": F_, **x}  # noqa: E731
    legs = [{"setup": TURN, "ops": [op("r", "trough", "t", 400), op("f", "tfinish", "t", 400)]}]
    for n, (std, flip) in enumerate((("XZ", 0), ("XZ", 1), ("YZ", 0), ("YZ", 1))):
        legs.append({"setup": {"kind": "mill", "on": "x", "dir": {"std": std}, "flip": flip, "base": {**TURN, "turned": 1}}, "ops": [op(f"m{n}", "contour", "e", 400, refs=[], ap=2, s=5000)]})
    r = flex.bending(part, legs, TOOLS, {"kind": "mt"}, E, NU)["ops"]
    assert r["r"]["u"] < 0.7 * r["f"]["u"], r


def test_a_direction_finished_at_once_keeps_its_finishing_before_the_others():
    from cam.post import ordered
    q = lambda k, plane=None, whole=None: ({"k": k}, None, plane, whole)  # noqa: E731
    L = [q("trough"), q("tfinish"), q("pocket", "a", 1), q("contour", "a", 1), q("pocket", "b"), q("contour", "b"), q("partoff")]
    assert [(o["k"], p) for o, _, p, _ in ordered(L, True)] == [("trough", None), ("pocket", "a"), ("contour", "a"), ("pocket", "b"), ("tfinish", None), ("contour", "b"), ("partoff", None)]
