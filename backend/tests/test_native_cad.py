# Files of SolidWorks, NX and Parasolid through cadmpeg. The files in data/ were written by cadmpeg itself, the assemblies by
# native_files.py: they show that the way through the program is right, not that every file of those programs opens.
import os
import sys
import zlib

import cadquery as cq
import pytest
import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import catproduct as catproduct_reader  # noqa: E402
import exchange  # noqa: E402
import matdata  # noqa: E402
import native_cad  # noqa: E402
from native_files import IDENTITY, catproduct, catproduct_2011, nx_assembly, sldasm  # noqa: E402
from test_exchange import API, box_of, shapes  # noqa: E402

pytestmark = pytest.mark.skipif(not native_cad.program(), reason="cadmpeg is not installed")
PLATE, PIN = 73086.195, 9023.701


def data(name):
    with open(os.path.join(os.path.dirname(__file__), "data", name), "rb") as fh:
        return fh.read()


@pytest.mark.parametrize("name,volume", [("plaka.sldprt", PLATE), ("pim.sldprt", PIN), ("pim.prt", PIN), ("pim.x_b", PIN)])
def test_part(name, volume):
    r = native_cad.read([(name, data(name))])
    assert r["notes"] == [] and r["used"] == [name]
    s = shapes(exchange.flattened(r))
    assert s.isValid() and len(s.Solids()) == 1 and s.Volume() == pytest.approx(volume, abs=0.01)
    assert [p["name"] for p in r["parts"].values()] == [name.split(".")[0]]


ASM = sldasm({6: "C:\\is\\Alt.SLDASM", 7: "C:\\is\\Plaka.SLDPRT", 8: "D:\\x\\Pim.sldprt", 9: "C:\\is\\Vida.SLDPRT"},
             [("Plaka", 7, IDENTITY, ""), ("Alt", 6, "0 1 0 0 -1 0 0 0 0 0 1 0 0 0.2 0 1", ""), ("Vida", 9, IDENTITY, ""), ("Pim", 8, IDENTITY, 'swSuppressed="YES"')],
             [(6, [("Pim", 8, "1 0 0 0 0 1 0 0 0 0 1 0 0.1 0 0 1", "")])])


@pytest.mark.parametrize("order", [(0, 1, 2), (2, 1, 0)])
def test_solidworks_assembly(order):
    files = [("Montaj.SLDASM", ASM), ("PLAKA.SLDPRT", data("plaka.sldprt")), ("Pim.sldprt", data("pim.sldprt"))]
    r = native_cad.read([files[i] for i in order])
    assert r["name"] == "Montaj" and sorted(r["used"]) == ["Montaj.SLDASM", "PLAKA.SLDPRT", "Pim.sldprt"]
    assert len(r["notes"]) == 1 and "Vida.SLDPRT" in r["notes"][0]
    flat = exchange.flattened(r)
    assert len(flat) == 2  # the suppressed pin stays out
    # 100 along x, then a quarter turn about z, then 200 along y
    assert box_of(shapes(flat[1:])) == [-8, 8, 292, 308, 0, 45]


def test_places_of_the_parts_that_are_not_there():
    r = native_cad.read([("Montaj.SLDASM", ASM), ("PLAKA.SLDPRT", data("plaka.sldprt")), ("Pim.sldprt", data("pim.sldprt"))])
    assert [g["file"] for g in r["gaps"]] == ["Vida"] and len(r["gaps"][0]["m"]) == 12
    # an assembly of which nothing is there hands its missing parts on, each where it stands
    row = "1 0 0 0 0 1 0 0 0 0 1 0 {} 0 0 1".format
    files = {8: "C:\\is\\Alt.SLDASM", 9: "C:\\is\\Pim.SLDPRT", 10: "C:\\is\\Boru 30x2 - 400.SLDPRT"}
    subs = [(8, [("a", 10, row(0.05), ""), ("b", 10, row(0.07), "")])]
    top = sldasm(files, [("Alt", 8, row(0.2), ""), ("Pim", 9, row(0), "")], subs=subs)
    r = native_cad.read([("Ana.SLDASM", top), ("Pim.sldprt", data("pim.sldprt"))])
    assert [(g["file"], round(g["m"][3], 6)) for g in r["gaps"]] == [("Boru 30x2 - 400", 250), ("Boru 30x2 - 400", 270)]
    # where something of it is there, they stay in it
    subs[0][1].append(("c", 9, row(0.1), ""))
    r = native_cad.read([("Ana.SLDASM", sldasm(files, [("Alt", 8, row(0.2), "")], subs=subs)), ("Pim.sldprt", data("pim.sldprt"))])
    assert "gaps" not in r and [[round(g["m"][3], 6) for g in p["gaps"]] for p in r["parts"].values() if "gaps" in p] == [[50, 70]]
    r = native_cad.read([("Ana.SLDASM", top), ("Pim.sldprt", data("pim.sldprt")), ("boru 30x2 - 400.sldprt", data("pim.sldprt"))])
    assert "gaps" not in r and not any("gaps" in p for p in r["parts"].values())


