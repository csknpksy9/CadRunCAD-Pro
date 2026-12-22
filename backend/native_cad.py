"""Files of SolidWorks, CATIA, NX and other closed programs, read through the cadmpeg program (Apache-2.0,
https://crates.io/crates/cadmpeg), which turns them into STEP.

A part becomes the parts of its STEP file. An assembly file says which part files stand where. SolidWorks puts parts that
were never saved as files of their own inside the assembly; all other part files have to come along with it."""
import io
import json
import os
import shutil
import subprocess
import struct
import tempfile
import zlib
from pathlib import Path

import cadquery as cq
from OCP.BRepCheck import BRepCheck_Analyzer
from OCP.ShapeFix import ShapeFix_Shape

import exchange

PARTS = ("sldprt", "catpart", "prt", "ipt", "par", "psm", "3dm", "x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab")
ASSEMBLIES = ("sldasm", "iam", "asm")
EXT = PARTS + ASSEMBLIES
MAY_HOLD_PARTS = ASSEMBLIES + ("prt",)  # NX calls its parts and its assemblies the same
RENAMED = {"xmt_txt": "x_t", "xmt_bin": "x_b"}
SECONDS = 300
EXE = "cadmpeg.exe" if os.name == "nt" else "cadmpeg"


def program():
    at = os.environ.get("CADMPEG") or shutil.which(EXE)
    beside = Path(__file__).parent / "bin" / EXE
    return at or (str(beside) if beside.exists() else None)


def ext_of(name):
    return name.rsplit(".", 1)[-1].lower()


def base(path):
    """The file name in a path of any system"""
    return path.replace("\\", "/").rsplit("/", 1)[-1]


def stem(name):
    return base(name).rsplit(".", 1)[0]


BLOCK = b"\x14\0\x06\0\x08\0"


def inside(data):
    """The parts and sub-assemblies that a SolidWorks assembly carries in itself: [(name, bytes)]"""
    out, i, room = {}, 0, exchange.UNPACKED
    while (i := data.find(BLOCK, i)) >= 0:
        i += len(BLOCK)
        if i + 20 > len(data):
            break
        _, crc, packed, size, n = struct.unpack_from("<5I", data, i)
        at = i + 20
        if n > 2000 or at + n + packed > len(data) or not 0 < size <= room:
            continue
        name = bytes((b << 4 | b >> 4) & 255 for b in data[at:at + n]).decode("utf-8", "replace")
        if ext_of(name) not in ("sldprt", "sldasm"):
            continue
        try:
            body = zlib.decompressobj(-15).decompress(data[at + n:at + n + packed], size)
        except zlib.error:
            continue  # an entry of the list of contents, which looks alike
        if zlib.crc32(body) == crc:
            out[base(name)] = body
            room -= size
            i = at + n + packed
    return list(out.items())


def _run(*args):
    exe = program()
    if not exe:
        raise ValueError("bu dosyaları okuyan ek program (cadmpeg) kurulu değil")
    try:
        r = subprocess.run([exe, *args], capture_output=True, text=True, encoding="utf-8", errors="replace", timeout=SECONDS,
                           stdin=subprocess.DEVNULL, creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))
    except subprocess.TimeoutExpired:
        raise ValueError(f"dosya {SECONDS // 60} dakikada okunamadı")
    return r


def _store(folder, name, data):
    ext = ext_of(name)
    path = os.path.join(folder, f"in{len(os.listdir(folder))}.{RENAMED.get(ext, ext)}")
    with open(path, "wb") as fh:
        fh.write(data)
    return path


def _step(path, name):
    """→ (STEP bytes, whether something of the shape was left out)"""
    out, report = path + ".stp", path + ".json"
    r = _run("convert", path, "-o", out, "--reject-empty", "--report", report)
    if r.returncode or not os.path.exists(out):
        raise ValueError(f"{name}: içindeki geometri okunamadı. Kendi programında STEP olarak kaydedip onu açın")
    with open(report, encoding="utf-8") as fh:
        rep = json.load(fh)
    lost = [l for k in ("decode_report", "export") for l in (rep.get(k) or {}).get("losses", []) if l.get("severity") in ("error", "blocking")
            # it says of every part of newer SolidWorks versions that a graphics body was left out, also where there is none
            and l["code"].get("kind", "").startswith(("geometry", "topology")) and "mesh-body" not in str(l["code"])]
    with open(out, "rb") as fh:
        return fh.read(), bool(lost)


