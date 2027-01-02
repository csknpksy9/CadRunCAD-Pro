"""Bolts that clamp parts together: found from the holes they go through, tightened first, then loaded with the model.

A bolt is a beam between two flat rings, the seats of its head and nut, or a ring and the thread in the last hole. Its shank
does not touch the wall of the hole, so forces across it go through the friction between the parts and the bending of the bolt.
"""
import math

import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder
from OCP.TopAbs import TopAbs_EDGE, TopAbs_REVERSED
from OCP.TopExp import TopExp_Explorer
from OCP.TopoDS import TopoDS

import fem

# thread: pitch of the coarse series (ISO 261) and width across flats of a hexagon head (ISO 4014/4017), which is about its seat
SIZES = {3: (0.5, 5.5), 4: (0.7, 7), 5: (0.8, 8), 6: (1, 10), 8: (1.25, 13), 10: (1.5, 16), 12: (1.75, 18), 14: (2, 21), 16: (2, 24), 18: (2.5, 27), 20: (2.5, 30), 22: (2.5, 34), 24: (3, 36),
         27: (3, 41), 30: (3.5, 46), 33: (3.5, 50), 36: (4, 55), 42: (4.5, 65), 48: (5, 75)}
USUAL = (3, 4, 5, 6, 8, 10, 12, 16, 20, 24, 30, 36, 42, 48)
YIELD = {"4.6": 240, "5.6": 300, "5.8": 400, "6.8": 480, "8.8": 640, "10.9": 900, "12.9": 1080, "A2-70": 450, "A4-80": 600}  # MPa


class Bolt:
    pass


def holes(model):
    """The round holes of the model: [(point on the axis, axis, radius, from, to)] with the places measured along the axis."""
    out = []
    for i in range(1, model.faces.Extent() + 1):
        f = TopoDS.Face_s(model.faces.FindKey(i))
        s = BRepAdaptor_Surface(f)
        if s.GetType() != GeomAbs_Cylinder:
            continue
        c = s.Cylinder()
        inward = (f.Orientation() == TopAbs_REVERSED) == c.Position().Direct()
        if not inward:
            continue
        p, d = c.Axis().Location(), c.Axis().Direction()
        p, d = np.array([p.X(), p.Y(), p.Z()]), np.array([d.X(), d.Y(), d.Z()])
        z, e = [], TopExp_Explorer(f, TopAbs_EDGE)
        while e.More():
            k = BRepAdaptor_Curve(TopoDS.Edge_s(e.Current()))
            a, b = k.FirstParameter(), k.LastParameter()
            z += [(np.array([q.X(), q.Y(), q.Z()]) - p) @ d for q in (k.Value(a + (b - a) * j / 4) for j in range(5))]
            e.Next()
        out.append((i, p, d, c.Radius(), min(z), max(z)))
    return out


