"""Reference geometry and curves: points, coordinate systems, the centre of mass, bounding boxes, and lines in space made from what is already there."""
import math

import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Section
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.BRepProj import BRepProj_Projection
from OCP.Bnd import Bnd_Box, Bnd_OBB
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Sphere
from OCP.gp import gp_Vec

import assembly
import features
from kernel import Frame, Lost, bulk, face_center, find_edge, find_face, middle


# ---------- points ----------

def point_at(st, ref):
    """The place a picked thing stands for: a point, a corner, the centre of what is round, the middle of the rest."""
    if not ref:
        raise ValueError("Nokta seçilmemiş")
    if ref.get("pt"):
        q = st.refs.get(ref["pt"])
        if not q:
            raise Lost("Seçilen nokta artık modelde yok")
        return cq.Vector(*(centre_of_mass(st, q["rho"]) if q["k"] == "com" else q["p"]))
    if ref.get("std") or ref.get("plane"):
        return st.frame(ref).o
    if ref.get("e"):
        if ref.get("x"):
            return cq.Vector(*assembly._corner(st.bodies, ref, None)["p"])
        e = find_edge(st.bodies, ref)[1]
        c = BRepAdaptor_Curve(e)
        return cq.Vector(c.Circle().Location()) if c.GetType() == GeomAbs_Circle else cq.Vector(*middle(e))
    f = find_face(st.bodies, ref)[1]
    s = BRepAdaptor_Surface(f)
    if s.GetType() == GeomAbs_Sphere:
        return cq.Vector(s.Sphere().Location())
    c = cq.Vector(*face_center(f))
    if s.GetType() in (GeomAbs_Cylinder, GeomAbs_Cone):
        ax = (s.Cylinder() if s.GetType() == GeomAbs_Cylinder else s.Cone()).Axis()
        o, d = cq.Vector(ax.Location()), cq.Vector(ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z())
        return o + d * (c - o).dot(d)
    return c


def make_point(st, fid, p):
    kind, n = p.get("kind", "ref"), features.num
    if kind == "xyz":
        q = cq.Vector(n(p, "x"), n(p, "y"), n(p, "z"))
    elif kind == "edge":
        t = n(p, "t", 50) / 100
        if not 0 <= t <= 1:
            raise ValueError("Kenar üzerindeki yer yüzde 0 ile 100 arasında olmalı")
        q = cq.Edge(find_edge(st.bodies, p.get("ref") or {"e": ["", ""]})[1]).positionAt(t)
    elif kind == "face":
        q = st.frame(p.get("ref")).at(n(p, "u"), n(p, "v"))
    elif kind == "cross":
        (o, d), fr = st.axis(p.get("axis")), st.frame(p.get("plane"))
        k = d.dot(fr.n)
        if abs(k) < 1e-9:
            raise ValueError("Eksen düzleme paralel; kesişme noktası yok")
        q = o + d * ((fr.o - o).dot(fr.n) / k)
    else:
        q = point_at(st, p.get("ref"))
    st.refs[fid] = {"k": "point", "p": list(q.toTuple())}


def make_csys(st, fid, p):
    """Its XY plane is a plane of the model like any other."""
    o = point_at(st, p["at"]) if p.get("at") else cq.Vector(0, 0, 0)
    way = lambda k, d: st.axis(p[k])[1] * (-1 if p.get(f"f{k}") else 1) if p.get(k) else d  # noqa: E731
    x = way("x", None)
    y = way("y", None)
    if x is None and y is None:
        x, y = cq.Vector(1, 0, 0), cq.Vector(0, 1, 0)
    elif x is None:
        x = y.cross(cq.Vector(0, 0, 1)) if abs(y.z) < 0.999 * y.Length else cq.Vector(1, 0, 0)
    elif y is None:
        y = cq.Vector(0, 0, 1).cross(x) if abs(x.z) < 0.999 * x.Length else cq.Vector(0, 1, 0)
    z = x.cross(y)
    if z.Length < 1e-6 * x.Length * y.Length:
        raise ValueError("X ve Y yönleri paralel olamaz")
    fr = Frame(o.toTuple(), z.toTuple(), x)
    turn = [math.radians(features.num(p, k)) for k in ("rx", "ry", "rz")]
    move = [features.num(p, k) for k in ("dx", "dy", "dz")]
    M = np.array([fr.x.toTuple(), fr.y.toTuple(), fr.n.toTuple()]).T
    for k, a in enumerate(turn):  # one after the other, each about the axis as it then stands
        i, j = (k + 1) % 3, (k + 2) % 3
        R = np.eye(3)
        R[i, i] = R[j, j] = math.cos(a)
        R[i, j], R[j, i] = -math.sin(a), math.sin(a)
        M = M @ R
    st.frames[fid] = Frame(fr.at(*move).toTuple(), M[:, 2], M[:, 0])
    st.refs[fid] = {"k": "csys"}


