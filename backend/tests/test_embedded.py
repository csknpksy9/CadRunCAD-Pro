"""Properties, notes and tolerances that a file carries beside its shape."""
import embedded
import exchange
from test_gdt import HOLE, R, row, there


def with_lines(data, *lines):
    """The file with more lines, which may name the product definition as #PD"""
    import re
    text = data.decode()
    pd = re.search(r"#(\d+)\s*=\s*PRODUCT_DEFINITION\(", text)[1]
    at = text.index("ENDSEC;", text.index("DATA;"))
    return (text[:at] + "\n".join(lines).replace("#PD", f"#{pd}") + "\n" + text[at:]).encode()


def said(data):
    a = exchange.import_assembly(data, "step")
    p, = a["parts"].values()
    return p.get("info", {}), p


def test_step_properties_and_notes():
    data, _ = there([])
    info, _ = said(with_lines(
        data, "#9000=GEOMETRIC_REPRESENTATION_CONTEXT('','',3);",
        "#9001=PROPERTY_DEFINITION('SN1','user defined attribute',#PD);", "#9002=DESCRIPTIVE_REPRESENTATION_ITEM('SN1','BREAK EDGES 0,5; IT''S \\X2\\00D8\\X0\\5');",
        "#9003=REPRESENTATION('',(#9002),#9000);", "#9004=PROPERTY_DEFINITION_REPRESENTATION(#9001,#9003);",
        "#9011=PROPERTY_DEFINITION('Malzeme','user defined attribute',#PD);", "#9012=DESCRIPTIVE_REPRESENTATION_ITEM('Malzeme','AL 7075');",
        "#9013=REPRESENTATION('',(#9012),#9000);", "#9014=PROPERTY_DEFINITION_REPRESENTATION(#9011,#9013);",
        "#9021=PROPERTY_DEFINITION('geometric validation property','volume',#PD);", "#9022=DESCRIPTIVE_REPRESENTATION_ITEM('volume','12');",
        "#9023=REPRESENTATION('',(#9022),#9000);", "#9024=PROPERTY_DEFINITION_REPRESENTATION(#9021,#9023);"))
    assert info == {"mat": {"name": "AL 7075"}, "props": [{"n": "Malzeme", "v": "AL 7075"}], "notes": [{"g": "std", "n": "SN1", "v": "BREAK EDGES 0,5; IT'S Ø5"}]}


def test_a_plain_file_says_nothing():
    assert "info" not in said(there([])[0])[1]


def test_what_a_step_file_only_draws_stands_on_the_part():
    info, p = said(there([row("rough", [R("b/end")], text="Ra 3,2"), row("dia", [R(HOLE)], v=10)])[0])
    d, = info["draw"]
    assert d["n"] == "Ra 3,2" and d["l"][0] == [[35, 20, 20], [70, 50, 30]] and len(d["l"]) > 5
    assert [e["k"] for e in p["pmi"]] == ["dia"] and "tols" not in info


def test_nx_attributes():
    data = (b"junk\0<UgAttributes version=\"3\"><Attribute owner=\"part\" title=\"NX_Material\" value=\"x\"/><Attribute owner=\"part\" title=\"DB_PART_REV\" value=\"B\"/>"
            b"<Attribute owner=\"part\" title=\"SN2\" utf8title=\"SN2\" utf8value=\"\xc3\x87apak yok\"/></UgAttributes>\0junk")
    assert embedded.native("prt", data, None) == {"mat": {"name": "x"}, "props": [{"n": "Malzeme", "v": "x"}, {"n": "DB_PART_REV", "v": "B"}], "notes": [{"g": "std", "n": "SN2", "v": "Çapak yok"}]}
    assert embedded.native("prt", b"<UgAttributes <<</UgAttributes>", None) == {}


def test_catia_part_number_and_parameters():
    text = lambda n, s, **o: {"name": n, "value": {"kind": "text", "value": s}, **o}
    whole = {"design": {"parameters": [text("Standard Notes\\SN10", "ten"), text("Standard Notes\\SN2", "two"), text("PN1", "FINISH"), text("REV A", "INITIAL RELEASE"), text("x", "of a feature", owner={"kind": "feature"}),
                                      {"name": "Kalınlık", "kind": {"kind": "quantity", "value": {"length": 1, "mass": 0, "angle": 0, "time": 0}}, "value": {"kind": "number", "value": 2.5}},
                                      {"name": "PartBody\\Pad.1\\Length", "value": {"kind": "number", "value": 1}}]}}
    got = embedded.native("catpart", b"..\x0bASMPRODUCT\x05Kapi\x0b_ViewsList", whole)
    assert got["props"] == [{"n": "Parça numarası", "v": "Kapi"}, {"n": "Kalınlık", "v": "2,5 mm"}]
    assert [(q["g"], q["n"], q["v"]) for q in got["notes"]] == [("std", "SN2", "two"), ("std", "SN10", "ten"), ("part", "PN1", "FINISH"), ("rev", "REV A", "INITIAL RELEASE")]


