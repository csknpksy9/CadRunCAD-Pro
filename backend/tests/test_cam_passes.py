"""The depth of every pass given by hand, one after the other."""
import pytest
from test_cam import MILL, PART, op
from test_cam_small import SETUP, turned

import cam.job as J
from cam.passes import depths

BAR = turned((0, 0), (10, 0), (10, 5), (6, 5), (6, 30), (0, 30))
TOD = {"id": "o", "k": "tod", "ins": "C", "ang": 80, "lead": 5, "rc": 0.4, "le": 12}


def test_listed_passes_end_at_the_bottom_as_given_and_the_first_one_fills_up():
    assert depths(3, 1.3) == [1, 2, 3]
    assert depths(2, 9, [1, 0.6, 0.3, 0.1]) == pytest.approx([1, 1.6, 1.9, 2])
    assert depths(4.5, 9, [1, 0.6, 0.3, 0.1]) == pytest.approx([0.5, 1.5, 2.5, 3.5, 4.1, 4.4, 4.5])
    assert depths(1.2, 9, [1, 0.6, 0.3, 0.1]) == pytest.approx([0.2, 0.8, 1.1, 1.2])
    assert depths(0.3, 9, [1, 0.6]) == [0.3]
    with pytest.raises(ValueError, match="paso çıkıyor"):
        depths(100, 9, [0.01, 1])


def cuts(moves, x):
    """The radii of the cuts that lead along the axis past height x"""
    out = []
    for a, b in zip(moves, moves[1:]):
        if b[0] == 1 and max(a[3], b[3]) > x > min(a[3], b[3]) and abs(a[1] - b[1]) < 1e-6:
            out.append(round(b[1], 3))
    return out


def test_turning_takes_the_passes_of_the_user():
    ops = [op("1", "trough", "o", ap=3, allow=0.4, aps=[2, 1, 0.5]), op("2", "tfinish", "o", aps=[0.3, 0.1]), op("3", "tface", "o", ap=1, aps=[0.6, 0.4])]
    r = J.compute(BAR, SETUP, ops, [TOD])["ops"]
    assert all("error" not in q for q in r.values()), r
    got = cuts(r["1"]["moves"], -20)  # from radius 12 down to 6.4
    assert got == pytest.approx([11.9, 9.9, 7.9, 6.9, 6.4])  # the last one too, along the whole length
    assert cuts(r["2"]["moves"], -20) == pytest.approx([6.1, 6.0], abs=2e-3)
    assert not r["1"].get("cycle")


def test_milling_takes_the_passes_of_the_user():
    way = lambda **o: J.compute(PART, MILL, [op("1", "contour", "f", ap=3, **o)], [{"id": "f", "k": "flat", "d": 10, "l": 60}])["ops"]["1"]  # noqa: E731
    r = way(aps=[3, 2, 1.5])
    z = sorted({round(m[3], 3) for a, m in zip(r["moves"], r["moves"][1:]) if m[0] == 1 and a[3] == m[3]}, reverse=True)
    d = [round(a - b, 3) for a, b in zip(z, z[1:])]
    assert d[-2:] == [2, 1.5] and set(d[:-2]) == {3}, d
    assert "sıfırdan büyük" in way(aps=[3, 0])["error"]
