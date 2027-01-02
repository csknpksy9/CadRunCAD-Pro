"""How far a part gives way in a clamping: under the push of each operation at the weakest place it cuts, and under the jaws themselves.

The part is meshed in the shape it has at the end of the clamping (pockets that wait for the next clamping are still full), held where the
jaws, the table or the clamps touch it. Everything is linear, so one answer per place and direction serves every force."""
import logging
import math

import cadquery as cq
import numpy as np
import shapely
from OCP.BRep import BRep_Tool
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_IN
from OCP.TopExp import TopExp
from OCP.TopTools import TopTools_IndexedDataMapOfShapeListOfShape
from scipy.spatial import cKDTree

import cad_engine
import fem
import meshing
from kernel import face_map, find_face
from . import hold, quick
from .drop import Dropper
from .turn import Turn

SPOTS, MANY = 8, 20000  # places that are looked at, each needs three answers; fewer where the mesh has more nodes than this
FILL = 30  # faces of pockets that wait for the next clamping: closing more of them takes the kernel minutes, and everything else waits
SKIP = ("probe", "partoff", "engrave")
ROUND = ("chuck", "pie", "collet")


class Shape:
    """A body as the mesher wants it"""

    def __init__(self, s):
        self.shape, self.map = s.wrapped, face_map(s.wrapped)

    def cq(self):
        return cq.Shape.cast(self.shape)


def pocket(solid, start):
    """The faces of a pocket from its floor: on over every edge that is hollow or smooth"""
    at, inside, seen, todo = TopTools_IndexedDataMapOfShapeListOfShape(), BRepClass3d_SolidClassifier(solid.wrapped), list(start), list(start)
    TopExp.MapShapesAndAncestors_s(solid.wrapped, TopAbs_EDGE, TopAbs_FACE, at)
    while todo:
        f = todo.pop()
        for e in cq.Face(f).Edges():
            if not at.Contains(e.wrapped) or BRep_Tool.Degenerated_s(e.wrapped):
                continue
            for g in at.FindFromKey(e.wrapped):
                if any(g.IsSame(q) for q in seen):
                    continue
                p = e.positionAt(0.5)
                a, b = cq.Face(f).normalAt(p), cq.Face(g).normalAt(p)
                if a.dot(b) < 0.999:
                    w = p + (a - b).normalized() * 1e-3
                    inside.Perform(gp_Pnt(*w.toTuple()), 1e-7)
                    if inside.State() != TopAbs_IN:
                        continue
                seen.append(g)
                todo.append(g)
    return seen


def still_full(bodies, later):
    """The bodies with the pockets that are left to the next clamping not yet cut → (bodies, whether that worked)"""
    from prepare import without
    of, good, out = {}, True, dict(bodies)
    for r in later or []:
        try:
            bid, face = find_face(bodies, r)
            of.setdefault(bid, []).append(face)
        except (ValueError, KeyError):
            good = False
    for bid, F in of.items():
        b = bodies[bid]
        try:
            G = pocket(b.cq(), F)
            whole = b.cq().Area()
            new = without(b, G) if len(G) <= FILL and sum(cq.Face(f).Area() for f in G) < 0.5 * whole else None
        except Exception:  # every error of the kernel is a class of its own
            new = None
        if new is None:
            good = False
        else:
            out[bid] = Shape(new)
    return out, good


def stub(job, later, E):
    """A turned part with so many places left to the next clamping that the kernel can not close them: where they lie beside the chuck the
    part is still the plain turned shape, a short thick stub. → (height up to which it counts as firm, bending of the stub: mm for each
    N at a height above it), or None"""
    M, lo, high = job.mesh, float(job.mesh.lo[2]), float(job.mesh.hi[2] - job.mesh.lo[2])
    if job.kind != "turn" or len(job.bodies) != 1:
        return None
    try:
        Z = [[float(v) for v in (q.min(), q.max())] for q in (M.tris[M.own == M.number(find_face(job.bodies, r)[1])][:, :, 2] for r in later)]
    except (ValueError, KeyError):
        return None
    top = lo
    for a, c in sorted(Z):
        if a < top + 0.1 * high and c < lo + 0.5 * high:
            top = max(top, c)
    if top <= lo or sum(c <= top + 1e-6 for _, c in Z) < 0.9 * len(Z):
        return None
    g, n = job.turned()["g"], 24
    H = lo + (np.arange(n) + 0.5) * (top - lo) / n
    I = []
    for h in H:
        cut = g.intersection(shapely.LineString([(h, 0), (h, 1e5)]))
        I.append(sum(math.pi / 4 * (q.bounds[3] ** 4 - q.bounds[1] ** 4) for q in getattr(cut, "geoms", [cut]) if q.length > 0))
    if min(I) <= 0:
        return None
    I = np.array(I)
    return top, lambda z: float((np.maximum(0.0, z - H) ** 2 / (E * I)).sum() * (top - lo) / n)


