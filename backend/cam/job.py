"""One setup of a part on a machine, its operations, and what the server answers."""
import hashlib
import json
import logging
import math
from collections import OrderedDict

import cadquery as cq
import numpy as np
import shapely

import cad_engine
from features import curve_edge
from kernel import Frame

from . import holes, machine, post
from .geom import EMPTY, LineString, Mesh, edge_points, lines, polys, union
from .machine import plane
from .mill import Mill, num
from . import multi  # noqa: F401  (adds its operations)
from .path import arc_length, arc_points
from .turn import Turn, profile


class Job:
    """A setup: axes, raw stock, and the part in the coordinates of the program."""

    def __init__(self, st, setup):
        self.st, self.setup = st, setup
        self.kind = setup.get("kind") or "mill"
        solid = {k: b for k, b in st.bodies.items() if b.cq().Solids()}
        want = [st.real(b) for b in setup.get("bodies") or []]
        # imported parts often come as surfaces or as a mesh: they are machined as well, but solids go first
        self.bodies = {k: st.bodies[k] for k in want if k in st.bodies} if want else solid or dict(st.bodies)
        if not self.bodies:
            raise ValueError("Modelde işlenecek gövde yok. Önce bir parça çizin veya açın" if not want else "Seçilen gövde artık modelde yok")
        self.open = [k for k in self.bodies if k not in solid]
        self.rounds = self.found = self.names = self._prof = None
        self.base = Job(st, setup["base"]) if setup.get("base") else None  # a tilted plane of the same clamping
        self.frame = self.axes()
        self.mesh = Mesh(self.bodies, self.matrix(self.frame), loose=self.open)
        if not len(self.mesh.tris):
            raise ValueError("Seçilen gövdede işlenecek yüzey yok")
        self.place()

    def axes(self):
        """The axes of the setup before its origin is set: z out of the part towards the spindle."""
        s = self.setup
        d = s.get("dir") or {"std": "XY"}
        if self.kind == "turn":
            o, n = self.st.axis(d if not d.get("std") else {"axis": {"XY": "Z", "XZ": "Y", "YZ": "X"}[d["std"]]})
            n = n * (-1 if s.get("flip") else 1)
            return Frame(o.toTuple(), n.toTuple())
        if d.get("std") or d.get("plane") or d.get("f"):
            try:
                f = self.st.frame(d)
            except ValueError:
                o, n = self.st.axis(d)
                f = Frame(o.toTuple(), n.toTuple())
        else:
            o, n = self.st.axis(d)
            f = Frame(o.toTuple(), n.toTuple())
        if s.get("flip"):
            f = Frame(f.o.toTuple(), (f.n * -1).toTuple(), f.x)
        a = math.radians(num(s, "rot"))
        return Frame(f.o.toTuple(), f.n.toTuple(), f.x * math.cos(a) + f.y * math.sin(a)) if a else f

    @staticmethod
    def matrix(f):
        R = np.array([f.x.toTuple(), f.y.toTuple(), f.n.toTuple()])
        return np.c_[R, -R @ np.array(f.o.toTuple())]

    def place(self):
        """The raw stock around the part, and the origin of the program on it."""
        s, M = self.setup, self.mesh
        q = s.get("stock") or {}
        k = q.get("k") or ("cyl" if self.kind == "turn" else "box")
        lo, hi = M.lo.copy(), M.hi.copy()
        side, top, low = num(q, "side", 2), num(q, "top", 1), num(q, "low", 0)
        z0, z1 = lo[2] - low, hi[2] + top
        if self.base:  # the stock is the one of the clamping, seen from here
            B = self.base
            seen = lambda L: np.array([B.frame.at(*p).toTuple() for p in L]) @ M.T[:, :3].T + M.T[:, 3]  # noqa: E731
            if B.kind == "turn" and s["base"].get("turned"):  # what turning has left: one ring after the other
                u, L = np.linspace(0, 2 * math.pi, 72, endpoint=False), []
                for g in polys(B.turned()["g"]):
                    E = np.array(g.exterior.coords)
                    for (za, ra), (zb, rb) in zip(E, E[1:]):
                        if max(ra, rb) > 1e-6:
                            L.append(seen([(r * math.cos(a), r * math.sin(a), z) for z, r in ((za, ra), (zb, rb)) for a in u]))
                P, shape = np.concatenate(L), union([shapely.MultiPoint(q[:, :2]).convex_hull for q in L])
                shape = union([shapely.Polygon(q.exterior) for q in polys(shape)])
            else:
                C = np.array(shapely.convex_hull(B.stock).exterior.coords)
                P = seen([(x, y, z) for z in (B.bottom, B.top) for x, y in C])
                shape = shapely.MultiPoint(P[:, :2]).convex_hull
            z0, z1 = float(P[:, 2].min()), float(P[:, 2].max())
            box = shape.bounds
        elif k == "body":
            b = self.st.bodies.get(self.st.real(q.get("body")))
            if b is None:
                raise ValueError("Ham parça olarak bir gövde seçin")
            raw = Mesh({"stock": b}, M.T)
            shape, z0, z1 = union([shapely.Polygon(p.exterior) for p in polys(raw.shadow(raw.lo[2] - 1))]), raw.lo[2], raw.hi[2]
            box = (*raw.lo[:2], *raw.hi[:2])
        elif k == "cyl":
            if self.kind == "turn":
                c, r = (0.0, 0.0), float(np.hypot(M.tris[:, :, 0], M.tris[:, :, 1]).max()) + side
            else:
                c = tuple((lo[:2] + hi[:2]) / 2)
                P = M.tris.reshape(-1, 3)[:, :2]
                r = float(np.hypot(P[:, 0] - c[0], P[:, 1] - c[1]).max()) + side
            r = num(q, "d") / 2 or r
            shape, box = shapely.Point(c).buffer(r, quad_segs=48), (c[0] - r, c[1] - r, c[0] + r, c[1] + r)
        else:
            box = (lo[0] - side, lo[1] - side, hi[0] + side, hi[1] + side)
            if num(q, "x") > 0 and num(q, "y") > 0:
                c, w, h = (lo[:2] + hi[:2]) / 2, num(q, "x") / 2, num(q, "y") / 2
                box = (c[0] - w, c[1] - h, c[0] + w, c[1] + h)
            shape = shapely.box(*box)
        # the origin: a point of the stock (or of the model), then a shift
        o, org = np.zeros(3), s.get("org") or {}
        if self.base:  # zero in the middle of the picked face, or where the clamping has it
            p = (s.get("dir") or {}).get("p")
            o = M.T[:, :3] @ np.array(p if p else self.base.frame.o.toTuple(), float) + M.T[:, 3]
        elif not org.get("model"):
            i, j = int(num(org, "x", 0 if self.kind == "turn" else -1)), int(num(org, "y", 0 if self.kind == "turn" else -1))
            if self.kind != "turn":
                o[0], o[1] = [box[0], (box[0] + box[2]) / 2, box[2]][i + 1], [box[1], (box[1] + box[3]) / 2, box[3]][j + 1]
            o[2] = {"stock": z1, "part": hi[2], "bottom": z0, "partlow": lo[2], "mid": (z0 + z1) / 2}[org.get("z") or ("part" if self.kind == "turn" else "stock")]
        o += [num(org, "dx"), num(org, "dy"), num(org, "dz")]
        T = M.T.copy()
        T[:, 3] -= o
        M.T, M.tris, M.lo, M.hi = T, M.tris - o, M.lo - o, M.hi - o
        self.frame = Frame(self.frame.at(*o).toTuple(), self.frame.n.toTuple(), self.frame.x)
        self.stock = shapely.affinity.translate(shape, -o[0], -o[1])
        self.box = [box[0] - o[0], box[1] - o[1], z0 - o[2], box[2] - o[0], box[3] - o[1], z1 - o[2]]
        self.bottom, self.top = z0 - o[2], z1 - o[2]
        self.part_bottom, self.part_top = float(M.lo[2]), float(M.hi[2])
        self.top_now, self.clear = self.top, self.top + num(s, "clear", 10)
        M.region_line = lambda k: union([LineString(t[[0, 1, 2, 0], :2]) for t in M.tris[M.own == k]])
        self.avoid = union([q for sid in s.get("avoid") or [] for q in polys(shapely.polygonize([LineString(c[:, :2]) for c in self.sketch_lines(sid)]))]) if s.get("avoid") else EMPTY

    def turned(self):
        if self._prof is None:
            self._prof = profile(self)
        return self._prof

    # ---------- sketches ----------
    def sketch_lines(self, sid):
        sk = self.st.sketch(sid)
        f = sk["frame"]
        T = np.array([[*q] for q in zip(f.x.toTuple(), f.y.toTuple(), f.n.toTuple(), f.o.toTuple())], float)
        W = np.vstack([T, [0, 0, 0, 1]])
        return [edge_points(curve_edge(c).wrapped, self.mesh.T @ W) for c in sk["curves"]]

    def sketch_points(self, sids):
        out = []
        for sid in sids:
            sk = self.st.sketch(sid)
            L = [q["p"] for q in sk.get("points") or []] or [c["c"] for c in sk["curves"] if c["t"] == "circle"]
            out += [tuple(self.mesh.put(np.array([sk["frame"].at(*p).toTuple()]))[0]) for p in L]
        return out

    def json(self):
        lin = lambda g: [[round(v, 4) for p in q.coords for v in p[:2]] for q in lines(shapely.boundary(g))]  # noqa: E731
        return {"frame": self.frame.json(), "box": [round(float(v), 4) + 0.0 for v in self.box], "outline": lin(self.stock), "part": [round(float(v), 4) + 0.0 for v in (*self.mesh.lo, *self.mesh.hi)], "clear": round(self.clear, 4), "avoid": lin(self.avoid), **({"open": len(self.open)} if self.open else {})}


