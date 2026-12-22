"""Work on triangle meshes, such as scans and STL files: checking, mending, thinning out, smoothing, cutting, surface
textures, and the way from a solid to a mesh and back. A mesh is V (points) and T (three point numbers for each triangle).
"""
import heapq
import math

import cadquery as cq
import numpy as np
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace, BRepBuilderAPI_Sewing
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.gp import gp_Pnt
from scipy import sparse
from scipy.sparse.csgraph import connected_components

import features
from kernel import Frame, solid

MOST = 2_000_000  # triangles


def welded(positions, tol=None):
    """V, T from a flat list of corners; corners in the same place become one point."""
    P = np.asarray(positions, float).reshape(-1, 3)
    if len(P) < 3:
        raise ValueError("Mesh boş")
    if len(P) > 3 * MOST:
        raise ValueError(f"Mesh çok büyük; en çok {MOST} üçgen işlenebilir")
    size = float(np.linalg.norm(P.max(0) - P.min(0))) or 1.0
    q = np.round((P - P.min(0)) / (tol or size * 1e-6)).astype(np.int64)
    _, first, back = np.unique(q, axis=0, return_index=True, return_inverse=True)
    T = np.reshape(back, (-1, 3))
    ok = (T[:, 0] != T[:, 1]) & (T[:, 1] != T[:, 2]) & (T[:, 2] != T[:, 0])
    return P[first], T[ok]


def flat(V, T):
    return np.round(V[T].reshape(-1), 5).tolist()


def normals(V, T):
    return np.cross(V[T[:, 1]] - V[T[:, 0]], V[T[:, 2]] - V[T[:, 0]])


def sides(T):
    """Every side of every triangle: (from, to, triangle)."""
    E = np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]])
    return E, np.tile(np.arange(len(T)), 3)


def volume(V, T):
    return float(np.einsum("ij,ij->i", V[T[:, 0]], np.cross(V[T[:, 1]], V[T[:, 2]])).sum() / 6)


def info(V, T):
    E, _ = sides(T)
    _, n = np.unique(np.sort(E, 1), axis=0, return_counts=True)
    open_, wild = int((n == 1).sum()), int((n > 2).sum())
    g = sparse.coo_matrix((np.ones(len(E)), (E[:, 0], E[:, 1])), shape=(len(V), len(V)))
    used = np.unique(T)
    _, lab = connected_components(g, directed=False)
    _, m = np.unique(E, axis=0, return_counts=True)
    return {"triangles": len(T), "points": len(used), "open": open_, "wild": wild, "turned": int((m > 1).sum()), "shells": len(np.unique(lab[used])),
            "area": round(float(np.linalg.norm(normals(V, T), axis=1).sum() / 2), 3), "volume": round(abs(volume(V, T)), 3) if not open_ and not wild else None,
            "bbox": np.round(np.concatenate([V[used].min(0), V[used].max(0)]), 4).tolist()}


# ---------- mending ----------

def turned_alike(V, T):
    """Neighbouring triangles go round the same way, and closed shells look outward."""
    E, own = sides(T)
    key = np.sort(E, 1)
    order = np.lexsort((key[:, 1], key[:, 0]))
    k, near = key[order], [[] for _ in T]
    for i in range(len(order) - 1):
        a, b = order[i], order[i + 1]
        if (k[i] == k[i + 1]).all() and (i + 2 >= len(order) or (k[i + 2] != k[i]).any()) and (i == 0 or (k[i - 1] != k[i]).any()):
            same = E[a, 0] == E[b, 0]
            near[own[a]].append((own[b], same))
            near[own[b]].append((own[a], same))
    T, flip, shell = T.copy(), np.full(len(T), -1), np.zeros(len(T), int)
    n = 0
    for s in range(len(T)):
        if flip[s] >= 0:
            continue
        flip[s], todo, n = 0, [s], n + 1
        while todo:
            t = todo.pop()
            shell[t] = n
            for o, same in near[t]:
                if flip[o] < 0:
                    flip[o] = flip[t] ^ int(same)
                    todo.append(o)
    T[flip == 1] = T[flip == 1][:, ::-1]
    for s in range(1, n + 1):
        own_ = shell == s
        if volume(V, T[own_]) < 0:
            T[own_] = T[own_][:, ::-1]
    return T


