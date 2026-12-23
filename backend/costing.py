"""What a cost estimate needs to know about each body: its size, surface, holes, sides to be worked on, sheet and bar data.

Times and prices are worked out in the program (frontend/src/cad/costing.js), where the person sets the rates.
"""
import math

import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cone, GeomAbs_Cylinder, GeomAbs_Plane, GeomAbs_Torus
from OCP.Standard import Standard_Failure

import features  # noqa: F401  (members and sheet need it first)
import members
import sheet
from kernel import face_normal

THICK = 12.0  # what is thicker than this is not bent or cut as sheet


def _axis(s):
    k = s.GetType()
    if k in (GeomAbs_Cylinder, GeomAbs_Cone, GeomAbs_Torus):
        a = (s.Cylinder() if k == GeomAbs_Cylinder else s.Cone() if k == GeomAbs_Cone else s.Torus()).Axis()
        return cq.Vector(a.Location().X(), a.Location().Y(), a.Location().Z()), cq.Vector(a.Direction().X(), a.Direction().Y(), a.Direction().Z())
    return None


def _same(a, b):
    return a[1].cross(b[1]).Length < 1e-6 and (a[0] - b[0]).cross(b[1]).Length < 1e-4


def _hollow(face, ax):
    """Whether a round face looks at its own axis."""
    p = face.positionAt(*[(a + b) / 2 for a, b in zip(face._uvBounds()[::2], face._uvBounds()[1::2])])
    d = p - ax[0]
    return face.normalAt(p).dot(d - ax[1] * d.dot(ax[1])) < 0


def _sheet(b, plane):
    """The flat pattern in numbers, or None when the body is no sheet."""
    try:
        t = sheet.start(b, plane)[0]
        if t > THICK:
            return None
        faces, t, bends, marks = sheet.unfold(b, plane)
        f = sheet.whole(faces)
        got = f.Area()
        # a block also has two flat sides across from each other; a sheet is nothing but its pattern times its thickness
        if abs(got - sum(q.Area() for q in faces)) > 1e-4 * got or not marks and abs(got * t - b.cq().Volume()) > 0.03 * b.cq().Volume():
            return None
        bb, wires = f.BoundingBox(), f.Wires()
        w, h = sorted((bb.xlen, bb.ylen), reverse=True)
        return {"t": round(t, 4), "w": round(w, 3), "h": round(h, 3), "area": round(got, 3), "cut": round(sum(q.Length() for q in wires), 3), "starts": len(wires), "bends": len(bends), "forms": len(marks)}
    except (ValueError, Standard_Failure, ArithmeticError):
        return None


def _body(b, bar):
    s = b.cq()
    bb, area = s.BoundingBox(), s.Area()
    holes, round_, normals, best = [], [], [], None
    for f, _ in b.faces():
        a, q = BRepAdaptor_Surface(f), cq.Face(f)
        size, ax = q.Area(), _axis(a)
        if a.GetType() == GeomAbs_Plane:
            n = face_normal(f)[0]
            if best is None or size > best[0] * (1 + 1e-9):
                best = (size, f)
            row = next((r for r in normals if (r[0] - n).Length < 1e-6), None)
            if row:
                row[1] += size
            else:
                normals.append([n, size])
        if ax:
            row = next((r for r in round_ if _same(r[0], ax)), None)
            if row:
                row[1] += size
            else:
                round_.append([ax, size])
            if a.GetType() == GeomAbs_Cylinder and _hollow(q, ax):
                r, turn = a.Cylinder().Radius(), a.LastUParameter() - a.FirstUParameter()
                row = next((h for h in holes if abs(h["r"] - r) < 1e-6 and _same(h["ax"], ax)), None)
                if row is None:
                    holes.append(row := {"ax": ax, "r": r, "turn": 0.0, "deep": 0.0})
                row["turn"] += turn * (a.LastVParameter() - a.FirstVParameter())
                row["deep"] = max(row["deep"], a.LastVParameter() - a.FirstVParameter())
    holes = [h for h in holes if h["turn"] > 1.9 * math.pi * h["deep"]]
    out = {"V": round(s.Volume(), 4), "A": round(area, 4), "box": [round(v, 4) for v in (bb.xlen, bb.ylen, bb.zlen)],
           "holes": [{"d": round(2 * h["r"], 4), "deep": round(h["deep"], 4)} for h in holes]}
    # a turned part: round faces about one axis, and the flat ones square to it, are nearly everything
    if round_:
        ax, got = max(round_, key=lambda r: r[1])
        flat = sum(r[1] for r in normals if r[0].cross(ax[1]).Length < 1e-6)
        if got + flat > 0.85 * area and got > 0.2 * area:
            bb2 = cq.Shape.cast(s.wrapped)
            pts = [p for e in bb2.Edges() for p in e.positions([0, 0.25, 0.5, 0.75])]
            R = max(((p - ax[0]).cross(ax[1]).Length for p in pts), default=0)
            T = [(p - ax[0]).dot(ax[1]) for p in pts]
            if R > 0 and s.Volume() < 1.001 * math.pi * R * R * (max(T) - min(T)):
                out["turned"] = {"d": round(2 * R, 4), "l": round(max(T) - min(T), 4)}
    # ways from which something has to be worked: sides with steps or holes, counted as directions of flat faces and holes
    ways = [r[0] for r in normals if r[1] > 0.01 * area]
    ways += [h["ax"][1] for h in holes if not any(h["ax"][1].cross(n).Length < 1e-6 for n in ways)]
    out["ways"] = len(ways)
    if bar:
        row = members.cut_row(b, bar)
        out["bar"] = {"name": row["name"], "l": round(row["l"], 3)}
    elif best:
        got = _sheet(b, best[1])
        if got:
            out["sheet"] = got
    return out


def cost(st, p):
    """[{ids, src, n, V, A, box, holes, ways, turned?, sheet?, bar?}]: one row for bodies that are the same."""
    rows, by = [], {}
    for bid, b in st.bodies.items():
        if not cq.Shape.cast(b.shape).Solids():
            continue
        bar = st.bars.get(bid)
        own = b.base[0] if b.base else bar.get("of") if bar and bar.get("of") else b
        key = own.shape.TShape().__hash__() if b.base else bid
        if key in by:
            by[key]["ids"].append(bid)
            by[key]["n"] += 1
            continue
        by[key] = row = {"ids": [bid], "src": st.src.get(bid, bid), "n": 1, **_body(own, bar)}
        rows.append(row)
    # bodies made one by one, but alike in every number, such as members of the same length
    out = []
    for r in rows:
        like = next((q for q in out if all(q.get(k) == r.get(k) for k in ("V", "A", "holes", "sheet", "bar", "turned")) and q["src"].split(".")[0] == r["src"].split(".")[0]), None)
        if like:
            like["ids"] += r["ids"]
            like["n"] += r["n"]
        else:
            out.append(r)
    if not out:
        raise ValueError("Maliyeti hesaplanacak katı gövde yok")
    return {"rows": out}
