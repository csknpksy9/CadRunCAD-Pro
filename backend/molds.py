"""Mould halves round a part, and cores taken out of them.

A place of the block belongs to the half that can leave it: what lies over the part goes with the upper half, what lies under
it with the lower one. Beside the part the two meet at the parting height, and in a hole at the lower rim of that hole. What
can leave neither way is held by the part and becomes a slide of its own.
"""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane, GeomAbs_Sphere, GeomAbs_Torus
from OCP.gp import gp_Vec

import evaluate
import features
from kernel import Body, Frame, boolean, carry, face_center, listed, solid
from shapes import divided
from surfaces import wide_plane

FLAT = 1e-3  # sine of the angle below which a face counts as standing along the pull


def leaning(face, d):
    """(least, greatest) of the slope of a face against the pull."""
    f, S = cq.Face(face), []
    pts, _ = f.tessellate(max(0.01, f.BoundingBox().DiagonalLength / 200), 0.1)
    for q in pts:
        try:
            S.append(f.normalAt(q).dot(d))
        except Exception:  # the tip of a cone has no normal
            continue
    return (min(S), max(S)) if S else (0, 0)


def crossing(face, d):
    """The plane that parts a round face into the side that looks up and the side that looks down, or None."""
    s = BRepAdaptor_Surface(face)
    t = s.GetType()
    if t == GeomAbs_Sphere:
        return Frame(cq.Vector(s.Sphere().Location()).toTuple(), d.toTuple())
    if t == GeomAbs_Torus:
        a = s.Torus().Axis()
        n = cq.Vector(a.Direction().X(), a.Direction().Y(), a.Direction().Z())
        return Frame(cq.Vector(a.Location()).toTuple(), d.toTuple()) if abs(n.dot(d)) > 1 - 1e-6 else None
    if t == GeomAbs_Cylinder:
        a = s.Cylinder().Axis()
        n = cq.Vector(a.Direction().X(), a.Direction().Y(), a.Direction().Z())
        m = d - n * d.dot(n)
        return Frame(cq.Vector(a.Location()).toTuple(), m.normalized().toTuple()) if m.Length > 1e-6 else None
    return None


def parted(body, d, fid):
    """The body with every round face cut where it turns away from the pull; (body, up faces, down faces)"""
    for f, _ in list(body.faces()):
        lo, hi = leaning(f, d)
        if lo < -FLAT and hi > FLAT:
            fr = crossing(f, d)
            if fr is None:
                raise ValueError("Bir yüz çekme yönünde hem yukarı hem aşağı bakıyor; önce AYIRMAÇİZGİSİ ile o yüzü bölün")
            here = next((g for g, _ in body.faces() if math.dist(face_center(g), face_center(f)) < 1e-6), None)
            if here is not None:
                body = divided(body, [here], [wide_plane(fr, body)], fid)
    up, down = [], []
    for f, _ in body.faces():
        lo, hi = leaning(f, d)
        if hi > FLAT and lo < -FLAT:
            raise ValueError("Bir yüz çekme yönünde hem yukarı hem aşağı bakıyor; önce AYIRMAÇİZGİSİ ile o yüzü bölün")
        if hi > FLAT:
            up.append(f)
        elif lo < -FLAT:
            down.append(f)
    return body, up, down


def swept(faces, v, fid):
    out = []
    for f in faces:
        b = BRepPrimAPI_MakePrism(f, gp_Vec(*v.toTuple()))
        out.append(Body(solid(b.Shape()), fid=fid, tag="w"))
    return out


def levels(body, fr):
    """The heights at which the part has level edges."""
    Z = set()
    for e, *_ in body.edges():
        q = [fr.local(cq.Vector(*p))[2] for p in evaluate.drawn(e, 12)]
        if max(q) - min(q) < 1e-5:
            Z.add(round(sum(q) / len(q), 5))
    return sorted(Z)


