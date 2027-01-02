"""Finite elements on ten-node tetrahedra: matrices, a fast solver for large systems, vibration and buckling shapes.

Units: mm, N, s, tonne, so stresses are in MPa and heat flows in mW. Nothing here knows of faces, studies or materials by name.
"""
import numpy as np
import pyamg
import scipy.sparse as sp
import scipy.sparse.linalg as sla
from pyamg.relaxation.relaxation import block_gauss_seidel, gauss_seidel
from pyamg.util.utils import get_block_diag

MIDS = np.array([(0, 1), (1, 2), (2, 0), (3, 0), (2, 3), (1, 3)])  # the corners that nodes 4..9 lie between
SIDES = np.array([(0, 2, 1, 6, 5, 4), (0, 1, 3, 4, 9, 7), (1, 2, 3, 5, 8, 9), (0, 3, 2, 7, 8, 6)])  # faces seen from outside
_a, _b = (5 + 3 * 5 ** 0.5) / 20, (5 - 5 ** 0.5) / 20
GAUSS = np.full((4, 4), _b) + np.eye(4) * (_a - _b)  # barycentric; each has weight 1/24
CHUNK = 8000


class Unsolved(ValueError):
    """The equations have no usable answer; the text says why."""


def tet_shape(L):
    """N at barycentric points: (points, 10)"""
    L = np.atleast_2d(L)
    return np.hstack([L * (2 * L - 1), 4 * L[:, MIDS[:, 0]] * L[:, MIDS[:, 1]]])


def tet_slopes(L):
    """dN/d(xi, eta, zeta) at barycentric points: (points, 10, 3)"""
    L = np.atleast_2d(L)
    dL = np.array([[-1, -1, -1], [1, 0, 0], [0, 1, 0], [0, 0, 1]], float)
    corner = (4 * L - 1)[:, :, None] * dL[None]
    i, j = MIDS.T
    return np.concatenate([corner, 4 * (L[:, i, None] * dL[None, j] + L[:, j, None] * dL[None, i])], 1)


SLOPES, AT_GAUSS = tet_slopes(GAUSS), tet_shape(GAUSS)


def _duffy(n=4):
    """Points and weights on the unit tetrahedron, exact well beyond the degree of a mass matrix."""
    x, w = np.polynomial.legendre.leggauss(n)
    x, w = (x + 1) / 2, w / 2
    u, v, t = (q.ravel() for q in np.meshgrid(x, x, x, indexing="ij"))
    wu, wv, wt = (q.ravel() for q in np.meshgrid(w, w, w, indexing="ij"))
    a, b, c = u, v * (1 - u), t * (1 - u) * (1 - v)
    return np.stack([1 - a - b - c, a, b, c], 1), wu * wv * wt * (1 - u) ** 2 * (1 - v)


_L, _w = _duffy()
_N = tet_shape(_L)
MASS = np.einsum("qa,qb,q->ab", _N, _N, _w) * 6  # of an element of volume 1 and density 1
LUMP = np.einsum("qa,q->a", _N, _w) * 6

# triangles with six nodes, seven points
_p, _q = (6 - 15 ** 0.5) / 21, (6 + 15 ** 0.5) / 21
TRI = np.array([[1 / 3] * 3] + [[1 - 2 * k if i == j else k for j in range(3)] for k in (_p, _q) for i in range(3)])
TRI_W = np.array([9 / 80] + [(155 - 15 ** 0.5) / 2400] * 3 + [(155 + 15 ** 0.5) / 2400] * 3)
_e = np.array([(0, 1), (1, 2), (2, 0)])
TRI_N = np.hstack([TRI * (2 * TRI - 1), 4 * TRI[:, _e[:, 0]] * TRI[:, _e[:, 1]]])
_dl = np.array([[-1, -1], [1, 0], [0, 1]], float)
TRI_D = np.concatenate([(4 * TRI - 1)[:, :, None] * _dl[None], 4 * (TRI[:, _e[:, 0], None] * _dl[None, _e[:, 1]] + TRI[:, _e[:, 1], None] * _dl[None, _e[:, 0]])], 1)


def on_faces(X, tris):
    """Integration points of curved triangles: places (t, 7, 3), area vectors that include the weight (t, 7, 3)."""
    P = X[tris]
    d = np.einsum("tai,qak->tqik", P, TRI_D)
    return np.einsum("tai,qa->tqi", P, TRI_N), np.cross(d[..., 0], d[..., 1]) * TRI_W[None, :, None]


