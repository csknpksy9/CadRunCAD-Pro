"""Feature-based B-rep builder on OpenCASCADE (via CadQuery/OCP)."""
import hashlib
import io
import json
import logging
import math
import os
import tempfile
import threading
import time
from collections import OrderedDict

import cadquery as cq
from OCP.BRepBuilderAPI import BRepBuilderAPI_Copy, BRepBuilderAPI_Sewing, BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace
from OCP.gp import gp_Ax1, gp_Pnt, gp_Dir
from OCP.IGESControl import IGESControl_Reader
from OCP.IFSelect import IFSelect_RetDone

import assembly
import evaluate
import exchange
import features
import kernel
import members
import meshwork
import sheet
from kernel import Body, Frame, boolean, mirroring, rotation, transformed, translation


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


def _brep_text(shape):
    buf = io.BytesIO()
    shape.exportBrep(buf)
    return buf.getvalue().decode()


def _brep_from_text(text):
    return cq.Shape.importBrep(io.BytesIO(text.encode()))


def make_feature(f, st, include_mesh=False):
    """Adds one feature to the state of the model (features.State)."""
    t, p, fid, bodies = f["type"], f.get("params", {}), f["id"], st.bodies
    if t == "part":
        return assembly.make_part(st, fid, p, lambda feats: build_state(feats, include_mesh))
    if t in features.MAKERS and features.handles(t, p):
        return features.MAKERS[t](st, fid, p)
    s = None
    if t == "box":
        s = cq.Solid.makeBox(_num(p, "l", 50), _num(p, "w", 50), _num(p, "h", 50))
    elif t == "cylinder":
        s = cq.Solid.makeCylinder(_num(p, "r", 20), _num(p, "h", 50))
    elif t == "sphere":
        s = cq.Solid.makeSphere(_num(p, "r", 25), angleDegrees1=-90, angleDegrees2=90)
    elif t == "cone":
        s = cq.Solid.makeCone(_num(p, "r1", 25), _num(p, "r2", 0), _num(p, "h", 50))
    elif t == "torus":
        s = cq.Solid.makeTorus(_num(p, "R", 40), _num(p, "r", 10))
    elif t == "wedge":
        l, w, h = _num(p, "l", 60), _num(p, "w", 40), _num(p, "h", 30)
        face = cq.Face.makeFromWires(cq.Wire.makePolygon([V(0, 0, 0), V(l, 0, 0), V(0, 0, h), V(0, 0, 0)]))
        s = cq.Solid.extrudeLinear(face, V(0, w, 0))
    if s is not None:
        return st.put(fid, Body(_transform(s, p).wrapped, fid=fid))
    if t == "extrude":  # a copy of closed shapes of the 2D drawing
        h, z = _num(p, "h", 20), _num(p, "z", 0)
        if _num(p, "symmetric"):
            z -= h / 2
        faces = [(face.wrapped, {}) for face in _faces_from_profiles(p["profiles"], z)]
        return st.apply(fid, features.prism(faces, cq.Vector(0, 0, h), fid, _num(p, "taper")), p.get("op", "new"), p.get("target"))
    if t == "revolve":
        a1, a2 = p["axis"]
        ax = gp_Ax1(gp_Pnt(a1[0], a1[1], 0), gp_Dir(a2[0] - a1[0], a2[1] - a1[1], 0))
        faces = [(face.wrapped, {}) for face in _faces_from_profiles(p["profiles"])]
        return st.apply(fid, features.revolved(faces, ax, _num(p, "angle", 360), fid), p.get("op", "new"), p.get("target"))
    if t == "imported":
        return st.put(fid, Body(_brep_from_text(p["brep"]).wrapped, fid=fid))
    if t == "mesh":
        return st.put(fid, Body(_mesh_shape(p["positions"]).wrapped, fid=fid)) if include_mesh else None
    if t not in LEGACY:
        raise ValueError(f"Bilinmeyen özellik: {t}")
    tgt = st.real(p.get("target"))
    if tgt not in bodies:
        raise ValueError("Hedef gövde bulunamadı")
    b = bodies[tgt]
    s = b.cq()
    if t == "fillet":
        b = features.filleted(b, [e.wrapped for e in _sel_edges(s, p.get("edges", "all"))], _num(p, "r", 2), fid)
    elif t == "chamfer":
        b = features.chamfered(b, [e.wrapped for e in _sel_edges(s, p.get("edges", "all"))], _num(p, "d", 2), 0, fid)
    elif t == "hole":
        bb = s.BoundingBox()
        n = V(_num(p, "nx", 0), _num(p, "ny", 0), _num(p, "nz", 1)).normalized()
        depth = _num(p, "depth", 0) or bb.DiagonalLength * 2
        c = V(_num(p, "x"), _num(p, "y"), _num(p, "z", bb.zmax))
        cyl = cq.Solid.makeCylinder(_num(p, "d", 10) / 2, depth + 0.01, c + n * 0.01, n * -1)
        return st.apply(fid, Body(cyl.wrapped, fid=fid), "cut", tgt)
    elif t == "shell":
        b = features.shelled(b, [q.wrapped for q in cq.Workplane().add(s).faces(p.get("faces", ">Z")).vals()], _num(p, "t", 2), False, fid)
    elif t == "boolean":
        op = {"union": "add", "subtract": "cut", "intersect": "common"}[p.get("op", "union")]
        tools = [q for q in dict.fromkeys(st.real(x) for x in p.get("tools", [])) if q in bodies and q != tgt]
        for q in tools:  # one after the other: common to all of them, not to any of them
            b = boolean(op, b, [bodies[q]], fid)
            if b is None:
                raise ValueError("Geriye hiçbir şey kalmıyor")
        for q in tools:
            st.absorb(q, tgt)
    elif t == "move":
        if p.get("copy"):
            return st.put(fid, Body(_transform(s, p).wrapped, {i: tuple(f"{fid}/{n}" for n in q) for i, q in enumerate(b.names, 1)}, fid))
        b = Body(_transform(s, p).wrapped, dict(enumerate(b.names, 1)), fid)
    elif t == "mirror":
        n = {"XY": (0, 0, 1), "YZ": (1, 0, 0), "XZ": (0, 1, 0)}[p.get("plane", "YZ")]
        b = transformed(b, mirroring(Frame((_num(p, "x"), _num(p, "y"), _num(p, "z")), n)))
    elif t == "pattern":
        n, copies = max(1, int(_num(p, "count", 3))), []
        for i in range(1, n):
            if p.get("kind") == "polar":
                mv = rotation(gp_Ax1(gp_Pnt(_num(p, "cx"), _num(p, "cy"), 0), gp_Dir(0, 0, 1)), _num(p, "angle", 360) / n * i)
            else:
                mv = translation(V(_num(p, "dx", 60) * i, _num(p, "dy") * i, _num(p, "dz") * i))
            copies.append(transformed(b, mv, f"{fid}/{i}"))
        b = boolean("add", b, copies, fid) if copies else b
    bodies[tgt] = b


