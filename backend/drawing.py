"""Orthographic views and sections of the 3D model as 2D lines and arcs (hidden line removal by OpenCASCADE)."""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepLib import BRepLib
from OCP.HLRAlgo import HLRAlgo_Projector
from OCP.HLRBRep import HLRBRep_Algo, HLRBRep_HLRToShape
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt

import cad_engine

EPS = 1e-6


def _r(v):
    return round(v, 6) + 0.0


def _q(v):
    """Silhouettes are only accurate to about 1e-4 mm, so their points are rounded to the micrometre."""
    return round(v, 3) + 0.0


def _unit(v):
    w = cq.Vector(*map(float, v))
    if w.Length < EPS:
        raise ValueError("Görünüş yönü sıfır olamaz")
    return w.normalized()


def _flat(edge):
    """A projected edge (already in the view plane) as a line, circle, arc or polyline."""
    def p(q):
        return q.x, q.y

    a, b = p(edge.startPoint()), p(edge.endPoint())
    kind = edge.geomType()
    if kind == "LINE":
        return None if math.dist(a, b) < 2e-3 else {"t": "line", "p1": [_q(a[0]), _q(a[1])], "p2": [_q(b[0]), _q(b[1])]}
    if kind == "CIRCLE":
        c, r = edge.arcCenter(), edge.radius()
        if edge.IsClosed():
            return {"t": "circle", "c": [_r(c.x), _r(c.y)], "r": _r(r)}
        m = p(edge.positionAt(0.5))
        a0, a1, am = (math.atan2(q[1] - c.y, q[0] - c.x) for q in (a, b, m))
        if (am - a0) % (2 * math.pi) > (a1 - a0) % (2 * math.pi):
            a0, a1 = a1, a0
        return {"t": "arc", "c": [_r(c.x), _r(c.y)], "r": _r(r), "a0": a0, "a1": a1}
    n = 48
    pts = [p(edge.positionAt(i / n)) for i in range(n + 1)]
    (x0, y0), (x1, y1) = pts[0], pts[-1]
    L = math.dist(pts[0], pts[-1])
    # curves seen edge-on come back as splines that are really straight
    if L > EPS and all(abs((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / L < 1e-5 for x, y in pts):
        us = [((x - x0) * (x1 - x0) + (y - y0) * (y1 - y0)) / L for x, y in pts]
        lo, hi = min(us), max(us)
        d = ((x1 - x0) / L, (y1 - y0) / L)
        return {"t": "line", "p1": [_q(x0 + d[0] * lo), _q(y0 + d[1] * lo)], "p2": [_q(x0 + d[0] * hi), _q(y0 + d[1] * hi)]}
    return {"t": "poly", "pts": [[_r(x), _r(y)] for x, y in pts]}


def _edges(compounds):
    out = []
    for c in compounds:
        if c is None or c.IsNull():
            continue
        BRepLib.BuildCurves3d_s(c)
        out.extend(filter(None, (_flat(e) for e in cq.Shape.cast(c).Edges())))
    return out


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
    return V + curves(circles), H + curves(sorted(hidden, key=lambda s: s["t"] != "circle"))


def _axes(shape, n, x, y):
    """Centre marks and axis lines of the round faces, from faces covering at least half a turn."""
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
            lo, hi = lines.get(k, (math.inf, -math.inf))
            lines[k] = (min(lo, *ts), max(hi, *ts))
    out = [{"t": "mark", "c": list(k), "r": _r(r)} for k, r in marks.items()]
    for (ux, uy, off), (lo, hi) in lines.items():
        out.append({"t": "line", "p1": [_r(ux * lo - uy * off), _r(uy * lo + ux * off)], "p2": [_r(ux * hi - uy * off), _r(uy * hi + ux * off)]})
    return out


def project(shapes, n, x, hidden=True, cut=None):
    n = _unit(n)
    x = _unit(cq.Vector(*map(float, x)) - n * cq.Vector(*map(float, x)).dot(n))
    y = n.cross(x)
    hatches = []
    if cut is not None:
        p = cq.Vector(*map(float, cut))
        box = cq.Compound.makeCompound(shapes).BoundingBox()
        D = 4 * (box.DiagonalLength + (box.center - p).Length + 1)
        o = box.center - n * (box.center - p).dot(n)  # the model centre dropped onto the cutting plane
        plane = cq.Plane(origin=o, xDir=x, normal=n)
        half = cq.Workplane(plane).rect(D, D).extrude(D).val()
        sheet = cq.Face.makePlane(D, D, o, n)
        kept = []
        for s in shapes:
            loops = []
            for f in sheet.intersect(s).Faces():
                for w in [f.outerWire(), *f.innerWires()]:
                    loops.append([[_r(q.dot(x)), _r(q.dot(y))] for part in _ordered(w) for q in part])
            if loops:
                hatches.append(loops)
            rest = s.cut(half)
            if rest.Solids() or rest.Faces():
                kept.append(rest)
        shapes = kept
        if not hatches:
            raise ValueError("Kesit düzlemi modele değmiyor")
    if not shapes:
        raise ValueError("Görünüşte gövde yok")
    algo = HLRBRep_Algo()
    for s in shapes:
        algo.Add(s.wrapped)
    algo.Projector(HLRAlgo_Projector(gp_Ax2(gp_Pnt(0, 0, 0), gp_Dir(n.x, n.y, n.z), gp_Dir(x.x, x.y, x.z))))
    algo.Update()
    algo.Hide()
    h = HLRBRep_HLRToShape(algo)
    vis = _edges([h.VCompound(), h.OutLineVCompound()])
    hid = _edges([h.HCompound(), h.OutLineHCompound()]) if hidden else []
    vis, hid = _tidy(vis, hid)
    xs, ys = [], []
    for s in vis + hid:
        q = s.get("pts") or ([s["p1"], s["p2"]] if "p1" in s else [[s["c"][0] - s["r"], s["c"][1] - s["r"]], [s["c"][0] + s["r"], s["c"][1] + s["r"]]])
        xs += [a for a, _ in q]
        ys += [b for _, b in q]
    axes = [a for s in shapes for a in _axes(s, n, x, y)]
    return {"visible": vis, "hidden": hid, "axes": axes, "hatches": hatches, "bbox": [min(xs), min(ys), max(xs), max(ys)] if xs else [0, 0, 0, 0],
            "x": [x.x, x.y, x.z], "y": [y.x, y.y, y.z], "n": [n.x, n.y, n.z]}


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


def drawing(features, views):
    bodies, errors = cad_engine.build_shapes(features)
    shapes = [s for s in bodies.values() if s.Faces()]
    if not shapes:
        raise ValueError("Görünüşü alınacak katı gövde yok")
    return {"views": [{"id": v.get("id"), **project(shapes, v["n"], v["x"], v.get("hidden", True), v.get("cut"))} for v in views], "errors": errors}
