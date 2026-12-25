"""Milling on a lathe: how the paths of a milling direction become moves of the C, Y and B axes. Mixed into the controls of post.py.

Three ways, by what the machine has:
  B axis:        the tilted plane of the control (G68.2 with G53.1, or CYCLE800), values of X as radius while it is on
  C and Y axis:  the spindle turns the side to the tool and stops; X, Y, Z move as they are
  C axis only:   on the face with polar coordinates (G12.1, TRANSMIT); on the side only along the axis (Y stays 0)"""
import math

import numpy as np

from . import machine


def moved(r, M, v):
    """The result of an operation in other coordinates: M: rotation, v: the new place of the origin"""
    put = lambda p: [float(q) for q in M @ np.array(p, float) + v]  # noqa: E731
    out = []
    for m in r["moves"]:
        if m[0] == "comp":
            out.append(m)
        elif m[0] in (2, 3):
            c = put([m[4], m[5], m[3]])
            out.append([m[0], *put(m[1:4]), c[0], c[1], m[6]])
        elif m[0] == 5:
            out.append([5, *put(m[1:4]), *(float(q) for q in M @ np.array(m[4:7], float)), m[7]])
        else:
            out.append([m[0], *put(m[1:4]), *m[4:]])
    c = r.get("cycle")
    if c and c.get("pts"):
        pts = []
        for x, y, top, z in c["pts"]:
            a, b = put([x, y, top]), put([x, y, z])
            pts.append([a[0], a[1], a[2], b[2]])
        c = {**c, "pts": pts, "clear": c["clear"] + float(v[2])}
    return {**r, "moves": out, "cycle": c}


