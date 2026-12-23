"""Analyses of the model: strength, vibration, buckling, heat, fatigue and response to a vibrating load.

A study is {type, bodies: {body: material}, fixtures: [...], loads: [...], mesh: {...}, opts: {...}}. Faces and edges are given by
the names that the modelling features use. Lengths in mm, forces in N, stresses in MPa, temperatures in °C.
"""
import base64
import math

import numpy as np
import scipy.sparse as sp
from OCP.TopoDS import TopoDS
from scipy.sparse.csgraph import connected_components

import fem
import meshing
import nonlinear
from fem import Holds, Pattern, System, Unsolved
from kernel import Lost, axis_of, find_face

SIGMA = 5.670374419e-11  # Stefan-Boltzmann in mW/mm²K⁴


def num(p, k, d=0.0):
    v = p.get(k, d)
    try:
        v = float(v)
    except (TypeError, ValueError):
        raise ValueError(f"Hesaplanamayan değer: {v}")
    return v if math.isfinite(v) else d


def pack(a, kind="f4"):
    return base64.b64encode(np.ascontiguousarray(a, kind).tobytes()).decode()


def unit(v, what="Yön"):
    v = np.array(v, float)
    n = np.linalg.norm(v)
    if n < 1e-12:
        raise ValueError(f"{what} seçilmemiş")
    return v / n


