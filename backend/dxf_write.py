"""Writes a drawing as DXF (AutoCAD 2010) with real hatches, dimensions, splines, blocks, attributes and layouts.

What DXF cannot hold is kept beside the object as extended data (application CADRUN), so that our own files come back complete.
"""
import io
import json
import math

import ezdxf
from ezdxf import colors
from ezdxf import bbox
from ezdxf.addons import r12export
from ezdxf.math import Vec2
from ezdxf.render.arrows import ARROWS as arrows

VERSIONS = {"12": "R12", "2000": "R2000", "2004": "R2004", "2007": "R2007", "2010": "R2010", "2013": "R2013", "2018": "R2018"}
APP = "CADRUN"
BEFORE = "KADRANCAD", "OPENCAD"  # the names until December 2026, still read
MARK = "OC_"  # prefix of blocks that hold a symbol, leader, table or title block

# Our line types as AutoCAD's own names, dash lengths in mm
LTYPES = {
    "Dashed": ("DASHED", [12.7, -6.35]), "Hidden": ("HIDDEN", [6.35, -3.175]), "Center": ("CENTER", [31.75, -6.35, 6.35, -6.35]),
    "Phantom": ("PHANTOM", [31.75, -6.35, 6.35, -6.35, 6.35, -6.35]), "Dot": ("DOT", [0, -6.35]),
    "DashedSpaced": ("ACAD_ISO03W100", [12, -18]), "LongShort": ("ACAD_ISO08W100", [24, -3, 6, -3]), "DashDot": ("ACAD_ISO10W100", [12, -3, 0, -3]),
    "DashDashDot": ("ACAD_ISO11W100", [12, -3, 12, -3, 0, -3]), "DashDotDot": ("ACAD_ISO12W100", [12, -3, 0, -3, 0, -3]), "LongDashDot": ("ACAD_ISO04W100", [24, -3, 0, -3]),
}
FONTS = {"osifont": "isocpeur.ttf", "Liberation Sans": "arial.ttf", "Liberation Serif": "times.ttf"}
ARROWS = {"open": "OPEN30", "tick": "ARCHTICK", "dot": "DOTSMALL", "none": "NONE"}
WEIGHTS = [0, 5, 9, 13, 15, 18, 20, 25, 30, 35, 40, 50, 53, 60, 70, 80, 90, 100, 106, 120, 140, 158, 200, 211]
BAD = str.maketrans({c: "_" for c in '<>/\\":;?*|=,`'})


def xdata(entity, data, limit=15000):
    s = json.dumps(data, separators=(",", ":"))
    if len(s) <= limit:
        entity.set_xdata(APP, [(1000, s[i:i + 240]) for i in range(0, len(s), 240)])


def color_attribs(c):
    if not c or c == "BYLAYER":
        return {}
    if c == "BYBLOCK":
        return {"color": 0}
    n = int(c[1:], 16)
    rgb = (n >> 16, n >> 8 & 255, n & 255)
    if rgb == (255, 255, 255):
        return {"color": 7}
    for i in list(range(1, 10)) + list(range(10, 256)):
        if tuple(colors.aci2rgb(i)) == rgb:
            return {"color": i}
    return {"color": min(range(1, 256), key=lambda i: sum((a - b) ** 2 for a, b in zip(colors.aci2rgb(i), rgb))), "true_color": n}


