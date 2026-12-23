"""Solids whose faces keep their names while the model is rebuilt.

Every face is named after the feature and the sketch curve that made it ("f12/s/e7": the side that feature f12 raised on
curve e7), and the name follows the face through cuts, fillets and patterns with the history OpenCASCADE keeps. An edge is
known by the two faces it lies between. So a fillet finds its edge again after a dimension of an earlier sketch changed.
"""
import math

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common, BRepAlgoAPI_Cut, BRepAlgoAPI_Fuse
from OCP.Bnd import Bnd_Box
from OCP.BRepBndLib import BRepBndLib
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepGProp import BRepGProp
from OCP.BRepLib import BRepLib, BRepLib_ToolTriangulatedShape
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.GCPnts import GCPnts_AbscissaPoint
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Line, GeomAbs_Plane, GeomAbs_Sphere
from OCP.GProp import GProp_GProps
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.TopTools import TopTools_IndexedDataMapOfShapeListOfShape, TopTools_IndexedMapOfShape, TopTools_ListOfShape
from OCP.gp import gp_Ax2, gp_Ax3, gp_Dir, gp_Pln, gp_Trsf, gp_Vec

LIN = 1e-6


class Lost(ValueError):
    """A face or edge that a feature refers to is no longer in the model."""


def listed(shapes):
    out = TopTools_ListOfShape()
    for s in shapes:
        out.Append(s)
    return out


def vec(v):
    return cq.Vector(*map(float, v))


# ---------- planes ----------

class Frame:
    """A plane with its own axes: origin o, directions x and y, normal n."""

    def __init__(self, o, n, x=None):
        self.o, self.n = vec(o), vec(n).normalized()
        if x is None:  # upright: x runs level, y as far up as the plane allows
            x = cq.Vector(1, 0, 0) if abs(self.n.z) > 0.9999 else cq.Vector(0, 0, 1).cross(self.n)
        x = vec(x.toTuple() if isinstance(x, cq.Vector) else x)
        self.x = (x - self.n * x.dot(self.n)).normalized()
        self.y = self.n.cross(self.x)

    def at(self, u, v, w=0.0):
        return self.o + self.x * float(u) + self.y * float(v) + self.n * float(w)

    def local(self, p):
        d = p - self.o
        return d.dot(self.x), d.dot(self.y), d.dot(self.n)

    def moved(self, w):
        return Frame((self.o + self.n * float(w)).toTuple(), self.n.toTuple(), self.x)

    def pln(self):
        return gp_Pln(gp_Ax3(self.o.toPnt(), self.n.toDir(), self.x.toDir()))

    def trsf(self):
        """From the drawing plane (XY) to this plane."""
        t = gp_Trsf()
        t.SetTransformation(gp_Ax3(self.o.toPnt(), self.n.toDir(), self.x.toDir()), gp_Ax3())
        return t

    def json(self):
        return {k: [round(c, 9) + 0.0 for c in getattr(self, k).toTuple()] for k in "oxyn"}


STD = {"XY": ((0, 0, 0), (0, 0, 1)), "XZ": ((0, 0, 0), (0, -1, 0)), "YZ": ((0, 0, 0), (1, 0, 0))}


def face_normal(face):
    """Outward normal of a flat face, or None."""
    a = BRepAdaptor_Surface(face)
    if a.GetType() != GeomAbs_Plane:
        return None
    pl = a.Plane()
    d = pl.Axis().Direction()
    if not pl.Position().Direct():
        d.Reverse()
    k = -1 if face.Orientation() == TopAbs_REVERSED else 1
    return cq.Vector(d.X() * k, d.Y() * k, d.Z() * k), cq.Vector(pl.Location())


def face_frame(face):
    r = face_normal(face)
    if r is None:
        raise ValueError("Seçilen yüz düz değil")
    n, p = r
    return Frame((n * p.dot(n)).toTuple(), n.toTuple())  # the origin of the model, dropped onto the plane


# ---------- bodies ----------

def face_map(shape):
    m = TopTools_IndexedMapOfShape()
    TopExp.MapShapes_s(shape, TopAbs_FACE, m)
    return m


