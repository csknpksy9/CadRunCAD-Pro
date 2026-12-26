"""Files of other programs: assemblies (STEP, IGES, FreeCAD), drawings in PDF, triangle meshes (written, and turned into solids)."""
import gzip
import io
import json
import math
import os
import struct
import tempfile
import zipfile
from xml.etree import ElementTree
from xml.sax.saxutils import quoteattr

import cadquery as cq
from OCP.BRep import BRep_Tool
from OCP.BRepBuilderAPI import BRepBuilderAPI_MakePolygon, BRepBuilderAPI_MakeFace, BRepBuilderAPI_MakeSolid, BRepBuilderAPI_Sewing
from OCP.IFSelect import IFSelect_RetDone
from OCP.IGESCAFControl import IGESCAFControl_Reader
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.ShapeUpgrade import ShapeUpgrade_UnifySameDomain
from OCP.STEPCAFControl import STEPCAFControl_Reader
from OCP.TCollection import TCollection_ExtendedString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_Label, TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopExp import TopExp
from OCP.TopLoc import TopLoc_Location
from OCP.TopTools import TopTools_IndexedMapOfShape
from OCP.TopoDS import TopoDS
from OCP.XCAFDoc import XCAFDoc_ColorCurv, XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_DocumentTool, XCAFDoc_ShapeTool
from OCP.gp import gp_Pnt, gp_Trsf

import embedded
import gdt
from kernel import Body

IDENTITY = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]
UNPACKED = 1 << 30  # an archive may not grow past this in memory


def _member(z, name):
    if z.getinfo(name).file_size > UNPACKED:
        raise ValueError("Arşivin içindeki dosya çok büyük")
    return z.read(name)


def unpacked(data, ext):
    """STEP files also come compressed (.stpz, .stp.gz)."""
    if data[:2] == b"\x1f\x8b":
        with gzip.GzipFile(fileobj=io.BytesIO(data)) as g:
            out = g.read(UNPACKED + 1)
        if len(out) > UNPACKED:
            raise ValueError("Arşivin içindeki dosya çok büyük")
        return out
    if ext in ("stpz", "stepz") and data[:2] == b"PK":
        with zipfile.ZipFile(io.BytesIO(data)) as z:
            return _member(z, next(n for n in z.namelist() if n.lower().endswith((".stp", ".step", ".p21"))))
    return data


# ---------- parts and where they stand ----------
# { parts: { id: { name, color?, features } }, components: [ { id, type: "component", name, params: { part, m } } ] }
# m is a 3x4 matrix, row by row, in mm. A part that stands in several places is kept once; the features of a
# sub-assembly are components again.

class Assembly:
    def __init__(self, fmt):
        self.fmt, self.parts, self.n, self.used = fmt, {}, 0, set()

    def part(self, name, features, color=None):
        pid = f"p{len(self.parts) + 1}"
        self.parts[pid] = {"name": name or f"Parça{len(self.parts) + 1}", **({"color": color} if color else {}), "features": features}
        return pid

    def solid(self, name, shape, color=None):
        self.n += 1
        return self.part(name, [{"id": f"i{self.n}", "type": "imported", "name": name or f"Gövde{self.n}", "params": {"brep": brep_text(shape), "format": self.fmt}, "suppressed": False}], color)

    def component(self, pid, m, name=None):
        self.n += 1
        return {"id": f"c{self.n}", "type": "component", "name": name or self.parts[pid]["name"], "params": {"part": pid, "m": m}, "suppressed": False}


def brep_text(shape):
    buf = io.BytesIO()
    cq.Shape.cast(shape).exportBrep(buf)
    return buf.getvalue().decode()


def matrix(loc):
    t = loc.Transformation()
    return [t.Value(r, c) for r in (1, 2, 3) for c in (1, 2, 3, 4)]


def combined(a, b):
    """The matrix that first does b, then a."""
    A, B = [[*m[0:4]] + [*m[4:8]] + [*m[8:12]] + [0, 0, 0, 1] for m in (a, b)]
    return [sum(A[r * 4 + k] * B[k * 4 + c] for k in range(4)) for r in range(3) for c in range(4)]


def location(m):
    t = gp_Trsf()
    t.SetValues(*map(float, m))
    return TopLoc_Location(t)


