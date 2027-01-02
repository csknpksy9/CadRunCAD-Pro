"""What the clampings made so far can not reach, and from which side a further clamping would reach it.

Every face is looked at in a few places. A place is reached when a straight line from it towards a tool of the clamping stays clear
of the part, of the chuck and of what holds the part; round places also when a turning tool gets there. The size of the tools is not
looked at: a face that is seen but too narrow for its tool is no reason for another clamping."""
import math

import numpy as np
import shapely

import cad_engine

from . import hold, holes, machine
from .geom import Point

FLAT = 1e-6
MOST = 10  # places on one face


def places(job):
    """(points a little off the surface, normals, share of the area, number of the face)"""
    M = job.mesh
    T = M.tris
    area = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1) / 2
    P, N, A, K = [], [], [], []
    rng = np.random.default_rng(1)
    for k in np.unique(M.own):
        i = np.flatnonzero(M.own == k)
        a = area[i]
        if a.sum() < 1e-3:
            continue
        # places spread evenly over the area, the same ones every time
        n = min(MOST, max(4, len(i)))
        j = i[np.searchsorted(np.cumsum(a) / a.sum(), (np.arange(n) + 0.5) / n).clip(0, len(i) - 1)]
        w = rng.dirichlet((2, 2, 2), n)
        P.append((T[j] * w[:, :, None]).sum(1) + M.n[j] * 0.02)
        N.append(M.n[j])
        A.append(np.full(n, a.sum() / n))
        K.append(np.full(n, k))
    return np.concatenate(P), np.concatenate(N), np.concatenate(A), np.concatenate(K)


class Sight:
    """Whether places of the part are seen from a direction"""

    def __init__(self, T):
        self.T, self.cache = T, {}

    def __call__(self, P, N, d):
        d = np.asarray(d, float)
        d = d / np.linalg.norm(d)
        ok = N @ d > -2e-3
        if not ok.any():
            return ok
        k = tuple(np.round(d, 6))
        if k not in self.cache:
            u = np.cross(d, (1, 0, 0) if abs(d[0]) < 0.8 else (0, 1, 0))
            u /= np.linalg.norm(u)
            v = np.cross(d, u)
            Q = np.stack([self.T @ u, self.T @ v], 2)
            D = (Q[:, 1, 0] - Q[:, 0, 0]) * (Q[:, 2, 1] - Q[:, 0, 1]) - (Q[:, 2, 0] - Q[:, 0, 0]) * (Q[:, 1, 1] - Q[:, 0, 1])
            use = np.abs(D) > 1e-9
            Q, Z = Q[use], (self.T @ d)[use]
            self.cache[k] = u, v, Q, D[use], Z, shapely.STRtree(shapely.box(*Q.min(1).T, *Q.max(1).T))
        u, v, Q, D, Z, tree = self.cache[k]
        i = np.flatnonzero(ok)
        p, h = np.c_[P[i] @ u, P[i] @ v], P[i] @ d
        a, t = tree.query(shapely.points(p))
        x, y, q = p[a, 0] - Q[t, 0, 0], p[a, 1] - Q[t, 0, 1], Q[t]
        s = (x * (q[:, 2, 1] - q[:, 0, 1]) - (q[:, 2, 0] - q[:, 0, 0]) * y) / D[t]
        w = ((q[:, 1, 0] - q[:, 0, 0]) * y - x * (q[:, 1, 1] - q[:, 0, 1])) / D[t]
        z = Z[t, 0] + s * (Z[t, 1] - Z[t, 0]) + w * (Z[t, 2] - Z[t, 0])
        bad = (s >= -1e-9) & (w >= -1e-9) & (s + w <= 1 + 1e-9) & (z > h[a] + 1e-3)
        ok[i[np.unique(a[bad])]] = False
        return ok


def held(job, P):
    """Places that are covered by what holds the part, or that lie so near to it that no tool gets there"""
    out = np.zeros(len(P), bool)
    for q in job.held:
        if q.get("up") or q["z1"] < job.mesh.lo[2] + 0.05:
            continue
        near = shapely.distance(shapely.points(P[:, :2]), q["P"]) < 0.6
        out |= near & (P[:, 2] < q["z1"]) & (P[:, 2] > q["z0"])
    return out


