"""Features beyond the basic ones: work on the faces of a finished body, thin walls, ribs, helices, splitting, and patterns that follow a path."""
import math

import cadquery as cq
from OCP.BOPAlgo import BOPAlgo_Tools
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Defeaturing
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepOffset import BRepOffset_MakeOffset, BRepOffset_Skin
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.GeomAbs import GeomAbs_Intersection, GeomAbs_Plane
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.TopoDS import TopoDS_Shape
from OCP.gp import gp_Pnt, gp_Trsf, gp_Vec

import drawing2d
from kernel import Body, Lost, boolean, carry, face_frame, solid, translation

class Unified:
    """The history of merging faces that lie on one surface, in the words that kernel.carry asks for."""

    def __init__(self, shape):
        u = ShapeUpgrade_UnifySameDomain(shape, True, True, False)
        u.Build()
        self.shape, h = u.Shape(), u.History()
        self.Modified, self.IsDeleted = h.Modified, h.IsRemoved


def unified(body, fid):
    u = Unified(body.shape)
    return carry(u, [body], u.shape, fid)


# ---------- faces of a finished body ----------

def offset_faces(body, faces, d, fid):
    """Moves faces along their own normal; the faces beside them grow or shrink to meet them."""
    m = BRepOffset_MakeOffset()
    m.Initialize(body.shape, 0.0, 1e-4, BRepOffset_Skin, True, False, GeomAbs_Intersection)
    for f in faces:
        m.SetOffsetOnFace(f, d)
    m.MakeOffsetShape()
    if not m.IsDone():
        return None
    shells = cq.Shape.cast(m.Shape()).Shells()
    if len(shells) != 1:
        return None
    new = solid(cq.Solid.makeSolid(shells[0]).wrapped)
    return carry(m, [], new, fid, [(g, n[0]) for f, n in body.faces() for g in m.Generated(f)])


def push_faces(body, faces, d, fid):
    """The plain way for flat faces: material is added in front of them or taken away behind them."""
    tools = []
    for i, f in enumerate(faces):
        if BRepAdaptor_Surface(f).GetType() != GeomAbs_Plane:
            return None
        v, name = face_frame(f).n * d, body.names_of(f)
        b = BRepPrimAPI_MakePrism(f, gp_Vec(*v.toTuple()))
        tools.append(carry(b, [], solid(b.Shape()), f"{fid}/{i}", [(b.LastShape(), name[0])]))
    return boolean("add" if d > 0 else "cut", body, tools, fid)


def make_moveface(st, fid, sets, d):
    if abs(d) < 1e-9:
        raise ValueError("Mesafe sıfır olamaz")
    for bid, faces in sets.items():
        body, was = st.bodies[bid], st.bodies[bid].volume()
        for way in (offset_faces, push_faces):
            try:
                new = way(body, faces, d, fid)
            except Exception:  # every error of the kernel is a class of its own
                continue
            if new and new.cq().isValid() and new.volume() > 0 and abs(new.volume() - was) > 1e-9 * was and len(new.cq().Solids()) == len(body.cq().Solids()):
                break
        else:
            raise ValueError("Yüz bu kadar taşınamıyor; mesafeyi küçültün veya komşu yüzleri de seçin")
        st.bodies[bid] = new
        st.gone[fid] = bid


def make_delface(st, fid, sets):
    """Removes a hole, a boss or a fillet by its faces and closes the body over it."""
    for bid, faces in sets.items():
        body = st.bodies[bid]
        b = BRepAlgoAPI_Defeaturing()
        b.SetShape(body.shape)
        for f in faces:
            b.AddFaceToRemove(f)
        b.SetToFillHistory(True)
        b.Build()
        if not b.IsDone() or not cq.Shape.cast(b.Shape()).isValid() or abs(cq.Shape.cast(b.Shape()).Volume() - body.volume()) < 1e-9 * body.volume():
            raise ValueError("Bu yüzler silinince parça kapanmıyor. Deliğin, çıkıntının veya kavisin bütün yüzlerini birlikte seçin.")
        st.bodies[bid] = carry(b, [body], solid(b.Shape()), fid)
        st.gone[fid] = bid


# ---------- areas of a sketch ----------

