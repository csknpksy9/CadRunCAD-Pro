"""Turning. Everything here is drawn in the half plane of the axis: z to the right, radius up. The place where the middle of
the nose may be is the plane without the part grown by the shape of the insert, so walls that the insert can not reach stay out
of the path by themselves. Boring is the same thing upside down (radius counted negative)."""
import math

import cadquery as cq
import numpy as np
import shapely
from OCP.BRepAlgoAPI import BRepAlgoAPI_Common
from OCP.BRepBuilderAPI import BRepBuilderAPI_Sewing
from shapely.ops import substring

from kernel import find_face, solid

from .geom import EMPTY, LineString, Point, edge_points, fit, grow, lines, polys, union
from .holes import refs, rounds, screwed
from .passes import depths, listed
from .path import Path, arc_points

FAR = 400.0
HAIR = 1e-5  # a pass at the allowance itself runs this far outside of the line that it follows, or cutting it at that line would take the pass away


# ---------- the part as a turned shape ----------

def profile(job):
    """The part turned around its axis: every place it reaches at any angle, in the half plane (z, r)."""
    M, f = job.mesh, job.frame
    R = float(np.hypot(M.tris[:, :, 0], M.tris[:, :, 1]).max()) + 1
    z0, z1, a = float(M.lo[2]) - 1, float(M.hi[2]) + 1, 0.7137
    P = [f.at(r * math.cos(a), r * math.sin(a), z) for r, z in ((0, z0), (R, z0), (R, z1), (0, z1), (0, z0))]
    half, L = cq.Face.makeFromWires(cq.Wire.makePolygon(P)), []
    for b in job.bodies.values():
        c = BRepAlgoAPI_Common(half.wrapped, whole(b))
        for face in cq.Shape.cast(c.Shape()).Faces():
            rings = []
            for w in (face.outerWire(), *face.innerWires()):
                rings.append(ring([edge_points(e.wrapped, M.T) for e in w.Edges()]))
            L.append(shapely.Polygon(rings[0], [r for r in rings[1:] if r]))
    g = union([q.buffer(0) for q in L])
    if g.is_empty:
        raise ValueError("Parça bu eksenin çevresinde değil; dönme ekseni olarak silindirik bir yüz seçin")
    # what is not round sweeps out more than the cut shows
    T = np.stack([M.tris[:, :, 2], np.hypot(M.tris[:, :, 0], M.tris[:, :, 1])], 2)
    area = np.abs((T[:, 1, 0] - T[:, 0, 0]) * (T[:, 2, 1] - T[:, 0, 1]) - (T[:, 2, 0] - T[:, 0, 0]) * (T[:, 1, 1] - T[:, 0, 1])) / 2
    swept = shapely.union_all(shapely.polygons(T[area > 1e-5])) if (area > 1e-5).any() else EMPTY
    # a flat wall comes nearer to the axis between its corners
    B = np.array([(i / 6, j / 6, 1 - (i + j) / 6) for i in range(7) for j in range(7 - i)])
    P = np.einsum("bk,tkc->tbc", B, M.tris)
    rr = np.hypot(P[:, :, 0], P[:, :, 1])
    dip = rr.min(1) < T[:, :, 1].min(1) - 0.01
    if dip.any():
        swept = union([swept, *shapely.convex_hull(shapely.multipoints(np.stack([P[dip][:, :, 2], rr[dip]], 2)))])
    more = [q for q in polys(swept.difference(g.buffer(0.01))) if q.area > 0.01]
    if more:
        g = union([g, *(q.buffer(0.011) for q in more)]).buffer(0)
    j = [[round(v, 4) for c in q.exterior.coords for v in c] for q in polys(g)]
    return {"g": g, "round": not more, "json": j, "features": features(job, g)}


def whole(b):
    """The shape of a body, with loose faces sewn together to a solid where they close."""
    if b.cq().Solids():
        return b.shape
    sew = BRepBuilderAPI_Sewing(0.02)
    sew.Add(b.shape)
    sew.Perform()
    L = [solid(cq.Solid.makeSolid(s).wrapped) for s in cq.Shape.cast(sew.SewedShape()).Shells() if s.wrapped.Closed()]
    if not L:
        raise ValueError("Parça kapalı değil, yüzeylerinin arasında boşluk var. Tornalamak için önce Yüzeyler sekmesindeki Dikiş ile katıya çevirin")
    return cq.Compound.makeCompound([cq.Shape.cast(q) for q in L]).wrapped


def ring(E):
    """Edges of a closed outline in any order → its points as (z, r)"""
    E = [[(float(p[2]), float(math.hypot(p[0], p[1]))) for p in e] for e in E]
    out = E.pop(0)
    while E:
        k, rev = min(((i, r) for i in range(len(E)) for r in (0, 1)), key=lambda q: math.dist(out[-1], E[q[0]][-1 if q[1] else 0]))
        e = E.pop(k)
        out += (e[::-1] if rev else e)[1:]
    return out


def upper(g, z):
    """The outer radius at a height, 0 where there is nothing."""
    q = LineString([(z, 0), (z, FAR * 10)]).intersection(g)
    return q.bounds[3] if not q.is_empty else 0.0


DRILLS = (50, 40, 35, 30, 25)  # drills with inserts for the middle of a wide hole


def features(job, g):
    names, S = refs(job), seats(job)
    out = [{"k": "front", "z": job.part_top, "h": job.top - job.part_top, **edge(g, job.part_top)}] if job.top > job.part_top + 1e-3 else []
    rim = edge(shapely.affinity.scale(g, -1, 1, origin=(0, 0)), -job.part_bottom)
    out.append({"k": "outside", "d": round(2 * g.bounds[3], 3), "l": round(job.part_top - job.part_bottom, 3), **({"rim": rim["edge"]} if rim else {}), "rounds": [names[q["k"]] for q in S if not q["hollow"] and names[q["k"]]]})
    for z0, z1, r, top in grooves(g):
        out.append({"k": "groove", "z0": round(z0, 4), "z1": round(z1, 4), "d": round(2 * r, 4), "h": round(top - r, 4), "w": round(z1 - z0, 4)})
    # a hole in the middle
    mid = LineString([(g.bounds[0] - 1, 0.01), (g.bounds[2] + 1, 0.01)]).difference(g)
    open_ = [q for q in lines(mid) if q.bounds[2] > job.part_top + 0.5 and q.bounds[0] < job.part_top - 0.05]
    if open_:
        z = open_[0].bounds[0]
        thru = z < job.part_bottom - 0.5
        z = max(z, job.part_bottom)
        # the cone that the point of a drill leaves is no narrower hole: what counts starts above it
        cone = next((q for q in rounds(job) if q["hollow"] and math.hypot(q["x"], q["y"]) < 1e-3 and q["r0"] < 0.02 < q["r1"] and abs(q["z0"] - z) < 0.05 and q["z1"] < job.part_top - 0.05), None) if not thru else None
        tip = cone["z1"] - z if cone else 0.0
        rr = [lower(g, t) for t in np.linspace(z + tip + 0.05, job.part_top - 0.05, 200)] if z + tip < job.part_top - 0.1 else [cone["r1"]]
        wide = max(i for i, v in enumerate(rr) if v <= min(rr) + 0.01) + 1
        slim = round((job.part_top - z - tip) * wide / len(rr), 3)  # how far up from its bottom it is narrow
        out.append({"k": "inside", "d": round(2 * min(rr), 4), "big": round(2 * max(rr), 4), "z": round(z, 4), "l": round(job.part_top - z - tip, 4), **({"tip": round(tip, 4)} if tip else {}), "through": thru, "slim": slim, **mouth(g, z + tip, job.part_top), **({} if thru or cone and cone["r1"] > 0.6 * lower(g, (z + job.part_top) / 2) else bowl(g, z, job.part_top)), **({} if any(q["hollow"] for q in S) or not rounds(job) else {"milled": True}), "rounds": [names[q["k"]] for q in S if q["hollow"] and names[q["k"]]]})
    for q in screwed(job):
        if math.hypot(q["x"], q["y"]) < 1e-3:
            ends = [(z + s * (0.05 + 0.1 * k), s) for z, s in ((q["z1"], 1), (q["z0"], -1)) for k in range(31)]
            # the insert needs room in front of the thread, on the way in
            ok = {s: all((lower(g, z) == 0 and upper(g, z) == 0 or lower(g, z) > q["r"] - 0.02) if q["inner"] else upper(g, z) < q["r"] + 0.02 for z, w in ends if w == s) for s in (1, -1)}
            out.append({"k": "thread", **{k: v for k, v in q.items() if k not in ("x", "y")}, "clear": ok[1], "rear": ok[-1]})
    return out


