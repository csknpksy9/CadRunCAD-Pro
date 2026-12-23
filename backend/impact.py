"""A part that falls on a hard floor: how its pieces move and what they feel in the moments of the blow.

Time goes on in small steps that are each brought into balance (Hilber, Hughes and Taylor's method, with a little damping of what
is too quick for the steps). The floor is flat, does not give way and does not rub. Movements are small against the part.
"""
import math

import numpy as np
import scipy.sparse.linalg as sla
from pyamg.relaxation.relaxation import block_gauss_seidel
from pyamg.util.utils import get_block_diag

import fem
import nonlinear
from fem import Pattern, Unsolved
from simulate import num

DAMP = -0.1
MOST = 600  # steps
SHOWN = ("vm", "s1", "s3", "strain", "fos", "peeq", "vmax")  # sent for every moment


def still(X, u, w):
    """Movements without those of the part as a whole. w: weight of each node"""
    c = (X * w[:, None]).sum(0) / w.sum()
    R = fem.rigid(X - c)
    A = np.einsum("nki,n,nkj->ij", R, w, R)
    return u - R @ np.linalg.lstsq(A, np.einsum("nki,n,nk->i", R, w, u), rcond=1e-10)[0]


def run(case):
    o, tell = case.opts, case.tell
    case.contacts(True)
    m = case.mesh
    X, T, n = m.X, m.T, len(m.X)
    way = str(o.get("way") or "-z")
    d = np.eye(3)["xyz".index(way[-1])] * (-1 if way[0] == "-" else 1)
    g = num(o, "g", 9.81) * 1000
    speed = num(o, "speed") * 1000 if o.get("how") == "speed" else math.sqrt(2 * g * max(0, num(o, "height", 1000)))
    if not speed > 0:
        raise ValueError("Düşme yüksekliği veya çarpma hızı sıfırdan büyük olmalı")
    plastic = bool(o.get("plastic"))
    lam, mu = case.elastic()
    rho, E = case.density(), case.per_element("E", "elastisite modülü")
    tell(0.2, "Denklemler kuruluyor")
    # the sides that can meet the floor
    _, dA = fem.on_faces(X, m.tri)
    lone = np.unique(np.sort(m.tri[:, :3], 1), axis=0, return_inverse=True, return_counts=True)
    floor = float((X @ d).max())
    size = float(np.ptp(X, axis=0).max())
    face = m.tri[(lone[2][lone[1].ravel()] == 1) & ((dA @ d).max(1) > 0) & ((X[m.tri] @ d).max(1) > floor - 0.1 * size)]
    laid = list(case.laid())
    pat = Pattern(T, n, [face] + [t for t, _ in laid])
    K = fem.stiffness(X, T, lam, mu, pat)
    M = fem.mass(X, T, rho, pat)
    for i, (tri, w) in enumerate(laid):
        pat.add(M, 2 + i, fem.face_blocks(X, tri, w[..., None, None] * np.eye(3)))
    Mm, Km = pat.matrix(M), pat.matrix(K)
    weight = np.asarray(Mm @ np.tile(d, n)).reshape(n, 3) @ d
    total = float(weight.sum())
    P, dA = fem.on_faces(X, face)
    area = np.maximum(dA @ d, 0)
    away = floor - P @ d  # how far each point is from the floor at first
    k = 10 * float(E.max()) / m.info["size"]
    metal = nonlinear.Yielding(lam, mu, m.body, case.curves() if plastic else [None] * len(case.mats))
    solid = nonlinear.Solid(X, T, metal, pat)

    def inside(u):
        if plastic:
            f, _, S, after = solid.look(u, 1.0, False)
            return f, S, after
        return (Km @ u.ravel()).reshape(n, 3), None, None

    def floored(u, on=None):
        deep = np.einsum("tai,i,qa->tq", u[face], d, fem.TRI_N) - away
        on = deep > 0 if on is None else on
        p = k * deep * on * area
        f = np.zeros((n, 3))
        np.add.at(f, face.ravel(), np.einsum("tq,qa->ta", p, fem.TRI_N).reshape(-1, 1) * d)
        return f, on, float(p.sum())
    long = float(np.ptp(X @ d)) / math.sqrt(float((E / rho).max()))  # a wave needs this long through the part
    given = num(o, "time") / 1000
    dt = long / 20
    if given > 0:
        dt = max(dt, given / MOST)
    beta, gamma = (1 - DAMP) ** 2 / 4, 0.5 - DAMP
    made = {}

    def system(on, c, damp):
        key = (on.tobytes(), c, damp)
        if key not in made:
            if len(made) > 3:
                made.pop(next(iter(made)))
            data = M / c + (1 + damp) * K
            if on.any():
                pat.add(data, 1, np.einsum("qa,qb,tq->tab", fem.TRI_N, fem.TRI_N, k * area * on)[..., None, None] * np.outer(d, d))
            A = pat.matrix(data)
            made[key] = A, get_block_diag(A, 3, inv_flag=True)
        return made[key]

    def solve(on, c, damp, r):
        A, D = system(on, c, damp)

        def pre(b):
            x = np.zeros_like(b)
            block_gauss_seidel(A, x, b, sweep="symmetric", blocksize=3, Dinv=D)
            return x
        x, info = sla.cg(A, r.ravel(), rtol=0.02, maxiter=400, M=sla.LinearOperator(A.shape, pre, dtype=float))
        if info:
            raise Unsolved("Çarpma adımı çözülemedi; ağı değiştirip yeniden deneyin")
        return x.reshape(n, 3)
    weightf = np.asarray(Mm @ np.tile(d * g, n)).reshape(n, 3)
    u, v, a = np.zeros((n, 3)), np.tile(d * speed, (n, 1)), np.tile(d * g, (n, 1))
    fi, on = np.zeros((n, 3)), away < 1e-9 * size
    t, steps, since, left, touched, grew = 0.0, 0, 0, None, 0.0, [0.0, 0.0]
    curve, shots, worst = [(0.0, 0.0)], [(0.0, u, None, solid.p)], None
    most, every = np.zeros((len(T), 4)), 1
    scale = k * float(area.sum()) * speed * dt
    while steps < MOST:
        # the blow stops the first nodes at once; a few short steps of the plainest kind take that without swinging over
        first = steps < 4
        h, damp = (dt / 4, 0.0) if first else (dt, DAMP)
        c = h * h * (1 if first else beta)
        guess = u + h * v + (0 if first else h * h * (0.5 - beta)) * a
        new = guess + c * a
        for it in range(40):
            f1, S, after = inside(new)
            q, now, push = floored(new)
            r = weightf - (Mm @ ((new - guess) / c).ravel()).reshape(n, 3) - (1 + damp) * f1 + damp * fi - q
            size_r = np.linalg.norm(r)
            if it and size_r < 5e-4 * max(np.linalg.norm(f1), np.linalg.norm(q), np.linalg.norm(weightf), 1e-9 * scale):
                break
            new = new + solve(now if it < 15 else now | on, c, damp, r)
            on = now
        else:
            if size_r > 0.02 * max(np.linalg.norm(f1), np.linalg.norm(q), np.linalg.norm(weightf)):
                raise Unsolved("Çarpma adımı dengeye oturmadı; ağı değiştirip yeniden deneyin")
        acc = (new - guess) / c
        v = v + h * (acc if first else (1 - gamma) * a + gamma * acc)
        u, a, fi, t, steps, since = new, acc, f1, t + h, steps + 1, since + 1
        if plastic:
            solid.ep, solid.p = after
        else:
            S = fem.stresses(X, T, u, lam, mu) if steps % 2 == 0 or given <= 0 and steps < 60 else None
        if S is not None:
            vm = fem.mises(S)
            most = np.maximum(most, vm)
            if vm.max() > 1.02 * grew[1]:
                grew = [t, float(vm.max())]
            if worst is None or vm.max() > worst[0]:
                worst = (float(vm.max()), t, u, S.astype("f4"), solid.p, push)
        curve.append((t, push))
        if steps % every == 0:
            shots.append((t, u, None if S is None else S.astype("f4"), solid.p))
            if len(shots) > 48:
                shots, every = shots[::2], every * 2
        if push > 0:
            touched, left = t, None
        elif left is None:
            left = t
        tell(0.3 + 0.55 * min(1, max(steps / MOST, t / given if given > 0 else 0, 0 if left is None else (t - left) / max(0.3 * left, 1e-12))), f"Çarpma hesaplanıyor ({t * 1000:.3g} ms, adım {steps})")
        if given > 0:
            if t >= given * (1 - 1e-9):
                break
        elif left is not None and t - max(left, grew[0]) > 0.3 * left:  # off the floor and no longer shaking harder
            break
        elif since >= 140 and left is None:  # a soft part stays on the floor for long: larger steps from here on
            dt, since = dt * 2, 0
    if left is None and given <= 0:
        case.notes.append("Parça hesaplanan sürede yerden ayrılmadı; en yüksek değerler daha sonra da oluşabilir. Süreyi elle verin")
    elif grew[0] > 0.9 * t:
        case.notes.append("Gerilme sürenin sonunda hâlâ artıyordu; süreyi uzatın")
    case.notes.append("Yer düz, sert ve sürtünmesiz sayıldı. Malzemenin hızlı yüklemede sertleşmesi hesaba katılmadı")
    tell(0.88, "Gerilmeler hesaplanıyor")
    peak = (worst[1], worst[2], worst[3], worst[4])
    keep = sorted([shots[0], *[s for s in shots[1:]][:: max(1, math.ceil(len(shots) / 20))], peak, (t, u, S, solid.p)], key=lambda s: s[0])
    keep = [s for i, s in enumerate(keep) if i == 0 or s[0] > keep[i - 1][0]]
    frames, kept, full = [], [], 0

    def judged(s, main):
        S = s[2]
        if S is None:
            S = fem.stresses(X, T, s[1], lam, mu)
        extra = {"vmax": (np.repeat(most[..., None], 1, 2), "p")}
        if plastic:
            extra["peeq"] = (np.repeat(s[3][..., None], 1, 2), "p")
        out = case.strength(still(X, s[1], weight), np.asarray(S, float), lam, mu, None, [], [], None, extra, main, (s[3] > 0).any(1) if plastic else None)
        out["fields"] = {q: out["fields"][q] for q in SHOWN if q in out["fields"]}
        return out
    for i, s in enumerate(keep):
        out = judged(s, False)
        frames.append({"value": s[0] * 1000, "disp": out["disp"], "fields": out["fields"]})
        kept.append({"u": still(X, s[1], weight), "fields": out["raw"]})
        if s[0] == peak[0]:
            full = i
    out = judged(peak, True)
    out_peeq = out.pop("raw").get("peeq", np.zeros(1)).max()
    case.keep["frames"] = kept
    s = out["summary"]
    moved = [np.linalg.norm(still(X, q[1], weight), axis=1).max() for q in keep]
    back = float(((Mm @ v.ravel()).reshape(n, 3) @ d).sum() / total)
    s.update(disp=float(max(moved)), full=full, speed=speed / 1000, force=max(p for _, p in curve), touch=touched * 1000, back=-back / 1000, when=peak[0] * 1000, load=[0, 0, 0])
    if plastic:
        s["peeq"], s["yielded"] = float(out_peeq), float((case.vol * (solid.p > 1e-6).mean(1)).sum() / case.vol.sum())
    del s["reactions"]
    out["curve"] = {"x": [c[0] * 1000 for c in curve], "y": [c[1] for c in curve]}
    return {**out, "frames": frames, "notes": case.notes}