def shaded(job, P, d):
    """Places that a tool coming from a direction (both in the coordinates of the clamping) can not get to because of what holds the part"""
    out = held(job, P)
    side = math.hypot(d[0], d[1])
    if side < 1e-6 or not job.held:
        return out
    for q in job.held:
        # the part of the way that lies between the heights of the jaw
        if abs(d[2]) < 1e-6:
            t0, t1 = np.zeros(len(P)), np.where((P[:, 2] > q["z0"]) & (P[:, 2] < q["z1"]), 500.0, -1.0)
        else:
            a, b = (q["z0"] - P[:, 2]) / d[2], (q["z1"] - P[:, 2]) / d[2]
            t0, t1 = np.maximum(0, np.minimum(a, b)), np.minimum(500, np.maximum(a, b))
        i = np.flatnonzero(t1 > t0)
        if len(i):
            u = np.array(d[:2])
            L = shapely.linestrings(np.stack([P[i, :2] + u * t0[i, None], P[i, :2] + u * t1[i, None]], 1))
            out[i[shapely.intersects(L, q["P"])]] = True
    return out


def turned(job, sight, P, N, K):
    """Places that a turning tool makes: on faces that run around the axis, from outside or through the hole at the front"""
    r = np.hypot(P[:, 0], P[:, 1])
    out = np.c_[P[:, 0], P[:, 1]] / np.maximum(r, 1e-9)[:, None]
    side = np.abs(-out[:, 1] * N[:, 0] + out[:, 0] * N[:, 1])
    rings, own = holes.rings(job), np.zeros(len(P), bool)
    for k in np.unique(K):
        m = K == k
        own[m] = int(k) in rings if np.abs(N[m][:, 2]).min() > 1 - FLAT else side[m].max() < 0.02 + facet(job, k)
    ok, i = np.zeros(len(P), bool), np.flatnonzero(own)
    if not len(i):
        return ok
    # in the half plane of the lathe only the outermost shape counts: what is seen from the axis outwards at its own height
    top = profile_top(job)
    radial = (N[i, 0] * out[i, 0] + N[i, 1] * out[i, 1])
    outer = radial > -2e-3
    ok[i] = np.where(outer, r[i] >= top(P[i, 2]) - 0.1, False)
    ok[i] |= sight(P[i], N[i], (0, 0, 1))
    return ok


def facet(job, k):
    """How far the normal of a place may lean off its own radius on a round face, as the mesh of a small one has few flats; 0 on a flat face"""
    m = job.mesh.own == k
    T, n = job.mesh.tris[m], job.mesh.n[m]
    if np.ptp(n, axis=0).max() < 1e-6:
        return 0.0
    a = np.unwrap(np.arctan2(T[:, :, 1], T[:, :, 0]), axis=1)
    return float(min(0.3, math.sin(min(1.0, np.ptp(a, axis=1).max()))))


def profile_top(job):
    """The greatest radius of the part at a height"""
    T = job.mesh.tris
    r, z = np.hypot(T[:, :, 0], T[:, :, 1]).max(1), T[:, :, 2]
    lo, hi = z.min(1), z.max(1)
    order = np.argsort(-r)
    r, lo, hi = r[order], lo[order], hi[order]

    def at(Z):
        out = np.zeros(len(Z))
        for v in np.unique(np.round(Z, 3)):
            m = (lo <= v + 1e-6) & (hi >= v - 1e-6)
            out[np.abs(Z - v) < 6e-4] = r[np.argmax(m)] if m.any() else 0.0
        return out
    return at


