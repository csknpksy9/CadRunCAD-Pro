// Drawing sheet after ISO 5457 (sizes, frame, grid references), ISO 7200 (title block),
// ISO 5455 (scales) and ISO 5456-2 (projection symbol). All lengths are paper millimetres, y down.
import { bbox, boxOf, gctx, fmt } from "./geom";
import { layerOf, layerShown } from "./store";
import { textWidth, FONT, CAP } from "./font";

const SIZES = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189] };
export const PAPERS = Object.keys(SIZES);
export const SCALES = [50, 20, 10, 5, 2, 1, 1 / 2, 1 / 5, 1 / 10, 1 / 20, 1 / 50, 1 / 100, 1 / 200, 1 / 500, 1 / 1000, 1 / 2000, 1 / 5000, 1 / 10000];
export const scaleLabel = (s) => (s >= 1 ? `${fmt(s)}:1` : `1:${fmt(1 / s)}`);

export const TB_W = 180, TB_H = 40;
const PAD = 5;

// Title block fields: [key, label]. The first group is required by ISO 7200.
export const FIELDS = [
  ["owner", "Yasal sahip"], ["title", "Başlık"], ["number", "Belge no"], ["docType", "Belge türü"],
  ["creator", "Hazırlayan"], ["approver", "Onaylayan"], ["date", "Yayın tarihi"], ["sheetNo", "Sayfa"],
  ["subtitle", "Ek başlık"], ["dept", "Sorumlu bölüm"], ["ref", "Teknik referans"], ["status", "Belge durumu"],
  ["rev", "Rev."], ["lang", "Dil"], ["tol", "Genel tolerans"], ["material", "Malzeme"], ["mass", "Kütle"],
];
const DEFAULTS = { paper: "A3", orient: "landscape", projection: 1, mono: true, docType: "Teknik resim", sheetNo: "1/1", lang: "tr", rev: "A" };
// Page setup of the drawing with the differences of one layout; the scale stays open when none was chosen.
export const sheetFrom = (doc, own) => { const s = { ...DEFAULTS, ...doc.sheet, ...own }; return { ...s, title: s.title || doc.name || "" }; };
export const sheetOf = (doc) => { const s = sheetFrom(doc); return { ...s, scale: s.scale || fitScale(doc, s) }; };

export function sheetGeom({ paper, orient, size }) {
  const [a, b] = SIZES[paper] || SIZES.A3, [W, H] = paper === "Özel" && size ? size : orient === "portrait" ? [a, b] : [b, a];
  return { W, H, frame: { x: 20, y: 10, w: W - 30, h: H - 20 } };
}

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
  const { x, y, w, h } = sheetGeom(sheet).frame;
  return [
    { x: x + PAD, y: y + PAD, w: w - 2 * PAD, h: h - TB_H - 2 * PAD },
    { x: x + PAD, y: y + PAD, w: w - TB_W - 2 * PAD, h: h - 2 * PAD },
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

function drawTitleBlock(ctx, sheet) {
  const { frame: f } = sheetGeom(sheet), { rect, text } = pen(ctx);
  const X = f.x + f.w - TB_W, Y = f.y + f.h - TB_H;
  ctx.fillStyle = "#ffffff"; ctx.fillRect(X, Y, TB_W, TB_H); ctx.fillStyle = "#000000";
  const label = Object.fromEntries(FIELDS);
  const cell = (x, y, w, h, key, size = 2.5, value = sheet[key], name = label[key]) => {
    rect(THIN, X + x, Y + y, w, h);
    text(name, X + x + 1, Y + y + 2.6, 1.8, "left", w - 2);
    text(value, X + x + 1, Y + y + h - (size > 2.5 ? 1 : 1.4), size, "left", w - 2);
  };
  cell(0, 0, 60, 8, "tol"); cell(60, 0, 45, 8, "material"); cell(105, 0, 22, 8, "mass");
  cell(127, 0, 23, 8, "scale", 3.5, scaleLabel(sheet.scale), "Ölçek");
  rect(THIN, X + 150, Y, 30, 8); drawProjection(ctx, X + 158.5, Y + 4, 6, sheet.projection === 3);
  cell(0, 8, 40, 8, "dept"); cell(40, 8, 45, 8, "ref"); cell(85, 8, 47, 8, "creator"); cell(132, 8, 48, 8, "approver");
  cell(0, 16, 60, 24, "owner", 3.5);
  cell(60, 16, 60, 8, "docType"); cell(120, 16, 60, 8, "status");
  cell(60, 24, 60, 16, "title", 3.5, null);
  const sub = sheet.subtitle;
  text(sheet.title, X + 61, Y + (sub ? 33.5 : 36.5), 3.5, "left", 58); text(sub, X + 61, Y + 38.5, 2.5, "left", 58);
  cell(120, 24, 60, 8, "number", 3.5);
  cell(120, 32, 12, 8, "rev"); cell(132, 32, 24, 8, "date"); cell(156, 32, 10, 8, "lang"); cell(166, 32, 14, 8, "sheetNo");
  rect(THICK, X, Y, TB_W, TB_H);
}

export function drawSheetFurniture(ctx, sheet) { if (sheet.frame === false) return; drawFrame(ctx, sheet); drawTitleBlock(ctx, sheet); }
