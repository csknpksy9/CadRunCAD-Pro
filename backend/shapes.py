"""More ways of shaping a part: domes, wrapped sketches, threads, split lines, bending the whole, bosses and lips."""
import math

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Section
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeSolid, BRepBuilderAPI_MakeWire, BRepBuilderAPI_Sewing, BRepBuilderAPI_Transform
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepFeat import BRepFeat_SplitShape
from OCP.BRepFill import BRepFill
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepLib import BRepLib
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakeFilling
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.BRepTools import BRepTools, BRepTools_WireExplorer
from OCP.Geom import Geom_BSplineSurface, Geom_CylindricalSurface, Geom_TrimmedCurve
from OCP.GeomAbs import GeomAbs_C0, GeomAbs_Cylinder, GeomAbs_Plane
from OCP.GeomAPI import GeomAPI
from OCP.GeomConvert import GeomConvert
from OCP.ShapeFix import ShapeFix_Face
from OCP.TColgp import TColgp_Array2OfPnt
from OCP.TColStd import TColStd_Array1OfInteger, TColStd_Array1OfReal
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FORWARD, TopAbs_REVERSED, TopAbs_WIRE
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS, TopoDS_Face
from OCP.gp import gp_Ax1, gp_Ax3, gp_Pln, gp_Pnt, gp_Pnt2d, gp_Vec

import drawing2d
import features
import shaping
import surfaces
from kernel import Body, Frame, Lost, boolean, carry, edges_of_face, face_frame, face_map, find_face, solid, translation

A = lambda v: np.array(v.toTuple() if isinstance(v, cq.Vector) else v, float)  # noqa: E731


def one_body(st, p, key="refs", what="Yüz"):
    """The faces that a feature works on: (body id, [faces])."""
    refs = p.get(key) or []
    refs = refs if isinstance(refs, list) else [refs]
    if not refs:
        raise ValueError(f"{what} seçilmemiş")
    found = [find_face(st.bodies, r) for r in refs]
    if len({b for b, _ in found}) > 1:
        raise ValueError("Yüzler aynı gövdede olmalı")
    return found[0][0], [f for _, f in found]


# ---------- dome ----------

def make_dome(st, fid, p):
    bid, faces = one_body(st, p)
    h, out = features.positive(p, "h", 5, "Yükseklik"), []
    for k, face in enumerate(faces):
        fr = face_frame(face)
        s = cq.Face(face)
        if s.innerWires():
            raise ValueError("Kubbe yapılacak yüzde delik olmamalı")
        n = fr.n * (-1 if p.get("flip") else 1)
        E = s.Edges()
        if len(E) == 1 and E[0].geomType() == "CIRCLE":
            c, r = E[0].arcCenter(), E[0].radius()
            x = fr.x
            if h <= r + 1e-9:
                R = (r * r + h * h) / (2 * h)
                m = c + n * (h - R)
                a = math.atan2(R - h, r)
                a = (a + math.pi / 2) / 2
                arc = cq.Edge.makeThreePointArc(c + x * r, m + x * (R * math.cos(a)) + n * (R * math.sin(a)), c + n * h)
            else:
                arc = cq.Edge.makeSpline([c + x * (r * math.cos(t)) + n * (h * math.sin(t)) for t in np.linspace(0, math.pi / 2, 13)], tangents=[n, x * -1])
            w = cq.Wire.assembleEdges([cq.Edge.makeLine(c, c + x * r), arc, cq.Edge.makeLine(c + n * h, c)])
            f = cq.Face.makeFromWires(w)
            edges = [(e.wrapped, "top") for e in f.Edges() if e.geomType() != "LINE"]
            out.append(features.revolved([(f.wrapped, edges)], gp_Ax1(c.toPnt(), n.toDir()), 360, f"{fid}/{k}" if k else fid))
            continue
        top = cq.Vector(*A(drawing_spot(s, fr))) + n * h
        fill = BRepOffsetAPI_MakeFilling(3, 15, 3)
        for e in E:
            fill.Add(e.wrapped, GeomAbs_C0, True)
        fill.Add(top.toPnt())
        fill.Build()
        if not fill.IsDone():
            raise ValueError("Bu yüze kubbe oluşturulamadı")
        sew = BRepBuilderAPI_Sewing(1e-3)
        cap = fill.Shape()
        # the cap takes the place of the face
        body, cap = st.bodies[bid], fill.Shape()
        sew, rest = BRepBuilderAPI_Sewing(1e-3), [(f, n) for f, n in body.faces() if not f.IsSame(face)]
        for f in [cap, *(f for f, _ in rest)]:
            sew.Add(f)
        sew.Perform()
        shells = cq.Shape.cast(sew.SewedShape()).Shells()
        made = solid(BRepBuilderAPI_MakeSolid(shells[0].wrapped).Solid()) if len(shells) == 1 else None
        if made is None or not cq.Shape.cast(made).isValid():
            raise ValueError("Bu yüze kubbe oluşturulamadı")
        m, got = face_map(made), {}
        for f, names in [(cap, (f"{fid}/{k}/top" if k else f"{fid}/top",)), *rest]:
            i = m.FindIndex(sew.Modified(f) if sew.IsModified(f) else f)
            if i:
                got[i] = names
        st.bodies[bid] = Body(made, got, fid)
        st.gone[fid] = bid
    if out:
        st.apply(fid, out, "cut" if p.get("flip") else "add", bid)


