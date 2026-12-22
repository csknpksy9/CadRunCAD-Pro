"""Sheet metal: a plate or a bent strip, flanges on its edges, and the flat pattern.

The flat pattern is read from the shape itself: it starts at one flat face and rolls out what follows it over bends, so holes
cut after bending are in it, and so are parts that came from a file. A bend is as long as its neutral line, which lies k times
the thickness away from the inside.
"""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane
from OCP.gp import gp_Ax1, gp_Vec

import drawing2d
import features
import shaping
from kernel import Body, Frame, boolean, carry, face_normal, find_edge, find_face, solid

MARGIN = 1e-4


def is_flat(face):
    return BRepAdaptor_Surface(face).GetType() == GeomAbs_Plane


# ---------- making ----------

def rounded(chain, r, t, side):
    """Straight lines joined end to end, with an arc at every corner; r is the radius inside the bend. → curves of a sketch"""
    if any(c["t"] != "line" for c, _, _ in chain):
        raise ValueError("Bükümlü sac için yalnızca düz çizgiler çizin; köşeler kendiliğinden bükülür")
    P = []
    for i, (_, a, b) in enumerate(chain):  # the lines may be drawn either way round
        nxt = chain[i + 1][1:] if i + 1 < len(chain) else None
        if nxt and min(math.dist(a, q) for q in nxt) < min(math.dist(b, q) for q in nxt):
            a, b = b, a
        elif not nxt and P and math.dist(b, P[-1]) < math.dist(a, P[-1]):
            a, b = b, a
        P += ([a] if not P else []) + [b]
    out, at = [], P[0]
    for i in range(1, len(P)):
        end, arc = P[i], None
        if i + 1 < len(P):
            d1, d2 = ([(q[k] - p[k]) / math.dist(p, q) for k in (0, 1)] for p, q in ((P[i - 1], P[i]), (P[i], P[i + 1])))
            turn = math.atan2(d1[0] * d2[1] - d1[1] * d2[0], d1[0] * d2[0] + d1[1] * d2[1])
            if abs(turn) > 1e-6:
                if abs(turn) > math.pi - 1e-3:
                    raise ValueError("Çizgi kendi üstüne katlanıyor")
                # the drawn line is the inside of the bend when the metal lies on the outside
                left = turn > 0
                rad = r + t / 2 if side == 0 else r if (side > 0) != left else r + t
                cut = rad * math.tan(abs(turn) / 2)
                end = (P[i][0] - d1[0] * cut, P[i][1] - d1[1] * cut)
                nxt = (P[i][0] + d2[0] * cut, P[i][1] + d2[1] * cut)
                k = 1 if left else -1
                c = (end[0] - d1[1] * rad * k, end[1] + d1[0] * rad * k)
                a0, a1 = (math.atan2(q[1] - c[1], q[0] - c[0]) for q in ((end, nxt) if left else (nxt, end)))
                arc = {"id": f"b{i}", "t": "arc", "c": list(c), "r": rad, "a0": a0, "a1": a1}
        if (end[0] - at[0]) * (P[i][0] - P[i - 1][0]) + (end[1] - at[1]) * (P[i][1] - P[i - 1][1]) < 1e-9:
            raise ValueError("Çizginin bir parçası büküm yarıçapına göre çok kısa")
        out.append({"id": chain[i - 1][0]["id"], "t": "line", "p1": list(at), "p2": list(end)})
        if arc:
            out.append(arc)
            at = nxt
    return out


def make_base(st, fid, p):
    """A closed outline becomes a plate, open straight lines a bent strip."""
    sk, t, r = st.sketch(p["sketch"]), features.positive(p, "t", 2, "Sac kalınlığı"), features.positive(p, "r", 2, "Büküm yarıçapı")
    fr, side = sk["frame"], -1 if p.get("flip") else 1
    ch = features.chains(sk["curves"])
    if ch and all(c for c, _ in ch):
        body = features.prism(features.regions(sk), fr.n * (t * side), fid)
    else:
        if len(ch) != 1:
            raise ValueError("Bükümlü sac için tek ve kesintisiz bir çizgi çizin")
        w = features.positive(p, "w", 50, "Genişlik")
        curves = rounded(ch[0][1], r, t, side)
        fr = fr.moved(-w / 2) if p.get("sym") else fr
        wire = features.placed(cq.Wire.assembleEdges([features.curve_edge(c) for c in curves]), fr)
        # which side the offset takes for its first depends on how the kernel walks the line, so look where the metal went
        (x0, y0), (x1, y1) = curves[0]["p1"], curves[0]["p2"]
        L = math.dist((x0, y0), (x1, y1))
        metal = fr.at((x0 + x1) / 2 - (y1 - y0) / L * side * t / 2, (y0 + y1) / 2 + (x1 - x0) / L * side * t / 2, w / 2)
        for way in (1, -1):
            body = shaping.walls(wire, fr.n * w, t, way, fid, lambda q: features.named_edges(q, curves, fr))
            if body.cq().Solids()[0].isInside(metal, 1e-6):
                break
    st.apply(fid, body, p.get("op", "new"), p.get("target"))


