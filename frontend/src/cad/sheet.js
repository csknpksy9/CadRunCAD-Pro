// Drawing sheet after ISO 5457 (sizes, frame, grid references), ISO 7200 (title block),
// ISO 5455 (scales) and ISO 5456-2 (projection symbol). All lengths are paper millimetres, y down.
import { bbox, boxOf, gctx, fmt } from "./geom";
import { layerOf, layerShown } from "./store";
import { textWidth, FONT, CAP } from "./font";
import { FIELDS, LABELS, sizeOf, tbOf } from "./titleblock";
import { pictureOf } from "./pictures";
import { drawTemplate } from "./sheettpl";
import { tr } from "@/i18n";

export { FIELDS };

const SIZES = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] };
export const PAPERS = Object.keys(SIZES);
export const SCALES = [50, 20, 10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000, 1 / 2000, 1 / 5000, 1 / 10000];
export const scaleLabel = (s) => (s >= 1 ? `${fmt(s)}:1` : `1:${fmt(1 / s)}`);

const PAD = 5;

const DEFAULTS = { paper: "A3", orient: "landscape", projection: 1, mono: true, docType: "Teknik resim", sheetNo: "1/1", lang: "tr", rev: "A" };
// Page setup of the drawing with the differences of one layout; the scale stays open when none was chosen.
export const sheetFrom = (doc, own) => { const s = { ...DEFAULTS, ...doc.sheet, ...own }; return { ...s, title: s.title || doc.name || "" }; };
export const sheetOf = (doc) => { const s = sheetFrom(doc); return { ...s, scale: s.scale || fitScale(doc, s) }; };

export function sheetGeom({ paper, orient, size, tpl }) {
  if (tpl) return { W: tpl.W, H: tpl.H, frame: tpl.frame }; // a template of the person's own has its paper
  const [a, b] = SIZES[paper] || SIZES.A3, [W, H] = paper === "Özel" && size ? size : orient === "portrait" ? [a, b] : [b, a];
  return { W, H, frame: { x: 20, y: 10, w: W - 30, h: H - 20 } };
}

// The title block on the sheet: its layout and its upper left corner
export function titleBlock(sheet) { if (sheet.tpl) return { tb: null, ...sheet.tpl.tb }; const { frame: f } = sheetGeom(sheet), tb = tbOf(sheet, f); return { tb, x: f.x + f.w - tb.w, y: f.y + f.h - tb.h, w: tb.w, h: tb.h }; }

export const visibleEnts = (doc) => (doc.model || doc.entities).filter((e) => !e.hid && layerShown(layerOf(doc, e.layer)));

const EMPTY = [Infinity, Infinity, -Infinity, -Infinity], ok = (a, b) => Math.abs(a) < 1e7 && Math.abs(b) < 1e7;
const around = (ents, from) => ents.reduce((r, e) => {
  const b = boxOf(e);
  if (ok(b[0], b[1])) { r[0] = Math.min(r[0], b[0]); r[1] = Math.min(r[1], b[1]); r[2] = Math.max(r[2], b[0]); r[3] = Math.max(r[3], b[1]); }
  if (ok(b[2], b[3])) { r[0] = Math.min(r[0], b[2]); r[1] = Math.min(r[1], b[3]); r[2] = Math.max(r[2], b[2]); r[3] = Math.max(r[3], b[3]); }
  return r;
}, [...from]);
// The page setup asks for the extents at many scales: only what is sized on paper is measured again each time.
const splits = new WeakMap();
function split(doc) {
  const src = doc.model || doc.entities, was = splits.get(src);
  if (was?.layers === doc.layers) return was;
  const all = visibleEnts(doc), finite = all.filter((e) => e.type !== "xline" && e.type !== "ray"), ents = finite.length ? finite : all;
  const now = { layers: doc.layers, fixed: around(ents.filter((e) => !e.anno && e.type !== "insert"), EMPTY), sized: ents.filter((e) => e.anno || e.type === "insert") };
  splits.set(src, now);
  return now;
}

// Drawing extents in model units when annotations are sized for `scale`.
export function extentsAt(doc, scale) {
  const keep = gctx.anno;
  gctx.anno = 1 / scale;
  try {
    const { fixed, sized } = split(doc), b = around(sized, fixed);
    return b[0] <= b[2] ? [...b] : [0, 0, 100, 100];
  } finally { gctx.anno = keep; }
}

// Free rectangles beside the title block, then the whole frame as a last resort.
export function freeAreas(sheet) {
  const { x, y, w, h } = sheetGeom(sheet).frame, tb = titleBlock(sheet);
  return [
    { x: x + PAD, y: y + PAD, w: w - 2 * PAD, h: h - tb.h - 2 * PAD },
    { x: x + PAD, y: y + PAD, w: w - tb.w - 2 * PAD, h: h - 2 * PAD },
  ].filter((a) => a.w > 20 && a.h > 20);
}
const fits = (a, b, s) => (b[2] - b[0]) * s <= a.w + 1e-6 && (b[3] - b[1]) * s <= a.h + 1e-6;