def edge(g, top):
    """The chamfer, rounding or cone at the front of the outside: {edge: {l: length, h: height}}. In the clamping before, where this end was
    at the chuck, no insert got behind it."""
    first = last = upper(g, top - 0.005)
    l, still = 0.0, 0
    for i in range(1, 2001):
        v = upper(g, top - 0.005 - 0.02 * i)
        still = still + 1 if v < last + 1e-4 else 0
        if v < last - 1e-4 or v > last + 0.3 or still > 4:
            break
        if not still:
            l = 0.02 * i + 0.005
        last = v
    return {"edge": {"l": round(l, 2), "h": round(last - first, 3)}} if last > first + 0.03 else {}


def mouth(g, z, top):
    """How deep a wide drill may go into a stepped hole: {mouth: [[diameter, height where it has to stop, widest place below that]]}, the widest first"""
    Z = np.linspace(top - 0.05, z + 0.05, 200)
    free = np.minimum.accumulate([lower(g, t) for t in Z])  # the narrowest place on the way down
    L = []
    for d in DRILLS:
        on = np.flatnonzero(free >= d / 2 + 0.4)
        if len(on) and top - Z[on[-1]] > 0.5 * d:
            i = int(on[-1])
            L.append([d, round(float(Z[i]) - (0.05 if i == 199 else 0.0), 3), round(2 * max((lower(g, t) for t in Z[i + 1:]), default=0.0), 4)])
    return {"mouth": L} if L else {}


BARS = (25, 20, 16, 12, 10, 8, 6, 5, 4, 3, 2.5, 2, 1.5, 1)
DRILL_TIP = math.tan(math.radians(59))


def bowl(g, z, top):
    """A cavity that narrows down to its floor (dished, rounded or tapered), so that neither a drill nor a reamer makes its size:
    {bowl: {drill: [diameter, height its point goes to], bar: [diameter, lead angle], l: depth}}. The bar is the stoutest that can
    turn the floor as far as the axis: its back stands on the other side of it, over a floor that rises there again."""
    Z = np.linspace(z + 1e-3, top - 1e-3, 1500)
    R = np.maximum.accumulate([lower(g, t) for t in Z])
    if abs(R[-1] - lower(g, top - 1e-3)) > 1e-6 or any(lower(g, t) < v - 0.02 for t, v in zip(Z[::25], R[::25])):
        return {}  # it gets narrower again towards the mouth
    first, deep = float(R[0]), top - z
    k = int(np.searchsorted(R, 0.9 * R[int(0.6 * len(R))]))
    if R[-1] < 1.5 * max(first, 0.05) or (Z[min(k, len(Z) - 1)] - z) < 0.08 * deep and first > 0.5 * R[int(0.6 * len(R))] or np.interp(z + 0.02 * deep, Z, R) > 0.9 * np.interp(z + 0.5 * deep, Z, R):
        return {}  # steps with a level floor: the drill does those
    floor = lambda r: z if r <= first else float(np.interp(r, R, Z))  # noqa: E731
    drill = None
    for d in (20, 16, 12, 10, 8, 6, 5, 4, 3, 2, 1.5, 1):
        u = np.linspace(0, d / 2, 40)
        tip = max(floor(r) + 0.3 - r / DRILL_TIP for r in u)
        if d / 2 < R[-1] - 0.3 and top - tip > 0.3 * d + 0.5:
            drill = [d, round(tip, 3)]
            break
    if not drill:
        return {}
    best = None
    for lead in (17.5, 30):  # a usual angle where such a bar is stout enough
        for d in BARS:
            wide, slope = d + max(min(4.0, 0.2 * d), 0.0) + 0.3, math.tan(math.radians(lead))
            if 2 * R[-1] < 1.5 * wide or deep > 6 * d or drill[0] < wide + 0.3 and floor(wide / 2) > top - 0.5:
                continue
            x = np.linspace(0, min(wide, R[-1]), 24)
            if all(floor(y) < floor(a) + (a + y) * slope - 0.15 for a in x for y in np.linspace(0, wide - a, 12)[1:]):
                best = [d, lead] if best is None or d > best[0] else best
                break
        if best and deep <= 4 * best[0]:
            break
    return {"bowl": {"drill": drill, **({"bar": best} if best else {}), "l": round(deep, 3)}}


def handed(job, R):
    """What the first spindle hands over once the outside is turned there: the part, and at its new front a slice of the bar.
    Its hole is still to be made unless setup["after"] is 2."""
    g, z, bored = job.turned()["g"], job.part_top, job.setup.get("after") == 2
    if not bored:
        g = union([g, *(shapely.Polygon([a, b, (b[0], 0), (a[0], 0)]).buffer(0) for q in polys(g) for a, b in zip(q.exterior.coords, q.exterior.coords[1:]) if abs(a[0] - b[0]) > 1e-7)])
    return union([g, shapely.box(z, lower(g, z - 0.01) if bored else 0, job.top, upper(g, z - 0.01))]) if job.top > z + 1e-6 else g


def behind(job):
    """Shoulders that look towards the chuck and that even a slim insert can not cut square"""
    return [{"k": "behind", "z": round(q.bounds[2], 4), "d": round(2 * q.bounds[1], 2), "h": round(q.bounds[3] - q.bounds[1], 3), "l": round(q.bounds[2] - job.part_bottom, 3)} for q in Turn(job, {"k": "tfinish", "f": 0.1}, {"rc": 0.4, "ang": 35, "lead": 3}).out_of_reach() if q.bounds[3] - q.bounds[1] > 0.3]


def lower(g, z):
    """The radius of the hole at a height."""
    L = [q.bounds for q in lines(LineString([(z, 0), (z, FAR * 10)]).intersection(g))]
    return min((b[1] for b in L), default=0.0)


def grooves(g):
    """Level floors on the outside with higher walls on both sides: [(z0, z1, radius, height of the lower wall)]"""
    P = [c for q in polys(g) for c in [np.array(shapely.geometry.polygon.orient(q).exterior.coords)]]
    out = []
    for C in P:
        for a, b in zip(C, C[1:]):
            if a[0] - b[0] > 0.3 and abs(a[1] - b[1]) < 1e-6 and a[1] > 0.05:  # run from right to left on top
                z0, z1, r = b[0], a[0], a[1]
                left = max((upper(g, z) for z in np.linspace(max(g.bounds[0], z0 - max(3, z1 - z0)), z0 - 0.02, 40)), default=0) if z0 - g.bounds[0] > 0.05 else 0
                right = max((upper(g, z) for z in np.linspace(z1 + 0.02, min(g.bounds[2], z1 + max(3, z1 - z0)), 40)), default=0) if g.bounds[2] - z1 > 0.05 else 0
                top = min(left, right)
                near = min(upper(g, z0 - 0.3), upper(g, z1 + 0.3))
                if top > r + 0.05 and near > r + 0.04 and z1 - z0 < 40:
                    out.append((float(z0), float(z1), float(r), float(top)))
    return sorted(out, reverse=True)


def seats(job):
    """The cylinders around the axis itself: the diameters that can be turned."""
    return [q for q in rounds(job) if math.hypot(q["x"], q["y"]) < 1e-3 and abs(q["r0"] - q["r1"]) < 1e-6]


def sized(job, sizes, lens=None):
    """The turned shape with every size that has a tolerance at its own place → (shape, whether all were found).
    sizes: [{refs, a}], a: how much larger the radius is to be; lens: the same for shoulders and ends, a: how far along the axis.
    What lies between two diameters (chamfers, roundings) goes along with both, a chamfer beside a shoulder with that."""
    g, ok = diameters(job, sizes)
    if not lens:
        return g, ok
    S, m = [], job.mesh
    for s in lens:
        for ref in s.get("refs") or []:
            try:
                T = m.tris[m.own == m.number(find_face(job.bodies, ref)[1])]
            except ValueError:
                T = []
            if len(T) and np.ptp(T[:, :, 2]) < 1e-4:
                r = np.hypot(T[:, :, 0], T[:, :, 1])
                S.append((float(r.min()), float(r.max()), float(T[0, 0, 2]), float(s.get("a") or 0)))
            else:
                ok = False

    def ring_of(C):
        C = C[:-1]
        n, flat = len(C), [abs(C[i][0] - C[(i + 1) % len(C)][0]) < 1e-6 for i in range(len(C))]
        if not any(flat):
            return C
        D = [None] * n
        for i in range(n):
            if flat[i]:
                j, (lo, hi) = (i + 1) % n, sorted((C[i][1], C[(i + 1) % n][1]))
                d = next((q[3] for q in S if abs(q[2] - C[i][0]) < 1e-3 and q[0] - 0.2 < (lo + hi) / 2 < q[1] + 0.2), 0.0)
                D[i] = D[j] = d
        i = next(i for i in range(n) if D[i] is not None)
        k = i
        while k < i + n:
            e = k + 1
            while D[e % n] is None:
                e += 1
            run = [(C[q % n], C[(q + 1) % n]) for q in range(k, e)]
            long = [math.dist(a, b) if abs(a[1] - b[1]) < 1e-6 else 0.0 for a, b in run]  # a cylinder takes up the difference
            long = np.cumsum(long if sum(long) > 0 else [math.dist(a, b) for a, b in run])
            d0, d1 = D[k % n], D[e % n]
            for q in range(k + 1, e):
                D[q % n] = d0 + (d1 - d0) * long[q - k - 1] / long[-1]
            k = e
        return [(z + d, r) for (z, r), d in zip(C, D)]

    return (union([shapely.Polygon(ring_of(list(q.exterior.coords)), [ring_of(list(r.coords)) for r in q.interiors]).buffer(0) for q in polys(g)]) if S else g), ok


