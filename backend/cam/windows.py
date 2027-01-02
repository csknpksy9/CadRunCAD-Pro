"""Openings that go right through a wall: no floor, only walls that stand all around. Seen along their own direction."""
import math

import numpy as np
import shapely

from kernel import mesh as picture

from .geom import polys

SIDE = 1e-3  # how far a wall may lean: the picture of a rounded one does a little
BAND = 2e-3


def along(d):
    """Axes with z along d, as rows"""
    d = np.array(d, float) / np.linalg.norm(d)
    x = np.cross(d, np.eye(3)[np.argmin(np.abs(d))])
    x /= np.linalg.norm(x)
    return np.array([x, np.cross(d, x), d])


def hit(P, T, above):
    """The heights at which the triangles lie over (or, above False, under) points: [(n,) arrays of the nearest], inf where nothing is"""
    a, b, c = T[:, 0], T[:, 1], T[:, 2]
    det = (b[:, 0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (b[:, 1] - a[:, 1])
    ok = np.abs(det) > 1e-10
    a, b, c, det, out = a[ok], b[ok], c[ok], det[ok], []
    for p in P:
        u = ((p[0] - a[:, 0]) * (c[:, 1] - a[:, 1]) - (c[:, 0] - a[:, 0]) * (p[1] - a[:, 1])) / det
        v = ((b[:, 0] - a[:, 0]) * (p[1] - a[:, 1]) - (p[0] - a[:, 0]) * (b[:, 1] - a[:, 1])) / det
        m = (u >= 0) & (v >= 0) & (u + v <= 1)
        h = (a[m, 2] + u[m] * (b[m, 2] - a[m, 2]) + v[m] * (c[m, 2] - a[m, 2]) - p[2]) * (1 if above else -1)
        h = h[h > 1e-4]
        out.append(h.min() if len(h) else np.inf)
    return np.array(out)


def joined_walls(P, own, walls):
    """Walls that meet in an upright edge, one group after the other"""
    at, boss = {}, {int(k): int(k) for k in walls}

    def root(k):
        while boss[k] != k:
            k = boss[k]
        return k
    for k in walls:
        V = P[own == k].reshape(-1, 3)
        for g in range(3):  # three nets, each a third of a mesh further: what lies within 1e-3 shares a mesh of one of them
            K = np.floor(V[:, :2] / 4e-3 + g / 3).astype(np.int64)
            i = np.lexsort((K[:, 1], K[:, 0]))
            first = np.r_[0, np.flatnonzero((np.diff(K[i], axis=0) != 0).any(1)) + 1]
            lo, hi = np.minimum.reduceat(V[i, 2], first), np.maximum.reduceat(V[i, 2], first)
            for m in np.flatnonzero(hi - lo > 1e-3):
                key, a, b = (g, *K[i[first[m]]].tolist()), float(lo[m]), float(hi[m])
                for j, c, d in at.get(key, []):
                    if min(b, d) - max(a, c) > 1e-3:
                        boss[root(int(k))] = root(j)
                at.setdefault(key, []).append((int(k), a, b))
    out = {}
    for k in boss:
        out.setdefault(root(k), []).append(k)
    return list(out.values())


def trace(P, n, own, ks):
    """Upright walls looked at from above, as lines: [((x, y), (x, y))], each once"""
    S = set()
    for k in ks:
        V, u = np.round(P[own == k][:, :, :2], 4) + 0.0, n[own == k]
        if np.ptp(u, axis=0).max() < 1e-6:  # a flat wall is one line
            Q = V.reshape(-1, 2)
            t = Q @ (-u[0][1], u[0][0])
            L = [(Q[t.argmin()], Q[t.argmax()])]
        else:
            L = [max(((q[i], q[(i + 1) % 3]) for i in range(3)), key=lambda e: math.dist(*e)) for q in V]
        S |= {tuple(sorted((tuple(map(float, a)), tuple(map(float, b))))) for a, b in L if math.dist(a, b) > 1e-4}
    return sorted(S)


def banded(S):
    """Lines as a thin band, which closes where rounded corners and flat walls are cut up differently"""
    return shapely.union_all(shapely.buffer([shapely.LineString(q) for q in S], BAND, cap_style="square"))


def opening(P, n, own, ks):
    """The region between walls looked at from above, or None where they do not close around one"""
    S = trace(P, n, own, ks)
    G = [shapely.Polygon(r) for q in polys(banded(S)) for r in q.interiors] if S else []
    return max(G, key=lambda g: g.area).buffer(BAND, join_style="mitre").simplify(1e-4) if G else None


def windows(M, R=None, skip=()):
    """R: the axes to look along. → [{ks, g: region, z0, z1, gap: room below, far: it is nearer from the other side, back: open there too}]"""
    P, n = (M.tris, M.n) if R is None else (M.tris @ R.T, M.n @ R.T)
    lean = np.zeros(len(M.faces))
    np.maximum.at(lean, M.own, np.abs(n[:, 2]))
    here = np.unique(M.own)
    walls = [int(k) for k in here if lean[k] < SIDE and k not in skip]
    out = []
    for ks in joined_walls(P, M.own, walls):
        m = np.isin(M.own, ks)
        g = opening(P, n, M.own, ks)
        if g is None or g.area < 0.05:
            continue
        V, u = P[m], n[m]
        area = np.linalg.norm(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]), axis=1)
        # the walls look into the region, not out of it
        big = np.argsort(-area)[:24]
        if not shapely.contains_xy(g, *(V[big].mean(1)[:, :2] + u[big][:, :2] * min(0.01, 0.05 * math.sqrt(g.area))).T).all():
            continue
        z0, z1 = float(V[:, :, 2].min()), float(V[:, :, 2].max())
        near = g.buffer(-0.02 * math.sqrt(g.area))
        near = g if near.is_empty else near
        x0, y0, x1, y1 = near.bounds
        X, Y = np.meshgrid(np.linspace(x0, x1, 9), np.linspace(y0, y1, 9))
        Q = [(p.x, p.y) for p in [near.representative_point()]] + [(x, y) for x, y in zip(X.ravel(), Y.ravel()) if shapely.contains_xy(near, x, y)]
        box = P[:, :, :2]
        T = P[(box.max(1) >= (x0, y0)).all(1) & (box.min(1) <= (x1, y1)).all(1) & (np.abs(n[:, 2]) > SIDE)]
        top, low = [(x, y, z0) for x, y in Q], [(x, y, z1) for x, y in Q]
        if np.isfinite(hit(top, T, True)).any():
            continue  # something stands over it, or it has a floor
        below = hit([(x, y, z0 + 2e-3) for x, y in Q], T, False).min()  # a floor lies at z0 itself
        # from which side the walls around it are nearer
        r = max(5.0, math.sqrt(g.area))
        b = g.bounds
        W = P[(box.max(1) >= (b[0] - r, b[1] - r)).all(1) & (box.min(1) <= (b[2] + r, b[3] + r)).all(1)][:, :, 2]
        back = not np.isfinite(hit(low, T, False)).any()
        if below < 0.3:
            continue
        out.append({"ks": sorted(ks), "g": g, "z0": z0, "z1": z1, "gap": float(min(below, 1e3)), "back": back, "far": bool(back and W.max() - z1 > z0 - W.min() + 1)})
    return out