export function fitScale(doc, sheet) {
  const A = freeAreas(sheet);
  return SCALES.find((s) => { const b = extentsAt(doc, s); return A.some((a) => fits(a, b, s)); }) || SCALES[SCALES.length - 1];
}

export function placement(doc, sheet) {
  const b = extentsAt(doc, sheet.scale), A = freeAreas(sheet), a = A.find((r) => fits(r, b, sheet.scale));
  const { x, y, w, h } = sheetGeom(sheet).frame;
  return { ext: b, area: a || { x, y, w, h }, fits: !!a };
}

const THICK = 0.7, MID = 0.35, THIN = 0.25;

function pen(ctx) {
  ctx.strokeStyle = "#000000"; ctx.fillStyle = "#000000"; ctx.lineCap = "butt"; ctx.setLineDash([]);
  const line = (w, ...pts) => { ctx.lineWidth = w; ctx.beginPath(); pts.forEach((p, i) => (i ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke(); };
  const rect = (w, x, y, W, H) => { ctx.lineWidth = w; ctx.strokeRect(x, y, W, H); };
  const text = (s, x, y, h, align = "left", max = Infinity) => {
    if (s == null || s === "") return;
    const k = Math.min(h, (h * max) / textWidth(s, h));
    ctx.font = `${k / CAP}px ${FONT}`; ctx.textAlign = align; ctx.textBaseline = "alphabetic";
    ctx.fillText(String(s), x, y);
  };
  return { line, rect, text };
}

function drawFrame(ctx, sheet) {
  const { W, H, frame: f } = sheetGeom(sheet), { line, rect, text } = pen(ctx);
  rect(THICK, f.x, f.y, f.w, f.h);
  const o = { x0: f.x - 5, y0: f.y - 5, x1: f.x + f.w + 5, y1: f.y + f.h + 5 };
  rect(MID, o.x0, o.y0, o.x1 - o.x0, o.y1 - o.y0);
  // centring marks on the symmetry axes of the trimmed sheet
  line(THICK, [W / 2, o.y0], [W / 2, f.y + 5]); line(THICK, [W / 2, o.y1], [W / 2, f.y + f.h - 5]);
  line(THICK, [o.x0, H / 2], [f.x + 5, H / 2]); line(THICK, [o.x1, H / 2], [f.x + f.w - 5, H / 2]);
  // 50 mm grid reference fields counted from the axes; A4 carries them on the top and right only
  const small = sheet.paper === "A4";
  const zones = (L, a, b, mark, label) => {
    const n = 2 * Math.round(L / 100);
    const at = (i) => (i === 0 ? a : i === n ? b : L / 2 + (i - n / 2) * 50);
    for (let i = 0; i < n; i++) { if (i) mark(at(i)); label((at(i) + at(i + 1)) / 2, i); }
  };
  const abc = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  zones(W, f.x, f.x + f.w, (x) => { line(MID, [x, o.y0], [x, f.y]); if (!small) line(MID, [x, f.y + f.h], [x, o.y1]); },
    (x, i) => { text(i + 1, x, f.y - 0.75, 3.5, "center"); if (!small) text(i + 1, x, o.y1 - 0.75, 3.5, "center"); });
  zones(H, f.y, f.y + f.h, (y) => { line(MID, [f.x + f.w, y], [o.x1, y]); if (!small) line(MID, [o.x0, y], [f.x, y]); },
    (y, i) => { text(abc[i], o.x1 - 2.5, y + 1.75, 3.5, "center"); if (!small) text(abc[i], o.x0 + 2.5, y + 1.75, 3.5, "center"); });
}

function drawProjection(ctx, x, y, h, third) {
  const { line } = pen(ctx), d = h / 2;
  const cone = (cx) => { line(MID, [cx - d, y - d / 2], [cx + d, y - d], [cx + d, y + d], [cx - d, y + d / 2], [cx - d, y - d / 2]); ctx.setLineDash([3, 0.6, 0.4, 0.6]); line(0.18, [cx - d - 1, y], [cx + d + 1, y]); ctx.setLineDash([]); };
  const rings = (cx) => {
    ctx.lineWidth = MID;
    for (const r of [d / 2, d]) { ctx.beginPath(); ctx.arc(cx, y, r, 0, Math.PI * 2); ctx.stroke(); }
    ctx.setLineDash([3, 0.6, 0.4, 0.6]); line(0.18, [cx - d - 1, y], [cx + d + 1, y]); line(0.18, [cx, y - d - 1], [cx, y + d + 1]); ctx.setLineDash([]);
  };
  (third ? rings : cone)(x); (third ? cone : rings)(x + 2 * h);
}

const linesOf = (s) => String(s ?? "").split("\n").map((l) => l.trim()).filter(Boolean);
// A picture as large as its box allows, from the left or in the middle
function drawLogo(ctx, logo, x, y, w, h, middle) {
  const k = Math.min(w / logo.w, h / logo.h), W = logo.w * k, H = logo.h * k, X = middle ? x + (w - W) / 2 : x, Y = y + (h - H) / 2;
  if (!(k > 0)) return;
  if (ctx.picture) return ctx.picture(logo.src, X, Y, W, H, logo);
  const img = pictureOf(logo.src);
  if (!img) return;
  ctx.save(); ctx.translate(X, Y); ctx.transform(W / img.naturalWidth, 0, 0, H / img.naturalHeight, 0, 0); ctx.drawImage(img, 0, 0); ctx.restore();
}
export function drawTitleBlock(ctx, sheet, { tb, x: X, y: Y } = titleBlock(sheet)) {
  const { rect, text } = pen(ctx), shows = (k) => tb.cells.some((c) => c.key === k);
  ctx.fillStyle = "#ffffff"; ctx.fillRect(X, Y, tb.w, tb.h); ctx.fillStyle = "#000000";
  const value = ({ key, text: t }) => (key === "text" ? t : key === "scale" ? sheet.scale && scaleLabel(sheet.scale) : key === "paper" ? sheet.paper : sheet[key]);
  for (const c of tb.cells) {
    const x = X + c.x, y = Y + c.y, { w, h, key } = c, size = sizeOf(c), name = tr(c.label ?? LABELS[key] ?? ""), low = size > 2.5 ? 1 : 1.4;
    rect(THIN, x, y, w, h);
    if (key === "logo") { if (sheet.logo) drawLogo(ctx, sheet.logo, x + 1, y + 1, w - 2, h - 2, true); else text(name, x + 1, y + 2.6, 1.8, "left", w - 2); continue; }
    if (key === "projection") { const d = Math.min(6, h - 2, (w - 3) / 3); drawProjection(ctx, x + w / 2 - d - 0.5, y + h / 2, d, sheet.projection === 3); continue; }
    if (name && h < 6.8) { // a low cell has its name beside the value
      const a = Math.min(textWidth(name, 1.8), w * 0.45), s = Math.min(size, h - 1.4);
      text(name, x + 1, y + h / 2 + 0.9, 1.8, "left", a); text(linesOf(value(c)).join(", "), x + 2.5 + a, y + h / 2 + s / 2, s, "left", w - a - 3.5);
      continue;
    }
    text(name, x + 1, y + 2.6, 1.8, "left", w - 2);
    if (key === "owner" && ((sheet.logo && !shows("logo")) || (sheet.company && !shows("company")))) {
      // logo on the left, name and details of the company beside it
      const top = name ? 3.8 : 1, logo = !shows("logo") && sheet.logo, L = shows("company") ? [] : linesOf(sheet.company), own = linesOf(sheet.owner), room = h - top - 1;
      const lw = logo ? Math.min((logo.w / logo.h) * room, own.length || L.length ? w * 0.42 : w - 2) : 0, tx = x + 1 + (logo ? lw + 1.5 : 0), tw = x + w - 1 - tx;
      if (logo) drawLogo(ctx, logo, x + 1, y + top, lw, room);
      const R = [...own.map((t) => [t, size]), ...L.map((t) => [t, 2.1])], need = R.reduce((n, [, s]) => n + s * 1.5, 0), k = Math.min(1, room / need);
      let at = y + h - 1;
      for (const [t, s] of [...R].reverse()) { text(t, tx, at - 0.3 * s * k, s * k, "left", tw); at -= s * 1.5 * k; }
      continue;
    }
    const main = linesOf(value(c)), under = key === "title" ? linesOf(sheet.subtitle) : [], foot = key === "title" && h >= 12 ? (under.length ? 1.5 : 3.5) : low, R = [...main.map((t) => [t, size]), ...under.map((t) => [t, size * 0.72])], room = h - (name ? 3.2 : 0.6) - foot;
    const need = R.reduce((n, [, s], i) => n + (i ? s * 1.45 : s), 0), k = Math.min(1, room / (need || 1));
    let at = y + h - foot;
    R.reverse().forEach(([t, s]) => { text(t, x + 1, at, s * k, "left", w - 2); at -= s * 1.45 * k; });
  }
  rect(THICK, X, Y, tb.w, tb.h);
}

function drawOwn(ctx, sheet) {
  const { logo, sign } = sheet.tpl;
  drawTemplate(ctx, sheet, sheet.scale && scaleLabel(sheet.scale));
  if (sign) drawProjection(ctx, sign.x, sign.y, sign.d, sheet.projection === 3);
  if (logo && sheet.logo) drawLogo(ctx, sheet.logo, logo.x, logo.y, logo.w, logo.h, true);
}
export function drawSheetFurniture(ctx, sheet) { if (sheet.frame === false) return; if (sheet.tpl) return drawOwn(ctx, sheet); drawFrame(ctx, sheet); drawTitleBlock(ctx, sheet); }