def drawing_spot(face, fr):
    flat = cq.Shape.cast(BRepBuilderAPI_Transform(face.wrapped, fr.trsf().Inverted(), True).Shape())
    q = shaping.spot(flat)
    return fr.at(q.x, q.y)


# ---------- a sketch laid around a cylinder ----------

class Around:
    """The way a sketch goes onto a cylinder: a point (x, y) of the sketch lies at angle u and height v."""

    def __init__(self, sk, face):
        s = BRepAdaptor_Surface(face)
        if s.GetType() != GeomAbs_Cylinder:
            raise ValueError("Sarma için silindirik bir yüz seçin")
        self.cyl, fr = s.Cylinder(), sk["frame"]
        ax = self.cyl.Axis()
        self.r, self.o, self.d = self.cyl.Radius(), cq.Vector(ax.Location()), cq.Vector(ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z())
        if abs(self.d.dot(fr.n)) > 1e-4:
            raise ValueError("Taslak düzlemi silindirin eksenine paralel olmalı")
        away = (fr.o - self.o)
        out = away - self.d * away.dot(self.d)
        side = 1 if out.dot(fr.n) >= -1e-9 else -1
        n = fr.n * side  # from the axis towards the sketch
        t = self.d.cross(n)
        pos = self.cyl.Position()
        X, Y = (cq.Vector(q.X(), q.Y(), q.Z()) for q in (pos.XDirection(), pos.YDirection()))
        self.turn = 1 if X.cross(Y).dot(self.d) > 0 else -1
        self.u0 = math.atan2(n.dot(Y), n.dot(X))
        # u = u0 + turn * (s . t) / r, v = s . d, with s the place on the plane seen from the axis
        self.M = np.array([[self.turn * fr.x.dot(t) / self.r, self.turn * fr.y.dot(t) / self.r], [fr.x.dot(self.d), fr.y.dot(self.d)]])
        self.c = np.array([self.u0 + self.turn * away.dot(t) / self.r, away.dot(self.d)])

    def edge(self, curve, r):
        g = curve.Copy()
        for i in range(1, g.NbPoles() + 1):
            z = g.Pole(i)
            u, v = self.M @ [z.X(), z.Y()] + self.c
            g.SetPole(i, gp_Pnt2d(float(u), float(v)))
        pos = self.cyl.Position()
        surf = Geom_CylindricalSurface(gp_Ax3(pos.Location(), pos.Direction(), pos.XDirection()) if pos.Direct() else pos, r)
        e = BRepBuilderAPI_MakeEdge(g, surf).Edge()
        BRepLib.BuildCurve3d_s(e)
        return e, surf


def laid(wire, names, way, r0, r1, fid):
    """The solid between two cylinders inside a closed line that is laid around them; names: a name for each edge."""
    L = []
    for e, cid in zip(wire.Edges(), names):
        g = Geom_TrimmedCurve(BRep_Tool.Curve_s(e.wrapped, 0.0, 0.0), *e._bounds())
        q = GeomAPI.To2d_s(GeomConvert.CurveToBSplineCurve_s(g), gp_Pln())
        L.append((way.edge(q, r0), way.edge(q, r1), cid))
    sew, extra = BRepBuilderAPI_Sewing(1e-4), []
    for k, tag in ((0, "start"), (1, "end")):
        b = BRepBuilderAPI_MakeWire()
        for q in L:
            b.Add(q[k][0])
        if not b.IsDone():
            raise ValueError("Taslağın bir şekli silindire sarılamadı")
        extra.append((capped(L[0][k][1], b.Wire()), f"{fid}/{tag}"))
    extra += [(BRepFill.Face_s(a[0], b[0]), f"{fid}/s/{cid}") for a, b, cid in L]
    for f, _ in extra:
        sew.Add(f)
    sew.Perform()
    shells = cq.Shape.cast(sew.SewedShape()).Shells()
    if len(shells) != 1:
        raise ValueError("Taslak silindire sarılamadı; şekil silindirin çevresinden uzun olabilir")
    made = solid(BRepBuilderAPI_MakeSolid(shells[0].wrapped).Solid())
    return carry(sew, [], made, fid, [(sew.Modified(f) if sew.IsModified(f) else f, n) for f, n in extra])


def wrapped(sk, face, r0, r1, fid):
    """Solids between two cylinders, bounded by the closed outlines of a sketch laid around them."""
    way, out = Around(sk, face), []
    for closed, ch in features.chains(sk["curves"]):
        if not closed:
            raise ValueError("Sarılacak taslakta açık çizgi var; bütün çizgiler kapalı şekil oluşturmalı")
    def one(w):  # what lies inside one closed line
        return laid(w, [cid for _, cid in features.named_edges(w, sk["curves"], Frame((0, 0, 0), (0, 0, 1), (1, 0, 0)))], way, r0, r1, fid)

    for outer, inner in features.loops(sk):
        body, holes = one(outer), [one(w) for w in inner]
        out.append(boolean("cut", body, holes, fid) if holes else body)
    return out