class Reader:
    def __init__(self, folder, files):
        self.folder = folder
        self.files = {base(n).lower(): (base(n), d) for n, d in files}
        self.given = set(self.files)
        for _, data in list(self.files.values()):
            if data[8:].find(BLOCK, 0, 64) >= 0:
                for n, d in inside(data):
                    self.files.setdefault(n.lower(), (n, d))
        self.asm = exchange.Assembly("")
        self.trees, self.parts, self.used = {}, {}, set()
        self.missing, self.unread, self.partial, self.open, self.configs = set(), set(), set(), set(), {}

    # ---------- part files ----------
    def part(self, key):
        """The part of our own for a part file; None if it cannot be read"""
        if key in self.parts:
            return self.parts[key]
        name, data = self.files[key]
        self.used.add(key)
        self.parts[key] = None
        self.asm.fmt = ext_of(name).upper()
        step, lost = _step(_store(self.folder, name, data), name)
        got = exchange.import_assembly(step, "stp")
        if lost:
            self.partial.add(name)
        shapes = []
        for b in exchange.flattened(got):
            s, whole = checked(b["brep"])
            if not whole:
                self.open.add(name)
            shapes.append((b["name"], s))
        colors = {p.get("color") for p in got["parts"].values()} - {None}
        feats = []
        for n, s in shapes:
            self.asm.n += 1
            feats.append({"id": f"i{self.asm.n}", "type": "imported", "name": stem(name) if len(shapes) == 1 or not n or n.startswith("cadmpeg") else n,
                          "params": {"brep": exchange.brep_text(s), "format": self.asm.fmt}, "suppressed": False})
        self.parts[key] = self.asm.part(stem(name), feats, colors.pop() if len(colors) == 1 else None)
        return self.parts[key]

    # ---------- assembly files ----------
    def tree(self, key):
        """What an assembly file says: { root, defs, occs }; None where it places nothing"""
        if key not in self.trees:
            name, data = self.files[key]
            path = _store(self.folder, name, data)
            out = path + ".cadir.json"
            self.trees[key] = None
            r = _run("dump", path, "-o", out)
            if r.returncode == 0 and os.path.exists(out):
                with open(out, encoding="utf-8") as fh:
                    model = json.load(fh).get("model") or {}
                os.remove(out)
                defs, occs = ({x["id"]: x for x in model.get(k) or []} for k in ("product_definitions", "occurrences"))
                root = next((d for d in defs.values() if d["storage"]["kind"] == "file" and d.get("occurrences")), None)
                if occs and root:
                    self.trees[key] = {"root": root, "defs": defs, "occs": occs}
        return self.trees[key]

    def file_of(self, definition, occ):
        """The file name a definition stands for, and its key among the files that came along"""
        doc = definition["storage"]
        path = doc.get("path") or doc.get("document", {}).get("path")
        names = [base(path)] if path else [n for n in (definition.get("source_name"), definition.get("label"), occ.get("name")) if n]
        for n in names:
            for k in (n.lower(), f"{n.lower()}.prt"):
                if k in self.files:
                    return self.files[k][0], k
        return names[0] if names else "?", None

    def named(self, key):
        """The other files this assembly names"""
        t = self.tree(key)
        return {k for o in t["occs"].values() if (k := self.file_of(t["defs"][o["prototype"]], o)[1])} - {key} if t else set()

    def components(self, key, busy=()):
        t = self.tree(key)
        self.used.add(key)
        return self._inside(t, t["root"], (*busy, key), {})

    def _inside(self, t, definition, busy, seen):
        out = []
        for oid in definition.get("occurrences") or []:
            occ = t["occs"][oid]
            if occ.get("suppressed"):
                continue
            d, name = t["defs"][occ["prototype"]], occ.get("name")
            if d["id"] not in seen:
                seen[d["id"]] = None
                seen[d["id"]] = self._entry(t, d, occ, busy, seen)
            if seen[d["id"]]:
                c = self.asm.component(seen[d["id"]], matrix(occ.get("transform")), name)
                if occ.get("visible") is False:
                    c["suppressed"] = True
                out.append(c)
        return out

    def _entry(self, t, d, occ, busy, seen):
        file, key = self.file_of(d, occ)
        if d.get("occurrences"):  # a sub-assembly whose contents stand in this same file
            if key:
                self.used.add(key)
            kids = self._inside(t, d, busy, seen)
            return self.asm.part(stem(file), kids) if kids else None
        if not key:
            self.missing.add(file)
            return None
        if key in busy:
            return None
        if ext_of(key) in MAY_HOLD_PARTS and self.tree(key):
            kids = self.components(key, busy)
            return self.asm.part(stem(file), kids) if kids else None
        config = d["storage"].get("object")
        if config:
            self.configs.setdefault(file, set()).add(config)
        try:
            return self.part(key)
        except ValueError:
            self.unread.add(file)
            return None

    def notes(self):
        def some(names):
            names = sorted(names)
            return ", ".join(names[:5]) + (f" ve {len(names) - 5} dosya daha" if len(names) > 5 else "")
        out = []
        if self.missing:
            out.append(f"{len(self.missing)} parçanın dosyası verilmedi: {some(self.missing)}. Montajla parça dosyalarını birlikte seçin ya da hepsini bir ZIP'e koyun")
        if self.unread:
            out.append(f"{len(self.unread)} parça okunamadı: {some(self.unread)}")
        if self.partial:
            out.append(f"Bazı yüzeyler eksik olabilir: {some(self.partial)}")
        if self.open:
            out.append(f"Kapalı bir katı olarak okunamadı: {some(self.open)}")
        several = [f for f, c in self.configs.items() if len(c) > 1]
        if several:
            out.append(f"Birden çok konfigürasyonla kullanılan parçalar tek biçimle geldi: {some(several)}")
        return out


