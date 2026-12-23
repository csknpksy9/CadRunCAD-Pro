"""Puts right what cadmpeg reads but does not write to STEP as it is.

It leaves out offset surfaces and some fillets, and writes the curves where two surfaces meet as a few straight pieces. The missing
surfaces are built here from what cadmpeg's own format (CADIR) says about them, the coarse curves are laid exactly into both of
their surfaces, the faces around them are made again, and everything is sewn together."""
import math
import re

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeSolid, BRepBuilderAPI_Sewing
from OCP.Geom import Geom_BSplineCurve, Geom_BSplineSurface, Geom_Circle, Geom_ConicalSurface, Geom_CylindricalSurface, Geom_Line, Geom_OffsetSurface, Geom_Plane, Geom_SphericalSurface, Geom_ToroidalSurface
from OCP.GeomAPI import GeomAPI_PointsToBSplineSurface, GeomAPI_ProjectPointOnCurve, GeomAPI_ProjectPointOnSurf
from OCP.GeomAbs import GeomAbs_C2
from OCP.ShapeAnalysis import ShapeAnalysis_Surface
from OCP.ShapeExtend import ShapeExtend_WireData
from OCP.ShapeFix import ShapeFix_Face, ShapeFix_Shape, ShapeFix_Solid, ShapeFix_Wire
from OCP.TColStd import TColStd_Array1OfInteger, TColStd_Array1OfReal, TColStd_Array2OfReal
from OCP.TColgp import TColgp_Array1OfPnt, TColgp_Array2OfPnt
from OCP.TopoDS import TopoDS, TopoDS_Face
from OCP.gp import gp_Ax2, gp_Ax3, gp_Dir, gp_Pnt, gp_Vec

NEAR = 0.05
LOOSE = 0.2  # corners in the files themselves can be this far off their surfaces  # mm; edges of two faces this close are one edge. The files themselves state edge tolerances of up to 0.02


def _v(p):
    return np.array([p["x"], p["y"], p["z"]], float)


def _pnt(a):
    return gp_Pnt(*map(float, a))


def _arr(p):
    return np.array([p.X(), p.Y(), p.Z()])


def _axes(origin, main, x):
    return gp_Ax3(_pnt(_v(origin)), gp_Dir(*_v(main)), gp_Dir(*_v(x)))


def _knots(flat):
    values, mults = [], []
    for k in flat:
        if values and abs(k - values[-1]) < 1e-12:
            mults[-1] += 1
        else:
            values.append(k)
            mults.append(1)
    K, M = TColStd_Array1OfReal(1, len(values)), TColStd_Array1OfInteger(1, len(values))
    for i, (k, m) in enumerate(zip(values, mults), 1):
        K.SetValue(i, k)
        M.SetValue(i, m)
    return K, M


def _pole(p):
    q = p.get("point", p)
    return _pnt(_v(q)), float(p.get("weight", 1))


def _spline_surface(g):
    rows = g["poles"]["rows"]
    P, W = TColgp_Array2OfPnt(1, len(rows), 1, len(rows[0])), TColStd_Array2OfReal(1, len(rows), 1, len(rows[0]))
    for i, r in enumerate(rows, 1):
        for j, p in enumerate(r, 1):
            q, w = _pole(p)
            P.SetValue(i, j, q)
            W.SetValue(i, j, w)
    (uk, um), (vk, vm) = _knots(g["u_knots"]), _knots(g["v_knots"])
    return Geom_BSplineSurface(P, W, uk, vk, um, vm, g["u_degree"], g["v_degree"], False, False)


def _longer(g, by=0.25):
    """A spline surface carried on straight past its edges, as the modeller does when an offset needs more of it"""
    if g["poles"]["kind"] != "polynomial" or g.get("u_periodic") or g.get("v_periodic"):
        return _spline_surface(g)
    P = np.array([[_v(p) for p in r] for r in g["poles"]["rows"]])

    def end(P, t, n):
        """One more piece of degree n after the last row: a straight one with the slope the surface ends with"""
        d = (t[-1] - t[0]) * by
        slope = n * (P[-1] - P[-2]) / (t[-2] - t[-n - 2])
        return np.concatenate([P, [P[-1] + slope * d * k / n for k in range(1, n + 1)]]), [*t[:-1], *[t[-1] + d] * (n + 1)]

    def both(P, t, n):
        P, t = end(P, t, n)
        P, t = end(P[::-1], [-k for k in t[::-1]], n)
        return P[::-1], [-k for k in t[::-1]]
    nu, nv = g["u_degree"], g["v_degree"]
    P, u = both(P, list(g["u_knots"]), nu)
    P, v = both(P.transpose(1, 0, 2), list(g["v_knots"]), nv)
    P = P.transpose(1, 0, 2)
    s = _spline_surface({**g, "u_knots": u, "v_knots": v, "poles": {"rows": [[dict(zip("xyz", p)) for p in r] for r in P]}})
    for i, j in ((s.NbUKnots() - 1, s.NbVKnots() - 1), (2, 2)):  # it goes on smoothly, so the knots there can be single ones
        s.RemoveUKnot(i, nu - 1, 1e-6)
        s.RemoveVKnot(j, nv - 1, 1e-6)
    return s