def parting_height(body, fr):
    """The level edge around which the part is widest."""
    Z, best = levels(body, fr), None
    lo, hi = (f([fr.local(q)[2] for q in body.cq().tessellate(0.1)[0]]) for f in (min, max))
    for z in Z:
        area = 0
        for eps in (-1e-3, 1e-3):
            if lo < z + eps < hi:
                cut = body.cq().intersect(cq.Face.makePlane(1e5, 1e5, fr.at(0, 0, z + eps), fr.n))
                area = max(area, sum(cq.Face.makeFromWires(f.outerWire()).Area() for f in cut.Faces()))
        if best is None or area > best[1] * (1 + 1e-4):
            best = (z, area)
    return best[0] if best else (lo + hi) / 2


def solids(body, fid, tag):
    out = []
    for i, s in enumerate(body.cq().Solids() if body else []):
        b = Body(s.wrapped, fid=f"{fid}/{tag}{i}")
        for k, (f, _) in enumerate(list(b.faces())):
            b.names[k] = body.names_of(f) or b.names[k]
        out.append(b)
    return out


def box(fr, u0, u1, v0, v1, z0, z1, fid):
    f = cq.Face.makeFromWires(cq.Wire.makePolygon([fr.at(u, v, z0) for u, v in ((u0, v0), (u1, v0), (u1, v1), (u0, v1))], close=True))
    b = BRepPrimAPI_MakePrism(f.wrapped, gp_Vec(*(fr.n * (z1 - z0)).toTuple()))
    return carry(b, [], solid(b.Shape()), fid, [(b.FirstShape(), f"{fid}/low"), (b.LastShape(), f"{fid}/high")])


def join(parts, fid):
    return parts[0] if len(parts) == 1 else boolean("add", parts[0], parts[1:], fid) if parts else None


def make_mold(st, fid, p):
    bid = st.real(p.get("target"))
    if bid not in st.bodies or not st.bodies[bid].cq().Solids():
        raise ValueError("Kalıbı yapılacak katı parça seçilmemiş")
    d = st.axis(p.get("dir") or {"axis": "Z"})[1].normalized() * (-1 if p.get("flip") else 1)
    part, shrink = st.bodies[bid], features.num(p, "shrink")
    if shrink:
        if not -20 < shrink < 50:
            raise ValueError("Çekme payı yüzde -20 ile 50 arasında olmalı")
        whole = part.cq().Center()
        t = part.cq().moved(cq.Location(whole * -1)).scale(1 + shrink / 100).moved(cq.Location(whole))
        names = [n for _, n in part.faces()]
        part = Body(t.wrapped, dict(enumerate(names, 1)), fid)
    x = cq.Vector(1, 0, 0) if abs(d.x) < 0.9 else cq.Vector(0, 1, 0)
    fr = Frame((0, 0, 0), d.toTuple(), (x - d * x.dot(d)).normalized().toTuple())
    body, up, down = parted(part, d, fid)
    V = [fr.local(q) for q in body.cq().tessellate(0.05)[0]]
    (u0, v0, z0), (u1, v1, z1) = (tuple(f(q[k] for q in V) for k in range(3)) for f in (min, max))
    m, over, under = features.positive(p, "m", 25, "Kenar payı"), features.positive(p, "over", 25, "Üst pay"), features.positive(p, "under", 25, "Alt pay")
    if p.get("plane"):
        pl = st.frame(p["plane"])
        if abs(pl.n.dot(d)) < 1 - 1e-6:
            raise ValueError("Ayırma düzlemi çekme yönüne dik olmalı")
        level = pl.o.dot(d)
    else:
        level = parting_height(body, fr)
    if not z0 - under < level < z1 + over:
        raise ValueError("Ayırma düzlemi kalıp bloğunun dışında")
    U = (u0 - m, u1 + m, v0 - m, v1 + m)
    lo, hi, far = z0 - under, z1 + over, z1 - z0 + over + under + 1
    block = box(fr, *U, lo, hi, f"{fid}/b")
    inside = lambda b: boolean("common", b, [block], fid)  # noqa: E731
    above, below = (inside(join(swept(L, d * (far * s), fid), fid)) if L else None for L, s in ((up, 1), (down, -1)))
    # free to go up: over the part and not under any of it; the other way round for down; both at once: held
    top = solids(boolean("cut", above, [body, *([below] if below else [])], fid), fid, "a") if above else []
    low = solids(boolean("cut", below, [body, *([above] if above else [])], fid), fid, "c") if below else []
    both = boolean("common", above, [below], fid) if above and below else None
    held = [q for q in solids(boolean("cut", both, [body], fid), fid, "h") if q.volume() > 1e-3] if both else []
    column = join([q for q in (above, below) if q], fid)
    column = boolean("add", column, [body], fid)
    for q in solids(boolean("cut", block, [column], fid), fid, "o"):
        P = [fr.local(v.Center()) for v in q.cq().Vertices()]
        side = min(c[0] for c in P) < U[0] + 1e-6
        at = level if side else rim(body, q, fr, lo, hi, level)
        half = boolean("common", q, [box(fr, *U, max(at, lo), hi, f"{fid}/p")], fid) if at < hi else None
        rest = boolean("common", q, [box(fr, *U, lo, min(at, hi), f"{fid}/p")], fid) if at > lo else None
        top += [half] if half else []
        low += [rest] if rest else []
    if not top or not low:
        raise ValueError("Bu yönde kalıp ikiye ayrılamadı")
    cavity = join(top, fid)
    core = boolean("cut", block, [body, cavity, *held], fid)
    out = [max(solids(q, fid, t), key=lambda s: s.volume()) for q, t in ((cavity, "u"), (core, "l"))]
    loose = [s for q, k, t in ((cavity, 0, "v"), (core, 1, "k")) for s in solids(q, fid, t) if abs(s.volume() - out[k].volume()) > 1e-6 and s.volume() > 1e-3]
    made = [*out, *held, *loose]
    for i, b in enumerate(made):
        st.bodies[fid if i == 0 else f"{fid}.{i}"] = b
    st.tools[fid] = (made, "new", None)
    if p.get("hide"):
        st.bodies.pop(bid, None)
    if held or loose:
        st.errors.append({"id": fid, "message": f"Parçada çekme yönünde takılan {len(held) + len(loose)} yer var; bunlar ayrı yan maça gövdeleri olarak bırakıldı", "warn": True})


