"""Files of SolidWorks, CATIA, NX and other closed programs, read through the cadmpeg program (Apache-2.0,
https://crates.io/crates/cadmpeg), which turns them into STEP.

A part becomes the parts of its STEP file. An assembly file says which part files stand where. SolidWorks puts parts that
were never saved as files of their own inside the assembly; all other part files have to come along with it."""
import io
import json
import logging
import os
import re
import shutil
import struct
import subprocess
import tempfile
import zlib
from pathlib import Path

import cadquery as cq
import numpy as np
from OCP.ShapeFix import ShapeFix_Shape

import catproduct
import embedded
import exchange
import kernel
import matdata
import native_display
import native_close
import native_mend
import swpmi

PARTS = ("sldprt", "catpart", "prt", "ipt", "par", "psm", "3dm", "x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab", "skp", "f3d", "shapr", "ad_prt", "ad_smp", "ics", "pvz")
ASSEMBLIES = ("sldasm", "iam", "asm", "catproduct")
EXT = PARTS + ASSEMBLIES
KERNEL = ("x_t", "x_b", "xmt_txt", "xmt_bin", "sat", "sab")
MODELS = KERNEL + ("skp", "f3d")  # files of one piece that may hold a whole assembly
MAY_HOLD_PARTS = ASSEMBLIES + ("prt",)  # NX calls its parts and its assemblies the same
RENAMED = {"xmt_txt": "x_t", "xmt_bin": "x_b"}
SECONDS = 300
EXE = "cadmpeg.exe" if os.name == "nt" else "cadmpeg"


def program():
    at = os.environ.get("CADMPEG") or shutil.which(EXE)
    beside = Path(__file__).parent / "bin" / EXE
    return at or (str(beside) if beside.exists() else None)


VERSION = re.compile(r"(\.(?:prt|asm))\.(\d+)$", re.I)


def plain(name):
    """The name without the number that Creo puts behind it at every save: part.prt.3"""
    return VERSION.sub(r"\1", name)


def newest(files):
    """Of the saves of one Creo file only the last one, under its plain name; a file without a number is the newest"""
    out = {}
    for n, d in files:
        m = VERSION.search(n)
        at = (base(plain(n)).lower(), d[:5] == b"#UGC:") if m else n
        if at not in out or m and int(m[2]) > out[at][0]:
            out[at] = (int(m[2]) if m else 0, plain(n), d)
    return [(n, d) for _, n, d in out.values()]


def ext_of(name):
    return plain(name).rsplit(".", 1)[-1].lower()


def base(path):
    """The file name in a path of any system"""
    return path.replace("\\", "/").rsplit("/", 1)[-1]


def stem(name):
    return plain(base(name)).rsplit(".", 1)[0]


def inside(data):
    """The parts and sub-assemblies that a SolidWorks assembly carries in itself: [(name, bytes)]"""
    return list({base(n): body for n, body in matdata.streams(data, lambda n: ext_of(n) in ("sldprt", "sldasm"), exchange.UNPACKED)}.items())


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


XB = b"""**ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz**************************
**PARASOLID !"#$%&'()*+,-./:;<=>?@[\\]^_`{|}~0123456789**************************
**PART1;
MC=unknown;
APPL=unknown;
FORMAT=binary;
GUISE=transmit;
**PART2;
SCH=%s;
USFLD_SIZE=0;
**PART3;
**END_OF_HEADER*****************************************************************
"""


def parasolid(data):
    """The shapes that a SolidWorks part keeps in the form of its geometry kernel, each as a Parasolid file: [[file, ...], ...], the
    most promising set first: the part as a whole (one for each configuration), then its bodies one by one"""
    sets, bodies = [], []
    for name, b in sorted(matdata.streams(data, lambda n: re.search(r"Config-\d+(-Partition|-FeatureBodies/LocalBodies)$", n), exchange.UNPACKED)):
        for m in re.finditer(rb"x[\x01\x5e\x9c\xda]", b) if b[:2] != b"PS" else [None]:
            try:
                x = b if m is None else zlib.decompressobj().decompress(b[m.start():], exchange.UNPACKED)
            except zlib.error:
                continue
            schema = re.search(rb"SCH_\w+", x[:200])
            if x[:2] != b"PS" or not schema or b"(deltas)" in x[:80]:
                continue
            if name.endswith("-Partition"):
                sets.append([XB.replace(b"%s", schema[0]) + x])
            else:
                bodies.append(XB.replace(b"%s", schema[0]) + x)
    return sets + ([bodies] if bodies else [])


