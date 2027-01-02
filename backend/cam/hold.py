"""How a part is held in a clamping: vises, carved jaws, nests, clamps, V blocks, vacuum, magnet, chucks and arbors.

A way of holding is a few values kept with the setup (hold): {k, a, h, ...}. h: how high above the lowest place of the part it reaches,
a: the direction of the jaws in the model's own frame of the setup (degrees), before the setup is turned by `rot`. Everything else
follows from the part, so it stays right when the part changes. solids() gives the shapes in the coordinates of the setup:
[{name, P: region, z0, z1, up}]; up: it stands over the part, the tool goes around it. ways() says which of them suit a part."""
import math

import numpy as np
import shapely
import shapely.affinity
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane

from .geom import EMPTY, Point, Polygon, fit, grow, polys, union
from .path import arc_points

GAP = 1.0  # what stays free between a jaw and the lowest place that is cut
LEAST = 3.0  # a jaw that holds less than this holds nothing
DEEP = 6.0  # room under the openings of the part
SPARE = 0.05  # play of a carved shape around the part
NAMES = {"vise": "Mengene", "soft": "Biçimli yumuşak çene", "nest": "Yuvalı bağlama plakası", "clamp": "Tabla ve pabuç", "vblock": "V yatağı ve pabuç", "vac": "Vakum tablası", "mag": "Mıknatıslı tabla",
         "vise2": "Çift mengene", "side": "Tablaya yandan sıkma", "angle": "Köşebent ve sıkma köprüsü", "frame": "İki parçalı bağlama kalıbı",
         "chuck": "Ayna, yumuşak ayak", "pie": "Ayna, biçimli geniş ayak", "arbor": "Genişleyen malafa", "collet": "Pens"}
COLLET = 21.0  # the largest radius a collet takes
CARVED = ("soft", "nest", "frame", "chuck", "pie")  # made for this part: with a model and a drawing
OPEN = 200.0  # a common vise opens this far; the user can give the opening of their own
JAW, EVERY = 125.0, 150.0  # width of the jaws of a vise; clamps at the side of a large part stand this far apart at most


def along(L, every=EVERY, edge=30.0):
    """Places spread evenly over a length, from its middle: two or more"""
    n = max(2, math.ceil(L / every))
    far = max(L / 2 - edge, L / 4)
    return [round(-far + 2 * far * i / (n - 1), 3) for i in range(n)]


def val(h, k, d):
    v = h.get(k)
    return float(d if v in (None, "") else v)


def sizes(job, hold, g):
    """The dimensions of what is made for a part, the same for the picture and for the model: b width of the jaws, t material outside of the
    part, foot under it, gap between the jaws, edge around it"""
    k, h = hold["k"], val(hold, "h", 10)
    q = {"foot": val(hold, "foot", max(28.0, 40 - h) if k == "soft" else 12.0 if k in ("chuck", "pie") else 20.0)}
    if k == "soft":
        q |= {"t": val(hold, "t", 20), "gap": max(3.0, val(hold, "gap", 4)), "b": val(hold, "b", 125)}
    elif k == "frame":
        q |= {"t": val(hold, "t", 45), "gap": max(3.0, val(hold, "gap", 5)), "b": val(hold, "b", 0), "foot": val(hold, "foot", 25)}
    elif k in ("chuck", "pie"):
        q |= {"t": val(hold, "t", 50), "dc": val(hold, "dc", 200)}
    else:
        q |= {"edge": val(hold, "edge", 45 if k in ("nest", "clamp") else 10)}
    return q


def rect(u, v, w0, w1, l0, l1):
    """A rectangle in the directions u and v (at right angles)"""
    return Polygon([np.array(u) * a + np.array(v) * b for a, b in ((w0, l0), (w1, l0), (w1, l1), (w0, l1))])


def filled(g):
    return union([Polygon(p.exterior) for p in polys(g)])


def outline(job, h):
    """What the part takes in between its lowest place and h above it, looked at from above, without its holes."""
    lo = float(job.mesh.lo[2])
    return filled(job.mesh.slab(lo - 1e-3, lo + max(h, 0.05)))


def under(M, P, lo):
    """The lowest place of the part above a region"""
    T = M.tris[M.n[:, 2] < -1e-3]
    on = shapely.area(shapely.intersection(shapely.polygons(T[:, :, :2]), P)) > 1e-3
    return float(T[on][:, :, 2].min()) if on.any() else lo


def pocket(g, r=3.0):
    """The opening that takes an outline: with play, and with room at sharp outer corners, which an end mill of radius r can not make"""
    own = grow(g, SPARE)
    for p in polys(g):
        C = np.array(shapely.geometry.polygon.orient(p, 1.0).exterior.coords)[:-1]
        a, b = C - np.roll(C, 1, 0), np.roll(C, -1, 0) - C
        turn = np.degrees(np.arctan2(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0], (a * b).sum(1)))
        for i in np.flatnonzero(turn > 25):
            u, v = -a[i] / np.hypot(*a[i]), b[i] / np.hypot(*b[i])
            m = (u + v) / max(1e-9, np.hypot(*(u + v)))
            own = own.union(Point(C[i] + m * r * 0.75).buffer(r, quad_segs=16))
    return own


def openings(job):
    """Where the part is open at its underside: a drill or a cutter may come out there. What carries the part has room below it."""
    lo = float(job.mesh.lo[2])
    low = job.mesh.slab(lo - 1e-3, lo + 0.05)
    g = filled(low).difference(low)
    return union([grow(p, 1.0) for p in polys(g) if p.area > 1])


def spans(g, u):
    C = np.concatenate([np.array(p.exterior.coords) for p in polys(g)])
    s = C @ np.array(u)
    return float(s.min()), float(s.max())


# ---------- the shapes ----------

