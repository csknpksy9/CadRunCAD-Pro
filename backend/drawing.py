"""Orthographic views and sections of the 3D model as 2D lines and arcs (hidden line removal by OpenCASCADE)."""
import math

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepLib import BRepLib
from OCP.GeomAbs import GeomAbs_C0, GeomAbs_CN
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt
from shapely.geometry import LineString, Point, Polygon

import cad_engine
import threads
from drawing2d import EPS, _flat, _q, _r
from sections import Section


def _unit(v):
    w = cq.Vector(*map(float, v))
    if w.Length < EPS:
        raise ValueError("Görünüş yönü sıfır olamaz")
    return w.normalized()


def _edges(compounds):
    out = []
    for c in compounds:
        if c is None or c.IsNull():
            continue
        BRepLib.BuildCurves3d_s(c)
        out.extend(filter(None, (_flat(e) for e in cq.Shape.cast(c).Edges())))
    return [_round(s) if s["t"] == "poly" else s for s in out]


def _round(s):
    """Outlines of round faces come back as splines: the circle or arc they follow, if there is one."""
    p = np.array(s["pts"])
    (ax, ay), (bx, by), (cx, cy) = p[0], p[len(p) // 3], p[2 * len(p) // 3]
    d, size = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by)), np.ptp(p, axis=0).max()
    if abs(d) < 1e-9 or size < 0.01:
        return s
    a2, b2, c2 = ax * ax + ay * ay, bx * bx + by * by, cx * cx + cy * cy
    m = np.array([a2 * (by - cy) + b2 * (cy - ay) + c2 * (ay - by), a2 * (cx - bx) + b2 * (ax - cx) + c2 * (bx - ax)]) / d
    r, tol = math.dist(m, p[0]), min(6e-3, 2e-3 * size + 1e-5)
    if r > 50 * size:  # nearly straight
        return s
    for n in (0, 1, 2, 3):  # the roundest numbers that still follow the curve
        c, R = np.round(m, n) + 0.0, round(r, n)
        if R > 0 and np.abs(np.hypot(*(p - c).T) - R).max() < tol:
            if math.dist(p[0], p[-1]) < 1e-3:
                return {"t": "circle", "c": c.tolist(), "r": R}
            a0, a1 = (math.atan2(*(q - c)[::-1]) for q in (p[0], p[-1]))
            if d < 0:
                a0, a1 = a1, a0
            return {"t": "arc", "c": c.tolist(), "r": R, "a0": a0, "a1": a1}
    return s


def _key(s):
    """Carrier of a line (direction and distance from the origin) for merging collinear pieces."""
    (x1, y1), (x2, y2) = s["p1"], s["p2"]
    a = math.atan2(y2 - y1, x2 - x1) % math.pi
    if math.pi - a < 1e-4:
        a = 0.0
    n = (-math.sin(a), math.cos(a))
    return round(a, 3), round(x1 * n[0] + y1 * n[1], 2)


def _spans(lines):
    """Collinear lines merged into disjoint intervals per carrier: {key: (intervals, direction, offset)}."""
    rows = {}
    for s in lines:
        if s["p1"] != s["p2"]:  # shorter than what the numbers are rounded to
            rows.setdefault(_key(s), []).append(s)
    out = {}
    for k, items in rows.items():
        (x1, y1), (x2, y2) = max(((s["p1"], s["p2"]) for s in items), key=lambda t: math.dist(*t))
        L = math.dist((x1, y1), (x2, y2))
        u = ((x2 - x1) / L, (y2 - y1) / L)
        if u[0] < -1e-9 or (abs(u[0]) < 1e-9 and u[1] < 0):
            u = (-u[0], -u[1])
        merged = []
        for lo, hi in sorted(sorted(p[0] * u[0] + p[1] * u[1] for p in (s["p1"], s["p2"])) for s in items):
            if merged and lo <= merged[-1][1] + 1e-3:
                merged[-1][1] = max(merged[-1][1], hi)
            else:
                merged.append([lo, hi])
        out[k] = (merged, u, -x1 * u[1] + y1 * u[0])
    return out


