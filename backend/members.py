"""Structural members: a section run along lines, joined at the corners, with end caps, gussets and the cut list.

Every line gives a body of its own. Where two members meet they are mitred or one stops at the other; a member that meets
more than one, or that ends in the middle of another, stops at each of them.
"""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepBuilderAPI import BRepBuilderAPI_RightCorner, BRepBuilderAPI_Transform
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakePipeShell
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.GeomAbs import GeomAbs_Circle, GeomAbs_Line, GeomAbs_Plane
from OCP.gp import gp_Vec

import features
from kernel import Body, Frame, boolean, carry, face_normal, find_edge, find_face, solid

NEAR = 1e-4
Z = cq.Vector(0, 0, 1)


class Bar:
    """One line of the path: p → q, with the section's own directions x and y at its start."""

    def __init__(self, p, q, d0, d1, up, edge, group):
        self.p, self.q, self.d0, self.d1, self.up, self.edge, self.group = p, q, d0, d1, up, edge, group
        self.cuts, self.more, self.straight = {0: [], 1: []}, [0.0, 0.0], edge is None

    def flip(self):
        self.p, self.q, self.d0, self.d1 = self.q, self.p, self.d1 * -1, self.d0 * -1

    def frame(self, a, off):
        """The plane of the section at the start; the point of the section that follows the line comes to lie on it."""
        d = self.d0
        up = self.up - d * self.up.dot(d)
        if up.Length < 1e-6:
            up = Z - d * Z.dot(d) if abs(d.z) < 0.9 else cq.Vector(0, 1, 0) - d * d.y
        f = Frame(self.p.toTuple(), d.toTuple())
        y = up.normalized()
        x = y.cross(d)
        c, s = math.cos(a), math.sin(a)
        f.x, f.y = x * c + y * s, y * c - x * s
        f.o = f.o - f.x * off[0] - f.y * off[1]
        return f


def lines(st, p):
    """The lines to follow, from sketches, model edges or one straight length."""
    out = []

    def add(edge, up, group):
        c = BRepAdaptor_Curve(edge.wrapped)
        a, b = edge.positionAt(0), edge.positionAt(1)
        d0, d1 = edge.tangentAt(0).normalized(), edge.tangentAt(1).normalized()
        if c.GetType() == GeomAbs_Line:
            if (b - a).Length < 1e-6:
                return
            d = (b - a).normalized()
            out.append(Bar(a, b, d, d, up, None, group))
        elif edge.IsClosed() and c.GetType() != GeomAbs_Circle:
            raise ValueError("Kapalı bir eğri boyunca profil döşenemez; eğriyi parçalara bölün")
        else:
            out.append(Bar(a, b, d0, d1, up, edge, group))

    for i, sid in enumerate(p.get("paths") or []):
        if sid in st.paths:
            for e in st.paths[sid]["wire"].Edges():
                add(e, Z, f"s{i}")
            continue
        sk = st.sketch(sid)
        for c in sk["curves"]:
            add(cq.Edge(features.placed(features.curve_edge(c), sk["frame"]).wrapped), sk["frame"].n, f"s{i}")
    refs = [cq.Edge(find_edge(st.bodies, r)[1]) for r in p.get("refs") or []]
    for e in refs:
        add(e, Z, "e")
    if p.get("base"):
        f = st.frame(p["base"])
        a, h = f.at(features.num(p, "u"), features.num(p, "v")), features.positive(p, "h", 500, "Boy")
        d = f.n * (-1 if p.get("flip") else 1)
        out.append(Bar(a, a + d * h, d, d, f.y, None, "b"))
    if not out:
        raise ValueError("Profilin izleyeceği çizgi yok; taslağa çizgi çizin veya kenar seçin")
    return out


def ordered(bars):
    """Turns the lines head to tail, so that a section with sides keeps the same side outward along a run."""
    left, run = list(bars), []
    while left:
        b = left.pop(0)
        run.append(b)
        for end, tail in ((b, True), (b, False)):
            at = end.q if tail else end.p
            while True:
                n = next((c for c in left if c.group == end.group and min((c.p - at).Length, (c.q - at).Length) < NEAR), None)
                if n is None:
                    break
                if ((n.p - at).Length > NEAR) == tail:
                    n.flip()
                left.remove(n)
                run.append(n)
                at = n.q if tail else n.p
    return bars


