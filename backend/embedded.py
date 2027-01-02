"""What a part file says beside its shape: part properties, notes, revision lines, and sizes and tolerances whose place on the
shape is not known. For one part:

{ props: [{n, v}], notes: [{g, n, v}], tols: [{k, t}], draw: [{n, l, f, at, s}], mat: {name, rho, E, ...}, mass }

mat is the material (matdata.py) and mass is in kg.

g is std, part, flag, rev or note. draw is what a file only draws: lines l and triangles f in the coordinates of the part, or a
text s at a point. Everything here comes from the file as it stands; nothing is worked out."""
import math
import re
from xml.etree import ElementTree

import matdata

SIGNS = {"straightness": "⏤", "flatness": "⏥", "roundness": "○", "cylindricity": "⌭", "line_profile": "⌒", "surface_profile": "⌓", "parallelism": "∥", "perpendicularity": "⊥",
         "angularity": "∠", "position": "⌖", "coaxiality": "◎", "concentricity": "◎", "symmetry": "⌯", "circular_runout": "↗", "total_runout": "⌰"}
MOST = 500  # entries of one kind; what goes beyond is not for reading
GROUPS = (("std", r"(?:SN|STD[ _]?NOTE|STANDARD[ _]?NOTE)S?[ _.-]*\d*"), ("part", r"(?:PN|PART[ _]?NOTE)S?[ _.-]*\d*"), ("flag", r"(?:FN|FLAG[ _]?NOTE)S?[ _.-]*\d*"),
          ("rev", r"REV(?:ISION)?[ _.-]*[A-Z0-9]{1,3}"), ("note", r"(?:.*[ _])?(?:NOTE|NOT|NOTLAR|COMMENT|AÇIKLAMA)S?[ _.-]*\d*"))
FOLDERS = (("std", "STANDARD NOTE"), ("part", "PART NOTE"), ("flag", "FLAG NOTE"), ("rev", "REVISION"), ("note", "NOTE"))


def num(v):
    s = f"{float(v):.6f}".rstrip("0").rstrip(".")
    return ("0" if s in ("-0", "") else s).replace(".", ",")


class Info:
    def __init__(self):
        self.props, self.notes, self.tols, self.draw, self.mat, self.mass = {}, {}, [], [], None, None

    def say(self, name, value):
        """A named text: a note where its name or its folder says so, a property otherwise"""
        name, value = str(name).strip().strip("`"), str(value).strip()
        if not name or not value:
            return
        path = [p.strip("` ") for p in re.split(r"[\\/]", name)]
        leaf, above = path[-1] or name, " ".join(path[:-1]).upper()
        g = next((g for g, r in GROUPS if re.fullmatch(r, leaf.upper())), None) or next((g for g, w in FOLDERS if w in above), None)
        if g:
            self.notes.setdefault((g, leaf, value))
        else:
            self.props.setdefault(leaf, value)

    def note(self, name, value, g="note"):
        if str(value).strip():
            self.notes.setdefault((g, str(name or "").strip(), str(value).strip()))

    def take(self, other):
        for n, v in other.props.items():
            self.props.setdefault(n, v)
        self.notes.update(other.notes)
        self.tols += other.tols
        self.draw += other.draw
        self.mat = self.mat or other.mat
        self.mass = self.mass or other.mass

    def see(self, q):
        """One of what `gdt.read` found without a face"""
        if q.get("k"):
            self.tols.append({"k": q["k"], "t": q["t"]})
        if q.get("l") or q.get("f"):
            self.draw.append({k: q[k] for k in ("n", "l", "f") if k in q})

    def out(self):
        o = {"props": [{"n": n, "v": v} for n, v in self.props.items()], "notes": [{"g": g, "n": n, "v": v} for g, n, v in sorted(self.notes, key=_order)],
             "tols": self.tols, "draw": self.draw}
        o = {k: v[:MOST] for k, v in o.items() if v}
        mat = self.mat or matdata.told(self.props)
        return {**o, **({"mat": mat} if mat else {}), **({"mass": self.mass} if self.mass else {})}


