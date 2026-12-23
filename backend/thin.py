"""Analyses of thin parts with shell elements: a sheet-metal part as it was modelled, or surfaces that are given a thickness."""
import math
from types import SimpleNamespace

import numpy as np
from scipy.sparse import csr_matrix
from scipy.sparse.csgraph import connected_components
from scipy.spatial import cKDTree

import meshing
from fem import Holds, Unsolved
from shells import Held, Sheet
from simulate import Case, num, pack


class Thin(Case):
    """A study in which every body is a sheet. Nodes lie halfway through the thickness and carry three movements and three turns."""

    def _model(self, bodies):
        self.solid = {k: bool(b.cq().Solids()) for k, b in bodies.items()}
        if any(self.solid.values()) and not all(self.solid.values()):
            raise ValueError("Kabuk analizine ya katı gövdeler ya da yüzey gövdeleri girebilir, ikisi birlikte olmaz")
        whole = all(self.solid.values())
        if whole and len(bodies) > 1:
            self.notes.append("Kabuk analizinde ayrı katı gövdeler birbirine bağlanmaz; her biri kendi mesnedini ister. Kaynaklı parçaları önce tek gövdede birleştirin")
        return meshing.Model(bodies, together=not whole, sheets=True)

    # ---------- the mesh ----------

    def make_mesh(self, sizes=None):
        model = self.model
        thick, use, back = {}, np.zeros(model.faces.Extent() + 1, bool), np.zeros(model.faces.Extent() + 1, bool)
        owner = np.zeros(len(use), int)
        for i, bid in enumerate(model.ids):
            for k in range(1, model.bodies[bid].map.Extent() + 1):
                owner[model.of_face[bid, k]] = i
        area = 0.0
        if all(self.solid.values()):
            for i, bid in enumerate(model.ids):
                b = model.bodies[bid]
                F = [f for f, _ in b.faces()]
                size = np.array([cq_area(f) for f in F])
                deep = np.array([behind(b, f) if a > 1e-3 * size.max() else np.inf for f, a in zip(F, size)])
                order = np.argsort(deep)
                t = deep[order][np.searchsorted(np.cumsum(size[order]), 0.5 * size[np.isfinite(deep)].sum())]
                sides = np.abs(deep - t) < 0.12 * t
                one, other = self.halves(bid, b, sides, size, t)
                thick[i] = t
                for n in one:
                    use[model.of_face[bid, n]] = True
                for n in other:
                    back[model.of_face[bid, n]] = True
                area += size[[n - 1 for n in one]].sum()
                if math.sqrt(size[[n - 1 for n in one]].sum()) < 8 * t:
                    self.notes.append(f"{self.name(bid)} ince bir parça değil (et kalınlığı {t:.3g} mm); kabuk yerine katı elemanlarla çözün")
        else:
            t = num(self.study, "thick")
            if not t > 0:
                raise ValueError("Yüzey gövdeleri için et kalınlığını verin")
            use[1:] = True
            thick = {i: t for i in range(len(model.ids))}
            area = model.area()
        X, T, face, lines, h = meshing.surface(model, self.study.get("mesh") or {}, area, lambda t: self.tell(0.05, t))
        on = use[face]
        used, back_to = np.unique(T[on], return_inverse=True)
        self.outer, self.every = X[used], (X, T, face, lines, back)
        self.at = np.full(len(X), -1)
        self.at[used] = np.arange(len(used))
        T1 = back_to.reshape(-1, 3)
        self.face, self.body = face[on], owner[face[on]]
        self.t = np.array([thick[i] for i in range(len(model.ids))])[self.body]
        self.offset = bool(all(self.solid.values()))
        n, a = facing(self.outer, T1)
        P = self.outer
        if self.offset:
            tn = np.zeros(len(P))
            tn[T1.ravel()] = np.repeat(self.t, 3)
            P = P - self.eased(P, T1, corners(T1, n, a, len(P)) * tn[:, None] / 2, n, h)
        self.mesh = SimpleNamespace(X=P, T=T1, body=self.body, info={"nodes": len(P), "elements": len(T1), "size": round(h, 4), "quality": [1, 1], "poor": 0, "shell": 1, "thick": sorted({round(float(q), 4) for q in thick.values()})})
        E, nu = self.per_element("E", "elastisite modülü"), self.per_element("nu", "Poisson oranı", True)
        self.sheet = Sheet(P, T1, self.t, E, nu)
        self.vol = self.sheet.area * self.t
        self.copies, self.temp = np.zeros(0, int), None

    def eased(self, X, T, d, normal, h):
        """The way of the nodes to the middle. At a fold it also leads along the sheets, by half a thickness: the nodes around
        follow, so that the triangles beside the fold are not squeezed."""
        n = len(X)
        A = np.zeros((n, 3, 3))
        np.add.at(A, T.ravel(), np.repeat(normal[:, :, None] * normal[:, None, :], 3, 0))
        w, V = np.linalg.eigh(A)
        across = w > 0.03 * w[:, -1:]  # directions in which the way is given
        E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
        e, k = np.unique(E, axis=0, return_counts=True)
        P = np.einsum("nij,nj,nkj->nik", V, across.astype(float), V)
        slide = np.eye(3) - P
        rim = e[k == 1]
        if len(rim):  # on an open edge only along it, and not at its corners
            s = X[rim[:, 1]] - X[rim[:, 0]]
            s /= np.linalg.norm(s, axis=1)[:, None]
            B = np.zeros((n, 3, 3))
            np.add.at(B, rim.ravel(), np.repeat(s[:, :, None] * s[:, None, :], 2, 0))
            at = np.unique(rim)
            v, U = np.linalg.eigh(B[at])
            straight = v[:, 2] > 0.98 * v.sum(1)
            line = U[:, :, 2]
            slide[at] = np.where(straight[:, None, None], line[:, :, None] * line[:, None, :], 0) @ slide[at]
        given = np.einsum("nij,nj->ni", P, d)
        count = np.maximum(np.bincount(e.ravel(), minlength=n), 1)[:, None]
        out = given.copy()
        for _ in range(int(min(400, 10 + 40 * (self.t.max() / h) ** 2))):
            around = np.zeros((n, 3))
            np.add.at(around, e[:, 0], out[e[:, 1]])
            np.add.at(around, e[:, 1], out[e[:, 0]])
            out = given + np.einsum("nij,nj->ni", slide, around / count)
        return out

    def halves(self, bid, b, sides, size, t):
        """The faces on the two sides of a thin body, by number. The larger side comes first."""
        n = len(sides)
        link = [(b.map.FindIndex(p) - 1, b.map.FindIndex(q) - 1) for p, q in pairs_of(b)]
        link = [(p, q) for p, q in link if sides[p] and sides[q]]
        g = csr_matrix((np.ones(len(link)), tuple(np.array(link).T)), shape=(n, n)) if link else csr_matrix((n, n))
        _, piece = connected_components(g, directed=False)
        sums = {c: size[(piece == c) & sides].sum() for c in set(piece[sides].tolist())}
        order = sorted(sums, key=lambda c: -sums[c])
        good = len(order) >= 2 and sums[order[1]] > 0.4 * sums[order[0]] and sum(sums[c] for c in order[2:]) < 0.1 * sums[order[0]] and sum(sums.values()) > 0.6 * size.sum()
        if not good:
            raise ValueError(f"{self.name(bid)} kabuk olarak çözülemiyor: et kalınlığı her yerde aynı değil veya duvarlar kollara ayrılıyor. Katı elemanlarla çözün ya da Orta Yüzey ile yüzey gövdesi çıkarıp onu çözün")
        return [np.flatnonzero((piece == c) & sides) + 1 for c in order[:2]]

    # ---------- where things act ----------

    def patch(self, item, edges=True):
        """The place of a support or load, face by face: [{N, a (area at each entry), n (outward), rim (across the thickness), edge}]"""
        X, T, face, lines, back = self.every
        S, out = self.sheet, []
        c = S.X[S.T].mean(1)
        for q in self.faces(item):
            mine = np.flatnonzero(self.face == q)
            if len(mine):
                out.append(self._flat(mine, 1))
            elif back[q]:
                B = np.flatnonzero(back[face])
                P = X[T[B]].mean(1)
                near = face[B][cKDTree(P).query(c - S.normal * self.t[:, None] / 2)[1]]
                mine = np.flatnonzero((near == q) & (self.body == self.body_of(q)))
                if not len(mine):
                    raise ValueError(f"{item.get('name', 'Bu kalem')}: seçilen yüzün karşılığı kabukta bulunamadı")
                out.append(self._flat(mine, -1))
            else:
                out.append(self._rim(q, item))
        refs = [r for r in item.get("refs") or [] if r.get("e")]
        if refs and not edges:
            raise ValueError(f"{item.get('name', 'Bu kalem')}: burada kenar değil yüz seçin")
        for r in refs:
            on, seg = meshing.Mesh.near_edge(SimpleNamespace(X=X, lines=lines[:, [0, 1, 1]]), self.model, r)
            seg = seg[:, :2]
            if not len(seg):
                raise ValueError("Seçilen kenar ağda bulunamadı")
            seg = self._onto(X[seg])
            out.append({**self._line(seg, np.zeros((len(seg), 3))), "rim": False, "edge": True})
        if not out:
            raise ValueError(f"{item.get('name', 'Bu kalem')}: yüz veya kenar seçilmemiş")
        return out

    def body_of(self, q):
        return next(i for i, bid in enumerate(self.model.ids) for k in range(1, self.model.bodies[bid].map.Extent() + 1) if q in self.model.of_face[bid, k])

    def _flat(self, tris, sign):
        S = self.sheet
        return {"N": S.T[tris].ravel(), "a": np.repeat(S.area[tris] / 3, 3), "n": np.repeat(S.normal[tris] * sign, 3, 0), "rim": False, "edge": False}

    def _onto(self, ends):
        """Pieces of lines on the solid → the nearest nodes of the sheet"""
        d, at = cKDTree(self.outer).query(ends)
        if d.max() > 1.6 * self.t.max() + 1e-6:
            raise ValueError("Seçilen yer kabuğun üstünde değil. İnce kenar yüzünü veya geniş yüzü seçin")
        return at[at[:, 0] != at[:, 1]]

    def _line(self, seg, n):
        X = self.sheet.X
        L = np.linalg.norm(X[seg[:, 1]] - X[seg[:, 0]], axis=1)
        return {"N": seg.ravel(), "a": np.repeat(L / 2, 2), "n": np.repeat(n, 2, 0)}

    def _rim(self, q, item):
        """A narrow face across the thickness: the edge of the sheet that runs along it."""
        X, T, face, _, _ = self.every
        F = T[face == q]
        fn, _ = facing(X, F)
        sides = {tuple(sorted(e)): i for i, t in enumerate(F.tolist()) for e in ((t[0], t[1]), (t[1], t[2]), (t[2], t[0]))}
        mine = np.unique(T[np.isin(face, np.unique(self.face))])
        keep = np.zeros(len(X), bool)
        keep[mine] = True
        rim = self.border()
        hit = [(self.at[a], self.at[b], i) for (a, b), i in sides.items() if keep[a] and keep[b]]
        hit = [h for h in hit if (min(h[:2]), max(h[:2])) in rim]
        if not hit:  # a rounded or chamfered edge lies between
            tree = cKDTree(X[np.unique(F)])
            R = np.array(sorted(rim))
            near = (tree.query(self.outer[R])[0] < 0.9 * self.t.max()).all(1)
            mids = cKDTree(X[F].mean(1))
            hit = [(a, b, mids.query(self.outer[[a, b]].mean(0))[1]) for a, b in R[near].tolist()]
        if not hit:
            raise ValueError(f"{item.get('name', 'Bu kalem')}: seçilen dar yüz kabuğun kenarında değil")
        seg = np.array([h[:2] for h in hit])
        line = self._line(seg, fn[[h[2] for h in hit]])
        t = np.zeros(len(self.sheet.X))
        t[self.sheet.T.ravel()] = np.repeat(self.t, 3)
        return {**line, "a": line["a"] * t[line["N"]], "rim": True, "edge": False}

    def border(self):
        if not hasattr(self, "_border"):
            T = self.sheet.T
            E = np.sort(np.concatenate([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]]), 1)
            e, k = np.unique(E, axis=0, return_counts=True)
            self._border = {tuple(q) for q in e[k == 1].tolist()}
        return self._border

    # ---------- supports ----------

    def supports(self):
        X = self.sheet.X
        move, turn, where, K = Holds(len(X)), Holds(len(X)), [], []
        sheets = not self.offset
        for it in self.study.get("fixtures") or []:
            kind, name = it.get("kind"), it.get("name", "Mesnet")
            L = self.patch(it)
            N = np.unique(np.concatenate([p["N"] for p in L]))
            stiff = np.unique(np.concatenate([p["N"] for p in L if not p["edge"] or sheets] + [np.zeros(0, int)]))  # held through the whole thickness
            if kind == "fixed":
                for d in np.eye(3):
                    move.add(N, d)
                    turn.add(stiff, d)
            elif kind == "slider":
                for p in L:
                    if p["edge"]:
                        raise ValueError(f"{name}: kızaklı mesnet için yüz seçin")
                    at, d = mean_normal(p)
                    move.add(at, d)
                    x = np.cross(d, np.eye(3)[np.abs(d).argmin(1)])
                    x /= np.linalg.norm(x, axis=1)[:, None]
                    turn.add(at, x)
                    turn.add(at, np.cross(d, x))
            elif kind == "hinge":
                p, d = self.axis(it)
                r = X[N] - p
                r -= np.outer(r @ d, d)
                size = np.linalg.norm(r, axis=1)
                ok = size > 1e-9 * max(1, size.max())
                r = r[ok] / size[ok, None]
                move.add(N[ok], r)
                turn.add(N[ok], np.cross(d, r))
                if not it.get("slide"):
                    move.add(N, d)
            elif kind == "disp":
                if it.get("dir"):
                    move.add(N, self.direction(it), num(it, "v"))
                else:
                    given = [(d, num(it, k)) for k, d in zip("xyz", np.eye(3)) if it.get(k) not in (None, "")]
                    if not given:
                        raise ValueError(f"{name}: en az bir yönde değer verin")
                    for d, v in given:
                        move.add(N, d, v)
                    if len(given) == 3 and self.offset:
                        for d in np.eye(3):
                            turn.add(stiff, d)
            elif kind == "spring":
                A = sum(p["a"].sum() for p in L)
                B = np.zeros((len(X), 3, 3))
                for p in L:
                    nn = p["n"][:, :, None] * p["n"][:, None, :]
                    np.add.at(B, p["N"], (num(it, "kn") * nn + num(it, "kt") * (np.eye(3) - nn)) * (p["a"] / A)[:, None, None])
                K.append(B)
            else:
                raise ValueError(f"Bilinmeyen mesnet: {kind}")
            where.append((it, N, len(move.rows)))
        return move, turn, where, K

    def held(self, move, turn):
        Qu, hu, vu = move.close()
        Qr, hr, vr = turn.close()
        return Qu, Qr, np.hstack([hu, hr]), np.hstack([vu, vr])

    def loose(self, Qu, Qr, held, K):
        """Pieces that can still move as a whole: [(piece, how many ways)]"""
        X, T, n = self.sheet.X, self.sheet.T, len(self.sheet.X)
        count, piece = connected_components(csr_matrix((np.ones(2 * len(T)), (np.repeat(T[:, 0], 2), T[:, 1:].ravel())), shape=(n, n)), directed=False)
        out, size = [], float(np.ptp(X, axis=0).max())
        for c in range(count):
            at = np.flatnonzero(piece == c)
            r = (X[at] - X[at].mean(0)) / size
            R = np.zeros((len(at), 6, 6))
            R[:, range(3), range(3)] = 1
            for k, w in enumerate(np.eye(3)):
                R[:, :3, 3 + k] = np.cross(w, r)
                R[:, 3 + k, 3 + k] = 1
            Q = np.zeros((len(at), 6, 6))
            Q[:, :3, :3], Q[:, 3:, 3:] = Qu[at], Qr[at]
            i, j = np.nonzero(held[at])
            rows = [np.einsum("nk,nkm->nm", Q[i, :, j], R[i])] + [R[np.abs(B[at]).max((1, 2)) > 0, :3].reshape(-1, 6) for B in K]
            rows = np.concatenate(rows)
            s = np.linalg.svd(rows, compute_uv=False) if len(rows) else np.zeros(0)
            free = 6 - int((s > 1e-6 * max(1.0, s.max(initial=0))).sum())
            if free:
                out.append((at, free))
        return out

    # ---------- loads ----------

    def loads(self):
        """→ forces and moments at the nodes (n, 6), free strain of each element or None"""
        S, f, heat = self.sheet, np.zeros((len(self.sheet.X), 6)), None

        def put(p, v):
            np.add.at(f[:, :3], p["N"], p["a"][:, None] * v)
        for it in self.study.get("loads") or []:
            kind, v = it.get("kind"), num(it, "v")
            if kind == "pressure":
                for p in self.patch(it, False):
                    put(p, -v * p["n"])
            elif kind == "force":
                L = self.patch(it)
                if len({p["edge"] for p in L}) > 1:
                    raise ValueError(f"{it.get('name', 'Kuvvet')}: yüz ve kenarı aynı yükte birlikte seçmeyin")
                A = sum(p["a"].sum() for p in L)
                if it.get("how", "normal") == "normal" and L[0]["edge"]:
                    raise ValueError(f"{it.get('name', 'Kuvvet')}: kenara etkiyen kuvvet için yön seçin")
                for p in L:
                    put(p, -v / A * p["n"] if it.get("how", "normal") == "normal" else np.broadcast_to(v / A * self.direction(it), p["n"].shape))
            elif kind == "torque":
                p, d = self.axis(it)
                self.resultant(f, self.patch(it, False), np.zeros(3), v * d * (-1 if it.get("flip") and not it.get("axis") else 1), p)
            elif kind == "remote":
                self.resultant(f, self.patch(it, False), *(np.array([num(it, q + k) for k in "xyz"]) for q in "fmp"))
            elif kind == "bearing":
                L, d = self.patch(it, False), self.direction(it)
                total = sum((p["a"] * np.maximum(0, -p["n"] @ d) ** 2).sum() for p in L)
                if total < 1e-9 * sum(p["a"].sum() for p in L):
                    raise ValueError(f"{it.get('name', 'Yatak yükü')}: yatak yükü için silindirik bir yüz ve ona dik bir yön seçin")
                for p in L:
                    put(p, -np.maximum(0, -p["n"] @ d)[:, None] * v / total * p["n"])
            elif kind in ("gravity", "spin"):
                m = S.mass(self.density())[:, 0] + self.laid()
                if kind == "gravity":
                    f[:, :3] += m[:, None] * v * 1000 * self.direction(it)
                else:
                    p, d = self.axis(it)
                    r = S.X - p
                    f[:, :3] += (m * (v * 2 * math.pi / 60) ** 2)[:, None] * (r - np.outer(r @ d, d))
            elif kind == "temp":
                heat = (0 if heat is None else heat) + self.per_element("alpha", "ısıl genleşme katsayısı") * 1e-6 * (v - num(self.opts, "t0", 20))
            elif kind != "mass":
                raise ValueError(f"Bilinmeyen yük: {kind}")
        if heat is not None:
            f += S.warmth(heat)
        return f, heat

    def resultant(self, f, L, F, M, p):
        N, a = np.concatenate([q["N"] for q in L]), np.concatenate([q["a"] for q in L])
        X, A = self.sheet.X[N], a.sum()
        c = (X * a[:, None]).sum(0) / A
        r = X - c
        J = ((r ** 2).sum(1) * a).sum() * np.eye(3) - np.einsum("ki,kj,k->ij", r, r, a)
        M = M + np.cross(p - c, F)
        b = np.linalg.pinv(J, rcond=1e-3, hermitian=True) @ M
        np.add.at(f[:, :3], N, a[:, None] * (F / A + np.cross(b, r)))
        np.add.at(f[:, 3:], N, a[:, None] / A * (M - J @ b))  # what a straight row of nodes can only take as moments

    def laid(self):
        m = np.zeros(len(self.sheet.X))
        for it in self.study.get("loads") or []:
            if it.get("kind") == "mass":
                L = self.patch(it, False)
                A = sum(p["a"].sum() for p in L)
                for p in L:
                    np.add.at(m, p["N"], p["a"] / A * num(it, "v") / 1000)
        return m

    # ---------- the kinds of study ----------

    def run(self):
        kinds = {"static": self.run_static, "modal": self.run_modal, "buckling": self.run_buckling}
        if self.type not in kinds:
            raise ValueError("Kabuk elemanlar statik dayanım, doğal frekans ve burkulma analizinde kullanılabilir. Bu analizde Kabuk seçeneğini kapatın")
        if self.opts.get("plastic") or self.opts.get("large"):
            raise ValueError("Kalıcı şekil değiştirme ve büyük yer değiştirme kabuk elemanlarla hesaplanmıyor. Bu seçenekleri veya Kabuk seçeneğini kapatın")
        if self.study.get("thermal"):
            raise ValueError("Isı analizinden gelen sıcaklıklar kabuk elemanlara aktarılamıyor. Kabuk seçeneğini kapatın")
        self.make_mesh()
        self.regions()
        if self.study.get("only") == "mesh":
            return {**self.picture(None, {}), "type": "mesh", "summary": self.facts()}
        return kinds[self.type]()

    def static(self, buckling=False):
        S = self.sheet
        move, turn, where, springs = self.supports()
        Q = self.held(move, turn)
        f, heat = self.loads()
        if not np.any(f) and not np.any(Q[3]):
            raise ValueError("Yük yok: kuvvet, basınç, ağırlık, sıcaklık veya verilen yer değiştirme ekleyin")
        loose = self.loose(Q[0], Q[1], Q[2], springs)
        self.tell(0.3, "Denklemler kuruluyor")
        K = S.stiffness()
        if loose:
            if not self.opts.get("soft"):
                at = loose[0][0]
                raise Unsolved(f"Model yeterince tutulmuyor: {self.name(self.model.ids[self.body[np.flatnonzero((S.T == at[0]).any(1))[0]]])} hareket edebiliyor. Mesnet ekleyin")
            soft = np.zeros((len(S.X), 6))
            soft[:, :3] = 1e-7 * K.diagonal().reshape(-1, 6)[:, :3].mean()
            K = K + self.diagonal(soft)
            self.notes.append("Serbest kalan yönlerde çok yumuşak yaylar kullanıldı; yükler dengede değilse yer değiştirmeler gerçekçi olmaz")
        for B in springs:
            K = K + self.blocks(B)
        self.tell(0.5, "Çözülüyor")
        eq = Held(K, *Q)
        u, pull = eq.solve(f)
        if buckling:
            return u, heat, eq
        reactions, shares, k, sprung = [], move.shares(pull[:, :3]) if move.rows else [], 0, iter(springs)
        for it, _, upto in where:
            if it.get("kind") == "spring":
                r = -np.einsum("nij,nj->i", next(sprung), u[:, :3])
            else:
                r, k = sum(shares[k:upto], np.zeros(3)), upto
            reactions.append({"id": it.get("id"), "name": it.get("name"), "f": [round(float(v), 4) for v in r]})
        return u, heat, reactions, where

    def diagonal(self, d):
        from scipy.sparse import diags
        return diags(d.ravel()).tocsr()

    def blocks(self, B):
        n = len(B)
        D = np.zeros((n, 6, 6))
        D[:, :3, :3] = B
        from scipy.sparse import bsr_matrix
        return bsr_matrix((D, np.arange(n), np.arange(n + 1)), shape=(6 * n, 6 * n)).tocsr()

    def run_static(self):
        u, heat, reactions, where = self.static()
        S, X = self.sheet, self.sheet.X
        if np.linalg.norm(u[:, :3], axis=1).max() > 2 * self.t.max():
            self.notes.append("Yer değiştirme et kalınlığından büyük. İnce levhalar böyle sehimde gerilerek sertleşir; doğrusal hesap sehimi fazla gösterir")
        self.tell(0.85, "Gerilmeler hesaplanıyor")
        free = 0.0 if heat is None else heat
        sides, err, own = [], 0, 0
        E = self.per_element("E", "elastisite modülü")
        for z in (0.5, -0.5):
            raw = S.stress(u, z, free)
            nodal = self.even(raw)
            sides.append(nodal)
            w = S.area * self.t / E
            weight = np.array([1, 1, 1, 2, 2, 2])
            err += float((((nodal[self.key] - raw) ** 2 @ weight).mean(1) * w).sum())
            own += float(((raw ** 2 @ weight).mean(1) * w).sum())
        error = math.sqrt(err / max(own + err, 1e-300))
        vals, body = np.concatenate(sides), np.tile(self.table_body, 2)
        vm, _, fos, fields = self.judge(vals, body)
        node = np.tile(self.table, 2)
        top = int(np.argmax(vm))
        spot = X[node[top]]
        fixed = [N for it, N, _ in where if it.get("kind") in ("fixed", "disp", "hinge")]
        if fixed and error > 0.03 and np.linalg.norm(X[np.concatenate(fixed)] - spot, axis=1).min() < 1.5 * self.mesh.info["size"]:
            self.notes.append("En yüksek gerilme mesnet kenarında. Burada gerilme ağ inceldikçe büyüyebilir; tasarım kararı için mesnetten uzaktaki değerlere de bakın")
        if error > 0.15:
            self.notes.append(f"Tahmini gerilme hatası yüksek (%{error * 100:.0f}). Daha ince ağ kullanın")
        out = self.picture(u, fields)
        bodies = []
        for i, b in enumerate(self.model.ids):
            at = body == i
            bodies.append({"id": b, "vm": float(vm[at].max()), "fos": None if np.isnan(fos[at]).all() else float(np.nanmin(fos[at])), "disp": float(np.linalg.norm(u[node[at], :3], axis=1).max())})
        load = [float(q) for q in -np.array([r["f"] for r in reactions]).sum(0)] if reactions else [0, 0, 0]
        out["summary"] = {**self.facts(), "vm": float(vm[top]), "vm_at": spot.round(4).tolist(), "disp": float(np.linalg.norm(u[:, :3], axis=1).max()), "fos": None if np.isnan(fos).all() else float(np.nanmin(fos)), "error": error,
                          "reactions": reactions, "load": load, "bodies": bodies}
        return out

    def run_modal(self):
        count = int(max(1, min(30, num(self.opts, "modes", 6))))
        move, turn, _, springs = self.supports()
        Q = self.held(move, turn)
        K = self.sheet.stiffness()
        for B in springs:
            K = K + self.blocks(B)
        M = self.sheet.mass(self.density())
        M[:, :3] += self.laid()[:, None]
        rigid = sum(k for _, k in self.loose(Q[0], Q[1], Q[2], springs))
        self.tell(0.5, "Titreşim biçimleri aranıyor")
        w, U = Held(K, *Q).modes(M, count + rigid)
        order = np.argsort(w)[rigid:]
        w, U = w[order], U[order]
        if rigid:
            self.notes.append(f"Model tam tutulmadığı için {rigid} serbest hareket (0 Hz) var; listede yalnızca titreşim biçimleri gösterilir")
        hz, total = np.sqrt(np.maximum(w, 0)) / 2 / math.pi, M[:, 0].sum()
        part = [(M[:, :3] * u[:, :3]).sum(0) ** 2 / total / (M * u * u).sum() for u in U]
        return self.shapes(U, [{"value": float(f), "part": [round(float(q), 5) for q in p]} for f, p in zip(hz, part)], {"hz": [float(f) for f in hz]})

    def run_buckling(self):
        count = int(max(1, min(10, num(self.opts, "modes", 3))))
        u, heat, eq = self.static(True)
        self.tell(0.6, "Burkulma biçimleri aranıyor")
        w, U = eq.buckling(self.sheet.geometric(u, 0.0 if heat is None else heat), count)
        if not len(w):
            raise Unsolved("Bu yükler altında burkulma yok: model basılmıyor, çekiliyor. Yükün yönünü denetleyin")
        if w[0] < 1:
            self.notes.append("Burkulma katsayısı 1'in altında: model bu yükü taşıyamadan burkulur")
        return self.shapes(U, [{"value": float(v)} for v in w], {"factors": [float(v) for v in w]})

    def shapes(self, U, frames, more):
        out, kept = self.picture(None, {}), []
        for u, f in zip(U, frames):
            u = u / np.linalg.norm(u[:, :3], axis=1).max()
            d = self.lifted(u)
            f["disp"] = pack(d)
            kept.append({"u": d})
        self.keep["frames"] = kept
        return {**out, "frames": frames, "summary": {**self.facts(), **more}}

    # ---------- what is sent back ----------

    def regions(self):
        """Parts of the sheet without a sharp fold: stresses are evened out only within them. A node has one entry for each part it is in."""
        S = self.sheet
        T, n = S.T, len(S.X)
        E = np.sort(np.stack([T[:, [0, 1]], T[:, [1, 2]], T[:, [2, 0]]], 1), 2).reshape(-1, 2)
        key = E[:, 0].astype(np.int64) * n + E[:, 1]
        order = np.argsort(key, kind="stable")
        same = np.flatnonzero(key[order][1:] == key[order][:-1])
        a, b = order[same] // 3, order[same + 1] // 3
        ok = np.einsum("ij,ij->i", S.normal[a], S.normal[b]) > math.cos(math.radians(35))
        lone = np.bincount(np.unique(key, return_inverse=True)[1])[np.unique(key, return_inverse=True)[1]]
        ok &= lone[order[same]] == 2  # where three sheets meet nothing is evened out
        _, piece = connected_components(csr_matrix((np.ones(ok.sum()), (a[ok], b[ok])), shape=(len(T),) * 2), directed=False)
        codes = piece[:, None].astype(np.int64) * n + T
        table, inv = np.unique(codes, return_inverse=True)
        self.key, self.table = inv.reshape(-1, 3), table % n
        self.table_body = np.zeros(len(table), int)
        self.table_body[self.key.ravel()] = np.repeat(self.body, 3)
        self.table_n = corners(self.key, S.normal, S.area, len(table))
        self.table_t = np.zeros(len(table))
        self.table_t[self.key.ravel()] = np.repeat(self.t, 3)

    def even(self, S):
        w = np.repeat(self.sheet.area, 3)
        total = np.bincount(self.key.ravel(), w, len(self.table))
        return np.stack([np.bincount(self.key.ravel(), w * S[..., j].ravel(), len(self.table)) for j in range(6)], 1) / total[:, None]

    def lifted(self, u):
        """Movements of the outside (top, then bottom) from those of the middle."""
        a = np.cross(u[self.table, 3:], self.table_n * self.table_t[:, None] / 2)
        return np.concatenate([u[self.table, :3] + a, u[self.table, :3] - a])

    def picture(self, u, fields):
        """The sheet with its thickness: both sides and the edges between them."""
        S, k, t = self.sheet, len(self.table), self.key
        half = self.table_n * self.table_t[:, None] / 2
        P = np.concatenate([S.X[self.table] + half, S.X[self.table] - half])
        E = np.concatenate([t[:, [0, 1]], t[:, [1, 2]], t[:, [2, 0]]])
        code = np.sort(E, 1)
        _, first, count = np.unique(code[:, 0].astype(np.int64) * k + code[:, 1], return_index=True, return_counts=True)
        B = E[first[count == 1]]
        # an edge of a part with its fold neighbour is no outer edge
        real = self.border()
        B = np.array([e for e in B.tolist() if (min(self.table[e]), max(self.table[e])) in real], int).reshape(-1, 2)
        walls = np.concatenate([np.stack([B[:, 0], B[:, 0] + k, B[:, 1] + k], 1), np.stack([B[:, 0], B[:, 1] + k, B[:, 1]], 1)])
        tri = np.concatenate([t, t[:, ::-1] + k, walls])
        rim = np.unique(np.sort(E, 1), axis=0)
        X, _, _, lines, _ = self.every
        L = self.at[lines]
        L = L[(L >= 0).all(1)]
        one = np.full(len(S.X), -1)
        one[self.table[::-1]] = np.arange(k)[::-1]
        L = one[L]
        body = np.tile(self.table_body, 2)
        out = {"type": self.type, "nodes": 2 * k, "pos": pack(P), "tri": pack(tri, "u4"), "rim": pack(np.concatenate([rim, rim + k]), "u4"), "lines": pack(np.concatenate([L, L + k, np.stack([B[:, 0], B[:, 0] + k], 1)[:0]]), "u4"),
               "body": pack(body, "u1") if len(self.model.ids) < 256 else None, "bodies": self.model.ids, "notes": self.notes, "fields": {q: pack(v) for q, v in fields.items()}}
        d = None if u is None else self.lifted(u)
        if d is not None:
            out["disp"] = pack(d)
        a, b, c = t.T
        T = np.concatenate([np.stack(q, 1) for q in ((a + k, b + k, c + k, a), (b + k, c + k, a, b), (c + k, a, b, c))])
        self.keep = {"X": P, "T": T, "u": d, "fields": fields, "table": None, "at": T}
        return out