def meet(bars, pts, a, off, kind):
    """Finds the planes that end each member. pts: outer points of the section."""
    spread = {}
    for b in bars:
        f = b.frame(a, off)
        spread[id(b)] = [f.x * (x - off[0]) + f.y * (y - off[1]) for x, y in pts]

    def reach(b, w):
        return max(q.dot(w) for q in spread[id(b)])

    def stop(b, end, other, d_other):
        """b ends where `other` begins: at the side of it that b comes from."""
        away = (b.d0 if end == 0 else b.d1 * -1)  # from the joint into b
        w = away - d_other * away.dot(d_other)
        if w.Length < 0.05:
            return False
        w = w.normalized()
        at = b.p if end == 0 else b.q
        b.cuts[end].append((at + w * reach(other, w), w * -1))
        return True

    nodes = []
    for b in bars:
        for end, at in ((0, b.p), (1, b.q)):
            n = next((n for n in nodes if (n[0] - at).Length < NEAR), None)
            if n is None:
                nodes.append(n := (at, []))
            n[1].append((b, end))
    crowded = False
    for at, ends in nodes:
        if len(ends) == 1:
            b, end = ends[0]
            for o in bars:  # ends in the middle of another
                if o is not b and o.straight:
                    s = (at - o.p).dot(o.d0)
                    if NEAR < s < (o.q - o.p).Length - NEAR and (o.p + o.d0 * s - at).Length < NEAR:
                        stop(b, end, o, o.d0)
            continue
        if kind == "none":
            continue
        dirs = [(b.d0 if e == 0 else b.d1 * -1) for b, e in ends]
        done = []
        for i, (b, e) in enumerate(ends):
            if not b.straight:
                done.append(i)
                continue
            for j in list(done):
                o, oe = ends[j]
                turn = dirs[i].dot(dirs[j])
                if turn < -1 + 1e-6:  # runs straight on
                    continue
                if not o.straight:
                    crowded = crowded or turn > -1 + 1e-3
                    continue
                if turn > 1 - 1e-6:
                    raise ValueError("Aynı yerde iki çizgi üst üste geliyor")
                first = len(done) == 1 and b.group == o.group
                if first and kind == "miter":
                    w = (dirs[i] - dirs[j]).normalized()  # from o's side to b's
                    b.cuts[e].append((at, w * -1))
                    o.cuts[oe].append((at, w))
                else:
                    through, s, se = (b, o, oe) if first and kind == "butt2" else (o, b, e)
                    stop(s, se, through, through.d0)
                    if first:  # the one that runs through covers the end of the other
                        te = oe if through is o else e
                        out = (through.d0 * -1) if te == 0 else through.d1
                        side = out - s.d0 * out.dot(s.d0)
                        if side.Length > 0.05:
                            u = side.normalized()
                            through.cuts[te].append((at + u * reach(s, u), u))
            done.append(i)
    return crowded


def between(section, bar, a, off, pts, key, x0, x1):
    """One member, cut to its planes. section: [(outer wire, [inner wires])]"""
    f = bar.frame(a, off)
    if not bar.straight:
        parts = []
        path = cq.Wire.assembleEdges([bar.edge])

        def pipe(w):
            b = BRepOffsetAPI_MakePipeShell(path.wrapped)
            if bar.edge.geomType() == "CIRCLE":
                b.SetMode(bar.edge.normal().toDir())
            b.SetTransitionMode(BRepBuilderAPI_RightCorner)
            b.Add(w.wrapped, False, False)
            b.Build()
            if not b.IsDone() or not b.MakeSolid():
                raise ValueError("Profil bu yay boyunca bükülemedi; yayı büyütün")
            return carry(b, [], solid(b.Shape()), key, [(b.FirstShape(), f"{key}/start"), (b.LastShape(), f"{key}/end")])

        for outer, inner in section["loops"]:
            body, holes = pipe(features.placed(outer, f)), [pipe(features.placed(w, f)) for w in inner]
            parts.append(boolean("cut", body, holes, key) if holes else body)
        return parts[0]
    P = [f.at(x, y) for x, y in pts]
    L, ext = (bar.q - bar.p).Length, [x0, x1]
    for end in (0, 1):
        out = bar.d0 * (1 if end else -1)
        base = bar.q if end else bar.p
        for o, n in bar.cuts[end]:
            k = out.dot(n)
            if k > 0.02:  # how far the farthest edge of the section has to run to reach the plane
                ext[end] = max(ext[end], max((o - q).dot(n) / k for q in (c + bar.d0 * (base - c).dot(bar.d0) for c in P)))
    start = Frame((f.o - bar.d0 * ext[0]).toTuple(), bar.d0.toTuple())
    start.x, start.y = f.x, f.y
    faces = [(cq.Face.makeFromWires(features.placed(o, start), [features.placed(w, start) for w in i])) for o, i in section["loops"]]
    named = [(face.wrapped, features.named_edges(face, section["curves"], start)) for face in faces]
    body = features.prism(named, bar.d0 * (L + ext[0] + ext[1]), key)
    size = 4 * (max(abs(v) for q in pts for v in q) + math.hypot(*off) + 1)
    for end in (0, 1):
        for i, (o, n) in enumerate(bar.cuts[end]):
            R = size + 2 * ext[end] + 10
            tool = BRepPrimAPI_MakePrism(cq.Face.makePlane(2 * R, 2 * R, o, n).wrapped, gp_Vec(*(n * (R + ext[end])).toTuple()))
            cut = Body(tool.Shape(), None, key, f"j{end}{i}_")
            cut.names = [(f"{key}/joint{end}{i or ''}",)] * len(cut.names)
            new = boolean("cut", body, [cut], key)
            if new is None:
                raise ValueError("Çizgilerden biri profile göre çok kısa; köşede yer kalmıyor")
            body = new
    return body


