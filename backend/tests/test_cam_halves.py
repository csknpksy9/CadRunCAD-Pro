"""A cross hole through both walls of a tube, its face in two halves as many files bring it: it is drilled, not milled out."""
import math

from test_parametric import F, sketch

import cam.job as J



def half(i, r, a):
    """Half a disc; the two differ by less than anybody measures, so that the kernel keeps both faces"""
    c, s = r * math.cos(a), r * math.sin(a)
    return [sketch(f"s{i}", {"std": "XZ"}, [{"id": "a", "t": "arc", "c": [0, 15], "r": r, "a0": a, "a1": a + math.pi, "p1": [c, 15 + s], "p2": [-c, 15 - s]}, {"id": "l", "t": "line", "p1": [-c, 15 - s], "p2": [c, 15 + s]}]),
            F(f"e{i}", "extrude", sketch=f"s{i}", h=80, op="cut", end="sym")]


TUBE = [sketch("s1", {"std": "XY"}, [{"id": "o", "t": "circle", "c": [0, 0], "r": 34}, {"id": "i", "t": "circle", "c": [0, 0], "r": 29}]), F("e1", "extrude", sketch="s1", h=30, op="new"),
        *half(2, 1.1, 0.0), *half(3, 1.102, math.pi)]


def test_a_hole_of_two_halves_is_one_hole_in_each_wall():
    setup = {"id": "m", "kind": "mill", "dir": {"std": "XZ"}, "reach": 1}
    rows = J.recognise(TUBE, setup)["features"]
    assert not [r for r in rows if r["k"] == "window"], rows
    h = next(r for r in rows if r["k"] == "hole")
    assert abs(h["d"] - 2.2) < 1e-2 and abs(h["fit"]["drill"]["d"] - 2.2) < 1e-2 and len(h["fit"]["near"]) == 2 == len(h["fit"]["far"]) and h["fit"]["depth"] < 9
