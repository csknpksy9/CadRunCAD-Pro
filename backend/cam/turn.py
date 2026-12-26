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
from .holes import refs, rounds
from .path import Path

FAR = 400.0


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


def features(job, g):
    names, S = refs(job), seats(job)
    out = [{"k": "front", "z": job.part_top, "h": job.top - job.part_top}] if job.top > job.part_top + 1e-3 else []
    out.append({"k": "outside", "d": round(2 * g.bounds[3], 3), "l": round(job.part_top - job.part_bottom, 3), "rounds": [names[q["k"]] for q in S if not q["hollow"] and names[q["k"]]]})
    for z0, z1, r, top in grooves(g):
        out.append({"k": "groove", "z0": round(z0, 4), "z1": round(z1, 4), "d": round(2 * r, 4), "h": round(top - r, 4), "w": round(z1 - z0, 4)})
    # a hole in the middle
    mid = LineString([(g.bounds[0] - 1, 0.01), (g.bounds[2] + 1, 0.01)]).difference(g)
    open_ = [q for q in lines(mid) if q.bounds[2] > job.part_top + 0.5 and q.bounds[0] < job.part_top - 0.05]
    if open_:
        z = open_[0].bounds[0]
        thru = z < job.part_bottom - 0.5
        z = max(z, job.part_bottom)
        r = min(lower(g, t) for t in np.linspace(z + 0.05, job.part_top - 0.05, 200))
        out.append({"k": "inside", "d": round(2 * r, 4), "big": round(2 * max(lower(g, t) for t in np.linspace(z + 0.05, job.part_top - 0.05, 200)), 4), "z": round(z, 4), "l": round(job.part_top - z, 4), "through": thru, **({} if any(q["hollow"] for q in S) or not rounds(job) else {"milled": True}), "rounds": [names[q["k"]] for q in S if q["hollow"] and names[q["k"]]]})
    return out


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


def sized(job, sizes):
    """The turned shape with every diameter that has a tolerance at its own size → (shape, whether all were found).
    sizes: [{refs, a}], a: how much larger the radius is to be. Shoulders stay where they are; what lies between two
    diameters (chamfers, roundings) goes along with both."""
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


