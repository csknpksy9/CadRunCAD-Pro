"""Sheet metal: bent strips, flanges and flat patterns."""

import cad_engine
import pytest
from test_parametric import PI, F, circle, one, rect, sketch, vol

PLATE = [sketch("s", {"std": "XY"}, *rect(0, 0, 100, 60)), F("p", "smbase", sketch="s", t=2)]
K = 0.44
TOP, LOW = {"f": "p/end"}, {"f": "p/start"}
E = lambda i, top=True: {"e": ["p/end" if top else "p/start", f"p/s/l{i}"], "i": 0, "n": 1}  # noqa: E731


def flat(feats, face=TOP, k=K):
    return cad_engine.flat_pattern(feats, {"face": face, "k": k})


def test_a_flange_and_its_flat_pattern():
    f = PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=90, r=3)]
    b = one(f)
    straight = 30 - 5
    assert b["volume"] == pytest.approx(100 * 60 * 2 + 60 * (PI / 4 * (25 - 9) + straight * 2), rel=1e-6)
    assert b["bbox"] == pytest.approx([0, 0, 0, 105, 60, 30], abs=1e-3)  # up, on the side of the chosen edge; 30 high outside
    q = flat(f)
    assert q["t"] == 2 and q["w"] == pytest.approx(100 + PI / 2 * (3 + K * 2) + straight, abs=1e-3) and q["h"] == pytest.approx(60, abs=1e-3)
    assert len(q["curves"]) == 4 and [(round(x["angle"], 3), x["r"], x["up"]) for x in q["bends"]] == [(90, 3, True)]
    down = one(PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=90, r=3, flip=1)])
    assert down["bbox"] == pytest.approx([0, 0, -28, 105, 60, 2], abs=1e-3)
    from_below = one(PLATE + [F("f", "smflange", refs=[E(1, False)], h=30, angle=90, r=3)])
    assert from_below["bbox"] == pytest.approx([0, 0, -28, 105, 60, 2], abs=1e-3)
    assert flat(PLATE + [F("f", "smflange", refs=[E(1, False)], h=30, angle=90, r=3)])["bends"][0]["up"] is False


def test_a_tray_with_holes_unfolds_from_either_side():
    f = PLATE + [F("f", "smflange", refs=[E(i) for i in range(4)], h=20, angle=90, r=2), F("h", "hole", face=TOP, u=50, v=30, d=10)]
    f += [F("g", "hole", face={"f": "f/1/wall/out"}, u=30, v=12, d=6, depth=3)]
    allow = PI / 2 * (2 + K * 2)
    b = one(f)
    for face in (TOP, LOW):
        q = flat(f, face)
        assert sorted((q["w"], q["h"])) == pytest.approx([60 + 2 * (allow + 16), 100 + 2 * (allow + 16)], abs=1e-3)
        assert len(q["bends"]) == 4 and sorted(round(c["r"], 4) for c in q["curves"] if c["t"] == "circle") == [3, 5]
    assert b["solid"]
    laid = one(f + [F("u", "smflat", face=TOP, k=K)])
    assert laid["bbox"][5] - laid["bbox"][2] == pytest.approx(2, abs=1e-3)
    assert laid["volume"] == pytest.approx((100 * 60 + 320 * (allow + 16) - PI * 25 - PI * 9) * 2, rel=1e-5)


def test_flange_on_flange_angles_and_gaps():
    f = PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=90, r=3), F("g", "smflange", refs=[{"e": ["f/0/end", "f/0/wall/in"], "i": 0, "n": 1}], h=15, angle=90, r=3)]
    assert one(f)["bbox"][5] == pytest.approx(35, abs=1e-3)
    assert flat(f)["w"] == pytest.approx(100 + 25 + 10 + PI * (3 + K * 2), abs=1e-3)
    for a in (30, 120, 180):
        q = PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=a, r=3, g0=10, g1=5)]
        assert one(q)["solid"]
        assert flat(q)["bends"][0]["angle"] == pytest.approx(a, abs=1e-3)
    one(PLATE + [F("f", "smflange", refs=[E(1)], h=3, angle=90, r=3)], ["f"])
    one(PLATE + [F("f", "smflange", refs=[E(1)], h=30, angle=90, r=3, g0=40, g1=30)], ["f"])


@pytest.mark.parametrize("flip", [0, 1])
def test_a_bent_strip(flip):
    L = [{"id": "a", "t": "line", "p1": [0, 40], "p2": [0, 0]}, {"id": "b", "t": "line", "p1": [80, 0], "p2": [0, 0]}, {"id": "c", "t": "line", "p1": [80, 0], "p2": [80, 25]}]
    f = [sketch("s", {"std": "XZ"}, *L), F("p", "smbase", sketch="s", t=1.5, r=2, w=50, flip=flip)]
    b = one(f)
    assert b["solid"]
    names = {q["f"] for q in b["faces"]}
    face = next({"f": q["f"]} for q in b["faces"] if q["t"] == "plane" and abs(abs(q["fr"]["n"][2]) - 1) < 1e-6 and q["f"].startswith("p/s/b"))
    q = flat(f, face)
    radii = {round(x["r"], 4) for x in q["bends"]}
    assert radii == {2} and len(q["bends"]) == 2, (radii, names)
    off = 2 if q["bends"][0]["r"] and _inside_drawn(b) else 3.5  # from the drawn corner to where the bend starts
    want = 40 + 80 + 25 - 4 * off + 2 * PI / 2 * (2 + K * 1.5)
    assert max(q["w"], q["h"]) == pytest.approx(want, abs=1e-3) and min(q["w"], q["h"]) == pytest.approx(50, abs=1e-3)


def _inside_drawn(b):
    """Whether the metal lies outside of the U that was drawn."""
    return b["bbox"][0] < -0.1


def test_what_is_no_sheet_is_said():
    with pytest.raises(ValueError):
        flat([sketch("s", {"std": "XY"}, circle(0, 0, 10)), F("p", "extrude", sketch="s", h=5, op="new")], {"f": "p/s/c"})
    assert vol(PLATE) == pytest.approx(12000)
