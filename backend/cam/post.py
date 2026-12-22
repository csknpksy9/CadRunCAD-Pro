"""Programs for the machine, written from the paths. One class per control; the differences between them are all here.

Milling: Fanuc, Mazak (EIA/ISO), Siemens Sinumerik, Heidenhain (Klartext), general ISO, LinuxCNC, GRBL. Turning: all but Heidenhain
and GRBL. Written after the programming manuals, not tried on a machine: the first run of a program belongs in the air."""
import math

from .path import arc_length, lathe

FLAT = str.maketrans("çğıöşüÇĞİÖŞÜâîûÂÎÛØ×,", "cgiosuCGIOSUaiuAIUDX.")
CYCLES = ("drill", "spot", "peck", "chip", "tap", "ream", "bore")


def plain(s, up=True):
    t = "".join(c if 32 <= ord(c) < 127 and c not in "()" else " " for c in str(s or "").translate(FLAT))
    return (t.upper() if up else t).strip()


def word(s, n=24):
    return "".join(c if c.isascii() and c.isalnum() else "_" for c in plain(s)).strip("_")[:n] or "PROGRAM"


class ISO:
    """Fanuc-like code; the others change parts of it."""
    name, ext, dec, canned = "ISO", "nc", 3, True
    G28 = True  # goes home over G28

    def __init__(self, cam, setup, res):
        self.cam, self.setup, self.res, self.o = cam, setup, res, cam.get("prog") or {}
        self.out, self.n, self.at, self.mode, self.fnow, self.notes = [], 0, [None] * 3, None, None, []
        self.turn = setup.get("kind") == "turn"
        self.tools = {t["id"]: t for t in cam["tools"]}

    # ---------- text ----------
    def num(self, v, dec=None):
        t = f"{round(float(v), self.dec if dec is None else dec):.{self.dec if dec is None else dec}f}".rstrip("0")
        return "0." if t in ("-0.", "0.") else t

    def line(self, *words):
        t = " ".join(w for w in words if w)
        if not t:
            return
        if self.o.get("numbers"):
            self.n += 10
            t = f"N{self.n} {t}"
        self.out.append(t)

    def say(self, t):
        self.out.append(f"({plain(t)[:60]})")

    def note(self, t):
        if t not in self.notes:
            self.notes.append(t)

    def same(self, a, b):
        return a is not None and abs(a - b) < 0.5 * 10 ** -self.dec

    def xyz(self, p, force=False):
        """The coordinates that change. In turning x is written as a diameter."""
        w = []
        for i, k in enumerate("XYZ"):
            if self.turn and k == "Y":
                continue
            v = round(p[i] * (2 if self.turn and k == "X" else 1), self.dec)
            if force or self.at[i] is None or v != self.at[i]:
                w.append(k + self.num(v))
                self.at[i] = v
        return w

    def feed(self, f):
        t = self.num(f, 4 if self.turn else 1)
        if t == self.fnow:
            return ""
        self.fnow = t
        return "F" + t

    def g(self, k):
        if self.mode == k:
            return ""
        self.mode = k
        return k

    # ---------- the program ----------
    def write(self):
        self.head()
        last = None
        ops = [(op, self.res["ops"][op["id"]]) for op in self.setup["ops"] if not op.get("off")]
        if not ops:
            raise ValueError(f"{self.setup.get('name')}: açık işlem yok")
        for i, (op, r) in enumerate(ops):
            t = self.tools[op["tool"]]
            nxt = next((self.tools[q["tool"]] for q, _ in ops[i + 1:] if q["tool"] != op["tool"]), None)
            self.fnow, self.mode = None, None
            self.say(op.get("name") or op["k"])
            self.begin(op, t, r, t is not last, nxt)
            self.body(op, t, r)
            self.stop(op, i + 1 < len(ops) and ops[i + 1][0]["tool"] == op["tool"])
            last = t
        self.foot()
        return "\n".join(self.out) + "\n"

    def wcs(self):
        return f"G{int(self.setup.get('wcs') or 54)}"

    def number(self):
        return int(self.o.get("no") or 1000)

    def toolno(self, t):
        return int(t.get("n") or 1)

    def head(self):
        self.out += ["%", f"O{self.number():04d} ({plain(self.title())[:30]})"]
        self.listing()
        self.line("G21 G18 G40 G80 G97 G99" if self.turn else "G21 G17 G40 G49 G80 G90 G94")

    def title(self):
        return f"{self.o.get('name') or 'OPENCAD'} {self.setup.get('name') or ''}"

    def listing(self):
        b = self.res["box"]
        self.say(f"HAM PARCA {b[3] - b[0]:g} X {b[4] - b[1]:g} X {b[5] - b[2]:g}" if not self.turn else f"HAM PARCA CAP {b[3] - b[0]:g} BOY {b[5] - b[2]:g}")
        seen = []
        for op in self.setup["ops"]:
            t = self.tools.get(op.get("tool"))
            if t and not op.get("off") and t["id"] not in seen:
                seen.append(t["id"])
                self.say(f"T{self.toolno(t)} {t.get('name') or ''}")

    def spindle(self, op, t):
        return "M4" if t.get("rev") else "M3"

    def speed(self, op):
        return int(round(float(op.get("s") or 0)))

    def first(self, r):
        return next(m for m in r["moves"] if not isinstance(m[0], str))[1:4]

    def begin(self, op, t, r, change, nxt):
        p = self.first(r)
        if self.turn:
            return self.begin_turn(op, t, p, change)
        if change:
            self.home()
            self.line(f"T{self.toolno(t)} M6")
            if nxt and self.o.get("pre"):
                self.line(f"T{self.toolno(nxt)}")
        self.at = [None] * 3
        x = self.xyz([p[0], p[1], 0], True)[:2]
        self.at[2] = None
        self.line("G90", self.wcs(), self.g("G0"), *x, f"S{self.speed(op)}", self.spindle(op, t))
        if change:
            self.line(f"G43 H{self.toolno(t)}", *self.xyz(p), self.coolant(op))
        else:
            self.line(*self.xyz(p), self.coolant(op))

    def begin_turn(self, op, t, p, change):
        if change:
            self.home()
            self.line(f"T{self.toolno(t):02d}{self.toolno(t):02d}")
        self.line(self.wcs())
        vc = float(op.get("vc") or 0)
        if vc and op["k"] not in ("thread", "tdrill"):
            self.line(f"G50 S{int(float(op.get('smax') or 3000))}")
            self.line(f"G96 S{int(vc)}", self.spindle(op, t), self.coolant(op))
        else:
            self.line(f"G97 S{self.speed(op)}", self.spindle(op, t), self.coolant(op))
        self.at = [None] * 3
        self.line(self.g("G0"), *self.xyz(p))

    def coolant(self, op):
        return {"flood": "M8", "mist": "M7", "air": "M7", "through": "M88"}.get(op.get("cool") or "flood", "")

    def home(self):
        if self.turn:
            self.line("G28 U0.")
            self.line("G28 W0.")
        else:
            self.line("G91 G28 Z0.")
            self.line("G90")
        self.at, self.mode = [None] * 3, None

    def stop(self, op, stay):
        if not stay:
            if op.get("cool") != "off":
                self.line("M9")
            self.line("M5")

    def foot(self):
        self.home()
        if not self.turn:
            self.line("G91 G28 Y0.")
            self.line("G90")
        self.line("M30")
        self.out.append("%")

    # ---------- moves ----------
    def body(self, op, t, r):
        if r.get("cycle") and self.canned and r["cycle"]["k"] in CYCLES:
            return self.cycle(op, r["cycle"])
        at, comp = tuple(self.first(r)), None
        if r.get("cycle") and r["cycle"]["k"] == "tap":
            self.note(f"{op.get('name')}: bu kumanda için kılavuz çevrimi yok, kılavuz dengeleme aparatı gerekir")
        for i, m in enumerate(r["moves"][1:] if not isinstance(r["moves"][0][0], str) else r["moves"]):
            if m[0] == "comp":
                comp = m[1]
                continue
            p = m[1:4]
            if m[0] == "thread":
                self.thread(p, m[4])
            elif m[0] == 0:
                self.rapid(p, at)
            elif m[0] == 1:
                self.straight(p, m[4], self.compensate(comp, t))
                comp = None
            else:
                a = [round(v, self.dec) for v in at]
                L = arc_length(m, at, self.turn)
                still = all(self.same(x, y) for x, y in zip(a, p))
                if still and L < 1 or L < 0.004:  # an arc back to the same place would be read as a whole circle
                    self.straight(p, m[6], "")
                else:
                    self.arc(m, at)
            at = tuple(p)

    def rapid(self, p, at):
        w = self.xyz(p)
        if w:
            self.line(self.g("G0"), *w)

    def compensate(self, comp, t):
        return {None: "", 41: f"G41 D{self.toolno(t)}", 42: f"G42 D{self.toolno(t)}", 40: "G40"}[comp]

    def straight(self, p, f, comp):
        w = self.xyz(p)
        if w or comp:
            self.line(comp, self.g("G1"), *w, self.feed(f))

    def centre(self, m, at):
        """From the start of an arc to its middle, as written: I J, or I K when turning (I as a radius)."""
        a = [self.at[0] / (2 if self.turn else 1), self.at[1] or 0.0, self.at[2]]
        return (f"I{self.num(m[4] - a[0])}", f"K{self.num(m[5] - a[2])}") if self.turn else (f"I{self.num(m[4] - a[0])}", f"J{self.num(m[5] - a[1])}")

    def arc(self, m, at):
        c = self.centre(m, at)
        z = self.at[2]
        w = self.xyz(m[1:4], True)
        if not self.turn and round(m[3], self.dec) == z:
            w = w[:2]
        self.line(self.g(f"G{m[0]}"), *w, *c, self.feed(m[6]))

    def thread(self, p, pitch):
        self.line("G32", *self.xyz(p), f"F{self.num(pitch, 4)}")
        self.mode = self.fnow = None

    # ---------- hole cycles ----------
    def dwell(self, s):
        return f"P{int(round(s * 1000))}"

    def cycle(self, op, c):
        k, words, last = c["k"], [], None
        dw = c["dwell"]
        if k == "tap":
            self.tapmode(op)
        for x, y, top, z in c["pts"]:
            w = [f"Z{self.num(z)}", f"R{self.num(top + c['r'])}"]
            head = {"drill": "G82" if dw else "G81", "spot": "G82" if dw else "G81", "peck": "G83", "chip": "G73", "tap": self.tapcode(op), "ream": "G85", "bore": "G85"}[k]
            if k in ("peck", "chip"):
                w.append(f"Q{self.num(c['q'])}")
            if dw and head == "G82":
                w.append(self.dwell(dw))
            words = [f"G98 {head}", f"X{self.num(x)}", f"Y{self.num(y)}", *w, self.tapfeed(op, c) if k == "tap" else f"F{self.num(c['f'], 1)}"]
            self.line(*(words if w != last else words[1:3]))
            last = w
        self.line("G80")
        self.at = [round(c["pts"][-1][0], self.dec), round(c["pts"][-1][1], self.dec), round(c["clear"], self.dec)]
        self.mode = self.fnow = None

    def tapmode(self, op):
        pass

    def tapcode(self, op):
        return "G84"

    def tapfeed(self, op, c):
        return f"F{self.num(c['f'], 1)}"