def _kernel(folder, name, data):
    """The bodies of a SolidWorks part straight from its Parasolid data → ([{ name, brep }], whether something was left out), or None"""
    for files in parasolid(data):
        out, lost = [], False
        for x in files:
            try:
                step, some, _ = _step(_store(folder, "a.x_b", x), name)
                out += [{**b, "name": None} for b in exchange.flattened(exchange.import_assembly(step, "stp"))]
            except ValueError:
                lost = True
                continue
            lost = lost or some
        if out:
            return out, lost
    return None


def _stored(data):
    """The bodies of an older NX part beyond the first, which cadmpeg does not read, each as a Parasolid file. Such a part keeps
    every body as data of its own, without a store of all ("partition") that cadmpeg would read whole."""
    if data[:8] != matdata.OLE:
        return []
    out, end = [], 0
    for m in re.finditer(rb"x[\x01\x5e\x9c\xda]", data):
        if m.start() < end:
            continue
        o = zlib.decompressobj()
        try:
            if o.decompress(data[m.start():m.start() + 1000], 4)[:4] != b"PS\0\0":
                continue
            o = zlib.decompressobj()
            x = o.decompress(data[m.start():], exchange.UNPACKED)
        except zlib.error:
            continue
        if b"(partition)" in x[:80]:
            return []
        schema = re.search(rb"SCH_\w+", x[:200])
        if schema and b"(deltas)" not in x[:80]:
            out.append(XB.replace(b"%s", schema[0]) + x)
            end = len(data) - len(o.unused_data)
    return out[1:]


def _year(data):
    v = matdata.saved_with(data)
    return f" SolidWorks {v} ile kaydedilmiş." if v else ""


def _a_number(name):
    """Whether a name is only what a program counts by, no word of a person"""
    return name.isdigit() or bool(re.fullmatch(r"[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}", name))


def _drop_bodies(g, bodies):
    """Takes bodies out of a geometry, with all that only they are made of"""
    gone = set(bodies)
    for kind, owner in (("bodies", "id"), ("regions", "body"), ("shells", "region"), ("faces", "shell"), ("loops", "face"), ("coedges", "owner_loop")):
        out = {x["id"] for x in g.get(kind) or [] if x[owner] in gone}
        if kind == "coedges":
            edges = {c["edge"] for c in g[kind] if c["id"] in out} - {c["edge"] for c in g[kind] if c["id"] not in out}
        g[kind] = [x for x in g.get(kind) or [] if x["id"] not in out]
        gone |= out
    ends = [{v for e in g.get("edges") or [] if (e["id"] in edges) is out for v in (e.get("ends") or {}).values()} for out in (True, False)]
    g["edges"] = [e for e in g.get("edges") or [] if e["id"] not in edges]
    g["vertices"] = [v for v in g.get("vertices") or [] if v["id"] not in ends[0] - ends[1]]


def _undrawn(whole):
    """The surfaces of a SolidWorks part that it has no picture of: what a solid was built from and the person has hidden since"""
    drawn = {(t.get("of") or {}).get("body") for t in ((whole or {}).get("model") or {}).get("tessellations") or []}
    bodies = ((whole or {}).get("geometry") or {}).get("bodies") or []
    if not any(b["id"] in drawn and b["kind"] == "solid" for b in bodies):
        return []
    return [b["id"] for b in bodies if b["kind"] == "sheet" and b["id"] not in drawn]


