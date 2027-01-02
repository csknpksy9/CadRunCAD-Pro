"""A turning setup as a list of Mazatrol units, to be typed in at the control. The file of the control is written in pbq.py.
Units, fields and their order are those of the Turkish screen of a Mazatrol Smooth Ez.
X is a diameter, Z counts from the front of the part into it."""
import math

import numpy as np
import shapely

from .geom import fit, polys, union

SEEN = {"KNR", "CBK", "T.KNL", "T.MKP"}  # units whose fields were seen on the screen of a Smooth Ez or in its files
SIGN = {"LIN": "HAT", "TPR": "KNK"}
TOOLS = ["SNo.", "TAKIM", "NOM.", "No.", "SABLON", "DER-1", "DER-2", "DER-3", "FIN-X", "FIN-Z", "K-HIZ", "ILER", "M"]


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
        if P and z > z1 - P[-1][0] + 1e-4 or r <= floor + 1e-4:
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

    def unit(self, mode, part="", head=(), vals=(), seq=(), rows=(), tools=()):
        """tools: rows in the order of TOOLS; seq, rows: the shape below them"""
        self.no += 1
        if mode not in SEEN and mode not in self.odd:
            self.odd.append(mode)
        self.rows.append("")
        self.table(["UNo.", "UNITE", "PARCA", *head], [[self.no, mode, part, *vals]])
        if tools:
            self.table(TOOLS, tools)
        if rows:
            self.table(["SKL", *seq], [[i + 1, *r] for i, r in enumerate(rows)])


def rear(g, z1):
    """The steps behind the largest diameter, nearest to the face first. Everything counts from the front of the part:
    {levels: [{z: the shoulder, zr: where its rounding ends, r: floor, r1: the wall goes up to, foot: radius, mouth: corner}], end, r, edge: corner at the back, odd: whether a cone or an arc is left out}"""
    back = g.bounds[0]
    P = outline(shapely.affinity.scale(g, -1, 1, origin=(0, 0)), 1, -back)
    R, big, end = shapes(P, 1), max(q[1] for q in P), z1 - back
    out, known = {"levels": [], "end": end, "r": big, "edge": None, "odd": False}, None  # known: the arc that is the rounding at the foot of a shoulder
    if R and R[0]["shp"] == "LIN":
        out |= {"r": R[0]["fpt"][1], "edge": R[0].get("scnr")}
    for i, q in enumerate(R):
        if q["shp"] != "LIN":
            out["odd"] |= i != known
            continue
        if q["fpt"][1] >= big - 1e-3:
            break
        z = zr = q["fpt"][0]
        foot, up = None, next((k for k in range(i + 1, len(R)) if R[k]["shp"] == "LIN"), None)
        after = R[i + 1] if i + 1 < len(R) else None
        if after and after["shp"] == "⌣":
            (za, ra), _, (zb, rb) = after["arc"]
            if abs(zb - za - (rb - ra)) < 0.02 and zb - za <= 5:
                foot, z, known = zb - za, zb, i + 1
        top = R[up]["fpt"][1] if up is not None else big
        out["levels"].insert(0, {"z": end - z, "zr": end - zr, "r": q["fpt"][1], "r1": top, "foot": foot, "mouth": R[up].get("scnr") if up is not None and up == i + (2 if foot else 1) else None})
    return out


def cutoff(job, ops, tools):
    """Where the part is cut off: (operation, width of the tool, whether the bar reaches that far) or None"""
    o = next((q for q in ops if q["k"] == "partoff"), None)
    if o is None or not tools.get(o["tool"]):
        return None
    w = float(tools[o["tool"]].get("w") or 3)
    return o, w, job.bottom <= job.part_bottom - w + 1e-6


def number_of(c):
    return float(c[2:]) if c else 0.0