def test_solidworks_properties():
    doc = lambda n, v: {"target": {"entity": {"kind": "document"}}, "name": n, "values": [{"kind": "string", "value": v}]}
    whole = {"model": {"attributes": [doc("SW-Author", "A"), doc("SW-Author(Yazar)", "A"), doc("SW-Folder Name", "C:\\x"), doc("SW-Comments", "Dikkat"), doc("Malzeme", "S235"), doc("Kütle", '"SW-Kütle@Part1.SLDPRT"')]}}
    assert embedded.native("sldprt", b"", whole) == {"mat": {"name": "S235"}, "props": [{"n": "Malzeme", "v": "S235"}, {"n": "Yazar", "v": "A"}], "notes": [{"g": "note", "n": "", "v": "Dikkat"}]}


def test_tolerances_without_a_face_are_listed_and_known_ones_are_not():
    mm = lambda v: {"value": v, "quantity": "length"}
    size = lambda v, up, lo: {"kind": "dimension", "dimension": {"kind": "diameter"}, "nominal": {"kind": "literal", "value": mm(v)}, "tolerance": {"kind": "deviations", "value": {"lower": lo, "upper": up}}, "modifiers": []}
    P = [{"id": "a", "definition": {"kind": "datum", "identification": "A"}}, {"id": "s", "definition": {"kind": "datum_system", "references": [{"datum": "a", "precedence": 1}]}},
         {"id": "t", "definition": {"kind": "geometric_tolerance", "tolerance": {"kind": "surface_profile"}, "magnitude": mm(0.2), "datum_system": "s", "modifiers": [], "zones": []}},
         {"id": "d", "definition": size(6.5, 0.02, 0.01)}, {"id": "e", "definition": size(10, 0.02, -0.02)},
         {"id": "n", "name": "Text.1", "definition": {"kind": "presentation", "text": "FN1", "placement": {"kind": "plane", "value": {"plane": [[1, 0, 0, 7], [0, 1, 0, 8], [0, 0, 1, 9]], "at": [1, 2]}}}}]
    known = embedded.known([{"k": "dia", "v": 10, "tol": {"t": "sym", "up": 0.02}}, {"k": "datum", "letter": "A"}])
    got = embedded.native("catpart", b"", {"model": {"pmi": P}}, known)
    assert got["tols"] == [{"k": "gtol", "t": "⌓ 0,2 A"}, {"k": "dia", "t": "Ø6,5 +0,02/+0,01"}]
    assert got["draw"] == [{"n": "Text.1", "s": "FN1", "at": [8, 10, 9]}] and got["notes"] == [{"g": "note", "n": "Text.1", "v": "FN1"}]


def test_notes_of_parts_in_an_assembly_go_to_their_parts():
    import cadquery as cq, tempfile, os
    a = cq.Assembly(name="Ust")
    a.add(cq.Workplane().box(10, 10, 10), name="Bir").add(cq.Workplane().box(5, 5, 5), name="Iki", loc=cq.Location((30, 0, 0)))
    with tempfile.TemporaryDirectory() as d:
        a.export(os.path.join(d, "a.step"))
        with open(os.path.join(d, "a.step"), "rb") as fh:
            data = fh.read()
    import re
    text = data.decode()
    number = next(m[1] for m in re.finditer(r"#(\d+)\s*=\s*PRODUCT_DEFINITION\('[^']*','[^']*',#(\d+),", text) if re.search(rf"#{m[2]}\s*=\s*PRODUCT_DEFINITION_FORMATION\('[^']*','[^']*',#(\d+)", text)
                  and re.search(r"PRODUCT\('Iki", text[text.index("#" + re.search(rf"#{m[2]}\s*=\s*PRODUCT_DEFINITION_FORMATION\('[^']*','[^']*',#(\d+)", text)[1] + " "):][:60]))
    lines = ["#9000=GEOMETRIC_REPRESENTATION_CONTEXT('','',3);", f"#9001=PROPERTY_DEFINITION('PN1','',#{number});", "#9002=DESCRIPTIVE_REPRESENTATION_ITEM('PN1','x');",
             "#9003=REPRESENTATION('',(#9002),#9000);", "#9004=PROPERTY_DEFINITION_REPRESENTATION(#9001,#9003);"]
    got = exchange.import_assembly(with_lines(data, *lines), "step")
    assert {p["name"].split("_")[0]: p.get("info") for p in got["parts"].values()}["Iki"] == {"notes": [{"g": "part", "n": "PN1", "v": "x"}]}
    assert sum("info" in p for p in got["parts"].values()) == 1


def test_a_number_that_is_only_the_name_again_is_not_a_property():
    line = lambda number, name: f"#1=PRODUCT('{number}','{name}','',(#2)) ;\n".encode()
    assert not embedded.step(line("Component1", ""))[0]
    assert embedded.step(line("AB-11", "Tutucu"))[0]["Tutucu"].out() == {"props": [{"n": "Parça numarası", "v": "AB-11"}]}