def rim(body, column, fr, lo, hi, level):
    """The height at which the halves meet inside a hole: its lower rim."""
    Z = []
    for f, _ in column.faces():
        for q in cq.Face(f).Vertices():
            c = q.Center()
            z = fr.local(c)[2]
            if lo + 1e-6 < z < hi - 1e-6:
                Z.append(z)
    probe = column.cq()
    for e, *_ in body.edges():
        P = evaluate.drawn(e, 8)
        if all(probe.distance(cq.Vertex.makeVertex(*q)) < 1e-4 for q in P[::max(1, len(P) // 4)]):
            Z += [fr.local(cq.Vector(*q))[2] for q in P]
    return min(Z) if Z else level


def make_core(st, fid, p):
    """A piece of a body inside an extruded sketch becomes a body of its own: a slide, an insert or a core pin."""
    bid = st.real(p.get("target"))
    if bid not in st.bodies:
        raise ValueError("Maçanın alınacağı kalıp gövdesi seçilmemiş")
    sk, body = st.sketch(p["sketch"]), st.bodies[bid]
    fr, a, b = sk["frame"], features.num(p, "a"), features.num(p, "b")
    if not a and not b:  # right through
        lo, hi = st.extent(fr)
        a, b = hi + 1, 1 - lo
    tools = features.prism(features.regions(sk, -b), fr.n * (a + b), fid)
    tools = tools if isinstance(tools, list) else [tools]
    core, rest = boolean("common", body, tools, fid), boolean("cut", body, tools, fid)
    if core is None or rest is None:
        raise ValueError("Taslak bu gövdenin içinden geçmiyor")
    st.bodies[bid], st.bodies[fid] = rest, core
    st.tools[fid] = ([core], "new", None)
