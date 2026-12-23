"""Where the parts of a CATIA V5 assembly (CATProduct) stand.

cadmpeg does not read these files. Two layouts were worked out: that of 2002 (`_old`, from one assembly) and that of V5R21, 2011
(`_new`, from two). Others may well differ: everything is checked as it is read, and what does not fit is refused instead of guessed.
The file names no part files, only part numbers."""
import re
import struct

import numpy as np

SMALL = {0xE7: 1.0, 0xE8: 0.0, 0xE9: -1.0}
FIRST = 0x34  # the number of the first text, "catalogManager"
TEXT = re.compile(rb"[^\x00-\x1f\x7f]+")
GEOMETRY = re.compile(rb"[A-Z0-9.]{30,}")
PLACE = b"\x8d\x81"
HEAD = re.compile(rb"\xea[\s\S]{4}\x81\xfd\x82\x37\x80")
TABLE = b"\x0bASMPRODUCT"  # in the newer layout the texts stand in one table after the components, and this is the first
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


def _placed(name, own, v):
    """The entry of a component, or None where the numbers are no turn and a move"""
    turn, move = np.array(v[:9]).reshape(3, 3).T, v[9:]
    if not np.allclose(turn @ turn.T, np.eye(3), atol=1e-6) or np.linalg.det(turn) < 0:
        return None
    return name.decode("utf-8", "replace"), own.decode("utf-8", "replace"), [x for r, t in zip(turn, move) for x in (*map(float, r), float(t))]


def _number(n):
    """How a whole number stands in the newer layout"""
    if n < 0xC0:
        return bytes([n])
    return bytes([0xD0 | n >> 8, n & 0xFF]) if n < 0x1000 else b"\x80" + struct.pack("<I", n)


NUMBER = rb"([\x00-\xbf]|[\xd0-\xdf][\s\S]|\x80[\s\S]{4})"


def _value(b):
    return b[0] if len(b) == 1 else (b[0] & 0xF) << 8 | b[1] if len(b) == 2 else struct.unpack("<I", b[1:])[0]


def _table(d, i):
    """The texts of the table: a byte with the length and one more, or for a long one a zero and four bytes with the length"""
    out = []
    while 0 <= i < len(d) - 5:
        a, b = (i + 1, i + d[i]) if d[i] else (i + 5, i + 5 + struct.unpack_from("<I", d, i + 1)[0])
        if b > len(d) or not TEXT.fullmatch(d[a:b]):
            break
        out.append(d[a:b])
        i = b
    return out


def _new(d):
    """The layout of V5R21: texts are named by their number in the table"""
    end = d.find(TABLE)
    texts = _table(d, end)
    if b"_InstanceName" not in texts or b"_Position" not in texts:
        return None
    d = d[:end]
    for first in range(0x20, 0x60):  # the number of the first text depends on what stands before the table
        of = lambda b: texts[k] if 0 <= (k := _value(b) - first) < len(texts) else None
        kind, own, place = [re.escape(_number(first + texts.index(t))) for t in (TABLE[1:], b"_InstanceName", b"_Position")]
        heads = list(re.finditer(kind + NUMBER + rb"\xea[\s\S]{4}\x80", d))
        if len(heads) < 2 or not re.search(place + NUMBER + rb"\xe8\xf4\x07\x37" + PLACE, d):
            continue
        out = []
        for h, after in zip(heads[1:], [*(h.start() for h in heads[2:]), len(d)]):  # the first is the assembly itself
            part = d[h.end():after]
            i = re.search(own + NUMBER + rb"\xe8\xc0\x12\x37" + NUMBER + rb"\xfe", part)
            at = re.search(place + NUMBER + rb"\xe8\xf4\x07\x37" + PLACE, part)
            if at:
                v = _numbers(part, at.end(), 12)
            else:  # one that was never moved has no place of its own, only the assembly's (e9 f4 07 04) may follow it
                v = None if PLACE in part.replace(b"\xe9\xf4\x07\x04\x37" + PLACE, b"") else [1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0, 1.0, 0.0, 0.0, 0.0]
            name, called = of(h[1]), of(i[2]) if i else None
            got = _placed(name, called, v) if v and name and called and not name.startswith(b"_") else None
            if not got:
                return None
            out.append(got)
        return out
    return None


def read(data):
    """→ [(part number, instance name, 3x4 matrix row by row in mm)], or None where the file is laid out in another way"""
    return _old(data) or _new(data)


def _old(data):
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
        i = re.search(rb"\x12\x01([\x02-\x7f])", d[m.end():at])
        own = d[m.end() + i.end():m.end() + i.end() + i[1][0] - 1] if i else name
        got = _placed(name, own, v)
        if not got:
            return None
        out.append(got)
    return out or None
