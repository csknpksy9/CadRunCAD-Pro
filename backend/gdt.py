"""Sizes, datums, geometric tolerances and colours of the 3D model in STEP files (AP242), written and read.

What is written has two sides: the meaning, tied to faces and edges, which measuring and CAM programs read, and its picture,
lines and letters beside the model, which every viewer shows. Entries come from the browser with their places solved:
{ k, refs, v, up, lo, code, mark, on, at, lines, rows, letter, text }, see frontend/src/cad/pmi.js.
"""
import io
import logging
import math
import re

import cadquery as cq
from OCP.APIHeaderSection import APIHeaderSection_MakeHeader
from OCP.BRep import BRep_Builder, BRep_Tool
from OCP.IFSelect import IFSelect_RetDone
from OCP.Interface import Interface_Static
from OCP.Quantity import Quantity_Color, Quantity_TOC_sRGB
from OCP.STEPCAFControl import STEPCAFControl_Writer
from OCP.STEPControl import STEPControl_AsIs
from OCP.TCollection import TCollection_ExtendedString, TCollection_HAsciiString
from OCP.TDataStd import TDataStd_Name
from OCP.TDF import TDF_LabelSequence
from OCP.TDocStd import TDocStd_Document
from OCP.TopLoc import TopLoc_Location
from OCP.TopoDS import TopoDS, TopoDS_Compound
from OCP.XCAFDimTolObjects import (
    XCAFDimTolObjects_DatumModifiersSequence, XCAFDimTolObjects_DatumObject, XCAFDimTolObjects_DatumSingleModif, XCAFDimTolObjects_DimensionObject, XCAFDimTolObjects_DimensionType, XCAFDimTolObjects_GeomToleranceMatReqModif,
    XCAFDimTolObjects_GeomToleranceModif, XCAFDimTolObjects_GeomToleranceObject, XCAFDimTolObjects_GeomToleranceType, XCAFDimTolObjects_GeomToleranceTypeValue)
from OCP.TopAbs import TopAbs_EDGE, TopAbs_FACE
from OCP.XCAFDoc import XCAFDoc_ColorGen, XCAFDoc_ColorSurf, XCAFDoc_Datum, XCAFDoc_Dimension, XCAFDoc_DocumentTool, XCAFDoc_GeomTolerance, XCAFDoc_ShapeTool
from OCP.gp import gp_Ax2, gp_Dir, gp_Pnt, gp_Trsf

import lettering
from kernel import Lost, face_center, find_edge, find_face, middle, transformed

TYPES = {"⏤": "Straightness", "⏥": "Flatness", "○": "CircularityOrRoundness", "⌭": "Cylindricity", "⌒": "ProfileOfLine", "⌓": "ProfileOfSurface", "∥": "Parallelism", "⊥": "Perpendicularity",
         "∠": "Angularity", "⌖": "Position", "◎": "Concentricity", "⌯": "Symmetry", "↗": "CircularRunout", "⌰": "TotalRunout"}
SIGNS = {**{v: k for k, v in TYPES.items()}, "Coaxiality": "◎"}
SIZE = {"dia": "Size_Diameter", "rad": "Size_Radius", "dist": "Location_LinearDistance", "angle": "Location_Angular"}


def of(kind, name):
    return getattr(kind, f"{kind.__name__}_{name}")


def said(kind, value):
    return str(value).split(".")[-1][len(kind.__name__) + 1:]


def number(s):
    m = re.search(r"\d+(?:[.,]\d+)?", str(s))
    return float(m[0].replace(",", ".")) if m else None


# ---------- writing ----------

def _text(s):
    return TCollection_HAsciiString(str(s))


