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


def profile(p):
    """The section of a member: (section, outer points, offset of the point that follows the line, turn)"""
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
    return section, pts, off, math.radians(features.num(p, "angle"))


def make_member(st, fid, p):
    section, pts, off, a = profile(p)
    bars = ordered(lines(st, p))
    if len(bars) > 400:
        raise ValueError("Bir seferde en çok 400 çizgiye profil döşenebilir")
    crowded = meet(bars, pts, a, off, p.get("corner") or "miter")
    e0, e1 = features.num(p, "e0"), features.num(p, "e1")
    made = [between(section, b, a, off, pts, f"{fid}/{i}", max(0, e0), max(0, e1)) for i, b in enumerate(bars)]
    for i, (b, m) in enumerate(zip(bars, made)):
        bid = fid if i == 0 else f"{fid}.{i}"
        st.bodies[bid] = m
        st.bars[bid] = {"d": b.d0.toTuple(), "name": (p.get("sec") or {}).get("name") or "", "l": None if b.straight else round(b.edge.Length(), 3), "p": b.p.toTuple(), "q": b.q.toTuple()}
    st.tools[fid] = (made, "new", None)
    if crowded:
        st.errors.append({"id": fid, "message": "Yay ile çizginin köşeli birleştiği yer kesilmedi; araya teğet geçiş koyun", "warn": True})


def make_subs(st, fid, p):
    """Members between members: crossbars at even distances or where a plane cuts, fitted to the sides they meet."""
    ids = []
    for r in p.get("refs") or []:
        bid, _ = find_face(st.bodies, r)
        if bid not in st.bars or st.bars[bid].get("l"):
            raise ValueError("Ara eleman yalnızca düz profiller arasına konur; bir profilin yüzünü seçin")
        if bid not in ids:
            ids.append(bid)
    if len(ids) < 2:
        raise ValueError("Aralarına eleman konacak en az iki ayrı profil seçin")
    section, pts, off, a = profile(p)
    plane = st.frame(p["plane"]) if p.get("plane") else None
    n, s0, s1 = max(1, round(features.num(p, "n", 3))), features.num(p, "s0"), features.num(p, "s1")
    if n * (len(ids) - 1) > 400:
        raise ValueError("Bir seferde en çok 400 eleman konabilir")
    made, bars = [], []
    for one, two in zip(ids, ids[1:]):
        A, B = ([cq.Vector(*st.bars[i][k]) for k in "pq"] for i in (one, two))
        da, db = (A[1] - A[0]), (B[1] - B[0])
        if da.dot(db) < 0:
            B, db = B[::-1], db * -1
        la, u = da.Length, da.normalized()
        across = B[0] + db * 0.5 - A[0] - da * 0.5
        up = u.cross(across)
        if up.Length < 1e-6:
            raise ValueError("Seçilen iki profil aynı doğru üzerinde")
        up = up.normalized()
        up = up * (-1 if max((up.x, up.y, up.z), key=abs) < 0 else 1)
        if plane:
            P = []
            for e, d in ((A, da), (B, db)):
                k = d.dot(plane.n)
                s = (plane.o - e[0]).dot(plane.n) / k if abs(k) > 1e-9 else -1
                if not -1e-9 <= s <= 1 + 1e-9:
                    raise ValueError("Seçilen düzlem profillerden birini kesmiyor")
                P.append(e[0] + d * s)
            spots = [tuple(P)]
        else:
            if s0 + s1 > la + 1e-9 or s0 < 0 or s1 < 0:
                raise ValueError("Uç boşlukları profilden uzun")
            S = [s0 + (la - s0 - s1) * (i / (n - 1) if n > 1 else 0.5) for i in range(n)]
            spots = [(A[0] + u * s, B[0] + db * (s / la) if p.get("way") == "fan" else B[0] + db * ((A[0] + u * s - B[0]).dot(u) / db.dot(u))) for s in S]
        hosts = [st.bodies[one], st.bodies[two]]
        for c, d in spots:
            bar = Bar(c, d, (d - c).normalized(), (d - c).normalized(), up, None, "s")
            f = bar.frame(a, off)
            if p.get("level") in ("top", "bottom"):  # the same height as the first of the two
                side = up * (1 if p["level"] == "top" else -1)
                V = [q.dot(side) for q in hosts[0].cq().tessellate(0.02, 0.1)[0]]
                mine = max(f.at(x, y).dot(side) for x, y in pts)
                bar.p, bar.q = (q + side * (max(V) - mine) for q in (c, d))
            key = f"{fid}/{len(made)}"
            if p.get("trim") == "flat":  # flat ends that touch, instead of ends that follow the shape
                for end, (e, d_) in enumerate(((A, da), (B, db))):
                    v = bar.d0 * (-1 if end else 1)
                    w = v - d_ * (v.dot(d_) / d_.dot(d_))
                    if w.Length < 0.05:
                        raise ValueError("Ara eleman profile neredeyse paralel; düz kesilemez")
                    w = w.normalized()
                    far = max((q - e[0]).dot(w) for q in hosts[end].cq().tessellate(0.02, 0.1)[0])
                    at = bar.q if end else bar.p
                    bar.cuts[end].append((at + w * (far - (at - e[0]).dot(w)), w * -1))
            body = between(section, bar, a, off, pts, key, 0, 0)
            rest = body if p.get("trim") == "flat" else boolean("cut", body, hosts, key)
            if rest is None:
                raise ValueError("Bu profiller arasında elemana yer yok")
            big = max(rest.cq().Solids(), key=lambda q: q.Volume())
            out = Body(big.wrapped, fid=key)
            for i, (q, _) in enumerate(list(out.faces())):
                out.names[i] = rest.names_of(q) or out.names[i]
            made.append(out)
            bars.append(bar)
    for i, (m, b) in enumerate(zip(made, bars)):
        bid = fid if i == 0 else f"{fid}.{i}"
        st.bodies[bid] = m
        st.bars[bid] = {"d": b.d0.toTuple(), "name": (p.get("sec") or {}).get("name") or "", "l": None, "p": b.p.toTuple(), "q": b.q.toTuple()}
    st.tools[fid] = (made, "new", None)


