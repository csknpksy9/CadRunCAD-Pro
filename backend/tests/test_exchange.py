# Files of other programs: assemblies, FreeCAD, PDF, meshes, older DXF versions
import io
import json
import os
import sys
import zipfile

import cadquery as cq
import ezdxf
import pytest
import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import dxf_write  # noqa: E402
import exchange  # noqa: E402
import pdf_read  # noqa: E402

DATA = os.path.join(os.path.dirname(__file__), "data")
API = os.environ.get("CADRUN_URL", "http://localhost:8001").rstrip("/") + "/api"


def shapes(flat):
    return cq.Compound.makeCompound([cq.Shape.importBrep(io.BytesIO(b["brep"].encode())) for b in flat])


def box_of(s):
    b = s.BoundingBox()
    return [round(v, 3) for v in (b.xmin, b.xmax, b.ymin, b.ymax, b.zmin, b.zmax)]


@pytest.fixture(scope="module")
def assembly(tmp_path_factory):
    plate, pin = cq.Workplane().box(10, 20, 30), cq.Workplane().cylinder(40, 3)
    sub = cq.Assembly(name="Alt")
    sub.add(plate, name="Kutu", color=cq.Color(1, 0, 0)).add(pin, name="Mil", loc=cq.Location((20, 0, 0)))
    top = cq.Assembly(name="Üst")
    top.add(sub, name="A1", loc=cq.Location((100, 0, 0))).add(sub, name="A2", loc=cq.Location((0, 100, 0), (0, 0, 1), 90))
    path = tmp_path_factory.mktemp("a") / "a.step"
    top.export(str(path))
    return path.read_bytes(), top.toCompound()


def test_step_assembly(assembly):
    data, want = assembly
    a = exchange.import_assembly(data, "step")
    names = {p["name"] for p in a["parts"].values()}
    assert {"Kutu", "Mil"} <= names and len(a["components"]) == 2
    assert next(p for p in a["parts"].values() if p["name"] == "Kutu")["color"] == "#ff0000"
    assert all(c["type"] == "component" and len(c["params"]["m"]) == 12 for c in a["components"])
    got = shapes(exchange.flattened(a))
    assert abs(got.Volume() - want.Volume()) < 1e-3 and box_of(got) == box_of(want)


def test_mirrored_copy_becomes_a_part():
    part = {"p1": {"name": "Sol", "features": [{"id": "i1", "type": "imported", "name": "Sol", "params": {"brep": exchange.brep_text(cq.Workplane().box(10, 10, 10, centered=False).val().wrapped), "format": "STEP"}}]}}
    c = {"id": "c1", "type": "component", "name": "Sağ", "params": {"part": "p1", "m": [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]}}
    out = exchange.made_rigid(part, [c])
    assert out[0]["params"] == {"part": "p2", "m": exchange.IDENTITY} and part["p2"]["name"] == "Sağ"
    assert box_of(shapes(exchange.flattened({"parts": part, "components": out}))) == [-10, 0, 0, 10, 0, 10]


def test_compressed_step(assembly):
    import gzip
    assert len(exchange.import_assembly(gzip.compress(assembly[0]), "stpz")["components"]) == 2


def test_freecad():
    # made with FreeCAD: a body in a moved part, a cylinder, a hidden sphere, links to the cylinder and to the part
    a = exchange.import_assembly(open(os.path.join(DATA, "montaj.FCStd"), "rb").read(), "fcstd")
    assert {p["name"] for p in a["parts"].values()} == {"Gövde", "Montaj", "Cyl"} and len(a["components"]) == 4
    got = shapes(exchange.flattened(a))
    assert abs(got.Volume() - 14513.27412) < 1e-3 and box_of(got) == [-15, 105, 0, 80, -4, 210]  # as FreeCAD measures it


def test_mesh_to_solid():
    s = cq.Workplane().box(30, 30, 30).cut(cq.Workplane().box(10, 10, 10)).val()
    v, t = s.tessellate(0.1)
    pos = [c for tri in t for i in tri for c in v[i].toTuple()]
    got = cq.Shape.importBrep(io.BytesIO(exchange.solid_from_mesh(pos).encode()))
    assert got.isValid() and abs(got.Volume() - 26000) < 1e-6 and len(got.Faces()) == 12
    with pytest.raises(ValueError):
        exchange.solid_from_mesh(pos[9:])


@pytest.mark.parametrize("fmt,head", [("obj", b"# CADRUN"), ("ply", b"ply"), ("3mf", b"PK"), ("glb", b"glTF"), ("usda", b"#usda 1.0"), ("brep", b""), ("iges", b" ")])
def test_model_formats(fmt, head):
    r = requests.post(f"{API}/cad/export/{fmt}", json={"features": [{"id": "b", "type": "box", "name": "Kutu & <1>", "params": {"l": 10, "w": 10, "h": 10}}]}, timeout=60)
    assert r.status_code == 200 and r.content.startswith(head)
    if fmt == "3mf":
        x = zipfile.ZipFile(io.BytesIO(r.content)).read("3D/3dmodel.model").decode()
        assert x.count("<vertex ") == 8 and x.count("<triangle ") == 12 and "Kutu &amp; &lt;1&gt;" in x


