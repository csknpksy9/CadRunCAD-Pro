"""From bodies with named faces to a mesh of ten-node tetrahedra that still knows which faces and bodies its parts belong to."""
import math
import os
import tempfile
import threading
from concurrent.futures import ThreadPoolExecutor
from functools import cached_property, wraps

import cadquery as cq
import numpy as np
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepAlgoAPI import BRepAlgoAPI_BuilderAlgo
from OCP.BRepTools import BRepTools
from OCP.GeomAPI import GeomAPI_ProjectPointOnCurve
from OCP.BRep import BRep_Tool
from OCP.TopAbs import TopAbs_IN, TopAbs_ON, TopAbs_SOLID
from OCP.TopExp import TopExp
from OCP.TopTools import TopTools_IndexedMapOfShape
from OCP.BRepClass3d import BRepClass3d_SolidClassifier
from OCP.gp import gp_Pnt

import fem
from kernel import face_map, find_edge, find_face, listed

COUNT = {"coarse": 7000, "medium": 25000, "fine": 80000}  # elements aimed at
MOST = 150000  # more than this does not fit an ordinary computer
_mesher = ThreadPoolExecutor(1, "mesher")


def meshes(work):
    """For functions that use gmsh. They run one after the other, as it keeps one model for the whole program, and always on the
    same thread: on macOS it brings the program down when a second thread uses it after the first one has ended."""
    @wraps(work)
    def there(*a, **k):
        if threading.current_thread().name.startswith("mesher"):
            return work(*a, **k)
        return _mesher.submit(work, *a, **k).result()
    return there


def solids_of(shape):
    m = TopTools_IndexedMapOfShape()
    TopExp.MapShapes_s(shape, TopAbs_SOLID, m)
    return m


class Model:
    """The solids that are analysed, as one shape. Where bodies touch they share the face."""

    def __init__(self, bodies, together=True, sheets=False):
        """sheets: bodies without a volume count too"""
        self.bodies = {k: b for k, b in bodies.items() if sheets or b.cq().Solids()}
        if not self.bodies:
            raise ValueError("Analiz için en az bir katı gövde gerekir")
        self.ids = list(self.bodies)
        self.of_face, self.owner, built = {}, {}, None
        whole = [b.shape for b in self.bodies.values()]
        if together and len(whole) > 1:
            built = BRepAlgoAPI_BuilderAlgo()
            built.SetArguments(listed(whole))
            built.SetFuzzyValue(1e-4)
            built.SetRunParallel(True)
            built.Build()
            if not built.IsDone():
                raise ValueError("Gövdelerin değen yüzleri eşlenemedi. GIRISIM ile iç içe geçen parçaları denetleyin")
            self.shape = built.Shape()
        else:
            self.shape = whole[0] if len(whole) == 1 else cq.Compound.makeCompound([cq.Shape.cast(s) for s in whole]).wrapped
        self.faces, self.solids = face_map(self.shape), solids_of(self.shape)

        def now(old):
            new = list(built.Modified(old)) if built else []
            return new or [old]
        clash = set()
        for n, (bid, b) in enumerate(self.bodies.items()):
            for i in range(1, b.map.Extent() + 1):
                self.of_face[bid, i] = sorted({q for q in (self.faces.FindIndex(f) for f in now(b.map.FindKey(i))) if q})
            m = solids_of(b.shape)
            for i in range(1, m.Extent() + 1):
                for s in now(m.FindKey(i)):
                    q = self.solids.FindIndex(s)
                    if q and q in self.owner and self.owner[q] != n:
                        clash.add((self.ids[self.owner[q]], bid))
                    elif q:
                        self.owner[q] = n
        if len(self.owner) < self.solids.Extent():  # no history for some solid: ask where its inside lies
            for q in range(1, self.solids.Extent() + 1):
                if q not in self.owner:
                    self.owner[q] = self._holder(self.solids.FindKey(q))
        self.clash = sorted(clash)

    def _holder(self, solid):
        c = cq.Shape.cast(solid).Center()
        for n, b in enumerate(self.bodies.values()):
            if BRepClass3d_SolidClassifier(b.shape, gp_Pnt(c.x, c.y, c.z), 1e-6).State() in (TopAbs_IN, TopAbs_ON):
                return n
        return 0

    def faces_for(self, ref):
        """Numbers of the faces that a picked face has become."""
        bid, face = find_face(self.bodies, ref)
        return self.of_face.get((bid, self.bodies[bid].map.FindIndex(face)), [])

    @cached_property
    def _size(self):
        solids = cq.Shape.cast(self.shape).Solids()
        return sum(s.Volume() for s in solids), sum(s.Area() for s in solids) or cq.Shape.cast(self.shape).Area()

    def volume(self):
        return self._size[0]

    def area(self):
        return self._size[1]


