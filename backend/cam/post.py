"""Programs for the machine, written from the paths. One class per control; the differences between them are all here.

Milling: Fanuc, Mazak (EIA/ISO), Siemens Sinumerik, Heidenhain (Klartext), general ISO, LinuxCNC, GRBL. Turning: all but Heidenhain
and GRBL. Written after the programming manuals, not tried on a machine: the first run of a program belongs in the air."""
import base64
import math

from . import machine, mazatrol, pbq
from .millturn import MillTurn
from .probe import Probing, Touching
from .transfer import Transfer
from .path import arc_length, lathe

FLAT = str.maketrans("çğıöşüÇĞİÖŞÜâîûÂÎÛØ×,", "cgiosuCGIOSUaiuAIUDX.")
# Codes for driven tools on a lathe: C axis on, tool turning, tool stopped, C axis off. They differ by the builder of the machine.
LIVE = {"fanuc": ("M45", "M13 S{s}", "M15", "M46"), "mazak": ("M200", "M203 S{s}", "M205", "M202"), "siemens": ("SPOS=0", "S2={s} M2=3", "M2=5", ""), "iso": ("M45", "M13 S{s}", "M15", "M46")}
CYCLES = ("drill", "spot", "peck", "chip", "tap", "ream", "bore")


def plain(s, up=True):
    t = "".join(c if 32 <= ord(c) < 127 and c not in "()" else " " for c in str(s or "").translate(FLAT))
    return (t.upper() if up else t).strip()


def word(s, n=24):
    return "".join(c if c.isascii() and c.isalnum() else "_" for c in plain(s)).strip("_")[:n] or "PROGRAM"


def stem(cam, s, n=40):
    """The name of a file: the part, then the clamping; a long part name gives way, so that two clampings never get the same one"""
    end = word(s.get("name") or "", 16) if s.get("name") else ""
    return "_".join(q for q in (word((cam.get("prog") or {}).get("name") or "CADRUN", n - len(end) - 1).strip("_"), end) if q)