def spread(X, tris, traction, n):
    """Forces at the nodes from a traction given at the integration points (t, 7, k), per unit of area."""
    _, dA = on_faces(X, tris)
    v = np.einsum("tqk,tq,qa->tak", traction, np.linalg.norm(dA, axis=2), TRI_N)
    out = np.zeros((n, v.shape[2]))
    np.add.at(out, tris.ravel(), v.reshape(-1, v.shape[2]))
    return out


def face_blocks(X, tris, value):
    """∫ Na Nb value dA for every triangle; value: (t, 7) or (t, 7, 3, 3) → (t, 6, 6[, 3, 3])"""
    _, dA = on_faces(X, tris)
    a = np.linalg.norm(dA, axis=2)
    return np.einsum("qa,qb,tq,tq...->tab...", TRI_N, TRI_N, a, value)


# ---------- volumes ----------

def slopes(X, T):
    """Slopes of the shape functions in space (e, 4, 10, 3) and volume at each point (e, 4)."""
    J = np.einsum("eai,qak->eqik", X[T], SLOPES)
    det = np.linalg.det(J)
    return np.einsum("qak,eqki->eqai", SLOPES, np.linalg.inv(J)), det / 24


def slopes_sign(X, T):
    """Below zero where the corners are listed the wrong way round."""
    C = X[T[:, :4]]
    return np.linalg.det(C[:, 1:] - C[:, :1])


def straighten(X, T):
    """Curved elements that turned inside out get straight edges. → how many"""
    bad = np.flatnonzero((np.linalg.det(np.einsum("eai,qak->eqik", X[T], np.concatenate([SLOPES, tet_slopes(np.eye(4))]))) <= 0).any(1))
    for _ in range(50):  # a straight edge can turn a curved neighbour over, which is then made straight as well
        if not len(bad):
            break
        for k, (i, j) in enumerate(MIDS):
            X[T[bad, 4 + k]] = (X[T[bad, i]] + X[T[bad, j]]) / 2
        last = bad
        # neighbours share the edges that were moved
        near = np.flatnonzero(np.isin(T[:, 4:], T[bad, 4:]).any(1))
        d = np.linalg.det(np.einsum("eai,qak->eqik", X[T[near]], np.concatenate([SLOPES, tet_slopes(np.eye(4))])))
        bad = near[(d <= 0).any(1)]
        if np.isin(bad, last).all():  # all straight already
            break
    return len(bad)


class Pattern:
    """Where the blocks of every element go in one sparse matrix, so that stiffness, mass and the rest share it."""

    def __init__(self, T, n, extra=()):
        self.n, self.m = n, len(T)
        sets = [T, *extra]  # extra: other groups of nodes that act on each other, (g, k)
        keys = [(np.repeat(S, S.shape[1], 1).astype(np.int64) * n + np.tile(S, (1, S.shape[1]))).ravel() for S in sets]
        whole, slot = np.unique(np.concatenate(keys), return_inverse=True)
        slot = slot.astype(np.int32)
        self.rows, self.cols = whole // n, whole % n
        self.ptr = np.searchsorted(self.rows, np.arange(n + 1))
        self.slots, at = [], 0
        for k in keys:
            self.slots.append(slot[at:at + len(k)])
            at += len(k)
        self.diag = np.flatnonzero(self.rows == self.cols)

    def zeros(self, k):
        return np.zeros((len(self.rows), k, k))

    def add(self, data, which, blocks, rows=slice(None)):
        """blocks: (g, a, a, k, k) of the groups `rows` of set `which`"""
        s, k = self.slots[which].reshape(-1, blocks.shape[1] ** 2)[rows].ravel(), blocks.shape[-1]
        lo, hi = s.min(), s.max() + 1
        for i in range(k):
            for j in range(k):
                data[lo:hi, i, j] += np.bincount(s - lo, blocks[..., i, j].ravel(), hi - lo)

    def matrix(self, data):
        k = data.shape[1]
        if k == 1:
            return sp.csr_matrix((data.ravel(), self.cols.astype(np.int32), self.ptr.astype(np.int32)), shape=(self.n,) * 2)
        return sp.bsr_matrix((data, self.cols.astype(np.int32), self.ptr.astype(np.int32)), shape=(self.n * k,) * 2)