def holes(T):
    """Rings of points round the openings."""
    E, _ = sides(T)
    key = np.sort(E, 1)
    _, inv, n = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    step = {}
    for a, b in E[n[np.reshape(inv, -1)] == 1]:
        step.setdefault(int(b), []).append(int(a))  # the other way round, so that the filling fits
    rings = []
    while step:
        start = next(iter(step))
        ring, at = [start], start
        while at in step:
            nxt = step[at].pop()
            if not step[at]:
                del step[at]
            if nxt == start:
                rings.append(ring)
                break
            if nxt in ring:  # a point that two openings share
                i = ring.index(nxt)
                rings.append(ring[i:])
                ring = ring[:i + 1]
            else:
                ring.append(nxt)
            at = nxt
    return [r for r in rings if len(r) > 2]


def filled(V, ring):
    """Triangles across a ring of points, corner by corner, the best shaped first."""
    P = V[ring]
    c = P.mean(0)
    n = np.cross(P - c, np.roll(P, -1, 0) - c).sum(0)
    n = n / (np.linalg.norm(n) or 1)
    u = np.cross(n, [1, 0, 0] if abs(n[0]) < 0.9 else [0, 1, 0])
    u = u / np.linalg.norm(u)
    Q, left, out = np.stack([(P - c) @ u, (P - c) @ np.cross(n, u)], 1), list(range(len(ring))), []
    area = lambda a, b, c_: (Q[b][0] - Q[a][0]) * (Q[c_][1] - Q[a][1]) - (Q[b][1] - Q[a][1]) * (Q[c_][0] - Q[a][0])  # noqa: E731
    while len(left) > 3:
        best = None
        for i in range(len(left)):
            a, b, d = left[i - 1], left[i], left[(i + 1) % len(left)]
            s = area(a, b, d)
            if s <= 1e-14:
                continue
            if any(area(a, b, o) > 0 and area(b, d, o) > 0 and area(d, a, o) > 0 for o in left if o not in (a, b, d)):
                continue
            q = s / (np.sum((Q[a] - Q[b]) ** 2) + np.sum((Q[b] - Q[d]) ** 2) + np.sum((Q[d] - Q[a]) ** 2))
            if best is None or q > best[0]:
                best = (q, i)
            if len(left) > 300:
                break
        i = best[1] if best else 0
        out.append((ring[left[i - 1]], ring[left[i]], ring[left[(i + 1) % len(left)]]))
        left.pop(i)
    return [*out, tuple(ring[i] for i in left)]


def repair(V, T, p):
    keep = np.linalg.norm(normals(V, T), axis=1) > 1e-14
    T = T[keep]
    _, one = np.unique(np.sort(T, 1), axis=0, return_index=True)
    T = turned_alike(V, T[np.sort(one)])
    most, new = int(p.get("most") or 2000), []
    for r in holes(T):
        if len(r) <= most:
            new += filled(V, r)
    return V, turned_alike(V, np.concatenate([T, np.array(new, int)])) if new else T


# ---------- fewer, smoother, finer ----------