def _tidy(visible, hidden):
    """Merge duplicates; a visible line hides a hidden one on the same place (ISO 128 line priority)."""
    def seg(u, d, lo, hi):
        return {"t": "line", "p1": [_q(u[0] * lo - u[1] * d), _q(u[1] * lo + u[0] * d)], "p2": [_q(u[0] * hi - u[1] * d), _q(u[1] * hi + u[0] * d)]}

    vis = _spans([s for s in visible if s["t"] == "line"])
    hid = _spans([s for s in hidden if s["t"] == "line"])
    V = [seg(u, d, lo, hi) for iv, u, d in vis.values() for lo, hi in iv]
    H = []
    for k, (iv, u, d) in hid.items():
        cover = vis.get(k, ([], None, None))[0]
        for lo, hi in iv:
            for a, b in cover:
                if b <= lo or a >= hi:
                    continue
                if a - lo > 2e-3:
                    H.append(seg(u, d, lo, a))
                lo = max(lo, b)
            if hi - lo > 2e-3:
                H.append(seg(u, d, lo, hi))
    seen = set()

    def curves(items):
        out = []
        for s in items:
            if s["t"] == "line":
                continue
            key = repr([round(x, 3) for x in (s["c"] + [s["r"], s.get("a0", 0) % 6.2832, s.get("a1", 0) % 6.2832] if "c" in s else s["pts"][0] + s["pts"][24] + s["pts"][-1])])
            if key not in seen and ("c" not in s or repr([round(x, 3) for x in s["c"] + [s["r"], 0, 0]]) not in seen):
                seen.add(key)
                out.append(s)
        return out

    circles = sorted(visible, key=lambda s: s["t"] != "circle")
    V += curves(circles)
    return V, H + _uncovered(curves(sorted(hidden, key=lambda s: s["t"] != "circle")), V)


def _points(s, n=48):
    if s["t"] == "line":
        return np.array(s["p1"]) + np.linspace(0, 1, n + 1)[:, None] * np.subtract(s["p2"], s["p1"])
    if s["t"] == "poly":
        return np.array(s["pts"])
    a0 = s.get("a0", 0.0)
    span = (s["a1"] - a0) % (2 * math.pi) if s["t"] == "arc" else 2 * math.pi
    a = a0 + np.linspace(0, 1, n + 1) * (span or 2 * math.pi)
    return np.array(s["c"]) + s["r"] * np.column_stack([np.cos(a), np.sin(a)])


def _uncovered(items, over, tol=5e-3):
    """The parts of the curves in `items` that do not run along something in `over`."""
    if not items or not over:
        return items
    rows = [(p.min(0) - tol, p.max(0) + tol, s, p) for s in over for p in [_points(s)]]
    lows, highs = np.array([r[0] for r in rows]), np.array([r[1] for r in rows])

    def on(p, s, q):
        """Which of the points p lie on the curve s, given by its points q."""
        if s["t"] in ("circle", "arc"):
            d = p - np.array(s["c"])
            ok = np.abs(np.hypot(*d.T) - s["r"]) < tol
            if s["t"] == "arc":
                e = tol / s["r"]
                ok &= (np.arctan2(d[:, 1], d[:, 0]) - s["a0"] + e) % (2 * math.pi) <= (s["a1"] - s["a0"]) % (2 * math.pi) + 2 * e
            return ok
        a, u = q[:-1], np.diff(q, axis=0)
        L = np.maximum((u ** 2).sum(1), 1e-18)
        w = p[:, None] - a[None]
        t = np.clip((w * u).sum(2) / L, 0, 1)
        return (np.linalg.norm(w - t[..., None] * u, axis=2) < tol).any(1)

    out = []
    for s in items:
        p = _points(s)
        free = np.ones(len(p), bool)
        for i in np.nonzero((lows <= p.max(0)).all(1) & (highs >= p.min(0)).all(1))[0]:
            free &= ~on(p, rows[i][2], rows[i][3])
        inner = free[1:] | free[:-1]  # pieces between neighbouring points; an end that only touches does not hide its piece
        if inner.all():
            out.append(s)
            continue
        i = 0
        while i < len(inner):
            j = i
            while j < len(inner) and inner[j]:
                j += 1
            if j - i > 1:
                if s["t"] == "poly":
                    out.append({"t": "poly", "pts": [[_r(x), _r(y)] for x, y in p[i:j + 1]]})
                elif s["t"] == "line":
                    out.append({"t": "line", "p1": [_q(v) for v in p[i]], "p2": [_q(v) for v in p[j]]})
                else:
                    a0 = s.get("a0", 0.0)
                    k = ((s["a1"] - a0) % (2 * math.pi) if s["t"] == "arc" else 2 * math.pi) / (len(p) - 1)
                    out.append({"t": "arc", "c": s["c"], "r": s["r"], "a0": a0 + k * i, "a1": a0 + k * j})
            i = j + 1
    return out