class Fanuc(ISO):
    name = "Fanuc"

    def tapmode(self, op):
        self.line(f"M29 S{self.speed(op)}")


class Mazak(ISO):
    name, ext = "Mazak EIA/ISO", "eia"


class Linux(ISO):
    name, ext, dec = "LinuxCNC", "ngc", 4

    def head(self):
        self.say(self.title())
        self.listing()
        self.line("G21 G18 G40 G80 G90 G7 G95 G97" if self.turn else "G21 G17 G40 G49 G80 G90 G94 G64 P0.005")

    def home(self):
        self.line("G53 G0 X0." if self.turn else "G53 G0 Z0.")
        if self.turn:
            self.line("G53 G0 Z0.")
        self.at, self.mode = [None] * 3, None

    def begin_turn(self, op, t, p, change):
        if change:
            self.home()
            self.line(f"T{self.toolno(t)} M6 G43")
        vc = float(op.get("vc") or 0)
        self.line(self.wcs(), f"G96 D{int(float(op.get('smax') or 3000))} S{int(vc)}" if vc and op["k"] not in ("thread", "tdrill") else f"G97 S{self.speed(op)}", self.spindle(op, t), self.coolant(op))
        self.at = [None] * 3
        self.line(self.g("G0"), *self.xyz(p))

    def coolant(self, op):
        c = super().coolant(op)
        return "M8" if c == "M88" else c

    def dwell(self, s):
        return f"P{self.num(s, 2)}"

    def thread(self, p, pitch):
        self.line("G33", *self.xyz(p), f"K{self.num(pitch, 4)}")
        self.mode = self.fnow = None

    def cycle(self, op, c):
        if c["k"] != "tap":
            return super().cycle(op, c)
        for x, y, top, z in c["pts"]:  # its own code for tapping in step with the spindle
            self.line("G0", f"X{self.num(x)}", f"Y{self.num(y)}")
            self.line(f"Z{self.num(top + c['r'])}")
            self.line(f"G33.1 Z{self.num(z)} K{self.num(c['pitch'], 4)}")
            self.line("G0", f"Z{self.num(c['clear'])}")
        self.at, self.mode, self.fnow = [None] * 3, None, None

    def foot(self):
        self.home()
        self.line("M30")


