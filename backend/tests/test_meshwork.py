"""Mesh tools: checked against solids whose size is known."""
import math

import cadquery as cq
import numpy as np
import pytest

import meshwork as M


def soup(s, tol=0.05):
    P, T = s.tessellate(tol, 0.2)
    P = np.array([p.toTuple() for p in P])
    return P[np.array(T)].reshape(-1).tolist()


BOX = soup(cq.Solid.makeBox(20, 30, 10))
BALL = soup(cq.Solid.makeSphere(10, angleDegrees1=-90, angleDegrees2=90), 0.02)
FR = {"o": [0, 0, 4], "n": [0, 0, 1], "x": [1, 0, 0], "y": [0, 1, 0]}


def test_info_of_a_box():
    i = M.work("info", BOX, {})["info"]
    assert (i["triangles"], i["points"], i["open"], i["shells"]) == (12, 8, 0, 1)
    assert i["volume"] == pytest.approx(6000) and i["area"] == pytest.approx(2200)


def test_repair_fills_and_turns():
    P = np.array(BOX).reshape(-1, 3, 3)[2:]  # a side is missing
    P[3] = P[3][::-1]
    P = np.concatenate([P, P[:1]])  # and one is there twice
    assert M.work("info", P.ravel().tolist(), {})["info"]["volume"] is None
    r = M.work("repair", P.ravel().tolist(), {})
    assert r["info"]["volume"] == pytest.approx(6000)
    assert (r["info"]["turned"], r["info"]["open"], r["info"]["wild"]) == (0, 0, 0)
    assert M.volume(*M.welded(r["positions"])) > 0


def test_repair_of_an_open_round_end():
    P = np.array(soup(cq.Solid.makeCylinder(8, 20))).reshape(-1, 3, 3)
    P = P[~(P[:, :, 2] > 19.99).all(1)]
    assert M.work("repair", P.ravel().tolist(), {})["info"]["volume"] == pytest.approx(math.pi * 64 * 20, rel=0.02)


def test_reduce_keeps_the_shape():
    n = len(BALL) // 9
    r = M.work("reduce", BALL, {"keep": 20})
    assert r["info"]["triangles"] <= n * 0.21 and r["info"]["open"] == 0
    assert r["info"]["volume"] == pytest.approx(4 / 3 * math.pi * 1000, rel=0.03)
    fine = M.work("refine", BOX, {"size": 3})
    r = M.work("reduce", fine["positions"], {"keep": 3})
    assert r["info"]["volume"] == pytest.approx(6000, rel=1e-6)


def test_smooth_takes_noise_out():
    V, T = M.welded(BALL)
    W = V + np.random.default_rng(3).normal(0, 0.15, V.shape)
    r = M.work("smooth", M.flat(W, T), {"rounds": 15})
    off = lambda q: np.abs(np.linalg.norm(q, axis=1) - 10).mean()  # noqa: E731
    assert off(M.welded(r["positions"])[0]) < off(W) * 0.6
    assert r["info"]["volume"] == pytest.approx(M.volume(V, T), rel=0.03)


def test_smooth_leaves_a_plain_box_nearly_as_it_is():
    r = M.work("smooth", BOX, {"rounds": 20, "most": 0.2})
    assert r["info"]["volume"] == pytest.approx(6000, rel=0.06)
    V = M.welded(r["positions"])[0]
    assert np.abs(V - np.clip(V, 0, [20, 30, 10])).max() < 0.2 + 1e-4


@pytest.mark.parametrize("flip,v", [(0, 3600), (1, 2400)])
def test_cut_is_closed(flip, v):
    r = M.work("cut", BOX, {"frame": FR, "flip": flip})
    assert r["info"]["open"] == 0 and r["info"]["volume"] == pytest.approx(v)


def test_cut_through_a_pipe():
    s = cq.Workplane().circle(10).circle(6).extrude(20).val()
    r = M.work("cut", soup(s), {"frame": FR})
    assert r["info"]["open"] == 0 and r["info"]["volume"] == pytest.approx(math.pi * 64 * 16, rel=0.02)


def test_section_lines():
    L = M.work("section", BOX, {"frame": FR})["lines"]
    assert len(L) == 1 and L[0]["closed"] and len(L[0]["pts"]) == 4


@pytest.mark.parametrize("kind", ["dots", "waves", "knurl", "sand"])
def test_texture(kind):
    r = M.work("texture", BOX, {"kind": kind, "step": 4, "h": 0.5, "dir": [0, 0, 1]})
    assert r["info"]["open"] == 0 and 6005 < r["info"]["volume"] < 6300


def test_back_to_a_solid():
    s = cq.Workplane().box(20, 30, 10).faces(">Z").workplane().rect(8, 8).cutBlind(-4).val()
    r = M.work("solid", soup(s), {})
    assert r["closed"] and len(r["shape"].Faces()) == 11
    assert r["shape"].Volume() == pytest.approx(s.Volume())
    b = M.work("solid", BALL[:9 * 400], {}) if len(BALL) > 9 * 400 else None
    assert b is None or not b["closed"]