# ---------- answers to the server ----------

_jobs, _paths = OrderedDict(), OrderedDict()


def keep(box, key, make, most):
    if key in box:
        box.move_to_end(key)
        return box[key]
    v = box[key] = make()
    while len(box) > most:
        box.popitem(last=False)
    return v


def text(*a):
    return hashlib.sha1(json.dumps(a, sort_keys=True).encode()).hexdigest()


SETUP = ("kind", "bodies", "dir", "flip", "rot", "stock", "org", "clear", "avoid", "base")


def job_of(feats, setup):
    key = text([[f["id"], f["type"], f.get("params", {}), bool(f.get("suppressed"))] for f in feats], {k: setup.get(k) for k in SETUP})
    return key, keep(_jobs, key, lambda: Job(cad_engine.build_state(feats, "solid"), setup), 6)


def one(key, job, op, tool, top, before, cleared=(), after=""):
    """→ {moves, notes, cycle, time, cut} or {error}"""
    def make():
        job.top_now = top
        try:
            if tool is None:
                raise ValueError("İşlem için bir takım seçin")
            p = (Turn if job.kind == "turn" and op["k"] in Turn.KINDS else Mill)(job, {**op, **({"rest_r": before} if before else {}), "cleared": cleared}, tool).run()
            return {"moves": p.moves, "notes": p.notes, "cycle": p.cycle, "cleared": p.cleared, **measure(p.moves, op, job.kind)}
        except ValueError as e:
            return {"error": str(e)}
        except Exception as e:
            logging.exception("cam %s", op.get("k"))
            return {"error": f"Bu değerlerle takım yolu hesaplanamadı ({type(e).__name__})"}
    skip = ("id", "name", "off", "s", "cool", "note")
    return keep(_paths, text(key, {k: v for k, v in op.items() if k not in skip or (k == "s" and op["k"] in ("drill",))}, tool, round(top, 6), before, after), make, 200)