def lame(E, nu):
    return E * nu / (1 + nu) / (1 - 2 * nu), E / 2 / (1 + nu)


def parts(m):
    return (slice(i, min(i + CHUNK, m)) for i in range(0, m, CHUNK))


def stiffness(X, T, lam, mu, pat, tell=lambda f: None):
    data = pat.zeros(3)
    for s in parts(len(T)):
        g, v = slopes(X, T[s])
        G = np.einsum("eqai,eqbj,eq->eabij", g, g, v, optimize=True)
        tr = np.trace(G, axis1=3, axis2=4)[..., None, None] * np.eye(3)
        pat.add(data, 0, lam[s, None, None, None, None] * G + mu[s, None, None, None, None] * (G.swapaxes(3, 4) + tr), s)
        tell(s.stop / len(T))
    return data


def conduction(X, T, k, pat):
    data = pat.zeros(1)
    for s in parts(len(T)):
        g, v = slopes(X, T[s])
        pat.add(data, 0, (np.einsum("eqai,eqbi,eq->eab", g, g, v, optimize=True) * k[s, None, None])[..., None, None], s)
    return data


def volumes(X, T):
    return np.concatenate([slopes(X, T[s])[1].sum(1) for s in parts(len(T))]) if len(T) else np.zeros(0)


def mass(X, T, rho, pat, k=3):
    data, w = pat.zeros(k), rho * volumes(X, T)
    for s in parts(len(T)):
        pat.add(data, 0, w[s, None, None, None, None] * MASS[None, :, :, None, None] * np.eye(k), s)
    return data


def body_force(X, T, per_volume, n):
    """per_volume: (e, 4, k) at the points → forces at the nodes"""
    out = np.zeros((n, per_volume.shape[2]))
    for s in parts(len(T)):
        _, v = slopes(X, T[s])
        np.add.at(out, T[s].ravel(), np.einsum("eqk,eq,qa->eak", per_volume[s], v, AT_GAUSS).reshape(-1, out.shape[1]))
    return out


def stresses(X, T, u, lam, mu, heat=None):
    """Stress at the four points of every element, as xx yy zz xy yz xz: (e, 4, 6). heat: free strain at the points (e, 4)"""
    out = np.empty((len(T), 4, 6))
    for s in parts(len(T)):
        g, _ = slopes(X, T[s])
        d = np.einsum("eai,eqaj->eqij", u[T[s]], g)
        e = (d + d.swapaxes(2, 3)) / 2
        if heat is not None:
            e = e - heat[s][..., None, None] * np.eye(3)
        S = lam[s, None, None, None] * np.trace(e, axis1=2, axis2=3)[..., None, None] * np.eye(3) + 2 * mu[s, None, None, None] * e
        out[s] = np.stack([S[..., 0, 0], S[..., 1, 1], S[..., 2, 2], S[..., 0, 1], S[..., 1, 2], S[..., 0, 2]], -1)
    return out


def heat_force(X, T, free, lam, mu, n):
    """What a free strain (e, 4) pushes with."""
    out = np.zeros((n, 3))
    for s in parts(len(T)):
        g, v = slopes(X, T[s])
        np.add.at(out, T[s].ravel(), np.einsum("eqai,eq,eq->eai", g, v, free[s] * (3 * lam[s] + 2 * mu[s])[:, None]).reshape(-1, 3))
    return out


def geometric(X, T, S, pat):
    """The stiffness that comes from stress S (e, 4, 6)."""
    data = pat.zeros(3)
    idx = np.array([[0, 3, 5], [3, 1, 4], [5, 4, 2]])
    for s in parts(len(T)):
        g, v = slopes(X, T[s])
        k = np.einsum("eqai,eqij,eqbj,eq->eab", g, S[s][..., idx], g, v, optimize=True)
        pat.add(data, 0, k[..., None, None] * np.eye(3), s)
    return data


