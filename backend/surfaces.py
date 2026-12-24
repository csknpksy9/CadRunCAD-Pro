"""Surfaces: sheets without thickness, made from sketches, faces and edges, then trimmed, joined and turned into solids; and lofts that follow guide curves."""
import math

import cadquery as cq
import numpy as np
from OCP.BRepAlgoAPI import BRepAlgoAPI_Splitter
from OCP.BRepBuilderAPI import BRepBuilderAPI_RightCorner, BRepBuilderAPI_Sewing
from OCP.BRepExtrema import BRepExtrema_DistShapeShape
from OCP.BRepOffset import BRepOffset_MakeOffset, BRepOffset_Skin
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakeFilling, BRepOffsetAPI_MakePipeShell, BRepOffsetAPI_ThruSections
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.GeomAbs import GeomAbs_C0, GeomAbs_G1, GeomAbs_Intersection
from OCP.TopAbs import TopAbs_FORWARD
from OCP.gp import gp_Vec

import features
from kernel import Body, boolean, carry, face_normal, find_edge, find_face, listed, middle, solid

NEAR = 1e-5


def is_sheet(body):
    return not body.cq().Solids()


def one_shape(parts):
    return parts[0] if len(parts) == 1 else cq.Compound.makeCompound([cq.Shape.cast(q) for q in parts]).wrapped


def outlines(sk, fr=None):
    """Every line of a sketch, open or closed, on its plane: [(wire, closed)]."""
    out = [(features.placed(features.wire_of(ch), fr or sk["frame"]), closed) for closed, ch in features.chains(sk["curves"])]
    if not out:
        raise ValueError("Taslakta çizgi yok")
    return out


def _sheet(st, fid, builders, extra):
    shape = one_shape([b.Shape() for b in builders])
    st.put(fid, carry(builders[0], [], shape, fid, extra))


def extruded(st, fid, sk, start, v):
    fr, made, extra = sk["frame"].moved(start), [], []
    for w, _ in outlines(sk, fr):
        b = BRepPrimAPI_MakePrism(w.wrapped, gp_Vec(*v.toTuple()))
        made.append(b)
        extra += [(g, f"{fid}/s/{cid}") for e, cid in features.named_edges(w, sk["curves"], fr) for g in b.Generated(e)]
    _sheet(st, fid, made, extra)


def revolved(st, fid, sk, axis, angle):
    made, extra = [], []
    if not 0 < abs(angle) <= 360 + 1e-9:
        raise ValueError("Açı 0 ile 360 derece arasında olmalı")
    for w, _ in outlines(sk):
        b = BRepPrimAPI_MakeRevol(w.wrapped, axis, math.radians(angle), True)
        if not b.IsDone():
            raise ValueError("Bu çizgi bu eksen etrafında döndürülemedi")
        made.append(b)
        extra += [(g, f"{fid}/s/{cid}") for e, cid in features.named_edges(w, sk["curves"], sk["frame"]) for g in b.Generated(e)]
    _sheet(st, fid, made, extra)


def piped(st, fid, sk, path, mode):
    made, extra = [], []
    for w, _ in outlines(sk):
        b = BRepOffsetAPI_MakePipeShell(path.wrapped)
        mode(b)
        b.SetTransitionMode(BRepBuilderAPI_RightCorner)
        b.Add(w.wrapped, False, False)
        b.Build()
        if not b.IsDone():
            raise ValueError("Çizgi bu yol boyunca süpürülemedi; keskin dönüşleri yuvarlatın")
        made.append(b)
        extra += [(g, f"{fid}/s/{cid}") for e, cid in features.named_edges(w, sk["curves"], sk["frame"]) for g in b.Generated(e)]
    _sheet(st, fid, made, extra)


# ---------- lofts ----------

def _points(edges, n):
    return [np.array([e.positionAt(i / n).toTuple() for i in range(n + 1)]) for e in edges]


def ordered(wire):
    """The edges of a wire one after the other, as rows of points that all run the same way."""
    E = _points(wire.Edges(), 24)
    if len(E) == 1:
        return E
    out, rest = [E[0]], E[1:]
    if not any(min(np.linalg.norm(E[0][-1] - q[0]), np.linalg.norm(E[0][-1] - q[-1])) < 1e-4 for q in rest):
        out = [E[0][::-1]]
    while rest:
        end = out[-1][-1]
        k = min(range(len(rest)), key=lambda i: min(np.linalg.norm(rest[i][0] - end), np.linalg.norm(rest[i][-1] - end)))
        q = rest.pop(k)
        out.append(q if np.linalg.norm(q[0] - end) <= np.linalg.norm(q[-1] - end) else q[::-1])
    return out


