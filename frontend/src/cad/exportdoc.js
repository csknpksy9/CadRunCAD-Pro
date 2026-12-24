// The drawing as the DXF/DWG writer of the server needs it: every object with its real size in the drawing, plus the drawn
// shape (`geo`) of dimensions, symbols, leaders and tables, which other programs show from a block.
import { bakeDyn } from "./dyn";
import { eff, gctx, hatchFamilies, isClosed, polar, ang, norm, sub, samplePts } from "./geom";
import { explodeEnt } from "./modify";
import { splineNurbs } from "./nurbs";
import { pack, layoutsOf, layoutEnts, layoutSheet } from "./spaces";
import { drawSheetFurniture, sheetGeom } from "./sheet";
import { activeVp } from "./spaces";
import { isAnno } from "./symbols";
import { chamferText, linearDir } from "./dims";
import { CAP } from "./font";

const slim = (e) => { const o = {}; for (const [k, v] of Object.entries(e)) if (v !== undefined && !["type", "color", "bulges"].includes(k)) o[k] = v; return o; };
const parts = (e) => explodeEnt(e).map((p) => { const { id, ...x } = p; return x; });

function shape(ent) {
  const e = eff(ent), base = { ...e, own: undefined };
  switch (e.type) {
    case "text": return { ...base, own: { h: ent.h, anno: ent.anno, text: ent.text, rich: ent.rich, wrap: ent.wrap, eh: e.h, shown: e.text } };
    case "spline": { const n = splineNurbs(e); return { ...base, pts: undefined, ...n, closed: isClosed(e), own: ent.pts && ent.pts.length < 200 ? { pts: ent.pts, closed: ent.closed } : null }; }
    case "hatch": return { ...base, fam: e.pattern === "SOLID" ? [] : hatchFamilies(e), own: { pattern: ent.pattern, scale: ent.scale, angle: ent.angle, anno: ent.anno, pat: ent.pat, org: ent.org, grad: ent.grad } };
    case "dim": return { ...base, ...(e.ch && !e.text ? { lab: chamferText(e) } : {}), geo: parts(ent), own: slim(ent), dir: e.kind === "linear" ? linearDir(e) : e.kind === "aligned" ? norm(sub(e.p2, e.p1)) : undefined, tip: e.r != null ? polar(e.c, e.r, ang(e.c, e.off)) : undefined };
    case "image": { const q = pictures.get(e.src); return { ...base, src: undefined, own: null, file: q?.name || e.file, px: q?.px || e.px }; }
    case "table": return { ...base, geo: parts(ent), own: slim(ent) };
    default: return isAnno(e) ? { ...base, geo: parts(ent), own: slim(ent) } : e;
  }
}