def solids(job, hold):
    if not hold or not hold.get("k"):
        return []
    k, M, lo = hold["k"], job.mesh, float(job.mesh.lo[2])
    h = val(hold, "h", 10)
    z1 = lo + h
    if job.kind == "turn":
        R0 = val(hold, "dc", 200) / 2
        if k == "arbor":
            r = val(hold, "d", 10) / 2
            return [{"name": "Malafa", "P": Point(0, 0).buffer(r), "z0": lo - 20, "z1": z1, "in": True}, {"name": "Malafa flanşı", "P": Point(0, 0).buffer(max(R0 * 0.6, 1.6 * r)), "z0": lo - 45, "z1": lo - 20}]
        if hold.get("raw"):  # the bar is held behind the part, never the part itself
            lo = float(job.bottom)
            z1 = min(lo + h, float(job.part_bottom))
        if k == "collet":
            r = val(hold, "d", 2 * np.hypot(*job.mesh.hi[:2])) / 2
            bar, lean, nose = Point(0, 0).buffer(r, quad_segs=32), r + max(4.0, 0.35 * r), max(r + 22.0, 38.0)
            return [{"name": "Pens", "P": Point(0, 0).buffer(lean, quad_segs=24).difference(bar), "z0": lo - 25, "z1": z1},
                    {"name": "Pens başlığı", "P": Point(0, 0).buffer(nose, quad_segs=24).difference(Point(0, 0).buffer(lean, quad_segs=24)), "z0": z1 - max(30.0, z1 - lo + 20), "z1": z1 - 2}]
        return jaws(job, hold, lo, z1, R0)
    a = math.radians(val(hold, "a", 0) - val(job.setup, "rot", 0))
    u, v = (math.cos(a), math.sin(a)), (-math.sin(a), math.cos(a))  # the jaws close along u
    g = outline(job, h)
    if g.is_empty:
        raise ValueError("Bağlama yüksekliğinde parçadan bir yer yok")
    if hold.get("raw"):  # the raw stock is held, not the part
        g, lo = job.stock, job.bottom
        z1 = lo + h
    (w0, w1), (l0, l1) = spans(g, u), spans(g, v)
    lm, out, D = (l0 + l1) / 2, [], sizes(job, hold, g)
    if k in ("vise", "vise2"):
        L, t = max(val(hold, "b", JAW), 1) / 2, 25.0
        for at in (hold.get("at") or [0.0]) if k == "vise2" else [0.0]:
            m = lm + at
            # what the part lies on; it stays inside the jaws
            out += [{"name": "Sabit çene", "P": rect(u, v, w0 - t, w0, m - L, m + L), "z0": lo - 30, "z1": z1}, {"name": "Hareketli çene", "P": rect(u, v, w1, w1 + t, m - L, m + L), "z0": lo - 30, "z1": z1},
                    {"name": "Mengene gövdesi", "P": rect(u, v, w0 - t - 10, w1 + t + 10, m - L, m + L), "z0": lo - 60, "z1": lo - 30}]
            out += parallels(job, hold, u, v, (w0, w1), (m - L, m + L), lo, 30)
    elif k == "side":  # on the table: stops on one side, clamps that press inwards and down on the other, all lower than what is cut
        for at in hold.get("at") or [0.0]:
            m = lm + at
            out += [{"name": "Dayama", "P": rect(u, v, w0 - 45, w0, m - 20, m + 20), "z0": lo - HIGH, "z1": z1}, {"name": "Yandan sıkma elemanı", "P": rect(u, v, w1, w1 + 60, m - 20, m + 20), "z0": lo - HIGH, "z1": z1}]
        out.append({"name": "Tabla", "P": rect(u, v, w0 - 80, w1 + 80, l0 - 40, l1 + 40), "z0": lo - HIGH - 25, "z1": lo - HIGH})
        out += parallels(job, hold, u, v, (w0, w1), (l0, l1), lo, HIGH, True)
    elif k == "angle":  # the part stands against an upright plate, two bridges press it there
        e = (l1 - l0) / 2 + 45
        out = [{"name": "Köşebent", "P": rect(u, v, w0 - 30, w0, lm - e, lm + e), "z0": lo - 25, "z1": z1}, {"name": "Köşebent", "P": rect(u, v, w0 - 130, w0 - 30, lm - e, lm + e), "z0": lo - 25, "z1": lo},
               {"name": "Tabla", "P": rect(u, v, w0 - 130, w1 + 60, lm - e, lm + e), "z0": lo - 50, "z1": lo - 25}]
        out += parallels(job, hold, u, v, (w0, w1), (l0, l1), lo, 25, True)
        for z in (z1 - 14, lo + max(20.0, 0.35 * h)):
            out += [{"name": "Sıkma köprüsü", "P": rect(u, v, w1, w1 + 25, lm - e, lm + e), "z0": z - 14, "z1": z + 14}]
            out += [{"name": "Saplama", "P": rect(u, v, w0, w1 + 45, *sorted((lm + side * (e - 8), lm + side * (e - 26)))), "z0": z - 9, "z1": z + 9} for side in (1, -1)]
    elif k in ("soft", "frame"):
        L, t, cut = max(D["b"] / 2, (l1 - l0) / 2 + (8 if k == "soft" else 25)), D["t"], D["gap"] / 2
        wm, own, free = (w0 + w1) / 2, pocket(g), openings(job)
        for name, q in zip(("Sabit yumuşak çene", "Hareketli yumuşak çene") if k == "soft" else ("Sabit yarım", "Hareketli yarım"), ((w0 - t, wm - cut), (wm + cut, w1 + t))):
            B = rect(u, v, *q, lm - L, lm + L)
            out += [{"name": name, "P": B.difference(own), "z0": lo, "z1": z1}, {"name": name, "P": B, "z0": lo - D["foot"], "z1": lo - (0 if free.is_empty else DEEP)}]
            if not free.is_empty:
                out.append({"name": name, "P": B.difference(free), "z0": lo - DEEP, "z1": lo})
    elif k in ("nest", "clamp", "vac", "mag"):
        e = D["edge"]
        B, t = rect(u, v, w0 - e, w1 + e, l0 - e, l1 + e), D["foot"]
        name, free = {"nest": "Yuvalı plaka", "vac": "Vakum tablası", "mag": "Mıknatıslı tabla"}.get(k, "Tabla"), openings(job) if k in ("nest", "clamp") else EMPTY
        deep = 0 if free.is_empty else DEEP
        out = [{"name": name, "P": B, "z0": lo - t - deep, "z1": lo - deep}]
        if deep and k == "nest":
            out.append({"name": name, "P": B.difference(free), "z0": lo - deep, "z1": lo})
        elif deep:  # the part stands on blocks, so that nothing cuts into the table
            out.append({"name": "Altlık", "P": g.difference(grow(free, 2)).intersection(union([Point(p).buffer(18) for p in strap_places(job, hold)])), "z0": lo - deep, "z1": lo})
        if k == "nest":
            out.append({"name": name, "P": B.difference(pocket(g)), "z0": lo, "z1": z1})
        out += straps(job, hold, z1 if k == "nest" else lo - deep)
    elif k == "vblock":
        z, r = lo + val(hold, "d", 20) / 2, val(hold, "d", 20) / 2
        for s in hold.get("at") or []:
            c = float(np.dot(hold["o"], u)) if hold.get("o") else (w0 + w1) / 2
            B = rect(u, v, c - 1.6 * r - 8, c + 1.6 * r + 8, lm + s - 10, lm + s + 10)
            out.append({"name": "V yatağı", "P": B, "z0": lo - 20, "z1": z - 0.15 * r})
            out.append({"name": "Pabuç", "P": rect(u, v, c - 1.6 * r - 30, c + 1.6 * r + 30, lm + s - 8, lm + s + 8), "z0": z + r, "z1": z + r + 14, "up": True})
    elif k in ("chuck", "pie"):
        out = jaws(job, hold, lo, z1, val(hold, "dc", 200) / 2)
    return [q for q in out if not q["P"].is_empty]