def behind(body, face):
    """How thick the part is behind the middle of a face; endless where nothing is hit."""
    from OCP.BRepAdaptor import BRepAdaptor_Surface
    from OCP.BRepTools import BRepTools
    from OCP.BRepTopAdaptor import BRepTopAdaptor_FClass2d
    from OCP.gp import gp_Dir, gp_Lin, gp_Pnt, gp_Pnt2d, gp_Vec
    from OCP.IntCurvesFace import IntCurvesFace_ShapeIntersector
    from OCP.TopAbs import TopAbs_IN, TopAbs_REVERSED
    s, a, b, c, d = BRepAdaptor_Surface(face), *BRepTools.UVBounds_s(face)
    inside, size = BRepTopAdaptor_FClass2d(face, 1e-7), 1e-5 * body.cq().BoundingBox().DiagonalLength
    seen = IntCurvesFace_ShapeIntersector()
    seen.Load(body.shape, 1e-7)
    got = []
    for u, v in ((0.5, 0.5), (0.31, 0.42), (0.73, 0.61), (0.42, 0.77), (0.6, 0.23), (0.13, 0.13), (0.87, 0.13), (0.13, 0.87), (0.87, 0.87), (0.05, 0.5), (0.95, 0.5), (0.5, 0.05), (0.5, 0.95)):
        u, v = a + u * (b - a), c + v * (d - c)
        if inside.Perform(gp_Pnt2d(u, v)) != TopAbs_IN:
            continue
        p, x, y = gp_Pnt(), gp_Vec(), gp_Vec()
        s.D1(u, v, p, x, y)
        n = x.Crossed(y)
        if n.Magnitude() < 1e-12:
            continue
        if face.Orientation() != TopAbs_REVERSED:
            n.Reverse()  # into the material
        seen.Perform(gp_Lin(p, gp_Dir(n)), size, 1e9)
        W = [seen.WParameter(i) for i in range(1, seen.NbPnt() + 1)]
        got.append(min(W, default=np.inf))
        if len(got) == 3:
            break
    return float(np.median(got)) if got else np.inf


