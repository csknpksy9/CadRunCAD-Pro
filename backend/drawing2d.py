"""Edges lying in the XY plane as plain 2D curves, and back."""
import math

import cadquery as cq
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge
from OCP.BRepClass import BRepClass_FaceClassifier
from OCP.TopAbs import TopAbs_IN
from OCP.TopoDS import TopoDS
from OCP.gp import gp_Pnt

EPS = 1e-6


def _r(v):
    return round(v, 6) + 0.0


def _q(v):
    """Silhouettes are only accurate to about 1e-4 mm, so their points are rounded to the micrometre."""
    return round(v, 3) + 0.0


def _flat(edge):
    """A projected edge (already in the view plane) as a line, circle, arc or polyline."""
    def p(q):
        return q.x, q.y

    a, b = p(edge.startPoint()), p(edge.endPoint())
    kind = edge.geomType()
    if kind == "LINE":
        return None if math.dist(a, b) < 2e-3 else {"t": "line", "p1": [_q(a[0]), _q(a[1])], "p2": [_q(b[0]), _q(b[1])]}
    if kind == "CIRCLE":
        c, r = edge.arcCenter(), edge.radius()
        if edge.IsClosed():
            return {"t": "circle", "c": [_r(c.x), _r(c.y)], "r": _r(r)}
        m = p(edge.positionAt(0.5))
        a0, a1, am = (math.atan2(q[1] - c.y, q[0] - c.x) for q in (a, b, m))
        if (am - a0) % (2 * math.pi) > (a1 - a0) % (2 * math.pi):
            a0, a1 = a1, a0
        return {"t": "arc", "c": [_r(c.x), _r(c.y)], "r": _r(r), "a0": a0, "a1": a1}
    n = 48
    pts = [p(edge.positionAt(i / n)) for i in range(n + 1)]
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    L = math.dist(pts[0], pts[-1])
    # curves seen edge-on come back as splines that are really straight
    if L > EPS and all(abs((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / L < 1e-5 for x, y in pts):
        us = [((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L for x, y in pts]
        lo, hi = min(us), max(us)
        d = ((x1 - x0) / L, (y1 - y0) / L)
        return {"t": "line", "p1": [_q(x0 + d[0] * lo), _q(y0 + d[1] * lo)], "p2": [_q(x0 + d[0] * hi), _q(y0 + d[1] * hi)]}
    return {"t": "poly", "pts": [[_r(x), _r(y)] for x, y in pts]}


def flat(shape):
    """An edge as seen straight onto the XY plane: exact for lines and for circles parallel to it, otherwise a polyline."""
    e = cq.Shape.cast(shape)
    a, b, m = e.startPoint(), e.endPoint(), e.positionAt(0.5)
    if e.geomType() == "CIRCLE" and max(abs(a.z - b.z), abs(a.z - m.z), abs(a.z - e.positionAt(0.25).z)) > 1e-5:
        P = [e.positionAt(i / 48) for i in range(49)]
        if max(P, key=lambda p: p.x).x - min(P, key=lambda p: p.x).x < 1e-5 or max(P, key=lambda p: p.y).y - min(P, key=lambda p: p.y).y < 1e-5:
            lo, hi = min(P, key=lambda p: (p.x, p.y)), max(P, key=lambda p: (p.x, p.y))
            return {"t": "line", "p1": [_r(lo.x), _r(lo.y)], "p2": [_r(hi.x), _r(hi.y)]}
        return {"t": "poly", "pts": [[_r(p.x), _r(p.y)] for p in P]}
    if e.geomType() == "LINE":
        return None if math.dist((a.x, a.y), (b.x, b.y)) < 1e-5 else {"t": "line", "p1": [_r(a.x), _r(a.y)], "p2": [_r(b.x), _r(b.y)]}
    return _flat(e)


def edge_of(curve):
    mk = BRepBuilderAPI_MakeEdge(curve)
    if not mk.IsDone():
        raise ValueError("Taslaktaki eğri geometriye çevrilemedi")
    return mk.Edge()


def inside(face, p):
    """Whether a point of the XY plane lies inside a face of that plane."""
    return BRepClass_FaceClassifier(TopoDS.Face_s(face), gp_Pnt(p.x, p.y, 0), 1e-7).State() == TopAbs_IN
