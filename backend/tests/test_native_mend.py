# Surfaces that cadmpeg reads but does not write to STEP, put back by native_mend.py. A plate with one rounded edge is written down
# the way cadmpeg would; then one face is taken away from the shape and described as NX or CATIA would have it.
import math
import os
import sys

import cadquery as cq
import numpy as np
import pytest
from OCP.BRepAdaptor import BRepAdaptor_Surface
from OCP.BRepTools import BRepTools_WireExplorer

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import native_mend  # noqa: E402

R = 4.0
BODY = cq.Workplane("XY").box(40, 30, 10, centered=False).edges("|Y and >X and >Z").fillet(R)
CENTRE = np.array([40 - R, 0, 10 - R])


def xyz(p):
    return dict(zip("xyz", map(float, p.toTuple() if hasattr(p, "toTuple") else p)))


def loc(p):
    return {"x": p.X(), "y": p.Y(), "z": p.Z()}


def solved(v):
    return {"kind": "solved", "value": v}


def along(wire):
    """The edges of a wire one after the other"""
    x = BRepTools_WireExplorer(wire.wrapped)
    while x.More():
        yield cq.Edge(x.Current())
        x.Next()


def written(body):
    """The shape as cadmpeg's own format has it, and its faces by id"""
    g = {k: [] for k in ("faces", "loops", "coedges", "edges", "vertices", "points", "surfaces", "curves", "procedural_surfaces", "procedural_curves")}
    vs, es, faces = body.Vertices(), body.Edges(), {}
    for i, v in enumerate(vs):
        g["points"].append({"id": f"p{i}", "position": xyz(v)})
        g["vertices"].append({"id": f"v{i}", "point": f"p{i}"})
    at = lambda p: f"v{min(range(len(vs)), key=lambda i: (vs[i].Center() - p).Length)}"  # noqa: E731
    for i, e in enumerate(es):
        a, b = e.startPoint(), e.endPoint()
        if e.geomType() not in ("LINE", "CIRCLE"):
            c, t = {"kind": "unknown"}, [0, 1]
        elif e.geomType() == "LINE":
            c, t = {"kind": "line", "origin": xyz(a), "direction": xyz((b - a) / e.Length())}, [0, e.Length()]
        else:
            o, r = e.arcCenter(), e.radius()
            x = (a - o) / r
            c, t = {"kind": "circle", "center": xyz(o), "axis": xyz(x.cross(e.tangentAt(0))), "ref_direction": xyz(x), "radius": r}, [0, e.Length() / r]
        g["curves"].append({"id": f"c{i}", "geometry": solved(c)})
        g["edges"].append({"id": f"e{i}", "carrier": {"curve": f"c{i}", "param_range": t}, "ends": {"start": at(a), "end": at(b)}})
    for i, f in enumerate(body.Faces()):
        n = f.normalAt()
        if f.geomType() == "PLANE":
            u = f.Edges()[0].tangentAt(0) if f.Edges()[0].geomType() == "LINE" else cq.Vector(1, 0, 0)
            s = {"kind": "plane", "origin": xyz(f.Center()), "normal": xyz(n), "u_axis": xyz(u)}
        else:
            c = BRepAdaptor_Surface(f.wrapped).Cylinder() if f.geomType() == "CYLINDER" else None
            s = {"kind": "cylinder", "origin": loc(c.Location()), "axis": loc(c.Axis().Direction()), "ref_direction": loc(c.XAxis().Direction()), "radius": c.Radius()} if c else {"kind": "unknown"}
        g["surfaces"].append({"id": f"s{i}", "geometry": solved(s)})
        g["faces"].append({"id": f"f{i}", "shell": "h", "surface": f"s{i}", "loops": {"kind": "classified", "outer": f"l{i}", "inner": []}})
        ring = [next(k for k, e in enumerate(es) if e.isSame(x)) for x in along(f.outerWire())]
        g["loops"].append({"id": f"l{i}", "boundary": {"kind": "ring", "coedges": [f"k{i}.{k}" for k in ring]}})
        g["coedges"] += [{"id": f"k{i}.{k}", "edge": f"e{k}"} for k in ring]
        faces[f"f{i}"] = f
    return g, faces


def without(body, gone):
    return cq.Compound.makeCompound([f for f in body.Faces() if not f.isSame(gone)])


def report(fid):
    return {"export": {"losses": [{"message": f"shell h omitted face {fid} because the face has no writable topology"}]}}


def set_surface(g, sid, definition):
    next(s for s in g["surfaces"] if s["id"] == sid)["geometry"] = {"kind": "procedural", "value": {"construction": "d"}}
    g["procedural_surfaces"].append({"id": "d", "surface": sid, "definition": definition})