class Body:
    """A shape and the names of its faces. Never changed once made."""

    def __init__(self, shape, names=None, fid="", tag="x"):
        self.shape = shape
        self.map = face_map(shape)
        names = names or {}
        self.names = [tuple(names.get(i) or (f"{fid}/{tag}{i}",)) for i in range(1, self.map.Extent() + 1)]
        self._edges = self._mesh = self.base = None  # base: (body, location, prefix) of a placed copy

    def faces(self):
        for i, n in enumerate(self.names, 1):
            yield TopoDS.Face_s(self.map.FindKey(i)), n

    def names_of(self, face):
        i = self.map.FindIndex(face)
        return self.names[i - 1] if i else ()

    def edges(self):
        """[(edge, names of one side, names of the other, i, n)]: i counts the edges between the same two faces."""
        if self._edges is None:
            m, rows, groups = TopTools_IndexedDataMapOfShapeListOfShape(), [], {}
            TopExp.MapShapesAndAncestors_s(self.shape, TopAbs_EDGE, TopAbs_FACE, m)
            for k in range(1, m.Extent() + 1):
                e = TopoDS.Edge_s(m.FindKey(k))
                if BRep_Tool.Degenerated_s(e):
                    continue
                sides = []
                for f in m.FindFromIndex(k):
                    if not any(f.IsSame(o) for o in sides):
                        sides.append(f)
                if len(sides) == 1 and BRep_Tool.IsClosed_s(e, TopoDS.Face_s(sides[0])):
                    continue  # the seam of a round face is no edge to anyone but the kernel
                a, b = sorted([self.names_of(sides[0]), self.names_of(sides[1]) if len(sides) > 1 else ("",)])
                groups.setdefault((a[0], b[0]), []).append((tuple(round(c, 3) for c in middle(e)), len(rows)))
                rows.append([e, a, b, 0, 1])
            for g in groups.values():
                for i, (_, r) in enumerate(sorted(g)):
                    rows[r][3:] = [i, len(g)]
            self._edges = rows
        return self._edges

    def volume(self):
        return bulk(self.shape).Mass()

    def cq(self):
        return cq.Shape.cast(self.shape)


def bulk(shape):
    """Volume and centre of a solid, to a thousandth also where faces end on free curves."""
    p = GProp_GProps()
    BRepGProp.VolumeProperties_s(shape, p, 1e-3, False, False)
    return p


def middle(edge):
    c = BRepAdaptor_Curve(edge)
    p = c.Value((c.FirstParameter() + c.LastParameter()) / 2)
    return p.X(), p.Y(), p.Z()


def face_center(face):
    p = GProp_GProps()
    BRepGProp.SurfaceProperties_s(face, p)
    c = p.CentreOfMass()
    return c.X(), c.Y(), c.Z()


def carry(builder, sources, result, fid, extra=()):
    """Names for the faces of a result: those of the sources as the builder changed them, then what it newly made."""
    m, got = face_map(result), {}

    def give(face, names):
        i = m.FindIndex(face)
        if i:
            old = got.get(i, ())
            got[i] = old + tuple(n for n in names if n not in old)

    for src in sources:
        for f, names in src.faces():
            new = list(builder.Modified(f))
            if new:
                for g in new:
                    give(g, names)
            elif not builder.IsDeleted(f):
                give(f, names)
    for face, name in extra:
        i = m.FindIndex(face)
        if i and i not in got:
            got[i] = (name,)
    return Body(result, got, fid)


# ---------- finding what a feature refers to ----------

def pick_one(found, ref, where):
    """found: [(item, i, n)]. The same place in the order while there are as many as when it was picked, else the nearest."""
    if len(found) == 1:
        return found[0][0]
    if found and ref.get("n") == len(found):
        return sorted(found, key=lambda q: q[1])[ref.get("i", 0)][0]
    if found and ref.get("p"):
        return min(found, key=lambda q: math.dist(where(q[0]), ref["p"]))[0]
    return found[0][0] if found else None


