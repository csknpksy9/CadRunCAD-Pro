# Files of SolidWorks, NX and Parasolid through cadmpeg. The files in data/ were written by cadmpeg itself, the assemblies by
# native_files.py: they show that the way through the program is right, not that every file of those programs opens.
import os
import sys

import pytest
import requests

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import exchange  # noqa: E402
import native_cad  # noqa: E402
from native_files import IDENTITY, nx_assembly, sldasm  # noqa: E402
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


def test_assembly_alone_says_what_it_needs():
    with pytest.raises(ValueError, match="Plaka.SLDPRT.*birlikte"):
        native_cad.read([("Montaj.SLDASM", ASM)])


def test_parts_inside_the_assembly():
    a = sldasm({7: "C:\\Temp\\IC~~\\Pim.SLDPRT"}, [("Pim", 7, "1 0 0 0 0 1 0 0 0 0 1 0 0.1 0 0 1", "")], inside=[("Pim.SLDPRT", data("pim.sldprt"))])
    r = native_cad.read([("Montaj.SLDASM", a)])
    assert r["notes"] == [] and r["used"] == ["Montaj.SLDASM"]
    assert box_of(shapes(exchange.flattened(r))) == [92, 108, -8, 8, 0, 45]


def test_nx_assembly():
    r = native_cad.read([("montaj.prt", nx_assembly("pim", [[12.5, -3.25, 40], [100, 0, 0]])), ("pim.prt", data("pim.prt"))])
    assert [box_of(shapes([b])) for b in exchange.flattened(r)] == [[4.5, 20.5, -11.25, 4.75, 40, 85], [92, 108, -8, 8, 0, 45]]
    assert len(r["parts"]) == 1


def test_unreadable():
    with pytest.raises(ValueError, match="STEP"):
        native_cad.read([("a.sldprt", b"not a part")])


def test_api():
    r = requests.post(f"{API}/cad/assembly", files=[("file", ("Montaj.SLDASM", ASM)), ("beside", ("plaka.sldprt", data("plaka.sldprt")))])
    if r.status_code == 400 and "kurulu değil" in r.text:
        pytest.skip("the server has no cadmpeg")
    assert r.status_code == 200 and len(r.json()["components"]) == 1