class ISO(MillTurn, Transfer, Probing):
    """Fanuc-like code; the others change parts of it."""
    name, ext, dec, canned = "ISO", "nc", 3, True
    G28 = True  # goes home over G28
    tilts = False  # knows tilted planes

    def __init__(self, cam, setup, res, tilted=()):
        self.table = machine.of(cam.get("mach")).get("tilt") == 1 and setup.get("kind") != "turn"  # a fourth axis under the part
        if tilted and not self.tilts and not self.table and setup.get("kind") != "turn":
            raise ValueError(f"{self.name} çıktısında eğik düzlem yok. Eğik yüzler için Fanuc, Mazak, Siemens veya Heidenhain seçin")
        self.tilted, self.plane = tilted, None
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
            v = round(p[i] * (2 if self.turn and k == "X" else self.zs if k == "Z" else 1), self.dec) + 0.0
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
    second, follows, zs = None, False, 1  # the part taken over by a second spindle; whether this is that part; -1 where z is written the other way round

    def write(self):
        ops = [(op, r["ops"][op["id"]], q, s.get("whole")) for s, r, q in [(self.setup, self.res, None), *self.tilted] for op in s["ops"] if not op.get("off")]
        ops = [q[:3] for q in ordered(ops, self.turn)]
        take = next((i for i, q in enumerate(ops) if q[0]["k"] == "partoff"), len(ops)) if self.second else None
        if self.second and take == len(ops):
            raise ValueError(f"{self.setup.get('name')}: parça ikinci iş miline geçerken çubuktan ayrılmalı; bu bağlamaya Parçayı kesme işlemi ekleyin")
        self.ops = [q[0] for q in ops] + ([op for q in (self.second, *self.second[2]) for op in q[0]["ops"] if not op.get("off")] if self.second else [])
        if not ops:
            raise ValueError(f"{self.setup.get('name')}: açık işlem yok")
        if not self.follows:
            self.head()
        last = None
        base_turn = self.turn
        if self.tilted and self.table:
            self.note(f"{self.axis4()} ekseninin merkezi program sıfırında (veya Tezgah penceresinde yazılan yerde) kabul edildi. Tablanın dönüş yönünü ve freni ilk seferde parçasız deneyin")
        elif self.tilted and not base_turn:
            self.note("Eğik düzlemler tezgahın iki döner eksenini ister. Dönüşleri ilk seferde parçasız ve yavaş deneyin; takım tutucusunun ve tablanın çarpmadığını denetleyin")
        for i, (op, r, plane) in enumerate(ops):
            t = self.tools[op["tool"]]
            nxt = next((self.tools[q["tool"]] for q, _, _ in ops[i + 1:] if q["tool"] != op["tool"]), None)
            self.fnow, self.mode = None, None
            if i == take:
                self.take_over()
                last = None
            self.say(op.get("name") or op["k"])
            if base_turn and plane is not None:
                if last is not None and (t is last) and ops[i - 1][2] is not plane:
                    self.home()  # the spindle and the head turn away from the part
                self.milled(op, t, r, plane, t is not last)
                last = t
                continue
            if self.turn and op["k"] in ("drill", "rotary", "rline"):
                self.live(op, t, r, t is not last)
                last = t
                continue
            if op["k"] in ("rotary", "rline"):
                self.about(op, t, r, t is not last, nxt)
                last = t
                continue
            if op["k"] == "probe":
                if plane is not None:
                    raise ValueError(f"{op.get('name')}: prob çevrimleri ana bağlamaya yazılır, eğik düzleme değil")
                if self.plane is not None:
                    self.home()
                    self.flat()
                    self.plane = None
                self.angle4 = 0.0
                self.probing(op, t, r, t is not last)
                last = t
                continue
            if self.table and plane is not None:
                r, self.angle4 = self.tabled(r, plane)
            elif self.table:
                self.angle4 = 0.0
            if plane is not self.plane:
                if last is not None and (t is last or self.reload):  # else the change of the tool does this
                    self.home()
                    self.flat()
                self.plane, self.moved = plane, True
                last = None if self.reload else last
            five = any(m[0] == 5 for m in r["moves"])
            if five and not self.tilts:
                raise ValueError(f"{self.name} çıktısında aynı anda 5 eksen yok. Fanuc, Mazak, Siemens veya Heidenhain seçin")
            self.begin(op, t, r, t is not last, nxt)
            self.moved = False
            if five:
                self.leant(op, t, r, plane)
            else:
                self.body(op, t, r)
            self.stop(op, i + 1 < len(ops) and ops[i + 1][0]["tool"] == op["tool"] and ops[i + 1][2] is plane)
            last = t
        if self.table and self.moved_to:
            self.home()
            self.angle4 = 0.0
            self.index()
        if self.second:
            self.go_on()
        end = self
        for prev, q in zip([(self.setup, self.res, self.tilted), *self.later], self.later):
            end = end.next_clamping(prev[0], *q)
        if not self.follows:
            end.foot()
            self.out, self.notes = end.out, end.notes
        elif ops and not self.turned_over:
            self.home()
        return "\n".join(self.out) + "\n"

    # ---------- the next clamping of the same part ----------
    later, turned_over, halt = (), False, "M0"  # clampings that follow in the same program; whether this is one of them; the code that stops until the operator goes on

    def next_clamping(self, before, s, r, tilted):
        """Everything stands still and away from the part, and the program goes on only after the operator has turned the part over."""
        self.home()
        self.flat()
        self.line("M9")
        self.line("M5")
        how = "PARCAYI TERS CEVIRIN" if flipped(before, s) else "PARCAYI YAN YATIRIN"
        q = type(self)({**self.cam, "prog": self.o}, s, r, tilted)
        with_ = (s.get("hold") or {}).get("name") or HOLDS.get((s.get("hold") or {}).get("k"))
        self.say("=" * 30)
        self.say(f"DURAK: {before.get('name') or 'BAGLAMA'} BITTI")
        self.say(f"{how}, {s.get('name') or 'SONRAKI BAGLAMA'} ICIN BAGLAYIN")
        if with_:
            self.say(f"BAGLAMA SEKLI: {with_}")
        self.say(f"TALASI TEMIZLEYIN, {q.zero()} SIFIRINI OLCUN")
        self.say("HAZIR OLUNCA CYCLE START")
        self.halted(f"{how}, {s.get('name') or ''}")
        self.say("=" * 30)
        self.note(f"{before.get('name')} ile {s.get('name')} arasında program {self.halt} ile durur. Parçayı çevirip yeniden bağlayın, sıfırını ölçün, sonra çevrimi başlatın")
        q.follows = q.turned_over = True
        q.out, q.notes, q.n = self.out, self.notes, self.n
        for k in ("pgm", "probed"):
            if hasattr(self, k):
                setattr(q, k, getattr(self, k))
        q.modes()
        q.write()
        return q

    def halted(self, text):
        self.line(self.halt)

    def zero(self):
        return self.wcs()

    def modes(self):
        """The state a program begins with"""
        self.line("G21 G18 G40 G80 G97 G99" if self.turn else "G21 G17 G40 G49 G80 G90 G94")

    # ---------- tilted planes ----------
    moved, tilt_on, reload = False, False, False  # reload: a tool is called again after the plane has changed

    def flat(self):
        if self.tilt_on:
            self.line("G49")
            self.line("G69")
            self.tilt_on = False

    angle4 = 0.0

    def axis4(self):
        return "AB"[machine.rotary(self.mach())]

    def index(self):
        """Turns the table to the side of the operation."""
        if (self.tilted or self.moved_to is not None) and self.moved_to != self.angle4:
            a = -self.angle4 if self.mach().get("rev") else self.angle4
            self.line("G0", f"{self.axis4()}{self.num(a, 3)}")
            self.moved_to = self.angle4

    moved_to = None

    def swivel(self):
        """The plane of the operation, after the tool is in the spindle and before it moves."""
        if self.plane and not self.tilt_on:
            a = euler_zxz(self.plane["R"])
            self.line("G49")
            self.line("" if self.setup.get("kind") == "turn" else "G90", self.wcs())
            self.line("G68.2", *(k + self.num(v) for k, v in zip("XYZIJK", (*self.plane["o"], *a))))
            self.line("G53.1")
            self.tilt_on, self.mode = True, None

    # ---------- driven tools on a lathe ----------
    minute, turnwise, angle = "G98", "G99", "C{}"

    def codes(self):
        own = (self.cam.get("mach") or {}).get("live") or {}
        k = next((q for q, c in POSTS.items() if type(self) is c), "")
        if k not in LIVE:
            raise ValueError(f"{self.name} çıktısında tornada canlı takım yok")
        return [str(own[n]) if own.get(n) not in (None, "") else d for n, d in zip(("on", "cw", "stop", "off"), LIVE[k])]

    def live(self, op, t, r, change):
        """Holes beside the axis: the spindle turns each to the tool as a C axis. Written move by move, without a cycle."""
        on, cw, stop, off = self.codes()
        if op.get("cycle") == "tap":
            raise ValueError(f"{op.get('name')}: canlı takımla kılavuz yazılamıyor; delikleri delin, dişi ayrı çekin")
        self.note(f"Canlı takım kodları ({', '.join(q for q in (on, cw, stop, off) if q)}) tezgah üreticisine göre değişir; Tezgah penceresinden kendi kodlarınızı yazın")
        if change:
            self.home()
            self.change(t)
            if op["k"] == "drill":
                self.leaning({"k": "tdrill"}, {})
            elif machine.of(self.mach()).get("b"):
                self.leaning(op, {})
        self.line("M5")
        self.line(self.wcs(), self.minute)
        self.line(on)
        self.line(cw.replace("{s}", str(self.speed(op))), self.coolant(op))
        self.by_c(op, r)
        self.line("M9" if op.get("cool") != "off" else "")
        self.line(stop)
        self.line(off)
        self.line(self.turnwise)
        self.at, self.mode, self.fnow = [None] * 3, None, None

    def by_c(self, op, r):
        """Moves of a tool that points along the axis (holes in the face) or at it, with the spindle as C axis."""
        if op["k"] in ("rotary", "rline"):
            return self.around(r["moves"], lambda p: (2 * math.hypot(p[0], p[1]), math.atan2(p[1], p[0]), p[2]), "X{}", self.angle, "Z{}")
        at, c0, dw = [None] * 3, None, (r.get("cycle") or {}).get("dwell")
        for m in r["moves"]:
            rad, z = 2 * math.hypot(m[1], m[2]), m[3]
            c = c0 if rad < 1e-6 and c0 is not None else round(math.degrees(math.atan2(m[2], m[1])) % 360, 3)
            now = [round(rad, self.dec), c, round(z, self.dec)]
            w = [k for k, a, b in ((f"X{self.num(rad)}", now[0], at[0]), (self.angle.format(self.num(c, 3)), c, at[1]), (f"Z{self.num(z)}", now[2], at[2])) if a != b]
            down = m[0] != 0 and at[2] is not None and now[2] < at[2]
            if at[0] is None:  # first outside the part, then to the hole
                self.line("G0", w[2])
                w = w[:2]
            if w:
                self.line("G0" if m[0] == 0 else "G1", *w, "" if m[0] == 0 else f"F{self.num(m[4], 1)}")
            if dw and down and m is [q for q in r["moves"] if q[1:3] == m[1:3] and q[3] == min(p[3] for p in r["moves"] if p[1:3] == m[1:3])][0]:
                self.line("G4", self.wait(dw))
            at, c0 = now, c

    def pick(self, t):
        self.line(f"T{self.toolno(t):02d}{self.toolno(t):02d}")

    def wait(self, s):
        return f"P{int(round(s * 1000))}"

    def wcs(self):
        return f"G{int(self.setup.get('wcs') or 54)}"

    def number(self):
        return int(self.o.get("no") or 1000)

    def toolno(self, t):
        return int(t.get("n") or 1)

    def head(self):
        self.out += ["%", f"O{self.number():04d} ({plain(self.title())[:30]})"]
        self.listing()
        self.modes()

    def title(self):
        return f"{self.o.get('name') or 'CADRUN'} {f'{len(self.later) + 1} BAGLAMA' if self.later else self.setup.get('name') or ''}"

    def listing(self):
        b = self.res["box"]
        self.say(f"HAM PARCA {b[3] - b[0]:g} X {b[4] - b[1]:g} X {b[5] - b[2]:g}" if not self.turn else f"HAM PARCA CAP {b[3] - b[0]:g} BOY {b[5] - b[2]:g}")
        seen = []
        for op in [*self.ops, *(o for s, _, more in self.later for w in (s, *(q[0] for q in more)) for o in w["ops"] if not o.get("off"))]:
            t = self.tools.get(op.get("tool"))
            if t and t["id"] not in seen:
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
        self.index() if self.table else self.swivel()
        self.at = [None] * 3
        x = self.xyz([p[0], p[1], 0], True)[:2]
        self.at[2] = None
        self.line("G90", "" if self.tilt_on else self.wcs(), self.g("G0"), *x, f"S{self.speed(op)}", self.spindle(op, t))
        if change or self.moved:
            self.line(f"G43 H{self.toolno(t)}", *self.xyz(p), self.coolant(op))
        else:
            self.line(*self.xyz(p), self.coolant(op))

    def begin_turn(self, op, t, p, change):
        if change:
            self.home()
            self.change(t)
            self.leaning(op, t)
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
        if self.tilt_on:  # the tool is changed in the plane of the clamping
            self.flat()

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
        if self.zs > 0 and self.o.get("cycles") and (r.get("cycle") or {}).get("k") in ("g71", "g76") and type(self) in (ISO, Fanuc, Mazak):
            return self.turning_cycle(op, r["cycle"])
        at, comp = tuple(self.first(r)), None
        if r.get("cycle") and r["cycle"]["k"] == "tap":
            self.note(f"{op.get('name')}: bu kumanda için kılavuz çevrimi yok, kılavuz dengeleme aparatı gerekir")
        for i, m in enumerate(r["moves"][1:] if not isinstance(r["moves"][0][0], str) else r["moves"]):
            if m[0] == "comp":
                comp = m[1] if self.zs > 0 or m[1] == 40 else 83 - m[1]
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

    def turning_cycle(self, op, c):
        """The cycles of the control for roughing (G71) and threads (G76), in their form of two lines."""
        n = self.num
        x, z = c["start"]
        self.line("G0", f"X{n(2 * x)}", f"Z{n(z)}")
        if c["k"] == "g76":
            self.line(f"G76 P{c['spring'] + 1:02d}00{c['ang']} Q{int(round(1000 * max(c['last'], 0.02)))} R{n(max(c['last'], 0.01))}")
            self.line(f"G76 X{n(c['x'])} Z{n(c['z'])} P{int(round(1000 * c['h']))} Q{int(round(1000 * c['first']))} F{n(c['pitch'], 4)}")
        else:
            a = 100 + 100 * self.blocks
            self.blocks += 1
            self.line(f"G71 U{n(c['ap'])} R0.5")
            self.line(f"G71 P{a} Q{a + 10} U{n(2 * c['allow'])} W{n(c['allow'])} {self.feed(c['f'])}")
            self.at, self.mode, L = [None, None, round(z, self.dec)], None, c["moves"]
            keep, self.out = self.out, []
            self.line("G0", *self.xyz([L[0][1], 0, z]))
            for m in L:
                if m[0] in (2, 3):
                    self.arc(m, None)
                else:
                    self.straight(m[1:4], m[4], "")
            rows, self.out = self.out, keep
            rows = [q.split(" ", 1)[1] if self.o.get("numbers") else q for q in rows]
            rows[0], rows[-1] = f"N{a} {rows[0]}", f"N{a + 10} {rows[-1]}"
            self.out += rows
            self.note("Kaba tornalama G71 çevrimiyle yazıldı: pasoları kumanda kendisi böler, simülasyondaki yolla aynı değildir")
        self.at, self.mode, self.fnow = [None] * 3, None, None
        self.line("G0", f"X{n(2 * x)}", f"Z{n(z)}")

    blocks = 0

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
        return (f"I{self.num(m[4] - a[0])}", f"K{self.num(m[5] * self.zs - a[2])}") if self.turn else (f"I{self.num(m[4] - a[0])}", f"J{self.num(m[5] - a[1])}")

    def arc(self, m, at):
        c = self.centre(m, at)
        z = self.at[2]
        w = self.xyz(m[1:4], True)
        if not self.turn and round(m[3], self.dec) == z:
            w = w[:2]
        self.line(self.g(f"G{m[0] if self.zs > 0 else 5 - m[0]}"), *w, *c, self.feed(m[6]))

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
    name, tilts, halt = "Fanuc", True, "M00"

    def tapmode(self, op):
        self.line(f"M29 S{self.speed(op)}")


