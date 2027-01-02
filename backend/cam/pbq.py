"""Program files of the Mazatrol Smooth Ez turning control (.PBQ), read and written.

The format has not been published. This is what comparing programs saved at a control with its screen gave: 52 bytes of
heading, then records of 100 bytes, little endian. Byte 0 of a record is its kind, byte 2 its number, bytes 4-7 tell by bits
which values are given (the others show as a diamond at the control). Lengths are in 0.0001 mm, speeds in 0.001, names of
turning tools in 0.01. The second record holds the length of what follows it; there is no checksum.
Only kinds of records seen in such programs are written. What is not understood is shown as such, never guessed."""
import math
import struct

import shapely

from .mazatrol import cutoff, falls, lengthen, num, number_of, outline, rear, shapes, speed

HEAD, SIZE = 52, 100
MAT, MORE, END, MANU, STEP = 1, 255, 4, 6, 161
BAR, FCE, GRV, DRILL, HOLE = 48, 51, 53, 54, 32
TOOL, MTOOL = 180, 176
FIG = {168: "BAR", 170: "FCE", 172: "GRV", 173: "DRILL", 187: "HOLE"}
PART = {1: "DIS", 3: "IC"}
UNIT = {MANU: "MANU PRG", BAR: "CBK", FCE: "KNR", GRV: "T.KNL", DRILL: "T.MKP", HOLE: "DELME", END: "SON", 2: "WPC", 5: "ALT PROG", 7: "M KODU", 12: "INDEX", 49: "KPY", 52: "DIS ACMA", 55: "T.KLVZ"}  # as a Turkish control names them, where that was seen
KIND = {0x21: "GNL", 0x22: "KNL", 0x24: "T.MKP", 0x02: "MATKAP"}
SHAPE = {1: "HAT", 2: "KNK"}
SUFFIX = " ABCDEFGHJKLMNPQRSTUVWXYZ"  # letters after a tool's name; the control passes over I and O
SPECIAL = {245, 250}  # settings of the tool path of the unit


class Rec:
    def __init__(self, b):
        self.b = b
        self.kind, self.no, self.flags = b[0], b[2], struct.unpack_from("<I", b, 4)[0]

    def i(self, at):
        return struct.unpack_from("<i", self.b, at)[0]

    def h(self, at):
        return struct.unpack_from("<H", self.b, at)[0]

    def v(self, at, bit=None, by=1e4):
        """A value as the control shows it: a diamond where none is given"""
        if bit is not None and not self.flags >> bit & 1 and not self.i(at):
            return "♦"
        return show(self.i(at) / by)


def show(v):
    t = num(v, 4)
    return t if "." in t else f"{t}."


def records(data):
    n = (len(data) - HEAD) // SIZE
    if len(data) < HEAD + 4 * SIZE or (len(data) - HEAD) % SIZE:
        raise ValueError("Bu dosya bir Mazatrol Smooth Ez programına (.PBQ) benzemiyor")
    L = [Rec(data[HEAD + SIZE * i: HEAD + SIZE * (i + 1)]) for i in range(n)]
    if L[2].kind != MAT or L[1].i(8) != SIZE * (n - 2):
        raise ValueError("Dosyanın başlığı bilinen Mazatrol programlarına (.PBQ) uymuyor; dosya eksik ya da başka bir kumandadan olabilir")
    return L


def letter(c):
    return chr(ord("A") + c - 10) if 10 <= c < 36 else ""


def tool_row(r):
    k = r.b[9]
    turn = k in (0x21, 0x22)
    M = [str(r.h(24)) if r.flags >> 8 & 1 or r.h(24) else "", str(r.h(26)) if r.flags >> 9 & 1 or r.h(26) else ""]
    where = {1: "DIS", 2: "IC"}.get(r.b[10], "") if turn else ""
    return [{0: "R", 2: "F"}.get(r.b[8], "?") + str(r.no), f"{KIND.get(k, f'takım {k}')} {where}".strip(), r.v(36, None, 100 if turn else 1e4), SUFFIX[r.b[11]] if r.b[11] < len(SUFFIX) else "?", str(r.h(22) or ""),
            str(r.b[15]) if r.flags >> 7 & 1 else "♦", r.v(48, 16), r.v(52, 17), r.v(56, 18), r.v(68, 19), r.v(72, 20), show(r.i(60) / 1000), show(r.i(64) / 1e4), *M]