LEGACY = ("fillet", "chamfer", "hole", "shell", "boolean", "move", "mirror", "pattern")

# States of the model after each feature, so that a change is computed from the changed feature on.
_rows = {}  # id of a shape: (shape, row of the cut list)
_states, _took, _lock, KEEP = OrderedDict(), {}, threading.RLock(), 300


def _said(f):
    return json.dumps([f["id"], f["type"], f.get("params", {})], sort_keys=True).encode()


def build_state(feats, include_mesh=False):
    """→ features.State after all features, with .errors"""
    key, st = hashlib.sha1(b"mesh" if include_mesh else b""), features.State()
    with _lock:
        for f in feats:
            if f.get("suppressed"):
                continue
            key.update(_said(f))
            k = key.hexdigest()
            if k in _states:
                st = _states[k]
                _states.move_to_end(k)
                continue
            new, begun = st.copy(), time.perf_counter()
            try:
                make_feature(f, new, include_mesh)
            except assembly.Partly as e:
                new.errors.append({"id": f["id"], "message": str(e)})
            except Exception as e:  # the feature is left out and marked in the model tree
                new = st.copy()
                msg = str(e).strip() if isinstance(e, (ValueError, KeyError)) else ""
                new.errors.append({"id": f["id"], "message": msg or REFUSED.get(f["type"], "Bu değerlerle geometri oluşturulamadı")})
                logging.info("feature %s (%s): %r", f["id"], f["type"], e)
            st = _states[k] = new
            _took[k] = time.perf_counter() - begun
            while len(_states) > KEEP + 2 * len(feats):
                _took.pop(_states.popitem(last=False)[0], None)
    return st


REFUSED = {
    "fillet": "Bu yarıçap bu kenarlara sığmıyor; daha küçük bir değer deneyin",
    "chamfer": "Bu pah bu kenarlara sığmıyor; daha küçük bir değer deneyin",
    "shell": "Kabuk oluşturulamadı; et kalınlığını küçültün veya başka bir yüz seçin",
    "draft": "Bu yüzlere bu eğim verilemiyor",
}


def build_shapes(feats, include_mesh=False):
    st = build_state(feats, include_mesh)
    return {k: b.cq() for k, b in st.bodies.items()}, list(st.errors)


def tessellate(shape):
    return kernel.mesh(Body(shape.wrapped))


