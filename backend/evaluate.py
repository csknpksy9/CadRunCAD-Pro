"""What the model is like: thickness, draft, curvature, faulty places, symmetry. Nothing here changes the model."""
import math

import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve, BRepAdaptor_Surface
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.BRepGProp import BRepGProp
from OCP.BRepLProp import BRepLProp_SLProps
from OCP.BRepMesh import BRepMesh_IncrementalMesh
from OCP.GCPnts import GCPnts_AbscissaPoint
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Line, GeomAbs_Plane
from OCP.GProp import GProp_GProps
from OCP.IntCurvesFace import IntCurvesFace_Intersector
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE, TopAbs_REVERSED
from OCP.TopExp import TopExp
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS
from OCP.TopTools import TopTools_IndexedDataMapOfShapeListOfShape
from OCP.gp import gp_Dir, gp_Lin, gp_Pnt

import kernel
from kernel import boolean, face_center, find_face, middle

POINTS = 9000  # about how many places of a body are looked at
RAYS = 1.2e8  # rays times triangles that are worth waiting for


def bodies_of(st, p):
    want = set(p.get("bodies") or [])
    L = {k: b for k, b in st.bodies.items() if not want or k in want}
    if not L:
        raise ValueError("İncelenecek gövde yok")
    return L


# ---------- places on the faces ----------

def split(uv, tris, xyz, size):
    """Halves the longest sides until no triangle is larger than the size."""
    uv, xyz, tris = list(map(tuple, uv)), list(map(tuple, xyz)), [tuple(t) for t in tris]
    mids, out = {}, []
    far = lambda a, b: math.dist(xyz[a], xyz[b])

    def half(a, b):
        k = (a, b) if a < b else (b, a)
        if k not in mids:
            mids[k] = len(uv)
            uv.append(tuple((x + y) / 2 for x, y in zip(uv[a], uv[b])))
            xyz.append(tuple((x + y) / 2 for x, y in zip(xyz[a], xyz[b])))
        return mids[k]

    while tris:
        a, b, c = tris.pop()
        d = far(a, b), far(b, c), far(c, a)
        k = d.index(max(d))
        if d[k] <= size:
            out.append((a, b, c))
            continue
        a, b, c = ((a, b, c), (b, c, a), (c, a, b))[k]
        m = half(a, b)
        tris += [(a, m, c), (m, b, c)]
    return uv, out


class Places:
    """Points of one body with normals and triangles, face by face."""

    def __init__(self, body, points=POINTS):
        shape = body.shape
        bb, g = kernel._box(shape), GProp_GProps()
        BRepGProp.SurfaceProperties_s(shape, g)
        self.diag = bb.DiagonalLength
        BRepMesh_IncrementalMesh(shape, max(self.diag / 1500, 0.01), False, 0.3, True)
        size = max(math.sqrt(2.4 * abs(g.Mass()) / points), self.diag / 400)
        self.P, self.N, self.T, self.rows, self.k = [], [], [], [], []
        for f, names in body.faces():
            loc = TopLoc_Location()
            tri = BRep_Tool.Triangulation_s(f, loc)
            if tri is None or not tri.HasUVNodes():
                continue
            s, rev, n = BRepAdaptor_Surface(f), f.Orientation() == TopAbs_REVERSED, tri.NbNodes()
            uv = [(q.X(), q.Y()) for q in (tri.UVNode(i) for i in range(1, n + 1))]
            xyz = [(q.X(), q.Y(), q.Z()) for q in (tri.Node(i) for i in range(1, n + 1))]
            T = [tuple(i - 1 for i in tri.Triangle(i).Get()) for i in range(1, tri.NbTriangles() + 1)]
            uv, T = split(uv, T, xyz, size)
            base, props, last = len(self.P), BRepLProp_SLProps(s, 2, 1e-7), (0, 0, 1)
            for u, v in uv:
                props.SetParameters(u, v)
                p = props.Value()
                if props.IsNormalDefined():
                    d = props.Normal()
                    last = (-d.X(), -d.Y(), -d.Z()) if rev else (d.X(), d.Y(), d.Z())
                self.P.append((p.X(), p.Y(), p.Z()))
                self.N.append(last)
                k = 0.0
                if s.GetType() != GeomAbs_Plane and props.IsCurvatureDefined():
                    a, b = props.MaxCurvature(), props.MinCurvature()
                    k = a if abs(a) > abs(b) else b
                    k = k if rev else -k  # more than 0: bulging out
                self.k.append(k)
            self.T += [(base + a, base + c, base + b) if rev else (base + a, base + b, base + c) for a, b, c in T]
            self.rows.append((f, names[0], base, len(self.P)))
        self.P, self.N, self.k = np.array(self.P), np.array(self.N), np.array(self.k)

    def out(self, bid, values):
        return {"id": bid, "positions": self.P.round(4).ravel().tolist(), "normals": self.N.round(3).ravel().tolist(),
                "indices": [i for t in self.T for i in t], "values": np.asarray(values, float).round(5).tolist()}


