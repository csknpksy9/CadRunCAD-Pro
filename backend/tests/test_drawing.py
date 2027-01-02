"""Projected views and sections, checked on parts whose drawing is known."""
import math
import os
import sys

import pytest
from shapely.geometry import Polygon

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import drawing  # noqa: E402

FRONT = {"id": "f", "n": [0, -1, 0], "x": [1, 0, 0]}
TOP = {"id": "t", "n": [0, 0, 1], "x": [1, 0, 0]}
LEFT = {"id": "l", "n": [-1, 0, 0], "x": [0, -1, 0]}
PLATE = [{"id": "a", "type": "box", "params": {"l": 60, "w": 40, "h": 20}},
         {"id": "h", "type": "hole", "params": {"target": "a", "d": 10, "depth": 0, "x": 20, "y": 15, "z": 20}}]


def views(features, *vs):
    r = drawing.drawing(features, list(vs))
    assert r["errors"] == []
    return r["views"]


def size(v):
    b = v["bbox"]
    return [round(b[2] - b[0], 3), round(b[3] - b[1], 3)]


def test_plate_views():
    f, t, l = views(PLATE, FRONT, TOP, LEFT)
    assert [size(v) for v in (f, t, l)] == [[60, 20], [60, 40], [40, 20]]
    assert sorted(s["t"] for s in t["visible"]) == ["circle"] + ["line"] * 4
    assert t["hidden"] == []
    c = next(s for s in t["visible"] if s["t"] == "circle")
    assert c["r"] == 5
    assert [round(x, 3) for x in c["c"]] == [round(x, 3) for x in t["axes"][0]["c"]]
    # the hole is two hidden lines 10 apart with one axis between them
    xs = sorted(s["p1"][0] for s in f["hidden"])
    assert len(xs) == 2 and xs[1] - xs[0] == pytest.approx(10)
    assert f["axes"][0]["p1"][0] == pytest.approx(sum(xs) / 2)
    assert len(f["visible"]) == 4


def test_section_through_the_hole():
    top = views(PLATE, TOP)[0]
    c = next(s for s in top["visible"] if s["t"] == "circle")["c"]
    v = views(PLATE, {**FRONT, "hidden": False, "cut": [0, c[1], 0]})[0]
    area = 0
    for loop in v["hatches"][0]:
        area += abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(loop, loop[1:] + loop[:1]))) / 2
    assert area == pytest.approx((60 - 10) * 20)
    assert v["hidden"] == []
    assert sum(1 for s in v["visible"] if s["t"] == "line" and abs(s["p1"][0] - s["p2"][0]) < 1e-6) == 4


def test_section_that_misses_is_refused():
    with pytest.raises(ValueError):
        drawing.drawing(PLATE, [{**FRONT, "cut": [0, 500, 0]}])


def test_cylinder_from_the_side_and_oblique():
    cyl = [{"id": "c", "type": "cylinder", "params": {"r": 20, "h": 50}}]
    f, iso = views(cyl, FRONT, {"id": "i", "n": [1, -1, 1], "x": [1, 1, 0], "hidden": False})
    assert size(f) == [40, 50] and len(f["visible"]) == 4 and f["hidden"] == []
    assert size(iso)[0] == pytest.approx(40, abs=0.01)
    assert size(iso)[1] == pytest.approx(50 * math.sqrt(2 / 3) + 40 * math.sqrt(1 / 3), abs=0.05)


def test_no_bodies():
    with pytest.raises(ValueError):
        drawing.drawing([], [FRONT])