# ---------- what follows the whole model ----------

def weights(st, rho):
    """[(volume × density, centre)] of the solids; bodies without a material weigh as much as the others say, or 1."""
    out = []
    for bid, b in st.bodies.items():
        if not b.cq().Solids():
            continue
        q, c = bulk(b.shape), None
        c = q.CentreOfMass()
        out.append((q.Mass() * float((rho or {}).get(st.src.get(bid, bid)) or (rho or {}).get("") or 1), np.array([c.X(), c.Y(), c.Z()])))
    return out


def centre_of_mass(st, rho):
    W = weights(st, rho)
    total = sum(w for w, _ in W)
    if total <= 0:
        raise ValueError("Kütle merkezi için en az bir katı gövde gerekli")
    return (sum(w * c for w, c in W) / total).tolist()


def bounding(st, fr=None, best=False):
    """The box round everything: along the axes of a frame, or turned so that it is as small as it can be."""
    if not st.bodies:
        raise ValueError("Kutu için modelde bir gövde olmalı")
    whole = cq.Compound.makeCompound([b.cq() for b in st.bodies.values()])
    if best:
        q = Bnd_OBB()
        BRepBndLib.AddOBB_s(whole.wrapped, q, False, True, False)
        V = lambda d: cq.Vector(d.X(), d.Y(), d.Z())  # noqa: E731
        half, at, X, Y = [q.XHSize(), q.YHSize(), q.ZHSize()], V(q.Center()), V(q.XDirection()), V(q.YDirection())
        return Frame(at.toTuple(), X.cross(Y).toTuple(), X), [-h for h in half], half
    fr = fr or Frame((0, 0, 0), (0, 0, 1), (1, 0, 0))
    t = fr.trsf().Inverted()
    b = Bnd_Box()
    BRepBndLib.AddOptimal_s(whole.moved(cq.Location(t)).wrapped, b, False, False)
    q = b.Get()
    return fr, list(q[:3]), list(q[3:])


def make_com(st, fid, p):
    st.refs[fid] = {"k": "com", "rho": p.get("rho") or {}, "p": centre_of_mass(st, p.get("rho"))}


def make_bbox(st, fid, p):
    fr = st.frame(p["base"]) if p.get("kind") == "plane" else None
    fr, lo, hi = bounding(st, fr, p.get("kind") == "best")
    st.refs[fid] = {"k": "box", "by": p.get("kind", "axes"), "fr": fr, "lo": lo, "hi": hi}


def make_materef(st, fid, p):
    """Only says which faces, edges and corners an assembly should join; they must still be there."""
    if not p.get("a"):
        raise ValueError("Birinci referans seçilmemiş")
    for k in "abc":
        if p.get(k):
            assembly.geometry(st, p[k])
    st.refs[fid] = {"k": "materef"}


def listed(st):
    """All of it as it is drawn; mass and box are those of the finished model, wherever they stand in the list."""
    out = {}
    for fid, q in st.refs.items():
        if q["k"] == "com" and st.bodies:
            try:
                q = {"k": "com", "p": centre_of_mass(st, q["rho"])}
            except ValueError:
                continue
        elif q["k"] == "box":
            if not st.bodies:
                continue
            fr, lo, hi = bounding(st, q["fr"], q["by"] == "best")
            q = {"k": "box", "size": [round(b - a, 6) for a, b in zip(lo, hi)], "at": [[round(c, 6) for c in fr.at(*(hi[i] if n >> i & 1 else lo[i] for i in range(3))).toTuple()] for n in range(8)]}
        out[fid] = {k: ([round(c, 6) for c in v] if k == "p" else v) for k, v in q.items()}
    return out


# ---------- curves ----------

def keep(st, fid, wire):
    pts = []
    for P in along(wire):
        pts += P[1:] if pts else P
    st.paths[fid] = {"wire": wire, "pts": [[round(k, 4) for k in q.toTuple()] for q in pts]}


