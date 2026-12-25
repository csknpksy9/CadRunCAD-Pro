# Backend regression tests for CADRUN: CAD build/export/import, DXF import, projects (Clerk auth), native source
import io
import os
import sys
import zipfile

import pytest
import requests

sys.path.insert(0, os.path.dirname(__file__))
import clerk_helper  # noqa: E402

BASE_URL = os.environ.get("CADRUN_URL", "http://localhost:8001").rstrip("/")
S = requests.Session()


def build(features):
    r = S.post(f"{BASE_URL}/api/cad/build", json={"features": features}, timeout=120)
    assert r.status_code == 200, r.text
    return r.json()


BOX = {"id": "b1", "type": "box", "name": "Box1", "params": {"l": 50, "w": 40, "h": 30}}
CYL = {"id": "c1", "type": "cylinder", "name": "Cyl1", "params": {"r": 10, "h": 50, "x": 25, "y": 20, "z": -10}}


# ---- CAD build ----
class TestBuild:
    def test_box_volume(self):
        d = build([BOX])
        b = d["bodies"][0]
        assert abs(b["volume"] - 60000) < 1
        assert len(b["positions"]) > 0 and len(b["indices"]) > 0 and len(b["edges"]) > 0
        assert b["solid"] is True and d["errors"] == []

    def test_cylinder(self):
        d = build([{"id": "c", "type": "cylinder", "params": {"r": 10, "h": 20}}])
        assert abs(d["bodies"][0]["volume"] - 3.14159265 * 100 * 20) < 5

    def test_extrude_path_with_arc_and_circle_hole(self):
        import math
        # rectangle 100x60 with rounded right side via arc + inner circle hole
        segs = [
            {"t": "line", "p1": [0, 0], "p2": [80, 0]},
            {"t": "arc", "c": [80, 30], "r": 30, "a0": -math.pi / 2, "a1": math.pi / 2, "p1": [80, 0], "p2": [80, 60]},
            {"t": "line", "p1": [80, 60], "p2": [0, 60]},
            {"t": "line", "p1": [0, 60], "p2": [0, 0]},
        ]
        f = {"id": "e1", "type": "extrude", "params": {"h": 10, "profiles": [
            {"kind": "path", "segs": segs}, {"kind": "circle", "c": [40, 30], "r": 10}]}}
        d = build([f])
        assert d["errors"] == [], d["errors"]
        area = 80 * 60 + math.pi * 900 / 2 - math.pi * 100
        assert abs(d["bodies"][0]["volume"] - area * 10) < 20

    def test_revolve(self):
        import math
        f = {"id": "r1", "type": "revolve", "params": {"axis": [[0, 0], [0, 1]], "angle": 360, "profiles": [
            {"kind": "path", "segs": [{"t": "line", "p1": [10, 0], "p2": [20, 0]}, {"t": "line", "p1": [20, 0], "p2": [20, 10]},
                                      {"t": "line", "p1": [20, 10], "p2": [10, 10]}, {"t": "line", "p1": [10, 10], "p2": [10, 0]}]}]}}
        d = build([f])
        assert d["errors"] == []
        assert abs(d["bodies"][0]["volume"] - math.pi * (400 - 100) * 10) < 20

    def test_boolean_subtract(self):
        import math
        d = build([BOX, CYL, {"id": "u", "type": "boolean", "params": {"op": "subtract", "target": "b1", "tools": ["c1"]}}])
        assert len(d["bodies"]) == 1
        assert abs(d["bodies"][0]["volume"] - (60000 - math.pi * 100 * 30)) < 10

    def test_boolean_union(self):
        d = build([BOX, {"id": "b2", "type": "box", "params": {"l": 10, "w": 10, "h": 10, "x": 100}},
                   {"id": "u", "type": "boolean", "params": {"op": "union", "target": "b1", "tools": ["b2"]}}])
        assert len(d["bodies"]) == 1 and abs(d["bodies"][0]["volume"] - 61000) < 1

    def test_fillet_all_and_z(self):
        d = build([BOX, {"id": "f", "type": "fillet", "params": {"target": "b1", "r": 3, "edges": "all"}}])
        assert d["errors"] == [] and d["bodies"][0]["volume"] < 60000
        d2 = build([BOX, {"id": "f", "type": "fillet", "params": {"target": "b1", "r": 3, "edges": "|Z"}}])
        assert d2["errors"] == [] and d["bodies"][0]["volume"] < d2["bodies"][0]["volume"] < 60000

    def test_hole(self):
        import math
        d = build([BOX, {"id": "h", "type": "hole", "params": {"target": "b1", "d": 10, "depth": 0, "x": 25, "y": 20, "z": 30,
                                                                "nx": 0, "ny": 0, "nz": 1}}])
        assert d["errors"] == []
        assert abs(d["bodies"][0]["volume"] - (60000 - math.pi * 25 * 30)) < 10

    def test_bad_target_reports_error(self):
        d = build([{"id": "f", "type": "fillet", "params": {"target": "nope", "r": 2}}])
        assert d["bodies"] == [] and d["errors"][0]["id"] == "f"