def ranked(items, where):
    order = sorted(range(len(items)), key=lambda k: tuple(round(c, 3) for c in where(items[k])))
    return [(items[k], i, len(items)) for i, k in enumerate(order)]


def in_part(bodies, ref, find):
    """The same search in the parts of placed copies: how they are turned does not matter there."""
    words = [ref["f"]] if "f" in ref else [e for e in ref["e"] if e]
    for bid, b in bodies.items():
        if b.base and words and all(w.startswith(b.base[2] + "/") for w in words):
            cut = len(b.base[2]) + 1
            local = {**ref, "f": ref["f"][cut:]} if "f" in ref else {**ref, "e": [e[cut:] for e in ref["e"]]}
            try:
                found = find({0: b.base[0]}, local)[1]
            except Lost:
                continue
            return bid, (TopoDS.Face_s if "f" in ref else TopoDS.Edge_s)(found.Moved(b.base[1]))
    return None


def find_face(bodies, ref):
    """→ (body id, face)"""
    here = in_part(bodies, ref, find_face)
    if here:
        return here
    owner, hits = {}, []
    for bid, b in bodies.items():
        for f, names in b.faces():
            if ref["f"] in names:
                owner[id(f)] = bid
                hits.append(f)
    f = pick_one(ranked(hits, face_center), ref, face_center)
    if f is None:
        raise Lost("Seçilen yüz artık modelde yok")
    return owner[id(f)], f


def find_edge(bodies, ref):
    """→ (body id, edge)"""
    here = in_part(bodies, ref, find_edge)
    if here:
        return here
    p, q = ref["e"]
    owner, hits = {}, []
    for bid, b in bodies.items():
        for e, a, c, *_ in b.edges():
            if (p in a and q in c) or (q in a and p in c):
                owner[id(e)] = bid
                hits.append(e)
    e = pick_one(ranked(hits, middle), ref, middle)
    if e is None and ref.get("p"):  # a face was renamed, but the edge is still where it was picked
        for bid, b in bodies.items():
            for x, *_ in b.edges():
                if math.dist(middle(x), ref["p"]) < 1e-3:
                    return bid, x
    if e is None:
        raise Lost("Seçilen kenar artık modelde yok")
    return owner[id(e)], e


def edges_of_face(face):
    m = TopTools_IndexedMapOfShape()
    TopExp.MapShapes_s(face, TopAbs_EDGE, m)
    return [TopoDS.Edge_s(m.FindKey(i)) for i in range(1, m.Extent() + 1)]


# ---------- operations ----------

def boolean(op, target, tools, fid):
    """target: Body, tools: [Body] → Body, or None when nothing is left."""
    b = {"add": BRepAlgoAPI_Fuse, "cut": BRepAlgoAPI_Cut, "common": BRepAlgoAPI_Common}[op]()
    b.SetArguments(listed([target.shape]))
    b.SetTools(listed([t.shape for t in tools]))
    b.SetRunParallel(True)
    b.Build()
    if not b.IsDone():
        raise ValueError("Gövdeler birleştirilemedi; yüzeyler tam üst üste geliyor olabilir")
    b.SimplifyResult(True, True, 1e-4)
    shape = b.Shape()
    solids = cq.Shape.cast(shape).Solids()
    if not solids:
        return None
    shape = solids[0].wrapped if len(solids) == 1 else shape
    return carry(b, [target, *tools], shape, fid)


def transformed(body, trsf, prefix=None):
    t = BRepBuilderAPI_Transform(body.shape, trsf, True)
    m, got = face_map(t.Shape()), {}
    for f, names in body.faces():
        i = m.FindIndex(t.ModifiedShape(f))
        if i:
            got[i] = tuple(f"{prefix}/{n}" for n in names) if prefix else names
    return Body(t.Shape(), got, prefix or "t")


def translation(v):
    t = gp_Trsf()
    t.SetTranslation(gp_Vec(*map(float, v.toTuple())))
    return t


def rotation(axis, degrees):
    t = gp_Trsf()
    t.SetRotation(axis, math.radians(degrees))
    return t


def mirroring(frame):
    t = gp_Trsf()
    t.SetMirror(gp_Ax2(frame.o.toPnt(), frame.n.toDir(), frame.x.toDir()))
    return t