def test_rounded_corner_beside_a_chamfer():
    import cadquery as cq
    b = cq.Workplane().box(190, 15, 35, centered=False).edges("|X and <Y and >Z").chamfer(2)
    s = b.edges("<X").edges("not(>Y or <Z)").fillet(3).val()
    f = drawing.project([s], FRONT["n"], FRONT["x"], smooth=True)
    # the rounding is one arc of the right size, and nothing dashed runs over it
    arc = [c for c in f["visible"] if c["t"] == "arc"]
    assert len(arc) == 1 and arc[0]["r"] == 3 and arc[0]["c"] == [3, 32]
    assert f["hidden"] == []
    # where the rounding runs out is drawn thin, up to the chamfer
    assert any(c["p1"] == [3, 0] and c["p2"] == [3, 35] for c in f["smooth"])
    assert drawing.project([s], FRONT["n"], FRONT["x"])["smooth"] == []


def test_hidden_part_of_a_curve_stays():
    vis = [{"t": "arc", "c": [0.0, 0.0], "r": 5.0, "a0": 0.0, "a1": math.pi}]
    left = drawing._uncovered([{"t": "circle", "c": [0.0, 0.0], "r": 5.0}], vis)
    assert len(left) == 1 and left[0]["t"] == "arc" and abs(math.sin(left[0]["a0"])) < 0.01 and math.sin((left[0]["a0"] + left[0]["a1"]) / 2) < -0.99
    line = {"t": "line", "p1": [0.0, 0.0], "p2": [30.0, 0.0]}
    assert drawing._uncovered([line], [{"t": "line", "p1": [0.0, -5.0], "p2": [0.0, 5.0]}]) == [line]


# a bar in a block: two bodies, one inside the other
PAIR = [{"id": "a", "type": "box", "params": {"l": 60, "w": 40, "h": 40}},
        {"id": "h", "type": "hole", "params": {"target": "a", "d": 20, "depth": 0, "x": 30, "y": 20, "z": 40}},
        {"id": "b", "type": "cylinder", "params": {"r": 10, "h": 60, "x": 30, "y": 20, "z": 0}}]


def test_whole_bodies_are_not_cut():
    cut = {**FRONT, "cut": [0, 20, 0]}
    both, bar = views(PAIR, cut, {**cut, "id": "w", "whole": ["b"]})
    area = lambda v: sum(abs(sum(p[0] * q[1] - q[0] * p[1] for p, q in zip(l, l[1:] + l[:1]))) / 2 for h in v["hatches"] for l in h)  # noqa: E731
    assert area(both) == pytest.approx(40 * 40 + 20 * 60)
    assert area(bar) == pytest.approx(40 * 40)
    assert size(bar) == size(both) == [60, 60]


def test_slice_shows_only_the_cutting_plane():
    step = [{"id": "a", "type": "box", "params": {"l": 20, "w": 20, "h": 20}}, {"id": "b", "type": "box", "params": {"l": 20, "w": 60, "h": 60, "x": 20}}]
    side = {**LEFT, "cut": [10, 0, 0], "hidden": False}
    assert size(views(step, side)[0]) == [60, 60]
    assert size(views(step, {**side, "slice": True})[0]) == [20, 20]


def test_spots_lie_on_what_is_seen_of_a_body():
    r = drawing.drawing(PAIR, [{**TOP, "spots": True}, {**FRONT, "spots": True}])
    top, front = [v["spots"] for v in r["views"]]
    assert ((top["b"][0] - 30) ** 2 + (top["b"][1] - 20) ** 2) ** 0.5 < 10
    assert ((top["a"][0] - 30) ** 2 + (top["a"][1] - 20) ** 2) ** 0.5 > 10
    assert 40 < front["b"][1] < 60  # the bar is only seen above the block
    assert {b["id"]: round(b["volume"]) for b in r["bodies"]} == {"a": 83434, "b": 18850}