RAPID = 15000.0  # mm/min, for the time only


def measure(moves, op, kind):
    """Minutes and millimetres; for turning from the feed per turn and the speed at each diameter."""
    t, way, at = 0.0, 0.0, None
    s, vc = max(1.0, num(op, "s", 1000)), num(op, "vc")
    for m in moves:
        if m[0] == "comp":
            continue
        th = m[0] == "thread"
        p = tuple(m[1:4])
        if at is not None:
            L = arc_length(m, at, kind == "turn" and op["k"] not in Mill.KINDS) if m[0] in (2, 3) else math.dist(p, at)
            if m[0] == 0:
                t += L / RAPID
            else:
                f = m[4] if th else m[-1]
                if kind == "turn" and op["k"] not in Mill.KINDS:
                    r = max((abs(at[0]) + abs(p[0])) / 2, 0.5)
                    f *= min(vc * 1000 / (2 * math.pi * r), num(op, "smax", 3000)) if vc else s
                t += L / max(f, 1e-6)
                way += L
        at = p
    return {"time": round(t, 3), "cut": round(way, 1)}


def compute(feats, setup, ops, tools, mach=None):
    """The paths of the operations of one setup."""
    with cad_engine._lock:
        try:
            key, job = job_of(feats, setup)
            machine.check(job, mach)
        except ValueError as e:
            return {"error": str(e), "ops": {}}
        by, out, top, last, cleared, after = {t["id"]: t for t in tools}, {}, job.top, {}, [], []
        drilled, turned = 0.0, set()  # what earlier turning operations have left
        for op in ops:
            if op.get("off"):
                continue
            tool, before = by.get(op.get("tool")), None
            if op.get("rest"):
                before = min((r for r in last.values() if tool and r > float(tool.get("d") or 0) / 2 + 1e-6), default=None)
            if job.kind == "turn":
                inside = bool(op["k"] in ("bore", "borefin") or op.get("inside"))
                if inside and drilled and num(op, "pilot") <= 0:
                    op = {**op, "pilot": drilled}
                if op["k"] == "groove" and inside not in turned:
                    op = {**op, "raw": 1}
            if op["k"] in ("rotary", "rline", "five"):
                try:
                    op = around(op, job, mach)
                except ValueError as e:
                    out[op["id"]] = {"error": str(e)}
                    continue
            follows = op["k"] in ("parallel", "waterline", "five")
            r = one(key, job, op, tool, top, before, cleared if follows else (), text(after) if follows else "")
            if r.get("cleared"):
                cleared = cleared + r["cleared"]
                after.append([{k: v for k, v in op.items() if k not in ("id", "name", "s", "note")}, tool, top, before])
            r = {k: v for k, v in r.items() if k != "cleared"}
            out[op["id"]] = r
            if "error" not in r and op["k"] == "tdrill" and tool:
                drilled = max(drilled, float(tool.get("d") or 0))
            if "error" not in r and op["k"] in ("trough", "tfinish", "bore", "borefin"):
                turned.add(op["k"] in ("bore", "borefin") or bool(op.get("inside")))
            if "error" not in r and op["k"] == "face" and job.kind == "mill":
                zs = [m[3] for m in r["moves"] if m[0] == 1]
                top = min(top, min(zs)) if zs and not op.get("refs") else top
            if tool and op["k"] in ("pocket", "rough"):
                last[op["id"]] = float(tool.get("d") or 0) / 2
        res = {**job.json(), "ops": out}
        if job.kind == "turn":
            res["profile"] = job.turned()["json"]
        return res


