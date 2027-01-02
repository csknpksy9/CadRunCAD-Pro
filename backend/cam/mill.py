"""Milling and drilling. Every path is for the tip of the tool on its axis, and is kept out of the part by construction:
the places where the tool would touch the part are taken away from where its centre may go."""
import math

import numpy as np
import shapely
from shapely import affinity

from kernel import find_edge, find_face

from . import probe
from .drop import Dropper, along
from .geom import EMPTY, EPS, LineString, Point, edge_points, grow, lines, longest_mid, merged, polys, ring_left, started, turned, union
from .passes import depths, listed
from .path import Path, arc_points, cut
from .windows import BAND, SIDE, banded, seen, trace

AIR = 1.0  # beside the raw stock the tool goes down this far away from it, mm


def num(p, k, d=0.0):
    v = p.get(k)
    try:
        v = float(d if v is None or v == "" else v)
    except (TypeError, ValueError):
        raise ValueError(f'"{p.get(k)}" bir sayı değil') from None
    if not math.isfinite(v):
        raise ValueError(f'"{p.get(k)}" bir sayı değil')
    return v


def more(p, k, d, what):
    v = num(p, k, d)
    if v <= 0:
        raise ValueError(f"{what} sıfırdan büyük olmalı")
    return v


class Mill:
    """One operation on one setup."""

    def __init__(self, job, op, tool):
        self.job, self.mesh, self.op, self.tool = job, job.mesh, op, tool
        self.r = more(tool, "d", 10, "Takım çapı") / 2
        self.rc = {"ball": self.r, "bull": min(self.r, num(tool, "rc"))}.get(tool.get("k"), 0.0)
        self.f, self.fz = more(op, "f", 500, "İlerleme"), more(op, "fz", num(op, "f", 500) / 3, "Dalma ilerlemesi")
        self.sink = min(self.f, 2 * self.fz)  # down a gentle slope the tool cuts with its side: faster than straight down
        self.angle = min(30.0, max(0.5, num(op, "ramp", 3)))
        self.allow, self.allowz = num(op, "allow"), num(op, "allowz")
        self.shape = [tuple(map(float, q)) for q in tool.get("shape") or []] if tool.get("k") in ("form", "round") else []  # [(radius, height)] from the tip upwards
        self.under = bool(tool.get("under"))  # wider below than above: only sideways into the part
        if self.shape:
            self.r = max(q[0] for q in self.shape)
        self.path = Path(job.clear)
        self.stock, self.avoid = job.stock, job.avoid
        self.S = grow(self.stock, self.r + AIR)
        self.over_floor = None  # (region of the floors, their height) that is being cleared
        self._blocked, self.raw, self.gone = {}, None, EMPTY  # gone: what larger tools have taken away there; raw: where stock still stands at the level that is being cleared, when that is known

    # ---------- where the centre of the tool may not go ----------
    def blocked(self, z, extra=0.0):
        """extra: distance kept from the part besides the allowance of the operation"""
        k = (round(z, 4), round(extra, 5))
        if k not in self._blocked:
            zz, a = z - self.allowz + EPS, self.allow + extra
            if self.shape:
                g = union([grow(self.mesh.slab(max(zz, z - self.allowz + h0 + EPS), z - self.allowz + h1 - EPS) if self.under else self.mesh.shadow(zz + max(0.0, h0 - EPS)), w + a) for h0, h1, w in self.discs(z - self.allowz)])
            elif self.rc:
                n, L = max(8, min(40, math.ceil(math.sqrt(self.rc) * 9))), []
                H = {self.rc * (1 - math.cos(math.pi / 2 * i / n)) for i in range(n + 1)}  # the round end as a stack of discs
                H |= {h for v in self.mesh.ends() if 0 < (h := v - zz + EPS) < self.rc}  # and exactly where faces end, for their sharp edges
                for h in sorted(H, reverse=True):
                    w = self.r - self.rc + math.sqrt(max(0.0, self.rc ** 2 - (self.rc - h) ** 2))
                    L.append(grow(self.mesh.shadow(zz + h - 2 * EPS if h > 2 * EPS else zz), w + a))
                g = union(L)
            else:
                g = grow(self.mesh.shadow(zz), self.r + a)
            if not self.avoid.is_empty:
                g = union([g, grow(self.avoid, self.r + 0.5)])
            self._blocked[k] = g
        return self._blocked[k]

    def discs(self, z, fine=40):
        """The outline of a formed tool as a stack of discs that holds it: [(from, to, radius)]"""
        P, H = self.shape, {q[1] for q in self.shape}
        top = max(H)
        H |= {top * i / fine for i in range(fine + 1)}
        if not self.under:  # exactly where faces end
            H |= {h for v in self.mesh.ends() if 0 < (h := round(v - z, 6)) < top}
        out, Z = [], sorted(H)
        for h0, h1 in zip(Z, Z[1:]):
            if h1 - h0 < 1e-6:
                continue
            w = 0.0
            for (r0, a), (r1, b) in zip(P, P[1:]):
                if b < h0 + 1e-9 or a > h1 - 1e-9:
                    continue
                at = lambda h: r0 if b - a < 1e-9 else r0 + (r1 - r0) * (min(max(h, a), b) - a) / (b - a)  # noqa: B023,E731
                w = max(w, at(h0), at(h1))
            if out and abs(out[-1][2] - w) < 1e-6:
                out[-1] = (out[-1][0], h1, w)
            elif w > 0:
                out.append((h0, h1, w))
        return out + [(top, top + 1e4, P[-1][0])] if self.under else out

    def over(self, x, y, z):
        """To above a surface: rapid only as far down as the operations before are known to have cleared."""
        self.path.over(x, y, max(z, self.emptied(Point(x, y), self.job.top_now) + 1))

    def emptied(self, line, top):
        """How far down the operations before are known to have cleared all that the tool sweeps along a line"""
        swept, h = line.buffer(self.r), top
        for zc, g in self.op.get("cleared") or []:
            if zc < h and g.covers(swept):
                h = zc
        return h

    def in_air(self, p):
        if self.raw is not None and self.raw.distance(Point(p)) >= self.r - 1e-3:
            return True
        if not self.gone.is_empty and self.gone.covers(Point(p).buffer(self.r - 5e-3)):
            return True
        return self.stock.is_empty or self.stock.distance(Point(p)) >= self.r - 1e-3

    # ---------- heights ----------
    def top(self, region=None):
        """Where the cutting starts; region: the places the tool sweeps there"""
        v = self.op.get("top")
        if v not in (None, ""):
            return num(self.op, "top")
        return self.job.top_now if region is None else self.job.height(region)

    def levels(self, top, bot):
        ap, h = more(self.op, "ap", self.r, "Paso derinliği"), top - bot
        if h <= 1e-6:
            return [bot]
        fin = num(self.op, "last")  # a thin last cut
        if 0 < fin < h:
            return [top - d for d in depths(h - fin, ap, listed(self.op))] + [bot]
        return [top - d for d in depths(h, ap, listed(self.op))[:-1]] + [bot]

    # ---------- what the user picked ----------
    def faces(self):
        out = []
        for ref in self.op.get("refs") or []:
            if ref.get("f"):
                k = self.mesh.number(find_face(self.job.bodies, ref)[1])
                if k is None:
                    raise ValueError("Seçilen yüz bu bağlamanın parçasında değil")
                out.append(k)
        return out

    def curves(self):
        """Edges and sketches that were picked, as lines with heights: [array (n, 3)]"""
        out = []
        for ref in self.op.get("refs") or []:
            if ref.get("e"):
                out.append(edge_points(find_edge(self.job.bodies, ref)[1], self.mesh.T))
        for s in self.op.get("sketches") or []:
            out += self.job.sketch_lines(s)
        return out

    # ---------- clearing one level ----------
    def clear(self, comp, z, zprev, top):
        """Clears a region of allowed places for the tool centre at height z, from its middle or from the open side to its walls."""
        ae = min(more(self.op, "ae", self.r, "Yana paso"), 1.9 * self.r)
        base = self.blocked(z)
        air = self.S.boundary.buffer(2e-3) if not self.S.is_empty else EMPTY
        if self.raw is not None:
            air = air.union(grow(self.raw, self.r + AIR).boundary.buffer(4e-3))

        def own(poly):
            L = []
            for q in ring_left(poly):
                if air.is_empty or not q.intersects(air):
                    L.append(q)
                else:
                    L += merged(q.difference(air))
            return [q for q in L if q.length > 1e-3]

        def node(poly, k):
            for q in polys(poly.difference(grow(base, ae * (k + 1)))):
                if q.area > 1e-6:
                    node(q, k + 1)
            if ae > self.r + 1e-6:  # wide steps leave ridges in the corners
                left = grow(poly, self.r).difference(union([grow(q, self.r) for q in own(poly)] + [grow(poly.difference(grow(base, ae * (k + 1))), self.r)]))
                left = union([q for q in polys(left) if q.area > 1e-3])
                if not left.is_empty:
                    for q in merged(shapely.boundary(poly.difference(grow(base, ae * (k + 0.5)))).intersection(grow(left, self.r * 0.3))):
                        self.line(q, z, zprev, comp)
            for q in own(poly):
                self.line(q, z, zprev, comp)

        if self.op.get("pattern") == "troch" and self.waves(comp, z, zprev, ae):
            for q in own(comp):  # what the waves have left on the walls
                self.line(q, z, zprev, comp)
        elif base.is_empty or self.op.get("pattern") == "zigzag" or not own(comp):
            for q in self.rows(comp, ae):
                self.line(q, z, zprev, comp, both=True)
            for q in own(comp) if not base.is_empty else []:
                self.line(q, z, zprev, comp)
        else:
            node(comp, 0)

    def waves(self, comp, z, zprev, ae):
        """Trochoidal clearing: what is cleared grows by ae at a time, and the tool runs along its edge, always climbing. In a narrow
        slot that gives loops, in a wide pocket long arcs; nowhere is the tool in the full material. The edge always stays round, as round
        as the place allows, so that the tool rolls into the material instead of running into it. False when there is no room to begin."""
        p, eps, done = self.path, 5e-3, EMPTY
        if not self.stock.is_empty:
            done = comp.difference(grow(self.stock, self.r - 1e-3))  # beside the stock: begins in the air
        begun = not done.is_empty and done.area > 1e-4
        if not begun:
            c = shapely.maximum_inscribed_circle(comp)
            m, w = c.coords[0], c.length
            h = min(w * 0.9, self.r * 0.9)
            if h < max(0.05, 0.12 * self.r):
                return False
            ring = LineString([(m[0] + h * math.cos(a), m[1] + h * math.sin(a)) for a in np.linspace(0, 2 * math.pi, 49)])
            p.over(*ring.coords[0], zprev + p.gap)
            p.feed(*ring.coords[0], zprev + 0.2, self.fz)
            p.ramp(ring, zprev + 0.2, z, self.sink, self.angle)
            p.follow(ring.coords, z, self.f)
            done = shapely.Polygon(ring.coords)
        wall, fast = comp.boundary.buffer(eps), 2 * self.f
        most = shapely.maximum_inscribed_circle(comp).length
        radii = [most * 0.7 ** i for i in range(1, 12) if most * 0.7 ** i > 0.1 * self.r] + [0]
        for _ in range(20000):
            here = Point(p.at[:2]) if p.at else comp.representative_point()
            wide, L = grow(done, ae).intersection(comp), None
            for rho in radii:
                w = grow(grow(wide, -rho), rho) if rho else wide
                w = w.difference(done)
                if w.is_empty or w.difference(grow(done, 0.3 * ae)).area < 1e-3:
                    continue
                for g in sorted((q for q in polys(w) if q.area > 1e-3), key=here.distance):  # the nearest first, so that a branch is followed to its end
                    L = [q for q in merged(shapely.boundary(g).difference(wall).difference(grow(done, ae * 0.1))) if q.length > 0.02]
                    L = [q for q in L if max(done.distance(Point(c)) for c in q.segmentize(0.5).coords) > 0.3 * ae]
                    if L:
                        break
                if L:
                    break
            if not L:  # what only touches the wall is left to the last pass
                break
            for q in sorted(L, key=here.distance):
                a, b = (np.array(q.interpolate(t, normalized=True).coords[0]) for t in (0.5, 0.501))
                t = (b - a) / max(1e-12, np.hypot(*(b - a)))
                side = Point(a + np.array([-t[1], t[0]]) * ae * 0.6)  # climbing: what is cleared lies on the left
                if done.distance(side) > done.distance(Point(a - np.array([-t[1], t[0]]) * ae * 0.6)):
                    q = q.reverse()
                if q.is_ring and p.at:
                    q = turned(q, p.at[:2])
                a = q.coords[0]
                c = shapely.shortest_line(done, Point(a)).coords[0]  # down only where all is cleared, then sideways into the material
                if p.at and abs(p.at[2] - z) < 2e-4 and grow(done, 4e-3).covers(LineString([p.at[:2], c])):
                    p.feed(*c, z, fast)
                elif not (p.at and abs(p.at[2] - z) < 2e-4 and grow(done.union(g), 4e-3).covers(LineString([p.at[:2], a]))):
                    p.over(*c, z + 1.0)
                    p.feed(*c, z, self.fz)
                p.feed(*a, z, self.f)
                p.follow(q.coords, z, self.f)
            done = shapely.simplify(done.union(grow(g, 1e-4)), 2e-3)
        return True

    def rows(self, region, ae):
        """Parallel lines across a region, alternately there and back."""
        a = num(self.op, "dir")
        g = affinity.rotate(region, -a, origin=(0, 0))
        x0, y0, x1, y1 = g.bounds
        n = max(1, math.ceil((y1 - y0) / ae - 1e-9))
        out = []
        for i in range(n + 1):
            y = min(max(y0 + (y1 - y0) * i / n, y0 + 1e-4), y1 - 1e-4)
            L = sorted(lines(LineString([(x0 - 1, y), (x1 + 1, y)]).intersection(g)), key=lambda q: q.bounds[0])
            L = [LineString(sorted(q.coords)) for q in L if q.length > 1e-3]
            if i % 2:
                L = [q.reverse() for q in L[::-1]]
            out += [affinity.rotate(q, a, origin=(0, 0)) for q in L]
        return out

    def line(self, q, z, zprev, comp, both=False):
        """Goes to a line and along it. Within the region the tool stays down."""
        p, ring = self.path, q.is_ring
        here = p.at
        if ring and here:
            q = turned(q, here[:2])
        if ring and not self.gone.is_empty:  # in where a larger tool has been already
            on = q.intersection(grow(self.gone, 5e-3 - self.r))
            if not on.is_empty:
                q = turned(q, on.representative_point().coords[0])
        a = q.coords[0]
        if here and abs(here[2] - z) < 2e-4 and (math.dist(here[:2], a) < 1e-4 or (math.dist(here[:2], a) < 12 * self.r and grow(comp, 2e-3).covers(LineString([here[:2], a])))):
            p.feed(*a, z, self.f)
        else:
            if not ring and not self.in_air(a) and self.in_air(q.coords[-1]) and both:
                q = q.reverse()
                a = q.coords[0]
            if self.in_air(a):
                p.over(*a, z + 1.0)
                p.feed(*a, z, self.fz * 3 if self.fz * 3 < self.f else self.f)
            else:
                p.over(*a, zprev + p.gap)
                p.feed(*a, zprev + 0.2, self.fz)
                need = (zprev + 0.2 - z) / math.tan(math.radians(self.angle))
                if ring and need < 0.8 * q.length:  # down along the first stretch, then once around from there
                    p.follow(cut(q, need), z, self.sink, zprev + 0.2)
                    q = started(q, need)
                else:
                    p.ramp(q, zprev + 0.2, z, self.sink, self.angle)
        p.follow(q.coords, z, self.f)

    # ---------- operations ----------
    def face(self):
        """Makes the top of the stock flat."""
        F = self.faces()
        bot = (self.mesh.span(F[0])[1][2] if F else self.job.part_top) + self.allowz
        bot = bot if self.op.get("bot") in (None, "") else num(self.op, "bot")
        top = self.top()
        ae = min(more(self.op, "ae", self.r * 1.4, "Yana paso"), 1.9 * self.r)
        zprev, a = top, num(self.op, "dir")
        g = affinity.rotate(self.stock, -a, origin=(0, 0))
        x0, y0, x1, y1 = g.bounds
        n = max(1, math.ceil(max(0.0, y1 - y0 - 2 * ae + 2 * self.r) / ae - 1e-9) + 1) if y1 - y0 + 2 * self.r > 2 * ae else 1
        lo, hi = (y0 - self.r + ae, y1 + self.r - ae) if n > 1 else ((y0 + y1) / 2,) * 2
        for z in self.levels(top, bot):
            if self.blocked(z).intersects(self.S):  # something stands above this height
                for comp in self.regions(z):
                    self.clear(comp, z, zprev, top)
                zprev = z
                continue
            rows = []
            for i in range(n):
                y = lo + (hi - lo) * i / max(1, n - 1)
                b = shapely.box(x0 - 1, y - self.r, x1 + 1, y + self.r).intersection(g).bounds
                if len(b) == 4 and not math.isnan(b[0]):
                    q = [(b[0] - self.r - 2, y), (b[2] + self.r + 2, y)]
                    rows.append(q[::-1] if len(rows) % 2 else q)
            P = [tuple(affinity.rotate(Point(p), a, origin=(0, 0)).coords[0]) for q in rows for p in q]
            self.path.over(*P[0], z + 1)
            self.path.feed(*P[0], z, self.f)
            for p in P[1:]:
                self.path.feed(*p, z, self.f)
            zprev = z

    def regions(self, z, window=None, zprev=None):
        """The connected places for the tool centre at height z from which it cuts something. zprev: the level before, to leave out
        what is air between the two already."""
        A = self.S.difference(self.blocked(z))
        if window is not None:
            A = A.intersection(window)
        rest = self.op.get("rest_r")  # only what an earlier, larger tool could not reach
        if rest:
            big = Mill(self.job, {**self.op, "rest_r": None}, {"k": "flat", "d": 2 * rest})
            done = grow(big.S.difference(big.blocked(z)), rest)
            A = A.intersection(grow(grow(A, self.r).difference(done).buffer(-0.01), self.r + 0.02))
        self.gone = EMPTY
        for q in self.op.get("did") or []:  # larger or shorter tools that went before, each down to its own height
            if self.over_floor and (q.get("bot") is None or z > float(q["bot"]) - 1e-4):
                done = self.before(q, z)
                self.gone = self.gone.union(done)
                A = A.intersection(grow(grow(A, self.r).difference(done).buffer(-0.01), self.r + 0.02))
        self.raw = self.job.standing(z, zprev) if zprev is not None else None
        if self.raw is not None:
            A = A.intersection(grow(self.raw, self.r + AIR))
        raw = grow(self.stock, -1e-3)
        return [q for q in polys(A) if q.area > 1e-6 and grow(q, self.r - 1e-3).intersection(raw).area > 1e-3]

    def before(self, q, z):
        """What a cutter that went before has cleared at a height: q its diameter and how far down it went, over the same floor"""
        big = Mill(self.job, {**self.op, "rest_r": None, "did": None}, {"k": "flat", "d": q["d"]})
        where, low = self.over_floor
        low = max(low, float(q["bot"])) if q.get("bot") is not None else low
        W = big.S.difference(big.blocked(low)).intersection(grow(where, big.r))
        L = [g for g in polys(big.S.difference(big.blocked(z)).intersection(W)) if max(g.bounds[2] - g.bounds[0], g.bounds[3] - g.bounds[1]) >= big.r or g.intersects(big.S.boundary)]
        return grow(union(L), big.r)

    def swept(self, comps):
        """What a tool has cut away whose centre went everywhere in some regions, and the air beside the stock."""
        g = grow(union(comps), self.r + 1e-3)
        return union([g, grow(g.union(self.stock), 50).difference(self.stock)])

    def pocket(self):
        """Clears down to the picked floors."""
        F = self.faces()
        if not F:
            raise ValueError("Cebin tabanı olan düz yüzü seçin")
        flat = dict(self.mesh.flats())
        by = {}
        for w in seen(self.job):  # an opening without a floor is picked by its walls
            if set(w["ks"]) & set(F):
                F = [k for k in F if k not in w["ks"]]
                by.setdefault(round(w["z0"] - min(num(self.op, "thru"), w["gap"] / 2), 3), []).append(w["g"])
        for k in F:
            if k not in flat:
                raise ValueError("Cep tabanı düz ve takıma dik olmalı")
            by.setdefault(round(flat[k], 3), []).append(k)
        for zf, ks in sorted(by.items(), reverse=True):
            if self.op.get("bot") not in (None, ""):  # a stiff tool only goes part of the way
                zf = max(zf, num(self.op, "bot"))
            floor = union([self.mesh.region([k for k in ks if isinstance(k, int)]), *[g for g in ks if not isinstance(g, int)]])
            self.over_floor = None
            # one pocket after the other, each from top to bottom
            for part in polys(union(self.regions(zf + self.allowz, grow(floor, self.r * 1.02)))):
                self.raw = None
                top = zprev = self.top(grow(part, self.r + 0.1))
                n0 = len(self.path.moves)
                self.over_floor = (floor, zf + self.allowz)
                for z in self.levels(top, zf + self.allowz):
                    done = self.regions(z, grow(part, 5e-3), zprev)
                    for comp in done:
                        self.clear(comp, z, zprev, top)
                    self.path.cleared.append((z, self.swept(done)))
                    zprev = z
                if len(self.path.moves) == n0 and not self.op.get("did"):
                    self.path.note("Seçilen ceplerden birine bu takım sığmıyor")
            if not self.path.moves and self.op.get("did"):  # nothing was left: once over the floor, as a program needs a path
                self.op = {**self.op, "did": None, "top": None}
                for part in polys(union(self.regions(zf + self.allowz, grow(floor, self.r * 1.02)))):
                    self.clear(part, zf + self.allowz, zf + self.allowz + 1.0, zf + self.allowz + 1.0)
            if not self.path.moves:
                raise ValueError("Bu takım cebe sığmıyor; daha küçük çaplı bir takım seçin")

    def slot(self):
        """A straight slot as wide as the tool, along its middle only: a keyway on a lathe without a Y axis, or in one go."""
        F, flat = self.faces(), dict(self.mesh.flats())
        if not F or any(k not in flat for k in F):
            raise ValueError("Kanalın düz tabanını seçin")
        for k in F:
            C = np.array(shapely.minimum_rotated_rectangle(self.mesh.region([k])).exterior.coords)[:4]
            if np.hypot(*(C[1] - C[0])) < np.hypot(*(C[2] - C[1])):
                C = np.roll(C, -1, axis=0)
            wide, a, b = float(np.hypot(*(C[2] - C[1]))), (C[0] + C[3]) / 2, (C[1] + C[2]) / 2
            if 2 * self.r > wide + 0.02:
                raise ValueError(f"Kanal {wide:.4g} mm, takım {2 * self.r:.4g} mm: takım kanala sığmıyor")
            if 2 * self.r < wide - 0.02:
                self.path.note(f"Kanal {wide:.4g} mm, takım {2 * self.r:.4g} mm: kanal takımın genişliğinde kalır")
            n = float(np.hypot(*(b - a)))
            if n < 2 * self.r + 0.1:
                raise ValueError("Bu taban uzun bir kanal değil; delik için Helisel Delik kullanın")
            a, b = a + (b - a) * (self.r / n), b - (b - a) * (self.r / n)
            P, i = [a, b], 0
            top = z = self.top(LineString([a, b]).buffer(self.r + 0.1))
            steep, zf = (n - 2 * self.r) * math.tan(math.radians(min(10.0, num(self.op, "ramp", 3) or 3))), flat[k] + self.allowz
            self.path.over(float(a[0]), float(a[1]), top + self.path.gap)
            self.path.feed(float(a[0]), float(a[1]), top, self.fz)
            for w in self.levels(top, zf):
                legs = max(1, math.ceil((z - w) / steep - 1e-6))
                for q in range(legs):
                    i ^= 1
                    self.path.feed(float(P[i][0]), float(P[i][1]), z + (w - z) * (q + 1) / legs, self.f)
                z = w
            for _ in range(1 + int(num(self.op, "spring"))):  # the floor level, then on request once more
                i ^= 1
                self.path.feed(float(P[i][0]), float(P[i][1]), zf, self.f)
            self.path.up()

    def rough(self):
        """Clears everything around the part, level by level."""
        top = self.top()
        bot = self.bottom()
        Z = self.levels(top, bot + self.allowz)
        F = sorted({round(z + self.allowz, 4) for _, z in self.mesh.flats() if bot < z + self.allowz < top - 1e-3}, reverse=True)
        Z = sorted({*(round(z, 4) for z in Z), *F}, reverse=True)
        window = grow(self.mesh.region(self.faces()), self.r) if self.op.get("refs") else None
        near = window is not None and self.tool.get("ln")
        if near:  # its neck is made for the places above the floor: not beside them higher up
            window = grow(union(self.regions(bot + self.allowz, window)), 5e-3)
        if self.op.get("refs"):
            self.over_floor = (self.mesh.region(self.faces()), bot + self.allowz)
        zprev = top
        for z in Z:
            done = []
            for comp in self.regions(z, window, zprev):
                b = comp.bounds
                if not near and max(b[2] - b[0], b[3] - b[1]) < self.r and not comp.intersects(self.S.boundary):
                    continue  # hardly wider than the tool: a hole for the drill
                self.clear(comp, z, zprev, top)
                done.append(comp)
            self.path.cleared.append((z, self.swept(done)))
            zprev = z
        if not self.path.moves:
            raise ValueError("Kaldırılacak malzeme kalmıyor; ham parçayı veya yükseklikleri denetleyin")

    def bottom(self):
        v = self.op.get("bot")
        return self.job.part_bottom if v in (None, "") else num(self.op, "bot")

    # ---------- along walls ----------
    def leads(self, q, comp, side):
        """Lead-in and lead-out at the start of a line: (points in, points out), each a line and a quarter circle; or None."""
        C = np.array(q.coords)
        a, b = C[0], C[-1]
        t0, t1 = C[1] - C[0], C[-1] - C[-2]
        t0, t1 = t0 / np.hypot(*t0), t1 / np.hypot(*t1)
        nrm = lambda t: np.array([-t[1], t[0]]) * side  # noqa: E731
        ang = np.linspace(0, math.pi / 2, 24)
        room = grow(comp, 2e-3)
        rho = num(self.op, "lead", max(0.5, self.r * 0.6))
        while rho > 0.05 * self.r and rho > 0.05:
            n0, n1 = nrm(t0), nrm(t1)
            inn = [a + n0 * rho * (1 - math.sin(u)) - t0 * rho * math.cos(u) for u in ang]
            out = [b + n1 * rho * (1 - math.cos(u)) + t1 * rho * math.sin(u) for u in ang]
            inn, out = [inn[0] + n0 * rho, *inn], [*out, out[-1] + n1 * rho]
            if room.covers(LineString(inn)) and room.covers(LineString(out)):
                return np.array(inn), np.array(out)
            rho *= 0.6
        return None

    def walls(self, z, window):
        """[(line, region it borders)] at height z"""
        out, air = [], self.S.boundary.buffer(2e-3)
        A = self.S.difference(self.blocked(z))
        for comp in polys(A):
            for q in ring_left(comp):
                g = q.difference(air) if q.intersects(air) else q
                if window is not None:
                    g = g if window.covers(g) else g.intersection(window)
                out += [(l, comp) for l in ([g] if g is q else merged(g)) if l.length > 0.02]
        return out

    def contour(self):
        """Along the walls of the part: all around it, around picked floors, or along picked walls."""
        F, flat = self.faces(), dict(self.mesh.flats())
        floors, sides = [k for k in F if k in flat], [k for k in F if k not in flat]
        jobs = []
        reach, missed = self.r + self.allow, 0
        for k in floors:
            jobs.append((flat[k], grow(self.mesh.region([k]), 1e-2)))
        if sides:
            z = min(self.mesh.span(k)[0][2] for k in sides) - num(self.op, "thru")
            z = z if self.op.get("bot") in (None, "") else max(z, num(self.op, "bot"))  # the rest is cut from the other side
            M, up = self.mesh, [k for k in sides if np.abs(self.mesh.n[self.mesh.own == k][:, 2]).max() < SIDE]
            W = [LineString(t[[0, 1, 2, 0], :2]) for k in sides if k not in up for t in M.tris[M.own == k]]
            T = trace(M.tris, M.n, M.own, up)
            jobs.append((z, grow(union([*W, *([banded(T).simplify(BAND / 2)] if T else [])]), reach + 0.02)))
        if not F:
            jobs.append((self.bottom() - num(self.op, "below"), None))
        sheet = self.mesh.shadow(self.mesh.lo[2] - 1)
        for zb, window in jobs:
            if not self.op.get("bot") in (None, ""):
                zb = num(self.op, "bot")
            zb += self.allowz
            top = self.top()
            if window is not None and zb >= top:
                raise ValueError("Kontur derinliği, başladığı yükseklikten yukarıda")
            Z = self.levels(top, zb)
            if window is None:  # only the outside of the part, not its holes
                hull = union([shapely.Polygon(q.exterior) for q in polys(sheet)])
                window = self.S.difference(grow(hull, (reach if not self.shape else self.discs(0.0)[0][2] + self.allow) - 0.05))
            at_bottom = self.walls(zb, window)
            if not at_bottom and floors:  # a ledge narrower than the tool: its middle runs beside it
                at_bottom = self.walls(zb, grow(window, reach + 0.01))
            if not at_bottom:
                missed += 1
                continue
            for q, comp in at_bottom:
                h = self.top(grow(q, 3 * self.r + 1).intersection(grow(comp, self.r + 0.1)))
                h = top if h <= zb or h >= top - 1e-6 else h
                for g, Zg, hg in self.standing(q, Z if h == top else self.levels(h, zb), h):
                    self.wall(g, comp, Zg, hg)
        if missed == len(jobs):
            raise ValueError("Bu takım seçilen duvara ulaşamıyor; daha küçük çaplı bir takım seçin")
        if missed:
            self.path.note(f"{missed} tabanın duvarına bu takımla ulaşılamadı; daha küçük çaplı bir takım seçin")

    def standing(self, q, Z, top):
        """[(line, levels, start)]: a finish cut goes only where the wall still stands at each height, everything else was cleared with the allowance."""
        skin = num(self.op, "skin")
        if skin <= 0 or len(Z) < 2:
            return [(q, Z, top)]
        out, last = [], None
        for i, z in enumerate(Z):
            part = q.intersection(grow(self.blocked(max(z - self.r, Z[-1])), skin + 0.05))  # the rough cut left steps, hence the look a little lower
            part = q.intersection(grow(part, min(self.r, 3.0)))
            part = q if part.length > 0.8 * q.length else part
            if last is not None and last.length and part.length and abs(part.length - last.length) < 0.5 and part.hausdorff_distance(last) < 0.5:
                out[-1][1].append(z)
                continue
            last = part
            if part.length > 0.02:
                out.append((part, [z], Z[i - 1] if i else top))
        return [(g, Zg, h) for part, Zg, h in out for g in ([q] if part is q else merged(part)) if g.length > 0.02]

    def wall(self, q, comp, Z, top):
        p, side = self.path, 1
        if self.op.get("way") == "conv":
            q, side = q.reverse(), -1
        ring = q.is_ring
        if ring:
            q = started(q, longest_mid(q))
        lead = self.leads(q, comp, side)
        cc = self.op.get("comp") and lead
        if self.op.get("comp") and not lead:
            p.note("Giriş yayına yer olmadığı için kumandada yarıçap telafisi açılamadı")
        first = tuple(lead[0][0]) if lead else q.coords[0]
        plunge = self.op.get("entry") == "plunge" or self.in_air(first)
        over = LineString([*q.coords, *map(tuple, np.array(cut(q, min(1.0, q.length / 4)))[1:])]) if ring else q
        spring = int(num(self.op, "spring"))

        skin = num(self.op, "skin")
        bare = self.emptied(Point(first), top) if lead and skin > 0 and not ring else top  # down to there the rough cut left nothing where the tool goes in
        back = self.emptied(LineString([lead[1][-1], first]), top) if bare < top else top

        def enter(z):
            if p.at and p.at[2] < p.clear:  # straight back to the start in the cleared room
                p.rapid(*first)
            p.over(*first, z + 1 if plunge and self.in_air(first) else max(min(was, bare), z) + p.gap)
            p.feed(*first, z, self.fz)
            if cc:
                p.comp(41 if side > 0 else 42)
            if lead:
                p.feed(*lead[0][1], z, self.f)
                p.follow(lead[0][1:], z, self.f)

        def leave(z):
            lo = self.leads(over, comp, side) if ring and lead else lead
            if lo:
                p.follow(lo[1][:-1], z, self.f)
                if cc:
                    p.comp(40)
                p.feed(*lo[1][-1], z, self.f)
            elif cc:
                p.comp(40)

        was = top  # so far down the tool has been at this place
        if plunge or not ring:
            for i, z in enumerate(Z):
                was = Z[i - 1] if i else top
                if not lead and not plunge:
                    p.over(*first, (Z[i - 1] if i else top) + p.gap)
                    p.feed(*first, (Z[i - 1] if i else top) + 0.2, self.fz)
                    p.ramp(q, (Z[i - 1] if i else top) + 0.2, z, self.sink, self.angle)
                elif not plunge and bare > z + skin + 0.05:
                    zp = (Z[i - 1] if i else top) + 0.2
                    enter(zp)
                    p.ramp(q, zp, z, self.sink, self.angle)
                else:
                    enter(z)
                for _k in range(1 + (spring if i == len(Z) - 1 else 0)):
                    p.follow(q.coords, z, self.f)
                if ring:
                    p.follow(cut(q, min(1.0, q.length / 4)), z, self.f)
                leave(z)
                if i < len(Z) - 1 and back <= z + 1e-6 and bare <= Z[i + 1] + skin + 0.05:
                    p.rapid(z=z + 0.5)
                else:
                    p.up()
            return
        z0 = top + 0.2  # winding down along the wall, then once around at the bottom
        enter(z0)
        for z in Z:
            p.ramp(q, z0, z, self.f, self.angle)
            z0 = z
        for _k in range(1 + spring):
            p.follow(q.coords, z0, self.f)
        p.follow(cut(q, min(1.0, q.length / 4)), z0, self.f)
        leave(z0)
        p.up()

    def undercut(self):
        """T-slots, dovetails and grooves behind an overhang: the tool comes in from the side at full depth and never goes straight down in the part."""
        F = self.faces()
        if not F:
            raise ValueError("Alttan kesilecek yerin tabanını veya yan duvarlarını seçin")
        spans = [self.mesh.span(k) for k in F]
        zb, zt = min(s[0][2] for s in spans) + self.allowz, max(s[1][2] for s in spans)
        head = next((b for (r0, a), (r1, b) in zip(self.shape[::-1][1:], self.shape[::-1]) if r0 > r1 + 1e-6), self.shape[-1][1]) if self.shape else 2 * self.r
        W = [LineString(t[[0, 1, 2, 0], :2]) for k in F for t in self.mesh.tris[self.mesh.own == k]]
        window = grow(union(W + [self.mesh.region(F)]), self.r + self.allow + 0.05)
        Z = [zb] if zt - head <= zb + 1e-3 else [max(zb, zt - head - d) for d in [0.0, *depths(zt - head - zb, more(self.op, "ap", head, "Paso derinliği"), listed(self.op))]]
        ae, p, did = more(self.op, "ae", self.r / 2, "Yana paso"), self.path, 0
        for z in Z:
            free = self.S.difference(self.blocked(z))
            open_ = free.difference(self.mesh.shadow(z).buffer(self.r))  # here the tool may also go up and down
            deep = grow(self.stock, self.r)  # where the stock is left around the part
            for comp in polys(free):
                doors = [q for q in polys(comp.intersection(open_)) if q.area > 1e-4]
                way_in = [q for q in doors if not q.difference(deep).is_empty] or doors
                if not comp.intersects(window):
                    continue
                if not way_in:
                    raise ValueError("Takımın başı bu yere yandan giremiyor; kanalın bir ucu açık olmalı veya daha küçük bir takım seçin")
                walls = []
                n = max(1, math.ceil(num(self.op, "wide") / ae)) if num(self.op, "wide") > 0 else 1
                for i in range(n - 1, -1, -1):  # from the middle of the groove to its wall
                    inner = grow(comp, -ae * i) if i else comp
                    air = self.S.boundary.buffer(2e-3 + ae * i)
                    for q in (r for c in polys(inner) for r in ring_left(c)):
                        g = q.difference(air) if q.intersects(air) else q
                        walls += [l for l in merged(g.intersection(window)) if l.length > 0.05]
                for q in walls:
                    ends = [min((d.distance(Point(c)), k) for k, d in enumerate(way_in)) for c in (q.coords[0], q.coords[-1])]
                    if self.op.get("way") == "conv" or (ends[1][0] < ends[0][0] - 1e-6 and not q.is_ring):
                        q, ends = q.reverse(), ends[::-1]
                    a, b = q.coords[0], q.coords[-1]
                    if ends[0][0] < 1e-3:
                        s = a
                    else:
                        s = shapely.shortest_line(way_in[ends[0][1]], Point(a)).coords[0]
                        if not grow(comp, 2e-3).covers(LineString([s, a])):
                            p.note("Duvarların bir bölümüne yandan düz bir yolla girilemiyor; orası işlenmedi")
                            continue
                    # begin in the air: out from the door until the tool is beside the stock
                    here = p.at
                    if not (here and abs(here[2] - z) < 2e-4 and grow(comp, 2e-3).covers(LineString([here[:2], s]))):
                        p.over(*s, z + p.gap if self.in_air(s) else self.job.top_now + p.gap)
                        p.feed(*s, z, self.fz)
                    p.feed(*s, z, self.f)
                    p.feed(*a, z, self.f)
                    p.follow(q.coords, z, self.f)
                    did += 1
                    e = b if ends[1][0] < 1e-3 else a if grow(comp, 2e-3).covers(LineString([b, a])) and not q.is_ring else None
                    if e is None and q.is_ring:
                        e = a
                    if e is None:  # back the way it came
                        p.follow(q.reverse().coords, z, self.f)
                        e = a
                    if e == a and ends[0][0] >= 1e-3:
                        p.feed(*s, z, self.f)
                    if not self.in_air(p.at[:2]):  # out beside the stock first: the head would take what stands over it along on the way up
                        out = comp.difference(grow(deep, 0.5))
                        way = shapely.shortest_line(Point(p.at[:2]), out) if not out.is_empty else None
                        if way is not None and grow(comp, 2e-3).covers(way):
                            p.feed(*way.coords[-1], z, self.f)
            p.up()
        if not did:
            raise ValueError("Bu takımın başı seçilen yere sığmıyor veya oraya ulaşmıyor")
        p.note("Alttan kesmeden önce kanalın boynu parmak freze ile açılmış olmalı")

    def engrave(self):
        """Along picked edges and sketches: on them, or beside them."""
        C = self.curves()
        if not C:
            raise ValueError("Takımın izleyeceği kenarları veya taslağı seçin")
        side, depth = self.op.get("side") or "on", num(self.op, "depth", 0.5)
        for g, z in joined(C):
            h = z if self.op.get("top") in (None, "") else self.top()
            Q = [g]
            if side != "on":
                d = self.r + self.allow
                if g.is_ring:
                    poly = shapely.Polygon(g.coords)
                    out = grow(poly, d if side == "out" else -d)
                    Q = [q if side == "in" else q.reverse() for w in polys(out) for q in [LineString(shapely.geometry.polygon.orient(w).exterior.coords)]]
                else:
                    Q = lines(shapely.offset_curve(g, d if side == "in" else -d, quad_segs=32))
                if not Q:
                    raise ValueError("Bu takım seçilen konturun içine sığmıyor")
            for q in Q:
                zprev = h
                for lv in self.levels(h, h - depth):
                    p = self.path
                    p.over(*q.coords[0], zprev + p.gap)
                    p.feed(*q.coords[0], zprev, self.fz)
                    if self.op.get("entry") == "plunge" or zprev - lv <= 1:
                        p.feed(*q.coords[0], lv, self.fz)
                    else:
                        p.ramp(q, zprev, lv, self.fz, self.angle)
                    p.follow(q.coords, lv, self.f)
                    zprev = lv
                self.path.up()

    def chamfer(self):
        """Breaks picked edges, or all upper edges of the outline, with a pointed tool."""
        w, half = more(self.op, "w", 0.5, "Pah"), math.radians(num(self.tool, "ang", 90) / 2)
        tip, deep = num(self.tool, "tip") / 2, num(self.op, "extra", 0.5)
        C = self.curves()
        if not C:
            raise ValueError("Pah kırılacak kenarları seçin")
        down = w / math.tan(half) + deep  # the tip stays below the chamfer, so that the edge of the tool cuts and not its point
        off = tip + deep * math.tan(half)
        if self.tool.get("k") == "round":  # rounds the edge with its own radius
            off = self.shape[1][0]
            down = max(h for _, h in self.shape if h <= num(self.tool, "rc", 1) + 1e-6)
        elif (tip + (deep + w / math.tan(half)) * math.tan(half)) > self.r + 1e-6:
            raise ValueError("Pah bu takıma göre çok büyük")
        for g, z in joined(C):
            if g.is_ring:
                poly = shapely.geometry.polygon.orient(shapely.Polygon(g.coords))
                m = poly.representative_point()
                solid = self.mesh.shadow(z - 0.05).covers(Point(near_inside(poly, m)))
                Q = [LineString(shapely.geometry.polygon.orient(q).exterior.coords) for q in polys(grow(poly, off if solid else -off))]
                Q = [q.reverse() for q in Q] if solid else Q
            else:
                m = g.interpolate(0.5, normalized=True)
                e = g.interpolate(g.length / 2 + 1e-3)
                left = Point(m.x - (e.y - m.y) * 50, m.y + (e.x - m.x) * 50)
                s = -1 if self.mesh.shadow(z - 0.05).covers(left) else 1
                Q = lines(shapely.offset_curve(g, s * off, quad_segs=32)) if off > 1e-6 else [g]
                Q = [q if s > 0 else q.reverse() for q in Q]
            if not Q:
                raise ValueError("Pah takımı bu kenarın içine sığmıyor")
            for q in Q:
                p, h = self.path, z - down
                p.over(*q.coords[0], z + p.gap)
                p.feed(*q.coords[0], h, self.fz)
                p.follow(q.coords, h, self.f)
                p.up()

    # ---------- freeform surfaces ----------
    def window3(self):
        """Where a finishing path of a surface may go: over picked faces or the whole part, within a range of steepness."""
        F = self.faces()
        g = self.mesh.region(F, up=True) if F else self.mesh.shadow(self.mesh.lo[2] - 1)
        a0, a1 = num(self.op, "a0"), num(self.op, "a1", 90)
        if a0 > 0 or a1 < 90:
            g = g.intersection(self.mesh.slopes(a0, a1).buffer(0.01))
        g = grow(g, num(self.op, "over"))
        if not self.avoid.is_empty:
            g = g.difference(grow(self.avoid, self.r + 0.5))
        return union([q for q in polys(g) if q.area > 1e-4])

    def dropper(self):
        # with an allowance the tool is taken as larger all round and then lowered by it
        a = self.allow
        if self.under:
            raise ValueError("Boyunlu takım yüzey işlemede kullanılamaz; küresel veya konik takım seçin")
        if self.shape:
            return Stack(self, a, self.bottom() - a), a
        return Dropper(self.mesh.tris, self.mesh.n, self.r + a, self.rc + a if self.rc else 0, self.bottom() - a), a

    def parallel(self):
        ae, tol = more(self.op, "ae", 0.5, "Yana paso"), max(1e-3, num(self.op, "tol", 0.01))
        drop, a = self.dropper()
        W = self.window3()
        if W.is_empty:
            raise ValueError("Bu eğim aralığında yüzey yok")
        rows = self.rows(W, ae)
        step, p, left = min(1.0, self.r / 4), self.path, list(range(len(rows)))
        one = self.op.get("oneway")
        while left:
            k, rev = left[0], False
            if p.at:
                near = [(min(math.dist(p.at[:2], rows[i].coords[0]), 1e9 if one else math.dist(p.at[:2], rows[i].coords[-1])), i) for i in left[:12]]
                d, i = min(near)
                if d < 4 * ae:
                    k = i
                rev = not one and math.dist(p.at[:2], rows[k].coords[-1]) < math.dist(p.at[:2], rows[k].coords[0])
            left.remove(k)
            q = rows[k].reverse() if rev else rows[k]
            P = along(drop, q.coords[0], q.coords[-1], step, tol)
            P[:, 2] += a
            if p.at and math.dist(p.at[:2], P[0, :2]) < 4 * ae:
                L = along(drop, p.at[:2], P[0, :2], step, tol)
                L[:, 2] += a
                p.surface(L[1:], self.f)
            else:
                self.over(P[0, 0], P[0, 1], P[0, 2] + 2)
                p.feed(*P[0], self.fz)
            p.surface(P[1:], self.f)

    def waterline(self):
        top = min(self.top(), self.mesh.hi[2] - 1e-3)
        Z = self.levels(top, self.bottom() + self.allowz)
        W = grow(self.window3(), self.r + self.allow + 0.05)
        done = 0
        for z in Z:
            for q, comp in self.walls(z, W):
                done += 1
                if self.op.get("way") == "conv":
                    q = q.reverse()
                here, p = self.path.at, self.path
                if q.is_ring and here:
                    q = turned(q, here[:2])
                a = q.coords[0]
                if here and math.dist(here[:2], a) < 2 * self.r and here[2] >= z and here[2] - z < 2 * more(self.op, "ap", 0.5, "Paso") and grow(comp, 2e-3).covers(LineString([here[:2], a])):
                    p.feed(*a, z, self.f)
                else:
                    lead = self.leads(q, comp, -1 if self.op.get("way") == "conv" else 1)
                    if lead:
                        self.over(*lead[0][0], z + 2)
                        p.feed(*lead[0][0], z, self.fz)
                        p.follow(lead[0], z, self.f)
                    else:
                        self.over(*a, z + 2)
                        p.feed(*a, z, self.fz)
                p.follow(q.coords, z, self.f)
        if not done:
            raise ValueError("Bu yüksekliklerde izlenecek duvar yok")

    # ---------- holes ----------
    def holes(self):
        """The holes to work on, in an order with short ways between them."""
        from .holes import find
        F, rows = self.faces(), []
        for h in find(self.job):
            if any(k in h["faces"] for k in F):
                rows.append(h)
        for x, y, z in self.job.sketch_points(self.op.get("sketches") or []):
            rows.append({"x": x, "y": y, "d": 2 * self.r, "top": z, "bot": z - num(self.op, "depth", 10), "through": False, "faces": []})
        if not rows:
            raise ValueError("Delinecek delikleri (silindirik yüzlerini) veya noktalı bir taslağı seçin")
        return short(rows)

    def ztop(self, h):
        return h["top"] if self.op.get("top") in (None, "") else self.top()

    def drill(self):
        k, H = self.op.get("cycle") or "drill", self.holes()
        tip = self.r / math.tan(math.radians(num(self.tool, "ang", 118) / 2)) if self.tool.get("k") in ("drill", "spot") else 0.0
        pts, p, R = [], self.path, num(self.op, "rp", 2)
        for h in H:
            top = self.ztop(h)
            if k == "spot":
                want = num(self.op, "w", h["d"] + 0.5) / 2
                z = top - min(want / math.tan(math.radians(num(self.tool, "ang", 90) / 2)), self.r / math.tan(math.radians(num(self.tool, "ang", 90) / 2))) - num(self.tool, "pil")
            elif self.op.get("depth") not in (None, "") and h["faces"]:
                z = top - num(self.op, "depth")
            elif h["through"]:
                z = h["bot"] - tip - num(self.op, "below", 1)
            else:
                z = h["bot"] - (min(tip, h.get("tip", 0.0)) if h["faces"] else 0) + (0 if k != "tap" else num(self.op, "leave", 0))
            if z >= top:
                raise ValueError("Delik derinliği sıfırdan büyük olmalı")
            if k in ("drill", "chip", "peck") and h["faces"] and 2 * self.r > h["d"] + 1e-2 and h["d"] > 0:
                p.note(f"Takım Ø{2 * self.r:g}, delik Ø{h['d']:g}: takım delikten büyük")
            pts.append([round(h["x"], 4), round(h["y"], 4), round(top, 4), round(z, 4)])
        q = num(self.op, "q", max(1.0, self.r))
        pitch = num(self.tool, "pitch", 1)
        f = self.f if k != "tap" else more(self.op, "s", 500, "Devir") * pitch
        for x, y, top, z in pts:
            p.over(x, y, top + R)
            if k in ("peck", "chip") and q > 0:
                h = top
                while h > z + 1e-6:
                    n = max(z, h - q)
                    if h < top:
                        p.rapid(z=h + 0.5)
                    p.feed(x, y, n, f)
                    if n > z + 1e-6:
                        p.rapid(z=top + R if k == "peck" else n + 0.5)
                    h = n
            else:
                p.feed(x, y, z, f)
            if k in ("tap", "ream", "bore"):
                p.feed(x, y, top + R, f)
            p.up()
        p.cycle = {"k": k, "pts": pts, "r": R, "q": q, "f": f, "dwell": num(self.op, "dwell"), "pitch": pitch, "clear": self.job.clear}

    def helix(self):
        """Mills holes round: down in a helix, then once around at the bottom."""
        for h in self.holes():
            d = num(self.op, "d") or h["d"]
            R = d / 2 - self.r - self.allow
            if R < 0.02:
                raise ValueError(f"Ø{2 * self.r:g} takım Ø{d:g} deliği frezeleyemez; daha küçük bir takım seçin")
            top, z = self.ztop(h), h["bot"] - (num(self.op, "below", 0.5) if h["through"] else 0) + (0 if h["through"] else self.allowz)
            if self.op.get("depth") not in (None, ""):
                z = top - num(self.op, "depth")
            ring = [R] if self.op.get("solid") in (None, 0, "") else []
            if not ring:  # out of the full: rings from the middle outwards
                n = max(1, math.ceil(R / min(more(self.op, "ae", self.r, "Yana paso"), 1.9 * self.r)))
                ring = [R * (i + 1) / n for i in range(n)]
            p, x, y = self.path, h["x"], h["y"]
            for rr in ring:
                p.over(x + rr if len(ring) > 1 else x, y, top + p.gap)
                if len(ring) > 1:
                    p.feed(x + rr, y, top + 0.2, self.fz)
                else:
                    p.feed(x, y, top + 0.2, self.fz)
                    self.half(x, y, rr, top + 0.2, 1)
                turns = max(1, math.ceil((top + 0.2 - z) / min(more(self.op, "ap", self.r / 2, "Hatve"), 2 * math.pi * rr * math.tan(math.radians(max(self.angle, 1))) + 1e-9)))
                turns = min(turns, 400)
                dz = (top + 0.2 - z) / turns
                for i in range(turns):
                    a = top + 0.2 - dz * i
                    p.arc(1, x - rr, y, a - dz / 2, x, y, self.f)
                    p.arc(1, x + rr, y, a - dz, x, y, self.f)
                for _ in range(1 + int(num(self.op, "spring"))):
                    p.arc(1, x - rr, y, z, x, y, self.f)
                    p.arc(1, x + rr, y, z, x, y, self.f)
                self.half(x, y, rr, z, -1)
                p.up()

    def half(self, x, y, R, z, way):
        """A half circle from the middle of a hole to its wall (way 1) or back (way -1)."""
        if way > 0:
            self.path.arc(1, x + R, y, z, x + R / 2, y, self.f)
        else:
            self.path.arc(1, x, y, z, x + R / 2, y, self.f)

    def threadmill(self):
        """A thread cut with a circling tool: one turn per pitch, from the bottom up for a right-hand thread."""
        pitch = more(self.op, "pitch", num(self.tool, "pitch", 1), "Hatve")
        teeth = max(1, int(num(self.tool, "rows", 1)))
        if num(self.op, "a") and abs(num(self.op, "a") - (num(self.tool, "ang", 60) or 60)) > 1:
            self.path.note(f"{self.op.get('std') or 'Bu diş'} {num(self.op, 'a'):g}° uç ister, seçili takım {num(self.tool, 'ang', 60) or 60:g}°")
        for h in self.holes():
            D = more(self.op, "d", h["d"] + 1.0825 * pitch, "Diş çapı")
            R = D / 2 - self.r
            if R < 0.05 or 2 * self.r > h["d"]:
                raise ValueError(f"Ø{2 * self.r:g} diş frezesi Ø{h['d']:g} deliğe sığmıyor")
            top = self.ztop(h)
            z0 = h["bot"] + (0.0 if h["through"] else pitch) if self.op.get("depth") in (None, "") else top - num(self.op, "depth")
            if self.op.get("t") or num(self.op, "passes", 1) > 1:
                self.screwmill(h, D / 2, pitch, top, z0)
                continue
            p, x, y, z = self.path, h["x"], h["y"], z0
            left = self.op.get("left")
            turn = 1
            n = max(1, math.ceil((top + pitch - z0) / (pitch * teeth)))
            for i in range(n):
                # a tool with several rows of teeth cuts that many turns at once and then moves on
                a = z0 + i * pitch * teeth
                a, up = (top + pitch - (a - z0), -1) if left else (a, 1)
                if i == 0 or teeth > 1:
                    p.over(x, y, a)
                    p.arc(turn, x + R, y, a, x + R / 2, y, self.f)
                p.arc(turn, x - R, y, a + up * pitch / 2, x, y, self.f)
                p.arc(turn, x + R, y, a + up * pitch, x, y, self.f)
                if teeth > 1:
                    self.half(x, y, R, a + up * pitch, -1)
                z = a + up * pitch
            if teeth == 1:
                self.half(x, y, R, z, -1)
            p.up()

    def screwmill(self, h, wall, pitch, top, z0):
        """A tapered or a deep thread with a single row of teeth, in passes: half circles whose middle moves a little, so that the radius grows with the height."""
        if num(self.tool, "rows", 1) > 1:
            raise ValueError("Konik ve derin dişler tek sıra dişli diş frezesi ister")
        p, x, y, up = self.path, h["x"], h["y"], -1 if self.op.get("left") else 1
        slope, passes = num(self.op, "t") / 2, max(1, int(num(self.op, "passes", 1)))
        n = 2 * max(1, math.ceil((top + pitch - z0) / pitch))
        Z = [z0 + i * pitch / 2 for i in range(n + 1)][::up]
        bore = h["d"] / 2 - self.r
        for k in range(1, passes + 1):
            at = lambda z: max(0.05, bore + (wall + slope * (min(z, top) - top) - self.r - bore) * k / passes)  # noqa: E731, B023
            p.over(x, y, Z[0])
            self.half(x, y, at(Z[0]), Z[0], 1)
            s = 1
            for a, b in zip(Z, Z[1:]):
                p.arc(1, x - s * at(b), y, b, x + s * (at(a) - at(b)) / 2, y, self.f)
                s = -s
            self.half(x, y, at(Z[-1]), Z[-1], -1)
            p.up()
        if slope:
            p.note("Konik dişin ölçüsünü diş mastarıyla denetleyin")
        if num(self.op, "a") and num(self.op, "a") < 40:
            p.note("Trapez dişi dönen freze dipte biraz genişletir; ilk parçada diş mastarıyla veya karşı parçayla deneyin")

    KINDS = {"face": face, "probe": probe.run, "pocket": pocket, "slot": slot, "rough": rough, "contour": contour, "engrave": engrave, "chamfer": chamfer, "parallel": parallel, "waterline": waterline, "drill": drill, "helix": helix, "threadmill": threadmill, "under": undercut}

    def held(self):
        """Whether the neck, the shank or the holder touches the part, when it is known how far the tool stands out."""
        P, at = [], None
        for m in self.path.moves:
            if m[0] == "comp":
                continue
            P += [at] + arc_points(m, at, chord=0.5) if m[0] in (2, 3) else [tuple(m[1:4])]
            at = tuple(m[1:4])
        P = np.array([p for p in P if p is not None], float)
        P = P[P[:, 2] < self.job.part_top] if len(P) else P
        P = P[:: max(1, len(P) // 6000)]
        worst, rest = 0.0, self.tool.get("rest") or self.tool.get("near") or []  # near: nobody has said how far it stands out, only whether that would do is asked
        for i, (r, z0, _z1) in enumerate(rest):
            if not len(P) or (r <= self.r + 1e-6 and not self.under and i < len(rest) - 1):
                continue
            h = Dropper(self.mesh.tris, self.mesh.n, r, 0, self.job.part_bottom - 1e3)(P[:, :2]) if not self.under else np.full(len(P), -1e9)
            deep = float((h - P[:, 2] - z0).max())
            if deep > 0.05 and deep > worst:
                worst = deep
            if deep > 0.05:
                self.path.short = {**(self.path.short or {}), "holder" if i == len(rest) - 1 else "shank": round(deep, 2)}
            if deep > 0.05 and deep == worst and self.tool.get("rest"):
                self.path.note(f"{'Tutucu' if i == len(rest) - 1 else 'Takım sapı'} parçaya değiyor: takımı en az {math.ceil(deep * 10) / 10:g} mm daha uzun bağlayın veya daha uzun takım seçin")

    def run(self):
        self.KINDS[self.op["k"]](self)
        self.path.end()
        if not self.path.moves:
            raise ValueError("Bu değerlerle takım yolu çıkmadı")
        self.held()
        return self.path


class Stack:
    """A formed tool dropped on the part: the round end of a tapered ball exactly, the rest as discs that hold it."""

    def __init__(self, mill, a, floor):
        d, M = num(mill.tool, "tipd") / 2, mill.mesh
        ball = d if d and abs(mill.shape[0][1]) < 1e-9 and mill.shape[1][1] > 1e-9 else 0.0
        self.floor, self.parts = floor, [(0.0, Dropper(M.tris, M.n, ball + a, ball + a, floor))] if ball else []
        for h0, _h1, w in mill.discs(0.0, 30):
            if not ball or w > ball + 1e-6:
                self.parts.append((h0, Dropper(M.tris, M.n, w + a, min(a, w), floor)))

    def __call__(self, P):
        return np.max([q(P) - h for h, q in self.parts], axis=0).clip(self.floor)


def near_inside(poly, m):
    """A point just inside the outline of a region."""
    g = poly.buffer(-min(0.05, math.sqrt(poly.area) / 20))
    return shapely.boundary(g).interpolate(0) if not g.is_empty else m


def joined(curves):
    """Picked curves joined end to end: [(line, height)]. Curves at different heights stay apart."""
    by = {}
    for c in curves:
        if np.ptp(c[:, 2]) > 1e-3:
            raise ValueError("Seçilen kenar aynı yükseklikte kalmıyor")
        by.setdefault(round(float(c[0, 2]), 3), []).append(LineString(np.round(c[:, :2], 5)))
    out = []
    for z, L in sorted(by.items(), reverse=True):
        g = shapely.line_merge(shapely.MultiLineString(L)) if len(L) > 1 else L[0]
        out += [(q, z) for q in lines(g)]
    return out


def short(rows):
    """A short round through holes: always the nearest next, then crossings taken out."""
    P = np.array([(h["x"], h["y"]) for h in rows])
    order, left = [int(np.argmin(P.sum(1)))], set(range(len(P)))
    left.discard(order[0])
    while left:
        k = min(left, key=lambda i: math.dist(P[order[-1]], P[i]))
        order.append(k)
        left.discard(k)
    n, d = len(order), lambda i, j: math.dist(P[order[i]], P[order[j]])
    for _ in range(20 if n < 300 else 0):
        better = False
        for i in range(n - 2):
            for j in range(i + 2, n):
                now = d(i, i + 1) + (d(j, j + 1) if j + 1 < n else 0)
                new = d(i, j) + (d(i + 1, j + 1) if j + 1 < n else 0)
                if new < now - 1e-9:
                    order[i + 1:j + 1] = order[i + 1:j + 1][::-1]
                    better = True
        if not better:
            break
    return [rows[i] for i in order]
