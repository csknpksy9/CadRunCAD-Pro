"""Bolts with preload and rubber-like materials, against what can be worked out by hand."""
import math

import pytest
import simulate
from test_parametric import F, circle, rect, sketch
from test_simulate import E, hold, load, run


def discs(h1=10, h2=10, d1=11, d2=11, r=20):
    """Two discs on each other with a hole in the middle; the faces are a/s/o, a/s/h, b/s/h and so on."""
    return [sketch("s0", {"std": "XY"}, circle(0, 0, r, "o"), circle(0, 0, d1 / 2, "h")), F("a", "extrude", sketch="s0", h=h1, op="new"),
            sketch("s1", {"f": "a/end"}, circle(0, 0, r, "o"), circle(0, 0, d2 / 2, "h")), F("b", "extrude", sketch="s1", h=h2, op="new")]


def solve(f, load_, bolt, **study):
    return run(f, {"type": "static", "contact": "contact", "mu": 0.2, "mesh": {"level": "coarse"}, "fixtures": [hold({"f": "a/s/o"})], "loads": load_, "bolts": [{"id": "c", "name": "Cıvata", "refs": [{"f": "b/s/h"}], **bolt}], **study})[0]


def pull(v, axis):
    return [load("force", {"f": "b/s/o"}, v=v, how="dir", dir={"axis": axis})]


def test_a_bolt_that_holds_and_one_that_lets_go():
    s = solve(discs(), pull(8000, "Z"), {"how": "force", "v": 20000})["summary"]
    b = s["bolts"][0]
    assert (b["d"], b["tap"], b["grip"]) == (10, False, pytest.approx(20))
    assert 20000 <= b["n"] < 20800  # stiff parts take nearly all of the pull
    assert s["pressed"] == pytest.approx(b["n"] - 8000, rel=0.01)
    assert b["vm"] == pytest.approx(b["n"] / (math.pi / 4 * (10 - 0.9382 * 1.5) ** 2), rel=0.03)
    s = solve(discs(), pull(30000, "Z"), {"how": "force", "v": 20000})["summary"]
    assert s["bolts"][0]["n"] == pytest.approx(30000, rel=1e-3) and s["pressed"] == pytest.approx(0, abs=1)


def test_a_tapped_hole_and_a_push_across():
    o = solve(discs(20, 10, 8.5, 11, 25), pull(3000, "X"), {"part": 70}, fixtures=[hold({"f": "a/start"})])
    s, area = o["summary"], math.pi / 4 * (10 - 0.9382 * 1.5) ** 2
    b = s["bolts"][0]
    assert b["tap"] and b["pre"] == pytest.approx(0.7 * 640 * area) and b["n"] == pytest.approx(b["pre"], rel=0.01)
    assert s["rubbed"] + b["v"] == pytest.approx(3000, rel=0.01) and b["v"] < 100  # friction carries it
    assert s["disp"] < 0.02


def test_a_loose_bolt_bends_as_a_beam():
    """Nothing but the bolt carries the push across: thread all along, or a smooth shank."""
    got, law = [], []
    for shank in (0, 1):
        o = solve(discs(r=12), pull(2000, "X"), {"how": "force", "v": 500, "shank": shank}, mu=0, fixtures=[hold({"f": "a/start"})])["summary"]
        assert o["bolts"][0]["v"] == pytest.approx(2000, rel=0.01)
        got.append(o["disp"])
        d = 10 if shank else 10 - 0.9382 * 1.5
        give = (20 + 1.4 * 10) / 20  # head and nut give as well
        law.append(2000 * give * (20 ** 3 / 12 / E / (math.pi / 64 * d ** 4) + 20 * 2.6 / E / (0.9 * math.pi / 4 * d ** 2)))
    assert got[1] > law[1] and got[0] - got[1] == pytest.approx(law[0] - law[1], rel=0.1)


def test_what_is_wrong_with_a_bolt_is_said():
    with pytest.raises(ValueError, match="silindirik"):
        run(discs(), {"type": "static", "bolts": [{"id": "c", "name": "C", "refs": [{"f": "b/end"}]}]})
    with pytest.raises(ValueError, match="oturduğu düz yüz"):
        solve(discs(r=6), pull(1, "Z"), {"dw": 60})
    o = run(discs(), {"type": "modal", "mesh": {"level": "coarse"}, "opts": {"modes": 1}, "bolts": [{"id": "c", "refs": [{"f": "b/s/h"}]}]})[0]
    assert any("Cıvatalar bu analiz türünde" in n for n in o["notes"])


def test_the_law_of_rubber():
    law = [0.4, 0.1, 0.0, 0.0]
    points = [(e, simulate.pulled(law, 1 + e)) for e in (0.1, 0.3, 0.6, 1, 1.5, 2)]
    c, far = simulate.fit_rubber(points)
    assert far < 0.01 and [simulate.pulled(c, 1 + e) for e, _ in points] == pytest.approx([p for _, p in points], rel=0.02)
    assert simulate.rubber({"rubber": True, "shore": 60})[0] == pytest.approx(0.6, abs=0.03)
    for bad, word in (({"rubber": True}, "eksik"), ({"rubber": True, "shore": 95}, "Shore"), ({"rubber": True, "pull": [[0.5, -1], [1, 2]]}, "Çekme eğrisi")):
        with pytest.raises(ValueError, match=word):
            simulate.rubber(bad)


def test_a_rubber_strip_pulled_long():
    f = [sketch("s", {"std": "XY"}, rect(0, 0, 40, 10)), F("b", "extrude", sketch="s", h=10, op="new")]
    mat = {"rubber": True, "c10": 0.5, "rho": 1.1, "el": 400}
    x = 1.8
    o = run(f, {"type": "static", "mesh": {"level": "coarse"}, "fixtures": [hold({"f": "b/s/l3"}, kind="slider"), hold({"f": "b/s/l0"}, kind="slider"), hold({"f": "b/start"}, kind="slider")],
                "loads": [load("force", {"f": "b/s/l1"}, v=100 * simulate.pulled([0.5, 0, 0, 0], x), how="dir", dir={"axis": "X"})]}, mat)[0]
    s = o["summary"]
    assert s["stretch"] == pytest.approx(80, rel=0.01) and s["fos"] == pytest.approx(5, rel=0.01)
    assert s["disp"] == pytest.approx(32, rel=0.01)
    assert s["vm"] == pytest.approx(x * simulate.pulled([0.5, 0, 0, 0], x), rel=0.02)  # the true stress