def expected(model, h):
    """About how many elements an edge of h gives: by volume, and for thin walls by surface."""
    return 8.5 * model.volume() / h ** 3 + 3.5 * model.area() / h ** 2


def size_for(model, count):
    lo, hi = 1e-6, 1e7
    for _ in range(80):
        h = math.sqrt(lo * hi)
        lo, hi = (h, hi) if expected(model, h) > count else (lo, h)
    return hi


def pick_size(model, mesh):
    if isinstance(mesh.get("size"), (int, float)) and mesh["size"] > 0:
        return float(mesh["size"])
    return size_for(model, COUNT.get(mesh.get("level"), COUNT["medium"]))


class Mesh:
    """X: nodes, T: elements (e, 10), body: (e,) number of the body, solid: (e,), tri: every boundary or shared face triangle
    seen from outside its element, with tri_face (number of the model face) and tri_el (its element)."""

    def __init__(self, X, T, solid, body, tri2, tri2_face, lines, info):
        self.X, self.T, self.solid, self.body, self.lines, self.info = X, T, solid, body, lines, info
        n = len(X)

        def key(C):
            C = np.sort(C, 1).astype(np.int64)
            return (C[:, 0] * n + C[:, 1]) * n + C[:, 2] if n < 2 ** 21 else np.unique(C, axis=0, return_inverse=True)[1]
        every = T[:, fem.SIDES].reshape(-1, 6)
        keys = key(np.concatenate([every[:, :3], tri2[:, :3]]))
        ke, kt = keys[:len(every)], keys[len(every):]
        order = np.argsort(kt)
        at = np.minimum(np.searchsorted(kt[order], ke), len(kt) - 1)
        hit = kt[order][at] == ke
        self.tri, self.tri_face, self.tri_el = every[hit], tri2_face[order][at[hit]], np.flatnonzero(hit) // 4

    def on(self, faces):
        """Triangles on model faces. A face between two bodies counts once."""
        rows = np.flatnonzero(np.isin(self.tri_face, list(faces)))
        C = np.sort(self.tri[rows, :3], 1)
        return rows[np.sort(np.unique(C, axis=0, return_index=True)[1])]

    def part(self, apart):
        """Gives the solids nodes of their own on the shared faces `apart`. → for every triangle there its nodes on one side
        and on the other, place by place (k, 6), and the model face."""
        if not len(apart):
            return np.zeros((0, 6), int), np.zeros((0, 6), int), np.zeros(0, int)
        X, T, n = self.X, self.T, len(self.X)
        cut = np.isin(self.tri_face, list(apart))
        touched = np.unique(self.tri[cut])
        mark = np.zeros(n, bool)
        mark[touched] = True
        rows = mark[T]
        pairs = np.unique(np.stack([T[rows], np.repeat(self.solid[:, None], 10, 1)[rows]], 1), axis=0)  # (node, solid)
        # solids that also share a joined face at a node keep one node there
        joined = {}
        both = np.flatnonzero(~cut)
        S, sol = self.tri[both], self.solid[self.tri_el[both]]
        C = np.sort(S[:, :3], 1)
        _, inv, cnt = np.unique(C, axis=0, return_inverse=True, return_counts=True)
        inner = np.flatnonzero(cnt[inv] == 2)
        for q in inner[np.argsort(inv[inner], kind="stable")].reshape(-1, 2):
            for v in S[q[0]][mark[S[q[0]]]]:
                joined.setdefault(int(v), []).append((int(sol[q[0]]), int(sol[q[1]])))
        new, made, group = {}, [], {}
        for v, s in pairs.tolist():
            group.setdefault(v, []).append(s)
        for v, L in group.items():
            root = {s: s for s in L}

            def top(s):
                while root[s] != s:
                    s = root[s]
                return s
            for a, b in joined.get(v, ()):
                root[top(a)] = top(b)
            own = {}
            for s in L:
                r = top(s)
                if r not in own:
                    own[r] = v if not own else n + len(made)
                    if own[r] != v:
                        made.append(v)
                new[v, s] = own[r]
        self.copies = np.array(made, int)
        self.X = np.concatenate([X, X[made]]) if made else X
        r, c = np.nonzero(rows)
        self.T = T.copy()
        self.T[r, c] = [new[k] for k in zip(T[r, c].tolist(), self.solid[r].tolist())]
        old = self.tri.copy()
        rt, ct = np.nonzero(mark[self.tri])
        self.tri = self.tri.copy()
        self.tri[rt, ct] = [new[k] for k in zip(old[rt, ct].tolist(), self.solid[self.tri_el[rt]].tolist())]
        q = np.flatnonzero(cut)
        C = np.sort(old[q, :3], 1)
        order = np.lexsort(C.T[::-1])
        q = q[order]
        a, b = q[::2], q[1::2]  # the two sides of each triangle
        # the same six places seen from the other side
        other = np.empty((len(a), 6), int)
        for r, (i, j) in enumerate(zip(a, b)):
            there = dict(zip(old[j].tolist(), self.tri[j].tolist()))
            other[r] = [there[v] for v in old[i].tolist()]
        return self.tri[a], other, self.tri_face[a]

    def near_edge(self, model, ref):
        """Nodes on a picked edge, and the pieces of it as (k, 3): two ends and the middle."""
        _, edge = find_edge(model.bodies, ref)
        c = BRepAdaptor_Curve(edge)
        a, b = c.FirstParameter(), c.LastParameter()
        curve = BRep_Tool.Curve_s(edge, 0.0, 1.0)
        L = self.lines
        ends = np.unique(L)
        P = self.X[ends]
        S = np.array([[q.X(), q.Y(), q.Z()] for q in (c.Value(a + (b - a) * i / 200) for i in range(201))])
        lo, hi = S.min(0) - 1e-3, S.max(0) + 1e-3
        pad = np.linalg.norm(np.diff(S, axis=0), axis=1).max()
        close = ends[((P >= lo - pad) & (P <= hi + pad)).all(1)]
        if curve is None:
            return np.zeros(0, int), np.zeros((0, 3), int)
        on = []
        for v in close:
            q = GeomAPI_ProjectPointOnCurve(gp_Pnt(*map(float, self.X[v])), curve, a, b)
            d = q.LowerDistance() if q.NbPoints() else 1e9
            d = min(d, np.linalg.norm(self.X[v] - S[0]), np.linalg.norm(self.X[v] - S[-1]))
            if d < 1e-3:
                on.append(v)
        got = L[np.isin(L, on).all(1)]
        return np.array(on, int), got