class Model:
    def __init__(self, geometry):
        self.g = geometry
        self.by = {k: {x["id"]: x for x in v} for k, v in geometry.items() if isinstance(v, list) and v and isinstance(v[0], dict) and "id" in v[0]}
        self.done = {}

    # ---------- surfaces ----------
    def definition(self, sid):
        """What a surface is made from, where it is not a plain surface"""
        g = self.by["surfaces"][sid]["geometry"]
        return self.by["procedural_surfaces"][g["value"]["construction"]]["definition"] if g["kind"] == "procedural" else None

    def surface(self, sid):
        if sid not in self.done:
            self.done[sid] = None
            d = self.definition(sid)
            g = self.by["surfaces"][sid]["geometry"].get("value") or {}
            self.done[sid] = self._made(d) if d else self._plain(g)
        return self.done[sid]

    def _plain(self, g):
        k = g.get("kind")
        if k == "nurbs":
            return _spline_surface(g)
        if k == "plane":
            return Geom_Plane(_axes(g["origin"], g["normal"], g["u_axis"]))
        if k == "cylinder":
            return Geom_CylindricalSurface(_axes(g["origin"], g["axis"], g["ref_direction"]), g["radius"])
        if k == "cone" and abs(g.get("ratio", 1) - 1) < 1e-9:
            return Geom_ConicalSurface(_axes(g["origin"], g["axis"], g["ref_direction"]), g["half_angle"], g["radius"])
        if k == "sphere":
            return Geom_SphericalSurface(_axes(g["center"], g["axis"], g["ref_direction"]), abs(g["radius"]))
        if k == "torus":
            return Geom_ToroidalSurface(_axes(g["center"], g["axis"], g["ref_direction"]), g["major_radius"], abs(g["minor_radius"]))
        return None

    def _made(self, d):
        if d["kind"] == "offset":
            s, base = self.surface(d["support"]), self.by["surfaces"][d["support"]]["geometry"].get("value") or {}
            if d.get("linear_support_extension") and base.get("kind") == "nurbs":
                s = _longer(base)
            return Geom_OffsetSurface(s, -d["distance"] if base.get("normal_reversed") else d["distance"], True) if s else None
        if d["kind"] == "blend" and d.get("cross_section") == "circular" and d["radius"]["kind"] == "constant":
            return self._rolled(d)
        return None

    # ---------- a ball rolled along two surfaces ----------
    def spine(self, d):
        """Where the centre of the ball goes: the points the file has, with finer ones between them"""
        g = self.by["curves"][d["spine"]]["geometry"]
        if g["kind"] != "solved" or g["value"]["kind"] != "nurbs":
            return None
        pts = [_v(p.get("point", p)) for p in g["value"]["poles"]["points"]]
        if g["value"]["degree"] != 1:
            return None
        # towards the end of a fillet that runs out they crowd together, which would make the curve swing
        least, kept = abs(d["radius"]["signed_radius"]) / 50, pts[:1]
        for p in pts[1:]:
            if np.linalg.norm(p - kept[-1]) > least:
                kept.append(p)
        return np.array(kept) if len(kept) > 1 else None

    def _foot(self, sid, p, guess):
        """The point of a support nearest to p"""
        d = self.definition(sid)
        if d and d["kind"] == "blend":
            if d["radius"].get("signed_radius") == 0:  # not a fillet but an edge that the ball touches
                c = self.curve(d["spine"])
                return _nearest(c, p) if c else None
            line = self.done.get(("line", sid))
            if line is None:
                c, own = self.centres(d), self.spine(d)
                if own is None:
                    return None
                if c is None:
                    c = own
                else:  # the file may know the way a little further
                    r = abs(d["radius"]["signed_radius"])
                    ends = [[p for p in own if np.argmin(np.linalg.norm(c - p, axis=1)) == i and np.linalg.norm(c[i] - p) > r / 20
                             and np.dot(p - c[i], c[i] - c[i + k]) > 0] for i, k in ((0, 1), (len(c) - 1, -1))]
                    c = np.array([*ends[0], *c, *ends[1]])
                line = self.done[("line", sid)] = _through(c)
            c = _nearest(line, p)
            n = np.linalg.norm(p - c)
            return c + (p - c) / n * abs(d["radius"]["signed_radius"]) if n > 1e-9 else None
        a = self.done.get(("near", sid))
        if a is None:
            g = self.by["surfaces"][sid]["geometry"].get("value") or {}
            # a fillet may roll on past the end of its support, which goes on straight there
            s = _longer(g, 3.5) if not d and g.get("kind") == "nurbs" else self.surface(sid)
            if s is None:
                return None
            a = self.done[("near", sid)] = ShapeAnalysis_Surface(s)
        uv = a.ValueOfUV(_pnt(p), 1e-7) if guess is None else a.NextValueOfUV(guess[0], _pnt(p), 1e-7, 1.0)
        if guess is not None:
            guess[0] = uv
        return _arr(a.Value(uv))

    def centres(self, d):
        """The spine, dense and exactly one radius away from both supports"""
        key = ("centres", d["spine"])
        if key in self.done:
            return self.done[key]
        self.done[key] = None
        pts = self.spine(d)
        if pts is None:
            return None
        r = abs(d["radius"]["signed_radius"])
        line = _through(pts)
        a, b = line.FirstParameter(), line.LastParameter()
        step = max(r / 3, (b - a) / 200)
        n = max(12, min(120, int((b - a) / step)))
        out = [_arr(line.Value(a + (b - a) * i / n)) for i in range(n + 1)]
        # the face may reach a little past the last point the file has
        for _ in range(4):
            out.insert(0, out[0] + (out[0] - out[1]) / np.linalg.norm(out[0] - out[1]) * r / 4)
            out.append(out[-1] + (out[-1] - out[-2]) / np.linalg.norm(out[-1] - out[-2]) * r / 4)
        sides = [s["surface"] for s in d["supports"]]
        good, feet = [], []
        for c in out:
            for _ in range(8):
                f = [self._foot(s, c, None) for s in sides]
                if any(x is None for x in f):
                    return None
                n0, e = [], []
                for x in f:
                    l = np.linalg.norm(c - x)
                    n0.append((c - x) / l if l > 1e-9 else np.zeros(3))
                    e.append(r - l)
                if max(map(abs, e)) < 1e-6:
                    break
                move = np.linalg.lstsq(np.array(n0), np.array(e), rcond=1e-6)[0]
                if np.linalg.norm(move) > r:
                    break
                c = c + move
            if max(map(abs, e)) < 1e-3:
                good.append(c)
                feet.append(f)
        if len(good) < 6:
            return None
        self.done[("feet", d["spine"])] = np.array(feet)
        self.done[key] = np.array(good)
        return self.done[key]

    def _rolled(self, d):
        c = self.centres(d)
        if c is None:
            return None
        r, feet = abs(d["radius"]["signed_radius"]), self.done[("feet", d["spine"])]
        m = 13
        P = TColgp_Array2OfPnt(1, len(c), 1, m)
        for i, (o, (p, q)) in enumerate(zip(c, feet), 1):
            x = (p - o) / np.linalg.norm(p - o)
            y = q - o - x * np.dot(q - o, x)
            if np.linalg.norm(y) < 1e-9:
                return None
            y /= np.linalg.norm(y)
            angle = math.atan2(np.dot(q - o, y), np.dot(q - o, x))
            wide = min(0.15 * angle, (2 * math.pi - angle) / 4)
            for j in range(m):
                t = -wide + (angle + 2 * wide) * j / (m - 1)
                P.SetValue(i, j + 1, _pnt(o + r * (math.cos(t) * x + math.sin(t) * y)))
        f = GeomAPI_PointsToBSplineSurface(P, 3, 8, GeomAbs_C2, 1e-4)
        return f.Surface() if f.IsDone() else None

    # ---------- edges ----------
    def loops(self, fid):
        l = self.by["faces"][fid]["loops"]
        return l.get("loops") or [x for x in (l.get("outer"), *l.get("inner", [])) if x]

    def at(self, vertex):
        return _v(self.by["points"][self.by["vertices"][vertex]["point"]]["position"])

    def curve(self, cid):
        g = self.by["curves"][cid]["geometry"]
        if g["kind"] != "solved":
            return None
        g = g["value"]
        if g["kind"] == "circle":
            return Geom_Circle(gp_Ax2(_pnt(_v(g["center"])), gp_Dir(*_v(g["axis"])), gp_Dir(*_v(g["ref_direction"]))), g["radius"])
        if g["kind"] == "line":
            return Geom_Line(_pnt(_v(g["origin"])), gp_Dir(*_v(g["direction"])))
        if g["kind"] != "nurbs" or g.get("periodic"):
            return None
        ps, flat, n = [_pole(p) for p in g["poles"]["points"]], list(g["knots"]), g["degree"]
        i = n + 1
        while i < len(flat) - n - 1:  # pieces laid end to end, with the point between them written twice
            if flat[i] == flat[i + n]:
                del flat[i], ps[i - 1]
                i += n
            else:
                i += 1
        P, W = TColgp_Array1OfPnt(1, len(ps)), TColStd_Array1OfReal(1, len(ps))
        for i, (p, w) in enumerate(ps, 1):
            P.SetValue(i, p)
            W.SetValue(i, w)
        return Geom_BSplineCurve(P, W, *_knots(flat), n)

    def edge(self, e):
        """An edge of our own, for one that no written face has"""
        c = self.curve(e["carrier"]["curve"])
        if c is None:
            return None
        a, b = sorted(e["carrier"]["param_range"])
        if isinstance(c, Geom_BSplineCurve):
            a, b = max(a, c.FirstParameter()), min(b, c.LastParameter())
        m = BRepBuilderAPI_MakeEdge(c, a, b)
        return cq.Edge(m.Edge()) if m.IsDone() else None