def capped(surf, wire):
    """The part of a surface inside a closed line."""
    for w in (wire, TopoDS.Wire_s(wire.Reversed())):
        for repair in (True, False):
            f = BRepBuilderAPI_MakeFace(surf, w, True).Face()
            if repair:
                fix = ShapeFix_Face(f)
                fix.Perform()
                f = fix.Face()
            if 0 < cq.Face(f).Area() < 1e9 and BRepCheck_Analyzer(f).IsValid():
                return f
    raise ValueError("Taslağın bir şekli silindire sarılamadı")


def make_wrap(st, fid, p):
    bid, (face, *_) = one_body(st, {"refs": [p["face"]] if p.get("face") else []})
    sk, d, kind = st.sketch(p["sketch"]), features.positive(p, "d", 1, "Derinlik"), p.get("kind", "add")
    if BRepAdaptor_Surface(face).GetType() == GeomAbs_Plane:  # straight up or down from a flat face
        fr = face_frame(face)
        if abs(fr.n.dot(sk["frame"].n)) < 1 - 1e-6:
            raise ValueError("Taslak bu düz yüze paralel olmalı")
        start = (fr.o - sk["frame"].o).dot(sk["frame"].n)
        v = fr.n * (d if kind == "add" else -d)
        tools = features.prism(features.regions(sk, start), v, fid)
        return st.apply(fid, tools, kind, bid)
    r = BRepAdaptor_Surface(face).Cylinder().Radius()
    inner = face_inwards(face)  # the wall of a hole: material lies outside
    grow = 1 if (kind == "add") != inner else -1
    if grow < 0 and d >= r:
        raise ValueError("Derinlik silindirin yarıçapından küçük olmalı")
    bit = min(0.05, d / 4)
    # a little into the material (or out of it), so that the solids overlap
    r0, r1 = r - grow * bit, r + grow * d
    return st.apply(fid, wrapped(sk, face, r0, r1, fid), kind, bid)


def face_inwards(face):
    """Whether a round face is the wall of a hole."""
    s = BRepAdaptor_Surface(face)
    u, v = (s.FirstUParameter() + s.LastUParameter()) / 2, (s.FirstVParameter() + s.LastVParameter()) / 2
    q, a, b = gp_Pnt(), gp_Vec(), gp_Vec()
    s.D1(u, v, q, a, b)
    n = a.Crossed(b)
    if face.Orientation() == TopAbs_REVERSED:
        n.Reverse()
    ax = s.Cylinder().Axis()
    w = gp_Vec(ax.Location(), q)
    d = gp_Vec(ax.Direction())
    w.Subtract(d.Multiplied(w.Dot(d)))
    return n.Dot(w) < 0


# ---------- threads ----------

# ISO 261 coarse pitches by diameter
COARSE = {1: 0.25, 1.2: 0.25, 1.6: 0.35, 2: 0.4, 2.5: 0.45, 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 18: 2.5, 20: 2.5, 22: 2.5, 24: 3, 27: 3, 30: 3.5, 33: 3.5, 36: 4, 39: 4, 42: 4.5, 48: 5, 56: 5.5, 64: 6}


def coarse(d):
    return COARSE[min(COARSE, key=lambda k: abs(k - d))]


def groove(o, d, x, r, pitch, turns, left, prof):
    """The space that a thread cutter takes: prof = [(radius, height)] of its section, moved along a helix. One face for each side and turn."""
    y, sew = d.cross(x), BRepBuilderAPI_Sewing(1e-4)
    if left:
        y = y * -1
    n = max(1, math.ceil(turns * 2))
    step, faces = 2 * math.pi * turns / n, []

    def line(k, i):  # the helix of one corner, as a fine spline of half a turn
        R, h = prof[k]
        A0 = step * i
        T = np.linspace(A0, A0 + step, 13)
        P = [o + x * (R * math.cos(t)) + y * (R * math.sin(t)) + d * (h + pitch * t / (2 * math.pi)) for t in T]
        tan = [(x * (-R * math.sin(t)) + y * (R * math.cos(t)) + d * (pitch / (2 * math.pi))) for t in (T[0], T[-1])]
        return cq.Edge.makeSpline(P, tangents=tan)

    lines = [[line(k, i) for i in range(n)] for k in range(len(prof))]
    for k in range(len(prof)):
        for i in range(n):
            f = BRepFill.Face_s(lines[k][i].wrapped, lines[(k + 1) % len(prof)][i].wrapped)
            faces.append((f, f"s{k}"))
    for i, e in ((0, 0), (n - 1, 1)):
        P = [lines[k][i].positionAt(e) for k in range(len(prof))]
        w = cq.Wire.makePolygon(P, close=True)
        faces.append((cq.Face.makeFromWires(w).wrapped, f"e{e}"))
    for f, _ in faces:
        sew.Add(f)
    sew.Perform()
    shells = cq.Shape.cast(sew.SewedShape()).Shells()
    if len(shells) != 1:
        raise ValueError("Diş oluşturulamadı")
    return sew, solid(BRepBuilderAPI_MakeSolid(shells[0].wrapped).Solid()), faces


