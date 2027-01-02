"""Closes what is almost a solid: holes of one face each, which cadmpeg left open though the file says what lies there or the edges
around the hole leave no other choice; flat faces whose inner loops lie in one another; loops that only touch."""
import itertools
import math

import cadquery as cq
import numpy as np
from OCP.BRep import BRep_Tool
from OCP.BRepAdaptor import BRepAdaptor_Curve
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeEdge, BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeSolid
from OCP.BRepCheck import BRepCheck_Analyzer, BRepCheck_IntersectingWires, BRepCheck_NoError
from OCP.BRepLib import BRepLib
from OCP.Geom import Geom_ConicalSurface, Geom_CylindricalSurface, Geom_Plane, Geom_SphericalSurface, Geom_TrimmedCurve, Geom_ToroidalSurface
from OCP.Geom2d import Geom2d_BSplineCurve
from OCP.GeomAPI import GeomAPI_ProjectPointOnSurf
from OCP.GeomConvert import GeomConvert
from OCP.ShapeAnalysis import ShapeAnalysis_FreeBounds, ShapeAnalysis_Surface
from OCP.ShapeFix import ShapeFix_Shape
from OCP.TColStd import TColStd_Array1OfReal
from OCP.TColgp import TColgp_Array1OfPnt2d
from OCP.TopAbs import TopAbs_FORWARD
from OCP.TopTools import TopTools_HSequenceOfShape
from OCP.TopoDS import TopoDS
from OCP.gp import gp_Ax3, gp_Dir, gp_Pnt, gp_Pnt2d

from native_mend import Mender, Model, _arr, _bare, _knots, _off, hollow, sewn

NEAR = 1e-2  # mm; how close the edges of a hole must lie to the surface that is put there
MANY = 20  # loops: with more of them open there is no hope that guesses close the shape


# ---------- what the file says of the faces that were left out ----------
def left_out(whole):
    """→ (surfaces that the file gives for faces cadmpeg could not put together, how many such faces have none), from what cadmpeg
    reads of a Creo part"""
    geometry, creo = (whole or {}).get("geometry") or {}, ((whole or {}).get("native") or {}).get("creo") or {}
    there = {f["id"].split("#")[-1] for f in geometry.get("faces") or []}
    ids, known, unknown = set(), [], 0
    for c in creo.get("face_components") or []:  # one with no face at all is no body but the tool of a cut, or a datum
        if any(str(i) in there for i in c["face_ids"]):
            ids.update(i for i in c["face_ids"] if str(i) not in there)
    if not ids:
        return [], 0
    model = Model(geometry)
    for i in sorted(ids):
        s = None
        for sid in (f"creo:visibgeom:surface#{i}", f"creo:novisgeom:surface#{i}"):
            if s is None and sid in model.by.get("surfaces", {}):
                try:
                    s = model.surface(sid)
                except Exception:  # an incomplete description
                    s = None
        if s is None:
            unknown += 1
        else:
            known.append(s)
    return known, unknown


# ---------- holes ----------
def _loops(shape):
    free = ShapeAnalysis_FreeBounds(shape.wrapped, 1e-3, True, True).GetClosedWires()
    return [] if free.IsNull() else cq.Shape.cast(free).Wires()


def _plane(w):
    P = np.array([e.positionAt(t).toTuple() for e in w.Edges() for t in (0, 0.25, 0.5, 0.75)])
    c = P.mean(axis=0)
    _, d, v = np.linalg.svd(P - c)
    if d[1] < NEAR or abs((P - c) @ v[2]).max() > NEAR:
        return None
    return Geom_Plane(gp_Pnt(*c), gp_Dir(*v[2]))


def _points(w):
    """Points on the edges of a loop, kept with it"""
    if not hasattr(w, "_points"):
        E = [e for e in w.Edges() if e.Length() > 1e-6]
        w._points = np.array([e.positionAt(t).toTuple() for e in E for t in (0, 0.25, 0.5, 0.75, 1)]).reshape(-1, 3)
    return w._points


def _on(s, w):
    """Whether a loop lies on a surface"""
    P = _points(w)
    if isinstance(s, Geom_Plane):
        return bool((np.abs((P - _arr(s.Location())) @ _arr(s.Axis().Direction())) < NEAR).all())
    view = ShapeAnalysis_Surface(s)
    for q in P:
        q = gp_Pnt(*map(float, q))
        if view.Value(view.ValueOfUV(q, 1e-6)).Distance(q) >= NEAR:
            return False
    return True


