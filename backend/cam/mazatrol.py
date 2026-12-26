"""A turning setup as a list of Mazatrol units, to be typed in at the control. The file of the control is written in pbq.py.
The columns follow a printed Mazatrol turning program (MAT, BAR, GRV, MDR units).
X is a diameter, Z counts from the front of the part into it."""
import math

import numpy as np
import shapely

from .geom import fit, polys, union

SEEN = {"BAR OUT", "BAR IN", "GRV OUT", "MDR FCE"}  # units whose columns were taken from a printed program


def outline(g, s, z1, allow=0.0):
    """The surface as a tool sees it that only goes deeper: [(depth, radius)], grooves passed over. s: 1 outside, -1 in the hole."""
    h = shapely.affinity.scale(g, 1, s, origin=(0, 0))
    if allow:
        h = h.buffer(allow, join_style="mitre")
    lo, _, hi, _ = h.bounds
    floor = 0.0 if s > 0 else h.bounds[1] - 1
    L = [h]
    for q in polys(h):
        C = np.array(q.exterior.coords)
        L += [shapely.Polygon([a, b, (b[0], floor), (a[0], floor)]).buffer(0) for a, b in zip(C, C[1:]) if abs(a[0] - b[0]) > 1e-7]
        L += [shapely.box(lo, floor, z, r) for z, r in C if r > floor + 1e-6 and z > lo + 1e-6]
    big = max(polys(union(L).buffer(1e-5, join_style="mitre").buffer(-1e-5, join_style="mitre")), key=lambda q: q.area)
    C = np.array(shapely.geometry.polygon.orient(big).exterior.coords)[:-1]  # the upper side runs from the front to the back
    a = max(range(len(C)), key=lambda i: (round(C[i][0], 4), C[i][1]))
    # the front face belongs to the shape only from where it leaves the front
    P = []
    for k in range(len(C)):
        z, r = C[(a + k) % len(C)]
        if P and z > P[-1][0] + 1e-4 or r <= floor + 1e-4:
            break
        P.append((z1 - z, r * s))
        if z <= lo + 1e-4:
            break
    return P


def shapes(P, s, end=None):
    """Rows of a BAR unit: {shp, scnr, spt, fpt, rad, arc: (start, centre, end) of an arc or a rounded corner}"""
    out, at, corner, bend = [], P[0], None, None
    parts = fit(P, 0.003) if len(P) > 1 else []
    for i, q in enumerate(parts):
        a, b = at, (float(q[1][0]), float(q[1][1]))
        at = b
        if end is not None and a[0] >= end - 1e-3:
            break
        dz, dr = b[0] - a[0], (b[1] - a[1]) * s
        before, after = parts[i - 1] if i else None, parts[i + 1] if i + 1 < len(parts) else None
        level = after is not None and after[0] == "l" and abs(after[1][1] - b[1]) < 1e-4
        upright = before is None or before[0] == "l" and abs(before[1][0] - (P[0] if i < 2 else parts[i - 2][1])[0]) < 1e-4
        if q[0] == "a":
            r = math.dist(q[2], b)
            if level and upright and abs(dz - r) < 5e-3 and abs(dr - r) < 5e-3:
                corner, bend = f"R {num(r)}", (a, q[2], b)
                continue
            bulge = q[2][1] * s < (a[1] + b[1]) / 2 * s  # its middle lies in the material
            out.append({"shp": "⌒" if bulge else "⌣", "spt": a, "fpt": b, "rad": num(r), "arc": (a, q[2], b)})
        elif abs(dz) < 1e-4:
            if i == len(parts) - 1:
                out.append({"shp": "LIN", "spt": None, "fpt": b})
            continue  # the next line begins with it
        elif abs(dr) < 1e-4:
            out.append({"shp": "LIN", "spt": None, "fpt": b, "scnr": corner, "arc": bend})
        elif level and upright and abs(dz - dr) < 2e-3 and dz <= 5:
            corner = f"C {num(dz)}"
            continue
        else:
            out.append({"shp": "TPR", "spt": a, "fpt": b, "rad": num(s * math.degrees(math.atan2(dr, dz)), 3)})
        corner = bend = None
    return out


def num(v, dec=3):
    t = f"{round(float(v), dec) + 0.0:.{dec}f}".rstrip("0")
    return t


def speed(o, t):
    """Cutting speed in m/min; None if it cannot be told"""
    return int(float(o["vc"])) if o.get("vc") else int(math.pi * float(t["d"]) * float(o.get("s") or 0) / 1000) if t.get("d") else None


class Sheet:
    def __init__(self):
        self.rows, self.no, self.odd = [], 0, []

    def table(self, head, rows):
        W = [max(len(str(q[i])) for q in [head, *rows]) + 2 for i in range(len(head))]
        self.rows += ["".join(str(v).ljust(w) for v, w in zip(q, W)).rstrip() for q in [head, *rows]]

    def unit(self, mode, head, vals, seq=(), rows=()):
        self.no += 1
        if mode not in SEEN and mode not in self.odd:
            self.odd.append(mode)
        self.rows.append("")
        self.table(["UNo.", "UNIT", *head], [[self.no, mode, *vals]])
        if rows:
            self.table(["SEQ", *seq], [[i + 1, *r] for i, r in enumerate(rows)])