def matrix(t):
    """cadmpeg's placement as our 3x4 matrix, row by row, in mm"""
    if t is None:
        return exchange.IDENTITY
    return [float(v) for row in t for v in row]


def checked(brep):
    """→ (shape, whether it is a sound closed solid); small faults are mended"""
    s = cq.Shape.importBrep(io.BytesIO(brep.encode())).wrapped
    if not BRepCheck_Analyzer(s).IsValid():
        fix = ShapeFix_Shape(s)
        fix.Perform()
        if exchange.has_faces(fix.Shape()):
            s = fix.Shape()
    c = cq.Shape.cast(s)
    solids = c.Solids()
    return s, bool(solids) and len(c.Faces()) == sum(len(x.Faces()) for x in solids) and BRepCheck_Analyzer(s).IsValid() and all(x.Volume() > 0 for x in solids)


def read(files):
    """files: [(name, bytes)], the one to open first → { parts, components, notes, used }.
    Of several files the assembly that no other one contains is opened; `used` names the files that went into it."""
    first = base(files[0][0]).lower()
    with tempfile.TemporaryDirectory() as folder:
        r = Reader(folder, files)
        tops = [k for k in r.files if k in r.given and ext_of(k) in MAY_HOLD_PARTS and r.tree(k)]
        inner = {n for k in tops for n in r.named(k)}
        top = next((k for k in tops if k not in inner), None)
        if top is None:
            if ext_of(first) in ASSEMBLIES:
                try:  # some assemblies carry their shapes themselves
                    top = first
                    comps = [r.asm.component(r.part(first), exchange.IDENTITY)]
                except ValueError:
                    raise ValueError("montajın yapısı okunamadı. Kendi programında STEP olarak kaydedip onu açın")
            else:
                comps = [r.asm.component(r.part(first), exchange.IDENTITY)]
        else:
            comps = r.components(top)
        notes = r.notes()
        if not comps:
            raise ValueError(". ".join(notes) or "montajda açılacak parça yok")
        comps = exchange.made_rigid(r.asm.parts, comps)
        return {"parts": r.asm.parts, "components": comps, "notes": notes, "name": stem(r.files[top or first][0]), "used": [r.files[k][0] for k in r.used & r.given]}
