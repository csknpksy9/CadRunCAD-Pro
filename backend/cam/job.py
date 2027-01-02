"""One setup of a part on a machine, its operations, and what the server answers."""
import copy
import hashlib
import json
import logging
import math
from collections import OrderedDict

import cadquery as cq
import numpy as np
import shapely

import cad_engine
import threads
from features import curve_edge
from kernel import Frame

from . import hold, holes, machine, post, reach
from .geom import EMPTY, LineString, Mesh, edge_points, grow, lines, polys, union
from .machine import plane
from .mill import Mill, num
from . import multi  # noqa: F401  (adds its operations)
from .path import arc_length, arc_points
from .turn import Turn, behind, handed, profile


class Job:
    """A setup: axes, raw stock, and the part in the coordinates of the program."""

    def __init__(self, st, setup, base=None):
        self.st, self.setup = st, setup
        self.kind = setup.get("kind") or "mill"
        solid = {k: b for k, b in st.bodies.items() if b.cq().Solids()}
        want = [st.real(b) for b in setup.get("bodies") or []]
        # imported parts often come as surfaces or as a mesh: they are machined as well, but solids go first
        self.bodies = {k: st.bodies[k] for k in want if k in st.bodies} if want else solid or dict(st.bodies)
        if not self.bodies:
            raise ValueError("Modelde işlenecek gövde yok. Önce bir parça çizin veya açın" if not want else "Seçilen gövde artık modelde yok")
        self.open = [k for k in self.bodies if k not in solid]
        self.rounds = self.found = self.screwed = self.names = self.windows = self.looks = self.around = self._hollow = self._prof = None
        self._stood = {}
        self.base = (base or Job(st, setup["base"])) if setup.get("base") else None  # a tilted plane of the same clamping
        self.frame = self.axes()
        self.mesh = Mesh(self.bodies, self.matrix(self.frame), loose=self.open)
        if not len(self.mesh.tris):
            raise ValueError("Seçilen gövdede işlenecek yüzey yok")
        self.place()

    def hollow(self):
        """The hollow cylinders of the part, kept"""
        if self._hollow is None:
            self._hollow = holes.drilled(self)
        return self._hollow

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
        z0, z1, skin = lo[2] - low, hi[2] + top, []
        if self.base:  # the stock is the one of the clamping, seen from here
            B = self.base
            A, at = np.array([q.toTuple() for q in (B.frame.x, B.frame.y, B.frame.n)]), np.array(B.frame.o.toTuple())
            seen = lambda L: (np.array(L, float) @ A + at) @ M.T[:, :3].T + M.T[:, 3]  # noqa: E731
            if B.kind == "turn" and s["base"].get("turned"):  # what turning has left: one ring after the other
                u, L = np.linspace(0, 2 * math.pi, 72, endpoint=False), []
                for g in polys(B.turned()["g"]):
                    E = np.array(g.exterior.coords)
                    for (za, ra), (zb, rb) in zip(E, E[1:]):
                        if max(ra, rb) > 1e-6:
                            L.append(seen([(r * math.cos(a), r * math.sin(a), z) for z, r in ((za, ra), (zb, rb)) for a in u]))
                P, shape = np.concatenate(L), union([shapely.MultiPoint(q[:, :2]).convex_hull for q in L])
                i = np.arange(72)
                j, out = (i + 1) % 72, 1 / math.cos(math.pi / 72)  # the facets lie outside the round surface
                axis = seen([(0, 0, 0), (0, 0, 1)])
                for q in L:
                    q = q + (q - axis[0] - np.outer((q - axis[0]) @ (axis[1] - axis[0]), axis[1] - axis[0])) * (out - 1)
                    skin += [q[np.c_[i, j, j + 72]], q[np.c_[i, j + 72, i + 72]]]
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
        self.skin, self.over = np.concatenate(skin) - o if skin else None, None  # over: heights of the raw stock, made when they are asked for
        self.top_now, self.clear = self.top, self.top + num(s, "clear", 10)
        self.held = hold.solids(self, s.get("hold")) if not self.base else []
        M.region_line = lambda k: union([LineString(t[[0, 1, 2, 0], :2]) for t in M.tris[M.own == k]])
        self.avoid = union([q for sid in s.get("avoid") or [] for q in polys(shapely.polygonize([LineString(c[:, :2]) for c in self.sketch_lines(sid)]))]) if s.get("avoid") else EMPTY
        if self.held:
            self.avoid = union([self.avoid, hold.over(self.held)])

    def height(self, region):
        """How high the raw stock stands inside a region: a turned part seen from the side is lower beside its largest diameter."""
        if self.skin is None or region.is_empty:
            return self.top_now
        x0, y0, x1, y1 = region.bounds
        T = self.skin
        T = T[(T[:, :, 0].min(1) <= x1) & (T[:, :, 0].max(1) >= x0) & (T[:, :, 1].min(1) <= y1) & (T[:, :, 1].max(1) >= y0)]
        T = T[np.argsort(-T[:, :, 2].max(1))]
        best = -math.inf
        for t in T:
            if t[:, 2].max() <= best:
                break
            n = np.cross(t[1] - t[0], t[2] - t[0])
            if abs(n[2]) < 1e-6 * np.linalg.norm(n) or np.linalg.norm(n) < 1e-12:
                continue  # upright: its upper edge belongs to a neighbour as well
            C = shapely.get_coordinates(shapely.Polygon(t[:, :2]).intersection(region))
            if len(C):
                best = max(best, float((t[0, 2] - ((C - t[0, :2]) @ n[:2]) / n[2]).max()))
        return min(self.top_now, best) if best > -math.inf else self.top_now

    def standing(self, z0, z1):
        """Seen square to the axis of a turned part: where raw stock still stands between two heights. None: not known, all of it counts"""
        B = self.base
        if B is None or B.kind != "turn" or not self.setup["base"].get("turned"):
            return None
        o, e = (self.mesh.T[:, :3] @ np.array(v, float) for v in (B.frame.o.toTuple(), B.frame.n.toTuple()))
        o = o + self.mesh.T[:, 3]
        if abs(e[2]) > 1e-6:
            return None
        k = (round(z0, 4), round(z1, 4))
        if k not in self._stood:
            g, L = grow(B.turned()["g"], 0.5).segmentize(0.5), []  # half a millimetre for what finishing takes later
            for z in np.linspace(z0, z1, 9):
                h = abs(float(z) - float(o[2]))
                for q in polys(g.intersection(shapely.box(g.bounds[0] - 1, h, g.bounds[2] + 1, max(h, g.bounds[3]) + 1))):
                    for s in (1.0, -1.0):
                        L.append(shapely.transform(q, lambda C, h=h, s=s: o[:2] + np.outer(C[:, 0], e[:2]) + np.outer(s * np.sqrt(np.maximum(0.0, C[:, 1] ** 2 - h * h)), (-e[1], e[0]))).buffer(0.05))
            self._stood[k] = shapely.union_all(L) if L else EMPTY
        return self._stood[k]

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
        return {"frame": self.frame.json(), "box": [round(float(v), 4) + 0.0 for v in self.box], "outline": lin(self.stock), "part": [round(float(v), 4) + 0.0 for v in (*self.mesh.lo, *self.mesh.hi)], "clear": round(self.clear, 4), "avoid": lin(self.avoid), **({"open": len(self.open)} if self.open else {}), **({"fix": hold.shown(self.held)} if self.held else {})}


