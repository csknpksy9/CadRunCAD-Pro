"""OpenCAD Pro desktop program: the web interface and its local engine in one native window."""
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
    d = base / "OpenCAD Pro"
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

    def save_file(self, name, content):
        import webview
        try:
            test_dir = os.environ.get("OPENCAD_TEST_SAVE_DIR")  # automated tests cannot click a dialog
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
        sys.stdout = sys.stderr = open(data / "opencad.log", "w", encoding="utf-8", buffering=1)

    sock = listen()
    url = f"http://127.0.0.1:{sock.getsockname()[1]}"
    os.environ["CORS_ORIGINS"] = url
    os.environ["OPENCAD_WEB_DIR"] = str(BUNDLE / "frontend" / "build")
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

    debug_port = os.environ.get("OPENCAD_DEBUG_PORT")
    if debug_port:
        webview.settings["REMOTE_DEBUGGING_PORT"] = int(debug_port)
    window = webview.create_window("OpenCAD Pro", url, js_api=Api(), width=1440, height=900, min_size=(1000, 640), maximized=not debug_port, background_color="#0B0D10")
    for name in ("closing", "closed"):  # closing has been slow on Windows; the times show where it waits
        event = getattr(window.events, name)
        event += lambda name=name: print(f"window {name} {time.strftime('%X')}", flush=True)
    webview.start(private_mode=False, storage_path=str(data / "web"))
    print(f"window loop ended {time.strftime('%X')}", flush=True)
    # The window is gone. Leave at once: a slow shutdown would keep the port, and a quick restart would then
    # open on another address where the autosaved drawing is not found.
    logging.shutdown()
    os._exit(0)


if __name__ == "__main__":
    main()