def _through(pts):
    """A smooth curve through points, measured by its length"""
    from OCP.GeomAPI import GeomAPI_Interpolate
    from OCP.TColgp import TColgp_HArray1OfPnt
    from OCP.TColStd import TColStd_HArray1OfReal
    P, T, t = TColgp_HArray1OfPnt(1, len(pts)), TColStd_HArray1OfReal(1, len(pts)), 0.0
    for i, p in enumerate(pts):
        t += np.linalg.norm(p - pts[i - 1]) if i else 0
        P.SetValue(i + 1, _pnt(p))
        T.SetValue(i + 1, t)
    f = GeomAPI_Interpolate(P, T, False, 1e-7)
    f.Perform()
    return f.Curve()


def _along(P):
    """The directions of a row of points"""
    d = np.gradient(P, axis=0, edge_order=2)
    return d / np.linalg.norm(d, axis=1)[:, None]


def _nearest(curve, p):
    q = GeomAPI_ProjectPointOnCurve(_pnt(p), curve)
    near = [_arr(q.NearestPoint())] if q.NbPoints() else []
    if abs(curve.FirstParameter()) < 1e50:
        near += [_arr(curve.Value(curve.FirstParameter())), _arr(curve.Value(curve.LastParameter()))]
    return min(near, key=lambda x: np.linalg.norm(x - p))


