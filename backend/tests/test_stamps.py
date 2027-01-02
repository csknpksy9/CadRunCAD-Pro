"""Shapes pressed into a sheet, read for the tools that make them."""
import cad_engine
import cadquery as cq
import pytest
import sheet
from kernel import Body
from test_parametric import F, one, sketch
from test_sheet import PLATE, TOP

def told(f):
    return cad_engine.flat_pattern(f, {"face": TOP, "k": 0.44, "sheet": 1})


@pytest.mark.parametrize("flip", [0, 1])
@pytest.mark.parametrize("q", [{"kind": "round", "d": 14}, {"kind": "rect", "l": 30, "w": 10, "rc": 4}])
def test_sizes_of_a_pressed_shape(q, flip):
    f = PLATE + [F("d", "smform", face=TOP, u=50, v=30, h=4, r=1, taper=25, flip=flip, **q)]
    got = told(f)
    (s,) = got["stamps"]
    assert (s["h"], s["r"], s["lean"]) == (pytest.approx(4, abs=0.01), pytest.approx(1, abs=0.01), pytest.approx(25, abs=0.1))
    assert s["up"] == (not flip)
    if q["kind"] == "round":
        assert s["base"][0]["r"] == pytest.approx(7, abs=0.01)
    else:
        L = [c for c in s["base"] if c["t"] == "line"]
        assert max(abs(c["p1"][0] - c["p2"][0]) + abs(c["p1"][1] - c["p2"][1]) for c in L) == pytest.approx(22, abs=0.02)
    assert len(got["curves"]) == 4


def test_what_goes_through_the_sheet_has_no_tool_of_this_kind():
    f = PLATE + [F("d", "smform", face=TOP, u=50, v=30, kind="louver", l=40, w=12, h=6, rc=3, r=1, taper=20)]
    assert told(f)["stamps"] == [None]
    f = PLATE + [sketch("q", TOP, {"id": "c", "t": "circle", "c": [50, 30], "r": 5}), F("x", "extrude", sketch="q", op="cut", h=5)]
    assert "stamps" not in told(f)
    assert one(f)["solid"] and len(told(f)["curves"]) == 5


def test_a_shape_without_names_from_another_program():
    f = PLATE + [F("d", "smform", face=TOP, u=50, v=30, h=3, r=1, taper=30, kind="rect", l=40, w=12, rc=5)]
    body = Body(cad_engine.build_state(f).bodies["p"].shape, fid="step")
    face = max((q for q, _ in body.faces() if sheet.is_flat(q)), key=lambda q: cq.Shape.cast(q).Area())
    got = []
    _, t, bends, _ = sheet.unfold(body, face, told=got)
    assert t == pytest.approx(2) and not bends
    assert (got[0]["h"], got[0]["r"], got[0]["lean"]) == (pytest.approx(3, abs=0.01), pytest.approx(1, abs=0.01), pytest.approx(30, abs=0.1))