def find(case):
    """The bolts of the study with all that follows from the shape of the parts."""
    from simulate import num
    out, all_holes = [], None
    for it in case.study.get("bolts") or []:
        name = it.get("name", "Cıvata")
        all_holes = holes(case.model) if all_holes is None else all_holes
        picked = {q for r in it.get("refs") or [] for q in (case.model.faces_for(r) if r.get("f") else [])}
        mine = [h for h in all_holes if h[0] in picked]
        if not mine:
            raise ValueError(f"{name}: cıvatanın geçtiği deliğin silindirik yüzünü seçin")
        done = []
        for _, p, d, r, _, _ in mine:
            if any(np.linalg.norm(np.cross(p - q, e)) < 1e-2 and abs(d @ e) > 1 - 1e-6 for q, e in done):
                continue
            done.append((p, d))
            b = Bolt()
            b.item, b.name, b.p, b.dir, b.number = it, name, p, d, len(done)
            b.d = num(it, "d")
            if not b.d > 0:
                b.d = max([q for q in USUAL if q < 2 * r - 1e-3], default=0)
                if not b.d:
                    raise ValueError(f"{name}: bu deliğe uyan metrik cıvata yok; çapı elle verin")
            line = [(z0 * s + (q - p) @ d, z1 * s + (q - p) @ d, R) for _, q, e, R, z0, z1 in all_holes for s in (1 if e @ d > 0 else -1,)
                    if abs(e @ d) > 1 - 1e-6 and np.linalg.norm(np.cross(q - p, d)) < 0.02 * b.d and 0.75 * b.d <= 2 * R <= 1.4 * b.d]
            line = sorted((min(a, c), max(a, c), R) for a, c, R in line)
            here = next(k for k, q in enumerate(line) if abs(q[2] - r) < 1e-6)
            first = last = here
            while last + 1 < len(line) and line[last + 1][0] - max(q[1] for q in line[first:last + 1]) < 2 * b.d:
                last += 1
            while first and line[first][0] - max(q[1] for q in line[:first]) < 2 * b.d:
                first -= 1
            line = line[first:last + 1]
            lo, hi = line[0][0], max(q[1] for q in line)
            thread = [q for q in line if 2 * q[2] < b.d - 1e-3]
            flip = bool(it.get("flip"))
            if thread and len(thread) < len(line):
                flip = min(q[0] for q in thread) > min(q[0] for q in line if q not in thread)  # the head is away from the thread
            elif thread:
                raise ValueError(f"{name}: M{b.d:g} cıvata seçilen delikten geçmiyor")
            # along the bolt from its head to its end
            b.out = -d if flip else d
            if flip:
                lo, hi = -hi, -lo
                thread = [(-q[1], -q[0], q[2]) for q in thread]
            b.head = hi
            b.thread = None
            if thread:
                top = max(q[1] for q in thread)
                deep = min(b.d, top - min(q[0] for q in thread))
                b.thread, b.tail, b.hole = (top - deep, top), top - deep / 2, thread[0][2]
            else:
                b.tail = lo
            b.wide = num(it, "dw") or SIZES.get(round(b.d), (0, 1.5 * b.d))[1]
            b.pitch = SIZES.get(round(b.d), (0.15 * b.d, 0))[0]
            b.across = b.d - 0.9382 * b.pitch  # diameter of the stress area
            b.area = math.pi / 4 * b.across ** 2
            b.body = b.d if it.get("shank") else b.across  # what gives: a smooth shank, or the thread all along
            b.yields = YIELD.get(str(it.get("cls") or "8.8"), 640)
            how = it.get("how") or "part"
            if how == "force":
                b.force = num(it, "v")
            elif how == "torque":
                b.force = num(it, "torque") * 1000 / ((num(it, "k") or 0.2) * b.d)  # N·m
            else:
                b.force = num(it, "part", 70) / 100 * b.yields * b.area
            if b.force < 0:
                raise ValueError(f"{name}: ön yük eksi olamaz")
            if b.head - b.tail < 0.2 * b.d:
                raise ValueError(f"{name}: cıvatanın sıktığı kalınlık bulunamadı")
            b.faces = sorted({q[0] for q in all_holes if np.linalg.norm(np.cross(q[1] - p, d)) < 0.02 * b.d and abs(q[2] @ d) > 1 - 1e-6})
            b.wall = 2 * r
            b.label = name if len(mine) == 1 else f"{name}, {b.number}. delik"
            out.append(b)
    return out


