"""Sheet metal that is unbent, worked on and bent again; tabs, mitred and swept flanges, ripped corners, and cuts square to the sheet."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepBuilderAPI import BRepBuilderAPI_RightCorner
from OCP.BRepOffsetAPI import BRepOffsetAPI_MakePipeShell
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.BRepTools import BRepTools
from OCP.GeomAbs import GeomAbs_Cylinder
from OCP.TopTools import TopTools_IndexedMapOfShape
from OCP.gp import gp_Ax1, gp_Trsf, gp_Vec

import features
import folding
import shaping
import sheet
from kernel import Body, Frame, boolean, carry, edges_of_face, face_normal, find_edge, find_face, solid, transformed
from shapes import laid
from sheet import is_flat, thickness_at


def flat_solid(P, v, fid="", tag="x"):
    """A polygon raised by v as a body."""
    f = cq.Face.makeFromWires(cq.Wire.makePolygon(P, close=True))
    return Body(solid(BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*v.toTuple())).Shape()), fid=fid, tag=tag)


def in_one_piece(body, why):
    if body is None or len(body.cq().Solids()) != 1:
        raise ValueError(why)
    return body


def sheet_face(st, p, fr):
    """The flat face of a sheet that a sketch lies on: (body id, face, normal, point, thickness)"""
    if p.get("face"):
        bid, f = find_face(st.bodies, p["face"])
        if not is_flat(f):
            raise ValueError("Sacın düz bir yüzünü seçin")
        if abs(face_normal(f)[0].dot(fr.n)) < 1 - 1e-6:
            raise ValueError("Taslak sacın yüzüne paralel olmalı")
        return bid, f, *face_normal(f), thickness_at(st.bodies[bid], f)
    best = None
    for bid, b in st.bodies.items():
        for f, _ in b.faces():
            if is_flat(f):
                n, o = face_normal(f)
                if abs(n.dot(fr.n)) > 1 - 1e-6 and abs((o - fr.o).dot(fr.n)) < 1e-5:
                    a = cq.Face(f).Area()
                    if best is None or a > best[0]:
                        best = (a, bid, f, n, o)
    if best is None:
        raise ValueError("Taslağı sacın düz yüzüne çizin")
    _, bid, f, n, o = best
    return bid, f, n, o, thickness_at(st.bodies[bid], f)


# ---------- tab ----------

def make_tab(st, fid, p):
    """A closed outline on a face of the sheet becomes more sheet of the same thickness."""
    sk = st.sketch(p["sketch"])
    bid, _, n, o, t = sheet_face(st, p, sk["frame"])
    shift = (o - sk["frame"].o).dot(sk["frame"].n)
    tool = features.prism(features.regions(sk, shift), n * -t, fid)
    old = st.bodies[bid]
    new = boolean("add", old, [tool], fid)
    if len(new.cq().Solids()) > len(old.cq().Solids()):
        raise ValueError("Sekme saca değmiyor; şekli sacın kenarına bindirin veya kenarından başlatın")
    if new.volume() - old.volume() < 1e-6:
        raise ValueError("Şekil bütünüyle sacın içinde kalıyor; sekme bir şey eklemiyor")
    st.tools[fid] = ([tool], "add", bid)
    st.bodies[bid] = new
    st.gone[fid] = bid


# ---------- flanges with a profile ----------

def ready_profile(p, t):
    """The inside line of an L, C or Z flange, starting from the edge of the sheet."""
    a, h, kind = math.radians(features.positive(p, "angle", 90, "Açı")), features.positive(p, "h", 20, "Boy"), p.get("kind", "L")
    if a >= math.radians(179):
        raise ValueError("Çevresel flanşta açı 180 dereceden küçük olmalı")
    first, w = t * math.tan(a / 2), 0 if kind == "L" else features.positive(p, "w", 10, "Dönüş boyu")
    q = math.pi / 2
    L = h - first - (t if kind == "C" else 0)
    if L <= 0:
        raise ValueError("Boy bu kalınlık için çok kısa")
    P = [(0, 0), (L * math.cos(a), L * math.sin(a))]
    if kind in ("C", "Z"):
        b, m = (a + q, w - t) if kind == "C" else (a - q, w)
        if m <= 0:
            raise ValueError("Dönüş boyu bu kalınlık için çok kısa")
        P.append((P[1][0] + m * math.cos(b), P[1][1] + m * math.sin(b)))
    return P, -1


def drawn_profile(st, p, corner, up, out, u, t):
    """An open line sketched square to the edge, seen from the edge: x out of the sheet, y up."""
    sk = st.sketch(p["sketch"])
    if abs(sk["frame"].n.dot(u)) < 1 - 1e-5:
        raise ValueError("Profil taslağı seçilen ilk kenara dik bir düzlemde olmalı")
    ch = features.chains(sk["curves"])
    if len(ch) != 1 or ch[0][0] or any(c["t"] != "line" for c, *_ in ch[0][1]):
        raise ValueError("Profil taslağında tek, açık ve düz çizgilerden oluşan bir şekil olmalı; köşeler kendiliğinden bükülür")
    P = []
    for c, a, b in ch[0][1]:
        a, b = (sk["frame"].at(*(c[k] if q is None else q)) for q, k in ((a, "p1"), (b, "p2")))
        P.append([((q - corner).dot(out), (q - corner).dot(up)) for q in (a, b)])
    P = [P[0][0], *(q[1] for q in P)] if len(P) == 1 or min(math.dist(P[0][1], q) for q in P[1]) < 1e-4 else [P[0][1], P[0][0], *(q[1] for q in P[1:])]
    for i in range(1, len(P) - 1):  # each line goes on from the one before it
        if any(math.dist(P[i], q) < 1e-6 for q in P[i + 1:i + 2]):
            raise ValueError("Profil taslağının çizgileri uç uca gelmiyor")
    on = lambda q: min(abs(q[1]), abs(q[1] + t))  # noqa: E731
    if on(P[-1]) + abs(P[-1][0]) < on(P[0]) + abs(P[0][0]):
        P = P[::-1]
    if on(P[0]) > 1e-3:
        raise ValueError("Profil çizgisi sacın kenarından başlamalı")
    return P, -1 if abs(P[0][1]) < 1e-3 else 1


def ordered(E):
    """Neighbouring edges one after another: [(edge, start, end)], the end of each being the start of the next, and whether they close."""
    rest, out = [(e, cq.Edge(e).startPoint(), cq.Edge(e).endPoint()) for e in E], []
    near = lambda a, b: (a - b).Length < 1e-5  # noqa: E731
    out.append(rest.pop(0))
    while rest:
        for i, (e, a, b) in enumerate(rest):
            if near(a, out[-1][2]) or near(b, out[-1][2]):
                out.append((e, a, b) if near(a, out[-1][2]) else (e, b, a))
            elif near(a, out[0][1]) or near(b, out[0][1]):
                out.insert(0, (e, a, b) if near(b, out[0][1]) else (e, b, a))
            else:
                continue
            rest.pop(i)
            break
        else:
            raise ValueError("Çevresel flanşın kenarları birbirini izlemeli")
    return out, len(out) > 2 and near(out[-1][2], out[0][1])


def profile_wall(curves, t, side, o, u, out, up, ends, key):
    """A bent wall along an edge from o in direction u. Its ends are square to the sheet: where a corner is halved, the side
    of the sheet that has less room decides, so that both sides unfold to the same outline."""
    (lo, down), (hi, more) = ends
    first = lambda X: lo + max(x * down for x in X)  # noqa: E731
    final = lambda X: hi + min(x * more for x in X)  # noqa: E731
    at = lambda x, y, s: o + out * x + up * y + u * s  # noqa: E731
    parts = []
    for c in curves:
        name = f"{key}/{c['id']}"
        if c["t"] == "line":
            (x0, y0), (x1, y1) = c["p1"], c["p2"]
            L = math.dist((x0, y0), (x1, y1))
            mx, my = -(y1 - y0) / L * side * t, (x1 - x0) / L * side * t
            S = [(x, y, first((x, x + mx)), final((x, x + mx))) for x, y in ((x0, y0), (x1, y1))]
            if any(q[3] - q[2] < 1e-6 for q in S):
                raise ValueError("Profil bu köşeye sığmıyor; dönüş boyunu kısaltın")
            f = cq.Face.makeFromWires(cq.Wire.makePolygon([at(S[0][0], S[0][1], S[0][2]), at(S[0][0], S[0][1], S[0][3]), at(S[1][0], S[1][1], S[1][3]), at(S[1][0], S[1][1], S[1][2])], close=True))
            b = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(out * mx + up * my).toTuple()))
            parts.append(carry(b, [], solid(b.Shape()), name, [(b.FirstShape(), f"{key}/s/{c['id']}"), (b.LastShape(), f"{key}/s/{c['id']}-")]))
            continue
        cx, cy, a0, a1 = *c["c"], c["a0"], c["a1"]
        a1 += 2 * math.pi * math.ceil((a0 - a1) / (2 * math.pi)) if a1 <= a0 else 0
        # the drawn line is the inner side of a bend to the side away from the metal
        inner = c["inner"]
        r0 = c["r"] if inner else c["r"] - t
        w = out.cross(up)
        way, turn = folding.Rolled(at(cx, cy, 0), w, out * math.cos(a0) + up * math.sin(a0), 1), 1 if w.dot(u) > 0 else -1
        stops = [a0, *(q for q in (math.pi / 2 * k for k in range(-9, 10)) if k_odd(q) and a0 + 1e-6 < q < a1 - 1e-6), a1]
        for k, (b0, b1) in enumerate(zip(stops, stops[1:])):
            A = [b0 + (b1 - b0) * q / 12 for q in range(13)]
            X = [(cx + r0 * math.cos(q), cx + (r0 + t) * math.cos(q)) for q in A]
            P, Q = ([cq.Vector(g(x) * turn, q - a0, 0) for x, q in zip(X, A)] for g in (first, final))
            if any((q.x - v.x) * turn < 1e-6 for v, q in zip(P, Q)):
                raise ValueError("Profil bu köşeye sığmıyor; dönüş boyunu kısaltın")
            line = lambda V, straight: cq.Edge.makeLine(V[0], V[-1]) if straight else cq.Edge.makeSpline(V)  # noqa: E731
            wire = cq.Wire.assembleEdges([cq.Edge.makeLine(P[0], Q[0]), line(Q, abs(more) < 1e-9), cq.Edge.makeLine(Q[-1], P[-1]), line(P[::-1], abs(down) < 1e-9)])
            b = laid(wire, ["x0", "x1", "x2", "x3"], way, r0, r0 + t, name)
            near, far = (f"{key}/s/{c['id']}", f"{key}/s/{c['id']}-")[:: 1 if inner else -1]
            b.names = [(near,) if q == (f"{name}/start",) else (far,) if q == (f"{name}/end",) else q for q in b.names]
            parts.append(b)
    return in_one_piece(boolean("add", parts[0], parts[1:], key) if len(parts) > 1 else parts[0], "Profil tek parça çıkmadı")


def k_odd(a):
    """Whether an angle points straight up or down."""
    return abs(math.cos(a)) < 1e-9


def make_miter(st, fid, p):
    """One profile along neighbouring edges of a sheet, its corners cut at the half angle."""
    refs, r, gap = p.get("refs") or [], features.positive(p, "r", 2, "Büküm yarıçapı"), features.num(p, "gap", 0.25)
    if not refs:
        raise ValueError("Flanşın izleyeceği kenarlar seçilmemiş")
    if gap <= 0:
        raise ValueError("Köşe boşluğu sıfırdan büyük olmalı; yoksa komşu kenarlar birbirine yapışır")
    found = [find_edge(st.bodies, q) for q in refs]
    bid = found[0][0]
    if any(b != bid for b, _ in found):
        raise ValueError("Kenarların hepsi aynı sacda olmalı")
    body, (chain, ring) = st.bodies[bid], ordered([e for _, e in found])
    if any(cq.Edge(e).geomType() != "LINE" for e, *_ in chain):
        raise ValueError("Yalnızca düz kenarlar bükülür")
    rims = [sheet.rim_of(body, e) for e, *_ in chain]
    up, _, t = rims[0]
    if any((q[0] - up).Length > 1e-6 for q in rims):
        raise ValueError("Kenarların hepsi sacın aynı yüzünde olmalı")
    first = next(i for i, (e, *_) in enumerate(chain) if e.IsSame(found[0][1]))
    low = up * 0
    if p.get("flip") and not p.get("sketch"):  # downwards: seen from the other face
        low, up = up * -t, up * -1
    A, B, out = chain[first][1], chain[first][2], rims[first][1]
    P, side = drawn_profile(st, p, A, up, out, (B - A).normalized(), t) if p.get("sketch") else ready_profile(p, t)
    y = P[0][1]
    big = 1e3 * (r + t) + 1e3
    line = [(P[0][0] - big, y), *P]
    if len(P) < 2 or (abs(P[1][1] - y) < 1e-6 and len(P) == 2):
        raise ValueError("Profilde büküm yok")
    curves = sheet.rounded([({"id": f"{i}", "t": "line"}, line[i], line[i + 1]) for i in range(len(line) - 1)], r, t, side)
    start = next(c for c in curves if c["t"] == "line")["p2"][0]  # where the sheet begins to bend
    pos = p.get("pos", "out")
    over = t if side < 0 else 0
    move = 0 if p.get("sketch") else {"out": -start, "inside": -over - P[0][0], "outside": -P[0][0]}[pos]
    trim = max(-(start + move), 0)
    shift = lambda q: [q[0] + move, q[1]]  # noqa: E731
    C = []
    for i, c in enumerate(curves):
        if c["t"] == "arc":  # a bend turns away from the metal on its inner side
            (x0, y0), (x1, y1) = curves[i - 1]["p1"], curves[i - 1]["p2"]
            c["inner"] = ((x1 - x0) * (c["c"][1] - y1) - (y1 - y0) * (c["c"][0] - x1) > 0) == (side < 0)
        c = {**c, **{k: shift(c[k]) for k in ("p1", "p2", "c") if k in c}}
        if c["t"] == "line" and c["p1"][0] < -big / 2:
            if c["p2"][0] < 1e-9:
                continue  # the sheet itself
            c["p1"] = [0.0, y]
        C.append(c)
    tools, cuts, n = [], [], len(chain)
    for i, ((e, a, b), (_, out, _)) in enumerate(zip(chain, rims)):
        u, L = (b - a).normalized(), (b - a).Length
        g0, g1 = features.num(p, "g0") if i == 0 and not ring else 0, features.num(p, "g1") if i == n - 1 and not ring else 0
        if g0 < 0 or g1 < 0 or g0 + g1 >= L - 1e-6:
            raise ValueError("Uç boşlukları kenara sığmıyor")
        ends = [(g0, 0), (L - g1, 0)]  # where the flange begins and ends along the edge, and how that shifts with the way out
        for k, j in ((0, i - 1), (1, i + 1)):
            if ring or 0 <= j < n:
                half = out + rims[j % n][1]
                if half.Length < 1e-3:
                    raise ValueError("Kenarlar birbirine geri dönüyor")
                half = half.normalized()
                ends[k] = (k * L + (gap / 2 / half.dot(out)) * (1 - 2 * k), half.dot(u) / half.dot(out))
        tools.append(profile_wall(C, t, side, a + low, u, out, up, ends, f"{fid}/{i}"))
        if trim > 1e-9:
            q0, q1 = a + low + u * g0, b + low - u * g1
            cuts.append(flat_solid([q0, q1, q1 - out * trim, q0 - out * trim], up * -t))
    old = boolean("cut", body, cuts, fid) if cuts else body
    if old is None:
        raise ValueError("Geriye hiçbir şey kalmıyor")
    if any(hit and hit.volume() > 1e-6 for hit in (boolean("common", old, [q], fid) for q in tools)):
        st.errors.append({"id": fid, "message": "Flanş sacın başka bir yerine giriyor", "warn": True})
    st.bodies[bid] = in_one_piece(boolean("add", old, tools, fid), "Flanş saca birleşmedi")
    st.gone[fid] = bid


def make_swept(st, fid, p):
    """An open profile of straight lines, thickened and led along a path: a sheet with bends along its whole length."""
    sk, t, r = st.sketch(p["sketch"]), features.positive(p, "t", 2, "Sac kalınlığı"), features.positive(p, "r", 2, "Büküm yarıçapı")
    fr, path, side = sk["frame"], features.path_wire(st, p), -1 if p.get("flip") else 1
    ch = features.chains(sk["curves"])
    if len(ch) != 1 or ch[0][0]:
        raise ValueError("Profil taslağında tek ve açık bir çizgi olmalı")
    curves = sheet.rounded(ch[0][1], r, t, side)
    wire = features.placed(cq.Wire.assembleEdges([features.curve_edge(c) for c in curves]), fr)
    (x0, y0), (x1, y1) = curves[0]["p1"], curves[0]["p2"]
    L = math.dist((x0, y0), (x1, y1))
    metal = fr.at((x0 + x1) / 2 - (y1 - y0) / L * side * t / 2, (y0 + y1) / 2 + (x1 - x0) / L * side * t / 2, 0.5)
    for way in (1, -1):
        slab = shaping.walls(wire, fr.n, t, way, fid, lambda q: features.named_edges(q, curves, fr))
        if slab.cq().Solids()[0].isInside(metal, 1e-6):
            break
    section = max((cq.Face(f) for f, _ in slab.faces() if is_flat(f) and abs(face_normal(f)[0].dot(fr.n)) > 1 - 1e-6 and abs((face_normal(f)[1] - fr.o).dot(fr.n)) < 1e-6), key=lambda f: f.Area())
    b, w = BRepOffsetAPI_MakePipeShell(path.wrapped), section.outerWire()
    b.SetMode(False)
    b.SetTransitionMode(BRepBuilderAPI_RightCorner)
    b.Add(w.wrapped, False, False)
    b.Build()
    if not b.IsDone() or not b.MakeSolid():
        raise ValueError("Profil bu yol boyunca süpürülemedi; keskin dönüşleri yuvarlatın veya profili küçültün")
    extra = [(g, f"{fid}/s/{i}") for i, e in enumerate(w.Edges()) for g in b.Generated(e.wrapped)]
    body = carry(b, [], solid(b.Shape()), fid, [*extra, (b.FirstShape(), f"{fid}/start"), (b.LastShape(), f"{fid}/end")])
    st.apply(fid, body, p.get("op", "new"), p.get("target"))


# ---------- unbending and bending back ----------

class Bend:
    """A bend of a sheet, seen from its inside: the axis, the radii and where along it and round it the sheet is bent."""

    def __init__(self, faces, t):
        s = BRepAdaptor_Surface(faces[0])
        c = s.Cylinder()
        self.faces, self.r, self.t = faces, c.Radius(), t
        self.o, self.d = cq.Vector(c.Axis().Location()), cq.Vector(c.Axis().Direction())
        u0, u1, v0, v1 = BRepTools.UVBounds_s(faces[0])
        P = [cq.Vector(s.Value(u, v0)) for u in (u0, (u0 + u1) / 2, u1)]
        rad = [(q - self.o - self.d * (q - self.o).dot(self.d)).normalized() for q in P]
        self.mid, self.ends, self.a = rad[1], (rad[0], rad[2]), u1 - u0
        self.spans = []
        for f in faces:
            S = [(e.positionAt(k / 8) - self.o).dot(self.d) for e in cq.Face(f).Edges() for k in range(9)]
            self.spans.append((min(S), max(S)))

    def same(self, f, r):
        s = BRepAdaptor_Surface(f)
        if s.GetType() != GeomAbs_Cylinder:
            return False
        c = s.Cylinder()
        o, d = cq.Vector(c.Axis().Location()), cq.Vector(c.Axis().Direction())
        return abs(c.Radius() - r) < 1e-5 and abs(abs(d.dot(self.d)) - 1) < 1e-6 and (o - self.o).cross(self.d).Length < 1e-5

    def alike(self, f):
        """Whether an inside face is another piece of this same bend."""
        if not self.same(f, self.r):
            return False
        b = Bend([f], self.t)
        return (b.mid - self.mid).Length < 1e-4 and abs(b.a - self.a) < 1e-4


def bends_from(body, face, t):
    """The bends met on the way from a face, each with how many lie before it: [(depth, Bend)]"""
    faces, near, known = [f for f, _ in body.faces()], {}, TopTools_IndexedMapOfShape()
    for i, f in enumerate(faces):
        for e in edges_of_face(f):
            near.setdefault(known.Add(e), []).append(i)
    n, o = face_normal(face)
    begin = [i for i, f in enumerate(faces) if f.IsSame(face)]
    begin += [i for i, f in enumerate(faces) if is_flat(f) and face_normal(f)[0].dot(n) < -1 + 1e-6 and abs((o - face_normal(f)[1]).dot(n) - t) < 1e-5 and sheet._over(face, f, n * -t)][:1]
    depth, queue = {i: 0 for i in begin}, list(begin)
    while queue:
        i = queue.pop(0)
        for e in edges_of_face(faces[i]):
            for j in near[known.FindIndex(e)]:
                if j in depth or not (is_flat(faces[j]) or BRepAdaptor_Surface(faces[j]).GetType() == GeomAbs_Cylinder):
                    continue
                m = cq.Edge(e).positionAt(0.5)
                if (sheet._normal_at(faces[i], m) - sheet._normal_at(faces[j], m)).Length < 1e-3:
                    depth[j] = depth[i] + 1
                    queue.append(j)
    out = []
    for i, k in sorted(depth.items(), key=lambda q: q[1]):
        f = faces[i]
        if is_flat(f):
            continue
        s = BRepAdaptor_Surface(f)
        m, c = cq.Face(f).Center(), s.Cylinder()
        o, d = cq.Vector(c.Axis().Location()), cq.Vector(c.Axis().Direction())
        u0, u1, v0, v1 = BRepTools.UVBounds_s(f)
        m = cq.Vector(s.Value((u0 + u1) / 2, (v0 + v1) / 2))
        if cq.Face(f).normalAt(m).dot(m - o - d * (m - o).dot(d)) > 0:
            continue  # its outside
        mate = next((b for _, b in out if b.alike(f)), None)
        if mate:
            mate.__init__([*mate.faces, f], t)
            continue
        b = Bend([f], t)
        if any(b.same(g, b.r + t) for g in faces):
            out.append((k, b))
    return out


def opened(body, keep, b, k, fid):
    """The body with one bend laid flat, and what is needed to bend it again. keep: a point of the piece that stays."""
    r, t, o, d = b.r, b.t, b.o, b.d
    wedges = []
    for lo, hi in b.spans:
        q = lambda x, s: o + b.ends[0] * x + d * s  # noqa: B023,E731
        sec = cq.Face.makeFromWires(cq.Wire.makePolygon([q(r, lo), q(r + t, lo), q(r + t, hi), q(r, hi)], close=True))
        turn = 1 if b.ends[0].cross(b.mid).dot(d) > 0 else -1
        wedges.append(Body(solid(BRepPrimAPI_MakeRevol(sec.wrapped, gp_Ax1(o.toPnt(), (d * turn).toDir()), b.a, True).Shape()), fid=fid))
    rest = boolean("cut", body, wedges, fid)
    if rest is None:
        raise ValueError("Bükümden başka bir şey kalmıyor")
    ends = [cq.Compound.makeCompound([cq.Edge.makeLine(o + e * r + d * lo, o + e * r + d * hi) for lo, hi in b.spans]) for e in b.ends]
    outer = [cq.Compound.makeCompound([cq.Edge.makeLine(o + e * (r + t) + d * lo, o + e * (r + t) + d * hi) for lo, hi in b.spans]) for e in b.ends]
    P = folding.pieces(rest, fid)
    touch = [[max(q.cq().distance(x), q.cq().distance(y)) < 1e-4 for x, y in zip(ends, outer)] for q in P]
    here = min(range(len(P)), key=lambda i: P[i].cq().distance(keep))
    if all(touch[here]):
        raise ValueError("Büküm parçayı ikiye ayırmıyor; sac başka bir yerden de bağlı (köşeleri açın)")
    if not any(touch[here]):
        raise ValueError("Bu büküm sabit yüze bağlı değil")
    s = touch[here].index(True)
    still = [q for i, q in enumerate(P) if i == here or touch[i][s] and not touch[i][1 - s]]
    moving = [q for i, q in enumerate(P) if i != here and not (touch[i][s] and not touch[i][1 - s])]
    n = b.ends[s] * -1  # on the flat side that faces the axis
    w = b.mid - n * b.mid.dot(n)
    w = (w * (1 if (b.mid - b.ends[s]).dot(w) > 0 else -1)).normalized()
    line = w.cross(n)
    start, wide = o + b.ends[s] * r, b.a * (r + k * t)
    turn, back = gp_Trsf(), gp_Trsf()
    turn.SetRotation(gp_Ax1(o.toPnt(), line.toDir()), b.a)
    back.SetTranslation(gp_Vec(*(w * -wide).toTuple()))
    turn.Multiply(back)
    strips, plane = [], Frame(start.toTuple(), n.toTuple(), line.toTuple())
    for f in b.faces:
        m = start + d * ((cq.Face(f).Center() - o).dot(d))
        lay = sheet.Lay(f, m, line, w, plane.local(m)[:2], (1, 0), (0, 1), t, k)
        g = features.placed(lay.flat(), plane)
        old = body.names_of(f)
        c = BRepPrimAPI_MakePrism(g.wrapped, gp_Vec(*(n * -t).toTuple()))
        strips.append(carry(c, [], solid(c.Shape()), f"{fid}/s", [(g.wrapped, old[0] if old else fid)]))
    flat = in_one_piece(boolean("add", still[0], [*still[1:], *strips, *(transformed(q, turn.Inverted()) for q in moving)], fid), "Katlar açılınca sac tek parça çıkmadı")
    spans = [sorted(x * (1 if line.dot(d) > 0 else -1) for x in q) for q in b.spans]
    at = (start - o).dot(line)
    return flat, {"P": start + w * (wide / 2), "n": n, "w": w, "angle": math.degrees(b.a), "r": r, "t": t, "k": k, "span": [(x - at, y - at) for x, y in spans]}


def make_unfold(st, fid, p):
    """Lays the chosen bends flat, or all of them, so that the sheet can be worked on; 'smfold' bends them again."""
    if not p.get("face"):
        raise ValueError("Sacın yerinde kalacak düz yüzünü seçin")
    bid, face = find_face(st.bodies, p["face"])
    if not is_flat(face):
        raise ValueError("Yerinde kalacak yüz düz olmalı")
    if st.mends.get(bid):
        raise ValueError("Bu sacda kaynaklı köşe veya bayrak var; katları açmayı onlardan önceye alın")
    body, k = st.bodies[bid], features.num(p, "k", 0.44)
    t = thickness_at(body, face)
    B = bends_from(body, face, t)
    if p.get("refs"):
        want = []
        for ref in p["refs"]:
            other, f = find_face(st.bodies, ref)
            m = next((q for q in B if other == bid and (any(f.IsSame(x) for x in q[1].faces) or q[1].same(f, q[1].r + t) and cq.Face(f).distance(cq.Face(q[1].faces[0])) < t + 1e-4)), None)
            if m is None:
                raise ValueError("Seçilen yüz, sabit yüze bağlı bir büküm değil")
            if not any(m[1] is q[1] for q in want):
                want.append(m)
        B = want
    if not B:
        raise ValueError("Bu yüze bağlı büküm yok")
    keep, rows = cq.Face(face), []
    # the farthest first: what moves with a bend is flat by then
    for i, (_, b) in enumerate(sorted(B, key=lambda q: -q[0])):
        now, rec = opened(body, keep, b, k, f"{fid}/{i}")
        rows.append((rec, body))
        body = now
    st.folds[bid] = [*st.folds.get(bid, []), rows]
    st.bodies[bid] = body
    st.gone[fid] = bid


def make_fold(st, fid, p):
    """Bends again what was laid flat last; cuts made meanwhile go round the bends."""
    done = p.get("of")
    owner = [st.real(done)] if done else [b for b in st.folds if st.folds[b]]
    if not owner or owner[-1] not in st.bodies or not st.folds.get(owner[-1]):
        raise ValueError("Katları açılmış bir sac yok")
    bid = owner[-1]
    *left, rows = st.folds[bid]
    body, was = st.bodies[bid], rows[0][1]
    for i, (rec, _) in enumerate(reversed(rows)):
        body = folding.folded(body, rec["P"], rec["n"], rec["w"], rec["angle"], rec["r"], rec["t"], rec["k"], f"{fid}/{i}", rec["span"])
    st.bodies[bid] = renamed(body, was)
    st.folds[bid] = left
    st.gone[fid] = bid


def renamed(body, was):
    """Faces that lie where they lay before get their old names back."""
    old = []
    for f, names in was.faces():
        s = BRepAdaptor_Surface(f)
        old.append((f, names, s.GetType()))
    known = {n for _, names, _ in old for n in names}
    for i, (f, names) in enumerate(list(body.faces())):
        s = BRepAdaptor_Surface(f)
        F, hit = cq.Face(f), []
        c = [e.positionAt(q) for e in F.Edges() for q in (0.31, 0.77)][:12]
        for g, given, kind in old:
            if kind != s.GetType() or not _same_surface(f, g):
                continue
            G = cq.Face(g)
            if sum(G.distance(cq.Vertex.makeVertex(*q.toTuple())) < 1e-4 for q in c) * 2 > len(c):
                hit += [n for n in given if n not in hit]
        rest = [n for n in names if n not in known]
        body.names[i] = tuple(hit + rest) if hit or rest else names
    return body


def _same_surface(f, g):
    if is_flat(f):
        (n, o), (m, q) = face_normal(f), face_normal(g)
        return n.dot(m) > 1 - 1e-6 and abs((o - q).dot(n)) < 1e-4
    a, b = BRepAdaptor_Surface(f), BRepAdaptor_Surface(g)
    if a.GetType() != GeomAbs_Cylinder:
        return False
    a, b = a.Cylinder(), b.Cylinder()
    d = cq.Vector(a.Axis().Direction())
    return abs(a.Radius() - b.Radius()) < 1e-4 and abs(d.dot(cq.Vector(b.Axis().Direction()))) > 1 - 1e-6 and (cq.Vector(a.Axis().Location()) - cq.Vector(b.Axis().Location())).cross(d).Length < 1e-4


# ---------- a hollowed solid made into a sheet ----------

def make_rip(st, fid, p):
    """Opens a corner where two walls of a hollowed solid meet, so that it can be laid flat."""
    refs, gap = p.get("refs") or [], features.positive(p, "gap", 0.5, "Boşluk")
    if not refs:
        raise ValueError("Ayrılacak köşe kenarları seçilmemiş")
    tools = {}
    for i, ref in enumerate(refs):
        bid, e = find_edge(st.bodies, ref)
        body, E = st.bodies[bid], cq.Edge(e)
        two = [f for f, _ in body.faces() if is_flat(f) and any(e.IsSame(q) for q in edges_of_face(f))]
        if E.geomType() != "LINE" or len(two) != 2:
            raise ValueError("İki düz duvarın birleştiği düz bir kenar seçin")
        u, m = E.tangentAt(0.5).normalized(), E.positionAt(0.5)
        A, B = sorted(two, key=lambda f: tuple(round(q, 6) for q in face_normal(f)[0].toTuple()))
        if p.get("way") == "b":
            A, B = B, A
        na, nb = face_normal(A)[0], face_normal(B)[0]
        if folding.inwards(A, m, u).dot(nb) > 0:
            raise ValueError("Köşenin dış kenarını seçin")
        t = thickness_at(body, A)
        if abs(thickness_at(body, B) - t) > 1e-3:
            raise ValueError("Köşenin iki yanındaki duvarlar aynı kalınlıkta değil; önce içini boşaltın (SHELL)")

        def at(da, db):  # the point that lies da behind the first wall's face and db behind the second's
            c = na.dot(nb)
            x, y = (-da + db * c) / (1 - c * c), (-db + da * c) / (1 - c * c)  # noqa: B023
            return m + na * x + nb * y  # noqa: B023
        o = 0.01 * t
        if p.get("way") == "both":
            g = t + gap / 2
            Q = [(-o, -o), (g, -o), (g, g), (-o, g)]
        else:
            Q = [(t, -o), (t + gap, -o), (t + gap, t + o), (t, t + o)]
        L = E.Length()
        tools.setdefault(bid, []).append(flat_solid([at(*q) - u * (L / 2) for q in Q], u * L, fid, f"{i}/"))
    for bid, T in tools.items():
        st.bodies[bid] = in_one_piece(boolean("cut", st.bodies[bid], T, fid), "Bu köşeler açılınca parça ikiye ayrılıyor")
        st.gone[fid] = bid


def make_insert(st, fid, p):
    """A hollowed solid with sharp corners becomes a sheet with bends. Which corners bend follows from the face that stays."""
    if not p.get("face"):
        raise ValueError("Yerinde kalacak düz yüzü seçin")
    bid, first = find_face(st.bodies, p["face"])
    if not is_flat(first):
        raise ValueError("Yerinde kalacak yüz düz olmalı")
    body, r = st.bodies[bid], features.positive(p, "r", 2, "Büküm yarıçapı")
    t = thickness_at(body, first)
    thick = {}

    def of_sheet(f):
        i = body.map.FindIndex(f)
        if i not in thick:
            try:
                thick[i] = is_flat(f) and abs(thickness_at(body, f) - t) < 1e-3 * t
            except ValueError:
                thick[i] = False
        return thick[i]
    faces = [f for f, _ in body.faces()]
    used, queue, folds = [first], [first], []
    while queue:
        f = queue.pop(0)
        for e in edges_of_face(f):
            g = next((x for x in faces if not x.IsSame(f) and any(e.IsSame(q) for q in edges_of_face(x))), None)
            if g is None or any(g.IsSame(x) for x in used) or cq.Edge(e).geomType() != "LINE" or not of_sheet(g) or cq.Edge(e).Length() < 2 * t:
                continue
            used.append(g)
            queue.append(g)
            folds.append(e)
    if not folds:
        raise ValueError("Bu yüzden başlayan, aynı kalınlıkta başka duvar yok; önce parçanın içini boşaltın (SHELL)")
    folding.converted(st, fid, bid, first, folds, t, r, features.positive(p, "gap", 0.5, "Köşe boşluğu"), -1)


# ---------- cuts square to the sheet ----------

def make_normal_cut(st, fid, p):
    """Cuts a sketch through a sheet so that the walls of the cut stand square on it, also where the sheet is slanted or bent."""
    sk = st.sketch(p["sketch"])
    fr, h = sk["frame"], features.num(p, "h")
    if h < 0:
        raise ValueError("Derinlik eksi olamaz; yön için öbür yana seçeneğini kullanın")
    lo, hi = st.extent(fr)
    lo, hi = lo - 1, hi + 1
    if p.get("way", "both") != "both":
        a, b = (0, h or hi) if p["way"] == "front" else (-h if h else lo, 0)
        lo, hi = a, b
    elif h:
        lo, hi = -h, h
    if hi - lo < 1e-9:
        raise ValueError("Bu yönde sac yok")
    prism = features.prism(features.regions(sk, lo, p.get("only")), fr.n * (hi - lo), fid)
    bids = [st.real(p["target"])] if p.get("target") else [b for b, x in st.bodies.items() if x.cq().Solids() and features.touching(x, prism, False)]
    if not bids:
        raise ValueError("Bu kesim hiçbir gövdeye değmiyor")
    done = False
    for bid in bids:
        body, tools = st.bodies[bid], []
        broad = max((f for f, _ in body.faces() if is_flat(f)), key=lambda f: cq.Face(f).Area(), default=None)
        if broad is None:
            raise ValueError("Sacda düz yüz yok")
        t = thickness_at(body, broad)
        P = cq.Shape.cast(prism.shape)
        for i, (f, _) in enumerate(body.faces()):
            s = BRepAdaptor_Surface(f)
            if is_flat(f):
                try:
                    if abs(thickness_at(body, f) - t) > 1e-3 * t:
                        continue
                except ValueError:
                    continue
            elif s.GetType() != GeomAbs_Cylinder or not any(_wraps(s, g, t) for g, _ in body.faces()):
                continue
            hit = cq.Face(f).intersect(P)
            for j, g in enumerate(q for q in hit.Faces() if q.Area() > 1e-7):
                if is_flat(f):
                    n = face_normal(f)[0]
                    c = BRepPrimAPI_MakePrism(g.wrapped, gp_Vec(*(n * -t).toTuple())).Shape()
                else:
                    c = thick(f, g, t)
                tools.append(Body(solid(c), fid=fid, tag=f"{i}.{j}/"))
        if not tools:
            continue
        one = boolean("add", tools[0], tools[1:], fid) if len(tools) > 1 else tools[0]
        st.bodies[bid] = boolean("cut", body, [one], fid)
        if st.bodies[bid] is None:
            raise ValueError("Geriye hiçbir şey kalmıyor")
        st.gone[fid], done = bid, True
    if not done:
        raise ValueError("Bu kesim sacın yüzüne değmiyor")


def _wraps(s, g, t):
    """Whether two round faces are the two sides of one bend."""
    q = BRepAdaptor_Surface(g)
    if q.GetType() != GeomAbs_Cylinder:
        return False
    a, b = s.Cylinder(), q.Cylinder()
    d = cq.Vector(a.Axis().Direction())
    return abs(abs(a.Radius() - b.Radius()) - t) < 1e-4 and (cq.Vector(a.Axis().Location()) - cq.Vector(b.Axis().Location())).cross(d).Length < 1e-4 and abs(d.dot(cq.Vector(b.Axis().Direction()))) > 1 - 1e-6


def thick(face, piece, t):
    """A piece of a round face with the sheet behind it."""
    c = cq.Vector(BRepAdaptor_Surface(face).Cylinder().Axis().Location()), cq.Vector(BRepAdaptor_Surface(face).Cylinder().Axis().Direction())
    m = piece.Center()
    out = cq.Face(face).normalAt(m).dot(m - c[0] - c[1] * (m - c[0]).dot(c[1])) > 0
    r = BRepAdaptor_Surface(face).Cylinder().Radius()
    for d in (-t, t):
        s = piece.thicken(d)
        rs = [BRepAdaptor_Surface(q.wrapped).Cylinder().Radius() for q in s.Faces() if q.geomType() == "CYLINDER"]
        if any(abs(q - (r - t if out else r + t)) < 1e-4 for q in rs):
            return s.wrapped
    raise ValueError("Bükümün üstünde bu biçim kesilemedi")
