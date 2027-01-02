"""Finds what there is to machine: holes, floors of pockets and steps, the outline, freeform surfaces."""
import math

import numpy as np
import shapely
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Plane

import threads
from kernel import mesh as picture

from . import windows
from .geom import Point, grow, polys, union

INLINE = 10  # longer than this many diameters, holes in line are drilled each from its own side


def rounds(job):
    """Round faces along the tool axis: [{k, x, y, z0, z1, r0, r1, hollow, whole}] (r0 at the lower end)"""
    if job.rounds is not None:
        return job.rounds
    M, T, out = job.mesh, job.mesh.T, []
    for k, (_, f, _names) in enumerate(M.faces):
        s = BRepAdaptor_Surface(f)
        t = s.GetType()
        if t not in (GeomAbs_Cylinder, GeomAbs_Cone):
            continue
        ax = (s.Cylinder() if t == GeomAbs_Cylinder else s.Cone()).Axis()
        d = T[:, :3] @ np.array([ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z()])
        if abs(d[2]) < 1 - 1e-7:
            continue
        o = T[:, :3] @ np.array([ax.Location().X(), ax.Location().Y(), ax.Location().Z()]) + T[:, 3]
        m = M.own == k
        V = M.tris[m]
        if not len(V):
            continue
        c = V.mean(1) - o
        hollow = bool(((c[:, 0] * M.n[m][:, 0] + c[:, 1] * M.n[m][:, 1]).sum()) < 0)
        P = V.reshape(-1, 3)
        r = np.hypot(P[:, 0] - o[0], P[:, 1] - o[1])
        lo, hi = P[:, 2].min(), P[:, 2].max()
        area = (np.linalg.norm(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]), axis=1) / 2).sum()
        r0, r1 = float(r[P[:, 2] < lo + 1e-4].max()), float(r[P[:, 2] > hi - 1e-4].max())
        if t == GeomAbs_Cylinder:  # where a wall is round on its outside the points of the edge lie a hair off
            r0 = r1 = s.Cylinder().Radius()
        full = math.pi * (r0 + r1) * math.hypot(hi - lo, r1 - r0)
        out.append({"k": k, "x": float(o[0]), "y": float(o[1]), "z0": float(lo), "z1": float(hi), "r0": r0, "r1": r1, "hollow": hollow, "part": float(area / full) if full else 0})
    job.rounds = out
    return out


def find(job):
    """Holes along the tool axis that can be reached from above."""
    if job.found is not None:
        return job.found
    groups = []
    for q in rounds(job):
        if not q["hollow"]:
            continue
        for g in groups:
            if math.hypot(g[0]["x"] - q["x"], g[0]["y"] - q["y"]) < 1e-3:
                g.append(q)
                break
        else:
            groups.append([q])
    out, M = [], job.mesh
    for g in groups:
        # half cylinders that belong together become one step
        steps = {}
        for q in g:
            key = (q["z0"], q["z1"], q["r0"], q["r1"])
            key = next((k for k in steps if max(abs(u - v) for u, v in zip(k, key)) < 5e-3), key)
            s = steps.setdefault(key, {**q, "ks": [], "part": 0.0})
            s["ks"].append(q["k"])
            s["part"] += q["part"]
        L = sorted((s for s in steps.values() if s["part"] > 0.6), key=lambda s: -s["z1"])
        cyl = [s for s in L if abs(s["r0"] - s["r1"]) < 1e-4]
        # taps and long holes come in several pieces of the same size
        runs = []
        for s in cyl:
            if runs and abs(runs[-1]["r0"] - s["r0"]) < 1e-3 and s["z1"] > runs[-1]["z0"] - max(2.0, 4 * s["r0"]) and not any(s["z1"] - 1e-4 <= c["z0"] and c["z1"] <= runs[-1]["z0"] + 1e-4 for c in L if c not in cyl):
                runs[-1] = {**runs[-1], "z0": s["z0"], "ks": runs[-1]["ks"] + s["ks"]}
            else:
                runs.append(dict(s))
        if not runs:
            continue
        x, y = runs[0]["x"], runs[0]["y"]
        low = runs[-1]
        through = not M.shadow(M.lo[2] - 1).covers(Point(x, y))
        above = M.shadow(low["z1"] + 0.01)
        if above.intersects(Point(x, y).buffer(max(0.05, low["r0"] * 0.9))) and not above.is_empty:
            continue  # covered: from another side
        tip = max((s["z1"] - s["z0"] for s in L if s["r0"] < 1e-3 and s["z1"] < low["z0"] + 1e-3), default=0.0)
        faces = [k for s in runs for k in s["ks"]] + [k for s in L if s not in cyl for k in s["ks"]]
        h = {"x": x, "y": y, "d": round(2 * low["r0"], 4), "top": max(s["z1"] for s in L), "bot": low["z0"], "through": through, "tip": tip, "faces": faces, "steps": [{"d": round(2 * s["r0"], 4), "top": s["z1"], "bot": s["z0"], "faces": s["ks"]} for s in runs]}
        sink = [s for s in L if s not in cyl and s["r1"] > s["r0"] + 1e-3 and s["r0"] > 1e-3]
        if sink:
            s = sink[0]
            h["sink"] = {"d": round(2 * s["r1"], 4), "ang": round(math.degrees(2 * math.atan2(s["r1"] - s["r0"], s["z1"] - s["z0"])), 2), "top": s["z1"]}
        floors = [k for k, z in M.flats() for s in runs if abs(z - s["z0"]) < 1e-3 and centred(M, k, x, y, s["r0"])]
        h["floors"] = floors
        out.append(h)
    job.found = out
    return out