def make_thread(st, fid, p):
    bid, (face, *_) = one_body(st, {"refs": [p["face"]] if p.get("face") else []})
    s = BRepAdaptor_Surface(face)
    if s.GetType() != GeomAbs_Cylinder:
        raise ValueError("Diş için silindirik bir yüz seçin")
    c, inner = s.Cylinder(), face_inwards(face)
    r, ax = c.Radius(), c.Axis()
    d = cq.Vector(ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z())
    ends = [float((cq.Vector(s.Value(s.FirstUParameter(), v)) - cq.Vector(ax.Location())).dot(d)) for v in (s.FirstVParameter(), s.LastVParameter())]
    lo, hi = min(ends), max(ends)
    pitch = features.num(p, "pitch") or coarse(2 * r if not inner else 2 * r * 1.15)
    H = 0.5412658774 * pitch
    if pitch <= 0 or (not inner and H >= r * 0.9):
        raise ValueError("Hatve bu çap için çok büyük")
    o = cq.Vector(ax.Location())
    if p.get("flip"):
        d, lo, hi = d * -1, -hi, -lo
    L = features.num(p, "len")
    whole = L <= 0 or L >= hi - lo - 1e-6
    x = cq.Vector(c.Position().XDirection().X(), c.Position().XDirection().Y(), c.Position().XDirection().Z())
    body = st.bodies[bid]
    probe = r + H / 2 if inner else r + 0.02 * r

    def closed(h):  # material beyond the end: the thread has to stop before it
        q = cq.Vertex.makeVertex(*(o + d * h + x * probe).toTuple())
        g = BRepExtrema_DistShapeShape(q.wrapped, body.shape)
        return g.IsDone() and g.InnerSolution()

    a = lo + 0.6 * pitch if closed(lo - 0.3 * pitch) else lo - 0.9 * pitch
    b = lo + L - 0.5 * pitch if not whole else hi - 0.6 * pitch if closed(hi + 0.3 * pitch) else hi + 0.9 * pitch
    turns = (b - a) / pitch
    if turns < 0.5:
        raise ValueError("Yüz bu hatve için çok kısa")
    if turns > 80:
        raise ValueError("Gerçek diş en çok 80 tur olabilir; hatveyi büyütün veya diş boyunu kısaltın")
    tan = math.tan(math.radians(30))
    if inner:
        e = 0.1 * pitch
        prof = [(r - e, -(0.375 * pitch + e * tan)), (r + H, -pitch / 16), (r + H, pitch / 16), (r - e, 0.375 * pitch + e * tan)]
    else:
        e = 0.08 * pitch
        prof = [(r + e, -(0.4375 * pitch + e * tan)), (r - H, -pitch / 8), (r - H, pitch / 8), (r + e, 0.4375 * pitch + e * tan)]
    sew, made, faces = groove(o + d * a, d, x, r, pitch, turns, bool(p.get("left")), prof)
    tool = carry(sew, [], made, fid, [(sew.Modified(f) if sew.IsModified(f) else f, f"{fid}/{n}") for f, n in faces])
    st.apply(fid, tool, "cut", bid)
    if not cq.Shape.cast(st.bodies[bid].shape).isValid():
        raise ValueError("Diş bu yüzde sağlam bir katı vermedi; boyunu veya hatvesini değiştirin")


# ---------- lines that divide faces ----------

def make_splitline(st, fid, p):
    """Divides faces along a sketch pressed onto them, or along a plane."""
    if p.get("refs"):
        bid, faces = one_body(st, p)
    else:
        bid = st.real(p.get("target"))
        if bid not in st.bodies:
            raise ValueError("Bölünecek yüz seçilmemiş")
        faces = [f for f, _ in st.bodies[bid].faces()]
    body = st.bodies[bid]
    if p.get("sketch"):
        sk = st.sketch(p["sketch"])
        fr = sk["frame"]
        lo, hi = st.extent(fr)
        tools = [BRepPrimAPI_MakePrism(w.wrapped, gp_Vec(*(fr.n * (hi - lo + 2)).toTuple())).Shape() for w, _ in surfaces.outlines(sk, fr.moved(lo - 1))]
    elif p.get("tool"):
        fr = st.frame(p["tool"])
        tools = [BRepBuilderAPI_MakeFace(fr.pln(), -1e4, 1e4, -1e4, 1e4).Face()]
    else:
        raise ValueError("Taslak veya düzlem seçilmemiş")
    new = divided(body, faces, tools, fid)
    if new is body:
        raise ValueError("Çizgi seçilen yüzlerden geçmiyor")
    st.bodies[bid] = new
    st.gone[fid] = bid