def solid(shape):
    """The right way round: material inside."""
    s = cq.Shape.cast(shape)
    out = []
    for q in s.Solids():
        o = TopoDS.Solid_s(q.wrapped)
        BRepLib.OrientClosedSolid_s(o)
        out.append(cq.Shape.cast(o))
    if not out:
        raise ValueError("Bu profilden katı oluşmadı")
    return out[0].wrapped if len(out) == 1 else cq.Compound.makeCompound(out).wrapped


# ---------- picture for the screen ----------

KIND = {GeomAbs_Plane: "plane", GeomAbs_Cylinder: "cylinder", GeomAbs_Cone: "cone", GeomAbs_Sphere: "sphere"}


def _ax(a):
    p, d = a.Location(), a.Direction()
    return {"o": [p.X(), p.Y(), p.Z()], "n": [d.X(), d.Y(), d.Z()]}


def _r(v, n=4):
    return round(v, n) + 0.0


def _box(shape):
    b = Bnd_Box()
    BRepBndLib.AddOptimal_s(shape, b, False, False)
    return cq.BoundBox(b)


def moved_mesh(body):
    """The picture of a placed copy, from that of its part. Places by which faces are told apart stay those of the part."""
    part, t, prefix = body.base[0], body.base[1].Transformation(), body.base[2]
    m, T = mesh(part), np.array([[t.Value(i, j) for j in range(1, 5)] for i in range(1, 4)])
    R, o = T[:, :3], T[:, 3]
    turn = lambda v, d, n=4: ((np.reshape(v, (-1, 3)) @ R.T + (o if d else 0)).round(n) + 0.0).ravel().tolist()
    name = lambda n: n and f"{prefix}/{n}"
    frame = lambda f: {k: turn(v, k == "o", 9) for k, v in f.items()}
    P = np.reshape(m["positions"], (-1, 3)) @ R.T + o
    return {
        **m, "positions": (P.round(4) + 0.0).ravel().tolist(), "normals": turn(m["normals"], False, 3), "edges": turn(m["edges"], True), "cog": turn(m["cog"], True),
        "bbox": [*P.min(0).tolist(), *P.max(0).tolist()] if len(P) else m["bbox"],
        "faces": [{**f, "f": name(f["f"]), **{k: frame(f[k]) for k in ("fr", "ax") if k in f}} for f in m["faces"]],
        "edgeGroups": [{**g, "e": [name(e) for e in g["e"]], **({"ax": frame(g["ax"])} if "ax" in g else {})} for g in m["edgeGroups"]],
    }


