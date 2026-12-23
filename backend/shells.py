"""Finite elements for thin sheets: flat triangles with three movements and three turns at each corner.

In its plane an element is the optimal triangle with turning corners (C. A. Felippa, Comput. Methods Appl. Mech. Engrg. 192, 2003),
across it the discrete Kirchhoff triangle (J.-L. Batoz et al., Int. J. Numer. Methods Engrg. 15, 1980). Units as in fem.py.
"""
import numpy as np
import scipy.sparse as sp
import scipy.sparse.linalg as sla

from fem import Unsolved

SIDES3 = np.array([(0, 1), (1, 2), (2, 0)])
MID = np.array([[0.5, 0.5, 0], [0, 0.5, 0.5], [0.5, 0, 0.5]])  # three points, exact for squares of straight lines


class Sheet:
    """X (n, 3), T (e, 3) corners seen from the outside, t (e,) thickness, E, nu (e,)."""

    def __init__(self, X, T, t, E, nu):
        self.X, self.T, self.t, self.n = X, T, t, len(X)
        P = X[T]
        x = P[:, 1] - P[:, 0]
        z = np.cross(x, P[:, 2] - P[:, 0])
        self.area = np.linalg.norm(z, axis=1) / 2
        x = x / np.linalg.norm(x, axis=1)[:, None]
        z = z / np.linalg.norm(z, axis=1)[:, None]
        self.R = np.stack([x, np.cross(z, x), z], 1)  # rows: the axes of the element
        self.normal = z
        q = np.einsum("eij,eaj->eai", self.R[:, :2], P - P[:, :1])
        self.x, self.y = q[..., 0], q[..., 1]
        c = E / (1 - nu ** 2)
        self.C = np.zeros((len(T), 3, 3))
        self.C[:, 0, 0] = self.C[:, 1, 1] = c
        self.C[:, 0, 1] = self.C[:, 1, 0] = c * nu
        self.C[:, 2, 2] = c * (1 - nu) / 2
        self.beta0 = np.maximum((1 - 4 * nu ** 2) / 2, 0.01)
        self._plane()
        self._bend()

    def _plane(self):
        """Strain in the plane at the corners from u, v, turn at each corner: self.Bm (e, 3 corners, 3, 9); and the stiffness."""
        x, y, A = self.x, self.y, self.area
        X = lambda i, j: x[:, i - 1] - x[:, j - 1]
        Y = lambda i, j: y[:, i - 1] - y[:, j - 1]
        e, o = len(A), np.zeros(len(A))
        L = np.zeros((e, 3, 9))
        for c, (i, j, k) in enumerate(((1, 2, 3), (2, 3, 1), (3, 1, 2))):  # corner i; the next two j, k
            L[:, 0, 3 * c], L[:, 2, 3 * c] = Y(j, k), X(k, j)
            L[:, 1, 3 * c + 1], L[:, 2, 3 * c + 1] = X(k, j), Y(j, k)
            a = 1.5 / 6
            L[:, 0, 3 * c + 2] = a * Y(j, k) * (Y(i, k) - Y(j, i))
            L[:, 1, 3 * c + 2] = a * X(k, j) * (X(k, i) - X(i, j))
            L[:, 2, 3 * c + 2] = a * 2 * (X(k, i) * Y(i, k) - X(i, j) * Y(j, i))
        base = L / 2 / A[:, None, None]
        l21, l32, l13 = X(2, 1) ** 2 + Y(2, 1) ** 2, X(3, 2) ** 2 + Y(3, 2) ** 2, X(1, 3) ** 2 + Y(1, 3) ** 2
        Te = np.stack([np.stack([Y(2, 3) * Y(1, 3) * l21, Y(3, 1) * Y(2, 1) * l32, Y(1, 2) * Y(3, 2) * l13], 1),
                       np.stack([X(2, 3) * X(1, 3) * l21, X(3, 1) * X(2, 1) * l32, X(1, 2) * X(3, 2) * l13], 1),
                       np.stack([(Y(2, 3) * X(3, 1) + X(3, 2) * Y(1, 3)) * l21, (Y(3, 1) * X(1, 2) + X(1, 3) * Y(2, 1)) * l32, (Y(1, 2) * X(2, 3) + X(2, 1) * Y(3, 2)) * l13], 1)], 1) / (4 * A ** 2)[:, None, None]
        b = dict(enumerate((1, 2, 1, 0, 1, -1, -1, -1, -2), 1))
        rows = lambda *q: np.array([[b[k] for k in r] for r in q], float)
        Q = np.stack([rows((1, 2, 3), (4, 5, 6), (7, 8, 9)), rows((9, 7, 8), (3, 1, 2), (6, 4, 5)), rows((5, 6, 4), (8, 9, 7), (2, 3, 1))])
        Q = np.einsum("cij,ei->ecij", Q, 2 / 3 * A[:, None] / np.stack([l21, l32, l13], 1))
        four = 4 * A
        turn = np.stack([np.stack([X(3, 2), Y(3, 2), four if c == 0 else o, X(1, 3), Y(1, 3), four if c == 1 else o, X(2, 1), Y(2, 1), four if c == 2 else o], 1) for c in range(3)], 1) / four[:, None, None]
        self.Bm = base[:, None] + 1.5 * np.sqrt(self.beta0)[:, None, None, None] * np.einsum("eij,ecjk,ekl->ecil", Te, Q, turn, optimize=True)
        self.base = base
        B = np.einsum("qc,ecij->eqij", MID, self.Bm)
        self.Km = np.einsum("eqki,ekl,eqlj,e->eij", B, self.C, B, A * self.t / 3, optimize=True)

    def _bend(self):
        """Curvature at the corners from w and the two turns at each corner: self.Bb (e, 3, 3, 9)."""
        x, y, A = self.x, self.y, self.area
        e = len(A)
        beta = np.zeros((e, 6, 2, 9))  # slope of the section at corners and middles of the sides
        for c in range(3):
            beta[:, c, 0, 3 * c + 2] = 1
            beta[:, c, 1, 3 * c + 1] = -1
        for k, (i, j) in enumerate(SIDES3):
            d = np.stack([x[:, j] - x[:, i], y[:, j] - y[:, i]], 1)
            l = np.linalg.norm(d, axis=1)
            s = d / l[:, None]
            both = beta[:, i] + beta[:, j]
            along = 0.75 * np.einsum("ei,eij->ej", s, both)
            along[:, 3 * j] += 1.5 / l
            along[:, 3 * i] -= 1.5 / l
            beta[:, 3 + k] = both / 2 - s[:, :, None] * along[:, None]
        dL = np.stack([np.stack([y[:, 1] - y[:, 2], y[:, 2] - y[:, 0], y[:, 0] - y[:, 1]], 1), np.stack([x[:, 2] - x[:, 1], x[:, 0] - x[:, 2], x[:, 1] - x[:, 0]], 1)], 2) / 2 / A[:, None, None]
        self.dL = dL  # (e, 3, 2)

        def at(L):
            g = np.zeros((e, 6, 2))
            for c in range(3):
                g[:, c] = (4 * L[c] - 1) * dL[:, c]
            for k, (i, j) in enumerate(SIDES3):
                g[:, 3 + k] = 4 * (L[i] * dL[:, j] + L[j] * dL[:, i])
            G = np.einsum("ead,eamn->edmn", g, beta)  # d: slope along, m: part of beta
            return np.stack([G[:, 0, 0], G[:, 1, 1], G[:, 1, 0] + G[:, 0, 1]], 1)
        self.Bb = np.stack([at(L) for L in np.eye(3)], 1)
        B = np.einsum("qc,ecij->eqij", MID, self.Bb)
        self.Kb = np.einsum("eqki,ekl,eqlj,e->eij", B, self.C, B, A * self.t ** 3 / 36, optimize=True)

    IN, ACROSS = np.array([0, 1, 5, 6, 7, 11, 12, 13, 17]), np.array([2, 3, 4, 8, 9, 10, 14, 15, 16])

    def turned(self, K):
        """(e, 18, 18) from the axes of the elements into those of the model"""
        K = K.reshape(-1, 6, 3, 6, 3)
        return np.einsum("eki,eakbl,elj->eaibj", self.R, K, self.R, optimize=True).reshape(-1, 18, 18)

    def matrix(self, K):
        dof = (self.T[:, :, None] * 6 + np.arange(6)).reshape(-1, 18)
        return sp.csr_matrix((K.ravel(), (np.repeat(dof, 18, 1).ravel(), np.tile(dof, (1, 18)).ravel())), shape=(self.n * 6,) * 2)

    def stiffness(self):
        K = np.zeros((len(self.T), 18, 18))
        K[:, self.IN[:, None], self.IN] = self.Km
        K[:, self.ACROSS[:, None], self.ACROSS] = self.Kb
        return self.matrix(self.turned(K))

    def mass(self, rho, more=None):
        """Lumped at the corners. more: extra mass per area of each element, without thickness"""
        m = self.area / 3 * (rho * self.t + (0 if more is None else more))
        spin = self.area / 3 * rho * self.t ** 3 / 12
        M, S = (np.bincount(self.T.ravel(), np.repeat(q, 3), self.n) for q in (m, spin))
        return np.stack([M] * 3 + [S] * 3, 1)

    def local(self, u):
        """Movements and turns of the corners in the axes of each element (e, 18)."""
        return np.einsum("eij,eaj->eai", self.R, u.reshape(-1, 6)[self.T].reshape(len(self.T), 6, 3)).reshape(-1, 18)

    def strains(self, u):
        """→ in the plane and curvature, at the corners (e, 3, 3)"""
        q = self.local(u)
        return np.einsum("ecij,ej->eci", self.Bm, q[:, self.IN]), np.einsum("ecij,ej->eci", self.Bb, q[:, self.ACROSS])

    def stress(self, u, z, free=0.0):
        """Stress at the corners at height z × thickness above the middle, in the axes of the model: (e, 3, 6) xx yy zz xy yz xz"""
        e, k = self.strains(u)
        e = e + (z * self.t)[:, None, None] * k if np.ndim(z) else e + z * self.t[:, None, None] * k
        e = e - np.asarray(free)[..., None, None] * np.array([1, 1, 0.0])
        s = np.einsum("eij,ecj->eci", self.C, e)
        S = np.zeros((*s.shape[:2], 3, 3))
        S[..., 0, 0], S[..., 1, 1], S[..., 0, 1], S[..., 1, 0] = s[..., 0], s[..., 1], s[..., 2], s[..., 2]
        S = np.einsum("eki,eckl,elj->ecij", self.R, S, self.R, optimize=True)
        return S[..., [0, 1, 2, 0, 1, 0], [0, 1, 2, 1, 2, 2]]

    def warmth(self, free):
        """Forces of a strain (e,) that heat would give freely."""
        q = np.zeros((len(self.T), 18))
        q[:, self.IN] = np.einsum("eki,ekl,l,e->ei", self.base, self.C, [1, 1, 0.0], free * self.t * self.area)
        return self.nodal(q)

    def nodal(self, q):
        """Forces on the corners (e, 18) in the axes of the elements → (n, 6)"""
        q = np.einsum("eji,eaj->eai", self.R, q.reshape(-1, 6, 3)).reshape(-1, 6)
        return np.stack([np.bincount(self.T.ravel(), q[:, k], self.n) for k in range(6)], 1)

    def geometric(self, u, free=0.0):
        """The stiffness that comes from the forces in the plane."""
        e = np.einsum("eij,ej->ei", self.base, self.local(u)[:, self.IN]) - np.asarray(free)[..., None] * np.array([1, 1, 0.0])
        s = np.einsum("eij,ej->ei", self.C, e) * (self.t * self.area)[:, None]
        S = np.stack([s[:, [0, 2]], s[:, [2, 1]]], 1)
        k = np.einsum("eai,eij,ebj->eab", self.dL, S, self.dL)
        K = np.zeros((len(self.T), 3, 6, 3, 6))
        for d in range(3):
            K[:, :, d, :, d] = k
        return self.matrix(K.reshape(-1, 18, 18))


