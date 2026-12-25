# An exported file is never handed on empty or cut off
import os
import sys

import pytest

sys.path.insert(0, os.path.join(os.path.dirname(__file__), ".."))
import cad_engine  # noqa: E402

BOX = {"id": "b1", "type": "box", "name": "Çene", "params": {"l": 50, "w": 40, "h": 30}}


def test_a_cut_off_file_is_refused():
    for data in (b"", b"ISO-10303-21;\nHEADER;\nENDSEC;"):
        with pytest.raises(ValueError):
            cad_engine.whole(data, "step")
    with pytest.raises(ValueError):
        cad_engine.whole(b"", "stl")


def test_the_temporary_folder_may_have_turkish_letters(tmp_path, monkeypatch):
    d = tmp_path / "Çağrı Şığİ"
    d.mkdir()
    monkeypatch.setattr("tempfile.tempdir", str(d))
    for fmt in ("step", "stl", "brep", "iges"):
        data, errors = cad_engine.export([BOX], fmt)
        assert data and not errors