# ---------- answers to the server ----------

_jobs, _paths, _found, _size = OrderedDict(), OrderedDict(), OrderedDict(), {}


def keep(box, key, make, most, size=None):
    """What was worked out before. The oldest go when there are more than most, or when their sizes add up to more than that."""
    if key in box:
        box.move_to_end(key)
        return box[key]
    v = box[key] = make()
    if size:
        _size[key] = size(v)
        _size[""] = _size.get("", 0) + _size[key]
    while len(box) > 1 and (_size[""] if size else len(box)) > most:
        old = box.popitem(last=False)[0]
        if size:
            _size[""] -= _size.pop(old)
    return v


def text(*a):
    return hashlib.sha1(json.dumps(a, sort_keys=True).encode()).hexdigest()


SETUP = ("kind", "bodies", "dir", "flip", "rot", "stock", "org", "clear", "avoid", "base", "after", "hold")


def job_of(feats, setup):
    setup = {k: setup[k] for k in (*SETUP, "turned") if setup.get(k) is not None}
    if setup.get("base"):  # only what shapes it: what is left to other clampings or planned in it changes nothing here
        setup["base"] = {k: setup["base"][k] for k in (*SETUP, "turned") if setup["base"].get(k) is not None}
    names = text([[f["id"], f["type"], f.get("params", {}), bool(f.get("suppressed"))] for f in feats])
    key = text(names, {k: setup.get(k) for k in (*SETUP, "turned")})

    def make():
        base = job_of(feats, setup["base"])[1] if setup.get("base") else None  # the clamping is the same for all its directions
        hold_, lower = setup.get("hold"), (setup.get("base") or {}).get("hold")
        if not hold_ and not lower:
            return Job(cad_engine.build_state(threads.plain(feats, "outer"), "solid"), setup, base), key
        # another way to hold the part leaves all that was worked out as it is, unless something lies on top of the part
        bare = {k: v for k, v in setup.items() if k != "hold"}
        if lower:
            bare["base"] = {k: v for k, v in bare["base"].items() if k != "hold"}
        same, plain = job_of(feats, bare)
        job = copy.copy(plain)
        job.setup, job.base = setup, base
        job.held = hold.solids(job, hold_) if hold_ and not base else []
        if on := hold.over(job.held) if job.held else None:
            if not on.is_empty:
                return Job(job.st, setup, base), key
        return job, same
    job, path = keep(_jobs, key, make, 96)  # a part for a multi-tasking machine has some forty directions, and each is asked for several times
    return path, job


