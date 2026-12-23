"""How low the tip of a round tool can go over triangles (the drop cutter method), exact for flat, ball and bull nose tools."""
import math

import numpy as np
from numba import njit, prange


@njit
def _h(d, a, rc):
    """Height of the tool's underside above its tip, at distance d from its axis."""
    if d <= a or rc <= 0.0:
        return 0.0
    q = rc * rc - (d - a) * (d - a)
    return rc - math.sqrt(q) if q > 0.0 else rc


@njit
def _edge(px, py, a, b, R, rc, best):
    m = max(a[2], b[2])
    if m <= best:
        return best
    dx, dy = b[0] - a[0], b[1] - a[1]
    L2 = dx * dx + dy * dy
    flat = R - rc
    if L2 < 1e-18:
        d = math.hypot(px - a[0], py - a[1])
        return max(best, m - _h(d, flat, rc)) if d <= R else best
    t0 = ((px - a[0]) * dx + (py - a[1]) * dy) / L2
    ex, ey = a[0] + t0 * dx - px, a[1] + t0 * dy - py
    d2 = ex * ex + ey * ey
    if d2 > R * R:
        return best
    w = math.sqrt((R * R - d2) / L2)
    lo, hi = max(0.0, t0 - w), min(1.0, t0 + w)
    if lo > hi:
        return best
    dz = b[2] - a[2]
    if rc <= 0.0:
        return max(best, a[2] + dz * (hi if dz > 0 else lo))
    for _ in range(40):  # the gap is a hollow curve along the edge, so its best place can be closed in on
        if (hi - lo) * (hi - lo) * L2 < 1e-10:
            break
        p, q = lo + (hi - lo) * 0.382, lo + (hi - lo) * 0.618
        fp = a[2] + dz * p - _h(math.sqrt(d2 + (p - t0) * (p - t0) * L2), flat, rc)
        fq = a[2] + dz * q - _h(math.sqrt(d2 + (q - t0) * (q - t0) * L2), flat, rc)
        if fp < fq:
            lo = p
        else:
            hi = q
    t = (lo + hi) / 2
    return max(best, a[2] + dz * t - _h(math.sqrt(d2 + (t - t0) * (t - t0) * L2), flat, rc))


@njit
def _facet(px, py, t, n, R, rc, best):
    if n[2] < 1e-6:
        return best
    s = math.hypot(n[0], n[1])
    cx, cy = px, py
    if s > 1e-9:
        k = (R - rc + rc * s) / s
        cx, cy = px - n[0] * k, py - n[1] * k
    sign = 0
    for i in range(3):
        j = (i + 1) % 3
        c = (t[j, 0] - t[i, 0]) * (cy - t[i, 1]) - (t[j, 1] - t[i, 1]) * (cx - t[i, 0])
        if c > 1e-12:
            if sign < 0:
                return best
            sign = 1
        elif c < -1e-12:
            if sign > 0:
                return best
            sign = -1
    z = t[0, 2] - (n[0] * (cx - t[0, 0]) + n[1] * (cy - t[0, 1])) / n[2]
    return max(best, z - rc * (1.0 - n[2]))


@njit
def _cells(T, x0, y0, c, nx, ny, R):
    m = T.shape[0]
    box = np.empty((m, 4), np.int64)
    count = np.zeros(nx * ny + 1, np.int64)
    for k in range(m):
        box[k, 0] = max(0, int((T[k, :, 0].min() - R - x0) / c))
        box[k, 1] = min(nx - 1, int((T[k, :, 0].max() + R - x0) / c))
        box[k, 2] = max(0, int((T[k, :, 1].min() - R - y0) / c))
        box[k, 3] = min(ny - 1, int((T[k, :, 1].max() + R - y0) / c))
        for i in range(box[k, 0], box[k, 1] + 1):
            for j in range(box[k, 2], box[k, 3] + 1):
                count[i * ny + j + 1] += 1
    at = np.cumsum(count)
    lst, fill = np.empty(at[-1], np.int64), at[:-1].copy()
    for k in range(m):
        for i in range(box[k, 0], box[k, 1] + 1):
            for j in range(box[k, 2], box[k, 3] + 1):
                q = i * ny + j
                lst[fill[q]] = k
                fill[q] += 1
    return at, lst


