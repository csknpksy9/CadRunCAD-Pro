"""CADRUN desktop program: the web interface and its local engine in one native window."""
import base64
import json
import logging
import os
import re
import secrets
import socket
import sys
import threading
import time
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
BUNDLE = Path(sys._MEIPASS) if FROZEN else Path(__file__).resolve().parent.parent
# Settings and unsaved work are kept in the storage of the page, which belongs to one address:
# keep the port fixed so they are found again at the next start. More windows take the ports after it.
PORT = 48217


def data_dir() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    d, before = base / "CADRUN", next((o for o in (base / "KadranCAD", base / "OpenCAD Pro") if o.exists()), None)
    if before and not d.exists():  # the names until December 2026: their open drawing and settings come along
        try:
            before.rename(d)
        except OSError:  # an old window is still open
            return before
    d.mkdir(parents=True, exist_ok=True)
    return d


def listen() -> socket.socket:
    for port in (*range(PORT, PORT + 10), 0):
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.bind(("127.0.0.1", port))
            return s
        except OSError:
            s.close()
    raise RuntimeError("No free local port")


OWN = (".cadrun", ".kadran", ".ocad")  # drawings of the program itself, saved again to the place they came from
SAY_WAIT = 4  # seconds the page has to answer that it is asking about unsaved work


def write_whole(path, data: bytes):
    """Writes beside the old file and then takes its place, so that a failed save never leaves half a drawing."""
    path = Path(path)
    tmp = path.with_name(f"{path.name}.{os.getpid()}.tmp")
    try:
        with open(tmp, "wb") as f:
            f.write(data)
            f.flush()
            os.fsync(f.fileno())
        os.replace(tmp, path)
        if os.path.getsize(path) != len(data):
            raise OSError("Dosya diske eksik yazıldı")
    except OSError:
        tmp.unlink(missing_ok=True)
        raise


class Api:
    """Called from the page as window.pywebview.api."""

    def __init__(self, files=(), data=None):
        self._files = list(files)
        self._list = Path(data) / "recent.json" if data else None
        self._given = {}  # token → path of a file the page may read once
        self._places = set()  # where drawings of this session came from or went to
        self._unsaved = False
        self._leaving = False
        self._asked = None  # when the page was last asked to close
        self._heard = True

    # ---------- files ----------
    def _recent(self):
        try:
            got = json.loads(self._list.read_text(encoding="utf-8"))
            return [p for p in got if isinstance(p, str)]
        except (OSError, ValueError, AttributeError):
            return []

    def _remember(self, path):
        path = os.path.abspath(path)
        if self._list:
            try:
                write_whole(self._list, json.dumps([path, *(p for p in self._recent() if p != path)][:15]).encode())
            except OSError:
                logging.exception("recent files")

    def _hand(self, path):
        token = secrets.token_urlsafe(24)
        self._given[token] = path
        return {"name": os.path.basename(path), "path": path, "url": f"/desktop/file/{token}"}

    def _give(self, path, alone=True):
        self._places.add(path)
        if alone:  # the parts of an assembly would push everything else off the list
            self._remember(path)
        return self._hand(path)

    def take(self, token):
        """The path behind a token, for the local engine. Works once."""
        return self._given.pop(token, None)

    def start_files(self):
        """The files the program was started with (double click, "open with"), given out once."""
        out, self._files = [self._give(os.path.abspath(p)) for p in self._files if os.path.isfile(p)], []
        return out

    def _ask(self, exts, many=True):
        import webview
        test = os.environ.get("CADRUN_TEST_OPEN")  # a file given without the dialog
        if test:
            return [test]
        kinds = ";".join(f"*.{e}" for e in exts if re.fullmatch(r"\w+", e))
        return webview.windows[0].create_file_dialog(webview.FileDialog.OPEN, allow_multiple=many, file_types=(f"Açılabilen dosyalar ({kinds})", "Tüm dosyalar (*.*)")) or []

    def open_files(self, exts):
        picked = self._ask(exts)
        return [self._give(p, len(picked) == 1) for p in picked]

    def pick_files(self, exts, many=False):
        """Files that are only read into the drawing, such as a logo: not a place to save to, and not in the recent files."""
        return [self._hand(p) for p in self._ask(exts, many)]

    def recent(self):
        out = []
        for p in self._recent():
            try:
                out.append({"name": os.path.basename(p), "path": p, "folder": os.path.dirname(p), "when": os.path.getmtime(p) * 1000})
            except OSError:  # moved, deleted, or on a drive that is not there now
                continue
        return out

    def open_recent(self, path):
        return self._give(path) if path in self._recent() and os.path.isfile(path) else None

    def save_file(self, name, content, size=None):
        import webview
        try:
            data = base64.b64decode(content)
            if not data or size not in (None, len(data)):  # before the question where to save
                raise ValueError("Dosyanın içi boş ya da eksik geldi")
            test_dir = os.environ.get("CADRUN_TEST_SAVE_DIR")  # automated tests cannot click a dialog
            if test_dir:
                path = os.path.join(test_dir, os.path.basename(name))
            else:
                ext = os.path.splitext(name)[1]
                types = (f"{ext[1:].upper()} (*{ext})", "Tüm dosyalar (*.*)") if ext else ()
                picked = webview.windows[0].create_file_dialog(webview.FileDialog.SAVE, save_filename=name, file_types=types)
                if not picked:
                    return {"path": None}
                path = picked if isinstance(picked, str) else picked[0]
            write_whole(path, data)
            if path.lower().endswith(OWN):
                self._places.add(path)
                self._remember(path)
            return {"path": path}
        except Exception as e:
            logging.exception("save_file")
            return {"path": None, "error": str(e)}

    def save_to(self, path, content):
        """Saves a drawing again where it was opened from or saved before."""
        try:
            if path not in self._places | set(self._recent()) or not path.lower().endswith(OWN):
                return {"path": None, "error": "Dosyanın yeri bilinmiyor"}
            write_whole(path, base64.b64decode(content))
            self._remember(path)
            return {"path": path}
        except Exception as e:
            logging.exception("save_to")
            return {"path": None, "error": str(e)}

    def open_manual(self, lang):
        """Shows the user manual in the PDF reader of the computer."""
        try:
            path = BUNDLE / "frontend" / "build" / "manual" / f"cadrun-{lang}.pdf"
            if lang not in ("tr", "en", "de", "es") or not path.is_file():
                raise FileNotFoundError("Kılavuz dosyası bulunamadı")
            if os.environ.get("CADRUN_TEST_SAVE_DIR"):  # automated tests have no reader to look at
                return {"path": str(path)}
            if sys.platform == "win32":
                os.startfile(path)
            else:
                import webbrowser
                webbrowser.open(path.as_uri())
            return {"path": str(path)}
        except Exception as e:
            logging.exception("open_manual")
            return {"error": str(e)}

    # ---------- closing the window ----------
    def unsaved(self, on):
        self._unsaved = bool(on)

    def closing(self, window=None, now=time.monotonic):
        """The window is about to close. False keeps it open while the page asks what to do with unsaved work."""
        if self._leaving or not self._unsaved:
            return True
        if not self._heard and now() - self._asked > SAY_WAIT:
            return True  # the page does not answer; the work it kept is offered at the next start
        if self._heard:
            self._asked, self._heard = now(), False
        if window:
            # not from here: this thread draws the window, and waiting for the page would stop both
            threading.Thread(target=window.evaluate_js, args=("window.cadrunClose && window.cadrunClose()",), daemon=True).start()
        return False

    def close_heard(self):
        self._heard = True

    def quit(self):
        import webview
        self._leaving = True
        threading.Timer(0.1, webview.windows[0].destroy).start()  # after this call has been answered