def _rims(w):
    """The arcs of a loop that has nothing but arcs round one centre, kept with it"""
    if not hasattr(w, "_rims"):
        w._rims = []
        for e in w.Edges():
            a = _arc(e)
            if not a or w._rims and (np.linalg.norm(a[0] - w._rims[0][0]) > NEAR or abs(a[2] - w._rims[0][2]) > NEAR):
                w._rims = []
                break
            w._rims.append(a)
    return w._rims


def _arc(e):
    """→ (centre, axis, radius) of an edge that is an arc, also where it is written as a spline; None for others"""
    if e.geomType() == "CIRCLE":
        c = BRepAdaptor_Curve(TopoDS.Edge_s(e.wrapped)).Circle()
        return _arr(c.Location()), _arr(c.Axis().Direction()), c.Radius()
    if e.geomType() != "BSPLINE":
        return None
    P = np.array([e.positionAt(t).toTuple() for t in (0, 0.25, 0.5, 0.75, 1)])
    if abs(np.linalg.norm(P[2] - P[0]) - np.linalg.norm(P[4] - P[2])) > 1e-3 or abs(np.linalg.norm(P[1] - P[0]) - np.linalg.norm(P[4] - P[3])) > 1e-3:
        return None
    P = np.array([e.positionAt(t).toTuple() for t in np.linspace(0, 1, 9)])
    a, b = P[3] - P[0], P[6] - P[0]
    n = np.cross(a, b)
    if np.linalg.norm(n) < 1e-9 * max(1, np.linalg.norm(a) ** 2):
        return None
    c = P[0] + (np.cross(n, a) * (b @ b) + np.cross(b, n) * (a @ a)) / (2 * (n @ n))
    n, R = n / np.linalg.norm(n), np.linalg.norm(P[0] - c)
    if R > 1e6 or max(np.abs(np.linalg.norm(P - c, axis=1) - R).max(), np.abs((P - c) @ n).max()) > 1e-3:
        return None
    return c, n, R


def _between(v, w):
    """The cylinder or cone that joins two round holes on one axis"""
    rims = [_rims(v), _rims(w)]
    if not all(rims):
        return None
    (c, n, r), (d, m, q) = rims[0][0], rims[1][0]
    h = float((d - c) @ n)
    if abs(h) < NEAR or np.linalg.norm(d - c - h * n) > NEAR or 1 - abs(n @ m) > 1e-6:
        return None
    axes = gp_Ax3(gp_Pnt(*c), gp_Dir(*(n * np.sign(h))))
    return Geom_CylindricalSurface(axes, r) if abs(q - r) < 1e-4 else Geom_ConicalSurface(axes, math.atan2(q - r, abs(h)), r)


def _turned(w):
    """The cylinder or cone through two arcs round one axis, where the other edges of the loop lie on it too"""
    E = w.Edges()
    arcs = [x for x in map(_arc, E) if x]
    far = [(a, b) for i, a in enumerate(arcs) for b in arcs[:i] if np.linalg.norm(a[0] - b[0]) > NEAR]
    for (c, n, r), (d, m, q) in itertools.permutations(arcs, 2):  # a rounding: an arc round the axis, and one that was led round it
        R = np.linalg.norm(d - c - ((d - c) @ n) * n)
        if abs(n @ m) < 1e-6 and q < R:
            s = Geom_ToroidalSurface(gp_Ax3(gp_Pnt(*(c + ((d - c) @ n) * n)), gp_Dir(*n)), R, q)
            if all(_off(s, e) < NEAR for e in E if e.Length() > 1e-6):
                return s
    if not far:
        return None
    (c, n, r), (d, m, q) = far[0]
    h = float((d - c) @ n)
    if abs(h) < NEAR or np.linalg.norm(d - c - h * n) > NEAR or 1 - abs(n @ m) > 1e-6:
        return None
    if h < 0:
        n, h = -n, -h
    axes = gp_Ax3(gp_Pnt(*c), gp_Dir(*n))
    s = Geom_CylindricalSurface(axes, r) if abs(q - r) < 1e-4 else Geom_ConicalSurface(axes, math.atan2(q - r, h), r)
    return s if all(_off(s, e) < NEAR for e in E if e.Length() > 1e-6) else None