def _picture(e, size):
    """Lines and letters of one entry as a wire model, with the plane it lies in."""
    at = cq.Vector(*e["at"])
    lines = [[cq.Vector(*p) for p in l] for l in e.get("lines") or []]
    d = next(((l[-1] - l[0]) for l in reversed(lines) if (l[-1] - l[0]).Length > 1e-6), cq.Vector(1, 0, 0)).normalized()
    # letters run along the measured direction and stand up in the plane of the lines
    P = [p for l in lines for p in l]
    n = max((d.cross(p - at) for p in P), key=lambda q: q.Length, default=cq.Vector(0, 0, 0))
    n = n.normalized() if n.Length > 1e-6 else (cq.Vector(0, 0, 1) if abs(d.z) < 0.9 else cq.Vector(0, 1, 0))
    see = cq.Vector(-1, -1.2, 1.4)  # turned to be read in the usual view
    n = n * (-1 if n.dot(see) < 0 else 1)
    x = d
    y = n.cross(x)
    if (y.z, y.y) < (-1e-9, 0) or (abs(y.z) < 1e-9 and y.y < -1e-9):
        x, y = x * -1, y * -1
    h, row = size, 0
    E = []
    for l in lines:
        for a, b in zip(l, l[1:]):
            if (b - a).Length > 1e-6:
                E.append(cq.Edge.makeLine(a, b))
    for s in [q for q in (e.get("text") or "").split("\n") if q]:
        for c in lettering.curves({"id": "t", "p": [0, 0.35 * h - row * 1.7 * h], "h": h, "s": s, "align": "center"}):
            Q = [at + x * u + y * v for u, v in (c["cv"] if c["t"] == "nurbs" else (c["p1"], c["p2"]))]
            E.append(cq.Edge.makeLine(*Q) if len(Q) == 2 else cq.Edge.makeBezier(Q))
        row += 1
    if e.get("k") in ("gtol", "datum") or e.get("boxed"):  # the frame around the letters
        w = 0.42 * h * max(len(q) for q in e["text"].split("\n")) + 0.6 * h
        c = [at + x * (a * w) + y * b for a, b in ((-1, -(row - 1) * 1.7 * h), (1, -(row - 1) * 1.7 * h), (1, 1.7 * h), (-1, 1.7 * h))]
        E += [cq.Edge.makeLine(p, q) for p, q in zip(c, c[1:] + c[:1])]
    comp, b = TopoDS_Compound(), BRep_Builder()
    b.MakeCompound(comp)
    for q in E:
        b.Add(comp, q.wrapped)
    return comp, gp_Ax2(gp_Pnt(*at.toTuple()), gp_Dir(*n.toTuple()), gp_Dir(*x.toTuple())), at


def _shown(obj, e, size, name):
    try:
        comp, plane, at = _picture(e, size)
    except Exception:
        return  # the meaning counts; a text that cannot be drawn does not stop the file
    obj.SetPresentation(comp, _text(name))
    obj.SetPlane(plane)
    obj.SetPointTextAttach(gp_Pnt(*at.toTuple()))


def colour(s):
    s = str(s or "").lstrip("#")
    if not re.fullmatch(r"[0-9a-fA-F]{6}", s):
        return None
    return Quantity_Color(*(int(s[i:i + 2], 16) / 255 for i in (0, 2, 4)), Quantity_TOC_sRGB)