class Clamping:
    """One clamping with its milling directions, in the coordinates of the first job"""

    def __init__(self, job, group, mach, first):
        self.job, self.mach, self.M = job, mach, machine.of(mach)
        A, B = Job.matrix(first.frame), job.frame
        self.R = np.array([A[:, :3] @ np.array(q.toTuple()) for q in (B.x, B.y, B.n)])  # rows: the axes of this clamping
        self.o = A[:, :3] @ np.array(B.o.toTuple()) + A[:, 3]
        self.turns = job.kind == "turn" and bool(set(group.get("ops") or []) & {"trough", "tfinish", "tface", "bore", "borefin", "groove", "tback"})
        self.cuts = "partoff" in (group.get("ops") or [])
        self.ways = [self.R.T @ (0, 0, 1)] if job.kind != "turn" or {"drill", "tdrill", "fgroove", "tface"} & set(group.get("ops") or []) else []

    def here(self, P):
        return (P - self.o) @ self.R.T

    def allows(self, t):
        """Whether the axes of the machine bring the tool to a direction of this clamping"""
        M = self.M
        t = self.R @ np.asarray(t, float)
        if self.job.kind == "turn":
            if not M.get("live"):
                return False
            if M.get("b"):
                b, (lo, hi) = machine.swung(t)[1], machine.limits(self.mach)
                return lo - 1e-6 <= b <= min(hi, 110) + 1e-6  # further round the tool would come through the chuck
            return abs(t[2]) < FLAT and bool(M.get("y")) or t[2] > 1 - FLAT
        if t[2] > 1 - FLAT:
            return True
        if not M.get("tilt") or t[2] < -0.02:
            return False
        return M["tilt"] > 1 or abs(t[machine.rotary(self.mach)]) < FLAT

    def under(self, Q, N):
        """The face the part stands on, or where it hangs together with the raw stock"""
        return (Q[:, 2] < self.job.mesh.lo[2] + 0.05) & (N @ self.R[2] < -1 + FLAT)

    def reached(self, sight, S, dirs):
        P, N, _, K = S
        ok = np.zeros(len(P), bool)
        for d in dirs:
            ok |= sight(P, N, d) & ~shaded(self.job, self.here(P), self.R @ d)
        Q = self.here(P)
        if self.turns:
            job = self.job
            ok |= turned(job, Sight(job.mesh.tris), Q, N @ self.R.T, K) & ~held(job, Q)
        ok &= ~self.under(Q, N)
        if self.cuts:
            ok |= (np.abs(Q[:, 2] - self.job.mesh.lo[2]) < 0.05) & (N @ self.R[2] < -1 + FLAT)
        return ok


def spread(first, S, left):
    """Directions that may show what is left: along the axes, square to flat faces, along holes"""
    P, N, A, K = S
    out = [(0, 0, -1), (1, 0, 0), (-1, 0, 0), (0, 1, 0), (0, -1, 0), (0, 0, 1)]
    D = [(area, n) for k in np.unique(K[left]) for m in [K == k] for area, n in [(A[m].sum(), N[m].mean(0))] if np.ptp(N[m], axis=0).max() < 1e-6]
    ks = set(int(k) for k in np.unique(K[left]))
    for d, _o, r, hollow, a, b, _p in hold.cylinders(first):
        if hollow:
            D += [(2 * r * (b - a), d), (2 * r * (b - a), -d)]
    for _, n in sorted(D, key=lambda q: -q[0]):
        n = n / np.linalg.norm(n)
        if not any(np.dot(n, q) > 1 - 1e-5 for q in out):
            out.append(tuple(float(v) for v in n))
        if len(out) >= 30:
            break
    return [np.array(d, float) for d in out], ks