def make_member(st, fid, p):
    curves = (p.get("sec") or {}).get("curves") or []
    if not curves:
        raise ValueError("Profil seçilmemiş veya kesiti boş")
    section = {"curves": curves, "loops": features.loops({"curves": curves})}
    if len(section["loops"]) != 1:
        raise ValueError("Profil kesiti tek parça olmalı; birden çok ayrı şekil var")
    outer = section["loops"][0][0]
    pts = [e.positionAt(i / 8).toTuple()[:2] for e in outer.Edges() for i in range(8)]
    xs, ys = [q[0] for q in pts], [q[1] for q in pts]
    x0, x1, y0, y1 = min(xs), max(xs), min(ys), max(ys)
    at = p.get("at") or "c"
    if at == "g":
        g = cq.Face.makeFromWires(outer, section["loops"][0][1]).Center()
        off = (g.x, g.y)
    else:
        off = (x0 if "l" in at else x1 if "r" in at else (x0 + x1) / 2, y0 if "b" in at else y1 if "t" in at else (y0 + y1) / 2)
    a = math.radians(features.num(p, "angle"))
    bars = ordered(lines(st, p))
    if len(bars) > 400:
        raise ValueError("Bir seferde en çok 400 çizgiye profil döşenebilir")
    crowded = meet(bars, pts, a, off, p.get("corner") or "miter")
    e0, e1 = features.num(p, "e0"), features.num(p, "e1")
    made = [between(section, b, a, off, pts, f"{fid}/{i}", max(0, e0), max(0, e1)) for i, b in enumerate(bars)]
    for i, (b, m) in enumerate(zip(bars, made)):
        bid = fid if i == 0 else f"{fid}.{i}"
        st.bodies[bid] = m
        st.bars[bid] = {"d": b.d0.toTuple(), "name": (p.get("sec") or {}).get("name") or "", "l": None if b.straight else round(b.edge.Length(), 3)}
    st.tools[fid] = (made, "new", None)
    if crowded:
        st.errors.append({"id": fid, "message": "Yay ile çizginin köşeli birleştiği yer kesilmedi; araya teğet geçiş koyun", "warn": True})


def cut_row(body, bar):
    """Length and end angles of a member as it is now: {name, l, a0, a1}. The angle is how far an end is off square."""
    if bar.get("l"):
        return {"name": bar["name"], "l": bar["l"], "a0": 0, "a1": 0, "bent": True}
    d = cq.Vector(*bar["d"])
    box = cq.Shape.cast(BRepBuilderAPI_Transform(body.shape, Frame((0, 0, 0), d.toTuple()).trsf().Inverted(), True).Shape()).BoundingBox()
    out = {"name": bar["name"], "l": round(box.zlen, 2)}
    best = {0: (0, 0), 1: (0, 0)}
    for q, _ in body.faces():
        if BRepAdaptor_Surface(q).GetType() != GeomAbs_Plane:
            continue
        k = face_normal(q)[0].dot(d)
        if abs(k) > 0.05:
            area, end = cq.Shape.cast(q).Area(), int(k > 0)
            near = abs(cq.Shape.cast(q).Center().dot(d) - (box.zmax if end else box.zmin)) < 0.25 * out["l"] + 1e-6
            if near and area > best[end][0]:
                best[end] = (area, math.degrees(math.acos(min(1, abs(k)))))
    return {**out, "a0": round(best[0][1], 2), "a1": round(best[1][1], 2)}


# ---------- caps and gussets ----------

