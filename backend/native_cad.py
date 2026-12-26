"""Files of SolidWorks, CATIA, NX and other closed programs, read through the cadmpeg program (Apache-2.0,
https://crates.io/crates/cadmpeg), which turns them into STEP.

A part becomes the parts of its STEP file. An assembly file says which part files stand where. SolidWorks puts parts that
were never saved as files of their own inside the assembly; all other part files have to come along with it."""
import io
import json
import logging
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

import catproduct
import embedded
import exchange
import kernel
import native_mend

PARTS = ("sldprt", "catpart", "prt", "ipt", "par", "psm", "3dm", "x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab")
ASSEMBLIES = ("sldasm", "iam", "asm", "catproduct")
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
    """→ (STEP bytes, whether something of the shape was left out, what cadmpeg reports)"""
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
        return fh.read(), bool(lost or native_mend.omitted(rep)), rep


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
        self.trees, self.parts, self.used, self.said, self.guessed = {}, {}, set(), {}, {}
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
        path = _store(self.folder, name, data)
        step, lost, rep = _step(path, name)
        got = exchange.import_assembly(step, "stp")
        shapes, whole = [], True
        bodies = exchange.flattened(got)
        for b in bodies:
            s, sound = checked(b["brep"])
            whole = whole and sound
            shapes.append((b["name"], s))
        says = self.said.pop(key, None) or _dump(path)
        if ext_of(name) in ("prt", "catpart") and (not whole or native_mend.omitted(rep)):
            try:
                better = _mended((says or {}).get("geometry"), [cq.Shape.importBrep(io.BytesIO(b["brep"].encode())) for b in bodies], rep)
            except Exception:  # what the file says may not fit together; then the part stays as it was
                logging.getLogger(__name__).exception("mending %s", ext_of(name))
                better = None
            if better:
                shape, all_there, guessed = better
                if guessed:
                    self.guessed[name] = guessed
                shapes, whole, lost = [(None, x.wrapped) for x in native_mend.pieces(shape)], _whole(shape), lost and not all_there
        if lost:
            self.partial.add(name)
        if not whole:
            self.open.add(name)
        colors = {p.get("color") for p in got["parts"].values()} - {None}
        feats = []
        for n, s in shapes:
            self.asm.n += 1
            feats.append({"id": f"i{self.asm.n}", "type": "imported", "name": stem(name) if len(shapes) == 1 or not n or n.startswith("cadmpeg") else n,
                          "params": {"brep": exchange.brep_text(s), "format": self.asm.fmt}, "suppressed": False})
        self.parts[key] = pid = self.asm.part(stem(name), feats, colors.pop() if len(colors) == 1 else None)
        # sizes and tolerances that the file ties to faces come with the STEP; everything else that it says is read apart
        only = next(iter(got["parts"].values())) if len(got["parts"]) == 1 else {}
        pmi = _moved(only.get("pmi"), only["features"][0]["id"], feats[0]["id"], shapes[0][1]) if len(shapes) == 1 and only.get("pmi") else []
        if pmi:
            self.asm.parts[pid]["pmi"] = pmi
        try:
            info = embedded.native(ext_of(name), data, says, embedded.known(pmi))
        except Exception:  # what stands beside the shape may be of any form; the shape counts
            logging.getLogger(__name__).exception("properties of %s", ext_of(name))
            info = {}
        if info:
            self.asm.parts[pid]["info"] = info
        return self.parts[key]

    # ---------- assembly files ----------
    def tree(self, key):
        """What an assembly file says: { root, defs, occs }; None where it places nothing"""
        if key not in self.trees:
            name, data = self.files[key]
            path = _store(self.folder, name, data)
            out = path + ".cadir.json"
            self.trees[key] = None
            if ext_of(name) == "catproduct":
                self.trees[key] = _catia(catproduct.read(data))
                return self.trees[key]
            r = _run("dump", path, "-o", out)
            if r.returncode == 0 and os.path.exists(out):
                with open(out, encoding="utf-8") as fh:
                    whole = json.load(fh)
                model = whole.get("model") or {}
                if ext_of(name) == "prt":  # an NX file may be a part or an assembly; reading a part's shape needs the rest of this
                    self.said[key] = whole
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
        names = [base(path)] if path else [n for n in (definition.get("source_name"), definition.get("label"), occ.get("name"), *definition.get("also", [])) if n]
        for n in names:
            for k in (n.lower(), *(f"{n.lower()}.{x}" for x in ("prt", "catpart", "catproduct"))):
                if k in self.files:
                    return self.files[k][0], k
        # Pack and Go gives the copies of library parts their configuration's name too: "M12x40_<configuration>.sldprt"
        for n in names:
            near = [k for k in self.files if ext_of(k) == ext_of(n) and k.startswith(stem(n).lower() + "_")]
            if len(near) > 1 and doc.get("object"):
                near = [k for k in near if doc["object"].lower() in k]
            if len(near) == 1:
                return self.files[near[0]][0], near[0]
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
            return ", ".join(names[:8]) + (f" ve {len(names) - 8} dosya daha" if len(names) > 8 else "")
        out = []
        if self.missing:
            out.append(f"{len(self.missing)} parçanın dosyası verilmedi: {some(self.missing)}. Montajla parça dosyalarını birlikte seçin ya da hepsini bir ZIP'e koyun")
        if self.unread:
            out.append(f"{len(self.unread)} parça okunamadı: {some(self.unread)}")
        if self.partial:
            out.append(f"Bazı yüzeyler eksik olabilir: {some(self.partial)}")
        for name, n in sorted(self.guessed.items()):
            out.append(f"{name}: dosyada okunamayan {n} yüzey, çevresindeki kenarlardan hesaplandı. Ölçü almadan önce kontrol edin")
        if self.open:
            out.append(f"Kapalı bir katı olarak okunamadı: {some(self.open)}")
        several = [f for f, c in self.configs.items() if len(c) > 1]
        if several:
            out.append(f"Birden çok konfigürasyonla kullanılan parçalar tek biçimle geldi: {some(several)}")
        return out


