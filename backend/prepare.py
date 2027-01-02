"""Getting a model ready for analysis: finding what gives trouble, small details that can go, and faces cut in parts so that a load
or a support can stand on a piece of them."""
import logging
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepAlgoAPI import BRepAlgoAPI_Defeaturing, BRepAlgoAPI_Section
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepFeat import BRepFeat_SplitShape
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism
from OCP.GeomAbs import GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Sphere, GeomAbs_Torus
from OCP.gp import gp_Vec

import assembly
import surfaces
from kernel import carry, edges_of_face, middle


def refs_of(body):
    """The words by which each face is known outside, in the order of the body's faces."""
    seen, out = {}, []
    faces = [(f, n[0], cq.Face(f).Center().toTuple()) for f, n in body.faces()]
    for k, (_, name, c) in enumerate(faces):
        seen.setdefault(name, []).append((tuple(round(q, 3) for q in c), k))
        out.append({"f": name, "i": 0, "n": 1, "p": [round(q, 4) for q in c]})
    for g in seen.values():
        for i, (_, k) in enumerate(sorted(g)):
            out[k].update(i=i, n=len(g))
    return out


# ---------- what gives trouble ----------

def check(st):
    """[{bad, text, refs, body}] of everything that may stop an analysis or make its mesh needlessly fine."""
    out = []
    for bid, b in st.bodies.items():
        s = b.cq()
        if not s.Solids():
            out.append({"bad": 1, "body": bid, "text": "Kalınlığı olmayan yüzey gövdesi: analize girmez. KALINLASTIR ile katıya çevirin", "refs": []})
            continue
        if not BRepCheck_Analyzer(b.shape).IsValid():
            out.append({"bad": 1, "body": bid, "text": "Katının geometrisinde bozukluk var; ağ örülemeyebilir", "refs": []})
        refs, size = refs_of(b), s.BoundingBox().DiagonalLength
        slim, tiny, turned = [], [], []
        for (f, _), r in zip(b.faces(), refs):
            q = cq.Face(f)
            round_ = sum(e.Length() for e in q.Edges()) or 1
            if q.Area() < 0:
                turned.append(r)
            elif q.Area() < (size * 2e-3) ** 2:
                tiny.append(r)
            elif 2 * q.Area() / round_ < size * 5e-4:
                slim.append(r)
        short = [{"e": [a[0], c[0]], "i": i, "n": n, "p": [round(v, 4) for v in middle(e)]} for e, a, c, i, n in b.edges() if cq.Edge(e).Length() < size * 1e-3]
        if turned:
            out.append({"bad": 1, "body": bid, "text": f"{len(turned)} yüzün sınırı ters: bu gövdenin ağı örülemez", "refs": turned[:200]})
        for L, t in ((tiny, "çok küçük yüz"), (slim, "çok ince uzun yüz"), (short, "çok kısa kenar")):
            if L:
                out.append({"bad": 0, "body": bid, "text": f"{len(L)} {t}: ağ burada gereksiz sıklaşır", "refs": L[:200]})
    for x in assembly.clashes(st):
        out.append({"bad": 1, "body": x["a"], "other": x["b"], "text": f"İki gövde iç içe: ortak hacim {x['volume']:.4g} mm³", "refs": []})
    return out


# ---------- small details ----------

def inward(face, s):
    """Whether the material lies outside the round face, as around a hole."""
    ax = (s.Cylinder() if s.GetType() == GeomAbs_Cylinder else s.Cone()).Axis()
    u, v = (s.FirstUParameter() + s.LastUParameter()) / 2, (s.FirstVParameter() + s.LastVParameter()) / 2
    p = s.Value(u, v)
    n = cq.Face(face).normalAt(cq.Vector(p))
    d, o = cq.Vector(ax.Direction().XYZ()), cq.Vector(ax.Location())
    r = cq.Vector(p) - o
    return n.dot(r - d * r.dot(d)) < 0