def named(first, d):
    """A reference of the model for a direction: {dir, flip} or None"""
    M, R = first.mesh, holes.refs(first)
    for std, n in (("XY", (0, 0, 1)), ("XZ", (0, -1, 0)), ("YZ", (1, 0, 0))):
        n = M.T[:, :3] @ np.array(first.st.frame({"std": std}).n.toTuple())
        if abs(np.dot(n, d)) > 1 - 1e-6:
            return {"dir": {"std": std}, "flip": int(np.dot(n, d) < 0)}
    for k in np.unique(M.own):
        n = M.n[M.own == k]
        if R[k] and np.ptp(n, axis=0).max() < 1e-7 and abs(np.dot(n[0], d)) > 1 - 1e-6:
            try:
                f = first.st.frame(R[k]).n
            except ValueError:
                continue
            return {"dir": R[k], "flip": int(np.dot(M.T[:, :3] @ np.array(f.toTuple()), d) < 0)}
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.GeomAbs import GeomAbs_Cylinder
    for k in np.unique(M.own):
        if R[k] and BRepAdaptor_Surface(M.faces[int(k)][1]).GetType() == GeomAbs_Cylinder:
            n = M.T[:, :3] @ np.array(first.st.axis(R[k])[1].toTuple())
            if abs(np.dot(n, d)) > 1 - 1e-6:
                return {"dir": R[k], "flip": int(np.dot(n, d) < 0)}
    return None


def stock(first, group, d, side_done):
    """The raw stock of the next clamping: what the first one has left"""
    q = group["setup"].get("stock") or {}
    low, flip = float(q.get("low") or 0), d[2] < -1 + 1e-6
    if group["setup"].get("kind") == "turn":
        cut = "partoff" in (group.get("ops") or [])
        return {"k": "cyl", "side": 0 if side_done else float(q.get("side", 2) or 0), "top": 0.5 if cut else max(low, 0.5), "low": 0}
    if flip and (low > 0 or not side_done) and (q.get("k") or "box") in ("box", "cyl"):
        return {**{k: v for k, v in q.items() if k in ("k", "side", "x", "y", "d")}, "k": q.get("k") or "box", "top": low, "low": 0}
    if side_done and (not low or not flip):
        return {"k": "body", "body": next(iter(first.bodies))}
    return {"k": "box", "side": float(q.get("side", 2) or 0), "top": low if flip else 0, "low": 0}