HIGH = 20.0  # blocks under a part that is pressed from the side on the table


def parallels(job, hold, u, v, W, L, lo, high, more=False):
    """What a part lies on between jaws or stops: strips beside both of them, more where a large part would sag between them"""
    (w0, w1), raw = W, hold.get("raw")
    p, free, out = min(10.0 if not more else 20.0, (w1 - w0) * 0.2), openings(job), []

    def strip(a, b):
        P = rect(u, v, a, b, *L)
        out.append({"name": "Paralel altlık", "P": P, "z0": lo - high, "z1": lo if raw else max(lo, under(job.mesh, P, lo))})
    for side in (1, -1):  # as high as the part is there, and no wider than up to an opening that is drilled through
        ends = lambda b: sorted((w0 + 0.5, w0 + 0.5 + b) if side > 0 else (w1 - 0.5, w1 - 0.5 - b))  # noqa: B023,E731
        hole, b = free.intersection(rect(u, v, *ends(p), *L)), p
        if not hole.is_empty:
            s = spans(hole, u)
            b = max(3.0, min(p, (s[0] - w0 if side > 0 else w1 - s[1]) - 1.5))
        strip(*ends(b))
    if more:
        for c in np.linspace(w0, w1, math.ceil((w1 - w0) / EVERY) + 1)[1:-1]:
            if not free.intersects(rect(u, v, c - 9, c + 9, *L)):
                strip(c - 8, c + 8)
    return out


def jaws(job, hold, lo, z1, R0):
    """Three jaws closing on a round place, or three wide ones that carry the outline of the part; and the chuck behind them."""
    x, y = (middle(job) + turnback(job, hold["c"])) if hold.get("c") else (0.0, 0.0)
    g = outline(job, z1 - lo)
    if hold["k"] == "chuck":
        g = Point(x, y).buffer(val(hold, "d", 2 * np.hypot(*job.mesh.hi[:2])) / 2, quad_segs=48)
    rg = float(max(np.hypot(*(np.array(p.exterior.coords) - (x, y)).T).max() for p in polys(g)))
    D = sizes(job, hold, g)
    R1, foot = rg + D["t"], D["foot"]
    free = openings(job)
    wide, out = (118.0 if hold["k"] == "pie" else 0.0), []
    for i in range(3):
        m = math.radians(120 * i + 90)
        if wide:
            A = np.radians(np.linspace(-wide / 2, wide / 2, 40)) + m
            B = Polygon([(x + 0.8 * math.cos(m), y + 0.8 * math.sin(m)), *((x + R1 * math.cos(q), y + R1 * math.sin(q)) for q in A)])
        else:
            w = max(20.0, min(50.0, 1.1 * rg)) / 2
            A = np.radians((-59, 59)) + m  # three jaws share the middle: each keeps to its own third, pointed on thin parts
            third = Polygon([(x, y), *((x + 4 * R1 * math.cos(q), y + 4 * R1 * math.sin(q)) for q in A)])
            n, s = np.array((math.cos(m), math.sin(m))), np.array((-math.sin(m), math.cos(m)))
            B = Polygon([np.array((x, y)) + n * a + s * b for a, b in ((0.0, -w), (R1, -w), (R1, w), (0.0, w))])
            B = B.intersection(third).difference(Point(x, y).buffer(max(rg - 6, 0.3 * rg)))
        if hold.get("raw"):  # the bar goes on through the chuck
            out.append({"name": "Ayna ayağı", "P": B.difference(Point(x, y).buffer(rg, quad_segs=48)), "z0": lo - foot, "z1": z1})
            continue
        out += [{"name": "Yumuşak ayak", "P": B.difference(g if wide else Point(x, y).buffer(rg, quad_segs=48)), "z0": lo, "z1": z1}, {"name": "Yumuşak ayak", "P": B.difference(free), "z0": lo - foot, "z1": lo}]
    R0 = max(R0, R1)
    return out + [{"name": "Torna aynası", "P": Point(x, y).buffer(R0, quad_segs=24).difference(Point(x, y).buffer(max(0.26 * R0, rg + 1 if hold.get("raw") else 0))), "z0": lo - foot - 60, "z1": lo - foot}]


def strap_places(job, hold):
    """Where the clamps press, seen from above in the turned setup"""
    a, o = -math.radians(val(job.setup, "rot", 0)), middle(job)
    c, s = math.cos(a), math.sin(a)
    return [np.array((q["x"] * c - q["y"] * s, q["x"] * s + q["y"] * c)) + o for q in hold.get("C") or []]