def _catia(placed):
    """What a CATProduct says in the form cadmpeg gives other assemblies"""
    if not placed:
        return None
    ids = {n: f"part{i}" for i, n in enumerate(dict.fromkeys(p for p, _, _ in placed))}
    # one of two names is the part's: CATIA writes the part number, and people often name the instance after the file
    defs = {k: {"id": k, "storage": {"kind": "external"}, "source_name": f"{n}.CATPart", "label": n,
                "also": [own for p, own, _ in placed if p == n]} for n, k in ids.items()}
    occs = {f"o{i}": {"id": f"o{i}", "prototype": ids[p], "name": own, "transform": [m[k:k + 4] for k in (0, 4, 8)]} for i, (p, own, m) in enumerate(placed)}
    return {"root": {"id": "root", "occurrences": list(occs)}, "defs": defs, "occs": occs}


def matrix(t):
    """cadmpeg's placement as our 3x4 matrix, row by row, in mm"""
    if t is None:
        return exchange.IDENTITY
    return [float(v) for row in t for v in row]


def _dump(path):
    """All that cadmpeg reads of a file, in its own format"""
    out = path + ".cadir.json"
    if _run("dump", path, "-o", out).returncode or not os.path.exists(out):
        return None
    with open(out, encoding="utf-8") as fh:
        whole = json.load(fh)
    os.remove(out)
    return whole


def _moved(pmi, old, new, shape):
    """Entries of a part under the name that its body has now, without those whose face is no longer there"""
    names = {n for q in kernel.Body(shape, fid=new).names for n in q}
    turn = lambda n: new + n[len(old):] if n.startswith(old + "/") else n
    out = []
    for e in pmi:
        refs = [{**r, "f": turn(r["f"])} if r.get("f") else {**r, "e": sorted(map(turn, r["e"]))} for r in e["refs"]]
        if all(n in names for r in refs for n in ([r["f"]] if r.get("f") else r["e"])):
            out.append({**e, "refs": refs})
    return out


def _mended(geometry, before, rep):
    """The part with the surfaces that did not get into the STEP file → (shape, whether all of it is there, how many
    surfaces were worked out from the ones around them), or None where that brings nothing"""
    if not geometry:
        return None
    shape, missing, guessed = native_mend.mend(cq.Compound.makeCompound(before), geometry, rep)
    left = sum(n for why, n in missing.items() if not why.startswith("written"))
    if left >= len(native_mend.omitted(rep)) and not _whole(shape):
        return None
    return shape, not left, guessed


def _whole(c):
    solids = c.Solids()
    return bool(solids) and len(c.Faces()) == sum(len(x.Faces()) for x in solids) and c.isValid() and all(x.Volume() > 0 for x in solids)


def checked(brep):
    """→ (shape, whether it is a sound closed solid); small faults are mended"""
    s = cq.Shape.importBrep(io.BytesIO(brep.encode())).wrapped
    if not BRepCheck_Analyzer(s).IsValid():
        fix = ShapeFix_Shape(s)
        fix.Perform()
        if exchange.has_faces(fix.Shape()):
            s = fix.Shape()
    c = cq.Shape.cast(s)
    return s, _whole(c)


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