def test_what_stands_behind_a_wall_is_left_out_without_a_change():
    """Two plates with a pin inside, bolts in a row behind one another, and a pin that shows through an opening."""
    box = lambda i, x, y, z, l, w, h: {"id": i, "type": "box", "params": {"l": l, "w": w, "h": h, "x": x, "y": y, "z": z}}  # noqa: E731
    pin = lambda i, x, y, z, r, h: {"id": i, "type": "cylinder", "params": {"r": r, "h": h, "x": x, "y": y, "z": z}}  # noqa: E731
    parts = [box("a", 0, 0, 0, 60, 40, 20), box("b", 0, 0, 20, 60, 40, 20), box("w", 70, 0, 0, 5, 40, 20), box("v", 70, 0, 25, 5, 40, 15),
             pin("p", 0, 0, 5, 4, 30), pin("q", 90, 10, 0, 3, 60), pin("r", 80, 10, 0, 3, 60), pin("s", 85, -10, 10, 3, 20)]
    from cad_engine import build_state
    S = [b.cq() for b in build_state(parts, False).bodies.values()]
    look = lambda: [drawing.project(S, n, x, False)["visible"] for n, x in (((1, 0, 0), (0, 1, 0)), ((-1, 0, 0), (0, -1, 0)), ((0, 0, 1), (1, 0, 0)))]  # noqa: E731
    keys = lambda views: [sorted(str(s) for s in v) for v in views]  # noqa: E731
    was, lean = drawing._covered, look()
    x, y, z = drawing.cq.Vector(1, 0, 0), drawing.cq.Vector(0, 1, 0), drawing.cq.Vector(0, 0, 1)
    gone = was(S, x, y, z)
    assert {4, 6} & gone and 7 not in gone and 5 not in gone
    drawing._covered = lambda *a: set()
    try:
        assert keys(look()) == keys(lean)
    finally:
        drawing._covered = was


def test_bodies_behind_others_are_left_out():
    """A small box behind a large one adds nothing to the view and has no spot; beside it, it does."""
    big = {"id": "a", "type": "box", "params": {"l": 100, "w": 20, "h": 100}}
    small = {"id": "b", "type": "box", "params": {"l": 10, "w": 10, "h": 10, "x": 20, "y": 60, "z": 20}}
    v, t = views([big, small], {**FRONT, "hidden": False, "spots": True}, {**TOP, "hidden": False, "spots": True})
    assert len(v["visible"]) == 4 and len(v["spots"]) == 1
    assert len(t["visible"]) == 8 and len(t["spots"]) == 2


# ---------- kinds of sections (ISO 128-3) ----------
def area(v):
    total = 0
    for loops in v["hatches"]:
        g = Polygon()
        for p in loops:
            g = g.symmetric_difference(Polygon(p).buffer(0))
        total += g.area
    return total


def upright(v, u):
    return sum(abs(s["p1"][1] - s["p2"][1]) for s in v["visible"] if s["t"] == "line" and abs(s["p1"][0] - u) < 1e-3 and abs(s["p2"][0] - u) < 1e-3)


# a plate 100 × 60 × 20 from the origin with holes Ø10 at (20, 15) and (80, 45)
def _plate(*holes):
    from test_parametric import F, rect, sketch
    return [sketch("s", {"std": "XY"}, *rect(0, 0, 100, 60)), F("b", "extrude", sketch="s", h=20, op="new"),
            *[F(f"h{i}", "hole", face={"f": "b/end"}, u=u, v=w, d=10) for i, (u, w) in enumerate(holes)]]


SEC = {**FRONT, "hidden": False}


def test_half_section_shows_one_side_whole_and_no_line_between():
    v, w = views(_plate((50, 30)), {**SEC, "cut": {"kind": "half", "o": [50, 30, 0], "along": "x", "side": 1}}, {**SEC, "cut": [0, 30, 0]})
    assert area(v) == pytest.approx(45 * 20, abs=0.1) and area(w) == pytest.approx(90 * 20, abs=0.1)
    assert upright(v, 50) == 0 and upright(v, 55) == pytest.approx(20) and upright(v, 45) == 0 and upright(w, 45) == pytest.approx(20)
    assert size(v) == [100, 20]


