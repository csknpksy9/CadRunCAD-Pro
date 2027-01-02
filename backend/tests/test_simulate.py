"""Analyses against answers that can be worked out by hand."""
import math

import cad_engine
import fem
import numpy as np
import pytest
import simulate
from test_parametric import PI, F, circle, rect, sketch

E, NU, RHO = 210000.0, 0.3, 7.85
STEEL = {"E": E, "nu": NU, "rho": RHO, "sy": 250, "su": 400, "alpha": 12, "k": 50, "cp": 460, "sn": [[1e3, 360], [1e6, 200]]}


def run(feats, study, mat=STEEL):
    st = cad_engine.build_state(feats)
    assert not st.errors, st.errors
    study = {"bodies": {b: mat for b in st.bodies}, **study}
    return simulate.solve(st, study)


def bar(l=100, w=10, h=10):
    """Along X; its ends are b/s/l3 (x=0) and b/s/l1 (x=l), sides l0 and l2, bottom and top start and end."""
    return [sketch("s", {"std": "XY"}, rect(0, 0, l, w)), F("b", "extrude", sketch="s", h=h, op="new")]


END, FAR, SIDE, OTHER, LOW, TOP = ({"f": f"b/{q}"} for q in ("s/l3", "s/l1", "s/l0", "s/l2", "start", "end"))


def hold(*refs, kind="fixed", **p):
    return {"id": "x", "name": "Mesnet", "kind": kind, "refs": list(refs), **p}


def load(kind, *refs, **p):
    return {"id": "y", "name": "Yük", "kind": kind, "refs": list(refs), **p}


FREE_TO_THIN = [hold(END, kind="slider"), hold(SIDE, kind="slider"), hold(LOW, kind="slider")]


def values(out, name):
    import base64
    return np.frombuffer(base64.b64decode(out["fields"][name]), "f4")


def test_pulled_bar_is_exact():
    out, _ = run(bar(), {"type": "static", "fixtures": FREE_TO_THIN, "loads": [load("force", FAR, v=-5000)], "mesh": {"level": "coarse"}})
    s = out["summary"]
    assert s["vm"] == pytest.approx(50, rel=1e-5) and values(out, "sx") == pytest.approx(50, rel=1e-4)
    assert s["fos"] == pytest.approx(5, rel=1e-5) and s["error"] < 1e-4
    assert s["reactions"][0]["f"] == pytest.approx([-5000, 0, 0], abs=0.01)
    assert s["mass"] == pytest.approx(10000 * RHO / 1e6)


def test_bent_beam():
    L, P, I = 200, 500, 10 ** 4 / 12
    out, _ = run(bar(L), {"type": "static", "fixtures": [hold(END)], "loads": [load("force", FAR, v=P, how="dir", dir=[0, 0, -1])]})
    want = P * L ** 3 / 3 / E / I + 1.2 * P * L / (E / 2.6 * 100)
    assert out["summary"]["disp"] == pytest.approx(want, rel=0.01)
    assert sum(np.array(r["f"]) for r in out["summary"]["reactions"]) == pytest.approx([0, 0, P], abs=0.5)
    edge = {"e": ["b/end", "b/s/l1"]}
    same, _ = run(bar(L), {"type": "static", "fixtures": [hold(END)], "loads": [load("force", edge, v=P, how="dir", dir=[0, 0, -1])]})
    assert same["summary"]["disp"] == pytest.approx(want, rel=0.02)


def test_hole_in_a_pulled_plate():
    f = [sketch("s", {"std": "XY"}, rect(-100, -50, 100, 50), circle(0, 0, 5)), F("b", "extrude", sketch="s", h=1, op="new")]
    out, _ = run(f, {"type": "static", "fixtures": [hold(END, kind="slider"), hold(LOW, kind="slider"), hold({"e": ["b/s/l0", "b/s/l3"]}, kind="disp", y=0)], "loads": [load("pressure", FAR, v=-100)], "mesh": {"level": "medium", "refine": [{"refs": [{"f": "b/s/c"}], "size": 0.8}]}})
    assert values(out, "s1").max() == pytest.approx(303, rel=0.02)  # Howland, d/W = 0.1, on the whole section; a thin plate, as he assumed