def _without_hidden(path):
    """→ (file to read on with, how many hidden groups and bodies of a SketchUp or Fusion model it no longer has, all that cadmpeg reads of it)"""
    whole = _dump(path)
    model = (whole or {}).get("model") or {}
    hidden = {o["id"] for o in model.get("occurrences") or [] if o.get("visible") is False}
    defs, occs = ({x["id"]: x for x in model.get(k) or []} for k in ("product_definitions", "occurrences"))
    used, ways = set(), [d["id"] for d in defs.values() if d["storage"]["kind"] == "file"]
    while ways:  # from the model down to everything that is seen in it
        d = ways.pop()
        if d not in used:
            used.add(d)
            ways += [occs[o]["prototype"] for o in defs[d].get("occurrences") or [] if o not in hidden]
    defs = list(defs.values())
    left = [o for d in defs if d["id"] in used for i in d.get("occurrences") or [] if i not in hidden for o in [occs[i]]]
    # written to STEP as well, though they stand nowhere: what only hidden groups used, and unused entries of the component list
    idle = [d for d in defs if d["id"] not in used]
    bodies = {b["id"]: b for b in whole["geometry"].get("bodies") or []} if whole else {}
    unseen_bodies = {b for d in defs if d["id"] in used for b in d.get("bodies") or [] if bodies.get(b, {}).get("visible") is False}
    if not hidden and not idle and not unseen_bodies or not any(d.get("bodies") for d in defs if d["id"] in used) or not set(bodies) - unseen_bodies:
        return path, 0, whole
    unseen = sum(o in hidden for d in defs if d["id"] in used for o in d.get("occurrences") or [])
    stay = [{**d, "occurrences": [o for o in d.get("occurrences") or [] if o not in hidden], "bodies": [b for b in d.get("bodies") or [] if b not in unseen_bodies]}
            for d in defs if d["id"] in used]
    seen = {**whole, "geometry": dict(whole["geometry"]), "model": {**model, "occurrences": left, "product_definitions": stay, "attributes": [], "presentation_layers": []}}  # the last two name the hidden ones too
    _drop_bodies(seen["geometry"], {b for d in idle for b in d.get("bodies") or []} | unseen_bodies)
    out = path + ".seen.cadir.json"
    with open(out, "w", encoding="utf-8") as fh:
        fh.write(json.dumps(seen))  # much faster than dump
    return out, unseen + len(unseen_bodies), whole


def _converted(path, name):
    """→ (STEP file, what cadmpeg reports)"""
    out, report = path + ".stp", path + ".json"
    r = _run("convert", path, "-o", out, "--reject-empty", "--report", report)
    if r.returncode or not os.path.exists(out):
        raise ValueError(f"{name}: içindeki geometri okunamadı. Kendi programında STEP olarak kaydedip onu açın")
    with open(report, encoding="utf-8") as fh:
        return out, json.load(fh)


def _bare_edges(rep):
    """Whether cadmpeg left edges out because they have no curve in space"""
    return any("omitted because curve" in l.get("message", "") for l in (rep.get("export") or {}).get("losses", []))


def _step(path, name):
    """→ (STEP bytes, whether something of the shape was left out, what cadmpeg reports)"""
    out, rep = _converted(path, name)
    if ext_of(name) in (*KERNEL, "prt", "asm", "sldprt") and _bare_edges(rep):
        try:
            whole = _dump(path)
            if native_close.with_curves(whole):
                with open(path + ".curves.cadir.json", "w", encoding="utf-8") as fh:
                    fh.write(json.dumps(whole))  # much faster than dump
                again, said = _converted(path + ".curves.cadir.json", name)
                if len(native_mend.omitted(said)) < len(native_mend.omitted(rep)):
                    out, rep = again, said
        except Exception:  # then the faces around them stay away
            logging.getLogger(__name__).exception("with_curves_%s", ext_of(name))
    lost = [l for k in ("decode_report", "export") for l in (rep.get(k) or {}).get("losses", []) if l.get("severity") in ("error", "blocking")
            # it says of every part of newer SolidWorks versions that a graphics body was left out, also where there is none
            and l["code"].get("kind", "").startswith(("geometry", "topology")) and "mesh-body" not in str(l["code"])]
    with open(out, "rb") as fh:
        return fh.read(), bool(lost or native_mend.omitted(rep)), rep


