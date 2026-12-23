"""KadranCAD desktop program: the web interface and its local engine in one native window."""
import base64
import logging
import os
import socket
import sys
import threading
import time
from pathlib import Path

FROZEN = getattr(sys, "frozen", False)
BUNDLE = Path(sys._MEIPASS) if FROZEN else Path(__file__).resolve().parent.parent
# Drawings are autosaved in the page's localStorage, which belongs to one address:
# keep the port fixed so they are found again at the next start.
PORT = 48217


def data_dir() -> Path:
    if sys.platform == "win32":
        base = Path(os.environ.get("LOCALAPPDATA") or Path.home() / "AppData" / "Local")
    elif sys.platform == "darwin":
        base = Path.home() / "Library" / "Application Support"
    else:
        base = Path(os.environ.get("XDG_DATA_HOME") or Path.home() / ".local" / "share")
    d, before = base / "KadranCAD", base / "OpenCAD Pro"
    if before.exists() and not d.exists():  # the name until December 2026: its open drawing and settings come along
        try:
            before.rename(d)
        except OSError:  # an old window is still open
            return before
    d.mkdir(parents=True, exist_ok=True)
    return d


def listen() -> socket.socket:
    for port in (PORT, 0):  # 0 = any free port, when a second window is opened
        s = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
        try:
            s.bind(("127.0.0.1", port))
            return s
        except OSError:
            s.close()
    raise RuntimeError("No free local port")


class Api:
    """Called from the page as window.pywebview.api."""

    def __init__(self, files=()):
        self._files = list(files)

    def start_files(self):
        """The files the program was started with (double click, "open with"), given out once."""
        out, self._files = [{"name": os.path.basename(p), "data": base64.b64encode(Path(p).read_bytes()).decode()} for p in self._files if os.path.isfile(p)], []
        return out

    def save_file(self, name, content):
        import webview
        try:
            test_dir = os.environ.get("KADRANCAD_TEST_SAVE_DIR")  # automated tests cannot click a dialog
            if test_dir:
                path = os.path.join(test_dir, os.path.basename(name))
            else:
                ext = os.path.splitext(name)[1]
                types = (f"{ext[1:].upper()} (*{ext})", "Tüm dosyalar (*.*)") if ext else ()
                picked = webview.windows[0].create_file_dialog(webview.FileDialog.SAVE, save_filename=name, file_types=types)
                if not picked:
                    return {"path": None}
                path = picked if isinstance(picked, str) else picked[0]
            Path(path).write_bytes(base64.b64decode(content))
            return {"path": path}
        except Exception as e:
            logging.exception("save_file")
            return {"path": None, "error": str(e)}


def main():
    data = data_dir()
    if sys.stdout is None or sys.stderr is None:  # windowed programs have no console
        sys.stdout = sys.stderr = open(data / "kadrancad.log", "w", encoding="utf-8", buffering=1)

    sock = listen()
    url = f"http://127.0.0.1:{sock.getsockname()[1]}"
    os.environ["CORS_ORIGINS"] = url
    os.environ["KADRANCAD_WEB_DIR"] = str(BUNDLE / "frontend" / "build")
    if not FROZEN:
        sys.path.insert(0, str(BUNDLE / "backend"))

    import uvicorn
    import webview
    from server import app

    engine = uvicorn.Server(uvicorn.Config(app, log_level="info"))
    threading.Thread(target=engine.run, kwargs={"sockets": [sock]}, daemon=True).start()
    deadline = time.time() + 60
    while not engine.started:
        if time.time() > deadline:
            raise RuntimeError("The local engine did not start")
        time.sleep(0.05)

    debug_port = os.environ.get("KADRANCAD_DEBUG_PORT")
    if debug_port:
        webview.settings["REMOTE_DEBUGGING_PORT"] = int(debug_port)
    webview.create_window("KadranCAD", url, js_api=Api(sys.argv[1:]), width=1440, height=900, min_size=(1000, 640), maximized=not debug_port, background_color="#0B0D10")
    webview.start(private_mode=False, storage_path=str(data / "web"))
    # The window is gone. Leave at once: a slow shutdown would keep the port, and a quick restart would then
    # open on another address where the autosaved drawing is not found.
    logging.shutdown()
    if sys.platform == "win32":  # a normal exit first unloads .NET and the CAD engine, which can take many seconds
        import ctypes
        k = ctypes.windll.kernel32
        k.GetCurrentProcess.restype = ctypes.c_void_p
        k.TerminateProcess(ctypes.c_void_p(k.GetCurrentProcess()), 0)
    os._exit(0)


if __name__ == "__main__":
    main()