def cq_area(face):
    import cadquery as cq
    return cq.Face(face).Area()


def pairs_of(body):
    """Faces that share an edge."""
    from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE
    from OCP.TopExp import TopExp
    from OCP.TopTools import TopTools_IndexedDataMapOfShapeListOfShape
    m = TopTools_IndexedDataMapOfShapeListOfShape()
    TopExp.MapShapesAndAncestors_s(body.shape, TopAbs_EDGE, TopAbs_FACE, m)
    for i in range(1, m.Extent() + 1):
        L = list(m.FindFromIndex(i))
        for a in range(len(L)):
            for b in range(a):
                if not L[a].IsSame(L[b]):
                    yield L[a], L[b]


def facing(X, T):
    P = X[T]
    n = np.cross(P[:, 1] - P[:, 0], P[:, 2] - P[:, 0])
    a = np.linalg.norm(n, axis=1)
    return n / a[:, None], a / 2


def corners(T, n, a, count):
    """At every node the vector that stands off by 1 from all the flat pieces around it."""
    A, b = np.zeros((count, 3, 3)), np.zeros((count, 3))
    w = np.repeat(a, 3)
    N = np.repeat(n, 3, 0)
    np.add.at(A, T.ravel(), w[:, None, None] * N[:, :, None] * N[:, None, :])
    np.add.at(b, T.ravel(), w[:, None] * N)
    v = np.einsum("nij,nj->ni", np.linalg.pinv(A, rcond=0.03, hermitian=True), b)
    size = np.linalg.norm(v, axis=1)
    return v * np.minimum(1, 2 / np.maximum(size, 1e-12))[:, None]


def mean_normal(p):
    at, inv = np.unique(p["N"], return_inverse=True)
    n = np.zeros((len(at), 3))
    np.add.at(n, inv, p["n"] * p["a"][:, None])
    return at, n / np.maximum(np.linalg.norm(n, axis=1), 1e-300)[:, None]
