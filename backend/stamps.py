"""Shapes that are pressed into a flat place of a sheet, as embossings and ribs: which faces belong to them, and the sizes of the tool that makes them."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepTools import BRepTools
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane, GeomAbs_Torus

import drawing2d
from kernel import face_normal

MOST = 400  # faces of one shape


def side_of(face, n, p):
    """(1 or -1 when a flat face looks along n or against it, else 0; its height over p)"""
    if BRepAdaptor_Surface(face).GetType() != GeomAbs_Plane:
        return 0, 0
    m, c = face_normal(face)
    d = m.dot(n)
    return (0 if abs(d) < 1 - 1e-6 else 1 if d > 0 else -1), (c - p).dot(n)


def find(t, rows, near, by, faces):
    """Every closed shape that stands out of a flat face or sinks into it without going through the sheet: [(face, edges around it, faces)]"""
    out = []
    for i, f in faces.items():
        if BRepAdaptor_Surface(f).GetType() != GeomAbs_Plane:
            continue
        n, p = face_normal(f)
        for w in cq.Face(f).innerWires():
            ring = {j for e in w.Edges() for j in near_edges(rows, e)}
            todo = [b for j, b in by.get(i, []) if j in ring]
            seen = set(todo)
            while todo and len(seen) <= MOST:
                a = todo.pop()
                s, z = side_of(faces[a], n, p)
                if s < 0 and abs(z + t) < 1e-3 * max(1, t):  # the other side of the sheet: this is a hole
                    seen = set()
                    break
                for _, b in by.get(a, []):
                    if b != i and b not in seen:
                        seen.add(b)
                        todo.append(b)
            if seen and len(seen) <= MOST:
                out.append((i, ring, seen))
    return out


def near_edges(rows, e):
    return [j for j, (x, *_) in enumerate(rows) if e.wrapped.IsSame(x)]


def steepest(face, n):
    """How far the steepest place of a face leans from standing upright, in radians"""
    F = cq.Face(face)
    s = BRepAdaptor_Surface(face)
    u0, u1, v0, v1 = BRepTools.UVBounds_s(face)
    best = math.pi / 2
    for i in range(7):
        for k in range(7):
            q = cq.Vector(s.Value(u0 + (u1 - u0) * i / 6, v0 + (v1 - v0) * k / 6))
            try:
                best = min(best, math.asin(min(1, abs(F.normalAt(q).dot(n)))))
            except Exception:  # noqa: S112  (the tip of a cone has no normal)
                continue
    return best


def sizes(found, t, rows, by, faces, lay):
    """{base: outline of the punch, mouth: outline where the outer side leaves the flat sheet, h, r: smallest radius, lean: of the walls in
    degrees, up: whether it stands out to the side from which the pattern is seen}, or None when its form is not understood"""
    from forming import grown, pressed

    i, _, seen = found
    n, p = face_normal(faces[i])
    flat = {i} | {a for a in seen if (lambda q: q[0] > 0 and abs(q[1]) < 1e-5)(side_of(faces[a], n, p))}
    core = seen - flat
    edge = {j: b for a in flat for j, b in by.get(a, []) if b in core}
    if not core or not edge:
        return None
    Z = [(q - p).dot(n) for a in core for q in cq.Face(faces[a]).tessellate(0.05)[0]]
    up = max(Z) > -min(Z)
    h = max(Z) if up else -min(Z)
    lean = min(steepest(faces[a], n) for a in core)
    R = []
    for a in set(edge.values()):
        s = BRepAdaptor_Surface(faces[a])
        if s.GetType() == GeomAbs_Torus:
            R.append(s.Torus().MinorRadius())
        elif s.GetType() == GeomAbs_Cylinder and abs(cq.Vector(s.Cylinder().Axis().Direction().X(), s.Cylinder().Axis().Direction().Y(), s.Cylinder().Axis().Direction().Z()).dot(n)) < 1e-6:
            R.append(s.Cylinder().Radius())
    r = max(0.0, (min(R) if R else 0) - (0 if up else t))
    try:
        W = cq.Wire.combine([cq.Edge(rows[j][0]) for j in edge], 1e-4)
        if len(W) != 1 or not W[0].IsClosed():
            return None
        W = lay.moved(W[0].wrapped)
        W = cq.Wire(W.wrapped)
        foot = math.tan((math.pi / 2 - lean) / 2)
        c = t / math.cos(lean) - t * math.tan(lean)
        base = grown(W, -(c + r * foot if up else (r + t) * foot))
        mouth = W if up else grown(base, c + r * foot)
        pressed(upward(base), t, h, math.degrees(lean), r)  # so that the tool can really be made
    except Exception:
        return None
    return {"base": exact(base), "mouth": exact(mouth), "h": round(h, 4), "r": round(r, 4), "lean": round(math.degrees(lean), 3), "up": up}


def exact(w):
    """The outline as curves, not rounded: where a line no longer meets its arc smoothly, no tool with leaning sides can be built on it"""
    out = []
    for e in w.Edges():
        q = drawing2d.flat(e.wrapped)
        if q is None:
            continue
        if q["t"] == "line":
            a, b = e.startPoint(), e.endPoint()
            q = {**q, "p1": [a.x, a.y], "p2": [b.x, b.y]}
        elif q["t"] in ("arc", "circle") and e.geomType() == "CIRCLE":
            c = e.arcCenter()
            q = {**q, "c": [c.x, c.y], "r": e.radius()}
        out.append(q)
    return out


def upward(w):
    f = cq.Face.makeFromWires(w)
    return w if f.normalAt().z > 0 else cq.Wire(w.wrapped.Reversed())