def _order(q):
    return [g for g, _ in GROUPS].index(q[0]), [int(x) if x.isdigit() else 0 for x in re.findall(r"\d+", q[1])]


# ---------- files of closed programs ----------

SW = {"Title": "Başlık", "Author": "Yazar", "Subject": "Konu", "Keywords": "Anahtar kelimeler", "Created Date": "Oluşturma tarihi", "Last Saved Date": "Son kayıt", "Last Saved By": "Son kaydeden"}


def solidworks(whole, data, info):
    info.mat, fields, info.mass = matdata.solidworks(data)
    for name, value in fields:
        info.say({"Description": "Tanım"}.get(name, name), value)
    # they stand in the file in no order
    for a in sorted((whole.get("model") or {}).get("attributes") or [], key=lambda a: (a["name"].startswith("SW-"), a["name"])):
        v = a.get("values") or []
        if ((a.get("target") or {}).get("entity") or {}).get("kind") != "document" or len(v) != 1 or v[0].get("kind") != "string":
            continue
        name, value = a["name"], v[0]["value"]
        if value.startswith('"SW-'):  # a link to a value that the file does not hold
            continue
        if name == "SW-Comments":
            info.note("", value)
        elif name.startswith("SW-") and name[3:] in SW:
            info.say(SW[name[3:]], value)
        elif not re.match(r"SW[-_A-Z]|_", name) and "::" not in name and "/" not in name:
            info.say(name, value)


def nx(data, info):
    """The attributes of the part stand in the file as they are"""
    i = data.find(b"<UgAttributes")
    j = data.find(b"</UgAttributes>", i)
    if i < 0 or j < 0:
        return
    try:
        root = ElementTree.fromstring(data[i:j + 15].decode("utf-8", "replace"))
    except ElementTree.ParseError:
        return
    for a in root.iter("Attribute"):
        name = a.get("utf8title") or a.get("title") or ""
        if name == "NX_Material":
            name = "Malzeme"
        if a.get("owner", "part") == "part" and not name.startswith("NX_"):  # those are the program's own
            info.say(name, a.get("utf8value") or a.get("value") or "")


def catia(data, info, whole=None):
    """The part number is the first text after the name of the product container"""
    info.mat = matdata.catia(data, ((whole or {}).get("model") or {}).get("physical_materials") or ())
    i = data.find(b"\x0bASMPRODUCT")
    n = data[i + 11] - 1 if 0 <= i < len(data) - 12 else 0
    if n > 0:
        try:
            s = data[i + 12:i + 12 + n].decode("utf-8")
        except UnicodeDecodeError:
            return
        if len(s.encode()) == n and s.isprintable() and not s.startswith("_"):
            info.say("Parça numarası", s)


def parameters(whole, info):
    for p in (whole.get("design") or {}).get("parameters") or []:
        name, v = p.get("name"), p.get("value") or {}
        if not name or p.get("owner"):
            continue
        q = (p.get("kind") or {}).get("value") if (p.get("kind") or {}).get("kind") == "quantity" else None
        if v.get("kind") == "text":
            info.say(name, v["value"])
        elif "\\" in name:  # the sizes of the single features
            continue
        elif v.get("kind") == "boolean":
            info.say(name, "Evet" if v["value"] else "Hayır")
        elif v.get("kind") == "integer":
            info.say(name, v["value"])
        elif v.get("kind") == "number" and q:
            power = tuple(q.get(k, 0) for k in ("length", "mass", "angle", "time"))
            if power in ((1, 0, 0, 0), (0, 0, 1, 0), (0, 0, 0, 0)):
                info.say(name, num(math.degrees(v["value"])) + "°" if power[2] else num(v["value"]) + (" mm" if power[0] else ""))


DIMS = {"diameter": ("dia", "Ø"), "spherical_diameter": ("dia", "SØ"), "radius": ("rad", "R"), "spherical_radius": ("rad", "SR"), "angular": ("angle", ""), "angular_size": ("angle", ""), "angular_location": ("angle", "")}