def _seamless(shape):
    """Where a round face closes on itself there is no edge to be seen. Cut and joined shapes do not always say so."""
    done, b = set(), BRep_Builder()
    for f in shape.Faces():
        if f.geomType() not in ("CYLINDER", "CONE", "SPHERE", "TORUS"):
            continue
        for e in f.Edges():
            if e.hashCode() not in done and BRep_Tool.IsClosed_s(e.wrapped, f.wrapped) and BRep_Tool.Continuity_s(e.wrapped, f.wrapped, f.wrapped) == GeomAbs_C0:
                done.add(e.hashCode())
                b.Continuity(e.wrapped, f.wrapped, f.wrapped, GeomAbs_CN)
    return shape


def _axes(shape, n, x, y, cut=None, areas=()):
    """Centre marks and axis lines of the round faces, from faces covering at least half a turn.
    cut: depth of the cutting plane, areas: what it cuts; an axis behind a cut area is not drawn on it."""
    marks, lines = {}, {}
    for f in shape.Faces():
        if f.geomType() not in ("CYLINDER", "CONE"):
            continue
        s = BRepAdaptor_Surface(f.wrapped)
        if s.LastUParameter() - s.FirstUParameter() < math.pi - 1e-3:
            continue
        q = s.Cylinder() if f.geomType() == "CYLINDER" else s.Cone()
        loc, d = q.Axis().Location(), q.Axis().Direction()
        c, d = cq.Vector(loc.X(), loc.Y(), loc.Z()), cq.Vector(d.X(), d.Y(), d.Z())
        ends = [v.Center() for v in f.Vertices()]
        if not ends:
            continue
        rad = max((v - c).cross(d).Length for v in ends)
        if abs(abs(d.dot(n)) - 1) < 1e-6:
            k = (round(c.dot(x), 3), round(c.dot(y), 3))
            marks[k] = max(marks.get(k, 0), rad)
        elif abs(d.dot(n)) < 1e-6:
            u = (d.dot(x), d.dot(y))
            if u[0] < -1e-9 or (abs(u[0]) < 1e-9 and u[1] < 0):
                u = (-u[0], -u[1])
            c2 = (c.dot(x), c.dot(y))
            off = -c2[0] * u[1] + c2[1] * u[0]
            ts = [v.dot(x) * u[0] + v.dot(y) * u[1] for v in ends]
            k = (round(u[0], 4), round(u[1], 4), round(off, 3))
            if cut is not None and abs(c.dot(n) - cut) > 1e-3:
                m = sum(ts) / len(ts)
                if any(sum(Polygon(l).contains(Point(u[0] * m - u[1] * off, u[1] * m + u[0] * off)) for l in L if len(l) > 2) % 2 for L in areas):
                    continue
            lo, hi = lines.get(k, (math.inf, -math.inf))
            lines[k] = (min(lo, *ts), max(hi, *ts))
    out = [{"t": "mark", "c": list(k), "r": _r(r)} for k, r in marks.items()]
    for (ux, uy, off), (lo, hi) in lines.items():
        out.append({"t": "line", "p1": [_r(ux * lo - uy * off), _r(uy * lo + ux * off)], "p2": [_r(ux * hi - uy * off), _r(uy * hi + ux * off)]})
    return out