def mended(g, faces, fid):
    shape, missing, guessed = native_mend.mend(without(BODY.val(), faces[fid]), g, report(fid))
    assert not missing
    assert len(shape.Solids()) == 1 and shape.isValid() and len(shape.Faces()) == 7
    assert shape.Volume() == pytest.approx(BODY.val().Volume(), rel=2e-5)
    return guessed


def rounded(faces):
    return next(k for k, f in faces.items() if f.geomType() == "CYLINDER")


def test_fillet_rolled_along_two_planes():
    g, faces = written(BODY.val())
    fid = rounded(faces)
    top = next(k for k, f in faces.items() if f.geomType() == "PLANE" and f.Center().z > 9.9)
    side = next(k for k, f in faces.items() if f.geomType() == "PLANE" and f.Center().x > 39.9)
    way = [CENTRE + [0, y, 0] for y in (0, 9, 21, 30)]
    g["curves"].append({"id": "way", "geometry": solved({"kind": "nurbs", "degree": 1, "knots": [0, 0, 9, 21, 30, 30], "poles": {"kind": "polynomial", "points": [xyz(p) for p in way]}})})
    set_surface(g, "s" + fid[1:], {"kind": "blend", "supports": [{"surface": "s" + k[1:], "reversed": False} for k in (top, side)], "spine": "way",
                                   "radius": {"kind": "constant", "signed_radius": -R}, "cross_section": "circular"})
    assert mended(g, faces, fid) == 0


def test_offset_of_a_surface_that_is_too_small():
    g, faces = written(BODY.val())
    top = next(k for k, f in faces.items() if f.geomType() == "PLANE" and f.Center().z > 9.9)
    rows = [[xyz((x, y, 7)) for y in (2, 28)] for x in (2, 32)]  # 3 below the face, and 2 short of its edge all round
    g["surfaces"].append({"id": "low", "geometry": solved({"kind": "nurbs", "u_degree": 1, "v_degree": 1, "u_knots": [0, 0, 1, 1], "v_knots": [0, 0, 1, 1], "poles": {"kind": "polynomial", "rows": rows}})})
    set_surface(g, "s" + top[1:], {"kind": "offset", "support": "low", "distance": 3.0, "linear_support_extension": True})
    assert mended(g, faces, top) == 0


@pytest.mark.parametrize("lost_edges", [0, 1])
def test_strip_known_only_by_its_edges(lost_edges):
    g, faces = written(BODY.val())
    fid = rounded(faces)
    next(s for s in g["surfaces"] if s["id"] == "s" + fid[1:])["geometry"] = solved({"kind": "unknown"})
    body = faces[fid]
    if lost_edges:  # one of its long edges has no curve either
        k = next(i for i, e in enumerate(BODY.val().Edges()) if e.geomType() == "LINE" and any(e.isSame(x) for x in body.Edges()))
        g["curves"][k]["geometry"] = solved({"kind": "unknown"})
    shape, missing, guessed = native_mend.mend(without(BODY.val(), body), g, report(fid))
    assert not missing and guessed == 1
    assert len(shape.Solids()) == 1 and shape.isValid() and shape.Volume() == pytest.approx(BODY.val().Volume(), rel=2e-4)


def half_shaft():
    """Half a shaft with a slanting end, rounded where the two meet"""
    body = cq.Workplane("XY").moveTo(-10, 0).threePointArc((0, -10), (10, 0)).close().extrude(30)
    body = body.cut(cq.Workplane("YZ").moveTo(-20, 12).lineTo(5, 22).lineTo(5, 40).lineTo(-20, 40).close().extrude(40, both=True))
    top = max((e for e in body.val().Edges() if e.geomType() != "LINE"), key=lambda e: e.Center().z)
    return body.val().fillet(1.5, [top])


def test_ball_between_a_cylinder_and_a_slanting_plane():
    """Neither of the long edges has a curve: only the way of the ball tells them"""
    body = half_shaft()
    g, faces = written(body)
    fid = next(k for k, f in faces.items() if f.geomType() not in ("PLANE", "CYLINDER"))
    beside = [k for k, f in faces.items() if k != fid and any(e.isSame(x) for e in f.Edges() for x in faces[fid].Edges())]
    left = cq.Compound.makeCompound([f for k, f in faces.items() if k != fid and k not in beside])  # cadmpeg cannot write these either
    lost = {"export": {"losses": [x for k in (fid, *beside) for x in report(k)["export"]["losses"]]}}
    shape, missing, guessed = native_mend.mend(left, g, lost)
    assert not missing and guessed == 1
    assert len(shape.Solids()) == 1 and shape.isValid() and shape.Volume() == pytest.approx(body.Volume(), rel=1e-4)
    new = min(shape.Faces(), key=lambda f: (f.Center() - faces[fid].Center()).Length)
    assert new.Area() == pytest.approx(faces[fid].Area(), rel=5e-3)