def test_assembly_alone_says_what_it_needs():
    r = native_cad.read([("Montaj.SLDASM", ASM)])
    assert not r["components"] and "Plaka" in r["notes"][0] and "birlikte" in r["notes"][0]
    assert {"Plaka", "Vida"} <= {g["file"] for g in r["gaps"]}  # the interface offers to draw the standard ones


def test_parts_inside_the_assembly():
    a = sldasm({7: "C:\\Temp\\IC~~\\Pim.SLDPRT"}, [("Pim", 7, "1 0 0 0 0 1 0 0 0 0 1 0 0.1 0 0 1", "")], inside=[("Pim.SLDPRT", data("pim.sldprt"))])
    r = native_cad.read([("Montaj.SLDASM", a)])
    assert r["notes"] == [] and r["used"] == ["Montaj.SLDASM"]
    assert box_of(shapes(exchange.flattened(r))) == [92, 108, -8, 8, 0, 45]


def test_nx_assembly():
    r = native_cad.read([("montaj.prt", nx_assembly("pim", [[12.5, -3.25, 40], [100, 0, 0]])), ("pim.prt", data("pim.prt"))])
    assert [box_of(shapes([b])) for b in exchange.flattened(r)] == [[4.5, 20.5, -11.25, 4.75, 40, 85], [92, 108, -8, 8, 0, 45]]
    assert len(r["parts"]) == 1


def test_names_that_pack_and_go_gives_library_parts():
    asm = sldasm({7: "C:\\is\\M9x33.SLDPRT", 8: "C:\\is\\Pim.SLDPRT"}, [("M9x33", 7, IDENTITY, ""), ("Pim", 8, IDENTITY, "")])
    r = native_cad.read([("Montaj.SLDASM", asm), ("M9x33_Ornek kitaplik - 9 x 33.sldprt", data("plaka.sldprt")), ("pim.sldprt", data("pim.sldprt"))])
    assert r["notes"] == [] and len(r["used"]) == 3 and len(r["components"]) == 2


STRAIGHT, QUARTER = (1, 0, 0, 0, 1, 0, 0, 0, 1), (0, 1, 0, -1, 0, 0, 0, 0, 1)
PLACED = [("Govde", "1", STRAIGHT, (0, 0, 0)), ("Pim", "vida", QUARTER, (12.5, -3.25, 40)), ("Pim", "vida.2", STRAIGHT, (100, 0, 0))]
PRODUCT = catproduct(PLACED)


def test_newer_catia_assembly_places():
    new = catproduct_2011(PLACED)
    assert catproduct_reader.read(new) == catproduct_reader.read(PRODUCT)
    many = [(f"Parca {i}", f"Parca {i}.1", QUARTER, (i, 0.5, 0)) for i in range(150)]  # more texts than one byte can number
    assert [(a, b) for a, b, _ in catproduct_reader.read(catproduct_2011(many))] == [(a, b) for a, b, *_ in many]
    assert catproduct_reader.read(new.replace(b"\xe9\xe8\xe8\xe8\xe8\xe7", b"\xe7\xe8\xe8\xe8\xe8\xe7")) is None  # no turn at all
    assert catproduct_reader.read(new.replace(b"\x12\x37", b"\x12\x38", 1)) is None  # a component without its name
    still = catproduct_2011([("Govde", "Govde.1", None, None), *PLACED[1:]])
    assert catproduct_reader.read(still)[0] == ("Govde", "Govde.1", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0])
    assert catproduct_reader.read(new.replace(b"\xe8\xf4\x07\x37", b"\xe8\xf4\x08\x37", 1)) is None  # a place written in another way is not taken for none