def test_pipe_under_pressure():
    a, b, p = 20, 40, 50
    f = [sketch("s", {"std": "XY"}, circle(0, 0, b, "o"), circle(0, 0, a, "i")), F("b", "extrude", sketch="s", h=20, op="new")]
    out, keep = run(f, {"type": "static", "fixtures": [hold(LOW, TOP, kind="slider"), hold({"f": "b/s/o"}, kind="spring", kn=1e-3, kt=1)], "loads": [load("pressure", {"f": "b/s/i"}, v=p)]})
    r = np.linalg.norm(keep["X"][:, :2], axis=1)
    u = np.einsum("ni,ni->n", keep["u"][:, :2], keep["X"][:, :2]) / r
    q = p * a * a / (b * b - a * a)
    want = lambda r: (1 + NU) / E * q * ((1 - 2 * NU) * r + b * b / r)
    assert u[r < a + 1e-6].mean() == pytest.approx(want(a), rel=0.005) and u[r > b - 1e-6].mean() == pytest.approx(want(b), rel=0.005)
    assert values(out, "s1").max() == pytest.approx(q * (1 + b * b / a / a), rel=0.03)


def test_turning_ring_weight_torque_and_remote_force():
    a, b, rpm = 20, 100, 6000
    ring = [sketch("s", {"std": "XY"}, circle(0, 0, b, "o"), circle(0, 0, a, "i")), F("b", "extrude", sketch="s", h=5, op="new")]
    out, keep = run(ring, {"type": "static", "fixtures": [hold(LOW, kind="slider"), hold({"f": "b/s/o"}, kind="spring", kn=1e-3, kt=1)], "loads": [load("spin", axis={"f": "b/s/i"}, v=rpm)]})
    w, ro = rpm * 2 * PI / 60, RHO * 1e-9
    top = (3 + NU) / 4 * ro * w * w * (b * b + (1 - NU) / (3 + NU) * a * a)
    assert values(out, "s1").max() == pytest.approx(top, rel=0.03)
    # a round bar twisted, and the same moment given from afar
    r, L, M = 10, 100, 1e5
    rod = [sketch("s", {"std": "XY"}, circle(0, 0, r)), F("b", "extrude", sketch="s", h=L, op="new")]
    want = M * L / (E / 2.6 * PI * r ** 4 / 2) * r
    out, _ = run(rod, {"type": "static", "fixtures": [hold(LOW)], "loads": [load("torque", TOP, axis={"axis": "Z"}, v=M)]})
    assert out["summary"]["disp"] == pytest.approx(want, rel=0.01)
    out, _ = run(rod, {"type": "static", "fixtures": [hold(LOW)], "loads": [load("remote", TOP, fy=1000, px=100, pz=L)]})
    assert out["summary"]["load"] == pytest.approx([0, 1000, 0], abs=1)
    out, _ = run(rod, {"type": "static", "fixtures": [hold(LOW)], "loads": [load("gravity", dir=[0, 0, -1])]})
    assert out["summary"]["load"][2] == pytest.approx(-PI * r * r * L * RHO * 1e-6 * 9.80665, rel=0.01)


def test_bearing_load_and_hinge():
    f = [sketch("s", {"std": "XY"}, rect(-30, -15, 30, 15), circle(-15, 0, 6, "p"), circle(15, 0, 6, "q")), F("b", "extrude", sketch="s", h=8, op="new")]
    out, _ = run(f, {"type": "static", "fixtures": [hold({"f": "b/s/p"}, kind="hinge")], "loads": [load("bearing", {"f": "b/s/q"}, v=2000, dir=[1, 0, 0])], "opts": {"soft": 1}})
    assert out["summary"]["reactions"][0]["f"] == pytest.approx([-2000, 0, 0], abs=2)
    with pytest.raises(ValueError, match="tutulmuyor"):
        run(f, {"type": "static", "fixtures": [hold({"f": "b/s/p"}, kind="hinge")], "loads": [load("bearing", {"f": "b/s/q"}, v=2000, dir=[1, 0, 0])]})


