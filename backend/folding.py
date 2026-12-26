"""Bending a sheet along lines drawn on it, closing its corners, and making a sheet out of a solid."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_Transform
from OCP.BRepLib import BRepLib
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.Geom import Geom_CylindricalSurface
from OCP.gp import gp_Ax1, gp_Ax3, gp_Pnt2d, gp_Trsf, gp_Vec

import features
from kernel import Body, Frame, boolean, carry, edges_of_face, face_normal, find_edge, find_face, solid, transformed
from shapes import laid
from sheet import is_flat, thickness_at


class Rolled:
    """A strip lying in the XY plane rolled up over its y: y = 0 stays, len is where the bend ends."""

    def __init__(self, c, d, start, n):
        self.ax, self.n = gp_Ax3(c.toPnt(), d.toDir(), start.toDir()), n

    def edge(self, curve, r):
        g = curve.Copy()
        for i in range(1, g.NbPoles() + 1):
            z = g.Pole(i)
            g.SetPole(i, gp_Pnt2d(z.Y() / self.n, z.X()))
        surf = Geom_CylindricalSurface(self.ax, r)
        e = BRepBuilderAPI_MakeEdge(g, surf).Edge()
        BRepLib.BuildCurve3d_s(e)
        return e, surf


def pieces(body, fid):
    """The solids of a body as bodies of their own, faces keeping their names."""
    out = []
    for s in body.cq().Solids():
        b = Body(s.wrapped, fid=fid)
        for i, (f, _) in enumerate(list(b.faces())):
            b.names[i] = body.names_of(f) or b.names[i]
        out.append(b)
    return out


def folded(body, P, n, w, angle, r, t, k, fid, span=None):
    """Bends what lies on the side w of a line through P, on the flat side with normal n, towards n (or away from it).
    span: only these stretches of the line, [(from, to)] measured from P."""
    if angle < 0:
        P, n, angle = P - n * t, n * -1, -angle
    a = math.radians(angle)
    neutral = r + k * t
    wide, d = a * neutral, w.cross(n)
    start = P - w * (wide / 2)
    plane = Frame(start.toTuple(), n.toTuple(), d.toTuple())  # x along the line, y across it
    far = 4 * body.cq().BoundingBox().DiagonalLength + 100
    mid = body.cq().BoundingBox().center
    x0 = (mid - start).dot(d)
    band = [cq.Face.makeFromWires(cq.Wire.makePolygon([plane.at(x, y) for x, y in ((lo, 0), (hi, 0), (hi, wide), (lo, wide))], close=True)) for lo, hi in span or [(x0 - far, x0 + far)]]
    S = []
    for f, _ in body.faces():
        q = face_normal(f) if is_flat(f) else None
        if q and q[0].dot(n) > 1 - 1e-9 and abs((q[1] - P).dot(n)) < 1e-6:
            S += [g for b in band for g in cq.Face(f).intersect(b).Faces() if g.Area() > 1e-9]
    if not S:
        raise ValueError("Büküm çizgisi sacın düz yüzünden geçmiyor")
    slabs = [Body(cq.Shape.cast(BRepPrimAPI_MakePrism(g.wrapped, gp_Vec(*(n * -t).toTuple())).Shape()).wrapped, fid=fid) for g in S]
    rest = boolean("cut", body, slabs, fid)
    if rest is None or abs(body.volume() - rest.volume() - sum(g.Area() for g in S) * t) > 1e-3 * t * sum(g.Area() for g in S):
        raise ValueError("Büküm bölgesi sacın düz yerinde kalmalı; delik veya başka bir büküm kenarına değiyor olabilir")
    turn = gp_Trsf()
    turn.SetRotation(gp_Ax1((start + n * r).toPnt(), d.toDir()), a)
    back = gp_Trsf()
    back.SetTranslation(gp_Vec(*(w * -wide).toTuple()))
    turn.Multiply(back)
    still, moving = [], []
    for q in pieces(rest, fid):
        s = q.cq()
        near = [min(s.distance(e) for g in S for e in g.Edges() if all(abs(plane.local(v)[1] - y) < 1e-6 for v in (e.startPoint(), e.endPoint()))) for y in (0, wide)]
        if min(near) > 1e-5:
            raise ValueError("Büküm çizgisi sacı temiz ayırmıyor")
        if max(near) < 1e-5:
            raise ValueError("Çizgi sacı ikiye ayırmıyor; büküm yerinin iki ucu da kenara veya boşluğa çıkmalı")
        (still if near[0] < near[1] else moving).append(q)
    if not still or not moving:
        raise ValueError("Büküm çizgisi sacın kenarına çok yakın")
    way, bends = Rolled(start + n * r, d, n * -1, neutral), []
    inverse = plane.trsf().Inverted()
    for i, g in enumerate(S):
        X = [plane.local(e.positionAt(q / 8))[0] for e in g.Edges() for q in range(9)]
        lo, hi = min(X), max(X)
        P0, P1 = plane.at(lo, 0), plane.at(hi, 0)
        sec = cq.Face.makeFromWires(cq.Wire.makePolygon([P0, P1, P1 - n * t, P0 - n * t], close=True))
        one = BRepPrimAPI_MakeRevol(sec.wrapped, gp_Ax1((start + n * r).toPnt(), d.toDir()), a, True)
        b = carry(one, [], solid(one.Shape()), f"{fid}/{i}", [])
        for q, (f, _) in enumerate(list(b.faces())):
            if not is_flat(f):
                b.names[q] = (f"{fid}/{i}/bend/{'in' if abs(BRepAdaptor_Surface(f).Cylinder().Radius() - r) < 1e-9 else 'out'}",)
        # holes and slanted ends: what the strip lacks of a full rectangle is rolled up too and taken away
        full, off = cq.Face.makeFromWires(cq.Wire.makePolygon([(lo, 0), (hi, 0), (hi, wide), (lo, wide)], close=True)), []
        flat = cq.Shape.cast(BRepBuilderAPI_Transform(g.wrapped, inverse, True).Shape())
        if full.Area() - g.Area() > 1e-6:
            for m, h in enumerate(q for q in full.cut(flat).Faces() if q.Area() > 1e-7):
                w_ = h.outerWire()
                off.append(laid(w_, [f"{m}.{q}" for q in range(len(w_.Edges()))], way, r, r + t, f"{fid}/{i}"))
        b = boolean("cut", b, off, fid) if off else b
        bends.append(b)
    out = boolean("add", still[0], [*still[1:], *bends, *(transformed(q, turn) for q in moving)], fid)
    if len(out.cq().Solids()) != 1:
        raise ValueError("Büküm parçayı bir arada tutmadı")
    return out


def spot(st, p):
    """The flat face that was chosen, the point on it that stays, and the sheet: (body id, face, point, normal, thickness)"""
    if not p.get("face"):
        raise ValueError("Sacın yerinde kalacak düz yüzü seçilmemiş")
    bid, face = find_face(st.bodies, p["face"])
    if not is_flat(face):
        raise ValueError("Sacın düz bir yüzünü seçin")
    n, o = face_normal(face)
    q = cq.Vector(*p["fix"]) if p.get("fix") else cq.Face(face).Center()
    return bid, q - n * (q - o).dot(n), n, thickness_at(st.bodies[bid], face)


def lines_on(st, p, o, n):
    """The straight lines of a sketch dropped onto the face: [(point, direction)]"""
    sk = st.sketch(p["sketch"])
    fr = sk["frame"]
    if abs(fr.n.dot(n)) < 1 - 1e-6:
        raise ValueError("Büküm çizgisi, bükülecek düz yüze paralel bir taslakta olmalı")
    L = []
    for c in sk["curves"]:
        if c["t"] != "line":
            raise ValueError("Büküm taslağında yalnızca düz çizgiler olabilir")
        a, b = (fr.at(*c[e]) for e in ("p1", "p2"))
        a, b = (q - n * (q - o).dot(n) for q in (a, b))
        L.append((a, (b - a).normalized(), (a + b) * 0.5))
    if not L:
        raise ValueError("Büküm için taslağa düz bir çizgi çizin")
    return L


def away(line, stay, n):
    """The direction in the face, square to a line, that leads away from the point that stays."""
    a, u, _ = line
    w = n.cross(u).normalized()
    s = (stay - a).dot(w)
    if abs(s) < 1e-6:
        raise ValueError("Yerinde kalacak taraf belli değil; yüze çizginin bir yanından tıklayın")
    return w * (-1 if s > 0 else 1)


def in_order(L, stay, n):
    """Lines farther out come first, while the sheet around them still lies flat."""
    ways = [(q, away(q, stay, n)) for q in L]
    out = []
    while ways:
        for i, (q, w) in enumerate(ways):
            if not any((m[2] - q[2]).dot(w) > 1e-6 and (q[2] - m[2]).dot(v) <= 1e-6 for j, (m, v) in enumerate(ways) if j != i):
                out.append(ways.pop(i))
                break
        else:
            raise ValueError("Büküm çizgileri birbirini kesiyor")
    return out


def make_sketch_bend(st, fid, p):
    bid, stay, n, t = spot(st, p)
    a, r, k = features.num(p, "angle", 90), features.positive(p, "r", 2, "Büküm yarıçapı"), features.num(p, "k", 0.44)
    if not 0 < abs(a) <= 180:
        raise ValueError("Büküm açısı 0 ile 180 derece arasında olmalı")
    a = -a if p.get("flip") else a
    body = st.bodies[bid]
    for i, (line, w) in enumerate(in_order(lines_on(st, p, stay, n), stay, n)):
        shift = math.radians(abs(a)) * (r + k * t) / 2 if p.get("pos") == "after" else 0
        body = folded(body, line[0] + w * shift, n, w, a, r, t, k, f"{fid}/{i}")
    st.bodies[bid] = body
    st.gone[fid] = bid


def make_jog(st, fid, p):
    """Two bends the opposite way: the sheet goes on at another height."""
    bid, stay, n, t = spot(st, p)
    a, r, k = features.positive(p, "angle", 90, "Açı"), features.positive(p, "r", 2, "Büküm yarıçapı"), features.num(p, "k", 0.44)
    h = features.positive(p, "h", 10, "Yükseklik")
    if a > 90:
        raise ValueError("Basamak açısı en çok 90 derece olabilir")
    q = math.radians(a)
    rise = (2 * r + t) * (1 - math.cos(q))
    slope = (h - rise) / math.sin(q)
    if slope < -1e-9:
        raise ValueError(f"Bu açı ve yarıçapla basamak en az {rise:.4g} mm olmalı")
    L = lines_on(st, p, stay, n)
    if len(L) != 1:
        raise ValueError("Basamak için taslakta tek bir düz çizgi olmalı")
    w = away(L[0], stay, n)
    apart = max(slope, 1e-3) + q * (r + k * t)
    s = -1 if p.get("flip") else 1
    body = folded(st.bodies[bid], L[0][0] + w * apart, n, w, -a * s, r, t, k, f"{fid}/1")
    st.bodies[bid] = folded(body, L[0][0], n, w, a * s, r, t, k, f"{fid}/0")
    st.gone[fid] = bid


# ---------- corners ----------

def wall_of(body, face):
    """The two broad sides of the flat piece whose narrow end was picked: [(normal, point, face)]"""
    around = []
    for e in edges_of_face(face):
        for f, _ in body.faces():
            if not f.IsSame(face) and is_flat(f) and any(e.IsSame(x) for x in edges_of_face(f)):
                around.append((cq.Face(f).Area(), f))
    n = face_normal(face)[0]
    broad = [(*face_normal(f), f) for _, f in sorted(around, key=lambda q: -q[0]) if abs(face_normal(f)[0].dot(n)) < 1e-6]
    for i, a in enumerate(broad):
        for b in broad[i + 1:]:
            if a[0].dot(b[0]) < -1 + 1e-6:
                return a, b
    raise ValueError("Bükülmüş kenarın yanındaki dar yüzü seçin")


def make_corner(st, fid, p):
    """Lengthens two flanges until they close the corner between them."""
    refs = p.get("refs") or []
    if len(refs) != 2:
        raise ValueError("Köşeyi yapan iki dar uç yüzünü seçin")
    (bid, A), (other, B) = (find_face(st.bodies, r) for r in refs)
    if bid != other or not is_flat(A) or not is_flat(B):
        raise ValueError("Aynı sacın iki düz uç yüzünü seçin")
    body, gap, kind = st.bodies[bid], features.num(p, "gap", 0.1), p.get("kind", "over")
    if gap <= 0:
        raise ValueError("Boşluk sıfırdan büyük olmalı; yoksa iki kenar birbirine yapışır")
    if kind == "under":
        A, B = B, A
    tools = []
    for face, mate, whole in ((A, B, kind != "open"), (B, A, False)):
        n, o = face_normal(face)
        if abs(abs(wall_of(body, mate)[0][0].dot(n)) - 1) > 1e-6:
            raise ValueError("Köşe kapatma, birbirine dik iki kenar arasında çalışır")
        D = [(q - o).dot(n) for _, q, _ in wall_of(body, mate)]
        d = max(D) if whole else min(D) - gap
        if d <= 1e-6:
            raise ValueError("Kenarlar zaten birbirine değiyor")
        tools.append(stretched(body, face, d, f"{fid}/{len(tools)}"))
    out = boolean("add", body, tools, fid)
    st.bodies[bid] = out
    st.gone[fid] = bid


def stretched(body, face, d, key):
    """What makes a bent wall longer by d at one of its narrow ends: only its straight part, not the bend below it."""
    n = face_normal(face)[0]
    own = wall_of(body, face)
    up = n.cross(own[0][0]).normalized()
    V = [[v.Center().dot(up) for v in cq.Face(q[2]).Vertices()] for q in own]
    lo, hi = max(min(q) for q in V), min(max(q) for q in V)
    c, far = cq.Face(face).Center(), 1e3 + body.cq().BoundingBox().DiagonalLength
    c = c - up * c.dot(up)
    side = own[0][0] * far
    end = cq.Face(face).intersect(cq.Face.makeFromWires(cq.Wire.makePolygon([c + up * lo - side, c + up * hi - side, c + up * hi + side, c + up * lo + side], close=True)))
    if not end.Faces():
        raise ValueError("Bükülmüş kenarın dar uç yüzünü seçin")
    b = BRepPrimAPI_MakePrism(end.Faces()[0].wrapped, gp_Vec(*(n * d).toTuple()))
    return carry(b, [], solid(b.Shape()), key, [])


# ---------- a solid made into a sheet ----------

def make_convert(st, fid, p):
    """Faces of a solid that hang together over the chosen edges become a bent sheet; the other corners are left open."""
    if not p.get("face"):
        raise ValueError("Yerinde kalacak düz yüzü seçin")
    bid, first = find_face(st.bodies, p["face"])
    body = st.bodies[bid]
    t, r, gap = features.positive(p, "t", 2, "Sac kalınlığı"), features.positive(p, "r", 2, "Büküm yarıçapı"), features.num(p, "gap", 0.5)
    folds = []
    for ref in p.get("refs") or []:
        b, e = find_edge(st.bodies, ref)
        if b != bid or cq.Edge(e).geomType() != "LINE":
            raise ValueError("Büküm olacak kenarlar aynı gövdenin düz kenarları olmalı")
        folds.append(e)
    if not is_flat(first):
        raise ValueError("Yerinde kalacak yüz düz olmalı")
    converted(st, fid, bid, first, folds, t, r, gap, 1 if p.get("out") else -1)


def converted(st, fid, bid, first, folds, t, r, gap, side):
    """side: where the metal goes, seen from the faces."""
    body = st.bodies[bid]
    faces = [f for f, _ in body.faces()]
    used, queue, joints = [first], [first], []
    left = list(folds)
    while queue:
        f = queue.pop(0)
        for e in list(left):
            if any(e.IsSame(q) for q in edges_of_face(f)):
                g = next(x for x in faces if not x.IsSame(f) and any(e.IsSame(q) for q in edges_of_face(x)))
                if not is_flat(g):
                    raise ValueError("Büküm kenarının iki yanındaki yüzler düz olmalı")
                if any(g.IsSame(x) for x in used):
                    raise ValueError("Seçilen kenarlar kapalı bir halka yapıyor; sac bir yerden açık kalmalı")
                left.remove(e)
                used.append(g)
                queue.append(g)
                joints.append((e, f, g))
    if left:
        raise ValueError("Seçilen bir büküm kenarı, sabit yüze bağlı değil")
    cut = {i: [] for i in range(len(used))}  # what is taken off along the edges of each face: (edge, width)
    at = lambda f: next(i for i, x in enumerate(used) if x.IsSame(f))  # noqa: E731
    info = []
    for e, f, g in joints:
        n1, n2, E = face_normal(f)[0], face_normal(g)[0], cq.Edge(e)
        m, u = E.positionAt(0.5), E.tangentAt(0.5).normalized()
        w1, w2 = inwards(f, m, u), inwards(g, m, u)
        q = n1.getAngle(n2)
        if q < 1e-4:
            raise ValueError("Büküm kenarının iki yanı aynı düzlemde")
        convex = w2.dot(n1) < 0
        # the metal lies behind the faces: the picked side is the outer one of a convex bend
        inner = (r + t if convex else r) if side < 0 else (r if convex else r + t)
        back = inner * math.tan(q / 2)
        cut[at(f)].append((e, back))
        cut[at(g)].append((e, back))
        info.append((e, f, g, n1, w1, w2, q, convex, inner, back, u, m))
    for i, f in enumerate(used):  # corners that are not bent are opened
        for e in edges_of_face(f):
            if any(e.IsSame(x) for x, *_ in joints):
                continue
            for j, g in enumerate(used):
                if j != i and any(e.IsSame(x) for x in edges_of_face(g)):
                    cut[i].append((e, (t if side < 0 else 0) * (1 if i > j else 0) + gap / 2 if side < 0 else gap / 2))
    plates, tops = [], []
    for i, f in enumerate(used):
        n = face_normal(f)[0]
        g = cq.Face(f)
        for e, w in cut[i]:
            if w <= 1e-9:
                continue
            E = cq.Edge(e)
            if E.geomType() != "LINE":
                raise ValueError("Açılacak köşe kenarları düz olmalı")
            u, m = E.tangentAt(0.5).normalized(), E.positionAt(0.5)
            v, far = inwards(f, m, u), 2 * E.Length() + 4 * w
            strip = cq.Face.makeFromWires(cq.Wire.makePolygon([m - u * far - v * far, m + u * far - v * far, m + u * far + v * w, m - u * far + v * w], close=True))
            hit = [x for x in g.cut(strip).Faces()]
            if not hit:
                raise ValueError("Bir yüz, büküm yarıçapına göre çok dar")
            g = max(hit, key=lambda x: x.Area())
        tops.append(g)
        b = BRepPrimAPI_MakePrism(g.wrapped, gp_Vec(*(n * t * side).toTuple()))
        old = body.names_of(f)
        plates.append(carry(b, [], solid(b.Shape()), f"{fid}/{i}", [(g.wrapped, old[0] if old else f"{fid}/{i}/top"), (b.LastShape(), f"{fid}/{i}/back")]))
    for k, (e, f, g, n1, w1, w2, q, convex, inner, back, u, m) in enumerate(info):
        spans = []
        for face, w in ((f, w1), (g, w2)):  # where the trimmed plates still reach the bend
            S = [(x.positionAt(i) - m).dot(u) for x in tops[at(face)].Edges() if x.geomType() == "LINE" and abs((x.positionAt(0.5) - m).dot(w) - back) < 1e-6 and abs(x.tangentAt(0.5).dot(u)) > 1 - 1e-6 for i in (0, 1)]
            if not S:
                raise ValueError("Büküm kenarı boydan boya kesilmiş")
            spans.append((min(S), max(S)))
        lo, hi = max(s[0] for s in spans), min(s[1] for s in spans)
        if hi - lo < 1e-6:
            raise ValueError("Bükümün iki yanı karşı karşıya gelmiyor")
        p0 = m + w1 * back
        sec = cq.Face.makeFromWires(cq.Wire.makePolygon([p0 + u * lo, p0 + u * hi, p0 + u * hi + n1 * t * side, p0 + u * lo + n1 * t * side], close=True))
        c = p0 + n1 * (-inner if convex else inner)
        d = w1 * -1
        ax = d.cross(n1 * (-1 if convex else 1))
        b = BRepPrimAPI_MakeRevol(sec.wrapped, gp_Ax1(c.toPnt(), ax.toDir()), q, True)
        plates.append(carry(b, [], solid(b.Shape()), f"{fid}/b{k}", []))
    out = boolean("add", plates[0], plates[1:], fid)
    if len(out.cq().Solids()) != 1:
        raise ValueError("Sac tek parça çıkmadı")
    st.bodies[bid] = out
    st.gone[fid] = bid


def inwards(face, m, u):
    """Into a flat face from the middle of one of its edges."""
    n = face_normal(face)[0]
    w = n.cross(u).normalized()
    f = cq.Face(face)
    return w if f.distance(cq.Vertex.makeVertex(*(m + w * 1e-3).toTuple())) < f.distance(cq.Vertex.makeVertex(*(m - w * 1e-3).toTuple())) else w * -1