def centred(M, k, x, y, r):
    lo, hi = M.span(k)
    return abs((lo[0] + hi[0]) / 2 - x) < 1e-2 and abs((lo[1] + hi[1]) / 2 - y) < 1e-2 and hi[0] - lo[0] <= 2 * r + 0.02


def refs(job):
    """The lasting name of every face of the mesh, as the screen uses it."""
    if job.names is None:
        rows = []
        for b in job.bodies.values():
            rows += [{q: f[q] for q in ("f", "i", "n", "p")} for f in picture(b)["faces"]]
        job.names = rows if len(rows) == len(job.mesh.faces) else [None] * len(job.mesh.faces)
    return job.names


def screwed(job):
    """The threads along the tool axis, seen from this clamping: [{n, d, pitch, a, t, h, left, inner, r, x, y, z1, z0, blind, deep}], z1 the end near the tool"""
    if job.screwed is None:
        T, out, R = job.mesh.T, [], refs(job)
        for q in threads.listed(job.st):
            d = T[:, :3] @ np.array(q["dir"])
            if abs(d[2]) < 1 - 1e-6 or q["body"] not in job.bodies:
                continue
            o = T[:, :3] @ np.array(q["o"]) + T[:, 3]
            z = sorted((float(o[2]), float(o[2] + d[2] * q["len"])))
            out.append({"n": q["n"], "d": q["major"], "pitch": q["P"], "a": q["a"], "t": q["t"], "g": q["g"], "h": round(q["h"], 4), "left": q["left"], "inner": q["inner"], "r": q["r"], "x": float(o[0]), "y": float(o[1]), "z1": round(z[1], 4), "z0": round(z[0], 4), "part": q["len"] < q["deep"] - 1e-3, "blind": q["blind"], "refs": [r for r in R if r and r["f"] == q["face"]]})
        job.screwed = out
    return job.screwed


