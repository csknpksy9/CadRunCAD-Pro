"""Sketch based features: what each one adds to the model. Faces are named by kernel.py."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeSolid, BRepBuilderAPI_RightCorner, BRepBuilderAPI_Transform
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepFilletAPI import BRepFilletAPI_MakeChamfer, BRepFilletAPI_MakeFillet
from OCP.BRepOffset import BRepOffset_Skin
from OCP.BRepOffsetAPI import BRepOffsetAPI_DraftAngle, BRepOffsetAPI_MakeOffsetShape, BRepOffsetAPI_MakePipeShell, BRepOffsetAPI_MakeThickSolid, BRepOffsetAPI_ThruSections
from OCP.BRepPrimAPI import BRepPrimAPI_MakeHalfSpace, BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.Geom import Geom_BSplineCurve
from OCP.GeomAbs import GeomAbs_Arc, GeomAbs_Intersection, GeomAbs_Plane
from OCP.TColStd import TColStd_Array1OfInteger, TColStd_Array1OfReal
from OCP.TColgp import TColgp_Array1OfPnt
from OCP.TopoDS import TopoDS
from OCP.gp import gp_Ax1, gp_Dir, gp_Pnt, gp_Vec

import assembly
import drawing2d
import folding
import forming
import lettering
import members
import molds
import parted
import prepare
import refgeo
import shapes
import shaping
import sheet
import surfaces
from kernel import (
    STD, Body, Frame, Lost, axis_of, boolean, carry, edges_of_face, face_frame, find_edge, find_face, listed, middle,
    mirroring, rotation, solid, transformed, translation, vec,
)

TOL = 1e-4
THIN = 1e-3


def num(p, k, d=0.0):
    try:
        v = float(p.get(k, d))
        return v if math.isfinite(v) else float(d)
    except (TypeError, ValueError):
        raise ValueError(f'"{p.get(k)}" bir sayı değil') from None


def positive(p, k, d, what):
    v = num(p, k, d)
    if v <= 0:
        raise ValueError(f"{what} sıfırdan büyük olmalı")
    return v


# ---------- the model while it is built ----------

class State:
    def __init__(self):
        self.bodies, self.frames, self.sketches, self.tools, self.gone, self.ext, self.paths = {}, {}, {}, {}, {}, {}, {}
        self.flips, self.parts, self.comps, self.mates, self.src, self.bars, self.lines, self.refs, self.errors = {}, {}, {}, {}, {}, {}, {}, {}, []

    def copy(self):
        s = State()
        for k in ("bodies", "frames", "sketches", "tools", "gone", "ext", "paths", "flips", "parts", "comps", "mates", "src", "bars", "lines", "refs"):
            setattr(s, k, dict(getattr(self, k)))
        s.errors = list(self.errors)
        return s

    def real(self, bid):
        """The body that a merged body has become part of."""
        while bid in self.gone:
            bid = self.gone[bid]
        return bid

    def owner(self, fid):
        b = self.real(fid)
        return b if b in self.bodies else None

    def absorb(self, bid, into):
        self.bodies.pop(bid, None)
        self.gone[bid] = into

    def put(self, fid, body):
        self.tools[fid] = ([body], "new", None)
        self.bodies[fid] = body

    def apply(self, fid, tool, op="new", target=None, keep=True):
        """Adds, cuts or intersects a tool. Without a target: every body it touches."""
        tools = tool if isinstance(tool, list) else [tool]
        if keep:
            self.tools[fid] = (tools, op, target)
        if op == "new":
            self.bodies[fid] = tools[0] if len(tools) == 1 else boolean("add", tools[0], tools[1:], fid)
            return
        if target:
            targets = [self.real(target)]
            if targets[0] not in self.bodies:
                raise ValueError("Hedef gövde bulunamadı")
        else:
            targets = [b for b, x in self.bodies.items() if x.cq().Solids() and any(touching(x, t, op == "add") for t in tools)]
        if op == "add":
            if not targets:
                self.bodies[fid] = tools[0] if len(tools) == 1 else boolean("add", tools[0], tools[1:], fid)
                return
            first, rest = targets[0], targets[1:]
            self.bodies[first] = boolean("add", self.bodies[first], [self.bodies[b] for b in rest] + tools, fid)
            for b in rest:
                self.absorb(b, first)
            self.gone[fid] = first
            return
        if not targets:
            raise ValueError("Bu kesim hiçbir gövdeye değmiyor; yönünü veya derinliğini değiştirin")
        for b in targets:
            old = self.bodies[b]
            new = boolean(op, old, tools, fid)
            if new is None:
                raise ValueError("Geriye hiçbir şey kalmıyor")
            if len(targets) == 1 and op == "cut" and abs(new.volume() - old.volume()) < 1e-6 * max(1.0, old.volume()):
                raise ValueError("Bu kesim gövdeden bir şey çıkarmıyor; yönünü veya derinliğini değiştirin")
            self.bodies[b] = new
        self.gone[fid] = targets[0]

    # what a feature points at
    def frame(self, ref):
        if not ref:
            raise ValueError("Düzlem seçilmemiş")
        if ref.get("std"):
            return Frame(*STD[ref["std"]]).moved(num(ref, "d"))
        if ref.get("plane"):
            if ref["plane"] not in self.frames:
                raise Lost("Seçilen düzlem artık modelde yok")
            return self.frames[ref["plane"]]
        return face_frame(find_face(self.bodies, ref)[1])

    def sketch(self, sid):
        if sid not in self.sketches:
            raise ValueError("Taslak bulunamadı")
        return self.sketches[sid]

    def axis(self, ref):
        """→ (point, direction) of a model axis, an edge, a round face or the normal of a flat one."""
        if not ref:
            raise ValueError("Eksen veya yön seçilmemiş")
        if ref.get("axis"):
            return cq.Vector(0, 0, 0), {"X": cq.Vector(1, 0, 0), "Y": cq.Vector(0, 1, 0), "Z": cq.Vector(0, 0, 1)}[ref["axis"]]
        if ref.get("ax"):
            if ref["ax"] not in self.lines:
                raise Lost("Seçilen eksen artık modelde yok")
            return self.lines[ref["ax"]]
        if ref.get("line"):
            sk = self.sketch(ref["sketch"])
            for a in sk["axes"] + [c for c in sk["curves"] if c["t"] == "line"]:
                if a["id"] == ref["line"]:
                    p, q = sk["frame"].at(*a["p1"]), sk["frame"].at(*a["p2"])
                    return p, (q - p).normalized()
            raise Lost("Seçilen eksen çizgisi artık taslakta yok")
        if ref.get("std") or ref.get("plane"):
            f = self.frame(ref)
            return f.o, f.n
        return axis_of(find_edge(self.bodies, ref)[1] if ref.get("e") else find_face(self.bodies, ref)[1])

    def extent(self, frame, extra=()):
        """How far the model reaches along the normal of a plane: (lowest, highest)."""
        w = [0.0]
        for b in self.bodies.values():
            q = b.cq().BoundingBox()
            w += [frame.local(cq.Vector(x, y, z))[2] for x in (q.xmin, q.xmax) for y in (q.ymin, q.ymax) for z in (q.zmin, q.zmax)]
        return min(w), max(w)


def touching(a, b, near):
    p, q = a.cq().BoundingBox(), b.cq().BoundingBox()
    e = TOL if near else -1e-7
    if any(getattr(p, k + "min") > getattr(q, k + "max") + e or getattr(q, k + "min") > getattr(p, k + "max") + e for k in "xyz"):
        return False
    d = BRepExtrema_DistShapeShape(a.shape, b.shape)
    return d.IsDone() and d.Value() < 1e-6


# ---------- sketches ----------

def curve_edge(c, a=None, b=None):
    """A sketch curve as an edge in the XY plane; a, b: its ends, moved onto the ends of its neighbours."""
    V = lambda q: cq.Vector(float(q[0]), float(q[1]), 0)  # noqa: E731
    t = c["t"]
    if t == "line":
        return cq.Edge.makeLine(V(a or c["p1"]), V(b or c["p2"]))
    if t == "circle":
        return cq.Edge.makeCircle(float(c["r"]), V(c["c"]))
    if t == "arc":
        a0, a1 = c["a0"], c["a1"]
        while a1 <= a0:
            a1 += 2 * math.pi
        P = lambda u: (c["c"][0] + c["r"] * math.cos(u), c["c"][1] + c["r"] * math.sin(u))  # noqa: E731
        return cq.Edge.makeThreePointArc(V(a or P(a0)), V(P((a0 + a1) / 2)), V(b or P(a1)))
    if t == "ellipse":
        rx, ry, rot = float(c["rx"]), float(c["ry"]), float(c.get("rot", 0))
        t0, t1 = c.get("t0"), c.get("t1")
        if ry > rx:
            rx, ry, rot = ry, rx, rot + math.pi / 2
            if t0 is not None:
                t0, t1 = t0 - math.pi / 2, t1 - math.pi / 2
        x = cq.Vector(math.cos(rot), math.sin(rot), 0)
        if t0 is None:
            return cq.Edge.makeEllipse(rx, ry, V(c["c"]), cq.Vector(0, 0, 1), x)
        return cq.Edge.makeEllipse(rx, ry, V(c["c"]), cq.Vector(0, 0, 1), x, math.degrees(t0), math.degrees(t1))
    if t == "nurbs":
        cv = [list(q) for q in c["cv"]]
        if a:
            cv[0] = a
        if b:
            cv[-1] = b
        pts = TColgp_Array1OfPnt(1, len(cv))
        for i, q in enumerate(cv, 1):
            pts.SetValue(i, gp_Pnt(float(q[0]), float(q[1]), 0))
        ks, ms = [], []
        for k in c["kn"]:
            if ks and abs(k - ks[-1]) < 1e-12:
                ms[-1] += 1
            else:
                ks.append(k)
                ms.append(1)
        K, M, W = TColStd_Array1OfReal(1, len(ks)), TColStd_Array1OfInteger(1, len(ks)), TColStd_Array1OfReal(1, len(cv))
        for i, (k, m) in enumerate(zip(ks, ms), 1):
            K.SetValue(i, k)
            M.SetValue(i, min(m, c["deg"] + 1))
        for i in range(len(cv)):
            W.SetValue(i + 1, float(c["w"][i]) if c.get("w") else 1.0)
        return cq.Edge(drawing2d.edge_of(Geom_BSplineCurve(pts, W, K, M, int(c["deg"]))))
    raise ValueError(f"Taslakta bilinmeyen eğri: {t}")


def ends(c):
    t = c["t"]
    if t == "line":
        return tuple(c["p1"]), tuple(c["p2"])
    if t == "circle" or (t == "ellipse" and c.get("t0") is None):
        return None
    e = curve_edge(c)
    a, b = e.startPoint(), e.endPoint()
    if t == "arc":  # an arc through three points may run either way; its start is at a0
        a, b = (cq.Vector(c["c"][0] + c["r"] * math.cos(u), c["c"][1] + c["r"] * math.sin(u), 0) for u in (c["a0"], c["a1"]))
    a, b = (a.x, a.y), (b.x, b.y)
    return None if math.dist(a, b) < TOL else (a, b)


class Tangled(ValueError):
    """More than two lines meet at a point."""


def encloses(sk):
    """Whether a sketch has an area that can be filled."""
    try:
        return bool(loops(sk))
    except ValueError:
        return False


def chains(curves):
    """Curves joined end to end: [(closed, [(curve, start, end)])]."""
    out, rest, nodes = [], [], []

    def node(p):
        for i, q in enumerate(nodes):
            if math.dist(p, q) < TOL:
                return i
        nodes.append(p)
        return len(nodes) - 1

    for c in curves:
        e = ends(c)
        if e is None:
            out.append((True, [(c, None, None)]))
        elif math.dist(*e) > TOL:
            rest.append((c, node(e[0]), node(e[1])))
    at = {}
    for r in rest:
        for n in r[1:]:
            at.setdefault(n, []).append(r)
    if any(len(v) > 2 for v in at.values()):
        raise Tangled("Taslakta bir noktada ikiden çok çizgi birleşiyor; özelliğin Bölgeler satırından istediğiniz bölgeleri seçin, fazla parçaları TRIM ile budayın veya konstrüksiyon çizgisi yapın")
    used = set()
    # open chains are walked from one of their free ends
    for r in sorted(rest, key=lambda r: min(len(at[r[1]]), len(at[r[2]]))):
        if id(r) in used:
            continue
        n = r[1] if len(at[r[1]]) == 1 or len(at[r[2]]) != 1 else r[2]
        first, chain = n, []
        while True:
            nxt = next((q for q in at[n] if id(q) not in used), None)
            if nxt is None:
                break
            used.add(id(nxt))
            chain.append((nxt[0], nodes[nxt[1]], nodes[nxt[2]]))
            n = nxt[2] if nxt[1] == n else nxt[1]
        out.append((n == first and len(chain) > 1, chain))
    return out


def wire_of(chain):
    return cq.Wire.assembleEdges([curve_edge(c, a, b) for c, a, b in chain])


def placed(shape, frame):
    return cq.Shape.cast(BRepBuilderAPI_Transform(shape.wrapped, frame.trsf(), True).Shape())


def named_edges(shape, curves, frame):
    """{edge index in shape: curve id}, found by the middle of each curve."""
    mids = [(frame.at(*middle(curve_edge(c).wrapped)[:2]).toTuple(), c["id"]) for c in curves]
    out, whole = [], None
    for e in shape.Edges():
        m = middle(e.wrapped)
        d, cid = min((math.dist(m, q), cid) for q, cid in mids)
        if d > 0.01 + 1e-3 * e.Length():  # a piece of a curve that others cross
            if whole is None:
                whole = [(placed(curve_edge(c), frame), c["id"]) for c in curves]
            d, cid = min((cq.Vertex.makeVertex(*m).distance(w), cid) for w, cid in whole)
        out.append((e.wrapped, cid if d < 0.01 + 1e-3 * e.Length() else None))
    return out


def bundles(edges):
    """Edges that touch or cross each other, put together: [[edge]]."""
    B, out = [Body(e.wrapped) for e in edges], []
    for b in B:
        near = [g for g in out if any(touching(b, q, True) for q in g)]
        out = [g for g in out if g not in near] + [[b, *(q for g in near for q in g)]]
    return [[cq.Edge(b.shape) for b in g] for g in out]


def surrounds(curves):
    """Wires around everything that lines enclose which cross, overlap or run on past a corner. What encloses nothing is left out."""
    out = []
    for g in bundles(snapped(curves)):
        F = shaping.cells(g)
        if F:
            whole = shaping.Unified((F[0].fuse(*F[1:]) if len(F) > 1 else F[0]).wrapped).shape
            out += [f.outerWire() for f in cq.Shape.cast(whole).Faces()]
    return out


def loops(sk):
    """Closed outlines of a sketch: [(outer wire, [inner wires])] in the XY plane."""
    curves = sk["curves"]
    try:
        ch = chains(curves)
        W, loose = [wire_of(c) for closed, c in ch if closed], [q[0] for closed, c in ch if not closed for q in c]
        if loose:
            W += surrounds(loose)
        if any(touching(Body(a.wrapped), Body(b.wrapped), True) for i, a in enumerate(W) for b in W[i + 1:]):
            W = surrounds(curves)
    except Tangled:
        W = surrounds(curves)
    if not W:
        raise ValueError("Taslakta kapalı bir kontur yok" + ("; uçlar birleşmiyor" if curves else ""))
    L = sorted(((w, cq.Face.makeFromWires(w)) for w in W), key=lambda q: -q[1].Area())
    parent, depth = {}, {}
    for j, (w, _) in enumerate(L):
        p = w.Edges()[0].positionAt(0.37)
        parent[j] = next((i for i in range(j - 1, -1, -1) if drawing2d.inside(L[i][1].wrapped, p)), None)
        depth[j] = 0 if parent[j] is None else depth[parent[j]] + 1
    return [(L[i][0], [L[j][0] for j in range(len(L)) if parent[j] == i]) for i in range(len(L)) if depth[i] % 2 == 0]


def snapped(curves):
    """The curves as edges in the XY plane, with ends that nearly meet brought together."""
    nodes, out = [], []

    def node(p):
        q = next((q for q in nodes if math.dist(p, q) < TOL), None)
        if q is None:
            nodes.append(p)
        return q or p

    for c in curves:
        e = ends(c)
        if e is None or math.dist(*e) > TOL:
            out.append(curve_edge(c, *(map(node, e) if e else ())))
    return out


def areas(sk):
    """Every area of a sketch for picking: [{p: a point in it, outer, holes}], in the coordinates of the sketch."""
    def ring(w):  # edges one after the other, each walked in the direction of the ring
        E, out = w.Edges(), []
        for i, e in enumerate(E):
            P = [e.positionAt(k / 24) for k in range(25)] if e.geomType() != "LINE" else [e.positionAt(0), e.positionAt(1)]
            if out:
                if (P[-1] - out[-1]).Length < (P[0] - out[-1]).Length:
                    P.reverse()
            elif len(E) > 1:
                nxt = E[1]
                if min((P[0] - nxt.positionAt(k)).Length for k in (0, 1)) < min((P[-1] - nxt.positionAt(k)).Length for k in (0, 1)):
                    P.reverse()
            out += P[1:] if out else P
        return [[round(q.x, 5), round(q.y, 5)] for q in out]

    out = []
    for f in shaping.cells(snapped(sk["curves"])):
        p = shaping.spot(f)
        out.append({"p": [round(p.x, 4), round(p.y, 4)], "outer": ring(f.outerWire()), "holes": [ring(w) for w in f.innerWires()]})
    return out


def regions(sk, shift=0.0, only=None):
    """Faces enclosed by a sketch in its plane, each with the curve of every edge: [(face, [(edge, curve id)])]."""
    fr, out = sk["frame"].moved(shift), []
    if only:
        for f in shaping.chosen(snapped(sk["curves"]), only):
            f = placed(f, fr)
            out.append((f.wrapped, named_edges(f, sk["curves"], fr)))
        return out
    for outer, inner in loops(sk):
        f = placed(cq.Face.makeFromWires(outer, inner), fr)
        out.append((f.wrapped, named_edges(f, sk["curves"], fr)))
    return out


def make_sketch(st, fid, p):
    fr = st.frames[fid] = st.frame(p.get("plane"))
    curves, ext = [dict(c) for c in p.get("curves", [])], {}
    for x in p.get("ext", []):  # copies of model edges follow the model
        try:
            got = project(st, fr, [x["ref"]])
            if len(got) == 1:
                ext[x["id"]] = {k: v for k, v in got[0].items() if k != "ref"}
        except Lost as e:
            st.errors.append({"id": fid, "message": f"Modelden alınan kenar: {e}", "warn": True})
    for t in p.get("texts", []):
        curves += lettering.curves(t)
    if ext:
        st.ext[fid] = ext
    st.sketches[fid] = {"frame": fr, "curves": curves, "axes": p.get("axes", []), "points": p.get("points", [])}


def project(st, frame, refs):
    out = []
    back = frame.trsf().Inverted()
    for ref in refs:
        if ref.get("e"):
            edges = [(find_edge(st.bodies, ref)[1], ref)]
        else:
            bid, face = find_face(st.bodies, ref)
            rows = st.bodies[bid].edges()
            edges = [(e, {"e": [a[0], b[0]], "i": i, "n": n, "p": [round(c, 4) for c in middle(e)]}) for q in edges_of_face(face) for e, a, b, i, n in rows if e.IsSame(q)]
        for e, r in edges:
            c = drawing2d.flat(BRepBuilderAPI_Transform(e, back, True).Shape())
            if c:
                if c["t"] == "line":  # the kernel may run an edge either way
                    c["p1"], c["p2"] = sorted((c["p1"], c["p2"]))
                out.append({**c, "ref": r})
    return out


# ---------- solids from regions ----------

def joined(parts, fid, touch=False):
    """Separate regions of one sketch as one tool. touch: they may lie side by side."""
    if len(parts) == 1:
        return parts[0]
    if touch:
        return boolean("add", parts[0], parts[1:], fid)
    shape = cq.Compound.makeCompound([cq.Shape.cast(q.shape) for q in parts]).wrapped
    return Body(shape, _index(parts, shape), fid)


def _index(parts, shape):
    b, out = Body(shape), {}
    for q in parts:
        for f, n in q.faces():
            i = b.map.FindIndex(f)
            if i:
                out[i] = n
    return out


def swept(builder, face, edges, shape, fid):
    """Body of a prism or revolution, its faces named by the curves they come from."""
    extra = []
    for e, cid in edges:
        for g in builder.Generated(e):
            extra.append((g, f"{fid}/s/{cid}"))
    extra += [(builder.FirstShape(), f"{fid}/start"), (builder.LastShape(), f"{fid}/end")]
    return carry(builder, [], solid(shape), fid, extra)


def prism(faces, v, fid, taper=0.0, touch=False):
    if v.Length < 1e-6:
        raise ValueError("Yükseklik sıfır olamaz")
    out = []
    for face, edges in faces:
        b = BRepPrimAPI_MakePrism(face, gp_Vec(*v.toTuple()))
        body = swept(b, face, edges or [], b.Shape(), fid)
        out.append(tapered(body, cq.Shape.cast(face), v, taper, fid) if taper else body)
    return joined(out, fid, touch)


def twisted(faces, fr, v, angle, at, fid):
    """A prism that turns about the normal of the sketch while it rises: helical gears, twisted bars."""
    if v.Length < 1e-6:
        raise ValueError("Yükseklik sıfır olamaz")
    if abs(angle) > 3600:
        raise ValueError("Burma açısı en çok 3600 derece olabilir")
    h, up, out = v.Length, v.normalized(), []
    for face, edges in faces:
        w = cq.Shape.cast(face)
        o = fr.at(*at)
        o = o + up * (w.Center() - o).dot(up)
        spine = cq.Wire.assembleEdges([cq.Edge.makeLine(o, o + v)])
        # positive angles turn counterclockwise seen from the end, whichever way the extrusion goes
        guide = cq.Wire.makeHelix(h * 360 / abs(angle), h, 1.0, lefthand=angle < 0).moved(cq.Location(cq.Plane(o, fr.x, up)))

        def pipe(wire):
            b = BRepOffsetAPI_MakePipeShell(spine.wrapped)
            b.SetMode(guide.wrapped, True)
            b.Add(wire.wrapped)
            b.Build()
            if not b.IsDone() or not b.MakeSolid():
                raise ValueError("Bu kesit burularak uzatılamadı; açıyı küçültün")
            extra = [(g, f"{fid}/s/{cid}") for e, cid in edges for g in b.Generated(e)]
            return carry(b, [], solid(b.Shape()), fid, extra + [(b.FirstShape(), f"{fid}/start"), (b.LastShape(), f"{fid}/end")])

        body, holes = pipe(w.outerWire()), [pipe(q) for q in w.innerWires()]
        out.append(boolean("cut", body, holes, fid) if holes else body)
    return joined(out, fid)


def tapered(body, base, v, angle, fid):
    """Side walls lean inwards by angle away from the base."""
    if abs(angle) >= 89:
        raise ValueError("Eğim açısı 89 dereceden küçük olmalı")
    n = v.normalized()
    c = base.Center()
    sides = [f for f, _ in body.faces() if not _across(f, n)]
    return drafted(body, sides, Frame(c.toTuple(), n.toTuple()), n, angle, fid)


def _across(face, n):
    s = BRepAdaptor_Surface(face)
    return s.GetType() == GeomAbs_Plane and abs(cq.Vector(gp_Dir(s.Plane().Axis().Direction().XYZ())).dot(n)) > 1 - 1e-9


def drafted(body, faces, neutral, pull, angle, fid):
    b = BRepOffsetAPI_DraftAngle(body.shape)
    for f in faces:
        b.Add(f, pull.toDir(), math.radians(angle), neutral.pln())
        if not b.AddDone():
            raise ValueError("Eğim yalnızca düz, silindirik ve konik yüzlere verilebilir")
    b.Build()
    if not b.IsDone():
        raise ValueError("Bu eğim bu yüzlere verilemiyor. Yüzün kenarında kavis veya pah varsa eğimi onlardan önceye taşıyın.")
    return carry(b, [body], solid(b.Shape()), fid)


def revolved(faces, axis, angle, fid, touch=False):
    if not 0 < abs(angle) <= 360 + 1e-9:
        raise ValueError("Açı 0 ile 360 derece arasında olmalı")
    full, out = abs(abs(angle) - 360) < 1e-9, []
    for face, edges in faces:
        b = BRepPrimAPI_MakeRevol(face, axis, 2 * math.pi, True) if full else BRepPrimAPI_MakeRevol(face, axis, math.radians(angle), True)
        if not b.IsDone():
            raise ValueError("Profil eksenin iki yanına taşıyor; eksenin bir tarafında kalmalı")
        out.append(swept(b, face, edges or [], b.Shape(), fid))
    return joined(out, fid, touch)


def make_extrude(st, fid, p):
    sk = st.sketch(p["sketch"])
    if num(p, "from"):  # the extrusion starts this far from the plane of the sketch
        sk = {**sk, "frame": sk["frame"].moved(num(p, "from"))}
    fr, op, end = sk["frame"], p.get("op", "add"), p.get("end", "blind")
    s = -1.0 if p.get("flip") else 1.0
    if op == "cut":  # a cut goes into the material, away from the side the sketch is seen from
        s = -s
    if end == "sym":
        h = positive(p, "h", 20, "Yükseklik")
        lo, hi = -h / 2, h / 2
    elif end == "all":
        a, b = st.extent(fr)
        lo, hi = (a - 1, b + 1) if p.get("both") else (0, b + 1) if s > 0 else (a - 1, 0)
    elif end == "face":
        return extrude_to(st, fid, p, sk, s, op)
    else:
        h, h2 = positive(p, "h", 20, "Yükseklik"), max(0.0, num(p, "h2"))
        lo, hi = sorted((-h2 * s, h * s))
    taper = num(p, "taper")
    start = lo if s > 0 else hi
    v = fr.n * ((hi - lo) * (1 if s > 0 else -1))
    if op == "surf":
        return surfaces.extruded(st, fid, sk, start, v)
    if num(p, "thin") > 0:
        return st.apply(fid, thin_walls(sk, start, v, num(p, "thin"), p.get("side", "mid"), fid), op, p.get("target"))
    only = p.get("areas")
    if num(p, "twist"):
        if taper:
            raise ValueError("Burma ile eğim birlikte verilemez")
        return st.apply(fid, twisted(regions(sk, start, only), fr, v, num(p, "twist"), [num(p, "tu"), num(p, "tv")], fid), op, p.get("target"))
    st.apply(fid, prism(regions(sk, start, only), v, fid, taper, bool(only)), op, p.get("target"))


def thin_walls(sk, start, v, t, side, fid):
    fr, out = sk["frame"].moved(start), []
    for closed, ch in chains(sk["curves"]):
        w = placed(wire_of(ch), fr)
        out.append(shaping.walls(w, v, t, {"mid": 0, "in": 1, "out": -1}[side], fid, lambda q: named_edges(q, sk["curves"], fr)))
    if not out:
        raise ValueError("Taslakta çizgi yok")
    return joined(out, fid)


def extrude_to(st, fid, p, sk, s, op):
    """Up to the surface of a chosen face, in the direction in which it lies."""
    face, fr = find_face(st.bodies, p.get("upto") or {"f": None})[1], sk["frame"]
    centre = cq.Shape.cast(face).Center()
    lo, hi = st.extent(fr)
    s = 1.0 if fr.local(centre)[2] >= 0 else -1.0
    far = (hi if s > 0 else -lo) + 1
    mk = BRepBuilderAPI_MakeFace(BRepAdaptor_Surface(face).Surface().Surface().Transformed(BRepAdaptor_Surface(face).Trsf()), 1e-6)
    parts, regs = [], regions(sk, 0.0, p.get("areas"))
    for f, edges in regs:
        long = prism([(f, edges)], fr.n * (s * far), fid)
        inner = cq.Shape.cast(f).Center() - fr.n * (s * 1e-3)
        half = BRepPrimAPI_MakeHalfSpace(mk.Face(), gp_Pnt(*inner.toTuple())).Solid()
        b = BRepAlgoAPI_Common(long.shape, half)
        body = carry(b, [long], solid(b.Shape()), fid)
        # what the surface closed is the end of the extrusion
        body.names[:] = [n if not n[0].startswith(f"{fid}/x") else (f"{fid}/end",) for n in body.names]
        parts.append(body)
    st.apply(fid, joined(parts, fid, bool(p.get("areas"))), op, p.get("target"))


def sketch_axis(st, sk, sid, ref):
    if ref:
        return st.axis(ref)
    if len(sk["axes"]) == 1:
        return st.axis({"sketch": sid, "line": sk["axes"][0]["id"]})
    raise ValueError("Dönme ekseni seçin: taslağa bir eksen çizgisi (Konstrüksiyon veya Eksen katmanı) koyun ya da modelden bir kenar seçin")


def make_revolve(st, fid, p):
    sk, ang = st.sketch(p["sketch"]), num(p, "angle", 360)
    o, d = sketch_axis(st, sk, p["sketch"], p.get("axis"))
    if p.get("op") == "surf":
        return surfaces.revolved(st, fid, sk, gp_Ax1(o.toPnt(), d.toDir()), -ang if p.get("flip") else ang)
    regs = regions(sk, 0.0, p.get("areas"))
    fr = sk["frame"]
    if abs(d.dot(fr.n)) > 1e-6 or abs((o - fr.o).dot(fr.n)) > 1e-4:
        raise ValueError("Dönme ekseni taslağın düzleminde olmalı")
    side = d.cross(fr.n)
    for f, _ in regs:
        w = [(q - o).dot(side) for e in cq.Shape.cast(f).Edges() for q in (e.positionAt(i / 8) for i in range(9))]
        if min(w) < -1e-4 and max(w) > 1e-4:
            raise ValueError("Profil eksenin iki yanına taşıyor; eksenin bir tarafında kalmalı")
    ax = gp_Ax1(o.toPnt(), d.toDir())
    ang = -ang if p.get("flip") else ang
    body = revolved(regs, ax, ang, fid, bool(p.get("areas")))
    if p.get("sym") and abs(ang) < 360:
        body = transformed(body, rotation(ax, -ang / 2))
    st.apply(fid, body, p.get("op", "add"), p.get("target"))


def path_wire(st, p):
    if p.get("path") in st.paths:
        return st.paths[p["path"]]["wire"]
    if p.get("path"):
        sk = st.sketch(p["path"])
        ch = chains(sk["curves"])
        if len(ch) != 1:
            raise ValueError("Yol taslağında tek ve kesintisiz bir çizgi olmalı")
        return placed(wire_of(ch[0][1]), sk["frame"])
    refs = p.get("refs") or []
    if not refs:
        raise ValueError("Yol seçilmemiş")
    return cq.Wire.assembleEdges([cq.Edge(find_edge(st.bodies, r)[1]) for r in refs])


def make_sweep(st, fid, p):
    path, coil = path_wire(st, p), st.paths.get(p.get("path"))
    coil = coil if coil and "axis" in coil else None
    if p.get("round"):  # a rod or a pipe: its section needs no sketch
        e = path.Edges()[0]
        o, n, d = e.positionAt(0), e.tangentAt(0), positive(p, "d", 10, "Çap")
        if len(path.Edges()) > 1 and min((o - q).Length for x in path.Edges()[1:] for q in (x.positionAt(0), x.positionAt(1))) < TOL and not path.IsClosed():
            o, n = e.positionAt(1), e.tangentAt(1) * -1
        t = num(p, "wall")
        if t < 0 or 2 * t >= d:
            raise ValueError("Boru et kalınlığı yarıçaptan küçük olmalı")
        rings = [{"id": "o", "t": "circle", "c": [0, 0], "r": d / 2}] + ([{"id": "i", "t": "circle", "c": [0, 0], "r": d / 2 - t}] if t else [])
        sk = {"frame": Frame(o.toTuple(), n.toTuple()), "curves": rings}
    else:
        sk = st.sketch(p["sketch"])
    fr, parts = sk["frame"], []

    def mode(b):
        if coil:
            b.SetMode(coil["axis"].toDir())
        else:
            b.SetMode(bool(p.get("frenet")))

    if p.get("op") == "surf":
        return surfaces.piped(st, fid, sk, path, mode)

    def pipe(w):
        b = BRepOffsetAPI_MakePipeShell(path.wrapped)
        mode(b)
        if p.get("round"):
            b.SetMaxSegments(400)  # a coiled wire needs far more than the usual 30
        b.SetTransitionMode(BRepBuilderAPI_RightCorner)
        b.Add(w.wrapped, False, False)
        b.Build()
        if not b.IsDone() or not b.MakeSolid():
            raise ValueError("Profil bu yol boyunca süpürülemedi; keskin dönüşleri yuvarlatın veya profili küçültün")
        extra = [(g, f"{fid}/s/{cid}") for e, cid in named_edges(w, sk["curves"], fr) for g in b.Generated(e)]
        extra += [(b.FirstShape(), f"{fid}/start"), (b.LastShape(), f"{fid}/end")]
        return carry(b, [], solid(b.Shape()), fid, extra)

    for outer, inner in loops(sk):
        body, holes = pipe(placed(outer, fr)), [pipe(placed(w, fr)) for w in inner]
        parts.append(boolean("cut", body, holes, fid) if holes else body)
    st.apply(fid, joined(parts, fid), p.get("op", "add"), p.get("target"))


def make_loft(st, fid, p):
    if p.get("op") == "surf" or p.get("guides"):
        return surfaces.loft(st, fid, p, p.get("op", "add"))
    ids = p.get("sketches") or []
    if len(ids) < 2:
        raise ValueError("Loft için en az iki taslak gerekir")
    b, first = BRepOffsetAPI_ThruSections(True, bool(p.get("ruled")), 1e-6), None
    for sid in ids:
        sk = st.sketch(sid)
        L = loops(sk)
        if len(L) != 1 or L[0][1]:
            raise ValueError("Loft taslaklarının her birinde tek bir kapalı kontur olmalı")
        w = placed(L[0][0], sk["frame"])
        first = first or (w, sk)
        b.AddWire(w.wrapped)
    b.CheckCompatibility(True)
    b.Build()
    if not b.IsDone():
        raise ValueError("Bu kesitler arasında geçiş oluşturulamadı")
    extra = []
    for e, cid in named_edges(first[0], first[1]["curves"], first[1]["frame"]):
        g = b.GeneratedFace(e)
        if g is not None and not g.IsNull():
            extra.append((g, f"{fid}/s/{cid}"))
    extra += [(b.FirstShape(), f"{fid}/start"), (b.LastShape(), f"{fid}/end")]
    st.apply(fid, carry(b, [], solid(b.Shape()), fid, extra), p.get("op", "add"), p.get("target"))


# ---------- changes to a body ----------

def picked(st, refs):
    """Edges chosen one by one or as all edges of a face, by body: {body id: [edge]}. What is gone is reported."""
    out, lost = {}, 0
    for r in refs or []:
        try:
            if r.get("e"):
                bid, e = find_edge(st.bodies, r)
                new = [e]
            else:
                bid, f = find_face(st.bodies, r)
                new = [e for e, *_ in st.bodies[bid].edges() if any(e.IsSame(q) for q in edges_of_face(f))]
        except Lost:
            lost += 1
            continue
        L = out.setdefault(bid, [])
        L += [e for e in new if not any(e.IsSame(q) for q in L)]
    if not out:
        raise ValueError("Seçilen kenarlar artık modelde yok; yeniden seçin" if lost else "Kenar seçilmemiş")
    return out, lost


def _blend(b, body, edges, fid):
    names = {}
    for e, a, c, i, n in body.edges():
        names[(a[0], c[0], i)] = e
    b.Build()
    if not b.IsDone():
        raise RuntimeError("blend")
    extra = [(g, f"{fid}/b/{k[0]}|{k[1]}|{k[2]}") for k, e in names.items() for g in b.Generated(e)]
    shape = solid(b.Shape())
    if not cq.Shape.cast(shape).isValid():
        raise RuntimeError("blend")
    return carry(b, [body], shape, fid, extra)


def filleted(body, edges, r, fid, r2=None, turn=False):
    """r2: the radius at the other end of each edge, which it reaches evenly."""
    if r <= 0 or (r2 is not None and r2 <= 0):
        raise ValueError("Yarıçap sıfırdan büyük olmalı")
    b = BRepFilletAPI_MakeFillet(body.shape)
    for e in edges:
        if r2 is None:
            b.Add(r, e)
        else:
            b.Add(*((r2, r) if turn else (r, r2)), e)
    return _blend(b, body, edges, fid)


def chamfered(body, edges, d, d2, fid):
    if d <= 0:
        raise ValueError("Pah mesafesi sıfırdan büyük olmalı")
    b = BRepFilletAPI_MakeChamfer(body.shape)
    for e in edges:
        if d2:
            f = next(TopoDS.Face_s(f) for f, n in body.faces() if any(q.IsSame(e) for q in edges_of_face(f)))
            b.Add(d, d2, e, f)
        else:
            b.Add(d, e)
    return _blend(b, body, edges, fid)


def shelled(body, faces, t, outward, fid):
    """Returns the hollow body and, when the walls are not exactly t, a text that says so."""
    if t <= 0:
        raise ValueError("Et kalınlığı sıfırdan büyük olmalı")
    # a wall exactly as thick as a fillet leaves a rounding of radius zero, which the kernel does not make
    for wall, note in ((t, None), (t - THIN, f"Et kalınlığı bir kavisin yarıçapına eşit olduğu için {THIN:g} mm ince alındı")):
        for way in (thick, hollowed):
            for join, tol in ((GeomAbs_Arc, TOL * 10), (GeomAbs_Intersection, TOL / 10)):
                try:
                    out = way(body, faces, wall if outward else -wall, join, tol, fid)
                except Exception:  # every error of the kernel is a class of its own
                    continue
                if out and sound(out.shape, body.shape):
                    return out, note
    raise ValueError("Bu et kalınlığıyla kabuk yapılamadı. Kabuğu, dar kavis ve pahlardan önceye taşıyın veya kalınlığı değiştirin.")


def sound(shape, old):
    """The kernel sometimes hands back the solid it was given, or a broken one, without saying so."""
    s, was = cq.Shape.cast(shape), cq.Shape.cast(old).Volume()
    return s.isValid() and s.Volume() > 0 and abs(s.Volume() - was) > 1e-6 * was


def thick(body, faces, d, join, tol, fid):
    b = BRepOffsetAPI_MakeThickSolid()
    b.MakeThickSolidByJoin(body.shape, listed(faces), d, tol, BRepOffset_Skin, True, False, join)
    b.Build()
    if not b.IsDone():
        return None
    inner = [(g, f"{fid}/i/{n[0]}") for f, n in body.faces() for g in b.Generated(f)]
    return carry(b, [body], solid(b.Shape()), fid, inner)


def hollowed(body, faces, d, join, tol, fid):
    """The same out of parts: the whole body offset, opened by a prism from each open flat face."""
    b = BRepOffsetAPI_MakeOffsetShape()
    b.PerformByJoin(body.shape, d, tol, BRepOffset_Skin, True, False, join)
    shells = cq.Shape.cast(b.Shape()).Shells()
    if len(shells) != 1:
        return None
    core = solid(BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(shells[0].wrapped)).Solid())
    names = [(g, f"{fid}/i/{n[0]}") for f, n in body.faces() for g in b.Generated(f)]
    core, opened = carry(b, [], core, fid, names), []
    for f in faces:
        n = face_frame(f).n
        if BRepAdaptor_Surface(f).GetType() != GeomAbs_Plane:
            return None
        base = list(b.Generated(f)) if d < 0 else [f]
        if not base:
            return None
        for i, g in enumerate(base):
            v = n * abs(d)
            opened.append(Body(BRepPrimAPI_MakePrism(g, gp_Vec(*v.toTuple())).Shape(), fid=fid, tag=f"o{i}/"))
    return boolean("cut", body, [core, *opened], fid) if d < 0 else boolean("cut", core, [body, *opened], fid)


def missing(st, fid, lost):
    if lost:
        st.errors.append({"id": fid, "message": f"Seçilen {lost} kenar artık modelde yok, atlandı", "warn": True})


def make_fillet(st, fid, p):
    sets, lost = picked(st, p.get("refs"))
    for bid, edges in sets.items():
        st.bodies[bid] = filleted(st.bodies[bid], edges, num(p, "r", 2), fid, num(p, "r2", 2) if p.get("kind") == "var" else None, bool(p.get("turn")))
    st.gone[fid] = next(iter(sets))
    missing(st, fid, lost)


def make_chamfer(st, fid, p):
    sets, lost = picked(st, p.get("refs"))
    d, d2 = num(p, "d", 2), 0
    if p.get("kind") == "angle":
        d2 = d * math.tan(math.radians(num(p, "angle", 45)))
    elif p.get("kind") == "two":
        d2 = positive(p, "d2", 2, "İkinci mesafe")
    for bid, edges in sets.items():
        st.bodies[bid] = chamfered(st.bodies[bid], edges, d, d2, fid)
    st.gone[fid] = next(iter(sets))
    missing(st, fid, lost)


def faces_by_body(st, refs):
    out = {}
    for r in refs or []:
        bid, f = find_face(st.bodies, r)
        out.setdefault(bid, []).append(f)
    if not out:
        raise ValueError("Yüz seçilmemiş")
    return out


def make_shell(st, fid, p):
    for bid, faces in faces_by_body(st, p.get("refs")).items():
        st.bodies[bid], note = shelled(st.bodies[bid], faces, num(p, "t", 2), bool(p.get("out")), fid)
        if note:
            st.errors.append({"id": fid, "message": note, "warn": True})
        st.gone[fid] = bid


def make_moveface(st, fid, p):
    shaping.make_moveface(st, fid, faces_by_body(st, p.get("refs")), num(p, "d", 5) * (-1 if p.get("flip") else 1))


def make_delface(st, fid, p):
    shaping.make_delface(st, fid, faces_by_body(st, p.get("refs")))


def make_rib(st, fid, p):
    sk = st.sketch(p["sketch"])
    ch = chains(sk["curves"])
    if len(ch) != 1 or ch[0][0]:
        raise ValueError("Nervür için ucu açık, kesintisiz tek bir çizgi çizin")
    if not st.bodies:
        raise ValueError("Nervürün oturacağı bir gövde yok")
    shaping.make_rib(st, fid, p, placed(wire_of(ch[0][1]), sk["frame"]), sk["frame"], positive(p, "t", 5, "Kalınlık"))


def make_helix(st, fid, p):
    fr = st.frame(p.get("base"))
    n = positive(p, "turns", 5, "Tur sayısı")
    if p.get("kind") == "flat":
        return refgeo.keep(st, fid, shaping.spiral(fr, num(p, "u"), num(p, "v"), num(p, "r", 10), num(p, "pitch", 5), n, bool(p.get("left"))))
    w = shaping.helix(fr, num(p, "u"), num(p, "v"), num(p, "r", 10), num(p, "pitch", 5), n, bool(p.get("left")), num(p, "cone"))
    c = w.Edges()
    st.paths[fid] = {"wire": w, "axis": fr.n, "pts": [[round(k, 4) for k in e.positionAt(i / m).toTuple()] for e in c for m in [max(24, int(48 * n / len(c)))] for i in range(m + 1)]}


def make_path3d(st, fid, p):
    """A line through points in space, with rounded corners or as one smooth curve."""
    P = [vec([num({"v": c}, "v") for c in q]) for q in p.get("pts") or []]
    P = [q for i, q in enumerate(P) if not i or (q - P[i - 1]).Length > 1e-6]
    shut = bool(p.get("closed")) and len(P) > 2
    if shut and (P[0] - P[-1]).Length < 1e-6:
        P.pop()
    if len(P) < 2:
        raise ValueError("3B çizgi için en az iki ayrı nokta gerekli")
    if p.get("kind") == "spline" and len(P) > 2:
        E = [cq.Edge.makeSpline(P, periodic=shut)]
    else:
        r, n, E = num(p, "r"), len(P), []
        cut = {}
        for i in range(n) if shut else range(1, n - 1):
            a, b = P[i - 1] - P[i], P[(i + 1) % n] - P[i]
            half = a.getAngle(b) / 2
            if r <= 0 or half > math.pi / 2 - 1e-6:
                continue
            t = r / math.tan(half) if half > 1e-6 else math.inf
            u, v = a.normalized(), b.normalized()
            cut[i] = (t, P[i] + u * t, P[i] + (u + v).normalized() * (r / math.sin(half) - r) if math.isfinite(t) else P[i], P[i] + v * t)
        for i in range(n if shut else n - 1):
            j = (i + 1) % n
            if cut.get(i, (0,))[0] + cut.get(j, (0,))[0] > (P[j] - P[i]).Length + 1e-7:
                raise ValueError("Köşe yarıçapı bir parçadan uzun; yarıçapı küçültün")
        for i in range(n if shut else n - 1):
            j = (i + 1) % n
            a, b = cut[i][3] if i in cut else P[i], cut[j][1] if j in cut else P[j]
            if (b - a).Length > 1e-6:
                E.append(cq.Edge.makeLine(a, b))
            if j in cut:
                E.append(cq.Edge.makeThreePointArc(*cut[j][1:]))
    st.paths[fid] = {"wire": cq.Wire.assembleEdges(E), "pts": [[round(k, 4) for k in e.positionAt(i / m, mode="parameter").toTuple()] for e in E for m in [1 if e.geomType() == "LINE" else 24 * max(1, len(P) // 2)] for i in range(m + 1)]}


def make_split(st, fid, p):
    shaping.make_split(st, fid, p)


def make_scale(st, fid, p):
    shaping.make_scale(st, fid, p, num(p, "k", 2))


def make_draft(st, fid, p):
    fr, a = st.frame(p.get("neutral")), num(p, "angle", 3)
    if not 0 < abs(a) < 89:
        raise ValueError("Eğim açısı 0 ile 89 derece arasında olmalı")
    for bid, faces in faces_by_body(st, p.get("refs")).items():
        st.bodies[bid] = drafted(st.bodies[bid], faces, fr, fr.n, -a if p.get("flip") else a, fid)
        st.gone[fid] = bid


def places(st, p):
    """Where holes and studs stand: the points of a sketch, or one place of a face. (frame looking out of the material, [(name, (u, v))])"""
    if p.get("sketch"):
        sk = st.sketch(p["sketch"])
        fr, at = sk["frame"], [(q["id"], q["p"]) for q in sk["points"]]
        at += [(c["id"], c["c"]) for c in sk["curves"] if c["t"] == "circle"]
        if not at:
            raise ValueError("Delik için taslağa nokta (POINT) koyun")
    else:
        fr, at = st.frame(p.get("face")), [("0", (num(p, "u"), num(p, "v")))]
    if p.get("flip"):
        fr = Frame(fr.o.toTuple(), (fr.n * -1).toTuple(), fr.x)
        at = [(i, (q[0], -q[1])) for i, q in at]
    return fr, at


def turned(o, fr, P, names, pid, fid):
    """A body turned about the normal at o. P: half of its section, (radius, height) downwards from the axis back to the axis; names: of its sides."""
    w = cq.Wire.makePolygon([o + fr.x * a + fr.n * z for a, z in P], close=True)
    f = cq.Face.makeFromWires(w)
    mids = [((o + fr.x * ((a[0] + b[0]) / 2) + fr.n * ((a[1] + b[1]) / 2)).toTuple(), n) for n, a, b in zip(names, P, P[1:])]
    edges = []
    for e in f.Edges():
        dist, n = min((math.dist(middle(e.wrapped), m), n) for m, n in mids)
        if dist < 1e-6:
            edges.append((e.wrapped, f"{pid}.{n}"))
    return revolved([(f.wrapped, edges)], gp_Ax1(o.toPnt(), fr.n.toDir()), 360, fid)


def make_hole(st, fid, p):
    """Holes at the points of a sketch, or at one place of a face; they go into the material."""
    fr, at = places(st, p)
    d, kind = positive(p, "d", 10, "Çap"), p.get("kind", "simple")
    lo = st.extent(fr)[0] - 1
    through = num(p, "depth") <= 0
    depth = -lo if through else num(p, "depth")
    r, up = d / 2, 0.0
    # half of the section of the hole, going down on the right of its axis: (radius, depth, name of the face that ends there)
    P = [(0, up)]
    if kind == "cbore":
        R, h = num(p, "cd", 18) / 2, num(p, "ch", 11)
        if R <= r or h <= 0 or h >= depth:
            raise ValueError("Havşa çapı delikten büyük, derinliği delikten az olmalı")
        P += [(R, up), (R, -h), (r, -h)]
    elif kind == "csink":
        R = num(p, "cd", 20) / 2
        h = (R - r) / math.tan(math.radians(num(p, "ca", 90) / 2))
        if R <= r or h >= depth:
            raise ValueError("Havşa çapı delikten büyük olmalı ve havşa deliğin içinde bitmeli")
        P += [(R, up), (r, -h)]
    else:
        P += [(r, up)]
    P += [(r, -depth)]
    tip = 0 if through else num(p, "tip", 118)
    P += [(0, -depth - (r / math.tan(math.radians(tip / 2)) if 0 < tip < 180 else 0))]
    names = [str(i) for i in range(len(P) - 1)]
    st.apply(fid, [turned(fr.at(*q[:2]), fr, P, names, pid, fid) for pid, q in at], "cut", p.get("target"))


# ---------- repeating ----------

def repeat(st, fid, p, moves):
    """Repeats features (what they added or cut) or, without features, whole bodies."""
    seeds = [x for x in p.get("feats") or [] if x]
    if seeds:
        for x in seeds:
            if x not in st.tools:
                raise ValueError("Yalnızca ekleyen veya kesen özellikler çoğaltılabilir; fillet ve kabuk için gövdeyi çoğaltın")
            tools, op, target = st.tools[x]
            copies = [transformed(t, m, f"{fid}/{i}") for i, m in enumerate(moves, 1) for t in tools]
            if not copies:
                continue
            home = st.owner(x) or st.real(target)
            if op == "form":
                forming.press(st, fid, copies, home)
                st.tools[fid] = (copies, op, home)
            elif op == "new" or op == "add":
                st.apply(fid, copies, "add", home if home in st.bodies else None)
            else:
                st.apply(fid, copies, op, home if home in st.bodies else None)
        if len(seeds) > 1:
            st.tools.pop(fid, None)
        return
    bid = st.real(p.get("target"))
    if bid not in st.bodies:
        raise ValueError("Çoğaltılacak özellik veya gövde seçilmemiş")
    src = st.bodies[bid]
    copies = [transformed(src, m, f"{fid}/{i}") for i, m in enumerate(moves, 1)]
    if p.get("merge", 1):
        if copies:
            st.bodies[bid] = boolean("add", src, copies, fid)
        st.gone[fid] = bid
    else:
        for i, c in enumerate(copies, 1):
            st.bodies[f"{fid}.{i}"] = c


def count(p, k, d):
    n = int(num(p, k, d))
    if not 1 <= n <= 500:
        raise ValueError("Adet 1 ile 500 arasında olmalı")
    return n


def make_linear(st, fid, p):
    d1 = st.axis(p.get("dir"))[1] * (-1 if p.get("flip") else 1)
    n1, s1, n2 = count(p, "count", 3), num(p, "step", 20), count(p, "count2", 1)
    d2 = st.axis(p["dir2"])[1] * (-1 if p.get("flip2") else 1) * num(p, "step2", 20) if n2 > 1 and p.get("dir2") else None
    if n2 > 1 and d2 is None:
        raise ValueError("İkinci yön seçilmemiş")
    moves = [d1 * (s1 * i) + (d2 * j if d2 else vec((0, 0, 0))) for j in range(n2) for i in range(n1)][1:]
    repeat(st, fid, p, [translation(v) for v in moves])


def make_circular(st, fid, p):
    o, d = st.axis(p.get("axis"))
    n, a = count(p, "count", 6), num(p, "angle", 360)
    step = a / n if abs(abs(a) - 360) < 1e-9 else a / max(1, n - 1)
    repeat(st, fid, p, [rotation(gp_Ax1(o.toPnt(), d.toDir()), step * i) for i in range(1, n)])


def make_mirror(st, fid, p):
    repeat(st, fid, p, [mirroring(st.frame(p.get("about")))])


def make_curvepat(st, fid, p):
    repeat(st, fid, p, shaping.curve_moves(path_wire(st, p), count(p, "count", 5), 0 if p.get("even", 1) else num(p, "step", 20), originals(st, p)))


def make_pointpat(st, fid, p):
    repeat(st, fid, p, shaping.point_moves(st.sketch(p["sketch"]), originals(st, p)))


def make_tablepat(st, fid, p):
    """Copies at places written in a table, measured in a plane or coordinate system from its origin."""
    fr, P = st.frame(p.get("base")), p.get("pts") or []
    if not P:
        raise ValueError("Tabloda nokta yok")
    if len(P) > 1000:
        raise ValueError("Tabloda en çok 1000 nokta olabilir")
    at = fr.local(refgeo.point_at(st, p["from"]) if p.get("from") else shaping.centre(originals(st, p)))
    moves = []
    for q in P:
        d = [num({"v": c}, "v") - at[i] for i, c in enumerate(q[:2])] + [num({"v": q[2]}, "v") if len(q) > 2 else 0]
        if math.hypot(*d) > 1e-6:
            moves.append(translation(fr.x * d[0] + fr.y * d[1] + fr.n * d[2]))
    repeat(st, fid, p, moves)


def make_varpat(st, fid, p, make):
    """Copies that differ: every one is the feature built again (with make) with its own sizes."""
    rows, seeds = p.get("inst") or [], p.get("feats") or []
    if not seeds or not rows:
        raise ValueError("Çoğaltılacak özellik veya tablo satırı yok")
    if len(rows) > 200:
        raise ValueError("En çok 200 satır olabilir")
    base, all_ = st.copy(), {}
    for i, defs in enumerate(rows, 1):
        if isinstance(defs, dict):
            raise ValueError(f"{i}. satır: {defs.get('error')}")
        new, name = base.copy(), {d["id"]: f"{fid}/{i}/{d['id']}" for d in defs}
        try:
            for d in defs:
                q = {k: name.get(v, v) if isinstance(v, str) else [name.get(x, x) if isinstance(x, str) else x for x in v] if k in ("sketches", "guides") else v for k, v in d["params"].items()}
                make({"id": name[d["id"]], "type": d["type"], "params": q}, new)
        except Exception as e:
            raise ValueError(f"{i}. satır: {e if isinstance(e, ValueError) else 'bu ölçülerle geometri oluşturulamadı'}") from None
        for x in seeds:
            if name.get(x) not in new.tools:
                raise ValueError("Yalnızca ekleyen veya kesen özellikler değişken çoğaltılabilir")
            tools, op, target = new.tools[name[x]]
            home = st.owner(x) or st.real(target)
            all_.setdefault(("add" if op == "new" else op, home if home in st.bodies else None), []).extend(tools)
    for (op, home), tools in all_.items():
        st.apply(fid, tools, op, home)


def originals(st, p):
    tools = [t for x in p.get("feats") or [] if x in st.tools for t in st.tools[x][0]]
    if not tools and st.real(p.get("target")) in st.bodies:
        tools = [st.bodies[st.real(p["target"])]]
    if not tools:
        raise ValueError("Çoğaltılacak özellik veya gövde seçilmemiş")
    return tools


def make_plane(st, fid, p):
    base = st.frame(p.get("base"))
    kind = p.get("kind", "offset")
    if kind == "mid":
        o = st.frame(p.get("other"))
        if abs(base.n.dot(o.n)) < 1 - 1e-6:
            raise ValueError("Orta düzlem için iki paralel yüz seçin")
        st.frames[fid] = base.moved((o.o - base.o).dot(base.n) / 2)
    elif kind == "angle":
        o, d = st.axis(p.get("axis"))
        n = base.n.wrapped.Rotated(gp_Ax1(o.toPnt(), d.toDir()), math.radians(num(p, "angle", 45)))
        n = cq.Vector(n)
        st.frames[fid] = Frame((n * o.dot(n)).toTuple(), n.toTuple())
    else:
        st.frames[fid] = base.moved(num(p, "d", 20) * (-1 if p.get("flip") else 1))


MAKERS = {
    "sketch": make_sketch, "plane": make_plane, "extrude": make_extrude, "revolve": make_revolve, "sweep": make_sweep, "loft": make_loft,
    "fillet": make_fillet, "chamfer": make_chamfer, "shell": make_shell, "draft": make_draft, "hole": make_hole,
    "linear": make_linear, "circular": make_circular, "mirror": make_mirror,
    "moveface": make_moveface, "delface": make_delface, "rib": make_rib, "helix": make_helix, "path3d": make_path3d, "split": make_split, "scale": make_scale,
    "tablepat": make_tablepat, "point": refgeo.make_point, "csys": refgeo.make_csys, "com": refgeo.make_com, "bbox": refgeo.make_bbox, "materef": refgeo.make_materef,
    "projcurve": refgeo.make_projcurve, "compcurve": refgeo.make_compcurve, "refcurve": refgeo.make_refcurve, "boundary": surfaces.make_boundary, "intersect": parted.make_intersect, "stud": parted.make_stud, "advhole": parted.make_advhole,
    "curvepat": make_curvepat, "pointpat": make_pointpat,
    "patch": surfaces.make_patch, "offsurf": surfaces.make_offsurf, "knit": surfaces.make_knit, "trim": surfaces.make_trim, "thicken": surfaces.make_thicken,
    "smbase": sheet.make_base, "smflange": sheet.make_flange, "smflat": sheet.make_flat, "smhem": sheet.make_hem, "smbend": folding.make_sketch_bend, "smjog": folding.make_jog, "smcorner": folding.make_corner, "smconvert": folding.make_convert, "smform": forming.make_form, "smrelief": forming.make_relief, "smloft": forming.make_loftbend,
    "member": members.make_member, "endcap": members.make_endcap, "gusset": members.make_gusset,
    "ruled": surfaces.make_ruled, "midsurf": surfaces.make_midsurf, "replace": surfaces.make_replace, "mold": molds.make_mold, "core": molds.make_core, "subs": members.make_subs, "baseplate": members.make_baseplate, "dome": shapes.make_dome, "wrap": shapes.make_wrap, "thread": shapes.make_thread, "splitline": shapes.make_splitline, "flex": shapes.make_flex,
    "fillpat": shapes.make_fillpat, "delbody": shapes.make_delbody, "boss": shapes.make_boss, "lip": shapes.make_lip, "axis": shapes.make_axis,
    "splitface": lambda st, fid, p: prepare.make_splitface(st, fid, p, faces_by_body(st, p.get("refs") or [])),
    "component": assembly.make_component, "mate": assembly.make_mate,
}


def handles(t, p):
    """Files from before sketches keep their own way of saying what a feature works on."""
    if t in ("extrude", "revolve"):
        return "sketch" in p
    if t in ("fillet", "chamfer", "shell"):
        return "refs" in p
    if t == "hole":
        return "sketch" in p or "face" in p
    if t == "mirror":
        return "about" in p
    return True

