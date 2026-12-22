// Drawings of other kinds as { entities, layers, notes }: PDF pages, SVG, points, plotter files.
import { CAP } from "./font";
import { uid } from "./geom";
import { loopsOf, strokeOf } from "./curvepath";

const NAMES = { "#000000": "SIYAH", "#ffffff": "BEYAZ", "#ff0000": "KIRMIZI", "#00ff00": "YESIL", "#0000ff": "MAVI" };
const layerFor = (map, prefix, c) => {
  const k = c.toLowerCase();
  if (!map.has(k)) map.set(k, { name: `${prefix}_${NAMES[k] || k.slice(1).toUpperCase()}`, color: k === "#000000" ? "#ffffff" : k, ltype: "Continuous", on: true, locked: false });
  return map.get(k).name;
};
const white = (c) => /^#f[a-f0-9]f[a-f0-9]f[a-f0-9]$/i.test(c || "");

export function fromPDF({ pages, more }, width) {
  const layers = new Map(), entities = [], notes = [];
  let ox = 0, pictures = 0;
  for (const pg of pages) {
    const at = (q) => q.map((v, i) => (i % 2 ? v : v + ox)), start = entities.length;
    for (const it of pg.items) {
      const P = it.p.map((p) => ({ s: at(p.s), segs: p.segs.map(at), z: p.z }));
      if (it.f && !white(it.f)) { const loops = loopsOf(P); if (loops.length) entities.push({ id: uid(), type: "hatch", layer: layerFor(layers, "PDF", it.f), color: "BYLAYER", pattern: "SOLID", loops }); }
      if (it.c && !white(it.c)) for (const p of P) entities.push(...strokeOf(p, { layer: layerFor(layers, "PDF", it.c), ...(it.w > 0.05 ? { lw: Math.round(it.w * 100) / 100 } : {}), ...(it.d ? { ltype: "Dashed" } : {}) }));
    }
    for (const t of pg.texts) {
      const h = t.size * CAP, w = width?.(t.t, h), wf = w > 0 && t.len > 0 ? Math.round((t.len / w) * 1000) / 1000 : 1;
      entities.push({ id: uid(), type: "text", layer: layerFor(layers, "PDF", t.c), color: "BYLAYER", p: [t.x + ox, t.y], h: Math.round(h * 1000) / 1000, rot: t.rot, text: t.t, ...(wf > 0.3 && wf < 3 && Math.abs(wf - 1) > 0.02 ? { wf } : {}) });
    }
    pictures += pg.pictures;
    if (entities.length > start || pg.pictures) ox += pg.w + 20;
  }
  if (pictures) notes.push(`${pictures} resim (PDF'teki resimler alınmaz; taranmış sayfa çizgiye çevrilemez)`);
  if (more) notes.push(`ilk ${pages.length} sayfadan sonrası`);
  return { entities, layers: [...layers.values()], notes };
}