def straps(job, hold, foot):
    """Clamps on the part: C = [{x, y, a, z}] from the middle of the outline, a: where the clamp comes from, z above the lowest place"""
    rot, out, lo = math.radians(val(job.setup, "rot", 0)), [], float(job.mesh.lo[2])
    for q, p in zip(hold.get("C") or [], strap_places(job, hold)):
        a = math.radians(q["a"]) - rot
        n = np.array((math.cos(a), math.sin(a)))
        s = (-n[1], n[0])
        at = lambda d0, d1, w: rect(n, s, float(p @ n) + d0, float(p @ n) + d1, float(p @ s) - w, float(p @ s) + w)  # noqa: B023,E731
        z, r = lo + q["z"], q.get("r", 8)
        out += [{"name": "Pabuç", "P": at(-r, r + 36, 10), "z0": z, "z1": z + 14, "up": True}, {"name": "Saplama", "P": Point(p + n * (r + 14)).buffer(9), "z0": foot, "z1": z + 28, "up": True},
                {"name": "Topuk desteği", "P": at(r + 26, r + 36, 10), "z0": foot, "z1": z, "up": True}]
    return out


def turnback(job, p):
    """A place kept from the middle of the part in the setup before it is turned → in the turned one"""
    a = -math.radians(val(job.setup, "rot", 0))
    return np.array((p[0] * math.cos(a) - p[1] * math.sin(a), p[0] * math.sin(a) + p[1] * math.cos(a)))


def middle(job):
    """The middle of the part seen from above, the place that clamps are measured from: the same however the setup is turned"""
    return np.array(job.mesh.shadow(job.mesh.lo[2] - 1).convex_hull.centroid.coords[0])


def over(L):
    return union([grow(q["P"], 0.5) for q in L if q.get("up")])


def shown(L):
    ring = lambda c: [round(float(v), 3) for p in c.coords for v in p[:2]]  # noqa: E731
    return [{"name": q["name"], "z0": round(q["z0"], 3), "z1": round(q["z1"], 3), "P": [ring(c) for c in (p.exterior, *p.interiors)], **({"up": 1} if q.get("up") else {})} for q in L for p in polys(q["P"].simplify(0.01))]


# ---------- does a tool run into it ----------

def pieces(moves, step):
    """The way of the tip as straight pieces: (from, to, number of the move)"""
    A, B, N, at = [], [], [], None
    for i, m in enumerate(moves):
        if m[0] == "comp":
            continue
        P = arc_points(m, at, chord=0.1) if m[0] in (2, 3) else [tuple(m[1:4])]
        for p in P:
            if at is not None:
                A.append(at)
                B.append(tuple(p[:3]))
                N.append(i)
            at = tuple(p[:3])
    return np.array(A, float).reshape(-1, 3), np.array(B, float).reshape(-1, 3), np.array(N, int)


def clash(L, moves, tool, plane=None, turning=False, inside=False):
    """The deepest place where a tool runs into what holds the part: {name, deep, at, move} or None.
    plane: {R, o} from the coordinates of the path to those of the clamping."""
    A, B, N = pieces(moves, 1.0)
    if not len(A) or not L:
        return None
    worst = None

    def hit(name, deep, p, i):
        nonlocal worst
        if deep > 0.05 and (worst is None or deep > worst["deep"]):
            worst = {"name": name, "deep": round(float(deep), 2), "at": [round(float(v), 2) for v in p], "move": int(i)}
    if turning:  # x is a radius; the holder stands outside of the tip and in front of it
        for q in L:
            C = np.concatenate([np.array(p.exterior.coords) for p in polys(q["P"])])
            R = float(np.hypot(*C.T).max())
            low, rad = np.minimum(A[:, 2], B[:, 2]), np.minimum(np.abs(A[:, 0]), np.abs(B[:, 0]))
            if inside or q.get("in"):
                continue
            bad = (low < q["z1"] - 0.02) & (rad < R)
            if bad.any():
                j = int(np.argmin(np.where(bad, low, np.inf)))
                hit(q["name"], q["z1"] - low[j], B[j], N[j])
        return worst
    r = float(tool.get("d") or 10) / 2
    rest = [(float(a), float(b), float(c)) for a, b, c in tool.get("rest") or []]
    if plane is None:
        for q in L:
            shapely.prepare(q["P"])
            for w, from_, _ in [(r, 0.0, 0.0), *rest]:
                a, b = A + (0, 0, from_), B + (0, 0, from_)
                on = np.minimum(a[:, 2], b[:, 2]) < q["z1"] - 0.02
                if not on.any():
                    continue
                a, b, n = a[on], b[on], N[on]
                hi, dz = np.maximum(a[:, 2], b[:, 2]), b[:, 2] - a[:, 2]
                cut = hi > q["z1"]  # only the part of a slanting move that is that low
                t = np.where(cut, (q["z1"] - a[:, 2]) / np.where(np.abs(dz) > 1e-9, dz, 1), 0)
                m = a + (b - a) * t[:, None]
                a, b = np.where((cut & (a[:, 2] > b[:, 2]))[:, None], m, a), np.where((cut & (a[:, 2] <= b[:, 2]))[:, None], m, b)
                S = shapely.linestrings(np.stack([a[:, :2], b[:, :2]], 1))
                d = np.minimum(w - shapely.distance(S, q["P"]), q["z1"] - np.minimum(a[:, 2], b[:, 2]))
                j = int(np.argmax(d))
                hit(q["name"], d[j], b[j] - (0, 0, from_), n[j])
        return worst
    R, o = np.array(plane["R"], float), np.array(plane["o"], float)
    n = np.maximum(1, np.ceil(np.linalg.norm(B - A, axis=1) / 2)).astype(int)
    if n.sum() > 6000:
        n = np.maximum(1, (n * 6000 / n.sum()).astype(int))
    P = np.concatenate([A[i] + (B[i] - A[i]) * (np.arange(1, k + 1)[:, None] / k) for i, k in enumerate(n)])
    own = np.repeat(N, n)
    ax, W = R[:, 2], P @ R.T + o
    far = max([float(tool.get("l") or 0), 3 * r, *(c for _, _, c in rest)])
    H = np.arange(min(r, far), far + 1e-9, max(1.0, r / 2))
    for q in L:
        for s in H:
            w = next((a for a, b, c in rest if b <= s <= c), r)
            C = W + ax * s
            near = (C[:, 2] < q["z1"] + w) & (C[:, 2] > q["z0"] - w)
            if not near.any():
                continue
            flat = shapely.distance(shapely.points(C[near][:, :2]), q["P"])
            up = np.maximum(0, np.maximum(q["z0"] - C[near][:, 2], C[near][:, 2] - q["z1"]))
            d = w - np.hypot(flat, up)
            j = int(np.argmax(d))
            hit(q["name"], d[j], P[near][j], own[near][j])
    return worst