def write(st, names, pmi, looks, paint, title=None):
    """The bodies of a model with their names, colours, sizes and tolerances. → the file

    looks: colours by body, paint: [{ref, color}] for single faces."""
    doc = TDocStd_Document(TCollection_ExtendedString("XmlOcaf"))
    XCAFDoc_DocumentTool.SetLengthUnit_s(doc, 0.001)
    main = doc.Main()
    shapes, colors, tols = XCAFDoc_DocumentTool.ShapeTool_s(main), XCAFDoc_DocumentTool.ColorTool_s(main), XCAFDoc_DocumentTool.DimTolTool_s(main)
    bodies, labels, used, notes = {}, {}, set(), []
    top = None
    if len(st.bodies) > 1:  # several bodies go as an assembly; some programs open only the first of loose ones
        top = shapes.NewShape()
        TDataStd_Name.Set_s(top, TCollection_ExtendedString(title or "CADRUN_Model", True))
    for bid, b in st.bodies.items():
        if b.base:  # a placed copy: faces are pointed at where they lie, so the place goes into the shape
            src, loc, prefix = b.base
            t = loc.Transformation()
            b = transformed(src, t, prefix)
        elif not b.shape.Location().IsIdentity():
            b = transformed(b, gp_Trsf())
        bodies[bid] = b
        lab = shapes.AddShape(b.shape, False)
        name, k = names.get(bid) or names.get(bid.split("/")[0]) or bid, 2
        if title and len(st.bodies) == 1:
            name = title  # other programs show this name when the file is opened
        base = name
        while name in used:
            name, k = f"{base} {k}", k + 1
        used.add(name)
        TDataStd_Name.Set_s(lab, TCollection_ExtendedString(name, True))
        labels[bid] = lab
        c = colour(looks.get(bid) or looks.get(bid.split("/")[0]))
        if c:
            colors.SetColor(lab, c, XCAFDoc_ColorSurf)
        if top:
            shapes.AddComponent(top, lab, TopLoc_Location())
    if top:
        shapes.UpdateAssemblies()
    for q in paint:
        c = colour(q.get("color"))
        try:
            bid, f = find_face(bodies, q["ref"])
        except (Lost, ValueError):
            continue
        if c:
            colors.SetColor(shapes.AddSubShape(labels[bid], f), c, XCAFDoc_ColorSurf)
    size = 1.0
    if bodies:
        bb = cq.Compound.makeCompound([b.cq() for b in bodies.values()]).BoundingBox()
        size = max(bb.DiagonalLength * 0.025, 1e-3)

    def place(ref):
        """The label of the face or edge that an entry points at."""
        bid, s = (find_edge if ref.get("e") else find_face)(bodies, ref)
        lab = shapes.AddSubShape(labels[bid], s)
        if lab.IsNull():
            raise ValueError("yer")
        return lab

    def seq(L):
        s = TDF_LabelSequence()
        for q in L:
            s.Append(q)
        return s

    datums = {}
    for e in pmi:
        if e["k"] != "datum":
            continue
        try:
            datums[e["letter"]] = ([place(r) for r in e["refs"]], e)
        except (Lost, ValueError):
            notes.append(f"{e['letter']} referansı")

    def datum(letter, pos, mods=(), shown=False):
        at, e = datums[letter]
        lab = tols.AddDatum()
        o = XCAFDimTolObjects_DatumObject()
        o.SetName(_text(letter))
        o.SetPosition(pos)
        if mods:
            s = XCAFDimTolObjects_DatumModifiersSequence()
            for m in mods:
                s.Append(of(XCAFDimTolObjects_DatumSingleModif, m))
            o.SetModifiers(s)
        if shown:
            _shown(o, e, size, letter)
        tols.SetDatum(seq(at), lab)
        XCAFDoc_Datum.Set_s(lab).SetObject(o)
        return lab

    first = set()
    for i, e in enumerate(pmi):
        if e["k"] in ("datum",):
            continue
        try:
            at = [place(r) for r in e["refs"]]
        except (Lost, ValueError):
            notes.append(e.get("text") or e["k"])
            continue
        if e["k"] in SIZE:
            lab, o, kind = tols.AddDimension(), XCAFDimTolObjects_DimensionObject(), SIZE[e["k"]]
            if e["k"] == "dist" and len(at) == 1:
                kind = "Size_CurveLength"
            o.SetType(of(XCAFDimTolObjects_DimensionType, kind))
            turn = math.pi / 180 if e["k"] == "angle" else 1  # the file counts angles in radians
            o.SetValue(float(e["v"]) * turn)
            if e.get("up") is not None:  # a fit goes as its limits: the library writes the grade of a fit two too high
                o.SetUpperTolValue(float(e["up"]) * turn)
                o.SetLowerTolValue(-float(e["lo"]) * turn)  # it turns the sign of the lower one round
            _shown(o, e, size, e.get("name") or e.get("text") or "")
            if len(at) > 1 and e["k"] in ("dist", "angle"):
                tols.SetDimension(seq(at[:1]), seq(at[1:]), lab)
            else:
                tols.SetDimension(seq(at), seq([]), lab)
            XCAFDoc_Dimension.Set_s(lab).SetObject(o)
        elif e["k"] == "gtol":
            for r, row in enumerate(e.get("rows") or []):
                kind, v = TYPES.get(row.get("c")), number(row.get("v", ""))
                if not kind or v is None:
                    notes.append(e.get("text") or "tolerans")
                    continue
                lab, o = tols.AddGeomTolerance(), XCAFDimTolObjects_GeomToleranceObject()
                o.SetType(of(XCAFDimTolObjects_GeomToleranceType, kind))
                o.SetValue(v)
                s = str(row.get("v", ""))
                if "Ø" in s or "⌀" in s:
                    o.SetTypeOfValue(of(XCAFDimTolObjects_GeomToleranceTypeValue, "SphericalDiameter" if "SØ" in s else "Diameter"))
                for sign, m in (("Ⓜ", "M"), ("Ⓛ", "L")):
                    if sign in s:
                        o.SetMaterialRequirementModifier(of(XCAFDimTolObjects_GeomToleranceMatReqModif, m))
                if "CZ" in s:
                    o.AddModifier(of(XCAFDimTolObjects_GeomToleranceModif, "Common_Zone"))
                if e.get("around"):
                    o.AddModifier(of(XCAFDimTolObjects_GeomToleranceModif, "All_Around"))
                if r == 0:
                    _shown(o, e, size, e.get("text") or "")
                tols.SetGeomTolerance(seq(at), lab)
                XCAFDoc_GeomTolerance.Set_s(lab).SetObject(o)
                for pos, d in enumerate([q for q in row.get("d") or [] if q], 1):
                    mods = [m for sign, m in (("Ⓜ", "MaximumMaterialRequirement"), ("Ⓛ", "LeastMaterialRequirement")) if sign in d]
                    for letter in re.findall(r"[A-Z]{1,2}", d.replace("CZ", "")):  # A-B: two that count as one
                        if letter not in datums:
                            notes.append(f"{letter} referansı modelde yok")
                            continue
                        tols.SetDatumToGeomTol(datum(letter, pos, mods, letter not in first), lab)
                        first.add(letter)
        else:  # surface texture has no meaning of its own in this format: it goes as a picture beside its face
            lab, o = tols.AddDimension(), XCAFDimTolObjects_DimensionObject()
            o.SetType(of(XCAFDimTolObjects_DimensionType, "DimensionPresentation"))
            _shown(o, e, size, e.get("text") or "Ra")
            tols.SetDimension(seq(at), seq([]), lab)
            XCAFDoc_Dimension.Set_s(lab).SetObject(o)
    for letter in datums:
        if letter not in first:
            datum(letter, 0, (), True)
    w = STEPCAFControl_Writer()  # makes the settings below known
    old = Interface_Static.CVal_s("write.step.schema")
    Interface_Static.SetCVal_s("write.step.schema", "AP242DIS")
    try:
        w = STEPCAFControl_Writer()
        w.SetColorMode(True)
        w.SetNameMode(True)
        w.SetDimTolMode(True)
        if not w.Transfer(doc, STEPControl_AsIs):
            raise ValueError("STEP dosyası oluşturulamadı")
        APIHeaderSection_MakeHeader(w.ChangeWriter().Model()).SetName(_text("CADRUN"))
        out = io.BytesIO()  # not by way of a file: a full disk or a folder name cannot spoil it
        if w.WriteStream(out) != IFSelect_RetDone:
            raise ValueError("STEP dosyası yazılamadı")
    finally:
        Interface_Static.SetCVal_s("write.step.schema", old)
    if notes:
        logging.warning("not written to the STEP file: %s", "; ".join(notes))
    text = out.getvalue()
    if not text.isascii():  # letters beyond ASCII have a spelling of their own in these files
        text = re.sub(r"[^\x00-\x7f]+", lambda m: "\\X2\\" + m[0].encode("utf-16-be").hex().upper() + "\\X0\\", text.decode("utf-8", "replace")).encode("ascii")
    return text