class Writer:
    def __init__(self, data):
        self.d = data
        self.version = VERSIONS.get(str(data.get("version") or ""), "R2010")
        self.doc = ezdxf.new("R2010" if self.version == "R12" else self.version, setup=False)
        if self.version in ("R12", "R2000", "R2004"):  # their texts are in a code page; other letters go as \\U+xxxx
            self.doc.encoding = "cp1254"
        self.doc.appids.add(APP)
        self.names, self.lt, self.pictures, self.n = {}, {}, {}, 0
        self.tables()

    def tables(self):
        doc, d = self.doc, self.d
        doc.header["$INSUNITS"] = d["settings"].get("insunits", 4)
        doc.header["$MEASUREMENT"] = 1
        doc.header["$LTSCALE"] = d["settings"].get("ltscale") or 1
        doc.header["$PDMODE"] = d["settings"].get("pdmode", 34)
        doc.header["$PDSIZE"] = d["settings"].get("pdsize", 0) or 0
        used = {l.get("ltype") for l in d["layers"]} | {e.get("ltype") for e in self.every()}
        for ours, (name, pat) in LTYPES.items():
            self.lt[ours] = name
            if ours in used:
                doc.linetypes.add(name, [sum(map(abs, pat)), *pat], description=ours)
        for name, pat in d["ltypes"].items():
            if name not in LTYPES and pat:
                self.lt[name] = self.clean(name)
                if self.lt[name] not in doc.linetypes:
                    doc.linetypes.add(self.lt[name], [sum(map(abs, pat)), *pat], description=name)
        doc.styles.get("Standard").dxf.font = FONTS["osifont"]
        for name, s in d["styles"].items():
            st = doc.styles.new(self.clean(name)) if self.clean(name) not in doc.styles else doc.styles.get(self.clean(name))
            st.dxf.font, st.dxf.width, st.dxf.oblique = FONTS.get(s.get("font"), "arial.ttf"), s.get("wf") or 1, math.degrees(s.get("ob") or 0)
        for l in d["layers"]:
            name = self.clean(l["name"])
            lay = doc.layers.get(name) if name in doc.layers else doc.layers.add(name)
            for k, v in color_attribs(l["color"]).items():
                lay.dxf.set(k, v)
            lay.dxf.linetype = self.linetype(l.get("ltype")) or "Continuous"
            lay.dxf.lineweight = self.weight(l["lw"]) if l.get("lw") else -3
            lay.dxf.plot = 0 if l.get("plot") is False else 1
            if l.get("tr"):
                lay.transparency = l["tr"] / 100
            if l.get("frozen"):
                lay.freeze()
            if l.get("locked"):
                lay.lock()
            if l.get("on") is False:
                lay.off()
        if self.clean(d["currentLayer"]) in doc.layers:
            doc.header["$CLAYER"] = self.clean(d["currentLayer"])
        self.dimstyle("OC_ISO", {"th": d["settings"].get("dimtxt", 2.5), "prec": d["settings"].get("dimprec", 2), "dsep": d["settings"].get("dimdsep", ",")})
        for name, s in (d["extra"].get("dimstyles") or {}).items():
            self.dimstyle(self.clean(name), s)

    def every(self):
        for l in [self.d["entities"], *(b["entities"] for b in self.d["blocks"].values()), *(l["entities"] for l in self.d["layouts"])]:
            for e in l:
                yield e
                yield from e.get("geo") or []

    def dimstyle(self, name, s):
        if name in self.doc.dimstyles:
            return
        th = s.get("th") or 2.5
        st = self.doc.dimstyles.new(name)
        st.dxf.update({"dimtxt": th, "dimasz": th * 0.9, "dimexo": s["exo"] if s.get("exo") is not None else th * 0.25, "dimexe": s["exe"] if s.get("exe") is not None else th * 0.8, "dimgap": th * 0.4, "dimtad": 0 if s.get("tad") == "center" else 1,
                       "dimdec": s.get("prec") if s.get("prec") is not None else 2, "dimdsep": ord(s.get("dsep") or ","), "dimzin": 0 if s.get("zeros") else 8, "dimscale": self.d["anno"],
                       "dimtih": 0, "dimtoh": 0, "dimlfac": s.get("lfac") or 1, "dimpost": f"<>{s['suf']}" if s.get("suf") else ""})
        if s.get("arrow") in ARROWS:
            name = arrows.create_block(self.doc.blocks, ARROWS[s["arrow"]])
            st.dxf.dimblk = arrows.arrow_name(name)

    @staticmethod
    def clean(n):
        return str(n).translate(BAD).strip() or "_"

    @staticmethod
    def weight(mm):
        return min(WEIGHTS, key=lambda w: abs(w - mm * 100))

    def linetype(self, name):
        return None if not name or name == "BYLAYER" else "Continuous" if name == "Continuous" else self.lt.get(name)

    def attribs(self, e):
        a = {"layer": self.clean(e.get("layer") or "0"), **color_attribs(e.get("color"))}
        lt = self.linetype(e.get("ltype"))
        if lt:
            a["linetype"] = lt
        if e.get("lw"):
            a["lineweight"] = self.weight(e["lw"])
        if e.get("lts"):
            a["ltscale"] = e["lts"]
        if e.get("hid"):
            a["invisible"] = 1
        return a

    def put(self, sp, e):
        fn = getattr(self, "w_" + e["type"], None)
        if not fn:
            return None
        x = fn(sp, e, self.attribs(e))
        if x is not None and e.get("tr"):
            x.transparency = e["tr"] / 100
        if x is not None and e.get("group"):
            self.groups.setdefault(e["group"], []).append(x)
        return x

    # ---------- plain objects ----------
    def w_line(self, sp, e, a):
        return sp.add_line(e["p1"], e["p2"], a)

    def w_circle(self, sp, e, a):
        return sp.add_circle(e["c"], e["r"], a)

    def w_arc(self, sp, e, a):
        return sp.add_arc(e["c"], e["r"], math.degrees(e["a0"]), math.degrees(e["a1"]), dxfattribs=a)

    def w_point(self, sp, e, a):
        return sp.add_point(e["p"], a)

    def w_xline(self, sp, e, a):
        return sp.add_xline(e["p"], e["dir"], a)

    def w_ray(self, sp, e, a):
        return sp.add_ray(e["p"], e["dir"], a)

    def w_polyline(self, sp, e, a):
        b, wd, n = e.get("bulges") or [], e.get("wd") or [], len(e["pts"])
        w = lambda i: wd[i] if i < len(wd) else wd[-1] if wd else (0, 0)
        return sp.add_lwpolyline([(p[0], p[1], *w(i), (b[i] if i < len(b) else 0) or 0) for i, p in enumerate(e["pts"][:n])], "xyseb", close=bool(e.get("closed")), dxfattribs=a)

    def w_ellipse(self, sp, e, a):
        rx, ry, rot = e["rx"], e["ry"], e.get("rot") or 0
        t0, t1 = e.get("t0"), e.get("t1")
        if ry > rx:  # the major axis comes first in DXF
            rx, ry, rot = ry, rx, rot + math.pi / 2
            t0, t1 = (None, None) if t0 is None else (t0 - math.pi / 2, t1 - math.pi / 2)
        r = (0, math.tau) if t0 is None else (t0, t1 if t1 > t0 else t1 + math.tau)
        return sp.add_ellipse(e["c"], (rx * math.cos(rot), rx * math.sin(rot)), max(ry / rx, 1e-6), *r, dxfattribs=a)

    def w_spline(self, sp, e, a):
        s = sp.add_open_spline(e["cv"], e["deg"], e["kn"], a)
        if e.get("w"):
            s.weights = e["w"]
            s.dxf.flags |= 4  # rational: the DWG converter goes by this flag
        if e.get("closed"):
            s.dxf.flags |= 1
        if e.get("own"):
            xdata(s, {"t": "spline", "n": len(e["cv"]), "a": e["cv"][0], "b": e["cv"][-1], **e["own"]})
        return s

    def w_text(self, sp, e, a):
        text, h, rot = str(e["text"]), e["h"], math.degrees(e.get("rot") or 0)
        if e.get("st") and self.clean(e["st"]) in self.doc.styles:
            a["style"] = self.clean(e["st"])
        al = {"center": 1, "right": 2}.get(e.get("align"), 0)
        if e.get("rich") or "\n" in text or (e.get("own") or {}).get("wrap"):
            c, s = math.cos(math.radians(rot)), math.sin(math.radians(rot))
            wrap = (e["own"].get("wrap") or 0) * (h / e["own"]["h"] if e["own"].get("h") else 1) if e.get("own") else 0
            x = sp.add_mtext((text if e.get("rich") else text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")).replace("^", "^ ").replace("\n", "\\P"), {**a, "char_height": h, "insert": (e["p"][0] - s * h, e["p"][1] + c * h), "rotation": rot, "attachment_point": 1 + al, "width": wrap * 1.02, "line_spacing_factor": 0.84})
        else:
            st = self.d["styles"].get(e.get("st")) or {}
            x = sp.add_text(text, dxfattribs={**a, "height": h, "rotation": rot, "insert": e["p"], "width": e.get("wf") or st.get("wf") or 1, "oblique": math.degrees(e.get("ob") or st.get("ob") or 0)})
            if al:
                x.dxf.halign, x.dxf.align_point = al, e["p"]
        own = e.get("own")
        if own and (own.get("anno") or own.get("wrap") or own.get("text") != own.get("shown")):
            xdata(x, {"t": "text", **own})
        return x

    def w_attdef(self, sp, e, a):
        x = sp.add_attdef(e["tag"], e["p"], e.get("def") or "", height=e["h"], rotation=math.degrees(e.get("rot") or 0), dxfattribs=a)
        x.dxf.prompt = e.get("prompt") or e["tag"]
        x.is_invisible = bool(e.get("inv"))
        if e.get("align") in ("center", "right"):
            x.dxf.halign, x.dxf.align_point = {"center": 1, "right": 2}[e["align"]], e["p"]
        return x

    def w_hatch(self, sp, e, a):
        h = sp.add_hatch(color=a.get("color", 256), dxfattribs={k: v for k, v in a.items() if k != "color"})
        loops = [l[:-1] if len(l) > 3 and math.dist(l[0], l[-1]) < 1e-9 else l for l in e["loops"]]
        for l in loops:
            if len(l) > 2:
                h.paths.add_polyline_path(l, is_closed=True, flags=1)
        g = e.get("grad")
        if g and self.version != "R2000":  # older files know no gradients: a plain fill is left
            rgb = lambda c: ezdxf.colors.RGB(*(int(c[i:i + 2], 16) for i in (1, 3, 5)))
            h.set_gradient(rgb(g["c1"]), rgb(g["c2"]), rotation=math.degrees(g.get("a") or 0))
        elif e.get("fam"):
            name = self.clean(e.get("pattern") or "ANSI31")
            h.set_pattern_fill(name, color=a.get("color", 256), scale=1, definition=[[math.degrees(f[0]), f[1], f[2], f[3]] for f in e["fam"]])
            h.dxf.hatch_style = 0
        h.dxf.hatch_style = 0
        if e.get("own"):
            xdata(h, {"t": "hatch", **{k: v for k, v in e["own"].items() if v is not None}, "name": self.clean(e.get("pattern") or ""), "f": [round(x, 6) for f in (e.get("fam") or [])[:1] for x in (f[0], *f[2])]})
        return h

    def w_wipeout(self, sp, e, a):
        return sp.add_wipeout([Vec2(p) for p in e["pts"]], a)

    def w_image(self, sp, e, a):
        c, s, k = math.cos(e.get("rot") or 0), math.sin(e.get("rot") or 0), -1 if e.get("fl") else 1
        (W, H), name = e.get("px") or (1000, 1000), e.get("file") or "resim.png"
        if (name, W, H) not in self.pictures:
            self.pictures[name, W, H] = self.doc.add_image_def(name, (W, H), name=self.clean(name.rsplit(".", 1)[0]) if (W, H) else None)
        x = sp.add_image(self.pictures[name, W, H], e["p"], (e["w"], e["h"]), dxfattribs=a)
        u, v = e["w"] / W, e["h"] / H
        x.dxf.u_pixel, x.dxf.v_pixel = (u * c, u * s, 0), (-k * v * s, k * v * c, 0)
        if e.get("clip"):  # in pixels from the upper left corner
            local = [((p[0] - e["p"][0]) * c + (p[1] - e["p"][1]) * s, (-(p[0] - e["p"][0]) * s + (p[1] - e["p"][1]) * c) * k) for p in e["clip"]]
            x.set_boundary_path([(q[0] / u - 0.5, H - q[1] / v - 0.5) for q in local])
        return x

    # ---------- blocks ----------
    def w_insert(self, sp, e, a):
        name = self.names.get(e["name"])
        if not name:
            return None
        x = sp.add_blockref(name, e["p"], {**a, "xscale": e.get("sx", 1), "yscale": e.get("sy", 1), "rotation": math.degrees(e.get("rot") or 0)})
        defs = [c for c in self.d["blocks"][e["name"]]["entities"] if c["type"] == "attdef"]
        if defs:
            x.add_auto_attribs({c["tag"]: str((e.get("attrs") or {}).get(c["tag"], c.get("def") or "")) for c in defs})
        if e.get("clip"):
            from ezdxf.xclip import XClip
            XClip(x).set_wcs_clipping_path([Vec2(p) for p in e["clip"]])
        return x

    def held(self, sp, e, a, kind):
        """A symbol, leader or table: its drawn parts in a block of its own, inserted at its place."""
        self.n += 1
        b = self.doc.blocks.new(f"{MARK}{kind}{self.n}")
        for g in e["geo"]:
            self.put(b, {**g, "layer": "0", "color": "BYBLOCK"})
        x = sp.add_blockref(b.name, (0, 0), a)
        xdata(x, {"t": "own", "type": e["type"], **e["own"]})
        return x

    def w_sym(self, sp, e, a):
        return self.held(sp, e, a, "SEMBOL")

    def w_table(self, sp, e, a):
        return self.held(sp, e, a, "TABLO")

    def w_leader(self, sp, e, a):
        return self.held(sp, e, a, "KILAVUZ")

    def w_dim(self, sp, e, a):
        k, own = e["kind"], e["own"]
        st = self.clean(own["ds"]) if own.get("ds") and self.clean(own["ds"]) in self.doc.dimstyles else "OC_ISO"
        o = {}
        if st == "OC_ISO" and own.get("th") and abs(own["th"] - self.doc.dimstyles.get(st).dxf.dimtxt) > 1e-9:
            t = own["th"]
            o.update(dimtxt=t, dimasz=t * 0.9, dimexo=t * 0.25, dimexe=t * 0.8, dimgap=t * 0.4)
        if own.get("prec") is not None:
            o["dimdec"] = own["prec"]
        if e.get("vs"):
            o["dimlfac"] = 1 / e["vs"]
        text = own.get("text") or e.get("lab") or "<>"
        shown = [g["text"] for g in e["geo"] if g["type"] == "text"]
        tol = own.get("tol") or {}
        if own.get("pre") or own.get("suf") or tol:
            t = {"sym": f" %%p{self.num(tol.get('up'))}", "fit": f" {tol.get('code', '')}", "dev": f" {{\\H0.7x;\\S{self.num(tol.get('up'), True)}^{self.num(tol.get('lo'), True)};}}"}.get(tol.get("t"), "")
            text = f"{own.get('pre') or ''}{text}{t}{' ' + own['suf'] if own.get('suf') else ''}"
            if tol.get("t") == "ref":
                text = f"({text})"
            if tol.get("t") in ("lim",):
                text = "\\P".join(shown)
        kw = {"dimstyle": st, "override": o, "dxfattribs": a, "text": text}
        ang = lambda p: math.degrees(math.atan2(p[1] - e["c"][1], p[0] - e["c"][0]))
        if k in ("linear", "aligned"):
            r = sp.add_linear_dim(e["off"], e["p1"], e["p2"], angle=math.degrees(math.atan2(e["dir"][1], e["dir"][0])), **kw)
            if k == "aligned":
                r.dimension.dxf.dimtype = r.dimension.dxf.dimtype & ~7 | 1
        elif k == "radius":
            r = sp.add_radius_dim(e["c"], mpoint=e["tip"], **kw)
        elif k == "diameter":
            r = sp.add_diameter_dim(e["c"], mpoint=e["tip"], **kw)
        elif k == "angular":
            # the angle is measured counterclockwise from the first to the second point
            a1, a2, m = ang(e["p1"]), ang(e["p2"]), ang(e["off"])
            p, q = (e["p1"], e["p2"]) if (m - a1) % 360 <= (a2 - a1) % 360 else (e["p2"], e["p1"])
            if p is not e["p1"]:
                own = {**own, "sw": 1}
            r = sp.add_angular_dim_3p(e["off"], e["c"], p, q, **kw)
        else:
            return self.held(sp, e, a, "OLCU")
        d = r.dimension
        r.commit()
        b = self.doc.blocks.new_anonymous_block(type_char="D")
        for g in e["geo"]:
            self.put(b, {**g, "layer": "0", "color": "BYBLOCK"})
        d.dxf.geometry = b.name
        t = [g for g in e["geo"] if g["type"] == "text"]
        if t:
            d.dxf.text_midpoint = t[0]["p"]
        if k in ("radius", "diameter"):
            own = {**own, "offd": [own["off"][i] - own["c"][i] for i in (0, 1)]}
        xdata(d, {"t": "dim", **{x: y for x, y in own.items() if x not in ("p1", "p2", "off", "c", "ref", "id", "layer")}, "txt": text})
        return d

    def num(self, v, sign=False):
        s = f"{abs(v or 0):.4f}".rstrip("0").rstrip(".").replace(".", self.d["settings"].get("dimdsep") or ",")
        return ("+" if v > 0 else "-" if v < 0 else " ") + s if sign and v is not None else s

    # ---------- layouts ----------
    def w_viewport(self, sp, e, a):
        clip = e.get("clip")
        v = sp.add_viewport(e["p"], (e["w"], e["h"]), e["vc"], e["h"] / e["scale"], status=2, dxfattribs=a)
        v.dxf.flags = v.dxf.get("flags", 0) | (16384 if e.get("locked") else 0) | (131072 if e.get("on") is False else 0)
        v.frozen_layers = [self.clean(n) for n in e.get("frozen") or [] if self.clean(n) in self.doc.layers]
        if clip:
            p = sp.add_lwpolyline(clip, close=True, dxfattribs=a)
            v.dxf.flags |= 65536
            v.dxf.clipping_boundary_handle = p.dxf.handle
            p.append_reactor_handle(v.dxf.handle)
        xdata(v, {"t": "vp", "auto": bool(e.get("auto"))})
        return v

    def layout(self, l, first):
        name = self.clean(l["name"])
        if first:
            psp = self.doc.paperspace()
            if psp.name != name:
                self.doc.layouts.rename(psp.name, name)
        else:
            psp = self.doc.layouts.new(name)
        psp.page_setup(size=(l["W"], l["H"]), margins=(0, 0, 0, 0), units="mm")
        psp.dxf.paper_size = f"{'A4 A3 A2 A1 A0'.split()[[297, 420, 594, 841, 1189].index(max(l['W'], l['H']))]}" if max(l["W"], l["H"]) in (297, 420, 594, 841, 1189) else "Custom"
        if l["furniture"]:
            self.n += 1
            b = self.doc.blocks.new(f"{MARK}ANTET{self.n}")
            for g in l["furniture"]:
                self.put(b, g)
            x = psp.add_blockref(b.name, (0, 0))
        else:
            x = psp.add_point((0, 0), {"invisible": 1})
        xdata(x, {"t": "sheet", "id": l["id"], "sheet": l.get("sheet"), "main": self.d["extra"].get("sheet") if first else None})
        for e in l["entities"]:
            self.put(psp, e)

    def run(self):
        used, self.groups = set(), {}
        for k in self.d["blocks"]:
            base = n = self.clean(k).lstrip("*") or "BLOK"
            i = 2
            while n.upper() in used or n in self.doc.blocks:
                n, i = f"{base}_{i}", i + 1
            used.add(n.upper())
            self.names[k] = n
            self.doc.blocks.new(n)
        for k, b in self.d["blocks"].items():
            blk = self.doc.blocks.get(self.names[k])
            blk.base_point = (*b["base"], 0)
            for e in b["entities"]:
                self.put(blk, e)
        msp = self.doc.modelspace()
        for e in self.d["entities"]:
            self.put(msp, e)
        for i, l in enumerate(self.d["layouts"]):
            self.layout(l, i == 0)
        for i, members in enumerate(g for g in self.groups.values() if len(g) > 1):
            with self.doc.groups.new(f"GRUP{i + 1}").edit_data() as g:
                g.extend(members)
        x = self.doc.rootdict.add_xrecord(APP)
        s = json.dumps({**self.d["extra"], "anno": self.d["anno"], "name": self.d["name"]})
        x.reset([(1, s[i:i + 240]) for i in range(0, len(s), 240)])
        ext = bbox.extents(msp, fast=True) if len(msp) < 20000 else None
        if ext and ext.has_data:
            msp.reset_extents(ext.extmin, ext.extmax)
            self.doc.set_modelspace_vport(max(ext.size.y, ext.size.x / 1.6) * 1.1, ext.center)
        out = io.StringIO()
        if self.version == "R12":
            self.doc.header["$DWGCODEPAGE"] = "ANSI_1254"
            r12export.write(self.doc, out)
            return out.getvalue().encode("cp1254", errors="dxfreplace")
        self.doc.write(out)
        return out.getvalue().encode(self.doc.output_encoding, errors="dxfreplace")


def write(data):
    return Writer(data).run()