def spline_through(v, Y, start=None, end=None):
    """Cubic through the rows Y at the places v: a function of the place. start, end: how it sets off and arrives; else it is natural."""
    n, h = len(v), np.diff(v)
    if n == 2 and start is None and end is None:
        return lambda x: Y[0] + (Y[1] - Y[0]) * (x - v[0]) / h[0]
    A, B = np.eye(n), np.zeros_like(Y)
    for i in range(1, n - 1):
        A[i, i - 1:i + 2] = h[i - 1], 2 * (h[i - 1] + h[i]), h[i]
        B[i] = 6 * ((Y[i + 1] - Y[i]) / h[i] - (Y[i] - Y[i - 1]) / h[i - 1])
    if start is not None:
        A[0, :2], B[0] = (2 * h[0], h[0]), 6 * ((Y[1] - Y[0]) / h[0] - start)
    if end is not None:
        A[-1, -2:], B[-1] = (h[-1], 2 * h[-1]), 6 * (end - (Y[-1] - Y[-2]) / h[-1])
    M = np.linalg.solve(A, B.reshape(n, -1)).reshape(Y.shape)

    def at(x):
        i = min(n - 2, max(0, int(np.searchsorted(v, x, "right")) - 1))
        a, b = (v[i + 1] - x) / h[i], (x - v[i]) / h[i]
        return a * Y[i] + b * Y[i + 1] + ((a ** 3 - a) * M[i] + (b ** 3 - b) * M[i + 1]) * h[i] ** 2 / 6
    return at


def _touch(a, b):
    d = BRepExtrema_DistShapeShape(a.wrapped, b.wrapped)
    return (d.Value(), cq.Vector(d.PointOnShape1(1)), cq.Vector(d.PointOnShape2(1))) if d.IsDone() and d.NbSolution() else (1e9, None, None)


def guided(wires, closed, guides, solid_, ends=(None, None)):
    """Sections between the given ones that also touch the guides, and a loft through all of them. ends: the ways it leaves the first and reaches the last one."""
    size = max(w.BoundingBox().DiagonalLength for w in wires)
    hold, marks = [], []  # per guide: the place on it and the point on every section
    for g, guide in enumerate(guides, 1):
        row = []
        for j, w in enumerate(wires, 1):
            d, p, q = _touch(w, guide)
            if d > 1e-3 * size:
                raise ValueError(f"{g}. kılavuz eğri {j}. kesite değmiyor (aralık {d:.3g} mm). Kılavuzun ucunu kesitin çizgisine oturtun.")
            row.append((_place(guide, q), p))
        s = [r[0] for r in row]
        if s != sorted(s):
            if s != sorted(s, reverse=True):
                raise ValueError("Kılavuz eğri kesitlere sırayla değmiyor; kesitleri sırayla seçin")
        hold.append(s)
        marks.append([np.array(r[1].toTuple()) for r in row])
    rows = [ordered(w) for w in wires]
    if len({len(r) for r in rows}) > 1:  # not the same corners: the whole outline is one line, starting at the first guide
        rows = [[_whole(r)] for r in rows]
    n = len(rows[0])
    if closed:
        rows = _lined_up(rows, marks[0] if marks else _starts(rows), n)
    elif len(rows) > 1:  # open lines all run the same way
        for j in range(1, len(rows)):
            a, b = rows[j - 1], rows[j]
            if np.linalg.norm(a[0][0] - b[0][0]) + np.linalg.norm(a[-1][-1] - b[-1][-1]) > np.linalg.norm(a[0][0] - b[-1][-1]) + np.linalg.norm(a[-1][-1] - b[0][0]):
                rows[j] = [q[::-1] for q in b[::-1]]
    P = np.array([np.concatenate([q if i == 0 else q[1:] for i, q in enumerate(r)]) for r in rows])  # section, place on it, xyz
    count = P.shape[1]
    # where each guide meets each section, counted along the points of the section
    u = np.array([[_index(P[j], marks[g][j]) for j in range(len(wires))] for g in range(len(guides))])
    v = np.concatenate([[0], np.cumsum([max(1e-6, np.linalg.norm(P[j + 1] - P[j], axis=1).mean()) for j in range(len(wires) - 1)])])
    v /= v[-1]
    far = sum(np.linalg.norm(P[j + 1].mean(0) - P[j].mean(0)) for j in range(len(wires) - 1))
    slopes = [None if d is None else np.broadcast_to(np.array(d) * far, P[0].shape) for d in ends]
    base = spline_through(v, P, *slopes)
    spot, along = (spline_through(v, u.T), spline_through(v, np.array(hold).T)) if guides else (None, None)
    steps = [v[j] + (v[j + 1] - v[j]) * k / 10 for j in range(len(v) - 1) for k in range(10)] + [1.0]
    b = BRepOffsetAPI_ThruSections(solid_, False, 1e-6)
    first, per = None, 24
    for x in steps:
        Q = base(x).copy()
        if guides and not any(abs(x - q) < 1e-12 for q in v):
            at, s = spot(x), along(x)
            push = [np.array(guides[g].positionAt(min(1, max(0, s[g]))).toTuple()) - _between(Q, at[g]) for g in range(len(guides))]
            W = _weights(count - 1, at, closed)
            Q += W @ np.array(push)
            if closed:
                Q[-1] = Q[0]
        w = _wire(Q, n, per, closed)
        first = first or w
        b.AddWire(w.wrapped)
    b.CheckCompatibility(False)
    b.Build()
    if not b.IsDone():
        raise ValueError("Bu kesitler arasında geçiş oluşturulamadı")
    return b, first