# ---------- reading ----------

def _place(p):
    return [round(float(q), 4) + 0.0 for q in p]

SIZES = {"DIMENSIONAL_SIZE", "ANGULAR_SIZE", "DIMENSIONAL_SIZE_WITH_PATH", "DIMENSIONAL_SIZE_WITH_DATUM_FEATURE", "DIMENSIONAL_LOCATION", "DIRECTED_DIMENSIONAL_LOCATION",
         "ANGULAR_LOCATION", "DIMENSIONAL_LOCATION_WITH_PATH"}


def limits(path):
    """The sizes that a file gives with tolerances, in file order: [(type, value or None, lower, upper, fit)]

    Read from the text, as the library loses the sign of the lower tolerance and does not hand out fits."""
    with open(path, "rb") as fh:
        text = fh.read()
    if b"PLUS_MINUS_TOLERANCE" not in text:
        return []
    E = {int(m[1]): m[2] for m in re.finditer(r"#(\d+)\s*=\s*((?:'[^']*'|[^';])*);", text.decode("latin-1"))}
    kind = lambda i: re.match(r"\s*(\w*)", E.get(i, ""))[1]
    refs = lambda i: [int(q) for q in re.findall(r"#(\d+)", E.get(i, ""))]

    def value(i):
        m = re.search(r"MEASURE(?:_WITH_UNIT)?\s*\(\s*([-+]?[\d.]+(?:E[-+]?\d+)?)\s*[,)]", E.get(i, ""), re.I)
        return float(m[1]) if m else None

    tol, nominal = {}, {}
    for i, e in E.items():
        k = kind(i)
        if k == "PLUS_MINUS_TOLERANCE" and len(refs(i)) == 2:
            t, d = refs(i)
            if kind(t) == "TOLERANCE_VALUE" and len(refs(t)) == 2:
                tol[d] = (*map(value, refs(t)), None)
            elif kind(t) == "LIMITS_AND_FITS":
                m = re.findall(r"'([^']*)'", E[t])
                g = re.sub(r"\D", "", m[2]) if len(m) > 2 else ""
                if g:
                    tol[d] = (None, None, (m[0].upper() if "hole" in m[1].lower() else m[0].lower() if "shaft" in m[1].lower() else m[0]) + g)
        elif k == "DIMENSIONAL_CHARACTERISTIC_REPRESENTATION" and len(refs(i)) == 2:
            d, r = refs(i)
            nominal[d] = next((v for q in refs(r) if "limit" not in E.get(q, "") and (v := value(q)) is not None), None)
    return [(kind(i), nominal.get(i), *tol.get(i, (None, None, None))) for i in sorted(E) if kind(i) in SIZES]