def along(wire):
    """Points on the edges of a wire, edge after edge from one end to the other."""
    rest = [[e.positionAt(i / m) for i in range(m + 1)] for e in wire.Edges() if e.Length() > 1e-9 for m in [1 if e.geomType() == "LINE" else 48]]
    ends = [q for P in rest for q in (P[0], P[-1])]
    free = lambda q: sum((q - o).Length < 1e-3 for o in ends) == 1  # noqa: E731
    k = next((i for i, P in enumerate(rest) if free(P[0]) or free(P[-1])), 0)
    out = [rest.pop(k)]
    others = [q for P in rest for q in (P[0], P[-1])]
    if others and min((out[0][-1] - q).Length for q in others) > 1e-3 or (free(out[0][-1]) and not free(out[0][0])):
        out[0].reverse()
    while rest:
        at = out[-1][-1]
        k = min(range(len(rest)), key=lambda i: min((at - rest[i][0]).Length, (at - rest[i][-1]).Length))
        P = rest.pop(k)
        out.append(P if (at - P[0]).Length <= (at - P[-1]).Length else P[::-1])
    return out


def joined(edges, what):
    W = cq.Wire.combine(edges, 1e-3)
    if len(W) != 1:
        raise ValueError(f"{what} {len(W)} ayrı parça veriyor; tek ve kesintisiz bir çizgi olmalı" if W else f"{what} bir çizgi vermiyor")
    return W[0]


def make_projcurve(st, fid, p):
    sk = st.sketch(p["sketch"])
    if p.get("kind", "face") == "sketch":  # the line that looks like the one sketch from its side and like the other from its own
        other, sheets = st.sketch(p.get("other")), []
        if abs(sk["frame"].n.dot(other["frame"].n)) > 1 - 1e-6:
            raise ValueError("İki taslak ayrı yönlere bakan düzlemlerde olmalı")
        P = [q for s in (sk, other) for w, _ in outlines(s) for b in [w.BoundingBox()] for q in (cq.Vector(b.xmin, b.ymin, b.zmin), cq.Vector(b.xmax, b.ymax, b.zmax))]
        R = max((a - b).Length for a in P for b in P) * 2 + 10
        for s in (sk, other):
            W = outlines(s, s["frame"].moved(-R))
            if len(W) != 1:
                raise ValueError("Her taslakta tek ve kesintisiz bir çizgi olmalı")
            sheets.append(BRepPrimAPI_MakePrism(W[0][0].wrapped, gp_Vec(*(s["frame"].n * (2 * R)).toTuple())).Shape())
        sec = BRepAlgoAPI_Section(sheets[0], sheets[1], False)
        sec.Approximation(True)
        sec.Build()
        return keep(st, fid, joined(cq.Shape.cast(sec.Shape()).Edges(), "İki taslağın kesişmesi"))
    refs = p.get("refs") or []
    if not refs:
        raise ValueError("Eğrinin yansıtılacağı yüzler seçilmemiş")
    faces = cq.Compound.makeCompound([cq.Face(find_face(st.bodies, r)[1]) for r in refs])
    W, fr, E = outlines(sk), sk["frame"], []
    if len(W) != 1:
        raise ValueError("Yansıtılacak taslakta tek ve kesintisiz bir çizgi olmalı")
    q, hits = BRepProj_Projection(W[0][0].wrapped, faces.wrapped, fr.n.toDir()), []
    while q.More():
        hits.append(cq.Wire(q.Current()))
        q.Next()
    if not hits:
        raise ValueError("Taslak, düzlemine dik yönde bu yüzlere düşmüyor")
    seen = p.get("near")  # where the face was clicked: the line on that side is meant
    far = lambda w: (w.Center() - cq.Vector(*seen)).Length if seen else abs(fr.local(w.Center())[2])  # noqa: E731
    hits.sort(key=far, reverse=bool(p.get("flip")))
    E = [e for w in hits for e in w.Edges()]
    try:
        return keep(st, fid, joined(E, "Yansıtma"))
    except ValueError:  # it falls on the near and on the far side: only one of them
        return keep(st, fid, hits[0])


def outlines(sk, fr=None):
    return features.surfaces.outlines(sk, fr)


def make_compcurve(st, fid, p):
    E = [cq.Edge(find_edge(st.bodies, r)[1]) for r in p.get("refs") or []]
    for s in p.get("paths") or []:
        E += features.path_wire(st, {"path": s}).Edges()
    if not E:
        raise ValueError("Kenar veya eğri seçilmemiş")
    keep(st, fid, joined(E, "Seçilenler"))


def make_refcurve(st, fid, p):
    P = [point_at(st, r) for r in p.get("pts") or []]
    P = [q for i, q in enumerate(P) if not i or (q - P[i - 1]).Length > 1e-6]
    if len(P) > 2 and (P[0] - P[-1]).Length < 1e-6:
        P, p = P[:-1], {**p, "closed": 1}
    if len(P) < 2:
        raise ValueError("Eğri için en az iki ayrı nokta gerekli")
    keep(st, fid, cq.Wire.assembleEdges([cq.Edge.makeLine(*P) if len(P) == 2 else cq.Edge.makeSpline(P, periodic=bool(p.get("closed")))]))