class Grbl(ISO):
    name, canned = "GRBL", False

    def head(self):
        self.say(self.title())
        self.listing()
        self.line("G21 G17 G90 G94")

    def begin(self, op, t, r, change, nxt):
        p = self.first(r)
        if change and any(self.out[i].startswith("M5") for i in range(len(self.out))):
            self.say(f"TAKIMI DEGISTIR: T{self.toolno(t)} {t.get('name') or ''}")
            self.line("M0")
        self.at = [None] * 3
        self.line(self.wcs(), self.g("G0"), *self.xyz([p[0], p[1], p[2]])[2:])
        self.line(*[f"X{self.num(p[0])}", f"Y{self.num(p[1])}"], f"S{self.speed(op)}", self.spindle(op, t))
        self.line(self.coolant(op))

    def coolant(self, op):
        return "" if op.get("cool") == "off" else "M8"

    def compensate(self, comp, t):
        if comp in (41, 42):
            self.note("GRBL yarıçap telafisi bilmez; takım merkezinin yolu yazıldı")
        return ""

    def home(self):
        pass

    def foot(self):
        self.line("M30")


class Siemens(ISO):
    name, ext, dec = "Siemens Sinumerik", "mpf", 4

    def num(self, v, dec=None):
        t = super().num(v, dec).rstrip(".")
        return t or "0"

    def say(self, t):
        self.out.append(f"; {plain(t)[:70]}")

    def head(self):
        self.say(self.title())
        self.listing()
        self.line("G18 G71 G90 G40 G95 G97 DIAMON" if self.turn else "G17 G71 G90 G40 G94 G60" if self.o.get("exact") else "G17 G71 G90 G40 G94 G64")

    def tool(self, t):
        return f'T="{word(t.get("name") or t["k"], 30)}"' if self.o.get("byname") else f"T{self.toolno(t)}"

    def home(self):
        if self.turn:  # to where the turret can turn freely, seen from the zero of the part
            b = self.res["box"]
            self.line("G0", f"X{self.num(2 * b[3] + 100)}", f"Z{self.num(b[5] + 100)}")
        else:
            self.line("G0 G53 Z0 D0")
        self.at, self.mode = [None] * 3, None

    def begin(self, op, t, r, change, nxt):
        p = self.first(r)
        if self.turn:
            return self.begin_turn(op, t, p, change)
        if change:
            self.home()
            self.line(self.tool(t))
            self.line("M6")
            if nxt and self.o.get("pre"):
                self.line(self.tool(nxt))
        self.at = [None] * 3
        self.line(self.wcs(), "D1")
        self.line(self.g("G0"), *self.xyz([p[0], p[1], 0])[:2], f"S{self.speed(op)}", self.spindle(op, t))
        self.at[2] = None
        self.line(*self.xyz(p), self.coolant(op))

    def begin_turn(self, op, t, p, change):
        if change:
            if any(q.startswith(("G1 ", "G0 ")) for q in self.out):
                self.home()
            self.line(self.tool(t), "D1")
        vc = float(op.get("vc") or 0)
        self.line(self.wcs(), f"G96 S{int(vc)} LIMS={int(float(op.get('smax') or 3000))}" if vc and op["k"] not in ("thread", "tdrill") else f"G97 S{self.speed(op)}", self.spindle(op, t), self.coolant(op))
        self.at = [None] * 3
        self.line(self.g("G0"), *self.xyz(p))

    def coolant(self, op):
        c = super().coolant(op)
        return "M8" if c == "M88" else c

    def compensate(self, comp, t):
        # its D offset holds the whole radius of the tool, so a path of the centre must not be compensated again
        if comp in (41, 42):
            self.note(f"{self.name}: takım merkezinin yolu yazıldı, kumandada yarıçap telafisi (G41/G42) kullanılmadı")
        return ""

    def thread(self, p, pitch):
        self.line("G33", *self.xyz(p), f"K{self.num(pitch, 4)}")
        self.mode = self.fnow = None

    def cycle(self, op, c):
        k, last, n = c["k"], None, self.num
        self.line(f"F{n(c['f'], 1)}")
        for x, y, top, z in c["pts"]:
            a = f"{n(c['clear'])},{n(top)},{n(c['r'])},{n(z)}"
            dw = n(c["dwell"], 2) if c["dwell"] else "0"
            t = {
                "drill": f"CYCLE82({a},,{dw})" if c["dwell"] else f"CYCLE81({a})",
                "peck": f"CYCLE83({a},,{n(max(z, top - c['q']))},,0,{dw},0,1,1)",
                "chip": f"CYCLE83({a},,{n(max(z, top - c['q']))},,0,{dw},0,1,0)",
                "tap": f"CYCLE84({a},,{dw},3,,{n(c['pitch'], 4)},0,{self.speed(op)},{self.speed(op)})",
                "ream": f"CYCLE85({a},,{dw},{n(c['f'], 1)},{n(c['f'], 1)})",
            }
            t["spot"], t["bore"] = t["drill"], t["ream"]
            if t[k] != last:
                if last:
                    self.line("MCALL")
                self.line(f"MCALL {t[k]}")
            last = t[k]
            self.line(f"X{n(x)}", f"Y{n(y)}")
        self.line("MCALL")
        self.at, self.mode, self.fnow = [None] * 3, None, None

    def foot(self):
        self.home()
        self.line("M30")