def test_given_displacement_and_errors():
    out, _ = run(bar(), {"type": "static", "fixtures": [*FREE_TO_THIN, hold(FAR, kind="disp", x=0.1)], "loads": [], "mesh": {"level": "coarse"}})
    assert out["summary"]["vm"] == pytest.approx(E * 0.001, rel=1e-4)
    with pytest.raises(ValueError, match="hiçbir yerden"):
        run(bar(), {"type": "static", "fixtures": [], "loads": [load("force", FAR, v=1)]})
    with pytest.raises(ValueError, match="Y ve Z yönünde"):
        run(bar(), {"type": "static", "fixtures": [hold(END, kind="slider")], "loads": [load("force", FAR, v=1)]})
    with pytest.raises(ValueError, match="Yük yok"):
        run(bar(), {"type": "static", "fixtures": [hold(END)], "loads": []})
    with pytest.raises(ValueError, match="elastisite"):
        run(bar(), {"type": "static", "fixtures": [hold(END)], "loads": [load("force", FAR, v=1)]}, {"nu": 0.3})
    with pytest.raises(ValueError, match="artık modelde yok"):
        run(bar(), {"type": "static", "fixtures": [hold({"f": "b/s/l9"})], "loads": [load("force", FAR, v=1)]})


def test_finer_mesh_where_it_matters():
    f = [sketch("s", {"std": "XY"}, rect(-50, -20, 50, 20), circle(0, 0, 4)), F("b", "extrude", sketch="s", h=4, op="new")]
    study = {"type": "static", "fixtures": [hold(END, kind="slider"), hold(LOW, kind="slider"), hold(SIDE, kind="disp", x="", y=None, z=0), hold({"e": ["b/s/l0", "b/s/l3"]}, kind="disp", y=0)], "loads": [load("pressure", FAR, v=-10)]}
    out, _ = run(f, {**study, "mesh": {"level": "coarse", "curved": False}, "opts": {"adapt": 2}})
    R = out["summary"]["rounds"]
    assert len(R) == 3 and R[-1]["error"] < 0.5 * R[0]["error"] and R[-1]["elements"] > R[0]["elements"]
    assert R[-1]["vm"] == pytest.approx(31.2, rel=0.05)  # Howland, d/W = 0.2: 2.51 on the net section


# ---------- vibration and buckling ----------

def beam_hz(k, L, w, h):
    return k * k / 2 / PI * math.sqrt(E * h * h / 12 / (RHO * 1e-9)) / L ** 2


def test_vibration():
    out, _ = run(bar(200, 12, 8), {"type": "modal", "fixtures": [hold(END)], "opts": {"modes": 4}})
    hz = out["summary"]["hz"]
    assert hz[:2] == pytest.approx([beam_hz(1.8751, 200, 12, 8), beam_hz(1.8751, 200, 8, 12)], rel=0.01)
    assert out["frames"][0]["part"][2] == pytest.approx(0.613, abs=0.01)  # share of the mass that takes part
    # a free bar, and one with a weight on its end
    out, _ = run(bar(200, 12, 8), {"type": "modal", "fixtures": [], "opts": {"modes": 2}})
    assert out["summary"]["hz"][0] == pytest.approx(beam_hz(4.7300, 200, 12, 8), rel=0.01) and "6 serbest" in out["notes"][0]
    out, _ = run(bar(200, 12, 8), {"type": "modal", "fixtures": [hold(END)], "loads": [load("mass", FAR, v=5)], "opts": {"modes": 1}})
    k = 3 * E * (12 * 8 ** 3 / 12) / 200 ** 3
    assert out["summary"]["hz"][0] == pytest.approx(math.sqrt(k / (0.005 + 0.2357 * 200 * 96 * RHO * 1e-9)) / 2 / PI, rel=0.02)


def test_buckling():
    L, w, h = 200, 12, 8
    out, _ = run(bar(L, w, h), {"type": "buckling", "fixtures": [hold(END)], "loads": [load("force", FAR, v=1000)], "opts": {"modes": 2}})
    euler = lambda I: PI ** 2 * E * I / 4 / L ** 2 / 1000
    assert out["summary"]["factors"] == pytest.approx([euler(w * h ** 3 / 12), euler(h * w ** 3 / 12)], rel=0.01)
    with pytest.raises(ValueError, match="burkulma yok"):
        run(bar(L, w, h), {"type": "buckling", "fixtures": [hold(END, kind="slider"), hold(SIDE, kind="slider"), hold(LOW, kind="slider")], "loads": [load("force", FAR, v=-1000)], "opts": {"modes": 1}, "mesh": {"level": "coarse"}})


