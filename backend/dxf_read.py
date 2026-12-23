"""Reads a DXF drawing into our own objects: blocks, attributes, hatches, dimensions, splines, layouts and viewports.

Files written by dxf_write carry our own data beside the objects; it is used again where the object still agrees with it.
"""
import json
import math
import re

import ezdxf
import ezdxf.path
from ezdxf import upright
from ezdxf.lldxf.encoding import decode_dxf_unicode
from ezdxf.math import Matrix44, Vec3
from ezdxf.render.arrows import ARROWS as arrows

from dxf_write import APP, BEFORE, FONTS, LTYPES, MARK

NAMES = {v[0]: k for k, v in LTYPES.items()}
ISO = {"02": "Dashed", "03": "DashedSpaced", "04": "LongDashDot", "05": "Phantom", "07": "Dot", "08": "LongShort", "10": "DashDot", "11": "DashDashDot", "12": "DashDotDot"}
ARROWS = {"": "", "OPEN": "open", "OPEN30": "open", "OPEN90": "open", "OBLIQUE": "tick", "ARCHTICK": "tick", "DOT": "dot", "DOTSMALL": "dot", "NONE": "none"}
LOST = {
    "3DSOLID": "3B katı", "BODY": "3B gövde", "REGION": "bölge", "SURFACE": "yüzey", "OLE2FRAME": "gömülü OLE nesnesi", "PDFUNDERLAY": "PDF altlığı",
    "DWFUNDERLAY": "DWF altlığı", "DGNUNDERLAY": "DGN altlığı", "LIGHT": "ışık", "ACAD_PROXY_ENTITY": "başka bir programın özel nesnesi", "TOLERANCE": "geometrik tolerans",
}


# formatting inside an MTEXT that our text can hold as well (see frontend/src/cad/richtext.js)
CODES = re.compile(r"(?<!\\)(?:\\\\)*\\[LOKHWQTCcfFS]")


def S(s):
    return decode_dxf_unicode(str(s))


def xy(p):
    return [round(p[0], 8), round(p[1], 8)]


def color_of(e):
    try:
        if e.dxf.hasattr("true_color"):
            return "#%06x" % e.dxf.true_color
        c = abs(e.dxf.get("color", 256))
        if c == 0:
            return "BYBLOCK"
        if c == 256:
            return None
        return "#%02x%02x%02x" % tuple(ezdxf.colors.aci2rgb(c)) if c != 7 else "#ffffff"
    except Exception:
        return None


def own_data(e):
    app = next((a for a in (APP, *BEFORE) if e.has_xdata(a)), None)
    if not app:
        return None
    try:
        return json.loads("".join(t.value for t in e.get_xdata(app) if t.code == 1000))
    except ValueError:
        return None