class Heidenhain(ISO):
    name, ext, dec = "Heidenhain", "h", 4

    def num(self, v, dec=None):
        t = super().num(v, dec).rstrip(".") or "0"
        return t if t[0] == "-" else f"+{t}"

    def line(self, *words):
        t = " ".join(w for w in words if w)
        if t:
            self.out.append(f"{self.n} {t}")
            self.n += 1

    def say(self, t):
        self.line(f"; {plain(t)[:60]}")

    def head(self):
        if self.turn:
            raise ValueError("Heidenhain çıktısı yalnızca freze için. Tornalama için Fanuc, Siemens veya Mazak seçin")
        self.pgm, b = word(self.title()), self.res["box"]
        self.line(f"BEGIN PGM {self.pgm} MM")
        self.line(f"BLK FORM 0.1 Z X{self.num(b[0])} Y{self.num(b[1])} Z{self.num(b[2])}")
        self.line(f"BLK FORM 0.2 X{self.num(b[3])} Y{self.num(b[4])} Z{self.num(b[5])}")
        self.listing()

    def begin(self, op, t, r, change, nxt):
        p = self.first(r)
        self.line(f"TOOL CALL {self.toolno(t)} Z S{self.speed(op)}")
        if change and nxt and self.o.get("pre"):
            self.line(f"TOOL DEF {self.toolno(nxt)}")
        self.at = [None] * 3
        if not change:
            self.line("L", *self.xyz([p[0], p[1], p[2]])[2:], "R0 FMAX")
            self.at[:2] = [None, None]
        self.line("L", *self.xyz([p[0], p[1], 0])[:2], "R0 FMAX", self.spindle(op, t))
        self.at[2] = None
        self.line("L", *self.xyz(p), "R0 FMAX", self.coolant(op))

    def coolant(self, op):
        c = super().coolant(op)
        return "M8" if c == "M88" else c

    compensate = Siemens.compensate

    def stop(self, op, stay):
        if not stay:
            if op.get("cool") != "off":
                self.line("M9")
            self.line("M5")

    def foot(self):
        self.line("M30")
        self.line(f"END PGM {self.pgm} MM")

    def feed(self, f):
        t = super().feed(f)
        return t.replace("+", "")

    def rapid(self, p, at):
        w = self.xyz(p)
        if w:
            self.line("L", *w, "FMAX")

    def straight(self, p, f, comp):
        w = self.xyz(p)
        if w:
            self.fnow = None if self.out[-1].endswith("FMAX") else self.fnow
            self.line("L", *w, self.feed(f))

    def arc(self, m, at):
        turn = 1 if m[0] == 3 else -1
        dr, z = "DR+" if turn > 0 else "DR-", self.at[2]
        self.line(f"CC X{self.num(m[4])} Y{self.num(m[5])}")
        if round(m[3], self.dec) == z:
            self.line("C", *self.xyz(m[1:4], True)[:2], dr, self.feed(m[6]))
            return
        a = math.atan2(at[1] - m[5], at[0] - m[4])
        s = (math.atan2(m[2] - m[5], m[1] - m[4]) - a) * turn % (2 * math.pi) or 2 * math.pi
        self.line("CP", f"IPA{self.num(turn * math.degrees(s), 5)}", f"IZ{self.num(m[3] - z)}", dr, self.feed(m[6]))
        self.at = [round(v, self.dec) for v in m[1:4]]

    def cycle(self, op, c):
        k, last, n = c["k"], None, self.num
        for x, y, top, z in c["pts"]:
            common = [f"Q200={n(c['r'])} ;SET-UP CLEARANCE", f"Q201={n(z - top)} ;DEPTH"]
            place = [f"Q203={n(top)} ;SURFACE COORDINATE", f"Q204={n(max(c['clear'] - top, c['r']))} ;2ND SET-UP CLEARANCE"]
            f = f"{c['f']:.1f}".rstrip("0").rstrip(".")
            dw = f"Q211={n(c['dwell'], 2)} ;DWELL TIME AT DEPTH"
            if k == "tap":
                rows = ["CYCL DEF 207 RIGID TAPPING", *common, f"Q239={n(c['pitch'])} ;THREAD PITCH", *place]
            elif k in ("ream", "bore"):
                rows = ["CYCL DEF 201 REAMING", *common, f"Q206={f} ;FEED RATE FOR PLNGNG", dw, f"Q208={f} ;RETRACTION FEED RATE", *place]
            elif k == "chip":
                q = c["q"]
                rows = ["CYCL DEF 203 UNIVERSAL DRILLING", *common, f"Q206={f} ;FEED RATE FOR PLNGNG", f"Q202={n(q)} ;PLUNGING DEPTH", "Q210=+0 ;DWELL TIME AT TOP", *place, "Q212=+0 ;DECREMENT",
                        f"Q213={max(0, math.ceil((top - z) / q) - 1):+d} ;NR OF BREAKS", f"Q205={n(q)} ;MIN. PLUNGING DEPTH", dw, "Q208=+99999 ;RETRACTION FEED RATE", "Q256=+0.5 ;DIST FOR CHIP BRKNG", "Q395=+0 ;DEPTH REFERENCE"]
            else:
                rows = ["CYCL DEF 200 DRILLING", *common, f"Q206={f} ;FEED RATE FOR PLNGNG", f"Q202={n(c['q'] if k == 'peck' else top - z)} ;PLUNGING DEPTH", "Q210=+0 ;DWELL TIME AT TOP", *place, dw, "Q395=+0 ;DEPTH REFERENCE"]
            if rows != last:
                self.line(rows[0] + " ~")
                self.out += [f"    {q}{' ~' if i < len(rows) - 2 else ''}" for i, q in enumerate(rows[1:])]
            last = rows
            self.line(f"L X{n(x)} Y{n(y)} R0 FMAX M99")
        self.at, self.fnow = [None] * 3, None


POSTS = {"iso": ISO, "fanuc": Fanuc, "mazak": Mazak, "siemens": Siemens, "heidenhain": Heidenhain, "linuxcnc": Linux, "grbl": Grbl}


def write(cam, parts):
    """[(setup, computed paths)] → {files: [{name, text}], notes}"""
    k = cam.get("post") or "fanuc"
    if k not in POSTS:
        raise ValueError(f"Bilinmeyen kumanda: {k}")
    files, notes = [], []
    for i, (s, r) in enumerate(parts):
        c = POSTS[k]({**cam, "prog": {**(cam.get("prog") or {}), "no": int((cam.get("prog") or {}).get("no") or 1000) + i}}, s, r)
        if c.turn and k == "grbl":
            raise ValueError("GRBL çıktısı yalnızca freze için")
        t = c.write()
        files.append({"name": f"{word(c.title(), 40)}.{c.ext}", "text": t})
        notes += [q for q in c.notes if q not in notes]
    return {"files": files, "notes": notes}


__all__ = ["POSTS", "lathe", "write"]