class Turn:
    def __init__(self, job, op, tool):
        self.job, self.op, self.tool = job, op, tool
        self.s = -1 if op.get("inside") or op["k"] in ("bore", "borefin") else 1  # radius counted downwards when working inside
        g, found = sized(job, op.get("sizes"))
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
            self.path.note("Toleranslı bir çap modelde bulunamadı; orası anma ölçüsüne işlenir. Toleranslı planı yenileyin")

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
        if s > 0 and self.op["k"] in ("trough", "tfinish") and not self.op.get("into"):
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

    def zend(self):
        v = self.op.get("bot")
        return self.job.part_bottom if v in (None, "") else fnum(self.op, "bot")

    # ---------- the operations ----------
    def face(self):
        top, end = self.job.top, fnum(self.op, "bot", self.job.part_top) + self.allow
        ap, r1 = self.more("ap", 1, "Paso"), self.pilot - 1 if self.pilot else -self.rn - 0.2
        n = max(1, math.ceil((top - end) / ap - 1e-6))
        self.start()
        for i in range(n):
            z = top - (top - end) * (i + 1) / n
            self.rapid(r=self.R + 2)
            self.rapid(z=z)
            self.feed(z, r1)
            self.rapid(z=z + 1)
        self.leave()

    def rough(self):
        if self.op.get("dirn") == "x" and self.s > 0:
            return self.rough_in()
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
            if len(P) > 1 and up:
                way.cycle = {"k": "g71", "ap": self.more("ap", 2, "Paso"), "allow": allow, "f": self.f, "start": [round(self.R + 2, 4), round(self.job.top + 2, 4)], "moves": P}
        except ValueError:
            pass
        self.path, self.allow = way, allow

    def rough_in(self):
        """Towards the axis, layer by layer from the front: for short parts of a large diameter."""
        ap, bad = self.more("ap", 2, "Paso"), self.grown(self.insert(), self.allow)
        ze, zt = self.zend() + self.allow, self.job.part_top
        n, did = max(1, math.ceil((zt - ze) / ap - 1e-6)), 0
        self.start()
        self.rapid(r=self.R + 2)
        for i in range(n):
            z = zt - (zt - ze) * (i + 1) / n
            free = [q for q in lines(LineString([(z + self.rn, self.R + 2 + self.rn), (z + self.rn, 0)]).difference(bad)) if q.bounds[3] > self.R + self.rn]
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

    def rough_along(self):
        """Along the axis, layer by layer, each time as far as the finished shape lets the insert go."""
        ap = self.more("ap", 2, "Paso")
        bad = self.grown(self.insert(), self.allow)
        zf, ze = self.job.part_top + 1.0 + self.rn, self.zend()
        r0 = self.R if self.s > 0 else -self.pilot
        if self.s < 0 and self.pilot <= 0:
            raise ValueError("İçten tornalama için ön delik çapını girin")
        cut = self.stock().difference(grow(self.part, self.allow)).intersection(shapely.box(ze, -FAR * 10, self.job.part_top - 0.01, FAR * 10))
        if cut.is_empty:
            raise ValueError("Kaldırılacak malzeme kalmıyor")
        low = cut.bounds[1]
        n = max(1, math.ceil((r0 - low) / ap - 1e-6))
        self.start()
        self.rapid(z=self.job.top + 2)
        edge = max(lines(shapely.boundary(bad)), key=lambda q: q.length)
        prev, did, done = {}, 0, []
        for i in range(n):
            r = r0 - (r0 - low) * (i + 1) / n
            free = LineString([(ze + self.rn, r + self.rn), (zf + 1, r + self.rn)]).difference(bad)
            for k, q in enumerate(sorted(lines(free), key=lambda q: -q.bounds[2])):
                a, b = q.bounds[2], q.bounds[0]
                if a - b < 0.05 or not LineString([(a - self.rn, r), (b - self.rn, r)]).buffer(0.05).intersects(cut):
                    continue
                did += 1
                front = a > self.job.part_top + self.rn
                a0 = self.job.top + 1 + self.rn if front else a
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
                    self.rapid(z=self.job.top + 2)
                else:  # the way back leads over the shoulder
                    self.rapid(r=self.out)
        if not did:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        self.leave()

    def stock(self):
        z0, z1 = self.job.bottom, self.job.top
        return shapely.box(z0, 0, z1, self.R) if self.s > 0 else shapely.box(z0, -self.R, z1, -self.pilot)

    def finish(self):
        """Once along the finished shape, from the front to the chuck."""
        bad = self.grown(self.insert(), self.allow)
        edge = max(lines(shapely.boundary(bad)), key=lambda q: q.length)
        ze, zt = self.zend(), self.job.part_top
        C = np.array(edge.coords)
        if C[C[:, 0] > zt - 50][:, 1].size == 0:
            raise ValueError("Bu takım burada talaş kaldıramıyor")
        lim = shapely.box(ze + self.rn, (0.0 if self.s > 0 else -self.R - 5) + (self.rn if self.op.get("face") else 0), zt + self.rn + 1e-3, self.R + 5 if self.s > 0 else -self.pilot + self.rn + 0.3)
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
        self.rapid(z=max(lead[0], self.job.part_top + 0.5))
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

    def away(self):
        """Off the surface. Outside, the roughing insert has left a slope on the wall towards the chuck: out through it at feed."""
        at = self.path.at
        self.feed(at[2] + 0.3, self.off(at))
        if self.s > 0 and self.zend() > self.job.bottom + 0.05:
            self.feed(at[2] + 0.3, max(self.path.at[0], self.R + 0.5))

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
        bad = self.grown(shape, 0)
        rough = self.grown(shape, self.allow) if self.allow else bad
        g, s = self.part, self.s
        if s < 0 and self.pilot <= 0:
            raise ValueError("İç kanal için ön delik çapını girin")
        L = [z for q in polys(g) for z, r in q.exterior.coords]
        top = min(self.reach(g, z0 - 0.3), self.reach(g, z1 + 0.3))
        if top < -FAR + 1:
            raise ValueError("Kanalın iki yanında duvar yok; sınırlarını denetleyin")
        if self.reach(bad, (z0 + z1 - w) / 2) > top - 1e-3:
            raise ValueError(f"Z {z0:g} ile {z1:g} arasında, iki yanından derin bir kanal yok; sınırlarını denetleyin")
        # the groove with its walls and their roundings
        lo, hi = z0, z1 - w
        while lo > min(L) and self.reach(bad, lo - 0.02) < top - 1e-3 and z0 - lo < 20:
            lo -= 0.02
        while hi < max(L) - w and self.reach(bad, hi + 0.02) < top - 1e-3 and hi - z1 + w < 20:
            hi += 0.02
        n = max(1, math.ceil((hi - lo) / (0.8 * w)))
        Z = [lo + (hi - lo) * (i + 0.5) / n for i in range(n)] if n > 1 else [(lo + hi) / 2]
        self.start()
        self.rapid(r=self.out)
        peck = fnum(self.op, "q")
        over = max(top, (self.R if s > 0 else -self.pilot) if self.op.get("raw") else top) + 0.5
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
        if self.op.get("fin", 1):
            e = max(lines(shapely.boundary(bad)), key=lambda q: q.length)
            mid = Z[len(Z) // 2]
            for a, b in ((lo, mid), (hi, mid)):
                q = max(lines(shapely.line_merge(e.intersection(shapely.box(a - 0.02, -FAR * 9, b, top + 0.2) if a < b else shapely.box(b, -FAR * 9, a + 0.02, top + 0.2)))), key=lambda q: q.length, default=None)
                if q is None or q.length < 1e-3:
                    continue
                P = np.array(q.coords)
                if abs(P[0][0] - a) > abs(P[-1][0] - a):
                    P = P[::-1]
                self.rapid(z=P[0][0])
                self.rapid(r=over)
                self.feed(*P[0])
                self.follow(P)
                self.rapid(r=over)
        self.leave()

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
        self.path.note("Programlanan nokta takımın eksene yakın köşesidir. Simülasyon alın kanalını göstermez")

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
        z = fnum(self.op, "bot", self.job.part_bottom) - w
        if z < self.job.bottom - 1e-6:
            self.path.note(f"Ham parça arkada {self.job.part_bottom - self.job.bottom:g} mm uzun; {w:g} mm kesici ayna tarafına girebilir")
        self.start()
        self.rapid(z=z)
        r, end, q = self.R + 1, -0.2 if not self.pilot else self.pilot - 0.2, fnum(self.op, "q")
        self.rapid(r=r)
        while q > 0 and r - q > end:
            r -= q
            self.feed(z, r)
            self.rapid(r=r + 0.5)
        self.feed(z, end)
        self.leave()

    def thread(self):
        """In step with the spindle, each pass taking about the same amount off, fed in along one flank."""
        P, d = self.more("pitch", 1.5, "Hatve"), self.more("d", 2 * self.R, "Diş çapı")
        z0, z1 = fnum(self.op, "z1", self.job.part_top), fnum(self.op, "z0", self.job.part_bottom)
        if z0 <= z1:
            raise ValueError("Dişin başlangıcı ve bitişi ters veya aynı")
        h = fnum(self.op, "h") or (0.6134 if self.s > 0 else 0.5413) * P
        r0 = d / 2 * self.s if self.s > 0 else -(d / 2 - h)
        first, last = fnum(self.op, "ap", 0.25), fnum(self.op, "last", 0.05)
        n = max(2, math.ceil(((h - last) / max(first, 0.02)) ** 2)) if h > first else 1
        n, run = min(n, 60), max(3 * P, 3.0)
        D = [(h - last) * math.sqrt((i + 1) / n) for i in range(n)] + ([h] if last > 0 else []) if n > 1 else [h]
        D += [h] * int(fnum(self.op, "spring"))
        starts = max(1, int(fnum(self.op, "starts", 1)))
        if starts == 1:
            self.path.cycle = {"k": "g76", "h": h, "first": min(first, h), "last": last, "spring": int(fnum(self.op, "spring")), "ang": 55 if abs(fnum(self.tool, "ang", 60) - 55) < 1 else 60, "pitch": P, "x": 2 * abs(r0 - h), "z": z1, "start": [abs(r0 + 2 if self.s > 0 else r0 + min(2.0, max(0.3, -r0 - 1))), z0 + run]}
        safe = r0 + 2 if self.s > 0 else r0 + min(2.0, max(0.3, -r0 - 1))
        self.start()
        self.rapid(z=z0 + run + 1)
        self.rapid(r=safe)
        for k in range(starts):
            for a in D:
                z = z0 + run + k * P / starts - a * math.tan(math.radians(29.5)) * (0 if self.op.get("radial") else 1)
                self.rapid(z=z)
                self.rapid(r=r0 - a)
                self.path.moves.append(["thread", round((r0 - a) * self.s, 4), 0.0, round(z1, 4), P * (starts if starts > 1 else 1)])
                self.rapid(r=safe)
                self.rapid(z=z0 + run + 1)
        self.leave()

    def drill(self):
        k = self.op.get("cycle") or "peck"
        tip = fnum(self.tool, "d", 10) / 2 / math.tan(math.radians(fnum(self.tool, "ang", 118) / 2))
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
        self.path.rapid(z=self.job.clear)

    def fits(self):
        """What the sizes of the tool say against the work."""
        k, P = self.op["k"], [m for m in self.path.moves if m[0] not in (0, "comp")]
        if self.s < 0 and k != "thread" and 0 < 2 * self.pilot < fnum(self.tool, "d") + 0.5:
            self.path.note(f"Bara Ø{fnum(self.tool, 'd'):g}, ön delik Ø{2 * self.pilot:g}: bara deliğe girmiyor veya sıkışıyor")
        if self.s < 0 and fnum(self.tool, "out") > 0 and P and self.job.part_top - min(m[3] for m in P) > fnum(self.tool, "out"):
            self.path.note(f"Bara {fnum(self.tool, 'out'):g} mm çıkıyor, delik {self.job.part_top - min(m[3] for m in P):.4g} mm derin: tutucu alına değer")
        deep = {"groove": lambda: abs(fnum(self.op, "z0")) and max(m[1] * self.s for m in self.path.moves if m[0] != "comp") - min(m[1] * self.s for m in P) - 0.5, "partoff": lambda: self.R, "fgroove": lambda: fnum(self.op, "depth", 3)}.get(k)
        if deep and fnum(self.tool, "dep") > 0 and deep() > fnum(self.tool, "dep") + 2.01:
            self.path.note(f"Takımın kanal derinliği {fnum(self.tool, 'dep'):g} mm; bu iş daha derin. Daha uzun bıçaklı takım seçin")
        if k in ("trough", "bore") and fnum(self.tool, "le") > 0 and fnum(self.op, "ap", 2) > 0.7 * fnum(self.tool, "le"):
            self.path.note("Paso, uç kenarının üçte ikisinden büyük; uç kırılabilir")

    KINDS = {"tface": face, "trough": rough, "tfinish": finish, "bore": rough, "borefin": finish, "groove": groove, "fgroove": face_groove, "partoff": part_off, "thread": thread, "tdrill": drill}

    def run(self):
        if self.op["k"] in ("trough", "tfinish", "bore", "borefin") and not self.job.turned()["round"]:
            self.path.note("Parça tam dönel değil; en dıştaki ölçüleri tornalanıyor")
        self.KINDS[self.op["k"]](self)
        self.fits()
        if self.s > 0 and min((m[1] for m in self.path.moves if m[0] != "comp"), default=0) < -self.rn - self.wide() - 3:
            raise ValueError("Takım parçanın ekseninin öbür yanına geçiyor; ölçüleri denetleyin")  # never let such a path out
        return self.path
