"""The desktop window: where files are written, and closing with unsaved work."""
import base64
import importlib.util
import os
import time
from pathlib import Path

import pytest

spec = importlib.util.spec_from_file_location("desktop_main", Path(__file__).resolve().parents[2] / "desktop" / "main.py")
desktop = importlib.util.module_from_spec(spec)
spec.loader.exec_module(desktop)
b64 = lambda s: base64.b64encode(s.encode()).decode()


@pytest.fixture
def api(tmp_path):
    (tmp_path / "data").mkdir()
    return desktop.Api([], tmp_path / "data")


def test_a_drawing_is_saved_again_where_it_was_opened(api, tmp_path):
    f = tmp_path / "Parça 1.cadrun"
    f.write_text("old")
    assert api.save_to(str(f), b64("new"))["path"] is None  # nobody opened it
    api._files = [str(f)]
    got = api.start_files()
    assert [g["name"] for g in got] == ["Parça 1.cadrun"] and api.start_files() == []
    token = got[0]["url"].split("/")[-1]
    assert api.take(token) == str(f) and api.take(token) is None
    assert api.save_to(str(f), b64("yeni içerik")) == {"path": str(f)}
    assert f.read_text(encoding="utf-8") == "yeni içerik"
    assert [p.name for p in tmp_path.iterdir() if p.suffix == ".tmp"] == []


def test_a_failed_save_keeps_the_old_file(api, tmp_path, monkeypatch):
    f = tmp_path / "a.cadrun"
    f.write_text("old")
    api._give(str(f))
    monkeypatch.setattr(desktop.os, "replace", lambda *a: (_ for _ in ()).throw(PermissionError("locked")))
    r = api.save_to(str(f), b64("new"))
    assert r["path"] is None and "locked" in r["error"]
    assert f.read_text() == "old" and len(list(tmp_path.glob("*.tmp"))) == 0


def test_other_kinds_of_files_are_never_overwritten(api, tmp_path):
    f = tmp_path / "a.step"
    f.write_text("ISO")
    api._give(str(f))
    assert api.save_to(str(f), b64("x"))["error"]
    assert f.read_text() == "ISO"


def test_recent_files(api, tmp_path):
    names = [tmp_path / f"{i}.cadrun" for i in range(20)]
    for f in names:
        f.write_text("{}")
        api._give(str(f))
    os.remove(names[19])
    assert [r["name"] for r in api.recent()][:2] == ["18.cadrun", "17.cadrun"] and len(api.recent()) == 14
    assert api.open_recent(str(names[18]))["path"] == str(names[18])
    assert api.open_recent(str(names[19])) is None and api.open_recent("/etc/passwd") is None
    assert api.save_to(str(names[0]), b64("{}"))["path"]  # off the list, but open in this session
    (tmp_path / "data" / "recent.json").write_text("broken")
    assert api.recent() == []


class Window:
    def __init__(self): self.asked = 0
    def evaluate_js(self, _): self.asked += 1


def test_closing_asks_while_work_is_unsaved(api):
    w = Window()
    assert api.closing(w) is True and w.asked == 0
    api.unsaved(True)
    assert api.closing(w, now=lambda: 0) is False
    time.sleep(0.1)
    assert w.asked == 1
    assert api.closing(w, now=lambda: 1) is False  # an impatient second click
    api.close_heard()
    assert api.closing(w, now=lambda: 60) is False  # the question may stand as long as it takes
    assert api.closing(w, now=lambda: 65) is True  # the page hangs: the window can still be closed
    api.unsaved(False)
    assert api.closing(w) is True


def test_a_logo_is_read_but_not_a_recent_file(api, tmp_path, monkeypatch):
    f = tmp_path / "logo.cadrun"  # even with a name of our own
    f.write_text("x")
    monkeypatch.setattr(api, "_ask", lambda exts, many: [str(f)])
    got = api.pick_files(["png"])
    assert got[0]["name"] == "logo.cadrun" and api.take(got[0]["url"].split("/")[-1]) == str(f)
    assert api.recent() == [] and api.save_to(str(f), b64("y"))["error"]


def test_an_empty_or_cut_off_file_is_not_saved(api, tmp_path, monkeypatch):
    monkeypatch.setitem(__import__("sys").modules, "webview", object())
    monkeypatch.setenv("CADRUN_TEST_SAVE_DIR", str(tmp_path))
    old = tmp_path / "TUTUCU ÇENE.step"
    old.write_text("old")
    for content, size in (("", 0), (b64("half"), 9)):
        got = api.save_file(old.name, content, size)
        assert got["path"] is None and got["error"]
    assert old.read_text() == "old"
    assert api.save_file(old.name, b64("whole"), 5) == {"path": str(old)} and old.read_text() == "whole"


def test_the_manual_opens_in_every_language_and_nothing_else_does(api, monkeypatch, tmp_path):
    web = tmp_path / "frontend" / "build" / "manual"
    web.mkdir(parents=True)
    for lang in ("tr", "en", "de", "es"):
        (web / f"cadrun-{lang}.pdf").write_bytes(b"%PDF-")
    (web / "cadrun-xx.pdf").write_bytes(b"%PDF-")
    monkeypatch.setattr(desktop, "BUNDLE", tmp_path)
    monkeypatch.setenv("CADRUN_TEST_SAVE_DIR", str(tmp_path))
    assert all(Path(api.open_manual(k)["path"]).is_file() for k in ("tr", "en", "de", "es"))
    assert api.open_manual("xx")["error"] and api.open_manual("../../x")["error"]