class Mazak(ISO):
    name, ext, tilts, halt = "Mazak EIA/ISO", "eia", True, "M00"


class Linux(Touching, ISO):
    name, ext, dec = "LinuxCNC", "ngc", 4
    lp, rp, ifs = "[", "]", 100

    def var(self, i):
        return f"#{100 + i}"

    def touch(self, axis, goal, f, i):
        self.line(f"G38.2 {axis}{self.num(goal)}", f"F{self.num(f, 1)}")
        self.line(f"{self.var(i)}=#{5061 + 'XYZ'.index(axis)}")

    def verdict(self, axis, v, b):
        if b["act"] == "check":
            self.line(f"o{self.ifs} if [ABS[{v}] GT {self.num(b['tol'])}]")
            self.line(f"(ABORT, OLCU TOLERANS DISINDA: {axis})")
            self.line(f"o{self.ifs} endif")
            self.ifs += 1
        else:
            g = int(self.setup.get("wcs") or 54) - 54
            self.line(f"G10 L2 P{g + 1} {axis}[#{5221 + 20 * g + 'XYZ'.index(axis)}+{v}]")

    def probe_tool(self, t, change):
        if change:
            self.line(f"T{self.toolno(t)} M6")
        self.line("G90", self.wcs(), f"G43 H{self.toolno(t)}")

    def head(self):
        self.say(self.title())
        self.listing()
        self.modes()

    def modes(self):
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

    def probing(self, op, t, r, change):
        raise ValueError(f"{op.get('name')}: GRBL hesap yapamadığı için ölçme yazılamıyor; bu işlemi kapatın veya başka kumanda seçin")

    def head(self):
        self.say(self.title())
        self.listing()
        self.modes()

    def modes(self):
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