def triangles(body):
    m = kernel.mesh(body)
    P = np.reshape(m["positions"], (-1, 3))
    return P[np.reshape(m["indices"], (-1, 3))]


def first_hit(O, D, tri, away=1e-6, leaving=None):
    """How far each ray goes until it meets a triangle (inf: never), and which. leaving: only where it goes out of (or into) the solid."""
    a, e1, e2 = tri[:, 0], tri[:, 1] - tri[:, 0], tri[:, 2] - tri[:, 0]
    n = np.cross(e1, e2)
    far, hit, step = np.full(len(O), np.inf), np.full(len(O), -1), max(1, int(4e6 // max(1, len(tri))))
    for i in range(0, len(O), step):
        o, d = O[i:i + step], D[i:i + step]
        den = d @ n.T  # more than 0: goes out through the triangle
        ok = np.abs(den) > 1e-12
        if leaving is not None:
            ok &= (den > 0) == leaving
        r, c = np.nonzero(ok)
        w = a[c] - o[r]
        inv = 1 / den[r, c]
        t = np.einsum("ij,ij->i", w, n[c]) * inv
        near = t > away
        r, c, w, inv, t = r[near], c[near], w[near], inv[near], t[near]
        q = np.cross(w, d[r])
        u, v = np.einsum("ij,ij->i", e2[c], q) * inv, -np.einsum("ij,ij->i", e1[c], q) * inv
        inside = (u > -1e-7) & (v > -1e-7) & (u + v < 1 + 1e-7)
        r, c, t = i + r[inside], c[inside], t[inside]
        order = np.lexsort((t, r))
        first = order[np.unique(r[order], return_index=True)[1]]
        far[r[first]], hit[r[first]] = t[first], c[first]
    return far, hit


def exact(body, O, D, t, hit, play):
    """The same distances measured to the surfaces themselves instead of to their triangles."""
    rows, faces, out = kernel.mesh(body)["faces"], [f for f, _ in body.faces()], t.copy()
    owner = np.zeros(sum(q["c"] for q in rows) // 3, int)
    for k, q in enumerate(rows):
        owner[q["s"] // 3:(q["s"] + q["c"]) // 3] = k
    found = {}
    for i in np.nonzero(np.isfinite(t))[0]:
        k = owner[hit[i]]
        if rows[k]["t"] == "plane":
            continue
        if k not in found:
            found[k] = IntCurvesFace_Intersector(faces[k], 1e-6) if len(rows) == len(faces) else None
        x = found[k]
        if x is None:
            continue
        x.Perform(gp_Lin(gp_Pnt(*O[i]), gp_Dir(*D[i])), float(t[i] - play), float(t[i] + play))
        if x.IsDone() and x.NbPnt():
            out[i] = min((x.WParameter(j) for j in range(1, x.NbPnt() + 1)), key=lambda w: abs(w - t[i]))
    return out


def behind(body, face):
    """How thick the part is behind a face, measured in its largest facet."""
    import cadquery as cq
    f = cq.Face(face)
    V, T = f.tessellate(max(0.01, f.BoundingBox().DiagonalLength / 100), 0.2)
    V = np.array([v.toTuple() for v in V])
    T = V[np.array(T)]
    size = np.linalg.norm(np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]), axis=1)
    m = T[int(np.argmax(size))].mean(0)
    n = np.array(f.normalAt(cq.Vector(*m)).toTuple())
    diag = body.cq().BoundingBox().DiagonalLength
    t, hit = first_hit(np.array([m]), np.array([-n]), triangles(body), diag * 1e-6, True)
    if not np.isfinite(t[0]):
        raise ValueError("Yüzün arkasında malzeme bulunamadı")
    return float(exact(body, np.array([m]), np.array([-n]), t, hit, diag / 300)[0])


def affordable(body, points=POINTS):
    return Places(body, int(max(500, min(points, RAYS / max(1, len(triangles(body)))))))


# ---------- coloured pictures ----------

def ref_of(body, bid, name):
    """The reference by which the screen paints a face."""
    f = next((q for q in kernel.mesh(body)["faces"] if q["f"] == name), None)
    return {"f": name, "i": f["i"], "n": f["n"], "p": f["p"], "body": bid} if f else None


def thickness(st, p):
    out, low = [], None
    for bid, b in bodies_of(st, p).items():
        if not b.cq().Solids():
            continue
        q = affordable(b)
        t, hit = first_hit(q.P, -q.N, triangles(b), q.diag * 1e-6, True)
        t = exact(b, q.P, -q.N, t, hit, q.diag / 300)
        t[~np.isfinite(t)] = np.nan
        ok = np.isfinite(t)
        if not ok.any():
            continue
        t[~ok] = np.nanmax(t)
        out.append(q.out(bid, t))
        i = int(np.argmin(t))
        if low is None or t[i] < low["v"]:
            low = {"v": round(float(t[i]), 4), "p": q.P[i].round(4).tolist(), "body": bid}
    if not out:
        raise ValueError("Et kalınlığı için dolu bir gövde gerekli")
    return {"bodies": out, "low": low}


def pull_of(st, p):
    d = np.array(st.axis(p["dir"])[1].toTuple())
    return d / np.linalg.norm(d) * (-1 if p.get("flip") else 1)


def draft_at(N, d):
    return np.degrees(np.arcsin(np.clip(N @ d, -1, 1)))


def draft(st, p):
    d, out, faces, lim = pull_of(st, p), [], [], float(p.get("limit", 1))
    for bid, b in bodies_of(st, p).items():
        q = Places(b)
        v = draft_at(q.N, d)
        out.append(q.out(bid, v))
        for _, name, i, j in q.rows:
            lo, hi = float(v[i:j].min()), float(v[i:j].max())
            kind = "pos" if lo >= lim - 1e-6 else "neg" if hi <= -lim + 1e-6 else "both" if lo <= -lim and hi >= lim else "need"
            faces.append({"ref": ref_of(b, bid, name), "lo": round(lo, 3), "hi": round(hi, 3), "k": kind})
    return {"bodies": out, "faces": faces, "dir": d.tolist()}


def undercut(st, p):
    """0: comes out along the pull, 1: comes out the other way, 2: held on both sides."""
    d, out, lines, n = pull_of(st, p), [], [], 0
    for bid, b in bodies_of(st, p).items():
        q, tri = affordable(b, POINTS // 2), triangles(b)
        s, eps = q.N @ d, q.diag * 1e-5
        up = np.isfinite(first_hit(q.P + q.N * eps, np.tile(d, (len(q.P), 1)), tri, eps)[0])
        down = np.isfinite(first_hit(q.P + q.N * eps, np.tile(-d, (len(q.P), 1)), tri, eps)[0])
        tol = math.sin(math.radians(0.05))
        v = np.where(s > tol, np.where(up, 2, 0), np.where(s < -tol, np.where(down, 2, 1), np.where(up & down, 2, np.where(up, 1, 0))))
        out.append(q.out(bid, v))
        n += sum(1 for _, _, i, j in q.rows if (v[i:j] == 2).mean() > 0.2)
        lines += parting(b, d)
    return {"bodies": out, "lines": lines, "count": n, "dir": d.tolist()}


def side_normal(edge, face, t):
    c = BRep_Tool.CurveOnSurface_s(edge, face, 0.0, 0.0)
    if c is None:
        return None
    uv = c.Value(t)
    s = BRepLProp_SLProps(BRepAdaptor_Surface(face), uv.X(), uv.Y(), 1, 1e-7)
    if not s.IsNormalDefined():
        return None
    n, k = s.Normal(), -1 if face.Orientation() == TopAbs_REVERSED else 1
    return np.array([n.X() * k, n.Y() * k, n.Z() * k])


def two_sides(body):
    """[(edge, face, face)] of the edges between two faces"""
    m, out = TopTools_IndexedDataMapOfShapeListOfShape(), []
    TopExp.MapShapesAndAncestors_s(body.shape, TopAbs_EDGE, TopAbs_FACE, m)
    for k in range(1, m.Extent() + 1):
        e, sides = TopoDS.Edge_s(m.FindKey(k)), []
        for f in m.FindFromIndex(k):
            if not any(f.IsSame(o) for o in sides):
                sides.append(f)
        if not BRep_Tool.Degenerated_s(e):
            out.append((e, [TopoDS.Face_s(f) for f in sides]))
    return out


def drawn(edge, n=24):
    c = BRepAdaptor_Curve(edge)
    a, b = c.FirstParameter(), c.LastParameter()
    n = 1 if c.GetType() == GeomAbs_Line else n
    return [[round(q, 4) for q in (p.X(), p.Y(), p.Z())] for p in (c.Value(a + (b - a) * i / n) for i in range(n + 1))]


def parting(body, d):
    """Edges where the part turns from one half of the mould to the other."""
    out = []
    for e, F in two_sides(body):
        if len(F) != 2:
            continue
        c = BRepAdaptor_Curve(e)
        t = (c.FirstParameter() + c.LastParameter()) / 2
        n = [side_normal(e, f, t) for f in F]
        if any(q is None for q in n):
            continue
        a, b = sorted(float(q @ d) for q in n)
        if b > 1e-3 >= a:
            out.append({"pts": drawn(e), "sure": a < -1e-3})
    sure = [q for q in out if q["sure"]]
    return sure or out


def curvature(st, p):
    out, small = [], {}
    for bid, b in bodies_of(st, p).items():
        q = Places(b)
        out.append(q.out(bid, q.k))
        for sign, name in ((1, "out"), (-1, "in")):
            i = int(np.argmax(q.k * sign)) if len(q.k) else 0
            k = float(q.k[i]) * sign
            if k > 1e-9 and (name not in small or 1 / k < small[name]["r"]):
                small[name] = {"r": round(1 / k, 4), "p": q.P[i].round(4).tolist(), "body": bid}
    return {"bodies": out, "small": small}


def deviation(st, p):
    """The angle between the faces on both sides of each edge."""
    rows = []
    for bid, b in bodies_of(st, p).items():
        for e, F in two_sides(b):
            if len(F) != 2:
                continue
            c = BRepAdaptor_Curve(e)
            a0, a1, A = c.FirstParameter(), c.LastParameter(), []
            for i in range(9):
                t = a0 + (a1 - a0) * (0.02 + 0.96 * i / 8)
                n = [side_normal(e, f, t) for f in F]
                if all(q is not None for q in n):
                    A.append(math.degrees(math.acos(max(-1, min(1, float(n[0] @ n[1]))))))
            if A:
                rows.append({"pts": drawn(e), "v": round(max(A), 4), "avg": round(sum(A) / len(A), 4), "body": bid})
    return {"lines": rows}


# ---------- lists ----------

def check(st, p):
    rows = []
    for bid, b in bodies_of(st, p).items():
        bb, diag = b.shape, kernel._box(b.shape).DiagonalLength
        ok = BRepCheck_Analyzer(bb)
        say = lambda k, at, v=None, ref=None: rows.append({"body": bid, "k": k, "p": [round(q, 4) for q in at], **({"v": round(v, 5)} if v is not None else {}), **({"ref": ref} if ref else {})})
        whole = ok.IsValid()
        for f, names in b.faces():
            g = GProp_GProps()
            BRepGProp.SurfaceProperties_s(f, g)
            at = face_center(f)
            if not whole and not ok.IsValid(f):
                say("face", at, ref=ref_of(b, bid, names[0]))
            if abs(g.Mass()) < (diag * 1e-4) ** 2:
                say("smallface", at, abs(g.Mass()), ref_of(b, bid, names[0]))
        solid = bool(b.cq().Solids())
        for e, F in two_sides(b):
            L = GCPnts_AbscissaPoint.Length_s(BRepAdaptor_Curve(e))
            if not whole and not ok.IsValid(e):
                say("edge", middle(e))
            if L < max(1e-3, diag * 1e-5):
                say("short", middle(e), L)
            if len(F) == 1 and not BRep_Tool.IsClosed_s(e, F[0]) and solid:
                say("open", middle(e), L)
        if not whole and not any(r["body"] == bid and r["k"] in ("face", "edge") for r in rows):
            say("solid", face_center(b.shape) if solid else kernel._box(b.shape).center.toTuple())
        if solid and b.volume() <= 0:
            say("inside", b.cq().Center().toTuple())
    return {"rows": rows, "bodies": [{"id": k, "faces": len(b.names), "edges": len(b.edges()), "solid": bool(b.cq().Solids())} for k, b in bodies_of(st, p).items()]}


def print_of(body):
    """Where the faces are and how large, for comparing a body with its mirror image."""
    rows = []
    for f, names in body.faces():
        g = GProp_GProps()
        BRepGProp.SurfaceProperties_s(f, g)
        c = g.CentreOfMass()
        m = g.MatrixOfInertia()
        rows.append((names[0], np.array([c.X(), c.Y(), c.Z()]), g.Mass(), m.Value(1, 1) + m.Value(2, 2) + m.Value(3, 3)))
    return rows


def mirrored(rows, o, n, tol):
    """Names of the faces without a mirror image."""
    odd = []
    C, A, J = np.array([r[1] for r in rows]), np.array([r[2] for r in rows]), np.array([r[3] for r in rows])
    for name, c, a, j in rows:
        q = c - 2 * ((c - o) @ n) * n
        near = (np.linalg.norm(C - q, axis=1) < tol) & (np.abs(A - a) < 1e-4 * max(a, 1e-9) + tol * 1e-2) & (np.abs(J - j) < 1e-3 * abs(j) + tol)
        if not near.any():
            odd.append(name)
    return odd


def symmetry(st, p):
    out = []
    for bid, b in bodies_of(st, p).items():
        g, rows = GProp_GProps(), print_of(b)
        (BRepGProp.VolumeProperties_s if b.cq().Solids() else BRepGProp.SurfaceProperties_s)(b.shape, g)
        c = g.CentreOfMass()
        c, diag = np.array([c.X(), c.Y(), c.Z()]), kernel._box(b.shape).DiagonalLength
        tol = max(1e-4, diag * 1e-6)
        if p.get("about"):
            fr = st.frame(p["about"])
            planes = [("own", np.array(fr.o.toTuple()), np.array(fr.n.toTuple()))]
        else:
            q = g.PrincipalProperties()
            axes = [np.array([a.X(), a.Y(), a.Z()]) for a in (q.FirstAxisOfInertia(), q.SecondAxisOfInertia(), q.ThirdAxisOfInertia())]
            planes = [(k, c, np.array(n, float)) for k, n in (("YZ", (1, 0, 0)), ("XZ", (0, 1, 0)), ("XY", (0, 0, 1)))]
            planes += [("own", c, n) for n in axes if all(abs(n @ m) < 1 - 1e-6 for _, _, m in planes)]
        L = []
        for k, o, n in planes:
            odd = mirrored(rows, o, n, tol)
            L.append({"k": k, "o": o.round(4).tolist(), "n": n.round(6).tolist(), "odd": [ref_of(b, bid, x) for x in odd[:200]], "count": len(odd)})
        out.append({"id": bid, "faces": len(rows), "planes": L})
    return {"rows": out}


def inertia(st, p):
    """Mass properties with moments of inertia; the density is in g/cm3, the results in g and mm."""
    whole, k = GProp_GProps(), float(p.get("density") or 1) / 1000
    for b in bodies_of(st, p).values():
        if b.cq().Solids():
            whole.Add(kernel.bulk(b.shape), k)
    if whole.Mass() <= 0:
        raise ValueError("Kütle için dolu bir gövde gerekli")
    c, m, q = whole.CentreOfMass(), whole.MatrixOfInertia(), whole.PrincipalProperties()
    axes = [(a.X(), a.Y(), a.Z()) for a in (q.FirstAxisOfInertia(), q.SecondAxisOfInertia(), q.ThirdAxisOfInertia())]
    return {"mass": whole.Mass(), "cog": [c.X(), c.Y(), c.Z()], "I": [[m.Value(i, j) for j in (1, 2, 3)] for i in (1, 2, 3)],
            "principal": list(q.Moments()), "axes": axes, "gyration": list(q.RadiusOfGyration())}


def section(st, p):
    """Area, centroid and second moments of flat faces or of the areas of a sketch, in the axes of their plane."""
    from features import regions
    if p.get("sketch"):
        sk = st.sketch(p["sketch"])
        fr, faces = sk["frame"], [f for f, _ in regions(sk)]
    else:
        faces = [find_face(st.bodies, r)[1] for r in p.get("refs") or []]
        if not faces:
            raise ValueError("Yüz veya taslak seçilmemiş")
        fr = kernel.face_frame(faces[0])
        if any(abs(kernel.face_frame(f).n.dot(fr.n)) < 1 - 1e-9 for f in faces):
            raise ValueError("Seçilen yüzler paralel olmalı")
    total, around = GProp_GProps(), 0.0
    for f in faces:
        g = GProp_GProps()
        BRepGProp.SurfaceProperties_s(f, g)
        total.Add(g)
        around += sum(GCPnts_AbscissaPoint.Length_s(BRepAdaptor_Curve(e)) for e in kernel.edges_of_face(f))
    c, m, A = total.CentreOfMass(), total.MatrixOfInertia(), total.Mass()
    M = np.array([[m.Value(i, j) for j in (1, 2, 3)] for i in (1, 2, 3)])
    x, y = (np.array(getattr(fr, k).toTuple()) for k in "xy")
    Ix, Iy, Ixy = float(x @ M @ x), float(y @ M @ y), float(-(x @ M @ y))
    mid, r = (Ix + Iy) / 2, math.hypot((Ix - Iy) / 2, Ixy)
    P = _points(faces)
    o = np.array([c.X(), c.Y(), c.Z()])
    ex, ey = np.abs((P - o) @ x).max(), np.abs((P - o) @ y).max()
    return {"area": A, "around": around, "c": o.tolist(), "local": [float((o - np.array(fr.o.toTuple())) @ k) for k in (x, y)], "Ix": Ix, "Iy": Iy, "Ixy": Ixy, "J": Ix + Iy,
            "I1": mid + r, "I2": mid - r, "angle": math.degrees(0.5 * math.atan2(-2 * Ixy, Ix - Iy)), "Wx": Ix / ey, "Wy": Iy / ex, "x": x.tolist(), "y": y.tolist(), "ix": math.sqrt(Ix / A), "iy": math.sqrt(Iy / A)}


def compare(st, p):
    """What only one of two bodies has."""
    a, b = (st.bodies.get(st.real(p.get(k))) for k in ("a", "b"))
    if a is None or b is None:
        raise ValueError("Karşılaştırılacak iki gövde seçin")
    out, V = [], []
    for k, (s, t) in (("a", (a, b)), ("b", (b, a))):
        d = boolean("cut", s, [t], "cmp")
        V.append(d.volume() if d else 0.0)
        if d and V[-1] > 1e-6:
            m = kernel.mesh(d)
            out.append({"id": k, "positions": m["positions"], "normals": m["normals"], "indices": m["indices"], "values": [0 if k == "a" else 1] * (len(m["positions"]) // 3)})
    return {"bodies": out, "only": V, "volume": [a.volume(), b.volume()], "common": a.volume() - V[0]}


# Things that are hard to make with drills and milling cutters
def makeable(st, p):
    rows, deep, smallest = [], float(p.get("deep", 5)), float(p.get("small", 2))
    for bid, b in bodies_of(st, p).items():
        round_ = {}
        for f, names in b.faces():
            s = BRepAdaptor_Surface(f)
            if s.GetType() != GeomAbs_Cylinder:
                continue
            c, u = s.Cylinder(), (s.FirstUParameter() + s.LastUParameter()) / 2
            v0, v1 = s.FirstVParameter(), s.LastVParameter()
            q, ax = s.Value(u, (v0 + v1) / 2), c.Axis()
            pr = BRepLProp_SLProps(s, u, (v0 + v1) / 2, 1, 1e-7)
            n = np.array([pr.Normal().X(), pr.Normal().Y(), pr.Normal().Z()]) * (-1 if f.Orientation() == TopAbs_REVERSED else 1)
            d, o = np.array([ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z()]), np.array([ax.Location().X(), ax.Location().Y(), ax.Location().Z()])
            w = np.array([q.X(), q.Y(), q.Z()]) - o
            if n @ (w - (w @ d) * d) > 0:
                continue  # bulges out: a shaft, not a hole
            d = d if tuple(d.round(6) + 0.0) > (0, 0, 0) else -d
            foot = o - (o @ d) * d
            key = (*np.round(d, 4), *np.round(foot, 3), round(c.Radius(), 4))
            h = round_.setdefault(key, {"r": c.Radius(), "turn": 0.0, "lo": math.inf, "hi": -math.inf, "ref": ref_of(b, bid, names[0]), "p": q})
            h["turn"] += (s.LastUParameter() - s.FirstUParameter()) * (v1 - v0)
            ends = [float(np.array([e.X(), e.Y(), e.Z()]) @ d) for e in (s.Value(u, v0), s.Value(u, v1))]
            h["lo"], h["hi"] = min(h["lo"], *ends), max(h["hi"], *ends)
        for h in round_.values():
            L, D, at = h["hi"] - h["lo"], 2 * h["r"], [round(x, 3) for x in (h["p"].X(), h["p"].Y(), h["p"].Z())]
            full = h["turn"] > 0.98 * 2 * math.pi * L
            if full and L > deep * D:
                rows.append({"k": "deep", "body": bid, "v": round(L / D, 2), "d": round(D, 4), "p": at, "ref": h["ref"]})
            if D < smallest:
                rows.append({"k": "small" if full else "corner", "body": bid, "v": round(D, 4), "d": round(D, 4), "p": at, "ref": h["ref"]})
        # pockets with sharp inner corners: a cutter is round
        straight = []
        for e, F in two_sides(b):
            c = BRepAdaptor_Curve(e)
            if len(F) != 2 or c.GetType() != GeomAbs_Line or any(BRepAdaptor_Surface(f).GetType() != GeomAbs_Plane for f in F):
                continue
            t = (c.FirstParameter() + c.LastParameter()) / 2
            n = [side_normal(e, f, t) for f in F]
            q = np.array(middle(e))
            to = np.array(face_center(F[1])) - q
            if n[0] @ to > 1e-6 * np.linalg.norm(to) and np.linalg.norm(np.cross(*n)) > 1e-3:  # the other face rises out of this one
                d = c.Line().Direction()
                straight.append((np.array([d.X(), d.Y(), d.Z()]), q, n, e))
        for d, q, n, e in straight:  # an inner edge is sharp to every cutter only if inner edges meet it in all three directions
            ends = drawn(e)
            meets = [k for d2, _, _, e2 in straight if e2 is not e and abs(d2 @ d) < 0.99 for k in drawn(e2) if min(math.dist(k, x) for x in ends) < 1e-4]
            if len(meets) >= 2:
                rows.append({"k": "sharp", "body": bid, "p": q.round(3).tolist(), "pts": ends})
    return {"rows": rows}


def _points(faces):
    out = []
    for f in faces:
        for e in kernel.edges_of_face(f):
            out += drawn(e, 48)
    return np.array(out)


KINDS = {k.__name__: k for k in (thickness, draft, undercut, curvature, deviation, check, symmetry, inertia, section, compare, makeable)}


def evaluate(st, kind, p):
    if kind not in KINDS:
        raise ValueError("Bilinmeyen inceleme")
    return KINDS[kind](st, p)