class Held:
    """The equations with some unknowns held. Q: (n, 3, 3) for movements and for turns, columns are the axes; held, val: (n, 6)"""

    def __init__(self, K, Qu, Qr, held, val):
        n = len(held)
        blocks = np.zeros((n, 6, 6))
        blocks[:, :3, :3], blocks[:, 3:, 3:] = Qu, Qr
        self.Q = sp.bsr_matrix((blocks, np.arange(n), np.arange(n + 1)), shape=(6 * n, 6 * n)).tocsr()
        self.free = np.flatnonzero(~held.ravel())
        self.val, self.n = (val * held).ravel(), n
        self.K = (self.Q.T @ K @ self.Q).tocsc()
        self.A = self.cut(self.K)

    def cut(self, M):
        return M.tocsr()[self.free][:, self.free].tocsc()

    def factor(self, A=None):
        try:
            lu = sla.splu(self.A if A is None else A, permc_spec="MMD_AT_PLUS_A", diag_pivot_thresh=0.0, options={"SymmetricMode": True})
        except RuntimeError as e:
            raise Unsolved("Denklemler çözülemedi. Model yeterince tutulmamış olabilir; mesnet ekleyin") from e
        return lu

    def solve(self, f):
        """→ movements (n, 6), forces of the supports (n, 6)"""
        g = self.Q.T @ f.ravel() - self.K @ self.val
        x = self.val.copy()
        x[self.free] += self.factor().solve(g[self.free])
        if not np.isfinite(x).all():
            raise Unsolved("Denklemler çözülemedi. Model yeterince tutulmamış olabilir; mesnet ekleyin")
        return (self.Q @ x).reshape(-1, 6), (self.Q @ (self.K @ x) - f.ravel()).reshape(-1, 6)

    def modes(self, M, count):
        """The slowest vibrations. M (n, 6) lumped. → (rad/s)², shapes of unit modal mass (count, n, 6)"""
        m = self.cut(self.Q.T @ sp.diags(M.ravel()) @ self.Q)
        shift = -1e-6 * float(self.A.diagonal().sum() / m.diagonal().sum())
        lu = self.factor(self.A - shift * m)
        N = len(self.free)
        w, V = sla.eigsh(self.A, min(count, N - 2), m, sigma=shift, OPinv=sla.LinearOperator((N, N), lu.solve, dtype=float), v0=np.ones(N))
        return self.out(w, V)

    def buckling(self, G, count):
        """The loads, as shares of the present one, at which it gives way sideways."""
        g, N, lu = self.cut(self.Q.T @ G @ self.Q), len(self.free), self.factor()
        # -G x = (1/λ) K x, the largest 1/λ
        w, V = sla.eigsh(-g, min(count + 4, N - 2), self.A, which="LA", Minv=sla.LinearOperator((N, N), lu.solve, dtype=float), v0=np.random.default_rng(1).standard_normal(N))
        ok = w > 1e-9
        w, V = 1 / w[ok], V[:, ok]
        order = np.argsort(w)[:count]
        return self.out(w[order], V[:, order])

    def out(self, w, V):
        U = np.zeros((V.shape[1], self.n * 6))
        U[:, self.free] = V.T
        return w, (self.Q @ U.T).T.reshape(-1, self.n, 6)