def cut_row(st, bid, b):
    """What the cut list says of a member: its section, length and end angles."""
    bar = st.bars.get(bid)
    if not bar:
        return {}
    whole = bar.get("of") or b
    row = _rows.get(id(whole.shape))
    if row is None or row[0] is not whole.shape:
        while len(_rows) > 2000:
            _rows.pop(next(iter(_rows)))
        row = _rows[id(whole.shape)] = (whole.shape, members.cut_row(whole, bar))
    return {"cut": row[1]}


def build(feats):
    with _lock:
        st, names, out = build_state(feats), {f["id"]: f.get("name", f["id"]) for f in feats}, []
        errors = list(st.errors)
        for bid, b in st.bodies.items():
            try:
                out.append({"id": bid, "src": st.src.get(bid, bid), "name": names.get(bid.split("/")[0], bid), **kernel.mesh(b), **cut_row(st, bid, b)})
            except Exception as e:
                errors.append({"id": bid, "message": f"Tessellation: {e}"})
        owners = {f["id"]: st.owner(f["id"]) for f in feats if st.owner(f["id"])}
        return {"bodies": out, "errors": errors, "frames": {k: v.json() for k, v in st.frames.items()}, "owners": owners, "ext": every_ext(st), "mates": st.mates, "paths": {k: v["pts"] for k, v in st.paths.items()}, "axes": {k: {"o": list(o.toTuple()), "n": list(d.toTuple())} for k, (o, d) in st.lines.items()}}


def every_ext(st):
    """Model edges copied into sketches, also those inside parts."""
    out = dict(st.ext)
    for p in st.parts.values():
        out.update(every_ext(p))
    return out


def with_state(feats, work):
    """What `work` finds in the finished model."""
    with _lock:
        return work(build_state(feats))


def clashes(feats, clearance=0.0):
    with _lock:
        return assembly.clashes(build_state(feats), clearance)


def evaluated(feats, kind, p):
    with _lock:
        st = build_state(feats)
        if kind == "speed":
            return {"rows": _speeds(feats)}
        return evaluate.evaluate(st, kind, p)


def meshed(op, b):
    """Mesh tools. "make" turns a body into a mesh with the wanted accuracy."""
    if op != "make":
        r = meshwork.work(op, b.positions, b.params)
        s = r.pop("shape", None)
        return {**r, "brep": _brep_text(s), "faces": len(s.Faces())} if s is not None else r
    with _lock:
        st = build_state(b.features)
        if b.target not in st.bodies:
            raise ValueError("Gövde bulunamadı")
        s = st.bodies[b.target].cq().copy()
    s.wrapped = BRepBuilderAPI_Copy(s.wrapped, True, False).Shape()  # without the mesh that is there for the screen
    P, T = s.tessellate(max(1e-3, float(b.params.get("tol") or 0.1)), math.radians(float(b.params.get("angle") or 15)))
    P = [q.toTuple() for q in P]
    flat = [round(c, 5) for t in T for i in t for c in P[i]]
    return {"positions": flat, "info": meshwork.info(*meshwork.welded(flat))}


def _speeds(feats):
    """How long each feature took when it was last computed, in seconds."""
    key, rows = hashlib.sha1(), []
    for f in feats:
        if f.get("suppressed"):
            continue
        key.update(_said(f))
        rows.append({"id": f["id"], "name": f.get("name", f["id"]), "type": f["type"], "t": round(_took.get(key.hexdigest(), 0.0), 4)})
    return rows


def flat_pattern(feats, p):
    with _lock:
        return sheet.drawing(build_state(feats), p)


def areas(feats, sketch):
    """The areas between the curves of a sketch, for choosing which of them a feature uses."""
    with _lock:
        return features.areas(build_state(feats).sketch(sketch))


def project(feats, plane, refs):
    """Edges of the model (or all edges of a face) dropped onto a sketch plane, as 2D curves with the edge each came from."""
    with _lock:
        st = build_state(feats)
        return features.project(st, st.frame(plane), refs)


def export(feats, fmt):
    bodies, errors = build_shapes(feats, include_mesh=True)
    if not bodies:
        raise ValueError("Dışa aktarılacak gövde yok")
    names = {f["id"]: f.get("name", f["id"]) for f in feats}
    if fmt in exchange.MESHES:
        with _lock:
            return exchange.write_mesh([(names.get(bid, bid), s) for bid, s in bodies.items()], fmt), errors
    suffix = {"step": ".step", "stl": ".stl", "brep": ".brep", "iges": ".igs"}[fmt]
    with tempfile.TemporaryDirectory() as d:
        path = os.path.join(d, "out" + suffix)
        if fmt == "step":
            assy = cq.Assembly(name="OpenCAD_Model")
            used = set()
            for bid, s in bodies.items():
                base = str(names.get(bid.split("/")[0], bid)).replace(" ", "_") or bid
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
    return _brep_text(shape)
