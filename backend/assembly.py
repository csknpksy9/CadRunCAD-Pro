"""Assemblies: parts, their placed copies (components) and what mates hold on to.

A placed copy shares the shape and the picture of its part. Its faces are named "<component>/<name in the part>", and a
face or edge of it is looked up in the part, so a component can move without anything losing its place.
"""
import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Line, GeomAbs_Plane, GeomAbs_Sphere
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt, gp_Trsf

from kernel import Body, Lost, boolean, face_normal, find_edge, find_face, transformed

FLIP = gp_Trsf()
FLIP.SetMirror(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(1, 0, 0)))  # turns x round: how the other hand of a part is made
ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]


def placing(m):
    """→ (movement, mirrored?) of a row-major 3x4 matrix. A mirrored one places the other hand of the part, see FLIP."""
    try:
        v = [float(x) for x in m]
        turned = v[0] * (v[5] * v[10] - v[6] * v[9]) - v[1] * (v[4] * v[10] - v[6] * v[8]) + v[2] * (v[4] * v[9] - v[5] * v[8]) < 0
        if turned:
            v = [-x if i % 4 == 0 else x for i, x in enumerate(v)]
        t = gp_Trsf()
        t.SetValues(*v)
    except Exception:
        raise ValueError("Parçanın yeri okunamadı") from None
    if abs(t.ScaleFactor() - 1) > 1e-6:
        raise ValueError("Parça yerleştirilirken ölçeklenemez")
    t.SetScaleFactor(1)
    return t, turned


def other_hand(body):
    """The mirror image of a body of a part, made once."""
    if getattr(body, "hand", None) is None:
        body.hand = transformed(body, FLIP)
    return body.hand


def placed(body, trsf, prefix):
    loc = TopLoc_Location(trsf)  # one object: two equal locations are not the same place to the kernel
    out = Body(body.shape.Moved(loc), {i: tuple(f"{prefix}/{n}" for n in names) for i, names in enumerate(body.names, 1)}, prefix)
    out.base = (body, loc, prefix)
    return out


def make_part(st, fid, p, build):
    """A part of the document: nothing is shown until a component places it."""
    st.parts[fid] = build(p.get("features") or [])


def make_component(st, fid, p):
    part = st.parts.get(p.get("part"))
    if part is None:
        raise ValueError("Bu bileşenin parçası belgede yok")
    (t, turned), out = placing(p.get("m") or ONE), []
    st.flips[fid] = turned
    for i, (bid, b) in enumerate(part.bodies.items()):
        c = placed(other_hand(b) if turned else b, t, fid)
        own = fid if i == 0 else f"{fid}/{bid}"
        st.bodies[own], st.src[own] = c, part.src.get(bid, bid)  # src: the body of the part, for its material
        out.append(c)
        if bid in part.bars:
            st.bars[own] = {**part.bars[bid], "of": b}  # measured in the part, whichever way it lies here
    st.tools[fid] = (out, "new", None)
    st.comps[fid] = p["part"]
    for e in part.errors:
        if not e.get("warn"):
            raise Partly(f"Parçada hata var: {e['message']}")


class Partly(ValueError):
    """What could be made stays, and the rest is reported."""


# ---------- what mates hold on to ----------

def _p(v):
    return [v.X(), v.Y(), v.Z()]


def geometry(st, ref):
    """A face, edge or plane as {c, t, p, n|d, r}: c is the component it moves with, in whose own space it is given."""
    if not ref:
        raise ValueError("İlişkinin seçimi eksik")
    if ref.get("std") or ref.get("plane"):
        if ref.get("c"):
            part = st.parts.get(st.comps.get(ref["c"]))
            if part is None:
                raise Lost("İlişkinin parçası artık montajda yok")
            f = part.frame({k: v for k, v in ref.items() if k != "c"})
        else:
            f = st.frame(ref)
        return {"c": ref.get("c"), "t": "plane", "p": list(f.o.toTuple()), "n": list(f.n.toTuple())}
    word = ref["f"] if ref.get("f") else next((e for e in ref.get("e") or [] if e), "")
    cid, inner = word.split("/")[0], None
    if cid in st.comps:
        inner, cut = st.parts[st.comps[cid]], len(cid) + 1
        ref = {**ref, "f": ref["f"][cut:]} if ref.get("f") else {**ref, "e": [e[cut:] for e in ref["e"]]}
    bodies, turned = (inner or st).bodies, inner and st.flips.get(cid)
    if turned:  # looked up as it was picked, in the mirror image, and told in the space of the part
        bodies = {k: other_hand(b) for k, b in bodies.items()}
    g = _face(find_face(bodies, ref)[1]) if ref.get("f") else _corner(bodies, ref, cid if inner else None) if ref.get("x") else _edge(find_edge(bodies, ref)[1])
    if turned:
        g.update({k: [-g[k][0], *g[k][1:]] for k in ("p", "n", "d") if k in g})
    return {"c": cid if inner else None, **g}