def omitted(report):
    """The faces that cadmpeg says it could not write"""
    return [m[1] for l in (report.get("export") or {}).get("losses", []) if (m := re.search(r"omitted face (\S+)", l.get("message", "")))]


def _key(p):
    return tuple(np.round(p, 1) + 0.0)


class Edges:
    """The edges that got across, found by their ends"""
    def __init__(self, shape):
        self.at = {}
        for e in shape.Edges():
            a, b = (np.array(p.toTuple()) for p in (e.startPoint(), e.endPoint()))
            for k in {_key(a), _key(b)}:
                self.at.setdefault(k, []).append((e, a, b))

    def find(self, a, b):
        near = {}
        for d in np.ndindex(3, 3, 3):
            for e, p, q in self.at.get(_key(a + (np.array(d) - 1) * 0.1), []):
                if min(max(np.linalg.norm(p - a), np.linalg.norm(q - b)), max(np.linalg.norm(p - b), np.linalg.norm(q - a))) < NEAR:
                    near[id(e)] = e
        return list(near.values())


def _coarse(e):
    """The corners of an edge that is only a chain of straight pieces, otherwise None"""
    if e.geomType() != "BSPLINE":
        return None
    a = BRepAdaptor_Curve(TopoDS.Edge_s(e.wrapped))
    c = a.BSpline()
    if c.Degree() != 1:
        return None
    lo, hi = a.FirstParameter(), a.LastParameter()
    inner = [_arr(c.Pole(i)) for i in range(1, c.NbPoles() + 1) if lo < c.Knot(i) < hi] if c.NbKnots() == c.NbPoles() else []
    return [_arr(a.Value(lo)), *inner, _arr(a.Value(hi))]


class Side:
    """A surface to lay points on"""
    def __init__(self, surface):
        self.s, self.a = surface, ShapeAnalysis_Surface(surface)

    def foot(self, p):
        """→ (nearest point, normal there)"""
        uv = self.a.ValueOfUV(_pnt(p), 1e-7)
        q, u, v = gp_Pnt(), gp_Vec(), gp_Vec()
        self.s.D1(uv.X(), uv.Y(), q, u, v)
        n = u.Crossed(v)
        q = _arr(q)
        if n.Magnitude() > 1e-12:
            return q, np.array([n.X(), n.Y(), n.Z()]) / n.Magnitude()
        l = np.linalg.norm(p - q)
        return q, (p - q) / l if l > 1e-12 else np.zeros(3)


def _spread(line, n):
    a, b = line.FirstParameter(), line.LastParameter()
    p, v = gp_Pnt(), gp_Vec()
    for i in range(n + 1):
        line.D1(a + (b - a) * i / n, p, v)
        yield _arr(p), np.array([v.X(), v.Y(), v.Z()]) / max(v.Magnitude(), 1e-12)