def test_stepped_section_goes_through_both_holes_as_one_plane():
    cut = {"kind": "step", "o": [0, 0, 0], "along": "x", "line": [[0, -15], [50, -15], [50, -45], [100, -45]]}
    v = views(_plate((20, 15), (80, 45)), {**SEC, "cut": cut})[0]
    assert area(v) == pytest.approx(80 * 20, abs=0.1) and len(v["hatches"]) == 1 and len(v["hatches"][0]) == 3
    assert upright(v, 50) == 0 and [upright(v, u) for u in (15, 25, 75, 85)] == [20] * 4
    back = views(_plate((20, 15), (80, 45)), {**SEC, "cut": {**cut, "line": cut["line"][::-1]}})[0]
    assert area(back) == pytest.approx(area(v))
    down = views(_plate((20, 15), (80, 45)), {**SEC, "x": [-1, 0, 0], "cut": {**cut, "n": [0, -1, 0], "x": [1, 0, 0]}})[0]
    assert area(down) == pytest.approx(area(v)) and upright(down, -50) == 0 and [upright(down, -u) for u in (15, 25, 75, 85)] == [20] * 4


def test_a_step_inside_a_hole_keeps_the_end_of_the_material():
    v = views(_plate((50, 15)), {**SEC, "cut": {"kind": "step", "o": [0, 0, 0], "along": "x", "line": [[0, -15], [50, -15], [50, -45], [100, -45]]}})[0]
    assert upright(v, 50) == pytest.approx(20) and area(v) == pytest.approx(95 * 20, abs=0.1)


def test_aligned_section_is_turned_into_the_view():
    r = 20 * math.sqrt(2)
    v = views(_plate((50, 30), (70, 50)), {**SEC, "cut": {"kind": "aligned", "o": [50, 30, 0], "along": "x", "line": [[-50, 0], [0, 0], [20, -20]]}})[0]
    # the slanted leg leaves the plate after 30·√2; its hole stands at its true distance from the corner
    assert area(v) == pytest.approx((45 + 30 * math.sqrt(2) - 5 - 10) * 20, rel=2e-3)
    assert upright(v, 50 + r - 5) == pytest.approx(20) and upright(v, 50 + r + 5) == pytest.approx(20) and upright(v, 50) == 0


def test_local_section_opens_only_what_is_inside_its_rim():
    ring = [[12 * math.cos(i * math.pi / 20), 6 * math.sin(i * math.pi / 20)] for i in range(40)]
    v, w = views(_plate((20, 15)), {**FRONT, "cut": {"kind": "local", "o": [20, 15, 10], "loop": ring}}, FRONT)
    want = sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(ring, ring[1:] + ring[:1])) / 2
    inside = 2 * 2 * 5 * 6 * 0.96  # the bare hole inside the rim, about
    assert area(v) == pytest.approx(want - inside, rel=0.02)
    assert len(v["breaks"]) >= 38 and 0 < upright(v, 15) < 12 and size(v) == size(w) == [100, 20]
    assert all(s["p1"][1] >= 15 or s["p1"][1] <= 5 for s in v["hidden"]) and v["hidden"]  # hidden lines go on outside of it
    with pytest.raises(ValueError):
        views(_plate(), {**FRONT, "cut": {"kind": "local", "o": [20, 15, 10], "loop": [[0, 0], [5, 5], [5, 0], [0, 5]]}})


def test_open_quarter_in_an_isometric_view():
    iso = {"id": "i", "n": [1, -1, 1], "x": [1, 1, 0], "hidden": False}
    v = views(_plate((50, 30)), {**iso, "cut": {"kind": "half", "o": [50, 30, 0], "along": "x", "side": 1, "n": [0, -1, 0], "x": [1, 0, 0]}})[0]
    assert len(v["hatches"]) == 2