def divided(body, faces, tools, fid):
    """The body with faces divided where the tools (sheets) meet them; the body itself when none does."""
    for t in tools:
        sec = BRepAlgoAPI_Section(body.shape, t, False)
        sec.ComputePCurveOn1(True)
        sec.Approximation(True)
        sec.Build()
        cut, n = BRepFeat_SplitShape(body.shape), 0
        for e in cq.Shape.cast(sec.Shape()).Edges():
            on = TopoDS_Face()
            f = next((f for f in faces if f.IsSame(on)), None) if sec.HasAncestorFaceOn1(e.wrapped, on) else None
            f = f if f is not None and not on_rim(e.wrapped, f) else None
            if f is not None:
                cut.Add(e.wrapped, f)
                n += 1
        if not n:
            continue
        cut.Build()
        if not cut.IsDone() or not cq.Shape.cast(cut.Shape()).isValid():
            raise ValueError("Yüz bölünemedi; çizgi yüzü bir kenardan öbürüne geçmeli veya kapalı olmalı")
        faces = [g for f in faces for g in (list(cut.Modified(f)) or [f])]
        faces = [TopoDS.Face_s(g) for g in faces]
        body = carry(cut, [body], cut.Shape(), fid)
    return body


def on_rim(e, face):
    m = cq.Edge(e)
    return any(all(cq.Vertex.makeVertex(*m.positionAt(k).toTuple()).distance(cq.Edge(q)) < 1e-6 for k in (0.1, 0.5, 0.9)) for q in edges_of_face(face))


# ---------- bending the whole body ----------

def basis(kn, deg, t):
    """Values of the B-spline basis at the places t: a matrix."""
    n = len(kn) - deg - 1
    N = np.zeros((len(t), len(kn) - 1))
    for i in range(len(kn) - 1):
        N[:, i] = (kn[i] <= t) & (t < kn[i + 1])
    last = np.nonzero(np.diff(kn) > 0)[0][-1]
    N[t >= kn[-1], :] = 0
    N[t >= kn[-1], last] = 1
    for q in range(1, deg + 1):
        M = np.zeros((len(t), len(kn) - 1 - q))
        for i in range(len(kn) - 1 - q):
            a, b = kn[i + q] - kn[i], kn[i + q + 1] - kn[i + 1]
            M[:, i] = ((t - kn[i]) / a * N[:, i] if a > 0 else 0) + ((kn[i + q + 1] - t) / b * N[:, i + 1] if b > 0 else 0)
        N = M
    return N[:, :n]


def bent_surface(s, box, move, nu, nv):
    """The surface as it lies after the move, over the same parameters, so that the outlines on it stay what they were."""
    u0, u1, v0, v1 = box
    K, G, B = [], [], []
    for a, b, n in ((u0, u1, nu), (v0, v1, nv)):
        kn = np.concatenate([[a] * 3, np.linspace(a, b, n + 1), [b] * 3])
        g = np.array([kn[i + 1:i + 4].mean() for i in range(n + 3)]).clip(a, b)
        K.append(np.linspace(a, b, n + 1))
        G.append(g)
        B.append(basis(kn, 3, g))
    P = np.empty((len(G[0]), len(G[1]), 3))
    for i, u in enumerate(G[0]):
        for j, v in enumerate(G[1]):
            q = s.Value(float(u), float(v))
            P[i, j] = q.X(), q.Y(), q.Z()
    P = move(P.reshape(-1, 3)).reshape(P.shape)
    C = np.linalg.solve(B[0], P.reshape(len(G[0]), -1)).reshape(P.shape)
    C = np.linalg.solve(B[1], C.transpose(1, 0, 2).reshape(len(G[1]), -1)).reshape(len(G[1]), len(G[0]), 3).transpose(1, 0, 2)
    poles = TColgp_Array2OfPnt(1, C.shape[0], 1, C.shape[1])
    for i in range(C.shape[0]):
        for j in range(C.shape[1]):
            poles.SetValue(i + 1, j + 1, gp_Pnt(*map(float, C[i, j])))
    ks = []
    for k in K:
        a, m = TColStd_Array1OfReal(1, len(k)), TColStd_Array1OfInteger(1, len(k))
        for i, x in enumerate(k, 1):
            a.SetValue(i, float(x))
            m.SetValue(i, 4 if i in (1, len(k)) else 1)
        ks.append((a, m))
    return Geom_BSplineSurface(poles, ks[0][0], ks[1][0], ks[0][1], ks[1][1], 3, 3, False, False)


