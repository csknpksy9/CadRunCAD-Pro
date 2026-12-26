"""Work on a bent sheet: welded and broken corners, marks for the press, pressed ribs, tabs in slots, vents and cross breaks."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder

import features
import folding
from bending import Bend, flat_solid, in_one_piece, sheet_face
from kernel import Body, boolean, edges_of_face, face_normal, find_edge, find_face, solid
from sheet import is_flat, mended, thickness_at


def dot_box(o, x, y, n, a0, a1, b0, b1, c0, c1, fid="", tag="x"):
    """A box from a point and three directions."""
    return flat_solid([o + x * a + y * b + n * c0 for a, b in ((a0, b0), (a1, b0), (a1, b1), (a0, b1))], n * (c1 - c0), fid, tag)


# ---------- corners ----------

def make_weld(st, fid, p):
    """Fills the corner between two bent walls, as a weld does. The flat pattern is that of the sheet without it."""
    refs = p.get("refs") or []
    if len(refs) != 2:
        raise ValueError("Köşeyi yapan iki dar uç yüzünü seçin")
    (bid, A), (other, B) = (find_face(st.bodies, r) for r in refs)
    if bid != other or not is_flat(A) or not is_flat(B):
        raise ValueError("Aynı sacın iki düz uç yüzünü seçin")
    body, tools, r = st.bodies[bid], [], features.num(p, "r")
    for face, mate in ((A, B), (B, A)):
        n, o = face_normal(face)
        two = folding.wall_of(body, mate)
        if abs(abs(two[0][0].dot(n)) - 1) > 1e-6:
            raise ValueError("Kaynaklı köşe, birbirine dik iki kenar arasında yapılır")
        d = max((q - o).dot(n) for _, q, _ in two)
        if d > 1e-6:
            tools.append(folding.stretched(body, face, d, f"{fid}/{len(tools)}"))
    if not tools:
        raise ValueError("Bu iki kenarın arasında doldurulacak yer yok")
    bead = boolean("add", tools[0], tools[1:], fid) if len(tools) > 1 else tools[0]
    bead = boolean("cut", bead, [body], fid)  # what is there already is no weld
    if bead is None:
        raise ValueError("Bu iki kenarın arasında doldurulacak yer yok")
    if r > 0:
        nA, nB = (face_normal(q)[0] for q in (A, B))
        up = nA.cross(nB).normalized()
        L = [(cq.Edge(e).positionAt(0.5).dot(nA + nB), e) for e, *_ in bead.edges() if cq.Edge(e).geomType() == "LINE" and abs(cq.Edge(e).tangentAt(0.5).dot(up)) > 1 - 1e-6]
        top = max(q for q, _ in L)
        try:
            bead = features.filleted(bead, [e for q, e in L if q > top - 1e-5], r, fid)
        except (RuntimeError, ValueError):
            raise ValueError("Kaynağın dış kavisi bu köşeye sığmıyor; yarıçapı küçültün") from None
    out = in_one_piece(boolean("add", body, [bead], fid), "Kaynak saca değmiyor")
    st.bodies[bid] = out
    st.mends[bid] = [*st.mends.get(bid, []), ([bead], None)]
    st.gone[fid] = bid


def make_break(st, fid, p):
    """Takes the sharpness off the corners of a sheet, seen flat: with a chamfer or a radius."""
    refs, d = p.get("refs") or [], features.positive(p, "d", 3, "Ölçü")
    if not refs:
        raise ValueError("Köşe kenarlarını veya sacın yüzlerini seçin")
    found = {}
    for ref in refs:
        if ref.get("e"):
            bid, e = find_edge(st.bodies, ref)
            found.setdefault(bid, []).append(e)
            continue
        bid, face = find_face(st.bodies, ref)
        if not is_flat(face):
            raise ValueError("Sacın düz yüzünü veya köşesinin kısa kenarını seçin")
        body, n = st.bodies[bid], face_normal(face)[0]
        t, own = thickness_at(body, face), []
        F, which = cq.Face(face), p.get("which", "out")
        for e, a, b, *_ in body.edges():
            E = cq.Edge(e)
            if E.geomType() != "LINE" or abs(E.Length() - t) > 1e-4 or abs(E.tangentAt(0.5).dot(n)) < 1 - 1e-6:
                continue
            if min(F.distance(cq.Vertex.makeVertex(*q.toTuple())) for q in (E.startPoint(), E.endPoint())) > 1e-5:
                continue
            two = [f for f, _ in body.faces() if any(e.IsSame(q) for q in edges_of_face(f))]
            if len(two) != 2 or not all(is_flat(f) for f in two):
                continue
            m, u, n2 = E.positionAt(0.5), E.tangentAt(0.5).normalized(), face_normal(two[1])[0]
            turn = folding.inwards(two[0], m, u).dot(n2)
            if abs(turn) > 1e-6 and (which == "all" or (turn < 0) == (which == "out")):
                own.append(e)
        if not own:
            raise ValueError("Bu yüzde kırılacak köşe yok")
        found.setdefault(bid, []).extend(own)
    for bid, E in found.items():
        only = []
        for e in E:
            if not any(e.IsSame(q) for q in only):
                only.append(e)
        try:
            body = features.filleted(st.bodies[bid], only, d, fid) if p.get("kind") == "round" else features.chamfered(st.bodies[bid], only, d, 0, fid)
        except RuntimeError:
            raise ValueError("Köşe kırma bu ölçüyle sığmadı; ölçüyü küçültün") from None
        st.bodies[bid] = body
        st.gone[fid] = bid


def round_bends(body):
    """The bends of a body, wherever they are."""
    out, faces = [], [f for f, _ in body.faces() if BRepAdaptor_Surface(f).GetType() == GeomAbs_Cylinder]
    for f in faces:
        s = BRepAdaptor_Surface(f).Cylinder()
        o, d = cq.Vector(s.Axis().Location()), cq.Vector(s.Axis().Direction())
        b = Bend([f], 0)
        m = o + b.mid * b.r
        m = m + d * (cq.Face(f).Center() - m).dot(d)
        if cq.Face(f).normalAt(m).dot(b.mid) > 0 or b.a > 2 * math.pi - 1e-3:
            continue
        for g in faces:
            r = BRepAdaptor_Surface(g).Cylinder().Radius()
            if r > b.r + 1e-6 and b.same(g, r) and cq.Face(f).distance(cq.Face(g)) < r - b.r + 1e-4:
                b.t = r - b.r
                out.append((b, f, g))
                break
    return out


def chosen_bends(st, refs):
    """[(body id, Bend)] for the round faces that were picked, or for all bends of the bodies whose flat faces were picked."""
    out = []
    for ref in refs:
        bid, f = find_face(st.bodies, ref)
        rows = round_bends(st.bodies[bid])
        if not is_flat(f):
            rows = [q for q in rows if f.IsSame(q[1]) or f.IsSame(q[2])]
        if not rows:
            raise ValueError("Bükümün yuvarlak yüzünü seçin")
        # ribs pressed over a bend leave its inside in pieces; it counts as the one bend it was
        first = [q for q, *_ in round_bends(mended(st, bid))] if st.mends.get(bid) else []
        for b, *_ in rows:
            m = b.o + b.d * (sum(b.spans[0]) / 2)
            b = next((q for q in first if q.alike(b.faces[0]) and q.spans[0][0] - 1e-6 < (m - q.o).dot(q.d) < q.spans[0][1] + 1e-6), b)
            if not any(o == bid and b.alike(q.faces[0]) and abs(b.spans[0][0] - q.spans[0][0]) < 1e-6 for o, q in out):
                out.append((bid, b))
    return out


def make_notch(st, fid, p):
    """Small cuts at both ends of a bend line that show the press operator where the sheet is bent."""
    if not p.get("refs"):
        raise ValueError("Bükümleri veya sacın düz bir yüzünü seçin")
    kind, w, d, cuts = p.get("kind", "tri"), features.positive(p, "w", 2, "En"), features.positive(p, "d", 1, "Derinlik"), {}
    for i, (bid, b) in enumerate(chosen_bends(st, p["refs"])):
        n, (lo, hi) = b.mid, b.spans[0]
        y = b.d.cross(n)
        if w / 2 >= b.r + b.t or 2 * d >= hi - lo:
            raise ValueError("Çentik bu büküm için çok büyük")
        for k, (s, x) in enumerate(((lo, b.d), (hi, b.d * -1))):
            o, key = b.o + b.d * s, f"{i}.{k}/"
            low, high = max(b.r * math.cos(min(b.a, math.pi) / 2) * 0.5, b.r - b.t * 0.5, 0), b.r + b.t * 1.5
            if kind == "round":
                q = Body(solid(cq.Solid.makeCylinder(w / 2, high - low, o + x * (d - w / 2) + n * low, n).wrapped), fid=fid, tag=key) if d >= w / 2 else None
                if q is None:
                    raise ValueError("Yuvarlak çentikte derinlik, enin yarısından az olamaz")
                if d > w / 2 + 1e-6:
                    q = boolean("add", q, [dot_box(o, x, y, n, -w, d - w / 2, -w / 2, w / 2, low, high)], fid)
            elif kind == "rect":
                q = dot_box(o, x, y, n, -w, d, -w / 2, w / 2, low, high, fid, key)
            else:
                q = flat_solid([o + n * low - y * (w / 2), o + n * low + x * d, o + n * low + y * (w / 2), o + n * low - x * d], n * (high - low), fid, key)
            cuts.setdefault(bid, []).append(q)
    for bid, T in cuts.items():
        st.apply(fid, T, "cut", bid)


def make_gusset(st, fid, p):
    """A rib pressed over a bend that keeps its two walls from opening."""
    if not p.get("refs"):
        raise ValueError("Bükümün yuvarlak yüzünü seçin")
    n, a, w, at = max(1, int(features.num(p, "n", 1))), features.positive(p, "a", 12, "Boy"), features.positive(p, "w", 8, "En"), features.num(p, "at", 50) / 100
    if not 0 <= at <= 1:
        raise ValueError("Yer yüzde 0 ile 100 arasında olmalı")
    for i, (bid, b) in enumerate(chosen_bends(st, p["refs"])):
        t, body = b.t, st.bodies[bid]
        if w <= 2 * t + 1e-6:
            raise ValueError(f"Bayrağın eni sac kalınlığının iki katından ({2 * t:.4g} mm) büyük olmalı")
        if b.a > math.radians(170):
            raise ValueError("Bu büküm bayrak için çok dik katlanmış")
        half = b.a / 2
        if a <= b.r * math.tan(half) + 1e-6:
            raise ValueError(f"Bayrağın boyu bu bükümde {b.r * math.tan(half):.4g} mm'den uzun olmalı")
        # the corner that the inner sides would make, and the way along each of them
        V = b.o + b.mid * (b.r / math.cos(half))
        ways = [((b.o + e * b.r) - V).normalized() for e in b.ends]
        W = b.o + b.mid * ((b.r + t) / math.cos(half))
        A, B = (V + q * a for q in ways)
        h = (A - V).dot(b.mid * -1) - t  # how far the slanted side of the hollow lies from the corner
        k = lambda o: (h + (o - V).dot(b.mid)) / ways[0].dot(b.mid * -1)  # noqa: B023,E731
        if h <= 1e-6 or k(W) <= 1e-6:
            raise ValueError("Bayrağın boyu bu kalınlık için çok kısa")
        lo, hi = b.spans[0]
        room = hi - lo - w
        if room < -1e-6 or n > 1 and (hi - lo) / n < w:
            raise ValueError("Bayrak bu büküme sığmıyor; enini veya sayısını azaltın")
        places = [lo + w / 2 + room * at] if n == 1 else [lo + (hi - lo) * (j + 0.5) / n for j in range(n)]
        solids, hollows, zones = [], [], []
        for j, s in enumerate(places):
            put = lambda P, wide, tag: flat_solid([q + b.d * (s - wide / 2) for q in P], b.d * wide, fid, f"{i}.{j}/{tag}")  # noqa: B023,E731
            solids.append(put([V, A, B], w, "a"))
            hollows.append(put([W, W + ways[0] * k(W), W + ways[1] * k(W)], w - 2 * t, "b"))
            skin = [A + b.ends[0] * t, B + b.ends[1] * t]
            zones.append(put([W, skin[0], A, B, skin[1]], w, "c"))
        flat = [boolean("common", body, [q], fid) for q in zones]
        for q, z in zip(solids, zones):
            free = boolean("cut", q, [body], fid)
            if free is None or free.volume() < 1e-6:
                raise ValueError("Bayrak için bükümün iç yanında yer yok")
        new = boolean("cut", boolean("add", body, solids, fid), hollows, fid)
        st.bodies[bid] = in_one_piece(new, "Bayrak sacı parçaladı; boyunu veya enini değiştirin")
        st.mends[bid] = [*st.mends.get(bid, []), (zones, flat)]
        st.gone[fid] = bid


# ---------- tabs in slots ----------

def make_tabslot(st, fid, p):
    """Tabs along the narrow end of one sheet and slots for them in another, so that the two find their place before welding."""
    if not p.get("edge") or not p.get("face"):
        raise ValueError("Sekmelerin çıkacağı dar yüzü ve yuvaların açılacağı sac yüzünü seçin")
    (a, rim), (b, face) = find_face(st.bodies, p["edge"]), find_face(st.bodies, p["face"])
    if not is_flat(rim) or not is_flat(face):
        raise ValueError("İki yüz de düz olmalı")
    n, o = face_normal(rim)
    m, q = face_normal(face)
    if n.dot(m) > -1 + 1e-6:
        raise ValueError("Dar yüz, yuvaların açılacağı yüze bakmalı")
    space = (q - o).dot(n)
    if space < -1e-6:
        raise ValueError("Dar yüz, yuvaların açılacağı yüzün önünde olmalı")
    t2, count = thickness_at(st.bodies[b], face), max(1, int(features.num(p, "n", 3)))
    L, c, more = features.positive(p, "l", 10, "Sekme boyu"), features.num(p, "c", 0.1), features.num(p, "h", 0)
    if c < 0 or space + t2 + more <= 1e-6:
        raise ValueError("Boşluk eksi olamaz ve sekme sacın içine girmeli")
    E = max((cq.Edge(e) for e in edges_of_face(rim) if cq.Edge(e).geomType() == "LINE"), key=lambda e: e.Length(), default=None)
    if E is None:
        raise ValueError("Dar yüzün düz bir kenarı yok")
    u = E.tangentAt(0.5).normalized()
    v = n.cross(u)
    P = [w.Center() for w in cq.Face(rim).Vertices()]
    lo, hi = min((w - o).dot(u) for w in P), max((w - o).dot(u) for w in P)
    s0, s1 = min((w - o).dot(v) for w in P), max((w - o).dot(v) for w in P)
    e0, e1 = features.num(p, "e0"), features.num(p, "e1")
    step = (hi - lo - e0 - e1) / count
    if e0 < 0 or e1 < 0 or step < L + 2 * c:
        raise ValueError("Bu kadar sekme bu kenara sığmıyor; sayısını veya boyunu azaltın")
    tabs, slots = [], []
    for i in range(count):
        x = lo + e0 + step * (i + 0.5)
        tabs.append(dot_box(o, u, v, n, x - L / 2, x + L / 2, s0, s1, 0, space + t2 + more, fid, f"t{i}/"))
        slots.append(dot_box(o, u, v, n, x - L / 2 - c, x + L / 2 + c, s0 - c, s1 + c, space, space + t2, fid, f"s{i}/"))
    for i, q in enumerate(tabs):
        root = boolean("common", st.bodies[a], [dot_box(o, u, v, n, lo + e0 + step * (i + 0.5) - L / 2, lo + e0 + step * (i + 0.5) + L / 2, s0, s1, -1e-2, 0)], fid)
        if root is None or root.volume() < 0.99e-2 * L * (s1 - s0):
            raise ValueError("Sekmelerden biri dar yüzün dışında veya bir boşluğun üstünde kalıyor")
    old = st.bodies[b]
    new = boolean("cut", old, slots, fid)
    if new is None or abs(old.volume() - new.volume() - sum(q.volume() for q in slots)) > 1e-3 * slots[0].volume():
        raise ValueError("Yuvalar öbür sacın düz yerine sığmıyor")
    st.bodies[b] = in_one_piece(new, "Yuvalar sacı parçaladı")
    st.bodies[a] = boolean("add", st.bodies[a], tabs, fid)
    st.gone[fid] = a


# ---------- vents ----------

def make_vent(st, fid, p):
    """An opening in the sheet with ribs across it: the outline from a sketch, ribs by number or as lines of the sketch."""
    sk = st.sketch(p["sketch"])
    bid, _, n, o, t = sheet_face(st, p, sk["frame"])
    fr = sk["frame"].moved((o - sk["frame"].o).dot(sk["frame"].n))
    ch = features.chains(sk["curves"])
    rings = sorted((cq.Face.makeFromWires(features.wire_of(c)) for closed, c in ch if closed), key=lambda f: -f.Area())
    if not rings:
        raise ValueError("Menfezin dış sınırı için taslağa kapalı bir şekil çizin")
    bb, w, a = rings[0].BoundingBox(), features.num(p, "w", 3), math.radians(features.num(p, "angle"))
    ribs, count, around, wide = [], int(features.num(p, "ribs", 3)), int(features.num(p, "rings", 0)), features.num(p, "rw", 2)
    if min(count, around, w, wide) < 0 or max(count, around) > 100:
        raise ValueError("Kaburga sayıları ve enleri eksi olamaz, sayı en çok 100 olabilir")
    if count and w <= 0 or around and wide <= 0:
        raise ValueError("Kaburga eni sıfırdan büyük olmalı")
    c, size = cq.Vector(bb.center.x, bb.center.y, 0), bb.DiagonalLength + 1
    x, y = cq.Vector(math.cos(a), math.sin(a), 0), cq.Vector(-math.sin(a), math.cos(a), 0)
    S = [(e.positionAt(k / 16) - c).dot(y) for e in rings[0].outerWire().Edges() for k in range(17)]
    strip = lambda q, d, L: cq.Face.makeFromWires(cq.Wire.makePolygon([q - d * L - side * (w / 2), q + d * L - side * (w / 2), q + d * L + side * (w / 2), q - d * L + side * (w / 2)], close=True))  # noqa: E731
    side = y
    for i in range(count):
        ribs.append(strip(c + y * (min(S) + (max(S) - min(S)) * (i + 1) / (count + 1)), x, size))
    for closed, part in ch:
        if not closed and w > 0:
            for q, *_ in part:
                if q["t"] != "line":
                    raise ValueError("Menfez taslağındaki kaburga çizgileri düz olmalı")
                A, B = cq.Vector(*q["p1"], 0), cq.Vector(*q["p2"], 0)
                d = (B - A).normalized()
                side = cq.Vector(-d.y, d.x, 0)
                ribs.append(strip((A + B) * 0.5, d, (B - A).Length / 2 + w / 2))
    lines = [f.outerWire() for f in rings[1:]]
    inner = rings[0].outerWire()
    reach = min(max(S) - min(S), max(q) - min(q)) / 2 if (q := [(e.positionAt(k / 16) - c).dot(x) for e in inner.Edges() for k in range(17)]) else 0
    for i in range(around):
        got = inner.offset2D(-reach * (i + 1) / (around + 1), "intersection")
        lines += got if len(got) == 1 else []
    for q in lines if wide > 0 else []:
        try:
            big, small = q.offset2D(wide / 2, "intersection"), q.offset2D(-wide / 2, "intersection")
            ribs.append(cq.Face.makeFromWires(big[0], [small[0]]))
        except Exception:
            raise ValueError("Menfezin halkalarından biri bu enle oluşmadı") from None
    left = rings[0].cut(*ribs) if ribs else rings[0]
    holes = [f for f in left.Faces() if f.Area() > 1e-4]
    if not holes:
        raise ValueError("Kaburgalar menfezi bütünüyle kapatıyor")
    r = features.num(p, "r")
    if r > 0:
        for i, f in enumerate(holes):
            W = f.outerWire()
            sharp = [q for q in W.Vertices() if _sharp(W, q)]
            try:
                f2 = cq.Face.makeFromWires(W.fillet2D(r, sharp), f.innerWires()) if sharp else f
            except Exception:
                f2 = None
            if f2 is None or not f2.isValid() or f2.Area() > f.Area():
                raise ValueError("Köşe kavisi menfezin boşluklarına sığmıyor; yarıçapı küçültün")
            holes[i] = f2
    old = st.bodies[bid]
    tool = features.prism([(features.placed(f, fr).wrapped, []) for f in holes], n * -t, fid)
    new = boolean("cut", old, [tool], fid)
    if new is None or len(new.cq().Solids()) != 1:
        raise ValueError("Menfez sacı parçaladı; kaburgaların iki ucu da dış sınıra ulaşmalı")
    if abs(old.volume() - new.volume() - sum(f.Area() for f in holes) * t) > 1e-3 * sum(f.Area() for f in holes) * t:
        st.errors.append({"id": fid, "message": "Menfezin bir bölümü sacın dışında veya bir boşluğun üstünde", "warn": True})
    st.tools[fid] = ([tool], "cut", bid)
    st.bodies[bid] = new
    st.gone[fid] = bid


def _sharp(wire, v):
    P = v.Center()
    T = []
    for e in wire.Edges():
        for k, s in ((0, 1), (1, -1)):
            if (e.positionAt(k) - P).Length < 1e-6:
                T.append(e.tangentAt(k).normalized() * s)
    return len(T) == 2 and T[0].dot(T[1]) > -1 + 1e-6


# ---------- cross breaks ----------

def make_cross(st, fid, p):
    """The two slight bends across a panel that stiffen it. As in other programs they are only noted: on the model as lines,
    in the flat pattern as bend lines with angle and radius."""
    if not p.get("face"):
        raise ValueError("Çapraz kırılacak düz yüzü seçin")
    bid, face = find_face(st.bodies, p["face"])
    if not is_flat(face):
        raise ValueError("Sacın düz yüzünü seçin")
    a, r = features.positive(p, "angle", 1, "Açı"), features.positive(p, "r", 2, "Büküm yarıçapı")
    thickness_at(st.bodies[bid], face)
    n, o = face_normal(face)
    F = cq.Face(face)
    if p.get("sketch"):
        L = [(q[2] * 2 - q[0], q[0]) for q in folding.lines_on(st, p, o, n)]
    else:
        E = max((e for e in F.outerWire().Edges() if e.geomType() == "LINE"), key=lambda e: e.Length(), default=None)
        if E is None:
            raise ValueError("Bu yüzün düz kenarı yok; çizgileri bir taslakla gösterin")
        x = E.tangentAt(0.5).normalized()
        y, P = n.cross(x), [e.positionAt(k / 8) for e in F.outerWire().Edges() for k in range(9)]
        X, Y = [(q - o).dot(x) for q in P], [(q - o).dot(y) for q in P]
        C = [o + x * i + y * j for i, j in ((min(X), min(Y)), (max(X), min(Y)), (max(X), max(Y)), (min(X), max(Y)))]
        L = [(C[0], C[2]), (C[1], C[3])]
    rows, pts = [], []
    for s, e in L:
        E = [q for q in cq.Edge.makeLine(s, e).intersect(F).Edges() if q.Length() > 1e-6]
        for q in E:
            rows.append((q.startPoint(), q.endPoint(), n, {"angle": a, "r": r, "up": not p.get("flip")}))
    if not rows:
        raise ValueError("Çizgiler yüzün üstünde değil")
    st.creases[bid] = [*st.creases.get(bid, []), *rows]
    if len(rows) == 2 and not p.get("sketch"):  # drawn as one line: along the first, back to the middle, along the second
        (s, e, *_), (g, h, *_) = rows
        m = (s + e) * 0.5
        pts = [s, e, m, g, h]
    else:
        pts = [q for s, e, *_ in rows for q in (s, e)]
    lift = n * 0.02
    st.paths[fid] = {"wire": cq.Wire.assembleEdges([cq.Edge.makeLine(rows[0][0], rows[0][1])]), "pts": [[round(v, 4) for v in (q + lift).toTuple()] for q in pts]}
