"""Feature-based B-rep builder on OpenCASCADE (via CadQuery/OCP)."""
import io
import math
import tempfile
import os

import cadquery as cq
from OCP.BRepPrimAPI import BRepPrimAPI_MakePrism, BRepPrimAPI_MakeRevol
from OCP.BRepBuilderAPI import BRepBuilderAPI_Sewing, BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace
from OCP.gp import gp_Vec, gp_Ax1, gp_Pnt, gp_Dir
from OCP.IGESControl import IGESControl_Reader
from OCP.IFSelect import IFSelect_RetDone


def V(x, y, z=0.0):
    return cq.Vector(float(x), float(y), float(z))


def _num(p, k, d=0.0):
    try:
        return float(p.get(k, d))
    except (TypeError, ValueError):
        return float(d)


def _wire_from_profile(pr, z=0.0):
    if pr.get("kind") == "circle":
        c = pr["c"]
        return cq.Wire.makeCircle(float(pr["r"]), V(c[0], c[1], z), V(0, 0, 1))
    if pr.get("kind") == "ellipse":
        c = pr["c"]
        rot = float(pr.get("rot", 0))
        rx, ry = float(pr["rx"]), float(pr["ry"])
        xdir = V(math.cos(rot), math.sin(rot), 0)
        if ry > rx:
            rx, ry = ry, rx
            xdir = V(-math.sin(rot), math.cos(rot), 0)
        e = cq.Edge.makeEllipse(rx, ry, V(c[0], c[1], z), V(0, 0, 1), xdir)
        return cq.Wire.assembleEdges([e])
    edges = []
    for s in pr["segs"]:
        if s["t"] == "line":
            a, b = s["p1"], s["p2"]
            if math.dist(a, b) < 1e-9:
                continue
            edges.append(cq.Edge.makeLine(V(a[0], a[1], z), V(b[0], b[1], z)))
        else:
            c, r, a0, a1 = s["c"], float(s["r"]), float(s["a0"]), float(s["a1"])
            if a1 < a0:
                a1 += 2 * math.pi
            am = (a0 + a1) / 2
            p = lambda a: V(c[0] + r * math.cos(a), c[1] + r * math.sin(a), z)
            ps = V(*s["p1"], z) if "p1" in s else p(a0)
            pe = V(*s["p2"], z) if "p2" in s else p(a1)
            edges.append(cq.Edge.makeThreePointArc(ps, p(am), pe))
    return cq.Wire.assembleEdges(edges)


def _faces_from_profiles(profiles, z=0.0):
    faces = [cq.Face.makeFromWires(_wire_from_profile(p, z)) for p in profiles]
    faces.sort(key=lambda f: -f.Area())
    used, result = set(), []
    for i, outer in enumerate(faces):
        if i in used:
            continue
        bo = outer.BoundingBox()
        inners = []
        for j in range(i + 1, len(faces)):
            if j in used:
                continue
            bi = faces[j].BoundingBox()
            if bi.xmin >= bo.xmin - 1e-6 and bi.xmax <= bo.xmax + 1e-6 and bi.ymin >= bo.ymin - 1e-6 and bi.ymax <= bo.ymax + 1e-6:
                inners.append(faces[j])
                used.add(j)
        f = outer
        for inn in inners:
            f = f.cut(inn)
        result.extend(f.Faces() if hasattr(f, "Faces") else [f])
    return result


def _transform(shape, p):
    rx, ry, rz = _num(p, "rx"), _num(p, "ry"), _num(p, "rz")
    if rx:
        shape = shape.rotate(V(0, 0, 0), V(1, 0, 0), rx)
    if ry:
        shape = shape.rotate(V(0, 0, 0), V(0, 1, 0), ry)
    if rz:
        shape = shape.rotate(V(0, 0, 0), V(0, 0, 1), rz)
    return shape.translate(V(_num(p, "x"), _num(p, "y"), _num(p, "z")))


def _sel_edges(shape, sel):
    wp = cq.Workplane().add(shape)
    if not sel or sel == "all":
        return shape.Edges()
    return wp.edges(sel).vals()


def _mesh_shape(positions):
    sew = BRepBuilderAPI_Sewing(1e-4)
    for i in range(0, len(positions) - 8, 9):
        pts = [positions[i + k:i + k + 3] for k in (0, 3, 6)]
        poly = BRepBuilderAPI_MakePolygon()
        for q in pts:
            poly.Add(gp_Pnt(*map(float, q)))
        poly.Close()
        if not poly.IsDone():
            continue
        mf = BRepBuilderAPI_MakeFace(poly.Wire(), True)
        if mf.IsDone():
            sew.Add(mf.Face())
    sew.Perform()
    return cq.Shape.cast(sew.SewedShape())


def _brep_from_text(text):
    return cq.Shape.importBrep(io.BytesIO(text.encode()))