def features(job):
    """What can be machined from this side, as rows for the screen."""
    M, R, out = job.mesh, refs(job), []
    zt, stock = job.part_top, job.stock
    H = find(job)
    if job.top > zt + 1e-3:
        out.append({"k": "top", "z": zt, "h": job.top - zt, "refs": [R[k] for k, z in M.flats() if abs(z - zt) < 1e-3 and R[k]]})
    taken = {k for h in H for k in h["floors"]}
    for h in H:
        own = [R[k] for k in h["faces"] if R[k]]
        th = next((q for q in screwed(job) if q["inner"] and math.hypot(q["x"] - h["x"], q["y"] - h["y"]) < 1e-2 and any(abs(2 * q["r"] - s["d"]) < 0.02 for s in h["steps"])), None)
        main = max(h["steps"], key=lambda s: s["d"])
        out.append({"k": "hole", "d": h["d"], "depth": h["top"] - h["bot"], "top": h["top"], "bot": h["bot"], "through": h["through"], "x": h["x"], "y": h["y"], "refs": own, **({"th": th} if th else {}),
                    "sink": h.get("sink"), "bore": {"d": main["d"], "depth": main["top"] - main["bot"], "bot": main["bot"], "refs": [R[k] for k in h["faces"] if abs(M.span(k)[0][2] - main["bot"]) < 1e-3 and R[k]], "floors": [R[k] for k in h["floors"] if abs(M.span(k)[0][2] - main["bot"]) < 1e-3 and R[k]]} if main["d"] > h["d"] + 1e-2 else None})
    by = {}
    if job.base is not None and job.base.kind == "turn":
        taken |= rings(job.base)
    for k, z in M.flats():
        if k not in taken and z < zt - 1e-3 and z > M.lo[2] + 1e-3:
            by.setdefault(round(z, 3), []).append(k)
    for z, ks in sorted(by.items(), reverse=True):
        above = M.shadow(z + 2e-3)
        for g in polys(grow(union([M.region([k]) for k in ks]), 1e-3)):
            own = [k for k in ks if M.region([k]).intersects(g)]
            room = g.difference(above)
            if room.area < 1e-2 or width(room) < 0.05:
                continue
            free = stock.difference(above)
            place = next((q for q in polys(free) if q.intersects(g.representative_point())), None)
            opened = place is None or place.touches(stock.boundary) or place.boundary.intersection(stock.boundary.buffer(1e-3)).length > 0.01
            out.append({"k": "step" if opened else "pocket", "z": z, "h": zt - z, "room": width(room), "corner": corner(job, z, g), **({"bare": True} if above.is_empty or above.distance(g) > 0.02 else {}), "refs": [R[k] for k in own if R[k]]})  # bare: no wall stands on it
    for w in windows.seen(job):
        g = w["g"]
        out.append({"k": "window", "z": w["z0"], "h": w["z1"] - w["z0"], "room": width(g), "corner": corner(job, w["z0"] - 1e-2, g), "thru": round(min(0.5, w["gap"] / 2), 3), **({"far": True} if w["far"] else {}), **({"back": True} if w["back"] else {}), "refs": [R[k] for k in w["ks"] if R[k]]})
    if not stock.is_empty and grow(stock, -1e-2).difference(M.shadow(M.lo[2] - 1)).area > 1e-2:
        out.append({"k": "outline", "z": float(M.lo[2]), "h": zt - float(M.lo[2])})
    free = freeform(job)
    if free:
        out.append({"k": "surface", "refs": [R[k] for k in free if R[k]], "small": small(job, free)})
    return out