class Reader:
    def __init__(self, folder, files):
        self.folder = folder
        self.files = {base(n).lower(): (base(n), d) for n, d in files}
        self.given, self.models = set(self.files), []
        for name, data in list(self.files.values()):
            if data[8:].find(matdata.BLOCK, 0, 64) >= 0 or data[:8] == matdata.OLE and ext_of(name) == "sldasm":
                for n, d in inside(data):
                    self.files.setdefault(n.lower(), (n, d))
        self.asm = exchange.Assembly("")
        self.trees, self.parts, self.used, self.said, self.guessed = {}, {}, set(), {}, {}
        self.missing, self.unread, self.partial, self.open, self.second, self.configs, self.hidden = set(), set(), set(), set(), set(), {}, {}
        self.renamed, self.unplaced, self.stored = {}, set(), {}
        self.holes = []  # [(feature list, [{file, config, name, m}])]: where the parts belong whose files are not there
        for k in [k for k in self.files if ext_of(k) == "fem"]:  # NX's model of finite elements: of use for its material alone
            self.models.append(self.files.pop(k)[1])
            self.given.discard(k)

    # ---------- part files ----------
    def part(self, key):
        """The part of our own for a part file; None if it cannot be read"""
        if key in self.parts:
            return self.parts[key]
        name, data = self.files[key]
        self.used.add(key)
        self.parts[key] = None
        self.asm.fmt = ext_of(name).upper()
        path = self.stored.pop(key, None) or _store(self.folder, name, data)
        says, drawn = self.said.pop(key, None), None
        try:
            source, hidden, says = _without_hidden(path) if ext_of(name) in ("skp", "f3d") else (path, 0, says)
            if hidden:
                self.hidden[name] = hidden
            step, lost, rep = _step(source, name)
            try:
                got = exchange.import_assembly(step, "stp")
            except ValueError:  # read, but without a single surface
                raise ValueError(f"{name}: içindeki geometri okunamadı. Kendi programında STEP olarak kaydedip onu açın")
            if ext_of(name) == "sldprt" and step.count(b"_SHELL(") > 1:
                says = _dump(path)
                gone = _undrawn(says)
                if gone:
                    self.hidden[name] = len(gone)
                    _drop_bodies(says["geometry"], gone)
                    with open(path + ".shown.cadir.json", "w", encoding="utf-8") as fh:
                        fh.write(json.dumps(says))  # much faster than dump
                    step, lost, rep = _step(path + ".shown.cadir.json", name)
                    got = exchange.import_assembly(step, "stp")
            if ext_of(name) in MODELS and _arranged(got):
                return self._arrangement(key, name, got, lost)
            bodies = exchange.flattened(got)
            for x in _stored(data) if ext_of(name) == "prt" else ():
                try:
                    step, some, _ = _step(_store(self.folder, "a.x_b", x), name)
                    new = [b for b in exchange.flattened(exchange.import_assembly(step, "stp")) if cq.Shape.importBrep(io.BytesIO(b["brep"].encode())).Solids()]
                except ValueError:
                    lost = True
                    continue
                bodies += new  # its sheets are the profiles that the solids were cut with
                lost = lost or bool(new and some)
        except ValueError as e:
            if ext_of(name) not in ("catpart", "sldprt"):
                raise
            found = _kernel(self.folder, name, data) if ext_of(name) == "sldprt" else None
            says = _dump(path)
            drawn = _displayed(data, says) if ext_of(name) == "catpart" else None
            if found:
                self.second.add(name)
            elif ext_of(name) == "sldprt":
                raise e if not str(e).startswith(name) else ValueError(f"{name}: içindeki geometri okunamadı.{_year(data)} Kendi programında STEP olarak kaydedip onu açın")
            elif drawn is None:
                if _only_drawn(says):
                    raise ValueError(f"{name}: içinde okunabilen bir katı ya da yüzey yok. Dosyada yalnızca taslak varsa: CATIA taslakları henüz okunamıyor")
                raise
            bodies, lost = found or ([], False)
            got, rep = {"parts": {}, "components": []}, {}
        shapes, whole = [], True
        for b in bodies:
            s, sound = checked(b["brep"])
            whole = whole and sound
            shapes.append((b["name"], s))
        says = says or _dump(path)
        if ext_of(name) == "catpart" and drawn is None and (not whole or lost):
            drawn = _displayed(data, says)
        if drawn is not None:
            shapes, whole, lost = [(None, x.wrapped) for x in native_mend.pieces(drawn)], True, False
        elif ext_of(name) in ("prt", "asm", "catpart", "sldprt") and (not whole or native_mend.omitted(rep)):
            try:
                better = _mended((says or {}).get("geometry"), [cq.Shape.importBrep(io.BytesIO(b["brep"].encode())) for b in bodies], rep, ext_of(name) == "sldprt")
            except Exception:  # what the file says may not fit together; then the part stays as it was
                logging.getLogger(__name__).exception("mending %s", ext_of(name))
                better = None
            if better:
                shape, all_there, guessed = better
                if guessed:
                    self.guessed[name] = guessed
                shapes, whole, lost = [(None, x.wrapped) for x in native_mend.pieces(shape)], native_close.closed(shape), lost and not all_there
        if ext_of(name) in ("prt", "asm") and not whole and shapes:
            try:
                more = native_close.filled(cq.Compound.makeCompound([cq.Shape.cast(x) for _, x in shapes]), *native_close.left_out(says))
            except Exception:
                logging.getLogger(__name__).exception("filled_%s", ext_of(name))
                more = None
            if more:
                shape, told = more
                if told:
                    self.guessed[name] = self.guessed.get(name, 0) + told
                shapes, whole = [(None, x.wrapped) for x in native_mend.pieces(shape)], native_close.closed(shape)
                lost = lost and not whole
        if not any(exchange.has_faces(x) for _, x in shapes):
            raise ValueError(f"{name}: içindeki geometri okunamadı. Kendi programında STEP olarak kaydedip onu açın")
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
        rest, own = [], []
        if ext_of(name) == "sldprt":
            try:
                own = swpmi.read(data, says)
                if own and len(shapes) == 1:
                    pmi, rest = swpmi.attached(own, says, kernel.Body(shapes[0][1], fid=feats[0]["id"]))
                else:
                    rest = [(e.get("k") or "dist", e["text"]) for e in own]
            except Exception:  # the form of these pieces is not published
                logging.getLogger(__name__).exception("sizes and tolerances of a sldprt")
                own = []
        if pmi:
            self.asm.parts[pid]["pmi"] = pmi
        try:
            # what SolidWorks itself says of its sizes stands above what cadmpeg makes of them
            info = embedded.native(ext_of(name), data, {**says, "model": {**(says.get("model") or {}), "pmi": []}} if own and says else says, embedded.known(pmi))
            if ext_of(name) == "prt" and not info.get("mat"):
                stuff = [m for d in self.models if stem(name).encode() in d and (m := matdata.nx(d))]
                if len(stuff) == 1:
                    info["mat"] = stuff[0]
            if rest:
                info["tols"] = [{"k": k, "t": t} for k, t in rest] + info.get("tols", [])
        except Exception:  # what stands beside the shape may be of any form; the shape counts
            logging.getLogger(__name__).exception("properties of %s", ext_of(name))
            info = {}
        if info:
            self.asm.parts[pid]["info"] = info
        return self.parts[key]

    def _arrangement(self, key, name, got, lost):
        """A file that holds a whole assembly: its parts stay parts, and stand where the file puts them"""
        ids, sound = {}, True
        for pid, p in got["parts"].items():
            for f in p["features"]:
                if f["type"] == "imported":
                    s, whole = checked(f["params"]["brep"])
                    f["params"] = {"brep": exchange.brep_text(s), "format": self.asm.fmt}
                    sound = sound and whole
            plain_name = f"{stem(name)}_{len(ids) + 1}" if not p["name"] or _a_number(p["name"]) else p["name"]
            for f in p["features"]:
                if f["type"] == "imported" and _a_number(f["name"]):
                    f["name"] = plain_name
            ids[pid] = self.asm.part(plain_name, p["features"], p.get("color"))
            self.asm.parts[ids[pid]].update({k: v for k, v in p.items() if k in ("pmi", "info")})
        def own(comps):
            for c in comps:
                self.asm.n += 1
                c["id"], c["params"]["part"] = f"c{self.asm.n}", ids.get(c["params"]["part"], c["params"]["part"])
                if _a_number(c["name"]):
                    c["name"] = self.asm.parts[c["params"]["part"]]["name"]
            return comps
        for pid in ids.values():
            for f in self.asm.parts[pid]["features"]:
                if f["type"] == "component":
                    own([f])
                else:
                    self.asm.n += 1
                    f["id"] = f"i{self.asm.n}"
        if lost:
            self.partial.add(name)
        if not sound:
            self.open.add(name)
        self.parts[key] = self.asm.part(stem(name), own(got["components"]))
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
                self.trees[key] = _catia(catproduct.read(data), catproduct.links(data))
                return self.trees[key]
            r = _run("dump", path, "-o", out)
            if r.returncode == 0 and os.path.exists(out):
                with open(out, encoding="utf-8") as fh:
                    whole = json.load(fh)
                model = whole.get("model") or {}
                if ext_of(name) == "prt" or any(d.get("bodies") for d in (model.get("product_definitions") or [])):  # an NX file may be a part or an assembly; reading the shape in it needs the rest of this
                    self.said[key], self.stored[key] = whole, path  # with what was read of it beside it
                else:
                    os.remove(out)
                defs, occs = ({x["id"]: x for x in model.get(k) or []} for k in ("product_definitions", "occurrences"))
                root = next((d for d in defs.values() if d["storage"]["kind"] == "file" and d.get("occurrences")), None)
                if occs and root:
                    self.trees[key] = {"root": root, "defs": defs, "occs": occs}
                elif ext_of(name) == "prt" and not (whole.get("geometry") or {}).get("faces") and (found := _nx_placed(data))[0]:
                    if not found[1]:
                        self.unplaced.add(name)
                    self.trees[key] = _catia(found[0])
                    for o in self.trees[key]["occs"].values():
                        o["name"] = stem(o["name"])
        return self.trees[key]

    def file_of(self, definition, occ):
        """The file name a definition stands for, and its key among the files that came along"""
        doc = definition["storage"]
        path = doc.get("path") or doc.get("document", {}).get("path")
        names = [base(path)] if path else [n for n in (definition.get("source_name"), definition.get("label"), occ.get("name"), *definition.get("also", [])) if n]
        for n in names:
            for k in (n.lower(), *(f"{n.lower()}.{x}" for x in ("prt", "asm", "catpart", "catproduct"))):
                if k in self.files:
                    return self.files[k][0], k
        plain = lambda k: re.sub(r"[ _+]+", "_", k.lower())  # on their way through the internet names lose their spaces
        for n in names:
            near = [k for k in self.files if plain(k) == plain(n)]
            if len(near) == 1:
                return self.files[near[0]][0], near[0]
        # Pack and Go gives the copies of library parts their configuration's name too: "M12x40_<configuration>.sldprt"
        for n in names:
            near = [k for k in self.files if ext_of(k) == ext_of(n) and k.startswith(stem(n).lower() + "_")]
            if len(near) > 1 and doc.get("object"):
                near = [k for k in near if doc["object"].lower() in k]
            if len(near) == 1:
                return self.files[near[0]][0], near[0]
        # a file that was given a longer name only after the assembly was saved: "mainbody" is now "DC mainbody"
        for n in names:
            near = [k for k in self.files if ext_of(k) == ext_of(n) and plain(k).endswith("_" + plain(n))]
            if len(near) == 1:
                self.renamed[n] = self.files[near[0]][0]
                return self.renamed[n], near[0]
        return names[0] if names else "?", None

    def named(self, key):
        """The other files this assembly names"""
        t = self.tree(key)
        return {k for o in t["occs"].values() if (k := self.file_of(t["defs"][o["prototype"]], o)[1])} - {key} if t else set()

    def components(self, key, busy=()):
        t = self.tree(key)
        self.used.add(key)
        out = self._inside(t, t["root"], (*busy, key), {})
        if t["root"].get("bodies"):  # shapes made in the assembly itself, such as the halves of a mould cut from its blank
            try:
                out.append(self.asm.component(self.part(key), exchange.IDENTITY))
            except ValueError:
                pass
        return out

    def _inside(self, t, definition, busy, seen):
        out, holes, lost = [], [], {}
        self.holes.append((out, holes))
        for oid in definition.get("occurrences") or []:
            occ = t["occs"][oid]
            if occ.get("suppressed"):
                continue
            d, name = t["defs"][occ["prototype"]], occ.get("name")
            if d["id"] not in seen:
                seen[d["id"]] = None
                before = len(self.holes)
                seen[d["id"]] = self._entry(t, d, occ, busy, seen)
                if not seen[d["id"]]:  # nothing of it is there; of an assembly, its parts are missing one by one
                    file, key = self.file_of(d, occ)
                    inner = self.holes[before][1] if len(self.holes) > before else []
                    lost[d["id"]] = inner or ([{"file": re.sub(r"\.[^\W\d]\w*$", "", plain(base(file))), "config": d["storage"].get("object"), "m": exchange.IDENTITY}] if not key and not d.get("occurrences") else [])
            if not seen[d["id"]]:
                m, hidden = matrix(occ.get("transform")), {"hidden": True} if occ.get("visible") is False else {}
                holes += [{**h, **hidden, "m": exchange.combined(m, h["m"])} for h in lost.get(d["id"], [])]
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
        if any(self.files[k][1][:5] == b"#UGC:" for k in self.used if k in self.files and (self.files[k][0] in self.partial or self.files[k][0] in self.open)):
            out.append("Creo dosyalarının okunması henüz eksik: gelen yüzeyler ölçüsünde ve yerindedir, eksikler olabilir. Tamamı için Creo'da STEP olarak kaydedip onu açın")
        if self.missing:
            out.append(f"{len(self.missing)} parçanın dosyası verilmedi: {some(self.missing)}. Montajla parça dosyalarını birlikte seçin ya da hepsini bir ZIP'e koyun")
        if self.renamed:
            out.append("Montajdaki adı değişmiş dosyalar kullanıldı: " + some(f"{n} = {f}" for n, f in self.renamed.items()))
        if self.unplaced:
            out.append(f"Eski NX montajında parçaların yerleri okunamadı, hepsi çizildikleri yerde geldi: {some(self.unplaced)}. Yerlerini kontrol edin")
        if self.unread:
            out.append(f"{len(self.unread)} parça okunamadı: {some(self.unread)}")
        if self.partial:
            out.append(f"Bazı yüzeyler eksik olabilir: {some(self.partial)}")
        for name, n in sorted(self.guessed.items()):
            out.append(f"{name}: dosyada okunamayan {n} yüzey, çevresindeki kenarlardan hesaplandı. Ölçü almadan önce kontrol edin")
        for name, n in sorted(self.hidden.items()):
            out.append(f"{name}: dosyada gizlenmiş {n} grup ya da gövde getirilmedi. Gerekirse kendi programında görünür yapıp yeniden kaydedin")
        if self.second:
            out.append(f"Dosyanın sürümü tam tanınmadı, katı içindeki Parasolid verisinden okundu: {some(self.second)}. Son yapılan değişiklik eksik olabilir, ölçü almadan önce kontrol edin")
        if self.open:
            out.append(f"Kapalı bir katı olarak okunamadı: {some(self.open)}")
        several = [f for f, c in self.configs.items() if len(c) > 1]
        if several:
            out.append(f"Birden çok konfigürasyonla kullanılan parçalar tek biçimle geldi: {some(several)}")
        return out