def make_feature(f, bodies, include_mesh=False):
    t, p = f["type"], f.get("params", {})
    fid = f["id"]
    if t == "box":
        s = cq.Solid.makeBox(_num(p, "l", 50), _num(p, "w", 50), _num(p, "h", 50))
        bodies[fid] = _transform(s, p)
    elif t == "cylinder":
        bodies[fid] = _transform(cq.Solid.makeCylinder(_num(p, "r", 20), _num(p, "h", 50)), p)
    elif t == "sphere":
        bodies[fid] = _transform(cq.Solid.makeSphere(_num(p, "r", 25), angleDegrees1=-90, angleDegrees2=90), p)
    elif t == "cone":
        bodies[fid] = _transform(cq.Solid.makeCone(_num(p, "r1", 25), _num(p, "r2", 0), _num(p, "h", 50)), p)
    elif t == "torus":
        bodies[fid] = _transform(cq.Solid.makeTorus(_num(p, "R", 40), _num(p, "r", 10)), p)
    elif t == "wedge":
        l, w, h = _num(p, "l", 60), _num(p, "w", 40), _num(p, "h", 30)
        pts = [V(0, 0, 0), V(l, 0, 0), V(0, 0, h), V(0, 0, 0)]
        face = cq.Face.makeFromWires(cq.Wire.makePolygon(pts))
        bodies[fid] = _transform(cq.Solid.extrudeLinear(face, V(0, w, 0)), p)
    elif t == "extrude":
        h = _num(p, "h", 20)
        z = _num(p, "z", 0)
        solids = []
        for face in _faces_from_profiles(p["profiles"], z):
            if _num(p, "taper"):
                solids.append(cq.Solid.extrudeLinear(face, V(0, 0, h), taper=_num(p, "taper")))
            else:
                solids.append(cq.Shape.cast(BRepPrimAPI_MakePrism(face.wrapped, gp_Vec(0, 0, h)).Shape()))
        s = solids[0]
        for o in solids[1:]:
            s = s.fuse(o)
        if _num(p, "symmetric"):
            s = s.translate(V(0, 0, -h / 2))
        bodies[fid] = s
    elif t == "revolve":
        a1, a2 = p["axis"]
        d = (a2[0] - a1[0], a2[1] - a1[1])
        ax = gp_Ax1(gp_Pnt(a1[0], a1[1], 0), gp_Dir(d[0], d[1], 0))
        ang = math.radians(_num(p, "angle", 360))
        solids = [cq.Shape.cast(BRepPrimAPI_MakeRevol(face.wrapped, ax, ang).Shape()) for face in _faces_from_profiles(p["profiles"])]
        s = solids[0]
        for o in solids[1:]:
            s = s.fuse(o)
        bodies[fid] = s
    elif t == "imported":
        bodies[fid] = _brep_from_text(p["brep"])
    elif t == "mesh":
        if include_mesh:
            bodies[fid] = _mesh_shape(p["positions"])
    else:
        tgt = p.get("target")
        if tgt not in bodies:
            raise ValueError("Hedef gövde bulunamadı")
        s = bodies[tgt]
        if t == "fillet":
            s = s.fillet(_num(p, "r", 2), _sel_edges(s, p.get("edges", "all")))
        elif t == "chamfer":
            s = s.chamfer(_num(p, "d", 2), None, _sel_edges(s, p.get("edges", "all")))
        elif t == "hole":
            bb = s.BoundingBox()
            n = V(_num(p, "nx", 0), _num(p, "ny", 0), _num(p, "nz", 1)).normalized()
            depth = _num(p, "depth", 0) or bb.DiagonalLength * 2
            c = V(_num(p, "x"), _num(p, "y"), _num(p, "z", bb.zmax))
            cyl = cq.Solid.makeCylinder(_num(p, "d", 10) / 2, depth + 0.01, c + n * 0.01, n * -1)
            s = s.cut(cyl)
        elif t == "shell":
            wp = cq.Workplane().add(s)
            s = wp.faces(p.get("faces", ">Z")).shell(-abs(_num(p, "t", 2))).val()
        elif t == "boolean":
            for tool in p.get("tools", []):
                if tool not in bodies or tool == tgt:
                    continue
                o = bodies.pop(tool)
                op = p.get("op", "union")
                s = s.fuse(o) if op == "union" else s.cut(o) if op == "subtract" else s.intersect(o)
            s = s.clean()
        elif t == "move":
            s = _transform(s, p)
        elif t == "mirror":
            s = s.mirror(p.get("plane", "YZ"), V(_num(p, "x"), _num(p, "y"), _num(p, "z")))
        elif t == "pattern":
            n = max(1, int(_num(p, "count", 3)))
            copies = [s]
            for i in range(1, n):
                if p.get("kind") == "polar":
                    copies.append(s.rotate(V(_num(p, "cx"), _num(p, "cy"), 0), V(_num(p, "cx"), _num(p, "cy"), 1), _num(p, "angle", 360) / n * i))
                else:
                    copies.append(s.translate(V(_num(p, "dx", 60) * i, _num(p, "dy") * i, _num(p, "dz") * i)))
            s = copies[0]
            for o in copies[1:]:
                s = s.fuse(o)
        else:
            raise ValueError(f"Bilinmeyen özellik: {t}")
        bodies[tgt] = s


