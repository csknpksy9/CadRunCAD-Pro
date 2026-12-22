# DXF exchange: our own drawing goes out and comes back, and drawings of other programs are read as real objects
import json
import math
import os
import sys

import ezdxf
import pytest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import dxf_read  # noqa: E402
import dxf_write  # noqa: E402

DATA = os.path.join(os.path.dirname(__file__), "data")


def near(a, b, at=""):
    if isinstance(b, float) or isinstance(a, float):
        assert a == pytest.approx(b, abs=1e-6), at
    elif isinstance(b, dict):
        assert a.keys() == b.keys(), at
        for k in b:
            near(a[k], b[k], f"{at}.{k}")
    elif isinstance(b, list):
        assert len(a) == len(b), at
        for i, (x, y) in enumerate(zip(a, b)):
            near(x, y, f"{at}.{i}")
    elif not at.endswith(".group"):
        assert a == b, at


def back(doc, tmp_path):
    p = tmp_path / "a.dxf"
    doc.saveas(p)
    return dxf_read.read(str(p))


def test_own_drawing(tmp_path):
    with open(f"{DATA}/drawing.json") as f:
        out = dxf_write.write(json.load(f))
    p = tmp_path / "a.dxf"
    p.write_bytes(out)
    doc = ezdxf.readfile(p)
    audit = doc.audit()
    assert not audit.errors and not audit.fixes
    msp = doc.modelspace()
    kinds = {e.dxftype() for e in msp}
    assert {"HATCH", "DIMENSION", "SPLINE", "ELLIPSE", "XLINE", "RAY", "WIPEOUT", "INSERT", "MTEXT", "LWPOLYLINE"} <= kinds
    h = msp.query("HATCH")[0]
    assert len(h.paths) == 2 and h.dxf.pattern_name == "ANSI31" and h.pattern.lines
    dims = msp.query("DIMENSION")
    assert dims[0].dxf.actual_measurement == pytest.approx(100) if dims[0].dxf.hasattr("actual_measurement") else True
    assert all(d.dxf.geometry in doc.blocks for d in dims)
    assert [len(l.query("VIEWPORT")) for l in doc.layouts if l.name != "Model"][0] >= 2
    # the front end test reads this answer
    r = json.loads(json.dumps(dxf_read.read(str(p))))
    if os.environ.get("EXCHANGE_OUT"):
        with open(f"{DATA}/answer.json", "w") as f:
            json.dump(r, f, ensure_ascii=False)
    with open(f"{DATA}/answer.json") as f:
        near(r, json.load(f))


def test_foreign_drawing(tmp_path):
    doc = ezdxf.new("R2010", setup=True)
    msp = doc.modelspace()
    b = doc.blocks.new("Kapı")
    b.add_line((0, 0), (1, 0))
    b.add_attdef("NO", (0, 0), "?", height=0.2)
    msp.add_blockref("kapı", (5, 5), {"rotation": 90, "column_count": 3, "column_spacing": 4}).add_auto_attribs({"NO": "7"})
    msp.add_linear_dim((0, 5), (0, 0), (10, 3), angle=0, text="<> x2").render()
    msp.add_radius_dim((0, 0), radius=4, angle=30).render()
    msp.add_diameter_dim((0, 0), radius=4, angle=30).render()
    msp.add_angular_dim_2l((5, 5), ((0, 0), (10, 0)), ((0, 0), (0, 10))).render()
    h = msp.add_hatch()
    e = h.paths.add_edge_path()
    e.add_line((0, 0), (10, 0))
    e.add_arc((5, 0), 5, 0, 180)
    h.set_pattern_fill("ANSI37", scale=2)
    msp.add_mtext("{\\H1.5x;Başlık}\\Pikinci", {"char_height": 2, "insert": (0, 0), "attachment_point": 5})
    msp.add_text("orta", height=3).set_placement((7, 7), align=ezdxf.enums.TextEntityAlignment.MIDDLE_CENTER)
    msp.add_leader([(0, 0), (5, 5), (8, 5)])
    msp.add_ellipse((0, 0), (5, 0), 0.5, 0, math.pi)
    msp.add_circle((3, 0), 2, {"extrusion": (0, 0, -1)})
    msp.add_solid([(0, 0), (1, 0), (0, 1), (1, 1)])
    psp = doc.paperspace()
    psp.page_setup(size=(11, 8.5), margins=(0, 0, 0, 0), units="inch")
    psp.add_viewport((5, 4), (6, 4), (100, 50), 40)
    r = back(doc, tmp_path)
    assert not r["notes"]
    by = {}
    for x in r["entities"]:
        by.setdefault(x["type"], []).append(x)
    assert [i["p"] for i in by["insert"]] == [[5, 5], pytest.approx([5, 9]), pytest.approx([5, 13])]
    assert by["insert"][0]["name"] == "Kapı" and by["insert"][0]["attrs"] == {"NO": "7"}
    kinds = {d["kind"]: d for d in by["dim"]}
    assert kinds["linear"]["text"] == "<> x2" and kinds["linear"]["off"][1] == pytest.approx(5)
    assert kinds["radius"]["r"] == pytest.approx(4) and kinds["diameter"]["r"] == pytest.approx(4) and kinds["diameter"]["c"] == pytest.approx([0, 0])
    assert kinds["angular"]["c"] == [0, 0]
    pat, solid = by["hatch"]
    assert pat["pattern"] == "ANSI37" and len(pat["pat"]) == 2 and len(pat["loops"][0]) > 10 and solid["loops"][0][2] == [1, 1]
    m, t = by["text"]
    assert m["text"] == "{\\H1.5x;Başlık}\nikinci" and m["rich"] and m["vat"] == 1 and m["align"] == "center"
    assert t["p"] == pytest.approx([7, 5.5])
    assert by["leader"][0]["pts"][2] == [8, 5]
    assert by["ellipse"][0]["t1"] == pytest.approx(math.pi)
    assert by["circle"][0]["c"] == pytest.approx([-3, 0])
    v = r["layouts"][0]
    assert v["size"] == pytest.approx([279.4, 215.9], abs=1e-3)
    vp = v["entities"][-1]
    assert vp["w"] == pytest.approx(152.4) and vp["scale"] == pytest.approx(4 * 25.4 / 40) and vp["vc"] == [100, 50]