def test_the_other_part_of_a_circle():
    whole = cq.Edge.makeCircle(7, cq.Vector(1, 2, 3), cq.Vector(0, 1, 1), 0, 130)
    rest = native_mend._rest(whole)
    assert rest.Length() + whole.Length() == pytest.approx(14 * math.pi, rel=1e-5)
    assert (rest.startPoint() - whole.endPoint()).Length < 1e-6 and (rest.endPoint() - whole.startPoint()).Length < 1e-6
    assert native_mend._rest(cq.Edge.makeLine(cq.Vector(0, 0, 0), cq.Vector(1, 0, 0))) is None


def test_nothing_known_of_a_face_leaves_the_rest():
    g, faces = written(BODY.val())
    fid = next(k for k, f in faces.items() if len(f.Edges()) == 5)
    next(s for s in g["surfaces"] if s["id"] == "s" + fid[1:])["geometry"] = solved({"kind": "unknown"})
    shape, missing, guessed = native_mend.mend(without(BODY.val(), faces[fid]), g, report(fid))
    assert missing == {"surface": 1} and guessed == 0 and len(shape.Faces()) == 6 and not shape.Solids()


def test_a_cone_with_an_arc_that_goes_the_wrong_way_round_does_not_end_the_program():
    """OpenCASCADE crashes here where it is let look for the tip of the cone"""
    import subprocess
    import sys
    from pathlib import Path
    code = """
import math, cadquery as cq, native_mend as m
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeWire
from OCP.Geom import Geom_ConicalSurface
from OCP.gp import gp_Ax3, gp_Pnt, gp_Dir
s = Geom_ConicalSurface(gp_Ax3(gp_Pnt(0, 0, 0), gp_Dir(0, 0, 1)), -math.pi / 4, 20)
at = lambda r, z, t: cq.Vector(r * math.cos(t), r * math.sin(t), z)
arc = lambda r, z, a, b: cq.Edge.makeSpline([at(r, z, a + (b - a) * i / 40) for i in range(41)])
e = [arc(20, 0, 1, 2 * math.pi), cq.Edge.makeLine(at(20, 0, 0), at(17, 3, 0)), arc(17, 3, 0, 1), cq.Edge.makeLine(at(17, 3, 1), at(20, 0, 1))]
w = BRepBuilderAPI_MakeWire()
for x in e:
    w.Add(x.wrapped)
assert w.IsDone()
m.Mender._trimmed(s, [w.Wire()])
print("there")
"""
    r = subprocess.run([sys.executable, "-c", code], capture_output=True, text=True, cwd=Path(__file__).parent.parent)
    assert r.stdout.strip() == "there", r.stderr[-300:]


def test_a_body_between_two_shells():
    a, b = cq.Workplane().box(60, 50, 40).val(), cq.Workplane().box(20, 15, 10).val()
    new = native_mend.hollow([b, a])
    assert new.isValid() and len(new.Shells()) == 2 and new.Volume() == pytest.approx(a.Volume() - b.Volume())
    assert native_mend.hollow([a, b.translate(cq.Vector(200, 0, 0))]) is None


def test_points_given_twice_do_not_stop_a_curve():
    import numpy as np
    c = native_mend._through([np.array(p, float) for p in [(0, 0, 0), (1, 1, 0), (1, 1, 0), (2, 0, 1)]])
    assert c.EndPoint().Z() == pytest.approx(1)


def test_a_surface_that_goes_all_the_way_round():
    ring = [(0, 0), (30, 0), (30, 20), (0, 20), (0, 0)]
    g = {"u_degree": 1, "v_degree": 1, "u_knots": [0, 0, 1, 2, 3, 4, 4], "v_knots": [0, 0, 1, 1], "poles": {"rows": [[xyz((x, y, z)) for z in (0, 50)] for x, y in ring]}}
    assert native_mend._spline_surface({**g, "u_periodic": True}).IsUPeriodic() and not native_mend._spline_surface(g).IsUPeriodic()
    g["poles"]["rows"][-1] = [xyz((0, 4, z)) for z in (0, 50)]  # it only says so
    assert not native_mend._spline_surface({**g, "u_periodic": True}).IsUPeriodic()


def test_a_face_that_shrank_to_nothing_is_made_again():
    class Flat(cq.Face):
        def Area(self):
            return 0.0
    g, faces = written(BODY.val())
    fid = rounded(faces)
    m = native_mend.Mender(BODY.val(), g, {"export": {"losses": []}})
    m.written[fid] = Flat(faces[fid].wrapped)
    shape, missing = m.run()
    assert not missing and fid in m.lost and len(shape.Solids()) == 1 and shape.Volume() == pytest.approx(BODY.val().Volume(), rel=2e-5)