class Siemens(Touching, ISO):
    name, ext, dec, tilts = "Siemens Sinumerik", "mpf", 4, True
    minute, turnwise, angle = "G94", "G95", "C=DC({})"
    lp, rp, probed = "(", ")", False

    def halted(self, text):
        self.line(f'MSG("{plain(text)[:60]}")')
        self.line("M0")
        self.line('MSG("")')

    def var(self, i):
        return f"R{i}"

    def touch(self, axis, goal, f, i):
        self.line(f"MEAS=1 G1 {axis}{self.num(goal)}", f"F{self.num(f, 1)}")
        self.line("STOPRE")
        self.line("IF $AC_MEA[1]==0 GOTOF PROB_YOK")
        self.line(f"{self.var(i)}=$AA_MW[{axis}]")

    def verdict(self, axis, v, b):
        if b["act"] == "check":
            self.line(f"IF ABS({v})>{self.num(b['tol'])} GOTOF PROB_OLCU")
        else:
            a = f"$P_UIFR[{int(self.setup.get('wcs') or 54) - 53},{axis},TR]"
            self.line(f"{a}={a}+{v}")

    def probe_tool(self, t, change):
        if change:
            self.line(self.tool(t))
            self.line("M6")
        self.line("G90", self.wcs(), "D1")
        self.probed = True
    polar, square = ("TRANSMIT", "TRAFOOF"), ("DIAMOF", "DIAMON")
    tcp, tcp_off = "TRAORI", "TRAFOOF"

    def vector(self, d):
        return f"A3={d[0]} B3={d[1]} C3={d[2]}"

    def pick(self, t):
        self.line(self.tool(t), "D1")

    def change(self, t):
        if machine.of(self.mach()).get("b") and not self.mach().get("tcode"):
            self.line(self.tool(t))
            self.line("M6")
            self.line("D1")
        else:
            super().change(t)

    def height(self, t, p):
        self.line("G0", *self.xyz(p))

    def wait(self, s):
        return f"F{self.num(s, 2)}"

    def flat(self):
        if self.tilt_on:
            self.line("CYCLE800()")
            self.tilt_on = False

    def swivel(self):
        """The swivel cycle, axis by axis: X, then the new Y, then the new Z (mode 57)."""
        if self.plane and not self.tilt_on:
            self.line(self.wcs(), "D1")
            self.line(f"CYCLE800(0,\"\",0,57,{','.join(self.num(v) for v in (*self.plane['o'], *euler_xyz(self.plane['R'])))},0,0,0,-1)")
            self.tilt_on, self.mode = True, None

    def num(self, v, dec=None):
        t = super().num(v, dec).rstrip(".")
        return t or "0"

    def say(self, t):
        self.out.append(f"; {plain(t)[:70]}")

    def head(self):
        self.say(self.title())
        self.listing()
        self.modes()

    def modes(self):
        self.line("G18 G71 G90 G40 G95 G97 DIAMON" if self.turn else "G17 G71 G90 G40 G94 G60" if self.o.get("exact") else "G17 G71 G90 G40 G94 G64")

    def tool(self, t):
        return f'T="{word(t.get("name") or t["k"], 30)}"' if self.o.get("byname") else f"T{self.toolno(t)}"

    def home(self):
        if self.turn:  # to where the turret can turn freely, seen from the zero of the part
            b = self.res["box"]
            self.line("G0", f"X{self.num(2 * b[3] + 100)}", f"Z{self.num(self.zs * (b[5] + 100))}")
        else:
            self.line("G0 SUPA Z0 D0" if self.tilted and not self.table else "G0 G53 Z0 D0")
            self.flat()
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
        self.index() if self.table else self.swivel()
        self.at = [None] * 3
        self.line("" if self.tilt_on else self.wcs(), "D1")
        self.line(self.g("G0"), *self.xyz([p[0], p[1], 0])[:2], f"S{self.speed(op)}", self.spindle(op, t))
        self.at[2] = None
        self.line(*self.xyz(p), self.coolant(op))

    def begin_turn(self, op, t, p, change):
        if change:
            if any(q.startswith(("G1 ", "G0 ")) for q in self.out):
                self.home()
            self.change(t)
            self.leaning(op, t)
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
        if self.probed:
            for k, w in (("PROB_YOK", "PROB TEMAS ETMEDI"), ("PROB_OLCU", "OLCU TOLERANS DISINDA")):
                self.line(f'{k}: MSG("{w}")')
                self.line("G0 G53 Z0 D0")
                self.line("M0")
                self.line("M30")