def laid(points, sides):
    """A smooth edge through points that lies in both surfaces"""
    kept = points[:1]
    whole = sum(np.linalg.norm(q - p) for p, q in zip(points, points[1:]))
    for p in points[1:-1]:
        if min(np.linalg.norm(p - kept[-1]), np.linalg.norm(p - points[-1])) > whole / 500:
            kept.append(p)
    kept.append(points[-1])
    line = _through(np.array(kept))
    n = max(12, min(48, 3 * len(kept)))
    out = []
    for i, (p, t) in enumerate(_spread(line, n)):
        if 0 < i < n:
            start = p
            for _ in range(6):
                at = [s.foot(p) for s in sides]
                e = np.array([np.dot(q - p, m) for q, m in at] + [0.0])
                p = p + np.linalg.lstsq(np.array([m for _, m in at] + [t]), e, rcond=1e-2)[0]
                if np.abs(e).max() < 1e-7:
                    break
            if np.linalg.norm(p - start) > whole / 10 + NEAR:  # ran away: the two surfaces do not cross here
                p = start
        out.append(p)
    c = _through(np.array(out))
    return cq.Edge(BRepBuilderAPI_MakeEdge(c).Edge())


def _off(surface, edge):
    """How far an edge is from a surface"""
    s, out = ShapeAnalysis_Surface(surface), 0
    for t in (0, 0.25, 0.5, 0.75, 1):
        p = edge.positionAt(t).toPnt()
        out = max(out, p.Distance(s.Value(s.ValueOfUV(p, 1e-6))))
    return out


def _bare(e):
    """The edge without what it knows of the faces it came from"""
    a = BRepAdaptor_Curve(TopoDS.Edge_s(e.wrapped))
    return BRepBuilderAPI_MakeEdge(BRep_Tool.Curve_s(TopoDS.Edge_s(e.wrapped), 0.0, 1.0), a.FirstParameter(), a.LastParameter()).Edge()


