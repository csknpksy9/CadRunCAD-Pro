"""Materials, masses and fields that part files carry."""
import struct
import zlib

import embedded
import matdata
from test_embedded import said, with_lines
from test_gdt import there

CARD = """<?xml version="1.0"?><m:materials xmlns:m="http://www.solidworks.com/sldmaterials"><classification name="DIN">
<material name="Lib|Other"><physicalproperties><DENS value="1000"/></physicalproperties></material>
<material name="Lib|1.0038 (S235JR)" matid="100"><physicalproperties><EX displayname="Elastikiyet" value="210000003072.0"/><NUXY value="0.28"/><ALPX value="1.1e-05"/>
<DENS value="7800.0"/><KX value="14"/><C value="440"/><SIGXT value="360000000"/><SIGYLD value="235000000"/><SIGXC value=""/></physicalproperties></material></classification>
<configurationslist><configuration name="Varsayılan" material="Lib|1.0038 (S235JR)|100"/></configurationslist></m:materials>"""
FIELD = '<property name="{}" pid="1"><vt:lpstr>{}</vt:lpstr><FPVals><vt:lpstr>{}</vt:lpstr></FPVals></property>'
XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Properties xmlns:vt="http://x/vt"><propertySection>{}</propertySection></Properties>'


def sldprt(**files):
    out = b"\xd0\xcf"
    for name, body in files.items():
        name = name.replace("__", "/").replace("_xml", ".xml").replace("Config_0_", "Config-0-").encode()
        c = zlib.compressobj(9, zlib.DEFLATED, -15)
        packed = c.compress(body) + c.flush()
        out += b"junk" + matdata.BLOCK + struct.pack("<5I", 0, zlib.crc32(body), len(packed), len(body), len(name)) + bytes((b << 4 | b >> 4) & 255 for b in name) + packed
    return out


def test_solidworks_card_fields_and_mass():
    data = sldprt(swXmlContents__MATERIALTREE=b"\xff\xfe" + CARD.encode("utf-16-le"),
                  docProps__custom_xml=XML.format(FIELD.format("ParçaNo", "AB11", "AB11") + FIELD.format("Ağırlık", "1950.00", "&lt;$5$1.95$&gt;") + FIELD.format("StokBoyutu", "N/A", "")
                                                  + FIELD.format("Description", "Kapak", "") + FIELD.format("Boy", "1950.00", "")).encode(),
                  docProps__Config_0_Properties_xml=XML.format(FIELD.format("ParçaNo", "", "") + FIELD.format("Revizyon", "B", "")).encode(),
                  docProps__ISolidWorksInformation_xml=XML.format(FIELD.format("SW-MassProp-Config-0", "0, 0, 0.01, 0.00025, 0.04, 1.95, 0.1", "")).encode())
    got = embedded.native("sldprt", data, None)
    assert got["mat"] == {"name": "1.0038 (S235JR)", "E": 210000, "nu": 0.28, "alpha": 11, "rho": 7.8, "k": 14, "cp": 440, "su": 360, "sy": 235}
    assert got["mass"] == 1.95
    assert {q["n"]: q["v"] for q in got["props"]} == {"Revizyon": "B", "ParçaNo": "AB11", "Ağırlık": "1950.00 g", "Tanım": "Kapak", "Boy": "1950.00"}


def test_solidworks_files_with_little_or_broken_content():
    assert embedded.native("sldprt", b"", None) == {}
    assert embedded.native("sldprt", sldprt(swXmlContents__MATERIALTREE=b"<!DOCTYPE x><a/>", docProps__custom_xml=b"<broken"), None) == {}
    assert "mat" not in embedded.native("sldprt", sldprt(swXmlContents__MATERIALTREE=CARD.replace("<configuration ", "<x ").encode()), None)  # two cards and no word which is used


def test_catia_card():
    d = lambda v: b"\xe6" + struct.pack("<d", v)
    s = lambda t: bytes([len(t) + 1]) + t
    values = d(70e9) + b"|" * 74 + d(0.31) + b"|" * 58 + d(2650.0) + b"\x81"
    names = b"\x15SAMIsotropicMaterial" + s(b"Deneme.1") + s(b"Deneme alasimi ( 97 % Al )") + s(b"SonsList")
    want = {"name": "Deneme", "about": "Deneme alasimi ( 97 % Al )", "E": 70000, "nu": 0.31, "rho": 2.65}
    assert embedded.native("catpart", b"x" * 50 + values + b"y" * 900 + names, None) == {"mat": want}
    assert matdata.catia(b"x" * 50 + names) == {"name": "Deneme", "about": want["about"]}
    assert matdata.catia(names + names) is None and matdata.catia(b"\x15SAMIsotropicMaterial") is None


def test_material_in_step():
    data, _ = there([])
    info, _ = said(with_lines(
        data, "#9000=GEOMETRIC_REPRESENTATION_CONTEXT('','',3);",
        "#9001=PROPERTY_DEFINITION('material property','material name',#PD);", "#9002=DESCRIPTIVE_REPRESENTATION_ITEM('S355','yap\\X2\\0131\\X0\\');",
        "#9003=REPRESENTATION('material name',(#9002),#9000);", "#9004=PROPERTY_DEFINITION_REPRESENTATION(#9001,#9003);",
        "#9011=PROPERTY_DEFINITION('material property','density',#PD);", "#9012=MEASURE_REPRESENTATION_ITEM('density measure',POSITIVE_RATIO_MEASURE(7850.),#9000);",
        "#9013=REPRESENTATION('density',(#9012),#9000);", "#9014=PROPERTY_DEFINITION_REPRESENTATION(#9011,#9013);"))
    assert info == {"mat": {"name": "S355", "about": "yapı", "rho": 7.85}}


def test_fields_with_a_telling_name():
    assert matdata.told({"Material": "AlMg3", "Density": "2,66 g/cm³"}) == {"name": "AlMg3", "rho": 2.66}
    assert matdata.told({"Malzeme Listesi": "x", "Yoğunluk": "7.8"}) is None
    assert [matdata.density(v) for v in (7.85, 7850, 7.85e-6, 7.85e-9, 7.85e-3, 0)] == [7.85, 7.85, 7.85, 7.85, 7.85, None]


def nx_material(name, nu, E, rho):
    import struct
    text = name.encode() + b"\0"
    card = struct.pack("<d", nu) + b"\xff" * 4 + struct.pack("<d", E) + b"\x12\x07\0\0" + struct.pack("<d", rho) + b"\x12\x07\0\0"
    return b"xx\x03" + bytes([len(text)]) + bytes(3) + text + b"\x01\x02\x03\x04\x05physicalmateriallibrary.xml\0" + bytes(9) + card + bytes(20)


def test_nx_library_material():
    got = matdata.nx(nx_material("Deneme metali", 0.27, 1.45e8, 5.5e-6))
    assert got == {"name": "Deneme metali", "E": 145000, "nu": 0.27, "rho": 5.5}
    assert matdata.nx(nx_material("A", 0.27, 1.45e8, 5.5e-6) + nx_material("B", 0.27, 1.45e8, 5.5e-6)) is None  # which of the two it is, is not said
    assert matdata.nx(b"no material") is None


def test_catia_name_apart_from_the_card():
    assert matdata.catia(b"nothing", [{"name": "Deneme", "density": 3.3e-6}]) == {"name": "Deneme", "rho": 3.3}
    assert matdata.catia(b"nothing", [{"name": "A", "density": 3e-6}, {"name": "B", "density": 4e-6}]) is None