def _name(o):
    s = o.GetPresentationName()
    return TCollection_ExtendedString(s.ToCString(), True).ToExtString() if s else ""


def _seen(o, name, k=None, t=None):
    """The drawing of an entry as it stands in the file: lines and triangles"""
    s, l, f = o.GetPresentation(), [], []
    if s and not s.IsNull():
        for e in cq.Shape.cast(s).Edges():
            try:
                P = [e.startPoint(), e.endPoint()] if e.geomType() == "LINE" else e.positions([i / 12 for i in range(13)])
            except Exception:
                continue  # an edge without a curve
            P = [_place(p.toTuple()) for p in P]
            if l and l[-1][-1] == P[0]:
                l[-1] += P[1:]
            else:
                l.append(P)
        for q in cq.Shape.cast(s).Faces():  # letters that are filled in
            loc = TopLoc_Location()
            mesh = BRep_Tool.Triangulation_s(q.wrapped, loc)
            if mesh and not q.Edges():
                P = [_place((p.X(), p.Y(), p.Z())) for p in (mesh.Node(i).Transformed(loc.Transformation()) for i in range(1, mesh.NbNodes() + 1))]
                f += [[P[i - 1] for i in mesh.Triangle(j).Get()] for j in range(1, mesh.NbTriangles() + 1)]
    return {"n": name, **({"l": l} if l else {}), **({"f": f} if f else {}), **({"k": k, "t": t} if k and t else {})}