class Heidenhain(ISO):
    name, ext, dec, tilts, reload = "Heidenhain", "h", 4, True, True
    tcp, tcp_off = "M128", "M129"

    def zero(self):
        return "TEZGAH"

    def step5(self, m, w, v):
        d = m[4:7] if m[0] == 5 else (0, 0, 1)
        self.line("LN", *self.xyz(m[1:4], True), *(k + self.num(q, 6) for k, q in zip(("TX", "TY", "TZ"), d)), "R0", self.feed(m[-1]))

    def probe_tool(self, t, change):
        if change:
            self.line(f"TOOL CALL {self.toolno(t)} Z")

    def probe_one(self, op, q, b):
        """The cycles position themselves. Heights are those of the middle of the ball, places those of the surface."""
        n, x, y, h = self.num, q["x"], q["y"], q["z"] + b["r"]
        ways = [f"Q320={n(max(0.0, q.get('near', b['near']) - 2))} ;SET-UP CLEARANCE", f"Q260={n(b['clear'])} ;CLEARANCE HEIGHT"]
        log, check = ["Q281=0 ;MEASURING LOG"], b["act"] == "check"
        stop = ["Q309=1 ;PGM STOP IF ERROR", "Q330=0 ;TOOL"]
        if q["k"] in ("bore", "boss"):
            a, d = q["k"] == "bore", q["d"]
            move = f"Q301={0 if a else 1} ;MOVE TO CLEARANCE"
            ring = [f"Q262={d:.4g} ;NOMINAL DIAMETER", "Q325=+0 ;STARTING ANGLE", "Q247=+90 ;STEPPING ANGLE", f"Q261={n(h)} ;MEASURING HEIGHT", *ways, move]
            if check:
                rows = [f"TCH PROBE {421 if a else 422} {'MEASURE HOLE' if a else 'MEAS. CIRCLE OUTSIDE'}", f"Q273={n(x)} ;CENTER IN 1ST AXIS", f"Q274={n(y)} ;CENTER IN 2ND AXIS", *ring,
                        f"{'Q275' if a else 'Q277'}={d + b['tol']:.4f} ;MAX. LIMIT", f"{'Q276' if a else 'Q278'}={d - b['tol']:.4f} ;MIN. LIMIT", f"Q279={b['tol']:.4g} ;TOLERANCE 1ST CENTER", f"Q280={b['tol']:.4g} ;TOLERANCE 2ND CENTER", *log, *stop, "Q423=4 ;NO. OF MEAS. POINTS", "Q365=1 ;TYPE OF TRAVERSE"]
            else:
                rows = [f"TCH PROBE {412 if a else 413} DATUM {'INSIDE' if a else 'OUTSIDE'} CIRCLE", f"Q321={n(x)} ;CENTER 1ST AXIS", f"Q322={n(y)} ;CENTER 2ND AXIS", *ring, "Q305=0 ;NO. IN TABLE", f"Q331={n(x)} ;DATUM", f"Q332={n(y)} ;DATUM", "Q303=+1 ;MEAS. VALUE TRANSFER",
                        "Q381=0 ;PROBE IN TS AXIS", "Q382=+0 ;1ST CO. FOR TS AXIS", "Q383=+0 ;2ND CO. FOR TS AXIS", "Q384=+0 ;3RD CO. FOR TS AXIS", "Q333=+0 ;DATUM", "Q423=4 ;NO. OF MEAS. POINTS"]
        else:
            axis = "xyz".index(q["k"])
            if axis < 2:
                x, y = (q["at"], y) if axis == 0 else (x, q["at"])
            place = [f"Q263={n(x)} ;1ST POINT 1ST AXIS", f"Q264={n(y)} ;1ST POINT 2ND AXIS"]
            if check:
                rows = ["TCH PROBE 427 MEASURE COORDINATE", *place, f"Q261={n(h if axis < 2 else q['at'])} ;MEASURING HEIGHT", ways[0], f"Q272={axis + 1} ;MEASURING AXIS", f"Q267={q['way']:+d} ;TRAVERSE DIRECTION", ways[1], *log, f"Q288={n(q['at'] + b['tol'])} ;MAX. LIMIT", f"Q289={n(q['at'] - b['tol'])} ;MIN. LIMIT", *stop]
            elif axis == 2:
                rows = ["TCH PROBE 417 DATUM IN TS AXIS", *place, f"Q294={n(q['at'])} ;1ST POINT 3RD AXIS", *ways, "Q305=0 ;NO. IN TABLE", f"Q333={n(q['at'])} ;DATUM", "Q303=+1 ;MEAS. VALUE TRANSFER"]
            else:
                rows = ["TCH PROBE 419 DATUM IN ONE AXIS", *place, f"Q261={n(h)} ;MEASURING HEIGHT", *ways, f"Q272={axis + 1} ;MEASURING AXIS", f"Q267={q['way']:+d} ;TRAVERSE DIRECTION", "Q305=0 ;NO. IN TABLE", f"Q333={n(q['at'])} ;DATUM", "Q303=+1 ;MEAS. VALUE TRANSFER"]
        self.line(rows[0] + " ~")
        self.out += [f"    {v}{' ~' if i < len(rows) - 2 else ''}" for i, v in enumerate(rows[1:])]

    def probe_end(self, b):
        pass

    def home(self):
        self.line("L Z+0 R0 FMAX M91")
        self.at = [None] * 3

    def index(self):
        if (self.tilted or self.moved_to is not None) and self.moved_to != self.angle4:
            self.line("L", f"{self.axis4()}{self.num(-self.angle4 if self.mach().get('rev') else self.angle4, 3)}", "R0 FMAX")
            self.moved_to = self.angle4

    def flat(self):
        if self.tilt_on:
            self.line("PLANE RESET STAY")
            self.line("TRANS DATUM AXIS X+0 Y+0 Z+0")
            self.tilt_on = False

    def swivel(self):
        """The origin first, then the spatial angles: about the X, Y and Z of the clamping, in this order."""
        if self.plane and not self.tilt_on:
            self.line("TRANS DATUM AXIS", *(k + self.num(v) for k, v in zip("XYZ", self.plane["o"])))
            self.line("PLANE SPATIAL", *(k + self.num(v) for k, v in zip(("SPA", "SPB", "SPC"), spatial(self.plane["R"]))), "TURN FMAX")
            self.tilt_on = True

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
        self.modes()

    def modes(self):
        if self.tilted and not self.table:
            self.line("PLANE RESET STAY")

    def begin(self, op, t, r, change, nxt):
        p = self.first(r)
        if self.tilt_on and change:  # another tool for the same plane: away and level first
            self.home()
            self.flat()
        self.line(f"TOOL CALL {self.toolno(t)} Z S{self.speed(op)}")
        if change and nxt and self.o.get("pre"):
            self.line(f"TOOL DEF {self.toolno(nxt)}")
        self.index() if self.table else self.swivel()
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
        if self.tilted:
            self.home()
            if self.tilt_on:
                self.line("PLANE RESET TURN FMAX")
                self.line("TRANS DATUM AXIS X+0 Y+0 Z+0")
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


