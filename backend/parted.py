"""Stepped holes from both sides, studs, and a model taken apart where its bodies, surfaces and planes cross."""
import math

import cadquery as cq
from OCP.BOPAlgo import BOPAlgo_MakerVolume
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace
from OCP.gp import gp_Lin
from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector

import features
import shapes
from kernel import Body, boolean, bulk, carry, listed, solid, transformed, translation

STEPS = {"cbore", "csink", "straight", "taper", "tap"}


def depth_of(st, o, n, target):
    """How far down the axis the material ends."""
    b = st.real(target) if target else None
    whole = cq.Compound.makeCompound([x.cq() for k, x in st.bodies.items() if b in (None, k)])
    s = IntCurvesFace_ShapeIntersector()
    s.Load(whole.wrapped, 1e-6)
    s.Perform(gp_Lin(o.toPnt(), (n * -1).toDir()), 1e-4, 1e6)
    D = [s.WParameter(i) for i in range(1, s.NbPnt() + 1)] if s.IsDone() else []
    if not D:
        raise ValueError("Deliğin altında malzeme yok; yönünü çevirin")
    return max(D)


def steps(rows, side):
    """[(radius above, radius below, height or None for 'all the rest')] of one side, from the surface inwards."""
    out = []
    for i, q in enumerate(rows):
        k, d, h = q.get("k", "straight"), features.positive(q, "d", 10, f"{side} {i + 1}. basamağın çapı"), features.num(q, "h")
        if k not in STEPS:
            raise ValueError(f"Bilinmeyen delik basamağı: {k}")
        last = i == len(rows) - 1
        if k == "csink":
            if last:
                raise ValueError("Konik havşadan sonra bir delik basamağı olmalı")
            small = below(rows[i + 1])
            if small >= d / 2:
                raise ValueError("Konik havşanın çapı altındaki delikten büyük olmalı")
            a = features.num(q, "a", 90)
            if not 0 < a < 180:
                raise ValueError("Havşa açısı 0 ile 180 derece arasında olmalı")
            out.append((d / 2, small, (d / 2 - small) / math.tan(math.radians(a / 2))))
            continue
        if h <= 0 and not last:
            raise ValueError(f"{side} {i + 1}. basamağın derinliği sıfırdan büyük olmalı")
        r = below(q)
        end = features.positive(q, "d2", d * 0.8, "Konik deliğin uç çapı") / 2 if k == "taper" else r
        if k == "taper" and h <= 0:
            raise ValueError("Konik deliğin derinliği verilmeli")
        out.append((r, end, h if h > 0 else None))
    return out


def below(q):
    """Radius a step starts with; a tapped one is drilled to the size of its core."""
    d = features.positive(q, "d", 10, "Çap")
    if q.get("k") != "tap":
        return d / 2
    pitch = features.num(q, "pitch") or shapes.coarse(d)
    if pitch >= d / 2:
        raise ValueError("Hatve bu çap için çok büyük")
    return (d - pitch) / 2


def make_advhole(st, fid, p):
    """A hole of several steps, from the near side and, when asked for, from the far side as well."""
    near, far = steps(p.get("near") or [], "Yakın tarafta"), steps(p.get("far") or [], "Uzak tarafta")
    if not near:
        raise ValueError("Yakın tarafta en az bir basamak olmalı")
    fr, at = features.places(st, p)
    tools = []
    for pid, q in at:
        o = fr.at(*q[:2])
        through = bool(far) or near[-1][2] is None
        T = depth_of(st, o, fr.n, p.get("target")) if through else None
        # down from the near side: (radius, height, name of the side that ends there)
        P, names, z = [(0, 0)], [], 0.0
        for i, (a, b, h) in enumerate(near):
            low = -T if h is None or (far and i == len(near) - 1 and a == b) else z - h
            P += [(a, z), (b, low)]
            names += [f"n{i}t", f"n{i}"]
            z = low
        if far:
            up, F, FN = -T, [(0, -T)], []
            for i, (a, b, h) in enumerate(far):
                top = z if h is None else up + h
                if h is None:  # the last step reaches up to the last one of the near side
                    top = -T + sum(q[2] or 0 for q in far) if near[-1][2] is None else -sum(q[2] or 0 for q in near)
                F += [(a, up), (b, top)]
                FN += [f"f{i}t", f"f{i}"]
                up = top
            if near[-1][0] == near[-1][1]:  # the last near step goes on to where the far ones end
                P[-1] = (P[-1][0], up)
                z = up
            if up > z + 1e-6 or up > P[-2][1] + 1e-6:
                raise ValueError("İki taraftaki basamakların toplamı parça kalınlığından fazla")
            if z > up + 1e-6:
                raise ValueError("İki taraftaki basamaklar birbirine ulaşmıyor; son basamağın derinliğini 0 yapın")
            P, names = P + F[::-1], names + ["mid"] + FN[::-1]
        elif not through and 0 < features.num(p, "tip", 118) < 180:
            P.append((0, z - near[-1][1] / math.tan(math.radians(features.num(p, "tip", 118) / 2))))
            names.append("tip")
        else:
            P[-1] = (P[-1][0], z - (1 if through else 0))
            P.append((0, P[-1][1]))
            names.append("tip")
        Q, N = [P[0]], []
        for n, q in zip(names, P[1:]):  # steps without length say nothing
            if math.dist(q, Q[-1]) > 1e-7:
                Q.append(q)
                N.append(n)
        tools.append(features.turned(o, fr, Q, N, pid, fid))
    st.apply(fid, tools, "cut", p.get("target"))