def thickness_at(body, face):
    """How thick the sheet is behind a flat face: the nearest face that looks the other way and lies behind it."""
    n, o = face_normal(face)
    best = None
    for f, _ in body.faces():
        if is_flat(f):
            m, q = face_normal(f)
            d = (o - q).dot(n)
            if m.dot(n) < -1 + 1e-6 and d > 1e-6 and (best is None or d < best) and _over(face, f, n * -d):
                best = d
    if best is None:
        raise ValueError("Bu yüzün arkasında ona paralel bir yüz yok; sac parça değil")
    return best


def _over(a, b, v):
    return cq.Shape.cast(a).moved(cq.Location(v)).distance(cq.Shape.cast(b)) < 1e-6


def _across(face, edge):
    """How wide a flat face is, measured square to one of its edges, and the direction out of the face there."""
    e, f = cq.Edge(edge), cq.Shape.cast(face)
    u, m = e.tangentAt(0.5).normalized(), e.positionAt(0.5)
    w = u.cross(face_normal(face)[0]).normalized()
    S = [(q.positionAt(i / 8) - m).dot(w) for q in f.Edges() for i in range(9)]
    if max(S) > -min(S):  # out of the face, not into it
        w, S = w * -1, [-s for s in S]
    return max(S) - min(S), w


def make_flange(st, fid, p):
    """Bends a strip up along each chosen edge of the plate."""
    h, a = features.positive(p, "h", 20, "Boy"), features.positive(p, "angle", 90, "Açı")
    if a > 180:
        raise ValueError("Büküm açısı en çok 180 derece olabilir")

    def straight(t, r):
        least = (r + t) * math.tan(math.radians(min(a, 90)) / 2)
        if h - least < 1e-6:
            raise ValueError(f"Boy en az {least:.4g} mm olmalı")
        return h - least
    bent_edges(st, fid, p, a, features.positive(p, "r", 2, "Büküm yarıçapı"), straight)


def make_hem(st, fid, p):
    """Folds the edge of a sheet over: flat on itself, with a gap, as a drop or rolled up."""
    kind, h, gap = p.get("kind", "closed"), features.num(p, "h", 8), features.num(p, "gap", 1)
    if kind == "rolled":
        a, r = features.positive(p, "angle", 270, "Açı"), features.positive(p, "r", 3, "Yarıçap")
        if not 180 < a <= 340:
            raise ValueError("Yuvarlak kıvırmada açı 180 ile 340 derece arasında olmalı")
        return bent_edges(st, fid, p, a, r, lambda t, r: 0)
    if h <= 0:
        raise ValueError("Kıvırma boyu sıfırdan büyük olmalı")
    if kind == "drop":  # bent past 180 degrees until the tip meets the sheet
        r = features.positive(p, "r", 2, "Yarıçap")
        if h <= 2 * r:
            raise ValueError("Damla kıvırmada boy, yarıçapın iki katından uzun olmalı")
        # the tip comes to the sheet where r (1 + cos b) = s sin b, with b past 180
        b = 2 * math.atan(r / h) - 1e-4
        return bent_edges(st, fid, p, 180 + math.degrees(b), r, lambda t, r: h)
    if kind == "open" and gap <= 0:
        raise ValueError("Açık kıvırmada boşluk sıfırdan büyük olmalı")
    r = gap / 2 if kind == "open" else 0.005  # not quite closed, or the two layers would melt into one
    bent_edges(st, fid, p, 180, r, lambda t, r: max(h - r - t, 0) or 1e-3)


def notches(p, L, g0, g1, t):
    """Where the plate is cut free beside a flange that is shorter than its edge: [(from, to, depth, round)] along the edge."""
    kind = p.get("relief", "none")
    if kind == "none":
        return []
    w, d = features.num(p, "rw") or max(t / 2, 0.5), features.num(p, "rd") or max(t / 2, 0.5)
    return [(a, b, max(d, w / 2) if kind == "round" else d, kind == "round") for a, b, g in ((max(g0 - w, 0), g0, g0), (L - g1, min(L - g1 + w, L), g1)) if g > 1e-6]