@pytest.mark.parametrize("version,name", [("12", "AC1009"), ("2000", "AC1015"), ("2004", "AC1018"), ("2007", "AC1021"), ("2010", "AC1024"), ("2013", "AC1027"), ("2018", "AC1032")])
def test_dxf_versions(version, name, tmp_path):
    d = json.load(open(os.path.join(DATA, "drawing.json")))
    p = tmp_path / "a.dxf"
    p.write_bytes(dxf_write.write({**d, "version": version}))
    doc = ezdxf.readfile(p)
    assert doc.dxfversion == name and not doc.audit().errors
    assert any(e.dxf.text.startswith("Ğüç") for e in doc.modelspace().query("TEXT"))


def pdf(content):
    """A page of 200 x 100 points with this content"""
    objs = ["<</Type/Catalog/Pages 2 0 R>>", "<</Type/Pages/Kids[3 0 R]/Count 1>>",
            "<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 100]/Contents 4 0 R/Resources<</Font<</F1 5 0 R>>>>>>",
            f"<</Length {len(content)}>>stream\n{content}\nendstream", "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>"]
    out, at = "%PDF-1.4\n", []
    for i, o in enumerate(objs, 1):
        at.append(len(out))
        out += f"{i} 0 obj\n{o}\nendobj\n"
    x = len(out)
    return (out + "xref\n0 6\n0000000000 65535 f \n" + "".join(f"{a:010d} 00000 n \n" for a in at) + f"trailer<</Size 6/Root 1 0 R>>\nstartxref\n{x}\n%%EOF").encode()


def test_pdf():
    r = pdf_read.read(pdf("q 2 0 0 2 0 0 cm 1 0 0 RG 3 w [2 2] 0 d 10 10 m 60 10 l S Q 0 0 1 rg 100 50 20 20 re 105 55 5 5 re f* BT /F1 12 Tf 0 1 -1 0 50 20 Tm (AB) Tj (CD) Tj ET"))
    page, mm = r["pages"][0], 25.4 / 72
    line, area = page["items"]
    assert line["c"] == "#ff0000" and line["d"] and abs(line["w"] - 6 * mm) < 1e-3
    assert line["p"][0]["s"] == pytest.approx([20 * mm, 20 * mm], abs=1e-4) and line["p"][0]["segs"][0] == pytest.approx([120 * mm, 20 * mm], abs=1e-4)
    assert area["f"] == "#0000ff" and len(area["p"]) == 2  # the hole stays with its area
    t = page["texts"][0]
    assert t["t"] == "ABCD" and abs(t["rot"] - 1.5708) < 1e-3 and abs(t["size"] - 12 * mm) < 1e-3


def test_endpoints(assembly):
    r = requests.post(f"{API}/cad/assembly", files={"file": ("a.step", assembly[0])}, timeout=60)
    assert r.status_code == 200 and len(r.json()["components"]) == 2
    assert requests.post(f"{API}/cad/assembly", files={"file": ("a.step", b"bozuk")}, timeout=60).status_code == 400
    assert requests.post(f"{API}/pdf/import", files={"file": ("a.pdf", pdf("0 0 m 9 9 l S"))}, timeout=60).json()["pages"][0]["items"]
    assert requests.post(f"{API}/pdf/import", files={"file": ("a.pdf", b"bozuk")}, timeout=60).status_code == 400


def test_surface_models_are_parted(tmp_path):
    """One faulty shell makes OpenCASCADE drop its whole surface model, so every shell gets a model of its own then"""
    path = tmp_path / "a.stp"
    path.write_bytes(b"#1=SHELL_BASED_SURFACE_MODEL('NONE',(#5,#6));\n#2 = SHELL_BASED_SURFACE_MODEL ( 'it''s', ( #7 ) ) ;\n"
                     b"#3 = MANIFOLD_SURFACE_SHAPE_REPRESENTATION ( 'm', ( #1, #2, #8 ), #9 );\n")
    assert exchange._one_by_one(str(path))
    text = path.read_bytes()
    assert b"#1=SHELL_BASED_SURFACE_MODEL('NONE',(#5));" in text and b"#4=SHELL_BASED_SURFACE_MODEL('NONE',(#6));" in text and b"( #1,#4, #2, #8 )" in text
    assert not exchange._one_by_one(str(path))


@pytest.mark.parametrize("written,read", [("Örnek tabla", "Örnek tabla"), ("Örnek tabla".encode().decode("latin-1"), "Örnek tabla"), ("Größe", "Größe"), ("Plate 1", "Plate 1")])
def test_names_written_as_utf8(written, read):
    """Names some programs write as plain UTF-8 come in letter by letter; right ones stay as they are."""
    from OCP.TCollection import TCollection_ExtendedString
    from OCP.TDataStd import TDataStd_Name
    from OCP.TDF import TDF_Data

    data = TDF_Data()  # held, or the label is gone with it
    label = data.Root()
    TDataStd_Name.Set_s(label, TCollection_ExtendedString(written, True))
    assert exchange._label_name(label) == read