def _starts(rows):
    """On sections without guides: the point of each that lies the same way from its middle."""
    out, way = [], None
    for r in rows:
        q = np.concatenate(r)
        d = q - q.mean(0)
        way = d[0] if way is None else way
        out.append(q[int(np.argmax(d @ way / np.maximum(np.linalg.norm(d, axis=1), 1e-9)))])
        way = out[-1] - q.mean(0)
    return out


def _place(wire, p):
    e = features.shaping.nearest(wire, p) / wire.Length()
    return round(e, 9)


def _whole(edges, n=96):
    P = np.concatenate([q if i == 0 else q[1:] for i, q in enumerate(edges)])
    s = np.concatenate([[0], np.cumsum(np.linalg.norm(np.diff(P, axis=0), axis=1))])
    return np.array([[np.interp(x, s, P[:, k]) for k in range(3)] for x in np.linspace(0, s[-1], n + 1)])


def _lined_up(rows, first, n):
    """Closed sections turned and reversed so that their corners lie across from each other."""
    out = []
    for j, r in enumerate(rows):
        if n == 1:
            q = r[0][:-1]
            k = int(np.argmin(np.linalg.norm(q - first[j], axis=1)))
            tries = [np.roll(q, -k, axis=0), np.roll(q[::-1], -(len(q) - 1 - k), axis=0)]
            tries = [[np.vstack([t, t[:1]])] for t in tries]
        else:
            back = [q[::-1] for q in r[::-1]]
            tries = [s[k:] + s[:k] for s in (r, back) for k in range(n)]
        if out:
            a = np.concatenate(out[-1])
            tries.sort(key=lambda t: float(np.linalg.norm((np.concatenate(t) - np.concatenate(t).mean(0)) - (a - a.mean(0)), axis=1).sum()))
        out.append(tries[0])
    return out


def _index(P, p):
    """The place of a point on a row of points, as a number with a fraction."""
    A, D = P[:-1], np.diff(P, axis=0)
    t = np.clip(((p - A) * D).sum(1) / np.maximum((D * D).sum(1), 1e-18), 0, 1)
    k = int(np.argmin(np.linalg.norm(A + D * t[:, None] - p, axis=1)))
    return k + t[k]


def _between(P, x):
    k = min(len(P) - 2, max(0, int(x)))
    return P[k] + (P[k + 1] - P[k]) * (x - k)


def _weights(n, at, closed):
    """How much every point follows each guide: fully beside it, not at all beside the next one."""
    W, order = np.zeros((n + 1, len(at))), np.argsort(at)
    for i in range(n + 1):
        if len(at) == 1:
            d = abs(i - at[0])
            W[i, 0] = math.cos(math.pi * min(d, n - d) / n) ** 2 if closed else 1
            continue
        A = [at[k] for k in order]
        k = next((k for k, a in enumerate(A) if a > i), len(A))
        if 0 < k < len(A):
            lo, hi, a, b = order[k - 1], order[k], A[k - 1], A[k]
            x = (i - a) / (b - a)
        elif closed:
            lo, hi, a = order[-1], order[0], A[-1] - (n if k == 0 else 0)
            x = (i - a) / max(1e-9, A[0] + n - A[-1])
        else:
            W[i, order[0] if k == 0 else order[-1]] = 1
            continue
        W[i, lo], W[i, hi] = math.cos(math.pi * x / 2) ** 2, math.sin(math.pi * x / 2) ** 2
    return W