def bend_body(body, move, size, fid):
    """Every face of a body moved by a smooth map of space and sewn together again. size: how coarse it may be."""
    sew, made = BRepBuilderAPI_Sewing(size / 200), []
    for f, names in body.faces():
        s = BRepAdaptor_Surface(f)
        u0, u1, v0, v1 = BRepTools.UVBounds_s(f)
        m = max(u1 - u0, v1 - v0) * 1e-9
        at = lambda u, v: A(cq.Vector(s.Value(u, v)))  # noqa: E731
        um, vm = (u0 + u1) / 2, (v0 + v1) / 2
        lu = sum(np.linalg.norm(at(u0 + (u1 - u0) * (i + 1) / 8, vm) - at(u0 + (u1 - u0) * i / 8, vm)) for i in range(8))
        lv = sum(np.linalg.norm(at(um, v0 + (v1 - v0) * (i + 1) / 8) - at(um, v0 + (v1 - v0) * i / 8)) for i in range(8))
        turn = 1 if s.GetType() == GeomAbs_Plane else 12
        nu, nv = (int(min(40, max(4, turn, math.ceil(q / size)))) for q in (lu, lv))
        g = bent_surface(s, (u0 - m, u1 + m, v0 - m, v1 + m), move, nu, nv)
        b, first = None, True
        ex = TopExp_Explorer(f.Oriented(TopAbs_FORWARD), TopAbs_WIRE)
        outer = BRepTools.OuterWire_s(TopoDS.Face_s(f.Oriented(TopAbs_FORWARD)))
        wires = []
        while ex.More():
            wires.append(TopoDS.Wire_s(ex.Current()))
            ex.Next()
        wires.sort(key=lambda w: not w.IsSame(outer))
        base = TopoDS.Face_s(f.Oriented(TopAbs_FORWARD))
        for w in wires:
            mk, W = BRepBuilderAPI_MakeWire(), BRepTools_WireExplorer(w, base)
            L = []
            while W.More():
                e = W.Current()
                a, z = span(e, base)
                c = BRep_Tool.CurveOnSurface_s(e, base, 0.0, 0.0)
                q = BRepBuilderAPI_MakeEdge(c, g, a, z)
                if q.IsDone() and not BRep_Tool.Degenerated_s(e):
                    x = q.Edge()
                    BRepLib.BuildCurve3d_s(x, 1e-6)
                    L.append(TopoDS.Edge_s(x.Oriented(e.Orientation())))
                W.Next()
            for x in L:
                mk.Add(x)
            if not mk.IsDone():
                raise ValueError("Bu gövdenin bir yüzü esnetilemedi")
            if first:
                b, first = BRepBuilderAPI_MakeFace(g, mk.Wire(), True), False
            else:
                b.Add(mk.Wire())
        fix = ShapeFix_Face(b.Face())
        fix.FixOrientation()
        fix.Perform()
        x = fix.Face()
        sew.Add(x)
        made.append((x, names))
    sew.Perform()
    shells = cq.Shape.cast(sew.SewedShape()).Shells()
    if len(shells) != len(body.cq().Shells()):
        raise ValueError("Esnetilen yüzler birleşmedi; daha küçük bir değer deneyin")
    shape = solid(BRepBuilderAPI_MakeSolid(shells[0].wrapped).Solid()) if len(shells) == 1 else None
    if shape is None:
        raise ValueError("İçi boş kapalı gövdeler esnetilemiyor")
    m, got = face_map(shape), {}
    for x, names in made:
        i = m.FindIndex(sew.Modified(x) if sew.IsModified(x) else x)
        if i:
            got[i] = names
    out = Body(shape, got, fid)
    if not out.cq().isValid() or out.volume() <= 0:
        raise ValueError("Gövde bu kadar esnetilince kendini kesiyor; daha küçük bir değer deneyin")
    return out


def span(e, face):
    c = BRepAdaptor_Curve(e, face)
    return c.FirstParameter(), c.LastParameter()


def make_flex(st, fid, p):
    """Bend, twist, taper or stretch along an axis, between two heights over the start plane."""
    bid = st.real(p.get("target"))
    if bid not in st.bodies or not st.bodies[bid].cq().Solids():
        raise ValueError("Esnetilecek katı gövde seçilmemiş")
    body, fr, kind = st.bodies[bid], st.frame(p.get("base")), p.get("kind", "bend")
    V = np.array([fr.local(cq.Vector(*q)) for q in [v.toTuple() for v in body.cq().tessellate(0.5)[0]]])
    lo, hi = features.num(p, "a"), features.num(p, "b")
    if hi <= lo:
        lo, hi = float(V[:, 2].min()), float(V[:, 2].max())
    L, k = hi - lo, features.num(p, "v", 30 if kind in ("bend", "twist") else 10)
    if L < 1e-6 or not k:
        raise ValueError("Esnetme boyu ve değeri sıfır olamaz")
    O, X, Y, N = A(fr.o), A(fr.x), A(fr.y), A(fr.n)
    mid = (V.min(0) + V.max(0)) / 2
    if p.get("u") is not None or p.get("w") is not None:
        mid[:2] = features.num(p, "u"), features.num(p, "w")
    turn = math.radians(features.num(p, "turn"))
    Xt, Yt = X * math.cos(turn) + Y * math.sin(turn), -X * math.sin(turn) + Y * math.cos(turn)
    C = O + X * mid[0] + Y * mid[1]
    if kind == "bend":
        R = L / math.radians(k)
        side = (V[:, 0] - mid[0]) * math.cos(turn) + (V[:, 1] - mid[1]) * math.sin(turn)
        if (side.max() if R > 0 else -side.min()) >= abs(R) * 0.98:
            raise ValueError("Bu açıda gövdenin iç tarafı üst üste biniyor; açıyı küçültün")

    def move(P):
        q = P - C
        x, y, z = q @ Xt, q @ Yt, q @ N
        t = np.clip(z, lo, hi) - lo
        past = z - lo - t
        if kind == "bend":
            a = t / R
            nx = R - (R - x) * np.cos(a) + past * np.sin(a)
            nz = lo + (R - x) * np.sin(a) + past * np.cos(a)
            x, z = nx, nz
        elif kind == "twist":
            a = math.radians(k) * t / L
            x, y = x * np.cos(a) - y * np.sin(a), x * np.sin(a) + y * np.cos(a)
        elif kind == "taper":
            f = 1 + k * t / L
            x, y = x * f, y * f
        else:
            z = z + k * t / L
        return C + np.outer(x, Xt) + np.outer(y, Yt) + np.outer(z, N)

    if kind == "taper" and 1 + k <= 0.02:
        raise ValueError("Uçtaki ölçek sıfırdan büyük olmalı")
    inside = V[:, 2].min() < lo - 1e-6 or V[:, 2].max() > hi + 1e-6
    if inside:  # straight ends stay what they are: the body is divided at the ends of the bend first
        body = at_planes(body, [fr.moved(q) for q in (lo, hi)], fid)
    size = body.cq().BoundingBox().DiagonalLength / 25
    if kind in ("bend", "twist"):
        size = min(size, L / max(4, abs(k) / 12))
    st.bodies[bid] = bend_body(body, move, size, fid)
    st.gone[fid] = bid