@meshes
def build(model, mesh, tell=lambda m: None, sizes=None):
    """mesh: {size | level, refine: [{refs, size}], curved: small elements along tight curves, ease: without them if there would be
    too many}; sizes: (points of old elements (e, 4, 3), wanted size at them (e, 4))"""
    import gmsh
    h = pick_size(model, mesh)
    if expected(model, h) > MOST * 1.5:
        raise ValueError(f"Bu eleman boyuyla ağ çok büyük olur. {size_for(model, MOST):.3g} mm veya daha büyük bir boy verin")
    tell("Ağ örülüyor")
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "m.brep")
        BRepTools.Clean_s(model.shape, True)  # the pictures of faces only slow the file down
        BRepTools.Write_s(model.shape, path)
        gmsh.initialize(interruptible=False)
        try:
            opt = gmsh.option.setNumber
            opt("General.Terminal", 0)
            opt("General.NumThreads", 1)  # more threads give another mesh each time, and are no faster here
            gmsh.model.occ.importShapes(path)
            gmsh.model.occ.synchronize()
            tag = match(gmsh, model)
            least = [h]
            opt("Mesh.MeshSizeMax", h)
            opt("Mesh.MeshSizeFromCurvature", {"coarse": 8, "fine": 20}.get(mesh.get("level"), 12) if mesh.get("curved", True) else 0)
            opt("Mesh.MeshSizeExtendFromBoundary", 1)
            opt("Mesh.HighOrderOptimize", 0)
            fields = []
            for r in mesh.get("refine") or []:
                if r.get("at"):  # a place in space
                    f = gmsh.model.mesh.field.add("ball".title())
                    for k, v in {"VIn": r["size"], "VOut": h, "Radius": r["reach"], "Thickness": 4 * max(h - r["size"], 0), "XCenter": r["at"][0], "YCenter": r["at"][1], "ZCenter": r["at"][2]}.items():
                        gmsh.model.mesh.field.setNumber(f, k, v)
                    fields.append(f)
                    least.append(r["size"])
                    continue
                size, faces = float(r.get("size") or 0), r.get("faces") or sorted({q for ref in r.get("refs") or [] for q in model.faces_for(ref)})
                if not (size > 0 and faces):
                    continue
                a, b = gmsh.model.mesh.field.add("Distance"), gmsh.model.mesh.field.add("Threshold")
                gmsh.model.mesh.field.setNumbers(a, "SurfacesList", [tag[q] for q in faces])
                gmsh.model.mesh.field.setNumber(a, "Sampling", 60)
                for k, v in {"InField": a, "SizeMin": size, "SizeMax": max(h, size), "DistMin": size, "DistMax": size + 4 * max(h - size, 0)}.items():
                    gmsh.model.mesh.field.setNumber(b, k, v)
                fields.append(b)
                least.append(size)
            if sizes is not None:
                P, want = sizes
                view = gmsh.view.add("h")
                gmsh.view.addListData(view, "SS", len(P), np.concatenate([P.transpose(0, 2, 1).reshape(len(P), 12), want], 1).ravel())
                f = gmsh.model.mesh.field.add("PostView")
                gmsh.model.mesh.field.setNumber(f, "ViewTag", view)
                fields.append(f)
                least.append(float(want.min()))
            if fields:
                f = gmsh.model.mesh.field.add("Min")
                gmsh.model.mesh.field.setNumbers(f, "FieldsList", fields)
                gmsh.model.mesh.field.setAsBackgroundMesh(f)
            opt("Mesh.MeshSizeMin", min(least) / 12)
            if mesh.get("ease"):
                gmsh.model.mesh.generate(2)
                if sum(len(t) for t in gmsh.model.mesh.getElements(2)[1]) > MOST / 2:
                    opt("Mesh.MeshSizeFromCurvature", 0)
                    gmsh.model.mesh.clear()
            fail = None
            for way, finer in [(1, 1), *([(1, 1.6), (1, 2.6)] if mesh.get("ease") else []), (10, 1), (4, 1)]:
                # Delaunay, with smaller elements where the coarse faces of thin walls cut each other; then the parallel and the
                # frontal one for shapes it can not fill (nothing can be tried after the parallel one has failed on a bad surface)
                try:
                    opt("Mesh.Algorithm3D", way)
                    opt("Mesh.MeshSizeMax", h / finer)
                    if fail is not None:
                        gmsh.model.mesh.clear()
                    gmsh.model.mesh.generate(3)
                    if mesh.get("ease") and gmsh.model.mesh.getElementsByType(4)[0].size > MOST:
                        opt("Mesh.MeshSizeFromCurvature", 0)
                        gmsh.model.mesh.clear()
                        gmsh.model.mesh.generate(3)
                    if gmsh.model.mesh.getElementsByType(4)[0].size:
                        fail = None
                        break
                    fail = "boş ağ"
                except Exception as e:
                    fail = str(e)
            if fail is not None:
                if model.clash:
                    raise ValueError(f"Ağ örülemedi: {len(model.clash)} yerde gövdeler iç içe geçiyor. Modellenmiş cıvata ve somunları analizin dışında bırakıp yerlerine SIMBOLT ile cıvata bağlantısı koyun; öbürlerini GIRISIM ile bulun")
                raise ValueError(f"Ağ örülemedi ({fail.strip().splitlines()[-1][:120]}). Geometri Denetimi ile modeli denetleyin veya eleman boyunu küçültün")
            if gmsh.model.mesh.getElementsByType(4)[0].size > MOST:
                raise ValueError("Ağ çok büyük oldu. Eleman boyunu büyütün veya küçük delik ve kavisleri SADELESTIR ile kaldırın")
            q = np.array(gmsh.model.mesh.getElementQualities(gmsh.model.mesh.getElementsByType(4)[0], "minSICN"))
            gmsh.model.mesh.setOrder(2)
            tags, X, _ = gmsh.model.mesh.getNodes()
            X, at = np.array(X).reshape(-1, 3), np.zeros(int(tags.max()) + 1, int)
            at[tags.astype(int)] = np.arange(len(tags))

            def of(dim, kind, k):
                out, own = [], []
                for _, t in gmsh.model.getEntities(dim):
                    e = gmsh.model.mesh.getElementsByType(kind, t)[1]
                    if len(e):
                        out.append(at[e.astype(int)].reshape(-1, k))
                        own.append(np.full(len(out[-1]), t))
                return (np.concatenate(out), np.concatenate(own)) if out else (np.zeros((0, k), int), np.zeros(0, int))
            T, vol = of(3, 11, 10)
            tri, surf = of(2, 9, 6)
            lines, _ = of(1, 8, 3)
            vols = [t for _, t in sorted(gmsh.model.getEntities(3))]
        finally:
            gmsh.finalize()
    used = np.unique(T)
    back = np.full(len(X), -1)
    back[used] = np.arange(len(used))
    X, T, tri, lines = X[used], back[T], back[tri], back[lines]
    lines = lines[(lines >= 0).all(1)]
    turned = fem.slopes_sign(X, T) < 0
    if turned.any():
        T[turned] = T[turned][:, [1, 0, 2, 3, 4, 6, 5, 9, 8, 7]]
    left = fem.straighten(X, T)
    if left:
        raise ValueError("Ağda ters dönmüş elemanlar kaldı. Eleman boyunu küçültün")
    face_of = np.zeros(max(tag.values()) + 1, int)
    for k, t in tag.items():
        face_of[t] = k
    solid = np.searchsorted(vols, vol) + 1
    body = np.array([0] + [model.owner[k] for k in range(1, model.solids.Extent() + 1)])[solid]
    info = {"nodes": len(X), "elements": len(T), "size": round(h, 4), "quality": [round(float(q.min()), 3), round(float(q.mean()), 3)], "poor": int((q < 0.1).sum())}
    return Mesh(X, T, solid, body, tri, face_of[surf], lines, info)