def test_catia_assembly_places():
    assert catproduct_reader.read(PRODUCT) == [("Govde", "1", [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0]), ("Pim", "vida", [0, -1, 0, 12.5, 1, 0, 0, -3.25, 0, 0, 1, 40]),
                                               ("Pim", "vida.2", [1, 0, 0, 100, 0, 1, 0, 0, 0, 0, 1, 0])]
    assert catproduct_reader.read(b"V5_CFV2\0" + bytes(500)) is None
    assert catproduct_reader.read(PRODUCT.replace(b"\xe9\xe8\xe8\xe8\xe8\xe7", b"\xe7\xe8\xe8\xe8\xe8\xe7")) is None  # no turn at all


@pytest.mark.parametrize("name", ["Pim.CATPart", "vida.2.CATPart"])
def test_catia_assembly(name, monkeypatch):
    """The parts are found by part number or by the name they have in the assembly"""
    read = []
    monkeypatch.setattr(native_cad.Reader, "part", lambda self, key: read.append(key) or self.used.add(key) or self.asm.part("Pim", []))
    r = native_cad.read([("montaj.CATProduct", PRODUCT), (name, b"")])
    assert [c["name"] for c in r["components"]] == ["vida", "vida.2"] and set(read) == {name.lower()}
    assert "Govde.CATPart" in r["notes"][0]


def test_numbered_saves():
    """Creo keeps every save of a file and counts them: pim.prt.1, pim.prt.2"""
    assert native_cad.ext_of("Pim.PRT.12") == "prt" and native_cad.ext_of("a.2") == "2" and native_cad.stem("pim.prt.3") == "pim"
    r = native_cad.read([("pim.prt.2", b"old"), ("Pim.prt.10", data("pim.prt")), ("pim.prt.9", b"old")])
    assert r["name"] == "Pim" and sorted(r["used"]) == ["Pim.prt.10", "pim.prt.2", "pim.prt.9"] and r["notes"] == []
    assert shapes(exchange.flattened(r)).Volume() == pytest.approx(PIN, abs=0.01)


def test_unreadable():
    with pytest.raises(ValueError, match="STEP"):
        native_cad.read([("a.sldprt", b"not a part")])
    with pytest.raises(ValueError, match="STEP"):
        native_cad.read([("a.CATProduct", b"not an assembly")])


def test_api():
    r = requests.post(f"{API}/cad/assembly", files=[("file", ("Montaj.SLDASM", ASM)), ("beside", ("plaka.sldprt", data("plaka.sldprt")))])
    if r.status_code == 400 and "kurulu değil" in r.text:
        pytest.skip("the server has no cadmpeg")
    assert r.status_code == 200 and len(r.json()["components"]) == 1


def wide(*paths, own="C:\\is\\Montaj.CATProduct"):
    """Links as a CATProduct keeps them"""
    text = lambda s: b"".join(b"\1" + bytes([c]) + b";" for c in s)[:-1]
    return b"\x9f".join(text(head + b"\x04File\x07CAT" + p.rsplit("CAT", 1)[1].encode() + bytes([len(p) % 256, 0]) + p.encode())
                        for head, p in [(b"\1o GenericLocate", own), *((b"\x11 CATIA", p) for p in paths)])


