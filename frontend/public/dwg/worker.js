// Converts between DWG and DXF with the program in dwg/ (Rust, compiled to WebAssembly), away from the drawing screen.
onmessage = async ({ data: { url, bytes, toDwg } }) => {
  try {
    const r = await fetch(url);
    if (!r.ok) throw new Error(`DWG çeviricisi yüklenemedi (${r.status})`);
    const { instance } = await WebAssembly.instantiate(await r.arrayBuffer(), {});
    const { memory, alloc, convert } = instance.exports, p = alloc(bytes.length);
    new Uint8Array(memory.buffer, p, bytes.length).set(bytes);
    const o = convert(p, bytes.length, toDwg ? 1 : 0) >>> 0, [ok, n] = new Uint32Array(memory.buffer.slice(o, o + 8));
    const out = new Uint8Array(memory.buffer, o + 8, n).slice();
    if (ok) postMessage({ out }, [out.buffer]);
    else postMessage({ error: new TextDecoder().decode(out) });
  } catch (e) {
    postMessage({ error: e instanceof WebAssembly.RuntimeError ? "dosyanın yapısı çözülemedi" : e.message });
  }
};
