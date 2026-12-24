"""Profiles drawn with separate lines that cross, overlap or run on past a corner."""
import cad_engine
import pytest
from test_parametric import PI, F, circle, one, sketch, vol

XY = {"std": "XY"}
BOX = [(0, 0, 100, 0), (100, 0, 100, 50), (100, 50, 0, 50), (0, 50, 0, 0)]
CASES = {
    "over": [(-10, 0, 110, 0), (100, -10, 100, 60), (110, 50, -10, 50), (0, 60, 0, -10)],
    "twice": BOX + [BOX[0]],
    "tail": BOX + [(100, 50, 130, 50)],
    "half": [(0, 0, 60, 0), (40, 0, 100, 0)] + BOX[1:],
    "tee": BOX + [(50, 0, 50, 50)],
}


def lines(rows):
    return [{"id": f"l{i}", "t": "line", "p1": [a, b], "p2": [c, d]} for i, (a, b, c, d) in enumerate(rows)]


@pytest.mark.parametrize("k", CASES)
def test_every_profile_command_takes_them(k):
    S = [sketch("s", XY, lines(CASES[k]))]
    b = one(S + [F("e", "extrude", sketch="s", h=20)])
    assert b["volume"] == pytest.approx(100000, rel=1e-6) and len(b["faces"]) == 6
    assert vol(S + [F("r", "revolve", sketch="s", axis={"axis": "Y"}, angle=360)]) == pytest.approx(PI * 100 ** 2 * 50, rel=1e-6)
    assert vol(S + [F("b", "smbase", sketch="s", t=2)]) == pytest.approx(10000, rel=1e-6)
    top = sketch("t", {"plane": "p"}, lines(BOX))
    assert vol([F("p", "plane", base=XY, d=40)] + S + [top, F("l", "loft", sketches=["s", "t"])]) == pytest.approx(200000, rel=1e-4)
    cut = [F("k", "box", l=200, w=100, h=20, x=-50, y=-20, z=-20)] + S + [F("c", "extrude", sketch="s", h=20, op="cut")]
    assert vol(cut) == pytest.approx(300000, rel=1e-6)


def test_a_hole_among_crossing_lines():
    assert vol([sketch("s", XY, lines(CASES["over"]) + [circle(50, 25, 10, "c")]), F("e", "extrude", sketch="s", h=20)]) == pytest.approx(100000 - PI * 100 * 20, rel=1e-6)


def test_open_lines_stay_open():
    r = cad_engine.build([sketch("s", XY, lines(BOX[:2])), F("e", "extrude", sketch="s", h=20)])
    assert "kapalı" in r["errors"][0]["message"]
    r = cad_engine.build([sketch("s", XY, lines([(0, 0, 100, 0), (50, 0, 50, 50), (100, 0, 100, 20)])), F("e", "extrude", sketch="s", h=20)])
    assert r["errors"]


def test_outlines_that_cross_are_taken_together():
    both = 2 * PI * 25 - 2 * 25 * (PI / 3 - 3 ** 0.5 / 4)
    assert vol([sketch("s", XY, circle(0, 0, 5), circle(5, 0, 5, "d")), F("e", "extrude", sketch="s", h=20)]) == pytest.approx(both * 20, rel=1e-6)