def read(doc, path=None):
    """What the sizes and tolerances of a file say, by the shape they sit on: [(entry, [shape], [shape])], and what it only
    draws (notes, symbols, sizes that name no face): [({ n, l, f, k, t }, [shape])]"""
    tols = XCAFDoc_DocumentTool.DimTolTool_s(doc.Main())
    out, loose, L, seen, rows = [], [], TDF_LabelSequence(), {}, limits(path) if path else []

    def on(lab):
        a, b = TDF_LabelSequence(), TDF_LabelSequence()
        tols.GetRefShapeLabel_s(lab, a, b)
        return [[XCAFDoc_ShapeTool.GetShape_s(q.Value(i)) for i in range(1, q.Length() + 1)] for q in (a, b)]

    def spots(o):
        p = {}
        if o.HasPointText() if hasattr(o, "HasPointText") else o.HasTextPoint():
            q = o.GetPointTextAttach()
            p["at"] = [q.X(), q.Y(), q.Z()]
        return p

    tols.GetDatumLabels(L)
    for i in range(1, L.Length() + 1):
        o = XCAFDoc_Datum.Set_s(L.Value(i)).GetObject()
        name = o.GetName().ToCString() if o.GetName() else ""
        one, two = on(L.Value(i))
        if name and (one or two) and (name not in seen or ("at" not in seen[name][0] and spots(o))):
            seen[name] = ({"k": "datum", "letter": name, **spots(o)}, one or two, [])
        elif not (one or two):
            loose.append((_seen(o, name, "datum", name), []))
    out += seen.values()
    L = TDF_LabelSequence()
    tols.GetDimensionLabels(L)
    for i in range(1, L.Length() + 1):
        o = XCAFDoc_Dimension.Set_s(L.Value(i)).GetObject()
        kind = said(XCAFDimTolObjects_DimensionType, o.GetType())
        k = "dia" if "Diameter" in kind else "rad" if "Radius" in kind else "angle" if "Angular" in kind else "dist" if kind.startswith(("Location", "Size_CurveLength", "Size_Thickness")) else None
        one, two = on(L.Value(i))
        name = _name(o)
        if not k or not (one or two):
            loose.append((_seen(o, name), one + two))
            continue
        e = {"k": k, "v": o.GetValue(), **spots(o)}
        ranged = o.IsDimWithRange()
        # the same size in the text of the file
        place, turn = "LOCATION" if kind.startswith("Location") else "SIZE", 180 / math.pi if k == "angle" else 1
        j = next((j for j, r in enumerate(rows) if place in r[0] and r[1] is not None and (ranged or any(abs(r[1] * u * turn - e["v"]) < 1e-6 * max(1, abs(e["v"])) for u in (1, 25.4, 1000, 10)))), None)
        if j is not None:
            _, v, lo, up, code = rows.pop(j)
            unit = 1 if ranged else e["v"] / v if v else 1
            if code:
                e["tol"] = {"t": "fit", "code": code}
            elif lo is not None and up is not None:
                e["v"] = v * unit
                lo, up = round(lo * unit, 7), round(up * unit, 7)
                e["tol"] = {"t": "sym", "up": up} if abs(up + lo) < 1e-7 else {"t": "dev", "up": up, "lo": lo}
        if "tol" not in e and ranged:
            lo, up = o.GetLowerBound(), o.GetUpperBound()
            e["v"], e["tol"] = (lo + up) / 2, {"t": "sym", "up": round((up - lo) / 2, 7)}
        # what our own files say in the name: the fit behind the limits, exact and reference sizes
        fit = re.search(r"\d ([A-Za-z]{1,2}\d{1,2})$", name)
        if fit and e.get("tol"):
            e["tol"] = {"t": "fit", "code": fit[1]}
        elif re.fullmatch(r"\[.*\]|\(.*\)", name) and "tol" not in e:
            e["tol"] = {"t": "ted" if name[0] == "[" else "ref"}
        e["v"] = round(e["v"], 6)
        out.append((e, one, two))
    L = TDF_LabelSequence()
    tols.GetGeomToleranceLabels(L)
    for i in range(1, L.Length() + 1):
        o = XCAFDoc_GeomTolerance.Set_s(L.Value(i)).GetObject()
        sign = SIGNS.get(said(XCAFDimTolObjects_GeomToleranceType, o.GetType()))
        one, two = on(L.Value(i))
        if not sign:
            loose.append((_seen(o, _name(o)), one + two))
            continue
        v = f"{o.GetValue():.6f}".rstrip("0").rstrip(".").replace(".", ",")
        v = {"Diameter": "Ø", "SphericalDiameter": "SØ"}.get(said(XCAFDimTolObjects_GeomToleranceTypeValue, o.GetTypeOfValue()), "") + v
        v += {"M": " Ⓜ", "L": " Ⓛ"}.get(said(XCAFDimTolObjects_GeomToleranceMatReqModif, o.GetMaterialRequirementModifier()), "")
        D, frame = TDF_LabelSequence(), {}
        tols.GetDatumWithObjectOfTolerLabels_s(L.Value(i), D)
        for j in range(1, D.Length() + 1):
            q = XCAFDoc_Datum.Set_s(D.Value(j)).GetObject()
            frame.setdefault(q.GetPosition(), []).append(q.GetName().ToCString() if q.GetName() else "?")
        row = {"c": sign, "v": v, "d": ["-".join(dict.fromkeys(frame[p])) for p in sorted(frame)]}
        if one or two:
            out.append(({"k": "gtol", "rows": [row], **spots(o)}, one, two))
        else:
            loose.append((_seen(o, _name(o), "gtol", " ".join([sign, v, *row["d"]])), []))
    return out, [q for q in loose if q[0].keys() - {"n"}]