def _wire(Q, n, per, closed):
    if n == 1:
        pts = [cq.Vector(*q) for q in Q]
        smooth = closed and _angle(Q[1] - Q[0], Q[-1] - Q[-2]) < 0.2
        return cq.Wire.assembleEdges([cq.Edge.makeSpline(pts[:-1], periodic=True) if smooth else cq.Edge.makeSpline(pts)])
    return cq.Wire.assembleEdges([cq.Edge.makeSpline([cq.Vector(*q) for q in Q[i * per:(i + 1) * per + 1]]) for i in range(n)])


def _angle(a, b):
    return math.acos(max(-1, min(1, float(a @ b) / max(1e-12, float(np.linalg.norm(a) * np.linalg.norm(b))))))


def loft(st, fid, p, op):
    """With guides, or without thickness; the plain solid loft stays in features.py."""
    sks, W, shut = [st.sketch(s) for s in p.get("sketches") or []], [], set()
    if len(sks) < 2:
        raise ValueError("Loft için en az iki taslak gerekir")
    for sk in sks:
        try:
            L = outlines(sk)
        except features.Tangled:
            L = []
        if len(L) != 1 and features.encloses(sk):
            L = [(features.placed(o, sk["frame"]), True) for o, inner in features.loops(sk) for o in (o, *inner)]
        if len(L) != 1:
            raise ValueError("Loft taslaklarının her birinde tek bir kontur olmalı")
        W.append(L[0][0])
        shut.add(L[0][1])
    if len(shut) > 1 or (op != "surf" and shut != {True}):
        raise ValueError("Kesitlerin hepsi kapalı olmalı (yüzey için hepsi açık da olabilir)")
    closed, guides = shut == {True}, []
    for g in p.get("guides") or []:
        guides.append(features.path_wire(st, {"path": g}))
    ends = [None, None]
    for k, (i, j) in enumerate(((0, 1), (-1, -2))):  # square to the plane of the section, towards the other ones
        if p.get("start" if k == 0 else "end") == "normal":
            n, d = sks[i]["frame"].n, (W[-1 if k else 1].Center() - W[-2 if k else 0].Center())
            ends[k] = [c * (1 if n.dot(d) >= 0 else -1) * features.positive(p, "s0" if k == 0 else "s1", 1, "Teğet etkisi") for c in n.toTuple()]
    if guides or any(ends):
        b, first = guided(W, closed, guides, op != "surf", ends)
    else:
        b, first = BRepOffsetAPI_ThruSections(False, bool(p.get("ruled")), 1e-6), W[0]
        for w in W:
            b.AddWire(w.wrapped)
        b.CheckCompatibility(True)
        b.Build()
        if not b.IsDone():
            raise ValueError("Bu kesitler arasında geçiş oluşturulamadı")
    extra = []
    ids = features.named_edges(W[0], sks[0]["curves"], sks[0]["frame"])
    for i, e in enumerate(first.Edges()):
        g = b.GeneratedFace(e.wrapped)
        if g is not None and not g.IsNull():
            m = e.positionAt(0.5)
            cid = min(ids, key=lambda q: cq.Edge(q[0]).distance(cq.Vertex.makeVertex(*m.toTuple())))[1]
            extra.append((g, f"{fid}/s/{cid if len(first.Edges()) == len(ids) else i}"))
    if op == "surf":
        return st.put(fid, carry(b, [], b.Shape(), fid, extra))
    extra += [(b.FirstShape(), f"{fid}/start"), (b.LastShape(), f"{fid}/end")]
    st.apply(fid, carry(b, [], solid(b.Shape()), fid, extra), op, p.get("target"))


def make_boundary(st, fid, p):
    """Sections in one direction and lines in the other, with a say in how it leaves the first and reaches the last section."""
    if p.get("guides") or p.get("op") == "surf" or "normal" in (p.get("start"), p.get("end")):
        return loft(st, fid, p, p.get("op", "add"))
    features.make_loft(st, fid, p)


# ---------- sheets from what is there ----------

def flat_face(edges):
    """One flat face from closed rings of edges: the widest is its outline, those inside it are holes."""
    wires = cq.Wire.combine(edges, 1e-4)
    if not all(w.IsClosed() for w in wires):
        raise ValueError("Seçilen kenarlar kapalı bir halka oluşturmuyor")
    wires.sort(key=lambda w: -w.BoundingBox().DiagonalLength)
    try:
        f = cq.Face.makeFromWires(wires[0], wires[1:])
        ok = f.isValid() and f.geomType() == "PLANE"
    except Exception:
        ok = False
    if not ok:
        raise ValueError("Seçilen kenarlar aynı düzlemde değil; eğri bir yüzey için Yama komutunu kullanın")
    return f


