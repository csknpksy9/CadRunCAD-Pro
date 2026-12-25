"""The part and the stock seen along the tool axis, flat regions for the tool centre, and lines turned back into arcs."""
import math

import numpy as np
import shapely
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.BRepTools import BRepTools
from OCP.GCPnts import GCPnts_QuasiUniformDeflection
from OCP.TopAbs import TopAbs_REVERSED
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from shapely.geometry import LineString, MultiLineString, MultiPolygon, Point, Polygon

FINE = 0.004  # how far a chord may lie from the true curve, mm
EPS = 2e-3  # faces this close to a height count as lying at it
EMPTY = Polygon()


# ---------- shapely helpers ----------

def polys(g):
    if g is None or g.is_empty:
        return []
    if isinstance(g, Polygon):
        return [g]
    return [q for p in getattr(g, "geoms", []) for q in polys(p)]


def lines(g):
    if g is None or g.is_empty:
        return []
    if g.geom_type in ("LineString", "LinearRing"):
        return [LineString(g.coords)]
    return [q for p in getattr(g, "geoms", []) for q in lines(p)]


def union(L):
    L = [g for g in L if g is not None and not g.is_empty]
    return shapely.union_all(L) if L else EMPTY


def grow(g, d):
    """Offset outwards (inwards when negative), round at the corners that open up."""
    if g.is_empty:
        return g
    if abs(d) < 1e-9:
        return g
    r = abs(d)
    seg = min(90, max(8, math.ceil(math.pi / 4 / math.acos(max(0.0, 1 - FINE / 4 / r))))) if r > FINE else 8
    return g.buffer(d, quad_segs=seg)


def merged(g):
    """Lines joined where they meet end to end."""
    L = lines(g)
    if len(L) < 2:
        return L
    return lines(shapely.line_merge(MultiLineString(L), directed=True))


def ring_left(poly):
    """The outlines of a region, each run so that the region is on its left."""
    p = shapely.geometry.polygon.orient(poly, 1.0)
    return [LineString(p.exterior.coords), *(LineString(r.coords) for r in p.interiors)]


# ---------- part ----------