def cells(edges):
    """Every smallest area between the curves of a sketch, also when they cross: [Face], in the XY plane."""
    wires, faces = TopoDS_Shape(), TopoDS_Shape()
    BOPAlgo_Tools.EdgesToWires_s(cq.Compound.makeCompound(edges).wrapped, wires, False, 1e-8)
    if wires.IsNull() or not BOPAlgo_Tools.WiresToFaces_s(wires, faces, 1e-8) or faces.IsNull():
        return []
    return cq.Shape.cast(faces).Faces()


def spot(face):
    """A point well inside an area."""
    c = face.Center()
    if drawing2d.inside(face.wrapped, c):
        return c
    bb, best = face.BoundingBox(), None
    for n in (7, 23, 61):
        for i in range(1, n):
            for j in range(1, n):
                q = cq.Vector(bb.xmin + bb.xlen * i / n, bb.ymin + bb.ylen * j / n, 0)
                if drawing2d.inside(face.wrapped, q):
                    d = min(q.sub(e.positionAt(k / 8)).Length for e in face.Edges() for k in range(9))
                    if best is None or d > best[0]:
                        best = (d, q)
        if best:
            return best[1]
    return c


def chosen(edges, points):
    """The areas that hold the given points."""
    all_, out = cells(edges), []
    for u, v in points:
        f = next((f for f in all_ if drawing2d.inside(f.wrapped, cq.Vector(u, v, 0))), None)
        if f is None:
            raise Lost("Seçilen bölgelerden biri artık taslakta yok; bölgeleri yeniden seçin")
        if not any(f.isSame(g) for g in out):
            out.append(f)
    return out


# ---------- thin walls and ribs ----------

def walls(wire, v, t, side, fid, namer):
    """A wall of thickness t raised by v on a line that may be open. side: 1 or -1, or 0 for half on each side."""
    b = BRepPrimAPI_MakePrism(wire.wrapped, gp_Vec(*v.toTuple()))
    sheet, ids, out = cq.Shape.cast(b.Shape()), namer(wire), []
    source = [(g, cid) for e, cid in ids for g in b.Generated(e)]
    base = sheet.Shells()[0] if sheet.ShapeType() == "Shell" else sheet
    for d in ((t / 2, -t / 2) if side == 0 else (t * side,)):
        m = BRepOffset_MakeOffset()
        m.Initialize(base.wrapped, d, 1e-5, BRepOffset_Skin, True, False, GeomAbs_Intersection, True)
        m.MakeOffsetShape()
        if not m.IsDone() or not cq.Shape.cast(m.Shape()).isValid():
            raise ValueError("Bu çizgiye bu kalınlıkta duvar örülemedi; kalınlığı küçültün veya dar köşeleri yuvarlatın")
        extra = [(g, f"{fid}/s/{cid}{'+' if d > 0 else '-'}") for f, cid in source for g in m.Generated(f)]
        extra += [(f, f"{fid}/s/{cid}") for f, cid in source]
        out.append(carry(m, [], solid(m.Shape()), fid, extra))
    body = boolean("add", out[0], out[1:], fid) if len(out) > 1 else unified(out[0], fid)
    # the two ends across the direction of the wall
    n, w = v.normalized(), v.Length
    o = wire.Edges()[0].positionAt(0.5)
    for i, (f, names) in enumerate(list(body.faces())):
        if f"{fid}/s/" not in names[0]:
            h = (cq.Shape.cast(f).Center() - o).dot(n)
            flat = BRepAdaptor_Surface(f).GetType() == GeomAbs_Plane and abs(face_frame(f).n.dot(n)) > 1 - 1e-6
            body.names[i] = (f"{fid}/start",) if flat and abs(h) < 1e-5 else (f"{fid}/end",) if flat and abs(h - w) < 1e-5 else (f"{fid}/cap",)
    return body