def make_patch(st, fid, p):
    """Closes a ring of edges, or fills the closed outline of a sketch."""
    if p.get("sketch"):
        faces = [(f, f"{fid}/s") for f, _ in features.regions(st.sketch(p["sketch"]))]
        return st.put(fid, Body(one_shape([f for f, _ in faces]), fid=fid, tag="s"))
    found = [find_edge(st.bodies, r) for r in p.get("refs") or []]
    if not found:
        raise ValueError("Yamanın kenarları seçilmemiş")
    edges = [cq.Edge(e) for _, e in found]
    if p.get("flat"):
        return st.put(fid, Body(flat_face(edges).wrapped, fid=fid, tag="s"))
    try:
        w = cq.Wire.assembleEdges(edges)
        ring = w.IsClosed() and len(w.Edges()) == len(edges)
    except Exception:
        ring = False
    if not ring:
        raise ValueError("Seçilen kenarlar kapalı bir halka oluşturmuyor")
    if not p.get("smooth"):
        try:
            f = cq.Face.makeFromWires(w)
            if f.isValid() and f.geomType() == "PLANE":
                return st.put(fid, Body(f.wrapped, fid=fid, tag="s"))
        except Exception:  # not flat: filled below
            pass
    b = BRepOffsetAPI_MakeFilling()
    for bid, e in found:
        beside = next((f for f, _ in st.bodies[bid].faces() if any(e.IsSame(q) for q in features.edges_of_face(f))), None)
        if p.get("smooth") and beside is not None:
            b.Add(e, beside, GeomAbs_G1, True)
        else:
            b.Add(e, GeomAbs_C0, True)
    b.Build()
    if not b.IsDone():
        raise ValueError("Bu kenarlar arasına yama yapılamadı")
    st.put(fid, Body(b.Shape(), fid=fid, tag="s"))


def sewn(shapes, tol=1e-3):
    s = BRepBuilderAPI_Sewing(tol)
    for q in shapes:
        s.Add(q)
    s.Perform()
    return s, s.SewedShape()


def shell_offset(shape, d):
    m = BRepOffset_MakeOffset()
    m.Initialize(shape, d, 1e-5, BRepOffset_Skin, True, False, GeomAbs_Intersection)
    m.MakeOffsetShape()
    return m if m.IsDone() else None


def make_offsurf(st, fid, p):
    """A copy of faces at a distance; at zero, on them."""
    faces = [find_face(st.bodies, r) for r in p.get("refs") or []]
    if not faces:
        raise ValueError("Yüz seçilmemiş")
    d = features.num(p, "d", 5) * (-1 if p.get("flip") else 1)
    s, shape = sewn([f for _, f in faces])
    names = [(s.Modified(f), f"{fid}/{st.bodies[b].names_of(f)[0]}") for b, f in faces]
    if abs(d) < 1e-9:
        return st.put(fid, carry(s, [], shape, fid, names))
    m = shell_offset(shape, d)
    if m is None or not cq.Shape.cast(m.Shape()).isValid():
        raise ValueError("Yüzler bu kadar ötelenemiyor; mesafeyi küçültün")
    st.put(fid, carry(m, [], m.Shape(), fid, [(g, n) for f, n in names for g in m.Generated(f)]))


class History:
    """Sewing under the names that kernel.carry asks for."""

    def __init__(self, s):
        self.s = s

    def Modified(self, f):
        return [self.s.Modified(f)] if self.s.IsModified(f) else []

    def IsDeleted(self, f):
        return False


def make_knit(st, fid, p):
    """Joins sheets along their edges; one that closes becomes solid."""
    ids = [b for b in dict.fromkeys(st.real(x) for x in p.get("targets") or []) if b in st.bodies]
    if len(ids) < 1:
        raise ValueError("Dikilecek yüzey gövdeleri seçilmemiş")
    for b in ids:
        if not is_sheet(st.bodies[b]):
            raise ValueError("Yalnızca yüzey gövdeleri dikilir; katılar için Birleştir'i kullanın")
    s, shape = sewn([st.bodies[b].shape for b in ids], max(1e-5, features.num(p, "tol", 0.01)))
    shells = cq.Shape.cast(shape).Shells()
    if len(ids) > 1 and len(shells) != 1:
        raise ValueError("Yüzeylerin kenarları birbirine değmiyor; toleransı büyütün veya yüzeyleri kırpın")
    whole = shape
    if shells and shells[0].wrapped.Closed() and len(shells) == 1 and p.get("solid", 1):
        whole = solid(cq.Solid.makeSolid(shells[0]).wrapped)
    st.bodies[ids[0]] = carry(History(s), [st.bodies[b] for b in ids], whole, fid)
    for b in ids[1:]:
        st.absorb(b, ids[0])
    st.gone[fid] = ids[0]
    if p.get("solid", 1) and whole is shape and len(ids) > 1:
        st.errors.append({"id": fid, "message": "Yüzeyler dikildi ama kapalı bir hacim oluşmadı; katı değil", "warn": True})


