"""Reads the lines, curves, filled areas and texts of PDF pages. The interface turns them into drawing objects."""
import io
import math

from pdfminer.converter import PDFLayoutAnalyzer
from pdfminer.layout import LTChar, LTComponent, LTContainer, LTImage
from pdfminer.pdfdocument import PDFPasswordIncorrect
from pdfminer.pdfinterp import PDFPageInterpreter, PDFResourceManager
from pdfminer.pdfpage import PDFPage
from pdfminer.utils import apply_matrix_pt

MM = 25.4 / 72
PAGES, ITEMS = 50, 400000


class Drawn(LTComponent):
    """A path as the page gives it, with its parts kept together (holes)."""

    def __init__(self, path, stroke, fill, gs):
        super().__init__((0, 0, 0, 0))
        self.path, self.stroke, self.fill, self.width_, self.dash = path, stroke, fill, gs.linewidth or 0, bool(gs.dash and gs.dash[0])
        self.pen, self.ink = gs.scolor, gs.ncolor


class Pages(PDFLayoutAnalyzer):
    def __init__(self, rsrc):
        super().__init__(rsrc, laparams=None)
        self.page = None

    def receive_layout(self, page):
        self.page = page

    def paint_path(self, gstate, stroke, fill, evenodd, path):
        moved = [(op, *(apply_matrix_pt(self.ctm, (float(x), float(y))) for x, y in zip(v[::2], v[1::2]))) for op, *v in path]
        self.cur_item.add(Drawn(moved, stroke, fill, gstate))

    def render_char(self, matrix, font, fontsize, *rest):
        n, adv = len(self.cur_item._objs), super().render_char(matrix, font, fontsize, *rest)
        for ch in self.cur_item._objs[n:]:
            ch.em = fontsize
        return adv


def _hex(c):
    """Colours come as grey, RGB or CMYK numbers; patterns have none."""
    if c is None:
        return None
    v = list(c) if isinstance(c, (tuple, list)) else [c]
    if not v or not all(isinstance(x, (int, float)) for x in v):
        return None
    if len(v) == 1:
        v = v * 3
    elif len(v) == 4:
        v = [(1 - x) * (1 - v[3]) for x in v[:3]]
    elif len(v) != 3:
        return None
    return "#%02x%02x%02x" % tuple(round(max(0, min(1, x)) * 255) for x in v)


def _path(path):
    """→ [ { s: start, segs: [[x, y] or [x1, y1, x2, y2, x, y]], z: closed } ] in mm"""
    subs, at = [], None
    for op, *pts in path:
        q = [round(v * MM, 5) for p in pts for v in p]
        if op == "m":
            subs.append({"s": q, "segs": [], "z": False})
        elif not subs:
            continue
        elif op == "h":
            subs[-1]["z"] = True
            continue
        else:
            if subs[-1]["z"]:  # goes on from where the closed part began
                subs.append({"s": subs[-1]["s"], "segs": [], "z": False})
                at = subs[-1]["s"]
            subs[-1]["segs"].append(q if op in ("l", "c") else at + q if op == "v" else q + q[-2:])
        at = q[-2:]
    return [s for s in subs if s["segs"]]


class Line:
    """Characters that follow each other on one base line."""

    def __init__(self, ch):
        a, b, c, d, self.x, self.y = ch.matrix
        self.dir, k = (a, b), math.hypot(a, b) or 1
        self.u, self.size = (a / k, b / k), math.hypot(c, d) * ch.em
        self.text, self.end, self.color = "", 0, _hex(ch.graphicstate.ncolor)
        self.add(ch)

    def place(self, ch):
        dx, dy = ch.matrix[4] - self.x, ch.matrix[5] - self.y
        return dx * self.u[0] + dy * self.u[1], -dx * self.u[1] + dy * self.u[0]

    def takes(self, ch):
        a, b, k = ch.matrix[0], ch.matrix[1], math.hypot(ch.matrix[0], ch.matrix[1]) or 1
        s, off = self.place(ch)
        return abs(a / k - self.u[0]) + abs(b / k - self.u[1]) < 0.01 and abs(off) < self.size * 0.1 and -0.3 * self.size < s - self.end < self.size * 1.2 and _hex(ch.graphicstate.ncolor) == self.color

    def add(self, ch):
        s, _ = self.place(ch)
        if self.text and s - self.end > self.size * 0.2 and not self.text.endswith(" "):
            self.text += " "
        self.text += ch.get_text()
        self.end = s + ch.adv * (math.hypot(*ch.matrix[:2]))


def _page(page):
    items, texts, pictures, line = [], [], 0, None

    def walk(box):
        nonlocal line, pictures
        for o in box:
            if len(items) + len(texts) > ITEMS:
                raise ValueError("Sayfada çok fazla nesne var")
            if isinstance(o, LTChar):
                if line and line.takes(o):
                    line.add(o)
                else:
                    line = Line(o)
                    texts.append(line)
            elif isinstance(o, Drawn):
                subs = _path(o.path)
                stroke, fill = _hex(o.pen) if o.stroke else None, _hex(o.ink) if o.fill else None
                if subs and (o.stroke or fill):
                    items.append({"p": subs, **({"c": stroke or "#000000", "w": round(o.width_ * MM, 4)} if o.stroke else {}), **({"f": fill} if fill else {}),
                                  **({"d": True} if o.stroke and o.dash else {})})
            elif isinstance(o, LTImage):
                pictures += 1
            elif isinstance(o, LTContainer):
                walk(o)
    walk(page)
    out = [{"t": l.text.rstrip(), "x": round(l.x * MM, 5), "y": round(l.y * MM, 5), "size": round(l.size * MM, 5), "len": round(l.end * MM, 5),
            "rot": round(math.atan2(l.u[1], l.u[0]), 7), "c": l.color or "#000000"} for l in texts if l.text.strip()]
    return {"w": round(page.width * MM, 4), "h": round(page.height * MM, 4), "items": items, "texts": out, "pictures": pictures}


def read(data):
    rsrc = PDFResourceManager()
    dev, pages = Pages(rsrc), []
    run = PDFPageInterpreter(rsrc, dev)
    more = False
    try:
        for i, p in enumerate(PDFPage.get_pages(io.BytesIO(data), check_extractable=False)):
            if i >= PAGES:
                more = True
                break
            run.process_page(p)
            pages.append(_page(dev.page))
    except PDFPasswordIncorrect:
        raise ValueError("PDF parola korumalı")
    if not pages:
        raise ValueError("PDF'te sayfa yok")
    return {"pages": pages, "more": more}