class Mender:
    def __init__(self, shape, geometry, report):
        self.model, self.edges, self.shape = Model(geometry), Edges(shape), shape
        self.lost = omitted(report)
        self.guessed, self.fills = set(), {}  # faces whose surface the file did not give; what was put there
        self.uses, self.made = {}, {}  # which faces an edge has; the edges laid anew
        for f in geometry["faces"]:
            for e in self.around(f["id"]):
                self.uses.setdefault(e["id"], []).append(f["id"])
        self.written = self._match()

    def around(self, fid):
        by = self.model.by
        return [by["edges"][by["coedges"][c]["edge"]] for l in self.model.loops(fid) for c in by["loops"][l]["boundary"].get("coedges", [])]

    def _match(self):
        """Which face of the STEP file is which of the model: they have the same corners"""
        lost, mine, theirs = set(self.lost), {}, {}
        for f in self.model.g["faces"]:
            if f["id"] not in lost:
                k = frozenset(tuple(np.round(self.model.at(e["ends"][x]), 2) + 0.0) for e in self.around(f["id"]) if e.get("ends") for x in ("start", "end"))
                mine.setdefault(k, []).append(f["id"])
        for f in self.shape.Faces():
            theirs.setdefault(frozenset(tuple(np.round(v.toTuple(), 2) + 0.0) for v in f.Vertices()), []).append(f)
        out = {}
        for k, ids in mine.items():
            fs = theirs.get(k, [])
            if len(ids) == len(fs) == 1:
                out[ids[0]] = fs[0]
            elif len(ids) == len(fs):
                for i in ids:  # the same corners but another surface between them
                    s = self.model.surface(self.model.by["faces"][i]["surface"])
                    if s:
                        best = min(fs, key=lambda f: _off(s, f.Edges()[0]) + _arr(f.Center().toPnt()).__sub__(Side(s).foot(_arr(f.Center().toPnt()))[0]).__abs__().sum())
                        out[i] = best
                        fs = [f for f in fs if f is not best]
        # round surfaces get a seam in the STEP file, which brings corners of its own
        rest = [f for f in self.shape.Faces() if not any(f.isSame(o) for o in out.values())]
        for k, ids in mine.items():
            for i in ids:
                if i not in out and k:
                    near = [f for f in rest if all(min(np.linalg.norm(np.array(v.toTuple()) - p) for v in f.Vertices()) < 0.03 for p in map(np.array, k))]
                    if near:
                        out[i] = min(near, key=lambda f: len(f.Vertices()))
                        rest = [f for f in rest if f is not out[i]]
        return out

    def surface(self, fid):
        sid = self.model.by["faces"][fid]["surface"]
        d = self.model.definition(sid)
        if fid in self.written and (d or self.model.surface(sid) is None):
            return BRep_Tool.Surface_s(TopoDS.Face_s(self.written[fid].wrapped))
        return self.model.surface(sid)

    # ---------- surfaces and edges nothing is known of but what lies around them ----------
    # Pressed sheet metal is full of small rounded strips: one section carried along a path. Where the reader gives only the four
    # edges of such a strip, or three of them, the rest follows from the section and the path.
    def _four(self, fid):
        """The edges of a strip as (path, section, path, section)"""
        es = self.around(fid)
        if len(self.model.loops(fid)) != 1 or len(es) != 4 or not all(e.get("ends") for e in es):
            return None
        size = [np.linalg.norm(np.subtract(*self._ends(e))) for e in es]
        return es if max(size[0], size[2]) >= max(size[1], size[3]) else es[1:] + es[:1]

    def _ends(self, e):
        return self.model.at(e["ends"]["start"]), self.model.at(e["ends"]["end"])

    def _points(self, e, start, n=24):
        """Points along an edge from the end that lies at start"""
        x = self.edge(e)[0]
        if x is None:
            return None
        p = np.array([_arr(x.positionAt(i / n).toPnt()) for i in range(n + 1)])
        return p if np.linalg.norm(p[0] - start) <= np.linalg.norm(p[-1] - start) else p[::-1]

    def _guess(self, e):
        """An edge without a curve: round a cylinder, or beside a path that is known"""
        a, b = self._ends(e)
        around = [f for f in self.uses.get(e["id"], [])]
        for f in around:
            g = self.model.by["surfaces"][self.model.by["faces"][f]["surface"]]["geometry"].get("value") or {}
            if g.get("kind") == "cylinder":
                o, z, r = _v(g["origin"]), _v(g["axis"]), g["radius"]
                z = z / np.linalg.norm(z)
                h = [np.dot(p - o, z) for p in (a, b)]
                x, y = [(p - o - k * z) / r for p, k in zip((a, b), h)]
                turn = math.atan2(np.dot(np.cross(x, y), z), np.dot(x, y))
                side = np.cross(z, x)
                n = 24
                pts = [o + (h[0] + (h[1] - h[0]) * i / n) * z + r * (math.cos(turn * i / n) * x + math.sin(turn * i / n) * side) for i in range(n + 1)]
                return cq.Edge(BRepBuilderAPI_MakeEdge(_through(np.array(pts))).Edge())
        for f in around:
            four = self._four(f)
            if not four or e["id"] not in (four[0]["id"], four[2]["id"]):
                continue
            path = four[2] if e["id"] == four[0]["id"] else four[0]
            if not path.get("carrier") or self.model.edge(path) is None:
                if path["id"] not in self.made or self.made[path["id"]][0] is None:
                    continue
            p0, p1 = self._ends(path)
            near = next((q for s in (four[1], four[3]) for q in [self._ends(s)] if any(np.linalg.norm(p0 - k) < NEAR for k in q)), None)
            if near is None:
                continue
            q0 = near[1] if np.linalg.norm(near[0] - p0) < NEAR else near[0]
            q0, q1 = (a, b) if np.linalg.norm(a - q0) < np.linalg.norm(b - q0) else (b, a)
            P = self._points(path, p0)
            T = _along(P)
            up = np.linalg.svd(P - P.mean(axis=0))[2][2]  # the path lies in a plane
            across = np.cross(up, T)
            c0, c1 = [np.array([np.dot(q - P[i], v) for v in (across[i], up, T[i])]) for q, i in ((q0, 0), (q1, -1))]
            t = np.linspace(0, 1, len(P))[:, None]
            c = c0 + (c1 - c0) * t
            return cq.Edge(BRepBuilderAPI_MakeEdge(_through(P + c[:, :1] * across + c[:, 1:2] * up + c[:, 2:] * T)).Edge())
        return None

    def _fill(self, fid):
        """The surface of a strip from its four edges"""
        four = self._four(fid)
        if not four:
            return None
        corner = self._ends(four[1])
        first = self._ends(four[0])
        start = min(first, key=lambda p: -min(np.linalg.norm(p - q) for q in corner))  # where path and last section meet
        A = self._points(four[0], start)
        if A is None:
            return None
        S1 = self._points(four[1], A[-1])
        S0 = self._points(four[3], A[0])
        if S0 is None or S1 is None:
            return None
        B = self._points(four[2], S0[-1])
        if B is None or max(np.linalg.norm(A[-1] - S1[0]), np.linalg.norm(A[0] - S0[0]), np.linalg.norm(B[0] - S0[-1]), np.linalg.norm(B[-1] - S1[-1])) > LOOSE:
            return None
        T = _along(A) + _along(B)
        n, v = len(A), np.linspace(0, 1, len(S0))

        def frame(i):
            c = B[i] - A[i]
            l = np.linalg.norm(c)
            y = np.cross(T[i], c)
            y /= np.linalg.norm(y)
            return np.array([c / l, y, np.cross(c / l, y)]), l
        shape = []
        for S, i in ((S0, 0), (S1, n - 1)):
            f, l = frame(i)
            shape.append((S - (A[i] + np.outer(v, B[i] - A[i]))) @ f.T / l)
        G = TColgp_Array2OfPnt(1, n, 1, len(v))
        for i in range(n):
            f, l = frame(i)
            k = i / (n - 1)
            row = A[i] + np.outer(v, B[i] - A[i]) + ((1 - k) * shape[0] + k * shape[1]) @ f * l
            for j, p in enumerate(row, 1):
                G.SetValue(i + 1, j, _pnt(p))
        f = GeomAPI_PointsToBSplineSurface(G, 3, 8, GeomAbs_C2, 1e-3)
        return f.Surface() if f.IsDone() else None

    def filled(self, fid):
        if fid not in self.fills:
            self.fills[fid] = None
            s = self.fills[fid] = self._fill(fid)
            if s:
                self.guessed.add(fid)
        return self.fills[fid]

    def edge(self, e):
        """→ (edge, whether it was laid anew)"""
        if e["id"] in self.made:
            return self.made[e["id"]]
        found = self.edges.find(self.model.at(e["ends"]["start"]), self.model.at(e["ends"]["end"])) if e.get("ends") else []
        sides = [s for s in (self.surface(f) for f in dict.fromkeys(self.uses.get(e["id"], []))) if s]
        if found:  # a long edge can be cut elsewhere in the STEP file; then it is not this one
            ends = [self.model.at(e["ends"][k]) for k in ("start", "end")]
            found = [x for x in found if max(min(np.linalg.norm(_arr(x.positionAt(t).toPnt()) - q) for q in ends) for t in (0, 1)) < LOOSE]
        if len(found) > 1:
            own = self.model.edge(e) if e.get("carrier") else None
            mid = _arr(own.positionAt(0.5).toPnt()) if own else None
            found.sort(key=lambda x: np.linalg.norm(_arr(x.positionAt(0.5).toPnt()) - mid) if own else sum(_off(s, x) for s in sides))
        x = found[0] if found else self.model.edge(e) or self.drawn(e) if e.get("carrier") else None
        if x is None and e.get("ends"):
            x = self._guess(e)
        points = _coarse(x) if x else None
        if points and found and e.get("carrier"):  # the STEP file may have cut the chain of points at the wrong places
            own = self.model.edge(e)
            if own and abs(own.Length() - x.Length()) > 0.2 * own.Length() + NEAR:
                x, points = own, _coarse(own) or points
        if points and sides:
            both = [Side(s) for s in sides]
            x = laid(points, both)
            if max(_off(s, x) for s in sides) > LOOSE and np.linalg.norm(points[-1] - points[0]) > NEAR:
                y = laid([points[0], points[-1]], both)  # the file's points went astray, so look for the way between the ends
                x = min(x, y, key=lambda e: max(_off(s, e) for s in sides))
        self.made[e["id"]] = (x, bool(points))
        return self.made[e["id"]]

    def drawn(self, e):
        """An edge the file only gives as a line in the parameters of a surface"""
        for c in self.model.g.get("procedural_curves") or []:
            if c.get("curve") == e["carrier"]["curve"] and c["definition"]["kind"] == "surface_curve":
                for side in c["definition"]["family"].get("context", {}).get("sides", []):
                    s = side.get("surface") and self.model.surface(side["surface"])
                    g = (side.get("pcurve") or {}).get("geometry", {})
                    if s and g.get("kind") == "nurbs" and g["degree"] == 1:
                        at = [np.array([p["u"], p["v"]]) for p in g["poles"]["points"]]
                        n = max(1, 72 // (len(at) - 1))
                        pts = [_arr(s.Value(*(a + (b - a) * i / n))) for a, b in zip(at, at[1:]) for i in range(n)] + [_arr(s.Value(*at[-1]))]
                        if min(np.linalg.norm(p - self.model.at(e["ends"]["start"])) for p in pts) < LOOSE:
                            return cq.Edge(BRepBuilderAPI_MakeEdge(_through(np.array(pts))).Edge())
        return None

    def face(self, fid):
        """→ (face, None) or (None, why not)"""
        s = self.surface(fid) or self.filled(fid)
        if s is None:
            return None, "surface"
        by, wires = self.model.by, []
        for l in self.model.loops(fid):
            w = ShapeExtend_WireData()
            for c in by["loops"][l]["boundary"].get("coedges", []):
                x = self.edge(by["edges"][by["coedges"][c]["edge"]])[0]
                if x is None:
                    return None, "edge"
                off = _off(s, x)
                if off > LOOSE:
                    return None, "off"
                w.Add(_bare(x))
            fix = ShapeFix_Wire()
            fix.Load(w)
            fix.SetPrecision(NEAR)
            fix.FixReorder()
            fix.FixConnected()
            wires.append(fix.Wire())
        if not wires:
            return None, "loop"
        def turned(some):
            return [TopoDS.Wire_s(w.Reversed()) if i in some else w for i, w in enumerate(wires)]
        rings = [i for i, l in enumerate(self.model.loops(fid)) if len(by["loops"][l]["boundary"].get("coedges", [])) == 1]
        ways = [(), range(len(wires))]  # the loops may run the other way round on this surface, and which way a ring runs nothing tells
        ways += [w for i in rings for w in ((i,), [k for k in range(len(wires)) if k != i])]
        for some in ways:
            fix = self._trimmed(s, turned(some))
            if fix and cq.Shape.cast(fix.Result()).Area() > 1e-9:
                break
            band = self._band(s, turned(some)) if s.IsUPeriodic() or s.IsVPeriodic() else None
            if band:
                return band, None
        else:
            return None, "area"
        out = cq.Shape.cast(fix.Result())
        if not out.isValid():
            out = cq.Shape.cast(ShapeFix_Shape(out.wrapped).Shape())
        if not 0 < out.Area() < 10 * self._reach(wires) ** 2 + 1:  # not what lies within the loops but the rest of the surface
            return None, "area"
        return out, None

    @staticmethod
    def _reach(wires):
        """How large the loops are"""
        at = np.array([e.positionAt(t).toTuple() for w in wires for e in cq.Shape.cast(w).Edges() for t in (0, 0.25, 0.5, 0.75, 1)])
        return np.linalg.norm(at.max(axis=0) - at.min(axis=0))

    @staticmethod
    def _band(s, wires):
        """A face that goes all the way round its surface: it needs a seam between the two loops that go round too"""
        f, b = TopoDS_Face(), BRep_Builder()
        b.MakeFace(f, s, 1e-4)
        for w in wires:
            alone = TopoDS_Face()
            b.MakeFace(alone, s, 1e-4)
            b.Add(alone, w)
            fix = ShapeFix_Wire(w, alone, 1e-4)
            fix.FixReorder()
            fix.FixEdgeCurves()
            fix.FixShifted()
            b.Add(f, fix.Wire())
        fix = ShapeFix_Face(f)
        fix.SetPrecision(1e-4)
        fix.SetMaxTolerance(LOOSE)
        if not fix.FixMissingSeam():
            return None
        fix = ShapeFix_Shape(fix.Result())
        fix.SetPrecision(1e-4)
        fix.SetMaxTolerance(LOOSE)
        fix.Perform()
        if fix.Shape().IsNull():
            return None
        out = cq.Shape.cast(fix.Shape())
        return out if len(out.Faces()) == 1 and out.isValid() and out.Area() > 1e-9 else None

    @staticmethod
    def _trimmed(s, wires):
        m = BRepBuilderAPI_MakeFace(s, wires[0], False)
        for w in wires[1:]:
            m.Add(w)
        if not m.IsDone():
            return None
        fix = ShapeFix_Face(m.Face())
        fix.SetPrecision(1e-4)
        fix.SetMaxTolerance(LOOSE)
        fix.Perform()
        fix.FixOrientation()
        return None if fix.Result().IsNull() else fix

    def run(self):
        """→ (shape, { why: how many faces are missing })"""
        lost, missing, out, taken = set(self.lost), {}, {}, set()
        for f in self.model.g["faces"]:
            i = f["id"]
            old = self.written.get(i)
            if i not in lost and (old is None or not any(self.edge(e)[1] for e in self.around(i))):
                continue
            try:
                new, no = self.face(i)
            except Exception as e:  # OpenCASCADE raises many kinds of its own
                new, no = None, type(e).__name__
            if new:
                out.setdefault(f.get("shell"), []).extend(new.Faces())
                if old is not None:
                    taken.add(id(old))
            else:
                k = ("written " if old is not None else "") + no
                missing[k] = missing.get(k, 0) + 1
        shell = {f["id"]: f.get("shell") for f in self.model.g["faces"]}
        for i, f in self.written.items():
            if id(f) not in taken:
                out.setdefault(shell[i], []).append(f)
        rest = [f for f in self.shape.Faces() if not any(f.isSame(w) for w in self.written.values())] if len(self.written) < len(self.shape.Faces()) else []
        if rest:
            out.setdefault(next(iter(out), None), []).extend(rest)
        done = [sewn(fs) for fs in out.values()]
        return done[0] if len(done) == 1 else cq.Compound.makeCompound(done), missing


def mend(shape, geometry, report):
    """→ (shape, { why: how many faces are missing }, how many surfaces were worked out from the ones around them)"""
    m = Mender(shape, geometry, report)
    return *m.run(), len(m.guessed)


def sewn(faces):
    """One shape of loose faces; closed shells become solids"""
    sew = BRepBuilderAPI_Sewing(NEAR)
    for f in faces:
        sew.Add(f.wrapped)
    sew.Perform()
    out = []
    for s in cq.Shape.cast(sew.SewedShape()).Shells():
        if s.wrapped.Closed() or not _open(s):
            fix = ShapeFix_Solid()
            solid = cq.Shape.cast(fix.SolidFromShell(TopoDS.Shell_s(s.wrapped)))
            out.append(solid)
        else:
            out.append(s)
    return out[0] if len(out) == 1 else cq.Compound.makeCompound(out)


def _open(shell):
    from OCP.ShapeAnalysis import ShapeAnalysis_Shell
    a = ShapeAnalysis_Shell()
    a.LoadShells(shell.wrapped)
    a.CheckOrientedShells(shell.wrapped, True, False)
    return a.HasFreeEdges()


def pieces(shape):
    """The bodies of a shape"""
    return shape.Solids() + [f for f in shape.Shells() if not any(f.isSame(x) for s in shape.Solids() for x in s.Shells())] or [shape]
