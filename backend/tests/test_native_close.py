# What is almost a solid becomes one: made-up shapes only.
import os
import sys

import cadquery as cq
import pytest
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeSolid
from OCP.Geom import Geom_Plane
from OCP.gp import gp_Dir, gp_Pnt
from OCP.TopoDS import TopoDS

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import exchange  # noqa: E402
import native_cad  # noqa: E402
import native_close  # noqa: E402

BLOCK = cq.Workplane().box(40, 30, 20).faces(">Z").workplane().hole(8).val()


def without(shape, *gone):
    return cq.Compound.makeCompound([f for i, f in enumerate(shape.Faces()) if i not in gone])


def numbers(shape, test):
    return [i for i, f in enumerate(shape.Faces()) if test(f)]


@pytest.mark.parametrize("test", [lambda f: f.geomType() == "CYLINDER", lambda f: f.Center().x < -19, lambda f: f.Center().z > 9.9])
def test_a_hole_of_one_face_is_closed(test):
    gone = numbers(BLOCK, test)
    assert len(gone) == 1
    lost = BLOCK.Faces()[gone[0]]
    if lost.geomType() == "PLANE":  # the edges leave no other choice
        new, told = native_close.filled(without(BLOCK, *gone), [], 1)
        assert told == 1
    else:
        from OCP.BRep import BRep_Tool
        new, told = native_close.filled(without(BLOCK, *gone), [BRep_Tool.Surface_s(lost.wrapped)], 0)
        assert told == 0
    assert native_close.closed(new) and new.Volume() == pytest.approx(BLOCK.Volume(), abs=1e-3)


def test_nothing_is_made_up_without_a_word_of_the_file():
    assert native_close.filled(without(BLOCK, 0), [], 0) is None


def test_a_face_that_does_not_close_the_body_is_not_invented():
    a, b = numbers(BLOCK, lambda f: f.Center().x < -19) + numbers(BLOCK, lambda f: f.geomType() == "CYLINDER")
    assert native_close.filled(without(BLOCK, a, b), [], 1) is None


def test_a_surface_beside_the_hole_is_not_used():
    assert native_close.filled(without(BLOCK, *numbers(BLOCK, lambda f: f.Center().x < -19)), [Geom_Plane(gp_Pnt(-25, 0, 0), gp_Dir(1, 0, 0))], 0) is None


def test_a_solid_written_inside_out():
    m = BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(BLOCK.Shells()[0].wrapped.Reversed()))
    back = cq.Shape.cast(m.Solid())
    assert back.Volume() < 0 and not native_close.closed(back)
    new = native_close.outward(back)
    assert native_close.closed(new) and new.Volume() == pytest.approx(BLOCK.Volume())


def test_bodies_written_as_shells_of_one_solid():
    m = BRepBuilderAPI_MakeSolid()
    for s in (BLOCK, BLOCK.translate(cq.Vector(100, 0, 0))):
        m.Add(s.Shells()[0].wrapped)
    new = native_close.settled(cq.Shape.cast(m.Solid()))
    assert len(new.Solids()) == 2 and native_close.closed(new) and new.Volume() == pytest.approx(2 * BLOCK.Volume())


def pocketed(x):
    """A block whose upper face is written with the loops of a pocket and of a round hole at x"""
    block = cq.Workplane().box(40, 30, 20)
    both = block.cut(cq.Workplane().box(10, 10, 20).translate((0, 0, 5))).cut(cq.Workplane().circle(3).extrude(30, both=True).translate((x, 0, 0))).val()
    return both


def test_a_hole_that_touches_a_pocket_is_no_fault():
    touching = pocketed(8)
    top = next(f for f in touching.Faces() if f.Center().z > 9.9)
    assert len(top.Wires()) == 3
    assert native_close.closed(touching) and native_close.closed(pocketed(12))


def test_an_open_body_is_not_closed():
    assert not native_close.closed(without(BLOCK, 0)) and not native_close.closed(cq.Shape.cast(BRepBuilderAPI_MakeFace(BLOCK.Faces()[0].wrapped).Face()))


def test_an_edge_drawn_only_on_its_surface_gets_a_curve():
    g = {
        "surfaces": [{"id": "s", "geometry": {"kind": "solved", "value": {"kind": "cylinder", "origin": {"x": 0, "y": 0, "z": 0}, "axis": {"x": 0, "y": 0, "z": 1}, "ref_direction": {"x": 1, "y": 0, "z": 0}, "radius": 5.0}}}],
        "faces": [{"id": "f", "surface": "s"}], "loops": [{"id": "l", "face": "f"}],
        "curves": [{"id": "c", "geometry": {"kind": "procedural", "value": {}}}],
        "points": [{"id": "pa", "position": {"x": 5, "y": 0, "z": 0}}, {"id": "pb", "position": {"x": -5, "y": 0, "z": 10}}],
        "vertices": [{"id": "a", "point": "pa"}, {"id": "b", "point": "pb"}],
        "edges": [{"id": "e", "carrier": {"curve": "c"}, "ends": {"start": "a", "end": "b"}}],
        "coedges": [{"id": "k", "edge": "e", "owner_loop": "l", "pcurves": [{"pcurve": "p"}]}],
        "pcurves": [{"id": "p", "geometry": {"kind": "nurbs", "degree": 1, "knots": [0, 0, 1, 1], "poles": {"kind": "polynomial", "points": [{"u": 0, "v": 0}, {"u": 3.141592653589793, "v": 10}]}}}],
    }
    assert native_close.with_curves({"geometry": g}) == 1
    new = g["curves"][-1]["geometry"]["value"]
    at = new["poles"]["points"]
    assert g["edges"][0]["carrier"]["curve"] == g["curves"][-1]["id"] and new["kind"] == "nurbs"
    assert [round(at[0]["point"][k] if "point" in at[0] else at[0][k], 4) for k in "xyz"] == [5, 0, 0]