def test_catia_assembly_names_its_files():
    same = [("Part1", f"Part1.{i}", None) for i in (1, 2, 3)]
    names = catproduct_reader.links(b"x" + wide("E:\\a b\\orta.CATPart", "E:\\a b\\üst kat.CATPart", "E:\\a b\\orta.CATPart", "E:\\a b\\alt.CATPart") + b"y")
    assert names == ["orta.CATPart", "üst kat.CATPart", "alt.CATPart"]
    files = catproduct_reader.files
    assert files(same, names) == names  # three files that all call themselves Part1
    assert files([("Part1", "1", 0), ("Part3", "kol1", 0), ("Part3", "3", 0), ("Part2", "2", 0), ("Part4", "somun11", 0), ("somun1", "somun1", 0)],
                 ["govde.CATPart", "kol.CATPart", "kapak.CATPart", "mil.CATPart", "somun.CATPart"]) == ["govde.CATPart", "kol.CATPart", "kapak.CATPart", "mil.CATPart", "somun.CATPart", "somun.CATPart"]
    assert files([("a", "a.1", 0), ("b", "b.1", 0), ("a", "a.2", 0)], ["a.CATPart", "b.CATPart"]) == ["a.CATPart", "b.CATPart", "a.CATPart"]
    assert files([("x", "x.1", 0), ("y", "y.1", 0), ("z", "z.1", 0)], ["k.CATPart", "l.CATPart"]) is None  # any of them could be the one used twice
    assert files(same, []) is None and files(same[:1], ["k.CATPart", "l.CATPart"]) is None


def test_catia_assembly_takes_the_files_it_names(monkeypatch):
    read, TURN = [], (1, 0, 0, 0, 1, 0, 0, 0, 1)
    monkeypatch.setattr(native_cad.Reader, "part", lambda self, key: read.append(key) or self.used.add(key) or self.asm.part(key, []))
    placed = [("Part1", "Part1.1", TURN, (0, 0, 0)), ("Part1", "Part1.2", TURN, (0, 0, 1))]
    r = native_cad.read([("m.CATProduct", catproduct(placed) + wide("E:\\alt.CATPart", "E:\\üst kat.CATPart")), ("alt.CATPart", b""), ("üst_kat.CATPart", b"")])
    assert read == ["alt.catpart", "üst_kat.catpart"] and not r["notes"]


def test_a_part_of_an_unknown_solidworks_version_comes_from_its_kernel_data(monkeypatch, tmp_path):
    """Where cadmpeg does not know the file as a whole, the Parasolid data in it is read by itself"""
    kernel_file = lambda n, kind=b"": b"PS\0\0\0?: TRANSMIT FILE" + kind + b" created by modeller version 1\0\0\0\x0bSCH_%d_1_13006\0" % n + b"shape" * 20
    packed = lambda *f: bytes(28) + b"".join(zlib.compress(x) for x in f)
    streams = [("_MO_VERSION_12000/History", b""), ("Contents/Config-0-Partition", packed(kernel_file(5, b" (partition)"), kernel_file(5, b" (deltas)"))),
               ("Config-0-FeatureBodies/LocalBodies", packed(kernel_file(6), kernel_file(7)))]
    monkeypatch.setattr(matdata, "streams", lambda d, wanted, *a: [(n, b) for n, b in streams if wanted(n)])
    sets = native_cad.parasolid(b"x")
    assert [len(s) for s in sets] == [1, 2] and all(x.startswith(b"**ABC") and b"END_OF_HEADER" in x for s in sets for x in s) and b"SCH=SCH_6_1_13006;" in sets[1][0]
    out = tmp_path / "a.step"
    cq.exporters.export(cq.Workplane().box(2, 3, 4), str(out))
    step = out.read_bytes()

    def reads(bodies):
        def _step(path, name):
            text = open(path, "rb").read()
            if not text.startswith(b"**ABC") or not any(b"SCH=SCH_%d_" % k in text for k in bodies):
                raise ValueError(f"{name}: içindeki geometri okunamadı")
            return step, False, {}
        return _step
    monkeypatch.setattr(native_cad, "_dump", lambda path: None)
    for bodies, n in (((5,), 1), ((6, 7), 2)):  # the part as a whole, else its bodies
        monkeypatch.setattr(native_cad, "_step", reads(bodies))
        r = native_cad.read([("mil.sldprt", b"x")])
        assert [len(p["features"]) for p in r["parts"].values()] == [n] and "Parasolid verisinden" in r["notes"][0]
    monkeypatch.setattr(native_cad, "_step", reads(()))
    with pytest.raises(ValueError, match="SolidWorks 2019 ile kaydedilmiş"):
        native_cad.read([("mil.sldprt", b"x")])