def _nx_placed(data):
    """→ ([(file, name, placement)], whether the places are read) of an assembly of an old NX, which cadmpeg gives no structure of. One
    record of each component has its 4x4 matrix in mm, the handle of its part, and the numbers of the components after and before it;
    the names of the parts follow in the order of their handles"""
    if data[:8] != matdata.OLE:
        return [], False
    name = lambda way: [m.group(2).decode("utf-8", "replace") for m in re.finditer(rb"(.)\x00\x00\x002%s([^\x00]{1,200}?\.prt) %s" % way, data, re.S | re.I) if m.group(1)[0] == len(m.group(2)) + 5]
    files, order, rows = sorted(set(name((b"CM", b"C")))), [], []
    for n in name((b"RM", b"O")):
        if n in files and n not in order:
            order.append(n)
    for m in re.finditer(rb"(?=\x44\x00(.{128})\x01\x00\x00\x00(.{4}).{8}\x03)", data, re.S):
        v = struct.unpack("<16d", m.group(1))
        if v[12:] != (0, 0, 0, 1) or not all(abs(x) < 1e7 for x in v):
            continue
        turn = np.reshape(v[:12], (3, 4))[:, :3]
        if np.abs(turn @ turn.T - np.eye(3)).max() < 1e-6:
            rows.append((struct.unpack("<I", m.group(2))[0], list(v[:12])))
    handles = sorted({h for h, _ in rows})
    if files and len(order) == len(files) == len(handles):
        return [(order[handles.index(h)], order[handles.index(h)], v) for h, v in rows], True
    return [(n, n, exchange.IDENTITY) for n in files], False