def test_shaken_beam():
    L, w, h, P, z = 200, 12, 8, 10, 2
    out, _ = run(bar(L, w, h), {"type": "harmonic", "fixtures": [hold(END)], "loads": [load("force", FAR, v=P, how="dir", dir=[0, 0, 1])], "opts": {"modes": 4, "damping": z, "f0": 0, "f1": 400}, "mesh": {"level": "coarse"}})
    still = P * L ** 3 / 3 / E / (w * h ** 3 / 12)
    assert out["curve"]["y"][0] == pytest.approx(still, rel=0.03)
    assert out["summary"]["at"] == pytest.approx(beam_hz(1.8751, L, w, h), rel=0.02)
    assert out["summary"]["disp"] == pytest.approx(0.971 * still / 2 / (z / 100), rel=0.02)


# ---------- heat ----------

def test_heat_through_a_bar_and_its_stress():
    cold, hot = load("tfix", END, v=0), load("tfix", FAR, v=100)
    out, _ = run(bar(), {"type": "thermal", "loads": [cold, hot], "mesh": {"level": "coarse"}})
    assert (out["summary"]["tmin"], out["summary"]["tmax"]) == pytest.approx((0, 100), abs=1e-3)
    assert values(out, "flux") == pytest.approx(50 * 100 / 0.1, rel=1e-3)
    # held between walls: σ = E α ΔT; with the temperatures of the heat study, the mean of them
    walls = [*FREE_TO_THIN, hold(FAR, kind="slider")]
    out, _ = run(bar(), {"type": "static", "fixtures": walls, "loads": [load("temp", v=70)], "opts": {"t0": 20}, "mesh": {"level": "coarse"}})
    assert values(out, "sx") == pytest.approx(-E * 12e-6 * 50, rel=1e-3)
    out, _ = run(bar(), {"type": "static", "fixtures": walls, "loads": [], "thermal": {"type": "thermal", "loads": [cold, hot]}, "opts": {"t0": 0}, "mesh": {"level": "coarse"}})
    assert out["summary"]["reactions"][3]["f"][0] == pytest.approx(-E * 12e-6 * 50 * 100, rel=1e-3)


def test_heat_where_the_steps_do_not_get_there(monkeypatch):
    """Very flat elements can keep the iteration from ending; the temperatures are then found by elimination."""
    used, whole = [], fem.sla.splu
    monkeypatch.setattr(fem.System, "precondition", lambda self, b: b * np.geomspace(1, 1e12, len(b)))
    monkeypatch.setattr(fem.sla, "splu", lambda *a, **k: used.append(1) or whole(*a, **k))
    out, _ = run(bar(), {"type": "thermal", "loads": [load("tfix", END, v=0), load("tfix", FAR, v=100)], "mesh": {"level": "coarse"}})
    assert used and values(out, "flux") == pytest.approx(50 * 100 / 0.1, rel=1e-3)


def test_heat_out_by_air_and_by_glow():
    # 20 W in at one end, all of it leaves at the other
    q = 20 / 100e-6
    out, _ = run(bar(), {"type": "thermal", "loads": [load("power", END, v=20), load("conv", FAR, h=1000, v=20)], "mesh": {"level": "coarse"}})
    assert out["summary"]["tmin"] == pytest.approx(20 + q / 1000, rel=1e-3) and out["summary"]["tmax"] == pytest.approx(20 + q / 1000 + q * 0.1 / 50, rel=1e-3)
    out, _ = run(bar(), {"type": "thermal", "loads": [load("power", END, v=2), load("glow", FAR, e=0.9, v=20)], "mesh": {"level": "coarse"}})
    want = (2 / 100e-6 / 0.9 / 5.670374e-8 + 293.15 ** 4) ** 0.25 - 273.15
    assert out["summary"]["tmin"] == pytest.approx(want, rel=2e-3)
    with pytest.raises(ValueError, match="çıkamıyor"):
        run(bar(), {"type": "thermal", "loads": [load("power", END, v=2)]})


def test_cooling_in_time():
    # small Biot number: the whole bar cools as one
    h, t = 25, 1200
    out, _ = run(bar(), {"type": "thermal", "loads": [load("conv", END, FAR, SIDE, OTHER, LOW, TOP, h=h, v=20)], "opts": {"mode": "transient", "t0": 120, "time": t, "steps": 200}, "mesh": {"level": "coarse"}})
    A, V = 4200e-6, 1e-5
    want = 20 + 100 * math.exp(-h * A * t / (RHO * 1000 * V * 460))
    assert out["frames"][-1]["value"] == t and out["summary"]["tmin"] == pytest.approx(want, abs=1)


# ---------- bodies together ----------