def remaining(feats, groups, mach=None, options=True, steel=True, then=None):
    """groups: the clampings of the part in their order, [{setup, ops: [kinds], on: [{setup, ops}]}].
    then: a clamping that comes next; what its jaws cover is marked in `left` (hid). setup.later: faces a clamping leaves to the next one on purpose.
    → {left: [{ref, area}], share, same: faces that another direction of the same clamping would reach, ways: [{setup, n, area, faces, holds}]}"""
    from .job import job_of
    if not groups:
        raise ValueError("Önce bir bağlama ekleyin ve işlem planını oluşturun")
    with cad_engine._lock:
        jobs = [job_of(feats, g["setup"])[1] for g in groups]
        first = jobs[0]
        S = places(first)
        P, N, A, K = S
        sight = Sight(first.mesh.tris)
        done, C, kept = np.zeros(len(P), bool), [], set()
        for g, job in zip(groups, jobs):
            c = Clamping(job, g, mach, first)
            dirs = list(c.ways) if any(k for k in g.get("ops") or []) else []
            for t in g.get("on") or []:
                if t.get("ops"):
                    dirs.append(Job.matrix(first.frame)[:, :3] @ np.array(direction(job, t["setup"])))
            put = numbers(first, g["setup"].get("later"))
            done |= c.reached(sight, S, dirs) & ~np.isin(K, list(put))
            kept |= put
            C.append(c)
        faces = np.unique(K)
        part = {int(k): float(A[(K == k) & done].sum() / A[K == k].sum()) for k in faces}
        lost = {k for k, v in part.items() if v < 0.8}
        R = holes.refs(first)
        miss = np.isin(K, list(lost)) & ~done
        whole = float(A.sum())
        rows = lambda ks: [{"ref": R[k], "area": round(float(A[K == k].sum()), 2)} for k in sorted(ks) if R[k]]  # noqa: E731
        res = {"left": rows(lost), "share": round(float(A[miss].sum() / whole), 4), "same": [], "ways": [], "hidden": 0}
        if not lost:
            return res
        D, _ = spread(first, S, miss)
        seen = {i: sight(P, N, d) for i, d in enumerate(D)}
        if then:
            job = job_of(feats, then)[1]
            to = Job.matrix(job.frame)[:, :3] @ Job.matrix(first.frame)[:, :3].T
            up = max(range(len(D)), key=lambda i: (to @ D[i])[2])
            hid = hidden(job, first, S, seen, D, [up, *tilts(machine.of(mach), D, up, job.kind == "turn")])
            for q, k in zip(res["left"], [k for k in sorted(lost) if R[k]]):
                if A[hid & (K == k)].sum() > 0.2 * A[K == k].sum():
                    q["hid"] = 1
        last = C[-1]
        more = [i for i, d in enumerate(D) if last.allows(d)]
        near = np.zeros(len(P), bool)
        for i in more:
            near |= seen[i] & ~shaded(last.job, last.here(P), last.R @ D[i])
        near &= ~last.under(last.here(P), N)
        same = {k for k in lost if A[(K == k) & (near | done)].sum() / A[K == k].sum() >= 0.8 and A[(K == k) & near & miss].sum() > 0} - kept
        res["same"] = rows(same)
        anyway = np.any([*seen.values(), done], 0)
        if first.kind == "turn":
            anyway |= turned(first, sight, P, N, K) | (N[:, 2] < -1 + FLAT)
        res["hidden"] = len([k for k in lost if A[(K == k) & anyway].sum() / A[K == k].sum() < 0.8])
        if not options:
            return res
        walls = [k for k in lost if np.abs(N[K == k][:, 2]).max() < 0.02 and holdable(first, k)]
        side_done = sum(A[K == k].sum() for k in walls) < 0.02 * whole
        turn = first.kind == "turn"
        cand = []
        for i, d in enumerate(D):
            if turn and d[2] > -1 + FLAT:
                continue  # on a lathe the part is only turned end for end
            name = {"dir": groups[0]["setup"].get("dir") or {"std": "XY"}, "flip": 0 if groups[0]["setup"].get("flip") else 1} if d[2] < -1 + FLAT else named(first, d)
            if name is None or d[2] > 1 - FLAT:
                continue
            q = {"kind": first.kind, **name, "stock": stock(first, groups[0], d, side_done), "org": {"z": "part"} if turn else {"x": 0, "y": 0, "z": "part"}, "clear": 10}
            if groups[0]["setup"].get("bodies"):
                q["bodies"] = groups[0]["setup"]["bodies"]
            got = seen[i] & miss
            axes = tilts(machine.of(mach), D, i, turn)
            for j in axes:
                got |= seen[j] & miss
            z = P @ d
            got &= ~((z < z.min() + 0.05) & (N @ d < -1 + FLAT))  # it stands on this
            cand.append([float(A[got].sum()), i, q, got, axes])
        cand = sorted((c for c in cand if c[0] > 1e-3 * whole or c[0] > 0.2 * A[miss].sum()), key=lambda c: (-round(c[0] / whole, 3), c[1]))
        found = []
        for area, i, q, got, axes in cand[:4]:
            try:
                job = job_of(feats, q)[1]
                machine.check(job, mach)
            except ValueError:
                continue
            if turn:
                got = got | (turned(job, Sight(job.mesh.tris), at(job, first, P), (N @ Job.matrix(first.frame)[:, :3]) @ np.array(Job.matrix(job.frame))[:, :3].T, K) & miss)
                area = float(A[got].sum())
            mine = [k for k in lost if A[(K == k) & (got | done)].sum() / A[K == k].sum() >= 0.8]
            if not mine or any(set(mine) <= w and len(mine) < 0.9 * len(w) for w in found):
                continue  # nothing, or clearly less than another way
            found.append(set(mine))
            need = [k for k in mine if k not in same]  # the rest can be cut before the part is turned over, so the jaws may cover it
            res["ways"].append({"setup": q, **({} if side_done or turn else {"walls": 1}), "n": [round(float(v), 6) for v in D[i]], "flip": bool(D[i][2] < -1 + 1e-6), "area": round(area, 2), "share": round(area / max(1e-9, float(A[miss].sum())), 4), "faces": rows(mine), "need": len(need), "holds": covered(job, first, S, mine, hold.ways(job, need or mine, steel), seen, D, [i, *axes])})
        return res


