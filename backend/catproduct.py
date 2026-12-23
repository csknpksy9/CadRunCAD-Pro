"""Where the parts of a CATIA V5 assembly (CATProduct) stand.

cadmpeg does not read these files. The layout was worked out from one assembly of 2002, so newer ones may well differ: everything
is checked as it is read, and what does not fit is refused instead of guessed. The file names no part files, only part numbers."""
import re
import struct

import numpy as np

SMALL = {0xE7: 1.0, 0xE8: 0.0, 0xE9: -1.0}
FIRST = 0x34  # the number of the first text, "catalogManager"
TEXT = re.compile(rb"[^\x00-\x1f\x7f]+")
GEOMETRY = re.compile(rb"[A-Z0-9.]{30,}")
PLACE = b"\x8d\x81"
HEAD = re.compile(rb"\xea[\s\S]{4}\x81\xfd\x82\x37\x80")
STAMP = rb"\x80[\s\S]{4}\x80[\s\S]{4}(?:\x80|\xfe\xf6)"


def _numbers(d, i, n):
    out = []
    for _ in range(n):
        if i >= len(d):
            return None
        if d[i] in SMALL:
            out.append(SMALL[d[i]])
            i += 1
        elif d[i] == 0xE6 and i + 9 <= len(d):
            out.append(struct.unpack_from("<d", d, i + 1)[0])
            i += 9
        else:
            return None
    return out


def _texts(d, start):
    """The texts in the order they first stand in the file, as { place: text }: later they are named by their number"""
    out, i = {}, start
    while i < len(d):
        n = d[i] - 1
        s = d[i + 1:i + 1 + n]
        if not (0 < n < 0x7F and len(s) == n and TEXT.fullmatch(s) and (re.search(rb"[A-Za-z]{2}", s) or re.fullmatch(rb"[0-9]+", s)) and _utf8(s)):
            i += 1
        elif GEOMETRY.fullmatch(s):  # the names of faces and edges are not counted
            i += n + 1
        elif d[i - 2:i] == b"\0\0" or d[i - 1:i].isalnum() or n < 3 and d[i - 1] > 1:
            i += 1
        else:
            out[i] = s
            i += n + 1
    return out


def _utf8(s):
    try:
        return bool(s.decode("utf-8"))
    except UnicodeDecodeError:
        return False


def _name(d, end, texts):
    """The part number in the head of a component that ends at `end`"""
    for k in range(end - 1, max(end - 160, 0), -1):
        if d[k] != 0 or k + 2 > end:
            continue
        n = d[k + 1]
        if k + 1 in texts and re.match(STAMP, d[k + 2 + n - 1:end]):
            return texts[k + 1]
        if FIRST <= n < 0x80 and re.match(STAMP, d[k + 2:end]):
            known = list(texts.values())
            return known[n - FIRST] if n - FIRST < len(known) else None
    return None


def read(data):
    """→ [(part number, instance name, 3x4 matrix row by row in mm)], or None where the file is laid out in another way"""
    start = data.find(b"\x0fcatalogManager")
    if start < 0 or b"CATProdCont" not in data:
        return None
    again = data.find(b"\x0fcatalogManager", start + 1)
    d = data[:again] if again > 0 else data
    texts = _texts(d, start)
    heads = [m for m in HEAD.finditer(d, start)]
    out = []
    for m, after in zip(heads, [*(h.start() for h in heads[1:]), len(d)]):
        at = d.find(PLACE, m.end(), after)
        v = _numbers(d, at + 2, 12) if at >= 0 else None
        if v is None:
            continue
        name = _name(d, m.start(), texts)
        if not name or name.startswith((b"_", b"Cx_")):
            return None
        turn, move = np.array(v[:9]).reshape(3, 3).T, v[9:]
        if not np.allclose(turn @ turn.T, np.eye(3), atol=1e-6) or np.linalg.det(turn) < 0:
            return None
        i = re.search(rb"\x12\x01([\x02-\x7f])", d[m.end():at])
        own = d[m.end() + i.end():m.end() + i.end() + i[1][0] - 1] if i else name
        out.append((name.decode(), own.decode("utf-8", "replace"), [x for r, t in zip(turn, move) for x in (*map(float, r), float(t))]))
    return out or None