def reduce(V, T, p):
    """Takes out points where they matter least until the wanted share is left (Garland and Heckbert's error quadrics)."""
    want = max(4, int(round(len(T) * min(100.0, max(0.1, float(p.get("keep", 50)))) / 100)))
    if len(T) > 300_000:
        raise ValueError("Sadeleştirme en çok 300 000 üçgenle çalışır")
    N = normals(V, T)
    A = np.linalg.norm(N, axis=1, keepdims=True)
    N = N / np.where(A > 0, A, 1)
    D = -np.einsum("ij,ij->i", N, V[T[:, 0]])[:, None]
    pl = np.concatenate([N, D], 1)
    K = np.einsum("ij,ik->ijk", pl, pl) * A[:, :, None]
    Q = np.zeros((len(V), 4, 4))
    for k in range(3):
        np.add.at(Q, T[:, k], K)
    E, own = sides(T)
    key = np.sort(E, 1)
    uniq, inv, n = np.unique(key, axis=0, return_inverse=True, return_counts=True)
    for i in np.nonzero(n[np.reshape(inv, -1)] == 1)[0]:  # an open rim keeps its place
        a, b = E[i]
        w = np.cross(V[b] - V[a], N[own[i]])
        w = w / (np.linalg.norm(w) or 1)
        q = np.append(w, -w @ V[a])
        q = np.outer(q, q) * 100 * np.sum((V[b] - V[a]) ** 2)
        Q[a] += q
        Q[b] += q
    # plain numbers from here on: small numpy arrays would be several times slower
    P, tri, alive = V.tolist(), T.tolist(), [True] * len(T)
    Q = [tuple(q[(0, 0, 0, 0, 1, 1, 1, 2, 2, 3), (0, 1, 2, 3, 1, 2, 3, 2, 3, 3)].tolist()) for q in Q]
    round_, stamp = [set() for _ in P], [0] * len(P)
    for i, t in enumerate(tri):
        for a in t:
            round_[a].add(i)

    def worth(q, x, y, z):
        a, b, c, d, e, f, g, h, i, j = q
        return a * x * x + 2 * b * x * y + 2 * c * x * z + 2 * d * x + e * y * y + 2 * f * y * z + 2 * g * y + h * z * z + 2 * i * z + j

    def cost(m, n):
        q = tuple(map(float.__add__, Q[m], Q[n]))
        a, b, c, d, e, f, g, h, i, _ = q
        p, r = P[m], P[n]
        gap = (p[0] - r[0]) ** 2 + (p[1] - r[1]) ** 2 + (p[2] - r[2]) ** 2
        mid = ((p[0] + r[0]) / 2, (p[1] + r[1]) / 2, (p[2] + r[2]) / 2)
        A, B, C = e * h - f * f, c * f - b * h, b * f - c * e
        det = a * A + b * B + c * C
        if abs(det) > 1e-9 * max(a, e, h, 1e-300) ** 3:
            D, E_, F = a * h - c * c, b * c - a * f, a * e - b * b
            at = (-(A * d + B * g + C * i) / det, -(B * d + D * g + E_ * i) / det, -(C * d + E_ * g + F * i) / det)
            if (at[0] - mid[0]) ** 2 + (at[1] - mid[1]) ** 2 + (at[2] - mid[2]) ** 2 <= 4 * gap:
                return worth(q, *at) + 1e-9 * gap, at
        w, at = min((worth(q, *x), x) for x in (tuple(p), tuple(r), mid))
        return w + 1e-9 * gap, at

    def across(p, q, r):
        ax, ay, az, bx, by, bz = q[0] - p[0], q[1] - p[1], q[2] - p[2], r[0] - p[0], r[1] - p[1], r[2] - p[2]
        return ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx

    def folds(a, b, x, both):
        for i in (round_[a] ^ round_[b]) - both:
            t = tri[i]
            m = across(P[t[0]], P[t[1]], P[t[2]])
            n = across(*(x if c == a or c == b else P[c] for c in t))
            if m[0] * n[0] + m[1] * n[1] + m[2] * n[2] <= 0.1 * math.sqrt((m[0] ** 2 + m[1] ** 2 + m[2] ** 2) * (n[0] ** 2 + n[1] ** 2 + n[2] ** 2)):
                return True
        return False

    heap = [(*cost(a, b), a, b, 0, 0) for a, b in uniq.tolist()]
    heapq.heapify(heap)
    left = len(tri)
    while left > want and heap:
        _, x, a, b, sa, sb = heapq.heappop(heap)
        if sa != stamp[a] or sb != stamp[b]:
            continue
        both = round_[a] & round_[b]
        near_a, near_b = {c for i in round_[a] for c in tri[i]}, {c for i in round_[b] for c in tri[i]}
        if len(near_a & near_b) - 2 != len(both) or folds(a, b, x, both):  # the surface would close on itself or fold over
            continue
        for i in both:
            alive[i] = False
            for c in tri[i]:
                round_[c].discard(i)
        left -= len(both)
        for i in round_[b]:
            tri[i] = [a if c == b else c for c in tri[i]]
        round_[a] |= round_[b]
        round_[b] = set()
        P[a], Q[a] = x, tuple(map(float.__add__, Q[a], Q[b]))
        stamp[a] += 1
        stamp[b] = -1
        for c in (near_a | near_b) - {a, b}:
            if round_[c]:
                heapq.heappush(heap, (*cost(a, c), a, c, stamp[a], stamp[c]))
    return np.array(P), np.array([t for t, ok in zip(tri, alive) if ok])