def _strip(s, w, near=()):
    """The piece of a cylinder, cone or torus between two arcs round its axis and two straight lines or arcs along it, on the side
    where there is no face yet"""
    E = w.Edges()
    arcs, view = [e for e in E if _arc(e)], ShapeAnalysis_Surface(s)
    if isinstance(s, Geom_ToroidalSurface):
        around = [e for e in arcs if abs(_arc(e)[1] @ _arr(s.Axis().Direction())) > 0.999]
        if len(E) != 4 or len(arcs) != 4 or len(around) != 2:
            return None
        turn = lambda x: (x + math.pi) % (2 * math.pi) - math.pi
        side = next(e for e in arcs if not any(e is x for x in around))
        v, h = (view.ValueOfUV(side.positionAt(t).toPnt(), 1e-6).Y() for t in (0, 0.5))
        for arc in around:
            a, m = (view.ValueOfUV(arc.positionAt(t).toPnt(), 1e-6).X() for t in (0, 0.5))
            f = BRepBuilderAPI_MakeFace(s, *sorted((a, a + 2 * turn(m - a))), *sorted((v, v + 2 * turn(h - v))), 1e-6)
            there = cq.Vertex.makeVertex(*_arr(s.Value(m, h)))
            if f.IsDone() and not any(there.distance(g) < NEAR for g in near):
                return cq.Face(f.Face())
        return None
    if len(E) != 4 or len(arcs) != 2 or sum(e.geomType() == "LINE" for e in E) != 2:
        return None
    v = view.ValueOfUV(arcs[1].positionAt(0.5).toPnt(), 1e-6).Y()
    for arc, rest in [(a, False) for a in arcs] + [(arcs[0], True)]:  # where the loop goes round a face that is there, the rest of the turn
        a, m = (view.ValueOfUV(arc.positionAt(t).toPnt(), 1e-6) for t in (0, 0.5))
        way = (m.X() - a.X() + math.pi) % (2 * math.pi) - math.pi  # from the first end through the middle, to neither side more than half round
        way = way - math.copysign(math.pi, way) if rest else way
        x = view.ValueOfUV(arcs[0].positionAt(0.5).toPnt(), 1e-6).Y()
        f = BRepBuilderAPI_MakeFace(s, *sorted((a.X(), a.X() + 2 * way)), *sorted((x, v)), 1e-6)
        if f.IsDone() and abs(x - v) > NEAR:
            there = cq.Vertex.makeVertex(*_arr(s.Value(a.X() + way, (x + v) / 2)))
            if not any(there.distance(g) < NEAR for g in near):
                return cq.Face(f.Face())
    return None


def _joined(w):
    """The loop laid anew without what its edges know of the faces they came from"""
    loose, out = TopTools_HSequenceOfShape(), TopTools_HSequenceOfShape()
    for e in w.Edges():
        loose.Append(_bare(e))
    out = ShapeAnalysis_FreeBounds.ConnectEdgesToWires_s(loose, NEAR, False, out) or out
    return [TopoDS.Wire_s(out.Value(i)) for i in range(1, out.Length() + 1)]


def _face(s, wires, near=()):
    """The piece of a surface within loops, where that comes out sound"""
    if len(wires) > 1 and isinstance(s, Geom_Plane):  # only as one face with holes
        flat = sorted(((cq.Face.makeFromWires(w), w) for w in wires), key=lambda x: -x[0].Area())
        f = cq.Face.makeFromWires(flat[0][1], [w for _, w in flat[1:]]) if all(_inside(flat[0][0], w) for _, w in flat[1:]) else None
        return f if f and f.isValid() else None
    if len(wires) == 1 and isinstance(s, (Geom_CylindricalSurface, Geom_ConicalSurface, Geom_ToroidalSurface)) and (f := _strip(s, wires[0], near)):
        return f
    bare = [x for w in wires for x in _joined(w)]
    for way in (bare, [TopoDS.Wire_s(w.Reversed()) for w in bare]):
        fix = Mender._trimmed(s, way)
        f = cq.Shape.cast(fix.Result()) if fix else None
        if f and f.isValid() and len(f.Faces()) == 1 and len(f.Wires()) == len(wires) and 0 < f.Area() < 10 * Mender._reach(way) ** 2:
            return f
    return Mender._band(s, bare) if len(bare) == 2 and (s.IsUPeriodic() or s.IsVPeriodic()) else None