def one(key, job, op, tool, top, before, cleared=(), after=""):
    """→ {moves, notes, cycle, time, feed, cut} or {error}"""
    def make():
        job.top_now = top
        try:
            if tool is None:
                raise ValueError("İşlem için bir takım seçin")
            p = (Turn if job.kind == "turn" and op["k"] in Turn.KINDS else Mill)(job, {**op, **({"rest_r": before} if before else {}), "cleared": cleared}, tool).run()
            return {"moves": p.moves, "notes": p.notes, "cycle": p.cycle, "cleared": p.cleared, **({"short": p.short} if getattr(p, "short", None) else {}), **({"probe": p.probe} if p.probe else {}), **measure(p.moves, op, job.kind)}
        except ValueError as e:
            return {"error": str(e)}
        except Exception as e:
            logging.exception("cam", extra={"what": op.get("k")})
            return {"error": f"Bu değerlerle takım yolu hesaplanamadı ({type(e).__name__})"}
    skip = ("id", "name", "off", "s", "cool", "note", "skin", "F")  # F: the push, for the bending of the part
    return keep(_paths, text(key, {k: v for k, v in op.items() if k not in skip or (k == "s" and op["k"] in ("drill",)) or (k == "skin" and op["k"] == "contour")}, tool, round(top, 6), before, after), make, 1_500_000, lambda r: 500 + len(r.get("moves") or ()))  # a large part has hundreds of operations


RAPID = 15000.0  # mm/min, for the time only


def measure(moves, op, kind):
    """Minutes, those of them at feed (what wears the tool), and millimetres; for turning from the feed per turn and the speed at each diameter."""
    t, feed, way, at = 0.0, 0.0, 0.0, None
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
                feed += L / max(f, 1e-6)
                way += L
        at = p
    return {"time": round(t, 3), "feed": round(feed, 3), "cut": round(way, 1)}