PAIR = [*bar(100, 10, 10), sketch("s2", {"f": "b/s/l1"}, rect(0, 0, 10, 10, "m")), F("c", "extrude", sketch="s2", h=50, op="new")]
C_END = {"f": "c/end"}


def test_joined_bodies_act_as_one():
    st = cad_engine.build_state(PAIR)
    assert len(st.bodies) == 2
    out, _ = run(PAIR, {"type": "static", "fixtures": FREE_TO_THIN, "loads": [load("force", C_END, v=-1000)], "mesh": {"level": "coarse"}})
    assert out["summary"]["touching"] == 1 and out["summary"]["vm"] == pytest.approx(10, rel=1e-3)
    soft = {**STEEL, "E": E / 2}
    out, _ = run(PAIR, {"type": "static", "bodies": {"b": STEEL, "c": soft}, "fixtures": FREE_TO_THIN, "loads": [load("force", C_END, v=-1000)]})
    assert out["summary"]["disp"] == pytest.approx(10 / E * 100 + 20 / E * 50, rel=0.02)


def test_touching_bodies_press_but_do_not_pull():
    study = {"type": "static", "contact": "contact", "fixtures": FREE_TO_THIN, "mesh": {"level": "coarse"}}
    out, _ = run(PAIR, {**study, "loads": [load("force", C_END, v=1000)]})
    p = values(out, "press")
    assert p[p > 0].mean() == pytest.approx(10, rel=0.05) and values(out, "sx").min() == pytest.approx(-10, rel=0.05)
    assert out["summary"]["reactions"][0]["f"][0] == pytest.approx(1000, rel=0.01)
    out, _ = run(PAIR, {**study, "loads": [load("force", C_END, v=-1000)]})  # pulled away: nothing holds it
    assert any("tutan bir şey kalmadı" in q for q in out["notes"]) and abs(out["summary"]["reactions"][0]["f"][0]) < 10
    with pytest.raises(ValueError, match="hiçbir yerden"):
        run(PAIR, {**study, "contact": "free", "loads": [load("force", C_END, v=1000)]})
    glued, _ = run(PAIR, {**study, "pairs": [{"kind": "bonded", "refs": [{"f": "b/s/l1"}]}], "loads": [load("force", C_END, v=-1000)]})
    assert glued["summary"]["vm"] == pytest.approx(10, rel=1e-3)


# ---------- fatigue, sections ----------

def test_fatigue():
    study = {"type": "fatigue", "fixtures": FREE_TO_THIN, "loads": [load("force", FAR, v=-30000)], "mesh": {"level": "coarse"}}
    out, _ = run(bar(), {**study, "opts": {"R": -1, "cycles": 1e5}})
    s = out["summary"]
    want = 10 ** (3 + 3 * math.log(360 / 300) / math.log(360 / 200))
    assert s["life"] == pytest.approx(want, rel=0.01) and s["damage"] == pytest.approx(1e5 / want, rel=0.01)
    out, _ = run(bar(), {**study, "loads": [load("force", FAR, v=-20000)], "opts": {"R": 0, "cycles": 1e6, "mean": "goodman"}})
    assert out["summary"]["fsafe"] == pytest.approx(1 / (100 / 200 + 100 / 400), rel=0.01) and out["summary"]["life"] == pytest.approx(1e12)
    out, _ = run(bar(), {**study, "loads": [load("force", FAR, v=-20000)], "opts": {"R": 0, "cycles": 1e6, "mean": "gerber"}})
    n = out["summary"]["fsafe"]
    assert n * 0.5 + (n * 0.25) ** 2 == pytest.approx(1, rel=0.01)


def test_cut_through_the_results():
    import base64
    out, keep = run(bar(), {"type": "static", "fixtures": FREE_TO_THIN, "loads": [load("force", FAR, v=-5000)], "mesh": {"level": "coarse"}})
    c = simulate.cut(keep, [50, 0, 0], [1, 0, 0], "vm")
    P = np.frombuffer(base64.b64decode(c["pos"]), "f4").reshape(-1, 3)[np.frombuffer(base64.b64decode(c["tri"]), "u4").reshape(-1, 3)]
    assert np.linalg.norm(np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0]), axis=1).sum() / 2 == pytest.approx(100, rel=1e-4)
    assert np.frombuffer(base64.b64decode(c["val"]), "f4") == pytest.approx(50, rel=1e-4)
    assert simulate.cut(keep, [500, 0, 0], [1, 0, 0])["nodes"] == 0