def whole(job):
    """Hollow cylinders that go more than half way round: holes, never walls of a window"""
    M, out, L = job.mesh, set(), []  # two halves of one hole count together
    for k, (o, d, r, a, b) in job.hollow().items():
        V = M.tris[M.own == k]
        area = (np.linalg.norm(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]), axis=1) / 2).sum()
        q = next((q for q in L if abs(q[2] - r) < 5e-3 and abs(abs(q[1] @ d) - 1) < 1e-9 and np.linalg.norm(q[0] - o) < 1e-2 and np.abs(np.sort((q[3:5] if q[1] @ d > 0 else (-q[4], -q[3]))) - (a, b)).max() < 5e-3), None)
        if q is None:
            L.append([o, d, r, a, b, 0.0, []])
            q = L[-1]
        q[5] += area
        q[6].append(k)
    for _, _, r, a, b, area, ks in L:
        if b - a > 1e-6 and area / (2 * math.pi * r * (b - a)) > 0.55:
            out.update(ks)
    return out


def seen(job):
    """The windows that are open towards the tool, kept."""
    if job.windows is None:
        job.windows = windows(job.mesh, skip=whole(job))
    return job.windows


def ways(job):
    """The directions in which windows go through the part: [(direction, name that gives it, face or None, its windows)]"""
    M, no, cand = job.mesh, whole(job), []

    def add(d, k, mid=None):
        d = np.array(d, float) / np.linalg.norm(d)
        q = next((q for q in cand if abs(q["d"] @ d) > 1 - 1e-7), None)
        if q is None:
            cand.append({"d": d, "k": k, "mid": mid, "n": 1})
        else:
            q["n"] += 1
            if q["k"] is None:
                q["k"] = k
    for k, (_, d, *_r) in job.hollow().items():
        if k not in no:
            add(d, k)
            cand_of = next(q for q in cand if abs(q["d"] @ (d / np.linalg.norm(d))) > 1 - 1e-7)
            cand_of["n"] += 3  # a rounded corner says enough
    # sharp corners: where two flat faces meet
    flat = [int(k) for k in np.unique(M.own) if np.ptp(M.n[M.own == k], axis=0).max() < 1e-6]
    edge = {}
    for k in flat:
        t = np.round(M.tris[M.own == k], 4)
        for q in t:
            for i in range(3):
                e = tuple(sorted((tuple(q[i] + 0.0), tuple(q[(i + 1) % 3] + 0.0))))
                edge.setdefault(e, set()).add(k)
    for (a, b), ks in edge.items():
        if len(ks) == 2 and math.dist(a, b) > 0.05:
            j, k = ks
            nj, nk = M.n[M.own == j][0], M.n[M.own == k][0]
            c = M.tris[M.own == k].reshape(-1, 3).mean(0)
            if abs(nj @ nk) < 1 - 1e-6 and nj @ (c - np.array(a)) > 1e-6:  # an inner corner
                add(np.array(b) - a, None, (np.array(a) + b) / 2)
    out = []
    for q in sorted(cand, key=lambda q: -q["n"])[:60]:
        if q["n"] < 3:
            continue
        for s in (1.0, -1.0):
            L = windows(M, along(q["d"] * s), no)
            if L:
                out.append((q["d"] * s, q["k"], q["mid"], L))
    return out


def edge_ref(job, mid):
    """The lasting name of the edge with this middle (in the coordinates of the setup)"""
    T, best = job.mesh.T, None
    for b in job.bodies.values():
        for g in picture(b)["edgeGroups"]:
            if g.get("p") and None not in g["e"]:
                d = math.dist(T[:, :3] @ np.array(g["p"]) + T[:, 3], mid)
                if best is None or d < best[0]:
                    best = d, {k: g[k] for k in ("e", "i", "n", "p")}
    return best[1] if best and best[0] < 0.01 else None