class Reader:
    def __init__(self, doc):
        self.doc = doc
        self.ltypes, self.notes, self.groups, self.sheets = {}, {}, {}, {}
        self.names = {}

    def note(self, k):
        self.notes[k] = self.notes.get(k, 0) + 1

    def linetype(self, name):
        """Our name of a DXF line type; types we do not have are kept with their own dashes."""
        n = S(name)
        u = n.upper()
        if u in ("BYLAYER", "BYBLOCK", ""):
            return None
        if u == "CONTINUOUS":
            return "Continuous"
        if u in NAMES:
            return NAMES[u]
        if u.startswith("ACAD_ISO") and u[8:10] in ISO:
            return ISO[u[8:10]]
        for key, ours in (("HIDDEN", "Hidden"), ("DASHED", "Dashed"), ("CENTER", "Center"), ("PHANTOM", "Phantom")):
            if u in (key, key + "2", key + "X2"):
                return ours
        if n in self.ltypes:
            return n
        try:
            tags = self.doc.linetypes.get(name).pattern_tags.tags
            pat = [t.value for t in tags if t.code == 49]
        except Exception:
            return "Continuous"
        if not pat:
            return "Continuous"
        self.ltypes[n] = pat
        return n

    def base(self, e):
        b = {"layer": S(e.dxf.get("layer", "0")), "color": color_of(e) or "BYLAYER"}
        lt = self.linetype(e.dxf.get("linetype", "BYLAYER"))
        if lt:
            b["ltype"] = lt
        if e.dxf.get("lineweight", -1) > 0:
            b["lw"] = e.dxf.lineweight / 100
        if e.dxf.get("ltscale", 1) != 1:
            b["lts"] = e.dxf.ltscale
        if e.dxf.get("invisible", 0):
            b["hid"] = True
        if e.dxf.hasattr("transparency"):
            try:
                t = round(e.transparency * 100)
                if t:
                    b["tr"] = min(90, t)
            except Exception:
                pass
        if e.dxf.handle in self.groups:
            b["group"] = self.groups[e.dxf.handle]
        return b

    def read(self, e, out):
        t = e.dxftype()
        own = own_data(e)
        if e.dxf.hasattr("extrusion") and Vec3(e.dxf.extrusion).z < 0 and t not in ("DIMENSION", "VIEWPORT"):
            upright.upright(e)
        fn = getattr(self, "r_" + t, None)
        if fn:
            try:
                x = fn(e, self.base(e), own)
            except Exception:
                self.note("bozuk nesne")
                return
            out.extend(x if isinstance(x, list) else [x] if x else [])
            return
        parts = self.parts(e)
        if parts:
            g = f"p{e.dxf.handle}"
            for p in parts:
                p.setdefault("group", g)
            out.extend(parts)
        elif t not in ("ATTRIB", "SEQEND", "VERTEX"):
            self.note(LOST.get(t, t))

    def parts(self, e):
        """The drawn lines and texts of an object we have no counterpart for."""
        out = []
        try:
            v = list(e.virtual_entities()) if hasattr(e, "virtual_entities") else []
        except Exception:
            v = []
        if not v and getattr(e, "proxy_graphic", None):
            from ezdxf.proxygraphic import ProxyGraphic
            try:
                v = list(ProxyGraphic(e.proxy_graphic, self.doc).virtual_entities())
            except Exception:
                v = []
        layer = S(e.dxf.get("layer", "0"))
        for x in v:
            n = len(out)
            self.read(x, out)
            for p in out[n:]:
                if p["layer"] == "0":
                    p["layer"] = layer
        return out

    # ---------- plain objects ----------
    def r_LINE(self, e, b, own):
        p, q = xy(e.dxf.start), xy(e.dxf.end)
        return {**b, "type": "line", "p1": p, "p2": q} if p != q else {**b, "type": "point", "p": p}

    def r_CIRCLE(self, e, b, own):
        return {**b, "type": "circle", "c": xy(e.dxf.center), "r": abs(e.dxf.radius)}

    def r_ARC(self, e, b, own):
        return {**b, "type": "arc", "c": xy(e.dxf.center), "r": abs(e.dxf.radius), "a0": math.radians(e.dxf.start_angle), "a1": math.radians(e.dxf.end_angle)}

    def r_POINT(self, e, b, own):
        return {**b, "type": "point", "p": xy(e.dxf.location)}

    def r_XLINE(self, e, b, own):
        return {**b, "type": "xline", "p": xy(e.dxf.start), "dir": xy(e.dxf.unit_vector)}

    def r_RAY(self, e, b, own):
        return {**b, "type": "ray", "p": xy(e.dxf.start), "dir": xy(e.dxf.unit_vector)}

    def poly(self, b, pts, bulges, widths, closed):
        if len(pts) < 2:
            return {**b, "type": "point", "p": pts[0]} if pts else None
        x = {**b, "type": "polyline", "pts": pts, "closed": closed}
        if any(abs(v) > 1e-9 for v in bulges):
            x["bulges"] = bulges
        if any(w[0] or w[1] for w in widths):
            x["wd"] = widths
        return x

    def r_LWPOLYLINE(self, e, b, own):
        g = list(e.get_points("xyseb"))
        c = e.dxf.get("const_width", 0)
        return self.poly(b, [xy(p) for p in g], [p[4] for p in g], [[p[2] or c, p[3] or c] for p in g], bool(e.closed))

    def r_POLYLINE(self, e, b, own):
        if e.is_poly_face_mesh or e.is_polygon_mesh:
            return [y for x in e.virtual_entities() for y in [self.r_3DFACE(x, b, None)] if y]
        # spline-fit curves carry their control frame as extra vertices
        vs = [v for v in e.vertices if not v.dxf.get("flags", 0) & 16]
        d = (e.dxf.get("default_start_width", 0), e.dxf.get("default_end_width", 0))
        return self.poly(b, [xy(v.dxf.location) for v in vs], [v.dxf.get("bulge", 0) for v in vs], [[v.dxf.get("start_width", d[0]), v.dxf.get("end_width", d[1])] for v in vs], bool(e.is_closed))

    def r_3DFACE(self, e, b, own):
        pts = []
        for p in e.wcs_vertices():
            if xy(p) not in pts:
                pts.append(xy(p))
        return self.poly(b, pts, [], [], len(pts) > 2)

    def r_SOLID(self, e, b, own):
        pts = [xy(p) for p in e.wcs_vertices()]
        pts = [p for i, p in enumerate(pts) if p not in pts[:i]]
        return {**b, "type": "hatch", "pattern": "SOLID", "loops": [pts]} if len(pts) > 2 else None

    r_TRACE = r_SOLID

    def r_ELLIPSE(self, e, b, own):
        m = e.dxf.major_axis
        rx = math.hypot(m[0], m[1])
        x = {**b, "type": "ellipse", "c": xy(e.dxf.center), "rx": rx, "ry": rx * abs(e.dxf.ratio), "rot": math.atan2(m[1], m[0])}
        t0, t1 = e.dxf.start_param, e.dxf.end_param
        if abs((t1 - t0) % math.tau) > 1e-9 and abs(abs(t1 - t0) - math.tau) > 1e-9:
            x["t0"], x["t1"] = t0, t1
        return x

    def r_SPLINE(self, e, b, own):
        cv, kn = [xy(p) for p in e.control_points], [float(k) for k in e.knots]
        if own and own.get("t") == "spline" and own["n"] == len(cv) and all(math.dist(p, q) < 1e-6 for p, q in ((own["a"], cv[0]), (own["b"], cv[-1]))):
            return {**b, "type": "spline", "pts": own["pts"], "closed": bool(own.get("closed"))}
        if len(cv) < 2:
            fit = [xy(p) for p in e.fit_points]
            if len(fit) < 2:
                return None
            c = ezdxf.math.fit_points_to_cad_cv([Vec3(*p) for p in fit])
            return {**b, "type": "spline", "cv": [xy(p) for p in c.control_points], "deg": c.degree, "kn": list(c.knots())}
        x = {**b, "type": "spline", "cv": cv, "deg": e.dxf.degree, "kn": kn}
        if len(e.weights) == len(cv) and max(e.weights) - min(e.weights) > 1e-12:
            x["w"] = [float(w) for w in e.weights]
        return x

    r_HELIX = r_SPLINE

    # ---------- texts ----------
    def style(self, name, b):
        n = S(name)
        if n.upper() != "STANDARD":
            b["st"] = n

    def finish_text(self, x, own):
        if own and own.get("t") == "text":
            same = abs(own.get("eh", 0) - x["h"]) < 1e-6 * max(1, x["h"])
            if own.get("anno") and same:
                x["anno"], x["h"] = True, own["h"]
            if own.get("shown", "").split() == x["text"].split():
                x["text"] = own["text"]
            x.pop("wrap", None)
            if own.get("wrap"):
                x["wrap"] = own["wrap"]
        return x

    def r_TEXT(self, e, b, own):
        self.style(e.dxf.get("style", "Standard"), b)
        text = S(e.plain_text())
        h, rot = e.dxf.get("height", 2.5), math.radians(e.dxf.get("rotation", 0))
        ha, va = e.dxf.get("halign", 0), e.dxf.get("valign", 0)
        p = Vec3(e.dxf.insert)
        q = Vec3(e.dxf.align_point) if e.dxf.hasattr("align_point") and (ha or va) else p
        x = {**b, "type": "text", "p": xy(p), "h": h, "rot": rot, "text": text}
        st = self.doc.styles.get(e.dxf.get("style", "Standard")) if e.dxf.get("style", "Standard") in self.doc.styles else None
        w = e.dxf.get("width", 1)
        if abs(w - (st.dxf.width if st else 1)) > 1e-6:
            x["wf"] = w
        if abs(e.dxf.get("oblique", 0) - (st.dxf.oblique if st else 0)) > 1e-6:
            x["ob"] = math.radians(e.dxf.oblique)
        if ha in (1, 2, 4):
            x["align"] = "right" if ha == 2 else "center"
            x["p"] = xy(q)
        elif ha in (3, 5):  # stretched between two points
            d = q - p
            x["rot"] = math.atan2(d.y, d.x)
            x["fitw"] = d.magnitude
        elif va:
            x["p"] = xy(q)
        drop = 0.5 if ha == 4 else {1: -0.3, 2: 0.5, 3: 1}.get(va if ha not in (3, 5) else 0, 0)
        if drop:
            x["p"] = xy(Vec3(x["p"]) + Vec3(math.sin(rot), -math.cos(rot)) * h * drop)
        return self.finish_text(x, own) if text.strip() else None

    def r_ATTRIB(self, e, b, own):
        if e.is_invisible:
            return None
        if e.has_embedded_mtext_entity:
            return self.r_MTEXT(e.virtual_mtext_entity(), b, None)
        return self.r_TEXT(e, b, own)

    def r_ATTDEF(self, e, b, own):
        if e.dxf.get("flags", 0) & 2:  # constant
            return self.r_TEXT(e, b, own)
        x = self.r_TEXT_like(e, b)
        return {**x, "type": "attdef", "tag": S(e.dxf.tag), "prompt": S(e.dxf.get("prompt", "")), "def": S(e.dxf.get("text", "")), "inv": bool(e.is_invisible)}

    def r_TEXT_like(self, e, b):
        keep = e.dxf.get("text", "")
        e.dxf.text = "x"
        x = self.r_TEXT(e, b, None)
        e.dxf.text = keep
        x.pop("text")
        return x

    def r_MTEXT(self, e, b, own):
        self.style(e.dxf.get("style", "Standard"), b)
        text = S(e.plain_text()).replace("\t", "    ")
        raw = S(e.text).replace("\\P", "\n").replace("^I", "    ").replace("^J", "\n").replace("^M", "").replace("^ ", "^")
        rich = bool(CODES.search(raw))
        h, at = e.dxf.get("char_height", 2.5), e.dxf.get("attachment_point", 1)
        rot = math.radians(e.get_rotation())
        rows = text.split("\n")
        width = e.dxf.get("width", 0) or 0
        x = {**b, "type": "text", "p": [0, 0], "h": h, "rot": rot, "text": raw if rich else text, **({"rich": True} if rich else {})}
        col = (at - 1) % 3
        if col:
            x["align"] = ("center", "right")[col - 1]
        if width > h and (rich or any(len(r) * h * 0.6 > width for r in rows)):
            x["wrap"] = width
        # the client counts the wrapped rows, so the attachment row travels along
        c, s = math.cos(rot), math.sin(rot)
        x["p"] = xy(Vec3(e.dxf.insert) + Vec3(s * h, -c * h))
        row = (at - 1) // 3
        if row:
            x["vat"] = row
        return self.finish_text(x, own) if text.strip() else None

    # ---------- hatches ----------
    def loops(self, e):
        out = []
        for p in e.paths:
            pts = []
            if p.type == ezdxf.entities.BoundaryPathType.POLYLINE:
                if any(abs(v[2]) > 1e-9 for v in p.vertices):
                    pts = self.flat(ezdxf.path.from_hatch_polyline_path(p))
                else:
                    pts = [xy(v) for v in p.vertices]
            else:
                pts = self.flat(ezdxf.path.from_hatch_edge_path(p))
            pts = [q for i, q in enumerate(pts) if i == 0 or q != pts[i - 1]]
            if len(pts) > 1 and math.dist(pts[0], pts[-1]) < 1e-7:
                pts.pop()
            if len(pts) > 2:
                out.append(pts)
        return out

    @staticmethod
    def flat(path):
        pts, box = [], ezdxf.path.bbox([path], fast=True)
        tol = max(box.size.magnitude * 2e-4, 1e-6) if box.has_data else 0.01
        for sub in path.sub_paths() if path.has_sub_paths else [path]:
            pts += [xy(v) for v in sub.flattening(tol, segments=8)]
        return pts

    def r_HATCH(self, e, b, own):
        loops = self.loops(e)
        if not loops:
            return None
        x = {**b, "type": "hatch", "loops": loops, "pattern": "SOLID"}
        name, lines = S(e.dxf.get("pattern_name", "SOLID")), e.pattern.lines if e.pattern else []
        fam = [[l.angle % 360, xy(l.base_point), xy(l.offset), list(l.dash_length_items)] for l in lines]
        if own and own.get("t") == "hatch" and own["name"] == name and (not fam) == (not own["f"]) and (not fam or (
                abs(math.sin(math.radians(fam[0][0]) - own["f"][0])) < 1e-4 and math.dist(fam[0][2], own["f"][1:]) < 1e-4 * max(1, math.hypot(*own["f"][1:])))):
            return {**x, **{k: v for k, v in own.items() if k not in ("t", "f", "name")}}
        g = e.gradient
        if e.has_gradient_data:
            hx = lambda c: "#%02x%02x%02x" % tuple(c)
            x["grad"] = {"c1": hx(g.color1), "c2": hx(g.color2) if not g.one_color else "#ffffff", "a": math.radians(g.rotation)}
        elif not e.dxf.get("solid_fill", 1) and fam:
            x.update(pattern=name, pat=fam, scale=1, angle=0)
        return x

    r_MPOLYGON = r_HATCH

    def r_WIPEOUT(self, e, b, own):
        pts = [xy(p) for p in e.boundary_path_wcs()]
        if len(pts) > 1 and pts[0] == pts[-1]:
            pts.pop()
        return {**b, "type": "wipeout", "pts": pts}

    def r_IMAGE(self, e, b, own):
        u, v, n, d = e.dxf.u_pixel, e.dxf.v_pixel, e.dxf.image_size, e.image_def
        name = re.split(r"[\\/]", S(d.dxf.filename))[-1] if d else ""
        out = {**b, "type": "image", "p": xy(e.dxf.insert), "w": u.magnitude * n.x, "h": v.magnitude * n.y, "rot": math.atan2(u.y, u.x), "file": name, "px": [round(n.x), round(n.y)]}
        if u.x * v.y - u.y * v.x < 0:
            out["fl"] = True
        if e.dxf.clipping and e.dxf.count_boundary_points > 2 or e.dxf.clipping_boundary_type == 1 and e.dxf.clipping:
            c = [xy(p) for p in e.boundary_path_wcs()]
            out["clip"] = c[:-1] if c[0] == c[-1] else c
        return out

    # ---------- blocks ----------
    def r_INSERT(self, e, b, own):
        name = e.dxf.name
        if own and own.get("t") == "own" and name.startswith(MARK):
            d = {k: v for k, v in own.items() if k != "t"}
            x = {**{k: v for k, v in b.items() if k in ("layer", "color", "group")}, **d, "layer": b["layer"]}
            m = [xy(e.dxf.insert), math.radians(e.dxf.get("rotation", 0)), e.dxf.get("xscale", 1), e.dxf.get("yscale", 1)]
            if m[0] != [0, 0] or m[1] or m[2] != 1 or m[3] != 1:
                x["tf"] = m
            return x
        if name not in self.names:
            self.note("tanımı eksik blok")
            return None
        out = []
        many = list(e.multi_insert()) if e.mcount > 1 else [e]
        for i in many:
            x = {**b, "type": "insert", "name": self.names[name], "p": xy(i.dxf.insert), "sx": i.dxf.get("xscale", 1), "sy": i.dxf.get("yscale", 1), "rot": math.radians(i.dxf.get("rotation", 0))}
            if i.attribs:
                x["attrs"] = {S(a.dxf.tag): S(a.virtual_mtext_entity().plain_text() if a.has_embedded_mtext_entity else a.dxf.text) for a in i.attribs}
                x["_at"] = [(S(a.dxf.tag), self.r_ATTRIB(a, self.base(a), None)) for a in i.attribs]
            out.append(x)
        try:
            from ezdxf.xclip import XClip
            c = XClip(e)
            if c.is_clipping_enabled:
                v = [xy(p) for p in c.get_wcs_clipping_path().vertices]
                if len(v) == 2:
                    (x0, y0), (x1, y1) = v
                    v = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]]
                if len(v) > 2:
                    out[0]["clip"] = v
        except Exception:
            pass
        # values without a definition in the block stay visible as plain text
        for x in list(out):
            for tag, t in x.pop("_at", []):
                if t and tag not in self.tags.get(name.upper(), ()):
                    out.append(t)
        return out

    # ---------- dimensions and leaders ----------
    def r_DIMENSION(self, e, b, own):
        x = self.dim(e, b, own)
        return x if x else self.parts(e)

    r_ARC_DIMENSION = r_DIMENSION

    def dim(self, e, b, own):
        d, k = e.dxf, e.dimtype
        x = {**b, "type": "dim"}
        if k in (0, 1) and e.dxftype() == "DIMENSION":
            x.update(kind="aligned" if k == 1 else "linear", p1=xy(d.defpoint2), p2=xy(d.defpoint3), off=xy(d.defpoint))
            if math.dist(x["p1"], x["p2"]) < 1e-9:
                return None
            if k == 0:
                x["rotated"] = math.radians(d.get("angle", 0))
            if d.get("oblique_angle", 0):
                x["obl"] = math.radians(d.oblique_angle)
        elif k == 4:
            x.update(kind="radius", c=xy(d.defpoint), r=math.dist(xy(d.defpoint), xy(d.defpoint4)))
        elif k == 3:
            p, q = Vec3(d.defpoint), Vec3(d.defpoint4)
            x.update(kind="diameter", c=xy(p.lerp(q)), r=(q - p).magnitude / 2)
        elif k == 5 and e.dxftype() == "DIMENSION":
            x.update(kind="angular", c=xy(d.defpoint4), p1=xy(d.defpoint2), p2=xy(d.defpoint3), off=xy(d.defpoint))
        elif k == 2:
            a, b1, c, f = (Vec3(d.get(n)).vec2 for n in ("defpoint2", "defpoint3", "defpoint4", "defpoint"))
            X = ezdxf.math.intersection_line_line_2d((a, b1), (c, f))
            if X is None:
                return None
            o = Vec3(d.defpoint5).vec2
            far = lambda u, v: u if (u - X).magnitude > (v - X).magnitude else v
            p, q = far(a, b1), far(c, f)
            # the arc may lie beyond the crossing point of the two lines
            u, w = (p - X), (q - X)
            det = u.det(w)
            s, t = (o - X).det(w) / det, u.det(o - X) / det
            x.update(kind="angular", c=xy(X), p1=xy(X + u * (1 if s >= 0 else -1)), p2=xy(X + w * (1 if t >= 0 else -1)), off=xy(o))
        else:
            return None
        if k in (3, 4):
            if x["r"] < 1e-9:
                return None
            m = Vec3(d.get("text_midpoint", d.defpoint4))
            x["off"] = xy(m) if math.dist(xy(m), x["c"]) > 1e-6 else xy(d.defpoint4)
        if own and own.get("t") == "dim":
            y = {**own, **x}
            was = own.get("txt", "<>")
            if own["kind"] == x["kind"] or own["kind"] in ("linear", "aligned"):
                y["kind"] = own["kind"]
            for key in ("t", "txt"):
                y.pop(key, None)
            if "rotated" not in own:
                y.pop("rotated", None)
            else:
                y["rotated"] = own["rotated"]
            if k in (3, 4):  # the pick point is not part of the DXF object
                v, c = y.pop("offd"), x["c"]
                a = math.atan2(d.defpoint4[1] - c[1], d.defpoint4[0] - c[0]) - math.atan2(v[1], v[0])
                if k == 3 and math.cos(a) < 0:  # either end of a diameter
                    a += math.pi
                y["off"] = [c[0] + v[0] * math.cos(a) - v[1] * math.sin(a), c[1] + v[0] * math.sin(a) + v[1] * math.cos(a)]
            if y.pop("sw", None):
                y["p1"], y["p2"] = y["p2"], y["p1"]
            if (d.get("text", "") or "<>") != was:
                y["text"] = S(self.plain(d.text))
            return y
        o = e.override()
        g = lambda n, f: f if o.get(n) is None else o.get(n)
        sc = g("dimscale", 1) or 1
        x.update(anno=True, thm=g("dimtxt", 2.5) * sc, prec=min(6, g("dimadec" if k in (2, 5) else "dimdec", 2)), dsep="." if g("dimdsep", 44) == 46 else ",")
        if x["prec"] < 0:
            x["prec"] = max(0, g("dimdec", 0))
        if not int(g("dimzin", 8)) & 8:
            x["zeros"] = True
        if g("dimlfac", 1) not in (0, 1):
            x["lfac"] = abs(o.get("dimlfac"))
        if g("dimtad", 1) == 0:
            x["tad"] = "center"
        a = self.arrow(g("dimblk", ""), g("dimtsz", 0))
        if a:
            x["arrow"] = a
        if g("dimtol", 0) or g("dimlim", 0):
            up, lo = g("dimtp", 0), -g("dimtm", 0)
            x["tol"] = {"t": "lim", "up": up, "lo": lo} if g("dimlim", 0) else {"t": "sym", "up": up} if abs(up + lo) < 1e-12 else {"t": "dev", "up": up, "lo": lo}
        post = S(g("dimpost", "") or "")
        if post:
            pre, _, suf = post.partition("<>") if "<>" in post else ("", "", post)
            if pre:
                x["pre"] = pre
            if suf.strip():
                x["suf"] = suf.strip()
        text = d.get("text", "") or "<>"
        if text != "<>":
            x["text"] = self.plain(text)
        if d.get("dimtype", 0) & 128 and k not in (3, 4) and d.hasattr("text_midpoint"):
            x["tmid"] = xy(d.text_midpoint)
        return x

    @staticmethod
    def plain(s):
        from ezdxf.tools.text import plain_mtext
        return S(plain_mtext(s)).replace("\n", " ")

    @staticmethod
    def arrow(blk, tick=0):
        n = str(blk or "").upper().lstrip("_")
        return "tick" if tick else ARROWS.get(n, "")

    def r_LEADER(self, e, b, own):
        pts = [xy(p) for p in e.vertices]
        if len(pts) < 2 or e.dxf.get("path_type", 0):
            return self.parts(e) or None
        try:
            o = e.override()
            size = (o.get("dimtxt") or 2.5) * (o.get("dimscale") or 1)
            blk = o.get("dimldrblk") or ""
        except Exception:
            size, blk = 2.5, ""
        x = {**b, "type": "leader", "anno": True, "thm": size, "pts": pts, "text": ""}
        a = self.arrow(blk) if e.dxf.get("has_arrowhead", 1) else "none"
        if a:
            x["arrow"] = a
        return x

    def r_VIEWPORT(self, e, b, own):
        d = e.dxf
        if d.get("id", 2) == 1 or not d.get("height") or not d.get("view_height"):
            return None
        v = Vec3(d.get("view_direction_vector", (0, 0, 1)))
        if abs(v.x) > 1e-6 or abs(v.y) > 1e-6 or d.get("view_twist_angle", 0):
            self.note("döndürülmüş ya da üstten bakmayan görünüm penceresi, üstten görünüşle açıldı")
        c = Vec3(d.get("view_center_point", (0, 0))) + Vec3(d.get("view_target_point", (0, 0)))
        x = {**b, "type": "viewport", "p": xy(d.center), "w": d.width, "h": d.height, "vc": xy(c), "scale": d.height / d.view_height}
        f = d.get("flags", 0)
        if f & 16384:
            x["locked"] = True
        if f & 131072 or d.get("status", 1) == 0:
            x["on"] = False
        fr = [S(n) for n in e.frozen_layers]
        if fr:
            x["frozen"] = fr
        clip = self.doc.entitydb.get(d.get("clipping_boundary_handle", "0")) if f & 65536 else None
        if clip is not None:
            try:
                pts = self.flat(ezdxf.path.make_path(clip))
                x["clip"] = pts[:-1] if pts[0] == pts[-1] else pts
                self.skip.add(clip.dxf.handle)
            except Exception:
                pass
        if own and own.get("auto"):
            x["auto"] = True
        return x

    # ---------- whole drawing ----------
    def entities(self, space):
        out = []
        for e in space:
            if e.dxf.handle not in self.skip:
                self.read(e, out)
        return out

    def layout(self, l):
        """Paper entities in millimetres from the lower left corner of the sheet, and the sheet itself."""
        d, own, src = l.dxf, None, None
        for e in l:
            o = own_data(e)
            if o and o.get("t") == "sheet":
                own, src = o, e
        if src is not None:
            self.skip.add(src.dxf.handle)
        # viewports first: they name the objects that clip them
        order = sorted(l, key=lambda e: e.dxftype() != "VIEWPORT")
        W, H = d.get("paper_width", 420) or 420, d.get("paper_height", 297) or 297
        if own is None:
            unit = 25.4 if d.get("plot_paper_units", 1) == 0 else 1
            k = unit * d.get("scale_numerator", 1) / (d.get("scale_denominator", 1) or 1) if d.get("scale_denominator", 1) else unit
            r = d.get("plot_rotation", 0)
            dx, dy = d.get("left_margin", 0) + d.get("plot_origin_x_offset", 0), d.get("bottom_margin", 0) + d.get("plot_origin_y_offset", 0)
            if r in (1, 3):
                W, H, dx, dy = H, W, dy, dx
            if abs(k - 1) > 1e-9 or dx or dy:
                m = Matrix44.scale(k, k, k) @ Matrix44.translate(dx, dy, 0)
                for e in order:
                    try:
                        if e.dxftype() == "VIEWPORT":
                            c = m.transform(e.dxf.center)
                            e.dxf.center, e.dxf.width, e.dxf.height = c, e.dxf.width * k, e.dxf.height * k
                        else:
                            e.transform(m)
                    except Exception:
                        pass
        x = {"name": S(l.name), "entities": self.entities(order)}
        if own:
            x.update(id=own["id"], sheet=own.get("sheet"), main=own.get("main"))
        else:
            x["size"] = [round(W, 3), round(H, 3)]
        return x

    def styles(self):
        back = {v: k for k, v in FONTS.items()}
        out = {}
        for s in self.doc.styles:
            n, f = S(s.dxf.name), s.dxf.get("font", "").lower()
            if not n or n.upper() == "STANDARD":
                continue
            font = back.get(f) or ("Liberation Serif" if "times" in f or "rom" in f else "Liberation Sans" if f.endswith(".ttf") and "iso" not in f else "osifont")
            out[n] = {"font": font, "wf": s.dxf.get("width", 1) or 1, "ob": math.radians(s.dxf.get("oblique", 0))}
        return out

    def run(self):
        doc, self.skip, self.tags, blocks = self.doc, set(), {}, {}
        used = set()
        for blk in doc.blocks:
            n = blk.name
            u = n.upper()
            if u.startswith(("*MODEL_SPACE", "*PAPER_SPACE", "*D", MARK, "_")) and not (u.startswith("_") and not blk.block.dxf.get("flags", 0) and u.lstrip("_") not in arrows.__acad__):
                continue
            name = base = S(n).lstrip("*")
            i = 2
            while name.upper() in used:
                name, i = f"{base}_{i}", i + 1
            used.add(name.upper())
            self.names[n] = name
            self.tags[u] = {S(a.dxf.tag) for a in blk if a.dxftype() == "ATTDEF" and not a.dxf.get("flags", 0) & 2}
        # block names are not case sensitive in DXF
        low = {k.upper(): v for k, v in self.names.items()}
        self.names = Names(self.names, low)
        for i, g in enumerate(doc.groups):
            for e in g[1]:
                self.groups[e.dxf.handle] = f"g{i}"
        for blk in doc.blocks:
            if blk.name in self.names.exact:
                blocks[self.names[blk.name]] = {"base": xy(blk.block.dxf.get("base_point", (0, 0))), "entities": self.entities(blk)}
                if blk.block.dxf.get("flags", 0) & 4:
                    self.note("dış başvuru (XREF): dosyası ayrıca eklenmeli")
        ents = self.entities(doc.modelspace())
        layouts = [self.layout(l) for l in (doc.layouts.get(n) for n in doc.layouts.names_in_taborder()) if l.name != "Model"]
        h = doc.header
        extra = {}
        app = next((a for a in (APP, *BEFORE) if a in doc.rootdict), None)
        if app:
            try:
                extra = json.loads("".join(t.value for t in doc.rootdict[app].tags if t.code == 1))
            except Exception:
                extra = {}
        layers = []
        for l in doc.layers:
            c = abs(l.dxf.get("color", 7))
            x = {"name": S(l.dxf.name), "color": "#%02x%02x%02x" % l.rgb if l.rgb else "#ffffff" if c == 7 else "#%02x%02x%02x" % tuple(ezdxf.colors.aci2rgb(c)), "ltype": self.linetype(l.dxf.get("linetype", "Continuous")) or "Continuous", "on": l.is_on(), "locked": l.is_locked()}
            if l.is_frozen():
                x["frozen"] = True
            if l.dxf.get("lineweight", -3) > 0:
                x["lw"] = l.dxf.lineweight / 100
            if not l.dxf.get("plot", 1) or x["name"].upper() == "DEFPOINTS":
                x["plot"] = False
            if l.transparency:
                x["tr"] = round(l.transparency * 100)
            layers.append(x)
        have = {l["name"].upper() for l in layers}
        for e in [*ents, *(e for b in blocks.values() for e in b["entities"]), *(e for l in layouts for e in l["entities"])]:
            if e["layer"].upper() not in have:
                have.add(e["layer"].upper())
                layers.append({"name": e["layer"], "color": "#ffffff", "ltype": "Continuous", "on": True, "locked": False})
        dimscale = h.get("$DIMSCALE", 1)
        return {"entities": ents, "blocks": blocks, "layers": layers, "ltypes": self.ltypes, "styles": self.styles(), "layouts": layouts, "extra": extra,
                "currentLayer": S(h.get("$CLAYER", "0")), "dimscale": dimscale if dimscale and dimscale > 0 else 1,
                "settings": {"insunits": h.get("$INSUNITS", 0), "ltscale": h.get("$LTSCALE", 1), "pdmode": h.get("$PDMODE", 0), "pdsize": h.get("$PDSIZE", 0)},
                "notes": [f"{n} {k}" for k, n in self.notes.items()]}


class Names:
    """Block names looked up without regard to case."""

    def __init__(self, exact, low):
        self.exact, self.low = exact, low

    def __contains__(self, n):
        return n.upper() in self.low

    def __getitem__(self, n):
        return self.low[n.upper()]


def read(path):
    try:
        doc = ezdxf.readfile(path)
    except Exception:
        from ezdxf import recover
        doc, _ = recover.readfile(path)
    return Reader(doc).run()
