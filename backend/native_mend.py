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
from OCP.BRepLib import BRepLib
from OCP.Geom import Geom_BSplineCurve, Geom_BSplineSurface, Geom_Circle, Geom_ConicalSurface, Geom_CylindricalSurface, Geom_Line, Geom_OffsetSurface, Geom_Plane, Geom_SphericalSurface, Geom_ToroidalSurface
from OCP.GeomAPI import GeomAPI_PointsToBSplineSurface, GeomAPI_ProjectPointOnCurve, GeomAPI_ProjectPointOnSurf
from OCP.GeomAbs import GeomAbs_C2
from OCP.ShapeAnalysis import ShapeAnalysis_Surface
from OCP.ShapeExtend import ShapeExtend_WireData
from OCP.ShapeFix import ShapeFix_Face, ShapeFix_Shape, ShapeFix_ShapeTolerance, ShapeFix_Solid, ShapeFix_Wire
from OCP.TColStd import TColStd_Array1OfInteger, TColStd_Array1OfReal, TColStd_Array2OfReal
from OCP.TColgp import TColgp_Array1OfPnt, TColgp_Array2OfPnt
from OCP.TopAbs import TopAbs_FACE, TopAbs_VERTEX
from OCP.TopoDS import TopoDS, TopoDS_Face
from OCP.gp import gp_Ax2, gp_Ax3, gp_Dir, gp_Pnt, gp_Vec

NEAR = 0.05  # mm; edges of two faces this close are one edge. The files themselves state edge tolerances of up to 0.02
LOOSE = 0.2  # corners in the files themselves can be this far off their surfaces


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
    s = Geom_BSplineSurface(P, W, uk, vk, um, vm, g["u_degree"], g["v_degree"], False, False)
    try:  # where the file says that it goes all the way round, a loop can run over the seam
        if g.get("u_periodic") and s.IsUClosed():
            s.SetUPeriodic()
        if g.get("v_periodic") and s.IsVClosed():
            s.SetVPeriodic()
    except Exception:  # it meets itself only nearly
        pass
    return s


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
        for i in range(1, len(flat)):  # one knot can stand there with two roundings
            if abs(flat[i] - flat[i - 1]) < 1e-12:
                flat[i] = flat[i - 1]
        while len(ps) > n + 1 and flat[0] == flat[n + 1]:  # a first or last piece without any length
            del flat[0], ps[0]
        while len(ps) > n + 1 and flat[-1] == flat[-n - 2]:
            del flat[-1], ps[-1]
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
        if c is None or not e["carrier"].get("param_range"):  # an edge may give its curve without saying how much of it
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
    pts = [p for i, p in enumerate(pts) if not i or np.linalg.norm(p - pts[i - 1]) > 1e-7]  # it does not take one twice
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


def _rest(arc):
    """The other part of the circle or ellipse, or None where the edge lies on neither"""
    P = np.array([arc.positionAt(t).toTuple() for t in np.linspace(0, 1, 41)])
    o = P.mean(axis=0)
    _, size, axes = np.linalg.svd(P - o)
    if size[2] > 1e-4 * size[0] or size[1] < 1e-3 * size[0]:
        return None
    x, y = ((P - o) @ axes[:2].T / size[0]).T
    A, B, C, D, E, F = np.linalg.svd(np.array([x * x, x * y, y * y, x, y, np.ones(len(x))]).T)[2][-1]
    M = np.array([[A, B / 2], [B / 2, C]])
    if np.linalg.det(M) <= 0:
        return None
    c = np.linalg.solve(2 * M, [-D, -E])
    L = np.linalg.cholesky(M / (c @ M @ c - F))  # turns the ellipse into a circle of radius 1
    u = (np.array([x, y]).T - c) @ L
    if np.abs(np.linalg.norm(u, axis=1) - 1).max() > 1e-4:
        return None
    t = np.unwrap(np.arctan2(u[:, 1], u[:, 0]))
    left = 2 * math.pi - abs(t[-1] - t[0])
    if left < 1e-3:
        return None
    t = t[-1] + math.copysign(left, t[-1] - t[0]) * np.linspace(0, 1, 41)
    q = o + ((np.array([np.cos(t), np.sin(t)]).T @ np.linalg.inv(L)) + c) @ axes[:2] * size[0]
    q[0], q[-1] = P[-1], P[0]
    return cq.Edge(BRepBuilderAPI_MakeEdge(_through(q)).Edge())