def at_planes(body, frames, fid):
    return divided(body, [f for f, _ in body.faces()], [BRepBuilderAPI_MakeFace(fr.pln(), -1e4, 1e4, -1e4, 1e4).Face() for fr in frames], fid)


# ---------- filling an area with copies ----------

def make_fillpat(st, fid, p):
    if p.get("sketch"):
        sk = st.sketch(p["sketch"])
        fr, area = sk["frame"], [cq.Face(f) for f, _ in features.regions(sk)]
    else:
        _, (face, *_) = one_body(st, {"refs": [p["face"]] if p.get("face") else []})
        fr, area = face_frame(face), [cq.Face(face)]
        if p.get("solidface", 1):  # holes that are already there do not count
            area = [cq.Face.makeFromWires(cq.Face(face).outerWire())]
    step, edge, turn = features.positive(p, "step", 10, "Aralık"), features.num(p, "margin", 5), math.radians(features.num(p, "angle"))
    tools = features.originals(st, p)
    c = shaping.centre(tools)
    u0, v0, _ = fr.local(cq.Vector(*c) if not isinstance(c, cq.Vector) else c)
    B = [fr.local(cq.Vector(x, y, z)) for f in area for b in [f.BoundingBox()] for x in (b.xmin, b.xmax) for y in (b.ymin, b.ymax) for z in (b.zmin, b.zmax)]
    far = max(math.hypot(q[0] - u0, q[1] - v0) for q in B)
    kind, P = p.get("kind", "hex"), []
    n = int(far / step) + 2
    if n > 150:
        raise ValueError("Aralık bu alan için çok küçük")
    if kind == "ring":
        for i in range(1, n + 1):
            m = max(3, int(2 * math.pi * i))
            P += [(i * step * math.cos(2 * math.pi * j / m), i * step * math.sin(2 * math.pi * j / m)) for j in range(m)]
    else:
        for j in range(-2 * n, 2 * n + 1):
            for i in range(-2 * n, 2 * n + 1):
                q = (step * (i + (j % 2) / 2), step * j * math.sqrt(3) / 2) if kind == "hex" else (step * i, step * j)
                if (i or j) and math.hypot(*q) <= far + step:
                    P.append(q)
    rims, moves = [e for f in area for e in f.Edges()], []
    for x, y in P:
        x, y = x * math.cos(turn) - y * math.sin(turn), x * math.sin(turn) + y * math.cos(turn)
        q = fr.at(u0 + x, v0 + y)
        if any(inside(f, q) for f in area) and min(cq.Vertex.makeVertex(*q.toTuple()).distance(e) for e in rims) >= edge - 1e-6:
            moves.append(translation(fr.x * x + fr.y * y))
        if len(moves) > 1000:
            raise ValueError("Desen 1000 kopyayı geçiyor; aralığı büyütün")
    if not moves:
        raise ValueError("Bu aralık ve kenar payıyla alana kopya sığmıyor")
    features.repeat(st, fid, p, moves)


def inside(face, q):
    return drawing2d.inside(face.wrapped, q)


# ---------- bodies, bosses, lips ----------

def make_delbody(st, fid, p):
    want = {st.real(b) for b in p.get("bodies") or []}
    if not want or not want <= set(st.bodies):
        raise Lost("Seçilen gövde artık modelde yok")
    gone = set(st.bodies) - want if p.get("keep") else want
    if gone == set(st.bodies):
        raise ValueError("Geriye gövde kalmıyor")
    for b in gone:
        st.bodies.pop(b)