TOOL_HEAD = ["SNo", "TAKIM", "NOM.", "", "No.", "SABLON", "DER-1", "DER-2", "DER-3", "FIN-X", "FIN-Z", "K-HIZ", "ILER", "M", "M"]
FIG_HEAD = {"BAR": ["SKL", "SBL", "B-KSE", "BNT-X", "BNT-Z", "SNT-X", "SNT-Z", "F-KSE", "PURUZ"], "FCE": ["SKL", "BNT-X", "BNT-Z", "SNT-X", "SNT-Z", "PURUZ"],
            "GRV": ["SKL", "B-KSE", "BNT-X", "BNT-Z", "SNT-X", "SNT-Z"], "DRILL": ["SKL", "BNT-Z", "SNT-Z"], "HOLE": ["SKL", "Z"]}


def fig_row(r):
    k, P, rough = FIG[r.kind], [r.v(36 + 4 * i, 6 + i) for i in range(4)], show(r.i(64) / 1e4) if r.i(64) else ""
    cut = lambda at, other: f"{'?' if other else 'C'} {show(r.i(at) / 1e4)}" if r.i(at) else ""  # noqa: E731
    return [str(r.no), *{"BAR": lambda: [SHAPE.get(r.b[8], f"şekil {r.b[8]}"), cut(52, r.b[9] & 1), *P, cut(56, r.b[9] & 16), rough], "FCE": lambda: [*P, rough], "GRV": lambda: [cut(52, 0), *P],
                         "DRILL": lambda: [P[1], P[3]], "HOLE": lambda: [r.v(44, 8)]}[k]()]


def step_row(r):
    """A line of a MANU PRG unit"""
    words = [f"{letter(r.b[8 + i])}{show(r.i(36 + 4 * i) / 1e4)}" for i in range(5) if r.b[8 + i]]
    G = [f"G{r.h(at)}" for at in (20, 22) if r.h(at)] or (["G0"] if words else [])
    return [str(r.no), " ".join(G + words), show(r.i(60) / 1000) if r.i(60) else "", f"M{r.h(24)}" if r.flags >> 3 & 1 else ""]


def table(head, rows):
    W = [max(len(q[i]) for q in [head, *rows]) + 2 for i in range(len(head))]
    return ["".join(v.ljust(w) for v, w in zip(q, W)).rstrip() for q in [head, *rows]]


def read(data):
    """→ (the program as the control shows it, notes)"""
    L = records(data)
    m, out, odd = L[2], [], []
    if L[3].kind == MORE and L[3].i(52):
        odd.append(f"MLZ biriminde anlamı çözülmemiş bir değer var: {show(L[3].i(52) / 1e4)}")
    out += table(["UNo.", "MLZ", "DC-MAX", "IC-MIN", "UZUNLUK", "DEVIR", "ALIN PAYI"], [["0", m.b[84:100].split(b"\0")[0].decode("ascii", "replace"), show(m.i(64) / 1e4), show(m.i(68) / 1e4), show(m.i(72) / 1e4), show(m.i(60) / 1000), show(m.i(76) / 1e4)]])
    i, unit = 3, 0
    while i < len(L):
        r = L[i]
        run = [r]  # records of one kind make one table
        while r.kind in (TOOL, MTOOL, STEP, *FIG) and i + len(run) < len(L) and L[i + len(run)].kind == r.kind:
            run.append(L[i + len(run)])
        i += len(run)
        if r.kind in (MORE, 0) or r.kind in SPECIAL:
            if r.kind in SPECIAL:
                out.append("(bu birimin takım yolu ayarları var)")
        elif r.kind in (TOOL, MTOOL):
            out += table(TOOL_HEAD, [tool_row(q) for q in run])
        elif r.kind in FIG:
            out += table(FIG_HEAD[FIG[r.kind]], [fig_row(q) for q in run])
            odd += [f"UNo. {unit}, SKL {q.no}: köşenin pah mı (C) radyüs mü (R) olduğu dosyadan kesin anlaşılamıyor" for q in run if r.kind == 168 and (q.i(52) and q.b[9] & 1 or q.i(56) and q.b[9] & 16)]
            odd += [f"UNo. {unit}, SKL {q.no}: şekil türü {q.b[8]} henüz tanınmıyor" for q in run if r.kind == 168 and q.b[8] not in SHAPE]
        elif r.kind == STEP:
            out += table(["SKL", "HAREKET", "DEVIR", "M"], [step_row(q) for q in run])
        else:
            unit = r.no
            name, where = UNIT.get(r.kind, f"birim {r.kind}"), PART.get(r.b[20], "") if r.kind in (BAR, GRV) else ""
            H, V = {BAR: (["KNT-X", "KNT-Z", "FIN-X", "FIN-Z"], lambda: [r.v(36), r.v(40), r.v(52), r.v(56)]), FCE: (["FIN-Z"], lambda: [r.v(56)]), DRILL: (["CAP"], lambda: [r.v(36)]),
                    GRV: (["#", "No.", "ADIM", "GENISLIK", "FIN"], lambda: [str(r.h(22)), str(r.h(24)), r.v(40), r.v(36), r.v(52)]), HOLE: (["CAP", "DERINLIK"], lambda: [r.v(36), r.v(40)]),
                    MANU: (["TAKIM", "NOM.", "", "No."], lambda: tool_row(r)[1:5])}.get(r.kind, ([], lambda: []))
            out += ["", *table(["UNo.", "UNITE", "PARCA", *H], [[str(r.no), name, where, *V()]])]
            if r.kind not in (BAR, FCE, GRV, DRILL, HOLE, MANU, END):
                odd.append(f"UNo. {r.no}: bu birim türünün ({name}) alanları henüz çözülmedi, değerleri gösterilmiyor")
    return "\n".join(out) + "\n", odd


