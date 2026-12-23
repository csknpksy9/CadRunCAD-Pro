"""Yielding, large movements, friction, thin parts and falls against answers that can be worked out by hand."""
import math

import numpy as np
import pytest
from test_simulate import E, END, FAR, FREE_TO_THIN, LOW, PI, RHO, STEEL, TOP, F, bar, beam_hz, circle, hold, load, rect, run, sketch, values

COARSE = {"level": "coarse"}
YIELDS = {**STEEL, "el": 10}
SOUND = math.sqrt(E / (RHO * 1e-9))


def test_pulled_bar_yields_and_stays_longer():
    out, _ = run(bar(), {"type": "static", "fixtures": FREE_TO_THIN, "loads": [load("force", FAR, v=-30000)], "mesh": COARSE, "opts": {"plastic": 1, "unload": 1, "steps": 3}}, YIELDS)
    s = out["summary"]
    # 300 MPa lies a third of the way from 250 to 400, which is reached at 10 %
    assert s["peeq"] == pytest.approx(1 / 30, rel=1e-3) and s["reached"]
    assert s["disp"] == pytest.approx(100 * (300 / E + 1 / 30), rel=0.01)
    assert s["left"] == pytest.approx(100 / 30, rel=0.01)
    assert s["yielded"] == pytest.approx(1)
    assert out["frames"][-1]["value"] == 0 and out["frames"][s["full"]]["value"] == 1


def test_more_than_the_metal_can_carry():
    out, _ = run(bar(), {"type": "static", "fixtures": FREE_TO_THIN, "loads": [load("force", FAR, v=-60000)], "mesh": COARSE, "opts": {"plastic": 1, "steps": 3}}, {**YIELDS, "su": 250})
    assert not out["summary"]["reached"] and 0.3 < out["summary"]["share"] < 0.45  # 250 of 600 MPa
    assert out["notes"]


def test_bent_so_far_that_the_shape_counts():
    L, w, h, a = 200, 10, 2, 3
    out, _ = run(bar(L, w, h), {"type": "static", "fixtures": [hold(END)], "loads": [load("force", FAR, v=a * E * w * h ** 3 / 12 / L ** 2, how="dir", dir=[0, 0, 1])], "mesh": COARSE, "opts": {"large": 1, "steps": 4}}, {**STEEL, "nu": 0})
    assert out["summary"]["disp"] == pytest.approx(130.94, rel=0.01)  # the elastica with PL²/EI = 3


def test_friction_holds_a_strip():
    feats = [sketch("s0", {"std": "XY"}, rect(-20, -10, 120, 20, "g")), F("g", "extrude", sketch="s0", h=10, op="new"), sketch("s", {"f": "g/end"}, rect(0, 0, 100, 10)), F("b", "extrude", sketch="s", h=5, op="new")]
    P = 1500
    out, k = run(feats, {"type": "static", "bodies": {"g": {**STEEL, "E": 2.1e7, "nu": 0}, "b": {**STEEL, "nu": 0}}, "contact": "contact", "mu": 0.3, "fixtures": [hold({"f": "g/start"})],
                         "loads": [load("pressure", TOP, v=10), load("force", FAR, v=P, how="dir", dir=[1, 0, 0])], "mesh": COARSE})
    s = out["summary"]
    # each mm of the strip holds 0.3 · 10 MPa · 10 mm = 30 N, so half of it moves: PL²/2q over EA
    X, u = k["X"], k["u"]
    end = (np.abs(X[:, 0] - 100) < 1e-6) & (X[:, 2] > 10)
    assert u[end, 0].mean() == pytest.approx(P ** 2 / 2 / 30 / E / 50, rel=0.06)
    assert s["pressed"] == pytest.approx(10000, rel=0.01) and s["rubbed"] == pytest.approx(P, rel=0.02)


PLATE = [sketch("s", {"std": "XY"}, rect(0, 0, 200, 50)), F("b", "extrude", sketch="s", h=2, op="new")]
I = 50 * 8 / 12
TIP = load("force", FAR, v=20, how="dir", dir=[0, 0, -1])


@pytest.mark.parametrize("loads, want", [([TIP], 20 * 200 ** 3 / 3 / E / I), ([load("pressure", TOP, v=.002)], .002 * 50 * 200 ** 4 / 8 / E / I),
                                         ([load("gravity", v=9.81, dir={"axis": "Z"})], RHO * 1e-9 * 9810 * 100 * 200 ** 4 / 8 / E / I), ([load("remote", FAR, my=2000, px=200, pz=1)], 2000 * 200 ** 2 / 2 / E / I)])
