"""Which tool reaches a floor or a hole: worked out from the room the part leaves around it, at every height above.
A tool is given as {d, l: cutting length, dn, ln: neck, ds: shank, out: length out of the holder, hd, hl: holder, ld: length to diameter}."""
import math
import os
from concurrent.futures import ThreadPoolExecutor

import numpy as np
import shapely

from kernel import find_face

from .drop import Dropper
from .geom import grow, polys, union
from .holes import INLINE, find, refs
from .windows import seen

SIZES = [16, 14, 12, 11, 10, 9, 8, 7, 6, 5.5, 5, 4.5, 4, 3.5, *(round(v / 10, 1) for v in range(30, 2, -1))]
USUAL = [16, 12, 10, 8, 6, 5, 4, 3, 2.5, 2, 1.5, 1, 0.8, 0.6, 0.5]  # a little smaller but on every shelf
SHANKS = [3, 4, 6, 8, 10, 12, 16, 20]
LONG, SPECIAL, DRILL = 5.0, 16.0, 30.0  # length to diameter: more than usual; the most that is still made; the same for drills
ROOM = 50.0  # nothing of a tool or its holder is thicker than this
HOLD = [(28.0, 40.0), (0.0, 60.0)]  # holders: collet chuck, then a slim one of the shank and 8 mm more


def free_at(job, where, z, most=16):
    """How far the part stays away from a place, by height: [(height above z, distance)], the distance only grows."""
    E = [z, *sorted(v for v in job.mesh.ends() if z + 1e-3 < v < job.part_top - 1e-3)]
    if len(E) > most:
        E = [E[i] for i in sorted({round(q) for q in np.linspace(0, len(E) - 1, most)})]
    x0, y0, x1, y1 = where.bounds
    G = shapely.clip_by_rect([job.mesh.shadow(v + 2e-3) for v in E], x0 - ROOM, y0 - ROOM, x1 + ROOM, y1 + ROOM)
    D = np.where(shapely.is_empty(G), 1e3, shapely.distance(where, G))
    out, far = [], 0.0
    for i, v in enumerate(E):
        far = max(far, float(D[i]))
        out.append((0.0 if not i else float(v - z), far))
    return out + [(float(max(0.0, job.part_top - z)), 1e3)]


def from_where(F, r):
    """The least height above which a body of radius r has room all the way up"""
    h = 0.0
    for i, (_, far) in enumerate(F):
        if far < r:
            h = F[i + 1][0]
    return h


def holder(F, ds, least):
    """→ (out, hd, hl) of the holder that lets the tool stand out least; the usual one where it costs little"""
    L = []
    for d, n in HOLD:
        d = d or ds + 8.0
        out = max(least, from_where(F, d / 2 + 1) + 1)
        L.append((out, d, max(n, math.ceil(F[-1][0] - out + 5) if from_where(F, 35) > out + n else n)))
    a, b = L
    return b if b[0] < 0.8 * a[0] and a[0] > LONG * ds else a


def end_mill(F, d, deep):
    """An end mill that cuts as deep as wanted with room F around it"""
    best = None
    for ds in [q for q in SHANKS if q >= d - 1e-9][:3]:
        l, h = max(3.0, min(2.5 * d, deep + 1) if d > 3 else 2.5 * d), from_where(F, ds / 2 + 0.05)
        ln = 0.0 if h <= l + 1e-6 and ds >= d else math.ceil(2 * (h + 0.5)) / 2
        out, hd, hl = holder(F, ds, math.ceil(max(l, ln) + 3))
        t = {"d": d, "l": round(float(l), 1), **({"dn": round(d - max(0.05 * d, 0.05), 2), "ln": ln} if ln else {}), "ds": ds, "out": math.ceil(out), "hd": hd, "hl": hl}
        t["ld"] = round(max(ln / d, t["out"] / ds), 1)
        if best is None or best["ld"] > LONG and t["ld"] < 0.8 * best["ld"]:
            best = t
    return best