SHEET = {"coarse": 2000, "medium": 8000, "fine": 30000}  # triangles aimed at


@meshes
def surface(model, mesh, area, tell=lambda m: None):
    """The faces of the model as flat triangles. area: of the faces that will be used. → X, T (seen from outside on solids),
    face of each triangle, pieces of the edges (k, 2), size"""
    import gmsh
    h = float(mesh["size"]) if isinstance(mesh.get("size"), (int, float)) and mesh["size"] > 0 else math.sqrt(2.3 * area / SHEET.get(mesh.get("level"), SHEET["medium"]))
    if 2.3 * area / h ** 2 > 100000:
        raise ValueError(f"Bu eleman boyuyla ağ çok büyük olur. {math.sqrt(2.3 * area / 100000):.3g} mm veya daha büyük bir boy verin")
    tell("Ağ örülüyor")
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "m.brep")
        BRepTools.Clean_s(model.shape, True)
        BRepTools.Write_s(model.shape, path)
        gmsh.initialize(interruptible=False)
        try:
            opt = gmsh.option.setNumber
            opt("General.Terminal", 0)
            opt("General.NumThreads", 1)
            gmsh.model.occ.importShapes(path)
            gmsh.model.occ.synchronize()
            tag = match(gmsh, model)
            least = [h]
            opt("Mesh.MeshSizeMax", h)
            opt("Mesh.MeshSizeFromCurvature", {"coarse": 12, "fine": 32}.get(mesh.get("level"), 20) if mesh.get("curved", True) else 0)
            fields = []
            for r in mesh.get("refine") or []:
                size, faces = float(r.get("size") or 0), sorted({q for ref in r.get("refs") or [] for q in model.faces_for(ref)}) if all(q.get("f") for q in r.get("refs") or []) else []
                if size > 0 and faces:
                    a, b = gmsh.model.mesh.field.add("Distance"), gmsh.model.mesh.field.add("Threshold")
                    gmsh.model.mesh.field.setNumbers(a, "SurfacesList", [tag[q] for q in faces])
                    gmsh.model.mesh.field.setNumber(a, "Sampling", 60)
                    for k, v in {"InField": a, "SizeMin": size, "SizeMax": max(h, size), "DistMin": size, "DistMax": size + 4 * max(h - size, 0)}.items():
                        gmsh.model.mesh.field.setNumber(b, k, v)
                    fields.append(b)
                    least.append(size)
            if fields:
                f = gmsh.model.mesh.field.add("Min")
                gmsh.model.mesh.field.setNumbers(f, "FieldsList", fields)
                gmsh.model.mesh.field.setAsBackgroundMesh(f)
            opt("Mesh.MeshSizeMin", min(least) / 12)
            try:
                gmsh.model.mesh.generate(2)
            except Exception as e:
                raise ValueError(f"Ağ örülemedi ({str(e).strip().splitlines()[-1][:120]}). Geometri Denetimi ile modeli denetleyin veya eleman boyunu küçültün")
            tags, X, _ = gmsh.model.mesh.getNodes()
            X, at = np.array(X).reshape(-1, 3), np.zeros(int(tags.max()) + 1, int)
            at[tags.astype(int)] = np.arange(len(tags))
            T, own, L = [], [], []
            for k, t in tag.items():
                e = gmsh.model.mesh.getElementsByType(2, t)[1]
                T.append(at[e.astype(int)].reshape(-1, 3))
                own.append(np.full(len(T[-1]), k))
            for _, t in gmsh.model.getEntities(1):
                e = gmsh.model.mesh.getElementsByType(1, t)[1]
                L.append(at[e.astype(int)].reshape(-1, 2))
        finally:
            gmsh.finalize()
    return X, turned_alike(X, np.concatenate(T)), np.concatenate(own), np.concatenate(L) if L else np.zeros((0, 2), int), h