def sides(job):
    """Other directions from which flat faces and holes of the part look, seen from this clamping:
    [{ref, refs: of every face that looks there, n: direction, area, holes, flats}], the largest first. For machines that can turn the part or the tool."""
    if job.looks is not None:
        return job.looks
    M, R, out = job.mesh, refs(job), []
    round_ = job.kind == "turn"
    spans = job.hollow()

    def put(n, k, area, what, ref=None):
        n, ref = np.array(n, float) + 0.0, ref or R[k]
        if n[2] > 1 - 1e-6 and not round_ or n[2] < -1 + 1e-6 or not ref:
            return
        for q in out:
            if np.dot(q["n"], n) > 1 - 1e-6:
                break
        else:
            q = {"n": n.tolist(), "ref": None, "refs": [], "best": 0.0, "area": 0.0, "holes": 0, "flats": 0}
            out.append(q)
        q["area"] += area
        q[what] += 1
        q["refs"].append(ref)
        if what == "flats" and area > q["best"] or q["ref"] is None:
            q["ref"], q["best"] = ref, area
    for k in np.unique(M.own):
        m, s = M.own == k, BRepAdaptor_Surface(M.faces[int(k)][1])
        V = M.tris[m]
        area = float((np.linalg.norm(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]), axis=1) / 2).sum())
        if s.GetType() == GeomAbs_Plane:
            n = M.n[m].mean(0)
            if round_ and abs(n[2]) > 1 - 1e-6 and (n[2] < 0 or V[0, 0, 2] > job.part_top - 1e-3 or int(k) in rings(job)):
                continue
            c = V.mean(1)[np.argmax(np.linalg.norm(np.cross(V[:, 1] - V[:, 0], V[:, 2] - V[:, 0]), axis=1))]
            if struck(M.tris, c + n * 1e-4, n):
                continue  # the wall of a pocket: made from above
            put(n / np.linalg.norm(n), k, area, "flats")
        elif s.GetType() == GeomAbs_Cylinder:
            a = s.Cylinder().Axis()
            d = M.T[:, :3] @ np.array([a.Direction().X(), a.Direction().Y(), a.Direction().Z()])
            o = M.T[:, :3] @ np.array([a.Location().X(), a.Location().Y(), a.Location().Z()]) + M.T[:, 3]
            c = V.mean(1) - o
            c = c - np.outer(c @ d, d)
            if (c * M.n[m]).sum() > 0 or (round_ and abs(d[2]) > 1 - 1e-6 and math.hypot(o[0], o[1]) < 1e-3):
                continue
            # a hole: from the side on which it is open
            P = V.reshape(-1, 3) @ d
            mid, tris = o - d * (o @ d), M.tris
            for q in (1.0, -1.0) if not far_wall(spans, int(k)) else (-1.0, 1.0):
                if not struck(tris, mid + d * ((P.max() + P.min()) / 2), d * q):
                    put(d * q, k, 0.0, "holes")
                    break
    W = windows.ways(job)
    for d, k, mid, L in W:  # each from the side on which it is nearer, where the tool gets there
        if any(not w["far"] or d[2] > 1 - 1e-6 for w in L):
            put(d, k, 0.0, "holes", None if k is not None else windows.edge_ref(job, mid))
            q = next((q for q in out if np.dot(q["n"], d) > 1 - 1e-6), None)
            if q:  # the faces it is for, so that a further clamping sees what is left of them
                q["refs"] += [R[i] for w in L if not w["far"] or d[2] > 1 - 1e-6 for i in w["ks"] if R[i] and R[i] not in q["refs"]]
    out = [{q: ([round(float(v), 9) for v in x] if q == "n" else x) for q, x in e.items() if q != "best"} for e in out if e["flats"] or e["holes"]]
    for e in out:  # whether the direction that the face itself gives has to be turned round
        try:
            n = job.st.frame(e["ref"]).n if "f" in e["ref"] else job.st.axis(e["ref"])[1]
        except ValueError:
            n = job.st.axis(e["ref"])[1]
        e["flip"] = int(np.dot(M.T[:, :3] @ np.array(n.toTuple()), e["n"]) < 0)
    job.looks = sorted(out, key=lambda e: (-e["holes"], -e["area"]))
    return job.looks


def drilled(job):
    """The hollow cylinders of the part: face → (point nearest to the origin, direction, radius, from, to) along their axes"""
    M, out = job.mesh, {}
    for k in np.unique(M.own):
        s = BRepAdaptor_Surface(M.faces[int(k)][1])
        if s.GetType() == GeomAbs_Cylinder:
            m, a = M.own == k, s.Cylinder().Axis()
            d = M.T[:, :3] @ np.array([a.Direction().X(), a.Direction().Y(), a.Direction().Z()])
            o = M.T[:, :3] @ np.array([a.Location().X(), a.Location().Y(), a.Location().Z()]) + M.T[:, 3]
            c = M.tris[m].mean(1) - o
            if ((c - np.outer(c @ d, d)) * M.n[m]).sum() < 0:
                t = M.tris[m].reshape(-1, 3) @ d
                out[int(k)] = (o - d * (o @ d), d, s.Cylinder().Radius(), float(t.min()), float(t.max()))
    return out


def far_wall(spans, k):
    """Whether this is the far one of two walls that one small hole goes through: that one is drilled from its own side"""
    o, d, r, a, b = spans[k]
    for p, e, q, u, v in spans.values():
        if abs(q - r) < 1e-3 and np.linalg.norm(p - o) < 1e-2 and abs(abs(d @ e) - 1) < 1e-9:
            u = u if d @ e > 0 else -v
            if u > b + 0.5 and u - a > INLINE * 2 * r:
                return True
    return False


