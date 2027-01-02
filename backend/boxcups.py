"""Reads a square or rectangular drawn cup: flat bottom, upright walls, round corners and a flat rectangular rim that stands out."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane

import forming
from kernel import face_normal

def axis_of(c):
    q = c.Axis().Direction()
    return cq.Vector(q.X(), q.Y(), q.Z())


def steps(v):
    """The different values of a list, in order"""
    out = []
    for x in sorted(v):
        if not out or x - out[-1] > 1e-3:
            out.append(x)
    return out


def read(body):
    """{box: 1, a, b: inside the walls, rc: inside radius of the corners, h: inside depth up to the open side of the rim, S, r: inside radius at
    the bottom, rf: outside radius under the rim, fa, fb, frc: the rim, holes, bores}, a >= b; None when it is no such cup"""
    F = [(f, BRepAdaptor_Surface(f)) for f, _ in body.faces()]
    flat = [(f, face_normal(f)[0], cq.Face(f).Center()) for f, a in F if a.GetType() == GeomAbs_Plane]
    round_ = [(f, a.Cylinder()) for f, a in F if a.GetType() == GeomAbs_Cylinder]
    for d in [n for _, n, _ in flat]:
        got = along(body, d, flat, round_)
        if got:
            return got
    return None


def along(body, d, flat, round_):
    """The same when the cup opens along d"""
    levels = steps([c.dot(d) for _, n, c in flat if n.cross(d).Length < 1e-6])
    upright = [(n, c) for _, n, c in flat if abs(n.dot(d)) < 1e-6]
    if len(levels) != 4 or not upright or len(upright) + sum(n.cross(d).Length < 1e-6 for _, n, _ in flat) != len(flat):
        return None
    z0, z1, z2, z3 = levels  # bottom outside and inside, rim below and above
    t = z1 - z0
    if abs(z3 - z2 - t) > 0.02 * t + 1e-3:
        return None
    u = upright[0][0]
    v = d.cross(u)
    lines = []
    for w in (u, v):
        x = steps([c.dot(w) for n, c in upright if n.cross(w).Length < 1e-6])
        if len(x) != 6:
            return None
        lines.append(x)
    if sum(n.cross(u).Length < 1e-6 or n.cross(v).Length < 1e-6 for n, _ in upright) != len(upright):
        return None
    if any(abs(x[1] - x[0] - x[5] + x[4]) > 2e-3 or abs(x[2] - x[1] - t) > 2e-2 * t + 1e-3 or abs(x[4] - x[3] - t) > 2e-2 * t + 1e-3 for x in lines):
        return None
    if lines[0][3] - lines[0][2] < lines[1][3] - lines[1][2]:
        u, v, lines = v, u * -1, [lines[1], [-x for x in lines[0][::-1]]]
    if min(c.dot(d) for n, c in upright if min(abs(c.dot(w) - x[i]) for w, x in zip((u, v), lines) for i in (0, 5)) < 1e-3) < (z1 + z2) / 2:
        return None  # it opens the other way
    mid = [(x[2] + x[3]) / 2 for x in lines]
    (a, fa), (b, fb) = ((x[3] - x[2], x[5] - x[0]) for x in lines)
    corner, rims, bores, low, high = [], [], {}, [], []
    for f, c in round_:
        p = cq.Vector(c.Axis().Location())
        if axis_of(c).cross(d).Length < 1e-6:
            x, y, r = p.dot(u) - mid[0], p.dot(v) - mid[1], c.Radius()
            if abs(abs(x) + r - a / 2) < 2e-3 and abs(abs(y) + r - b / 2) < 2e-3:
                corner.append(r)
            elif abs(abs(x) + r - fa / 2) < 2e-3 and abs(abs(y) + r - fb / 2) < 2e-3:
                rims.append(r)
            elif not (abs(abs(x) + r - a / 2 - t) < 2e-2 and abs(abs(y) + r - b / 2 - t) < 2e-2):
                k = round(x, 3) + 0.0, round(y, 3) + 0.0
                bores[k] = min(bores.get(k, 1e9), 2 * r)
        elif abs(axis_of(c).dot(d)) < 1e-6:
            z = [e.positionAt(q).dot(d) for e in cq.Face(f).Edges() for q in (0, 0.5)]
            (low if sum(z) / len(z) < (z1 + z2) / 2 else high).append(c.Radius())
        else:
            return None
    if len(corner) < 4:
        return None
    rc, r, rf, h = min(corner), min(low, default=0), min(high, default=0), z3 - z1
    frc = min(rims, default=0)
    try:
        s, rim = forming.pressed(forming.rectangle(a, b, rc), t, h, 0, rf, top=r)
    except ValueError:
        return None
    plug = cq.Solid.extrudeLinear(cq.Face.makeFromWires(rim), forming.UP * -t)
    plate = cq.Face.makeFromWires(forming.rectangle(fa, fb, frc)).Area() * t
    V = plate - plug.Volume() + s.Volume() - sum(math.pi / 4 * q * q * t for q in bores.values())
    if abs(body.cq().Volume() / V - 1) > 0.01:
        return None
    n = lambda q: round(q, 4)  # noqa: E731
    out = lambda x, y: abs(x) > a / 2 or abs(y) > b / 2  # noqa: E731
    L = [{"d": n(q), "x": x, "y": y, "rim": out(x, y)} for (x, y), q in sorted(bores.items())]
    return {"box": 1, "a": n(a), "b": n(b), "rc": n(rc), "h": n(h), "S": n(t), "r": n(r), "rf": n(rf), "fa": n(fa), "fb": n(fb), "frc": n(frc), "holes": len(L), "bores": L}
