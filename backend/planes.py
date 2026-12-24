"""Reference planes: beside, between or tilted from what is in the model, through its points, across its curves."""
import math

import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cone, GeomAbs_Cylinder
from OCP.GeomAPI import GeomAPI_ProjectPointOnCurve
from OCP.BRep import BRep_Tool

import features
from kernel import Frame, find_edge, find_face
from refgeo import point_at


def through(p, n):
    """The plane with normal n that holds p; its origin is that of the model, dropped onto it."""
    n = n.normalized()
    return Frame((n * p.dot(n)).toTuple(), n.toTuple())


def turned(v, d, deg):
    """v turned about the unit direction d."""
    a = math.radians(deg)
    return v * math.cos(a) + d.cross(v) * math.sin(a) + d * (d.dot(v) * (1 - math.cos(a)))


def upright(v, d):
    """The part of v across the unit direction d, or None where v runs along it."""
    q = v - d * v.dot(d)
    return q.normalized() if q.Length > 1e-6 else None


def between(a, b, other):
    """Halfway between two parallel planes, or through the line where they meet, halving the angle."""
    if abs(a.n.dot(b.n)) > 1 - 1e-6:
        return a.moved((b.o - a.o).dot(a.n) / 2)
    d = a.n.cross(b.n)
    p = cq.Vector(*np.linalg.solve(np.array([a.n.toTuple(), b.n.toTuple(), d.toTuple()]), [a.o.dot(a.n), b.o.dot(b.n), 0]))
    return through(p, a.n + b.n if other else a.n - b.n)


def tangent(st, p, angle):
    f = BRepAdaptor_Surface(find_face(st.bodies, p.get("face") or {"f": ""})[1])
    if f.GetType() not in (GeomAbs_Cylinder, GeomAbs_Cone):
        raise ValueError("Teğet düzlem için silindirik veya konik bir yüz seçin")
    cone = f.GetType() == GeomAbs_Cone
    s = f.Cone() if cone else f.Cylinder()
    o, d = cq.Vector(s.Axis().Location()), cq.Vector(s.Axis().Direction().X(), s.Axis().Direction().Y(), s.Axis().Direction().Z())
    side = upright(st.frame(p["base"]).n, d) if p.get("base") else upright(cq.Vector(*p["near"]) - o, d) if p.get("near") else Frame((0, 0, 0), d.toTuple()).x
    if side is None:
        raise ValueError("Dayanak düzlemi silindirin eksenine dik; eksene paralel veya eğik bir düzlem seçin")
    side = turned(side, d, angle) * (-1 if p.get("flip") else 1)
    a = s.SemiAngle() if cone else 0.0
    return through(o + side * (s.RefRadius() if cone else s.Radius()), side * math.cos(a) - d * math.sin(a))


def across(st, p):
    """Square to a curve, at a picked point or a share of its length; the origin lies on the curve."""
    ref = p.get("curve")
    if not ref:
        raise ValueError("Eğri veya kenar seçilmemiş")
    if ref.get("e"):
        w = cq.Edge(find_edge(st.bodies, ref)[1])
    else:
        w = features.path_wire(st, {"path": ref["sketch"]})
    if not p.get("pt"):
        t = features.num(p, "t") / 100
        if not 0 <= t <= 1:
            raise ValueError("Eğri üzerindeki yer yüzde 0 ile 100 arasında olmalı")
        return Frame(w.positionAt(t).toTuple(), w.tangentAt(t).toTuple())
    q, best = point_at(st, p["pt"]), None
    for e in w.Edges():
        c = BRepAdaptor_Curve(e.wrapped)
        a, b = c.FirstParameter(), c.LastParameter()
        near = GeomAPI_ProjectPointOnCurve(q.toPnt(), BRep_Tool.Curve_s(e.wrapped, 0.0, 1.0), a, b)
        for u in [a, b] + [near.Parameter(i) for i in range(1, near.NbPoints() + 1)]:
            k = (cq.Vector(c.Value(u)) - q).Length
            if best is None or k < best[0] - 1e-9:
                best = (k, c, u)
    _, c, u = best
    return Frame(q.toTuple(), cq.Vector(c.DN(u, 1)).toTuple())


def make_plane(st, fid, p):
    kind = p.get("kind", "offset")
    angle = lambda d: features.num(p, "angle", d)  # noqa: E731
    if kind == "mid":
        fr = between(st.frame(p.get("base")), st.frame(p.get("other")), p.get("flip"))
    elif kind == "angle":
        base, (o, d) = st.frame(p.get("base")), st.axis(p.get("axis"))
        d = d.normalized()
        n = upright(base.n, d) or upright(base.x, d)  # an axis square to the base: counted from the plane across its x
        fr = through(o, turned(n, d, angle(45) * (-1 if p.get("flip") else 1)))
    elif kind == "points":
        a, b, c = (point_at(st, p.get(k)) for k in "abc")
        n = (b - a).cross(c - a)
        if n.Length < 1e-9 or n.Length < 1e-6 * (b - a).Length * (c - a).Length:
            raise ValueError("Üç nokta aynı doğru üzerinde; düzlem için bir köşe oluşturmalılar")
        fr = through(a, n if (n.z, -n.y, n.x) >= (0, 0, 0) else n * -1)
    elif kind == "linept":
        (o, d), q = st.axis(p.get("axis")), point_at(st, p.get("pt"))
        n = upright(q - o, d.normalized())
        if n is None:
            raise ValueError("Nokta seçilen doğrunun üzerinde; dışında bir nokta seçin")
        fr = through(o, d.cross(n))
    elif kind == "lines":
        (o, d), (q, e) = st.axis(p.get("axis")), st.axis(p.get("axis2"))
        d, e = d.normalized(), e.normalized()
        n = d.cross(e)
        if n.Length < 1e-6:
            n = upright(q - o, d)
            if n is None:
                raise ValueError("Seçilen iki doğru üst üste; düzlem belirlenemiyor")
            n = d.cross(n)
        elif abs((q - o).dot(n.normalized())) > 1e-4:
            raise ValueError("Seçilen iki doğru aynı düzlemde değil")
        fr = through(o, n)
    elif kind == "parallel":
        fr = through(point_at(st, p.get("pt")), st.frame(p.get("base")).n)
    elif kind == "normal":
        fr = across(st, p)
    elif kind == "tangent":
        fr = tangent(st, p, angle(0))
    else:
        fr = st.frame(p.get("base")).moved(features.num(p, "d", 20) * (-1 if p.get("flip") else 1))
    st.frames[fid] = fr