def _bow(a, na, b, nb, n=24):
    """Points on the arc from a to b that touches the surfaces with these normals there"""
    d = b - a
    ta, tb = d - np.dot(d, na) * na, d - np.dot(d, nb) * nb
    la, lb, l = np.linalg.norm(ta), np.linalg.norm(tb), np.linalg.norm(d)
    if min(la, lb) < 1e-3 * l or l < 1e-9:
        return None
    ta, tb = ta / la, tb / lb
    turn = math.acos(max(-1.0, min(1.0, np.dot(ta, tb))))
    h = l / 3 if turn < 1e-6 else 4 / 3 * math.tan(turn / 4) * l / (2 * math.sin(turn / 2))
    t = np.linspace(0, 1, n + 1)[:, None]
    return (1 - t) ** 3 * a + 3 * t * (1 - t) ** 2 * (a + h * ta) + 3 * t * t * (1 - t) * (b - h * tb) + t ** 3 * b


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


def _touching(p, near, far, a, b, r):
    """The radius of the ball that touches one surface at p and the other somewhere; a, b: on which side of them it lies"""
    n = near.foot(p)[1]

    def miss(r):
        c = p + a * r * n
        q, m = far.foot(c)
        return b * np.dot(c - q, m) - r
    r0, r1 = r, 1.01 * r
    m0, m1 = miss(r0), miss(r1)
    for _ in range(30):
        if abs(m1) < 1e-7:
            return r1
        if m1 == m0:
            return None
        r0, r1, m0 = r1, r1 - m1 * (r1 - r0) / (m1 - m0), m1
        if not 0.1 * r < r1 < 10 * r:
            return None
        m1 = miss(r1)
    return r1 if abs(m1) < 1e-4 else None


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
    n = max(12, min(48, 3 * len(kept)), min(144, len(kept)))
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
    def __init__(self, shape, geometry, report, fine=False):
        self.model, self.edges, self.shape = Model(geometry), Edges(shape), shape
        self.lost, self.fine = omitted(report), fine  # fine: the chains of points in the STEP file are close enough to stay where both faces came
        self.pairs = None
        self.guessed, self.fills, self.led, self.busy = set(), {}, set(), set()  # faces whose surface the file did not give; what was put there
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

    def _guesses(self, e):
        """→ (points along an edge without a curve, how far they may be off), the likeliest way first"""
        around = [f for f in self.uses.get(e["id"], [])]
        sure = [(f, self._four(f)) for f in around if self._four(f)]
        ways = [lambda q=q: self._touched(e, q) for f, q in sure if self.surface(f) is None and e["id"] in (q[0]["id"], q[2]["id"])]
        ways += [lambda f=f: self._round(e, f) for f in around]
        ways += [lambda q=q: self._beside(e, q) for _, q in sure if e["id"] in (q[0]["id"], q[2]["id"])]
        ways += [lambda q=q: self._arc(e, q) for f, q in sure if self.surface(f) is None]
        ways += [lambda q=q: self._beside(e, q[1:] + q[:1]) for _, q in sure if e["id"] in (q[1]["id"], q[3]["id"])]
        balls = sum(1 for f, q in sure if self.surface(f) is None and e["id"] in (q[0]["id"], q[2]["id"]))
        for i, w in enumerate(ways):
            p = w()
            if p is not None:
                yield p, NEAR if i < balls else 1e-3  # a ball that fits both ends is no chance

    def _led(self, e, sides):
        """An edge without a curve, laid into the surfaces beside it that are known"""
        if e["id"] in self.busy:
            return None
        best = None
        both = [Side(s) for s in sides]
        self.busy.add(e["id"])
        ways = list(self._guesses(e))
        if len(sides) > 1:
            ways.append((np.array(self._ends(e)), 1e-3))
        for p, enough in ways:
            try:
                x = laid(list(p), both) if sides else cq.Edge(BRepBuilderAPI_MakeEdge(_through(p)).Edge())
            except Exception:  # no length between its ends
                continue
            off = max((_off(s, x) for s in sides), default=0)
            if best is None or off < best[0]:
                best = off, x
            if off < enough:
                break
        self.busy.discard(e["id"])
        self.led.add(e["id"])
        return best and best[1]

    def _beyond(self, e, fid):
        """The surface on the other side of an edge"""
        return next((s for f in self.uses.get(e["id"], []) if f != fid and (s := self.surface(f))), None)

    def _ball(self, four, path, other):
        """A strip as the way of a ball between the surfaces beside it, from the edge where it touches one of them
        → rows of (point, normal, point, normal), or None where one ball does not fit both ends"""
        fid = next(f for f in self.uses[path["id"]] if f in self.uses[four[1]["id"]] and f in self.uses[four[3]["id"]])
        S, R = self._beyond(path, fid), self._beyond(other, fid)
        if S is None or R is None:
            return None
        S, R = Side(S), Side(R)
        r = []
        for p in self._ends(path):
            q = next((q for x in (four[1], four[3]) for q in self._across_section(x, p)), None)
            if q is None:
                return None
            d, n, m = q - p, S.foot(p)[1], R.foot(q)[1]
            if min(abs(np.dot(n, d)), abs(np.dot(m, d))) < 1e-9:
                return None
            r.append((np.dot(d, d) / (2 * np.dot(n, d)), -np.dot(d, d) / (2 * np.dot(m, d))))
        # the section may be cut slantwise there, so this is only a start: the ball that touches one surface at the corner touches the other
        side = np.sign(r[0])
        exact = []
        for p in self._ends(path):
            q = next(q for x in (four[1], four[3]) for q in self._across_section(x, p))
            exact.append(_touching(p, S, R, *side, abs(r[0][0])))
            exact.append(_touching(q, R, S, *side[::-1], abs(r[0][0])))
        if None in exact or max(exact) - min(exact) > 0.01 * max(exact) or not 0.5 < max(exact) / abs(r[0][0]) < 2:
            return None
        r = side * np.mean(exact)
        path_known, other_known = [bool(e.get("carrier") and self.model.edge(e)) for e in (path, other)]
        if not path_known:
            return self._rolling(four if path is four[0] else four[2:] + four[:2], S, R, r) if not other_known else None
        P = self._points(path, self._ends(path)[0], 96) if path["id"] not in self.busy else None
        if P is None:
            return None
        rows = []
        for p in P:
            n = S.foot(p)[1]
            q, m = R.foot(p + r[0] * n)
            if abs(np.linalg.norm(q - p - r[0] * n) - abs(r[0])) > 0.01 * abs(r[0]) + 1e-4:
                return None
            rows.append((p, n, q, m))
        return rows

    def _rolling(self, four, S, R, r):
        """The way of a ball that touches two surfaces, when neither edge of its strip is known"""
        path, other = four[0], four[2]
        ends = []
        for p in self._ends(path):
            q = next(q for x in (four[1], four[3]) for q in self._across_section(x, p))
            ends.append((p, S.foot(p)[1], q, R.foot(q)[1]))
        best = None
        for e, side, size, i in ((path, S, r[0], 0), (other, R, r[1], 2)):
            for f in self.uses[e["id"]]:
                P = self._round(e, f)
                if P is None:
                    continue
                if np.linalg.norm(P[0] - ends[0][i]) > np.linalg.norm(P[0] - ends[1][i]):
                    P = P[::-1]
                line = list(_spread(_through(P), 96))
                C = np.array([p + size * side.foot(p)[1] for p, _ in line])
                u = np.linspace(0, 1, len(C))[:, None]
                C += (1 - u) * (ends[0][0] + r[0] * ends[0][1] - C[0]) + u * (ends[1][0] + r[0] * ends[1][1] - C[-1])
                rows, far = [ends[0]], 0
                for start, (_, t) in list(zip(C, line))[1:-1]:
                    c = start
                    for _ in range(20):
                        at = [(*s.foot(c), k) for s, k in ((S, r[0]), (R, r[1]))]
                        miss = np.array([k - np.dot(c - q, n) for q, n, k in at] + [0.0])
                        c = c + np.linalg.lstsq(np.array([n for _, n, _ in at] + [t]), miss, rcond=1e-2)[0]
                        if np.abs(miss).max() < 1e-5:
                            break
                    else:
                        break
                    far = max(far, np.linalg.norm(c - start))
                    rows.append((*S.foot(c), *R.foot(c)))
                if len(rows) == len(C) - 1 and (best is None or far < best[0]):
                    best = far, rows + [ends[1]]
        return best and best[1]

    def _across_section(self, x, p):
        """The end of a section edge that lies across from p"""
        a, b = self._ends(x)
        return [b] if np.linalg.norm(a - p) < NEAR else [a] if np.linalg.norm(b - p) < NEAR else []

    def _touched(self, e, four):
        """Where the ball of a fillet touches the second surface, once it is known where it touches the first"""
        mine, path = (four[0], four[2]) if e["id"] == four[0]["id"] else (four[2], four[0])
        if not (path.get("carrier") and self.model.edge(path)):
            rows = self._ball(four, mine, path)
            return None if rows is None else np.array([p for p, *_ in rows])
        rows = self._ball(four, path, e)
        if rows is None:
            return None
        Q = np.array([q for _, _, q, _ in rows])
        ends = self._ends(e)
        a, b = ends if np.linalg.norm(Q[0] - ends[0]) < np.linalg.norm(Q[0] - ends[1]) else ends[::-1]
        T = _along(Q)
        k = [i for i in range(len(Q)) if (i > len(Q) // 4 or np.dot(Q[i] - a, T[0]) > 0) and (i < 3 * len(Q) // 4 or np.dot(b - Q[i], T[-1]) > 0)]
        return np.array([a, *Q[k], b])

    def _round(self, e, fid):
        """Round a cylinder"""
        g = self.model.by["surfaces"][self.model.by["faces"][fid]["surface"]]["geometry"].get("value") or {}
        if g.get("kind") != "cylinder":
            return None
        a, b = self._ends(e)
        o, z, r = _v(g["origin"]), _v(g["axis"]), g["radius"]
        z = z / np.linalg.norm(z)
        h = [np.dot(p - o, z) for p in (a, b)]
        x, y = [(p - o - k * z) / r for p, k in zip((a, b), h)]
        turn = math.atan2(np.dot(np.cross(x, y), z), np.dot(x, y))
        side = np.cross(z, x)
        t = np.linspace(0, 1, 25)[:, None]
        ways = [o + (h[0] + (h[1] - h[0]) * t) * z + r * (np.cos(u * t) * x + np.sin(u * t) * side) for u in (turn, turn - math.copysign(2 * math.pi, turn))]
        if abs(turn) > 0.9 * math.pi:  # both ways round are about as long: the edge across says which
            mid = self._across(e, around=[fid])
            if mid is not None:
                ways.sort(key=lambda p: np.linalg.norm(p[12] - mid))
        return ways[0]

    def _across(self, e, around):
        """The middle of the known edge opposite to this one in a face with four"""
        for f in around:
            es = self.around(f)
            if len(es) == 4:
                x = es[([k["id"] for k in es].index(e["id"]) + 2) % 4]
                x = self.model.edge(x) if x.get("carrier") else None
                if x:
                    return _arr(x.positionAt(0.5).toPnt())
        return None

    def _beside(self, e, four):
        """Along the opposite edge of a strip"""
        path = four[2] if e["id"] == four[0]["id"] else four[0]
        if path["id"] in self.busy or self.edge(path)[0] is None:
            return None
        a, b = self._ends(e)
        p0, p1 = self._ends(path)
        near = next((q for s in (four[1], four[3]) for q in [self._ends(s)] if any(np.linalg.norm(p0 - k) < NEAR for k in q)), None)
        if near is None:
            return None
        q0 = near[1] if np.linalg.norm(near[0] - p0) < NEAR else near[0]
        q0, q1 = (a, b) if np.linalg.norm(a - q0) < np.linalg.norm(b - q0) else (b, a)
        P = self._points(path, p0)
        T = _along(P)
        up = np.linalg.svd(P - P.mean(axis=0))[2][2]  # the path lies in a plane
        across = np.cross(up, T)
        c0, c1 = [np.array([np.dot(q - P[i], v) for v in (across[i], up, T[i])]) for q, i in ((q0, 0), (q1, -1))]
        t = np.linspace(0, 1, len(P))[:, None]
        c = c0 + (c1 - c0) * t
        return P + c[:, :1] * across + c[:, 1:2] * up + c[:, 2:] * T

    def _arc(self, e, four):
        """The section of a fillet: it leaves both surfaces beside the strip without a bend"""
        i = [x["id"] for x in four].index(e["id"])
        ends = []
        for x in (four[i - 1], four[(i + 1) % 4]):
            s = next((s for f in self.uses.get(x["id"], []) if (s := self.surface(f))), None)
            p = min(self._ends(e), key=lambda p: min(np.linalg.norm(p - q) for q in self._ends(x)))
            if s is None:
                return None
            ends.append((p, Side(s).foot(p)[1]))
        return _bow(*ends[0], *ends[1])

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
        rolled = self._ball(four, four[0], four[2]) or [(q, m, p, n) for p, n, q, m in self._ball(four, four[2], four[0]) or []]
        rows = [_bow(*r) for r in rolled]
        if rows and all(r is not None for r in rows):
            if np.linalg.norm(rows[0][0] - A[0]) > np.linalg.norm(rows[-1][0] - A[0]):
                rows = rows[::-1]
            u = np.linspace(0, 1, len(rows))
            fit = [S - row for S, row in ((S0, rows[0]), (S1, rows[-1]))]  # the ends run into the edges there
            rows = [row + max(0, 1 - 8 * t) * fit[0] + max(0, 1 - 8 * (1 - t)) * fit[1] for row, t in zip(rows, u)]
            G = TColgp_Array2OfPnt(1, len(rows), 1, len(rows[0]))
            for i, row in enumerate(rows, 1):
                for j, p in enumerate(row, 1):
                    G.SetValue(i, j, _pnt(p))
            f = GeomAPI_PointsToBSplineSurface(G, 3, 8, GeomAbs_C2, 1e-3)
            if f.IsDone():
                return f.Surface()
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
        found = [x for x in found if x.Length() > 1e-6]
        if found:  # a long edge can be cut elsewhere in the STEP file; then it is not this one
            ends = [self.model.at(e["ends"][k]) for k in ("start", "end")]
            found = [x for x in found if max(min(np.linalg.norm(_arr(x.positionAt(t).toPnt()) - q) for q in ends) for t in (0, 1)) < LOOSE]
        if found and not (e.get("carrier") and self.model.edge(e)):  # not one that is known to be another edge between the same corners
            found = [x for x in found if not any(np.linalg.norm(_arr(x.positionAt(0.5).toPnt()) - _arr(o.positionAt(0.5).toPnt())) < NEAR for o in self._rivals(e))]
        if len(found) > 1:
            own = self.model.edge(e) if e.get("carrier") else None
            mid = _arr(own.positionAt(0.5).toPnt()) if own else None
            found.sort(key=lambda x: np.linalg.norm(_arr(x.positionAt(0.5).toPnt()) - mid) if own else sum(_off(s, x) for s in sides))
        x = found[0] if found else self.model.edge(e) or self.drawn(e) if e.get("carrier") else None
        if x is None and e.get("ends"):
            x = self._led(e, sides)
        points = _coarse(x) if x and e["id"] not in self.led and not (self.fine and found and not any(f in self.lost for f in self.uses.get(e["id"], []))) else None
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
        got = (x, bool(points) or e["id"] in self.led)
        if x or not self.busy:  # what could not be found while another edge was looked for may be found after that
            self.made[e["id"]] = got
        return got

    def _rivals(self, e):
        """The known curves of the other edges between the same two corners"""
        ends = {e["ends"]["start"], e["ends"]["end"]}
        if self.pairs is None:
            self.pairs = {}
            for x in self.model.g["edges"]:
                if x.get("ends"):
                    self.pairs.setdefault(frozenset((x["ends"]["start"], x["ends"]["end"])), []).append(x)
        return [c for x in self.pairs[frozenset(ends)] if x["id"] != e["id"] and x.get("carrier") and (c := self.model.edge(x))]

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
        fallback = None
        for some in ways:
            fix = self._trimmed(s, turned(some))
            if fix and cq.Shape.cast(fix.Result()).Area() > 1e-9:
                if fix.Result().ShapeType() == TopAbs_FACE and cq.Shape.cast(fix.Result()).isValid():
                    break
                fallback = fallback or fix
                continue
            band = self._band(s, turned(some)) if s.IsUPeriodic() or s.IsVPeriodic() else None
            if band:
                return band, None
        else:
            fix = fallback
        if fix is None:
            return None, "area"
        out = cq.Shape.cast(fix.Result())
        if not out.isValid() and len(wires) > 1:
            loose = [set(e["id"] for c in by["loops"][l]["boundary"].get("coedges", []) for e in [by["edges"][by["coedges"][c]["edge"]]]) <= self.led for l in self.model.loops(fid)]
            sure = [w for w, x in zip(wires, loose) if not x]  # a hole of which only the corners are known may fold up
            out = self._holed(s, wires) or (self._holed(s, sure) if 0 < len(sure) < len(wires) else None) or out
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
    def _holed(s, wires):
        """A face with holes, for when OpenCASCADE does not find out by itself which way the loops run"""
        b, alone = BRep_Builder(), []
        for w in wires:
            f = TopoDS_Face()
            b.MakeFace(f, s, 1e-4)
            b.Add(f, w)
            fix = ShapeFix_Wire(w, f, 1e-4)
            fix.FixReorder()
            fix.FixEdgeCurves()
            fix.FixShifted()
            f = TopoDS_Face()
            b.MakeFace(f, s, 1e-4)
            b.Add(f, fix.Wire())
            alone.append((cq.Shape.cast(f).Area(), fix.Wire()))
        alone.sort(key=lambda x: -abs(x[0]))
        f = TopoDS_Face()
        b.MakeFace(f, s, 1e-4)
        for i, (area, w) in enumerate(alone):
            b.Add(f, w if (area > 0) == (i == 0) else TopoDS.Wire_s(w.Reversed()))
        f = cq.Shape.cast(f)
        return f if f.isValid() and f.Area() > 0 else None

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
        fix.FixPeriodicDegeneratedMode = 0  # crashes the whole program on a cone whose edges do not fit
        fix.Perform()
        fix.FixOrientation()
        return None if fix.Result().IsNull() else fix

    def _sound(self, fid):
        """The face where it can be made without a fault"""
        try:
            f = self.face(fid)[0]
        except Exception:  # OpenCASCADE raises many kinds of its own
            return None
        return f if f and f.isValid() else None

    def turn_arcs(self):
        """Some arcs come as the other part of their circle: where that spoils a face, take the part that suits both faces"""
        lost = set(self.lost)
        for f in self.model.g["faces"]:
            i = f["id"]
            old = self.written.get(i)
            arcs = [e for e in self.around(i) if (x := self.edge(e)[0]) and e["id"] not in self.led and x.geomType() != "LINE" and not x.IsClosed()]
            if not arcs or i not in lost and old is not None and old.isValid() or self._sound(i):
                continue
            for e in arcs:
                kept = dict(self.made), dict(self.fills), set(self.guessed), set(self.led)
                other = _rest(self.edge(e)[0])
                if other is None:
                    continue
                self.made[e["id"]] = (other, True)
                for q in self.uses[e["id"]]:
                    self.fills.pop(q, None)
                if all(self._sound(q) for q in self.uses[e["id"]]):
                    break
                self.made, self.fills, self.guessed, self.led = kept

    def run(self):
        """→ (shape, { why: how many faces are missing })"""
        # written, but shrunk to nothing: a face all the way round whose seam the STEP file does not know
        self.lost = set(self.lost) | {i for i, f in self.written.items() if abs(f.Area()) < 1e-6 and sum(e.Length() for e in f.Edges()) > 1e-2}
        lost, missing, out, taken = set(self.lost), {}, {}, set()
        strange = [f for f in self.shape.Faces() if not any(f.isSame(w) for w in self.written.values())] if len(self.written) < len(self.shape.Faces()) else []
        unmatched = [f["id"] for f in self.model.g["faces"] if f["id"] not in lost and f["id"] not in self.written]
        if strange and len(strange) == len(unmatched):  # written with edges so wrong that they cannot be told: make them again too
            lost.update(unmatched)
        self.turn_arcs()
        whose = {f["id"]: f.get("shell") for f in self.model.g["faces"]}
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
        for i, f in self.written.items():
            if id(f) not in taken:
                out.setdefault(whose[i], []).append(f)
        if strange and not (len(strange) == len(unmatched) and all(self.face(i)[0] for i in unmatched)):
            out.setdefault(next(iter(out), None), []).extend(strange)
        rooms, done = {}, []
        for s in self.model.g.get("shells") or []:
            rooms.setdefault(s.get("region"), []).append(s["id"])
        for k in [k for k in rooms.values() if len(k) > 1 and all(i in out for i in k)]:
            whole = hollow([sewn(out[i]) for i in k])
            if whole:
                done.append(whole)
                out = {i: fs for i, fs in out.items() if i not in k}
        done += [sewn(fs) for fs in out.values()]
        return done[0] if len(done) == 1 else cq.Compound.makeCompound(done), missing


def mend(shape, geometry, report, fine=False):
    """→ (shape, { why: how many faces are missing }, how many surfaces were worked out from the ones around them)"""
    m = Mender(shape, geometry, report, fine)
    return *m.run(), len(m.guessed)


def sewn(faces):
    """One shape of loose faces; closed shells become solids"""
    sew = BRepBuilderAPI_Sewing(NEAR)
    for f in faces:
        sew.Add(f.wrapped)
    sew.Perform()
    whole = cq.Shape.cast(sew.SewedShape())
    if not whole.isValid():  # where edges meet at a flat angle, they can cross just beside the corner
        ShapeFix_ShapeTolerance().LimitTolerance(whole.wrapped, 1e-4, 0, TopAbs_VERTEX)
    out = []
    for s in whole.Shells():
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


def hollow(shells):
    """The body between shells of which one holds the others; None where they do not stand so"""
    if not all(len(x.Solids()) == 1 and len(x.Solids()[0].Shells()) == 1 and x.isValid() and len(x.Faces()) == len(x.Solids()[0].Faces()) for x in shells):
        return None
    shells = sorted((x.Solids()[0] for x in shells), key=lambda x: -x.BoundingBox().DiagonalLength)
    if not all(shells[0].isInside(x.Vertices()[0].Center(), 1e-6) for x in shells[1:]):
        return None
    m = BRepBuilderAPI_MakeSolid()
    for i, x in enumerate(shells):
        solid = BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(x.Shells()[0].wrapped)).Solid()
        BRepLib.OrientClosedSolid_s(solid)
        shell = cq.Shape.cast(solid).Shells()[0].wrapped
        m.Add(TopoDS.Shell_s(shell.Reversed() if i else shell))
    out = cq.Shape.cast(m.Solid())
    return out if out.isValid() else None


def pieces(shape):
    """The bodies of a shape"""
    return shape.Solids() + [f for f in shape.Shells() if not any(f.isSame(x) for s in shape.Solids() for x in s.Shells())] or [shape]