def build_shapes(features, include_mesh=False):
    bodies, errors = {}, []
    for f in features:
        if f.get("suppressed"):
            continue
        try:
            make_feature(f, bodies, include_mesh)
        except Exception as e:  # report per-feature failures to the model tree
            errors.append({"id": f["id"], "message": str(e) or e.__class__.__name__})
    return bodies, errors


def _edges_of(shape):
    out = []
    for e in shape.Edges():
        try:
            n = 2 if e.geomType() == "LINE" else 32
            pts = [e.positionAt(i / (n - 1)) for i in range(n)]
        except Exception:
            continue
        for a, b in zip(pts, pts[1:]):
            out.extend([round(a.x, 4), round(a.y, 4), round(a.z, 4), round(b.x, 4), round(b.y, 4), round(b.z, 4)])
    return out


def tessellate(shape):
    bb = shape.BoundingBox()
    tol = max(bb.DiagonalLength / 1500, 0.01)
    verts, tris = shape.tessellate(tol, 0.3)
    pos = []
    for v in verts:
        pos.extend([round(v.x, 4), round(v.y, 4), round(v.z, 4)])
    idx = [i for t in tris for i in t]
    try:
        vol = shape.Volume()
    except Exception:
        vol = 0
    return {
        "positions": pos,
        "indices": idx,
        "edges": _edges_of(shape),
        "volume": round(vol, 3),
        "area": round(shape.Area(), 3),
        "bbox": [bb.xmin, bb.ymin, bb.zmin, bb.xmax, bb.ymax, bb.zmax],
        "solid": shape.isValid() and len(shape.Solids()) > 0,
    }


def build(features):
    bodies, errors = build_shapes(features)
    names = {f["id"]: f.get("name", f["id"]) for f in features}
    out = []
    for bid, s in bodies.items():
        try:
            out.append({"id": bid, "name": names.get(bid, bid), **tessellate(s)})
        except Exception as e:
            errors.append({"id": bid, "message": f"Tessellation: {e}"})
    return {"bodies": out, "errors": errors}


def export(features, fmt):
    bodies, errors = build_shapes(features, include_mesh=True)
    if not bodies:
        raise ValueError("Dışa aktarılacak gövde yok")
    names = {f["id"]: f.get("name", f["id"]) for f in features}
    suffix = {"step": ".step", "stl": ".stl", "brep": ".brep", "iges": ".igs"}[fmt]
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "out" + suffix)
        if fmt == "step":
            assy = cq.Assembly(name="OpenCAD_Model")
            used = set()
            for bid, s in bodies.items():
                base = str(names.get(bid, bid)).replace(" ", "_") or bid
                name, k = base, 2
                while name in used:
                    name, k = f"{base}_{k}", k + 1
                used.add(name)
                assy.add(s, name=name)
            assy.export(path, exportType="STEP")
        else:
            comp = cq.Compound.makeCompound(list(bodies.values()))
            if fmt == "stl":
                comp.exportStl(path, tolerance=0.01, angularTolerance=0.1)
            elif fmt == "brep":
                comp.exportBrep(path)
            else:
                _write_iges(comp, path)
        with open(path, "rb") as fh:
            return fh.read(), errors


def _write_iges(shape, path):
    from OCP.IGESControl import IGESControl_Writer
    w = IGESControl_Writer("MM", 1)
    w.AddShape(shape.wrapped)
    w.ComputeModel()
    w.Write(path)


def import_cad(data: bytes, ext: str):
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "in." + ext)
        with open(path, "wb") as fh:
            fh.write(data)
        if ext in ("step", "stp"):
            vals = cq.importers.importStep(path).vals()
            shape = vals[0] if len(vals) == 1 else cq.Compound.makeCompound(vals)
        elif ext in ("iges", "igs"):
            r = IGESControl_Reader()
            if r.ReadFile(path) != IFSelect_RetDone:
                raise ValueError("IGES okunamadı")
            r.TransferRoots()
            shape = cq.Shape.cast(r.OneShape())
        elif ext == "brep":
            shape = cq.Shape.importBrep(path)
        else:
            raise ValueError("Desteklenmeyen biçim")
    buf = io.BytesIO()
    shape.exportBrep(buf)
    return buf.getvalue().decode()