def write(cam, setup, r, job, milled=False):
    """→ (text, notes). milled: something is milled after this, so the part is not cut off here"""
    from .turn import lower, sized, threaded
    tools, S, notes = {t["id"]: t for t in cam["tools"]}, Sheet(), []
    ops = [(o, r["ops"][o["id"]]) for o in setup["ops"] if not o.get("off")]
    if setup.get("kind") != "turn":
        raise ValueError(f"{setup.get('name')}: Mazatrol listesi yalnızca torna bağlaması için. Freze için Mazak (EIA/ISO) seçin")
    if not ops:
        raise ValueError(f"{setup.get('name')}: açık işlem yok")
    g, z1, bx = job.turned()["g"], job.part_top, job.box
    od, hole, total = 2 * bx[3], float((setup.get("stock") or {}).get("hole") or 0), z1 - job.part_bottom
    off = cutoff(job, [o for o, _ in ops], tools)
    more = off[1] if off and off[2] else 0.0  # as far as the tool that cuts the part off goes
    ops.sort(key=lambda q: q[0]["k"] == "partoff")
    used = {}
    val = lambda o, k, d="": num(o[k]) if o.get(k) not in (None, "") else d  # noqa: E731
    v = lambda o: "" if (q := speed(o, tools[o["tool"]])) is None else str(q)  # noqa: E731

    def tool(o, kind, part, *, fin=False, deps=("♦", "♦", "♦"), pat="0", left=("♦", "♦"), no=1, f=None):
        t = tools[o["tool"]]
        used[t.get("n") or ""] = t.get("name") or ""
        return [("F" if fin else "R") + str(no), f"{kind} {part}".strip(), val(t, "d") if kind in ("T.MKP", "MATKAP") else val(t, "w") if kind == "KNL" else "", t.get("n") or "", pat, *deps, *left, v(o), f if f is not None else val(o, "f"), "8" if o.get("cool") != "off" else ""]

    def groove(o, x0, x1, z, wide, mouth="", foot="", chamfer=False):
        w = float(tools[o["tool"]].get("w") or 3)
        S.unit("T.KNL", "DIS", ["#", "No.", "ADIM", "GENISLIK", "FIN"], [2, 1, num(min(w, wide)), num(wide), "0."], ["B-KSE", "BNT-X", "BNT-Z", "SNT-X", "SNT-Z", "F-KSE", "PURUZ"], [[mouth or "", num(x0), num(z), num(x1), num(z), foot or "", ""]],
               [tool(o, "KNL", "DIS", deps=(num(float(o.get("q") or 0) or 99), "♦", "♦"), pat="2" if wide > w + 0.01 else "0")])

    S.rows += [f"MAZATROL PROGRAM LİSTESİ: {cam.get('prog', {}).get('name') or ''} {setup.get('name') or ''}".strip(), "Kumandada elle girilir; dosya olarak yüklenmez. Alanlar Smooth Ez ekranındaki sırayladır. X çaptır, Z parçanın bitmiş alnından içeri doğru artıdır.",
               "SKL: HAT = düz çizgi, KNK = konik, ⌣ = içbükey yay, ⌒ = dışbükey yay (kumandada yay resminin tuşu; yarıçap R/ac alanına). ♦ = boş geçilir, kumanda doldurur.", ""]
    S.table(["UNo.", "MALZ.", "DC-MAX", "IC-MAX", "BOY", "PARCA ALIN", "DEV/D"], [[0, (cam.get("mach") or {}).get("mazmat") or cam.get("mat") or "", num(od), num(hole), num(total + more), num(job.top - z1), int((cam.get("mach") or {}).get("tmax") or 3000)]])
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
            P = outline(sized(job, (F or {}).get("sizes"), (F or {}).get("lens"))[0], s, z1, float((F or {}).get("allow") or 0))
            end = z1 - float(o["bot"]) if o.get("bot") not in (None, "") else None
            rows = shapes(P, s, end)
            if not rows:
                raise ValueError(f"{o.get('name')}: Mazatrol listesi için bir şekil bulunamadı")
            if s > 0:
                lengthen(rows, total, more)
            star = lambda p, j: "♦" if p is None else num(p[0]) if j else num(2 * p[1])  # noqa: E731
            left, part = float((R or {}).get("allow") or 0), "DIS" if s > 0 else "IC"
            T = [tool(R, "GNL", part, deps=(val(R, "ap"), "♦", "♦"))] if R else []
            T += [tool(F, "GNL", part, fin=True, left=("0.", "0."), no=len(T) + 1)] if F else []
            S.unit("CBK", part, ["KNT-X", "KNT-Z", "FIN-X", "FIN-Z"], [num(od if s > 0 else float(o.get("pilot") or 0)), "0.", num(2 * left), num(left)],
                   ["SBL", "B-KSE", "BNT-X", "BNT-Z", "SNT-X", "SNT-Z", "F-KSE/$", "R/ac", "PURUZ"],
                   [[SIGN.get(q["shp"], q["shp"]), q.get("scnr") or "", star(q["spt"], 0), star(q["spt"], 1), star(q["fpt"], 0), star(q["fpt"], 1), "", q.get("rad") or "", ""] for q in rows], T)
            if R and F:
                notes.append(f"UNo. {S.no}: FIN-X ve FIN-Z, finiş takımına kalan paydır. 0 yazarsanız finiş geçişi olmaz ve yüzeyi kaba takım bırakır")
            if s > 0 and falls(g, z1) and not any(q["k"] == "tback" for q, _ in ops):
                notes.append(f"UNo. {S.no}: parça arkaya doğru yeniden inceliyor; plana Omuz Arkası işlemini ekleyin, orası T.KNL birimi olarak yazılır")
        elif k == "tface":
            S.unit("KNR", "", ["FIN-Z"], ["0."], ["BNT-X", "BNT-Z", "SNT-X", "SNT-Z", "PURUZ"], [[num(od), num(job.top - z1), num(hole), "0.", ""]], [tool(o, "GNL", "", deps=(val(o, "ap"), "♦", "♦"))])
        elif k == "tback":
            B = rear(sized(job, o.get("sizes"), o.get("lens"))[0], z1)
            for q in B["levels"]:
                groove(o, 2 * q["r1"], 2 * q["r"], q["z"], B["end"] + more - q["z"], q["mouth"], f"R {num(q['foot'])}" if q["foot"] else "")
            if B["odd"] or not B["levels"]:
                notes.append("Omuz arkasındaki konik veya yaylı bölümler yazılmadı; kumandada elle ekleyin")
        elif k == "partoff":
            B, w = rear(sized(job, None, o.get("lens"))[0], z1), off[1]
            z = z1 - float(o["bot"]) if o.get("bot") not in (None, "") else B["end"]
            if B["edge"]:
                groove(o, 2 * B["r"], 2 * (B["r"] - number_of(B["edge"])) - 1, z, w, B["edge"])
            if milled:  # the program that mills cuts it off afterwards
                continue
            groove(o, 2 * B["r"], max(0.0, 2 * lower(g, job.part_bottom + 0.05) - 2), z, w)
            notes.append(f"UNo. {S.no}: parçayı kesen birimdir; ondan sonra birim eklemeyin. BNT-Z parçanın arka yüzüdür, kater aynaya doğru {num(w)} mm yer ister")
        elif k == "groove":
            z0, zz = float(o["z0"]), float(o["z1"])
            h = sized(job, o.get("sizes"), o.get("lens"))[0]
            mid, lin = (z0 + zz) / 2, lambda z: max((c[1] for q in polys(h) for c in q.intersection(shapely.box(z - 5e-3, 0, z + 5e-3, 1e4)).envelope.exterior.coords), default=0)  # noqa: E731
            if o.get("inside"):
                raise ValueError(f"{o.get('name')}: iç kanal Mazatrol listesine yazılamıyor; işlemi kapatın ve kumandada T.KNL IC olarak girin")
            groove(o, 2 * min(lin(z0 - 0.3), lin(zz + 0.3)), 2 * lin(mid), z1 - zz, zz - z0)
        elif k == "thread":
            t0, t1, d, h, _ = threaded(job, o, sized(job, o.get("sizes"), o.get("lens"))[0])
            part, t = "IC" if o.get("inside") else "DIS", float(o.get("t") or 0)
            # a tapered one has its nominal diameter at the gauge plane; it starts and ends at different diameters
            wide = lambda z: d  # noqa: E731, B023
            if t:
                zg = t0 if part == "IC" else t0 - float(o.get("g") or 0)
                wide = lambda z: d + t * (zg - z) * (-1 if part == "IC" else 1)  # noqa: E731, B023
                notes.append(f"UNo. {S.no + 1}: konik diş, BNT-X ve SNT-X farklıdır. Kumandada takım yolunu çizdirip eğimi doğrulayın, ölçüyü diş mastarıyla denetleyin")
            S.unit("DIS ACMA", part, ["ADIM", "ACI", "AGIZ", "YUKSEKLIK"], [val(o, "pitch"), int(float(tools[o["tool"]].get("ang") or 60)), int(o.get("starts") or 1), num(h)],
                   ["BNT-X", "BNT-Z", "SNT-X", "SNT-Z"], [[num(wide(t0)), depth(t0), num(wide(t1)), depth(t1)]],
                   [[*tool(o, "DIS", part, deps=(val(o, "ap"), "♦", "♦"), f="")[:10], str(int(math.pi * d * float(o.get("s") or 0) / 1000)), "", "8"]])
        elif k == "tdrill":
            deep = z1 - float(o["bot"]) if o.get("bot") not in (None, "") else total
            if o.get("cycle") == "ream":
                notes.append(f"UNo. {S.no + 1}: rayba, matkap birimi olarak yazıldı; takımı raybayla bağlayın ve geri çıkışın hızını kumandada denetleyin")
            q = num(min(float(o.get("q") or 0) or deep, deep))
            S.unit("T.MKP", "", ["CAP"], [val(tools[o["tool"]], "d")], ["BNT-Z", "SNT-Z"], [["0.", num(deep)]], [tool(o, "T.MKP", "", deps=(q, q, q), pat="1")])
        elif k == "drill" and (res.get("cycle") or {}).get("pts"):
            c, s = res["cycle"], max(1.0, float(o.get("s") or 1))
            if c["k"] == "tap":
                raise ValueError(f"{o.get('name')}: canlı takımla kılavuz Mazatrol listesine yazılamıyor; işlemi kapatın ve kumandada MTP olarak girin")
            deep = max(p[2] - p[3] for p in c["pts"])
            q = num(min(c["q"], deep))
            S.unit("DELME", "", ["CAP", "DERINLIK"], [val(tools[o["tool"]], "d"), num(deep)], ["SEKIL", "BNT-R", "BNT-C", "BNT-Z"],
                   [["nokta", num(math.hypot(p[0], p[1])), num(math.degrees(math.atan2(p[1], p[0])) % 360), depth(p[2])] for p in c["pts"]], [tool(o, "MATKAP", "", deps=(q, q, q), f=num(c["f"] / s))])
        else:
            raise ValueError(f"{o.get('name')}: bu işlem Mazatrol listesine yazılamıyor; kapatın ve kumandada elle ekleyin")
    S.unit("SON")
    S.rows += ["", "TAKIMLAR (NOM. ve harf boşsa kendi takım verinizdeki adı seçin)", *(f"No. {n}: {t}" for n, t in used.items())]
    if any(q["k"] in ("tback", "partoff", "groove") for q, _ in ops):
        notes.append("T.KNL #2: BNT-Z kanalın alına yakın duvarıdır, GENISLIK oradan aynaya doğru ölçülür. Kumandada takım yolunu çizdirip bunu doğrulayın")
    if (odd := [q for q in S.odd if q != "SON"]):
        notes.append(f"{', '.join(odd)}: bu birimlerin alan adlarını örnek programda göremedik; kumandadaki sırayla karşılaştırın")
    return "\n".join([*S.rows, *(["", "NOTLAR", *(f"- {q}" for q in notes)] if notes else [])]) + "\n", notes


def lengthen(rows, total, more):
    """The last diameter goes on past the part, where the tool that cuts it off has to pass."""
    q = rows[-1]
    if more and q["shp"] == "LIN" and abs(q["fpt"][0] - total) < 0.01:
        q["fpt"] = (total + more, q["fpt"][1])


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
