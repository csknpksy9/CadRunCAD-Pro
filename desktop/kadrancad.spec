# Build: pyinstaller desktop/kadrancad.spec   (after `yarn build` in frontend/)
import sys
from importlib.metadata import files
from pathlib import Path
from PyInstaller.utils.hooks import collect_data_files, collect_submodules, copy_metadata

ROOT = Path(SPECPATH).parent
reader = [(str(p), "bin") for p in (ROOT / "backend" / "bin").glob("cadmpeg*")]  # from backend/cadmpeg.sh; without it SolidWorks, CATIA and NX files do not open
# the mesher: gmsh.py looks for its library beside itself; the wheel keeps it outside the package, where PyInstaller does not look
LIB = {"win32": "gmsh-4.15.dll", "darwin": "libgmsh.4.15.dylib"}.get(sys.platform, "libgmsh.so.4.15")
mesher = [(str(Path(f.locate()).resolve()), ".") for f in files("gmsh") if f.name == LIB]
assert mesher, "the gmsh library was not found"
a = Analysis(
    [str(ROOT / "desktop" / "main.py")],
    pathex=[str(ROOT / "backend")],
    binaries=reader + mesher,
    datas=[(str(ROOT / "frontend" / "build"), "frontend/build"), (str(ROOT / "backend" / "native"), "native"), (str(ROOT / "frontend" / "src" / "fonts"), "fonts"), (str(ROOT / "LICENSE"), "."), (str(ROOT / "backend" / "cadmpeg-LICENSE"), "."), *collect_data_files("pdfminer"), *copy_metadata("pyamg")],
    hiddenimports=["server", "cad_engine", "clerk_auth", *collect_submodules("uvicorn"), *collect_submodules("pyamg", filter=lambda n: ".tests" not in n)],
    excludes=["tkinter", "matplotlib", "IPython", "pytest", "PyQt5", "PyQt6", "PySide6"],
)
exe = EXE(PYZ(a.pure), a.scripts, exclude_binaries=True, name="KadranCAD", console=False, icon=str(ROOT / "desktop" / "kadrancad.ico"))
COLLECT(exe, a.binaries, a.datas, name="KadranCAD")