def thicker(job, setup, ops, E, foot):
    """A bar is thick while it is turned: towards the chuck there is still what the later cuts take away.
    → {id of a turning operation: z → what a push at z bends the part less than its finished shape, as a beam, mm/N of (finished, now)}"""
    if job.kind != "turn" or len(job.bodies) != 1 or setup.get("from") or setup.get("sub"):
        return {}
    L = [o for o in ops if not o.get("off") and o["k"] in Turn.KINDS]
    at = {k: next((i for i, o in enumerate(L) if o["k"] == k), None) for k in ("trough", "tfinish")}
    if at["trough"] is None:
        return {}
    st, g, hi, n = setup.get("stock") or {}, job.turned()["g"], float(job.mesh.hi[2]), 60
    H = foot + (np.arange(n) + 0.5) * (hi - foot) / n
    R = []
    for h in H:
        cut = g.intersection(shapely.LineString([(h, 0), (h, 1e5)]))
        R.append([(q.bounds[1], q.bounds[3]) for q in getattr(cut, "geoms", [cut]) if q.length > 0])
    if not all(R):
        return {}
    bar = float(st.get("d") or 0) / 2 or max(r[-1][1] for r in R) + float(st.get("side") or 0)

    def beam(more):
        inert = np.array([sum(b ** 4 - a ** 4 for a, b in r) + max(r[-1][1], min(bar, r[-1][1] + more)) ** 4 - r[-1][1] ** 4 for r in R]) * math.pi / 4
        return lambda z: float((np.maximum(0.0, z - H) ** 2 / (E * inert)).sum() * (hi - foot) / n)
    done, out = beam(0.0), {}
    for i, o in enumerate(L):
        allow = float(L[at["trough"]].get("allow") or 0)
        more = bar if i < at["trough"] else allow + float(o.get("ap") or 0) if i == at["trough"] else allow if at["tfinish"] is not None and i <= at["tfinish"] else 0.0
        if more > 0:
            out[o["id"]] = (done, beam(more))
    return out