def diameters(job, sizes):
    g, S, all_ = job.turned()["g"], [], True
    around = {q["k"]: q for q in seats(job)}
    for s in sizes or []:
        hit = []
        for ref in s.get("refs") or []:
            try:
                q = around.get(job.mesh.number(find_face(job.bodies, ref)[1]))
            except ValueError:
                q = None
            if q:
                hit.append((q["z0"], q["z1"], q["r0"], float(s.get("a") or 0)))
        S += hit
        all_ = all_ and bool(hit)
    if not S:
        return g, all_

    def ring_of(C):
        L = []  # (start, end, shift or None) of every edge, level ones cut where a tolerance begins or ends
        for a, b in zip(C, C[1:]):
            if abs(a[1] - b[1]) > 1e-6 or abs(a[0] - b[0]) < 1e-6:
                L.append((a, b, None))
                continue
            here = [q for q in S if abs(q[2] - a[1]) < 1e-3]
            lo, hi = sorted((a[0], b[0]))
            Z = sorted({lo, hi, *(z for q in here for z in q[:2] if lo + 1e-4 < z < hi - 1e-4)}, reverse=bool(a[0] > b[0]))
            for u, v in zip(Z, Z[1:]):
                L.append(((u, a[1]), (v, a[1]), next((q[3] for q in here if q[0] - 1e-3 < (u + v) / 2 < q[1] + 1e-3), 0.0)))
        i = next((i for i, e in enumerate(L) if e[2] is not None), None)
        if i is None:
            return C
        L, out, k = L[i:] + L[:i], [], 0
        while k < len(L):
            a, b, d = L[k]
            if d is not None:
                out += [(a[0], a[1] + d), (b[0], b[1] + d)]
                k += 1
                continue
            n = k
            while n < len(L) and L[n][2] is None:
                n += 1
            run, d0, d1 = L[k:n], L[k - 1][2], L[n % len(L)][2]
            way = np.cumsum([math.dist(p, q) for p, q, _ in run])
            out += [(q[0], q[1] + d0 + (d1 - d0) * w / way[-1]) for (_, q, _), w in zip(run[:-1], way)]
            k = n
        return out

    return union([shapely.Polygon(ring_of(list(q.exterior.coords)), [ring_of(list(r.coords)) for r in q.interiors]).buffer(0) for q in polys(g)]), all_


# ---------- operations ----------

def fnum(p, k, d=0.0):
    from .mill import num
    return num(p, k, d)


def section(job, picked):
    """The round faces picked for a thread → (z of the lower end, of the upper end, radius) or None"""
    if not picked:
        return None
    K = [job.mesh.number(find_face(job.bodies, r)[1]) for r in picked]
    L = [q for q in seats(job) if q["k"] in K]
    if not L:
        raise ValueError("Diş için dönme ekseni üzerindeki silindirik bir yüz seçin")
    return min(q["z0"] for q in L), max(q["z1"] for q in L), L[0]["r0"]


def run_out(g, z0, r, h, P):
    """Where a thread that starts at z0 on a shaft of radius r comes to an end by itself: in the first groove or behind the section it
    stands on, half a groove far but no more than two turns. The smallest z of the part where there is none"""
    low, Z = g.bounds[0], np.arange(z0 - 0.02, g.bounds[0], -min(0.05, P / 8))
    R = np.array([upper(g, float(z)) for z in Z])
    on = np.flatnonzero(R > r - min(0.5 * h, 0.1))
    if not len(on):
        return low
    low_ = r - min(0.9 * h, max(0.25 * h, 0.1))  # a groove may be shallower than the thread
    off = np.flatnonzero(R[on[0]:] < low_)
    if not len(off):
        return low
    a = on[0] + off[0]
    back = np.flatnonzero(R[a:] >= low_)
    V = np.array([c[0] for q in polys(g) for c in q.exterior.coords])
    at = lambda z: float(V[np.abs(V - z).argmin()]) if np.abs(V - z).min() < 0.06 else float(z)  # noqa: E731
    start = at(Z[a])
    wide = start - (at(Z[a + back[0]]) if len(back) else low)
    return round(start - min(wide / 2, 2 * P), 3) if wide > 0.3 * P else low


def threaded(job, op, g):
    """Where a thread starts and ends along the axis: → (start, end, d, depth, notes). op.z1 is the start, op.z0 the end. What was left
    empty comes from the part: the end stops before the shoulder, in its undercut where there is one; so does one that was taken from
    the drawn thread (op.auto) and has no room for the tool. ValueError where the tool would run into the part."""
    P, inside, notes = fnum(op, "pitch", 1.5), bool(op.get("inside")), []
    h = fnum(op, "h") or (0.5413 if inside else 0.6134) * P
    d = fnum(op, "d") or 2 * (g.bounds[3] if not inside else 0)
    if d <= 0 or P <= 0:
        raise ValueError("Diş çapı ve hatve sıfırdan büyük olmalı")
    given = lambda k: op.get(k) not in (None, "")  # noqa: E731
    face = section(job, op.get("refs"))
    if face and not fnum(op, "d"):
        d = 2 * face[2] + (2 * h if inside else 0)
    has = upper(g, (face[0] + face[1]) / 2) if face else 0  # with what finishing is told to take off besides
    if face and not inside and not -0.5 * h < has - d / 2 < 0.05:
        raise ValueError(f"Seçilen yüzün çapı Ø{2 * has:.4g}, {op.get('std') or 'bu'} dişinin dış çapı Ø{d:.4g}. Bu yüze bu diş çekilemez: diş ölçüsünü ya da modeldeki çapı düzeltin")
    z0 = fnum(op, "z1", face[1] if face else job.part_top)
    long = fnum(op, "len")
    z1 = z0 - long if long > 0 and not given("z0") else fnum(op, "z0", face[0] if face else job.part_bottom)
    if given("z0") and given("z1") and z0 < z1:  # the boxes had each other's names before 0.64
        z0, z1 = z1, z0
    relief = False  # whether it ends in a groove
    if not given("z0") and not long > 0 and not inside:
        end = run_out(g, z0, d / 2, h, P)
        relief = end > g.bounds[0]
        z1 = max(z1, end) if not face else min(face[0], max(end, face[0] - 2 * P))
    if not given("z0") and z1 > job.part_bottom + 1e-6:  # a place that is known now: only a shoulder can still move it
        op = {**op, "z0": z1, "auto": 0 if relief else 1}
    if z0 <= z1:
        raise ValueError("Dişin başlangıcı ve bitişi ters veya aynı")
    # what the tip may not touch: larger than the thread, or for one inside, smaller than its hole; a tapered one grows along a shaft
    lo, hi, t = g.bounds[0] - 1, g.bounds[2] + 1, fnum(op, "t") / 2
    at = lambda z, r: max(0.0, r + (t * (z0 - (0 if inside else fnum(op, "g")) - z)) * (-1 if inside else 1))  # noqa: E731
    beyond = lambda r: shapely.Polygon([(lo, at(lo, r)), (hi, at(hi, r)), *([(hi, 0), (lo, 0)] if inside else [(hi, FAR), (lo, FAR)])]).buffer(0)  # noqa: E731
    over = lambda r: sorted(((q.bounds[0], q.bounds[2]) for q in polys(g.intersection(beyond(r))) if q.area > 1e-3), key=lambda q: -q[1])  # noqa: E731
    W, run = over(d / 2 - h - 0.1 if inside else d / 2 + 0.05 + (h if t else 0)), max(3 * P, 3.0)  # a tapered one starts on a surface that is still straight
    what = "küçük" if inside else "büyük"
    ahead = next((q for q in W if q[1] > z0 - 1e-3 and q[0] < z0 + run), None)
    if ahead:
        raise ValueError(f"Z {ahead[0]:.4g} ile {ahead[1]:.4g} arasında çap, diş çapı Ø{d:g} için fazla {what}: diş kalemi parçaya girer. Diş çapını ve Başlangıç Z değerini denetleyin")
    if any(a < z0 + run and b > z0 + max(P, 1.0) for a, b in over(d / 2 - 0.05 if inside else d / 2 - h + 0.05)):
        raise ValueError(f"Başlangıç Z {z0:.4g} malzemenin içinde: kalem dişe girmeden önce {run:.3g} mm boşluk ister. Dişi alından başlatın veya önüne kanal açın; dişin bittiği yer Bitiş Z kutusuna yazılır")
    wall = next((q[1] for q in W if q[1] <= z0 - 1e-3), None)
    if wall is None:
        return z0, z1, d, h, notes
    if relief:  # as near to the far side of the groove as the insert is wide
        z1 = max(z1, round(wall + P / 2 + 0.02, 3))
    if z0 - z1 < 3 * P and not inside:
        notes.append(f"Diş kısa: {z0 - z1:.3g} mm boya yalnız {(z0 - z1) / P:.1f} tur sığıyor")
    neck = min((upper(g, float(z)) for z in np.linspace(z1, wall, 9)[:-1]), default=0.0) if relief else 0.0
    if relief and neck > d / 2 - h + 0.02:
        notes.append(f"Çıkış kanalı Ø{2 * neck:.4g}, diş dibi Ø{2 * (d / 2 - h):.4g}: kanal dişten sığ, kalem kanalın tabanına da izini bırakır")
    tight = max(1.5, P)
    pulled = given("z0") and op.get("auto") and z1 < wall + max(2.0, 2.5 * P) - 1e-6
    if not given("z0") or pulled:
        free = shapely.box(wall, d / 2 - 0.02, z0, d / 2) if inside else shapely.box(wall, max(0.0, d / 2 - h - 0.02), z0, max(0.02, d / 2 - h))
        cut = max((q.bounds[2] - wall for q in polys(free.difference(g.buffer(1e-4))) if q.bounds[0] < wall + 1e-2), default=0.0)
        deep = 0.5 * P < cut < 0.8 * (z0 - wall)
        z1 = round(wall + (cut / 2 if deep else max(2.0, 2.5 * P)), 3)
        if not deep:
            notes.append(f"Omuzun önünde diş boşaltma kanalı yok: diş omuza {z1 - wall:.3g} mm kala, Z {z1:.4g} konumunda biter")
        if z1 >= z0 - P:
            raise ValueError(f"Diş için yer yok: omuz Z {wall:.4g} konumunda")
    if z1 - P / 2 < wall - 1e-6:
        raise ValueError(f"Bitiş Z {z1:g} omuzun içinde kalıyor: Z {wall:.4g} konumundan sonra çap Ø{d:g} dişten {what}. Bitiş Z en az {wall + tight:.4g} olmalı")
    if z1 - tight < wall - 1e-6 and given("z0") and not pulled:
        notes.append(f"Diş omuza {z1 - wall:.3g} mm kala bitiyor; diş ucunun genişliği sığmayabilir")
    return z0, z1, d, h, notes