def _catia(placed, links=()):
    """What a CATProduct says in the form cadmpeg gives other assemblies"""
    if not placed:
        return None
    files = catproduct.files(placed, list(links)) or [None] * len(placed)
    keys = [(p, f) for (p, _, _), f in zip(placed, files)]
    ids = {k: f"part{i}" for i, k in enumerate(dict.fromkeys(keys))}
    # one of two names is the part's: CATIA writes the part number, and people often name the instance after the file
    defs = {i: {"id": i, "storage": {"kind": "external"}, "source_name": f or f"{n}.CATPart", "label": n if keys.count((n, f)) == sum(p == n for p, _ in keys) else None,
                "also": [own for (p, own, _), k in zip(placed, keys) if k == (n, f)]} for (n, f), i in ids.items()}
    occs = {f"o{i}": {"id": f"o{i}", "prototype": ids[k], "name": own, "transform": [m[j:j + 4] for j in (0, 4, 8)]} for i, ((_, own, m), k) in enumerate(zip(placed, keys))}
    return {"root": {"id": "root", "occurrences": list(occs)}, "defs": defs, "occs": occs}


def matrix(t):
    """cadmpeg's placement as our 3x4 matrix, row by row, in mm"""
    if t is None:
        return exchange.IDENTITY
    return [float(v) for row in t for v in row]