def test_thin_plate_bends(loads, want):
    out, _ = run(PLATE, {"type": "static", "shell": 1, "fixtures": [hold(END)], "loads": loads}, {**STEEL, "nu": 0})
    assert out["summary"]["disp"] == pytest.approx(want, rel=0.025)
    assert out["summary"]["thick"] == pytest.approx([2])


def test_thin_plate_shakes_and_buckles():
    out, _ = run(PLATE, {"type": "modal", "shell": 1, "fixtures": [hold(END)], "opts": {"modes": 2}})
    assert out["summary"]["hz"][0] == pytest.approx(beam_hz(1.8751, 200, 50, 2), rel=0.03)
    out, _ = run(PLATE, {"type": "buckling", "shell": 1, "fixtures": [hold(END)], "loads": [load("force", FAR, v=100)]})
    assert out["summary"]["factors"][0] == pytest.approx(PI ** 2 * E * I / 4 / 200 ** 2 / 100, rel=0.03)


def test_thin_disc_that_spins_warm():
    disc = [sketch("s", {"std": "XY"}, circle(0, 0, 100, "o"), circle(0, 0, 40, "i")), F("b", "extrude", sketch="s", h=2, op="new")]
    held = {"type": "static", "shell": 1, "fixtures": [hold({"f": "b/s/i"}, kind="spring", kn=1, kt=1)]}
    out, _ = run(disc, {**held, "loads": [load("spin", v=6000, axis={"axis": "Z"})]})
    w2, a, b = (6000 * 2 * PI / 60) ** 2, 40, 100
    hoop = RHO * 1e-9 * w2 / 4 * ((3 + .3) * b * b + (1 - .3) * a * a)  # at the rim of the hole
    assert out["summary"]["vm"] == pytest.approx(hoop, rel=0.04)
    out, _ = run(disc, {**held, "loads": [load("temp", v=120)]})
    assert out["summary"]["vm"] < 0.5 and out["summary"]["disp"] == pytest.approx(12e-6 * 100 * 100, rel=0.02)


def test_shell_says_what_it_can_not_do():
    with pytest.raises(ValueError, match="et kalınlığı"):
        run(bar(30, 20, 20) + [F("f", "fillet", r=6, refs=[{"e": ["b/s/l0", "b/s/l1"]}])], {"type": "static", "shell": 1, "fixtures": [hold(END)], "loads": [load("force", FAR, v=1)]})
    with pytest.raises(ValueError, match="kabuk"):
        run(PLATE, {"type": "static", "shell": 1, "opts": {"plastic": 1}, "fixtures": [hold(END)], "loads": [TIP]})


def test_bar_against_a_wall():
    v = 2
    out, _ = run(bar(60), {"type": "drop", "opts": {"way": "-x", "how": "speed", "speed": v}, "mesh": COARSE}, {**STEEL, "nu": 0})
    s, x, y = out["summary"], np.array(out["curve"]["x"]), np.array(out["curve"]["y"])
    assert np.median(y[(x > .2 * s["touch"]) & (x < .8 * s["touch"])]) == pytest.approx(RHO * 1e-9 * SOUND * v * 1000 * 100, rel=0.02)
    assert s["touch"] == pytest.approx(2 * 60 / SOUND * 1000, rel=0.08)
    assert s["back"] == pytest.approx(v, rel=0.08)


def test_drop_height_gives_the_speed():
    out, _ = run(bar(30, 20, 10), {"type": "drop", "opts": {"way": "-z", "how": "height", "height": 1000}, "mesh": COARSE})
    assert out["summary"]["speed"] == pytest.approx(math.sqrt(2 * 9.81), rel=1e-6)
    s = out["summary"]
    assert 0 < s["back"] <= s["speed"]
    assert s["fos"] == pytest.approx(250 / s["vm"], rel=1e-6) and max(np.nanmax(values(f, "vm")) for f in out["frames"]) <= s["vm"] * 1.001


def test_bar_against_a_wall_yields():
    Et, v = 21000, 5000
    H, vy, cp = E * Et / (E - Et), 100 / (RHO * 1e-9 * SOUND), math.sqrt(Et / (RHO * 1e-9))
    out, k = run(bar(60), {"type": "drop", "opts": {"way": "-x", "how": "speed", "speed": v / 1000, "plastic": 1}, "mesh": COARSE}, {**STEEL, "nu": 0, "sy": 100, "curve": [[0, 100], [1, 100 + H]]})
    p, X = np.asarray(k["frames"][-1]["fields"]["peeq"]).reshape(len(k["X"]), -1)[:, 0], k["X"][:, 0]
    assert p[(X > 5) & (X < 15)].mean() == pytest.approx(RHO * 1e-9 * cp * (v - vy) / H, rel=0.08)
    assert p[X > 45].mean() < 1e-4 and out["summary"]["back"] < 0.5 * v / 1000