def smooth(V, T, p):
    """Evens out bumps without shrinking the whole (Taubin). An open rim stays, and no point goes further than "most"."""
    n, rows = len(V), []
    for k in range(3):  # cotangent weights: what is flat already stays as it is, however uneven its triangles are
        a, b, c = T[:, k], T[:, (k + 1) % 3], T[:, (k + 2) % 3]
        u, v = V[b] - V[a], V[c] - V[a]
        w = np.clip(np.einsum("ij,ij->i", u, v) / np.maximum(np.linalg.norm(np.cross(u, v), axis=1), 1e-30), 1e-3, 1e3)
        rows += [(b, c, w), (c, b, w)]
    i, j, w = (np.concatenate(q) for q in zip(*rows))
    W = sparse.coo_matrix((w, (i, j)), shape=(n, n)).tocsr()
    deg = np.asarray(W.sum(1)).ravel()
    W = sparse.diags(1 / np.where(deg > 0, deg, 1)) @ W
    still = deg == 0
    for r in holes(T):
        still[r] = True
    most = float(p.get("most") or 0) or float(np.linalg.norm(V.max(0) - V.min(0))) / 100
    X, k = V.copy(), 0.1 + 0.55 * min(1.0, max(0.0, float(p.get("force", 50)) / 100))
    for _ in range(max(1, min(200, int(p.get("rounds", 10))))):
        for f in (k, -k / (1 - 0.1 * k)):
            d = (W @ X - X) * f
            d[still] = 0
            d += X - V
            X = V + d * np.minimum(1, most / np.maximum(np.linalg.norm(d, axis=1, keepdims=True), 1e-30))
    return X, T


def facing(N, way):
    """Which of these directions are within 30 degrees of the given one; all of them when none is given."""
    if not way:
        return np.ones(len(N))
    d = np.asarray(way, float)
    return (N @ (d / np.linalg.norm(d)) > math.cos(math.radians(30)) * np.linalg.norm(N, axis=1)).astype(float)


def refine(V, T, p):
    """Halves the longest sides until none is longer than the size; with "dir" only those that face that way."""
    size = float(p.get("size") or 0)
    if size <= 0:
        raise ValueError("Kenar boyu sıfırdan büyük olmalı")
    while True:
        E = np.sort(sides(T)[0], 1)
        own = facing(normals(V, T), p.get("dir"))
        L = np.linalg.norm(V[E[:, 0]] - V[E[:, 1]], axis=1) * np.tile(own, 3)
        if L.max() <= size:
            return V, T
        if len(T) * 2 > MOST / 2:
            raise ValueError("Bu kenar boyu çok fazla üçgen çıkarır; daha büyük bir değer verin")
        uniq, inv = np.unique(E, axis=0, return_inverse=True)
        inv = np.reshape(inv, -1)
        here = np.bincount(inv, np.tile(own, 3)) > 0
        long = here & (np.linalg.norm(V[uniq[:, 0]] - V[uniq[:, 1]], axis=1) > size)
        mid = np.full(len(uniq), -1)
        mid[long] = len(V) + np.arange(long.sum())
        V = np.concatenate([V, (V[uniq[long, 0]] + V[uniq[long, 1]]) / 2])
        n = len(T)
        M = np.stack([mid[inv[:n]], mid[inv[n:2 * n]], mid[inv[2 * n:]]], 1)
        a, b, c = T.T
        x, y, z = M.T
        k = (x >= 0) * 1 + (y >= 0) * 2 + (z >= 0) * 4
        R = [T[k == 0]]
        s = lambda m, *t: R.append(np.stack([q[m] for q in t], 1))  # noqa: E731,B023
        m = k == 7
        s(m, a, x, z), s(m, x, b, y), s(m, z, y, c), s(m, x, y, z)
        for one, (a_, b_, c_, x_) in ((1, (a, b, c, x)), (2, (b, c, a, y)), (4, (c, a, b, z))):
            m = k == one
            s(m, a_, x_, c_), s(m, x_, b_, c_)
        for two, (a_, b_, c_, x_, y_) in ((3, (a, b, c, x, y)), (6, (b, c, a, y, z)), (5, (c, a, b, z, x))):
            m = k == two
            s(m, x_, b_, y_), s(m, a_, x_, y_), s(m, a_, y_, c_)
        T = np.concatenate(R)