def filled(shape, known, unknown):
    """As _filled; where a flat face has islands but no border yet, the faces beside it go first"""
    if sum(isinstance(s, Geom_Plane) for s in known) and len(_loops(shape)) <= MANY:
        first = _filled(shape, known, unknown, True)
        if first and closed(first[0]):
            return first
    return _filled(shape, known, unknown)


def _filled(shape, known, unknown, patient=False):
    """→ (shape with faces put into its holes, how many of them on surfaces that only the edges around told), or None where no hole
    could be filled. Surfaces that the file does not give are only used where the shape comes out as closed solids."""
    solids = shape.Solids()
    loose = [f for f in shape.Faces() if not any(f.isSame(x) for s in solids for x in s.Faces())]
    if not loose or not known and not unknown:
        return None
    given, told, all_known, total = [], [], list(known), len(known) + unknown
    for _ in range(8):  # a face put in can be the border of the next hole
        wires, n = _loops(sewn(loose + given) if given else cq.Compound.makeCompound(loose)), len(given)
        for s in list(known):
            on = [w for w in wires if _on(s, w)]
            for way in ([on] if on else []) + ([[w] for w in on] if len(on) > 1 and not (patient and isinstance(s, Geom_Plane)) else []):
                f = _try(s, way, loose + given)
                if f:
                    given.append(f)
                    known = [x for x in known if x is not s]
                    wires = [w for w in wires if w not in way]
                    break
        if len(given) == n:
            break
    loose, pierced = _pierced(loose, wires)
    wires = [w for w in wires if not any(w is x for x in pierced)]
    spent = []
    # a round hole beside a flat face of its own height is no lid that is missing, but the end of a wall to another round hole
    flat = [(f, _plane(f.outerWire())) for f in loose + given if f.geomType() == "PLANE"]
    covered = [bool(_rims(w)) and any(p and _on(p, w) and w.distance(f) < NEAR for f, p in flat) for w in wires]
    for v, w in itertools.combinations(range(len(wires)), 2):
        if (covered[v] or covered[w]) and not any(wires[i] is x for i in (v, w) for x in spent) and len(told) + 1 <= unknown:
            s = _between(wires[v], wires[w])
            f = _try(s, [wires[v], wires[w]]) if s else None
            if f:
                told.append(f)
                spent += [wires[v], wires[w]]
    for w in wires:
        if len(told) == unknown:
            break
        if any(w is x for x in spent):
            continue
        if patient and any(isinstance(s, Geom_Plane) and _on(s, w) for s in known):
            continue
        s = _plane(w) or _turned(w)  # the file does not say what lies there
        on = [x for x in wires if _on(s, x)] if isinstance(s, Geom_Plane) else []
        f = (_try(s, on) if len(on) > 1 else None) or (_try(s, [w], loose + given + told) if s else None)
        for s in all_known if not f else ():  # several faces of a part often lie on one surface
            f = f or _on(s, w) and _try(s, [w], loose + given + told) or None
        spent += on if f and len(f.Wires()) > 1 else [w]
        if f:
            told.append(f)
    if pierced and not given and not told:
        given = [loose.pop()]
    if (given or told) and not solids and (known or unknown > len(told)) and len(wires) <= MANY:  # a face put in may leave a smaller hole
        further = filled(sewn(loose + given + told), known, unknown - len(told))
        if further and closed(further[0]) and len(further[0].Faces()) == len(shape.Faces()) + total:  # none that the file names is left over
            return further[0], further[1] + len(told)
    for more in ([given + told] if told else []) + ([given] if given else []):
        whole = sewn(loose + more)
        inner = [x for x in whole.Shells() if not any(x.isSame(y) for k in whole.Solids() for y in k.Shells())]
        done = cq.Compound.makeCompound([*solids, *whole.Solids(), *inner]) if solids else whole
        if not done.isValid():
            fix = ShapeFix_Shape(done.wrapped)
            fix.Perform()
            done = cq.Shape.cast(fix.Shape())
            done = _righted(done)
        # a loose face must not get lost on the way, nor a body without room in it come out
        if closed(done) or more is given and len(done.Faces()) >= len(shape.Faces()) + len(given) and all(x.Volume() > 1e-3 for x in done.Solids()):
            return done, len(more) - len(given)
    return None