def test_the_kernel_data_alone_gives_the_same_solid(monkeypatch):
    real = native_cad._step

    def _step(path, name):
        if path.endswith(".sldprt"):
            raise ValueError(f"{name}: içindeki geometri okunamadı")
        return real(path, name)
    monkeypatch.setattr(native_cad, "_step", _step)
    r = native_cad.read([("plaka.sldprt", data("plaka.sldprt"))])
    assert shapes(exchange.flattened(r)).Volume() == pytest.approx(PLATE, abs=0.01) and "Parasolid verisinden" in r["notes"][0]


def old_nx(parts, rows):
    """An assembly in the layout of an old NX. parts: names in the order of their handles; rows: [(number of the part, placement of 12)]"""
    import struct
    out = bytearray(matdata.OLE + bytes(64))
    for n in sorted(parts):
        out += bytes([len(n) + 5]) + b"\0\0\x002CM" + n.encode() + b" C"
    for n in parts:
        out += bytes([len(n) + 5]) + b"\0\0\x002RM" + n.encode() + b" O"
    for i, m in rows:
        out += b"\x44\0" + struct.pack("<16d", *m, 0, 0, 0, 1) + b"\1\0\0\0" + struct.pack("<I", 700 + 9 * i) + bytes(8) + b"\3"
    return bytes(out)


def test_places_in_an_old_nx_assembly():
    turned = [0, -1, 0, 31, 1, 0, 0, -8, 0, 0, 1, 4]
    got, read = native_cad._nx_placed(old_nx(["zemin.prt", "ayak.prt"], [(0, exchange.IDENTITY[:12]), (1, turned), (1, exchange.IDENTITY[:12])]))
    assert read and [n for n, _, _ in got] == ["zemin.prt", "ayak.prt", "ayak.prt"] and got[1][2] == turned
    got, read = native_cad._nx_placed(old_nx(["zemin.prt", "ayak.prt"], [(0, turned)]))  # one of them stands nowhere
    assert not read and {n for n, _, _ in got} == {"zemin.prt", "ayak.prt"}


def test_a_part_that_was_renamed_after_the_assembly_was_saved():
    asm = sldasm({8: "C:\\is\\Pim.SLDPRT"}, [("Pim", 8, IDENTITY, "")])
    r = native_cad.read([("Montaj.SLDASM", asm), ("Yeni Pim.sldprt", data("pim.sldprt")), ("plaka.sldprt", data("plaka.sldprt"))])
    assert len(r["components"]) == 1 and "Pim.SLDPRT = Yeni Pim.sldprt" in "".join(r["notes"])


def test_an_nx_part_learns_its_material_from_the_model_made_of_it():
    from test_matdata import nx_material
    fem = nx_material("Deneme metali", 0.27, 1.45e8, 5.5e-6)
    r = native_cad.read([("pim.prt", data("pim.prt")), ("pim_fem1.fem", fem + b"pim.prt"), ("x.fem", fem + b"baska.prt")])
    assert [p["info"]["mat"]["name"] for p in r["parts"].values()] == ["Deneme metali"] and r["notes"] == []


def test_surfaces_hidden_in_a_solidworks_part():
    body = lambda i, kind: {"id": i, "kind": kind}
    seen = lambda *ids: {"tessellations": [{"of": {"body": i}} for i in ids]}
    g = {"bodies": [body("a", "solid"), body("b", "sheet"), body("c", "sheet")]}
    assert native_cad._undrawn({"geometry": g, "model": seen("a", "b")}) == ["c"]
    assert native_cad._undrawn({"geometry": g, "model": seen()}) == []  # no picture of anything: nothing is known


def test_further_bodies_of_an_old_nx_part():
    body = lambda n: zlib.compress(b"PS\0\0" + b"\0\0SCH_1234567_12345" + n)
    got = native_cad._stored(matdata.OLE + bytes(30) + body(b"bir") + b"##" + body(b"iki") + bytes(5))
    assert len(got) == 1 and got[0].endswith(b"iki")
    assert native_cad._stored(b"something else" + body(b"bir") + body(b"iki")) == []