def make_rib(st, fid, p, wire, fr, t):
    """Fills between an open line and the body behind it, t thick, half on each side of the sketch."""
    E = wire.Edges()
    a, b = (E[0].positionAt(0), -E[0].tangentAt(0)), (E[-1].positionAt(1), E[-1].tangentAt(1))
    if len(E) > 1:  # the free ends, whichever way the edges run
        ends = [(e.positionAt(k), e.tangentAt(k) * (1 if k else -1)) for e in E for k in (0, 1)]
        free = [q for i, q in enumerate(ends) if not any(j != i and (q[0] - r[0]).Length < 1e-5 for j, r in enumerate(ends))]
        if len(free) != 2:
            raise ValueError("Nervür için ucu açık, kesintisiz tek bir çizgi çizin")
        a, b = free
    lo, hi = st.extent(fr)
    size = max(hi - lo, max(x.cq().BoundingBox().DiagonalLength for x in st.bodies.values())) * 2 + 10
    long = [cq.Edge.makeLine(a[0] + a[1] * size, a[0]), *E, cq.Edge.makeLine(b[0], b[0] + b[1] * size)]
    chord = (b[0] - a[0]).normalized()
    d = chord.cross(fr.n) * (-1 if p.get("flip") else 1)
    mid = E[len(E) // 2].positionAt(0.5)
    parts = []
    for i, e in enumerate(long):
        f = BRepPrimAPI_MakePrism(e.wrapped, gp_Vec(*(d * size).toTuple())).Shape()
        f = cq.Shape.cast(f).moved(cq.Location(fr.n * (-t / 2)))
        b_ = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(fr.n * t).toTuple()))
        parts.append(Body(solid(b_.Shape()), fid=fid, tag=f"r{i}/"))
    slab = boolean("add", parts[0], parts[1:], fid)
    rest = boolean("cut", slab, list(st.bodies.values()), fid)
    inside = mid + d * 1e-3
    keep = [q for q in rest.cq().Solids() if q.isInside(inside, 1e-7)] if rest else []
    if not keep:
        raise ValueError("Nervür çizgisi gövdenin dışında, arkasında boşluk kalacak şekilde olmalı")
    if keep[0].BoundingBox().DiagonalLength > size * 0.75:
        raise ValueError("Nervür gövdeye oturmuyor: çizginin uçları veya dolgu yönü gövdeyi ıskalıyor. Ters yönü deneyin.")
    m = Body(keep[0].wrapped)
    names = {m.map.FindIndex(f): n for f, n in rest.faces() if m.map.FindIndex(f)}
    st.apply(fid, Body(keep[0].wrapped, names, fid), "add", p.get("target"))


# ---------- paths ----------

def helix(fr, u, v, r, pitch, turns, left, cone=0.0):
    if min(r, pitch, turns) <= 0:
        raise ValueError("Helisin yarıçapı, hatvesi ve tur sayısı sıfırdan büyük olmalı")
    if turns > 500:
        raise ValueError("Helis en çok 500 tur olabilir")
    w = cq.Wire.makeHelix(pitch, pitch * turns, r, angle=cone or 360, lefthand=left)
    return cq.Wire(w.moved(cq.Location(cq.Plane(fr.at(u, v), fr.x, fr.n))).wrapped)


def spiral(fr, u, v, r, pitch, turns, left):
    """A flat one: the radius grows (or shrinks) by the pitch in every turn."""
    if r < 0 or not pitch or turns <= 0:
        raise ValueError("Spiralin yarıçapı eksi, hatvesi ve tur sayısı sıfır olamaz")
    if r + pitch * turns < 0:
        raise ValueError("Spiral merkeze varıyor; hatveyi veya tur sayısını küçültün")
    if turns > 200:
        raise ValueError("Spiral en çok 200 tur olabilir")
    n, E, s = max(1, math.ceil(turns)), [], -1 if left else 1

    def at(t):
        R, a = r + pitch * t, 2 * math.pi * t
        return fr.at(u + R * math.cos(a), v + s * R * math.sin(a))

    def way(t):
        R, a = r + pitch * t, 2 * math.pi * t
        return fr.x * (pitch * math.cos(a) - 2 * math.pi * R * math.sin(a)) + fr.y * (s * (pitch * math.sin(a) + 2 * math.pi * R * math.cos(a)))

    for i in range(n):  # one edge for each turn
        a, b = i, min(turns, i + 1)
        T = [a + (b - a) * k / 24 for k in range(25)]
        E.append(cq.Edge.makeSpline([at(t) for t in T], tangents=[way(a), way(b)], parameters=T, scale=False))
    return cq.Wire.assembleEdges(E)