# ---------- which way suits ----------

def limit(job, faces):
    """How high something may stand beside the part: the lowest of the given faces that reach its outside."""
    M, edge = job.mesh, filled(job.mesh.shadow(job.mesh.lo[2] - 1)).boundary
    z = float(M.hi[2])
    for k in faces:
        m = M.own == k
        if not m.any():
            continue
        T = M.tris[m]
        P = shapely.multipoints(np.unique(np.round(T.reshape(-1, 3)[:, :2], 3), axis=0))
        flat = M.n[m][:, 2].min() > 1 - 1e-6
        if P.distance(edge) < 1.0:
            z = min(z, float(T[:, :, 2].min()) - (0 if flat else 1e-3))
    return z


def flats(job):
    """Upright flat faces: [(k, angle°, how far out, z0, z1, along0, along1)]"""
    M, out = job.mesh, []
    for k in np.unique(M.own):
        m = M.own == k
        n = M.n[m]
        if BRepAdaptor_Surface(M.faces[int(k)][1]).GetType() != GeomAbs_Plane or np.abs(n[:, 2]).max() > 1e-6:
            continue
        u = n[0][:2] / np.hypot(*n[0][:2])
        P = M.tris[m].reshape(-1, 3)
        s, v = P[:, :2] @ u, P[:, :2] @ (-u[1], u[0])
        out.append((int(k), math.degrees(math.atan2(u[1], u[0])) % 360, float(s.max()), float(P[:, 2].min()), float(P[:, 2].max()), float(v.min()), float(v.max())))
    return out


def ground(job):
    """The flat faces the part can stand on: (their region, how much of the outline their convex hull covers)"""
    M, lo, L = job.mesh, float(job.mesh.lo[2]), []
    for k in np.unique(M.own):
        m = M.own == k
        if M.n[m][:, 2].max() < -1 + 1e-6 and M.tris[m][:, :, 2].max() < lo + 0.01:
            L.append(shapely.union_all(shapely.polygons(M.tris[m][:, :, :2])))
    g = union(L)
    c = middle(job)
    return g, (0.0 if g.is_empty or not g.convex_hull.buffer(0.1).contains(Point(c)) else g.convex_hull.area / max(1e-9, filled(M.shadow(lo - 1)).convex_hull.area))


def cylinders(job):
    """Round faces of whole circles: [(axis direction, point, radius, hollow, from, to along it, share of the circle)]"""
    M, G = job.mesh, {}
    for k in np.unique(M.own):
        s = BRepAdaptor_Surface(M.faces[int(k)][1])
        if s.GetType() != GeomAbs_Cylinder:
            continue
        c = s.Cylinder()
        d = M.T[:, :3] @ np.array([c.Axis().Direction().X(), c.Axis().Direction().Y(), c.Axis().Direction().Z()])
        o = M.T[:, :3] @ np.array([c.Location().X(), c.Location().Y(), c.Location().Z()]) + M.T[:, 3]
        d = d if tuple(np.round(d, 6)[::-1]) > (0, 0, 0) else -d
        o = o - d * (o @ d)
        m = M.own == k
        T = M.tris[m]
        q = T.mean(1) - o
        hollow = bool(((q - np.outer(q @ d, d)) * M.n[m]).sum() < 0)
        t = T.reshape(-1, 3) @ d
        area = float((np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2).sum())
        G.setdefault((*np.round(d, 5), *np.round(o, 2), round(c.Radius(), 3), hollow, *np.round((t.min(), t.max()), 2)), [d, o, c.Radius(), hollow, float(t.min()), float(t.max()), 0.0])[6] += area
    out = []
    for d, o, r, hollow, a, b, area in G.values():
        full = 2 * math.pi * r * max(b - a, 1e-9)
        out.append((d, o, r, hollow, a, b, min(1.0, area / full)))
    return out


def raw(job, steel=True, wide=OPEN):
    """Holding a block that is still to be milled, by what it has below the part. low: what has to be left there for it"""
    x0, y0, x1, y1 = (float(v) for v in job.stock.bounds)
    have, H0 = float(job.part_bottom - job.bottom), float(job.top - job.part_bottom)
    fixed = (job.setup.get("stock") or {}).get("k") == "body"  # the block is drawn: nothing can be added to it
    grip = min(15.0, max(7.0, round(0.12 * H0)))
    (w, a), L = ((y1 - y0, 90.0), x1 - x0) if y1 - y0 <= x1 - x0 else ((x1 - x0, 0.0), y1 - y0)
    round_, out = abs(job.stock.area - math.pi * ((x1 - x0) / 2) ** 2) < 0.02 * job.stock.area, []

    def put(k, score, need, ok=True, why="", **p):
        low = have if have >= need else None if fixed else float(math.ceil(need))
        if low is None:
            return
        h = low - 1 if "area" not in p else 0.0
        q = {"raw": 1, "h": h, "grip": h, "area": L * h, "w": w, "a": (a + val(job.setup, "rot", 0)) % 360, **p}
        out.append({"k": k, "name": NAMES[k], "special": False, "score": score, "ok": ok, "why": "" if ok else why, "H": round(H0 + low, 3), **({"low": low} if low > have else {}),
                    **{i: round(float(v), 3) if isinstance(v, float) else v for i, v in q.items()}})
    need = LEAST + 1 if have >= LEAST + 1 else grip + 1
    if round_:
        r = (x1 - x0) / 2
        h = max(have, math.ceil(need)) - 1
        put("chuck", 1, need, d=2 * r, w=2 * r, area=2 * math.pi * r * h * 0.35, h=h, grip=h)
    else:
        put("vise", 1.0 if L <= 3 * JAW else 0.75, need, w <= wide, "Mengene bu kadar açılmaz", len=L)
        if L >= 2 * JAW + 20:
            put("vise2", 0.95, need, w <= wide, "Mengeneler bu kadar açılmaz", len=L, at=[round(s * (L / 2 - JAW / 2 - 5), 3) for s in (-1, 1)])
        if min(w, L) >= 60:
            put("side", 0.9, need, at=along(L), len=L)
    A = float(grow(job.stock, -3).area)
    if steel and A > 1500:
        put("mag", 0.6, LEAST, area=A, w=0.0)
    if A > 2500:
        put("vac", 0.5, LEAST, area=A, w=0.0)
    return sorted(out, key=lambda q: (not q["ok"], -q["score"]))