def details(body, hole, fillet):
    """Groups of faces that make one small hole or belong to a small rounding: [(kind, size, [face numbers])]"""
    F = [f for f, _ in body.faces()]
    near = {k: set() for k in range(len(F))}
    for e, *_ in body.edges():
        L = [k for k, f in enumerate(F) if any(e.IsSame(q) for q in edges_of_face(f))] if len(F) < 400 else []
        for a in L:
            near[a] |= set(L) - {a}
    S, round_holes, blends = [BRepAdaptor_Surface(f) for f in F], {}, []
    for k, (f, s) in enumerate(zip(F, S)):
        t, whole = s.GetType(), abs(s.LastUParameter() - s.FirstUParameter()) > 2 * math.pi - 1e-6
        if t in (GeomAbs_Cylinder, GeomAbs_Cone) and whole and inward(f, s):
            round_holes[k] = s.Cylinder().Radius() * 2 if t == GeomAbs_Cylinder else 0
        elif not whole or t in (GeomAbs_Torus, GeomAbs_Sphere):
            r = s.Cylinder().Radius() if t == GeomAbs_Cylinder else s.Torus().MinorRadius() if t == GeomAbs_Torus else s.Sphere().Radius() if t == GeomAbs_Sphere else None
            if r is not None and r <= fillet + 1e-9:
                blends.append((k, r))
    out, used = [], set()
    for k, d in round_holes.items():
        if k in used:
            continue
        g, todo = {k}, [k]
        while todo:  # the other steps of the same hole
            for q in near[todo.pop()]:
                if q in round_holes and q not in g:
                    g.add(q)
                    todo.append(q)
                elif q not in g and near[q] and near[q] <= g | set(round_holes):  # a bottom or a shoulder
                    g.add(q)
                    todo.append(q)
        used |= g
        size = max(round_holes.get(q, 0) for q in g)
        if 0 < size <= hole + 1e-9:
            out.append(("hole", size, sorted(g)))
    if blends:
        left = dict(blends)
        while left:  # roundings that run into each other go together
            k = next(iter(left))
            g, todo, r = {k}, [k], left.pop(k)
            while todo:
                for q in near[todo.pop()]:
                    if q in left:
                        g.add(q)
                        todo.append(q)
                        r = max(r, left.pop(q))
            out.append(("fillet", r, sorted(g)))
    return out


def without(body, faces):
    b = BRepAlgoAPI_Defeaturing()
    b.SetShape(body.shape)
    for f in faces:
        b.AddFaceToRemove(f)
    b.SetToFillHistory(True)
    b.Build()
    new = cq.Shape.cast(b.Shape()) if b.IsDone() else None
    if new is None or not new.isValid() or not new.Solids() or abs(new.Volume() - body.volume()) < 1e-9 * body.volume():
        return None
    return new


def small(st, p):
    """What can be taken away: [{body, kind, size, refs}], only what the kernel is able to close."""
    out = []
    for bid, b in st.bodies.items():
        if not b.cq().Solids():
            continue
        F, refs = [f for f, _ in b.faces()], refs_of(b)
        found = details(b, float(p.get("hole") or 0), float(p.get("fillet") or 0))
        if not found:
            continue
        try:
            fine = without(b, [F[k] for *_, g in found for k in g]) is not None
        except Exception:  # every error of the kernel is a class of its own
            fine = False
        for kind, size, g in found:
            if not fine:
                try:
                    if without(b, [F[k] for k in g]) is None:
                        continue
                except Exception as e:
                    logging.info("detail left in: %r", e)
                    continue
            out.append({"body": bid, "kind": kind, "size": round(size, 4), "refs": [refs[k] for k in g]})
    return out


# ---------- a face in parts ----------

def make_splitface(st, fid, p, sets):
    """Cuts faces along a plane or along the lines of a sketch. The body keeps its shape."""
    if not sets:
        raise ValueError("Bölünecek yüz seçilmemiş")
    for bid, faces in sets.items():
        body = st.bodies[bid]
        if p.get("sketch"):
            sk = st.sketch(p["sketch"])
            bb = body.cq().BoundingBox()
            wall = walls(sk, 2 * bb.DiagonalLength + 2 * abs(sk["frame"].local(bb.center)[2]))
        else:
            wall = [surfaces.tool_shape(st, {"tool": p.get("about")}, body)[1]]
        cut, count = BRepFeat_SplitShape(body.shape), 0
        for f in faces:
            for w in wall:
                s = BRepAlgoAPI_Section(f, w)
                s.Build()
                E = cq.Shape.cast(s.Shape()).Edges() if s.IsDone() else []
                rim = [middle(e) for e in edges_of_face(f)]
                E = [e for e in E if e.Length() > 1e-6 and all(math.dist(middle(e.wrapped), m) > 1e-6 for m in rim)]
                if not E:
                    continue
                for line in cq.Wire.combine(E, 1e-5):
                    cut.Add(line.wrapped, f)
                    count += 1
        if not count:
            raise ValueError("Çizgi veya düzlem seçilen yüzden geçmiyor")
        cut.Build()
        if not cut.IsDone():
            raise ValueError("Yüz bu çizgiyle bölünemedi; çizgi yüzü boydan boya geçmeli veya kapalı olmalı")
        new = cut.Shape()
        if not cq.Shape.cast(new).isValid():
            raise ValueError("Yüz bu çizgiyle bölünemedi; çizgi yüzü boydan boya geçmeli veya kapalı olmalı")
        out = carry(cut, [body], new, fid)
        if out.map.Extent() <= body.map.Extent():
            raise ValueError("Yüz bu çizgiyle bölünmedi; çizgi yüzü boydan boya geçmeli veya kapalı olmalı")
        st.bodies[bid] = out
        st.gone[fid] = bid


def walls(sk, far):
    """The lines of a sketch raised through everything on both sides."""
    n = sk["frame"].n
    return [BRepPrimAPI_MakePrism(w.wrapped, gp_Vec(*(n * 2 * far).toTuple())).Shape() for w, _ in surfaces.outlines(sk, sk["frame"].moved(-far))]