def drill(F, d, deep):
    """A drill: the flutes take the hole, the shank has to fit above it"""
    best = None
    for ds in [d, *[q for q in SHANKS if q > d + 1e-9][:3]]:
        l = math.ceil(deep + 0.3 * d + max(2.0, d) + (from_where(F, ds / 2 + 0.2) if ds > d else 0))
        out, hd, hl = holder([(h + deep + 0.3 * d + 1, far) for h, far in F], ds, l + 3)  # the tip goes through
        t = {"d": round(d, 3), "l": l, **({"ds": ds} if ds > d else {}), "out": math.ceil(out), "hd": hd, "hl": hl, "ld": round(max(l / d, math.ceil(out) / ds), 1)}
        if best is None or best["ld"] > 2 * LONG and t["ld"] < 0.8 * best["ld"]:
            best = t
    return best


_tall = []


def overhead(job):
    """How high the raw stock stands over a point"""
    if job.over is None:
        n = np.cross(job.skin[:, 1] - job.skin[:, 0], job.skin[:, 2] - job.skin[:, 0])
        k = np.linalg.norm(n, axis=1)
        n = n[k > 1e-9] / k[k > 1e-9, None]
        job.over = Dropper(job.skin[k > 1e-9], n * np.where(n[:, 2:] < 0, -1, 1), 1e-4, 0, job.bottom)
        _tall.append(job)
        if len(_tall) > 6:  # some forty megabytes each, and a part may have forty directions
            _tall.pop(0).over = None
    return job.over


def standing(job, floor, z):
    """The part of a floor above which there is still raw material"""
    if job.skin is None:
        return floor if job.top_now > z + 0.02 else shapely.Polygon()
    x0, y0, x1, y1 = floor.bounds
    c = max(0.1, math.sqrt(max(1e-6, (x1 - x0) * (y1 - y0)) / 1600))
    X, Y = np.meshgrid(np.arange(x0 + c / 2, x1 + c / 2, c), np.arange(y0 + c / 2, y1 + c / 2, c), indexing="ij")
    P = np.c_[X.ravel(), Y.ravel()]
    with job.mesh.one:  # it works on all cores by itself and can not be asked twice at a time
        H = overhead(job)(P)
    up = H > z + 0.05
    if up.all():
        return floor
    g = union([shapely.box(x - c / 2, y - c / 2, x + c / 2, y + c / 2) for x, y in P[up]])
    # cells that stand alone in a row are only how the grid falls: as hundreds of splinters they would take minutes to work with
    g = g.buffer(0.8 * c, join_style="mitre").buffer(-0.8 * c, join_style="mitre").simplify(0.3 * c)
    return union(polys(g.intersection(floor)))


def floor_tools(job, row):
    """→ {clear: tool, wall: tool} for a pocket or a step; {done: 1} where nothing is left to cut; {why, ...} where no tool gets to.
    why: dar (too narrow for any cutter) or derin (one that fits would be too long and slender: ld)"""
    M, z = job.mesh, row["z"]
    ks = [M.number(find_face(job.bodies, r)[1]) for r in row["refs"]]
    floor = union([w["g"] for w in seen(job) if set(w["ks"]) & set(ks)]) if row["k"] == "window" else union([M.region([k]) for k in ks])
    need = standing(job, floor.difference(M.shadow(z + 2e-3)), z)
    if need.area < 0.02:
        return {"done": 1}
    deep, S, known = float(job.height(grow(need, 0.5))) - z, grow(job.stock, 1.0), {}
    near = shapely.box(*(np.array(need.bounds) + np.array([-1, -1, 1, 1]) * (2 * SIZES[0] + 2)))  # no tool for this floor comes further out
    body, S = M.shadow(z + 2e-3).intersection(near), S.intersection(near)

    def at(d, left):
        """Where the middle of a cutter may stand, and how much of the floor it gets to; left: what roughing leaves on the walls.
        One exactly as wide as the slot has no way along it: both walls at once are not finished in one pass, and the path would end at its mouth"""
        if (d, left) not in known:
            A = grow(S, d / 2).difference(grow(body, d / 2 + left + 2e-3)).intersection(grow(need, d / 2 * 0.98))
            if left:  # it has to wind its way down
                A = union([q for q in polys(A) if q.length > 3 * d or q.distance(job.stock.boundary) < d])
            known[d, left] = A, 0.0 if A.is_empty else grow(A, d / 2).intersection(need).area / need.area
        return known[d, left]
    most = at(SIZES[-1], 0)[1]
    if most < 0.02:
        return {"why": "dar", "room": row["room"], "h": round(deep, 1)}
    slender = None

    def pick(share, limit, left=0.0):
        """The largest that gets to this share of what the smallest gets to, and that can be made"""
        nonlocal slender
        L = [d for d in SIZES if d <= limit + 1e-6]
        i, j = 0, len(L)
        while i < j:  # the smaller, the more it reaches
            k = (i + j) // 2
            i, j = (i, k) if at(L[k], left)[1] >= share * most else (k + 1, j)
        L = L[i:]
        for d in [*[q for q in USUAL if L and 0.75 * L[0] <= q <= L[0]][:1], *L]:
            A = at(d, left)[0]
            if A.is_empty:
                continue
            t = end_mill(free_at(job, A, z), d, deep)
            if t["ld"] <= SPECIAL:
                return t
            slender = t if slender is None or t["ld"] < slender["ld"] else slender
            if t["ld"] > 3 * SPECIAL:
                break
        return None
    c = row.get("corner")
    wide = min(SIZES[0], max(12, deep / LONG))  # a high wall is finished with a thicker cutter, where the corners let it
    wall = pick(0.985, max(SIZES[-1], min(wide, 2 * c if c else wide)))
    if wall is None:
        wall = pick(0.3, 12)
    clear, left = next(((t, v) for v in (0.3, 0.1) if (t := pick(0.6, 16, v))), (wall, 0.0))  # left: what stays on the walls
    if clear and left < 0.3:
        clear = {**clear, "left": left}
    wall = wall or clear
    if wall is None:
        return {"why": "derin", "room": row["room"], "h": round(deep, 1), "d": slender["d"], "ld": slender["ld"]} if slender else {"why": "dar", "room": row["room"], "h": round(deep, 1)}
    before = stages(job, z, deep, need, clear, left, S) if clear else []
    return {"clear": clear, "wall": wall, **({"before": before} if before else {}), "share": round(min(1.0, at(wall["d"], 0)[1]), 3)}