# ---------- angles of a tilted plane, in degrees, from its axes as the columns of R ----------
def deg(*a):
    return tuple(round(math.degrees(v), 5) + 0.0 for v in a)


def euler_zxz(R):
    """R = Rz(I) Rx(J) Rz(K): the angles of G68.2"""
    j = math.acos(max(-1.0, min(1.0, R[2][2])))
    if math.sin(j) < 1e-7:  # facing up or down: one turn is enough
        return deg(math.atan2(R[1][0], R[0][0]), j, 0.0)
    return deg(math.atan2(R[0][2], -R[1][2]), j, math.atan2(R[2][0], R[2][1]))


def euler_xyz(R):
    """R = Rx(A) Ry(B) Rz(C)"""
    b = math.asin(max(-1.0, min(1.0, R[0][2])))
    if math.cos(b) < 1e-7:
        return deg(math.atan2(R[2][1], R[1][1]), b, 0.0)
    return deg(math.atan2(-R[1][2], R[2][2]), b, math.atan2(-R[0][1], R[0][0]))


def spatial(R):
    """R = Rz(C) Ry(B) Rx(A)"""
    b = math.asin(max(-1.0, min(1.0, -R[2][0])))
    if math.cos(b) < 1e-7:
        return deg(math.atan2(-R[1][2], R[1][1]), b, 0.0)
    return deg(math.atan2(R[2][1], R[2][2]), b, math.atan2(R[1][0], R[0][0]))