// Records what is drawn as lines, filled areas and texts (y upwards, in millimetres)
class Recorder {
  constructor(H) { this.H = H; this.out = []; this.path = []; Object.assign(this, { lineWidth: 0.25, font: "3px x", textAlign: "left" }); this.m = [1, 0, 0, 1, 0, 0]; this.stack = []; }
  save() { this.stack.push([this.m, this.lineWidth, this.font, this.textAlign]); }
  restore() { [this.m, this.lineWidth, this.font, this.textAlign] = this.stack.pop(); }
  translate(x, y) { const m = this.m; this.m = [m[0], m[1], m[2], m[3], m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  rotate(a) { const m = this.m, c = Math.cos(a), s = Math.sin(a); this.m = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[4], m[5]]; }
  P(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], this.H - (m[1] * x + m[3] * y + m[5])]; }
  picture(src, x, y, w, h, { w: W, h: H }) { const q = pictures.get(src); this.out.push({ type: "image", p: [x, this.H - y - h], w, h, rot: 0, file: q?.name || "logo.png", px: q?.px || [W, H] }); }
  setLineDash() {} clip() {}
  beginPath() { this.path = []; }
  moveTo(x, y) { this.path.push([this.P(x, y)]); }
  lineTo(x, y) { this.path.length ? this.path[this.path.length - 1].push(this.P(x, y)) : this.moveTo(x, y); }
  closePath() { const l = this.path[this.path.length - 1]; if (l) l.push(l[0]); }
  rect(x, y, w, h) { this.moveTo(x, y); this.lineTo(x + w, y); this.lineTo(x + w, y + h); this.lineTo(x, y + h); this.closePath(); }
  arc(x, y, r, a0, a1) { const c = this.P(x, y); if (Math.abs(a1 - a0) > 6.28) this.path.push({ c, r }); else for (let i = 0; i <= 24; i++) { const a = a0 + ((a1 - a0) * i) / 24; i || !this.path.length ? this[i ? "lineTo" : "moveTo"](x + r * Math.cos(a), y + r * Math.sin(a)) : this.lineTo(x + r * Math.cos(a), y + r * Math.sin(a)); } }
  stroke() { for (const l of this.path) this.out.push(l.c ? { type: "circle", ...l, lw: this.lineWidth } : { type: "polyline", pts: l, lw: this.lineWidth }); }
  strokeRect(...a) { this.beginPath(); this.rect(...a); this.stroke(); }
  fill() { const loops = this.path.map((l) => (l.c ? samplePts({ type: "circle", ...l }) : l)).filter((l) => l.length > 2); if (loops.length) this.out.push({ type: "hatch", pattern: "SOLID", fam: [], loops }); }
  fillRect(...a) { this.beginPath(); this.rect(...a); this.fill(); }
  fillText(s, x, y) { if (String(s).trim()) this.out.push({ type: "text", text: String(s), p: this.P(x, y), h: parseFloat(this.font) * CAP, rot: Math.atan2(-this.m[1], this.m[0]), align: this.textAlign }); }
}
function furniture(sheet) {
  const r = new Recorder(sheetGeom(sheet).H);
  drawSheetFurniture(r, sheet);
  return r.out.map((e) => ({ layer: "0", color: "#ffffff", ...e }));
}

let pictures = new Map();
// pics: what is known of the pictures of the drawing, by their data: { name, px: [width, height] }
export function exportDoc(open, pics = new Map()) {
  pictures = pics;
  const doc = bakeDyn(pack(open)), keep = gctx.anno, vp = activeVp(open), anno = 1 / (vp?.scale || doc.sheet?.scale || layoutSheet(doc).scale || 1);
  try {
    gctx.anno = doc.sheet?.scale ? 1 / doc.sheet.scale : doc.entities.some((e) => e.anno) ? anno : 1;
    const entities = doc.entities.map(shape), model = gctx.anno, blocks = {};
    for (const [n, b] of Object.entries(doc.blocks || {})) blocks[n] = { base: b.base, xref: b.xref, entities: b.entities.map(shape) };
    gctx.anno = 1;
    // the data of a logo is too long for what a layout can carry in these files: it goes beside them, once
    const logos = [], light = (s) => { if (!s?.logo?.src) return s; let i = logos.indexOf(s.logo.src); if (i < 0) i = logos.push(s.logo.src) - 1; return { ...s, logo: { ...s.logo, src: i } }; };
    const layouts = layoutsOf(doc).map((l) => { const sheet = layoutSheet(doc, l), { W, H } = sheetGeom(sheet); return { id: l.id, name: l.name, W, H, sheet: light(l.sheet), scale: sheet.scale, furniture: furniture(sheet), entities: layoutEnts(doc, l, sheet).map(shape) }; });
    const { settings, dimstyles, styles, curStyle, curDim, layerStates, views, ucs, ucsNames, limits, name } = doc, sheet = light(doc.sheet);
    return { name, anno: model, layers: doc.layers, ltypes: doc.ltypes || {}, currentLayer: doc.currentLayer, styles: styles || {}, settings, entities, blocks, layouts, extra: { settings, sheet, dimstyles, styles, curStyle, curDim, layerStates, views, ucs, ucsNames, limits, ...(logos.length ? { logos } : {}) } };
  } finally { gctx.anno = keep; }
}