class Mesh:
    """Triangles of bodies in the coordinates of the setup, each with the face it belongs to."""

    def __init__(self, bodies, T, fine=FINE, loose=()):
        self.T, P, own, self.faces = T, [], [], []  # faces: [(body id, face of the model, names)]
        for bid, b in bodies.items():
            cp = BRepBuilderAPI_Copy(b.shape)
            BRepTools.Clean_s(cp.Shape())
            BRepMesh_IncrementalMesh(cp.Shape(), fine, False, 0.25, True)
            for f, names in b.faces():
                k = len(self.faces)
                self.faces.append((bid, f, names))
                g = TopoDS.Face_s(cp.ModifiedShape(f))
                loc = TopLoc_Location()
                tri = BRep_Tool.Triangulation_s(g, loc)
                if tri is None:
                    continue
                t = loc.Transformation()
                V = np.array([(p.X(), p.Y(), p.Z()) for p in (tri.Node(i).Transformed(t) for i in range(1, tri.NbNodes() + 1))])
                I = np.array([tri.Triangle(i).Get() for i in range(1, tri.NbTriangles() + 1)]) - 1
                if f.Orientation() == TopAbs_REVERSED:  # the copy does not keep which side is the outside
                    I = I[:, ::-1]
                P.append(V[I])
                own += [k] * len(I)
        self.tris = self.put(np.concatenate(P)) if P else np.zeros((0, 3, 3))
        self.own = np.array(own, int)
        for bid in loose:  # not a solid: its faces do not say by themselves which side is the outside
            m = np.isin(self.own, [k for k, f in enumerate(self.faces) if f[0] == bid])
            self.tris[m] = outwards(self.tris[m])
        n = np.cross(self.tris[:, 1] - self.tris[:, 0], self.tris[:, 2] - self.tris[:, 0])
        L = np.linalg.norm(n, axis=1)
        self.n = n / np.where(L > 0, L, 1)[:, None]
        self.tris, self.own, self.n = self.tris[L > 1e-14], self.own[L > 1e-14], self.n[L > 1e-14]
        self.lo, self.hi = (self.tris.reshape(-1, 3).min(0), self.tris.reshape(-1, 3).max(0)) if len(self.tris) else (np.zeros(3), np.zeros(3))
        self._shadow, self._slabs, self._ends = {}, {}, None

    def put(self, P):
        """Points of the model in the coordinates of the setup."""
        return P @ self.T[:, :3].T + self.T[:, 3]

    def shadow(self, z):
        """Everything of the part above z, looked at from above."""
        z = round(float(z), 4)
        if z not in self._shadow:
            above = min((q for q in self._shadow if q > z), default=None)  # what lies higher is known already
            hi = np.inf if above is None else above
            up = self.n[:, 2] > 1e-7
            t = self.tris[up]
            top, low = t[:, :, 2].max(1), t[:, :, 2].min(1)
            t = t[(top > z) & (low < hi)]
            whole = t[:, :, 2].min(1) >= z
            L = [shapely.union_all(shapely.polygons(t[whole][:, :, :2]))] if whole.any() else []
            L += [Polygon(c) for c in (clip(q, z) for q in t[~whole]) if len(c) > 2]
            g = union(L)
            if above is not None:
                g = union([g, self._shadow[above]])
            self._shadow[z] = g.buffer(1e-4, join_style="mitre").buffer(-1e-4, join_style="mitre")
        return self._shadow[z]

    def slab(self, z0, z1):
        """What of the part lies between two heights, looked at from above: its cut at z0 and all surfaces in between."""
        k = (round(float(z0), 4), round(float(z1), 4))
        if k not in self._slabs:
            m = (self.tris[:, :, 2].max(1) > z0) & (self.tris[:, :, 2].min(1) < z1)
            t, n, S = self.tris[m], self.n[m], []
            low = t[:, :, 2].min(1) < z0
            for q, u in zip(t[low], n[low]):  # where the surface passes z0, run with the material on the left
                P = []
                for a, b in ((q[i], q[(i + 1) % 3]) for i in range(3)):
                    if (a[2] >= z0) != (b[2] >= z0):
                        a, b = (a, b) if tuple(a) < tuple(b) else (b, a)
                        P.append(a[:2] + (b[:2] - a[:2]) * (z0 - a[2]) / (b[2] - a[2]))
                if len(P) == 2 and math.dist(*P) > 1e-9:
                    d = P[1] - P[0]
                    S.append(LineString(np.round(P if d[0] * u[1] - d[1] * u[0] < 0 else P[::-1], 6)))
            rings = [q for q in (merged(union(S)) if len(S) < 2 else lines(shapely.line_merge(MultiLineString(S), directed=True))) if len(q.coords) > 3 and math.dist(q.coords[0], q.coords[-1]) < 1e-3]
            g = EMPTY
            for q in sorted((shapely.Polygon(q.coords) for q in rings), key=lambda p: -p.area):
                g = union([g, q.buffer(0)]) if shapely.is_ccw(q.exterior) else g.difference(q.buffer(0))
            L = [g]
            wide = np.abs((t[:, 1, 0] - t[:, 0, 0]) * (t[:, 2, 1] - t[:, 0, 1]) - (t[:, 2, 0] - t[:, 0, 0]) * (t[:, 1, 1] - t[:, 0, 1])) > 1e-9
            for q in t[wide]:
                c = between(q, z0, z1)
                if len(c) > 2:
                    L.append(Polygon(c).buffer(0))
            self._slabs[k] = union(L).buffer(1e-4, join_style="mitre").buffer(-1e-4, join_style="mitre")
        return self._slabs[k]

    def region(self, faces, up=False):
        """Faces (their numbers) looked at from above."""
        m = np.isin(self.own, list(faces)) & (self.n[:, 2] > 1e-6 if up else np.abs(self.n[:, 2]) > 1e-6)
        return shapely.union_all(shapely.polygons(self.tris[m][:, :, :2])).buffer(1e-4, join_style="mitre").buffer(-1e-4, join_style="mitre") if m.any() else EMPTY

    def slopes(self, a0, a1):
        """Where the surface seen from above is between a0 and a1 degrees steep."""
        a = np.degrees(np.arccos(np.clip(self.n[:, 2], -1, 1)))
        m = (a >= a0 - 0.01) & (a <= a1 + 0.01) & (self.n[:, 2] > 1e-6)
        return shapely.union_all(shapely.polygons(self.tris[m][:, :, :2])) if m.any() else EMPTY

    def number(self, face):
        return next((k for k, (_, f, _) in enumerate(self.faces) if f.IsSame(face)), None)

    def span(self, k):
        q = self.tris[self.own == k].reshape(-1, 3)
        return (q.min(0), q.max(0)) if len(q) else (np.zeros(3), np.zeros(3))

    def ends(self):
        """The heights at which faces start and end, at most the 60 of the largest number of faces."""
        if self._ends is None:
            z = np.round([q[2] for k in range(len(self.faces)) for q in self.span(k)], 4)
            v, n = np.unique(z, return_counts=True)
            self._ends = [float(q) for q in v[np.argsort(-n)[:60]]]
        return self._ends

    def flats(self):
        """Flat faces that look up: [(number, height)]"""
        out = []
        for k in np.unique(self.own):
            m = self.own == k
            if (self.n[m][:, 2] > 1 - 1e-9).all():
                out.append((int(k), float(self.tris[m][0, 0, 2])))
        return out