def test_slice_and_bodies_left_whole():
    two = [*_plate((50, 30)), {"id": "p", "type": "cylinder", "params": {"r": 5, "h": 20, "x": 50, "y": 30}}]
    s = views(_plate((50, 30)), {**SEC, "cut": {"kind": "slice", "o": [0, 30, 0]}})[0]
    assert area(s) == pytest.approx(1800, abs=0.1)
    assert s["visible"] == views(_plate((50, 30)), {**SEC, "cut": [0, 30, 0], "slice": True})[0]["visible"]
    for kind in ({"kind": "step", "line": [[0, -30], [60, -30], [60, -45], [100, -45]], "o": [0, 0, 0]}, {"kind": "half", "o": [50, 30, 0]}):
        a, b = views(two, {**SEC, "cut": kind}, {**SEC, "cut": kind, "whole": ["p"]})
        assert len(a["hatches"]) == 2 and len(b["hatches"]) == 1


def test_threads_are_drawn_where_each_section_shows_them():
    model = [{**f, "params": {**f["params"], "kind": "tap", "size": "M12", "d": 10.2, "depth": 0}} if f["type"] == "hole" else f for f in _plate((50, 30), (70, 50))]
    got = lambda cut: views(model, {**SEC, "cut": cut})[0]["threads"]  # noqa: E731
    us = lambda t: sorted({round(p, 2) for c in t["curves"] if c["s"]["t"] == "line" for p in (c["s"]["p1"][0], c["s"]["p2"][0])})  # noqa: E731
    full = got([0, 30, 0])
    assert [us(t) for t in full][0] == [44, 56]
    half = got({"kind": "half", "o": [50, 30, 0], "along": "x", "side": 1})
    assert 56 in us(half[0]) and 44 not in us(half[0])
    step = {t["i"]: us(t) for t in got({"kind": "step", "o": [0, 0, 0], "along": "x", "line": [[0, -30], [60, -30], [60, -50], [100, -50]]})}
    assert step == {0: [44, 56], 1: [64, 76]}
    r = 20 * math.sqrt(2)
    turned = {t["i"]: us(t) for t in got({"kind": "aligned", "o": [50, 30, 0], "along": "x", "line": [[-50, 0], [0, 0], [20, -20]]})}
    assert turned[1] == [pytest.approx(50 + r - 6, abs=0.02), pytest.approx(50 + r + 6, abs=0.02)]


def test_no_seam_line_on_round_faces():
    """A round face closed on itself has no edge there, also when the shape says its seam is sharp."""
    import cadquery as cq
    from OCP.BRep import BRep_Builder, BRep_Tool
    from OCP.GeomAbs import GeomAbs_C0

    s = cq.Workplane("XY").circle(20).extrude(50).val()
    face = next(f for f in s.Faces() if f.geomType() == "CYLINDER")
    for e in face.Edges():
        if BRep_Tool.IsClosed_s(e.wrapped, face.wrapped):
            BRep_Builder().Continuity(e.wrapped, face.wrapped, face.wrapped, GeomAbs_C0)
    for x in ([1, 0, 0], [0, 1, 0]):
        v = drawing.project([s], cq.Vector(-x[1], -x[0], 0), cq.Vector(*x))
        inner = [q for q in v["visible"] if q["t"] == "line" and abs(q["p1"][0] - q["p2"][0]) < 1e-6 and abs(q["p1"][0]) < 19]
        assert inner == []


def test_no_axis_over_a_cut_area():
    """In a section the axis of a hole behind the cut material is left out, that of the cut hole stays."""
    block = [{"id": "a", "type": "box", "params": {"l": 80, "w": 60, "h": 20}},
             {"id": "h", "type": "hole", "params": {"target": "a", "d": 10, "depth": 0, "x": 20, "y": 15, "z": 20}},
             {"id": "k", "type": "hole", "params": {"target": "h", "d": 10, "depth": 0, "x": 55, "y": 45, "z": 20}}]
    c = [s["c"] for s in views(block, TOP)[0]["visible"] if s["t"] == "circle"]
    assert len(c) == 2
    near = min(c, key=lambda p: p[0])
    assert len(views(block, FRONT)[0]["axes"]) == 2
    a = views(block, {**FRONT, "hidden": False, "cut": [0, near[1], 0]})[0]["axes"]
    assert len(a) == 1 and a[0]["p1"][0] == pytest.approx(near[0])