def _righted(shape):
    """Closed bodies with their shell the right way round"""
    if shape.isValid() or len(shape.Solids()) != len(shape.Shells()):
        return shape
    out = []
    for s in shape.Shells():
        solid = BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(s.wrapped.Oriented(TopAbs_FORWARD))).Solid()
        BRepLib.OrientClosedSolid_s(solid)
        out.append(cq.Shape.cast(solid))
    return out[0] if len(out) == 1 else cq.Compound.makeCompound(out)


def _pierced(faces, wires):
    """→ (faces, loops used up): a loop that lies within a flat face is a hole in it that got lost on the way"""
    used, faces, flat = [], list(faces), [(w, p) for w in wires if (p := _plane(w))]
    for i, f in enumerate(faces):
        if f.geomType() != "PLANE":
            continue
        n = f.normalAt()
        holes = [w for w, p in flat if _off(p, f.outerWire().Edges()[0]) < NEAR and abs(_arr(p.Axis().Direction()) @ np.array(n.toTuple())) > 1 - 1e-6
                 and not _drawn(f, w) and _inside(f, w) and abs(cq.Face.makeFromWires(w).Area()) < 0.99 * f.Area()]
        if holes:
            new = cq.Face.makeFromWires(f.outerWire(), [*f.innerWires(), *holes])
            if new.isValid():
                faces[i] = new
                used += holes
    return faces, used


def _drawn(face, w):
    """Whether a loop is one of the face's own: then it is not the face that is missing something there"""
    at = [cq.Vertex.makeVertex(*map(float, p)) for p in _points(w)[1:4:2]]
    return any(all(p.distance(x) < 1e-4 for p in at) and all(cq.Vertex.makeVertex(*e.positionAt(t).toTuple()).distance(x) < 1e-4 for e in w.Edges() for t in (0.25, 0.75)) for x in face.Wires())


def _try(s, wires, near=()):
    try:
        return _face(s, wires, near)
    except Exception:  # OpenCASCADE raises many kinds of its own
        return None


# ---------- faults that are none, or easy to put right ----------
def _inside(face, w):
    """Whether a loop lies within a flat face, touching its border at most"""
    return all(cq.Vertex.makeVertex(*e.positionAt((i + 0.5) / 12).toTuple()).distance(face) < 1e-4 for e in w.Edges() for i in range(12))


def _nested(f):
    """A flat face whose loops lie in one another, as the several faces that it is"""
    W = sorted(((cq.Face.makeFromWires(w), w) for w in f.Wires()), key=lambda x: -x[0].Area())
    depth, over = [], []
    for i, (_, w) in enumerate(W):
        around = [k for k in range(i) if _inside(W[k][0], w)]
        depth.append(len(around))
        over.append(around[-1] if around else None)
    return [cq.Face.makeFromWires(w, [W[k][1] for k in range(len(W)) if over[k] == i and depth[k] == depth[i] + 1]) for i, (_, w) in enumerate(W) if depth[i] % 2 == 0]


def _faults(shape):
    a = BRepCheck_Analyzer(shape.wrapped)
    return [] if a.IsValid() else [f for f in shape.Faces() if not a.IsValid(f.wrapped)]


def outward(shape):
    """Solids that are written inside out, the right way round"""
    solids = shape.Solids()
    if all(s.Volume() > 0 for s in solids) or len(shape.Faces()) != sum(len(s.Faces()) for s in solids):
        return shape
    out = []
    for s in solids:
        if s.Volume() < 0:
            m = BRepBuilderAPI_MakeSolid()
            for x in s.Shells():
                m.Add(TopoDS.Shell_s(x.wrapped.Reversed()))
            s = cq.Shape.cast(m.Solid())
        out.append(s)
    return out[0] if len(out) == 1 else cq.Compound.makeCompound(out)


def _lumps(shape):
    """A solid whose shells do not all lie in its first one: they are bodies of their own. None where that is not the fault"""
    if len(shape.Solids()) != 1 or len(shape.Shells()) < 2 or not all(x.wrapped.Closed() and x.isValid() for x in shape.Shells()):
        return None
    alone = []
    for x in shape.Shells():
        solid = BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(x.wrapped)).Solid()
        BRepLib.OrientClosedSolid_s(solid)
        alone.append(cq.Shape.cast(solid))
    alone.sort(key=lambda x: -x.Volume())
    bodies = []  # [solid, the shells of its hollows]
    for x in alone:
        p = x.Faces()[0].Center() if x.Faces()[0].geomType() == "PLANE" else x.Vertices()[0].Center()
        home = next((b for b in bodies if b[0].isInside(p, 1e-4)), None)
        if home:
            home[1].append(x)
        else:
            bodies.append([x, []])
    if len(bodies) < 2:
        return None
    out = []
    for solid, hollows in bodies:
        m = BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(solid.Shells()[0].wrapped))
        for h in hollows:
            m.Add(TopoDS.Shell_s(h.Shells()[0].wrapped.Reversed()))
        out.append(cq.Shape.cast(m.Solid()))
    new = cq.Compound.makeCompound(out)
    return new if closed(new) else None