def outwards(tris):
    """Triangles of a surface turned so that neighbours agree and the volume they enclose is positive. An open surface looks up."""
    if not len(tris):
        return tris
    V, idx = np.unique(np.round(tris.reshape(-1, 3), 3), axis=0, return_inverse=True)
    I, by, out = idx.reshape(-1, 3), {}, tris.copy()
    for k, t in enumerate(I.tolist()):
        for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
            by.setdefault((a, b) if a < b else (b, a), []).append((k, a < b))
    flip, seen = np.zeros(len(I), bool), np.zeros(len(I), bool)
    for s in range(len(I)):
        if seen[s]:
            continue
        seen[s], todo, part, whole = True, [s], [s], True
        while todo:
            k = todo.pop()
            t = I[k].tolist()
            for a, b in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0])):
                E = by[(a, b) if a < b else (b, a)]
                whole = whole and len(E) == 2
                mine = (a < b) != flip[k]
                for q, way in E if len(E) == 2 else ():
                    if not seen[q]:
                        seen[q], flip[q] = True, way == mine
                        todo.append(q)
                        part.append(q)
        part = np.array(part)
        P = tris[part]
        v = np.einsum("ij,ij->i", P[:, 0], np.cross(P[:, 1], P[:, 2])) if whole else np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])[:, 2]
        if (v * np.where(flip[part], -1, 1)).sum() < 0:
            flip[part] = ~flip[part]
    out[flip] = out[flip][:, ::-1]
    return out


def clip(t, z):
    """The part of a triangle above z, as seen from above. Shared edges are cut at the same point from both sides."""
    out = []
    for i in range(3):
        a, b = t[i], t[(i + 1) % 3]
        if a[2] >= z:
            out.append((a[0], a[1]))
        if (a[2] >= z) != (b[2] >= z):
            p, q = (a, b) if tuple(a) < tuple(b) else (b, a)
            k = (z - p[2]) / (q[2] - p[2])
            out.append((p[0] + k * (q[0] - p[0]), p[1] + k * (q[1] - p[1])))
    return out


def between(t, z0, z1):
    """The part of a triangle between two heights, seen from above."""
    P = [tuple(p) for p in t]
    for z, s in ((z0, 1), (z1, -1)):
        out = []
        for a, b in zip(P, P[1:] + P[:1]):
            if s * (a[2] - z) >= 0:
                out.append(a)
            if (s * (a[2] - z) >= 0) != (s * (b[2] - z) >= 0):
                k = (z - a[2]) / (b[2] - a[2])
                out.append(tuple(a[i] + k * (b[i] - a[i]) for i in range(3)))
        P = out
        if len(P) < 3:
            return []
    return [p[:2] for p in P]


def edge_points(edge, T, fine=FINE):
    """An edge of the model as points in the coordinates of the setup."""
    c = BRepAdaptor_Curve(edge)
    d = GCPnts_QuasiUniformDeflection(c, fine, c.FirstParameter(), c.LastParameter())
    P = np.array([(p.X(), p.Y(), p.Z()) for p in (d.Value(i) for i in range(1, d.NbPoints() + 1))])
    return P @ T[:, :3].T + T[:, 3]


# ---------- lines and arcs ----------

def circle3(a, b, c):
    ax, ay, bx, by = a[0] - c[0], a[1] - c[1], b[0] - c[0], b[1] - c[1]
    d = 2 * (ax * by - ay * bx)
    if abs(d) < 1e-12:
        return None
    p, q = ax * ax + ay * ay, bx * bx + by * by
    ux, uy = (by * p - ay * q) / d, (ax * q - bx * p) / d
    return ux + c[0], uy + c[1], math.hypot(ux, uy)