def bent_edges(st, fid, p, a, r, length):
    """Goes on from each chosen edge with a bend and, behind it, a straight piece as long as length(thickness, radius) says."""
    refs = p.get("refs") or []
    if not refs:
        raise ValueError("Bükülecek kenar seçilmemiş")
    done, cuts = {}, {}
    for i, ref in enumerate(refs):
        bid, e = find_edge(st.bodies, ref)
        body, edge = st.bodies[bid], cq.Edge(e)
        if edge.geomType() != "LINE":
            raise ValueError("Yalnızca düz kenarlar bükülür")
        two = [f for f, _ in body.faces() if is_flat(f) and any(e.IsSame(q) for q in features.edges_of_face(f))]
        if len(two) != 2:
            raise ValueError("Sacın düz yüzünün kenarını seçin")
        rim, top = sorted(two, key=lambda f: _across(f, e)[0])
        up, t = face_normal(top)[0], _across(rim, e)[0]
        out = face_normal(rim)[0]
        if abs(up.dot(out)) > 1e-6 or abs(thickness_at(body, top) - t) > 1e-5:
            raise ValueError("Bu kenar sacın boydan boya kalınlığında değil")
        if p.get("flip"):  # down instead of up: the bend turns round the other edge of the rim
            up = up * -1
        straight = length(t, r)
        near = up * t if p.get("flip") else cq.Vector(0, 0, 0)  # a downward bend starts at the far edge of the rim
        p0, p1 = edge.startPoint(), edge.endPoint()
        u, L = (p1 - p0).normalized(), edge.Length()
        g0, g1 = features.num(p, "g0"), features.num(p, "g1")
        if g0 < 0 or g1 < 0 or g0 + g1 >= L - 1e-6:
            raise ValueError("Kenar boşlukları kenardan uzun")
        q0, q1 = p0 + u * g0 + near, p1 - u * g1 + near
        for s0, s1, deep, ball in notches(p, L, g0, g1, t):
            P = [p0 + near + u * s0, p0 + near + u * s1]
            in_ = deep - (s1 - s0) / 2 if ball else deep
            box = [cq.Solid.extrudeLinear(cq.Wire.makePolygon([P[0], P[1], P[1] - out * in_, P[0] - out * in_], close=True), [], up * -t)] if in_ > 1e-6 else []
            if ball:
                box.append(cq.Solid.makeCylinder((s1 - s0) / 2, t, (P[0] + P[1]) * 0.5 - out * in_, up * -1))
            cuts.setdefault(bid, []).extend(Body(q.wrapped, fid=fid, tag="r") for q in box)
        start = cq.Face.makeFromWires(cq.Wire.makePolygon([q0, q1, q1 - up * t, q0 - up * t], close=True))
        c, axis = q0 + up * r, up.cross(out)
        ax = gp_Ax1(c.toPnt(), (axis * -1).toDir())
        key = f"{fid}/{i}"
        bend = BRepPrimAPI_MakeRevol(start.wrapped, ax, math.radians(a), True)
        one = carry(bend, [], solid(bend.Shape()), key, [])
        end = bend.LastShape()
        rad = math.radians(a)
        d = out * math.cos(rad) + up * math.sin(rad)
        parts = [one]
        if straight > 0:
            b = BRepPrimAPI_MakePrism(end, gp_Vec(*(d * straight).toTuple()))
            parts.append(carry(b, [], solid(b.Shape()), key + "w", [(b.LastShape(), f"{key}/end")]))
        _label(parts, key, up, out, rad)
        done.setdefault(bid, []).append(parts)
    for bid, tools in done.items():
        old = st.bodies[bid]
        if cuts.get(bid):
            old = boolean("cut", old, cuts[bid], fid)
        for *_, tool in tools:
            hit = boolean("common", old, [tool], fid)
            if hit and hit.volume() > 1e-6:
                st.errors.append({"id": fid, "message": "Bükülen kenar sacın başka bir yerine giriyor", "warn": True})
                break
        st.bodies[bid] = boolean("add", old, [q for two in tools for q in two], fid)
        st.gone[fid] = bid