def smooth(T, S, vol, group, n, flat=None):
    """Values at the points carried to the nodes and averaged within each group (material body).
    → (values by node of each element (e, 10, k), [(group, node)] table, its values)"""
    corner = np.einsum("ka,eaj->ekj", np.linalg.inv(GAUSS), S)
    if flat is not None:  # elements where the slope must not be drawn on past the points: metal that yields
        corner[flat] = S[flat]
    whole = np.concatenate([corner, (corner[:, MIDS[:, 0]] + corner[:, MIDS[:, 1]]) / 2], 1)
    key = (group[:, None].astype(np.int64) * n + T).ravel()
    table, inv = np.unique(key, return_inverse=True)
    w = np.repeat(vol, 10)
    sums = np.bincount(inv, w, len(table))
    vals = np.stack([np.bincount(inv, w * whole[..., j].ravel(), len(table)) for j in range(S.shape[2])], 1) / sums[:, None]
    return vals[inv].reshape(len(T), 10, -1), table, vals


def mises(S):
    x, y, z, xy, yz, xz = np.moveaxis(S, -1, 0)
    return np.sqrt(np.maximum(0, ((x - y) ** 2 + (y - z) ** 2 + (z - x) ** 2) / 2 + 3 * (xy ** 2 + yz ** 2 + xz ** 2)))


def principal(S):
    """Largest first."""
    M = S[..., np.array([[0, 3, 5], [3, 1, 4], [5, 4, 2]])]
    return np.linalg.eigvalsh(M)[..., ::-1]


# ---------- what holds the nodes ----------

class Holds:
    """Directions in which nodes are held, gathered from all supports, and the turned axes in which they are single unknowns."""

    def __init__(self, n):
        self.n, self.rows = n, []

    def add(self, nodes, dirs, values=0.0):
        """dirs: (k, 3) one direction for each node"""
        nodes = np.asarray(nodes)
        self.rows.append((nodes, np.broadcast_to(dirs, (len(nodes), 3)).astype(float), np.broadcast_to(values, len(nodes)).astype(float)))

    def close(self):
        """→ Q (n, 3, 3) columns are the axes, held (n, 3) bool, value (n, 3)"""
        n = self.n
        Q, held, val = np.broadcast_to(np.eye(3), (n, 3, 3)).copy(), np.zeros((n, 3), bool), np.zeros((n, 3))
        if self.rows:
            nodes, D, g = (np.concatenate(q) for q in zip(*self.rows))
            A, b = np.zeros((n, 3, 3)), np.zeros((n, 3))
            np.add.at(A, nodes, D[:, :, None] * D[:, None, :])
            np.add.at(b, nodes, D * g[:, None])
            at = np.unique(nodes)
            w, V = np.linalg.eigh(A[at])
            w, V = w[:, ::-1], V[:, :, ::-1]  # held directions first
            count = np.bincount(nodes, minlength=n)[at]
            # directions of a curved face differ a little from node to node; only clearly different ones hold separately
            on = w > 1e-4 * np.maximum(count, 1)[:, None]
            Q[at], held[at] = V, on
            val[at] = np.where(on, np.einsum("nij,ni->nj", V, b[at]) / np.where(on, w, 1), 0)
        return Q, held, val

    def shares(self, pull):
        """How the forces that hold the nodes, (n, 3), divide between the groups in the order they were added."""
        nodes, D, _ = (np.concatenate(q) for q in zip(*self.rows))
        A = np.zeros((self.n, 3, 3))
        np.add.at(A, nodes, D[:, :, None] * D[:, None, :])
        at = np.unique(nodes)
        A[at] = np.linalg.pinv(A[at], rcond=1e-4, hermitian=True)
        return [np.einsum("ki,k->i", d, np.einsum("ki,kij,kj->k", d, A[n], pull[n])) for n, d, _ in self.rows]


def rigid(X, turns=None):
    """The six motions of a rigid body, (n, 3, 6), sized alike. turns: (nodes that hold an angle times a length, the lengths)"""
    c = X - X.mean(0)
    size = max(np.abs(c).max(), 1e-12)
    c = c / size
    R = np.zeros((len(X), 3, 6))
    R[:, range(3), range(3)] = 1
    R[:, 0, 3], R[:, 1, 3] = -c[:, 1], c[:, 0]
    R[:, 1, 4], R[:, 2, 4] = -c[:, 2], c[:, 1]
    R[:, 0, 5], R[:, 2, 5] = c[:, 2], -c[:, 0]
    if turns is not None:
        at, length = turns
        R[at] = 0
        for axis, motion in ((2, 3), (0, 4), (1, 5)):
            R[at, axis, motion] = length / size
    return R