def point_normals(V, T):
    N = np.zeros_like(V)
    n = normals(V, T)
    for k in range(3):
        np.add.at(N, T[:, k], n)
    L = np.linalg.norm(N, axis=1, keepdims=True)
    return N / np.where(L > 0, L, 1)


def texture(V, T, p):
    """Raises a pattern on the surface: dots, waves, knurls or a sanded look."""
    kind, step, h = p.get("kind", "dots"), float(p.get("step") or 4), float(p.get("h") or 0.5)
    if step <= 0:
        raise ValueError("Desen aralığı sıfırdan büyük olmalı")
    size = max(step / (6 if kind != "sand" else 2), 1e-3)
    V, T = refine(V, T, {"size": size, "dir": p.get("dir")})
    N = point_normals(V, T)

    def pattern(u, v):
        if kind == "waves":
            return 0.5 + 0.5 * np.sin(2 * math.pi * u / step)
        if kind == "knurl":
            tri = lambda t: 1 - 2 * np.abs(t / step - np.floor(t / step + 0.5))  # noqa: E731
            return np.minimum(tri((u + v) / 2 ** 0.5), tri((u - v) / 2 ** 0.5))
        row = np.floor(v / (step * 0.75 ** 0.5) + 0.5)
        d = np.hypot((u + (row % 2) * step / 2 + step / 2) % step - step / 2, v - row * step * 0.75 ** 0.5)
        return np.sqrt(np.clip(1 - (d / (step * 0.38)) ** 2, 0, 1))

    if kind == "sand":
        k = np.random.default_rng(1).random(len(V))
    else:  # seen from the side that a place faces most, blended between sides
        w = np.abs(N) ** 8
        w /= w.sum(1, keepdims=True)
        k = sum(w[:, i] * pattern(V[:, (i + 1) % 3], V[:, (i + 2) % 3]) for i in range(3))
    # Only what faces this way moves, and its rim stays where it is
    keep, on = np.ones(len(V)), facing(normals(V, T), p.get("dir")) > 0
    keep[T[~on].ravel()] = 0
    return V + N * (k * h * keep)[:, None], T


# ---------- cutting ----------

def frame_of(p):
    F = p["frame"]
    return np.array(F["o"], float), np.array(F["n"], float), np.array(F["x"], float), np.array(F["y"], float)


def crossed(V, T, o, n):
    """Where a plane meets the mesh: [(p, q)], with the solid on the left seen against n."""
    s = (V - o) @ n
    s = np.where(np.abs(s) < 1e-9 * (np.abs(s).max() or 1), 1e-9 * (np.abs(s).max() or 1), s)
    t = T[(s[T] > 0).any(1) & (s[T] < 0).any(1)]
    out = []
    for a, b, c in t:
        for i, j, k in ((a, b, c), (b, c, a), (c, a, b)):
            if (s[i] > 0) != (s[j] > 0) and (s[i] > 0) != (s[k] > 0):
                P = [V[min(i, m)] + (V[max(i, m)] - V[min(i, m)]) * (s[min(i, m)] / (s[min(i, m)] - s[max(i, m)])) for m in (j, k)]
                out.append(P if s[i] > 0 else P[::-1])
                break
    return out


