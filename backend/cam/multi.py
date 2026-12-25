"""Paths in which a turning axis moves together with the others: around a cylinder (4 axes) and over a surface with a leaning
tool (5 axes). The first kind is written as places of the tip; the tool always points at the axis. The second as
[5, x, y, z, i, j, k, f]: the tip, the direction from the tip to the holder, the feed."""
import math

import numpy as np

from .drop import Dropper, thin
from .mill import Mill, more, num


class Round:
    """The part unrolled around an axis: s along it, a the angle, h the height above the axis."""

    def __init__(self, mill):
        ax = mill.op.get("axis") or {"k": "z"}
        self.m, self.c = mill, np.array(ax.get("c") or (0, 0, 0), float)
        # the axis, the direction of angle 0, and the one of 90 degrees
        self.s, self.u, self.v = {"z": np.eye(3)[[2, 0, 1]], "x": np.array([[1, 0, 0], [0, 0, 1], [0, -1, 0]]), "y": np.array([[0, 1, 0], [0, 0, 1], [1, 0, 0]])}[ax["k"]].astype(float)
        T = mill.mesh.tris - self.c
        self.S, self.U, self.V, self.N = T @ self.s, T @ self.u, T @ self.v, mill.mesh.n
        self.far = float(np.hypot(self.U, self.V).max())
        b = mill.job.box
        P = np.array([(x, y, z) for x in (b[0], b[3]) for y in (b[1], b[4]) for z in (b[2], b[5])]) - self.c
        self.raw = float(max(abs(b[0]), abs(b[3]))) if mill.job.kind == "turn" and ax["k"] == "z" else float(np.hypot(P @ self.u, P @ self.v).max())
        self.clear = max(self.far, self.raw) + 5

    def at(self, s, a, h):
        return self.c + self.s * s + (self.u * math.cos(a) + self.v * math.sin(a)) * h

    def heights(self, a, S, floor, allow):
        """How near to the axis the tip can go at an angle, for places along the axis."""
        m, c, s = self.m, math.cos(a), math.sin(a)
        up, side = self.U * c + self.V * s, self.V * c - self.U * s
        r = m.r + allow
        on = (side.min(1) <= r) & (side.max(1) >= -r) & (up.max(1) > floor)
        if not on.any():
            return np.full(len(S), floor)
        T = np.stack([self.S[on], side[on], up[on]], 2)
        T = T[:, ::-1] if np.dot(np.cross(self.s, self.v), self.u) < 0 else T
        n = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0])
        L = np.linalg.norm(n, axis=1)
        T, n = T[L > 1e-14], n[L > 1e-14] / L[L > 1e-14][:, None]
        if not (n[:, 2] > -1e-6).any():
            return np.full(len(S), floor)
        return np.maximum(Dropper(T, n, r, m.rc + allow if m.rc else 0, floor - allow)(np.c_[S, np.zeros(len(S))]) + allow, floor)

    def span(self):
        """The stretch along the axis: of the picked faces, of the part, or as it was typed."""
        F = self.m.faces()
        S = self.S[np.isin(self.m.mesh.own, F)] if F else self.S
        lo, hi = float(S.min()), float(S.max())
        return num(self.m.op, "z0", lo), num(self.m.op, "z1", hi)

    # ---------- moves ----------
    def rapid(self, s, a, h):
        self.m.path.moves.append([0, *(round(float(q), 4) for q in self.at(s, a, h))])

    def feed(self, s, a, h, f):
        self.m.path.moves.append([1, *(round(float(q), 4) for q in self.at(s, a, h)), round(f, 4)])

    def begin(self, s, a):
        self.rapid(s, a, self.clear)

    def swing(self, s, a0, a1):
        """Around the part, clear of it, in steps that stay outside."""
        n = max(1, math.ceil(abs(a1 - a0) / 0.15))
        for i in range(1, n + 1):
            self.rapid(s, a0 + (a1 - a0) * i / n, self.clear)