def compute(feats, setup, ops, tools, mach=None):
    """The paths of the operations of one setup."""
    with cad_engine._lock:
        try:
            key, job = job_of(feats, setup)
            machine.check(job, mach)
        except ValueError as e:
            return {"error": str(e), "ops": {}}
        by, out, top, last, cleared, after = {t["id"]: t for t in tools}, {}, job.top, {}, [], []
        done, fine = [], next((by[o["tool"]] for o in ops if o["k"] == "tfinish" and not o.get("off") and o.get("tool") in by), None)
        went = []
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
                if op["k"] == "tfinish" and not any(o["k"] == "tback" and not o.get("off") for o in ops):
                    op = {**op, "lone": 1}
                if op["k"] == "tback":
                    op = {**op, "done": done, "fine": fine}
            if op["k"] in ("rotary", "rline", "five"):
                try:
                    op = around(op, job, mach)
                except ValueError as e:
                    out[op["id"]] = {"error": str(e)}
                    continue
            if op.get("did"):  # only what really went before it: a switched off or failed operation has cleared nothing
                want = {(q.get("f"), q.get("i", 0)) for q in op.get("refs") or []}
                op = {**op, "did": [q for q in op["did"] if any(abs(d - float(q["d"])) < 1e-6 and want <= on and (bot is None or q.get("bot") is not None and bot <= float(q["bot"]) + 1e-6) for d, bot, on in went)]}
            follows = op["k"] in ("parallel", "waterline", "five") or op["k"] == "contour" and num(op, "skin") > 0
            r = one(key, job, op, tool, top, before, cleared if follows else (), text(after) if follows else "")
            if r.get("cleared"):
                cleared = cleared + r["cleared"]
                after.append([{k: v for k, v in op.items() if k not in ("id", "name", "s", "note", "f", "fz", "F")}, tool, top, before])
            r = {k: v for k, v in r.items() if k != "cleared"}
            if "error" not in r and tool and (hit := struck(job, op, tool, r["moves"])):
                r = {**r, "clash": hit}
            if r.get("probe") and not num(op, "allow") and not any(q in out and "error" not in out[q] and k != "probe" for q, k in ((o["id"], o["k"]) for o in ops if o is not op)):
                lay = [q["at"] + 0.05 < job.top if q["k"] == "z" else q["k"] in "xy" and job.stock.buffer(-0.05).contains(shapely.Point(*(q["at"] - q["way"] * 0.02 if a == q["k"] else q[a] for a in "xy"))) for q in r["probe"]["L"]]
                if any(lay):
                    r = {**r, "notes": [*r["notes"], "Ölçülen yüz henüz işlenmedi, önünde ham parçanın payı duruyor. Bu payı \"Yüzeyde duran pay\" kutusuna yazın veya ölçmeyi yüz işlendikten sonraya alın"]}
            if op.get("axis"):
                r = {**r, "axis": op["axis"]}  # the simulation turns the tool towards it
            out[op["id"]] = r
            if "error" not in r and op["k"] in ("tface", "trough", "tfinish", "groove", "tback") and not op.get("inside"):
                done.append([{k: v for k, v in op.items() if k not in ("done", "fine")}, tool, r["moves"]])
            if "error" not in r and op["k"] == "tdrill" and tool:
                drilled = max(drilled, float(tool.get("d") or 0))
            if "error" not in r and op["k"] in ("trough", "tfinish", "bore", "borefin"):
                turned.add(op["k"] in ("bore", "borefin") or bool(op.get("inside")))
            if "error" not in r and op["k"] == "face" and job.kind == "mill":
                zs = [m[3] for m in r["moves"] if m[0] == 1]
                top = min(top, min(zs)) if zs and not op.get("refs") else top
            if tool and op["k"] in ("pocket", "rough") and "error" not in r and tool.get("k") == "flat":
                low = None if op["k"] == "rough" or op.get("bot") in (None, "") else num(op, "bot")
                went.append((float(tool.get("d") or 0), low, {(q.get("f"), q.get("i", 0)) for q in op.get("refs") or []}))
            if tool and op["k"] in ("pocket", "rough"):
                last[op["id"]] = float(tool.get("d") or 0) / 2
        res = {**job.json(), "ops": out, **({"shape": job.turned()["json"]} if any(o["k"] in Turn.KINDS and "error" not in out.get(o["id"], {"error": 1}) for o in ops) and job.kind == "turn" else {})}  # shape: what has to be left of the stock
        if job.kind == "turn":
            res["profile"] = job.turned()["json"]
            if setup.get("after"):
                res["handed"] = [[round(v, 4) for c in q.exterior.coords for v in c] for q in polys(handed(job, 0))]
        return res