def turned_alike(X, T):
    """Triangles listed so that neighbours are seen from the same side; closed skins from the outside."""
    T, near = T.copy(), {}
    for i, t in enumerate(T.tolist()):
        for k in range(3):
            a, b = t[k], t[(k + 1) % 3]
            near.setdefault((min(a, b), max(a, b)), []).append((i, a < b))
    links = [[] for _ in T]
    for q in near.values():
        if len(q) == 2:
            (i, a), (j, b) = q
            links[i].append((j, a == b))
            links[j].append((i, a == b))
    turn, seen = np.zeros(len(T), bool), np.zeros(len(T), bool)
    for s in range(len(T)):
        if seen[s]:
            continue
        group, wait = [s], [s]
        seen[s] = True
        while wait:
            i = wait.pop()
            for j, other in links[i]:
                if not seen[j]:
                    seen[j], turn[j] = True, turn[i] != other
                    group.append(j)
                    wait.append(j)
        group = np.array(group)
        T[group[turn[group]]] = T[group[turn[group]]][:, ::-1]
        if all(len(links[i]) == 3 for i in group):
            P = X[T[group]] - X[T[group[0], 0]]
            if np.einsum("ti,ti->", P[:, 0], np.cross(P[:, 1], P[:, 2])) < 0:
                T[group] = T[group][:, ::-1]
    return T