class Stages:
    """A turned part that is milled from several directions is weakest when all of them are done, and most of its cuts come before that.
    The turned shape is meshed once; what a direction has cut is what lies open above the part, seen from there, and counts as empty once
    that direction has had its turn. share() says how much less the part gives way at a place then than at the end."""
    COUNT, MOST = 5.0, 3  # size of the elements at most, mm; how many shapes on the way are looked at

    def __init__(self, job, legs, jobs, E, nu):
        g = job.turned()["g"]
        if g.geom_type != "Polygon":
            raise RuntimeError  # more than one profile
        P = [(max(0.0, r), z) for z, r in g.simplify(0.05).exterior.coords][:-1]
        solid = cq.Workplane("XZ").polyline(P).close().revolve(360, (0, 0, 0), (0, 1, 0)).val()
        size = max(min(self.COUNT, 0.1 * float(np.ptp(job.mesh.hi - job.mesh.lo) + 20)), (solid.Volume() / 3000) ** (1 / 3))
        for k in (1, 0.85, 0.7, 1.25, None):
            if k is None:
                raise RuntimeError  # the turned shape can not be meshed
            try:
                m = meshing.build(meshing.Model({"b": Shape(solid)}), {"size": size * k, "ease": True, "curved": False})
                break
            except ValueError:  # another size gives another mesh
                continue
        self.m = m
        self.job, self.E, self.nu, self.got = job, E, nu, {}
        C = m.X[m.T[:, :4]]
        B = np.array([[0.25] * 4, *(np.eye(4) * 0.4 + 0.15)])
        P, T = np.einsum("bk,eki->ebi", B, C), job.mesh.T
        open_ = []
        for leg in jobs[1:]:
            R = T[:, :3] @ leg.mesh.T[:, :3].T
            Q = (P.reshape(-1, 3) - (T[:, 3] - R @ leg.mesh.T[:, 3])) @ R
            high = Dropper(leg.mesh.tris, leg.mesh.n, 1e-4, 0, float(leg.mesh.lo[2]) - 1e3)(Q[:, :2].copy())
            open_.append((Q[:, 2] > high + 1e-3).reshape(P.shape[:2]))
        # a direction that only drills sees windows that another one mills: they are not open yet
        bores = [all(op["k"] in ("drill", "tdrill") for op in g["ops"]) for g in legs[1:]]
        milled = np.any([q for q, b in zip(open_, bores) if not b] or [np.zeros(P.shape[:2], bool)], axis=0)
        gone, self.after = np.zeros(P.shape[:2], bool), []
        for q, b in zip(open_, bores):
            gone = gone | (q & ~milled if b else q)
            self.after.append(gone.mean(1))
        V = np.abs(np.linalg.det(C[:, 1:] - C[:, :1]))
        cut = [float((V * q).sum()) for q in self.after]
        # few shapes serve all directions: each takes the next one at which as much or more is cut
        marks = sorted({0, *(next(i for i, c in enumerate(cut) if c >= cut[-1] * k / self.MOST - 1e-9) for k in range(1, self.MOST + 1)), len(cut) - 1})
        self.at = [next(i for i in marks if i >= k) for k in range(len(cut))]
        self.pat = fem.Pattern(m.T, len(m.X))

    def give(self, k, x):
        """How far a push of 1 N moves the place x after direction k (-1: none yet), mm"""
        k = -1 if k < 0 else self.at[k]
        m = self.m
        if k not in self.got:
            rho = np.ones(len(m.T)) if k < 0 else np.maximum(1 - self.after[k], 1e-4)
            lam, mu = fem.lame(self.E, self.nu)
            data = fem.stiffness(m.X, m.T, rho * lam, rho * mu, self.pat)
            H, job = fem.Holds(len(m.X)), self.job
            C = m.X[m.tri[:, 3:]].mean(1)
            fast = touching(job, m.X, m.tri)[0] if job.held and not (job.setup.get("hold") or {}).get("raw") else C[:, 2] < float(job.mesh.lo[2]) + 0.05
            a = np.unique(m.tri[fast])
            if len(a) < 3:
                raise RuntimeError  # nothing holds it
            for d in np.eye(3):
                H.add(a, d)
            Q, held, val = H.close()
            use = np.unique(m.T[self.after[-1] < 0.5])  # places that are still there at the end
            self.got[k] = (quick.System(self.pat, data, m.T, m.X, Q, held, fem.rigid(m.X)), self.pat.matrix(data), val, np.intersect1d(np.unique(m.tri), use), {})
        S, K, val, skin, seen = self.got[k]
        i = int(skin[np.argmin(np.linalg.norm(m.X[skin] - x, axis=1))])
        if i not in seen:
            near = np.linalg.norm(m.X[m.tri[:, 3:]].mean(1) - m.X[i], axis=1) < max(2.0, 0.6 * m.info["size"])
            near[(m.tri == i).any(1)] = True
            f = fem.spread(m.X, m.tri[near], np.ones((int(near.sum()), 7, 1)), len(m.X))[:, 0]
            f /= f.sum()
            U = S.each(K, [f[:, None] * d for d in np.eye(3)], val, 1e-3)
            C = np.einsum("n,nij->ij", f, np.stack(U, 2))
            seen[i] = float(np.linalg.eigvalsh((C + C.T) / 2)[-1])
        return seen[i]

    def share(self, k, x):
        return min(1.0, self.give(k, x) / max(self.give(len(self.after) - 1, x), 1e-12))


def stages(job, legs, jobs, E, nu):
    """→ Stages, or None where the shape at the end is all there is to go by"""
    s = legs[0]["setup"]
    if job.kind != "turn" or len(job.bodies) != 1 or len(legs) < 2 or s.get("from") or s.get("sub"):
        return None
    try:
        return Stages(job, legs, jobs, E, nu)
    except Exception:  # the shape at the end is the safe side
        logging.exception("stages")
        return None


def touching(job, X, tri):
    """Where the part is held: (triangles that can not move, triangles that only stand on something), and of the first those the jaws press"""
    C, lo = X[tri[:, 3:]].mean(1), float(job.mesh.lo[2])
    none = np.zeros(len(tri), bool)
    if not job.held or (job.setup.get("hold") or {}).get("raw"):
        rest = C[:, 2] < lo + 0.05  # cut from a bar that goes on below, or standing on the table
        return rest, none, none
    fast, on, jaw, P = none.copy(), none.copy(), none.copy(), shapely.points(C[:, :2])
    whole = job.setup["hold"]["k"] in ("vac", "mag")
    for q in job.held:
        near = shapely.distance(P, q["P"]) < 0.6
        if q.get("up"):
            if q["name"] == "Pabuç":
                fast |= near & (np.abs(C[:, 2] - q["z0"]) < 0.3)
            continue
        side = near & (C[:, 2] > max(q["z0"], lo + 0.05)) & (C[:, 2] < q["z1"])
        fast |= side
        jaw |= side
        under = near & (np.abs(C[:, 2] - q["z1"]) < 0.05)
        if whole:
            fast |= under
        else:
            on |= under
    return fast, on & ~fast, jaw