def chained(S, size):
    """Lines joined to rings and open rows."""
    if not S:
        return []
    P = np.array(S).reshape(-1, 3)
    q = np.round(P / (size * 1e-7)).astype(np.int64)
    _, first, back = np.unique(q, axis=0, return_index=True, return_inverse=True)
    back, nxt = np.reshape(back, (-1, 2)), {}
    for a, b in back:
        if a != b:
            nxt.setdefault(int(a), []).append(int(b))
    rows, enter = [], {b for a in nxt.values() for b in a}
    while nxt:
        a = next((k for k in nxt if k not in enter), next(iter(nxt)))
        row = [a]
        while row[-1] in nxt:
            L = nxt[row[-1]]
            b = L.pop()
            if not L:
                del nxt[row[-1]]
            row.append(b)
            if b == a:
                break
        rows.append(([P[first[i]] for i in row], len(row) > 3 and row[0] == row[-1]))
    return rows


def cut(V, T, p):
    """Keeps what lies in front of a plane; the opening is closed again."""
    o, n, x, y = frame_of(p)
    if p.get("flip"):
        n, y = -n, -y
    s = (V - o) @ n
    top = np.abs(s).max() or 1
    s = np.where(np.abs(s) < 1e-9 * top, 1e-9 * top, s)
    if not (s > 0).any() or not (s < 0).any():
        raise ValueError("Düzlem mesh gövdesini kesmiyor")
    up = s[T] > 0
    n_up, new, W, seen = up.sum(1), [T[up.all(1)]], list(V), {}

    def at(i, j):
        k = (min(i, j), max(i, j))
        if k not in seen:
            seen[k] = len(W)
            W.append(V[k[0]] + (V[k[1]] - V[k[0]]) * (s[k[0]] / (s[k[0]] - s[k[1]])))
        return seen[k]
    extra = []
    for t, u, c in zip(T[(n_up > 0) & (n_up < 3)], up[(n_up > 0) & (n_up < 3)], n_up[(n_up > 0) & (n_up < 3)]):
        k = int(np.nonzero(u if c == 1 else ~u)[0][0])
        a, b, d = (int(t[(k + m) % 3]) for m in range(3))
        if c == 1:
            extra.append((a, at(a, b), at(a, d)))
        else:
            extra += [(at(a, b), b, d), (at(a, b), d, at(a, d))]
    V2, T2 = np.array(W), np.concatenate([*new, np.array(extra, int)]) if extra else new[0]
    if p.get("cap", 1):
        size = float(np.linalg.norm(V.max(0) - V.min(0)))
        rings = [r for r, shut in chained(crossed(V, T, o, n), size) if shut]
        if rings:
            fr = Frame(tuple(o), tuple(n), tuple(x))
            C = [{"id": f"{i}.{k}", "t": "line", "p1": list(fr.local(cq.Vector(*a))[:2]), "p2": list(fr.local(cq.Vector(*b))[:2])} for i, r in enumerate(rings) for k, (a, b) in enumerate(zip(r, r[1:])) if np.linalg.norm(a - b) > size * 1e-7]
            for outer, inner in features.loops({"curves": C}):
                P, t = features.placed(cq.Face.makeFromWires(outer, inner), fr).tessellate(size)
                P, t = np.array([q.toTuple() for q in P]), np.array(t)
                if (normals(P, t) @ n).sum() > 0:
                    t = t[:, ::-1]
                T2, V2 = np.concatenate([T2, t + len(V2)]), np.concatenate([V2, P])
    return welded(V2[T2])


def section(V, T, p):
    """The outline that a plane cuts out of the mesh, as points on the plane: [(points, closed)]"""
    o, n, x, y = frame_of(p)
    size, tol = float(np.linalg.norm(V.max(0) - V.min(0))), float(p.get("tol") or 0.05)
    out = []
    for r, shut in chained(crossed(V, T, o, n), size):
        P = np.array(r) - o
        P = np.stack([P @ x, P @ y], 1)
        P = thinned(P, tol, shut)
        if len(P) > (2 if shut else 1):
            out.append({"pts": np.round(P[:-1] if shut else P, 5).tolist(), "closed": shut})
    if not out:
        raise ValueError("Düzlem mesh gövdesini kesmiyor")
    return out