def _dump(path):
    """All that cadmpeg reads of a file, in its own format"""
    out = path + ".cadir.json"
    if not os.path.exists(out) and (_run("dump", path, "-o", out).returncode or not os.path.exists(out)):
        return None
    with open(out, encoding="utf-8") as fh:
        whole = json.load(fh)
    if ext_of(path) not in ("sldprt", "prt"):  # of these it is asked for more than once, and takes its time
        os.remove(out)
    return whole


def _only_drawn(whole):
    """Whether a file was read and has no surface in it"""
    return whole is not None and not (whole.get("geometry") or {}).get("surfaces")


def _displayed(data, whole):
    """A CATIA part put together from its surfaces and the triangles it is drawn with, where that gives a sound closed solid"""
    try:
        shape = native_display.rebuilt(data, (whole or {}).get("geometry"))
    except Exception:  # OpenCASCADE raises many kinds of its own; then the part stays as cadmpeg gives it
        logging.getLogger(__name__).exception("putting together a catpart")
        return None
    return shape if shape is not None and native_close.closed(shape) else None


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


def _mended(geometry, before, rep, fine=False):
    """The part with the surfaces that did not get into the STEP file → (shape, whether all of it is there, how many
    surfaces were worked out from the ones around them), or None where that brings nothing"""
    if not geometry:
        return None
    shape, missing, guessed = native_mend.mend(cq.Compound.makeCompound(before), geometry, rep, fine)
    left = sum(n for why, n in missing.items() if not why.startswith("written"))
    if left >= len(native_mend.omitted(rep)) and not native_close.closed(shape):
        return None
    return shape, not left, guessed


