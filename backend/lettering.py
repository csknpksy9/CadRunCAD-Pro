"""Letters as closed curves, so that a text of a sketch can be raised or cut."""
import math
import sys
from functools import lru_cache
from pathlib import Path

import cadquery as cq
from OCP.BRep import BRep_Tool
from OCP.Geom import Geom_TrimmedCurve
from OCP.GeomConvert import GeomConvert
from fontTools.pens.basePen import decomposeQuadraticSegment
from fontTools.pens.recordingPen import DecomposingRecordingPen
from fontTools.ttLib import TTFont

HERE = Path(getattr(sys, "_MEIPASS", Path(__file__).resolve().parent.parent / "frontend" / "src"))
FILES = {"osifont": "osifont.ttf", "Liberation Sans": "LiberationSans-Regular.ttf", "Liberation Serif": "LiberationSerif-Regular.ttf"}
CAPS = {"osifont": 1510 / 2048, "Liberation Sans": 1409 / 2048, "Liberation Serif": 1341 / 2048}  # as in frontend/src/cad/font.js


@lru_cache(8)
def font(name):
    f = TTFont(HERE / "fonts" / FILES[name])
    return f.getGlyphSet(), f.getBestCmap(), f["head"].unitsPerEm


@lru_cache(2000)
def glyph(name, ch):
    """(advance, [curve]) in units of the font size: a curve is its control points, two or three of them."""
    glyphs, cmap, em = font(name)
    g = cmap.get(ord(ch)) or cmap.get(ord("?"))
    if g is None:
        return 0.6, []
    pen, rings, out, at, start = DecomposingRecordingPen(glyphs), [], [], None, None
    glyphs[g].draw(pen)
    P = lambda q: (q[0] / em, q[1] / em)  # noqa: E731

    def go(*pts):
        nonlocal at
        if math.dist(at, pts[-1]) > 1e-7:
            out.append((at, *pts))
        at = pts[-1]

    for op, args in pen.value:
        if op == "moveTo":
            at = start = P(args[0])
        elif op == "lineTo":
            go(P(args[0]))
        elif op == "qCurveTo":
            if args[-1] is None:  # a contour without a point on the curve
                a, b = args[0], args[-2]
                at = start = P(((a[0] + b[0]) / 2, (a[1] + b[1]) / 2))
                args = (*args[:-1], (start[0] * em, start[1] * em))
            for c, e in decomposeQuadraticSegment(args) if len(args) > 1 else [(None, args[0])]:
                go(*((P(c),) if c else ()), P(e))
        elif op == "curveTo":
            go(*map(P, args))
        elif op in ("closePath", "endPath") and start:
            go(start)
            if out:
                rings.append(out)
                out = []
    return glyphs[g].width / em, [c for r in merged(rings) for c in r]


def merged(rings):
    """Contours that run into each other, such as a letter and its cedilla, as one."""
    if len(rings) < 2:
        return rings
    faces = [cq.Face.makeFromWires(cq.Wire.assembleEdges([edge(c) for c in r])) for r in rings]
    left, out = list(range(len(rings))), []
    while left:
        i = left.pop(0)
        f, joined = faces[i], False
        for j in list(left):
            both = f.intersect(faces[j])
            a = both.Area() if both else 0
            if 1e-9 < a < min(f.Area(), faces[j].Area()) - 1e-9:  # neither apart nor one within the other
                f, joined = f.fuse(faces[j]), True
                left.remove(j)
        if joined:  # the rim: edges with a face on one side only
            E = [e for q in f.Faces() for e in q.Edges()]
            out.append([poles(e) for e in E if sum(e.isSame(o) for o in E) == 1])
        else:
            out.append(rings[i])
    return out


def edge(c):
    V = [cq.Vector(*q, 0) for q in c]
    return cq.Edge.makeLine(*V) if len(V) == 2 else cq.Edge.makeBezier(V)


def poles(e):
    """The control points of an edge, whose curve is a line or a piece of a parabola or cubic."""
    if e.geomType() == "LINE":
        a, b = e.positionAt(0), e.positionAt(1)
        return (a.x, a.y), (b.x, b.y)
    g = GeomConvert.CurveToBSplineCurve_s(Geom_TrimmedCurve(BRep_Tool.Curve_s(e.wrapped, 0.0, 0.0), *e._bounds()))
    return tuple((g.Pole(i).X(), g.Pole(i).Y()) for i in range(1, g.NbPoles() + 1))


def curves(t):
    """The outlines of a text {id, p, h, rot, s, font, align, wf} as curves of a sketch."""
    name = t.get("font") if t.get("font") in FILES else "osifont"
    size, wf, rot = float(t["h"]) / CAPS[name], float(t.get("wf") or 1), float(t.get("rot") or 0)
    co, si, out, n = math.cos(rot), math.sin(rot), [], 0
    for row, line in enumerate(str(t["s"]).split("\n")):
        width = sum(glyph(name, ch)[0] for ch in line) * size * wf
        x, y = {"center": -width / 2, "right": -width}.get(t.get("align"), 0.0), -row * float(t["h"]) * 5 / 3
        for ch in line:
            adv, L = glyph(name, ch)
            for pts in L:
                Q = [(x + u * size * wf, y + v * size) for u, v in pts]
                Q = [[t["p"][0] + u * co - v * si, t["p"][1] + u * si + v * co] for u, v in Q]
                c = {"t": "line", "p1": Q[0], "p2": Q[1]} if len(Q) == 2 else {"t": "nurbs", "deg": len(Q) - 1, "cv": Q, "kn": [0] * len(Q) + [1] * len(Q)}
                out.append({"id": f"{t['id']}.{n}", **c})
                n += 1
            x += adv * size * wf
    if not out:
        raise ValueError("Yazı boş")
    return out
