"""What a straight-line calculation leaves out: metal that yields and keeps its new shape, large movements, and faces that rub.

The load is put on in steps; at each step the forces inside are brought into balance with those outside by Newton's method.
Stresses and strains are held as xx yy zz xy yz xz; strains as tensor parts (shear not doubled).
"""
import numpy as np

import fem
from fem import Unsolved

SHEAR = np.array([1, 1, 1, 2, 2, 2.0])  # how often each part counts in a sum over the whole tensor
ONE = np.array([1, 1, 1, 0, 0, 0.0])
I6, J6 = np.array([0, 1, 2, 0, 1, 0]), np.array([0, 1, 2, 1, 2, 2])


class Yielding:
    """Metals after von Mises that harden along a line of straight pieces: [(plastic strain, stress)] for each body."""

    def __init__(self, lam, mu, body, curves):
        """curves: one for each body, or None for a body that stays elastic"""
        self.lam, self.mu, self.body = lam, mu, body
        k = max([len(c) for c in curves if c] + [2])
        self.p, self.s = np.zeros((len(curves), k)), np.full((len(curves), k), 1e30)
        for i, c in enumerate(curves):
            if c:
                c = [tuple(map(float, q)) for q in c]
                self.p[i] = [q[0] for q in c] + [c[-1][0] + 1e3 * (j + 1) for j in range(k - len(c))]
                self.s[i] = [q[1] for q in c] + [c[-1][1]] * (k - len(c))
            else:
                self.p[i] = np.arange(k)

    def limit(self, rows, p):
        """→ the stress at which it yields after plastic strain p, and how steeply that grows; rows: elements"""
        P, S = self.p[self.body[rows]], self.s[self.body[rows]]
        k = np.clip((p[:, None] >= P).sum(1) - 1, 0, P.shape[1] - 1)
        at = np.arange(len(k))
        n = np.minimum(k + 1, P.shape[1] - 1)
        slope = np.where(n > k, (S[at, n] - S[at, k]) / np.where(n > k, P[at, n] - P[at, k], 1), 0)
        return S[at, k] + slope * (p - P[at, k]), slope

    def answer(self, rows, e, ep, p):
        """rows: elements (e,); e: strain (e, q, 6) without what heat does freely; ep, p: what has yielded before.
        → stress, new ep, new p, and what the stiffness needs: (theta, theta bar, flow direction)"""
        lam, mu = self.lam[rows][:, None], self.mu[rows][:, None]
        q = e - ep
        tr = q[..., :3].sum(-1)
        dev = q - tr[..., None] / 3 * ONE
        size = np.sqrt((dev ** 2 @ SHEAR))
        vm = np.sqrt(1.5) * 2 * mu * size
        E = np.broadcast_to(rows[:, None], vm.shape)
        now, _ = self.limit(E.ravel(), p.ravel())
        over = np.flatnonzero(vm.ravel() > now * (1 + 1e-7))
        d, slope = np.zeros(vm.size), np.zeros(vm.size)
        if len(over):
            el, v, p0, g3 = E.ravel()[over], vm.ravel()[over], p.ravel()[over], 3 * self.mu[E.ravel()[over]]
            x = np.zeros(len(over))
            for _ in range(30):
                s, h = self.limit(el, p0 + x)
                r = v - g3 * x - s
                x = np.maximum(x + r / (g3 + h), 0)
                if np.abs(r).max() < 1e-9 * v.max():
                    break
            d[over], slope[over] = x, self.limit(el, p0 + x)[1]
        d, slope = d.reshape(vm.shape), slope.reshape(vm.shape)
        n = dev / np.maximum(size, 1e-300)[..., None]
        theta = np.where(d > 0, 1 - 3 * mu * d / np.maximum(vm, 1e-300), 1.0)
        bar = np.where(d > 0, 1 / (1 + slope / 3 / mu) - (1 - theta), 0.0)
        S = ((lam + 2 * mu / 3) * tr)[..., None] * ONE + (2 * mu * theta)[..., None] * dev
        return S, ep + (np.sqrt(1.5) * d)[..., None] * n, p + d, (theta, bar, n)


def strain(d, large):
    """From the slopes of the movement (…, 3, 3)."""
    e = (d + d.swapaxes(-1, -2)) / 2
    if large:
        e = e + d.swapaxes(-1, -2) @ d / 2
    return e[..., I6, J6]


def full(S):
    return S[..., np.array([[0, 3, 5], [3, 1, 4], [5, 4, 2]])]