def numbers(job, refs):
    """The faces that are meant by references {f, i}"""
    want = {(r["f"], r.get("i", 0)) for r in refs or []}
    return {k for k, r in enumerate(holes.refs(job)) if r and (r["f"], r.get("i", 0)) in want} if want else set()


def spans(feats, setup, sets):
    """How far along the axis features lie, each given by its faces: {length, at: [[from, to] above the end at the chuck]}; None: no such face"""
    from .job import job_of
    with cad_engine._lock:
        job = job_of(feats, setup)[1]
        M, out = job.mesh, []
        for refs in sets:
            ks = numbers(job, refs)
            z = M.tris[np.isin(M.own, list(ks))][:, :, 2] if ks else np.zeros(0)
            out.append([round(float(z.min() - M.lo[2]), 3), round(float(z.max() - M.lo[2]), 3)] if z.size else None)
        return {"length": round(float(M.hi[2] - M.lo[2]), 3), "at": out}


def hidden(job, first, S, seen, D, ways):
    """Places that would be reached in a clamping from its directions (their numbers in D) if nothing held the part"""
    P, N, _, K = S
    Q, T = at(job, first, P), Job.matrix(job.frame)[:, :3] @ Job.matrix(first.frame)[:, :3].T
    free, left, near = np.zeros(len(P), bool), np.zeros(len(P), bool), held(job, Q)
    for j in ways:
        free |= seen[j]
        left |= seen[j] & ~shaded(job, Q, T @ D[j])
    if job.kind == "turn":
        t = turned(job, Sight(job.mesh.tris), Q, N @ T.T, K)
        free, left = free | t, left | t & ~near
    return free & ~left


def covered(job, first, S, mine, L, seen, D, ways):
    """Each way of holding with the faces (their places in the list) that it hides"""
    A, K = S[2], S[3]
    own = [k for k in sorted(mine) if holes.refs(first)[k]]
    for h in L:
        job.held = hold.solids(job, h)
        hid = hidden(job, first, S, seen, D, ways)
        h["cover"] = [i for i, k in enumerate(own) if A[hid & (K == k)].sum() > 0.2 * A[K == k].sum()]
    job.held = []
    return L


def tilts(M, D, i, turn):
    """The other directions that the machine reaches while D[i] looks upwards"""
    d = D[i]
    if turn:
        return [j for j, t in enumerate(D) if j != i and M.get("live") and (np.dot(t, d) > -0.35 if M.get("b") else abs(np.dot(t, d)) < FLAT and M.get("y"))]
    if not M.get("tilt") or M is machine.ANY:
        return []
    if M["tilt"] > 1:
        return [j for j, t in enumerate(D) if j != i and np.dot(t, d) > -0.02]
    planes = [np.cross(d, t) for t in D if np.linalg.norm(np.cross(d, t)) > 1e-3]
    return max(([j for j, t in enumerate(D) if j != i and abs(np.dot(t, n / np.linalg.norm(n))) < 1e-5 and np.dot(t, d) > -0.02] for n in planes), key=len, default=[])


def at(job, first, P):
    A, B = Job.matrix(first.frame), Job.matrix(job.frame)
    return (P - A[:, 3]) @ A[:, :3] @ B[:, :3].T + B[:, 3]


def direction(job, setup):
    """Where the tool of a milling direction comes from, in the model"""
    d = setup.get("dir") or {"std": "XY"}
    try:
        n = job.st.frame(d).n if d.get("std") or d.get("plane") or d.get("f") else job.st.axis(d)[1]
    except ValueError:
        n = job.st.axis(d)[1]
    return (n * (-1 if setup.get("flip") else 1)).toTuple()


def holdable(job, k):
    """A wall at the outside of the part"""
    M = job.mesh
    edge = hold.filled(M.shadow(M.lo[2] - 1)).boundary
    c = M.tris[M.own == k].reshape(-1, 3)[:, :2].mean(0)
    return edge.distance(Point(c)) < 1.0