# ---------- writing ----------

def rec(kind, no=0, bits=(), ints=None, shorts=None, raw=None):
    b = bytearray(SIZE)
    b[0], b[2] = kind, no
    struct.pack_into("<I", b, 4, sum(1 << q for q in bits))
    for at, v in (raw or {}).items():
        b[at] = v
    for at, v in (shorts or {}).items():
        struct.pack_into("<H", b, at, v)
    for at, v in (ints or {}).items():
        struct.pack_into("<i", b, at, v)
    return bytes(b)


def mm(v):
    return round(float(v) * 1e4)


def rec_tool(unit, no, part, kind, tn, name, suffix, vc, f, *, fin=False, dep=None, deps=None, pat=None, finish=None, m=8, m2=None):
    """A row of the tools of a unit. finish: (what FIN-X, FIN-Z leave), None in it for a diamond"""
    turn = kind in (0x21, 0x22)
    bits, ints = [0, 5, 6, 8], {36: round(name * 100) if turn else mm(name), 60: round(vc * 1000), 64: mm(f)}
    bits += [7] * (pat is not None) + [9] * (m2 is not None) + [11] * (tn is not None)
    for at, bit, v in zip((48, 52, 56), (16, 17, 18), deps or (dep, None, None)):
        if v is not None:
            bits.append(bit)
            ints[at] = mm(v)
    for at, bit, v in zip((68, 72), (19, 20), finish or (None, None)):
        if v is not None:
            bits.append(bit)
            ints[at] = mm(v)
    return rec(TOOL, no, bits, ints, {20: unit, 22: tn or 0, 24: m, 26: m2 or 0}, {8: 2 if fin else 0, 9: kind, 10: {1: 1, 3: 2}.get(part, 1) if turn else 0, 11: SUFFIX.index(suffix), 15: pat or 0, 30: part})


def rec_bar(no, part, x, z, fx, fz):
    return rec(BAR, no, (6, 7, 16, 17), {36: mm(x), 40: mm(z), 52: mm(fx), 56: mm(fz)}, raw={20: part})


def rec_line(no, x, z, corner=0, start=None):
    """A line of a BAR unit; with a start it is a taper"""
    S = {36: mm(start[0]), 40: mm(start[1])} if start else {}
    return rec(168, no, (0, *((6, 7) if start else ()), 8, 9, 10), {**S, 44: mm(x), 48: mm(z), 52: mm(corner)}, raw={8: 2 if start else 1})


def rec_face(no, z):
    return rec(FCE, no, (17,), {56: mm(z)})


def rec_face_fig(no, x0, z0, x1, z1):
    return rec(170, no, (6, 7, 8, 9), {36: mm(x0), 40: mm(z0), 44: mm(x1), 48: mm(z1)})


def rec_groove(no, part, pattern, count, pitch, width):
    """The width comes first, then the pitch, which may be smaller than the tool is wide"""
    return rec(GRV, no, (1, 2, 6, 7, 16), {36: mm(width), 40: mm(pitch)}, {20: part, 22: pattern, 24: count})