def tool_shape(st, p, body):
    """The plane or sheet that trims, wide enough for the body."""
    t = p.get("tool") or {}
    if t.get("f"):
        bid, f = find_face(st.bodies, t)
        if is_sheet(st.bodies[bid]):
            return bid, st.bodies[bid].shape
    return None, wide_plane(st.frame(t), body)


def wide_plane(fr, body):
    """A flat face, larger than the body, in a plane."""
    bb = body.cq().BoundingBox()
    R = bb.DiagonalLength + (bb.center - fr.o).Length + 1
    return cq.Face.makePlane(4 * R, 4 * R, fr.o, fr.n).wrapped


def make_trim(st, fid, p):
    """Cuts a sheet or a solid with a plane or another sheet and keeps the piece that was pointed at."""
    bid = st.real(p.get("target"))
    if bid not in st.bodies:
        raise ValueError("Kırpılacak gövde seçilmemiş")
    body = st.bodies[bid]
    other, tool = tool_shape(st, p, body)
    if other == bid:
        raise ValueError("Bir yüzey kendisiyle kırpılamaz")
    b = BRepAlgoAPI_Splitter()
    b.SetArguments(listed([body.shape]))
    b.SetTools(listed([tool]))
    b.Build()
    if not b.IsDone():
        raise ValueError("Kırpılamadı")
    new, t = cq.Shape.cast(b.Shape()), cq.Shape.cast(tool)
    if is_sheet(body):
        pieces = [one_shape([f.wrapped for f in L]) for L in _pieces(new.Faces(), t)]
        pieces = [sewn([q])[1] if cq.Shape.cast(q).ShapeType() == "Compound" else q for q in pieces]
    else:
        pieces = [s.wrapped for s in new.Solids()]
    if len(pieces) < 2:
        raise ValueError("Kesen yüzey gövdeyi boydan boya geçmiyor")
    at = cq.Vertex.makeVertex(*(p.get("keep") or cq.Shape.cast(pieces[0]).Center().toTuple()))
    order = sorted(range(len(pieces)), key=lambda i: cq.Shape.cast(pieces[i]).distance(at))
    order = order[1:] if p.get("flip") else order if p.get("both") else order[:1]
    whole = carry(b, [body], b.Shape(), fid)
    for k, i in enumerate(order):
        m = Body(pieces[i])
        names = _nearest_names(m, whole)
        st.bodies[bid if k == 0 else f"{fid}.{k}"] = Body(pieces[i], names, fid)
    st.gone[fid] = bid


def _nearest_names(m, whole):
    """Names of faces that sewing copied: the same face, or the one in the same place."""
    old = [(cq.Shape.cast(f).Center(), cq.Shape.cast(f).Area(), n, f) for f, n in whole.faces()]
    out = {}
    for i, (f, _) in enumerate(m.faces(), 1):
        same = whole.names_of(f)
        if not same:
            c, a = cq.Shape.cast(f).Center(), cq.Shape.cast(f).Area()
            q = min(old, key=lambda q: (q[0] - c).Length + abs(q[1] - a) / max(a, 1e-9))
            same = q[2] if (q[0] - c).Length < 1e-4 else ()
        if same:
            out[i] = same
    return out


def _pieces(faces, tool):
    """Faces that hang together without crossing the tool."""
    up = list(range(len(faces)))

    def top(i):
        while up[i] != i:
            i = up[i]
        return i
    E = [f.Edges() for f in faces]
    for i in range(len(faces)):
        for j in range(i):
            if top(i) != top(j) and any(a.isSame(b) and cq.Vertex.makeVertex(*middle(a.wrapped)).distance(tool) > NEAR for a in E[i] for b in E[j]):
                up[top(i)] = top(j)
    groups = {}
    for i, f in enumerate(faces):
        groups.setdefault(top(i), []).append(f)
    return list(groups.values())


