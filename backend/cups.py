"""Reads a drawn cup: a round vessel of sheet with a flat bottom and, if it has one, a flat rim that stands out."""
import cadquery as cq
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.GeomAbs import GeomAbs_Cylinder, GeomAbs_Plane, GeomAbs_Torus

import boxcups
from kernel import face_normal

NOT = "Bu parça düz tabanlı, silindirik bir kap değil"


def same_axis(a, o, d):
    """Whether an axis of the kernel is the line through o along d."""
    p, v = cq.Vector(a.Location()), cq.Vector(a.Direction().X(), a.Direction().Y(), a.Direction().Z())
    return v.cross(d).Length < 1e-6 and (p - o).cross(d).Length < 1e-4


def reach(face, o, d):
    """The smallest and the largest distance of a face from the axis; a face without an opening reaches the axis itself."""
    f = cq.Face(face)
    R = [(q - o).cross(d).Length for e in f.Edges() for q in (e.positionAt(i / 12) for i in range(13))]
    return min(R) if f.innerWires() else 0, max(R)


def bores(L, o, d, ro):
    """The round holes along the axis: [{d, x, y from the axis, rim: whether it goes through the flange}]; of a stepped one the smallest."""
    u = (cq.Vector(0, 0, 1) if abs(d.z) < 0.9 else cq.Vector(1, 0, 0)).cross(d).normalized()
    v = d.cross(u)
    out = {}
    for c in L:
        q = cq.Vector(c.Axis().Location()) - o
        x, y = round(q.dot(u), 3) + 0.0, round(q.dot(v), 3) + 0.0
        out[x, y] = min(out.get((x, y), 1e9), 2 * c.Radius())
    return [{"d": round(w, 4), "x": x, "y": y, "rim": (x * x + y * y) ** 0.5 > ro} for (x, y), w in sorted(out.items())]


def read(st, p):
    """The sizes of a cup: {d: inside diameter, h: inside depth, from the bottom to the rim or to the open side of the flange, S: thickness, r: radius inside the bottom,
    dfl: diameter of the flange or 0, rf: radius between wall and flange or 0, holes, bores: see above}; of a square one see boxcups.py"""
    solids = [k for k, b in st.bodies.items() if b.cq().Solids()]
    bid = p.get("body") or (solids[0] if len(solids) == 1 else None)
    if bid not in st.bodies:
        raise ValueError("Kap olacak parça seçilmemiş")
    square = boxcups.read(st.bodies[bid])
    if square:
        return square
    F = [(f, BRepAdaptor_Surface(f)) for f, _ in st.bodies[bid].faces()]
    walls = sorted(((cq.Face(f).Area(), a.Cylinder()) for f, a in F if a.GetType() == GeomAbs_Cylinder), key=lambda q: -q[0])
    if not walls:
        raise ValueError(NOT)
    ax = walls[0][1].Axis()
    o, d = cq.Vector(ax.Location()), cq.Vector(ax.Direction().X(), ax.Direction().Y(), ax.Direction().Z())
    radii = sorted({round(c.Radius(), 5) for _, c in walls if same_axis(c.Axis(), o, d)})
    main = walls[0][1].Radius()
    near = [r for r in radii if abs(r - main) > 1e-4]
    if not near:
        raise ValueError(NOT)
    other = min(near, key=lambda r: abs(r - main))
    ri, ro = sorted((main, other))
    t = ro - ri
    flats, beads, holes, found = [], [], 0, []
    for f, a in F:
        kind = a.GetType()
        if kind == GeomAbs_Plane:
            n, c = face_normal(f)
            if abs(abs(n.dot(d)) - 1) > 1e-6:
                raise ValueError(NOT)
            flats.append(((c - o).dot(d), n.dot(d) > 0, *reach(f, o, d)))
        elif kind == GeomAbs_Torus:
            q = a.Torus()
            if not same_axis(q.Axis(), o, d):
                raise ValueError(NOT)
            beads.append((q.MajorRadius(), q.MinorRadius()))
        elif kind == GeomAbs_Cylinder:
            c = a.Cylinder()
            if same_axis(c.Axis(), o, d):
                if min(abs(c.Radius() - r) for r in (ri, ro)) > 1e-3 and c.Radius() < ri:
                    holes += 1
                    found.append(c)
            elif cq.Vector(c.Axis().Direction().X(), c.Axis().Direction().Y(), c.Axis().Direction().Z()).cross(d).Length < 1e-6:
                holes += 1
                found.append(c)
            else:
                raise ValueError("Kabın yan duvarında delik ya da çıkıntı var; bunlar çekmeden sonra yapılır, önce kapatın")
        else:
            raise ValueError(NOT)
    floor = [q for q in flats if q[2] < ri - 1e-4]  # inside and outside of the bottom
    if len({round(q[0], 4) for q in floor}) != 2 or abs(max(q[0] for q in floor) - min(q[0] for q in floor) - t) > 0.02 * t + 1e-3:
        raise ValueError("Kabın tabanı düz değil ya da duvarla aynı kalınlıkta değil")
    rest = [q[0] for q in flats if q not in floor]
    if not rest:
        raise ValueError(NOT)
    zs = sorted(q[0] for q in floor)
    up = sum(rest) / len(rest) > sum(zs) / 2
    inner = zs[1] if up else zs[0]
    depth = [(z - inner) * (1 if up else -1) for z in rest]
    dfl = 2 * max(q[3] for q in flats if q not in floor)
    flanged = dfl > 2 * ro + 1e-3
    if len({round(z, 4) for z in depth}) != (2 if flanged else 1):
        raise ValueError("Kabın ağzı ya da flanşı düz değil")
    r = next((m for c, m in beads if abs(c + m - ri) < 1e-3), 0)
    rf = next((m for c, m in beads if abs(c - m - ro) < 1e-3), 0) if flanged else 0
    return {"d": round(2 * ri, 4), "h": round(max(depth), 4), "S": round(t, 4), "r": round(r, 4), "dfl": round(dfl, 4) if flanged else 0, "rf": round(rf, 4), "holes": holes, "bores": bores(found, o, d, ro)}