def _label(parts, key, up, out, a):
    """in/out: the inside and outside of the bend and of the wall behind it."""
    inside = up * math.cos(a) - out * math.sin(a)
    for body, what in zip(parts, ("bend", "wall")):
        for i, (f, names) in enumerate(list(body.faces())):
            if names[0] == f"{key}/end":
                continue
            s = BRepAdaptor_Surface(f)
            if s.GetType() == GeomAbs_Cylinder:
                rs = [BRepAdaptor_Surface(q).Cylinder().Radius() for q, _ in body.faces() if BRepAdaptor_Surface(q).GetType() == GeomAbs_Cylinder]
                body.names[i] = (f"{key}/{what}/{'in' if s.Cylinder().Radius() <= min(rs) + 1e-9 else 'out'}",)
            elif what == "wall" and abs(face_normal(f)[0].dot(inside)) > 1 - 1e-6:
                body.names[i] = (f"{key}/wall/{'in' if face_normal(f)[0].dot(inside) > 0 else 'out'}",)
            else:
                body.names[i] = (f"{key}/{what}/x{i}",)


# ---------- flat pattern ----------

class Lay:
    """Where the points of one face come to lie in the flat pattern, seen from a line of the face whose place is known."""

    def __init__(self, face, p, u, w, P, U, W, t, k):
        self.face, self.p, self.u, self.w, self.P, self.U, self.W, self.round = face, p, u, w, P, U, W, None
        if not is_flat(face):
            c = BRepAdaptor_Surface(face).Cylinder()
            o, a, r = cq.Vector(c.Axis().Location()), u, c.Radius()
            out = p - o - a * (p - o).dot(a)  # from the axis to the line
            outer = _normal_at(face, p).dot(out) > 0
            n = (r - t if outer else r) + k * t
            if r - (t if outer else 0) < -1e-9:
                raise ValueError("Büküm yarıçapı sac kalınlığından küçük; sac parça değil")
            self.round = (o, out.normalized(), n, r - t if outer else r, outer)

    def at(self, q):
        s = (q - self.p).dot(self.u)
        if self.round is None:
            d = (q - self.p).dot(self.w)
        else:
            o, x, n, *_ = self.round
            v = q - o
            a = math.atan2(v.dot(self.w), v.dot(x))
            d = (a if a > -1e-6 else a + 2 * math.pi) * n
        return (self.P[0] + self.U[0] * s + self.W[0] * d, self.P[1] + self.U[1] * s + self.W[1] * d)

    def edge(self, e):
        e = cq.Edge(e) if not isinstance(e, cq.Edge) else e
        if self.round is None:
            return None
        n = 1 if e.geomType() == "LINE" else 24
        Q = [self.at(e.positionAt(i / n)) for i in range(n + 1)]
        V = [cq.Vector(*q, 0) for q in Q]
        if n > 1 and max(_off(q, Q[0], Q[-1]) for q in Q) < 1e-6 and math.dist(Q[0], Q[-1]) > 1e-6:
            V = [V[0], V[-1]]
        return cq.Edge.makeLine(*V) if len(V) == 2 else cq.Edge.makeSpline(V)

    def flat(self):
        if self.round is None:
            f = Frame(self.p.toTuple(), self.u.cross(self.w).toTuple(), self.u.toTuple())
            back = cq.Shape.cast(BRepBuilderAPI_Transform(self.face, f.trsf().Inverted(), True).Shape())
            g = Frame((*self.P, 0), (0, 0, self.U[0] * self.W[1] - self.U[1] * self.W[0]), (*self.U, 0))
            return cq.Shape.cast(BRepBuilderAPI_Transform(back.wrapped, g.trsf(), True).Shape())
        F = cq.Face(self.face)
        W = [cq.Wire.assembleEdges([self.edge(e) for e in w.Edges()]) for w in [F.outerWire(), *F.innerWires()]]
        return cq.Face.makeFromWires(W[0], W[1:])


def _off(q, a, b):
    L = math.dist(a, b) or 1
    return abs((b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0])) / L


def _normal_at(face, p):
    return cq.Face(face).normalAt(p)