class Turn:
    def __init__(self, job, op, tool):
        self.job, self.op, self.tool = job, op, tool
        self.s = -1 if op.get("inside") or op["k"] in ("bore", "borefin") else 1  # radius counted downwards when working inside
        g, found = sized(job, op.get("sizes"), op.get("lens"))
        self.g = g
        self.part = self.filled(g)
        self.f = self.more("f", 0.2, "İlerleme")
        self.rn = max(0.0, fnum(tool, "rc", 0.4))
        self.R = max(abs(job.box[0]), abs(job.box[3]))
        self.pilot = fnum(op, "pilot") / 2 or fnum(job.setup.get("stock") or {}, "hole") / 2
        self.path = Path(job.clear)
        self.out = self.R + 2 if self.s > 0 else -max(0.0, self.pilot - 0.5)  # radius for moving along the part
        self.allow = fnum(op, "allow")
        if not found:
            self.path.note("Toleranslı bir çap veya boy modelde bulunamadı; orası anma ölçüsüne işlenir. Toleranslı planı yenileyin")

    def filled(self, g):
        """The part as the side being worked on sees it: solid behind the surface, and going on at the back where it is held."""
        s, b = self.s, 0.0 if self.s > 0 else -FAR
        g = g if s > 0 else shapely.affinity.scale(g, 1, -1, origin=(0, 0))
        L = [g]
        for q in polys(g):
            C = np.array(q.exterior.coords)
            L += [shapely.Polygon([(z0, r0), (z1, r1), (z1, b), (z0, b)]).buffer(0) for (z0, r0), (z1, r1) in zip(C, C[1:]) if abs(z1 - z0) > 1e-7]
        if s < 0:  # a hole ends where the part does
            L = [q for q in L if not q.is_empty]
        z = g.bounds[0]
        g = union(L).buffer(1e-5, join_style="mitre").buffer(-1e-5, join_style="mitre")
        hit = LineString([(z + 2e-3, -FAR * 2), (z + 2e-3, FAR)]).intersection(g)
        g = union([g, shapely.box(z - 50, b, z + 1e-3, hit.bounds[3])]) if not hit.is_empty else g
        if s > 0 and self.op["k"] in ("trough", "tfinish", "tback") and not self.op.get("into"):
            for z0, z1, _r, top in grooves(self.g):  # left to a grooving tool
                g = union([g, shapely.box(z0 - 0.3, 0, z1 + 0.3, top)])
        return g

    def more(self, k, d, what):
        v = fnum(self.op, k, d)
        if v <= 0:
            raise ValueError(f"{what} sıfırdan büyük olmalı")
        return v

    # ---------- places for the nose ----------
    def insert(self):
        """The insert as points around the middle of its nose: a wedge from the nose upwards."""
        lead, eps = math.radians(fnum(self.tool, "lead", 5)), math.radians(fnum(self.tool, "ang", 80))
        A, B = (math.sin(lead), math.cos(lead)), (math.sin(lead + eps), math.cos(lead + eps))
        u = np.linspace(0, 2 * math.pi, 48 if self.rn <= 1.6 else 192, endpoint=False)
        c = np.c_[np.cos(u), np.sin(u)] * max(self.rn, 1e-3)
        return np.vstack([c, c + np.multiply(A, FAR), c + np.multiply(B, FAR)])

    def grown(self, shape, allow=0.0):
        """The part grown by a convex shape: where the reference point of the tool may not be."""
        L = []
        for q in polys(grow(self.part, allow) if allow else self.part):
            C = np.array(q.exterior.coords)
            C = C[np.r_[True, np.hypot(*np.diff(C, axis=0).T) > 1e-6]]
            H = np.concatenate([C[:-1, None, :] - shape[None], C[1:, None, :] - shape[None]], 1)
            L += [*shapely.convex_hull(shapely.multipoints(H)), q]
        return union(L)

    def tip(self, p):
        """From the middle of the nose to the point that is programmed: where the insert touches along z and along x."""
        return p[0] - self.rn, p[1] - self.rn

    # ---------- moves, given as (z, r) with r counted by self.s ----------
    def rapid(self, z=None, r=None):
        self.path.rapid(x=None if r is None else r * self.s, y=0.0, z=z)

    def feed(self, z, r, f=None):
        self.path.feed(r * self.s, 0.0, z, f or self.f)

    def follow(self, P, f=None):
        a = P[0]
        for s in fit(P, 0.003):
            if s[0] == "l":
                self.feed(*s[1], f)
            else:
                turn = s[3] * self.s
                self.path.moves.append([3 if turn > 0 else 2, round(s[1][1] * self.s, 4), 0.0, round(s[1][0], 4), round(s[2][1] * self.s, 4), round(s[2][0], 4), f or self.f])
            a = s[1]
        return a

    def start(self):
        z = self.job.top + 2
        self.path.moves.append([0, round(abs(self.out), 4), 0.0, round(max(z, self.job.clear), 4)])

    def leave(self):
        """Clear of the work: outwards first on the outside, along z first in a hole."""
        if self.s > 0:
            self.rapid(r=self.out)
        self.rapid(z=self.job.clear)

    def first(self):
        v = self.op.get("from")
        return None if v in (None, "") or self.s > 0 else min(fnum(self.op, "from"), self.job.part_top)

    def zend(self):
        v = self.op.get("bot")
        return self.job.part_bottom if v in (None, "") else fnum(self.op, "bot")

    # ---------- the operations ----------
    def face(self):
        top, end = self.job.top, fnum(self.op, "bot", self.job.part_top) + self.allow
        ap, r1 = self.more("ap", 1, "Paso"), self.pilot - 1 if self.pilot else -self.rn - 0.2
        self.start()
        for d in depths(top - end, ap, listed(self.op)):
            z = top - d
            self.rapid(r=self.R + 2)
            self.rapid(z=z)
            self.feed(z, r1)
            self.rapid(z=z + 1)
        self.leave()

    def rough(self):
        if self.op.get("dirn") == "x" and self.s > 0:
            return self.rough_in()
        if self.dish():
            return self.rough_dish()
        self.rough_along()
        if self.s > 0:
            self.canned()

    def canned(self):
        """The same work for the roughing cycle of the control: the finished shape, when it only grows towards the chuck."""
        way = self.path
        self.path = Path(self.job.clear)
        allow, self.allow = self.allow, 0.0
        try:
            self.finish()
            k = next(i for i, m in enumerate(self.path.moves) if m[0] != 0)
            P = [[1, *self.path.moves[k - 1][1:4], self.f], *(m for m in self.path.moves[k:self.shaped] if m[0] != 0)]
            up = all(b[1] >= a[1] - 1e-4 and b[3] <= a[3] + 1e-4 for a, b in zip(P, P[1:]))
            if len(P) > 1 and up and not self.op.get("aps"):  # the cycle knows only one depth
                way.cycle = {"k": "g71", "ap": self.more("ap", 2, "Paso"), "allow": allow, "f": self.f, "start": [round(self.R + 2, 4), round(self.job.top + 2, 4)], "moves": P}
        except ValueError:
            pass
        self.path, self.allow = way, allow

    def rough_in(self):
        """Towards the axis, layer by layer from the front: for short parts of a large diameter."""
        ap, bad = self.more("ap", 2, "Paso"), self.grown(self.insert(), self.allow)
        ze, zt = self.zend() + self.allow, self.job.part_top
        did = 0
        self.start()
        self.rapid(r=self.R + 2)
        for d in depths(zt - ze, ap, listed(self.op)):
            z = zt - d
            free = [q for q in lines(LineString([(z + self.rn + HAIR, self.R + 2 + self.rn), (z + self.rn + HAIR, 0)]).difference(bad)) if q.bounds[3] > self.R + self.rn]
            if not free or free[0].bounds[1] - self.rn > self.R - 0.05:
                continue
            r = free[0].bounds[1] - self.rn
            self.rapid(z=z)
            self.feed(z, r)
            self.feed(z + 0.5, r)
            self.rapid(r=self.R + 2)
            did += 1
        if not did:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        self.rapid(z=self.job.top + 2)
        way = self.path  # then once along the shape, over the steps
        self.path = Path(self.job.clear)
        self.finish()
        way.moves += self.path.moves[1:]
        self.path = way

    def dish(self):
        """Whether the hole narrows down to its floor and is turned as far as the axis; tip: how deep the drill went with its point"""
        return self.s < 0 and self.op.get("tip") not in (None, "")

    def rough_dish(self):
        """Layer by layer from the front, each from the wall to the axis: what the back of the bar passes on the other side is cut by then."""
        ap, bad, tip = min(self.more("ap", 1, "Paso"), max(0.1, 0.15 * fnum(self.tool, "d", 8))), self.grown(self.insert(), self.allow), fnum(self.op, "tip")
        top, rn, did, last = self.job.part_top, self.rn, 0, None
        self.start()
        self.rapid(r=-max(rn, self.pilot - 0.5))
        for d in depths(top - self.zend() - self.allow, ap, listed(self.op)):
            z = top - d
            free = [q for q in lines(LineString([(z + rn + HAIR, -self.R - 5), (z + rn + HAIR, rn)]).difference(bad)) if q.bounds[3] > rn - 1e-3 and q.length > 0.02]
            if not free:
                continue
            a, drilled = free[0].bounds[1] - rn, min(self.pilot, max(0.0, (z - tip) * DRILL_TIP))
            b = -max(rn, drilled - 0.3)
            if a > b - 0.02:
                continue
            self.rapid(z=z + d + 1 if last is None else z + ap + 0.3)
            self.rapid(r=a + 0.3 if last is None else max(a, last) + 0.3)
            self.feed(z + 0.3, a + 0.3)
            self.feed(z, a)
            self.feed(z, b)
            self.feed(z + 0.3, b)
            last, did = a, did + 1
        if not did:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        self.rapid(z=self.job.top + 2)
        way, self.path = self.path, Path(self.job.clear)  # then once along the shape, over the steps
        self.along()
        way.moves += self.path.moves[1:]
        self.path = way

    def rough_along(self):
        """Along the axis, layer by layer, each time as far as the finished shape lets the insert go."""
        ap = self.more("ap", 2, "Paso")
        bad = self.grown(self.insert(), self.allow)
        zf, ze = self.job.part_top + 1.0 + self.rn, self.zend()
        r0 = self.R if self.s > 0 else -self.pilot
        if self.s < 0 and self.pilot <= 0:
            raise ValueError("İçten tornalama için ön delik çapını girin")
        zs = self.first()  # where the cutting begins, when what lies before it has been made with a larger bar
        cut = self.stock().difference(grow(self.part, self.allow)).intersection(shapely.box(ze, -FAR * 10, (self.job.part_top if zs is None else zs) - 0.01, FAR * 10))
        if cut.is_empty:
            raise ValueError("Kaldırılacak malzeme kalmıyor")
        low = cut.bounds[1]
        D = depths(r0 - low, ap, listed(self.op))
        self.start()
        self.rapid(z=self.job.top + 2)
        edge = max(lines(shapely.boundary(bad)), key=lambda q: q.length)
        prev, did, done = {}, 0, []
        # going down behind a shoulder, the material must stay below the end of the real edge: finer layers there for an insert whose
        # edge at the back rises little, or its heel and the holder would press on what lies in front
        rise, le = math.radians(90 - fnum(self.tool, "lead", 5) - fnum(self.tool, "ang", 80)), fnum(self.tool, "le") or (12 if self.s > 0 else min(12, max(4, 0.55 * fnum(self.tool, "d", 16))))
        fine = max(0.3, le * math.sin(rise)) if rise > 0 and self.tool.get("ins") != "R" else math.inf
        ap, layers = max(b - a for a, b in zip([0.0, *D], D)), []  # the radius of each layer, and whether it is a whole one
        for a, b in zip([0.0, *D], D):
            m = max(1, math.ceil((b - a) / fine - 1e-6))
            layers += [(r0 - a - (b - a) * (j + 1) / m, j + 1 == m) for j in range(m)]
        if zs is not None:
            zf = zs + 1.0 + self.rn
        for r, last in layers:
            free = LineString([(ze + self.rn, r + self.rn + HAIR), (zf + 1, r + self.rn + HAIR)]).difference(bad)
            for k, q in enumerate(sorted(lines(free), key=lambda q: -q.bounds[2])):
                a, b = q.bounds[2], q.bounds[0]
                if a - b < 0.05 or not LineString([(a - self.rn, r), (b - self.rn, r)]).buffer(0.05).intersects(cut):
                    continue
                front = a > (self.job.part_top if zs is None else zs) + self.rn
                if front and not last:
                    continue
                did += 1
                a0 = (self.job.top if zs is None else zs) + 1 + self.rn if front else a
                za = self.tip((a, 0))[0]
                back = min((q[2] for q in done if q[0] < za <= q[1] + 1e-3), default=r0)  # what earlier layers really left here
                if not front:  # behind a shoulder: straight down from the layer before
                    if not grow(bad, -5e-3).disjoint(LineString([(a, r + self.rn), (a, back + self.rn + 0.5)])):
                        continue
                    self.rapid(r=self.out if self.s > 0 else back + 0.5)
                    self.rapid(z=self.tip((a0, 0))[0])
                    self.rapid(r=back + 0.5)
                    self.feed(self.tip((a0, 0))[0], r)
                else:
                    self.rapid(z=self.tip((a0, 0))[0])
                    self.rapid(r=r)
                self.feed(self.tip((b, 0))[0], r)
                # up along the wall to the layer before, so that no steps stay
                d1, p0 = edge.project(Point(b, r + self.rn)), prev.get(k)
                if p0 is not None and edge.distance(Point(b, r + self.rn)) < 1e-3:
                    d0 = edge.project(Point(p0))
                    if 1e-3 < abs(d0 - d1) < 6 * ap and edge.distance(Point(p0)) < 1e-3:
                        w = np.array(substring(edge, d1, d0).coords)
                        if (np.diff(w[:, 1]) > -1e-6).all():
                            self.follow(w - self.rn)
                at = self.path.at
                self.feed(at[2] + 0.5, self.off(at))
                prev[k] = (b, r + self.rn)
                done.append((self.tip((b, 0))[0], self.tip((a0, 0))[0], r))
                if front:
                    self.rapid(z=(self.job.top if zs is None else zs) + 2)
                else:  # the way back leads over the shoulder
                    self.rapid(r=self.out)
        if not did:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        self.leave()

    def stock(self):
        z0, z1 = self.job.bottom, self.job.top
        if self.s > 0 and self.job.setup.get("after"):
            return handed(self.job, self.R)
        return shapely.box(z0, 0, z1, self.R) if self.s > 0 else shapely.box(z0, -self.R, z1, -self.pilot)

    def finish(self):
        """Along the finished shape: once, or in the passes given one by one, the last of them on the shape itself."""
        L = listed(self.op) if self.op["k"] in ("tfinish", "borefin") else []
        allow, way, spring = self.allow, [], self.op.get("spring")
        try:
            for i in range(1, len(L)):
                self.allow, self.op["spring"] = allow + sum(L[i:]), 0
                self.along()
                way += self.path.moves
                self.path.moves = []
        finally:
            self.allow, self.op["spring"] = allow, spring or 0
        self.along()
        self.shaped += len(way)
        self.path.moves = way + self.path.moves

    def along(self):
        """Once along the finished shape, from the front to the chuck."""
        bad = self.grown(self.insert(), self.allow)
        edge = max(lines(shapely.boundary(bad)), key=lambda q: q.length)
        ze, zt = self.zend(), self.job.part_top if self.first() is None else self.first()
        spare = self.job.part_bottom - self.job.bottom  # bar behind the part: the nose goes past the end, or its rounding stays there
        if self.op["k"] == "tfinish" and self.s > 0 and self.op.get("bot") in (None, "") and spare > self.rn + 0.5:
            ze -= self.rn + 0.1
        C = np.array(edge.coords)
        if C[C[:, 0] > zt - 50][:, 1].size == 0:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        lim = shapely.box(ze + self.rn, (0.0 if self.s > 0 else -self.R - 5) + (self.rn if self.op.get("face") else 0), zt + self.rn + 1e-3, self.R + 5 if self.s > 0 else self.rn if self.dish() else -self.pilot + self.rn + 0.3)
        L = [q for q in lines(shapely.line_merge(edge.intersection(lim))) if q.length > 0.01]
        if not L:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        q = np.array(max(L, key=lambda q: q.bounds[2] * 1e3 + q.length).coords)
        if q[0][0] < q[-1][0]:
            q = q[::-1]
        if not self.op.get("face"):  # the front has been faced already: begin where the shape leaves it
            on = np.flatnonzero(q[:, 0] > zt + self.rn - 2e-3)
            q = q[on.max():] if len(on) else q
        if len(q) < 2:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        P = q - self.rn
        t = P[1] - P[0]
        t = t / np.hypot(*t)
        lead = P[0] - t * 1.5 if t[0] < -0.2 else P[0] + np.array([1.5, 0])
        self.start()
        self.rapid(z=max(lead[0], zt + 0.5) if self.first() is not None else max(lead[0], self.job.part_top + 0.5))
        if self.s < 0:
            lead[1] = min(lead[1], self.out) if lead[1] > self.out else lead[1]
        self.rapid(r=lead[1])
        self.feed(*lead)
        self.feed(*P[0])
        for _ in range(1 + int(fnum(self.op, "spring"))):
            self.follow(P)
            if _ < int(fnum(self.op, "spring")):
                self.away()
                self.rapid(r=self.out)
                self.rapid(z=lead[0])
                self.rapid(r=lead[1])
                self.feed(*P[0])
        self.shaped = len(self.path.moves)
        self.away()
        self.leave()
        if self.op.get("lone") and (h := max((c.bounds[3] - c.bounds[1] for c in self.out_of_reach()), default=0)) > 0.3:
            self.path.note(f"Aynaya bakan omuzda kater duvara giremiyor; {h:.3g} mm yüksekliğinde konik malzeme kalır. İşlem Planı'nı yeniden çalıştırın veya Omuz Arkası Tornalama ekleyin")

    def away(self):
        """Off the surface. Outside, the roughing insert has left a slope on the wall towards the chuck: out through it at feed."""
        at = self.path.at
        self.feed(at[2] + 0.3, self.off(at))
        if self.s > 0 and self.zend() > self.job.bottom + 0.05:
            self.feed(at[2] + 0.3, max(self.path.at[0], self.R + 0.5))

    def out_of_reach(self):
        """What this insert leaves standing in front of the walls that look towards the chuck: its own body is in the way there."""
        g, sh = self.part, self.insert()
        z0, z1, top = g.bounds[0], self.job.part_top + 1, self.R + 2
        free, box = shapely.box(z0 + 10, 0, z1 + 60, top).difference(self.grown(sh)), shapely.box(self.job.part_bottom, 0, z1, top)
        L = [free]
        for q in polys(free):
            for ring_ in (q.exterior, *q.interiors):
                C = np.array(ring_.coords)
                H = np.concatenate([C[:-1, None, :] + sh[None], C[1:, None, :] + sh[None]], 1)
                L += [*shapely.convex_hull(shapely.multipoints(H))]
        return [q for q in polys(box.difference(union(L)).difference(grow(g, 0.01))) if q.area > 0.05 and q.bounds[3] - q.bounds[1] > 0.1]

    def body(self):
        """The cutting end around the programmed place, to see what it has taken away."""
        if self.op["k"] in ("groove", "tback", "partoff"):
            return np.array([(0, 0), (self.wide(), 0), (self.wide(), FAR), (0, FAR)])
        return self.insert() + self.rn

    def standing(self):
        """The bar as the operations before this one have left it."""
        raw = self.stock()
        for op, tool, moves in self.op.get("done") or []:
            sh, at, L = Turn(self.job, op, tool).body(), None, []
            for m in moves:
                if m[0] == "comp":
                    continue
                for x, _, z in arc_points(m, at, True) if at and m[0] in (2, 3) else [m[1:4]]:
                    if at and max(x, at[0]) > -1:
                        L.append(np.vstack([sh + (at[2], at[0]), sh + (z, x)]))
                    at = (x, 0.0, z)
            raw = raw.difference(union(list(shapely.convex_hull([shapely.multipoints(p) for p in L]))))
        return raw

    def back(self):
        """The shoulders that look towards the chuck. A turning insert that cuts towards the chuck leans over them and leaves a cone; a
        square grooving insert goes straight in beside them, then finishes the wall and as much of the floor as the other can not reach."""
        w, rn = self.wide(), max(1e-3, min(self.rn, self.wide() / 2 - 1e-3))
        fine = self.op.get("fine") or {"rc": 0.4, "ang": 35, "lead": 3}
        cones = Turn(self.job, {"k": "tfinish", "f": 0.1, "sizes": self.op.get("sizes"), "lens": self.op.get("lens")}, fine).out_of_reach()
        if not cones:
            raise ValueError("Aynaya bakan, katerin giremediği dik bir omuz yok; bu işleme gerek yok")
        u = np.linspace(math.pi, 2 * math.pi, 24)
        c = np.c_[np.cos(u), np.sin(u)] * rn
        shape = np.vstack([c + (rn, rn), c + (w - rn, rn), [(0, FAR), (w, FAR)]])  # around its left corner
        bad, rough, ze = self.grown(shape), self.grown(shape, self.allow), self.zend()
        raw = self.standing()
        solid_ = np.array([(0, 0), (w, 0), (w, FAR), (0, FAR)])
        high = lambda z: max((p.bounds[3] for p in lines(LineString([(z, -1), (z, FAR)]).intersection(raw))), default=0.0)  # noqa: E731
        over = lambda z: raw.intersection(shapely.box(z - 0.1, 0, z + w + 0.1, FAR)).bounds[3] + 0.5  # noqa: E731

        def cut(a, b):
            nonlocal raw
            raw = raw.difference(shapely.convex_hull(shapely.multipoints(np.vstack([solid_ + a, solid_ + b]))))

        def above(z):
            self.rapid(z=z)
            r = min(self.out, over(z))
            self.rapid(r=r)
            return r

        self.start()
        self.rapid(r=self.out)
        did, short, skin = 0, False, grow(self.part, self.allow + 0.1)
        lumps = [q for q in polys(raw.intersection(shapely.box(ze, 0, self.job.part_top, FAR)).difference(skin)) if q.area > 0.1]
        for cone in sorted(cones, key=lambda q: -q.bounds[2]):
            wall = cone.bounds[2]
            if wall - w < ze - 1e-6:
                short = True
                continue
            # straight in, from the wall towards the chuck, wherever more than the allowance is left
            here = [q for q in lumps if q.distance(cone) < self.allow + 0.2]
            lo = max(ze, min((q.bounds[0] for q in here), default=wall))
            stop = max([q.bounds[2] for q in cones if q.bounds[2] < wall - 0.1], default=-FAR)
            hi, floor = wall - w - self.allow, None
            z, peck = hi, fnum(self.op, "q")
            while here and z > max(lo, stop) - 0.8 * w:
                z = max(z, ze)
                r, h = self.reach(rough, z), over(z)
                if h - 0.5 > r + 0.05 and raw.intersection(shapely.box(z, r, z + w, FAR)).area > 0.05:
                    h = above(z)
                    while peck > 0 and h - peck > r + 0.05:
                        h -= peck
                        self.feed(z, h)
                        self.rapid(r=h + 0.3)
                    self.feed(z, r)
                    cut((z, r), (z, self.out))
                    self.rapid(r=self.out)
                    did += 1
                if z <= ze:
                    break
                z -= 0.8 * w
            # down the wall and along the floor to where the turning insert can go on
            end = max(ze, min(cone.bounds[0] - 0.5 - rn, wall - w - 0.2))
            while end > max(ze, wall - w - 20) and self.reach(bad, end + 0.3) > cone.bounds[1] + 0.02:  # past a rounding or chamfer at the foot
                end = max(ze, end - 0.1)
            q = [p for p in lines(shapely.line_merge(shapely.boundary(bad).intersection(shapely.box(end, -1, wall - w + 1.0, cone.bounds[3] + 0.3)))) if p.length > 0.05]
            if not q:
                continue
            P = np.array(min(q, key=lambda p: (round(p.distance(Point(wall - w, cone.bounds[1])), 1), -p.length)).coords)
            P = P[::-1] if P[0][1] < P[-1][1] - 1e-6 else P
            above(P[0][0])
            self.feed(*P[0])
            self.follow(P)
            for a, b in zip(P, P[1:]):
                cut(a, b)
            self.feed(P[-1][0], P[-1][1] + 0.5)
            self.rapid(r=self.out)
            did += 1
        if short:
            self.path.note(f"Bir omzun arkası {w:g} mm katerden dar; orası işlenmedi, daha dar bir kanal kateri seçin")
        if not did:
            raise ValueError(f"Omuzun arkasındaki yer {w:g} mm katerden dar; daha dar bir kanal kateri seçin")
        self.leave()

    def off(self, at):
        """A little away from the surface, but in a hole not across its middle."""
        r = at[0] * self.s
        return r + 0.5 if self.s > 0 else max(r, min(r + 0.5, self.out))

    def groove(self):
        """Straight in side by side, then both walls and the floor."""
        w, rn = self.wide(), min(self.rn, self.wide() / 2 - 1e-3)
        u = np.linspace(math.pi, 2 * math.pi, 24)
        c = np.c_[np.cos(u), np.sin(u)] * max(rn, 1e-3)
        shape = np.vstack([c + (rn, rn), c + (w - rn, rn), [(0, FAR), (w, FAR)]])  # around its left corner
        z0, z1 = fnum(self.op, "z0"), fnum(self.op, "z1")
        if z1 - z0 < w - 1e-4:
            raise ValueError(f"Kanal {z1 - z0:g} mm, takım {w:g} mm: takım kanala sığmıyor")
        tight = z1 - z0 < w + 0.01
        if tight:  # as wide as the groove: a hair of play, else there is no place left for it between the walls
            shape[:, 0] = np.clip(shape[:, 0], 0.005, w - 0.005)
        bad = self.grown(shape, 0)
        rough = self.grown(shape, self.allow) if self.allow and z1 - z0 > w + 2 * self.allow else bad
        g, s = self.part, self.s
        if s < 0 and self.pilot <= 0:
            raise ValueError("İç kanal için ön delik çapını girin")
        L = [z for q in polys(g) for z, r in q.exterior.coords]
        if min(self.reach(g, z0 - 0.3), self.reach(g, z1 + 0.3)) < -FAR + 1:
            raise ValueError("Kanalın iki yanında duvar yok; sınırlarını denetleyin")
        (lc, lb), (rc, rb) = self.crest(z0, -1, z1 - z0), self.crest(z1, 1, z1 - z0)
        top = min(lc, rc)
        tl, tr = max(top, lb), max(top, rb)  # beside a shoulder on to where its rounding ends: the turning insert does not get down there
        mid = (z0 + z1 - w) / 2 + (0.0025 if tight else 0)
        if self.reach(bad, mid) > top - 1e-3:
            raise ValueError(f"Z {z0:g} ile {z1:g} arasında, iki yanından derin bir kanal yok; sınırlarını denetleyin")
        # the groove with its walls and their roundings
        lo, hi = (mid, mid) if tight else (z0, z1 - w)
        while not tight and lo > min(L) and self.reach(bad, lo - 0.02) < tl - 1e-3 and z0 - lo < 20:
            lo -= 0.02
        while not tight and hi < max(L) - w and self.reach(bad, hi + 0.02) < tr - 1e-3 and hi - z1 + w < 20:
            hi += 0.02
        n = max(1, math.ceil((hi - lo) / (0.8 * w)))
        Z = [lo + (hi - lo) * (i + 0.5) / n for i in range(n)] if n > 1 else [(lo + hi) / 2]
        self.start()
        self.rapid(r=self.out)
        peck = fnum(self.op, "q")
        over = max(tl, tr, (self.R if s > 0 else -self.pilot) if self.op.get("raw") else top) + 0.5
        for z in Z:
            self.rapid(z=z)
            self.rapid(r=over)
            r = self.reach(rough, z)
            h = over
            while peck > 0 and h - peck > r + 0.05:
                h -= peck
                self.feed(z, h)
                self.rapid(r=h + 0.3)
            self.feed(z, r)
            self.rapid(r=over)
        if self.op.get("fin", 1) and not tight:  # a tight one is finished by going straight in
            e = max(lines(shapely.boundary(bad)), key=lambda q: q.length)
            mid = Z[len(Z) // 2]
            for a, b, up, wall in ((lo, mid, tl, lc), (hi, mid, tr, rc)):
                wall = wall > up + 0.05  # a shoulder goes on above it
                up += 0.3 if wall else 0.2
                q = max(lines(shapely.line_merge(e.intersection(shapely.box(a - 0.02, -FAR * 9, b, up) if a < b else shapely.box(b, -FAR * 9, a + 0.02, up)))), key=lambda q: q.length, default=None)
                if q is None or q.length < 1e-3:
                    continue
                P = np.array(q.coords)
                if abs(P[0][0] - a) > abs(P[-1][0] - a):
                    P = P[::-1]
                self.rapid(z=P[0][0] + (math.copysign(min(0.1, abs(b - a)), b - a) if wall else 0))  # not down along the finished shoulder
                self.rapid(r=over)
                self.feed(*P[0])
                self.follow(P)
                self.rapid(r=over)
        self.leave()

    def crest(self, z, way, wide):
        """How high the wall of a groove goes on one side, and how high up to where it stands upright: (crest, foot of the upright part)"""
        r = last = self.reach(self.part, z)
        foot, flat = None, 0
        for i in range(1, int(max(0.3, min(3.0, wide)) / 0.002) + 1):
            v = self.reach(self.part, z + way * 0.002 * i)
            flat = flat + 1 if abs(v - last) < 1e-5 else 0
            if v < last - 1e-4 or (flat > 50 and last > r + 0.04):
                break
            if v > last + 0.05 and foot is None:
                foot = last
            last = v
        return last, last if foot is None else foot

    def face_groove(self):
        """A ring cut into the face, straight in along the axis."""
        w, r0, r1 = self.wide(), self.more("d0", 20, "İç çap") / 2, self.more("d1", 30, "Dış çap") / 2
        top, deep = fnum(self.op, "top", self.job.part_top), self.more("depth", 3, "Derinlik")
        if r1 - r0 < w - 1e-4:
            raise ValueError(f"Kanal {r1 - r0:g} mm, takım {w:g} mm: takım kanala sığmıyor")
        if self.job.turned()["g"].intersection(shapely.box(top - deep + 0.01, r0 + 0.01, top, r1 - 0.01)).area > 0.02:
            raise ValueError("Bu ölçülerdeki kanal parçanın içine giriyor; iç çapı, dış çapı ve derinliği denetleyin")
        n = max(1, math.ceil((r1 - r0 - w) / (0.8 * w) - 1e-6))
        R = [r1 - w - (r1 - r0 - w) * i / n for i in range(n + 1)] if r1 - r0 - w > 1e-3 else [r0]
        self.start()
        self.rapid(z=self.job.top + 2)
        q, z = fnum(self.op, "q"), top - deep
        for r in R:
            self.rapid(r=r)
            self.rapid(z=top + 1)
            h = top
            while q > 0 and h - q > z:
                h -= q
                self.feed(h, r)
                self.rapid(z=h + 0.3)
            self.feed(z, r)
            self.rapid(z=top + 1)
        if len(R) > 1:  # the floor level once more
            self.rapid(r=R[0])
            self.feed(z, R[0])
            self.feed(z, R[-1])
            self.rapid(z=top + 1)
        self.rapid(z=self.job.clear)
        self.path.note("Programlanan nokta takımın eksene yakın köşesidir.")

    def wide(self):
        w = fnum(self.tool, "w", 3)
        if w <= 0:
            raise ValueError("Kanal takımının genişliği sıfırdan büyük olmalı")
        return w

    def reach(self, bad, z):
        q = LineString([(z, -FAR * 5), (z, FAR * 0.9)]).intersection(bad)
        return max((p.bounds[3] for p in lines(q)), default=-FAR)

    def part_off(self):
        w = self.wide()
        z = fnum(self.op, "bot", self.g.bounds[0] if self.op.get("lens") else self.job.part_bottom) - w
        if z < self.job.bottom - 1e-6:
            self.path.note(f"Ham parça arkada {self.job.part_bottom - self.job.bottom:g} mm uzun; {w:g} mm kesici ayna tarafına girebilir")
        self.start()
        self.rapid(z=z)
        r, end, q = self.R + 1, -0.2 if not self.pilot else self.pilot - 0.2, fnum(self.op, "q")
        self.rapid(r=r)
        rim = self.op.get("rim") and not self.pilot and edge(shapely.affinity.scale(self.g, -1, 1, origin=(0, 0)), -self.g.bounds[0]).get("edge")
        if rim:  # the chamfer or rounding at this end with the corner of the blade, before the part falls off: a turning insert does not get behind it
            zb, low = self.g.bounds[0], upper(self.g, self.g.bounds[0] + 0.005)
            while q > 0 and r - q > low:  # room for the blade
                r -= q
                self.feed(z, r)
                self.rapid(r=r + 0.5)
            self.feed(z, low)
            self.rapid(r=low + rim["h"] + 1)
            Z = np.linspace(zb + rim["l"] + self.rn, zb, 24)
            rn = max(1e-3, min(self.rn, w / 2 - 1e-3))
            c = np.c_[np.cos(np.linspace(math.pi, 2 * math.pi, 24)), np.sin(np.linspace(math.pi, 2 * math.pi, 24))] * rn
            bad = self.grown(np.vstack([c + (rn, rn), c + (w - rn, rn), [(0, FAR), (w, FAR)]]))  # around its left corner; the rounded right one cuts
            P = [(t - w, max(low, self.reach(bad, t - w))) for t in Z]
            self.rapid(z=P[0][0])
            self.feed(P[0][0], P[0][1] + 0.3)
            self.follow(np.array(P))
            r = low
        while q > 0 and r - q > end:
            r -= q
            self.feed(z, r)
            self.rapid(r=r + 0.5)
        self.feed(z, end)
        self.leave()

    def thread(self):
        """In step with the spindle, each pass taking about the same amount off, fed in along one flank."""
        P = self.more("pitch", 1.5, "Hatve")
        z0, z1, d, h, notes = threaded(self.job, self.op, self.g)
        for t in notes:
            self.path.note(t)
        r0 = d / 2 * self.s if self.s > 0 else -(d / 2 - h)
        first, last = fnum(self.op, "ap", 0.25), fnum(self.op, "last", 0.05)
        n = max(2, math.ceil(((h - last) / max(first, 0.02)) ** 2)) if h > first else 1
        n, run = min(n, 60), max(3 * P, 3.0)
        D = [(h - last) * math.sqrt((i + 1) / n) for i in range(n)] + ([h] if last > 0 else []) if n > 1 else [h]
        D = depths(h, h, listed(self.op)) or D if self.op.get("aps") else D
        D += [h] * int(fnum(self.op, "spring"))
        starts = max(1, int(fnum(self.op, "starts", 1)))
        ang = fnum(self.tool, "ang", 60) or 60
        lean, near = math.tan(math.radians(max(ang / 2 - 0.5, 0))), min((29, 30, 55, 60, 80), key=lambda v: abs(v - ang))
        # tapered pipe threads grow along the shaft and shrink into the hole; the diameter holds at the gauge plane
        t, zg = fnum(self.op, "t") / 2, z0 - (fnum(self.op, "g") if self.s > 0 else 0.0)
        at = lambda z: t * (zg - z)  # noqa: E731
        if fnum(self.op, "a") and abs(fnum(self.op, "a") - ang) > 1:
            self.path.note(f"{self.op.get('std') or 'Bu diş'} {fnum(self.op, 'a'):g}° uç ister, seçili uç {ang:g}°")
        if t:
            a, b = (upper(self.g, z0 - f * (z0 - z1)) for f in (0.05, 0.3)) if self.s > 0 else (0, 1)  # the cone is turned with the outline when the part has it
            self.path.note("Konik dişin ölçüsünü diş mastarıyla denetleyin" if b - a > 0.15 * t * (z0 - z1) else "Konik diş: yüzey önce 1:16 konik işlenmeli; ölçüyü diş mastarıyla denetleyin")
        if starts == 1 and not t and abs(near - ang) < 1 and not self.op.get("aps"):
            self.path.cycle = {"k": "g76", "h": h, "first": min(first, h), "last": last, "spring": int(fnum(self.op, "spring")), "ang": near, "pitch": P, "x": 2 * abs(r0 - h), "z": z1, "start": [abs(r0 + 2 if self.s > 0 else r0 + min(2.0, max(0.3, -r0 - 1))), z0 + run]}
        safe = r0 + 2 if self.s > 0 else r0 + min(2.0, max(0.3, -r0 - 1))
        self.start()
        self.rapid(z=z0 + run + 1)
        self.rapid(r=safe)
        for k in range(starts):
            for a in D:
                z = z0 + run + k * P / starts - a * lean * (0 if self.op.get("radial") else 1)
                self.rapid(z=z)
                self.rapid(r=r0 - a + at(z))
                self.path.moves.append(["thread", round((r0 - a + at(z1)) * self.s, 4), 0.0, round(z1, 4), P * (starts if starts > 1 else 1)])
                self.rapid(r=safe)
                self.rapid(z=z0 + run + 1)
        self.leave()

    def drill(self):
        k = self.op.get("cycle") or "peck"
        tip = 0.0 if k == "ream" else fnum(self.tool, "d", 10) / 2 / math.tan(math.radians(fnum(self.tool, "ang", 118) / 2))
        z = fnum(self.op, "bot", self.job.part_bottom) - (tip + fnum(self.op, "below", 1) if self.op.get("through") else 0)
        top, q = fnum(self.op, "top", self.job.part_top), fnum(self.op, "q", fnum(self.tool, "d", 10) / 2)
        self.path.moves.append([0, 0.0, 0.0, round(self.job.clear, 4)])
        self.path.rapid(z=top + 2)
        h = top
        while k == "peck" and q > 0 and h - q > z:
            if h < top:
                self.path.rapid(z=h + 0.5)
            h -= q
            self.path.feed(0, 0, h, self.f)
            self.path.rapid(z=top + 2)
        if h < top:
            self.path.rapid(z=h + 0.5)
        self.path.feed(0, 0, z, self.f)
        if k == "ream":  # out again at the feed: a quick way out leaves a groove in the wall
            self.path.feed(0, 0, top + 2, self.f)
        self.path.rapid(z=self.job.clear)

    def fits(self):
        """What the sizes of the tool say against the work."""
        k, P = self.op["k"], [m for m in self.path.moves if m[0] not in (0, "comp")]
        if self.s < 0 and k != "thread" and 0 < 2 * self.pilot < fnum(self.tool, "d") + min(4, 0.2 * fnum(self.tool, "d")) + 0.5:
            self.path.note(f"Bara Ø{fnum(self.tool, 'd'):g}, ön delik Ø{2 * self.pilot:g}: bara deliğe girmiyor veya sıkışıyor")
        if self.s < 0 and fnum(self.tool, "out") > 0 and P and self.job.part_top - min(m[3] for m in P) > fnum(self.tool, "out"):
            self.path.note(f"Bara {fnum(self.tool, 'out'):g} mm çıkıyor, delik {self.job.part_top - min(m[3] for m in P):.4g} mm derin: tutucu alına değer")
        deep = {"tback": lambda: self.R - min(m[1] for m in P), "groove": lambda: abs(fnum(self.op, "z0")) and max(m[1] * self.s for m in self.path.moves if m[0] != "comp") - min(m[1] * self.s for m in P) - 0.5, "partoff": lambda: self.R, "fgroove": lambda: fnum(self.op, "depth", 3)}.get(k)
        if deep and fnum(self.tool, "dep") > 0 and deep() > fnum(self.tool, "dep") + 2.01:
            self.path.note(f"Takımın kanal derinliği {fnum(self.tool, 'dep'):g} mm; bu iş daha derin. Daha uzun bıçaklı takım seçin")
        if k in ("trough", "bore") and fnum(self.tool, "le") > 0 and fnum(self.op, "ap", 2) > 0.7 * fnum(self.tool, "le"):
            self.path.note("Paso, uç kenarının üçte ikisinden büyük; uç kırılabilir")

    KINDS = {"tface": face, "trough": rough, "tfinish": finish, "bore": rough, "borefin": finish, "groove": groove, "tback": back, "fgroove": face_groove, "partoff": part_off, "thread": thread, "tdrill": drill}

    def run(self):
        if self.op["k"] in ("trough", "tfinish", "bore", "borefin") and not self.job.turned()["round"]:
            self.path.note("Parça tam dönel değil; en dıştaki ölçüleri tornalanıyor")
        self.KINDS[self.op["k"]](self)
        self.fits()
        if self.s > 0 and min((m[1] for m in self.path.moves if m[0] != "comp"), default=0) < -self.rn - self.wide() - 3:
            raise ValueError("Takım parçanın ekseninin öbür yanına geçiyor; ölçüleri denetleyin")  # never let such a path out
        return self.path