@njit(parallel=True)
def _drop(P, T, N, at, lst, x0, y0, c, nx, ny, R, rc, floor):
    out = np.full(P.shape[0], floor)
    for i in prange(P.shape[0]):
        px, py, best = P[i, 0], P[i, 1], floor
        ix, iy = int((px - x0) / c), int((py - y0) / c)
        if ix < 0 or iy < 0 or ix >= nx or iy >= ny:
            continue
        q = ix * ny + iy
        for u in range(at[q], at[q + 1]):
            k = lst[u]
            t = T[k]
            if max(t[0, 2], t[1, 2], t[2, 2]) <= best:
                continue
            best = _facet(px, py, t, N[k], R, rc, best)
            for e in range(3):
                best = _edge(px, py, t[e], t[(e + 1) % 3], R, rc, best)
        out[i] = best
    return out


class Dropper:
    """tris: (n, 3, 3), R: tool radius, rc: corner radius (R: ball, 0: flat), floor: height where there is nothing below"""

    def __init__(self, tris, normals, R, rc, floor):
        m = normals[:, 2] > -1e-6
        self.T, self.N = np.ascontiguousarray(tris[m]), np.ascontiguousarray(normals[m])
        self.R, self.rc, self.floor = float(R), float(min(rc, R)), float(floor)
        lo, hi = self.T.reshape(-1, 3).min(0) - R - 1e-6, self.T.reshape(-1, 3).max(0) + R + 1e-6
        self.c = float(max(R / 2, math.sqrt((hi[0] - lo[0]) * (hi[1] - lo[1]) / 250000)))
        self.x0, self.y0 = float(lo[0]), float(lo[1])
        self.nx, self.ny = int((hi[0] - lo[0]) / self.c) + 1, int((hi[1] - lo[1]) / self.c) + 1
        self.at, self.lst = _cells(self.T, self.x0, self.y0, self.c, self.nx, self.ny, self.R)

    def __call__(self, P):
        P = np.ascontiguousarray(np.asarray(P, float).reshape(-1, 2))
        return _drop(P, self.T, self.N, self.at, self.lst, self.x0, self.y0, self.c, self.nx, self.ny, self.R, self.rc, self.floor)


def along(drop, A, B, step, tol):
    """The tool dropped along the straight line from A to B: points close enough together to follow the surface within tol."""
    A, B = np.asarray(A, float), np.asarray(B, float)
    n = max(1, math.ceil(math.dist(A, B) / step))
    t = np.linspace(0, 1, n + 1)
    at = lambda t: drop(A + np.outer(t, B - A))  # noqa: E731
    z = at(t)
    L = math.dist(A, B)
    for _ in range(10):  # halve wherever the straight piece leaves the surface
        m = (t[1:] + t[:-1]) / 2
        off = np.ones(len(m), bool) if _ == 0 else todo
        off = off & ((t[1:] - t[:-1]) * L > 2e-3)
        if not off.any():
            break
        zm = at(m[off])
        bad = np.abs(zm - ((z[1:] + z[:-1]) / 2)[off]) > tol / 2
        k = np.flatnonzero(off)[bad]
        if not len(k):
            break
        t, z = np.insert(t, k + 1, m[k]), np.insert(z, k + 1, zm[bad])
        todo = np.zeros(len(t) - 1, bool)
        now = k + np.arange(len(k))
        todo[now] = todo[now + 1] = True
    return thin(np.c_[A + np.outer(t, B - A), z], tol / 2)


def thin(P, tol):
    """Leaves out points that the straight line past them does not miss by more than tol."""
    keep, stack = np.zeros(len(P), bool), [(0, len(P) - 1)]
    keep[0] = keep[-1] = True
    while stack:
        i, j = stack.pop()
        if j - i < 2:
            continue
        d = P[j] - P[i]
        L = np.linalg.norm(d)
        Q = P[i + 1:j] - P[i]
        e = np.linalg.norm(Q - np.outer(Q @ d / (L * L), d), axis=1) if L > 1e-12 else np.linalg.norm(Q, axis=1)
        k = int(e.argmax())
        if e[k] > tol:
            keep[i + 1 + k] = True
            stack += [(i, i + 1 + k), (i + 1 + k, j)]
    return P[keep]