class OwnPageOnly:
    """The local engine answers only the program's own window: not a web site open in a browser on the same computer."""

    def __init__(self, app, url):
        self.app, self.origin, self.host = app, url.encode(), url.split("//")[1].encode()

    async def __call__(self, scope, receive, send):
        if scope["type"] == "http":
            h = dict(scope["headers"])
            if h.get(b"host") != self.host or h.get(b"origin", self.origin) != self.origin:
                await send({"type": "http.response.start", "status": 403, "headers": []})
                return await send({"type": "http.response.body", "body": b""})
        await self.app(scope, receive, send)


def main():
    data = data_dir()
    if sys.stdout is None or sys.stderr is None:  # windowed programs have no console
        sys.stdout = sys.stderr = open(data / "cadrun.log", "w", encoding="utf-8", buffering=1)

    sock = listen()
    url = f"http://127.0.0.1:{sock.getsockname()[1]}"
    os.environ["CORS_ORIGINS"] = url
    os.environ["CADRUN_DESKTOP"] = "1"
    os.environ["CADRUN_WEB_DIR"] = str(BUNDLE / "frontend" / "build")
    if not FROZEN:
        sys.path.insert(0, str(BUNDLE / "backend"))

    import uvicorn
    import webview
    from fastapi import HTTPException
    from fastapi.responses import FileResponse
    from server import app

    api = Api(sys.argv[1:], data)

    def give_file(token: str):
        path = api.take(token)
        if not path or not os.path.isfile(path):
            raise HTTPException(404, "Not found")
        return FileResponse(path)

    app.add_api_route("/desktop/file/{token}", give_file, include_in_schema=False)
    app.router.routes.insert(0, app.router.routes.pop())  # before the route that answers everything with the page

    engine = uvicorn.Server(uvicorn.Config(OwnPageOnly(app, url), log_level="info"))
    threading.Thread(target=engine.run, kwargs={"sockets": [sock]}, daemon=True).start()
    deadline = time.time() + 60
    while not engine.started:
        if time.time() > deadline:
            raise RuntimeError("The local engine did not start")
        time.sleep(0.05)

    debug_port = os.environ.get("CADRUN_DEBUG_PORT")
    if debug_port:
        webview.settings["REMOTE_DEBUGGING_PORT"] = int(debug_port)
    window = webview.create_window("CADRUN", url, js_api=api, width=1440, height=900, min_size=(1000, 640), maximized=not debug_port, background_color="#0B0D10")
    window.events.closing += api.closing
    webview.start(private_mode=False, storage_path=str(data / "web"))
    # The window is gone. Leave at once: a slow shutdown would keep the port, and a quick restart would then
    # open on another address where unsaved work is not found.
    logging.shutdown()
    if sys.platform == "win32":  # a normal exit first unloads .NET and the CAD engine, which can take many seconds
        import ctypes
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = ctypes.c_void_p
        k.TerminateProcess(ctypes.c_void_p(k.GetCurrentProcess()), 0)
    os._exit(0)


if __name__ == "__main__":
    main()