def rings(job):
    """Flat faces square to the axis that run all around it: made by turning."""
    if job.around is not None:
        return job.around
    M, out = job.mesh, set()
    for k in np.unique(M.own):
        m = M.own == k
        if abs(M.n[m][0, 2]) < 1 - 1e-6 or np.ptp(M.tris[m][:, :, 2]) > 1e-4:
            continue
        V = M.tris[m]
        g, o = shapely.union_all(shapely.polygons(np.round(V[:, :, :2], 6))).buffer(1e-4), Point(0, 0)
        g = union([shapely.Polygon(q.exterior, [r for r in q.interiors if shapely.Polygon(r).contains(o)]) for q in polys(g)])  # holes drilled into it beside the axis change nothing
        area = g.area
        r1 = np.hypot(V[:, :, 0], V[:, :, 1]).max()
        ring = math.pi * (r1 ** 2 - (0.0 if area > math.pi * r1 ** 2 * 0.98 else inner(V)) ** 2)
        if abs(area - ring) < 0.02 * ring:
            out.add(int(k))
    job.around = out
    return out


def inner(V):
    """How near a flat face comes to the axis, also between its corners."""
    a, b = V.reshape(-1, 3)[:, :2], np.roll(V, -1, 1).reshape(-1, 3)[:, :2]
    d = b - a
    t = np.clip(-(a * d).sum(1) / np.maximum((d * d).sum(1), 1e-18), 0, 1)
    return float(np.hypot(*(a + d * t[:, None]).T).min())


def struck(T, o, d):
    """Whether a line from o in direction d meets a triangle."""
    e1, e2 = T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]
    p = np.cross(d, e2)
    det = (e1 * p).sum(1)
    ok = np.abs(det) > 1e-12
    t = o - T[ok][:, 0]
    u = (t * p[ok]).sum(1) / det[ok]
    q = np.cross(t, e1[ok])
    v, w = q @ d / det[ok], (e2[ok] * q).sum(1) / det[ok]
    return bool(((u >= 0) & (v >= 0) & (u + v <= 1) & (w > 1e-6)).any())


def width(g):
    """The diameter of the largest circle that fits in."""
    lo, hi = 0.0, math.sqrt(max(g.area, 1e-9) / math.pi) + 1e-3
    for _ in range(18):
        m = (lo + hi) / 2
        lo, hi = (lo, m) if g.buffer(-m).is_empty else (m, hi)
    return round(2 * lo, 3)


def corner(job, z, g):
    """The smallest inner corner radius of the walls around a floor; 0: a sharp one."""
    near, r = grow(g, 0.05), None
    for q in rounds(job):
        if q["hollow"] and q["part"] < 0.6 and abs(q["r0"] - q["r1"]) < 1e-4 and q["z1"] > z + 1e-3 and q["z0"] < z + q["r0"] and near.intersects(job.mesh.region_line(q["k"])):
            r = q["r0"] if r is None else min(r, q["r0"])
    return r and round(r, 3)


def freeform(job):
    """Faces seen from above that are neither flat across the axis nor walls, holes, or bevels of holes."""
    M, own = job.mesh, {k for h in find(job) for k in h["faces"]}
    out = []
    for k in np.unique(M.own):
        nz = M.n[M.own == k][:, 2]
        if nz.max() > 1e-3 and nz.min() < 1 - 1e-6 and int(k) not in own:
            f = M.faces[int(k)][1]
            if BRepAdaptor_Surface(f).GetType() == GeomAbs_Plane or nz.max() > 1e-3:
                out.append(int(k))
    return out


def small(job, ks):
    """The smallest hollow radius among freeform faces, for choosing a ball tool; None when none is known."""
    r = None
    for k in ks:
        s = BRepAdaptor_Surface(job.mesh.faces[k][1])
        t = s.GetType().name
        v = s.Cylinder().Radius() if "Cylinder" in t else s.Sphere().Radius() if "Sphere" in t else s.Torus().MinorRadius() if "Torus" in t else None
        if v:
            r = v if r is None else min(r, v)
    return r and round(float(r), 3)