def struck(job, op, tool, moves):
    """Where the tool runs into what holds the part"""
    own = job.base or job
    if not own.held:
        return None
    turning = job.kind == "turn" and op["k"] in Turn.KINDS
    if job.kind == "turn" and not turning or op["k"] in ("five", "rotary", "rline"):
        return None  # the tool leans or the part turns: not looked at
    if turning:
        return hold.clash(own.held, moves, tool, turning=True, inside=op["k"] in ("bore", "borefin", "tdrill", "fgroove") or bool(op.get("inside")))
    return hold.clash(own.held, moves, tool, plane(own.frame.json(), job.frame.json()) if job.base else None)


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
        return copy.deepcopy(keep(_found, (key, bool(setup.get("reach"))), lambda: recognised(job, setup.get("reach")), 200))


def recognised(job, tools):
    fit = (lambda L: reach.fit(job, L)) if tools else lambda L: L  # which tool gets there
    if job.kind == "turn":
        return {**job.json(), "sides": holes.sides(job), "features": job.turned()["features"] + behind(job) + fit([{**f, **({"off": True} if math.hypot(f["x"], f["y"]) > 1e-3 else {})} for f in holes.features(job) if f["k"] == "hole"])}
    L = holes.features(job)
    if job.base and job.base.kind == "turn" and not any(f.get("milled") for f in job.base.turned()["features"]):  # round holes around the axis are turned
        o, n = (job.mesh.T[:, :3] @ np.array(v, float) for v in (job.base.frame.o.toTuple(), job.base.frame.n.toTuple()))
        o = o + job.mesh.T[:, 3]
        L = [f for f in L if f["k"] != "hole" or abs(n[2]) < 1 - 1e-6 or math.hypot(f["x"] - o[0], f["y"] - o[1]) > 1e-3]
    return {**job.json(), "sides": holes.sides(job) if not job.base else [], "features": fit(L)}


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
            if not op.get("off") and (hit := r["ops"][op["id"]].get("clash")):
                raise ValueError(f"{s.get('name')}, {op.get('name')}: takım bağlamaya çarpıyor ({hit['name']}, {hit['deep']:g} mm). Bağlama yüksekliğini azaltın, başka bağlama seçin veya işlemi kapatın")
        if s.get("base"):
            if s.get("on") not in main:
                raise ValueError(f"{s.get('name')}: bağlı olduğu bağlama programda yok")
            b = main[s["on"]]
            b[2].append((s, r, plane(b[1]["frame"], r["frame"])))
        elif s.get("sub") and any(not o.get("off") for o in s["ops"]):  # taken over by the second spindle: the same program goes on
            if s["sub"] not in main:
                raise ValueError(f"{s.get('name')}: parçayı veren bağlama programda yok")
            b = main[s["sub"]]
            if len(b) > 3:
                raise ValueError(f"{b[0].get('name')}: parçayı yalnızca bir bağlama devralabilir")
            main[s.get("id")] = q = [s, r, []]
            b.append(q)
        else:
            main[s.get("id")] = q = [s, r, []]
            parts.append(q)
    return post.write(cam, parts)


__all__ = ["Job", "arc_points", "compute", "cq", "program", "recognise"]