def ways(job, faces, steel=True, wide=OPEN):
    """The ways this clamping can be held while the given faces are cut, the best first. Each: {k, name, ok, why, h, ..., area, w, text}
    area: what is pressed, mm²; w: how far the jaws open. The clamping force is worked out where the operations are known."""
    M, lo, H = job.mesh, float(job.mesh.lo[2]), float(job.mesh.hi[2] - job.mesh.lo[2])
    zmax = math.floor(10 * (limit(job, faces) - GAP) + 0.02) / 10  # whole tenths, 1 µm of play for a face seen from the side
    room = zmax - lo
    out = []

    rot = val(job.setup, "rot", 0)

    def put(k, score, **p):
        if rot and "a" in p:  # kept as seen in the setup before it is turned
            p["a"] = (p["a"] + rot) % 360
        out.append({"k": k, "name": NAMES[k], "score": round(score, 3), "special": k in CARVED, "H": round(H, 3), **{q: (round(float(v), 3) if isinstance(v, float) else v) for q, v in p.items()}})
    g_all = filled(M.shadow(lo - 1))

    def kept(p):
        q, a = np.array(p[:2], float) - middle(job), math.radians(rot)
        return [round(float(v), 3) for v in (q[0] * math.cos(a) - q[1] * math.sin(a), q[0] * math.sin(a) + q[1] * math.cos(a))]
    C = cylinders(job)
    if job.kind == "turn":
        proud = min(zmax, lo + max(LEAST, math.floor(6 * H) / 10))  # the part stands out of the jaws, it does not sink in them
        for d, o, r, hollow, a, b, part in C:
            if abs(d[2]) < 1 - 1e-6 or math.hypot(o[0], o[1]) > 0.01:
                continue
            if hollow and part > 0.9 and r >= 4 and b - a >= max(6, 0.6 * r) and a < lo + 0.5 * H:
                put("arbor", 0.35 + 0.2 * min(1, (b - a) / (2 * r)), h=min(b - lo, H) - 0.5, d=2 * r, area=2 * math.pi * r * (b - a) * 0.8, w=2 * r)
            # outside: only what no wider place below keeps the jaws from
            top = min(b, proud if proud - a >= LEAST else zmax)
            wide = outline(job, max(0.05, a - lo - 0.02)) if a > lo + 0.05 else EMPTY
            if hollow or top - a < LEAST or (not wide.is_empty and max(np.hypot(*np.array(p.exterior.coords).T).max() for p in polys(wide)) > r + 0.02):
                continue
            grip = top - a
            deep = 0.4 if top > proud + 1e-6 else 0  # only the far end is round: the part sinks into the jaws
            if part > 0.9 and r <= COLLET:
                put("collet", 0.6 * min(1, grip / max(8, 0.35 * H)) + 0.25 * part + 0.2 * min(1, r / max(g_all.bounds[2], 1e-9)) + (0.05 if r <= 13 else -0.1) - deep, h=top - lo, d=2 * r, area=2 * math.pi * r * grip * 0.8, w=2 * r, grip=grip, part=part)
            put("chuck", 0.55 * min(1, grip / max(8, 0.35 * H)) + 0.25 * part + 0.2 * min(1, r / max(g_all.bounds[2], 1e-9)) - (0.35 if part < 0.7 else 0) - deep, h=top - lo, d=2 * r, area=2 * math.pi * r * grip * 0.35 * part, w=2 * r, grip=grip, part=part)
        if room >= LEAST:
            room = proud - lo
            g = outline(job, room)
            if not g.is_empty and Point(0, 0).within(g.convex_hull):
                put("pie", 0.42 + 0.2 * min(1, room / max(8, 0.35 * H)), h=min(room, 40.0), area=g.length * min(room, 40.0) * 0.5, w=2 * max(np.hypot(*np.array(p.exterior.coords).T).max() for p in polys(g)), grip=min(room, 40.0))
        return best(out)
    foot, stands = ground(job)
    ends = spans(g_all, (1, 0)), spans(g_all, (0, 1))
    large = min(b - a for a, b in ends) > 0.8 * wide or max(b - a for a, b in ends) > 2.2 * JAW
    # flat jaws on two faces that look away from each other
    F, seen = flats(job), set()
    for p in F:
        a = round(p[1] % 180, 2)
        if a in seen:
            continue
        seen.add(a)
        t = math.radians(a)
        u = np.array((math.cos(t), math.sin(t)))
        side = lambda s: [q for q in F if abs((q[1] - a - (0 if s > 0 else 180) + 180) % 360 - 180) < 0.01]  # noqa: B023,E731
        pick = None
        for q in side(1):
            for w in side(-1):
                z0, z1 = max(q[3], w[3]), min(q[4], w[4], zmax)
                l0, l1 = max(q[5], -w[6]), min(q[6], -w[5])  # the directions along the two faces are opposite
                if z1 - z0 < LEAST or l1 - l0 < 5:
                    continue
                g = outline(job, z1 - lo)
                s0, s1 = spans(g, u)
                if s1 > q[2] + 0.02 or -s0 > w[2] + 0.02:
                    continue  # something stands out further than the face
                A = (z1 - z0) * (l1 - l0)
                if pick is None or A > pick[0]:
                    pick = (A, z1, z1 - z0, l1 - l0, q[2] + w[2], (l0, l1))
        if pick:
            A, z1, grip, L, w, face = pick
            least = z1 - lo - grip + min(grip, max(8.0, 0.5 * grip))  # the faces may begin above something narrower: the jaws reach up to them
            h = min(z1 - lo, max(10.0, 0.5 * H, z1 - lo - 25 if grip > 25 else 0, least))
            ok = stands > 0.15 and w <= wide
            why = "" if ok else "Alt yüz düz değil, parça altlıkta oynar" if stands <= 0.15 else "Mengene bu kadar açılmaz"
            good, tall = 0.6 + 0.2 * min(1, grip / max(8, 0.35 * H)) + 0.1 * min(1, L / w) + 0.1 * stands, min(z1 - lo, max(45.0, least)) if H > 60 else h
            put("vise", good - (0 if ok else 0.5) - (0.1 if L > 3 * JAW else 0), h=tall, a=a, area=A, w=w, grip=grip, len=L, ok=ok, why=why)
            (l0, l1), mid = spans(outline(job, tall), (-u[1], u[0])), (l0 + l1) / 2  # where the two faces stand opposite each other
            off = (face[0] + face[1]) / 2 - mid
            if L >= 2 * JAW + 20:
                put("vise2", good - (0.02 if ok else 0.5), h=tall, a=a, area=A, w=w, grip=grip, len=L, ok=ok, why=why, at=[round(off + s * (L / 2 - JAW / 2 - 5), 3) for s in (-1, 1)])
            if (large or not ok) and stands > 0.15 and L >= 60 and w >= 40:
                put("side", good - 0.05, h=tall, a=a, area=A, w=w, grip=grip, len=L, at=[round(off + q, 3) for q in along(L)])
            if H > max(100.0, 1.5 * w) and grip > 0.4 * H and stands > 0.15:
                put("angle", good - 0.1 + (0.12 if H > 2.5 * w else 0), h=z1 - lo, a=a, area=A, w=w, grip=grip, len=L)
    # standing round part in a chuck on the table
    for d, o, r, hollow, a, b, part in C:
        if hollow or abs(d[2]) < 1 - 1e-6 or part < 0.7:
            continue
        top = min(b, zmax)
        g = outline(job, max(0.05, top - lo))
        if top - a >= LEAST and not g.is_empty and Point(o[0], o[1]).buffer(r + 0.03).contains(g):
            put("chuck", 0.6 + 0.2 * min(1, (top - a) / max(8, 0.35 * H)) + 0.1 * stands, h=top - lo, d=2 * r, c=kept(o), area=2 * math.pi * r * (top - a) * 0.35, w=2 * r, grip=top - a, part=part)
    # lying round part in V blocks
    for d, o, r, hollow, a, b, part in C:
        if hollow or abs(d[2]) > 1e-6 or part < 0.7 or b - a < 50 or abs((o[2] - r) - lo) > 0.05:
            continue
        busy = [sorted(float(q) for q in (M.span(k)[0][:2] @ d[:2], M.span(k)[1][:2] @ d[:2])) for k in faces if M.span(k)[1][2] > o[2]]
        mid = sum(spans(g_all, d[:2])) / 2
        free = [s for s in (a + 14, b - 14) if not any(q[0] - 14 < s < q[1] + 14 for q in busy)]
        if len(free) == 2:
            ang = math.degrees(math.atan2(d[1], d[0])) - 90
            t = math.radians(ang)
            sign = 1 if (-math.sin(t) * d[0] + math.cos(t) * d[1]) > 0 else -1
            put("vblock", 0.72, h=2 * r, d=2 * r, a=ang % 360, at=[round(sign * (s - mid), 3) for s in free], area=2 * 20 * r * 0.2, w=2 * r, grip=r)
    # clamps from above, on the table or over a nest
    K = clamps(job, faces)
    if stands > 0.3 and len(K) >= 2:
        put("clamp", 0.5 + 0.1 * stands, h=0.0, a=0.0, C=K, area=160.0 * len(K), w=0.0)
    if stands > 0.5 and not foot.is_empty:
        A = float(grow(foot, -3).area)
        if A > 2500:
            put("vac", 0.3 + 0.15 * min(1, A / 20000), h=0.0, a=0.0, area=A, w=0.0)
        if steel and A > 1500 and H > 4:
            put("mag", 0.35 + 0.1 * min(1, A / 10000), h=0.0, a=0.0, area=A, w=0.0)
    if room >= LEAST:  # carved to the shape of the part: always possible where there is something to hold
        g = outline(job, min(room, 45.0))
        if not g.is_empty:
            h, bx = min(room, max(8.0, 0.45 * H), 45.0), shapely.minimum_rotated_rectangle(g)
            E = np.array(bx.exterior.coords)[:3] if hasattr(bx, "exterior") else np.array([[0, 0], [1, 0], [1, 1]])
            e0, e1 = E[1] - E[0], E[2] - E[1]
            s = e0 if np.hypot(*e0) <= np.hypot(*e1) + 1e-6 else e1  # the jaws close over the shorter side
            w = float(np.hypot(*s))
            put("soft", 0.52 + 0.15 * min(1, h / max(8, 0.35 * H)) - (0.4 if w > wide else 0), h=h, a=math.degrees(math.atan2(s[1], s[0])) % 180, area=g.length * h * 0.35, w=w, grip=h, ok=w <= wide, why="" if w <= wide else "Mengene bu kadar açılmaz")
            if w > 0.8 * wide:  # too large for the jaws of a vise: two halves on the table, one of them pressed from the side
                put("frame", 0.5 + 0.15 * min(1, h / max(8, 0.35 * H)), h=h, a=math.degrees(math.atan2(s[1], s[0])) % 180, area=g.length * h * 0.35, w=w, grip=h, at=along(float(np.hypot(*(e1 if s is e0 else e0))) + 50))
            deep = min(h, 20.0, min((q["z"] - 8 for q in K), default=0))  # the clamps stand on the plate
            if len(K) >= 2 and deep >= LEAST:
                put("nest", 0.48 + 0.1 * min(1, len(K) / 4), h=deep, a=0.0, C=K, area=160.0 * len(K), w=w, grip=deep)
    return best(out)


