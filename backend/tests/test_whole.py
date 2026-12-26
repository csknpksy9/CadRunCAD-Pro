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


def test_the_model_is_called_by_its_own_name_in_the_file():
    one = cad_engine.export([BOX], "step", title="GE070101060200_SWIVEL")[0].decode()
    assert "PRODUCT('GE070101060200_SWIVEL'" in one
    two = cad_engine.export([BOX, {**BOX, "id": "b2", "name": "Kapak", "params": {"l": 5, "w": 5, "h": 5, "x": 90}}], "step", title="Araba")[0].decode()
    assert "PRODUCT('Araba'" in two and "PRODUCT('Kapak'" in two