def reached(leg, op, tool, r, X, back):
    """Places of the part that an operation comes to, as places of X; with several floors also the floor (number of the ref) each belongs to"""
    moves = [m for m in r["moves"] if m[0] != "thread"]
    A, B, N = hold.pieces(moves, 1.0)
    if not len(A):
        return np.zeros(0, int), None
    use = np.array([m[0] != 0 for m in moves])[N]
    A, B = A[use], B[use]
    if not len(A):
        return np.zeros(0, int), None
    n = np.maximum(1, np.ceil(np.linalg.norm(B - A, axis=1) / 2)).astype(int)
    if n.sum() > 4000:
        n = np.maximum(1, (n * 4000 / n.sum()).astype(int))
    P = np.concatenate([a + (b - a) * (np.arange(1, k + 1)[:, None] / k) for a, b, k in zip(A, B, n)])
    if leg.kind == "turn" and op["k"] in Turn.KINDS:  # the part turns: every place of that radius
        Q = np.c_[np.hypot(X[:, 0], X[:, 1]), X[:, 2]]
        d = cKDTree(np.c_[np.abs(P[:, 0]), P[:, 2]]).query(Q)[0]
        return np.flatnonzero(d < 1.5), None
    R = float(tool.get("d") or 10) / 2
    deep = float(op.get("ap") or 0) or 2 * R
    H = np.arange(0, deep + 1e-9, max(1.0, deep / 4))
    W = back(np.concatenate([P + (0, 0, h) for h in H]))
    d, i = cKDTree(W).query(X)
    L, G = np.flatnonzero(d < R + 1.0), floors(leg, op)
    if G is None:
        return L, None
    on = np.argmin([shapely.distance(g, shapely.points(P[:, :2])) for g in G], axis=0)
    return L, on[i[L] % len(P)]


def floors(leg, op):
    """The floors of an operation seen from above, one for each ref; None unless it is a cut along several floors"""
    if op["k"] not in ("contour", "pocket") or len(op.get("refs") or []) < 2:
        return None
    K = [leg.mesh.number(find_face(leg.bodies, r)[1]) for r in op["refs"]]
    flat = dict(leg.mesh.flats())
    return [leg.mesh.region([k]) for k in K] if all(k in flat for k in K) else None


def spots(field, L, X, size):
    """The two weakest places among L that lie apart"""
    out, L = [], L[np.argsort(-field[L])]
    for i in L:
        if all(np.linalg.norm(X[i] - X[j]) > 0.3 * size for j in out):
            out.append(int(i))
        if len(out) == 2:
            break
    return out