def make_baseplate(st, fid, p):
    """A plate with bolt holes on the end of a member, such as a foot plate or a bolted end plate."""
    refs, t = p.get("refs") or [], features.positive(p, "t", 10, "Kalınlık")
    w, h = features.positive(p, "w", 200, "En"), features.positive(p, "h", 200, "Boy")
    d, ex, ey = features.num(p, "d", 18), features.num(p, "ex", 35), features.num(p, "ey", 35)
    nx, ny = max(1, round(features.num(p, "nx", 2))), max(1, round(features.num(p, "ny", 2)))
    if not refs:
        raise ValueError("Levha konacak uç yüzü seçilmemiş")
    if nx * ny > 400:
        raise ValueError("Delik sayısı çok büyük")
    if d > 0 and (min(ex, ey) < d / 2 or 2 * ex > w + 1e-9 or 2 * ey > h + 1e-9):
        raise ValueError("Delikler levhaya sığmıyor; kenar uzaklığını veya çapı değiştirin")
    made = []
    for i, r in enumerate(refs):
        bid, face = find_face(st.bodies, r)
        if BRepAdaptor_Surface(face).GetType() != GeomAbs_Plane:
            raise ValueError("Düz bir uç yüzü seçin")
        n, _ = face_normal(face)
        F, key = cq.Face(face), f"{fid}/{i}"
        # straight with the section: along its longest straight edge
        E = [e for e in F.Edges() if e.geomType() == "LINE"]
        x = max(E, key=lambda e: e.Length()).tangentAt(0) if E else (cq.Vector(1, 0, 0) if abs(n.x) < 0.9 else cq.Vector(0, 1, 0))
        fr = Frame((0, 0, 0), n.toTuple(), (x - n * x.dot(n)).toTuple())
        V = [fr.local(q) for e in F.outerWire().Edges() for q in (e.positionAt(k / 8) for k in range(9))]
        u, v = ((min(q[k] for q in V) + max(q[k] for q in V)) / 2 for k in (0, 1))
        fr.o = fr.at(u + features.num(p, "u"), v + features.num(p, "v"), V[0][2])
        turn = math.radians(features.num(p, "angle"))
        fr.x, fr.y = fr.x * math.cos(turn) + fr.y * math.sin(turn), fr.y * math.cos(turn) - fr.x * math.sin(turn)
        if p.get("inside"):
            b = BRepPrimAPI_MakePrism(cq.Face.makeFromWires(F.outerWire()).wrapped, gp_Vec(*(n * -t).toTuple()))
            rest = boolean("cut", st.bodies[bid], [Body(solid(b.Shape()), fid=key, tag="c")], fid)
            if rest is None:
                raise ValueError("Levha profilden kalın")
            st.bodies[bid] = rest
            fr.o = fr.o - n * t
        outline = cq.Face.makeFromWires(cq.Wire.makePolygon([fr.at(a * w / 2, b * h / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))], close=True))
        b = BRepPrimAPI_MakePrism(outline.wrapped, gp_Vec(*(n * t).toTuple()))
        plate = carry(b, [], solid(b.Shape()), key, [(b.FirstShape(), f"{key}/start"), (b.LastShape(), f"{key}/end")])
        if d > 0:
            at = [(a, c) for k, a in enumerate(_row(w / 2 - ex, nx)) for m, c in enumerate(_row(h / 2 - ey, ny)) if k in (0, nx - 1) or m in (0, ny - 1)]
            pin = lambda lo, hi: [Body(cq.Solid.makeCylinder(d / 2, hi - lo, fr.at(a, c, lo), n).wrapped, fid=f"{key}/h{k}") for k, (a, c) in enumerate(at)]  # noqa: E731,B023
            plate = boolean("cut", plate, pin(-1, t + 1), key)
            if p.get("drill"):  # the part the plate lies against
                deep = features.positive(p, "deep", 30, "Delme derinliği")
                for other, body in list(st.bodies.items()):
                    if other != bid and body.cq().Solids() and body.cq().distance(plate.cq()) < 1e-3:
                        cut = boolean("cut", body, pin(t, t + deep), fid)
                        if cut is not None:
                            st.bodies[other] = cut
        made.append(plate)
    _put(st, fid, made)


def _row(half, n):
    return [0.0] if n == 1 else [-half + 2 * half * i / (n - 1) for i in range(n)]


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