@pytest.mark.skipif(not native_cad.program(), reason="cadmpeg is not installed")
@pytest.mark.parametrize("ext", ["skp", "f3d"])
def test_hidden_bodies_stay_away(ext, monkeypatch, tmp_path):
    two = cq.Assembly().add(cq.Workplane().box(10, 10, 10), name="a").add(cq.Workplane().circle(4).extrude(5), name="b", loc=cq.Location((50, 0, 0)))
    two.export(str(tmp_path / "a.step"))
    real = native_cad._dump

    def dump(path):
        whole = real(path)
        g = whole["geometry"]
        balls = {f["shell"] for f in g["faces"] for s in g["surfaces"] if s["id"] == f["surface"] and "cylinder" in str(s["geometry"])}
        regions = {s["region"] for s in g["shells"] if s["id"] in balls}
        for b in g["bodies"]:
            b["visible"] = b["id"] not in {r["body"] for r in g["regions"] if r["id"] in regions}
        return whole

    monkeypatch.setattr(native_cad, "_dump", dump)
    r = native_cad.read([(f"a.{ext}", (tmp_path / "a.step").read_bytes())])
    flat = exchange.flattened(r)
    assert len(flat) == 1 and "gizlenmiş 1 grup ya da gövde" in r["notes"][0]


ROUND = cq.Workplane().circle(17).extrude(23).faces(">Z").edges().fillet(4).val()


def half_faced(shape):
    """The faces of a round body, each cut in two at the plane y = 0"""
    out = []
    for s in (1, -1):
        side = shape.intersect(cq.Workplane().box(200, 100, 200).translate((0, 50 * s, 0)).val())
        out += [f for f in side.Faces() if abs(f.Center().y) > 1e-6]
    return out


@pytest.mark.parametrize("kind", ["CYLINDER", "TORUS"])
def test_half_a_wall_round_an_axis_is_put_back(kind):
    F = half_faced(ROUND)
    lost = next(f for f in F if f.geomType() == kind)
    new, told = native_close.filled(cq.Compound.makeCompound([f for f in F if f is not lost]), [], 1)
    assert told == 1 and native_close.closed(new) and new.Volume() == pytest.approx(ROUND.Volume(), rel=1e-5)


def test_the_wall_of_a_hole_between_two_flat_faces():
    lost = numbers(BLOCK, lambda f: f.geomType() == "CYLINDER")
    new, told = native_close.filled(without(BLOCK, *lost), [], 1)
    assert told == 1 and native_close.closed(new) and new.Volume() == pytest.approx(BLOCK.Volume(), abs=1e-3)


def test_a_face_put_in_can_leave_a_smaller_hole():
    from OCP.BRep import BRep_Tool
    F = half_faced(ROUND)
    wall = next(f for f in F if f.geomType() == "CYLINDER")
    floor = [f for f in F if f.Center().z < 1e-6]
    left = [f for f in F if f is not wall and not any(f is x for x in floor)]
    new, told = native_close.filled(cq.Compound.makeCompound(left), [BRep_Tool.Surface_s(floor[0].wrapped)], 1)
    assert told == 1 and native_close.closed(new) and new.Volume() == pytest.approx(ROUND.Volume(), rel=1e-5)


def test_a_body_without_room_in_it_is_not_closed():
    f = cq.Face.makePlane(30, 20)
    m = BRepBuilderAPI_MakeSolid(native_close.sewn([f, f.translate(cq.Vector(0, 0, 1e-5))]).Shells()[0].wrapped)
    assert not native_close.closed(cq.Shape.cast(m.Solid()))


def test_a_ball_whose_pole_lies_in_the_way():
    ball = cq.Workplane().sphere(9).val().intersect(cq.Workplane().box(40, 40, 40).translate((23, 0, 0)).cut(cq.Workplane().box(40, 40, 40).translate((23, 24, 0))).val())
    f = next(f for f in ball.Faces() if f.geomType() == "SPHERE")
    new = native_close._ball(f)
    assert new and new.isValid() and new.Area() == pytest.approx(f.Area(), rel=1e-4)


def test_edges_drawn_as_lines_and_between_two_planes():
    plane = lambda i, o, n, r: {"id": i, "geometry": {"kind": "solved", "value": {"kind": "plane", "origin": dict(zip("xyz", o)), "normal": dict(zip("xyz", n)), "u_axis": dict(zip("xyz", r))}}}
    g = {
        "surfaces": [plane("s", (0, 0, 0), (0, 0, 1), (1, 0, 0)), plane("t", (0, 0, 0), (0, 1, 0), (1, 0, 0))],
        "faces": [{"id": "f", "surface": "s"}, {"id": "h", "surface": "t"}], "loops": [{"id": "l", "face": "f"}, {"id": "m", "face": "h"}],
        "curves": [{"id": "c", "geometry": {"kind": "procedural", "value": {}}}],
        "points": [{"id": "pa", "position": {"x": 1, "y": 0, "z": 0}}, {"id": "pb", "position": {"x": 14, "y": 0, "z": 0}}],
        "vertices": [{"id": "a", "point": "pa"}, {"id": "b", "point": "pb"}],
        "edges": [{"id": "e", "carrier": {"curve": "c"}, "ends": {"start": "a", "end": "b"}}],
        "coedges": [{"id": "k", "edge": "e", "owner_loop": "l"}, {"id": "n", "edge": "e", "owner_loop": "m"}], "pcurves": [],
    }
    assert native_close.with_curves({"geometry": g}) == 1
    assert g["edges"][0]["carrier"]["curve"] != "c"