def bending(feats, legs, tools, mach, E, nu, N=0.0, level="coarse"):
    """legs: the clamping and its milling directions, [{setup, ops: [{..., F: push in N}]}]; N: what the jaws press with.
    → {ops: {id: {u: mm, at, by: [u at each floor, where there are several]}}, squeeze: mm or None, full: whether pockets left for later could be counted as full, nodes}"""
    from .job import compute, job_of
    from .post import late
    R = [compute(feats, g["setup"], g["ops"], tools, mach)["ops"] for g in legs]
    with cad_engine._lock:
        jobs = [job_of(feats, g["setup"])[1] for g in legs]
        job = jobs[0]
        if job.open:
            raise ValueError("Esneme hesabı katı gövde ister")
        bodies, full = still_full(job.bodies, legs[0]["setup"].get("later"))
        model = meshing.Model(bodies)
    try:
        m = meshing.build(model, {"level": level, "ease": True, "curved": False})
    except ValueError:  # long small holes beside each other: the coarse faces of their walls cut each other
        m = meshing.build(model, {"level": "normal", "ease": True, "curved": False})
    T0 = job.mesh.T
    X, T, tri = m.X @ T0[:, :3].T + T0[:, 3], m.T, m.tri
    if np.linalg.det(T0[:, :3]) < 0:
        raise ValueError("Bağlama eksenleri ters")
    n, size = len(X), float(np.ptp(X, axis=0).max())
    lam, mu = (np.full(len(T), v) for v in fem.lame(E, nu))
    pat = fem.Pattern(T, n)
    data = fem.stiffness(X, T, lam, mu, pat)
    K = pat.matrix(data)
    fast, on, jaw = touching(job, X, tri)
    if fast.sum() < 3:
        raise ValueError("Parçanın bağlamaya değdiği yer bulunamadı; Bağlama Şekli ile tutma şeklini seçin")
    root = None if full else stub(job, legs[0]["setup"].get("later"), E)
    if root:
        on, full = on & ~(X[tri].max(1)[:, 2] <= root[0] + 0.05), True
    H = fem.Holds(n)
    a = np.unique(np.concatenate([tri[fast].ravel(), *([np.flatnonzero(X[:, 2] <= root[0] + 0.05)] if root else [])]))
    for d in np.eye(3):
        H.add(a, d)
    if on.any():
        H.add(np.setdiff1d(np.unique(tri[on]), a), (0, 0, 1))
    Q, held, val = H.close()
    S = quick.System(pat, data, T, X, Q, held, fem.rigid(X))
    skin = np.setdiff1d(np.unique(tri), np.flatnonzero(held.any(1)))
    # a push spread over the whole skin shows which places are weak
    weak = np.zeros(n)
    for u in S.each(K, [fem.spread(X, tri, np.broadcast_to(d, (len(tri), 7, 3)), n) for d in np.eye(3)], val, 1e-2):
        weak += np.linalg.norm(u, axis=1) ** 2
    found, places = [], []
    for g, leg, res in zip(legs, jobs, R):
        W = T0 @ np.vstack([np.c_[leg.mesh.T[:, :3].T, -leg.mesh.T[:, :3].T @ leg.mesh.T[:, 3]], [0, 0, 0, 1]])  # from this direction to the clamping
        back = lambda P, W=W: P @ W[:, :3].T + W[:, 3]  # noqa: E731
        by = {t["id"]: t for t in tools}
        for op in g["ops"]:
            r, tool = res.get(op["id"]), by.get(op.get("tool"))
            if op.get("off") or op["k"] in SKIP or not r or r.get("error") or not tool or not float(op.get("F") or 0) > 0:
                continue
            L, on = reached(leg, op, tool, r, X[skin], back)
            if len(L):
                each = None if on is None else [max(skin[L[on == k]], key=lambda i: weak[i], default=None) for k in range(len(op["refs"]))]  # the weakest place at each floor
                found.append((op, W[:, 2], leg.kind == "turn" and op["k"] in Turn.KINDS, spots(weak, skin[L], X, size), each))
    step, most = 0.06 * size, max(2, min(SPOTS, int(SPOTS * MANY / n)))
    for *_, L, _ in sorted(found, key=lambda q: -max(weak[i] for i in q[3])):
        for i in L:
            if len(places) < most and all(np.linalg.norm(X[i] - X[j]) > step for j in places):
                places.append(i)
    bar = thicker(job, legs[0]["setup"], legs[0]["ops"], E, float(X[tri[fast]][:, :, 2].max())) if not root else {}
    give, pushed, patch = {}, [], max(2.0, 0.6 * m.info["size"])
    for i in places:
        C = X[tri[:, 3:]].mean(1)
        near = np.linalg.norm(C - X[i], axis=1) < patch
        near[(tri == i).any(1)] = True
        f0 = fem.spread(X, tri[near], np.ones((int(near.sum()), 7, 1)), n)[:, 0]
        f0 /= f0.sum()
        pushed.append(f0)
    U = S.each(K, [f0[:, None] * d for f0 in pushed for d in np.eye(3)], val, 1e-3)
    for m3, (i, f0) in enumerate(zip(places, pushed)):
        C = np.einsum("n,nij->ij", f0, np.stack(U[3 * m3:3 * m3 + 3], 2))
        give[i] = (C + C.T) / 2

    def way(op, ax, turns, i):
        """How far the push of an operation moves place i, and the place that was looked at for it"""
        j = min(places, key=lambda j: np.linalg.norm(X[i] - X[j]))
        C, F = give[j] * math.sqrt(weak[i] / weak[j]), float(op["F"])  # a place that was not looked at itself: by how weak it is beside the nearest one
        if op["k"] in ("drill", "tdrill"):
            return float(ax @ C @ ax) * F, j
        P = np.eye(3) if turns else np.eye(3) - np.outer(ax, ax)
        c = float(np.linalg.eigvalsh(P @ C @ P)[-1])
        if op["id"] in bar:  # only the bending of the whole bar gets less, not that of a thin wall
            b0, b1 = (b(float(X[i][2])) for b in bar[op["id"]])
            c = max(c - (b0 - b1), c * b1 / b0, b1) if b0 > 0 else c
        return (c + (root[1](X[i][2]) if root else 0)) * F, j
    out, road = {}, None
    step = {op["id"]: k - 1 for k, g in enumerate(legs) for op in g["ops"]}
    for op, ax, turns, L, each in found:
        u, j = max((way(op, ax, turns, i) for i in L), key=lambda q: q[0])
        out[op["id"]] = {"u": round(u, 5), "at": [round(float(v), 2) for v in X[j]]}
        if u > 0.01:  # worth a closer look: how firm the part still is when this cut is made
            road = stages(job, legs, jobs, E, nu) if road is None else road
            k = step[op["id"]]
            if road and not (k < 0 and late(op)):
                less = road.share(k, X[j])
                if late(op) and not legs[k + 1]["setup"].get("whole"):
                    if less < 0.8:
                        out[op["id"]]["soon"] = round(u * less, 5)  # if its direction were finished at once
                else:
                    u *= less
                    out[op["id"]]["u"] = round(u, 5)
            road = road or False
        if each:
            out[op["id"]]["by"] = [None if i is None else round(min(u, way(op, ax, turns, i)[0]), 5) for i in each]
    k = (job.setup.get("hold") or {}).get("k")
    press = squeezed(job, X, T, tri, jaw, pat, data, K, N, k) if N > 0 and jaw.any() and k in (*ROUND, "vise", "soft") else None
    return {"ops": out, "squeeze": press, "full": full, "nodes": n}