def rate(t):
    """Stock a cutter takes in a minute, next to one of 1 mm: with the square of its diameter, less when it is thin (the spindle has no
    more turns) or slender (toolfit.js, softer())"""
    d, q = t["d"], max(1.0, t["ld"] / LONG)
    return d * d * min(1.0, d / 5.5) * max(0.15, q ** -1.5) * max(0.4, q ** -0.5)


def stages(job, z, deep, need, last, left, S, parts=4):
    """Stiffer cutters that go before the one that gets to the floor, where that is much quicker: what stands high up or has room
    around it is no work for a slender tool. → [{tool, bot: how far down it goes, None: to the floor}], at most two, the largest first"""
    area, steel = need.area, 0.24 * 1000  # mm³ a minute for 1 mm of diameter: steel, near enough to tell hours from minutes
    if deep < 1 or area * deep / (steel * rate(last)) < 2:
        return []
    L, near = [], shapely.box(*(np.array(need.bounds) + np.array([-1, -1, 1, 1]) * (2 * SIZES[0] + 2)))
    for i in range(parts if deep > 2 * last["d"] else 1):
        zi = z + deep * i / parts
        body = job.mesh.shadow(zi + 2e-3).intersection(near)
        for d in [q for q in USUAL if q >= last["d"] - 1e-6 and q >= 3]:
            A = grow(S, d / 2).difference(grow(body, d / 2 + left + 2e-3)).intersection(grow(need, d / 2 * 0.98))
            A = union([q for q in polys(A) if q.length > 3 * d or q.distance(job.stock.boundary) < d])
            if A.is_empty:
                continue
            share = grow(A, d / 2).intersection(need).area / area
            t = end_mill(free_at(job, A, zi), d, deep - (zi - z))
            if share > 0.1 and t["ld"] <= max(8, 0.75 * last["ld"]) and rate(t) > 1.3 * rate(last):
                L.append((t, i, share))

    def takes(plan):
        """Minutes, layer by layer: each tool takes what is left of its share"""
        n, out = parts if deep > 2 * last["d"] else 1, 0.0
        for k in range(n):
            gone = 0.0
            for t, i, share in plan:
                if i <= k and share > gone:
                    out += (share - gone) / rate(t)
                    gone = share
            out += (1 - gone) / rate(last) if gone < 1 else 0
        return out / n * area * deep / steel + 1.0 * len(plan)  # a minute for the change and the way in
    best, now = [], takes([])
    for plan in [[a] for a in L] + [[a, b] for a in L for b in L if a[0]["d"] > b[0]["d"] or a[0]["d"] == b[0]["d"] and a[1] > b[1]]:
        v = takes(plan)
        if v < max(0.75 * takes(best), takes(best) - 5) if len(plan) > len(best) else v < takes(best) - 1e-9:
            best = plan
    return [{**t, "left": left, "bot": None if not i else round(z + deep * i / parts, 2)} for t, i, _ in best] if takes(best) < 0.75 * now else []