def rec_groove_fig(no, x0, z0, x1, z1, corner=0):
    return rec(172, no, (6, 7, 8, 9, 10), {36: mm(x0), 40: mm(z0), 44: mm(x1), 48: mm(z1), 52: mm(corner)})


def rec_drill(no, d):
    return rec(DRILL, no, (6,), {36: mm(d)})


def rec_drill_fig(no, z0, z1):
    return rec(173, no, (7, 9), {40: mm(z0), 48: mm(z1)})


def rec_mat(name, od, hole, length, rpm, face):
    b = bytearray(rec(MAT, 0, (0, 8, 9, 10, 11, 16), {8: 1, 12: 65536, 60: round(rpm * 1000), 64: mm(od), 68: mm(hole), 72: mm(length), 76: mm(face)}))
    t = name.encode("ascii")[:8]
    b[84:84 + len(t)] = t
    return bytes(b)


def rec_mat2(od):
    return rec(MORE, 0, (2, 8, 16, 24, 25), {12: 1, 28: mm(od), 68: 49})


def assemble(L):
    """L: the records from MAT on"""
    head = bytearray(HEAD)
    head[32], head[44] = 0x41, 1
    return bytes(head) + rec(0, ints={84: 1}) + rec(0, ints={8: SIZE * len(L)}) + b"".join(L)


def bent(row, tol):
    """The points of an arc after its start, close enough for lines"""
    (z0, r0), (cz, cr), (z1, r1) = row
    R, a, b = math.hypot(z0 - cz, r0 - cr), math.atan2(r0 - cr, z0 - cz), math.atan2(r1 - cr, z1 - cz)
    d = (b - a + math.pi) % (2 * math.pi) - math.pi
    n = max(1, math.ceil(abs(d) / (2 * math.acos(max(0.0, 1 - min(tol, R) / R)))))
    return [(cz + R * math.cos(a + d * k / n), cr + R * math.sin(a + d * k / n)) for k in range(1, n)] + [(z1, r1)]


def rows_of(P, s, end, tol, total=0.0, more=0.0):
    """The shape of a BAR unit as records. How the control stores arcs has not been seen, so they become short tapers."""
    out, arcs, R = [], False, shapes(P, s, end)
    if R:
        lengthen(R, total, more)
    for q in R:
        c = q.get("scnr") or ""
        if q.get("arc"):
            arcs, at = True, q["arc"][0]
            for p in bent(q["arc"], tol):
                out.append(("t", at, p))
                at = p
        if q["shp"] == "LIN":
            out.append(("l", float(c[2:]) if c.startswith("C") else 0, q["fpt"]))
        elif q["shp"] == "TPR":
            out.append(("t", q["spt"], q["fpt"]))
    return [rec_line(i + 1, 2 * e[1], e[0], a if k == "l" else 0, None if k == "l" else (2 * a[1], a[0])) for i, (k, a, e) in enumerate(out)], arcs