def has_faces(shape):
    return not shape.IsNull() and bool(cq.Shape.cast(shape).Faces())


def _label_name(label):
    a = TDataStd_Name()
    return a.Get().ToExtString().strip() if label.FindAttribute(TDataStd_Name.GetID_s(), a) else ""


def _read_xcaf(path, iges):
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
    XCAFDoc_DocumentTool.SetLengthUnit_s(doc, 0.001)
    r = IGESCAFControl_Reader() if iges else STEPCAFControl_Reader()
    r.SetNameMode(True)
    r.SetColorMode(True)
    if not iges:
        r.SetGDTMode(True)
    if r.ReadFile(path) != IFSelect_RetDone or not r.Transfer(doc):
        raise ValueError("dosyanın yapısı çözülemedi")
    asm, sizes, bodies = Assembly("IGES" if iges else "STEP"), [], {}
    said, rest, loose, infos = {}, embedded.Info(), [], {}
    if not iges:
        sizes, loose = gdt.read(doc, path)
        with open(path, "rb") as fh:
            said, rest = embedded.step(fh.read())
    shapes, colors, seen = XCAFDoc_DocumentTool.ShapeTool_s(doc.Main()), XCAFDoc_DocumentTool.ColorTool_s(doc.Main()), {}

    def color(label):
        c = Quantity_Color()
        for kind in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen, XCAFDoc_ColorCurv):
            if colors.GetColor_s(label, kind, c):
                rgb = c.Values(Quantity_TOC_sRGB)
                return "#%02x%02x%02x" % tuple(round(max(0, min(1, v)) * 255) for v in rgb)
        return None

    def entry(label):
        """The part or sub-assembly of a label; None if nothing in it has a surface."""
        key = (label.Tag(), label.Father().Tag())
        if key not in seen:
            seen[key] = None
            if XCAFDoc_ShapeTool.IsAssembly_s(label):
                kids = children(label)
                seen[key] = asm.part(_label_name(label), kids, color(label)) if kids else None
            else:
                shape = XCAFDoc_ShapeTool.GetShape_s(label)
                if has_faces(shape):
                    c = color(label)
                    if not c:  # often only the solid inside carries the colour
                        subs = TDF_LabelSequence()
                        XCAFDoc_ShapeTool.GetSubShapes_s(label, subs)
                        found = {color(subs.Value(i)) for i in range(1, subs.Length() + 1)} - {None}
                        c = found.pop() if len(found) == 1 else None
                    seen[key] = pid = asm.solid(_label_name(label), shape, c)
                    body = Body(shape, fid=asm.parts[pid]["features"][0]["id"])
                    more = {"pmi": gdt.attached(sizes, body) if sizes else [], "paint": gdt.painted(doc, label, body, c)}
                    bodies[pid] = shape
                    asm.parts[pid].update({k: v for k, v in more.items() if v})
        return seen[key]

    def children(label):
        seq, out = TDF_LabelSequence(), []
        XCAFDoc_ShapeTool.GetComponents_s(label, seq)
        for i in range(1, seq.Length() + 1):
            c, ref = seq.Value(i), TDF_Label()
            if XCAFDoc_ShapeTool.GetReferredShape_s(c, ref):
                pid = entry(ref)
                if pid:
                    name = _label_name(c)
                    out.append(asm.component(pid, matrix(XCAFDoc_ShapeTool.GetLocation_s(c)), None if name.startswith(("NAUO", "=>[")) or name.isdigit() else name))
        return out

    roots, comps = TDF_LabelSequence(), []
    shapes.GetFreeShapes(roots)
    for i in range(1, roots.Length() + 1):
        root = roots.Value(i)
        if XCAFDoc_ShapeTool.IsAssembly_s(root):
            kids = children(root)
            # the file as a whole is the assembly, so a single root is not one more level
            comps += kids if roots.Length() == 1 else [asm.component(asm.part(_label_name(root), kids), IDENTITY)] if kids else []
        else:
            pid = entry(root)
            if pid:
                comps.append(asm.component(pid, IDENTITY))
    # what the file says beside the shapes goes to the part it names, and the rest to the only part or to the file as a whole
    whole = embedded.Info()
    for pid, p in asm.parts.items():
        body = bodies.get(pid)
        more = said.pop(p["name"], None) or embedded.Info()
        if len(bodies) == 1 and body:
            whole = more
        if body and any(q[1] for q in loose):
            has = TopTools_IndexedMapOfShape()
            TopExp.MapShapes_s(body, has)
            for q in [q for q in loose if any(has.Contains(s) for s in q[1])]:
                more.see(q[0])
                loose.remove(q)
        infos[pid] = more
    for q in [rest, *(said.values() if len(bodies) == 1 else [said[n] for n in {_label_name(roots.Value(i)) for i in range(1, roots.Length() + 1)} & said.keys()])]:
        whole.take(q)
    for q in loose:
        whole.see(q[0])
    for pid, more in infos.items():
        if more.out():
            asm.parts[pid]["info"] = more.out()
    return asm.parts, comps, None if len(bodies) == 1 else whole.out()