def _corner(bodies, ref, cid):
    """The end of an edge that lies on a third face, ref["x"]."""
    bid, e = find_edge(bodies, ref)
    b, x = bodies[bid], ref["x"][len(cid) + 1:] if cid else ref["x"]
    ends = [v for v in cq.Shape.cast(e).Vertices()]
    mine = [v for v in ends if any(x in names and any(v.wrapped.IsSame(q.wrapped) for q in cq.Shape.cast(f).Vertices()) for f, names in b.faces())]
    if not mine:
        raise Lost("Seçilen köşe artık modelde yok")
    return {"t": "point", "p": list(mine[0].toTuple()), "r": 0}


def _face(face):
    s = BRepAdaptor_Surface(TopoDS.Face_s(face))
    k = s.GetType()
    if k == GeomAbs_Plane:
        n, p = face_normal(TopoDS.Face_s(face))
        return {"t": "plane", "p": list(p.toTuple()), "n": list(n.toTuple())}
    if k in (GeomAbs_Cylinder, GeomAbs_Cone):
        q = s.Cylinder() if k == GeomAbs_Cylinder else s.Cone()
        a = q.Axis()
        return {"t": "axis", "p": _p(a.Location()), "d": _p(a.Direction()), "r": q.Radius() if k == GeomAbs_Cylinder else 0}
    if k == GeomAbs_Sphere:
        return {"t": "point", "p": _p(s.Sphere().Location()), "r": s.Sphere().Radius()}
    raise ValueError("İlişki için düz, silindirik, konik veya küresel bir yüz, düz ya da daire bir kenar veya bir düzlem seçin")


def _edge(edge):
    c = BRepAdaptor_Curve(TopoDS.Edge_s(edge))
    if c.GetType() == GeomAbs_Line:
        a = c.Line().Position()
        return {"t": "axis", "p": _p(a.Location()), "d": _p(a.Direction()), "r": 0}
    if c.GetType() == GeomAbs_Circle:
        a = c.Circle().Axis()
        return {"t": "axis", "p": _p(a.Location()), "d": _p(a.Direction()), "r": 0}
    raise ValueError("İlişki için düz veya daire bir kenar seçin")


def make_mate(st, fid, p):
    """Checks that both sides are there; the solver of the program puts the components in their places."""
    st.mates[fid] = [geometry(st, p.get("a")), geometry(st, p.get("b"))]


# ---------- parts inside each other ----------

def _apart(a, b, gap):
    p, q = cq.Shape.cast(a.shape).BoundingBox(), cq.Shape.cast(b.shape).BoundingBox()
    return any(lo > hi + gap for lo, hi in ((p.xmin, q.xmax), (q.xmin, p.xmax), (p.ymin, q.ymax), (q.ymin, p.ymax), (p.zmin, q.zmax), (q.zmin, p.zmax)))


def clashes(st, clearance=0.0):
    """[{a, b, volume, bbox}] of bodies that share space, or {a, b, gap} of those nearer than the clearance."""
    ids, out = list(st.bodies), []
    for i, a in enumerate(ids):
        for b in ids[i + 1:]:
            if a.split("/")[0] == b.split("/")[0] or _apart(st.bodies[a], st.bodies[b], clearance):
                continue
            try:
                both = boolean("common", st.bodies[a], [st.bodies[b]], "x")
            except Exception:
                both = None
            v = both.volume() if both else 0
            if v > 1e-4:
                q = both.cq().BoundingBox()
                out.append({"a": a, "b": b, "volume": round(v, 3), "bbox": [q.xmin, q.ymin, q.zmin, q.xmax, q.ymax, q.zmax]})
            elif clearance > 0:
                d = BRepExtrema_DistShapeShape(st.bodies[a].shape, st.bodies[b].shape)
                if d.IsDone() and d.Value() < clearance - 1e-7:
                    out.append({"a": a, "b": b, "gap": round(d.Value(), 4)})
    return out
