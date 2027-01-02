"""The material of a part as its file gives it, in the units of the program:

{ name, about, rho g/cm³, E sy su sc MPa, nu, alpha 1e-6/K, k W/mK, cp J/kgK }, only what the file holds."""
import re
import struct
import zlib
from xml.etree import ElementTree

BLOCK = b"\x14\0\x06\0\x08\0"


OLE = b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1"


def compound(data):
    """The streams of a compound file, the container of SolidWorks up to 2014: [(name with its folders, size, a function that gives the bytes)]"""
    if data[:8] != OLE or len(data) < 512:
        return []
    ss, ms = 1 << min(struct.unpack_from("<H", data, 30)[0], 16), 1 << min(struct.unpack_from("<H", data, 32)[0], 12)
    dirs, _, least, mini, _, more, _ = struct.unpack_from("<7I", data, 48)
    END, sector = 0xFFFFFFFA, lambda i: data[(i + 1) * ss:(i + 2) * ss]
    words = lambda b: struct.unpack(f"<{len(b) // 4}I", b[:len(b) // 4 * 4])
    heads, seen = list(struct.unpack_from("<109I", data, 76)), set()
    while more < END and more not in seen and len(sector(more)) == ss:  # the table of tables goes on elsewhere in large files
        seen.add(more)
        w = words(sector(more))
        heads, more = heads + list(w[:-1]), w[-1]
    table = [x for k in heads if k < END for x in words(sector(k))]

    def chain(i, table, get):
        out, n = [], 0
        while i < len(table) and n <= len(table):
            out.append(get(i))
            i, n = table[i], n + 1
        return b"".join(out)
    D = chain(dirs, table, sector)
    E = [D[k:k + 128] for k in range(0, len(D) - 127, 128)]
    if not E:
        return []
    small, short = chain(struct.unpack_from("<I", E[0], 116)[0], table, sector), words(chain(mini, table, sector))
    out, todo, been = [], [(struct.unpack_from("<I", E[0], 76)[0], "")], set()
    while todo:
        i, folder = todo.pop()
        if i >= len(E) or i in been:
            continue
        been.add(i)
        e = E[i]
        left, right, child = struct.unpack_from("<3I", e, 68)
        name = folder + e[:max(0, min(64, struct.unpack_from("<H", e, 64)[0]) - 2)].decode("utf-16-le", "replace")
        todo += [(left, folder), (right, folder)]
        if e[66] == 2:
            at, size = struct.unpack_from("<2I", e, 116)
            get = (lambda at=at, size=size: chain(at, short, lambda k: small[k * ms:(k + 1) * ms])[:size]) if size < least else (lambda at=at, size=size: chain(at, table, sector)[:size])
            out.append((name, size, get))
        else:
            todo.append((child, name + "/"))
    return out


def _unpacked(b, room):
    """A packed stream of the old container: a mark of 16 bytes, then pieces with their size, their packed size and themselves"""
    out, i = [], 16
    while i + 8 <= len(b):
        size, packed = struct.unpack_from("<2I", b, i)
        i += 8
        if not size or i + packed > len(b):
            break
        if size > room:
            return None
        try:
            out.append(zlib.decompressobj().decompress(b[i:i + packed], size))
        except zlib.error:
            return None
        room, i = room - size, i + packed
    return b"".join(out)


def streams(data, wanted, room=1 << 29):
    """The named pieces of a SolidWorks file: (name, bytes)"""
    for name, size, get in compound(data):
        packed = name.endswith("__ZLB")
        name = name[:-5] if packed else name
        if size <= room and wanted(name) and (body := _unpacked(get(), room) if packed else get()):
            room -= len(body)
            yield name, body
    i = 0
    while (i := data.find(BLOCK, i)) >= 0:
        i += len(BLOCK)
        if i + 20 > len(data):
            return
        _, crc, packed, size, n = struct.unpack_from("<5I", data, i)
        at = i + 20
        if n > 2000 or at + n + packed > len(data) or not 0 < size <= room:
            continue
        name = bytes((b << 4 | b >> 4) & 255 for b in data[at:at + n]).decode("utf-8", "replace")
        if not wanted(name):
            continue
        try:
            body = zlib.decompressobj(-15).decompress(data[at + n:at + n + packed], size)
        except zlib.error:
            continue  # an entry of the list of contents, which looks alike
        if zlib.crc32(body) == crc:
            room -= size
            yield name, body
            i = at + n + packed


def saved_with(data):
    """The SolidWorks version a file was saved with, as its year, or None"""
    found = []
    list(streams(data, lambda n: found.extend(re.findall(r"^_MO_VERSION_(\d{4,5})/", n)) and False))
    return max(int(v) for v in found) // 1000 + 2007 if found else None


def _xml(body):
    text = body.decode("utf-16" if body[:2] in (b"\xff\xfe", b"\xfe\xff") else "utf-8-sig", "replace").strip("\0 \r\n")
    if "<!DOCTYPE" in text or "<!ENTITY" in text:
        return None
    try:
        return ElementTree.fromstring(re.sub(r"^<\?xml[^>]*\?>", "", text))
    except ElementTree.ParseError:
        return None


def _tag(e):
    return e.tag.rsplit("}", 1)[-1]


def density(v):
    """g/cm³ from a number in g/cm³, kg/m³, kg/mm³, t/mm³ or g/mm³: materials lie so close together that only one of them fits"""
    return next((round(v * f, 9) for f in (1, 1e-3, 1e3, 1e6, 1e9) if 0.3 <= v * f <= 25), None)


# ---------- SolidWorks ----------

# their name for a value, ours, and how many of their units (SI) one of ours has
SW = {"EX": ("E", 1e6), "NUXY": ("nu", 1), "SIGYLD": ("sy", 1e6), "SIGXT": ("su", 1e6), "SIGXC": ("sc", 1e6), "ALPX": ("alpha", 1e-6), "KX": ("k", 1), "C": ("cp", 1), "DENS": ("rho", 1e3)}


def _sw_card(root):
    """The material that is in use; a file can carry the cards of several"""
    used = {c.get("material", "").rsplit("|", 1)[0] for c in root.iter() if _tag(c) == "configuration"} - {""}
    cards = [m for m in root.iter() if _tag(m) == "material" and m.get("name") and (not used or m.get("name") in used)]
    if len({m.get("name") for m in cards}) != 1:
        return None
    out = {"name": cards[0].get("name").rsplit("|", 1)[-1].strip()}
    for v in cards[0].iter():
        if _tag(v) in SW:
            key, unit = SW[_tag(v)]
            try:
                x = float(f"{float(v.get('value')) / unit:.6g}")
            except (TypeError, ValueError):
                continue
            if x > 0:
                out[key] = x
    return out


def _sw_fields(root):
    """The fields the user filled in: [(name, text)]. A mass is stored in kg beside the text, which has no unit"""
    for p in root.iter():
        if _tag(p) != "property" or not p.get("name"):
            continue
        text = next((c.text or "" for c in p if _tag(c) == "lpstr"), "")
        worth = next((x.text or "" for c in p if _tag(c) == "FPVals" for x in c), "")
        m = re.fullmatch(r"<\$5\$([\d.eE+-]+)\$>", worth.strip())
        if m:
            try:
                unit = {1000: " g", 1: " kg", 1000000: " mg", 2.2046: " lb"}.get(next((r for r in (1000, 1, 1000000, 2.2046) if abs(float(text) / float(m[1]) / r - 1) < 0.01), 0), "")
            except (ValueError, ZeroDivisionError):
                unit = ""
            text += unit
        yield p.get("name"), text


def solidworks(data):
    """→ (material or None, [(name, text)], mass in kg or None) of a SolidWorks part"""
    got = dict(streams(data, lambda n: n in ("swXmlContents/MATERIALTREE", "docProps/ISolidWorksInformation.xml", "docProps/custom.xml") or re.fullmatch(r"docProps/Config-\d+-Properties\.xml", n)))
    read = {n: r for n, b in got.items() if (r := _xml(b)) is not None}
    of = lambda n: read[n] if n in read else ElementTree.Element("none")
    fields = {}
    confs = [n for n in read if "Config-" in n]
    for n in [*(confs if len(confs) == 1 else []), "docProps/custom.xml"]:  # what a configuration says comes before what the file says
        for name, text in _sw_fields(of(n)):
            if text.strip() and text.strip().lower() not in ("n/a", "-"):
                fields.setdefault(name, text)
    sums = [t for n, t in _sw_fields(of("docProps/ISolidWorksInformation.xml")) if re.fullmatch(r"SW-MassProp-Config-\d+", n)]
    mass = None
    if len(sums) == 1:  # centre of mass, volume, area, mass and more, in SI units
        try:
            mass = float(sums[0].split(",")[5])
        except (IndexError, ValueError):
            pass
    return _sw_card(of("swXmlContents/MATERIALTREE")), list(fields.items()), mass if mass and mass > 0 else None


# ---------- CATIA ----------

# the values of an isotropic material follow one another: modulus, Poisson's ratio, density
CARD = re.compile(rb"(?=\xe6(.{8}).{66,82}?\xe6(.{8}).{50,66}?\xe6(.{8}))", re.S)


def catia(data, known=()):
    """The material of a CATPart that carries exactly one. `known`: the materials cadmpeg finds in it [{ name, density in kg/mm³ }];
    some files keep the name apart from the card"""
    names = [m for m in re.finditer(rb"\x15SAMIsotropicMaterial", data)]
    if not names and len(known) == 1 and known[0].get("name") and 1e-8 < (known[0].get("density") or 0) < 2.5e-5:  # one without a card
        return {"name": known[0]["name"], "rho": float(f"{known[0]['density'] * 1e6:.6g}")}
    if len(names) != 1:
        return None
    words, i = [], names[0].end()
    while len(words) < 3 and i < len(data) and data[i]:
        words.append(data[i + 1:i + data[i] if data[i] > 0 else i].decode("utf-8", "replace"))
        i += data[i]
    if words and re.fullmatch(r".+\.\d+", words[0]):
        out = {"name": words[0].rsplit(".", 1)[0]}
        if len(words) > 1 and " " in words[1]:
            out["about"] = words[1]
    elif len(known) == 1 and known[0].get("name"):
        out = {"name": known[0]["name"]}
        if 1e-8 < (known[0].get("density") or 0) < 2.5e-5:
            out["rho"] = float(f"{known[0]['density'] * 1e6:.6g}")
    else:
        return None
    found = set()
    start = max(0, names[0].start() - 20000)
    for m in CARD.finditer(data, start, names[0].start()):
        E, nu, rho = (struct.unpack("<d", x)[0] for x in m.groups())
        if 1e5 < E < 2e12 and 0 < nu < 0.5 and 10 < rho < 25000:
            found.add((float(f"{E / 1e6:.6g}"), float(f"{nu:.6g}"), float(f"{rho / 1000:.6g}")))
    if len(found) == 1 and abs(next(iter(found))[2] - out.get("rho", next(iter(found))[2])) < 1e-3:
        out["E"], out["nu"], out["rho"] = found.pop()
    return out


NX_NAME = re.compile(rb"\x03(.)\x00\x00\x00([^\x00]{1,80})\x00.{4,60}?physicalmateriallibrary\.xml\x00", re.S)
NX_CARD = re.compile(rb"(?=(.{8})\xff{4}(.{8})..\x00\x00(.{8})..\x00\x00)", re.S)


def nx(data):
    """The material that an old NX file carries out of its library, exactly one: a part has it, or the finite element model made of it
    (.fem). Its Poisson's ratio, modulus (kPa) and density (kg/mm³) stand behind one another"""
    names = {m.group(2).decode("utf-8", "replace") for m in NX_NAME.finditer(data) if m.group(1)[0] == len(m.group(2)) + 1}
    found = set()
    for m in NX_CARD.finditer(data) if len(names) == 1 else ():
        nu, E, rho = (struct.unpack("<d", x)[0] for x in m.groups())
        if 0 < nu < 0.5 and 1e5 < E < 1e9 and 1e-7 < rho < 2.5e-5:
            found.add((float(f"{E / 1e3:.6g}"), float(f"{nu:.6g}"), float(f"{rho * 1e6:.6g}")))
    return dict(zip(("name", "E", "nu", "rho"), (names.pop(), *found.pop()))) if len(found) == 1 else None


# ---------- any file: fields with a telling name ----------

NAMES = re.compile(r"(?:nx_)?(?:malzeme|material|werkstoff|mat[ée]riau|materiale|matéria)(?:[ _]?(?:adı|name|cinsi))?", re.I)
DENSE = re.compile(r"(?:nx_)?(?:yoğunluk|özkütle|density|dichte|densité|densidad)", re.I)


def told(props):
    """A material from properties, where the file has no card of one"""
    name = next((v for n, v in props.items() if NAMES.fullmatch(n.strip()) and re.search(r"\w", v)), None)
    if not name:
        return None
    out = {"name": name}
    for n, v in props.items():
        m = re.match(r"\s*(\d+(?:[.,]\d+)?(?:[eE][-+]?\d+)?)", v) if DENSE.fullmatch(n.strip()) else None
        if m and (rho := density(float(m[1].replace(",", ".")))):
            out["rho"] = rho
    return out
