"""A tool path while it is made. Moves are short lists, in the coordinates of the setup:

[0, x, y, z]                  rapid
[1, x, y, z, f]               straight at feed f (mm/min; mm/turn when turning)
[2 | 3, x, y, z, cx, cy, f]   arc clockwise | counter-clockwise around (cx, cy)
                              in turning x is a radius, y is 0, and the arc is seen with z to the right and x up: [.., cx, cz, f]
["comp", 41 | 42 | 40]        radius compensation in the control, before the next straight move
["thread", x, y, z, pitch]    straight in step with the spindle
"""
import math

import numpy as np

from .geom import FINE, LineString, fit

R3 = lambda v: round(float(v), 4) + 0.0  # noqa: E731


class Path:
    def __init__(self, clear, gap=1.0):
        self.moves, self.clear, self.gap, self.notes, self.cycle = [], float(clear), float(gap), [], None
        self.short = None  # {holder, shank}: by how much the tool is too short for where it goes
        self.probe = None  # what a touch probe measures, see probe.py
        self.cleared = []  # [(z, region)]: nothing is left above z there

    @property
    def at(self):
        for m in reversed(self.moves):
            if not isinstance(m[0], str) or m[0] == "thread":
                return tuple(m[1:4])
        return None

    def note(self, text):
        if text not in self.notes:
            self.notes.append(text)

    def rapid(self, x=None, y=None, z=None):
        a = self.at or (x, y, self.clear)
        q = [0, *(R3(v if v is not None else a[i]) for i, v in enumerate((x, y, z)))]
        if self.at is None or tuple(q[1:]) != self.at:
            self.moves.append(q)

    def feed(self, x, y, z, f):
        q = (R3(x), R3(y), R3(z))
        if q != self.at:
            self.moves.append([1, *q, round(f, 4)])

    def arc(self, turn, x, y, z, cx, cy, f):
        self.moves.append([3 if turn > 0 else 2, R3(x), R3(y), R3(z), R3(cx), R3(cy), round(f, 4)])

    def comp(self, g):
        self.moves.append(["comp", g])

    def up(self):
        if self.at and self.at[2] < self.clear:
            self.rapid(z=self.clear)

    def over(self, x, y, z=None):
        """In the air to above a place, then down to z."""
        if self.at is None:
            self.moves.append([0, R3(x), R3(y), self.clear])
        elif math.dist(self.at[:2], (x, y)) > 1e-4:
            self.up()
            self.rapid(x, y)
        if z is not None and z < self.at[2]:
            self.rapid(z=z)

    def follow(self, P, z, f, z0=None):
        """Along points at height z; from z0 at their start evenly down to z when z0 is given."""
        P = np.asarray(P, float)[:, :2]
        if len(P) < 2:
            return
        segs, a, S = fit(P), tuple(P[0]), []
        for s in segs:
            if s[0] == "l":
                S.append(math.dist(a, s[1]))
            else:
                r = math.dist(a, s[2])
                t = (math.atan2(s[1][1] - s[2][1], s[1][0] - s[2][0]) - math.atan2(a[1] - s[2][1], a[0] - s[2][0])) * s[3] % (2 * math.pi)
                S.append(r * t)
            a = s[1]
        T, run = sum(S) or 1, 0.0
        for s, L in zip(segs, S):
            run += L
            h = z if z0 is None else z0 + (z - z0) * run / T
            if s[0] == "l":
                self.feed(*s[1], h, f)
            else:
                self.arc(s[3], *s[1], h, *s[2], f)

    def ramp(self, line, z0, z, f, angle=3.0):
        """Down into the material along a line, never steeper than angle. Ends at the start of the line at height z."""
        L, down = line.length, z0 - z
        if down <= 1e-6:
            return
        need = down / math.tan(math.radians(angle))
        if line.is_ring or math.dist(line.coords[0], line.coords[-1]) < 1e-6:
            n = math.ceil(need / L - 1e-9)
            if n > 40:
                self.note("Takım dar bir yerde neredeyse dik dalıyor; ortadan kesen takım kullanın")
                n = 40
            for i in range(n):
                self.follow(line.coords, z0 - down * (i + 1) / n, f, z0 - down * i / n)
            return
        go = min(L, max(need / 2, min(L, 2.0)))  # there and back along the first stretch
        n = max(1, math.ceil(need / (2 * go)))
        if n > 40:
            self.note("Takım dar bir yerde neredeyse dik dalıyor; ortadan kesen takım kullanın")
            n = 40
        P = cut(line, go)
        for i in range(n):
            a, b = z0 - down * i / n, z0 - down * (i + 1) / n
            self.follow(P, (a + b) / 2, f, a)
            self.follow(P[::-1], b, f, (a + b) / 2)

    def surface(self, P, f):
        for p in P:
            self.feed(*p, f)

    def end(self):
        self.up()
        return self


def cut(line, d):
    """The first stretch of a line, as points."""
    C, run, out = list(line.coords), 0.0, [line.coords[0]]
    for a, b in zip(C, C[1:]):
        s = math.dist(a, b)
        if run + s >= d - 1e-9:
            out.append(line.interpolate(d).coords[0])
            break
        out.append(b)
        run += s
    return np.array(out, float)


def lathe(m, a):
    """An arc of a turning path and its start as if it lay in the plane of a mill: z to the right, x up."""
    return [m[0], m[3], m[1], 0.0, m[5], m[4], m[6]], (a[2], a[0], 0.0)


def arc_points(m, a, turning=False, chord=0.02):
    """The points of an arc move that starts at a, without the first."""
    if turning:
        return [(q[1], 0.0, q[0]) for q in arc_points(*lathe(m, a), chord=chord)]
    turn, (x, y, z, cx, cy) = (1 if m[0] == 3 else -1), m[1:6]
    r = math.dist(a[:2], (cx, cy))
    t0 = math.atan2(a[1] - cy, a[0] - cx)
    s = (math.atan2(y - cy, x - cx) - t0) * turn % (2 * math.pi)
    if s < 1e-9:
        s = 2 * math.pi
    n = max(2, math.ceil(s / max(0.05, 2 * math.acos(max(-1.0, 1 - chord / max(r, chord))))))
    return [(cx + r * math.cos(t0 + turn * s * i / n), cy + r * math.sin(t0 + turn * s * i / n), a[2] + (z - a[2]) * i / n) for i in range(1, n)] + [(x, y, z)]


def arc_length(m, a, turning=False):
    if turning:
        m, a = lathe(m, a)
    r = math.dist(a[:2], m[4:6])
    s = (math.atan2(m[2] - m[5], m[1] - m[4]) - math.atan2(a[1] - m[5], a[0] - m[4])) * (1 if m[0] == 3 else -1) % (2 * math.pi) or 2 * math.pi
    return math.hypot(r * s, m[3] - a[2])


__all__ = ["FINE", "LineString", "Path", "arc_length", "arc_points", "cut"]