def near_wall(job, row):
    """Of a small hole through two walls in line only the near one, with the faces of the two; None when it is one hole"""
    h = next((h for h in find(job) if abs(h["x"] - row["x"]) < 1e-6 and abs(h["y"] - row["y"]) < 1e-6), None)
    if not h or h["top"] - h["bot"] <= INLINE * h["d"]:
        return None
    S = sorted(h["steps"], key=lambda s: -s["top"])
    i = next((i for i in range(1, len(S)) if S[i]["top"] < S[i - 1]["bot"] - 0.5), 0)
    if not i or abs(S[i - 1]["d"] - h["d"]) > 1e-2:
        return None
    R = refs(job)
    return {"bot": S[i - 1]["bot"], "near": [R[k] for s in S[:i] for k in s["faces"] if R[k]], "far": [R[k] for s in S[i:] for k in s["faces"] if R[k]]}


def hole_tools(job, row):
    W = near_wall(job, row)
    if W:
        t = hole_tools_to(job, row, W["bot"])
        if t.get("why"):
            return t
        long = hole_tools_to(job, row, row["bot"])  # both in one go, where no other side gets to the far one
        return {**t, **({} if long.get("why") else {"whole": long}), "near": W["near"], "far": W["far"], "depth": round(row["top"] - W["bot"] + 0.3 * row["d"] + min(1.0, row["d"]), 3)}
    return hole_tools_to(job, row, row["bot"])


def hole_tools_to(job, row, bot):
    F = free_at(job, shapely.Point(row["x"], row["y"]), row["top"])
    d, deep = row["d"], row["top"] - bot
    if F[0][1] < d / 2 - 0.02:  # something stands over the hole
        return {"why": "dar", "room": round(2 * F[0][1], 2), "h": round(deep, 1)}
    t = drill(F, d, deep)
    if t["ld"] > DRILL:
        return {"why": "derin", "room": d, "h": round(deep, 1), "d": d, "ld": t["ld"]}
    room = 2 * (min(far for _, far in F) - 0.2)
    spot = next((q for q in (10, 8, 6, 4, 3) if q <= room), None)
    s = spot and drill(F, spot, 0.5 * spot)
    return {"drill": t, **({"spot": {"d": spot, "l": 2 * spot, "out": max(s["out"], 2 * spot + 3), "hd": s["hd"], "hl": s["hl"], "ld": s["ld"]}} if s else {})}


def fit(job, rows):
    """The rows of what can be machined, each with the tools that reach it. The places do not depend on each other, and nearly all of
    the work is done where Python lets other threads go on."""
    L = [r for r in rows if r.get("refs") and (r["k"] in ("pocket", "step", "window") or r["k"] == "hole" and (job.kind != "turn" or r.get("off")))]
    if not L:
        return rows
    seen(job), find(job), refs(job), job.mesh.ends()  # kept in the job: made once, before the threads
    if job.skin is not None:
        overhead(job)
    with ThreadPoolExecutor(min(len(L), max(1, min(12, (os.cpu_count() or 2) - 1)))) as pool:
        list(pool.map(lambda r: fitted(job, r), L))
    return rows


def fitted(job, r):
    if r["k"] == "hole":
        r["fit"] = hole_tools(job, r)
        return
    r["fit"] = floor_tools(job, r)
    if r["k"] == "window" and r.get("back") and (r["fit"].get("why") or max(q["ld"] for q in (r["fit"].get("clear"), r["fit"].get("wall")) if q) > LONG) and r["h"] > 20:
        z = round(r["z"] + r["h"] / 2 - 0.5, 3)  # half of it from each side, with shorter tools
        half = floor_tools(job, {**r, "z": z})
        if not half.get("why") and not half.get("done"):
            r["half"] = {"bot": z, "fit": half}


__all__ = ["DRILL", "LONG", "SPECIAL", "end_mill", "fit"]
