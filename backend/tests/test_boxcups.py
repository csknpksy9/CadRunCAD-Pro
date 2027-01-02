"""Square and rectangular drawn cups, read for their die."""
import math

import cad_engine
import cadquery as cq
import cups
import pytest
from kernel import Body
from test_parametric import F, circle, rect, sketch

TOP = {"f": "p/end"}


def cup(a, b, rc, h, t, r, rf, fa, fb, frc, *more):
    def box(x, y, q):
        i, j = x / 2, y / 2
        P = math.pi
        if not q:
            return rect(-i, -j, i, j)
        L = [([-i + q, -j], [i - q, -j]), ([i, -j + q], [i, j - q]), ([i - q, j], [-i + q, j]), ([-i, j - q], [-i, -j + q])]
        C = [([i - q, -j + q], -P / 2), ([i - q, j - q], 0), ([-i + q, j - q], P / 2), ([-i + q, -j + q], P)]
        return [{"id": f"l{k}", "t": "line", "p1": m, "p2": n} for k, (m, n) in enumerate(L) if m != n] + [{"id": f"a{k}", "t": "arc", "c": c, "r": q, "a0": w, "a1": w + P / 2} for k, (c, w) in enumerate(C)]

    return [sketch("s", {"std": "XY"}, *box(fa, fb, frc)), F("p", "extrude", sketch="s", op="new", h=t), sketch("o", TOP, *box(a, b, rc)),
            F("m", "smform", kind="own", shape="o", face=TOP, h=h, r=rf, rt=r, taper=0, flip=1), *more]


CASES = [(40, 30, 6, 14, 1, 3, 2, 60, 50, 12), (30, 30, 5, 10, 0.8, 5, 3, 50, 50, 0), (28, 52, 8, 12, 1.5, 2, 4, 50, 74, 10)]


@pytest.mark.parametrize("q", CASES)
def test_sizes_of_a_square_cup(q):
    f = cup(*q)
    st = cad_engine.build_state(f)
    assert not st.errors
    got = cups.read(st, {"body": "p"})
    a, b, rc, h, t, r, rf, fa, fb, frc = q
    want = {"a": max(a, b), "b": min(a, b), "rc": rc, "h": h, "S": t, "r": r, "rf": rf, "fa": fa if a >= b else fb, "fb": fb if a >= b else fa, "frc": frc}
    assert got["box"] == 1 and {k: got[k] for k in want} == pytest.approx(want, abs=2e-3)


def test_holes_in_the_bottom_and_in_the_rim_from_another_program():
    f = cup(*CASES[0], sketch("q", {"std": "XY", "d": 5}, circle(8, -4, 3, "c1"), circle(-25, 0, 2, "c2")), F("x", "extrude", sketch="q", op="cut", h=40, mid=1))
    st = cad_engine.build_state(f)
    assert not st.errors
    st.bodies["p"] = Body(st.bodies["p"].cq().rotate(cq.Vector(0, 0, 0), cq.Vector(1, 2, 0.5), 71).moved(cq.Location(cq.Vector(7, 8, 9))).wrapped, fid="step")
    got = cups.read(st, {"body": "p"})
    assert got["holes"] == 2
    assert sorted((b["d"], round((b["x"] ** 2 + b["y"] ** 2) ** 0.5, 2), b["rim"]) for b in got["bores"]) == [(4, 25, True), (6, 8.94, False)]


def test_an_open_tray_and_a_cup_with_another_wall_are_not_taken_for_one():
    f = cup(*CASES[0], sketch("q", {"std": "XY", "d": -6}, *rect(-5, -40, 5, 40)), F("x", "extrude", sketch="q", op="cut", h=3))
    st = cad_engine.build_state(f)
    assert not st.errors
    with pytest.raises(ValueError):
        cups.read(st, {"body": "p"})