class Bolts:
    """The bolts of a model in the equations. Each has four nodes of its own: where its head and its end are, and how they turn
    (angle times the diameter, so that all unknowns are lengths)."""

    def __init__(self, case, bolts):
        m = case.mesh
        self.bolts, self.n = bolts, len(m.X)
        P, dA = fem.on_faces(m.X, m.tri)
        size = np.linalg.norm(dA, axis=2)
        n = dA / np.maximum(size, 1e-300)[..., None]
        E = case.per_element("E", "elastisite modülü")[m.tri_el]
        self.sets, self.blocks, self.frame, own = [], [], [], []
        for k, b in enumerate(bolts):
            z = (P - b.p) @ b.out
            r = np.linalg.norm(P - b.p - z[..., None] * b.out, axis=2)
            at = self.n + 4 * k
            for end, (ref, way) in enumerate(((b.head, 1), (b.tail, -1))):
                if end and b.thread:
                    w = (np.abs(r - b.hole) < 0.03 * b.d) & (z > b.thread[0] - 1e-6) & (z < b.thread[1] + 1e-6)
                    want = math.pi * 2 * b.hole * (b.thread[1] - b.thread[0])
                else:
                    flat = (n @ b.out * way > 0.999) & (r < b.wide / 2)
                    up = (z - ref) * way
                    flat &= (up > -1e-3) & (up < 0.35 * b.d)
                    if flat.any():
                        flat &= up < up[flat].min() + 1e-3
                        ref += way * up[flat].min()
                    w, want = flat, math.pi / 4 * (b.wide ** 2 - b.wall ** 2)
                got = float((size * w).sum())
                if got < 0.35 * want:
                    raise ValueError(f"{b.label}: {'cıvatanın vidalandığı diş' if end and b.thread else 'cıvata başının oturduğu düz yüz' if not end else 'somunun oturduğu düz yüz'} bulunamadı veya çok dar. Deliği, çapı ve baş genişliğini denetleyin")
                rows = np.flatnonzero(w.any(1))
                at2 = at + 2 * end
                own += [b.p + ref * b.out, b.p + ref * b.out]
                arm = P[rows] - own[-1]
                # how far the seat moves away from the ring under the head
                B = np.zeros((len(rows), 7, 3, 8, 3))
                B[..., :6, :] = fem.TRI_N[None, :, None, :, None] * np.eye(3)[None, None, :, None, :]
                B[..., 6, :] = -np.eye(3)
                x, y, h = np.moveaxis(arm, 2, 0) / b.d
                o = np.zeros_like(x)
                B[..., 7, :] = np.stack([np.stack([o, -h, y], -1), np.stack([h, o, -x], -1), np.stack([-y, x, o], -1)], -2)
                B = B.reshape(len(rows), 7, 3, 24)
                stiff = 10 * E[rows][:, None] / m.info["size"] * size[rows] * w[rows]
                self.sets.append(np.hstack([m.tri[rows], np.broadcast_to([at2, at2 + 1], (len(rows), 2))]))
                self.blocks.append(np.einsum("tqia,tqib,tq->tab", B, B, stiff, optimize=True).reshape(-1, 8, 3, 8, 3).swapaxes(2, 3))
                if end:
                    b.tail = ref
                else:
                    b.head = ref
            # the shank, somewhat longer than what it clamps, for the give of head, nut and thread (VDI 2230)
            L, e = b.head - b.tail, num_of(b.item, "E", 210000.0)
            k_ = L / (L + 0.5 * b.d + (0.5 if b.thread else 0.9) * b.d)
            area, inertia = math.pi / 4 * b.body ** 2 * k_, math.pi / 64 * b.body ** 4 * k_
            from beams import bar
            K = bar(e, e / 2.6, area, inertia, inertia, 2 * inertia, 0.9 * area, 0.9 * area, L)
            b.pull = K[0, 0]
            K[np.ix_([0, 6], [0, 6])] = 0
            x = -b.out  # from the head on
            y = np.cross(x, np.eye(3)[np.argmin(np.abs(x))])
            y /= np.linalg.norm(y)
            R = np.stack([x, y, np.cross(x, y)])
            b.turn = np.zeros((12, 12))
            for q in range(4):
                b.turn[3 * q:3 * q + 3, 3 * q:3 * q + 3] = R / (b.d if q % 2 else 1)
            b.bend = K
            b.at = np.arange(at, at + 4)
        self.sets.append(np.array([b.at for b in bolts]))
        self.own = np.array(own)
        self.turns = np.concatenate([b.at[[1, 3]] for b in bolts]), np.repeat([b.d for b in bolts], 2)
        self.base = np.stack([b.turn.T @ b.bend @ b.turn for b in bolts])
        self.axial = np.zeros((len(bolts), 12))
        for a, b in zip(self.axial, bolts):  # how much longer it gets
            a[:3], a[6:9] = b.out, -b.out
        self.length = np.zeros(len(bolts))
        self.locked, self.share, self.first = False, 1.0, 0

    def edges(self):
        """Pairs of nodes that the bolts join."""
        return np.concatenate([S[:, [0, k]] for S in self.sets for k in range(1, S.shape[1])])

    def tension(self, u):
        F = np.array([b.force for b in self.bolts]) * self.share
        if self.locked:
            F = F + np.array([b.pull for b in self.bolts]) * (np.einsum("ba,ba->b", self.axial, u[self.sets[-1]].reshape(-1, 12)) - self.length)
        return F

    def look(self, u, pat, data):
        """Adds their stiffness to data. → forces at the nodes"""
        out, first = np.zeros_like(u), self.first
        for i, (S, K) in enumerate(zip(self.sets, self.blocks)):
            np.add.at(out, S.ravel(), np.einsum("tabij,tbj->tai", K, u[S]).reshape(-1, 3))
            if data is not None:
                pat.add(data, first + i, K)
        S, K = self.sets[-1], self.base
        if self.locked:
            K = K + np.array([b.pull for b in self.bolts])[:, None, None] * self.axial[:, :, None] * self.axial[:, None, :]
        f = np.einsum("bij,bj->bi", self.base, u[S].reshape(-1, 12)) + self.tension(u)[:, None] * self.axial
        np.add.at(out, S.ravel(), f.reshape(-1, 3))
        if data is not None:
            pat.add(data, first + len(self.blocks), K.reshape(-1, 4, 3, 4, 3).swapaxes(2, 3))
        return out

    def lock(self, u):
        """The nuts stop turning: from here on the bolts give only as they stretch."""
        self.length = np.einsum("ba,ba->b", self.axial, u[self.sets[-1]].reshape(-1, 12))
        self.locked, self.share = True, 1.0

    def results(self, u):
        out = []
        for b, N in zip(self.bolts, self.tension(u)):
            f = b.bend @ b.turn @ u[b.at].ravel()
            shear = float(np.hypot(f[1], f[2]))
            M = float(max(np.hypot(f[4], f[5]), np.hypot(f[10], f[11])))
            s = N / b.area + 32 * M / math.pi / b.across ** 3
            vm = math.sqrt(s * s + 3 * (4 / 3 * shear / b.area) ** 2)
            out.append({"id": b.item.get("id"), "name": b.label, "d": b.d, "pre": b.force, "n": float(N), "v": shear, "m": M, "vm": vm, "fos": b.yields / max(vm, 1e-9), "tap": bool(b.thread), "grip": float(b.head - b.tail)})
        return out


def num_of(p, k, d):
    try:
        return float(p.get(k) or d)
    except (TypeError, ValueError):
        return d
