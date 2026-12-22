# Build: pyinstaller desktop/opencad.spec   (after `yarn build` in frontend/)
from pathlib import Path
from PyInstaller.utils.hooks import collect_data_files, collect_submodules

ROOT = Path(SPECPATH).parent
reader = [(str(p), "bin") for p in (ROOT / "backend" / "bin").glob("cadmpeg*")]  # from backend/cadmpeg.sh; without it SolidWorks, CATIA and NX files do not open
a = Analysis(
    [str(ROOT / "desktop" / "main.py")],
    pathex=[str(ROOT / "backend")],
    binaries=reader,
    datas=[(str(ROOT / "frontend" / "build"), "frontend/build"), (str(ROOT / "backend" / "native"), "native"), (str(ROOT / "frontend" / "src" / "fonts"), "fonts"), (str(ROOT / "LICENSE"), "."), (str(ROOT / "backend" / "cadmpeg-LICENSE"), "."), *collect_data_files("pdfminer")],
    hiddenimports=["server", "cad_engine", "clerk_auth", *collect_submodules("uvicorn")],
    excludes=["tkinter", "matplotlib", "IPython", "pytest", "PyQt5", "PyQt6", "PySide6"],
)
exe = EXE(PYZ(a.pure), a.scripts, exclude_binaries=True, name="OpenCAD Pro", console=False, icon=str(ROOT / "desktop" / "opencad.ico"))
COLLECT(exe, a.binaries, a.datas, name="OpenCAD Pro")