def _deviations(t, turn, unit):
    """→ ' +0,013/+0,003' and the like"""
    t = t or {}
    v = t.get("value") if isinstance(t.get("value"), dict) else t
    if t.get("kind") == "fit":
        f = v.get("fit") or t.get("fit") or {}
        return " " + str(f.get("form_variance", "")) + str(f.get("grade", ""))
    if t.get("kind") != "deviations" or "upper" not in v:
        return ""
    up, lo = v["upper"] * turn, v["lower"] * turn
    if abs(up + lo) < 1e-9:
        return f" ±{num(up)}{unit}"
    return " " + "/".join(("+" if x > 0 else "") + num(x) + unit for x in (up, lo))


def annotations(whole, info, known=()):
    """The sizes and tolerances of a file, without those that are known to sit on a face; known: [(k, text)]"""
    model = whole.get("model") or {}
    all_ = {p["id"]: p for p in model.get("pmi") or []}
    known = list(known)

    def letters(system):
        frame = {}
        for r in ((all_.get(system) or {}).get("definition") or {}).get("references") or []:
            frame.setdefault(r["precedence"], []).append(((all_.get(r["datum"]) or {}).get("definition") or {}).get("identification") or "?")
        return ["-".join(frame[k]) for k in sorted(frame)]

    def tell(k, t):
        if (k, t) in known:
            known.remove((k, t))
        else:
            info.tols.append({"k": k, "t": t})

    for p in all_.values():
        d = p.get("definition") or {}
        kind = d.get("kind")
        if kind == "datum" and d.get("identification"):
            tell("datum", d["identification"])
        elif kind == "dimension":
            k, sign = DIMS.get((d.get("dimension") or {}).get("kind"), ("dist", ""))
            v = d.get("nominal") or {}
            v = v.get("value") if v.get("kind") == "literal" else None
            if not v:
                continue
            turned = v.get("quantity") == "angle"
            turn, unit = (180 / math.pi, "°") if turned else (1, "")
            t, basic = d.get("tolerance"), (d.get("tolerance") or {}).get("kind") == "basic"
            s = sign + num(v["value"] * turn) + unit
            tell("angle" if turned else k, f"[{s}]" if basic else s + _deviations(t, turn, unit))
        elif kind == "geometric_tolerance":
            sign, m = SIGNS.get((d.get("tolerance") or {}).get("kind")), d.get("magnitude")
            if not sign:
                continue
            around = any(((z.get("form") or {}).get("kind")) == "cylindrical_or_circular" for z in d.get("zones") or [])
            mods = {"maximum_material_requirement": " Ⓜ", "least_material_requirement": " Ⓛ"}
            v = ("Ø" if around else "") + num(m["value"]) + "".join(mods.get(q.get("kind"), "") for q in d.get("modifiers") or []) if m else "?"
            tell("gtol", " ".join([sign, v, *letters(d.get("datum_system"))]))
        elif kind == "presentation" and str(d.get("text") or "").strip():
            text, at = d["text"].strip(), _spot(d.get("placement"))
            info.note(p.get("name") if p.get("name") != text else "", text)
            if at:
                info.draw.append({"n": p.get("name") or text[:40], "s": text, "at": at})


def _spot(placement):
    v = (placement or {}).get("value")
    if (placement or {}).get("kind") == "point" and isinstance(v, list) and len(v) == 3:
        return [round(float(x), 4) for x in v]
    m = v.get("plane") if isinstance(v, dict) else None
    if not m or len(m) < 3:
        return None
    a, b = v.get("at") or (0, 0)
    return [round(r[3] + r[0] * a + r[1] * b, 4) for r in m[:3]]


def native(ext, data, whole, known=()):
    """What a part file of another program says"""
    info = Info()
    if ext == "catpart":
        catia(data, info, whole)
    elif ext == "prt":
        nx(data, info)
    elif ext == "sldprt":
        solidworks(whole or {}, data, info)
    if whole:
        for d in (whole.get("model") or {}).get("product_definitions") or []:
            if (d.get("storage") or {}).get("kind") == "file":
                for name, v in (("Parça numarası", d.get("part_number")), ("Başlık", d.get("title")), ("Tanım", d.get("description")), *(d.get("bom_properties") or {}).items()):
                    info.say(name, v or "")
        parameters(whole, info)
        annotations(whole, info, known)
    return info.out()