def make_stud(st, fid, p):
    """A threaded pin standing on a face: shaft, thread of a given length, chamfer, and a relief at the end of the thread."""
    fr, at = features.places(st, p)
    d, L = features.positive(p, "d", 10, "Çap"), features.positive(p, "h", 30, "Boy")
    pitch = features.num(p, "pitch") or shapes.coarse(d)
    T = features.num(p, "tl") or L
    r, c = d / 2, features.num(p, "c", 1)
    if not 0 < T <= L:
        raise ValueError("Diş boyu saplamanın boyundan uzun olamaz")
    if c < 0 or c >= min(r, L):
        raise ValueError("Pah, saplamanın yarıçapından ve boyundan küçük olmalı")
    P, names = [(0, L), (r - c, L), (r, L - c)] if c else [(0, L), (r, L)], ["end", "chamfer"] if c else ["end"]
    if p.get("relief"):
        rr, w = features.num(p, "rd") / 2 or r - 0.65 * pitch, features.num(p, "rw") or 2 * pitch
        z = max(L - T, 0)
        if not 0 < rr < r or z + w >= L - c:
            raise ValueError("Diş dibi kanalı saplamadan ince ve diş boyundan kısa olmalı")
        P += [(r, z + w), (rr, z + w), (rr, z)] + ([(r, z), (r, 0)] if z > 1e-6 else [])
        names += ["s", "ru", "relief"] + (["rl", "body"] if z > 1e-6 else [])
        T -= w
    else:
        P.append((r, 0))
        names.append("s")
    P.append((0, 0))
    names.append("foot")
    tool = features.turned(fr.at(*at[0][1][:2]), fr, P, names, "0", fid)
    if p.get("real"):
        alone = features.State()
        alone.bodies[fid] = tool
        side = next(n for _, ns in tool.faces() for n in ns if n.endswith("0.s"))
        shapes.make_thread(alone, f"{fid}/t", {"face": {"f": side}, "pitch": pitch, "len": T - c, "left": p.get("left"), "from": fr.at(*at[0][1][:2], L).toTuple()})
        tool = alone.bodies[fid]
    base = at[0][1]
    tools = [tool] + [transformed(tool, translation(fr.x * (q[0] - base[0]) + fr.y * (q[1] - base[1])), f"{fid}/{pid}") for pid, q in at[1:]]
    st.apply(fid, tools, p.get("op", "add"), p.get("target"))


def make_intersect(st, fid, p):
    """All the regions that bodies, surfaces and planes enclose together; the unwanted ones are left out."""
    ids = list(dict.fromkeys(st.real(b) for b in p.get("bodies") or []))
    if any(b not in st.bodies for b in ids):
        raise ValueError("Seçilen gövdelerden biri artık modelde yok")
    planes = p.get("planes") or []
    if len(ids) + len(planes) < 2:
        raise ValueError("En az iki gövde, yüzey veya düzlem seçin")
    src = [st.bodies[b] for b in ids]
    if not src:
        raise ValueError("En az bir gövde veya yüzey seçin")
    box = cq.Compound.makeCompound([b.cq() for b in src]).BoundingBox()
    R = box.DiagonalLength * 2 + 10
    for i, ref in enumerate(planes):
        fr = st.frame(ref)
        u, v, _ = fr.local(box.center)
        f = BRepBuilderAPI_MakeFace(fr.pln(), u - R, u + R, v - R, v + R).Face()
        src.append(Body(f, {1: (f"{fid}/p{i}",)}, fid))
    m = BOPAlgo_MakerVolume()
    m.SetArguments(listed([b.shape for b in src]))
    m.SetIntersect(True)
    m.SetRunParallel(True)
    m.Perform()
    parts = [] if m.HasErrors() else cq.Shape.cast(m.Shape()).Solids()
    if not parts:
        raise ValueError("Seçilenler kapalı bir bölge oluşturmuyor")
    parts.sort(key=lambda s: tuple(round(c, 3) for c in s.Center().toTuple()))
    mid, drop = [s.Center().toTuple() for s in parts], set()
    for q in p.get("drop") or []:
        drop.add(min(range(len(parts)), key=lambda i: math.dist(mid[i], q)))
    left = [i for i in range(len(parts)) if i not in drop]
    if not left:
        raise ValueError("En az bir bölge kalmalı")
    bodies = [carry(m, src, solid(parts[i].wrapped), fid) for i in left]
    if p.get("merge") and len(bodies) > 1:
        bodies = [boolean("add", bodies[0], bodies[1:], fid)]
    for b in ids:
        st.absorb(b, fid)
    st.refs[fid] = {"k": "regions", "at": [{"p": [round(c, 4) for c in q], "v": round(bulk(s.wrapped).Mass(), 4), "out": i in drop} for i, (q, s) in enumerate(zip(mid, parts))]}
    st.bodies[fid] = bodies[0]
    for i, b in enumerate(bodies[1:], 1):
        st.bodies[f"{fid}.{i}"] = b