def make_thicken(st, fid, p):
    """A solid from a sheet."""
    bid, t = st.real(p.get("target")), features.positive(p, "t", 2, "Kalınlık")
    if bid not in st.bodies or not is_sheet(st.bodies[bid]):
        raise ValueError("Kalınlaştırılacak yüzey gövdesi seçilmemiş")
    body, side, out = st.bodies[bid], p.get("side", "out"), []
    base = body.cq()
    if base.ShapeType() == "Face":
        base = cq.Shell.makeShell([base])
    elif base.ShapeType() == "Compound":
        if len(base.Shells()) + len([f for f in base.Faces()]) > 1 and len(base.Shells()) != 1:
            raise ValueError("Yüzey tek parça değil; önce DIK ile birleştirin")
        base = base.Shells()[0]
    for d in ((t / 2, -t / 2) if side == "mid" else (t if side == "out" else -t,)):
        m = BRepOffset_MakeOffset()
        m.Initialize(base.wrapped, d, 1e-5, BRepOffset_Skin, True, False, GeomAbs_Intersection, True)
        m.MakeOffsetShape()
        if not m.IsDone() or not cq.Shape.cast(m.Shape()).isValid():
            raise ValueError("Yüzeye bu kalınlık verilemedi; kalınlığı küçültün")
        extra = [(g, f"{fid}/{n[0]}{'+' if d > 0 else '-'}") for f, n in body.faces() for g in m.Generated(f)] + [(f, f"{fid}/{n[0]}") for f, n in body.faces()]
        out.append(carry(m, [], solid(m.Shape()), fid, extra))
    new = boolean("add", out[0], out[1:], fid) if len(out) > 1 else out[0]
    if not p.get("stay"):
        st.bodies.pop(bid)
    if p.get("op", "new") == "new":
        st.put(fid, new)
        if not p.get("stay"):
            st.gone[bid] = fid
        return
    st.apply(fid, new, p["op"])


# ---------- sheets along edges, middle sheets, exchanged faces ----------

def make_ruled(st, fid, p):
    """A strip from each edge: straight on from its face, square to it, or in a direction. On a sheet it can lengthen it."""
    d, kind = features.num(p, "d", 10), p.get("kind", "on")
    if abs(d) < 1e-6:
        raise ValueError("Mesafe sıfır olamaz")
    lean = math.radians(features.num(p, "angle"))
    way = st.axis(p["dir"])[1].normalized() if kind == "dir" and p.get("dir") else None
    if kind == "dir" and way is None:
        raise ValueError("Yön seçilmemiş")
    refs = p.get("refs") or []
    if not refs:
        raise ValueError("Kenar seçilmemiş")
    made, extra, owners = [], [], set()
    for i, r in enumerate(refs):
        bid, e = find_edge(st.bodies, r)
        body = st.bodies[bid]
        owners.add(bid)
        sides = [f for f, _ in body.faces() if any(e.IsSame(q) for q in features.edges_of_face(f))]
        name = (r.get("e") or [""])[0]
        face = cq.Face(next((f for f in sides if name in body.names_of(f)), sides[0]))
        if p.get("other") and len(sides) > 1:
            face = cq.Face(next(f for f in sides if not f.IsSame(face.wrapped)))
        E = cq.Edge(e.Oriented(TopAbs_FORWARD))
        n = 1 if E.geomType() == "LINE" and face.geomType() == "PLANE" or E.geomType() == "LINE" and way is not None else 32
        P, Q = [], []
        for k in range(n + 1):
            m = E.positionAt(k / n)
            u, nrm = E.tangentAt(k / n).normalized(), face.normalAt(m)
            w = nrm.cross(u).normalized()
            if k == 0:  # out of the face
                eps = 1e-3 * max(1.0, E.Length() / 100)
                t = E.positionAt(0.5)
                h = face.normalAt(t).cross(E.tangentAt(0.5)).normalized()
                out = -1 if face.distance(cq.Vertex.makeVertex(*(t + h * eps).toTuple())) < face.distance(cq.Vertex.makeVertex(*(t - h * eps).toTuple())) else 1
            w = w * out
            g = way if way is not None else nrm if kind == "up" else w
            if lean and way is None:
                a, b = (nrm, w) if kind == "up" else (w, nrm)
                g = a * math.cos(lean) + b * math.sin(lean)
            elif lean:
                side = w - way * w.dot(way)
                g = way * math.cos(lean) + (side.normalized() if side.Length > 1e-6 else side) * math.sin(lean)
            P.append(m)
            Q.append(m + g * d)
        if n == 1:
            far = cq.Edge.makeLine(*Q)
        else:
            shut = E.IsClosed()
            far = cq.Edge.makeSpline(Q[:-1] if shut else Q, periodic=shut)
        f = cq.Face.makeRuledSurface(E, far)
        made.append(f.wrapped)
        extra.append((f.wrapped, f"{fid}/{i}"))
    if p.get("join"):
        if len(owners) != 1 or not is_sheet(st.bodies[next(iter(owners))]):
            raise ValueError("Uzatma yalnızca bir yüzey gövdesinin kenarlarında birleştirilir")
        bid = next(iter(owners))
        body = st.bodies[bid]
        s, shape = sewn([body.shape, *made], 1e-3)
        if len(cq.Shape.cast(shape).Shells()) != 1:
            raise ValueError("Uzatılan parça yüzeye dikilemedi")
        st.bodies[bid] = carry(History(s), [body], shape, fid, [(s.Modified(f) if s.IsModified(f) else f, n) for f, n in extra])
        st.gone[fid] = bid
        return
    s, shape = sewn(made, 1e-3) if len(made) > 1 else (None, made[0])
    st.put(fid, carry(History(s), [], shape, fid, [(s.Modified(f) if s.IsModified(f) else f, n) for f, n in extra]) if s else Body(shape, {1: (extra[0][1],)}, fid))