def known(pmi):
    """Entries that sit on faces, in the words of `annotations`"""
    out = []
    for e in pmi or []:
        if e["k"] == "datum":
            out.append(("datum", e["letter"]))
        elif e["k"] == "gtol":
            out += [("gtol", " ".join([r["c"], r["v"], *r["d"]])) for r in e["rows"]]
        elif e["k"] in ("dia", "rad", "dist", "angle"):
            t, unit = e.get("tol") or {}, "°" if e["k"] == "angle" else ""
            s = {"dia": "Ø", "rad": "R"}.get(e["k"], "") + num(e["v"]) + unit
            out.append((e["k"], f"[{s}]" if t.get("t") == "ted" else s + (f" {t['code']}" if t.get("t") == "fit" else _deviations(
                {"kind": "deviations", "upper": t["up"], "lower": t.get("lo", -t["up"])}, 1, unit) if t.get("t") in ("sym", "dev") else "")))
    return out


# ---------- STEP ----------

WORDS = (b"DESCRIPTIVE_REPRESENTATION_ITEM", b"PRODUCT", b"PRODUCT_DEFINITION", b"PRODUCT_DEFINITION_FORMATION", b"PRODUCT_DEFINITION_FORMATION_WITH_SPECIFIED_SOURCE",
         b"PRODUCT_DEFINITION_SHAPE", b"SHAPE_ASPECT", b"DATUM_FEATURE", b"PROPERTY_DEFINITION", b"PROPERTY_DEFINITION_REPRESENTATION", b"REPRESENTATION", b"INTEGER_REPRESENTATION_ITEM", b"REAL_REPRESENTATION_ITEM",
         b"BOOLEAN_REPRESENTATION_ITEM", b"VALUE_REPRESENTATION_ITEM", b"MEASURE_REPRESENTATION_ITEM", b"TEXT_LITERAL")
LINE = re.compile(rb"#(\d+)\s*=\s*(" + b"|".join(sorted(WORDS, key=len, reverse=True)) + rb")\s*\(((?:'[^']*'|[^';])*)\)\s*;")
FIELD = re.compile(r"'(?:[^']|'')*'|#\d+|\((?:'(?:[^']|'')*'|[^()'])*\)|[A-Z_]+\s*\([^()]*\)|\.[A-Z_]+\.|[-+\d.E]+|\$|\*")
WITHOUT = {"", "none", "not specified", "unspecified", "$", "/null", "nil", "n/a"}
OWN = re.compile(r"validation|geometric|attribute valid|tessellat|saved view|semantic|pmi|affected|polyline|centre|center of|surface area|volume", re.I)


def unescaped(s):
    s = re.sub(r"\\X2\\([0-9A-F]*)\\X0\\", lambda m: bytes.fromhex(m[1]).decode("utf-16-be", "replace"), s)
    s = re.sub(r"\\X4\\([0-9A-F]*)\\X0\\", lambda m: bytes.fromhex(m[1]).decode("utf-32-be", "replace"), s)
    s = re.sub(r"\\X\\([0-9A-F]{2})", lambda m: chr(int(m[1], 16)), s)
    s = re.sub(r"\\S\\(.)", lambda m: chr(ord(m[1]) + 128), s, flags=re.S)
    return s.replace("\\N\\", "\n").replace("''", "'").replace("\\\\", "\\")