# ---------- FreeCAD ----------

def _placement(el):
    p = el.find(".//PropertyPlacement") if el is not None else None
    if p is None:
        return IDENTITY
    x, y, z, w = (float(p.get(k, d)) for k, d in (("Q0", 0), ("Q1", 0), ("Q2", 0), ("Q3", 1)))
    n = math.sqrt(x * x + y * y + z * z + w * w) or 1
    x, y, z, w = x / n, y / n, z / n, w / n
    return [1 - 2 * (y * y + z * z), 2 * (x * y - z * w), 2 * (x * z + y * w), float(p.get("Px", 0)),
            2 * (x * y + z * w), 1 - 2 * (x * x + z * z), 2 * (y * z - x * w), float(p.get("Py", 0)),
            2 * (x * z - y * w), 2 * (y * z + x * w), 1 - 2 * (x * x + y * y), float(p.get("Pz", 0))]


def _read_fcstd(data):
    asm = Assembly("FCSTD")
    with zipfile.ZipFile(io.BytesIO(data)) as z:
        files = set(z.namelist())
        if "Document.xml" not in files:
            raise ValueError("FreeCAD belgesi değil")
        xml = _member(z, "Document.xml")
        if b"<!ENTITY" in xml:
            raise ValueError("FreeCAD belgesinin yapısı geçersiz")
        root = ElementTree.fromstring(xml)
        kinds = {o.get("name"): o.get("type") for o in root.iterfind("./Objects/Object")}
        props = {o.get("name"): {p.get("name"): p for p in o.iterfind("./Properties/Property")} for o in root.iterfind("./ObjectData/Object")}

        def text(n, k):
            p = props.get(n, {}).get(k)
            s = p.find("String") if p is not None else None
            return s.get("value") if s is not None else ""

        def links(n, k):
            p = props.get(n, {}).get(k)
            return [v for l in p.iter() if l.tag in ("Link", "XLink") and (v := l.get("value") or l.get("name"))] if p is not None else []

        def shown(n):
            p = props.get(n, {}).get("Visibility")
            b = p.find("Bool") if p is not None else None
            return b is None or b.get("value") != "false"

        def shape(n):
            p = props.get(n, {}).get("Shape")
            part = p.find("Part") if p is not None else None
            f = part.get("file") if part is not None else None
            if not f or f not in files:
                return None
            raw = _member(z, f)
            if not raw:
                return None
            s = cq.Shape.importBrep(io.BytesIO(raw)).wrapped if f.endswith((".brp", ".brep")) else cq.Shape.importBin(io.BytesIO(raw)).wrapped
            return s if has_faces(s) else None

        groups = {n: links(n, "Group") for n, t in kinds.items() if t in ("App::Part", "App::DocumentObjectGroup", "Assembly::AssemblyObject")}
        inside = {m for l in groups.values() for m in l}
        inside |= {m for n, t in kinds.items() if t == "PartDesign::Body" for m in links(n, "Group")}  # the steps of a body; the body has the result
        seen, busy, lost = {}, set(), []

        def entry(n):
            """→ (part id, whether the placement of the object is still to be applied)"""
            if n in seen:
                return seen[n]
            if n in busy:
                return None
            busy.add(n)
            name, out = text(n, "Label") or n, None
            if n in groups:
                kids = [c for m in groups[n] if shown(m) for c in place(m)]
                out = (asm.part(name, kids), True) if kids else None
            elif kinds.get(n) == "App::Link":
                to = links(n, "LinkedObject")
                if to and to[0] in kinds:
                    e = entry(to[0])
                    # a link has its own place instead of that of the original
                    out = (e[0], True) if e else None
                else:
                    lost.append(name)
            else:
                s = shape(n)
                if s is not None:  # the file keeps the shape at its place: take the place out, so that copies can share the part
                    out = (asm.solid(name, s.Located(TopLoc_Location())), matrix(s.Location()))
            busy.discard(n)
            seen[n] = out
            return out

        def place(n):
            e = entry(n)
            if not e:
                return []
            m = _placement(props.get(n, {}).get("LinkPlacement") if "LinkPlacement" in props.get(n, {}) else props.get(n, {}).get("Placement")) if e[1] is True else e[1]
            return [asm.component(e[0], m, text(n, "Label") or n)]

        tops = [n for n in kinds if n not in inside]
        comps = [c for n in tops if shown(n) for c in place(n)] or [c for n in tops for c in place(n)]
    if lost:
        asm.notes = [f"{len(lost)} bağlantı başka dosyaya ait ({', '.join(lost[:5])}), eklenmedi"]
    return asm.parts, comps, getattr(asm, "notes", [])