def squeezed(job, X, T, tri, jaw, pat, data, K, N, k):
    """How far the jaws press the part out of shape, mm: N on both sides, or all around towards the axis"""
    n, t = len(X), tri[jaw]
    P, dA = fem.on_faces(X, t)
    if k in ROUND:
        c = hold.middle(job) + hold.turnback(job, job.setup["hold"]["c"]) if job.setup["hold"].get("c") else np.zeros(2)
        d = np.zeros_like(P)
        d[..., :2] = c - P[..., :2]
        d /= np.maximum(np.linalg.norm(d, axis=2, keepdims=True), 1e-9)
    else:
        a = math.radians(hold.val(job.setup["hold"], "a", 0) - hold.val(job.setup, "rot", 0))
        u = np.array((math.cos(a), math.sin(a), 0))
        d = -np.sign(dA @ u)[..., None] * u * (np.abs(dA @ u) > 0.7 * np.linalg.norm(dA, axis=2))[..., None]
        N = 2 * N
    w = np.linalg.norm(dA, axis=2)
    d *= np.maximum(-np.einsum("tqi,tqi->tq", d, dA) / np.maximum(w, 1e-12), 0)[..., None]  # only where the jaw faces the part
    f = fem.spread(X, t, d, n)
    total = float((np.linalg.norm(d, axis=2) * w).sum())
    if total <= 0:
        return None
    f *= N / total
    R = fem.rigid(X)
    at = np.unique(t)
    A = R[at].reshape(-1, 6)
    f[at] -= (A @ np.linalg.lstsq(A.T @ A, A.T @ f[at].ravel(), rcond=None)[0]).reshape(-1, 3)  # what is left of it holds itself
    a = int(np.argmin(X @ (1, 1, 1)))  # held at three places, so that it only stays where it is
    b = int(np.argmax(np.linalg.norm(X - X[a], axis=1)))
    e = (X[b] - X[a]) / np.linalg.norm(X[b] - X[a])
    far = np.linalg.norm(np.cross(X - X[a], e), axis=1)
    c = int(np.argmax(far))
    g = np.cross(e, X[c] - X[a])
    g /= np.linalg.norm(g)
    H = fem.Holds(n)
    for v in np.eye(3):
        H.add([a], v)
    H.add([b], g)
    H.add([b], np.cross(g, e))
    H.add([c], g)
    Q, held, val = H.close()
    U = quick.System(pat, data, T, X, Q, held, fem.rigid(X)).answer(K, f, val, tol=1e-4)
    B = R.reshape(-1, 6)
    U -= (B @ np.linalg.lstsq(B, U.ravel(), rcond=None)[0]).reshape(-1, 3)
    return round(float(np.linalg.norm(U[np.unique(tri)], axis=1).max()), 5)