def _arc(P, i, j, tol, rmax):
    """The arc through points i..j, if they all lie on one: (centre x, y, radius, sweep)"""
    c = circle3(P[i], P[(i + j) // 2], P[j])
    if c is None or c[2] > rmax or c[2] < 2 * tol:
        return None
    Q = P[i:j + 1] - c[:2]
    r = np.hypot(Q[:, 0], Q[:, 1])
    M = (Q[1:] + Q[:-1]) / 2
    if np.abs(r - c[2]).max() > tol or c[2] - np.hypot(M[:, 0], M[:, 1]).min() > 2.5 * tol:
        return None
    a = np.arctan2(Q[:-1, 0] * Q[1:, 1] - Q[:-1, 1] * Q[1:, 0], (Q[:-1] * Q[1:]).sum(1))
    if not ((a > 0).all() or (a < 0).all()) or abs(a.sum()) > 2 * math.pi + 1e-3:
        return None
    return c[0], c[1], c[2], float(a.sum())


def centre(Q, cx, cy, tol):
    """The middle of an arc evened out over all its points, and on a whole hundredth where that does as well."""
    A = np.c_[2 * Q, np.ones(len(Q))]
    x, y, _ = np.linalg.lstsq(A, (Q * Q).sum(1), rcond=None)[0] if len(Q) > 4 else (cx, cy, 0)
    best, err = (cx, cy), None
    for c in ((round(x, 2), round(y, 2)), (x, y), (cx, cy)):
        r = np.hypot(Q[:, 0] - c[0], Q[:, 1] - c[1])
        e = r.max() - r.min()
        if err is None or e < err - tol / 2:
            best, err = c, e
    return best


def fit(P, tol=FINE, rmax=2000.0):
    """Points → [("l", end) | ("a", end, centre, turn)], turn: +1 to the left (G3), -1 to the right (G2). No arc is over 180°."""
    P = np.asarray(P, float)[:, :2]
    keep = np.r_[True, np.hypot(*np.diff(P, axis=0).T) > 1e-6]
    P = P[keep]
    out, i, n = [], 0, len(P)
    while i < n - 1:
        best = None
        if i + 3 < n and _arc(P, i, i + 3, tol, rmax):
            lo, step = i + 3, 4
            while lo + step < n and _arc(P, i, lo + step, tol, rmax):
                lo, step = lo + step, step * 2
            hi = min(n - 1, lo + step)
            while lo < hi:
                m = (lo + hi + 1) // 2
                if _arc(P, i, m, tol, rmax):
                    lo = m
                else:
                    hi = m - 1
            best = (lo, _arc(P, i, lo, tol, rmax))
        if best and abs(best[1][3]) > 0.03:
            j, (cx, cy, _, s) = best
            cx, cy = centre(P[i:j + 1], cx, cy, tol)
            turn = 1 if s > 0 else -1
            if abs(s) > math.pi - 1e-3:
                k = (i + j) // 2
                out.append(("a", tuple(P[k]), (cx, cy), turn))
            out.append(("a", tuple(P[j]), (cx, cy), turn))
            i = j
        else:
            out.append(("l", tuple(P[i + 1])))
            i += 1
    # straight pieces that go on in the same direction
    res, at = [], tuple(P[0]) if n else None
    for s in out:
        if s[0] == "l" and res and res[-1][1][0] == "l":
            a, b, c = res[-1][0], res[-1][1][1], s[1]
            L = math.dist(a, c)
            if L > 1e-9 and abs((b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0])) / L < tol / 4 and (b[0] - a[0]) * (c[0] - b[0]) + (b[1] - a[1]) * (c[1] - b[1]) > 0:
                res[-1] = (a, s)
                at = c
                continue
        res.append((at, s))
        at = s[1]
    return [s for _, s in res]


def turned(line, p):
    """A closed line started at its point nearest to p."""
    d = line.project(Point(p))
    return started(line, d)


def started(line, d):
    C, L = list(line.coords), line.length
    if d <= 1e-6 or d >= L - 1e-6:
        return line
    run, out = 0.0, None
    for i in range(1, len(C)):
        s = math.dist(C[i - 1], C[i])
        if run + s >= d:
            q = line.interpolate(d).coords[0]
            out = [q, *C[i:], *C[1:i], q]
            break
        run += s
    out = [p for i, p in enumerate(out) if not i or math.dist(p, out[i - 1]) > 1e-7]
    return LineString(out)


def longest_mid(line):
    """Where along a closed line to begin: the middle of its longest straight piece."""
    C = np.array(line.coords)
    s = np.hypot(*np.diff(C, axis=0).T)
    k = int(s.argmax())
    return float(s[:k].sum() + s[k] / 2)


__all__ = ["EMPTY", "EPS", "FINE", "LineString", "Mesh", "MultiPolygon", "Point", "Polygon", "edge_points", "fit", "grow", "lines", "longest_mid", "merged", "polys", "ring_left", "started", "turned", "union"]