def rigid(m):
    """Whether a matrix only turns and moves"""
    c = [[m[r * 4 + k] for r in range(3)] for k in range(3)]
    dots = [sum(x * y for x, y in zip(c[a], c[b])) for a, b in ((0, 0), (1, 1), (2, 2), (0, 1), (0, 2), (1, 2))]
    det = sum(c[0][i] * (c[1][(i + 1) % 3] * c[2][(i + 2) % 3] - c[1][(i + 2) % 3] * c[2][(i + 1) % 3]) for i in range(3))
    return det > 0 and all(abs(d - w) < 1e-6 for d, w in zip(dots, (1, 1, 1, 0, 0, 0)))


def made_rigid(parts, comps):
    """A component only turns and moves; a mirrored or scaled copy becomes a part of its own."""
    def fixed(l):
        out = []
        for c in l:
            if c["type"] == "component" and not rigid(c["params"]["m"]):
                pid, feats = f"p{len(parts) + 1}", []
                parts[pid] = {"name": c["name"], "features": feats}
                for i, b in enumerate(flattened({"parts": parts, "components": [c]})):
                    feats.append({"id": f"{c['id']}b{i}", "type": "imported", "name": b["name"] or c["name"], "params": {"brep": b["brep"], "format": b["format"]}, "suppressed": False})
                c = {**c, "params": {"part": pid, "m": IDENTITY}}
            out.append(c)
        return out
    for pid in list(parts):
        parts[pid]["features"] = fixed(parts[pid]["features"])
    return fixed(comps)


def import_assembly(data, fmt):
    """→ { parts, components, notes }, see above"""
    fmt, notes, info = fmt.lower(), [], None
    if fmt == "fcstd":
        parts, comps, notes = _read_fcstd(data)
    elif fmt in STEP or fmt in IGES:
        with tempfile.TemporaryDirectory() as d:
            path = os.path.join(d, "in.igs" if fmt in IGES else "in.stp")
            with open(path, "wb") as fh:
                fh.write(unpacked(data, fmt))
            parts, comps, info = _read_xcaf(path, fmt in IGES)
    elif fmt in ("brep", "brp"):
        asm = Assembly("BREP")
        comps = [asm.component(asm.solid("", cq.Shape.importBrep(io.BytesIO(data)).wrapped), IDENTITY)]
        parts = asm.parts
    else:
        raise ValueError("Desteklenmeyen biçim")
    if not comps:
        raise ValueError("Dosyada yüzey ya da katı yok")
    comps = made_rigid(parts, comps)
    return {"parts": parts, "components": comps, "notes": notes, **({"info": info} if info else {})}


STEP, IGES = ("step", "stp", "p21", "stpz", "stepz", "gz"), ("iges", "igs")
MANY = 300