def _arranged(got):
    """Whether a file says more than that there are some bodies: parts inside parts, moved ones, or one used several times"""
    comps = got["components"]
    return any(f["type"] == "component" for p in got["parts"].values() for f in p["features"]) or len({c["params"]["part"] for c in comps}) < len(comps) \
        or len(comps) > 1 and any(max(abs(a - b) for a, b in zip(c["params"]["m"], exchange.IDENTITY)) > 1e-9 for c in comps)


def checked(brep):
    """→ (shape, whether it is a sound closed solid); small faults are mended"""
    s = native_close.outward(cq.Shape.importBrep(io.BytesIO(brep.encode())))
    if not s.isValid():
        s = native_close.settled(s)
    for thorough in (False, True):  # looking for edges that cross themselves takes minutes on long splines
        if native_close.closed(s) or s.isValid():
            break
        fix = ShapeFix_Shape(s.wrapped)
        if not thorough:
            fix.FixWireTool().FixSelfIntersectingEdgeMode = fix.FixWireTool().FixIntersectingEdgesMode = 0
        fix.Perform()
        if exchange.has_faces(fix.Shape()):
            s = native_close.settled(cq.Shape.cast(fix.Shape()))
    return s.wrapped, native_close.closed(s)


def read(files):
    """files: [(name, bytes)], the one to open first → { parts, components, notes, used }.
    Where the first is part of another assembly among them, that one is opened; `used` names the files that went into it."""
    first = plain(base(files[0][0])).lower()
    saves = {}
    for n, _ in files:
        saves.setdefault(plain(base(n)).lower(), []).append(base(n))
    files = newest(files)
    with tempfile.TemporaryDirectory() as folder:
        r = Reader(folder, files)
        tops = [k for k in r.files if k in r.given and ext_of(k) in MAY_HOLD_PARTS and r.tree(k)]
        inner = {n for k in tops for n in r.named(k)}
        top = first if first in tops and first not in inner else next((k for k in tops if k not in inner), None)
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
        inside_it = r.asm.parts[comps[0]["params"]["part"]]["features"] if top is None else []
        while top is None and inside_it and all(f["type"] == "component" for f in inside_it):  # an assembly in one file, without the wrapping around it
            del r.asm.parts[comps[0]["params"]["part"]]
            comps = inside_it
            inside_it = r.asm.parts[comps[0]["params"]["part"]]["features"] if len(comps) == 1 else []
        notes = r.notes()
        gaps = [] if r.unplaced else next((h for l, h in r.holes if l is comps), [])
        if not comps and not gaps:
            raise ValueError(". ".join(notes) or "montajda açılacak parça yok")
        for p in r.asm.parts.values():
            if not r.unplaced and (h := next((h for l, h in r.holes if h and l is p["features"]), None)):
                p["gaps"] = h
        comps = exchange.made_rigid(r.asm.parts, comps)
        return {**({"gaps": gaps} if gaps else {}), "parts": r.asm.parts, "components": comps, "notes": notes, "name": stem(r.files[top or first][0]), "used": [n for k in r.used & r.given for n in saves[k]]}