def attached(found, body):
    """The entries that sit on a body, pointing at its faces and edges by name."""
    rows, box = body.edges(), cq.Shape.cast(body.shape).BoundingBox()

    def ref(s):
        if s.ShapeType() == TopAbs_FACE:
            n = body.names_of(TopoDS.Face_s(s))
            return [{"f": n[0], "i": 0, "n": 1, "p": _place(face_center(TopoDS.Face_s(s)))}] if n else []
        if s.ShapeType() == TopAbs_EDGE:
            return next(([{"e": sorted((a[0], b[0])), "i": i, "n": n, "p": _place(middle(e))}] for e, a, b, i, n in rows if e.IsSame(s)), [])
        return [r for f in cq.Shape.cast(s).Faces() for r in ref(f.wrapped)]

    out = []
    for n, (e, one, two) in enumerate(found):
        one, two = ([r for s in q for r in ref(s)] for q in (one, two))
        L = one[:1] + two[:1] if one and two else one or two
        if not L:
            continue
        L = L[:2] if e["k"] in ("dist", "angle") else L
        on = L[0]["p"]
        far = 0.1 * box.DiagonalLength
        out.append({"id": f"m{n}", **e, "refs": L, "on": on, "at": e.get("at") or [on[0] + far, on[1] - far, box.zmax + far * (1 + 0.5 * (n % 5))]})
    return out


def painted(doc, label, body, own):
    """Faces of a part that have a colour other than its own: [{ref, k, color}]"""
    colors, subs, c, out = XCAFDoc_DocumentTool.ColorTool_s(doc.Main()), TDF_LabelSequence(), Quantity_Color(), []
    XCAFDoc_ShapeTool.GetSubShapes_s(label, subs)
    for i in range(1, subs.Length() + 1):
        s = XCAFDoc_ShapeTool.GetShape_s(subs.Value(i))
        if s.ShapeType() != TopAbs_FACE or not any(colors.GetColor_s(subs.Value(i), k, c) for k in (XCAFDoc_ColorSurf, XCAFDoc_ColorGen)):
            continue
        rgb = "#%02x%02x%02x" % tuple(round(max(0, min(1, v)) * 255) for v in c.Values(Quantity_TOC_sRGB))
        n = body.names_of(TopoDS.Face_s(s))
        if n and rgb != own:
            out.append({"ref": {"f": n[0], "i": 0, "n": 1, "p": _place(face_center(TopoDS.Face_s(s)))}, "k": "paint", "color": rgb})
    return out