def unfold(body, face, k=0.44):
    """→ (flat faces in the XY plane, thickness, bends [{p1, p2, angle, r, up}])"""
    if not is_flat(face):
        raise ValueError("Açınımda sabit kalacak düz bir yüz seçin")
    t = thickness_at(body, face)
    n, _ = face_normal(face)
    fr = Frame(cq.Shape.cast(face).Center().toTuple(), n.toTuple())
    first = Lay(face, fr.o, fr.x, fr.n.cross(fr.x), (0, 0), (1, 0), (0, 1), t, k)
    lays, bends, queue, rows = {body.map.FindIndex(face): first}, [], [first], body.edges()
    faces = {body.map.FindIndex(f): f for f, _ in body.faces()}
    near = {}
    for i, f in faces.items():
        for e in features.edges_of_face(f):
            for j, (x, *_) in enumerate(rows):
                if e.IsSame(x):
                    near.setdefault(j, []).append(i)
    by = {}
    for j, two in near.items():
        if len(two) == 2:
            for a, b in (two, two[::-1]):
                by.setdefault(a, []).append((j, b))
    while queue:
        lay = queue.pop(0)
        me = body.map.FindIndex(lay.face)
        for j, other in by.get(me, []):
            g = faces[other]
            s = BRepAdaptor_Surface(g).GetType()
            if other in lays:
                continue
            e = cq.Edge(rows[j][0])
            m = e.positionAt(0.5)
            if (_normal_at(lay.face, m) - _normal_at(g, m)).Length > 1e-3:
                continue
            if s not in (GeomAbs_Plane, GeomAbs_Cylinder) or e.geomType() != "LINE":
                raise ValueError("Yalnızca düz kenarlı silindirik bükümler açılabilir; konik veya çift eğrili yüz var")
            u = e.tangentAt(0.5).normalized()
            w = _normal_at(g, m).cross(u).normalized()
            if _dist(g, m + w * 1e-3) > _dist(g, m - w * 1e-3):
                w = w * -1
            A, B = lay.at(m), lay.at(m + u)
            U = (B[0] - A[0], B[1] - A[1])
            # the pattern keeps being seen from the same side
            sign = 1 if u.cross(w).dot(_normal_at(g, m)) > 0 else -1
            W = (-U[1] * sign, U[0] * sign)
            new = lays[other] = Lay(g, m, u, w, A, U, W, t, k)
            queue.append(new)
            if new.round:
                bends.append(_bend(new, e))
    return [q.flat() for q in lays.values()], t, bends


def _dist(face, p):
    return cq.Shape.cast(face).distance(cq.Vertex.makeVertex(*p.toTuple()))


def _bend(lay, start):
    P = [lay.at(e.positionAt(i / 4)) for e in cq.Face(lay.face).Edges() for i in range(5)]
    far = max((q[0] - lay.P[0]) * lay.W[0] + (q[1] - lay.P[1]) * lay.W[1] for q in P)
    S = [(q[0] - lay.P[0]) * lay.U[0] + (q[1] - lay.P[1]) * lay.U[1] for q in P]
    ends = [[round(lay.P[i] + lay.U[i] * s + lay.W[i] * far / 2, 6) + 0.0 for i in (0, 1)] for s in (min(S), max(S))]
    *_, n, r, outer = lay.round
    return {"p1": ends[0], "p2": ends[1], "angle": round(math.degrees(far / n), 4), "r": round(r, 6), "up": not outer}


def whole(faces):
    """The flat faces as one outline, with no lines left where they met."""
    solids = [cq.Shape.cast(BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(0, 0, 1)).Shape()) for f in faces]
    one = solids[0].fuse(*solids[1:]).clean() if len(solids) > 1 else solids[0]
    low = [f for f in one.Faces() if f.BoundingBox().zmax < 0.5]
    if len(low) != 1:
        raise ValueError("Açınım tek parça çıkmadı")
    return low[0]


def pattern(st, p):
    bid, face = find_face(st.bodies, p.get("face") or {"f": None})
    faces, t, bends = unfold(st.bodies[bid], face, features.num(p, "k", 0.44))
    f = whole(faces)
    if abs(f.Area() - sum(q.Area() for q in faces)) > 1e-4 * f.Area():
        raise ValueError("Açınım kendi üstüne biniyor; bu parça tek sacdan bükülemez")
    return bid, f, t, bends


def drawing(st, p):
    """The flat pattern as 2D curves: {curves, bends, t, w, h}"""
    _, f, t, bends = pattern(st, p)
    bb = f.BoundingBox()
    return {"curves": [c for c in (drawing2d.flat(e.wrapped) for e in f.Edges()) if c], "bends": bends, "t": round(t, 6), "w": round(bb.xlen, 4), "h": round(bb.ylen, 4)}


def make_flat(st, fid, p):
    """Shows the part unbent, lying where its fixed face is."""
    bid, f, t, _ = pattern(st, p)
    face = find_face(st.bodies, p["face"])[1]
    n, _ = face_normal(face)
    fr = Frame(cq.Shape.cast(face).Center().toTuple(), n.toTuple())
    b = BRepPrimAPI_MakePrism(features.placed(f, fr).wrapped, gp_Vec(*(n * -t).toTuple()))
    st.bodies[bid] = Body(solid(b.Shape()), fid=fid)
    st.gone[fid] = bid