def flattened(a):
    """The assembly as separate bodies, each moved to its place: [ { name, brep, format } ]"""
    out, cache = [], {}

    def walk(comps, m):
        for c in comps:
            p, here = a["parts"][c["params"]["part"]], combined(m, c["params"]["m"])
            for f in p["features"]:
                if f["type"] == "component":
                    walk([f], here)
                else:
                    if f["id"] not in cache:
                        cache[f["id"]] = cq.Shape.importBrep(io.BytesIO(f["params"]["brep"].encode())).wrapped
                    s = cache[f["id"]]
                    out.append((c["name"], s.Moved(location(here)), f["params"]["format"]))
    walk(a["components"], IDENTITY)
    if len(out) > MANY:
        out = [(None, cq.Compound.makeCompound([cq.Shape.cast(s) for _, s, _ in out]).wrapped, out[0][2])]
    return [{"name": n, "brep": brep_text(s), "format": f} for n, s, f in out]


# ---------- triangle meshes ----------

def solid_from_mesh(positions):
    """A closed triangle mesh as a solid; triangles in one plane become one face."""
    if len(positions) // 9 > 60000:
        raise ValueError("Bu mesh katıya çevrilemeyecek kadar büyük (en çok 60.000 üçgen)")
    pts = [tuple(map(float, positions[i:i + 3])) for i in range(0, len(positions) - 2, 3)]
    size = max(max(p[k] for p in pts) - min(p[k] for p in pts) for k in range(3))
    sew = BRepBuilderAPI_Sewing(max(size * 1e-6, 1e-6))
    for i in range(0, len(pts) - 2, 3):
        a, b, c = pts[i:i + 3]
        if a == b or b == c or a == c:
            continue
        poly = BRepBuilderAPI_MakePolygon(gp_Pnt(*a), gp_Pnt(*b), gp_Pnt(*c), True)
        face = BRepBuilderAPI_MakeFace(poly.Wire(), True) if poly.IsDone() else None
        if face is not None and face.IsDone():
            sew.Add(face.Face())
    sew.Perform()
    solids, open_ = [], 0
    for sh in cq.Shape.cast(sew.SewedShape()).Shells():
        if not BRep_Tool.IsClosed_s(sh.wrapped):
            open_ += 1
            continue
        s = cq.Shape.cast(BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(sh.wrapped)).Solid())
        solids.append(s if s.Volume() > 0 else cq.Shape.cast(BRepBuilderAPI_MakeSolid(TopoDS.Shell_s(sh.wrapped.Reversed())).Solid()))
    if not solids or open_:
        raise ValueError("Mesh kapalı değil, yüzeyinde delik ya da kopukluk var; katıya çevrilemez")
    # a shell inside another one is a hollow
    solids.sort(key=lambda s: -s.Volume())
    out = []
    for s in solids:
        c = s.Vertices()[0].Center()
        host = next((i for i, o in enumerate(out) if o.isInside(c)), None)
        if host is None:
            out.append(s)
        else:
            out[host] = out[host].cut(s)
    done = []
    for s in out:
        u = ShapeUpgrade_UnifySameDomain(s.wrapped, True, True, False)
        u.Build()
        done.append(cq.Shape.cast(u.Shape()))
    return brep_text(done[0].wrapped if len(done) == 1 else cq.Compound.makeCompound(done).wrapped)


def welded(shape):
    """→ (points, triangles) with every corner once, as printers want it"""
    vs, tris = shape.tessellate(0.01, 0.1)
    index, points, at = {}, [], []
    for v in vs:
        k = tuple(round(c, 5) + 0.0 for c in v.toTuple())
        if k not in index:
            index[k] = len(points)
            points.append(k)
        at.append(index[k])
    out = [(at[a], at[b], at[c]) for a, b, c in tris]
    return points, [t for t in out if len(set(t)) == 3]


def write_mesh(bodies, fmt):
    """bodies: [(name, cq shape)]"""
    meshes = [(n, *welded(s)) for n, s in bodies]
    return MESHES[fmt](meshes)


def _obj(meshes):
    out, base = ["# CADRUN, mm"], 1
    for name, pts, tris in meshes:
        out.append("o " + str(name).replace("\n", " "))
        out += ["v %.10g %.10g %.10g" % p for p in pts]
        out += ["f %d %d %d" % tuple(i + base for i in t) for t in tris]
        base += len(pts)
    return ("\n".join(out) + "\n").encode()