def around(op, job, mach):
    """What an operation with a moving turning axis needs to know of the machine; refuses it where there is none."""
    M = machine.of(mach)
    if op["k"] == "five":
        if not M.get("five"):
            raise ValueError(f"Aynı anda 5 eksen yol, seçili tezgahta ({M.get('l')}) çalışmaz; 5 eksen freze veya çok görevli tezgah seçin")
        return op
    if job.base is not None:
        raise ValueError("Döner eksenli yol ana bağlamaya eklenir, eğik düzleme değil")
    if job.kind == "turn":
        if not M.get("live"):
            raise ValueError(f"Seçili tezgahta ({M.get('l')}) canlı takım ve C ekseni yok")
        return {**op, "axis": {"k": "z"}}
    if M.get("tilt") != 1:
        raise ValueError("Parçanın çevresinde dönen yol 4 eksen freze veya C eksenli torna ister. Tezgah penceresinden seçin")
    return {**op, "axis": {"k": "xy"[machine.rotary(mach)], "c": [num(mach, k) for k in ("cx", "cy", "cz")]}}


def recognise(feats, setup, mach=None):
    with cad_engine._lock:
        key, job = job_of(feats, setup)
        machine.check(job, mach)
        if job.kind == "turn":
            return {**job.json(), "sides": holes.sides(job), "features": job.turned()["features"] + [{**f, **({"off": True} if math.hypot(f["x"], f["y"]) > 1e-3 else {})} for f in holes.features(job) if f["k"] == "hole"]}
        return {**job.json(), "sides": holes.sides(job) if not job.base else [], "features": holes.features(job)}


def program(feats, cam, setups):
    """The program for the machine: {text, name, notes}"""
    parts, main = [], {}
    for s in setups:
        r = compute(feats, s, s["ops"], cam["tools"], cam.get("mach"))
        if cam.get("post") in ("mazatrol", "pbq") and not r.get("error"):
            r["job"] = job_of(feats, s)[1]
        if r.get("error"):
            raise ValueError(f"{s.get('name')}: {r['error']}")
        for op in s["ops"]:
            if not op.get("off") and r["ops"][op["id"]].get("error"):
                raise ValueError(f"{op.get('name')}: {r['ops'][op['id']]['error']}. Düzeltin veya işlemi kapatın")
        if s.get("base"):
            if s.get("on") not in main:
                raise ValueError(f"{s.get('name')}: bağlı olduğu bağlama programda yok")
            b = main[s["on"]]
            b[2].append((s, r, plane(b[1]["frame"], r["frame"])))
        else:
            main[s.get("id")] = q = (s, r, [])
            parts.append(q)
    return post.write(cam, parts)


__all__ = ["Job", "arc_points", "compute", "cq", "program", "recognise"]
