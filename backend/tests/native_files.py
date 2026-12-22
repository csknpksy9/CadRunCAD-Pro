"""Assembly files in the layout of SolidWorks and NX, small enough to write by hand."""
import struct
import zlib

IDENTITY = "1 0 0 0 0 1 0 0 0 0 1 0 0 0 0 1"


def _block(name, data):
    c = zlib.compressobj(wbits=-15)
    packed = c.compress(data) + c.flush()
    name = bytes((b << 4 | b >> 4) & 255 for b in name.encode())
    return b"\x14\0\x06\0\x08\0" + struct.pack("<5I", 0x43, zlib.crc32(data), len(packed), len(data), len(name)) + name + packed


def sldasm(files, refs, subs=(), inside=()):
    """files: { id: path }; refs: [(name, file id, transform in metres for row vectors, more attributes)]; subs: [(file id, refs)]; inside: [(name, bytes)], parts kept in the assembly itself"""
    n = iter(range(1000, 2000))

    def references(l):
        return "".join(f'<swReference id="{next(n)}" swName="{a}" swReferenceNumber="1" swModelRef="{100 + f}" swSuppressed="NO" swHidden="NO" swIsVirtualComponent="NO" swTransform="{t}" />'.replace('swSuppressed="NO"', more or 'swSuppressed="NO"') for a, f, t, more in l)

    inner = dict(subs)
    models = "".join(f'<swModel id="{100 + i}" swName="m{i}" swConfigurationName="Default" swFileRef="{i}">{references(inner.get(i, []))}</swModel>' for i in files)
    head = "".join(f'<swFile id="{i}" swDocType="{"ASSEMBLY" if p.lower().endswith("sldasm") else "PART"}" swPath="{p}"/>' for i, p in files.items())
    xml = f'''<?xml version="1.0" encoding="UTF-8"?>
<swSolidWorks xmlns="http://www.solidworks.com/sw2003/schema" swVersion="17000"><swHeader><swFile id="1" swDocType="ASSEMBLY" swPath="C:\\is\\Montaj.SLDASM"/>{head}</swHeader>
<swModelList>{models}<swModel id="2" swName="Montaj" swConfigurationName="Default" swFileRef="1">{references(refs)}</swModel></swModelList>
<swConfigurationList><swConfiguration id="3" swName="Default" swMostRecentConfiguration="YES" swModelRef="2"/></swConfigurationList></swSolidWorks>'''.encode()
    return struct.pack("<I", 1) + struct.pack(">I", 4) + _block("swXmlContents/COMPINSTANCETREE", xml) + b"".join(_block(f"ImportedComp/{n}", d) for n, d in inside)


def _splmsstr(entries):
    out = bytearray(b"SPLMSSTR\x06" + bytes(16) + b"HEADER" + struct.pack("<I", len(entries)))
    spans = []
    for name, _ in entries:
        out += struct.pack("<I", len(name)) + name.encode()
        spans.append(len(out))
        out += bytes(16)
    for (_, data), at in zip(entries, spans):
        out[at:at + 16] = struct.pack("<QQ", len(out), len(data))
        out += data
    out[0x11:0x17] = struct.pack("<Q", len(out))[:6]
    return bytes(out + b"FOOTER" + bytes(8))


def _text(tag, s):
    return bytes([tag, len(s) + 2]) + s.encode() + b"\0"


def nx_assembly(part, places):
    """places: where the part of that name stands, each [x, y, z] in mm"""
    uid = "01234567-89ab-cdef-0123-456789abcdef"
    b = bytes([1, 2, 0x42, 0, 1, 2]) + _text(4, "MODEL") + bytes([1, 3, 0, 0, 1, 3]) + b"99" + bytes([1, 2, 255, 255, 255, 255, 1, 2]) + _text(4, part)
    b += bytes([1, 3, 1, 1, 1, 2, 3, 38]) + uid.encode() + b"\0" + bytes([1, 3, 1, 1])
    frames = b""
    for at in places:
        frames += b"\x45\x01\x04\x01"
        for r, v in enumerate(at):
            atom = bytearray(struct.pack(">d", 4 * v) if v else b"\x10")
            atom[0] -= 0x10
            frames += bytes(r == c for c in range(3)) + atom
        frames += bytes([0, 0, 0, 1, 1, 0xF0, 0, 0, 0]) + _text(3, "instance") + _text(3, uid)
    return _splmsstr([("/Root/UG_PART/UG_PART", frames), ("/Root/FastLoad/Structure", b"\xff" * 4 + bytes(4) + struct.pack(">I", len(b)) + b)])