def _minus(a, b, e=1e-6):
    """The rectangle a without b, as rectangles [u0, v0, u1, v1]."""
    lo, hi = (max(a[0], b[0]), max(a[1], b[1])), (min(a[2], b[2]), min(a[3], b[3]))
    if lo[0] >= hi[0] or lo[1] >= hi[1]:
        return [a]
    L = [(a[0], a[1], lo[0], a[3]), (hi[0], a[1], a[2], a[3]), (lo[0], a[1], hi[0], lo[1]), (lo[0], hi[1], hi[0], a[3])]
    return [q for q in L if q[2] - q[0] > e and q[3] - q[1] > e]


def _covered(shapes, n, x, y):
    """Indexes of the shapes that surely cannot be seen along n. Either they stand behind flat rectangular faces, clear of their
    openings, or exactly behind an equal shape. HLR would find the same, but takes very long over bores and pins that fit one
    another, seen from the side."""
    def span(P):
        U, V = [q.dot(x) for q in P], [q.dot(y) for q in P]
        return min(U), min(V), max(U), max(V)

    at = [(span(c), max(q.dot(n) for q in c)) for c in ([cq.Vector(*q) for q in _corners(s)] for s in shapes)]
    out, walls = set(), []
    for i, s in enumerate(shapes):
        for f in s.Faces() if s.Solids() else ():
            if f.geomType() != "PLANE" or f.normalAt().dot(n) < 1 - 1e-9:
                continue
            w, inner = f.outerWire(), f.innerWires()
            r = span([v.Center() for v in w.Vertices()])
            size = (r[2] - r[0]) * (r[3] - r[1])
            if len(w.Edges()) == 4 and size > 0 and abs(cq.Face.makeFromWires(w).Area() - size) < 1e-6 * size:
                walls.append((r, f.Center().dot(n), i, [span([cq.Vector(*q) for q in _corners(h)]) for h in inner]))
    for i, (b, top) in enumerate(at):
        rest = [b]  # what the walls in front leave of it; several plates on top of one another can cover it together
        for r, h, j, holes in walls:
            if j != i and top <= h + 1e-6 and rest and all(o[2] < b[0] or o[0] > b[2] or o[3] < b[1] or o[1] > b[3] for o in holes):
                rest = [q for c in rest for q in _minus(c, r)]
        if not rest:
            out.add(i)
    rows = {}
    for i, s in enumerate(shapes):
        V = [v.Center() for v in s.Vertices()]
        if i not in out and V and s.Solids():
            rows.setdefault((len(V), len(s.Faces()), round(s.Volume(), 3), round(s.Area(), 3)), []).append((i, V, at[i][1]))
    for L in rows.values():
        L.sort(key=lambda e: -e[2])
        front = []
        for i, V, far in L:
            if any(top - far > 1e-6 and all((a - b - n * (top - far)).Length < 1e-5 for a, b in zip(W, V)) for W, top in front):
                out.add(i)
            else:
                front.append((V, far))
    return out