const MM = { mm: 1, cm: 10, in: 25.4, pt: 25.4 / 72, pc: 25.4 / 6, px: 25.4 / 96, "": 25.4 / 96 };
// Millimetres of one unit of the file, from its width and view box
export function svgScale(root) {
  const m = /^\s*([\d.]+)\s*(mm|cm|in|pt|pc|px|)\s*$/i.exec(root?.getAttribute("width") || ""), vb = (root?.getAttribute("viewBox") || "").trim().split(/[\s,]+/).map(Number);
  if (m && vb.length === 4 && vb[2] > 0) return (+m[1] * MM[m[2].toLowerCase()]) / vb[2];
  return MM.px; // user units are pixels, 96 to the inch
}
export async function fromSVG(text) {
  const { SVGLoader } = await import("three/examples/jsm/loaders/SVGLoader.js");
  const root = new DOMParser().parseFromString(text, "image/svg+xml").documentElement;
  if (root.nodeName !== "svg") throw new Error("SVG dosyası değil");
  const k = svgScale(root), layers = new Map(), entities = [], P = (v) => [v.x * k, -v.y * k];
  for (const p of new SVGLoader().parse(text).paths) {
    const st = p.userData?.style || {}, stroke = st.stroke && st.stroke !== "none", fill = st.fill && st.fill !== "none" && st.fillOpacity !== 0;
    const paths = p.subPaths.map((sp) => {
      const segs = sp.curves.flatMap((c) => {
        if (c.isLineCurve) return [P(c.v2)];
        if (c.isCubicBezierCurve) return [[...P(c.v1), ...P(c.v2), ...P(c.v3)]];
        if (c.isQuadraticBezierCurve) { const a = P(c.v0), b = P(c.v1), e = P(c.v2); return [[a[0] + ((b[0] - a[0]) * 2) / 3, a[1] + ((b[1] - a[1]) * 2) / 3, e[0] + ((b[0] - e[0]) * 2) / 3, e[1] + ((b[1] - e[1]) * 2) / 3, ...e]]; }
        const n = 16, d = 1e-5; // an ellipse arc in short curves, by its points and directions
        return Array.from({ length: n }, (_, i) => {
          const t0 = i / n, t1 = (i + 1) / n, a = P(c.getPoint(t0)), b = P(c.getPoint(t1)), da = P(c.getPoint(t0 + d)), db = P(c.getPoint(t1 - d)), f = 1 / (3 * n * d);
          return [a[0] + (da[0] - a[0]) * f, a[1] + (da[1] - a[1]) * f, b[0] + (db[0] - b[0]) * f, b[1] + (db[1] - b[1]) * f, ...b];
        });
      });
      return sp.curves.length ? { s: P(sp.curves[0].getPoint(0)), segs, z: sp.autoClose } : null;
    }).filter(Boolean);
    const color = (c) => { const m = /^#([0-9a-f]{6})$/i.exec(c); return m ? c : `#${p.color.getHexString()}`; };
    // a filled shape without an outline keeps its outline: that is what can be cut or measured
    const col = color(stroke ? st.stroke : fill ? st.fill : "#000000");
    if (fill && stroke && !white(color(st.fill))) { const loops = loopsOf(paths); if (loops.length) entities.push({ id: uid(), type: "hatch", layer: layerFor(layers, "SVG", `#${p.color.getHexString()}`), color: "BYLAYER", pattern: "SOLID", loops }); }
    paths.forEach((q) => entities.push(...strokeOf(q, { layer: layerFor(layers, "SVG", col) })));
  }
  const texts = [...root.querySelectorAll("text")].filter((t) => t.textContent.trim());
  texts.forEach((t) => { // only plainly placed texts; the drawing programs write them so
    const n = (a) => parseFloat(t.getAttribute(a)) || 0, size = parseFloat(t.getAttribute("font-size") || /font-size:\s*([\d.]+)/.exec(t.getAttribute("style") || "")?.[1]) || 16;
    entities.push({ id: uid(), type: "text", layer: layerFor(layers, "SVG", /^#[0-9a-f]{6}$/i.test(t.getAttribute("fill")) ? t.getAttribute("fill") : "#000000"), color: "BYLAYER", p: [n("x") * k, -n("y") * k], h: size * k * CAP, rot: 0, text: t.textContent.trim() });
  });
  const turned = texts.filter((t) => t.closest("[transform]")).length;
  return { entities, layers: [...layers.values()], notes: turned ? [`${turned} metnin yeri (döndürülmüş ya da taşınmış)`] : [] };
}

// "x y z", "x;y;z" or "no,x,y,z,code" on every line
export function fromPoints(text) {
  const rows = text.split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !/^[#!/]/.test(l));
  const cut = rows.slice(0, 50), sep = cut.some((l) => l.includes(";")) ? /\s*;\s*/ : cut.some((l) => l.includes("\t")) ? /\t+/ : cut.every((l) => /,/.test(l) && !/\s/.test(l.replace(/,\s+/g, ","))) ? /\s*,\s*/ : /\s+/;
  const num = (s) => (/^[-+]?\d*[.,]?\d+(e[-+]?\d+)?$/i.test(s || "") || /^[-+]?\d+[.,]$/.test(s || "") ? parseFloat(s.replace(",", ".")) : NaN);
  const T = rows.map((l) => l.split(sep).map((s) => s.trim())), body = T.filter((r) => r.length > 1 && Number.isFinite(num(r[r.length - 1])) + Number.isFinite(num(r[1])) > 0);
  // a first column that counts the points, or names them, is not a coordinate
  const named = body.length > 0 && body.every((r) => r.length > 2 && Number.isFinite(num(r[1])) && Number.isFinite(num(r[2]))) && (body.some((r) => Number.isNaN(num(r[0]))) || (body[0].length > 3 && body.every((r, i) => !i || num(r[0]) === num(body[i - 1][0]) + 1)));
  const o = named ? 1 : 0, pts = body.map((r) => [num(r[o]), num(r[o + 1])]).filter((p) => p.every(Number.isFinite));
  if (!pts.length || pts.length < rows.length * 0.7) throw new Error("dosyada x y koordinatları bulunamadı (tablo eklemek için TABLEIMPORT komutunu kullanın)");
  return { entities: pts.map((p) => ({ id: uid(), type: "point", layer: "NOKTALAR", color: "BYLAYER", p })), layers: [{ name: "NOKTALAR", color: "#ffff00", ltype: "Continuous", on: true, locked: false }], notes: rows.length > pts.length ? [`${rows.length - pts.length} satır`] : [] };
}