def centre(tools):
    v = [(q.volume(), q.cq().Center()) for q in tools]
    s = sum(q for q, _ in v)
    return sum((c * (q / s) for q, c in v), cq.Vector(0, 0, 0))


# ---------- bodies ----------

def make_split(st, fid, p):
    fr, bid = st.frame(p.get("about")), st.real(p.get("target"))
    if bid not in st.bodies:
        raise ValueError("Bölünecek gövde seçilmemiş")
    body = st.bodies[bid]
    bb, both = body.cq().BoundingBox(), []
    R = bb.DiagonalLength + (bb.center - fr.o).Length + 1
    for s in (1, -1):
        f = cq.Face.makePlane(4 * R, 4 * R, fr.o, fr.n)
        b = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(fr.n * (s * 2 * R)).toTuple()))
        half = carry(b, [], solid(b.Shape()), fid, [(b.FirstShape(), f"{fid}/cut")])
        both.append(boolean("common", body, [half], fid))
    if not all(both):
        raise ValueError("Düzlem gövdenin içinden geçmiyor")
    keep = p.get("keep", "both")
    st.bodies[bid] = both[1] if keep == "back" else both[0]
    if keep == "both":
        st.bodies[f"{fid}.1"] = both[1]
    st.gone[fid] = bid


def make_scale(st, fid, p, k):
    if not 0 < k <= 1e4:
        raise ValueError("Ölçek sıfırdan büyük olmalı")
    bid = st.real(p.get("target"))
    if bid not in st.bodies:
        raise ValueError("Ölçeklenecek gövde seçilmemiş")
    body, t = st.bodies[bid], gp_Trsf()
    c = cq.Vector(0, 0, 0) if p.get("origin") else body.cq().Center()
    t.SetScale(gp_Pnt(*c.toTuple()), k)
    b = BRepBuilderAPI_Transform(body.shape, t, True)
    st.bodies[bid] = carry(b, [], b.Shape(), fid, [(b.ModifiedShape(f), n[0]) for f, n in body.faces()])
    st.gone[fid] = bid


def nearest(wire, p):
    """How far along the path the place nearest to p is."""
    gap, length = lambda t: (wire.positionAt(t) - p).Length, wire.Length()
    k = min(range(101), key=lambda i: round(gap(i / 100), 7))
    lo, hi = max(0, k - 1) / 100, min(100, k + 1) / 100
    for _ in range(40):
        a, b = lo + (hi - lo) / 3, hi - (hi - lo) / 3
        lo, hi = (lo, b) if gap(a) <= gap(b) else (a, hi)
    return (lo + hi) / 2 * length


def curve_moves(wire, n, step, tools):
    """Along the path from where the original stands beside it, away from the nearer end; spread out, they keep the same margin at the far end."""
    at, length = nearest(wire, centre(tools)), wire.Length()
    if wire.IsClosed():
        P = [wire.positionAt(((at + (step or length / n) * i) / length) % 1) for i in range(n)]
        if step * n > length + 1e-6:
            raise ValueError(f"Yol {length:.6g} mm uzunluğunda; {n} kopya bu aralıkla sığmıyor")
    else:
        back = at > length / 2
        start = length - at if back else at
        start = 0 if start < 1e-6 else start
        free = length - start
        step = step or (free - min(start, free / 2)) / max(1, n - 1)
        if step * (n - 1) > free + 1e-6:
            raise ValueError(f"Yolun kalan boyu {free:.6g} mm; {n} kopya bu aralıkla sığmıyor")
        far = [min(1, (start + step * i) / length) for i in range(n)]
        P = [wire.positionAt(1 - t if back else t) for t in far]
    return [translation(q - P[0]) for q in P[1:]]


def point_moves(sk, tools):
    """From the middle of the original, dropped onto the plane of the sketch, to every point of it but the one it stands on."""
    fr = sk["frame"]
    if not sk["points"]:
        raise ValueError("Taslağa kopyaların yerlerini gösteren noktalar (POINT) koyun")
    u, v, _ = fr.local(centre(tools))
    out = []
    for q in sk["points"]:
        a, b = q["p"][0] - u, q["p"][1] - v
        if math.hypot(a, b) > 1e-6:
            out.append(translation(fr.x * a + fr.y * b))
    return out