POSTS = {"iso": ISO, "fanuc": Fanuc, "mazak": Mazak, "siemens": Siemens, "heidenhain": Heidenhain, "linuxcnc": Linux, "grbl": Grbl}


LATE = ("tfinish", "borefin", "groove", "fgroove", "thread", "tback", "contour", "parallel", "waterline", "five", "chamfer", "engrave")  # as in cam.js


def late(op):
    """Finishing, which waits for the end of the clamping"""
    return op["k"] in LATE or op["k"] in ("drill", "tdrill") and op.get("cycle") in ("ream", "bore")


def ordered(ops, turn):
    """The operations of a clamping, [(operation, its path, its plane, whether its direction is finished at once)], as they are run. Whatever is milled comes before the part is
    cut off; on a lathe all roughing, turned and milled, comes before the finishing (machining() in cam.js); a direction
    that would bend the part too far once the others have opened it is finished at once instead"""
    mixed = turn and any(q[2] and not late(q[0]) for q in ops) and any(not q[2] and late(q[0]) for q in ops)
    return sorted(ops, key=lambda q: 2 if q[0]["k"] == "partoff" else int(mixed and late(q[0]) and not (q[2] and any(q[3:]))))


def milled(tilted):
    return any(not o.get("off") for q in tilted for o in q[0]["ops"])


HOLDS = {"vise": "Mengene", "soft": "Bicimli yumusak cene", "nest": "Yuvali plaka", "clamp": "Tabla ve pabuc", "vblock": "V yatagi", "vac": "Vakum tablasi", "mag": "Miknatisli tabla",
         "vise2": "Cift mengene", "side": "Tablaya yandan sikma", "angle": "Kosebent ve sikma koprusu", "frame": "Iki parcali baglama kalibi",
         "chuck": "Ayna, yumusak ayak", "pie": "Ayna, bicimli genis ayak", "arbor": "Genisleyen malafa", "collet": "Pens"}


def flipped(a, b):
    """Whether the part is turned end for end between two clampings (or laid on its side)"""
    return (a.get("dir") or {"std": "XY"}) == (b.get("dir") or {"std": "XY"}) and bool(a.get("flip")) != bool(b.get("flip"))