class MillTurn:
    polar, square = ("G12.1", "G13.1"), ("G10.9 X0", "G10.9 X1")  # polar coordinates on and off; X as radius and as diameter

    def mach(self):
        return self.cam.get("mach") or {}

    def change(self, t):
        """The words that bring a tool on a lathe or a multitasking machine."""
        own = self.mach().get("tcode")
        if own:
            self.line(own.replace("{tt}", f"{self.toolno(t):02d}").replace("{t}", str(self.toolno(t))))
        elif machine.of(self.mach()).get("b"):
            self.line(f"T{self.toolno(t)} M6")
        else:
            self.pick(t)

    def leaning(self, op, t):
        """The B axis for a turning tool: across the spindle outside, along it for holes."""
        if machine.of(self.mach()).get("b"):
            along = op["k"] in ("tdrill", "bore", "borefin", "fgroove") or op.get("inside")
            b = t.get("b")
            self.line("G0", f"B{self.num(0 if along else 90)}" if b in (None, "") else f"B{self.num(b)}")
            self.note("B ekseni: 0° takım mil ekseni boyunca, 90° dik kabul edildi. Tezgahınızda yön ters ise takımın B açısını Takımlar penceresinden yazın")

    def spindle_turn(self, a):
        return self.angle.format(self.num(a, 3))

    def milled(self, op, t, r, plane, change):
        """One milling operation of a direction that hangs on a turning setup."""
        M = machine.of(self.mach())
        if not M.get("l"):
            raise ValueError("Tornada frezeleme için Tezgah penceresinden tezgah türünü seçin (C eksenli torna, C ve Y eksenli torna veya çok görevli tezgah)")
        if op["k"] == "tap" or (op["k"] == "drill" and op.get("cycle") == "tap" and not (M.get("tilt") and self.tilts)):
            raise ValueError(f"{op.get('name')}: canlı takımla kılavuz bu tezgah türünde yazılamıyor; delikleri delin, dişi ayrı çekin")
        on, cw, stop, off = self.codes()
        self.note(f"Canlı takım kodları ({', '.join(q for q in (on, cw, stop, off) if q)}) tezgah üreticisine göre değişir; Tezgah penceresinden kendi kodlarınızı yazın")
        R, o = np.array(plane["R"], float), np.array(plane["o"], float)
        five = any(m[0] == 5 for m in r["moves"])
        self.turn_text(True)
        if change:
            self.home()
            self.change(t)
        self.line("M5")
        self.line(self.wcs(), self.minute)
        self.line(on)
        spin = cw.replace("{s}", str(self.speed(op)))
        if M.get("tilt"):
            if not self.tilts:
                raise ValueError(f"{self.name} çıktısında B eksenli frezeleme yok. Fanuc, Mazak veya Siemens seçin")
            self.tilted_mill(op, t, r, plane, spin, five)
        else:
            c, across = machine.swung(R[:, 2])[0], abs(R[2, 2]) < 0.5
            if op["k"] == "drill" and not across:
                r = moved(r, R, o)
                self.holes_c(op, r, spin)
            else:
                a = math.radians(c)
                turn = np.array([[math.cos(a), math.sin(a), 0], [-math.sin(a), math.cos(a), 0], [0, 0, 1]])
                self.direct(op, r, turn @ R, turn @ o, c, across, spin, M.get("y"))
        self.line("M9" if op.get("cool") != "off" else "")
        self.line(stop)
        self.line(off)
        self.line(self.turnwise)
        self.turn_text(True)
        self.at, self.mode, self.fnow = [None] * 3, None, None

    def turn_text(self, on):
        self.turn = on

    # ---------- B axis ----------
    def tilted_mill(self, op, t, r, plane, spin, five):
        self.line(self.square[0])
        self.turn_text(False)
        self.plane, self.tilt_on = plane, False
        c, b = machine.swung(np.array(plane["R"])[:, 2])
        self.say(f"B{b:.4g} C{c:.4g}")
        self.line("G17")
        self.swivel()
        p = self.first(r)
        self.at = [None] * 3
        self.line("G0", *self.xyz([p[0], p[1], 0], True)[:2])
        self.at[2] = None
        self.line(spin, self.coolant(op))
        self.height(t, p)
        canned, self.canned = self.canned, (r.get("cycle") or {}).get("k") == "tap"
        if five:
            self.leant(op, t, r, plane)
        else:
            self.body(op, t, r)
        self.canned = canned
        self.flat()
        self.line("G18")
        self.line(self.square[1])
        self.plane = None

    def height(self, t, p):
        self.line("G0", f"G43 H{self.toolno(t)}", *self.xyz(p))

    # ---------- C and Y axis ----------
    def direct(self, op, r, R, o, c, across, spin, has_y):
        """Moves in the axes of the machine. R, o: from the milling direction to the machine after the spindle has turned."""
        P = [m for m in r["moves"] if m[0] != "comp"]
        at = lambda m, i=1: R @ np.array(m[i:i + 3], float) + o  # noqa: E731
        n, polar = self.num, not across and not has_y
        if across and not has_y and any(abs(at(m)[1]) > 2e-3 for m in P):
            raise ValueError(f"{op.get('name')}: bu yol Y ekseni ister. Tezgahta Y ekseni yoksa çevreden yalnızca eksen boyunca giden kanallar ve eksene bakan delikler işlenir")
        q = at(P[0])
        if across:
            self.line("G0", self.spindle_turn(c))
            self.line(spin, self.coolant(op))
            self.line("G19")
            self.line("G0", f"Z{n(q[2])}", f"Y{n(q[1])}" if has_y else "")
            self.line("G0", f"X{n(2 * q[0])}")
        elif not polar:
            self.line("G0", self.spindle_turn(c))
            self.line(spin, self.coolant(op))
            self.line("G17")
            self.line("G0", f"Z{n(q[2])}")
            self.line("G0", f"X{n(2 * q[0])}", f"Y{n(q[1])}")
        else:
            self.line("G0", f"Z{n(q[2])}")
            self.line("G0", f"X{n(2 * max(math.hypot(q[0], q[1]), 1.0))}", self.spindle_turn(0))
            self.line(spin, self.coolant(op))
            self.line(self.polar[0])
            self.note("Alında frezeleme kutupsal koordinatla yazıldı (X çap, C milimetre). İlerleme mil ekseninin yakınında C ekseninin hızını aşabilir; ilk denemede izleyin")
        fast = int(float(self.mach().get("fmax") or 5000))
        second = lambda p: f"{'C' if polar and self.polar[0].startswith('G') else 'Y'}{n(p[1])}"  # noqa: E731
        last, f0 = [None if polar else round(v, self.dec) for v in q], None
        x = (lambda v: n(v)) if polar and not self.polar[0].startswith("G") else (lambda v: n(2 * v))
        for m in P if polar else P[1:]:
            p = at(m)
            now = [round(v, self.dec) for v in p]
            w = [k for k, a, b in ((f"X{x(p[0])}", now[0], last[0]), (second(p), now[1], last[1]), (f"Z{n(p[2])}", now[2], last[2])) if a != b]
            if m[0] in (2, 3):
                k = at([0, m[4], m[5], m[3]])
                ij = f"J{n(k[1] - last[1])} K{n(k[2] - last[2])}" if across else f"I{n(k[0] - last[0])} J{n(k[1] - last[1])}"
                w = [f"X{x(p[0])}", second(p), f"Z{n(p[2])}"]
                w = [q for i, q in enumerate(w) if i != (0 if across else 2) or now[i] != last[i]]
                f = f"F{n(m[6], 1)}"
                self.line(f"G{m[0]}", *w, ij, f if f != f0 else "")
                f0 = f
            elif w:
                f = f"F{fast if m[0] == 0 else n(m[4], 1)}" if m[0] != 0 or polar else ""
                self.line("G1" if m[0] != 0 or polar else "G0", *w, f if f != f0 else "")
                f0 = f or f0
            last = now
        self.line(self.polar[1] if polar else "G18")

    def holes_c(self, op, r, spin):
        """Holes in the face: each turned to the tool by the C axis."""
        self.line(spin, self.coolant(op))
        self.by_c(op, r)

    # ---------- a table that turns (4 axes) ----------
    def tabled(self, r, plane):
        """The moves of a tilted setup after the table has turned: (the result, the angle)"""
        m = self.mach()
        a = machine.turned(m, np.array(plane["R"])[:, 2])
        S, c = machine.spun(m, a), np.array([float(m.get(k) or 0) for k in ("cx", "cy", "cz")])
        return moved(r, S @ np.array(plane["R"]), S @ (np.array(plane["o"]) - c) + c), a

    # ---------- a turning axis together with the others ----------
    def around(self, moves, split, across, angle, along):
        """Moves of a tool that points at an axis: (height, angle, place along the axis) of every place. A degree counts as a
        millimetre in the feed of the control, so the feed is written for each block."""
        last, a0, f0 = None, None, None
        for m in moves:
            h, a, s = split(m[1:4])
            a = a if a0 is None else a + 2 * math.pi * round((a0 - a) / (2 * math.pi))
            now = (round(h, self.dec), round(math.degrees(a), 3), round(s, self.dec))
            w = [t.format(self.num(v, d)) for t, v, d, i in ((across, now[0], None, 0), (angle, now[1] % 360 if "DC" in angle else now[1], 3, 1), (along, now[2], None, 2)) if last is None or now[i] != last[i]]
            if last is None:
                self.line("G0", *w[1:])
                self.line("G0", w[0])
            elif w and m[0] == 0:
                self.line("G0", *w)
            elif w:
                k = 2 if across.startswith("X") else 1
                real = math.dist(m[1:4], old)
                told = math.sqrt(((now[0] - last[0]) / k) ** 2 + (now[1] - last[1]) ** 2 + (now[2] - last[2]) ** 2)
                f = f"F{self.num(min(m[4] * (told / real if real > 1e-6 else 1), 20000), 1)}"
                self.line("G1", *w, f if f != f0 else "")
                f0 = f
            last, a0, old = now, a, m[1:4]

    def about(self, op, t, r, change, nxt):
        """The same on a mill with a table that turns."""
        if not self.table:
            raise ValueError(f"{op.get('name')}: parçanın çevresinde dönen yol 4 eksen freze ister")
        if self.name in ("Heidenhain",):
            raise ValueError("Heidenhain çıktısında döner eksenli sürekli yol yok; Fanuc, Mazak, Siemens veya ISO seçin")
        m, ax = self.mach(), machine.rotary(self.mach())
        c = [float(m.get(k) or 0) for k in ("cx", "cy", "cz")]
        way = -1 if m.get("rev") else 1

        def split(p):
            q = [a - b for a, b in zip(p, c)]
            return (math.hypot(q[1], q[2]) + c[2], way * math.atan2(-q[1], q[2]), p[0]) if ax == 0 else (math.hypot(q[0], q[2]) + c[2], way * math.atan2(q[0], q[2]), p[1])
        if change:
            self.home()
            self.line(self.tool(t) if hasattr(self, "tool") else f"T{self.toolno(t)} M6")
            if hasattr(self, "tool"):
                self.line("M6")
        self.line("" if hasattr(self, "tool") else "G90", self.wcs(), "G0", f"{'YX'[ax]}{self.num(c[1 - ax])}", f"S{self.speed(op)}", self.spindle(op, t), self.coolant(op))
        if change:
            self.at = [0.0, 0.0, None]
            self.height(t, [0.0, 0.0, self.res["box"][5] + 50])
        self.note(f"{'AB'[ax]} ekseni birden çok tur döner. Kumandada bu eksen 360°'de sıfırlanan (rollover) ayarda olmalı, yoksa sonda bütün turları geri sarar")
        self.around(r["moves"], split, "Z{}", "AB"[ax] + "{}", "XY"[ax] + "{}")
        self.moved_to, self.at, self.mode, self.fnow = None, [None] * 3, None, None
        self.home()
        self.angle4 = 0.0
        self.line("G0", f"{'AB'[ax]}0.")
        self.moved_to = 0.0
        self.stop(op, False)

    # ---------- five axes at once ----------
    tcp, tcp_off = "G43.5 H{t}", "G49"

    def leant(self, op, t, r, plane):
        """The tip of the tool is led, and its direction given as a vector in the coordinates of the part."""
        if self.tilt_on:
            r = moved(r, np.array(plane["R"]), np.array(plane["o"]))
            self.flat()
        self.note("Aynı anda 5 eksen yol, kumandada takım ucu takibi (TCP) seçeneğini ister. Eksen sınırlarını ve tutucuyu ilk seferde parçasız ve yavaş denetleyin")
        self.line(self.tcp.format(t=self.toolno(t)))
        self.at, self.mode, self.fnow, d0 = [None] * 3, None, None, None
        for m in r["moves"]:
            if m[0] == 0:
                self.rapid(m[1:4], None)
                continue
            d = [self.num(v, 6) for v in m[4:7]] if m[0] == 5 else None
            w = self.xyz(m[1:4])
            v = self.vector(d) if d and d != d0 else ""
            if w or v:
                self.step5(m, w, v)
            d0 = d or d0
        self.line(self.tcp_off)
        if self.setup.get("kind") != "turn":
            self.home()
        self.moved = True

    def step5(self, m, w, v):
        self.line(self.g("G1"), *w, v, self.feed(m[-1]))

    def vector(self, d):
        return f"I{d[0]} J{d[1]} K{d[2]}"