def holding(feats, setup, faces=None, steel=True, mach=None):
    """The ways one clamping can be held. faces: references of what is cut in it; without them the raw stock is held"""
    from .job import job_of
    with cad_engine._lock:
        job = job_of(feats, setup)[1]
        machine.check(job, mach)
        if faces is None:
            return raw(job)
        want = {(r["f"], r.get("i", 0)) for r in faces}
        return hold.ways(job, [k for k, r in enumerate(holes.refs(job)) if r and (r["f"], r.get("i", 0)) in want], steel)


def fixture(feats, setup, hold_=None):
    """The jaws or the plate for a clamping, with the part where it lies in them"""
    import cadquery as cq
    from OCP.BRepBuilderAPI import BRepBuilderAPI_Transform
    from OCP.gp import gp_Trsf

    from .job import job_of
    with cad_engine._lock:
        job = job_of(feats, setup)[1]
        q = hold.fixture(job, hold_ or setup.get("hold") or {})
        t = gp_Trsf()
        t.SetValues(*(float(v) for v in q.pop("T").reshape(-1)))
        L = [cq.Shape(BRepBuilderAPI_Transform(b.shape, t, True).Shape()) for b in job.bodies.values()]
        s = L[0] if len(L) == 1 else cq.Compound.makeCompound(L)
        q["volume"] = round(float(s.Volume()), 1)
        q["brep"] = cad_engine._brep_text(s)
        return q

BEHIND = 5.0  # mm between the part and what holds its bar: the cutting-off tool and the run-out of the finish


def raw(job):
    """Holding the raw stock by what it has below the part"""
    low = float(job.part_bottom - job.bottom)
    x0, y0, x1, y1 = (float(v) for v in job.stock.bounds)
    round_ = abs(job.stock.area - math.pi * ((x1 - x0) / 2) ** 2) < 0.02 * job.stock.area
    if job.kind == "turn":  # a bar: as much as is needed stands behind the part, with room for the tool that cuts off
        r = (x1 - x0) / 2
        h = min(40.0, max(15.0, 1.5 * r))
        if low - BEHIND >= h:
            h = min(low - BEHIND, max(h, 2 * r))
        one = {"raw": 1, "h": round(h, 3), "low": max(low, math.ceil(h + BEHIND)), "d": round(2 * r, 3), "w": 2 * r, "grip": round(h, 3), "ok": True, "why": "", "special": False, "H": round(float(job.top - job.part_bottom) + BEHIND + h, 3)}
        L = [{**one, "k": k, "name": "Torna aynası" if k == "chuck" else hold.NAMES[k], "area": round(2 * math.pi * r * h * part, 1), "score": s} for k, part, s in (("chuck", 0.35, 1), ("collet", 0.8, 1.1 if r <= 13 else 0.9)) if k == "chuck" or r <= hold.COLLET]
        return sorted(L, key=lambda q: -q["score"])
    if low < hold.LEAST + 1:
        return []
    h = low - 1
    if round_:
        r = (x1 - x0) / 2
        return [{"k": "chuck", "name": hold.NAMES["chuck"], "raw": 1, "h": round(h, 3), "d": 2 * r, "w": 2 * r, "grip": h, "area": round(2 * math.pi * r * h * 0.35, 1), "ok": True, "why": "", "special": False, "score": 1, "H": round(float(job.top - job.bottom), 3)}]
    w, a, L = min((y1 - y0, 90.0, x1 - x0), (x1 - x0, 0.0, y1 - y0))
    return [{"k": "vise", "name": hold.NAMES["vise"], "raw": 1, "h": round(h, 3), "a": a, "w": round(w, 3), "len": round(L, 3), "grip": round(h, 3), "area": round(L * h, 1), "ok": w <= 200, "why": "" if w <= 200 else "Mengene bu kadar açılmaz", "special": False, "score": 1, "H": round(float(job.top - job.bottom), 3)}]


from .job import Job  # noqa: E402

__all__ = ["fixture", "holding", "remaining", "spans"]