def make_boss(st, fid, p):
    """A screw boss on a flat face: a post with a hole and ribs around it."""
    bid, (face, *_) = one_body(st, {"refs": [p["face"]] if p.get("face") else []})
    fr = face_frame(face)
    o = fr.at(features.num(p, "u"), features.num(p, "v"))
    d, h, bore = features.positive(p, "d", 8, "Çap"), features.positive(p, "h", 15, "Yükseklik"), features.num(p, "bore", 3)
    deep, lean = features.num(p, "deep") or h, math.radians(features.num(p, "taper", 1))
    if not 0 <= bore < d:
        raise ValueError("Delik çapı dış çaptan küçük olmalı")
    ax = gp_Ax1(o.toPnt(), fr.n.toDir())

    def turned(P, tag):
        w = cq.Wire.makePolygon([o + fr.x * a + fr.n * z for a, z in P], close=True)
        f, E = cq.Face.makeFromWires(w), []
        for e in f.Edges():
            m = e.positionAt(0.5) - o
            a, z = m.dot(fr.x), m.dot(fr.n)
            if a > 1e-9:
                k = min(range(len(P)), key=lambda i: math.hypot((P[i][0] + P[(i + 1) % len(P)][0]) / 2 - a, (P[i][1] + P[(i + 1) % len(P)][1]) / 2 - z))
                E.append((e.wrapped, f"{tag}{k}"))
        return features.revolved([(f.wrapped, E)], ax, 360, fid)

    low = 0.05
    parts = [turned([(0, -low), (d / 2 + (h + low) * math.tan(lean), -low), (d / 2, h), (0, h)], "o")]
    n, t, b = int(features.num(p, "ribs", 4)), features.num(p, "rt", 1.5), features.num(p, "rl", 6)
    rh = min(features.num(p, "rh") or h * 0.7, h)
    if n > 0 and t > 0 and b > 0:
        if n > 24:
            raise ValueError("En çok 24 kaburga olabilir")
        for i in range(n):
            a = 2 * math.pi * i / n + math.radians(features.num(p, "angle"))
            x = fr.x * math.cos(a) + fr.y * math.sin(a)
            y = fr.n.cross(x)
            w = cq.Wire.makePolygon([o - y * (t / 2) + x * u + fr.n * z for u, z in ((0, -low), (d / 2 + b, -low), (d / 2 + b, 0), (d / 2, rh), (0, rh))], close=True)
            f = cq.Face.makeFromWires(w)
            m = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(y * t).toTuple()))
            parts.append(Body(solid(m.Shape()), None, f"{fid}/r{i}"))
    made = boolean("add", parts[0], parts[1:], fid) if len(parts) > 1 else parts[0]
    if bore:
        made = boolean("cut", made, [turned([(0, h - deep), (bore / 2, h - deep), (bore / 2, h + 1), (0, h + 1)], "i")], fid)
    st.apply(fid, made, "add", bid)


def make_lip(st, fid, p):
    """A raised edge along the inner or outer side of a rim, or the groove that takes one."""
    bid, (face, *_) = one_body(st, {"refs": [p["face"]] if p.get("face") else []})
    fr, f = face_frame(face), cq.Face(face)
    if len(f.innerWires()) != 1:
        raise ValueError("Kabuğun ağzındaki halka biçimli düz yüzü seçin")
    w, h, gap, cut = features.positive(p, "w", 1, "Genişlik"), features.positive(p, "h", 1.5, "Yükseklik"), features.num(p, "gap"), p.get("kind") == "groove"
    w, h = (w + gap, h + gap) if cut else (w, h)
    inner, outer = cq.Face.makeFromWires(f.innerWires()[0]), cq.Face.makeFromWires(f.outerWire())
    try:
        if p.get("side", "in") == "in":
            big = inner.outerWire().offset2D(w, "intersection")[0]
            ring = cq.Face.makeFromWires(big, [inner.outerWire()])
        else:
            small = outer.outerWire().offset2D(-w, "intersection")[0]
            ring = cq.Face.makeFromWires(outer.outerWire(), [small])
    except Exception:
        raise ValueError("Bu genişlik ağza sığmıyor") from None
    if ring.Area() >= f.Area() - 1e-6:
        raise ValueError("Genişlik et kalınlığından küçük olmalı")
    E = ring.Edges()
    tool = features.prism([(ring.wrapped, [(e.wrapped, f"e{i}") for i, e in enumerate(E)])], fr.n * (-h if cut else h), fid)
    st.apply(fid, tool, "cut" if cut else "add", bid)


# ---------- a line to turn or align by ----------

def make_axis(st, fid, p):
    kind = p.get("kind", "one")
    if kind == "planes":
        a, b = st.frame(p.get("a")), st.frame(p.get("b"))
        d = a.n.cross(b.n)
        if d.Length < 1e-9:
            raise ValueError("Düzlemler paralel; kesişme çizgisi yok")
        M = np.array([A(a.n), A(b.n), A(d)])
        o = cq.Vector(*np.linalg.solve(M, [a.o.dot(a.n), b.o.dot(b.n), 0]))
        d = d.normalized()
    elif kind == "point":
        fr = st.frame(p.get("a"))
        o, d = fr.at(features.num(p, "u"), features.num(p, "v")), fr.n
    else:
        o, d = st.axis(p.get("a"))
        d = d.normalized()
    st.lines[fid] = (o, d)