def write(cam, setup, r, job):
    """→ (text, notes)"""
    from .turn import sized
    tools, S, notes = {t["id"]: t for t in cam["tools"]}, Sheet(), []
    ops = [(o, r["ops"][o["id"]]) for o in setup["ops"] if not o.get("off")]
    if any(o["k"] == "partoff" for o, _ in ops) and len(ops) > 1:
        ops = [q for q in ops if q[0]["k"] != "partoff"]
        notes.append("Parçayı kesme birimi yazılmadı; kumandada kesme (CUT OFF) birimini en sona elle ekleyin")
    if setup.get("kind") != "turn":
        raise ValueError(f"{setup.get('name')}: Mazatrol listesi yalnızca torna bağlaması için. Freze için Mazak (EIA/ISO) seçin")
    if not ops:
        raise ValueError(f"{setup.get('name')}: açık işlem yok")
    g, z1, bx = job.turned()["g"], job.part_top, job.box
    od, hole = 2 * bx[3], float((setup.get("stock") or {}).get("hole") or 0)
    no = lambda o: tools[o["tool"]].get("n") or ""  # noqa: E731
    val = lambda o, k, d="": num(o[k]) if o.get(k) not in (None, "") else d  # noqa: E731
    v = lambda o: "" if (q := speed(o, tools[o["tool"]])) is None else str(q)  # noqa: E731
    fin = lambda k: next((o for o, _ in ops if o["k"] == k), {})  # noqa: E731
    S.rows += [f"MAZATROL PROGRAM LİSTESİ: {cam.get('prog', {}).get('name') or ''} {setup.get('name') or ''}".strip(), "Kumandada elle girilir; dosya olarak yüklenmez. X çaptır, Z parçanın alnından içeri doğru artıdır.", ""]
    rough = fin("trough")
    S.table(["UNo.", "MAT", "OD-MAX", "ID-MIN", "LENGTH", "RPM", "FIN-X", "FIN-Z", "WORK FACE"], [[0, cam.get("mat") or "", num(od), num(hole), num(z1 - job.part_bottom), int((cam.get("mach") or {}).get("tmax") or 3000), num(2 * float(rough.get("allow") or 0)), num(float(rough.get("allow") or 0)), num(job.top - z1)]])
    done = set()
    for i, (o, res) in enumerate(ops):
        if o["id"] in done:
            continue
        k, depth = o["k"], lambda z: num(z1 - float(z))
        if k in ("trough", "tfinish", "bore", "borefin"):
            s, pair = (1, ("trough", "tfinish")) if k in ("trough", "tfinish") else (-1, ("bore", "borefin"))
            mate = next((q for q, _ in ops[i + 1:] if k == pair[0] and q["k"] == pair[1] and q.get("into") == o.get("into")), None)  # roughing and finishing are one unit
            R, F = (o, mate) if k == pair[0] else (None, o)
            if mate:
                done.add(mate["id"])
            P = outline(sized(job, (F or {}).get("sizes"))[0], s, z1, float((F or {}).get("allow") or 0))
            end = z1 - float(o["bot"]) if o.get("bot") not in (None, "") else None
            rows = shapes(P, s, end)
            if not rows:
                raise ValueError(f"{o.get('name')}: Mazatrol listesi için bir şekil bulunamadı")
            star = lambda p, j: "*" if p is None else num(p[0]) if j else num(2 * p[1])  # noqa: E731
            S.unit("BAR OUT" if s > 0 else "BAR IN", ["#", "CPT-X", "CPT-Z", "RV", "FV", "R-FEED", "R-DEP.", "R-TOOL", "F-TOOL"],
                   [0, num(od if s > 0 else 2 * float(o.get("pilot") or 0) / 2), "0.", v(R) if R else "", v(F) if F else "", val(R or {}, "f"), val(R or {}, "ap"), no(R) if R else "", no(F) if F else ""],
                   ["SHP", "S-CNR", "SPT-X", "SPT-Z", "FPT-X", "FPT-Z", "F-CNR/$", "RADIUS/ø", "ROUGH"],
                   [[q["shp"], q.get("scnr") or "", star(q["spt"], 0), star(q["spt"], 1), star(q["fpt"], 0), star(q["fpt"], 1), "", q.get("rad") or "*", ""] for q in rows])
            if F:
                notes.append(f"UNo. {S.no}: finiş ilerlemesi {val(F, 'f')} mm/dev; ROUGH alanına istediğiniz yüzey sınıfını girin")
            if s > 0 and falls(g, z1):
                notes.append(f"UNo. {S.no}: parça arkaya doğru yeniden inceliyor; orası için kumandada BAR BAK veya GRV birimi ekleyin")
        elif k == "tface":
            S.unit("EDG FCE", ["CPT-X", "CPT-Z", "RV", "FV", "R-FEED", "R-DEP.", "R-TOOL", "F-TOOL"], [num(od), num(z1 - job.top), v(o), v(o), val(o, "f"), val(o, "ap"), no(o), ""], ["SPT-X", "SPT-Z", "FPT-X", "FPT-Z", "ROUGH"], [[num(od), num(z1 - job.top), num(hole), "0.", ""]])
        elif k == "groove":
            z0, zz = float(o["z0"]), float(o["z1"])
            h = sized(job, o.get("sizes"))[0]
            mid, lin = (z0 + zz) / 2, lambda z: max((c[1] for q in polys(h) for c in q.intersection(shapely.box(z - 5e-3, 0, z + 5e-3, 1e4)).envelope.exterior.coords), default=0)  # noqa: E731
            if o.get("inside"):
                raise ValueError(f"{o.get('name')}: iç kanal Mazatrol listesine yazılamıyor; işlemi kapatın ve kumandada GRV IN olarak girin")
            S.unit("GRV OUT", ["#", "No.", "PITCH", "WIDTH", "FINISH", "RV", "FV", "FEED", "DEP.", "R-TOOL", "F-TOOL"], ["", 1, "", num(zz - z0), "0.", v(o), v(o), val(o, "f"), val(o, "q"), no(o), no(o)],
                   ["S-CNR", "SPT-X", "SPT-Z", "FPT-X", "FPT-Z", "F-CNR", "ANGLE", "ROUGH"], [["", num(2 * min(lin(z0 - 0.3), lin(zz + 0.3))), depth(zz), num(2 * lin(mid)), depth(zz), "", "", ""]])
            notes.append(f"UNo. {S.no}: kanal biçimini (#) kumandadaki resimden seçin; SPT-Z kanalın alına yakın kenarıdır")
        elif k == "thread":
            d = float(o.get("d") or 2 * bx[3])
            h = float(o.get("h") or 0) or (0.5413 if o.get("inside") else 0.6134) * float(o.get("pitch") or 1.5)
            S.unit("THR IN" if o.get("inside") else "THR OUT", ["LEAD", "ANG", "MULTI", "HGT", "V", "DEP.", "TOOL"], [val(o, "pitch"), 60, int(o.get("starts") or 1), num(h), str(int(math.pi * d * float(o.get("s") or 0) / 1000)), val(o, "ap"), no(o)],
                   ["SPT-X", "SPT-Z", "FPT-X", "FPT-Z"], [[num(d), depth(o["z1"]) if o.get("z1") not in (None, "") else "0.", num(d), depth(o["z0"]) if o.get("z0") not in (None, "") else num(z1 - job.part_bottom)]])
        elif k == "tdrill":
            S.unit("DRL IN", ["DIA.", "DEPTH", "V", "FEED", "DEP.", "TOOL"], [val(tools[o["tool"]], "d"), depth(o.get("bot") if o.get("bot") not in (None, "") else job.part_bottom), v(o), val(o, "f"), val(o, "q"), no(o)])
        elif k == "drill" and (res.get("cycle") or {}).get("pts"):
            c, s = res["cycle"], max(1.0, float(o.get("s") or 1))
            if c["k"] == "tap":
                raise ValueError(f"{o.get('name')}: canlı takımla kılavuz Mazatrol listesine yazılamıyor; işlemi kapatın ve kumandada MTP olarak girin")
            deep = max(p[2] - p[3] for p in c["pts"])
            S.unit("MDR FCE", ["#", "DIA.", "DEPTH", "DEP-1", "DEP-2", "DEP-3", "V", "FEED", "TOOL"], ["", val(tools[o["tool"]], "d"), num(deep), num(min(c["q"], deep)), num(min(c["q"], deep)), num(min(c["q"], deep)), v(o), num(c["f"] / s), no(o)],
                   ["SHP", "SPT-R/x", "SPT-An/y", "SPT-Z", "NUM.", "ANGLE", "TYPE"], [["PNT", num(math.hypot(p[0], p[1])), num(math.degrees(math.atan2(p[1], p[0])) % 360), depth(p[2]), "*", "*", "*"] for p in c["pts"]])
        else:
            raise ValueError(f"{o.get('name')}: bu işlem Mazatrol listesine yazılamıyor; kapatın ve kumandada elle ekleyin")
    S.unit("END", ["COUNTER", "RETURN"], ["", ""])
    if (odd := [q for q in S.odd if q != "END"]):
        notes.append(f"{', '.join(odd)}: bu birimlerin alan adlarını örnek programda göremedik; kumandadaki sırayla karşılaştırın")
    return "\n".join([*S.rows, *(["", "NOTLAR", *(f"- {q}" for q in notes)] if notes else [])]) + "\n", notes


def falls(g, z1):
    """Whether the outside gets smaller again towards the back over more than a groove."""
    from .turn import grooves, upper
    lo, L = g.bounds[0], [(a, b) for a, b, *_ in grooves(g)]
    top = 0.0
    for z in np.linspace(z1 - 0.05, lo + 0.05, 400):
        r = upper(g, z)
        if r < top - 0.02 and not any(a - 0.5 <= z <= b + 0.5 for a, b in L):
            return True
        top = max(top, r)
    return False