def write(cam, setup, r, job, milled=False):
    """→ (bytes, notes)"""
    from .turn import lower, sized
    tools, L, notes, stop = {t["id"]: t for t in cam["tools"]}, [], [], "işlemi kapatın ve kumandada elle ekleyin"
    if setup.get("kind") != "turn":
        raise ValueError(f"{setup.get('name')}: Mazatrol dosyası yalnızca torna bağlaması için. Freze için Mazak (EIA/ISO) seçin")
    ops = [o for o in setup["ops"] if not o.get("off")]
    if not ops:
        raise ValueError(f"{setup.get('name')}: açık işlem yok")
    mach, g, z1, bx = cam.get("mach") or {}, job.turned()["g"], job.part_top, job.box
    od, hole, total, unit, done = 2 * bx[3], float((setup.get("stock") or {}).get("hole") or 0), z1 - job.part_bottom, 0, set()
    off = cutoff(job, ops, tools)
    more = off[1] if off and off[2] else 0.0  # as far as the tool that cuts the part off goes
    ops.sort(key=lambda o: o["k"] == "partoff")
    name = str(mach.get("mazmat") or "").strip().upper()
    if not name or not name.isascii() or len(name) > 8:
        raise ValueError("Malzemenin kumandadaki adını Tezgah penceresinde yazın (en çok 8 harf, Türkçe harf olmadan; örneğin PASLANMZ)")
    L += [rec_mat(name, od, hole, total + more, float(mach.get("tmax") or 3000), job.top - z1), rec_mat2(od), rec(MORE, 0, (), {8: 65536})]

    def tool(o, u, i, part, kind=0x21, **k):
        t, v, f = tools[o["tool"]], speed(o, tools[o["tool"]]), float(o.get("f") or 0)
        n = int(t.get("n") or 0)
        if not v or not f or not n:
            raise ValueError(f"{o.get('name')}: Mazatrol dosyası için takım numarası, kesme hızı ve ilerleme gerekli")
        return rec_tool(u, i, part, kind, n, float(t["d"]) if kind == 0x24 else n, "A", v, f, **k)

    def groove(o, u, x0, x1, z, wide, mouth=0.0):
        w = float(tools[o["tool"]].get("w") or 3)
        return [rec_groove(u, 1, 2, 1, min(w, wide), wide), tool(o, GRV, 1, 1, 0x22, dep=float(o.get("q") or 0) or 99, pat=2 if wide > w + 0.01 else 0), rec_groove_fig(1, x0, z, x1, z, mouth)]

    for i, o in enumerate(ops):
        if o["id"] in done:
            continue
        k, depth = o["k"], lambda z: z1 - float(z)
        unit += 1
        if k in ("trough", "tfinish", "bore", "borefin"):
            s, part, pair = (1, 1, ("trough", "tfinish")) if k in ("trough", "tfinish") else (-1, 3, ("bore", "borefin"))
            mate = next((q for q in ops[i + 1:] if k == pair[0] and q["k"] == pair[1] and q.get("into") == o.get("into")), None)
            R, F = (o, mate) if k == pair[0] else (None, o)
            if mate:
                done.add(mate["id"])
            P, end, left = outline(sized(job, (F or {}).get("sizes"), (F or {}).get("lens"))[0], s, z1, float((F or {}).get("allow") or 0)), z1 - float(o["bot"]) if o.get("bot") not in (None, "") else None, float((R or {}).get("allow") or 0)
            for tol in (0.01, 0.02, 0.05):
                rows, arcs = rows_of(P, s, end, tol, total, more if s > 0 else 0.0)
                if len(rows) <= 25:
                    break
            if not rows:
                raise ValueError(f"{o.get('name')}: Mazatrol dosyası için bir şekil bulunamadı")
            if len(rows) > 99:
                raise ValueError(f"{o.get('name')}: şekil Mazatrol dosyası için çok parçalı; {stop}")
            L.append(rec_bar(unit, part, od if s > 0 else float(o.get("pilot") or 0), 0, 2 * left, left))
            seq = [tool(R, BAR, 1, part, dep=float(R.get("ap") or 1), pat=0)] if R else []
            L += seq + ([tool(F, BAR, len(seq) + 1, part, fin=True, finish=(0, 0))] if F else []) + rows
            if arcs:
                notes.append(f"UNo. {unit}: yaylar ve radyüsler en çok {num(tol)} mm sapan kısa koniklerle yazıldı")
            if len(rows) > 25:
                notes.append(f"UNo. {unit}: şekil {len(rows)} satır; kumanda bu kadarını almayabilir")
            if s > 0 and falls(g, z1) and not any(q["k"] == "tback" for q in ops):
                notes.append(f"UNo. {unit}: parça arkaya doğru yeniden inceliyor; plana Omuz Arkası işlemini ekleyin, orası T.KNL birimi olarak yazılır")
        elif k == "tface":
            L += [rec_face(unit, 0), tool(o, FCE, 1, 0, dep=float(o.get("ap") or 1)), rec_face_fig(1, od, job.top - z1, hole, 0)]
        elif k == "groove" and not o.get("inside"):
            a, b = sorted((float(o["z0"]), float(o["z1"])))
            h = sized(job, o.get("sizes"), o.get("lens"))[0]
            top, low = min(across(h, a - 0.3), across(h, b + 0.3)), across(h, (a + b) / 2)
            L += groove(o, unit, 2 * top, 2 * low, depth(b), b - a)
            notes.append(f"UNo. {unit}: kanalın resmini (#2) ve Z yerini kumandada denetleyin; Z, kanalın alına yakın kenarı olarak yazıldı")
        elif k == "tback":
            B, first = rear(sized(job, o.get("sizes"), o.get("lens"))[0], z1), unit
            for q in B["levels"]:
                C, wide = q["mouth"] if (q["mouth"] or "").startswith("C") else None, B["end"] + more - q["z"]
                if q["mouth"] and not C:
                    notes.append(f"UNo. {unit}: omuz ağzındaki {q['mouth']} yazılmadı; kumandada B-KSE alanına girin")
                if not q["foot"]:
                    L += groove(o, unit, 2 * q["r1"], 2 * q["r"], q["z"], wide, number_of(C))
                    unit += 1
                    continue
                # how a rounding at the foot is stored has not been seen: a small square step is left there, never cut into
                at = q["r"] + q["foot"]
                if at < q["r1"] - 1e-3:
                    L += groove(o, unit, 2 * q["r1"], 2 * at, q["z"], wide, number_of(C))
                    unit += 1
                L += groove(o, unit, 2 * min(at, q["r1"]), 2 * q["r"], q["zr"], B["end"] + more - q["zr"])
                notes.append(f"UNo. {unit}: omuz dibindeki R {num(q['foot'])} yazılamadı, orada köşeli küçük bir pay kalır. Kumandada BNT-Z ve SNT-Z değerini {num(q['z'])}, GENISLIK değerini {num(wide)} yapıp F-KSE alanına R {num(q['foot'])} girin")
                unit += 1
            unit -= 1
            if unit < first:
                raise ValueError(f"{o.get('name')}: Mazatrol dosyası için bir şekil bulunamadı")
            if B["odd"]:
                notes.append("Omuz arkasındaki konik veya yaylı bölümler yazılmadı; kumandada elle ekleyin")
        elif k == "partoff":
            B, w = rear(sized(job, None, o.get("lens"))[0], z1), off[1]
            z = depth(o["bot"]) if o.get("bot") not in (None, "") else B["end"]
            if (B["edge"] or "").startswith("C"):
                L += groove(o, unit, 2 * B["r"], 2 * (B["r"] - number_of(B["edge"])) - 1, z, w, number_of(B["edge"]))
                unit += 1
            elif B["edge"]:
                notes.append(f"Parçanın arka kenarındaki {B['edge']} yazılmadı; kumandada elle ekleyin")
            if milled:  # the program that mills cuts it off afterwards
                unit -= 1
                continue
            L += groove(o, unit, 2 * B["r"], max(0.0, 2 * lower(g, job.part_bottom + 0.05) - 2), z, w)
            notes.append(f"UNo. {unit}: parçayı kesen birimdir; ondan sonra birim eklemeyin. BNT-Z parçanın arka yüzüdür, kater aynaya doğru {num(w)} mm yer ister")
        elif k == "tdrill":
            deep = depth(o.get("bot") if o.get("bot") not in (None, "") else job.part_bottom)
            q = deep if o.get("cycle") == "ream" else min(float(o.get("q") or 0) or deep, deep)
            if o.get("cycle") == "ream":
                notes.append(f"UNo. {unit}: rayba, matkap birimi olarak yazıldı; takımı raybayla bağlayın ve geri çıkışın hızını kumandada denetleyin")
            L += [rec_drill(unit, float(tools[o["tool"]]["d"])), tool(o, DRILL, 1, 0, 0x24, deps=(q, q, q), pat=1), rec_drill_fig(1, 0, deep)]
        else:
            raise ValueError(f"{o.get('name')}: bu işlemin Mazatrol dosyasındaki yazılışını henüz görmedik; {stop}")
    L.append(rec(END, unit + 1, (1, 2, 4), {12: 1}))
    if unit + 1 > 255:
        raise ValueError("Mazatrol dosyası için çok fazla birim var")
    notes.insert(0, "Bu dosya henüz bir tezgahta denenmedi. Kumandada her birimi bu listeyle karşılaştırın, takım yolu kontrolünü (TAKIM YOLU) çalıştırın, sonra havada ve tek satır deneyin")
    notes.insert(1, "Takımlar numaralarıyla yazıldı (NOM. = takım numarası, harf A). Kumandadaki takım verisine göre düzeltin; matkapta NOM. çaptır")
    return assemble(L), notes


def across(g, z):
    """The outer radius of the part at a height"""
    q = g.intersection(shapely.box(z - 5e-3, 0, z + 5e-3, 1e4))
    return 0.0 if q.is_empty else q.bounds[3]