def mesh(body):
    """Triangles by face and lines by edge, each with the name it is picked by."""
    if body._mesh:
        return body._mesh
    if body.base:
        body._mesh = moved_mesh(body)
        return body._mesh
    shape, bb = body.shape, _box(body.shape)
    BRepMesh_IncrementalMesh(shape, max(bb.DiagonalLength / 1500, 0.01), False, 0.3, True)
    pos, nor, idx, faces, same = [], [], [], [], {}
    for k, (f, names) in enumerate(body.faces()):
        loc = TopLoc_Location()
        tri = BRep_Tool.Triangulation_s(f, loc)
        if tri is None:
            continue
        BRepLib_ToolTriangulatedShape.ComputeNormals_s(f, tri)
        t, base, start, rev = loc.Transformation(), len(pos) // 3, len(idx), f.Orientation() == TopAbs_REVERSED
        for i in range(1, tri.NbNodes() + 1):
            p, d = tri.Node(i).Transformed(t), tri.Normal(i).Transformed(t)
            s = -1 if rev else 1
            pos += (_r(p.X()), _r(p.Y()), _r(p.Z()))
            nor += (_r(d.X() * s, 3), _r(d.Y() * s, 3), _r(d.Z() * s, 3))
        for i in range(1, tri.NbTriangles() + 1):
            a, b, c = tri.Triangle(i).Get()
            if rev:
                b, c = c, b
            idx += (base + a - 1, base + b - 1, base + c - 1)
        s = BRepAdaptor_Surface(f)
        c = face_center(f)
        row = {"f": names[0], "i": 0, "n": 1, "p": [_r(q) for q in c], "s": start, "c": len(idx) - start, "t": KIND.get(s.GetType(), "other")}
        if row["t"] == "plane":
            row["fr"] = face_frame(f).json()
        elif row["t"] == "cylinder":
            row.update(r=_r(s.Cylinder().Radius(), 6), ax=_ax(s.Cylinder().Axis()))
        elif row["t"] == "cone":
            row["ax"] = _ax(s.Cone().Axis())
        elif row["t"] == "sphere":
            row.update(r=_r(s.Sphere().Radius(), 6), ax=_ax(s.Sphere().Position().Axis()))
        faces.append(row)
        same.setdefault(names[0], []).append((tuple(round(q, 3) for q in c), len(faces) - 1))
    for g in same.values():
        for i, (_, r) in enumerate(sorted(g)):
            faces[r].update(i=i, n=len(g))
    lines, groups = [], []
    for e, a, b, i, n in body.edges():
        c = BRepAdaptor_Curve(e)
        u0, u1, straight = c.FirstParameter(), c.LastParameter(), c.GetType() == GeomAbs_Line
        steps = 1 if straight else max(8, min(64, math.ceil(abs(u1 - u0) / 0.1))) if c.GetType() == GeomAbs_Circle else 32
        P = [c.Value(u0 + (u1 - u0) * j / steps) for j in range(steps + 1)]
        start = len(lines) // 6
        for p, q in zip(P, P[1:]):
            lines += (_r(p.X()), _r(p.Y()), _r(p.Z()), _r(q.X()), _r(q.Y()), _r(q.Z()))
        g = {"e": [a[0], b[0]], "i": i, "n": n, "p": [_r(q) for q in middle(e)], "s": start, "c": steps, "t": "line" if straight else "circle" if c.GetType() == GeomAbs_Circle else "curve", "l": _r(GCPnts_AbscissaPoint.Length_s(c))}
        if g["t"] == "circle":
            g.update(r=_r(c.Circle().Radius(), 6), ax=_ax(c.Circle().Axis()))
        elif straight:
            g["ax"] = _ax(c.Line().Position())
        groups.append(g)
    v, a = bulk(shape), GProp_GProps()
    BRepGProp.SurfaceProperties_s(shape, a)
    whole = cq.Shape.cast(shape)
    cog = (v if whole.Solids() else a).CentreOfMass()  # a sheet balances on its surface
    body._mesh = {
        "positions": pos, "normals": nor, "indices": idx, "edges": lines, "faces": faces, "edgeGroups": groups,
        "volume": round(v.Mass(), 3) if whole.Solids() else 0, "area": round(a.Mass(), 3), "cog": [_r(cog.X()), _r(cog.Y()), _r(cog.Z())],
        "bbox": [bb.xmin, bb.ymin, bb.zmin, bb.xmax, bb.ymax, bb.zmax],
        "solid": whole.isValid() and len(whole.Solids()) > 0,
    }
    return body._mesh


def axis_of(shape):
    """The straight line that an edge or a round face stands for: (point, direction)."""
    if shape.ShapeType() == TopAbs_EDGE:
        c = BRepAdaptor_Curve(TopoDS.Edge_s(shape))
        ax = c.Line().Position() if c.GetType() == GeomAbs_Line else c.Circle().Axis() if c.GetType() == GeomAbs_Circle else None
    else:
        s = BRepAdaptor_Surface(TopoDS.Face_s(shape))
        ax = s.Cylinder().Axis() if s.GetType() == GeomAbs_Cylinder else s.Cone().Axis() if s.GetType() == GeomAbs_Cone else None
        if ax is None and s.GetType() == GeomAbs_Plane:
            n, p = face_normal(TopoDS.Face_s(shape))
            return p, n
    if ax is None:
        raise ValueError("Yön için düz bir kenar, daire kenarı, silindirik veya düz bir yüz seçin")
    return cq.Vector(ax.Location()), cq.Vector(gp_Dir(ax.Direction().XYZ()))