def best(L):
    by = {}
    for q in sorted(L, key=lambda q: -q["score"]):
        q.setdefault("ok", True)
        q.setdefault("why", "")
        by.setdefault(q["k"], q)
    return sorted(by.values(), key=lambda q: (not q["ok"], -q["score"]))


def clamps(job, faces):
    """Places for clamps: flat faces that look up, are not cut, and lie at the outside. At most four, spread around the part."""
    M, busy, o = job.mesh, set(faces), middle(job)
    edge = filled(M.shadow(M.lo[2] - 1))
    cut = union([M.region([k]) for k in busy])
    P = []
    for k, z in M.flats():
        if k in busy or z < M.lo[2] + 2:
            continue
        g = M.region([k]).difference(M.shadow(z + 0.02)).difference(grow(cut, 6))
        inner = grow(g, -5.5)
        for q in polys(inner):
            C = np.array(q.exterior.coords)
            for a in range(0, 360, 15):
                n = np.array((math.cos(math.radians(a)), math.sin(math.radians(a))))
                j = int(np.argmax(C @ n))
                p = C[j]
                reach = float(edge.boundary.distance(Point(p)))
                if reach > 14:
                    continue
                r = reach + 2
                way = shapely.LineString([p, p + n * (r + 40)]).buffer(10)
                if way.intersection(M.shadow(z + 0.05)).area > 0.5 or way.intersection(cut).area > 0.5:
                    continue
                P.append((float(p[0] - o[0]), float(p[1] - o[1]), a, float(z - M.lo[2]), r))
    if len(P) < 2:
        return []
    far = lambda p, L: min(math.dist(p[:2], q[:2]) for q in L)  # noqa: E731
    L = [max(P, key=lambda p: math.hypot(p[0], p[1]))]
    while len(L) < 4:
        q = max(P, key=lambda p: far(p, L))
        if far(q, L) < 24:
            break
        L.append(q)
    if len(L) < 2:
        return []
    if rot := val(job.setup, "rot", 0):
        c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
        L = [(x * c - y * s, x * s + y * c, (a + rot) % 360, z, r) for x, y, a, z, r in L]
    return [{"x": round(x, 2), "y": round(y, 2), "a": a, "z": round(z, 3), "r": round(r, 2)} for x, y, a, z, r in L]