# ---- Export ----
class TestExport:
    def test_step(self):
        r = S.post(f"{BASE_URL}/api/cad/export/step", json={"features": [BOX], "name": "My Part"}, timeout=120)
        assert r.status_code == 200
        assert r.content.startswith(b"ISO-10303-21")
        assert ".step" in r.headers.get("content-disposition", "")

    @pytest.mark.parametrize("name", ["TUTUCU ÇENE", "Şase ığİ", 'a"b', "iki\nsatır", "漢字"])
    def test_a_document_may_have_any_name(self, name):
        r = S.post(f"{BASE_URL}/api/cad/export/step", json={"features": [{**BOX, "name": name}], "name": name}, timeout=120)
        assert r.status_code == 200 and r.content.startswith(b"ISO-10303-21;") and r.content.rstrip().endswith(b"END-ISO-10303-21;")
        assert r.content.isascii()

    def test_stl(self):
        r = S.post(f"{BASE_URL}/api/cad/export/stl", json={"features": [BOX]}, timeout=120)
        assert r.status_code == 200 and len(r.content) > 100

    def test_iges(self):
        r = S.post(f"{BASE_URL}/api/cad/export/iges", json={"features": [BOX]}, timeout=120)
        assert r.status_code == 200 and b"S      1" in r.content[:200] or b"S" in r.content[72:81]

    def test_empty_400(self):
        r = S.post(f"{BASE_URL}/api/cad/export/step", json={"features": []}, timeout=60)
        assert r.status_code == 400

    def test_bad_fmt_400(self):
        r = S.post(f"{BASE_URL}/api/cad/export/xyz", json={"features": [BOX]}, timeout=60)
        assert r.status_code == 400


# ---- Import ----
class TestImport:
    def test_step_roundtrip(self):
        step = S.post(f"{BASE_URL}/api/cad/export/step", json={"features": [BOX]}, timeout=120).content
        r = S.post(f"{BASE_URL}/api/cad/import", files={"file": ("part.stp", step)}, timeout=120)
        assert r.status_code == 200
        d = r.json()
        assert d["name"] == "part" and "brep" in d and len(d["brep"]) > 100
        b = build([{"id": "i", "type": "imported", "params": {"brep": d["brep"]}}])
        assert abs(b["bodies"][0]["volume"] - 60000) < 1

    def test_iges_import(self):
        igs = S.post(f"{BASE_URL}/api/cad/export/iges", json={"features": [BOX]}, timeout=120).content
        r = S.post(f"{BASE_URL}/api/cad/import", files={"file": ("p.igs", igs)}, timeout=120)
        assert r.status_code == 200 and len(r.json()["brep"]) > 100

    def test_brep_import(self):
        br = S.post(f"{BASE_URL}/api/cad/export/brep", json={"features": [BOX]}, timeout=120).content
        r = S.post(f"{BASE_URL}/api/cad/import", files={"file": ("p.brep", br)}, timeout=120)
        assert r.status_code == 200

    def test_garbage_import_400(self):
        r = S.post(f"{BASE_URL}/api/cad/import", files={"file": ("x.step", b"garbage")}, timeout=60)
        assert r.status_code == 400

    def test_dxf_import(self):
        import ezdxf
        doc = ezdxf.new()
        doc.layers.add("WALLS", color=1)
        msp = doc.modelspace()
        msp.add_line((0, 0), (10, 0), dxfattribs={"layer": "WALLS"})
        msp.add_circle((5, 5), 3)
        msp.add_lwpolyline([(0, 0), (5, 0), (5, 5)], close=True)
        s = io.StringIO()
        doc.write(s)
        r = S.post(f"{BASE_URL}/api/dxf/import", files={"file": ("a.dxf", s.getvalue().encode())}, timeout=60)
        assert r.status_code == 200
        d = r.json()
        types = sorted(e["type"] for e in d["entities"])
        assert types == ["circle", "line", "polyline"]
        assert any(l["name"] == "WALLS" for l in d["layers"])

    def test_dxf_unicode_escapes(self):
        # Our own DXF export writes Turkish letters as \\U+XXXX
        name = r"\U+00D6l\U+00E7\U+00FC"
        rows = [0, "SECTION", 2, "ENTITIES", 0, "TEXT", 8, name, 10, 0, 20, 0, 30, 0, 40, 5, 1, name, 0, "ENDSEC", 0, "EOF"]
        r = S.post(f"{BASE_URL}/api/dxf/import", files={"file": ("a.dxf", "\n".join(map(str, rows)).encode())}, timeout=60)
        assert r.status_code == 200, r.text
        e = r.json()["entities"][0]
        assert e["layer"] == "Ölçü" and e["text"] == "Ölçü"

    def test_dxf_garbage(self):
        r = S.post(f"{BASE_URL}/api/dxf/import", files={"file": ("a.dxf", b"nonsense")}, timeout=60)
        assert r.status_code == 400


