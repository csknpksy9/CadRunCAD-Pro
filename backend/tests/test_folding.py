"""Hems, bends along drawn lines, jogs, corners and solids made into sheet metal."""
import math

import pytest
from test_parametric import PI, F, circle, one, rect, sketch
from test_sheet import E, K, PLATE, TOP, flat

line = lambda i, a, b: {"id": i, "t": "line", "p1": a, "p2": b}  # noqa: E731
FIX = {"face": TOP, "fix": [5, 30, 2]}


@pytest.mark.parametrize("kind,q,wide", [("closed", {}, None), ("open", {"gap": 1}, None), ("drop", {"r": 2, "h": 12}, None), ("rolled", {"r": 3, "angle": 270}, 0)])
def test_hems(kind, q, wide):
    f = PLATE + [F("h", "smhem", refs=[E(1)], kind=kind, **{"h": 10, **q})]
    b = one(f)
    p = flat(f)
    assert b["solid"] and len(p["bends"]) == 1 and p["h"] == pytest.approx(60, abs=1e-3)
    a = math.radians(p["bends"][0]["angle"])
    r = {"closed": 0.005, "open": 0.5, "drop": 2, "rolled": 3}[kind]
    tail = {"closed": 10 - 2.005, "open": 7.5, "drop": 12, "rolled": 0}[kind]
    assert p["w"] == pytest.approx(100 + a * (r + K * 2) + tail, abs=1e-2)
    assert b["volume"] == pytest.approx(60 * 2 * (100 + tail) + 60 * a / 2 * ((r + 2) ** 2 - r * r), rel=1e-4)


@pytest.mark.parametrize("angle,flip,pos", [(90, 0, "mid"), (90, 1, "after"), (35, 0, "mid"), (180, 0, "mid")])
def test_bend_along_a_line_and_back(angle, flip, pos):
    f = PLATE + [F("o", "hole", face=TOP, u=60, v=30, d=6), F("o2", "hole", face=TOP, u=80, v=30, d=8), sketch("l", TOP, line("a", [58, -5], [58, 70])),
                 F("b", "smbend", sketch="l", angle=angle, r=3, flip=flip, pos=pos, k=K, **FIX)]
    b, q = one(f), flat(f)
    # laid flat it is the plate again, with the hole that the bend runs through
    assert (q["w"], q["h"]) == (pytest.approx(100, abs=1e-3), pytest.approx(60, abs=1e-3))
    assert len(q["bends"]) == 1 and q["bends"][0]["angle"] == pytest.approx(angle, abs=1e-3)
    assert b["bbox"][0] == pytest.approx(0, abs=1e-6)
    if angle == 90:
        assert (b["bbox"][5] > 30) == (not flip)


def test_slanted_and_several_lines():
    f = PLATE + [sketch("l", TOP, line("a", [40, -5], [40, 70]), line("b", [70, -5], [70, 70])), F("b", "smbend", sketch="l", angle=60, r=2, k=K, **FIX)]
    q = flat(f)
    assert one(f)["solid"] and len(q["bends"]) == 2 and q["w"] == pytest.approx(100, abs=1e-3)
    f = PLATE + [sketch("l", TOP, line("a", [60, -5], [105, 40])), F("b", "smbend", sketch="l", angle=90, r=2, k=K, **FIX)]
    assert one(f)["solid"] and flat(f)["w"] == pytest.approx(100, abs=1e-3)
    one(PLATE + [sketch("l", TOP, line("a", [99.5, -5], [99.5, 70])), F("b", "smbend", sketch="l", angle=90, r=2, k=K, **FIX)], ["b"])
    one(PLATE + [sketch("l", TOP, line("a", [40, -5], [40, 70])), F("b", "smbend", sketch="l", angle=90, r=2, face=TOP, fix=[40, 30, 2])], ["b"])


@pytest.mark.parametrize("angle,flip", [(90, 0), (45, 1), (30, 0)])
def test_jog(angle, flip):
    f = PLATE + [sketch("l", TOP, line("a", [50, -5], [50, 70])), F("j", "smjog", sketch="l", h=12, angle=angle, r=2, flip=flip, k=K, **FIX)]
    b, q = one(f), flat(f)
    assert q["w"] == pytest.approx(100, abs=1e-3) and len(q["bends"]) == 2
    lo, hi = b["bbox"][2], b["bbox"][5]
    assert (lo, hi) == (pytest.approx(-12 if flip else 0, abs=1e-3), pytest.approx(2 if flip else 14, abs=1e-3))


def test_relief_and_corner():
    f = PLATE + [F("f", "smflange", refs=[E(1)], h=20, angle=90, r=2, g0=10, g1=10)]
    v = one(f)["volume"]
    for kind, off in (("rect", 2 * 1 * 1.5 * 2), ("round", 2 * 2 * (1 * 1 + PI / 8))):
        q = one(PLATE + [F("f", "smflange", refs=[E(1)], h=20, angle=90, r=2, g0=10, g1=10, relief=kind, rw=1, rd=1.5)])
        assert v - q["volume"] == pytest.approx(off, abs=1e-3)
    f = PLATE + [F("f", "smflange", refs=[E(1), E(2)], h=20, angle=90, r=2)]
    b = one(f)
    ends = [q for q in b["faces"] if q["t"] == "plane"]
    pick = [q for q in ends if (abs(q["fr"]["n"][0]) > 0.9 and abs(q["p"][0] - 100) < 0.01) or (abs(q["fr"]["n"][1]) > 0.9 and abs(q["p"][1] - 60) < 0.01)]
    assert len(pick) == 2
    refs = [{k: q[k] for k in "finp"} for q in pick]
    H = 16  # the straight part of a flange
    for kind, more in (("over", (4 + 2 - 0.1) * 2 * H), ("under", (4 + 2 - 0.1) * 2 * H), ("open", (2 - 0.1) * 2 * 2 * H)):
        q = one(f + [F("c", "smcorner", refs=refs, kind=kind, gap=0.1)])
        assert q["volume"] - b["volume"] == pytest.approx(more, abs=1e-2)
        assert flat(f + [F("c", "smcorner", refs=refs, kind=kind, gap=0.1)])["w"] > 100


@pytest.mark.parametrize("out", [0, 1])
def test_solid_to_sheet(out):
    box = [sketch("s", {"std": "XY"}, *rect(0, 0, 80, 50)), F("b", "extrude", sketch="s", h=30)]
    refs = [{"e": ["b/s/l%d" % i, "b/start"], "i": 0, "n": 1} for i in range(4)]
    f = box + [F("c", "smconvert", face={"f": "b/start"}, refs=refs, t=1.5, r=2, gap=0.4, out=out)]
    b = one(f)
    o = 1.5 if out else 0
    assert b["bbox"] == pytest.approx([-o, -o, -o, 80 + o, 50 + o, 30], abs=1e-3)
    q = flat(f, {"f": "b/start"})
    rad = 2 if out else 3.5
    inner = 2
    assert q["t"] == 1.5 and len(q["bends"]) == 4
    assert sorted((q["w"], q["h"])) == pytest.approx(sorted([80 - 2 * rad + 2 * (PI / 2 * (inner + K * 1.5) + 30 - rad), 50 - 2 * rad + 2 * (PI / 2 * (inner + K * 1.5) + 30 - rad)]), abs=1e-2)
    one(box + [F("c", "smconvert", face={"f": "b/start"}, refs=[{"e": ["b/s/l0", "b/end"], "i": 0, "n": 1}], t=1.5, r=2)], ["c"])