class Solid:
    """The bodies: forces and stiffness for a given movement, and what they remember of earlier steps."""

    def __init__(self, X, T, metal, pat, large=False, heat=None):
        self.X, self.T, self.metal, self.pat, self.large, self.heat = X, T, metal, pat, large, heat
        self.ep, self.p = np.zeros((len(T), 4, 6)), np.zeros((len(T), 4))
        self.geo = [fem.slopes(X, T[s]) for s in fem.parts(len(T))]

    def look(self, u, share=1.0, stiff=True):
        """→ forces at the nodes, stiffness blocks or None, stress, (ep, p) if this is where the step ends"""
        T, n = self.T, len(self.X)
        f, data = np.zeros((n, 3)), self.pat.zeros(3) if stiff else None
        S_, ep_, p_ = np.empty_like(self.ep), np.empty_like(self.ep), np.empty_like(self.p)
        for s, (g, v) in zip(fem.parts(len(T)), self.geo):
            d = np.einsum("eai,eqaj->eqij", u[T[s]], g)
            e = strain(d, self.large)
            if self.heat is not None:
                e = e - share * self.heat[s][..., None] * ONE
            rows = np.arange(s.start, s.stop)
            S, ep_[s], p_[s], (theta, bar, N) = self.metal.answer(rows, e, self.ep[s], self.p[s])
            S_[s] = S
            F = np.eye(3) + d if self.large else None
            P = full(S) if F is None else F @ full(S)
            np.add.at(f, T[s].ravel(), np.einsum("eqij,eqaj,eq->eai", P, g, v, optimize=True).reshape(-1, 3))
            if not stiff:
                continue
            m, q = len(rows), g.shape[1]
            # movement of the nodes → strain, with shear × √2 so that sums over the tensor become plain products
            B = np.zeros((m, q, 6, 10, 3))
            if F is None:
                for k in range(6):
                    i, j = I6[k], J6[k]
                    w = 0.5 if k < 3 else np.sqrt(0.5)
                    B[:, :, k, :, i] += w * g[..., j]
                    B[:, :, k, :, j] += w * g[..., i]
            else:
                for k in range(6):
                    i, j = I6[k], J6[k]
                    w = 0.5 if k < 3 else np.sqrt(0.5)
                    B[:, :, k] = w * (g[..., j][..., None] * F[:, :, None, :, i] + g[..., i][..., None] * F[:, :, None, :, j])
            B = B.reshape(m, q, 6, 30)
            lam, mu = self.metal.lam[rows][:, None], self.metal.mu[rows][:, None]
            C = np.zeros((m, q, 6, 6))
            C[..., range(6), range(6)] = (2 * mu * theta)[..., None]
            C[..., :3, :3] += (lam + 2 * mu / 3 * (1 - theta))[..., None, None]
            hit = bar != 0
            if hit.any():
                N = N[hit] * np.sqrt(SHEAR)
                C[hit] -= (2 * np.broadcast_to(mu, bar.shape)[hit] * bar[hit])[:, None, None] * N[:, :, None] * N[:, None, :]
            K = (B.swapaxes(2, 3) @ (C @ B * v[..., None, None])).sum(1).reshape(m, 10, 3, 10, 3).swapaxes(2, 3)
            if self.large:
                K = K + np.einsum("eqai,eqij,eqbj,eq->eab", g, full(S), g, v, optimize=True)[..., None, None] * np.eye(3)
            self.pat.add(data, 0, K, s)
        return f, data, S_, (ep_, p_)

    def true(self, u, S):
        """The stress on the moved shape, which is what the material feels."""
        if not self.large:
            return S
        out = np.empty_like(S)
        for s, (g, _) in zip(fem.parts(len(self.T)), self.geo):
            F = np.eye(3) + np.einsum("eai,eqaj->eqij", u[self.T[s]], g)
            out[s] = (F @ full(S[s]) @ F.swapaxes(2, 3) / np.linalg.det(F)[..., None, None])[..., I6, J6]
        return out


class Touch:
    """Faces that press on each other and rub: Coulomb friction with a very stiff spring where they stick."""

    def __init__(self, X, pairs, which, k, rub):
        """pairs: (t, 12) nodes on both sides; k: stiffness per area, rub: friction coefficient of each triangle"""
        _, dA = fem.on_faces(X, pairs[:, :6])
        self.pairs, self.which, self.k, self.kt, self.rub = pairs, which, k[:, None], k[:, None] / 10, rub[:, None]
        self.area = np.linalg.norm(dA, axis=2)
        self.d = dA / self.area[..., None]
        self.side = np.hstack([-fem.TRI_N, fem.TRI_N])
        self.stuck = np.zeros((*self.area.shape, 3))  # where the faces stuck to each other last

    def look(self, u, pat, data):
        """Adds its stiffness to data. → forces at the nodes, (pressure, rubbing stress, slip)"""
        w = np.einsum("tai,qa->tqi", u[self.pairs], self.side)
        gap = np.einsum("tqi,tqi->tq", w, self.d)
        on = gap <= 0
        p = -self.k * gap * on
        slip = w - gap[..., None] * self.d
        t = (self.kt * on)[..., None] * (slip - self.stuck)
        size, most = np.linalg.norm(t, axis=2), self.rub * p
        moves = size > most
        share = np.where(moves, most / np.maximum(size, 1e-300), 1.0)
        now = t * share[..., None]
        out = np.zeros_like(u)
        np.add.at(out, self.pairs.ravel(), np.einsum("tqi,qa,tq->tai", now - p[..., None] * self.d, self.side, self.area).reshape(-1, 3))
        if data is not None:
            nn = self.d[..., :, None] * self.d[..., None, :]
            D = (self.k * on)[..., None, None] * nn
            if (self.rub > 0).any():
                a = t / np.maximum(size, 1e-300)[..., None]
                # where it slides, the push no longer grows along the slide
                D = D + (self.kt * share * on)[..., None, None] * (np.eye(3) - nn - (moves * 0.999)[..., None, None] * a[..., :, None] * a[..., None, :]) * (self.rub > 0)[..., None, None]
            pat.add(data, self.which, np.einsum("qa,qb,tq,tqij->tabij", self.side, self.side, self.area, D, optimize=True))
        return out, (p, now, slip)

    def keep(self, state):
        p, t, slip = state
        self.stuck = slip - t / self.kt[..., None]

    def nodal(self, q, n):
        """Mean of a value at the points around each node."""
        out, w = np.zeros(n), np.zeros(n)
        for S in (self.pairs[:, :6], self.pairs[:, 6:]):
            np.add.at(out, S.ravel(), np.repeat((q * self.area).sum(1), 6))
            np.add.at(w, S.ravel(), np.repeat(self.area.sum(1), 6))
        return out / np.maximum(w, 1e-300)