# ---- Projects with Clerk auth & isolation ----
@pytest.fixture(scope="module")
def two_users():
    ua, _ = clerk_helper.create_user("a")
    ub, _ = clerk_helper.create_user("b")
    yield {"a": clerk_helper.session_token(ua), "b": clerk_helper.session_token(ub)}
    clerk_helper.delete_user(ua)
    clerk_helper.delete_user(ub)


@pytest.mark.skipif(not clerk_helper.SK, reason="CLERK_SECRET_KEY and MONGO_URL are needed for cloud projects")
class TestProjects:
    def test_unauth_401(self):
        assert S.get(f"{BASE_URL}/api/projects").status_code == 401
        assert S.post(f"{BASE_URL}/api/projects", json={"name": "x", "doc": {}}).status_code == 401
        assert S.get(f"{BASE_URL}/api/projects", headers={"Authorization": "Bearer bad"}).status_code == 401

    def test_crud_and_isolation(self, two_users):
        ha = {"Authorization": f"Bearer {two_users['a']}"}
        hb = {"Authorization": f"Bearer {two_users['b']}"}
        r = S.post(f"{BASE_URL}/api/projects", json={"name": "TEST_proj", "doc": {"entities": [1]}}, headers=ha)
        assert r.status_code == 200, r.text
        pid = r.json()["id"]
        try:
            g = S.get(f"{BASE_URL}/api/projects/{pid}", headers=ha).json()
            assert g["name"] == "TEST_proj" and g["doc"] == {"entities": [1]}
            assert any(p["id"] == pid for p in S.get(f"{BASE_URL}/api/projects", headers=ha).json())
            # user B isolation
            assert all(p["id"] != pid for p in S.get(f"{BASE_URL}/api/projects", headers=hb).json())
            assert S.get(f"{BASE_URL}/api/projects/{pid}", headers=hb).status_code == 404
            assert S.put(f"{BASE_URL}/api/projects/{pid}", json={"name": "hack", "doc": {}}, headers=hb).status_code == 404
            assert S.delete(f"{BASE_URL}/api/projects/{pid}", headers=hb).status_code == 404
            # update by owner
            u = S.put(f"{BASE_URL}/api/projects/{pid}", json={"name": "TEST_proj2", "doc": {"v": 2}}, headers=ha)
            assert u.status_code == 200 and u.json()["name"] == "TEST_proj2"
            assert S.get(f"{BASE_URL}/api/projects/{pid}", headers=ha).json()["doc"] == {"v": 2}
            # validation
            assert S.post(f"{BASE_URL}/api/projects", json={"name": "", "doc": {}}, headers=ha).status_code == 422
        finally:
            assert S.delete(f"{BASE_URL}/api/projects/{pid}", headers=ha).status_code == 200
        assert S.get(f"{BASE_URL}/api/projects/{pid}", headers=ha).status_code == 404


# ---- Native sources ----
class TestNative:
    def test_files(self):
        r = S.get(f"{BASE_URL}/api/native/files")
        assert r.status_code == 200
        files = r.json()
        assert any(f["path"].endswith(".cpp") for f in files)
        assert any(f["path"] == "CMakeLists.txt" for f in files)

    def test_zip(self):
        r = S.get(f"{BASE_URL}/api/native/zip")
        assert r.status_code == 200
        z = zipfile.ZipFile(io.BytesIO(r.content))
        assert any(n.startswith("cadrun-native/") and n.endswith(".cpp") for n in z.namelist())