def _ball(f):
    """A piece of a sphere whose border runs through a pole, on a sphere with its poles out of the way"""
    s = BRep_Tool.Surface_s(f.wrapped)
    if not isinstance(s, Geom_SphericalSurface):
        return None
    c, R = _arr(s.Location()), s.Radius()
    rim = np.array([e.positionAt(t).toTuple() for e in f.Edges() for t in np.linspace(0, 1, 9)]) - c
    ways = [np.array(w) / np.linalg.norm(w) for w in itertools.product((-1, 0, 1), repeat=3) if any(w) and w > (0, 0, 0)]
    best = min(ways, key=lambda w: np.abs(rim @ w).max())
    return _try(Geom_SphericalSurface(gp_Ax3(gp_Pnt(*c), gp_Dir(*best)), R), f.Wires())


def settled(shape):
    """The shape with flat faces taken apart where their loops lie in one another, and bodies where they do not"""
    new = _lumps(shape)
    if new:
        return new
    bad = _faults(shape)
    balls = [(f, b) for f in bad if f.geomType() == "SPHERE" and (b := _ball(f))]
    if balls:
        new = sewn([f for f in shape.Faces() if not any(f.isSame(x) for x, _ in balls)] + [b for _, b in balls])
        if len(shape.Solids()) == 1 and len(new.Solids()) > 1:
            new = hollow(new.Solids())
        if new and closed(new):
            return new
    bad = [f for f in bad if f.geomType() == "PLANE" and len(f.Wires()) > 2]
    parts = {}
    for i, f in enumerate(bad):
        try:
            p = _nested(f)
        except Exception:  # loops that cross
            continue
        if len(p) > 1 and all(x.isValid() for x in p):
            parts[i] = p
    if not parts:
        return shape
    apart = [bad[i] for i in parts]
    new = sewn([f for f in shape.Faces() if not any(f.isSame(x) for x in apart)] + [x for p in parts.values() for x in p])
    return new if closed(new) else shape


def _only_touching(shape):
    """Whether all that is wrong is that loops of flat faces touch: a hole drilled right up to the edge of a pocket"""
    a = BRepCheck_Analyzer(shape.wrapped)
    for x in [*shape.Edges(), *shape.Vertices()]:
        if not a.IsValid(x.wrapped):
            return False
    bad = _faults(shape)
    if not bad:
        return False
    for f in bad:
        said = {s for s in a.Result(f.wrapped).Status() if s != BRepCheck_NoError}
        if said != {BRepCheck_IntersectingWires} or f.geomType() != "PLANE":
            return False
        W = sorted(((cq.Face.makeFromWires(w), w) for w in f.Wires()), key=lambda x: -x[0].Area())
        if not all(_inside(W[0][0], w) for _, w in W[1:]):
            return False
        if abs(W[0][0].Area() - sum(x.Area() for x, _ in W[1:]) - f.Area()) > 1e-4 * W[0][0].Area():
            return False
    return True


def closed(c):
    """Whether a shape is made of sound closed solids only"""
    solids = c.Solids()
    if not solids or len(c.Faces()) != sum(len(x.Faces()) for x in solids) or any(x.Volume() <= 1e-6 * x.Area() ** 1.5 for x in solids):
        return False
    if c.isValid():
        return True
    try:
        return all(BRep_Tool.IsClosed_s(x.wrapped) for s in solids for x in s.Shells()) and _only_touching(c)
    except Exception:  # loops of which no face can be made
        return False


