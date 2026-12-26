"""Projected views and sections, checked on parts whose drawing is known."""
import math
import os
import sys

import pytest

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