# ---------- solving ----------

class System:
    """A (block) matrix with some unknowns held, and a preconditioner: the same problem on the corners alone, solved by
    algebraic multigrid, with smoothing on all nodes around it."""

    def __init__(self, pat, data, T, X, Q=None, held=None, near=None):
        k = data.shape[1]
        self.k, self.n, self.pat = k, pat.n, pat
        self.Q, self.T = Q, T
        self.free = np.ones((pat.n, k)) if held is None else 1.0 - held
        self.scale = float(np.abs(data[pat.diag][:, range(k), range(k)]).mean()) or 1.0
        self.data = self.turn(data, self.scale)
        self.A = pat.matrix(self.data)
        self._coarse(T, X, near)

    def turn(self, data, diag=0.0):
        """Into the axes of the holds, with what is held taken out."""
        p, k = self.pat, self.k
        out = data
        if self.Q is not None:
            turned = np.abs(self.Q - np.eye(3)).max((1, 2)) > 1e-14
            hit = np.flatnonzero(turned[p.rows] | turned[p.cols])
            if len(hit):
                out = data.copy()
                out[hit] = np.einsum("bki,bkl,blj->bij", self.Q[p.rows[hit]], data[hit], self.Q[p.cols[hit]], optimize=True)
        out = out * self.free[p.rows][:, :, None] * self.free[p.cols][:, None, :]
        if diag:
            out[p.diag[:, None], range(k), range(k)] += (1 - self.free) * diag
        return out

    def to_axes(self, v):
        return v if self.Q is None else np.einsum("nij,ni->nj", self.Q, v)

    def from_axes(self, v):
        return v if self.Q is None else np.einsum("nij,nj->ni", self.Q, v)

    def _coarse(self, T, X, near):
        n, k = self.n, self.k
        lone = np.ones(n, bool)
        lone[T] = False
        corner = np.union1d(np.unique(T[:, :4]), np.flatnonzero(lone))  # nodes of no element stand for themselves
        at = np.full(n, -1)
        at[corner] = np.arange(len(corner))
        r, c, v = [corner], [at[corner]], [np.ones(len(corner))]
        for j, (a, b) in enumerate(MIDS):
            mid, u = np.unique(T[:, 4 + j], return_index=True)
            r += [mid, mid]
            c += [at[T[u, a]], at[T[u, b]]]
            v += [np.full(len(mid), 0.5)] * 2
        r, c, v = map(np.concatenate, (r, c, v))
        _, u = np.unique(r.astype(np.int64) * len(corner) + c, return_index=True)
        r, c, v = r[u], c[u], v[u]
        block = np.broadcast_to(np.eye(k), (len(v), k, k)) * v[:, None, None]
        Fc = self.free[corner]
        if self.Q is not None:
            block = np.einsum("bki,bkj->bij", self.Q[r], block @ self.Q[corner][c])
        block = block * self.free[r][:, :, None] * Fc[c][:, None, :]
        ptr = np.searchsorted(r, np.arange(n + 1))
        I = sp.csr_matrix((block[:, 0, 0], c, ptr), shape=(n, len(corner))) if k == 1 else sp.bsr_matrix((block, c, ptr), shape=(n * k, len(corner) * k))
        self.I, self.It = I, I.T.tocsr() if k == 1 else I.T.tobsr((k, k))
        A1 = self.It @ self.A @ I
        A1 = (A1 + sp.diags(((1 - Fc) * self.scale).ravel())).tocsr()
        A1.eliminate_zeros()
        near = np.ones((n, k, 1)) if near is None else near
        self.corner, self.held1 = corner, (1 - Fc).ravel()
        B = near[corner]
        if self.Q is not None:
            B = np.einsum("nki,nkj->nij", self.Q[corner], B)
        B = (B * Fc[:, :, None]).reshape(len(corner) * k, -1)
        if k > 1:
            A1 = A1.tobsr((k, k))
        self.B = B
        self.ml = pyamg.smoothed_aggregation_solver(A1, B=B, strength=("symmetric", {"theta": 0.0}), max_coarse=100)
        self.M1 = self.ml.aspreconditioner(cycle="V")
        self.lu = None
        self.D = get_block_diag(self.A, k, inv_flag=True) if k > 1 else None

    def spread(self):
        """Displacements of all nodes from those of the corners (in the axes of the holds)."""
        if self.Q is None:
            return self.I.tocsr()
        turn = sp.bsr_matrix((self.Q, np.arange(self.n), np.arange(self.n + 1)), shape=(self.n * 3, self.n * 3))
        return (turn @ self.I).tocsr()

    def small(self, A, b, x0=None):
        """A problem on the corners alone."""
        A = (A + sp.diags(self.held1 * self.scale)).tobsr((self.k, self.k))
        ml = pyamg.smoothed_aggregation_solver(A, B=self.B, strength=("symmetric", {"theta": 0.0}), max_coarse=100)
        return ml.solve(b, x0=x0, tol=1e-6, accel="cg", maxiter=300)

    def smooth(self, x, b, way):
        if self.k > 1:
            block_gauss_seidel(self.A, x, b, sweep=way, blocksize=self.k, Dinv=self.D)
        else:
            gauss_seidel(self.A, x, b, sweep=way)

    def precondition(self, b):
        b = np.ascontiguousarray(b, float).ravel()
        x = np.zeros_like(b)
        self.smooth(x, b, "forward")
        x += self.I @ (self.M1 @ (self.It @ (b - self.A @ x)))
        self.smooth(x, b, "backward")
        return x

    def solve(self, f, x0=None, tol=1e-8, tell=None, most=1500):
        """f in the turned axes, with held entries zero."""
        size = np.linalg.norm(f)
        if not size:
            return np.zeros_like(f)
        # Conjugate gradients. Flat elements keep the residual high long after the answer has settled, so movements also count as
        # found when the last steps added next to nothing to the energy, which tells how far the answer still is
        # Source: Hestenes and Stiefel 1952; Strakos and Tichy 2002
        b = f.ravel()
        if self.lu is not None:
            return self.lu.solve(b).reshape(f.shape)
        direct = self.k == 1 and self.n <= 120000  # temperatures: one unknown per node, so elimination is at hand when needed
        most = min(most, 300) if direct else most
        x = np.zeros_like(b) if x0 is None else x0.ravel().copy()
        r = b - self.A @ x if x0 is not None else b.copy()
        p, rz, gains, energy, settled = None, 1.0, [], 0.0, self.k > 1 and tol < 1e-6
        for i in range(most):
            if np.linalg.norm(r) <= tol * size or (settled and i > 20 and sum(gains[-10:]) < 1e-12 * energy):
                break
            z = self.precondition(r)
            rz, last = float(r @ z), rz
            p = z if p is None else z + rz / last * p
            q = self.A @ p
            step = rz / float(p @ q)
            x += step * p
            r -= step * q
            gains.append(step * rz)
            energy += gains[-1]
            if tell:
                tell(i + 1)
        if direct and not np.linalg.norm(r) <= tol * size:
            self.lu = sla.splu(self.A.tocsc(), permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True})
            x = self.lu.solve(b)
            r = b - self.A @ x
        if not np.linalg.norm(r) <= tol * size and not (settled and sum(gains[-10:]) < 1e-8 * energy) and not np.linalg.norm(self.A @ x - b) <= 1e-5 * size:
            raise Unsolved("Denklemler çözülemedi. Model tam tutulmamış veya ağda çok bozuk elemanlar olabilir")
        return x.reshape(f.shape)

    def answer(self, K0, f, val, x0=None, **o):
        """Displacements for forces f (n, k) with held values val; K0: the matrix before anything was held."""
        g = self.from_axes(val * (1 - self.free))
        rest = f - (K0 @ g.ravel()).reshape(f.shape) if np.any(g) else f
        x = self.solve(self.to_axes(rest) * self.free, None if x0 is None else self.to_axes(x0 - g) * self.free, **o)
        return self.from_axes(x) + g