def step(data):
    """The properties and notes in a STEP file: ({ product name: Info }, Info of the file as a whole)"""
    E = {}
    for m in LINE.finditer(data):
        try:
            body = m[3].decode("utf-8")
        except UnicodeDecodeError:
            body = m[3].decode("latin-1")
        E[int(m[1])] = (m[2].decode(), FIELD.findall(body))
    text = lambda f: unescaped(f[1:-1]).strip() if f.startswith("'") else ""
    refs = lambda f: [int(q) for q in re.findall(r"#(\d+)", f)]
    of = lambda i, k: E[i][1][k] if i in E and len(E[i][1]) > k else ""
    kind = lambda i: E.get(i, ("",))[0]
    out, rest = {}, Info()

    def product(i, depth=0):
        """The name of the product that something belongs to"""
        if depth > 6 or i not in E:
            return None
        if kind(i) == "PRODUCT":
            return text(of(i, 1)) or text(of(i, 0))
        return next((product(q, depth + 1) for q in refs(of(i, 2))), None)  # all of them name what they belong to third

    def info(i):
        name = product(i)
        return out.setdefault(name, Info()) if name else rest

    for i, (k, f) in E.items():
        if k == "PRODUCT" and len(f) > 2:
            number, name, about = map(text, f[:3])
            for n, v in (("Parça numarası", number if name and number != name and not number.isdigit() else ""), ("Tanım", about if about != name else "")):
                if v.lower() not in WITHOUT:
                    info(i).say(n, v)
        elif k.startswith("PRODUCT_DEFINITION_FORMATION") and f and re.search(r"[A-Z]", text(f[0]), re.I) and text(f[0]).lower() not in WITHOUT | {"any", "last_version", "version", "unknown"} and not text(f[0]).startswith("HERHANG"):  # SolidWorks in Turkish writes "any" so
            info(i).say("Revizyon", text(f[0]))
    values = {}
    for i, (k, f) in E.items():
        if k == "PROPERTY_DEFINITION_REPRESENTATION" and len(f) > 1:
            for r in refs(f[1]):
                values.setdefault(next(iter(refs(f[0])), 0), []).extend(refs(of(r, 1)))
    shown = set()
    for i, items in values.items():
        name, about = text(of(i, 0)), text(of(i, 1))
        if kind(i) == "PROPERTY_DEFINITION" and name.lower() == "material property":
            part = info(next(iter(refs(of(i, 2))), 0))
            for q in items:
                shown.add(q)
                m = re.search(r"[-+]?\d[\d.]*(?:E[-+]?\d+)?", of(q, 1)) if kind(q) == "MEASURE_REPRESENTATION_ITEM" else None
                if m and "density" in (about + text(of(q, 0))).lower() and (rho := matdata.density(float(m[0]))):
                    part.mat = {**(part.mat or {}), "rho": rho}
                elif kind(q) == "DESCRIPTIVE_REPRESENTATION_ITEM" and "name" in about.lower():
                    word, more = text(of(q, 0)), text(of(q, 1))
                    if word.lower() in WITHOUT | {"material name", "name"}:
                        word, more = more, ""
                    if word.lower() not in WITHOUT:
                        part.mat = {**(part.mat or {}), "name": word, **({"about": more} if more.lower() not in WITHOUT else {})}
            continue
        if kind(i) != "PROPERTY_DEFINITION" or OWN.search(name + " " + about):
            continue
        for q in items:
            word, v, k = text(of(q, 0)), of(q, 1), kind(q)
            if k == "DESCRIPTIVE_REPRESENTATION_ITEM":
                v = text(v)
            elif k == "BOOLEAN_REPRESENTATION_ITEM":
                v = {".T.": "Evet", ".F.": "Hayır"}.get(v, "")
            elif k.endswith("_REPRESENTATION_ITEM"):
                m = re.search(r"[-+]?\d[\d.]*(?:E[-+]?\d+)?", v)
                v = num(m[0]) if m else ""
            else:
                continue
            shown.add(q)
            if v.lower() not in WITHOUT:
                info(next(iter(refs(of(i, 2))), 0)).say(word if word and word.lower() not in ("value", "text", "string") else name, v)
    for i, (k, f) in E.items():
        if k == "TEXT_LITERAL" and len(f) > 1:
            rest.note(text(f[0]), text(f[1]))
        elif k == "DESCRIPTIVE_REPRESENTATION_ITEM" and i not in shown and len(f) > 1 and re.search("unicode string|semantic text|^note|text", text(f[0]), re.I):
            rest.note("", text(f[1]))
    for q in (*out.values(), rest):
        if q.mat and "name" not in q.mat:
            q.mat = None
    return out, rest