def _ply(meshes):
    nv, nf = sum(len(m[1]) for m in meshes), sum(len(m[2]) for m in meshes)
    out = io.BytesIO()
    out.write(f"ply\nformat binary_little_endian 1.0\ncomment CADRUN, mm\nelement vertex {nv}\nproperty float x\nproperty float y\nproperty float z\nelement face {nf}\nproperty list uchar int vertex_indices\nend_header\n".encode())
    for _, pts, _t in meshes:
        for p in pts:
            out.write(struct.pack("<3f", *p))
    base = 0
    for _, pts, tris in meshes:
        for t in tris:
            out.write(struct.pack("<B3i", 3, *(i + base for i in t)))
        base += len(pts)
    return out.getvalue()


def _3mf(meshes):
    x = ['<?xml version="1.0" encoding="UTF-8"?><model unit="millimeter" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"><resources>']
    for i, (name, pts, tris) in enumerate(meshes, 1):
        x.append(f'<object id="{i}" type="model" name={quoteattr(str(name))}><mesh><vertices>')
        x += ['<vertex x="%.10g" y="%.10g" z="%.10g"/>' % p for p in pts]
        x.append("</vertices><triangles>")
        x += ['<triangle v1="%d" v2="%d" v3="%d"/>' % t for t in tris]
        x.append("</triangles></mesh></object>")
    x.append("</resources><build>" + "".join(f'<item objectid="{i}"/>' for i in range(1, len(meshes) + 1)) + "</build></model>")
    out = io.BytesIO()
    with zipfile.ZipFile(out, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/></Types>')
        z.writestr("_rels/.rels", '<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Target="/3D/3dmodel.model" Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel"/></Relationships>')
        z.writestr("3D/3dmodel.model", "".join(x))
    return out.getvalue()


def _glb(meshes):
    """glTF is in metres with y upwards; the turn and the scale stand on the root node, so the points keep our mm."""
    buf, views, accessors, gm, nodes = bytearray(), [], [], [], []

    def add(raw, target, **acc):
        views.append({"buffer": 0, "byteOffset": len(buf), "byteLength": len(raw), "target": target})
        buf.extend(raw + b"\0" * (-len(raw) % 4))
        accessors.append({"bufferView": len(views) - 1, **acc})
        return len(accessors) - 1

    for name, pts, tris in meshes:
        flat = [p for t in tris for i in t for p in [pts[i]]]  # sharp edges: every triangle has its own corners and normal
        normals = bytearray()
        for a, b, c in zip(flat[::3], flat[1::3], flat[2::3]):
            n = cq.Vector(*b).sub(cq.Vector(*a)).cross(cq.Vector(*c).sub(cq.Vector(*a)))
            n = n.normalized().toTuple() if n.Length > 1e-12 else (0, 0, 1)
            normals += struct.pack("<9f", *n, *n, *n)
        pos = add(b"".join(struct.pack("<3f", *p) for p in flat), 34962, componentType=5126, count=len(flat), type="VEC3",
                  min=[min(p[k] for p in flat) for k in range(3)], max=[max(p[k] for p in flat) for k in range(3)])
        nor = add(bytes(normals), 34962, componentType=5126, count=len(flat), type="VEC3")
        gm.append({"name": str(name), "primitives": [{"attributes": {"POSITION": pos, "NORMAL": nor}, "material": 0}]})
        nodes.append({"name": str(name), "mesh": len(gm) - 1})
    h = math.sqrt(0.5)
    nodes.append({"name": "CADRUN", "children": list(range(len(gm))), "rotation": [-h, 0, 0, h], "scale": [0.001] * 3})
    doc = {"asset": {"version": "2.0", "generator": "CADRUN"}, "scene": 0, "scenes": [{"nodes": [len(nodes) - 1]}], "nodes": nodes, "meshes": gm,
           "materials": [{"pbrMetallicRoughness": {"baseColorFactor": [0.6, 0.66, 0.74, 1], "metallicFactor": 0.2, "roughnessFactor": 0.6}}],
           "accessors": accessors, "bufferViews": views, "buffers": [{"byteLength": len(buf)}]}
    j = json.dumps(doc, separators=(",", ":")).encode()
    j += b" " * (-len(j) % 4)
    return struct.pack("<4sII", b"glTF", 2, 28 + len(j) + len(buf)) + struct.pack("<I4s", len(j), b"JSON") + j + struct.pack("<I4s", len(buf), b"BIN\0") + bytes(buf)


MESHES = {"obj": _obj, "ply": _ply, "3mf": _3mf, "glb": _glb}