def chained(parts, notes):
    """[(part, the clampings that go on in its program)]: one clamping after the other on the same machine, with a stop between them"""
    out, last = [], {}
    for q in parts:
        s, group = q[0], last.get(q[0].get("from"))
        if group and group[0][0].get("kind") == s.get("kind") and len(q) == 3:
            group[1].append(q)
        else:
            if group:
                notes.append(f"{s.get('name')} ayrı bir programdır: {group[0][0].get('name')} programı bitince parçayı çevirip yeniden bağlayın, sıfırını ölçün, sonra bunu çalıştırın")
            group = (q, [])
            out.append(group)
        last[s.get("id")] = group
    return out


def after_turning(cam, s, r, tilted, i, notes):
    """What a Mazatrol turning program leaves open, as a program of its own: milling, then cutting the part off.
    Its zero is the one of the Mazatrol program, the finished face."""
    if not milled(tilted):
        return []
    dz = float(r["job"].part_top)
    low = lambda m: m if m[0] == "comp" else [*m[:3], m[3] - dz, *m[4:]]  # noqa: E731
    off = [o for o in s["ops"] if o["k"] == "partoff" and not o.get("off")]
    box = [v - dz * (j in (2, 5)) for j, v in enumerate(r["box"])]
    res = {**r, "box": box, "ops": {o["id"]: {**r["ops"][o["id"]], "moves": [low(m) for m in r["ops"][o["id"]]["moves"]]} for o in off}}
    turned = [(q, a, {**p, "o": [p["o"][0], p["o"][1], p["o"][2] - dz]}) for q, a, p in tilted]
    c = Mazak({**cam, "prog": {**(cam.get("prog") or {}), "no": int((cam.get("prog") or {}).get("no") or 1000) + 1 + i}}, {**s, "ops": off}, res, turned)
    t = c.write()
    notes += [q for q in c.notes if q not in notes]
    name = f"{stem(cam, s, 26)}_FREZE.eia"
    notes.append(f"{name}: Mazatrol programından sonra çalışacak ayrı EIA programı ({', '.join(q[0].get('name') or '' for q in tilted if milled([q]))}{', parçayı kesme' if off else ''}). Sıfırı (G{int(s.get('wcs') or 54)}) parçanın bitmiş alnıdır; tezgahta oraya ayarlayın. Parça iki program arasında aynadan çıkarılmaz")
    return [{"name": name, "text": t}]


def write(cam, parts):
    """[(setup, computed paths, [(tilted setup, its paths, its plane)])] → {files: [{name, text}], notes}"""
    k, files, notes = cam.get("post") or "fanuc", [], []
    if k in ("pbq", "mazatrol") and any(len(q) > 3 for q in parts):
        parts = [t for q in parts for t in (q[:3], *q[3:])]
        notes.append("Parça aktarma Mazatrol çıktısına yazılmadı; ikinci iş milinin işlemleri ayrı dosyada")
    if k in ("pbq", "mazatrol"):  # a program of its own for each clamping: its end is the stop
        names = {q[0].get("id"): q[0].get("name") for q in parts}
        notes += [f"{names[q[0]['from']]} programı (varsa freze programıyla birlikte) bitince DURUN: parçayı çevirip {q[0].get('name')} için yeniden bağlayın, sıfırını ölçün, sonra onun programını çalıştırın" for q in parts if q[0].get("from") in names]
    if k == "pbq":
        for i, (s, r, tilted) in enumerate(parts):
            data, more = pbq.write(cam, s, r, r["job"], milled(tilted))
            files.append({"name": f"{stem(cam, s, 28)}.PBQ", "text": pbq.read(data)[0], "data": base64.b64encode(data).decode()})
            notes += [q for q in more if q not in notes]
            files += after_turning(cam, s, r, tilted, i, notes)
        return {"files": files, "notes": notes}
    if k == "mazatrol":
        for i, (s, r, tilted) in enumerate(parts):
            t, more = mazatrol.write(cam, s, r, r["job"], milled(tilted))
            files.append({"name": f"{stem(cam, s)}_mazatrol.txt", "text": t})
            notes += [q for q in more if q not in notes]
            files += after_turning(cam, s, r, tilted, i, notes)
        return {"files": files, "notes": notes}
    if k not in POSTS:
        raise ValueError(f"Bilinmeyen kumanda: {k}")
    for i, ((s, r, tilted, *second), later) in enumerate(chained(parts, notes)):
        c = POSTS[k]({**cam, "prog": {**(cam.get("prog") or {}), "no": int((cam.get("prog") or {}).get("no") or 1000) + i}}, s, r, tilted)
        c.second, c.later = second[0] if second else None, later
        if c.turn and k == "grbl":
            raise ValueError("GRBL çıktısı yalnızca freze için")
        t = c.write()
        files.append({"name": f"{stem(cam, {**s, 'name': f'{len(later) + 1} BAGLAMA'} if later else s)}.{c.ext}", "text": t})
        notes += [q for q in c.notes if q not in notes]
    return {"files": files, "notes": notes}


__all__ = ["POSTS", "lathe", "write"]