def _ortho(V, B):
    """B-orthonormal basis of the columns, leaving out what depends on the others."""
    V = V / np.maximum(np.linalg.norm(V, axis=0), 1e-300)
    G = V.T @ (B @ V)
    d = 1 / np.sqrt(np.maximum(np.diag(G), 1e-300))
    w, U = np.linalg.eigh(G * d[:, None] * d)
    ok = w > 1e-10
    return V @ (d[:, None] * U[:, ok] / np.sqrt(w[ok]))


def _lobpcg(A, B, precondition, X, Y, count, tol, rounds, tell=None, buckling=False):
    """The smallest w in A x = w B x, starting from the columns of X and keeping away from Y.
    precondition: nearly the inverse of A, or of B for buckling, where only values below zero matter.
    → w, X, the expected relative error of w"""
    BY = B @ Y if Y is not None else None
    clean = (lambda V: V - Y @ (BY.T @ V)) if Y is not None else (lambda V: V)
    want, P, last = X.shape[1], None, None
    X = _ortho(clean(X), B)
    w, U = np.linalg.eigh(X.T @ (A @ X))
    X, vals = X @ U, w
    for it in range(rounds):
        AX, BX = A @ X, B @ X
        R = AX - BX * vals
        W = np.stack([precondition(R[:, j]) for j in range(R.shape[1])], 1)
        err = np.einsum("ij,ij->j", R, W) / np.maximum(vals ** 2 if buckling else np.abs(vals), 1e-300)
        settled = last is not None and len(vals) == len(last) and np.all(np.abs(vals[:count] - last[:count]) <= tol * np.abs(vals[:count]))
        if tell:
            tell(it, float(err[:count].max()))
        if (err[:count].max() < tol and settled) or (buckling and it >= 20 and vals[0] > 0):
            break
        last = vals.copy()
        W = clean(W[:, err > tol / 100])
        W -= X @ (BX.T @ W)
        S = _ortho(np.hstack([X, _ortho(W, B)] + ([P] if P is not None else [])), B)
        w, U = np.linalg.eigh(S.T @ (A @ S))
        new = S @ U[:, :want]
        P = new - X @ (BX.T @ new)
        keep = np.linalg.norm(P, axis=0) > 1e-12
        P = P[:, keep] if keep.any() else None
        X, vals = new, w[:want]
    return vals, X, float(err[:count].max())