def match(gmsh, model):
    """{number of a model face: its tag in the mesher}. They come in the same order; the place of each is checked."""
    tags = [t for _, t in sorted(gmsh.model.getEntities(2))]
    n = model.faces.Extent()
    if len(tags) != n or len(gmsh.model.getEntities(3)) != model.solids.Extent():
        raise ValueError("Modelin yüzleri ağ aracına aktarılamadı. Geometri Denetimi ile modeli denetleyin")
    here = [cq.Shape.cast(model.faces.FindKey(i)) for i in range(1, n + 1)]
    if any(f.Area() < 0 for f in here):  # the mesher never ends on a face that is bounded the wrong way round
        raise ValueError("Bir yüzün sınırı ters; dosyadan böyle okunmuş olabilir. Yüzü Geometri Denetimi ile bulun, gövdeyi onarın veya analizin dışında bırakın")
    A = np.array([[*f.Center().toTuple(), math.sqrt(f.Area())] for f in here])
    B = np.array([[*gmsh.model.occ.getCenterOfMass(2, t), math.sqrt(gmsh.model.occ.getMass(2, t))] for t in tags])
    tol = 1e-3 * max(1.0, float(np.ptp(A[:, :3], axis=0).max()))
    if np.abs(A - B).max() < tol:
        return dict(zip(range(1, n + 1), tags))
    out, free = {}, set(range(n))
    for i in range(n):
        j = min(free, key=lambda j: np.abs(A[i] - B[j]).max())
        if np.abs(A[i] - B[j]).max() > tol:
            raise ValueError("Modelin yüzleri ağ aracına aktarılamadı. Geometri Denetimi ile modeli denetleyin")
        free.discard(j)
        out[i + 1] = tags[j]
    return out