def make_endcap(st, fid, p):
    """A plate that closes each chosen end of a hollow member."""
    refs, t, d = p.get("refs") or [], features.positive(p, "t", 3, "Kalınlık"), features.num(p, "inset")
    if not refs:
        raise ValueError("Kapatılacak uç yüzleri seçilmemiş")
    made = []
    for i, r in enumerate(refs):
        bid, face = find_face(st.bodies, r)
        if BRepAdaptor_Surface(face).GetType() != GeomAbs_Plane:
            raise ValueError("Kapak için düz bir uç yüzü seçin")
        n, _ = face_normal(face)
        w = cq.Face(face).outerWire()
        if abs(d) > 1e-9:
            L = sorted((q for s in (d, -d) for q in _offset(w, s)), key=lambda q: cq.Face.makeFromWires(q).Area())
            if not L:
                raise ValueError("Kapak bu kadar küçültülemez")
            w = L[0] if d > 0 else L[-1]
        plate = cq.Face.makeFromWires(w)
        if p.get("inside"):  # the member gets shorter by the plate
            b = BRepPrimAPI_MakePrism(cq.Face.makeFromWires(cq.Face(face).outerWire()).wrapped, gp_Vec(*(n * -t).toTuple()))
            rest = boolean("cut", st.bodies[bid], [Body(solid(b.Shape()), fid=f"{fid}/{i}", tag="c")], fid)
            if rest is None:
                raise ValueError("Kapak profilden kalın")
            st.bodies[bid] = rest
        b = BRepPrimAPI_MakePrism(plate.wrapped, gp_Vec(*(n * (-t if p.get("inside") else t)).toTuple()))
        key = f"{fid}/{i}"
        made.append(carry(b, [], solid(b.Shape()), key, [(b.FirstShape(), f"{key}/start"), (b.LastShape(), f"{key}/end")]))
    _put(st, fid, made)


def _offset(w, d):
    try:
        return w.offset2D(d)
    except Exception:
        return []


def _put(st, fid, made):
    for i, m in enumerate(made):
        st.bodies[fid if i == 0 else f"{fid}.{i}"] = m
    st.tools[fid] = (made, "new", None)


def make_gusset(st, fid, p):
    """A plate in the corner between two flat faces."""
    refs = p.get("refs") or []
    if len(refs) != 2:
        raise ValueError("Berkitme için köşeyi yapan iki düz yüz seçin")
    F = [cq.Face(find_face(st.bodies, r)[1]) for r in refs]
    if any(f.geomType() != "PLANE" for f in F):
        raise ValueError("Berkitme için düz yüzler seçin")
    (n1, o1), (n2, o2) = (face_normal(f.wrapped) for f in F)
    line = n1.cross(n2)
    if line.Length < 0.05:
        raise ValueError("Bu iki yüz birbirine paralel; köşe yapmıyor")
    k = n1.dot(n2)
    c1, c2 = o1.dot(n1), o2.dot(n2)
    on = (n1 * (c1 - c2 * k) + n2 * (c2 - c1 * k)) * (1 / (1 - k * k))
    u = line.normalized()
    span = [[v.dot(u) for v in (cq.Vector(*q.toTuple()) for q in f.Vertices())] for f in F]
    lo, hi = max(min(s) for s in span), min(max(s) for s in span)
    if hi - lo < 1e-6:
        raise ValueError("Bu iki yüz karşı karşıya gelmiyor")
    # along each face, away from the other
    w1, w2 = (n2 - n1 * k).normalized(), (n1 - n2 * k).normalized()
    t, a, b = features.positive(p, "t", 6, "Kalınlık"), features.positive(p, "a", 50, "Birinci kenar"), features.positive(p, "b", 50, "İkinci kenar")
    c, e = features.num(p, "c"), features.num(p, "e")
    if c < 0 or c >= min(a, b) or e < 0 or e >= min(a, b):
        raise ValueError("Köşe payı ve uç yüksekliği kenarlardan küçük olmalı")
    mid = (lo + hi) / 2 + features.num(p, "shift")
    pos = p.get("pos", "mid")
    s = {"mid": mid - t / 2, "lo": lo + features.num(p, "shift"), "hi": hi - t - features.num(p, "shift")}[pos]
    at = on + u * (s - on.dot(u))
    P = [at + w1 * c, at + w1 * a] + ([at + w1 * a + w2 * e, at + w2 * b + w1 * e] if e else []) + [at + w2 * b] + ([at + w2 * c] if c else [])
    f = cq.Face.makeFromWires(cq.Wire.makePolygon(P, close=True))
    m = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(u * t).toTuple()))
    st.put(fid, carry(m, [], solid(m.Shape()), fid, [(m.FirstShape(), f"{fid}/start"), (m.LastShape(), f"{fid}/end")]))