def project(shapes, n, x, hidden=True, cut=None, smooth=False, whole=(), thin=False, names=None, screwed=(), solids=()):
    """One view. cut: a point of the cutting plane, or a section as in sections.py; whole: indexes of shapes that are not cut (shafts, bolts; ISO 128-3);
    thin: only what lies in the cutting plane, not what is seen behind it;
    names: ids of the shapes, to be told where each of them can be seen; screwed: the threads of the model, solids: bodies that are not cut."""
    n = _unit(n)
    x = _unit(cq.Vector(*map(float, x)) - n * cq.Vector(*map(float, x)).dot(n))
    y = n.cross(x)
    hatches, sect = [], None
    if cut is not None:
        cut = cut if isinstance(cut, dict) else {"kind": "slice" if thin else "full", "o": cut}
        sect = Section(cut, n, x, shapes)
        kept, left, flat = [], [], []
        for i, s in enumerate(shapes):
            own = i in whole
            if own and sect.beyond([cq.Vector(*q) for q in _corners(s)]):
                continue
            rest, faces = sect.cut(s, own)
            for group in [faces] if sect.straight else [[f] for f in faces]:
                loops = sect.loops(group, x, y, lambda w: [q for part in _ordered(w) for q in part])
                if loops:
                    hatches.append(loops)
            flat += [f for L in faces for f in L]
            if rest is not None:
                kept.append(rest)
                left.append(i)
        shapes, names = kept, names and [names[i] for i in left]
        if not hatches:
            raise ValueError("Kesit düzlemi modele değmiyor")
    if not shapes:
        raise ValueError("Görünüşte gövde yok")
    algo, back = HLRBRep_Algo(), set() if hidden else _covered(shapes, n, x, y)
    grid = _seen(shapes, n, x, y, 420 if hidden else 900) if names else None
    if names and not hidden:  # what stands behind others all over takes long and shows nothing
        at, count = np.unique(grid[0], return_counts=True)
        back |= set(range(len(shapes))) - set(at[count > 2].tolist())
    for i, s in enumerate(shapes):
        if i not in back:
            algo.Add(_seamless(s).wrapped)
    algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(n.x, n.y, n.z), gp_Dir(x.x, x.y, x.z))))
    algo.Update()
    algo.Hide()
    h = HLRBRep_HLRToShape(algo)
    vis = _edges([h.VCompound(), h.OutLineVCompound()])
    hid = _edges([h.HCompound(), h.OutLineHCompound()]) if hidden else []
    vis, hid = _tidy(vis, hid)
    # where a rounding runs into a flat face: drawn thin, on request
    soft = _uncovered(_tidy(_edges([h.Rg1LineVCompound()]), [])[0], vis) if smooth else []
    breaks = []
    if sect:
        areas = [Polygon([(q.dot(x), q.dot(y)) for part in _ordered(f.outerWire()) for q in part], [[(q.dot(x), q.dot(y)) for part in _ordered(w) for q in part] for w in f.innerWires()]).buffer(0) for f in flat] if sect.kind == "step" else []
        vis, hid, soft = (sect.clean(L, areas, x, y) for L in (vis, hid, soft))
        if sect.edge and sect.straight:  # the rim of a local section is a thin freehand line, only where it runs over the part
            breaks = _uncovered(sect.edge, _uncovered(sect.edge, vis))
            vis, hid, soft = _uncovered(vis, sect.edge), _uncovered(hid, sect.edge), _uncovered(soft, sect.edge)
            hid = [s for s in hid if not sect.inside.contains(Point(*_points(s)[len(_points(s)) // 2]))]
    xs, ys = [], []
    for s in vis + hid:
        q = [[s["c"][0] - s["r"], s["c"][1] - s["r"]], [s["c"][0] + s["r"], s["c"][1] + s["r"]]] if s["t"] == "circle" else _points(s).tolist() if s["t"] == "arc" else s.get("pts") or [s["p1"], s["p2"]]
        xs += [a for a, _ in q]
        ys += [b for _, b in q]
    spots = {"spots": _spots(grid, names)} if names else {}
    axes = [a for i, s in enumerate(shapes) if i not in back for a in _axes(s, n, x, y, *((cq.Vector(*map(float, cut["o"])).dot(n), hatches) if sect and cut["kind"] in ("full", "slice") and cut.get("o") else ()))]
    said = {"threads": _threads(screwed, shapes, n, x, y, sect, hidden, solids)} if screwed else {}
    return {**spots, **said, "visible": vis, "hidden": hid, "smooth": soft, "axes": axes, "hatches": hatches, **({"breaks": breaks} if breaks else {}), "bbox": [min(xs), min(ys), max(xs), max(ys)] if xs else [0, 0, 0, 0],
            "x": [x.x, x.y, x.z], "y": [y.x, y.y, y.z], "n": [n.x, n.y, n.z]}


def _threads(rows, shapes, n, x, y, sect, hidden, solids):
    """The thread lines of a view. A section that cuts only some of it shows each place as it is there: cut or not, turned or not."""
    if not sect:
        return threads.drawn(rows, shapes, n, x, y, hidden=hidden, whole=solids)
    out = {}
    for area, plane, move in sect.zones(x, y):
        for t in threads.drawn([move(q) for q in rows], shapes, n, x, y, cut=plane, hidden=hidden, whole=solids):
            if area:
                L = []
                for c in t["curves"]:
                    s = c["s"]
                    if s["t"] != "line":
                        P = _points(s)
                        L += [c] if area.buffer(1e-6).contains(Point(*P.mean(0))) else []
                        continue
                    g = LineString([s["p1"], s["p2"]]).intersection(area)
                    L += [{**c, "s": {"t": "line", "p1": [_r(v) for v in q.coords[0]], "p2": [_r(v) for v in q.coords[-1]]}} for q in getattr(g, "geoms", [g]) if q.geom_type == "LineString" and q.length > 1e-3]
                if not L:
                    continue
                t = {**t, "curves": L}
            if t["i"] in out:
                t = {**out[t["i"]], "vis": out[t["i"]]["vis"] or t["vis"], "curves": out[t["i"]]["curves"] + t["curves"]}
            out[t["i"]] = t
    return list(out.values())


def _seen(shapes, n, x, y, N):
    """What each place of the view shows: indexes of shapes in a grid, with the place and the width of its squares.
    From points on the surfaces; the nearest one is seen."""
    axes, T3, lo, hi = np.array([v.toTuple() for v in (x, y, n)]), [], [], []
    size = cq.Compound.makeCompound(shapes).BoundingBox().DiagonalLength
    for s in shapes:
        v, t = s.tessellate(max(0.05, size / 800), 0.5)
        T = np.array([p.toTuple() for p in v])[np.array(t)] @ axes.T if t else np.zeros((0, 3, 3))
        T3.append(T)
        if t:
            lo.append(T.min((0, 1)))
            hi.append(T.max((0, 1)))
    lo = np.min(lo, 0)[:2]
    w = max((np.max(hi, 0)[:2] - lo).max(), EPS) / N
    seen, high = np.full((N + 14, N + 14), -1), np.full((N + 14, N + 14), -np.inf)
    for i, T in enumerate(T3):
        if not len(T):
            continue
        a, b, P = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0], []
        long = np.maximum(np.maximum(np.hypot(a[:, 0], a[:, 1]), np.hypot(b[:, 0], b[:, 1])), np.hypot(*(a - b)[:, :2].T))
        flat = np.abs(a[:, 0] * b[:, 1] - a[:, 1] * b[:, 0]) / np.maximum(long, EPS)  # height of the triangle as it is seen
        A, B = np.clip((1.5 * long / w).astype(int) + 1, 1, 4 * N), np.clip((1.5 * flat / w).astype(int) + 1, 1, 4 * N)
        # the longest side is walked in A steps, the way across it in B steps; triangles of like size go together
        side = np.stack([np.hypot(*(T[:, (j + 1) % 3] - T[:, j])[:, :2].T) for j in range(3)], 1).argmax(1)
        A, B = [np.where(q > 4, np.ceil(2 ** (np.ceil(np.log2(q) * 2) / 2)), q).astype(int) for q in (A, B)]
        every = np.arange(len(T))
        T = np.stack([T[every, (side + j) % 3] for j in range(3)], 1)
        for m, k in np.unique(np.stack([A, B], 1), axis=0):
            p, q, r = (T[(A == m) & (B == k)][:, j][:, None, None] for j in range(3))
            f, g = ((np.arange(k) + 0.5) / k)[None, :, None, None], ((np.arange(m) + 0.5) / m)[None, None, :, None]
            P.append(((p + g * (q - p)) * (1 - f) + r * f).reshape(-1, 3))
        P = np.concatenate(P)
        c = ((P[:, :2] - lo) / w).astype(int) + 6
        order = np.argsort(P[:, 2])
        c, h = c[order], P[order, 2]
        own = np.full(seen.shape, -np.inf)
        own[c[:, 0], c[:, 1]] = h  # the nearest one is written last
        front = own > high
        seen[front], high[front] = i, own[front]
    return seen, lo, w


def _spots(grid, names):
    """{id: a place in the view where that body is seen}, well inside of what is seen of it."""
    seen, lo, w = grid
    out = {}
    for i, name in enumerate(names):
        at = np.argwhere(seen == i)
        if not len(at):
            continue
        (a0, b0), (a1, b1) = at.min(0), at.max(0)
        own = seen[a0 : a1 + 1, b0 : b1 + 1] == i
        r = max(5, round(5 * len(seen) / 434))
        sums = np.pad(np.pad(own, r).cumsum(0).cumsum(1), ((1, 0), (1, 0)))
        d = 2 * r + 1
        room = sums[d:, d:] - sums[:-d, d:] - sums[d:, :-d] + sums[:-d, :-d]
        a, b = np.unravel_index(np.argmax(np.where(own, room, -1)), own.shape)
        out[name] = [_r((a + a0 - 5.5) * w + lo[0]), _r((b + b0 - 5.5) * w + lo[1])]
    return out


def _corners(s):
    b = s.BoundingBox()
    return [(x, y, z) for x in (b.xmin, b.xmax) for y in (b.ymin, b.ymax) for z in (b.zmin, b.zmax)]


def _ordered(wire):
    """Sampled points of each edge of a closed wire, walked in order and without repeated ends."""
    from OCP.BRepTools import BRepTools_WireExplorer
    from OCP.TopAbs import TopAbs_REVERSED
    out, ex = [], BRepTools_WireExplorer(wire.wrapped)
    while ex.More():
        e = cq.Edge(ex.Current())
        k = 1 if e.geomType() == "LINE" else 48
        ts = [i / k for i in range(k)]
        if ex.Current().Orientation() == TopAbs_REVERSED:
            ts = [1 - t for t in ts]
        out.append([e.positionAt(t) for t in ts])
        ex.Next()
    return out


def _facts(s):
    """What the title block says of a body: volume, surface and size."""
    b, solid = s.BoundingBox(), bool(s.Solids())
    return {"solid": solid, "volume": s.Volume() if solid else 0, "area": s.Area(), "bbox": [b.xmin, b.ymin, b.zmin, b.xmax, b.ymax, b.zmax]}


def drawing(features, views):
    st = cad_engine.build_state(threads.plain(features, "all"), False)
    bodies, errors = {k: b.cq() for k, b in st.bodies.items()}, list(st.errors)
    ids = [k for k, s in bodies.items() if s.Faces()]
    shapes = [bodies[k] for k in ids]
    if not shapes:
        raise ValueError("Görünüşü alınacak katı gövde yok")
    rows = threads.listed(st)
    return {**({"threads": rows} if rows else {}), "views": [{"id": v.get("id"), **project(shapes, v["n"], v["x"], v.get("hidden", True), v.get("cut"), v.get("smooth", False), {i for i, k in enumerate(ids) if k.split("/")[0] in set(v.get("whole") or ())}, bool(v.get("slice")), ids if v.get("spots") else None, rows, set(v.get("whole") or ()))} for v in views],
            "bodies": [{"id": k, "src": st.src.get(k, k), **_facts(s)} for k, s in zip(ids, shapes)], "errors": errors}
