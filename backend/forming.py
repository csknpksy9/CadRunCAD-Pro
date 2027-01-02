"""Shapes pressed into a sheet, corner reliefs, and sheets rolled or folded between two outlines (lofted bends)."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepFill import BRepFill
from OCP.BRepOffset import BRepOffset_MakeOffset, BRepOffset_Skin
from OCP.BRepTools import BRepTools
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Intersection
from OCP.ShapeAnalysis import ShapeAnalysis_Surface
from OCP.BRep import BRep_Tool
from OCP.gp import gp_Pnt

import features
from kernel import Body, Frame, boolean, carry, edges_of_face, face_frame, face_normal, find_face, solid
from sheet import is_flat, rolled_out, thickness_at

UP = cq.Vector(0, 0, 1)


# ---------- pressed shapes ----------

def rectangle(L, W, r):
    r = min(r, L / 2 - 1e-3, W / 2 - 1e-3)
    w = cq.Wire.makePolygon([(L / 2, W / 2, 0), (-L / 2, W / 2, 0), (-L / 2, -W / 2, 0), (L / 2, -W / 2, 0)], close=True)
    return w.fillet2D(r, w.Vertices()) if r > 1e-6 else w


def grown(wire, d):
    if abs(d) < 1e-9:
        return wire
    W = wire.offset2D(d, "arc")
    if len(W) != 1:
        raise ValueError("Bu biçim, sacın kalınlığına göre çok dar yerler içeriyor")
    return W[0]


def raised(wire, z, h, lean):
    """The outline lifted by h from height z, its sides leaning in by an angle."""
    f = cq.Face.makeFromWires(wire.moved(cq.Location(cq.Vector(0, 0, z))))
    try:
        s = cq.Solid.extrudeLinear(f, UP * h, lean)
    except Exception:
        s = None
    if s is None or not s.isValid() or s.Volume() < 1e-9:
        raise ValueError("Yan eğim bu yükseklik için çok büyük; eğimi veya yüksekliği azaltın")
    return cq.Shape.cast(solid(s.wrapped))


def at_height(s, z, skip=()):
    """Edges that lie at a height, without those of an outline."""
    out = []
    for e in s.Edges():
        if all(abs(e.positionAt(i / 4).z - z) < 1e-6 for i in range(5)) and not any(w.distance(cq.Vertex.makeVertex(*e.positionAt(0.37).toTuple())) < 1e-6 for w in skip):
            out.append(e)
    return out


def pressed(wire, t, h, lean, r, wall=None, hole=False, top=None):
    """The sheet pushed up inside an outline: (the shape with a rim of flat sheet, that rim's outline). The sheet lies at -t..0.
    r: inner radius at the rim, and at the top too unless that has one of its own"""
    far = r if top is None else top
    a = math.radians(lean)
    side = t if wall is None else wall
    c = side / math.cos(a) - t * math.tan(a)
    if h <= 0:
        raise ValueError("Yükseklik sıfırdan büyük olmalı")
    if not hole and h < (r + far + t) * (1 - math.sin(a)) - 1e-9:
        raise ValueError(f"Bu yarıçapla yükseklik en az {(r + far + t) * (1 - math.sin(a)):.4g} mm olmalı")
    if hole and h <= r:
        raise ValueError("Yükseklik kavis yarıçapından büyük olmalı")
    base = wire.moved(cq.Location(cq.Vector(0, 0, 0)))
    rim = grown(base, max(c, 0) + r + max(t / 2, 0.2))
    plug = cq.Solid.extrudeLinear(cq.Face.makeFromWires(rim), UP * -t)
    outer = raised(grown(base, c), 0, h, lean)
    inner = raised(base, -t, h + t + 1 if hole else h, 0 if hole else lean)
    s = plug.fuse(outer).cut(inner).clean()
    s = s.Solids()[0]
    if max(r, far) > 1e-6:
        skip = [rim, rim.moved(cq.Location(UP * -t))]
        steps = [(0, r), (-t, r + (0 if hole else t))] + ([] if hole else [(h, far + t), (h - t, far)])
        for z, q in steps:
            if q < 1e-6:
                continue
            E = at_height(s, z, skip)
            try:
                n = s.fillet(q, E)
                ok = bool(E) and n.isValid() and n.Volume() > 0
            except Exception:
                ok = False
            if not ok:
                raise ValueError("Kavis bu biçime sığmadı; yarıçapı küçültün veya biçimi büyütün")
            s = n.Solids()[0]
    return s, rim


def half(v0, v1, size):
    """Everything between two lines across the shape."""
    return cq.Solid.makeBox(2 * size, v1 - v0, 2 * size, cq.Vector(-size, v0, -size))


KINDS = {"round": "Kabartma", "rect": "Kabartma", "louver": "Panjur", "bridge": "Köprü", "collar": "Boyunlu delik", "own": "Kendi biçimi"}


def tool(st, p, t):
    """The pressed shape and the piece of sheet it takes the place of, both at the origin."""
    kind, h, r, lean = p.get("kind", "round"), features.positive(p, "h", 5, "Yükseklik"), features.num(p, "r", 1), features.num(p, "taper", 20)
    if r < 0 or not 0 <= lean < 80:
        raise ValueError("Kavis eksi olamaz, yan eğim 0 ile 80 derece arasında olmalı")
    if kind in ("round", "collar"):
        d = features.positive(p, "d", 20, "Çap")
        w = cq.Wire.makeCircle(d / 2, cq.Vector(0, 0, 0), UP)
        if kind == "collar":
            s, rim = pressed(w, t, h, 0, r, wall=features.num(p, "wall") or 0.6 * t, hole=True)
        else:
            s, rim = pressed(w, t, h, lean, r)
        cut = None
    elif kind == "own":
        sk = st.sketch(p["shape"]) if p.get("shape") else None
        L = features.loops(sk) if sk else []
        if len(L) != 1 or L[0][1]:
            raise ValueError("Biçim taslağında tek bir kapalı şekil olmalı")
        s, rim = pressed(L[0][0], t, h, lean, r, top=features.num(p, "rt", r))
        cut = None
    else:
        L, W = features.positive(p, "l", 40, "Boy"), features.positive(p, "w", 12, "En")
        big = 4 * (L + W + h + t)
        if kind == "rect":
            s, rim = pressed(rectangle(L, W, features.num(p, "rc", 3)), t, h, lean, r)
            cut = None
        elif kind == "louver":  # raised at the back and at both ends, open along the front
            s, rim = pressed(rectangle(L, 2 * W, features.num(p, "rc", 3)), t, h, lean, r)
            cut = half(0, big, big)
        elif kind == "bridge":  # joined to the sheet at both ends only
            s, rim = pressed(rectangle(L, W + 4 * (h + t + r) + 10, 0), t, h, lean, r)
            cut = half(-W / 2, W / 2, big)
        else:
            raise ValueError("Bilinmeyen kalıp türü")
    plug = cq.Solid.extrudeLinear(cq.Face.makeFromWires(rim), UP * -t)
    if cut is not None:
        s, plug = s.intersect(cut).Solids(), plug.intersect(cut)
        if len(s) != 1:
            raise ValueError("Bu ölçülerle kalıp biçimi oluşmadı")
        s = s[0]
    return s, plug


def make_form(st, fid, p):
    """Presses a shape into a flat place of the sheet, at a spot of the face or at every point of a sketch."""
    if not p.get("face"):
        raise ValueError("Sacın düz yüzü seçilmemiş")
    bid, face = find_face(st.bodies, p["face"])
    if not is_flat(face):
        raise ValueError("Sacın düz bir yüzünü seçin")
    fr, t = face_frame(face), thickness_at(st.bodies[bid], face)
    if p.get("sketch"):
        sk = st.sketch(p["sketch"])
        if abs(abs(sk["frame"].n.dot(fr.n)) - 1) > 1e-6:
            raise ValueError("Yer taslağı sacın yüzüne paralel olmalı")
        spots = [fr.local(sk["frame"].at(*q["p"][:2]))[:2] for q in sk["points"]]
        if not spots:
            raise ValueError("Yerleri göstermek için taslağa nokta (POINT) koyun")
    else:
        spots = [(features.num(p, "u"), features.num(p, "v"))]
    s, plug = tool(st, p, t)
    a = math.radians(features.num(p, "angle"))
    x = fr.x * math.cos(a) + fr.y * math.sin(a)
    n = fr.n
    if p.get("kind") == "own":  # the outline stays where it was drawn
        sf = st.sketch(p["shape"])["frame"]
        if abs(abs(sf.n.dot(n)) - 1) > 1e-6:
            raise ValueError("Biçim taslağı sacın yüzüne paralel olmalı")
        o = sf.o - n * (sf.o - fr.o).dot(n)
        spots, x, fr = [(0, 0)], sf.x, Frame(o.toTuple(), n.toTuple(), sf.x.toTuple())
        mirrored = sf.n.dot(n) < 0
    else:
        mirrored = False
    tools = []
    for i, (u, v) in enumerate(spots):
        o = fr.at(u, v)
        if p.get("flip"):  # pushed away from the picked side: seen from behind
            g = Frame((o - n * t).toTuple(), (n * -1).toTuple(), x.toTuple())
        else:
            g = Frame(o.toTuple(), n.toTuple(), x.toTuple())
        A, B = s, plug
        if mirrored != bool(p.get("flip") and p.get("kind") == "own"):
            A, B = (q.mirror("XZ") for q in (A, B))
        A, B = (cq.Shape.cast(solid(features.placed(q, g).wrapped)) for q in (A, B))
        k = f"{fid}/form/{i}" if len(spots) > 1 else f"{fid}/form"
        two = []
        for q, tag in ((B, "s"), (A, "x")):
            b = Body(q.wrapped)
            b.names = [(f"{k}/{tag}{j}",) for j in range(len(b.names))]
            two.append(b)
        tools += two
    press(st, fid, tools, bid)
    st.tools[fid] = (tools, "form", bid)


def press(st, fid, tools, bid):
    """tools: the piece of sheet taken out and what comes in its place, in turn."""
    body = st.bodies[bid]
    plugs, shapes = tools[::2], tools[1::2]
    for b in plugs:
        hit = boolean("common", body, [b], fid)
        if hit is None or abs(hit.volume() - b.volume()) > 1e-5 * b.volume():
            raise ValueError("Kalıp sacın düz yerine sığmıyor; kenara, deliğe, büküme veya başka bir kalıba değiyor")
    if len(plugs) > 1 and abs(sum(b.volume() for b in plugs) - boolean("add", plugs[0], plugs[1:], fid).volume()) > 1e-5 * plugs[0].volume():
        raise ValueError("Kalıplar birbirinin üstüne geliyor; aralarını açın")
    out = boolean("add", boolean("cut", body, plugs, fid), shapes, fid)
    if len(out.cq().Solids()) != 1:
        raise ValueError("Kalıp sacı parçaladı; yerini veya ölçülerini değiştirin")
    st.bodies[bid] = out
    st.gone[fid] = bid


def is_form(names):
    q = names[0].split("/") if names else []
    return "form" in q[1:]


# ---------- corner reliefs ----------

def make_relief(st, fid, p):
    """Opens the corners of a flat face where two bends meet."""
    if not p.get("face"):
        raise ValueError("Bükümlerin arasındaki düz yüzü seçin")
    bid, face = find_face(st.bodies, p["face"])
    if not is_flat(face):
        raise ValueError("Bükümlerin arasındaki düz yüzü seçin")
    body = st.bodies[bid]
    t, n, size = thickness_at(body, face), face_normal(face)[0], features.positive(p, "d", 4, "Ölçü")
    bent = []
    for e in edges_of_face(face):
        for f, _ in body.faces():
            if BRepAdaptor_Surface(f).GetType() == GeomAbs_Cylinder and any(e.IsSame(q) for q in edges_of_face(f)):
                E = cq.Edge(e)
                m = E.positionAt(0.5)
                if E.geomType() == "LINE" and (cq.Face(f).normalAt(m) - n).Length < 1e-3:
                    bent.append((E, BRepAdaptor_Surface(f).Cylinder().Radius()))
    spots = []
    for i, (a, ra) in enumerate(bent):
        for b, rb in bent[i + 1:]:
            ta, tb = a.tangentAt(0.5).normalized(), b.tangentAt(0.5).normalized()
            if ta.cross(tb).Length < 1e-6:
                continue
            pa, pb = min(((q, w) for q in (a.startPoint(), a.endPoint()) for w in (b.startPoint(), b.endPoint())), key=lambda z: (z[0] - z[1]).Length)
            if (pa - pb).Length > size:
                continue
            # where the two bend lines would meet
            k = (pb - pa).cross(tb).dot(n) / ta.cross(tb).dot(n)
            spots.append((pa + ta * k, max(ra, rb), ta))
    if not spots:
        raise ValueError("Bu yüzde yan yana gelen iki büküm yok")
    tools = []
    for i, (o, r, x) in enumerate(spots):
        low, h = o - n * (t + r), 2 * r + t
        if p.get("kind", "round") == "round":
            q = cq.Solid.makeCylinder(size / 2, h, low, n)
        elif p["kind"] == "obround":  # a slot towards the middle of the sheet
            m = cq.Face(face).Center() - o
            w = (m - n * m.dot(n)).normalized()
            q = cq.Solid.makeCylinder(size / 2, h, low, n)
            L, y = features.positive(p, "l", 2 * size, "Boy") - size, n.cross(w)
            if L > 1e-6:
                c = low + w * L
                side = [low - y * (size / 2), c - y * (size / 2), c + y * (size / 2), low + y * (size / 2)]
                q = q.fuse(cq.Solid.makeCylinder(size / 2, h, c, n), cq.Solid.extrudeLinear(cq.Face.makeFromWires(cq.Wire.makePolygon(side, close=True)), n * h)).clean()
        else:
            y = n.cross(x)
            P = [low + x * (a * size / 2) + y * (b * size / 2) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
            q = cq.Solid.extrudeLinear(cq.Face.makeFromWires(cq.Wire.makePolygon(P, close=True)), n * h)
        tools.append(Body(solid(q.wrapped), fid=fid, tag=f"r{i}/"))
    st.apply(fid, tools, "cut", bid)


# ---------- lofted bends ----------

class Outline:
    """Curves of a sketch end to end, walked by length or by how far they have turned."""

    def __init__(self, sk):
        fr, ch = sk["frame"], features.chains(sk["curves"])
        if len(ch) != 1:
            raise ValueError("Her taslakta tek ve kesintisiz bir çizgi olmalı")
        self.closed, chain = ch[0]
        self.n = fr.n
        E, ends = [], []
        for c, a, b in chain:
            e = features.placed(features.curve_edge(c, a, b), fr)
            E.append(cq.Edge(e.wrapped))
            ends.append((E[-1].startPoint(), E[-1].endPoint()))
        # every curve the way the walk goes
        self.parts = []
        for i, e in enumerate(E):
            if len(E) == 1:
                turn = False
            else:
                other = ends[(i + 1) % len(E)] if i + 1 < len(E) or self.closed else ends[i - 1]
                near = [min((q - w).Length for w in other) for q in ends[i]]
                turn = (near[0] < near[1]) if i + 1 < len(E) or self.closed else (near[1] < near[0])
                if len(E) == 2 and self.closed and max(near) < 1e-4:
                    turn = i == 1 and (ends[1][0] - (ends[0][0] if self.parts[0][1] else ends[0][1])).Length > 1e-4
            self.parts.append((e, turn, e.Length()))
        self.L = sum(q[2] for q in self.parts)
        self.s0 = 0.0
        self.back = False

    def raw(self, s):
        """(point, direction) at a length along the drawn curves."""
        s = s % self.L if self.closed else min(max(s, 0), self.L)
        for i, (e, turn, w) in enumerate(self.parts):
            if s <= w + 1e-9 or i == len(self.parts) - 1:
                k = min(max(s / w, 0), 1)
                k = 1 - k if turn else k
                return e.positionAt(k), e.tangentAt(k) * (-1 if turn else 1)
            s -= w

    def at(self, s):
        q, d = self.raw(self.s0 - s if self.back else self.s0 + s)
        return q, d * (-1 if self.back else 1)

    def area(self):
        P = [self.raw(self.L * i / 200)[0] for i in range(200)]
        a = cq.Vector(0, 0, 0)
        for q, w in zip(P, P[1:] + P[:1]):
            a = a + (q - P[0]).cross(w - P[0])
        return a

    def pieces(self):
        """[(from, to, edge)] along the walk, from 0 to its whole length."""
        marks, s = [], 0.0
        for e, turn, w in self.parts:
            marks.append((s, s + w, e, turn))
            s += w
        out = []
        for lo, hi, e, turn in marks:
            for k in ((-1, 0, 1) if self.closed else (0,)):
                x, y = lo + k * self.L, hi + k * self.L
                x, y = (self.s0 - y, self.s0 - x) if self.back else (x - self.s0, y - self.s0)
                x, y = max(x, 0.0), min(y, self.L)
                if y - x > 1e-7:
                    out.append((x, y, e))
        return sorted(out, key=lambda q: q[0])


def between(o, a, b):
    """The outline from one length to another, within one curve, as an edge that runs that way."""
    P, Q = o.at(a)[0], o.at(b)[0]
    m = [o.at(a + (b - a) * i / 24)[0] for i in range(25)]
    if max((q - P).cross(Q - P).Length for q in m) < 1e-7 * max(1, (Q - P).Length):
        return cq.Edge.makeLine(P, Q)
    kind = next(e for x, y, e in o.pieces() if x - 1e-6 <= (a + b) / 2 <= y + 1e-6).geomType()
    return cq.Edge.makeThreePointArc(P, m[12], Q) if kind == "CIRCLE" else cq.Edge.makeSpline(m)


def turning(o):
    """[(length from, to, angle turned from, to)] for outlines made of lines and arcs that always turn the same way, else None."""
    out, a, way = [], 0.0, 0
    for x, y, e in o.pieces():
        if e.geomType() not in ("LINE", "CIRCLE"):
            return None
        if out:
            d0, d1 = o.at(x - 1e-7)[1], o.at(x + 1e-7)[1]
            if d0.dot(d1) / d0.Length / d1.Length < math.cos(1e-2):
                raise ValueError("Taslakta keskin köşe var; sac bükülebilsin diye köşeleri yuvarlatın (FILLET)")
        if e.geomType() == "CIRCLE":
            s = 1 if o.at(x)[1].cross(o.at((x + y) / 2 if (y - x) < 3 * e.radius() else x + e.radius())[1]).dot(o.n) > 0 else -1
            if way and s != way:
                return None
            way, w = s, (y - x) / e.radius()
        else:
            w = 0.0
        out.append((x, y, a, a + w))
        a += w
    return out, way, a


def matched(A, B):
    """Which piece of one outline faces which of the other: [((from, to) of A, (from, to) of B)]"""
    ta, tb = turning(A), turning(B)
    parallel = abs(abs(A.n.dot(B.n)) - 1) < 1e-6
    if ta and tb and parallel and abs(ta[2] - tb[2]) < 1e-3 and ta[2] > 1e-6:
        d0, d1 = A.at(ta[0][0][0])[1].normalized(), B.at(tb[0][0][0])[1].normalized()
        if (d0 - d1).Length < 2e-3:
            # the walls are flat or conical where both run in the same direction, so they unfold exactly
            a, b, i, j, out = ta[0], tb[0], 0, 0, []
            sa, sb = a[0][0], b[0][0]
            while i < len(a) or j < len(b):
                p, q = a[i] if i < len(a) else None, b[j] if j < len(b) else None
                la, lb = p is not None and p[3] - p[2] < 1e-9, q is not None and q[3] - q[2] < 1e-9
                if la or lb:
                    ea, eb = p[1] if la else sa, q[1] if lb else sb
                    if la and lb and abs(p[2] - q[2]) > 1e-3:
                        ea, eb = (ea, sb) if p[2] < q[2] else (sa, eb)
                        la, lb = p[2] < q[2], p[2] >= q[2]
                    elif la and q is not None and not lb and sb > q[0] + 1e-9 and abs((q[2] + (sb - q[0]) / (q[1] - q[0]) * (q[3] - q[2])) - p[2]) > 1e-3:
                        raise ValueError("Taslaklar eşleşmedi")
                    out.append(((sa, ea), (sb, eb)))
                    sa, sb, i, j = ea, eb, i + la, j + lb
                    continue
                if p is None or q is None:
                    break
                at = lambda z, s: z[2] + (s - z[0]) / (z[1] - z[0]) * (z[3] - z[2])  # noqa: E731
                to = min(p[3], q[3])
                ea, eb = (z[0] + (to - z[2]) / (z[3] - z[2]) * (z[1] - z[0]) for z in (p, q))
                if at(p, ea) - at(p, sa) > 1e-7:
                    out.append(((sa, ea), (sb, eb)))
                sa, sb = ea, eb
                i, j = i + (p[3] - to < 1e-7), j + (q[3] - to < 1e-7)
            return out, True
    pa, pb = A.pieces(), B.pieces()
    a0, a1, b0, b1 = pa[0][0], pa[-1][1], pb[0][0], pb[-1][1]
    if len(pa) == len(pb):
        return [((x[0], x[1]), (y[0], y[1])) for x, y in zip(pa, pb)], False
    F = sorted({round((q[k] - lo) / (hi - lo), 9) for P, lo, hi in ((pa, a0, a1), (pb, b0, b1)) for q in P for k in (0, 1)})
    F = [f for i, f in enumerate(F) if i == 0 or f - F[i - 1] > 1e-6]
    return [((a0 + (a1 - a0) * f, a0 + (a1 - a0) * g), (b0 + (b1 - b0) * f, b0 + (b1 - b0) * g)) for f, g in zip(F, F[1:])], False


def make_loftbend(st, fid, p):
    """A bent sheet that goes over from one outline to another."""
    ids = p.get("sketches") or []
    if len(ids) != 2:
        raise ValueError("Tam iki taslak seçin")
    t, gap = features.positive(p, "t", 2, "Sac kalınlığı"), features.num(p, "gap", 1)
    A, B = (Outline(st.sketch(i)) for i in ids)
    if A.closed != B.closed:
        raise ValueError("Taslakların ikisi de açık veya ikisi de kapalı olmalı")
    if A.closed:
        if gap <= 0:
            raise ValueError("Kapalı taslaklarda sacın açılabilmesi için bir ek boşluğu gerekir")
        B.back = A.area().dot(B.area()) < 0
        long = max(((x, y) for x, y, e in A.pieces() if e.geomType() == "LINE"), key=lambda q: q[1] - q[0], default=None)
        A.s0 = (long[0] + long[1]) / 2 if long else 0  # the seam goes to the middle of a flat side
        o, d = A.at(0)
        S = [B.L * i / 720 for i in range(720)]

        def miss(s):
            q, w = B.raw(s)
            w = w * (-1 if B.back else 1)
            return (w.normalized() - d.normalized()).Length * B.L + (q - o).Length * 0.01
        s = min(S, key=miss)
        step = B.L / 720
        for _ in range(40):
            s = min((s - step, s, s + step), key=miss)
            step /= 1.6
        flat = next(((x, y) for x, y, e in B.pieces() if e.geomType() == "LINE" and x - 1e-6 <= (B.L - s if B.back else s) <= y + 1e-6), None)
        if flat and len(B.pieces()) > 1:
            s = (flat[0] + flat[1]) / 2
            s = B.L - s if B.back else s
        B.s0 = s
    elif (A.at(0)[0] - B.at(0)[0]).Length + (A.at(A.L)[0] - B.at(B.L)[0]).Length > (A.at(0)[0] - B.at(B.L)[0]).Length + (A.at(A.L)[0] - B.at(0)[0]).Length:
        B.back, B.s0 = True, B.L
    pairs, exact = matched(A, B)
    faces = []
    for (a0, a1), (b0, b1) in pairs:
        ea = between(A, a0, a1) if a1 - a0 > 1e-6 else None
        eb = between(B, b0, b1) if b1 - b0 > 1e-6 else None
        if ea is None and eb is None:
            continue
        if ea is None or eb is None or (exact and ea.geomType() == eb.geomType() == "LINE"):
            P = [A.at(a0)[0], *([A.at(a1)[0]] if ea else []), *([B.at(b1)[0]] if eb else []), B.at(b0)[0]]
            faces.append(cq.Face.makeFromWires(cq.Wire.makePolygon(P, close=True)).wrapped)
        else:
            faces.append(BRepFill.Face_s(ea.wrapped, eb.wrapped))
    from surfaces import sewn
    s, shape = sewn(faces, 1e-4)
    shells = cq.Shape.cast(shape)
    base = cq.Shell.makeShell([shells]) if shells.ShapeType() == "Face" else shells.Shells()[0] if len(shells.Shells()) == 1 else None
    if base is None:
        raise ValueError("Bu iki taslak arasında tek parça sac oluşmadı")
    m = BRepOffset_MakeOffset()
    m.Initialize(base.wrapped, t * (-1 if p.get("flip") else 1), 1e-5, BRepOffset_Skin, True, False, GeomAbs_Intersection, True)
    m.MakeOffsetShape()
    if not m.IsDone() or not cq.Shape.cast(m.Shape()).isValid() or not cq.Shape.cast(m.Shape()).Solids():
        raise ValueError("Bu geçişe bu kalınlık verilemedi; kalınlığı küçültün veya köşe yarıçaplarını büyütün")
    extra = []
    for i, f in enumerate(base.Faces()):
        extra += [(g, f"{fid}/out/{i}") for g in m.Generated(f.wrapped)] + [(f.wrapped, f"{fid}/in/{i}")]
    made = carry(m, [], solid(m.Shape()), fid, extra)
    if A.closed:  # opened along the seam
        (P, d), Q = A.at(0), B.at(0)[0]
        z = (Q - P).normalized()
        n = d.cross(z).normalized()
        y = z.cross(n)
        low, tall, wide = P - z * (3 * t), (Q - P).Length + 6 * t, 2.5 * t
        W = [low + y * (a * gap / 2) + n * (b * wide) for a, b in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        slot = cq.Solid.extrudeLinear(cq.Face.makeFromWires(cq.Wire.makePolygon(W, close=True)), z * tall)
        made = boolean("cut", made, [Body(solid(slot.wrapped), fid=fid, tag="seam")], fid)
    if not exact and _twisted(faces):
        st.errors.append({"id": fid, "message": "Bu iki taslak arasındaki yüzey iki yönde de eğri; açınımı yaklaşık olur. Tam açınım için paralel düzlemlerde, doğru ve yaylardan oluşan taslaklar kullanın", "warn": True})
    st.apply(fid, made, p.get("op", "new"), p.get("target"))


def _twisted(faces):
    """Does the wall turn along its straight lines? Then it cannot be bent from flat sheet exactly."""
    for f in faces:
        s = BRepAdaptor_Surface(f)
        if is_flat(f):
            continue
        for a in (0.1, 0.5, 0.9):
            N = [cq.Face(f).normalAt(cq.Vector(s.Value(s.FirstUParameter() + (s.LastUParameter() - s.FirstUParameter()) * a, s.FirstVParameter() + (s.LastVParameter() - s.FirstVParameter()) * b))) for b in (0.02, 0.98)]
            if N[0].getAngle(N[1]) > math.radians(4):
                return True
    return False


# ---------- unrolling walls with straight lines in them ----------

class Strip:
    """A curved wall that is straight in one direction, laid flat line by line. Takes the place of sheet.Lay."""
    N = 240

    def __init__(self, face, p, u, w, P, U, W, t, k):
        self.face, self.round, self.P, self.U, self.W = face, None, P, U, W
        self.s, self.tool = BRepAdaptor_Surface(face), ShapeAnalysis_Surface(BRep_Tool.Surface_s(face))
        u0, u1, v0, v1 = BRepTools.UVBounds_s(face)
        self.box = (u0, u1, v0, v1)
        S = lambda a, b: cq.Vector(self.s.Value(a, b))  # noqa: E731

        def straight(line):
            Q = [line(i / 4) for i in range(5)]
            return (Q[-1] - Q[0]).Length > 1e-7 and max((q - Q[0]).cross(Q[-1] - Q[0]).Length / (Q[-1] - Q[0]).Length for q in Q) < 1e-5 * max(1, (Q[-1] - Q[0]).Length)
        X = [0.13, 0.5, 0.81]
        if all(straight(lambda z, a=a: S(u0 + (u1 - u0) * a, v0 + (v1 - v0) * z)) for a in X):
            self.along = "u"
        elif all(straight(lambda z, a=a: S(u0 + (u1 - u0) * z, v0 + (v1 - v0) * a)) for a in X):
            self.along = "v"
        else:
            raise ValueError("Yalnızca bir yönde düz olan yüzler açılabilir; çift eğrili yüz var")
        F, N = cq.Face(face), self.N
        lines, normals = [], []
        for i in range(N + 1):
            a = i / N
            q = [self.point(a, z) for z in (0.0, 1.0)]
            n = F.normalAt(self.point(min(max(a, 1e-6), 1 - 1e-6), 0.5))
            lines.append(q)
            normals.append(n)
        m = [(q[0] + q[1]) * 0.5 for q in lines]
        # does this side lie on the outside of the bend?
        open_ = sum((normals[i + 1] - normals[i]).dot(m[i + 1] - m[i]) for i in range(N))
        turn, run = sum(a.getAngle(b) for a, b in zip(normals, normals[1:])), sum((b - a).Length for a, b in zip(m, m[1:]))
        if open_ > 0 and turn > 1e-6 and run / turn < t:
            raise ValueError("Büküm yarıçapı sac kalınlığından küçük; sac parça değil")
        deep = t * (1 - k) if open_ > 0 else t * k
        mid = [[q - n * deep for q in two] for two, n in zip(lines, normals)]
        self.normals, self.outer, self.mid = normals, open_ > 0, [(a + b) * 0.5 for a, b in mid]
        a, b = (0.0, 0.0), ((mid[0][1] - mid[0][0]).Length, 0.0)
        flat = [(a, b)]
        for (a0, b0), (a1, b1) in zip(mid, mid[1:]):
            na = _third(a, b, (a1 - a0).Length, (a1 - b0).Length)
            nb = _third(na, b, (b1 - a1).Length, (b1 - b0).Length, a) if (b1 - b0).Length > 1e-12 else b
            a, b = na, nb
            flat.append((a, b))
        self.raw = flat
        q = self.local(p)
        d = self.local(p + u * 1e-3)
        d = (d[0] - q[0], d[1] - q[1])
        L = math.hypot(*d)
        d = (d[0] / L, d[1] / L)
        side = (-d[1], d[0])
        c = [sum(z[i] for two in flat for z in two) / (2 * len(flat)) for i in (0, 1)]
        if (c[0] - q[0]) * side[0] + (c[1] - q[1]) * side[1] < 0:
            side = (-side[0], -side[1])
        self.q, self.d, self.side = q, d, side

    def point(self, a, z):
        u0, u1, v0, v1 = self.box
        x, y = (a, z) if self.along == "u" else (z, a)
        return cq.Vector(self.s.Value(u0 + (u1 - u0) * x, v0 + (v1 - v0) * y))

    def local(self, q):
        uv = self.tool.ValueOfUV(gp_Pnt(*q.toTuple()), 1e-6)
        u0, u1, v0, v1 = self.box
        x, y = uv.X(), uv.Y()
        if self.s.IsUPeriodic():
            T, m = self.s.UPeriod(), (u0 + u1) / 2
            x -= round((x - m) / T) * T
        x, y = (x - u0) / (u1 - u0), (y - v0) / (v1 - v0)
        a, z = (x, y) if self.along == "u" else (y, x)
        a = min(max(a, 0.0), 1.0)
        A, B = self.point(a, 0.0), self.point(a, 1.0)
        L = (B - A).Length
        z = (q - A).dot(B - A) / L / L if L > 1e-9 else z
        i = min(int(a * self.N), self.N - 1)
        g = a * self.N - i
        P = [[self.raw[i][e][c] * (1 - g) + self.raw[i + 1][e][c] * g for c in (0, 1)] for e in (0, 1)]
        return tuple(P[0][c] + (P[1][c] - P[0][c]) * z for c in (0, 1))

    def at(self, q):
        x = self.local(q)
        r = (x[0] - self.q[0], x[1] - self.q[1])
        s, d = r[0] * self.d[0] + r[1] * self.d[1], r[0] * self.side[0] + r[1] * self.side[1]
        return (self.P[0] + self.U[0] * s + self.W[0] * d, self.P[1] + self.U[1] * s + self.W[1] * d)

    def track(self, e):
        return [self.at(e.positionAt(i / 48)) for i in range(49)]

    def flat(self):
        return rolled_out(self)

    def bends(self):
        """Lines along which a press would fold this wall, each for about 15 degrees."""
        A = [a.getAngle(b) for a, b in zip(self.normals, self.normals[1:])]
        whole = sum(A)
        if whole < math.radians(0.5):
            return []
        n = max(1, round(math.degrees(whole) / 15))
        out, done = [], 0.0
        marks = [(i + 0.5) * whole / n for i in range(n)]
        length = sum((b - a).Length for a, b in zip(self.mid, self.mid[1:]))
        for i, a in enumerate(A):
            while marks and done + a >= marks[0] - 1e-12:
                P = [self.at(self.point((i + 0.5) / self.N, z)) for z in (0.0, 1.0)]
                out.append({"p1": [round(c, 6) + 0.0 for c in P[0]], "p2": [round(c, 6) + 0.0 for c in P[1]], "angle": round(math.degrees(whole / n), 4), "r": round(length / whole, 3), "up": not self.outer})
                marks.pop(0)
            done += a
        return out


def _third(a, b, ra, rb, other=None):
    """The corner of a triangle over a line a-b at the given distances, on the left; or on the far side from `other`."""
    L = math.dist(a, b)
    if L < 1e-12:
        raise ValueError("Bu yüz bir noktada bitiyor; açılamadı")
    x = (ra * ra - rb * rb + L * L) / (2 * L)
    y = math.sqrt(max(ra * ra - x * x, 0))
    u = ((b[0] - a[0]) / L, (b[1] - a[1]) / L)
    P = [(a[0] + u[0] * x - u[1] * y * s, a[1] + u[1] * x + u[0] * y * s) for s in (1, -1)]
    if other is None:
        return P[0]
    side = lambda q: u[0] * (q[1] - a[1]) - u[1] * (q[0] - a[0])  # noqa: E731
    return P[0] if side(other) <= 0 else P[1]
