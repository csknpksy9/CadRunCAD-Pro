"""What the machine elements need from the modeller: twisted extrusions and long coils."""
import math

import pytest

import cad_engine


def F(i, kind_, **p):
    return {"id": i, "type": kind_, "params": p}


def square(a, x=0, y=0):
    P = [(x - a, y - a), (x + a, y - a), (x + a, y + a), (x - a, y + a)]
    return [{"id": f"r{k}", "t": "line", "p1": P[k], "p2": P[(k + 1) % 4]} for k in range(4)]


def built(feats):
    r = cad_engine.build(feats)
    assert r["errors"] == []
    assert all(b["solid"] for b in r["bodies"])
    return r["bodies"]


@pytest.mark.parametrize("angle", [30, -200])
def test_twisted_prism_keeps_its_volume(angle):
    (b,) = built([F("s", "sketch", plane={"std": "XY"}, curves=square(5)), F("e", "extrude", sketch="s", op="new", h=40, twist=angle)])
    assert b["volume"] == pytest.approx(4000, rel=1e-3)
    assert {f["f"] for f in b["faces"]} == {"e/start", "e/end", "e/s/r0", "e/s/r1", "e/s/r2", "e/s/r3"}


def test_twist_turns_the_right_way_about_its_own_axis():
    a, h = 45, 10
    (b,) = built([F("s", "sketch", plane={"std": "YZ", "d": 3}, curves=square(1, 20, 7) + []), F("e", "extrude", sketch="s", op="new", h=h, twist=a, tu=10, tv=7)])
    end = next(f for f in b["faces"] if f["f"] == "e/end")
    x, y, z = end["p"]
    assert x == pytest.approx(3 + h, abs=1e-3)
    assert (y, z) == pytest.approx((10 + 10 * math.cos(math.radians(a)), 7 + 10 * math.sin(math.radians(a))), abs=1e-2)


def test_twist_and_taper_are_refused_together():
    r = cad_engine.build([F("s", "sketch", plane={"std": "XY"}, curves=square(5)), F("e", "extrude", sketch="s", op="new", h=40, twist=10, taper=2)])
    assert "Burma" in r["errors"][0]["message"]


def test_a_coil_of_many_turns_along_a_free_curve():
    n, R, d, p = 9, 12, 3, 6
    pts = [[R * math.cos(t), R * math.sin(t), p * t / (2 * math.pi)] for t in (2 * math.pi * i / 10 for i in range(10 * n + 1))]
    (b,) = built([F("c", "path3d", pts=pts, kind="spline"), F("w", "sweep", round=1, d=d, wall=0, op="new", path="c", frenet=1)])
    assert b["volume"] == pytest.approx(math.pi * d * d / 4 * n * math.hypot(2 * math.pi * R, p), rel=5e-3)