def make_midsurf(st, fid, p):
    """The sheet halfway through a thin part, from the faces of one of its sides."""
    from evaluate import behind
    found = [find_face(st.bodies, r) for r in p.get("refs") or []]
    if not found:
        raise ValueError("Parçanın bir yanındaki yüzleri seçin")
    if len({b for b, _ in found}) > 1:
        raise ValueError("Yüzler aynı gövdede olmalı")
    bid, t = found[0][0], features.num(p, "t")
    if t <= 0:
        T = [behind(st.bodies[bid], f) for _, f in found]
        t = sorted(T)[len(T) // 2]
        if max(T) - min(T) > 0.02 * t:
            st.errors.append({"id": fid, "message": f"Et kalınlığı her yerde aynı değil ({min(T):.4g} ile {max(T):.4g} mm); {t:.4g} mm alındı", "warn": True})
    make_offsurf(st, fid, {"refs": p["refs"], "d": t / 2, "flip": 1})
    st.bars.pop(fid, None)
    if p.get("hide", 1):
        st.bodies.pop(bid, None)


def make_replace(st, fid, p):
    """A flat face of a solid goes on, or back, to a sheet or another face."""
    if not p.get("face") or not p.get("to"):
        raise ValueError("Değişecek yüzü ve yerine geçecek yüzeyi seçin")
    bid, face = find_face(st.bodies, p["face"])
    body = st.bodies[bid]
    n = face_normal(face)
    if n is None or not body.cq().Solids():
        raise ValueError("Değişecek yüz, katının düz bir yüzü olmalı")
    n = n[0]
    other, tool = tool_shape(st, {"tool": p["to"]}, body)
    if other == bid:
        raise ValueError("Yüz kendi gövdesiyle değiştirilemez")
    t = cq.Shape.cast(tool)
    R = body.cq().BoundingBox().DiagonalLength + max(v.Center().sub(cq.Face(face).Center()).Length for v in t.Vertices()) if other else 2 * body.cq().BoundingBox().DiagonalLength
    b = BRepPrimAPI_MakePrism(face, gp_Vec(*(n * R).toTuple()))
    long = boolean("add", body, [carry(b, [], solid(b.Shape()), fid, [])], fid)
    cut = BRepAlgoAPI_Splitter()
    cut.SetArguments(listed([long.shape]))
    cut.SetTools(listed([tool]))
    cut.Build()
    parts = cq.Shape.cast(cut.Shape()).Solids() if cut.IsDone() else []
    if len(parts) < 2:
        raise ValueError("Yeni yüzey, yüzün uzantısını boydan boya geçmiyor; yüzeyi büyütün")
    far = max((v.Center().dot(n) for q in parts for v in q.Vertices()))
    low = [q for q in parts if max(v.Center().dot(n) for v in q.Vertices()) < far - 1e-6]
    if not low:
        raise ValueError("Yüz bu yüzeye kadar uzatılamadı")
    whole = carry(cut, [long], cut.Shape(), fid)
    one = max(low, key=lambda q: q.Volume())
    st.bodies[bid] = Body(one.wrapped, _nearest_names(Body(one.wrapped), whole), fid)
    st.gone[fid] = bid
    if p.get("hide", 1) and other:
        st.bodies.pop(other, None)