# ---------- edges that the file only draws on their surfaces ----------
def with_curves(whole):
    """Gives a curve in space to the edges that have only their picture on the surfaces beside them, as Parasolid writes edges that
    were never exact. cadmpeg leaves the faces around some of them out, and writes the others as long chains of points, which take
    OpenCASCADE minutes. → how many got one"""
    g = (whole or {}).get("geometry") or {}
    model = Model(g)
    by, uses, done = model.by, {}, 0
    for c in g.get("coedges") or []:
        uses.setdefault(c["edge"], []).append(c)
    for e in g.get("edges") or []:
        at = (e.get("carrier") or {}).get("curve")
        was = by["curves"][at]["geometry"] if at else None
        if not at or not e.get("ends") or was["kind"] != "procedural" and (was.get("value") or {}).get("kind") != "unknown":
            continue
        ends = [model.at(e["ends"][k]) for k in ("start", "end")]
        best = None
        for c in uses.get(e["id"], []):
            s = model.surface(by["faces"][by["loops"][c["owner_loop"]]["face"]]["surface"])
            for p in c.get("pcurves") or []:
                at2d, span = by["pcurves"][p["pcurve"]], p.get("parameter_range")
                flat = _flat(at2d["geometry"], span or ((at2d.get("metadata") or {}).get("form") or {}).get("parameter_range")) if s is not None else None
                if flat is None:
                    continue
                m = BRepBuilderAPI_MakeEdge(flat, s, *(sorted(span) if span and at2d["geometry"]["kind"] != "line" else (flat.FirstParameter(), flat.LastParameter())))
                if not m.IsDone() or not BRepLib.BuildCurve3d_s(m.Edge(), 1e-5):
                    continue
                x = cq.Edge(m.Edge())
                a, b = (np.array(x.positionAt(t).toTuple()) for t in (0, 1))
                off = min((max(np.linalg.norm(a - ends[i]), np.linalg.norm(b - ends[1 - i])), i) for i in (0, 1))
                if best is None or off[0] < best[0]:
                    best = (*off, x)
        if best is None or best[0] > 0.05:
            beside = [model.surface(by["faces"][by["loops"][c["owner_loop"]]["face"]]["surface"]) for c in uses.get(e["id"], [])]
            if len(beside) != 2 or not all(isinstance(s, Geom_Plane) for s in beside) or any(GeomAPI_ProjectPointOnSurf(gp_Pnt(*p), s).LowerDistance() > NEAR for s in beside for p in ends):
                continue
            best = (0, 0, cq.Edge.makeLine(*(cq.Vector(*p) for p in ends)))  # two planes meet in a straight line
        t = BRepAdaptor_Curve(best[2].wrapped)
        curve = GeomConvert.CurveToBSplineCurve_s(Geom_TrimmedCurve(BRep_Tool.Curve_s(best[2].wrapped, 0.0, 1.0), t.FirstParameter(), t.LastParameter()))
        if best[1]:
            curve.Reverse()
        knots = [curve.Knot(i) for i in range(1, curve.NbKnots() + 1) for _ in range(curve.Multiplicity(i))]
        poles = [dict(zip("xyz", (q.X(), q.Y(), q.Z()))) for i in range(1, curve.NbPoles() + 1) for q in [curve.Pole(i)]]
        form = {"kind": "rational", "points": [{"point": q, "weight": curve.Weight(i)} for i, q in enumerate(poles, 1)]} if curve.IsRational() else {"kind": "polynomial", "points": poles}
        new = f"{at}-in-space"
        g["curves"].append({"id": new, "geometry": {"kind": "solved", "value": {"kind": "nurbs", "degree": curve.Degree(), "knots": knots, "poles": form, "periodic": False}}})
        e["carrier"] = {"curve": new, "param_range": [knots[0], knots[-1]]}
        done += 1
    return done


def _flat(g, span=None):
    """A curve on a surface, in the two measures of the surface; a line from one end of its span to the other"""
    if g.get("kind") == "line" and span and span[0] != span[1]:
        o, d = g["origin"], g["direction"]
        g = {"kind": "nurbs", "degree": 1, "knots": [0, 0, 1, 1], "poles": {"points": [{k: o[k] + t * d[k] for k in "uv"} for t in sorted(span)]}}
    if g.get("kind") != "nurbs" or g.get("periodic"):
        return None
    pts = [(p.get("point", p), p.get("weight", 1.0)) for p in g["poles"]["points"]]
    P, W = TColgp_Array1OfPnt2d(1, len(pts)), TColStd_Array1OfReal(1, len(pts))
    for i, (p, w) in enumerate(pts, 1):
        P.SetValue(i, gp_Pnt2d(p["u"], p["v"]))
        W.SetValue(i, w)
    return Geom2d_BSplineCurve(P, W, *_knots(g["knots"]), g["degree"])