def follow(solid, touch, base, f, Q, held, val, shares, tell=lambda i, n, k: None, tol=1e-3):
    """Goes through the shares of the load one after the other. base: stiffness of springs, blocks. → for each share reached
    {share, u, S, p, pull (force that the supports give), touch}, and the share where it stopped (None when it went to the end)"""
    X, pat = solid.X, solid.pat
    u = np.zeros_like(X)
    out, done, B = [], 0.0, pat.matrix(base) if np.any(base) else None
    free, largest, most = 1.0 - held, [np.linalg.norm(f)], []
    turn = lambda v: np.einsum("nij,ni->nj", Q, v)

    def balance(u, share, stiff=True):
        g, data, S, after = solid.look(u, share, stiff)
        if B is not None:
            g += (B @ u.ravel()).reshape(u.shape)
            if stiff:
                data += base
        state = None
        if touch is not None:
            q, state = touch.look(u, pat, data)
            g += q
        return g, data, S, after, state

    def go(u, share, i):
        """One step. → movement and all that belongs to it"""
        best, first = np.inf, None
        g, data, S, after, state = balance(u, share)
        for k in range(40):
            tell(i, len(shares), k)
            due = share * val - turn(u) * held
            system = fem.System(pat, data, solid.T, X, Q, held, fem.rigid(X + u if solid.large else X))
            K = pat.matrix(data)
            step = system.answer(K, share * f - g, due, tol=1e-4, most=300)
            if not most:  # the supports never pull much harder than they would if nothing gave way
                most.append(3 * np.linalg.norm(turn((K @ step.ravel()).reshape(u.shape)) * held) / max(abs(share), 1e-9))
            for cut in (1, 0.5, 0.25):  # shorter when the full step makes things worse; a thin part that turns may well go through that
                new = u + (step if k == 0 or cut == 1 else cut * step)
                g, data, S, after, state = balance(new, share)
                rest = np.linalg.norm(turn(share * f - g) * free)
                if k == 0 or not rest > 2 * (first if solid.large else best) or cut == 0.25:
                    break
            u = new
            if not np.isfinite(rest):
                raise Unsolved("denge bulunamadı")
            largest[0] = max(largest[0], min(np.linalg.norm(turn(g) * held), most[0]), 1e-300)
            size = largest[0]
            moved = np.linalg.norm(step) / max(np.linalg.norm(u), 1e-300)
            if rest < tol * size and (moved < 2e-2 or rest < 0.1 * tol * size):
                return u, g, S, after, state
            if solid.large and np.linalg.norm(u, axis=1).max() > 50 * np.ptp(X, axis=0).max():
                raise Unsolved("denge bulunamadı")
            first = first or rest
            if k > 12 and rest > 0.5 * best and rest > 20 * tol * size:
                raise Unsolved("denge bulunamadı")
            best = min(best, rest)
        if rest < 10 * tol * size:
            return u, g, S, after, state
        raise Unsolved("denge bulunamadı")
    stop, before = None, None
    for i, goal in enumerate(shares):
        step, tries = goal - done, 0
        while abs(goal - done) > 1e-9:
            to = done + np.sign(goal - done) * min(abs(step), abs(goal - done))
            try:
                # on the same way as the step before, as far as it goes on evenly
                ahead = (to - done) / (done - before[0]) if before and not tries else 0
                new, g, S, after, state = go(u + max(0, ahead) * (u - before[1]) if ahead > 0 else u, to, i)
            except Unsolved:
                step, tries = step / 2.5, tries + 1
                if tries > 4:
                    stop = done
                    break
                continue
            before = (done, u)
            u, done = new, to
            solid.ep, solid.p = after
            if touch is not None:
                touch.keep(state)
        if stop is None or not out or abs(out[-1]["share"] - done) > 1e-9:
            if done or i:
                out.append({"share": done, "u": u, "S": S, "p": solid.p, "pull": g - done * f, "touch": state})
        if stop is not None:
            break
    if not out:
        raise Unsolved("Yükün ilk adımında bile denge bulunamadı. Mesnetleri ve temas ayarını denetleyin")
    return out, stop