def lowest(system, Bdata, count, near=None, largest=False, Adata=None, tell=None, tol=1e-4):
    """Vibration: K x = w M x for the smallest w. Buckling (largest): A x = m K x for the largest m.
    near: motions to keep out (the rigid ones of a free body). → values, shapes (count, n, k) in the model's axes"""
    N, k = system.n * system.k, system.k
    A = system.pat.matrix(-system.turn(Adata)) if largest else system.A
    B = system.A if largest else system.pat.matrix(system.turn(Bdata))
    I, It = system.I, system.It
    small = I.shape[1]
    want = min(count + max(4, count // 2), max(1, int(system.free.sum()) // 6), max(1, small // 6))
    # first on the corners alone, where a step costs a fraction; their shapes are a good start
    A1, B1 = (It @ A @ I).tocsr(), (It @ B @ I).tocsr()
    out = np.asarray(abs(I).sum(0)).ravel() == 0
    fix = sp.diags(out * float(system.scale if largest else 1e-12 * system.scale))
    B1 = B1 + fix
    A1 = A1 if largest else A1 + sp.diags(out * float(system.scale))
    X = np.random.default_rng(1).standard_normal((small, want)) * ~out[:, None]
    near1 = Y = None
    if near is not None:
        Y = near.reshape(N, -1)
        Y = np.linalg.solve(np.linalg.cholesky(Y.T @ (B @ Y)), Y.T).T
        corner = np.unique(system.T[:, :4])
        near1 = near[corner].reshape(small, -1) * ~out[:, None]
        near1 = np.linalg.solve(np.linalg.cholesky(near1.T @ (B1 @ near1)), near1.T).T
    pre = lambda b: system.M1 @ b * ~out
    X = np.stack([pre(X[:, j]) for j in range(want)], 1)
    _, X, _ = _lobpcg(A1, B1, pre, X, near1, count, 1e-2, 60, lambda i, e: tell and tell(i // 4, e), largest)
    X = I @ X
    vals, X, err = _lobpcg(A, B, system.precondition, X, Y, count, tol, 100, tell and (lambda i, e: tell(i + 15, e)), largest)
    if err > 0.05 and not (largest and vals[0] > 0):
        raise Unsolved("Biçimler yeterince kesin bulunamadı; ağı değiştirip yeniden deneyin")
    shapes = np.stack([system.from_axes(X[:, j].reshape(system.n, k)) for j in range(min(count, X.shape[1]))])
    return (-vals if largest else vals)[:len(shapes)], shapes