def rotary(m):
    """Mills all around the axis with the tool pointing at it: rings one beside the other, or lines along the axis."""
    if m.shape or m.under:
        raise ValueError("Döner yüzey için küresel, köşe radyüslü veya parmak freze seçin")
    W, op = Round(m), m.op
    z0, z1 = W.span()
    if z1 - z0 < 1e-3:
        raise ValueError("Eksen boyunca işlenecek uzunluk yok; sınırları denetleyin")
    ae, floor = more(op, "ae", 0.5, "Yana paso"), max(0.05, num(op, "rmin", 0.05))
    a0, a1 = math.radians(num(op, "a0")), math.radians(num(op, "a1", 360))
    whole, p, f = abs(a1 - a0) >= 2 * math.pi - 1e-6, m.path, m.f
    along = op.get("pattern") == "along"
    if along:
        n = max(3, math.ceil(abs(a1 - a0) * max(W.far, 1) / ae))
        A = a0 + (a1 - a0) * np.arange(n if whole else n + 1) / n
        S = np.linspace(z0, z1, max(2, math.ceil((z1 - z0) / max(0.1, min(0.5, m.r / 6))) + 1))
    else:
        n = max(12, math.ceil(abs(a1 - a0) / min(math.radians(3), 2 * math.acos(1 - min(0.5, num(op, "tol", 0.01) / max(W.far, 1))))))
        A = a0 + (a1 - a0) * np.arange(n + 1) / n
        S = np.linspace(z0, z1, max(2, math.ceil((z1 - z0) / ae) + 1))
    if len(A) * len(S) > 1_500_000:
        raise ValueError("Bu yana paso bu parça için çok küçük; yol milyonlarca noktaya çıkıyor")
    H = np.array([W.heights(a, S, floor, m.allow) for a in A])
    if H.max() <= floor + 1e-6:
        raise ValueError("Bu aralıkta eksenin çevresinde malzeme yok")
    ap, start = num(op, "ap"), num(op, "d0") / 2 or W.raw
    lv = [0.0]  # one pass on the finished shape, or layers down to it
    if ap > 0 and start > H.min():
        k = math.ceil((start - H.min()) / ap - 1e-6)
        lv = [H.min() + (start - H.min()) * (1 - (i + 1) / k) for i in range(k)]
    hi, first = math.inf, True
    for z in lv:
        G = np.maximum(H, z)
        if first:
            W.begin(S[-1], A[0])
        else:
            W.rapid(*was, W.clear)
            W.swing(was[0], was[1], A[0])
            W.rapid(S[-1], A[0], W.clear)
        if along:
            for j, a in enumerate(A):
                Q = thin(np.c_[S, np.zeros(len(S)), G[j]], 0.003)
                Q = Q[::-1] if j % 2 == 0 else Q
                if j == 0:
                    W.rapid(Q[0][0], a, max(min(hi, W.raw) + 1, Q[0][2] + 1))
                for s, _, h in Q:
                    W.feed(s, a, h, m.fz if p.moves[-1][0] == 0 else f)
            was = (float(Q[-1][0]), float(A[-1]))
        else:
            for i, s in enumerate(S[::-1]):
                g = G[:, len(S) - 1 - i]
                back = not whole and i % 2
                L = range(len(A) - 1, -1, -1) if back else range(len(A))
                if i == 0:
                    W.rapid(s, A[0], max(min(hi, W.raw) + 1, g[0] + 1))
                keep = np.zeros(len(A), bool)
                keep[[0, -1]] = True  # points in the middle of a round stretch are not needed closer than 6 degrees
                step = max(1, int(math.radians(6) / max(abs(A[1] - A[0]), 1e-9)))
                keep[::step] = True
                keep[1:-1] |= np.abs(g[2:] - 2 * g[1:-1] + g[:-2]) > 5e-4
                if np.ptp(g) > 0.012:
                    keep[:] = True
                for j in L:
                    if keep[j]:
                        W.feed(s, A[j], g[j], m.fz if p.moves[-1][0] == 0 else f)
            was = (float(S[0]), float(A[0] if not whole and len(S) % 2 == 0 else A[-1]))
        hi, first = z + (ap or 0), False
    W.rapid(*was, W.clear)
    p.note("Simülasyon bu işlemi göstermez; takım yolunu ekranda ve ilk seferde parçasız denetleyin")


def rline(m):
    """Along picked edges or a sketch lying on a round face, the tool pointing at the axis: oil grooves, cams, writing."""
    from .geom import LineString, lines
    import shapely
    C = m.curves()
    if not C:
        raise ValueError("Yuvarlak yüz üzerindeki kenarları veya taslağı seçin")
    W, op, depth = Round(m), m.op, num(m.op, "depth", 0.5)
    # joined end to end
    L = [np.round(c, 4) for c in C]
    joined = lines(shapely.line_merge(shapely.MultiLineString([LineString(c) for c in L]))) if len(L) > 1 else [LineString(L[0])]
    was = None
    for q in joined:
        P = np.array(q.coords) - W.c
        if P.shape[1] < 3:
            P = np.c_[P, np.full(len(P), L[0][0][2])]
        s, a, h = P @ W.s, np.unwrap(np.arctan2(P @ W.v, P @ W.u)), np.hypot(P @ W.u, P @ W.v)
        if h.min() < 0.05:
            raise ValueError("Seçilen çizgi dönme ekseninden geçiyor; takım orada yön bulamaz")
        n = max(1, math.ceil(depth / more(op, "ap", max(depth, 0.01), "Paso derinliği") - 1e-6))
        if was is None:
            W.begin(s[0], a[0])
        else:
            a = a - 2 * math.pi * round((a[0] - was[1]) / (2 * math.pi))
            W.swing(was[0], was[1], a[0])
            W.rapid(s[0], a[0], W.clear)
        for i in range(n):
            d, way = depth * (i + 1) / n, slice(None, None, -1 if i % 2 else 1)
            Q = list(zip(s[way], a[way], h[way] - d))
            if i == 0:
                W.rapid(Q[0][0], Q[0][1], h[0] + 1)
            W.feed(*Q[0], m.fz)
            for k in Q[1:]:
                W.feed(*k, m.f)
            was = (float(Q[-1][0]), float(Q[-1][1]))
        W.rapid(*was, W.clear)
    m.path.note("Simülasyon bu işlemi göstermez; takım yolunu ekranda ve ilk seferde parçasız denetleyin")