def thinned(P, tol, shut):
    """Leaves out points that lie on the line between others (Douglas and Peucker)."""
    if shut:  # begin at a corner
        P = np.roll(P[:-1], -int(np.argmax(np.linalg.norm(P - P.mean(0), axis=1))), 0)
        P = np.concatenate([P, P[:1]])
        k = int(np.argmax(np.linalg.norm(P - P[0], axis=1)))
        return np.concatenate([thinned(P[:k + 1], tol, False)[:-1], thinned(P[k:], tol, False)]) if 0 < k < len(P) - 1 else P
    keep, todo = np.zeros(len(P), bool), [(0, len(P) - 1)]
    keep[[0, -1]] = True
    while todo:
        i, j = todo.pop()
        if j - i < 2:
            continue
        d = P[j] - P[i]
        L = np.linalg.norm(d)
        q = P[i + 1:j] - P[i]
        off = np.abs(q[:, 0] * d[1] - q[:, 1] * d[0]) / L if L > 1e-12 else np.linalg.norm(q, axis=1)
        k = int(np.argmax(off))
        if off[k] > tol:
            keep[i + 1 + k] = True
            todo += [(i, i + 1 + k), (i + 1 + k, j)]
    return P[keep]


# ---------- solids ----------

def to_solid(V, T, p):
    """A body whose flat faces are one face each; a shell when the mesh is open."""
    if len(T) > 30_000:
        raise ValueError(f"{len(T)} üçgen katıya çevrilemez; önce MESHSADELESTIR ile 30 000'in altına indirin")
    sew = BRepBuilderAPI_Sewing(1e-6 * float(np.linalg.norm(V.max(0) - V.min(0))) + 1e-7)
    for t in T:
        w = BRepBuilderAPI_MakePolygon(*(gp_Pnt(*map(float, V[i])) for i in t), True)
        f = BRepBuilderAPI_MakeFace(w.Wire(), True) if w.IsDone() else None
        if f is not None and f.IsDone():
            sew.Add(f.Face())
    sew.Perform()
    shells = cq.Shape.cast(sew.SewedShape()).Shells()
    if not shells:
        raise ValueError("Mesh katıya çevrilemedi")
    whole = [cq.Shape.cast(solid(cq.Solid.makeSolid(s).wrapped)) if s.wrapped.Closed() else s for s in shells]
    u = ShapeUpgrade_UnifySameDomain(whole[0].wrapped if len(whole) == 1 else cq.Compound.makeCompound(whole).wrapped, True, True, False)
    u.SetAngularTolerance(math.radians(float(p.get("angle") or 0.5)))
    u.SetLinearTolerance(1e-4)
    u.Build()
    s = cq.Shape.cast(u.Shape())
    return s if s.isValid() else whole[0] if len(whole) == 1 else cq.Compound.makeCompound(whole)


OPS = {"repair": repair, "reduce": reduce, "smooth": smooth, "refine": refine, "texture": texture, "cut": cut}


def work(op, positions, p):
    V, T = welded(positions, p.get("tol"))
    if op == "info":
        return {"info": info(V, T)}
    if op == "section":
        return {"lines": section(V, T, p)}
    if op == "solid":
        s = to_solid(V, T, p)
        return {"shape": s, "closed": bool(s.Solids())}
    if op == "parts":
        lab = connected_components(sparse.coo_matrix((np.ones(3 * len(T)), sides(T)[0].T), shape=(len(V), len(V))), directed=False)[1][T[:, 0]]
        n = np.unique(lab)
        if len(n) > 200:
            raise ValueError(f"Mesh {len(n)} ayrı parçadan oluşuyor; önce onarın")
        return {"parts": [flat(V, T[lab == k]) for k in n]}
    if op not in OPS:
        raise ValueError(f"Bilinmeyen mesh işlemi: {op}")
    V, T = OPS[op](V, T, p)
    if not len(T):
        raise ValueError("Geriye hiçbir şey kalmıyor")
    return {"positions": flat(V, T), "info": info(V, T)}