class Case:
    """One study on one model: the mesh, and everything that is worked out on it."""

    def __init__(self, st, study, names, tell):
        self.st, self.study, self.names, self.tell = st, study, names, tell
        self.type, self.opts, self.notes = study["type"], study.get("opts") or {}, []
        want = study.get("bodies") or {}
        chosen = {k: b for k, b in st.bodies.items() if k in want}
        if not chosen:
            raise ValueError("Analize giren gövde yok. Gövdelere malzeme verin")
        self.model = self._model(chosen)
        for a, b in self.model.clash:
            self.notes.append(f"{self.name(a)} ile {self.name(b)} iç içe geçiyor; ortak hacim ilk gövdeye sayıldı")
        self.mats = [want[b] for b in self.model.ids]
        self.mesh = None

    def _model(self, bodies):
        return meshing.Model(bodies)

    def name(self, bid):
        return self.names.get(bid.split("/")[0], bid)

    # ---------- mesh and materials ----------

    def make_mesh(self, sizes=None):
        self.mesh = m = meshing.build(self.model, self.study.get("mesh") or {}, lambda t: self.tell(0.05, t), sizes)
        self.vol = fem.volumes(m.X, m.T)
        self.copies = np.zeros(0, int)
        self.temp = None

    def per_element(self, key, what, zero=False):
        v = []
        for bid, m in zip(self.model.ids, self.mats):
            x = num(m, key)
            if not (x > 0 or (zero and x == 0)):
                raise ValueError(f"{self.name(bid)}: malzemesinin {what} değeri eksik")
            v.append(x)
        return np.array(v)[self.mesh.body]

    def elastic(self):
        E, nu = self.per_element("E", "elastisite modülü"), self.per_element("nu", "Poisson oranı", True)
        if (nu >= 0.4999).any():
            raise ValueError("Poisson oranı 0,5'ten küçük olmalı")
        return fem.lame(E, nu)

    def density(self):
        return self.per_element("rho", "yoğunluk") * 1e-9  # g/cm³ → t/mm³

    # ---------- where things act ----------

    def faces(self, item):
        out = sorted({q for r in item.get("refs") or [] if r.get("f") for q in self.model.faces_for(r)})
        return out

    def tris(self, item):
        F = self.faces(item)
        if not F:
            raise ValueError(f"{item.get('name', 'Bu kalem')}: yüz seçilmemiş")
        return self.mesh.tri[self.mesh.on(F)]

    def direction(self, item, key="dir"):
        d = item.get(key)
        if d is None:
            raise ValueError(f"{item.get('name', 'Bu kalem')}: yön seçilmemiş")
        v = np.array(self.st.axis(d)[1].toTuple()) if isinstance(d, dict) else unit(d)
        return unit(v) * (-1 if item.get("flip") else 1)

    def axis(self, item):
        ref = item.get("axis")
        if not ref:  # the round face itself has an axis
            for r in item.get("refs") or []:
                if r.get("f"):
                    try:
                        p, d = axis_of(TopoDS.Face_s(find_face(self.model.bodies, r)[1]))
                        return np.array(p.toTuple()), unit(d.toTuple())
                    except Lost:
                        raise
                    except ValueError:
                        continue
            raise ValueError(f"{item.get('name', 'Bu kalem')}: eksen seçilmemiş")
        p, d = self.st.axis(ref)
        return np.array(p.toTuple()), unit(d.toTuple()) * (-1 if item.get("flip") else 1)

    # ---------- supports ----------

    def supports(self):
        """→ Holds, [(item, nodes, how many rows of holds there are after it)], springs [(tris, stiffness (t, 7, 3, 3))]"""
        X, holds, where, springs = self.mesh.X, Holds(len(self.mesh.X)), [], []
        for it in self.study.get("fixtures") or []:
            kind, F = it.get("kind"), self.faces(it)
            edges = [r for r in it.get("refs") or [] if r.get("e")]
            if not F and not edges:
                raise ValueError(f"{it.get('name', 'Mesnet')}: yüz veya kenar seçilmemiş")
            nodes = [np.unique(self.mesh.tri[self.mesh.on([q])]) for q in F]
            for r in edges:
                on = self.mesh.near_edge(self.model, r)[0]
                nodes.append(self.everywhere(on))
            N = np.unique(np.concatenate(nodes))
            if kind == "fixed":
                for d in np.eye(3):
                    holds.add(N, d)
            elif kind == "slider":
                for q in F:
                    n, at = self.normals([q])
                    holds.add(at, n)
                if edges:
                    raise ValueError(f"{it.get('name')}: kızaklı mesnet için yüz seçin")
            elif kind == "hinge":
                p, d = self.axis(it)
                r = X[N] - p
                r -= np.outer(r @ d, d)
                size = np.linalg.norm(r, axis=1)
                ok = size > 1e-9 * max(1, size.max())
                holds.add(N[ok], r[ok] / size[ok, None])
                if not it.get("slide"):
                    holds.add(N, d)
            elif kind == "disp":
                if it.get("dir"):
                    holds.add(N, self.direction(it), num(it, "v"))
                else:
                    some = False
                    for k, d in zip("xyz", np.eye(3)):
                        if it.get(k) not in (None, ""):
                            holds.add(N, d, num(it, k))
                            some = True
                    if not some:
                        raise ValueError(f"{it.get('name')}: en az bir yönde değer verin")
            elif kind == "spring":
                tri = self.tris(it)
                _, dA = fem.on_faces(X, tri)
                a = np.linalg.norm(dA, axis=2)
                n = dA / a[..., None]
                nn = n[..., :, None] * n[..., None, :]
                springs.append((tri, (num(it, "kn") * nn + num(it, "kt") * (np.eye(3) - nn)) / a.sum()))
            else:
                raise ValueError(f"Bilinmeyen mesnet: {kind}")
            where.append((it, N, len(holds.rows)))
        return holds, where, springs

    def everywhere(self, nodes):
        """The nodes with those made on top of them."""
        n0 = len(self.mesh.X) - len(self.copies)
        return np.concatenate([nodes, n0 + np.flatnonzero(np.isin(self.copies, nodes))]) if len(self.copies) else nodes

    def normals(self, faces):
        """Outward direction at every node of model faces."""
        tri = self.mesh.tri[self.mesh.on(faces)]
        _, dA = fem.on_faces(self.mesh.X, tri)
        out = np.zeros((len(self.mesh.X), 3))
        np.add.at(out, tri.ravel(), np.repeat(dA.sum(1), 6, 0))
        at = np.unique(tri)
        return out[at] / np.linalg.norm(out[at], axis=1)[:, None], at

    # ---------- loads ----------

    def loads(self, lam=None, mu=None):
        """→ forces at the nodes, free strain at the points of the elements or None"""
        X, T, n = self.mesh.X, self.mesh.T, len(self.mesh.X)
        f, heat = np.zeros((n, 3)), None
        for it in self.study.get("loads") or []:
            kind = it.get("kind")
            label = it.get("name", "Yük")
            if kind == "pressure":
                tri = self.tris(it)
                _, dA = fem.on_faces(X, tri)
                f += fem.spread(X, tri, -num(it, "v") * dA / np.linalg.norm(dA, axis=2)[..., None], n)
            elif kind == "force":
                F, edges = self.faces(it), [r for r in it.get("refs") or [] if r.get("e")]
                if edges:
                    f += self.on_edges(edges, num(it, "v") * self.direction(it))
                    if F:
                        raise ValueError(f"{label}: yüz ve kenarı aynı yükte birlikte seçmeyin")
                    continue
                tri = self.tris(it)
                _, dA = fem.on_faces(X, tri)
                a = np.linalg.norm(dA, axis=2)
                t = -dA / a[..., None] * num(it, "v") / a.sum() if it.get("how", "normal") == "normal" else np.broadcast_to(num(it, "v") / a.sum() * self.direction(it), dA.shape)
                f += fem.spread(X, tri, t, n)
            elif kind == "torque":
                p, d = self.axis(it)
                f += self.resultant(self.tris(it), np.zeros(3), num(it, "v") * d * (-1 if it.get("flip") and not it.get("axis") else 1), p)
            elif kind == "remote":
                f += self.resultant(self.tris(it), np.array([num(it, k) for k in ("fx", "fy", "fz")]), np.array([num(it, k) for k in ("mx", "my", "mz")]), np.array([num(it, k) for k in ("px", "py", "pz")]))
            elif kind == "bearing":
                tri, d = self.tris(it), self.direction(it)
                _, dA = fem.on_faces(X, tri)
                a = np.linalg.norm(dA, axis=2)
                m = -dA / a[..., None]
                p = np.maximum(0, m @ d)
                total = np.einsum("tq,tqi,tq->i", p, m, a) @ d
                if total < 1e-9 * a.sum():
                    raise ValueError(f"{label}: yatak yükü için silindirik bir yüz ve ona dik bir yön seçin")
                f += fem.spread(X, tri, (p * num(it, "v") / total)[..., None] * m, n)
            elif kind in ("gravity", "spin"):
                f += self.inertia(it)
            elif kind == "temp":
                heat = self.free_strain(np.full(len(T) * 4, num(it, "v", 20)).reshape(-1, 4), heat)
            elif kind != "mass":
                raise ValueError(f"Bilinmeyen yük: {kind}")
        if self.temp is not None:
            heat = self.free_strain(np.einsum("ea,qa->eq", self.temp[T], fem.AT_GAUSS), heat)
        if heat is not None and lam is not None:
            f += fem.heat_force(X, T, heat, lam, mu, n)
        return f, heat

    def free_strain(self, temp, before):
        a = self.per_element("alpha", "ısıl genleşme katsayısı") * 1e-6
        e = a[:, None] * (temp - num(self.opts, "t0", 20))
        return e if before is None else before + e

    def on_edges(self, refs, force):
        X, out = self.mesh.X, np.zeros((len(self.mesh.X), 3))
        L = [self.mesh.near_edge(self.model, r)[1] for r in refs]
        L = np.concatenate(L)
        if not len(L):
            raise ValueError("Seçilen kenar ağda bulunamadı")
        s = np.linalg.norm(X[L[:, 1]] - X[L[:, 0]], axis=1)
        w = np.outer(s / s.sum(), [1 / 6, 1 / 6, 2 / 3])
        np.add.at(out, L.ravel(), w.ravel()[:, None] * force)
        return out

    def resultant(self, tri, F, M, p):
        """Tractions on a face that together make force F and moment M about the point p, spread as a stiff part would."""
        X = self.mesh.X
        P, dA = fem.on_faces(X, tri)
        a = np.linalg.norm(dA, axis=2)
        A = a.sum()
        c = np.einsum("tqi,tq->i", P, a) / A
        r = P - c
        J = np.einsum("tq,tq->", (r ** 2).sum(2), a) * np.eye(3) - np.einsum("tqi,tqj,tq->ij", r, r, a)
        b = np.linalg.lstsq(J, M + np.cross(p - c, F), rcond=1e-9)[0]
        return fem.spread(X, tri, F / A + np.cross(b, r), len(X))

    def inertia(self, it):
        """Weight, or what a turning part feels. Masses laid on faces count too."""
        X, T, n = self.mesh.X, self.mesh.T, len(self.mesh.X)
        if it["kind"] == "gravity":
            g = num(it, "v", 9.80665) * 1000 * self.direction(it)
            field = lambda P: np.broadcast_to(g, P.shape)
        else:
            p, d = self.axis(it)
            w = num(it, "v") * 2 * math.pi / 60

            def field(P):
                r = P - p
                return w * w * (r - (r @ d)[..., None] * d)
        P = np.einsum("eai,qa->eqi", X[T], fem.AT_GAUSS)
        f = fem.body_force(X, T, self.density()[:, None, None] * field(P), n)
        for tri, m in self.laid():
            Q, _ = fem.on_faces(X, tri)
            f += fem.spread(X, tri, m[..., None] * field(Q), n)
        return f

    def laid(self):
        """Masses without stiffness on faces: [(triangles, t/mm² at the points)]"""
        for it in self.study.get("loads") or []:
            if it.get("kind") == "mass":
                tri = self.tris(it)
                _, dA = fem.on_faces(self.mesh.X, tri)
                a = np.linalg.norm(dA, axis=2)
                yield tri, np.full(a.shape, num(it, "v") / 1000 / a.sum())

    # ---------- bodies against each other ----------

    def contacts(self, linear):
        """Parts bodies along faces that only touch. → triangles that may press on each other: their nodes on both sides"""
        kind = self.study.get("contact") or "bonded"
        m = self.mesh
        n = self.model.faces.Extent() + 1
        inside = np.zeros(n, bool)
        counts = np.bincount(m.tri_face, minlength=n)
        once = np.array([len(m.on([q])) if counts[q] else 0 for q in range(n)])
        inside[(counts > once)] = True  # seen from two sides
        kinds = {int(q): kind for q in np.flatnonzero(inside)}
        for it in self.study.get("pairs") or []:
            for q in self.faces(it):
                if q in kinds:
                    kinds[q] = it.get("kind", "bonded")
        self.touching = len(kinds)
        if linear and any(k == "contact" for k in kinds.values()):
            self.notes.append("Bu analiz türünde temas eden yüzler yapışık sayıldı")
            kinds = {q: "bonded" if k == "contact" else k for q, k in kinds.items()}
        before = len(m.X)
        one, other, face = m.part([q for q, k in kinds.items() if k != "bonded"])
        if len(m.X) > before:
            self.copies = m.copies
            if self.temp is not None:
                self.temp = np.concatenate([self.temp, self.temp[m.copies]])
        press = np.array([kinds[int(q)] == "contact" for q in face], bool)
        rub = {q: num(self.study, "mu") for q in kinds}
        for it in self.study.get("pairs") or []:
            rub.update({q: num(it, "mu") for q in self.faces(it) if q in rub})
        if any(v < 0 for v in rub.values()):
            raise ValueError("Sürtünme katsayısı eksi olamaz")
        self.rub = np.array([rub[int(q)] for q in face[press]], float)
        return np.hstack([one, other])[press]

    def islands(self):
        """The number of the connected piece that each node belongs to."""
        T, n = self.mesh.T, len(self.mesh.X)
        r = np.repeat(T[:, 0], 9)
        return connected_components(sp.csr_matrix((np.ones(len(r), np.int8), (r, T[:, 1:].ravel())), shape=(n, n)), directed=False)

    def loose(self, Q, held, springs):
        """Pieces that can still move as a whole: [(piece, how)]"""
        X, (count, piece), out = self.mesh.X, self.islands(), []
        sprung = np.unique(np.concatenate([t.ravel() for t, _ in springs])) if springs else np.zeros(0, int)
        for c in range(count):
            at = np.flatnonzero(piece == c)
            R = fem.rigid(X[at])
            H = held[at]
            i, j = np.nonzero(H)
            rows = np.einsum("nk,nkm->nm", Q[at][i, :, j], R[i])
            on = np.isin(at, sprung)
            rows = np.concatenate([rows, R[on].reshape(-1, 6)])
            s, V = (np.linalg.svd(rows, full_matrices=True)[1:] if len(rows) else (np.zeros(0), np.eye(6)))
            rank = int((s > 1e-6 * max(1.0, s.max(initial=0))).sum())
            if rank < 6:
                out.append((at, V[rank:]))
        return out

    def freedom(self, at, V):
        """What a loose piece can still do, in words."""
        body = self.model.ids[self.mesh.body[np.flatnonzero((self.mesh.T == at[0]).any(1))[0]]]
        if len(V) == 6:
            return f"{self.name(body)} hiçbir yerden tutulmuyor"
        # motions that only shift
        slide = [k for k, d in zip("XYZ", np.eye(6)[:3]) if np.linalg.norm(V @ d) > 0.98]
        return f"{self.name(body)} {' ve '.join(slide)} yönünde kayabiliyor" if slide else f"{self.name(body)} dönebiliyor veya kayabiliyor"

    # ---------- strength ----------

    def static(self, linear=False, keep=False):
        m = self.mesh
        pairs = self.contacts(linear)
        X, T, n = m.X, m.T, len(m.X)
        lam, mu = self.elastic()
        holds, where, springs = self.supports()
        Q, held, val = holds.close()
        f, heat = self.loads(lam, mu)
        if not np.any(f) and not np.any(val):
            raise ValueError("Yük yok: kuvvet, basınç, ağırlık, sıcaklık veya verilen yer değiştirme ekleyin")
        loose = self.loose(Q, held, springs)
        soft = np.zeros(n)
        if loose:
            helped = {int(v) for v in pairs.ravel()}
            for at, V in loose:
                touch = any(int(v) in helped for v in at) if helped else False
                if not touch and not self.opts.get("soft"):
                    raise Unsolved(f"Model yeterince tutulmuyor: {self.freedom(at, V)}. Mesnet ekleyin")
                size = np.ptp(X[at], axis=0).max()
                soft[at] = 1e-5 * float((mu * 2.6).mean()) * size / len(at)
            if self.opts.get("soft"):
                self.notes.append("Serbest kalan yönlerde çok yumuşak yaylar kullanıldı; yükler dengede değilse yer değiştirmeler gerçekçi olmaz")
        self.tell(0.2, "Denklemler kuruluyor")
        pat = Pattern(T, n, [t for t, _ in springs] + ([pairs] if len(pairs) else []))
        data = fem.stiffness(X, T, lam, mu, pat, lambda q: self.tell(0.2 + 0.15 * q, "Denklemler kuruluyor"))
        for i, (tri, k) in enumerate(springs):
            pat.add(data, 1 + i, fem.face_blocks(X, tri, k))
        data[pat.diag] += soft[:, None, None] * np.eye(3)
        if not (keep or linear) and (self.opts.get("plastic") or self.opts.get("large") or (len(pairs) and self.rub.any())):
            return self.bent(pat, data, pairs, len(springs) + 1, f, heat, Q, held, val, lam, mu, soft, springs, holds, where)
        u, press = None, None
        if len(pairs):
            u, press, K, system = self.touch(pat, data, pairs, len(springs) + 1, f, Q, held, val)
        else:
            K, system = pat.matrix(data), System(pat, data, T, X, Q, held, fem.rigid(X))
            self.tell(0.4, "Çözülüyor")
            u = system.answer(K, f, val, tell=lambda i: self.tell(min(0.8, 0.4 + i * 0.004), f"Çözülüyor (adım {i})"))
        pull = (K @ u.ravel()).reshape(n, 3) - f
        reactions = self.reactions(pull, u, springs, holds, where)
        push, slack = np.abs(f).sum(), np.abs(soft[:, None] * u).sum()
        if slack > 0.02 * push and push > 0:
            self.notes.append("Bir parçayı tutan bir şey kalmadı: yük onu temas ettiği yüzeyden ayırıyor veya boşta kaydırıyor. Sonuçlar gerçekçi değil; mesnet veya yapışık temas ekleyin")
        size = float(np.ptp(X, axis=0).max())
        if np.linalg.norm(u, axis=1).max() > 0.1 * size:
            self.notes.append("Yer değiştirme parçaya göre çok büyük. Doğrusal hesap burada geçerli değildir; yükü, malzemeyi ve mesnetleri denetleyin")
        S = fem.stresses(X, T, u, lam, mu, heat)
        if keep:
            return u, S, pat, K, system, (Q, held)
        return self.strength(u, S, lam, mu, press, reactions, where, pairs)

    def reactions(self, pull, u, springs, holds, where):
        reactions, shares, k, sprung = [], holds.shares(pull) if holds.rows else [], 0, iter(springs)
        for it, _, upto in where:
            if it.get("kind") == "spring":
                tri, q = next(sprung)
                r = -np.einsum("tabij,tbj->i", fem.face_blocks(self.mesh.X, tri, q), u[tri])
            else:
                r, k = sum(shares[k:upto], np.zeros(3)), upto
            reactions.append({"id": it.get("id"), "name": it.get("name"), "f": [round(float(v), 4) for v in r]})
        return reactions

    def curves(self):
        """The hardening line of each body: its own points, or from the yield to the tensile strength at the elongation."""
        out = []
        for bid, m in zip(self.model.ids, self.mats):
            sy, own = num(m, "sy"), m.get("curve") or []
            if len(own) > 1:
                out.append(own)
            elif m.get("brittle") or not sy > 0:
                self.notes.append(f"{self.name(bid)}: malzemesinin akma dayanımı yok; kalıcı şekil değiştirmesi hesaba katılmadı")
                out.append(None)
            else:
                su, el = num(m, "su"), num(m, "el") / 100
                out.append([(0, sy), (el, su)] if su > sy and el > 0 else [(0, sy)])
        return out

    def softer(self, pairs):
        """The smaller of the elastic moduli on the two sides of each pair of triangles."""
        E, at = self.per_element("E", "elastisite modülü"), np.zeros(len(self.mesh.X))
        for i in range(10):
            at[self.mesh.T[:, i]] = E
        return np.minimum(at[pairs[:, 0]], at[pairs[:, 6]])

    def sides(self, pairs):
        """A number for the two bodies on the sides of each pair of triangles."""
        at = np.zeros(len(self.mesh.X), int)
        for i in range(10):
            at[self.mesh.T[:, i]] = self.mesh.body
        return at[pairs[:, 0]] * len(self.mats) + at[pairs[:, 6]]

    def bent(self, pat, data, pairs, which, f, heat, Q, held, val, lam, mu, soft, springs, holds, where):
        """Strength where the answer does not grow in a straight line with the load: yielding, large movements, friction."""
        m, o = self.mesh, self.opts
        X, T, n = m.X, m.T, len(m.X)
        plastic, large = bool(o.get("plastic")), bool(o.get("large"))
        f0 = f - fem.heat_force(X, T, heat, lam, mu, n) if heat is not None else f  # the steps work out themselves what heat does
        base = data - fem.stiffness(X, T, lam, mu, pat)
        metal = nonlinear.Yielding(lam, mu, m.body, self.curves() if plastic else [None] * len(self.mats))
        solid = nonlinear.Solid(X, T, metal, pat, large, heat)
        touch = nonlinear.Touch(X, pairs, which, 40 * self.softer(pairs) / m.info["size"], self.rub) if len(pairs) else None
        steps = int(max(1, min(50, num(o, "steps") or (5 if plastic or large else 2))))
        shares = list(np.arange(1, steps + 1) / steps)
        if o.get("unload") and plastic:
            shares.append(0.0)
        said = lambda i, count, k: self.tell(0.35 + 0.5 * (i + k / (k + 4)) / count, f"Yük adımı {i + 1}/{count} (deneme {k + 1})")
        R, stop = nonlinear.follow(solid, touch, base, f0, Q, held, val, shares, said)
        top = max(range(len(R)), key=lambda i: R[i]["share"])
        if stop is not None and R[top]["share"] < 1 - 1e-9:
            why = "taşıma gücü bitiyor" if plastic else "parça kayıyor veya aniden biçim değiştiriyor"
            self.notes.append(f"Yükün %{R[top]['share'] * 100:.0f} kadarından sonra denge bulunamadı: orada {why}. Sonuçlar o yüke aittir")
        frames, kept = [], []
        for i, r in enumerate([*[q for j, q in enumerate(R) if j != top], R[top]]):  # the full load last: it is what is shown first
            press = touch.nodal(r["touch"][0], n) if touch else None
            extra = {}
            if plastic:
                extra["peeq"] = (np.repeat(r["p"][..., None], 1, 2), "p")
            if touch and self.rub.any():
                extra["rub"] = (touch.nodal(np.linalg.norm(r["touch"][1], axis=2), n), "n")
            reactions = self.reactions(r["pull"], r["u"], springs, holds, where)
            out = self.strength(r["u"], solid.true(r["u"], r["S"]), lam, mu, press, reactions, where, pairs, extra, r is R[top], (r["p"] > 0).any(1) if plastic else None)
            r["out"] = out
        for r in R:
            q = r["out"]
            frames.append({"value": float(r["share"]), "disp": q["disp"], "fields": q["fields"]})
            kept.append({"u": r["u"], "fields": q["raw"]})
        out = R[top]["out"]
        s = out["summary"]
        s["full"], s["reached"], s["share"] = top, stop is None, float(R[top]["share"])
        if plastic:
            s["peeq"] = float(out["raw"]["peeq"].max())
            s["yielded"] = float((self.vol * (R[top]["p"] > 1e-6).mean(1)).sum() / self.vol.sum())
            if R[-1]["share"] == 0:
                s["left"] = float(np.linalg.norm(R[-1]["u"], axis=1).max())
        if touch:
            p, t, slip = R[top]["touch"]
            a = touch.area
            s["pressed"] = float((p * a).sum())
            sides, pull = self.sides(pairs), np.einsum("tqi,tq->ti", t, a)  # the resultant between each two bodies
            s["rubbed"] = float(sum(np.linalg.norm(pull[sides == q].sum(0)) for q in np.unique(sides)))
            if self.rub.any():
                self.notes.append("Temas yüzeyleri Coulomb sürtünmesiyle ve küçük kaymalı hesaplandı")
            else:
                self.notes.append("Temas yüzeyleri sürtünmesiz ve küçük kaymalı hesaplandı")
        u = R[top]["u"]
        push = np.abs(f0).sum()
        if push > 0 and np.abs(soft[:, None] * u).sum() > 0.02 * push:
            self.notes.append("Bir parçayı tutan bir şey kalmadı: yük onu temas ettiği yüzeyden ayırıyor veya sürtünmeye rağmen kaydırıyor. Sonuçlar gerçekçi değil; mesnet veya yapışık temas ekleyin")
        if not large and np.linalg.norm(u, axis=1).max() > 0.1 * np.ptp(X, axis=0).max():
            self.notes.append("Yer değiştirme parçaya göre çok büyük. Seçeneklerden Büyük Yer Değiştirme'yi açın")
        self.keep["frames"] = kept
        for q in ("raw",):
            out.pop(q)
        return {**out, "frames": frames, "notes": self.notes}

    def touch(self, pat, data, pairs, which, f, Q, held, val):
        """Frictionless contact without passing through each other: where the faces press is found by trying."""
        m = self.mesh
        X, n = m.X, len(m.X)
        one, other = pairs[:, :6], pairs[:, 6:]
        _, dA = fem.on_faces(X, one)
        area = np.linalg.norm(dA, axis=2)
        d = dA / area[..., None]  # from the first body into the second
        k = 40 * float(self.per_element("E", "elastisite modülü").max()) / m.info["size"]
        on, u = np.ones(area.shape, bool), None
        side = np.hstack([-fem.TRI_N, fem.TRI_N])  # gap = side · (movement along d)

        def settled(gap, on, most=2e-3):
            return (np.abs(gap) * area)[(gap < 0) != on].sum() <= most * (np.abs(gap) * area * (gap < 0)).sum()

        def push(on):
            now = data.copy()
            pat.add(now, which, np.einsum("qa,qb,tq,tqi,tqj->tabij", side, side, k * area * on, d, d, optimize=True))
            return System(pat, now, m.T, X, Q, held, fem.rigid(X)), pat.matrix(now)

        # most of the search is done on the corners of the elements alone, which is many times quicker
        system, _ = push(on)
        P, own, g = system.spread(), pat.matrix(data), system.from_axes(val * held)
        G = sp.csr_matrix((np.einsum("qa,tqi->tqai", side, d).ravel(), (np.repeat(np.arange(on.size), 36), (np.broadcast_to(pairs[:, None, :, None], (*on.shape, 12, 1)) * 3 + np.arange(3)).ravel())), shape=(on.size, 3 * n))
        Kc, Gc, start = (P.T @ own @ P).tocsr(), (G @ P).tocsr(), G @ g.ravel()
        fc, uc = P.T @ (f.ravel() - own @ g.ravel()), None
        for turn in range(25):
            W = sp.diags((k * area * on).ravel())
            uc = system.small(Kc + Gc.T @ W @ Gc, fc - Gc.T @ (W @ start), uc)
            gap = (Gc @ uc + start).reshape(on.shape)
            done, on = settled(gap, on), gap < 0
            self.tell(0.4 + 0.1 * turn / 25, f"Temas aranıyor (deneme {turn + 1})")
            if done:
                break
        u = g + (P @ uc).reshape(n, 3)

        def tried(turn):
            return lambda i: self.tell(0.5 + 0.3 * turn / (turn + 4), f"Temas çözülüyor (deneme {turn + 1}, adım {i})")
        rough = True  # finding where the faces press needs no exact answer; the last round gets one
        for turn in range(40):
            system, K = push(on)
            u = system.answer(K, f, val, x0=u, tol=1e-5 if rough else 1e-8, tell=tried(turn))
            gap = np.einsum("tai,qa,tqi->tq", u[pairs], side, d)
            if settled(gap, on, 1e-2 if rough else 2e-3):
                if not rough:
                    break
                rough = False
            on = gap < 0
        else:
            self.notes.append("Temas durumu tam yerine oturmadı; sonuçlar temas yüzlerinde yaklaşıktır")
        p = np.maximum(0, -k * gap) * on
        press, w = np.zeros(n), np.zeros(n)
        for S in (one, other):
            np.add.at(press, S.ravel(), np.repeat((p * area).sum(1), 6))
            np.add.at(w, S.ravel(), np.repeat(area.sum(1), 6))
        self.notes.append("Temas yüzeyleri sürtünmesiz ve küçük kaymalı hesaplandı")
        return u, press / np.maximum(w, 1e-300), K, system

    def judge(self, vals, body, torn=False):
        """Stresses (k, 6) of points in the bodies → von Mises, principal ones, safety, and all that is shown.
        torn: past yielding, so what counts is what is left until it tears"""
        vm, pr = fem.mises(vals), fem.principal(vals)
        yields, brittle = np.array([num(q, "sy") for q in self.mats])[body], np.array([bool(q.get("brittle")) for q in self.mats])[body]
        su, sc = np.array([num(q, "su") for q in self.mats])[body], np.array([num(q, "sc") or num(q, "su") for q in self.mats])[body]
        with np.errstate(divide="ignore", invalid="ignore"):
            fos = np.where(brittle, 1 / np.maximum(np.maximum(pr[:, 0], 0) / su + np.maximum(-pr[:, 2], 0) / sc, 1e-12), yields / np.maximum(vm, 1e-12))
        if torn:
            fos = np.where(brittle, fos, su / np.maximum(vm, 1e-12))
            yields = np.where(brittle, yields, su)
        fos = np.where(np.where(brittle, su, yields) > 0, np.minimum(fos, 1e6), np.nan)
        G = np.array([num(q, "E") / 2 / (1 + num(q, "nu")) for q in self.mats])[body]
        fields = {"vm": vm, "s1": pr[:, 0], "s2": pr[:, 1], "s3": pr[:, 2], **{k: vals[:, i] for i, k in enumerate(("sx", "sy", "sz", "sxy", "syz", "sxz"))}, "strain": vm / (3 * G), "fos": fos}
        return vm, pr, fos, fields

    def strength(self, u, S, lam, mu, press, reactions, where, pairs, extra=None, main=True, flat=None):
        m = self.mesh
        X, T, n = m.X, m.T, len(m.X)
        self.tell(0.85, "Gerilmeler hesaplanıyor")
        nodal, table, vals = fem.smooth(T, S, self.vol, m.body, n, flat)
        # how far the raw stresses are from the smooth ones tells how coarse the mesh is
        diff = np.einsum("ekj,qk->eqj", nodal, fem.AT_GAUSS) - S
        E, nu = mu * (3 * lam + 2 * mu) / (lam + mu), lam / 2 / (lam + mu)

        def energy(Z):
            tr = Z[..., :3].sum(-1)
            return (((1 + nu)[:, None] * ((Z[..., :3] ** 2).sum(-1) + 2 * (Z[..., 3:] ** 2).sum(-1)) - nu[:, None] * tr ** 2) / E[:, None]).mean(1) * self.vol
        err, own = energy(diff), energy(S)
        self.errors = err
        error = math.sqrt(err.sum() / max(own.sum() + err.sum(), 1e-300))
        body, node = table // n, table % n
        vm, pr, fos, fields = self.judge(vals, body, bool(extra and "peeq" in extra))
        if press is not None:
            fields["press"] = press[node]
        for k, (v, how) in (extra or {}).items():
            fields[k] = v[node] if how == "n" else np.maximum(fem.smooth(T, v, self.vol, m.body, n)[2][:, 0], 0)
            if k == "peeq":
                fields["strain"] = fields["strain"] + fields[k]
        most = vm
        if "vmax" in fields:  # over a time: what counts is the worst moment of each point
            most = fields["vmax"] = np.maximum(fields["vmax"], vm)
            breaks = np.array([bool(q.get("brittle")) for q in self.mats])[body]
            can = np.array([num(q, "su" if "peeq" in extra else "sy") for q in self.mats])[body]
            fos = fields["fos"] = np.where(breaks, fos, np.where(can > 0, np.minimum(can / np.maximum(most, 1e-12), 1e6), np.nan))
        if self.temp is not None:
            fields["temp"] = self.temp[node]
        top = int(np.argmax(most))
        spot = X[node[top]]
        fixed = [N for it, N, _ in where if it.get("kind") in ("fixed", "disp", "hinge")]
        near = fixed and np.linalg.norm(X[np.concatenate(fixed)] - spot, axis=1).min() < 1.5 * m.info["size"]
        if main and near and error > 0.03:
            self.notes.append("En yüksek gerilme mesnet kenarında. Burada gerilme ağ inceldikçe büyüyebilir; tasarım kararı için mesnetten uzaktaki değerlere de bakın")
        if main and error > 0.15:
            self.notes.append(f"Tahmini gerilme hatası yüksek (%{error * 100:.0f}). Daha ince ağ veya uyarlamalı ağ kullanın")
        out = self.picture(table, u, fields)
        load = [float(q) for q in -np.array([r["f"] for r in reactions]).sum(0)] if reactions else [0, 0, 0]
        bodies = []
        for i, b in enumerate(self.model.ids):
            at = body == i
            bodies.append({"id": b, "vm": float(most[at].max()), "fos": None if np.isnan(fos[at]).all() else float(np.nanmin(fos[at])), "disp": float(np.linalg.norm(u[node[at]], axis=1).max())})
        out["summary"] = {**self.facts(), "vm": float(most[top]), "vm_at": spot.round(4).tolist(), "disp": float(np.linalg.norm(u, axis=1).max()), "fos": None if np.isnan(fos).all() else float(np.nanmin(fos)), "error": error,
                          "reactions": reactions, "load": load, "energy": float(own.sum() / 2), "bodies": bodies}
        self.last = (table, vals, vm, pr, fos)
        if extra is not None:
            out["raw"] = fields
        return out

    # ---------- what is sent back ----------

    def facts(self):
        m = self.mesh
        rho = np.array([num(q, "rho") for q in self.mats])[m.body]
        return {**m.info, "volume": float(self.vol.sum()), "mass": float((rho * self.vol).sum() / 1e6), "touching": getattr(self, "touching", 0)}

    def picture(self, table, u, fields):
        """The outside of the mesh with values at its nodes; every curved triangle becomes four flat ones."""
        m = self.mesh
        n = len(m.X)
        key = m.body[m.tri_el][:, None].astype(np.int64) * n + m.tri
        used, inv = np.unique(key, return_inverse=True)
        t = inv.reshape(-1, 6)
        at = np.searchsorted(table, used) if table is not None else None
        node = used % n
        small = t[:, [0, 3, 5, 3, 1, 4, 5, 4, 2, 3, 4, 5]].reshape(-1, 3)
        rim = np.stack([t[:, [0, 3]], t[:, [3, 1]], t[:, [1, 4]], t[:, [4, 2]], t[:, [2, 5]], t[:, [5, 0]]], 1).reshape(-1, 2)
        rim = np.unique(np.sort(rim, 1), axis=0)
        first = np.full(n, -1)
        first[node[::-1]] = np.arange(len(node))[::-1]
        L = m.lines
        L = first[L[:, [0, 2, 2, 1]].reshape(-1, 2)]
        out = {"type": self.type, "nodes": len(node), "pos": pack(m.X[node]), "tri": pack(small, "u4"), "rim": pack(rim, "u4"), "lines": pack(L[(L >= 0).all(1)], "u4"),
               "body": pack((used // n), "u1") if len(self.model.ids) < 256 else None, "bodies": self.model.ids, "notes": self.notes}
        if u is not None:
            out["disp"] = pack(u[node])
        out["fields"] = {k: pack(v[at] if len(v) == len(table) else v[node]) for k, v in fields.items()}
        self.node = node
        # what a cut through the inside needs
        self.keep = {"X": m.X, "T": m.T, "u": u, "fields": fields, "table": table, "at": None if table is None else np.searchsorted(table, m.body[:, None].astype(np.int64) * n + m.T[:, :4])}
        return out

    # ---------- the kinds of study ----------

    def run(self):
        self.make_mesh()
        if self.study.get("only") == "mesh":
            self.contacts(True)
            q = self.picture(np.unique(self.mesh.body[:, None].astype(np.int64) * len(self.mesh.X) + self.mesh.T), None, {})
            return {**q, "type": "mesh", "summary": self.facts()}
        return {"static": self.run_static, "modal": self.run_modal, "buckling": self.run_buckling, "thermal": self.run_thermal, "fatigue": self.run_fatigue, "harmonic": self.run_harmonic, "drop": self.run_drop}[self.type]()

    def warm(self):
        """Temperatures from a heat study on the same mesh."""
        other = self.study.get("thermal")
        if other:
            c = Case.__new__(Case)
            c.__dict__.update(self.__dict__)
            c.study, c.opts, c.type = {**other, "contact": "bonded"}, other.get("opts") or {}, "thermal"
            self.temp = c.heat()[-1][1]

    def run_static(self):
        rounds = int(max(0, min(4, num(self.opts, "adapt"))))
        story = []
        for k in range(rounds + 1):
            self.warm()
            out = self.static()
            s = out["summary"]
            story.append({"elements": s["elements"], "vm": s["vm"], "disp": s["disp"], "error": s["error"]})
            if k == rounds or s["error"] < 1e-3 or s["elements"] > meshing.MOST * 0.6:
                break
            self.tell(0.05, f"Ağ uyarlanıyor ({k + 1}. tur)")
            m, e = self.mesh, np.sqrt(self.errors)
            C = m.X[m.T[:, :4]]
            h = (8.5 * self.vol) ** (1 / 3)
            goal = 0.5 * math.sqrt((e ** 2).sum() / len(e))  # the same small share for every element
            want = h * np.clip((goal / np.maximum(e, 1e-300)) ** 0.5, 0.35, 1.4)
            grow = float((h ** 3 / want ** 3).sum())
            if grow > meshing.MOST * 0.6:
                want *= (grow / (meshing.MOST * 0.6)) ** (1 / 3)
            node = np.bincount(m.T[:, :4].ravel(), np.repeat(want, 4), len(m.X)) / np.maximum(np.bincount(m.T[:, :4].ravel(), minlength=len(m.X)), 1)
            self.notes = [q for q in self.notes if "iç içe" in q]
            self.make_mesh((C, node[m.T[:, :4]]))
        if rounds:
            out["summary"]["rounds"] = story
        return out

    def run_fatigue(self):
        out = self.run_static()
        table, _, vm, pr, _ = self.last
        body = table // len(self.mesh.X)
        # the stress with a sign: pulled or pressed
        s = np.where(np.abs(pr[:, 0]) >= np.abs(pr[:, 2]), 1, -1) * vm
        R, cycles, how, finish = num(self.opts, "R", -1), max(1.0, num(self.opts, "cycles", 1e6)), self.opts.get("mean", "goodman"), num(self.opts, "finish", 1) or 1
        if R >= 1:
            raise ValueError("Gerilme oranı R 1'den küçük olmalı (tam değişken -1, sıfırdan yüke 0)")
        amp, mean = np.abs(s) * (1 - R) / 2, s * (1 + R) / 2
        life, safe = np.empty(len(s)), np.empty(len(s))
        for i, mat in enumerate(self.mats):
            at, sn = body == i, sorted((float(a), float(b)) for a, b in mat.get("sn") or [])
            if len(sn) < 2:
                raise ValueError(f"{self.name(self.model.ids[i])}: malzemesinin yorulma (S-N) eğrisi yok")
            N, Sn = np.log10([q[0] for q in sn]), np.log10([q[1] * finish for q in sn])
            top = {"goodman": num(mat, "su"), "gerber": num(mat, "su"), "soderberg": num(mat, "sy")}.get(how, 0)
            a, m = amp[at], np.maximum(mean[at], 0)
            if how != "none" and not top > 0:
                raise ValueError(f"{self.name(self.model.ids[i])}: malzemesinin çekme dayanımı eksik")
            left = 1 - ((m / top) ** 2 if how == "gerber" else m / top) if how != "none" else np.ones(len(a))
            eq = np.log10(np.maximum(np.where(left > 1e-6, a / np.maximum(left, 1e-6), 1e9), 1e-9))
            L = np.interp(-eq, -Sn, N)  # Sn falls while N grows
            steep = (Sn[1] - Sn[0]) / (N[1] - N[0])
            L = np.where(eq > Sn[0], N[0] + (eq - Sn[0]) / min(steep, -1e-6), L)
            L = np.where(eq <= Sn[-1], 12, L)  # below the last point: endless
            life[at] = 10 ** np.clip(L, 0, 12)
            limit = 10 ** np.interp(np.log10(cycles), N, Sn)
            if how == "gerber":
                q = np.maximum(m / top, 1e-12)
                p = a / limit
                safe[at] = (-p + np.sqrt(p * p + 4 * q * q)) / (2 * q * q)
                safe[at] = np.where(q < 1e-6, 1 / np.maximum(p, 1e-12), safe[at])
            else:
                safe[at] = 1 / np.maximum(a / limit + (m / top if how != "none" else 0), 1e-12)
        safe = np.minimum(safe, 1e6)
        extra = {"life": life, "damage": cycles / life, "fsafe": safe}
        at = np.searchsorted(table, np.unique(self.mesh.body[self.mesh.tri_el][:, None].astype(np.int64) * len(self.mesh.X) + self.mesh.tri))
        out["fields"].update({k: pack(v[at]) for k, v in extra.items()})
        self.keep["fields"].update(extra)
        out["summary"].update(life=float(life.min()), damage=float(cycles / life.min()), fsafe=float(safe.min()), cycles=cycles)
        return out

    def shapes(self, count):
        """→ frequencies (Hz), shapes with unit modal mass, mass matrix, pattern"""
        self.contacts(True)
        m = self.mesh
        X, T, n = m.X, m.T, len(m.X)
        lam, mu = self.elastic()
        holds, _, springs = self.supports()
        Q, held, _ = holds.close()
        self.tell(0.2, "Denklemler kuruluyor")
        laid = list(self.laid())
        pat = Pattern(T, n, [t for t, _ in springs] + [t for t, _ in laid])
        data = fem.stiffness(X, T, lam, mu, pat)
        M = fem.mass(X, T, self.density(), pat)
        for i, (tri, k) in enumerate(springs):
            pat.add(data, 1 + i, fem.face_blocks(X, tri, k))
        for i, (tri, w) in enumerate(laid):
            pat.add(M, 1 + len(springs) + i, fem.face_blocks(X, tri, w[..., None, None] * np.eye(3)))
        loose = self.loose(Q, held, springs)
        near = None
        if loose:  # motions as a whole are known beforehand: they have no frequency
            near = []
            for at, V in loose:
                R = np.zeros((n, 3, len(V)))
                R[at] = fem.rigid(X[at]) @ V.T
                near.append(np.einsum("nki,nkm->nim", Q, R))
            near = np.concatenate(near, 2) * (1 - held)[:, :, None]
            self.notes.append(f"Model tam tutulmadığı için {near.shape[2]} serbest hareket (0 Hz) var; listede yalnızca titreşim biçimleri gösterilir")
            shift = 1e-4 * float((mu / self.density()).mean()) / float(np.ptp(X, axis=0).max()) ** 2
            system = System(pat, data + shift * M, T, X, Q, held, fem.rigid(X))
        else:
            shift, system = 0.0, System(pat, data, T, X, Q, held, fem.rigid(X))
        w, U = fem.lowest(system, M, count, near, tell=lambda i, e: self.tell(min(0.9, 0.35 + 0.015 * i), f"Titreşim biçimleri aranıyor (adım {i + 1})"))
        return np.sqrt(np.maximum(w - shift, 0)) / 2 / math.pi, U, pat.matrix(M), (lam, mu)

    def run_modal(self):
        count = int(max(1, min(30, num(self.opts, "modes", 6))))
        hz, U, M, _ = self.shapes(count)
        n = len(self.mesh.X)
        total = self.facts()["mass"] / 1000 + sum(num(it, "v") for it in self.study.get("loads") or [] if it.get("kind") == "mass") / 1000
        frames = []
        table = np.unique(self.mesh.body[:, None].astype(np.int64) * n + self.mesh.T)
        out = self.picture(table, None, {})
        for f, u in zip(hz, U):
            Mu = (M @ u.ravel()).reshape(n, 3)
            part = Mu.sum(0) ** 2 / total / float((u * Mu).sum())
            u = u / np.linalg.norm(u, axis=1).max()
            frames.append({"value": float(f), "part": [round(float(p), 5) for p in part], "disp": pack(u[self.node])})
        self.keep["frames"] = [{"u": u / np.linalg.norm(u, axis=1).max()} for u in U]
        return {**out, "frames": frames, "summary": {**self.facts(), "hz": [float(f) for f in hz]}}

    def run_buckling(self):
        count = int(max(1, min(10, num(self.opts, "modes", 3))))
        self.warm()
        _, S, pat, _, system, _ = self.static(linear=True, keep=True)
        self.tell(0.6, "Burkulma biçimleri aranıyor")
        Kg = fem.geometric(self.mesh.X, self.mesh.T, S, pat)
        w, U = fem.lowest(system, None, count, largest=True, Adata=-Kg, tell=lambda i, e: self.tell(min(0.9, 0.6 + 0.01 * i), f"Burkulma biçimleri aranıyor (adım {i + 1})"))
        ok = w > 1e-9
        if not ok.any():
            raise Unsolved("Bu yükler altında burkulma yok: model basılmıyor, çekiliyor. Yükün yönünü denetleyin")
        table = np.unique(self.mesh.body[:, None].astype(np.int64) * len(self.mesh.X) + self.mesh.T)
        out = self.picture(table, None, {})
        F, self.keep["frames"] = [], []
        for x, v in zip(w[ok], U[ok]):
            v = v / np.linalg.norm(v, axis=1).max()
            F.append({"value": float(1 / x), "disp": pack(v[self.node])})
            self.keep["frames"].append({"u": v})
        if F[0]["value"] < 1:
            self.notes.append("Burkulma katsayısı 1'in altında: model bu yükü taşıyamadan burkulur")
        return {**out, "frames": F, "summary": {**self.facts(), "factors": [q["value"] for q in F]}}

    def run_harmonic(self):
        count = int(max(1, min(30, num(self.opts, "modes", 10))))
        zeta = num(self.opts, "damping", 2) / 100
        if not zeta > 0:
            raise ValueError("Sönüm oranı sıfırdan büyük olmalı")
        hz, U, _, (lam, mu) = self.shapes(count)
        f, _ = self.loads()
        if not np.any(f):
            raise ValueError("Titreşen yük yok: kuvvet veya basınç ekleyin")
        lo, hi = max(0.0, num(self.opts, "f0", 0)), num(self.opts, "f1", 0) or float(hz[-1])
        if hi <= lo:
            raise ValueError("Frekans aralığının sonu başından büyük olmalı")
        if hi > hz[-1] * 1.001:
            self.notes.append(f"Aralık, bulunan en yüksek titreşim biçimini ({hz[-1]:.4g} Hz) aşıyor. Biçim sayısını artırın")
        w0 = hz * 2 * math.pi
        # finer around the resonances
        grid = np.unique(np.concatenate([np.linspace(lo, hi, 120), *[q * (1 + zeta * np.array([-3, -1.5, -.7, -.3, 0, .3, .7, 1.5, 3])) for q in hz]]))
        grid = grid[(grid >= lo) & (grid <= hi)]
        p = np.einsum("mni,ni->m", U, f)
        w = grid * 2 * math.pi
        q = p / (w0 ** 2 - w[:, None] ** 2 + 2j * zeta * w0 * w[:, None])
        peak = np.empty(len(w))
        flat = U.reshape(len(U), -1)
        some = np.unique(self.mesh.tri)
        V = U[:, some].reshape(len(U), -1)
        for i in range(len(w)):
            a = np.abs(q[i] @ V).reshape(-1, 3)
            peak[i] = np.sqrt((a ** 2).sum(1)).max()
            if i % 20 == 0:
                self.tell(0.9, "Frekanslar taranıyor")
        k = int(np.argmax(peak))
        z = (q[k] @ flat).reshape(-1, 3)
        far = np.argmax((np.abs(z) ** 2).sum(1))
        turn = np.exp(-1j * np.angle(z[far][np.argmax(np.abs(z[far]))]))
        u = np.real(z * turn)
        out = self.strength(u, fem.stresses(self.mesh.X, self.mesh.T, u, lam, mu), lam, mu, None, [], [], None)
        out["curve"] = {"x": [round(float(v), 5) for v in grid], "y": [float(v) for v in peak]}
        out["summary"].update(hz=[float(v) for v in hz], at=float(grid[k]))
        return out

    def run_drop(self):
        import impact
        return impact.run(self)

    # ---------- heat ----------

    def heat(self):
        """→ [(time, temperature at the nodes)]"""
        m = self.mesh
        X, T, n = m.X, m.T, len(m.X)
        k = self.per_element("k", "ısı iletkenliği")
        holds = np.full(n, np.nan)
        conv, glow, f = [], [], np.zeros((n, 1))
        for it in self.study.get("loads") or []:
            kind, v = it.get("kind"), num(it, "v")
            if kind == "tfix":
                for q in self.faces(it) or [None]:
                    if q is None:
                        raise ValueError(f"{it.get('name', 'Sıcaklık')}: yüz seçilmemiş")
                    holds[np.unique(m.tri[m.on([q])])] = v
            elif kind in ("flux", "power") and self.faces(it):
                tri = self.tris(it)
                _, dA = fem.on_faces(X, tri)
                a = np.linalg.norm(dA, axis=2)
                f += fem.spread(X, tri, np.full((*a.shape, 1), v * 1e-3 if kind == "flux" else v * 1e3 / a.sum()), n)
            elif kind == "power":  # made inside the bodies
                f += fem.body_force(X, T, np.full((len(T), 4, 1), v * 1e3 / self.vol.sum()), n)
            elif kind == "conv":
                conv.append((self.tris(it), num(it, "h", 10) * 1e-3, v))
            elif kind == "glow":
                glow.append((self.tris(it), num(it, "e", 0.8), v))
            else:
                raise ValueError(f"{it.get('name', 'Bu yük')}: ısı analizinde kullanılamaz")
        moving = self.opts.get("mode") == "transient"
        if not moving and np.isnan(holds).all() and not conv and not glow:
            raise Unsolved("Isı bir yerden çıkamıyor: sıcaklık, taşınım veya ışınım ekleyin")
        pat = Pattern(T, n, [t for t, *_ in conv + glow])
        base = fem.conduction(X, T, k, pat)
        for i, (tri, h, t) in enumerate(conv):
            q = np.full((len(tri), 7), h)
            pat.add(base, 1 + i, fem.face_blocks(X, tri, q)[..., None, None])
            f += fem.spread(X, tri, q[..., None] * t, n)
        held = ~np.isnan(holds)[:, None]
        val = np.where(held, np.nan_to_num(holds)[:, None], 0)
        start = num(self.opts, "t0", 20)
        temp = np.full((n, 1), start)
        if self.opts.get("mode") == "transient":
            total, steps = num(self.opts, "time", 600), int(max(1, min(500, num(self.opts, "steps", 40))))
            if not total > 0:
                raise ValueError("Süre sıfırdan büyük olmalı")
            C = fem.mass(X, T, self.density() * self.per_element("cp", "özgül ısı") * 1e6, pat, 1) * steps / total
        else:
            total, steps, C = 0, 1, None
        # lumped: no false swings of temperature near a sudden change
        if C is not None:
            lump = np.zeros(n)
            d = C[pat.diag].ravel()
            lump = d * (C.sum() / d.sum())
            C = np.zeros_like(C)
            C[pat.diag, 0, 0] = lump
        frames, shown = [(0.0, temp.ravel().copy())] if C is not None else [], max(1, math.ceil(steps / 24))
        system = None
        for s in range(steps):
            old = temp
            for _ in range(80 if glow else 1):
                data, g = base if C is None else base + C, f if C is None else f + C[pat.diag, 0, 0][:, None] * old
                for i, (tri, e, t) in enumerate(glow):
                    here = np.maximum(np.einsum("ta,qa->tq", temp[tri, 0], fem.TRI_N) + 273.15, 1.0)
                    h = 4 * e * SIGMA * here ** 3  # tangent to the fourth power
                    t = here - 273.15 - e * SIGMA * (here ** 4 - (t + 273.15) ** 4) / h
                    if data is base:
                        data = base.copy()
                    pat.add(data, 1 + len(conv) + i, fem.face_blocks(X, tri, h)[..., None, None])
                    g = g + fem.spread(X, tri, (h * t)[..., None], n)
                if system is None or glow:
                    system, K = System(pat, data, T, X, None, held), pat.matrix(data)
                new = system.answer(K, g, val, x0=temp, tol=1e-9)
                far = np.abs(new - temp).max()
                temp = new
                if not glow or far < 1e-3:
                    break
            else:
                raise Unsolved("Işınımla sıcaklık dengesi bulunamadı; değerleri denetleyin")
            self.tell(0.3 + 0.55 * (s + 1) / steps, f"Sıcaklıklar hesaplanıyor ({s + 1}/{steps})")
            if C is not None and ((s + 1) % shown == 0 or s == steps - 1):
                frames.append((total * (s + 1) / steps, temp.ravel().copy()))
        if C is None:
            frames.append((0.0, temp.ravel()))
        rate = 0 if C is None else (C[pat.diag, 0, 0][:, None] * (temp - old))
        flows = (pat.matrix(base) @ temp.ravel())[:, None] - f + rate
        self.flow = {"in": float(f.sum()), "held": float(flows[held].sum())}
        return frames

    def run_thermal(self):
        self.contacts(True)
        F = self.heat()
        m = self.mesh
        n, k = len(m.X), self.per_element("k", "ısı iletkenliği")
        table = np.unique(m.body[:, None].astype(np.int64) * n + m.T)
        node = table % n

        def flux(t):
            q = np.empty((len(m.T), 4, 3))
            for s in fem.parts(len(m.T)):
                g, _ = fem.slopes(m.X, m.T[s])
                q[s] = -np.einsum("ea,eqai,e->eqi", t[m.T[s]], g, k[s]) * 1000  # mW/mm² → W/m²
            return np.linalg.norm(fem.smooth(m.T, q, self.vol, m.body, n)[2], axis=1)
        last = F[-1][1]
        out = self.picture(table, None, {"temp": last[node], "flux": flux(last)})
        s = {**self.facts(), "tmin": float(last.min()), "tmax": float(last.max()), "held": round(self.flow["held"] / 1000, 6)}
        if len(F) > 1:
            out["frames"] = [{"value": float(t), "fields": {"temp": pack(v[self.node])}} for t, v in F]
            self.keep["frames"] = [{"fields": {"temp": v[node]}} for _, v in F]
            out["curve"] = {"x": [float(t) for t, _ in F], "y": [float(v.max()) for _, v in F], "y2": [float(v.min()) for _, v in F]}
            s.update(tmin=float(min(v.min() for _, v in F)), tmax=float(max(v.max() for _, v in F)))
        return {**out, "summary": s}


# ---------- a cut through the results ----------

TRI_OF = {1: [(0, 1), (0, 2), (0, 3)], 2: [(1, 0), (1, 3), (1, 2)], 4: [(2, 0), (2, 1), (2, 3)], 8: [(3, 0), (3, 2), (3, 1)]}
QUAD_OF = {3: [(0, 2), (0, 3), (1, 3), (1, 2)], 5: [(0, 1), (2, 1), (2, 3), (0, 3)], 9: [(0, 1), (0, 2), (3, 2), (3, 1)]}


def cut(keep, o, n, field=None, frame=None):
    """The section of the mesh by a plane, with the values there: {pos, tri, val, disp}"""
    X, T = keep["X"], keep["T"][:, :4]
    u, fields = keep["u"], keep["fields"]
    if frame is not None and keep.get("frames"):
        f = keep["frames"][frame]
        u, fields = f.get("u", u), {**fields, **f.get("fields", {})}
    d = (X - np.array(o, float)) @ unit(n)
    d = np.where(np.abs(d) < 1e-9, 1e-9, d)
    side = (d[T] > 0) @ np.array([1, 2, 4, 8])
    P, V, D, tris, at = [], [], [], [], 0
    values = fields.get(field) if field else None
    for code in range(1, 15):
        e = np.flatnonzero(side == code)
        if not len(e):
            continue
        low = code if code in TRI_OF or code in QUAD_OF else 15 - code
        pairs = TRI_OF.get(low) or QUAD_OF[low]
        for a, b in pairs:
            i, j = T[e, a], T[e, b]
            s = (d[i] / (d[i] - d[j]))[:, None]
            P.append(X[i] * (1 - s) + X[j] * s)
            if u is not None:
                D.append(u[i] * (1 - s) + u[j] * s)
            if values is not None:
                q = keep["at"][e]
                V.append(values[q[:, a]] * (1 - s[:, 0]) + values[q[:, b]] * s[:, 0])
        k = np.arange(len(e))
        tris += [np.stack([at + k, at + k + len(e), at + k + 2 * len(e)], 1)]
        if len(pairs) == 4:
            tris += [np.stack([at + k, at + k + 2 * len(e), at + k + 3 * len(e)], 1)]
        at += len(pairs) * len(e)
    if not P:
        return {"nodes": 0}
    return {"nodes": at, "pos": pack(np.concatenate(P)), "tri": pack(np.concatenate(tris), "u4"), **({"val": pack(np.concatenate(V))} if V else {}), **({"disp": pack(np.concatenate(D))} if D else {})}


def solve(st, study, names=None, tell=lambda f, t: None):
    """→ (what the screen gets, what a cut needs)"""
    if study.get("shell"):
        from thin import Thin as kind
    else:
        kind = Case
    c = kind(st, study, names or {}, tell)
    out = c.run()
    return out, c.keep