def five(m):
    """Rows over a surface with a ball tool that leans towards the normal of the surface, so that it cuts with its flank and not
    with its standing tip, and a short tool reaches steep walls. The ball stays where the upright tool would have it."""
    if m.rc != m.r or m.shape:
        raise ValueError("5 eksen yüzey finişi küresel freze ister")
    m.parallel()
    most, r = math.radians(min(80.0, max(1.0, num(m.op, "tilt", 30)))), m.r
    drop, a = m.dropper()
    floor = m.bottom() - 1e-6
    body = [(max(0.1, r * 0.98), r * 1.05, num(m.tool, "l", 5 * r))] + [(q[0], max(q[1], r * 1.05), q[2]) for q in m.tool.get("rest") or []]
    droppers = [(w, z0, z1, Dropper(m.mesh.tris, m.mesh.n, w, 0, floor - 1e3)) for w, z0, z1 in body]
    out, moves, i, worst = [], m.path.moves, 0, False
    while i < len(moves):
        if moves[i][0] != 1:
            out.append(moves[i])
            i += 1
            continue
        j = i
        while j < len(moves) and moves[j][0] == 1:
            j += 1
        run = np.array([q[1:4] for q in moves[i:j]], float)
        F = [q[4] for q in moves[i:j]]
        # long straight pieces in parts, so that the axis can follow
        P, G = [run[0]], [F[0]]
        for p, q, f in zip(run, run[1:], F[1:]):
            n = max(1, math.ceil(np.linalg.norm(q - p) / max(0.5, r / 2)))
            P += [p + (q - p) * k / n for k in range(1, n + 1)]
            G += [f] * n
        P = np.array(P)
        e = max(0.05, r * 0.05)
        H = [drop(P[:, :2] + np.array(d) * e) for d in ((1, 0), (-1, 0), (0, 1), (0, -1))]
        N = np.c_[(H[1] - H[0]) / (2 * e), (H[3] - H[2]) / (2 * e), np.ones(len(P))]
        N /= np.linalg.norm(N, axis=1)[:, None]
        ang = np.arccos(np.clip(N[:, 2], -1, 1))
        lean = np.minimum(ang, most)
        flat = np.hypot(N[:, 0], N[:, 1])
        D = np.where(flat[:, None] > 1e-6, N[:, :2] / np.maximum(flat, 1e-9)[:, None], 0) * np.tan(lean)[:, None]
        k = min(len(P), 9)  # evened out, so that the axes turn calmly
        if k > 2:
            w = np.ones(k) / k
            D = np.c_[tuple(np.convolve(np.pad(D[:, c], k // 2, mode="edge"), w, "valid")[:len(P)] for c in (0, 1))]
        C = P + [0, 0, r]
        for _ in range(8):  # upright again wherever the shank or the holder would touch
            A = np.c_[D, np.ones(len(P))]
            A /= np.linalg.norm(A, axis=1)[:, None]
            hit = np.zeros(len(P), bool)
            for w, z0, z1, q in droppers:
                for t in np.linspace(z0, z1, 6):
                    X = C + A * (t - r)
                    slack = w * np.sqrt(np.maximum(0, 1 - A[:, 2] ** 2))
                    hit |= q(X[:, :2]) > X[:, 2] - slack + 0.02
            if not hit.any():
                break
            near = np.convolve(hit, np.ones(5), "same") > 0
            D[near] *= 0.5 if _ < 6 else 0.0
            worst = True
        T = C - A * r
        lift = P[0] + [0, 0, 2]
        out.append([1, *(round(float(v), 4) for v in lift), G[0]])
        Q = thin(np.c_[T, A * 20], 0.002)  # what lies on one line with an even turn needs no point
        for i, (p, d) in enumerate(zip(Q[:, :3], Q[:, 3:] / 20)):
            f = G[0] if i == 0 else G[-1]
            out.append([5, *(round(float(v), 4) for v in p), *(round(float(v), 6) for v in d), round(float(f), 4)])
        end = P[-1] + [0, 0, 2]
        out.append([5, *(round(float(v), 4) for v in end), 0.0, 0.0, 1.0, round(float(G[-1]), 4)])
        i = j
    m.path.moves = out
    if worst:
        m.path.note("Takım sapı duvara yaklaşan yerlerde takım dikleştirildi")


Mill.KINDS.update({"rotary": rotary, "rline": rline, "five": five})