# ---------- the drawing of what is made for the part ----------

def fixture(job, hold):
    """What is needed to make the jaws or the plate for a part, in their own coordinates: x along the closing of the jaws, zero in the
    middle of the outline (chucks: on the axis) and on the underside of the part."""
    k, lo = hold["k"], float(job.mesh.lo[2])
    if k not in CARVED:
        raise ValueError("Bu bağlama standart parçalarla yapılır, parçaya özel aparat gerekmez")
    h = val(hold, "h", 10)
    a = 0.0 if k in ("chuck", "pie") else val(hold, "a", 0) - val(job.setup, "rot", 0)
    g = outline(job, h)
    if k == "chuck":
        c = middle(job) + turnback(job, hold["c"]) if hold.get("c") else np.zeros(2)
        g = Point(c).buffer(val(hold, "d", 10) / 2, quad_segs=90)
    elif k == "pie":
        c = np.zeros(2)
    else:
        t = math.radians(a)
        u = np.array((math.cos(t), math.sin(t))), np.array((-math.sin(t), math.cos(t)))
        c = sum(sum(spans(g, q)) / 2 * q for q in u)
    own = lambda s: shapely.affinity.rotate(shapely.affinity.translate(s, -c[0], -c[1]), -a, origin=(0, 0))  # noqa: E731
    g, free = own(g), own(openings(job))
    if k in ("chuck", "pie"):
        r = float(max(np.hypot(*np.array(p.exterior.coords).T).max() for p in polys(g)))
    else:
        r = 0.0
    M = np.array([[math.cos(math.radians(a)), math.sin(math.radians(a)), 0], [-math.sin(math.radians(a)), math.cos(math.radians(a)), 0], [0, 0, 1]])
    T = M @ np.c_[job.mesh.T[:, :3], job.mesh.T[:, 3] - np.array((*c, lo))]
    x0, y0, x1, y1 = g.bounds
    C = [{**q, "x": round(float(p[0]), 3), "y": round(float(p[1]), 3), "a": round((q["a"] - val(job.setup, "rot", 0) - a) % 360, 3)}
         for q, w in zip(hold.get("C") or [], strap_places(job, hold)) for p in [M[:2, :2] @ (w - c)]]
    zero = M @ (-np.array((*c, lo)))  # where the program has its zero
    return {"k": k, "h": round(h, 3), "size": [round(float(v), 3) for v in (x1 - x0, y1 - y0, job.mesh.hi[2] - lo)], "box": [round(float(v), 3) for v in (x0, y0, x1, y1)], "r": round(r, 3),
            **sizes(job, hold, g), "own": curves(g if k == "chuck" else pocket(g)), "free": curves(free), "C": C, **({"at": hold["at"]} if k == "frame" and hold.get("at") else {}), "zero": [round(float(v), 3) + 0.0 for v in zero], "T": T}


def curves(g):
    """The outline of a region as lines and arcs, one list per closed line."""
    out = []
    for p in polys(g):
        for c in (p.exterior, *p.interiors):
            C = np.array(c.coords)[:, :2]
            q = Polygon(C)
            m = np.array(q.centroid.coords[0])
            r = np.hypot(*(C - m).T)
            if len(C) > 12 and np.ptp(r) < 0.01:
                out.append([{"t": "circle", "c": [round(float(v), 4) for v in m], "r": round(float(r.mean()), 4)}])
                continue
            at, L = C[0], []
            for s in fit(C, 0.01):
                b = np.array(s[1])
                if s[0] == "l":
                    L.append({"t": "line", "p1": [round(float(v), 8) for v in at], "p2": [round(float(v), 8) for v in b]})
                else:
                    # the centre is moved so that the arc ends exactly where its neighbours begin
                    c0, m, d = np.array(s[2], float), (at + b) / 2, b - at
                    r = max((math.dist(at, c0) + math.dist(b, c0)) / 2, np.hypot(*d) / 2 + 1e-9)
                    n = np.array((-d[1], d[0])) / np.hypot(*d)
                    cx, cy = (float(v) for v in m + n * math.copysign(math.sqrt(r * r - (d @ d) / 4), (c0 - m) @ n))
                    a0, a1 = math.atan2(at[1] - cy, at[0] - cx), math.atan2(b[1] - cy, b[0] - cx)
                    if s[3] < 0:
                        a0, a1 = a1, a0
                    L.append({"t": "arc", "c": [round(cx, 8), round(cy, 8)], "r": round(float(r), 8), "a0": a0, "a1": a1, **({"rev": 1} if s[3] < 0 else {})})
                at = b
            out.append(L)
    return out


__all__ = ["CARVED", "NAMES", "clash", "curves", "fixture", "limit", "outline", "over", "raw", "shown", "solids", "ways"]
