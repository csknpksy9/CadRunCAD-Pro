// 2D geometry kernel: entity sampling, hit-testing, transforms, intersections, snaps.
import { partsOf } from "./dyn";
import { styledWidth } from "./font";
import { linearDir } from "./dims";
import { annoGeom, isAnno, arrowPoly } from "./symbols";
import { layoutRich } from "./richtext";
import { nurbsPts, splineNurbs, ellipseAt, ellipseOpen, ellipseEnd, curveOf, curveParam, curveLength } from "./nurbs";
import { vpOutline } from "./spaces";
import PATTERNS from "./patterns.json";

export const EPS = 1e-9;
export const TAU = Math.PI * 2;
export const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
export const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
export const mul = (a, s) => [a[0] * s, a[1] * s];
export const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
export const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
export const len = (a) => Math.hypot(a[0], a[1]);
export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l]; };
export const perp = (a) => [-a[1], a[0]];
export const mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
export const ang = (a, b) => Math.atan2(b[1] - a[1], b[0] - a[0]);
export const polar = (c, r, a) => [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)];
export const normA = (a) => ((a % TAU) + TAU) % TAU;
export const span = (a0, a1) => { const s = normA(a1 - a0); return s < EPS ? TAU : s; };
export const angleIn = (a, a0, a1) => normA(a - a0) <= span(a0, a1) + 1e-9;
export const deg = (r) => (r * 180) / Math.PI;
export const rad = (d) => (d * Math.PI) / 180;
export const fmt = (v, d = 4) => (Math.abs(v) < 1e-10 ? 0 : +v.toFixed(d)).toString();

// Document context (set by the store on every document change): block definitions, `anno` = model units per
// paper millimetre at the drawing scale (10 at 1:10), and the decimal sign and precision of dimensions.
export const gctx = { blocks: {}, anno: 1, dec: ",", prec: 2, styles: {}, dimstyles: {}, field: null, stamp: 0 };
// Annotative entities store paper sizes; eff() returns them sized for the model at the current scale.
const ANNO_KEYS = ["h", "th", "cw", "rh", "scale", "exo", "exe"];
export const wrapText = (e) => (e.wrap ? wrapped(e.text, e.h, e.wrap, styleOf(e)) : e.text);
const effCache = new WeakMap();
const live = (e) => (e.type === "text" ? e.wrap || e.rich || String(e.text).includes("%<") : e.ds && gctx.dimstyles[e.ds]);
export const styleOf = (e) => (e.font ? { ...gctx.styles[e.st], font: e.font } : gctx.styles[e.st] || {});
// Breaks the lines of a paragraph text at its width.
function wrapped(s, h, w, st) {
  return s.split("\n").map((l) => l.split(" ").reduce((o, word) => { const t = o.length ? `${o[o.length - 1]} ${word}` : word; if (o.length && styledWidth(t, h, st) > w) o.push(word); else if (o.length) o[o.length - 1] = t; else o.push(t); return o; }, []).join("\n")).join("\n");
}
// Besides sizing, eff() applies the dimension style and fills in the fields and line breaks of a text.
export function eff(e) {
  const own = live(e);
  if (!own && (!e.anno || gctx.anno === 1)) return e;
  const hit = effCache.get(e), stamp = own ? gctx.stamp : 0;
  if (hit && hit.k === gctx.anno && hit.stamp === stamp) return hit.n;
  const n = { ...(own && e.type !== "text" ? own : {}), ...(own ? Object.fromEntries(Object.entries(e).filter(([, v]) => v !== undefined)) : e), anno: false, ds: undefined };
  if (e.anno) for (const k of ANNO_KEYS) if (n[k]) n[k] *= gctx.anno;
  if (own && e.type === "text") {
    n.text = String(e.text).replace(/%<(.*?)>%/g, (_, f) => gctx.field?.(f) ?? "####");
    if (e.rich) n.hk = e.anno ? gctx.anno : 1;
    else if (e.wrap) { n.text = wrapped(n.text, n.h, e.wrap, styleOf(e)); n.wrap = undefined; }
  }
  if (e.cws && e.anno) n.cws = e.cws.map((w) => w * gctx.anno);
  effCache.set(e, { k: gctx.anno, stamp, n });
  return n;
}
export const mMul = (m1, m2) => [m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1], m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3], m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5]];
const expCache = new WeakMap();
// From the definition of a block to where the insert stands
export const insertMatrix = (e, b) => { const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx ?? 1, sy = e.sy ?? 1; return mMul([co * sx, si * sx, -si * sy, co * sy, e.p[0], e.p[1]], [1, 0, 0, 1, -b.base[0], -b.base[1]]); };
export function expandInsert(e) {
  const b = gctx.blocks?.[e.name];
  if (!b) return [];
  const hit = expCache.get(e);
  if (hit && hit.b === b && hit.all === gctx.blocks) return hit.list;
  const sx = e.sx ?? 1, sy = e.sy ?? 1, m = insertMatrix(e, b);
  const even = Math.abs(Math.abs(sx) - Math.abs(sy)) < 1e-9 * Math.abs(sx);
  const parts = partsOf(b, e).flatMap((c) => {
    if (c.type === "attdef") { // shows the value given to this insert
      const text = e.attrs?.[c.tag] ?? c.def ?? "";
      return c.inv || !String(text).trim() ? [] : [{ ...c, type: "text", text }];
    }
    return c.type === "insert" && !even ? expandInsert(c) : [c]; // unequal scaling reaches the parts of nested blocks
  });
  const list = parts.map((c) => {
    const t = transform(c, m);
    const byBlock = c.layer === "0" || !c.layer;
    return { ...t, id: `${e.id}:${c.id}`, layer: byBlock ? e.layer : c.layer, color: c.color === "BYBLOCK" ? e.color : c.color };
  });
  expCache.set(e, { b, all: gctx.blocks, list });
  return list;
}
// Left edge of column j; `cws` holds individual column widths where a table has them.
export const colX = (e, j) => (e.cws ? e.cws.slice(0, j).reduce((a, b) => a + b, 0) : e.cw * j);
export function tableLines(ent) {
  const e = eff(ent), W = colX(e, e.cols), H = e.rh * e.rows, out = [];
  for (let i = 0; i <= e.rows; i++) out.push([[e.p[0], e.p[1] - i * e.rh], [e.p[0] + W, e.p[1] - i * e.rh]]);
  for (let j = 0; j <= e.cols; j++) out.push([[e.p[0] + colX(e, j), e.p[1]], [e.p[0] + colX(e, j), e.p[1] - H]]);
  return out;
}
// Cell texts as { s, p } with p the centre of the baseline.
export const tableTexts = (ent) => { const e = eff(ent); return (e.cells || []).flatMap((row, i) => row.map((s, j) => ({ s, p: [e.p[0] + (colX(e, j) + colX(e, j + 1)) / 2, e.p[1] - (i + 0.5) * e.rh - e.h / 2] })).filter((t) => t.s)); };

let _id = Date.now() % 100000;
export const uid = (p = "e") => `${p}${(_id++).toString(36)}${Math.random().toString(36).slice(2, 5)}`;

export function circleFrom3(a, b, c) {
  const d = 2 * (a[0] * (b[1] - c[1]) + b[0] * (c[1] - a[1]) + c[0] * (a[1] - b[1]));
  if (Math.abs(d) < EPS) return null;
  const s = (p) => p[0] * p[0] + p[1] * p[1];
  const x = (s(a) * (b[1] - c[1]) + s(b) * (c[1] - a[1]) + s(c) * (a[1] - b[1])) / d;
  const y = (s(a) * (c[0] - b[0]) + s(b) * (a[0] - c[0]) + s(c) * (b[0] - a[0])) / d;
  return { c: [x, y], r: dist([x, y], a) };
}

export function arcFrom3(a, b, c) {
  const cc = circleFrom3(a, b, c);
  if (!cc) return null;
  let a0 = ang(cc.c, a), a1 = ang(cc.c, c);
  const am = ang(cc.c, b);
  if (!angleIn(am, a0, a1)) [a0, a1] = [a1, a0];
  return { type: "arc", c: cc.c, r: cc.r, a0, a1 };
}

export function catmull(pts, closed, n = 12) {
  if (pts.length < 3) return pts.slice();
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]];
  const out = [];
  for (let i = 1; i < P.length - 2; i++) {
    const [p0, p1, p2, p3] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    for (let k = 0; k < n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t;
      out.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * t + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * t2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * t3)));
    }
  }
  out.push(closed ? pts[0] : pts[pts.length - 1]);
  return out;
}

export function ellipsePts(e, n = 96, t0 = 0, t1 = TAU) {
  const out = [], c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
  for (let i = 0; i <= n; i++) {
    const t = t0 + ((t1 - t0) * i) / n;
    const x = e.rx * Math.cos(t), y = e.ry * Math.sin(t);
    out.push([e.c[0] + x * c - y * s, e.c[1] + x * s + y * c]);
  }
  return out;
}

export const arcPts = (c, r, a0, a1, n) => {
  const s = span(a0, a1), k = n || Math.max(8, Math.ceil(s / 0.08));
  return Array.from({ length: k + 1 }, (_, i) => polar(c, r, a0 + (s * i) / k));
};

// Polyline pieces in order: { t: "line" | "arc", p1, p2, a, b } with arcs counter-clockwise as { c, r, a0, a1 }, and
// cw telling that the polyline runs through them backwards. bulges[i] = tan(arc angle / 4) of the piece after pts[i], as in DXF.
export function polySegs(e) {
  const n = e.pts.length, m = e.closed ? n : n - 1, out = [];
  for (let i = 0; i < m; i++) {
    const p1 = e.pts[i], p2 = e.pts[(i + 1) % n], b = e.bulges?.[i] || 0;
    if (Math.abs(b) < 1e-9 || dist(p1, p2) < EPS) { out.push({ t: "line", a: p1, b: p2, p1, p2 }); continue; }
    const c = add(mid(p1, p2), mul(perp(sub(p2, p1)), (1 - b * b) / (4 * b))), cw = b < 0;
    out.push({ t: "arc", c, r: dist(c, p1), a0: ang(c, cw ? p2 : p1), a1: ang(c, cw ? p1 : p2), p1, p2, cw });
  }
  return out;
}
export const bulgeOf = (s) => (s.t === "arc" ? Math.tan(span(s.a0, s.a1) / 4) * (s.cw ? -1 : 1) : 0);
const hasArcs = (e) => e.type === "polyline" && e.bulges?.some((b) => b);

// Geometric primitives (lines and arcs) used for intersection, trim and snapping.
export function segs(e) {
  switch (e.type) {
    case "line": return [{ t: "line", a: e.p1, b: e.p2 }];
    case "xline": return [{ t: "line", a: add(e.p, mul(e.dir, -1e6)), b: add(e.p, mul(e.dir, 1e6)) }];
    case "ray": return [{ t: "line", a: e.p, b: add(e.p, mul(e.dir, 1e6)) }];
    case "insert": return expandInsert(e).flatMap(segs);
    case "table": return tableLines(e).map(([a, b]) => ({ t: "line", a, b }));
    case "circle": return [{ t: "arc", c: e.c, r: e.r, a0: 0, a1: TAU, full: true }];
    case "arc": return [{ t: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1 }];
    case "polyline": return polySegs(e);
    case "spline": case "ellipse": case "wipeout": case "viewport": {
      const p = samplePts(e), out = [];
      for (let i = 0; i < p.length - 1; i++) out.push({ t: "line", a: p[i], b: p[i + 1] });
      return out;
    }
    case "dim": case "leader": case "sym": {
      const g = annoGeom(e), out = g.arcs.map((a) => ({ t: "arc", ...a, full: a.a1 - a.a0 > TAU - 1e-9 }));
      for (const l of [...g.lines, ...g.wide, ...g.center, ...g.fills]) for (let i = 0; i < l.length - 1; i++) out.push({ t: "line", a: l[i], b: l[i + 1] });
      return out;
    }
    default: return [];
  }
}

export function samplePts(ent) {
  const e = eff(ent);
  switch (e.type) {
    case "line": return [e.p1, e.p2];
    case "polyline":
      if (hasArcs(e)) return polySegs(e).flatMap((s, i) => { const p = s.t === "line" ? [s.p1, s.p2] : [s.p1, ...arcPts(s.c, s.r, s.a0, s.a1)[s.cw ? "reverse" : "slice"]().slice(1, -1), s.p2]; return i ? p.slice(1) : p; });
      return e.closed ? [...e.pts, e.pts[0]] : e.pts;
    case "wipeout": return [...e.pts, e.pts[0]];
    case "spline": return e.cv ? nurbsPts(splineNurbs(e)) : catmull(e.pts, e.closed);
    case "ellipse": return ellipseOpen(e) ? ellipsePts(e, 96, e.t0, ellipseEnd(e)) : ellipsePts(e);
    case "circle": return arcPts(e.c, e.r, 0, TAU, 96);
    case "arc": return arcPts(e.c, e.r, e.a0, e.a1);
    case "point": return [e.p];
    case "viewport": return [...vpOutline(e), vpOutline(e)[0]];
    case "text": return textBox(e);
    case "attdef": return textBox({ ...e, text: e.tag });
    case "image": return [...imageCorners(e), e.p];
    case "hatch": return e.loops.flat();
    case "xline": case "ray": return [e.p];
    case "insert": { const l = expandInsert(e).flatMap(samplePts); return l.length ? l : [e.p]; }
    case "table": return [e.p, [e.p[0] + colX(e, e.cols), e.p[1] - e.rh * e.rows]];
    case "dim": case "leader": case "sym": {
      const g = annoGeom(e);
      return [...[...g.lines, ...g.wide, ...g.center, ...g.fills].flat(), ...g.arcs.flatMap((a) => arcPts(a.c, a.r, a.a0, a.a1)), ...g.arrows.flatMap((a) => arrowPoly(a, g.T)),
        ...g.texts.flatMap((t) => textBox({ p: t.p, text: t.s, h: t.h, rot: t.rot }))];
    }
    default: return [];
  }
}

// Lower left, lower right, upper right, upper left; fl = mirrored
export const imageCorners = (e) => [[0, 0], [1, 0], [1, 1], [0, 1]].map(([x, y]) => { const a = e.rot || 0, u = x * e.w, v = (e.fl ? -y : y) * e.h; return [e.p[0] + u * Math.cos(a) - v * Math.sin(a), e.p[1] + u * Math.sin(a) + v * Math.cos(a)]; });
// The laid out paragraph of a formatted text that went through eff()
export const richOf = (e) => layoutRich(e.text, e.h, e.wrap, e.align, styleOf(e), e.hk || 1);
export function textBox(ent) {
  const e = eff(ent), c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), place = (P) => P.map(([x, y]) => [e.p[0] + x * c - y * s, e.p[1] + x * s + y * c]);
  if (e.rich) { const g = richOf(e), x0 = { center: -g.w / 2, right: -g.w }[e.align] || 0; return place([[x0, -g.low], [x0 + g.w, -g.low], [x0 + g.w, g.top], [x0, g.top]]); }
  const lines = String(e.text || "").split("\n");
  const w = styledWidth(e.text || "", e.h, styleOf(e)), x0 = { center: -w / 2, right: -w }[e.align] || 0, y0 = -(lines.length - 1) * e.h * 1.4;
  return place([[x0, y0], [x0 + w, y0], [x0 + w, e.h], [x0, e.h]]);
}

// Hatch strokes clipped to the even-odd area of the loops. A pattern is a list of line families [angle, base, offset, dashes].
// The simple patterns are given by the distance between their lines (mm on paper); all others by a scale factor.
const Q = Math.PI / 4;
const HATCHES = { ANSI31: [[Q, [0]]], ANSI32: [[Q, [0, 0.3]]], ANSI37: [[Q, [0]], [-Q, [0]]], LINE: [[0, [0]]], NET: [[0, [0]], [Math.PI / 2, [0]]] };
export const HATCH_NAMES = ["SOLID", ...Object.keys(HATCHES), ...Object.keys(PATTERNS).filter((k) => !HATCHES[k])];
export const byGap = (e) => !e.pat && (!!HATCHES[e.pattern] || !PATTERNS[e.pattern]);
export function hatchFamilies(e, k = e.scale || (byGap(e) ? 2 : 1)) {
  const org = e.org || [0, 0];
  if (byGap(e)) return (HATCHES[e.pattern] || HATCHES.ANSI31).flatMap(([a0, offs]) => offs.map((o) => { const a = a0 + (e.angle || 0), n = [-Math.sin(a), Math.cos(a)]; return [a, add(org, mul(n, o * k)), mul(n, k), []]; }));
  const r = e.angle || 0, R = (p) => [k * (p[0] * Math.cos(r) - p[1] * Math.sin(r)), k * (p[0] * Math.sin(r) + p[1] * Math.cos(r))];
  return (e.pat || PATTERNS[e.pattern]).map(([a, b, o, d]) => [rad(a) + r, add(org, R(b)), R(o), d.map((x) => x * k)]);
}
const hatchCache = new WeakMap(), MAX_STROKES = 60000;
export function hatchLines(e, k = e.scale || (byGap(e) ? 2 : 1), detail = 0) {
  const hit = hatchCache.get(e);
  if (hit && hit.k === k && hit.detail === detail) return hit.out;
  const out = [];
  for (const [a, base, off, dashes] of hatchFamilies(e, k)) {
    const u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], bn = dot(base, n), bu = dot(base, u), shift = dot(off, u), rows = new Map();
    let gap = dot(off, n), step = 1;
    if (Math.abs(gap) < 1e-9) continue;
    while (Math.abs(gap) * step < detail) step *= 2;
    for (const l of e.loops) for (let i = 0; i < l.length; i++) {
      const p = l[i], q = l[(i + 1) % l.length], sp = (dot(p, n) - bn) / gap / step, sq = (dot(q, n) - bn) / gap / step;
      if (Math.abs(sp - sq) < 1e-12) continue;
      for (let r = Math.ceil(Math.min(sp, sq)); r < Math.max(sp, sq); r++) {
        const t = (r - sp) / (sq - sp), x = dot(p, u) + t * (dot(q, u) - dot(p, u));
        rows.has(r) ? rows.get(r).push(x) : rows.set(r, [x]);
      }
    }
    const period = dashes.reduce((s, d) => s + Math.abs(d), 0), plain = !period || period < detail;
    for (const [r, xs] of rows) {
      xs.sort((x, y) => x - y);
      const h = bn + r * step * gap, x0 = bu + r * step * shift, pt = (x) => [u[0] * x + n[0] * h, u[1] * x + n[1] * h];
      for (let i = 0; i + 1 < xs.length; i += 2) {
        const lo = xs[i], hi = xs[i + 1];
        if (hi - lo < 1e-9) continue;
        if (plain) { out.push([pt(lo), pt(hi)]); continue; }
        for (let c = x0 + Math.floor((lo - x0) / period) * period; c < hi && out.length < MAX_STROKES;) for (const d of dashes) {
          const c1 = c + Math.abs(d);
          if (d >= 0 && c1 >= lo && c <= hi) out.push([pt(Math.max(lo, c)), pt(Math.min(hi, d ? c1 : c + 1e-3))]);
          c = c1;
        }
      }
      if (out.length >= MAX_STROKES) break;
    }
  }
  hatchCache.set(e, { k, detail, out });
  return out;
}

export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return [x0, y0, x1, y1];
}
export const entBox = (e) => bbox(samplePts(e));
const boxCache = new WeakMap();
// Kept per object and, for objects sized on paper, for the last few scales, since viewports on one sheet differ in scale
export const boxOf = (e) => {
  const ins = e.type === "insert", an = e.anno || ins ? gctx.anno : 0, bl = ins ? gctx.blocks : 0, look = gctx.look, first = boxCache.get(e);
  let n = 0;
  for (let h = first; h && n < 6; h = h.next, n++) if (h.an === an && h.bl === bl && h.look === look) return h;
  const b = entBox(e);
  b.an = an; b.bl = bl; b.look = look; b.next = n < 6 && first?.bl === bl && first.look === look ? first : undefined;
  boxCache.set(e, b);
  return b;
};

export function distToSeg(p, a, b) {
  const d = sub(b, a), l2 = dot(d, d);
  const t = l2 < EPS ? 0 : Math.max(0, Math.min(1, dot(sub(p, a), d) / l2));
  return dist(p, add(a, mul(d, t)));
}
export function distToArc(p, s) {
  const a = ang(s.c, p);
  if (s.full || angleIn(a, s.a0, s.a1)) return Math.abs(dist(p, s.c) - s.r);
  return Math.min(dist(p, polar(s.c, s.r, s.a0)), dist(p, polar(s.c, s.r, s.a1)));
}

export function pointInPoly(p, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function hitDist(e, p) {
  if (e.type === "point") return dist(p, e.p);
  if (e.type === "attdef") return hitDist({ ...e, type: "text", text: e.tag }, p);
  if (e.type === "image") { const c = imageCorners(e); return pointInPoly(p, c) ? 0 : Math.min(...c.map((q, i) => distToSeg(p, q, c[(i + 1) % 4]))); }
  if (e.type === "text") return pointInPoly(p, textBox(e)) ? 0 : Math.min(...textBox(e).map((q) => dist(q, p)));
  if (e.type === "insert" && e.clip && !pointInPoly(p, e.clip)) return Infinity;
  if (e.type === "hatch") return e.loops.reduce((n, l) => n ^ pointInPoly(p, l), 0) ? 0 : Infinity;
  if (e.type === "insert") return Math.min(dist(p, e.p) + 1e-6, ...expandInsert(e).map((c) => hitDist(c, p)));
  let best = Infinity;
  for (const s of segs(e)) best = Math.min(best, s.t === "line" ? distToSeg(p, s.a, s.b) : distToArc(p, s));
  if (isAnno(e)) for (const t of annoGeom(e).texts) if (pointInPoly(p, textBox({ p: t.p, text: t.s, h: t.h, rot: t.rot }))) return 0;
  return best;
}

export const isClosed = (e) => e.type === "circle" || (e.type === "ellipse" && !ellipseOpen(e)) || ((e.type === "polyline" || e.type === "spline") && e.closed);

export function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) a += cross(pts[i], pts[(i + 1) % pts.length]);
  return a / 2;
}
export function entArea(e) {
  if (hasArcs(e)) return Math.abs(polyArea(e.pts) + polySegs(e).reduce((n, s) => { if (s.t === "line") return n; const a = span(s.a0, s.a1); return n + ((s.cw ? -1 : 1) * s.r * s.r * (a - Math.sin(a))) / 2; }, 0));
  if (e.type === "circle") return Math.PI * e.r * e.r;
  if (e.type === "ellipse" && !ellipseOpen(e)) return Math.PI * e.rx * e.ry;
  return Math.abs(polyArea(samplePts(e).slice(0, -1)));
}
export function entLength(e) {
  if (e.type === "polyline") return polySegs(e).reduce((n, s) => n + (s.t === "line" ? dist(s.p1, s.p2) : s.r * span(s.a0, s.a1)), 0);
  if (e.type === "circle") return TAU * e.r;
  if (e.type === "arc") return e.r * span(e.a0, e.a1);
  if (e.type === "ellipse" || e.type === "spline") return curveLength(curveOf(e));
  const p = samplePts(e);
  let l = 0;
  for (let i = 0; i < p.length - 1; i++) l += dist(p[i], p[i + 1]);
  return l;
}

// --- affine transforms: m = [a, b, c, d, tx, ty] maps (x,y) -> (a x + c y + tx, b x + d y + ty)
export const apply = (m, p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]];
export const mTranslate = (dx, dy) => [1, 0, 0, 1, dx, dy];
export const mRotate = (c, a) => { const co = Math.cos(a), si = Math.sin(a); return [co, si, -si, co, c[0] - co * c[0] + si * c[1], c[1] - si * c[0] - co * c[1]]; };
export const mScale = (c, s) => [s, 0, 0, s, c[0] * (1 - s), c[1] * (1 - s)];
export function mMirror(a, b) {
  const d = norm(sub(b, a)), cx = d[0] * d[0] - d[1] * d[1], sx = 2 * d[0] * d[1];
  const m = [cx, sx, sx, -cx, 0, 0], q = apply(m, a);
  return [m[0], m[1], m[2], m[3], a[0] - q[0], a[1] - q[1]];
}

// Unequal scaling turns circles, arcs and ellipses into ellipses, and polyline arcs into fine corners.
function skewed(e, m) {
  if (e.type === "polyline" && e.bulges) { const p = samplePts(e); return { ...e, bulges: undefined, pts: (e.closed ? p.slice(0, -1) : p).map((q) => apply(m, q)) }; }
  if (!["circle", "arc", "ellipse"].includes(e.type)) return null;
  const { r, a0, a1, ...o } = e, el = e.type === "ellipse" ? e : { ...o, rx: r, ry: r, rot: 0, ...(e.type === "arc" ? { t0: a0, t1: a1 } : {}) };
  const c = apply(m, el.c), u = sub(apply(m, ellipseAt(el, 0)), c), v = sub(apply(m, ellipseAt(el, Math.PI / 2)), c);
  // principal axes of c + u cos t + v sin t
  const t = 0.5 * Math.atan2(2 * dot(u, v), dot(u, u) - dot(v, v)), A = add(mul(u, Math.cos(t)), mul(v, Math.sin(t))), B = sub(mul(v, Math.cos(t)), mul(u, Math.sin(t))), flip = cross(A, B) < 0;
  const ends = el.t0 == null ? {} : flip ? { t0: t - el.t1, t1: t - el.t0 } : { t0: el.t0 - t, t1: el.t1 - t };
  return { ...o, type: "ellipse", c, rx: len(A), ry: Math.max(len(B), 1e-9), rot: Math.atan2(A[1], A[0]), ...ends };
}

export function transform(e, m) {
  if (Math.abs(m[0] * m[2] + m[1] * m[3]) > 1e-9 * (m[0] ** 2 + m[1] ** 2) || Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) > 1e-9 * Math.hypot(m[0], m[1])) { const k = skewed(e, m); if (k) return k; }
  const det = m[0] * m[3] - m[1] * m[2], s = Math.sqrt(Math.abs(det)), rot = Math.atan2(m[1], m[0]);
  const P = (p) => apply(m, p);
  const n = { ...e };
  for (const k of ["p", "p1", "p2", "p3", "c", "off", "q", "jog", "seed"]) if (Array.isArray(e[k])) n[k] = P(e[k]);
  if (e.pts) n.pts = e.pts.map(P);
  if (e.cv) n.cv = e.cv.map(P);
  if (e.org) n.org = P(e.org);
  if (e.bulges && det < 0) n.bulges = e.bulges.map((b) => -b);
  if (e.clip) n.clip = e.clip.map(P);
  if (e.type === "viewport") Object.assign(n, { w: e.w * s, h: e.h * s });
  if (e.loops) n.loops = e.loops.map((l) => l.map(P));
  if (e.dir) n.dir = norm(sub(P(add(e.p, e.dir)), n.p));
  if (e.type === "image") Object.assign(n, { w: e.w * s, h: e.h * s, rot: det < 0 ? rot - (e.rot || 0) : (e.rot || 0) + rot, fl: det < 0 ? !e.fl : e.fl });
  if (e.wd) n.wd = e.wd.map((q) => q.map((x) => x * s));
  if (e.brk) n.brk = e.brk.map(P);
  if (e.type === "insert") Object.assign(n, { rot: det < 0 ? rot - (e.rot || 0) : (e.rot || 0) + rot, sx: (e.sx ?? 1) * s, sy: (e.sy ?? 1) * s * (det < 0 ? -1 : 1) });
  if (e.type === "table") Object.assign(n, { cw: e.cw * s, rh: e.rh * s, h: e.h * s, ...(e.cws ? { cws: e.cws.map((w) => w * s) } : {}) });
  if (e.tOff) n.tOff = sub(P(e.tOff), P([0, 0]));
  if (e.type === "dim" && e.kind === "linear" && e.rotated != null) {
    const d = linearDir(e), v = sub(P(d), P([0, 0])), a = Math.atan2(v[1], v[0]);
    n.rotated = Math.abs(Math.sin(a)) < 1e-9 ? "h" : Math.abs(Math.cos(a)) < 1e-9 ? "v" : a;
  }
  if (e.kind === "arclen") {
    const a0 = ang(n.c, P(polar(e.c, e.r, e.a0))), a1 = ang(n.c, P(polar(e.c, e.r, e.a1)));
    Object.assign(n, det < 0 ? { a0: a1, a1: a0 } : { a0, a1 });
  }
  if (e.type === "hatch" && (rot || det < 0)) n.angle = det < 0 ? 2 * rot - (e.angle || 0) - Math.PI / 2 : (e.angle || 0) + rot;
  if (e.type === "sym" && e.rot) n.rot = e.rot + (det < 0 ? 0 : rot);
  if (e.r) n.r = e.r * s;
  if (e.type === "arc") {
    let a0 = ang(n.c, P(polar(e.c, e.r, e.a0))), a1 = ang(n.c, P(polar(e.c, e.r, e.a1)));
    if (det < 0) [a0, a1] = [a1, a0];
    Object.assign(n, { a0, a1 });
  }
  if (e.type === "ellipse") {
    const ax = sub(P(polar(e.c, e.rx, e.rot || 0)), n.c);
    Object.assign(n, { rx: e.rx * s, ry: e.ry * s, rot: Math.atan2(ax[1], ax[0]) }, ellipseOpen(e) && det < 0 ? { t0: -e.t1, t1: -e.t0 } : {});
  }
  if (e.type === "text" || e.type === "attdef") Object.assign(n, { h: e.h * s, ...(e.wrap ? { wrap: e.wrap * s } : {}), rot: (e.rot || 0) + (det < 0 ? 0 : rot) });
  return n;
}

// --- intersections between primitives
function llInter(a, b, c, d, infA = false, infB = false) {
  const r = sub(b, a), s = sub(d, c), den = cross(r, s);
  if (Math.abs(den) < EPS) return [];
  const t = cross(sub(c, a), s) / den, u = cross(sub(c, a), r) / den;
  const ok = (v, inf) => inf || (v >= -1e-9 && v <= 1 + 1e-9);
  return ok(t, infA) && ok(u, infB) ? [add(a, mul(r, t))] : [];
}
function lcInter(a, b, c, r, inf = false) {
  const d = sub(b, a), f = sub(a, c);
  const A = dot(d, d), B = 2 * dot(f, d), C = dot(f, f) - r * r;
  let disc = B * B - 4 * A * C;
  if (disc < -1e-9 || A < EPS) return [];
  disc = Math.sqrt(Math.max(0, disc));
  const ts = disc < 1e-12 ? [-B / (2 * A)] : [(-B - disc) / (2 * A), (-B + disc) / (2 * A)];
  return ts.filter((t) => inf || (t >= -1e-9 && t <= 1 + 1e-9)).map((t) => add(a, mul(d, t)));
}
function ccInter(c1, r1, c2, r2) {
  const d = dist(c1, c2);
  if (d < EPS || d > r1 + r2 + 1e-9 || d < Math.abs(r1 - r2) - 1e-9) return [];
  const a = (r1 * r1 - r2 * r2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, r1 * r1 - a * a));
  const p = add(c1, mul(sub(c2, c1), a / d)), o = mul(perp(norm(sub(c2, c1))), h);
  return h < 1e-12 ? [p] : [add(p, o), sub(p, o)];
}
const onArc = (s, p) => s.full || angleIn(ang(s.c, p), s.a0, s.a1);

export function segInter(s1, s2, inf1 = false, inf2 = false) {
  if (s1.t === "line" && s2.t === "line") return llInter(s1.a, s1.b, s2.a, s2.b, inf1, inf2);
  if (s1.t === "line") return lcInter(s1.a, s1.b, s2.c, s2.r, inf1).filter((p) => inf2 || onArc(s2, p));
  if (s2.t === "line") return segInter(s2, s1, inf2, inf1);
  return ccInter(s1.c, s1.r, s2.c, s2.r).filter((p) => (inf1 || onArc(s1, p)) && (inf2 || onArc(s2, p)));
}

export function entInter(e1, e2) {
  const out = [];
  for (const a of segs(e1)) for (const b of segs(e2)) out.push(...segInter(a, b));
  return out;
}

// --- object snaps
export function snapPoints(e) {
  const out = [];
  const P = (p, k) => out.push({ p, k });
  switch (e.type) {
    case "line": P(e.p1, "end"); P(e.p2, "end"); P(mid(e.p1, e.p2), "mid"); break;
    case "polyline": {
      const S = polySegs(e);
      e.pts.forEach((p) => P(p, "end"));
      S.forEach((s) => (s.t === "line" ? P(mid(s.p1, s.p2), "mid") : P(polar(s.c, s.r, s.a0 + span(s.a0, s.a1) / 2), "mid")));
      S.forEach((s) => s.t === "arc" && P(s.c, "cen"));
      break;
    }
    case "leader": {
      const pts = e.closed ? [...e.pts, e.pts[0]] : e.pts;
      pts.forEach((p) => P(p, "end"));
      for (let i = 0; i < pts.length - 1; i++) P(mid(pts[i], pts[i + 1]), "mid");
      break;
    }
    case "spline": { const C = curveOf(e); if (e.pts) e.pts.forEach((p) => P(p, "end")); else { P(C.at(C.a), "end"); P(C.at(C.b), "end"); } break; }
    case "circle": P(e.c, "cen"); for (let i = 0; i < 4; i++) P(polar(e.c, e.r, (i * Math.PI) / 2), "quad"); break;
    case "arc": {
      P(e.c, "cen"); P(polar(e.c, e.r, e.a0), "end"); P(polar(e.c, e.r, e.a1), "end");
      P(polar(e.c, e.r, e.a0 + span(e.a0, e.a1) / 2), "mid");
      for (let i = 0; i < 4; i++) if (angleIn((i * Math.PI) / 2, e.a0, e.a1)) P(polar(e.c, e.r, (i * Math.PI) / 2), "quad");
      break;
    }
    case "ellipse":
      P(e.c, "cen");
      if (ellipseOpen(e)) { P(ellipseAt(e, e.t0), "end"); P(ellipseAt(e, e.t1), "end"); }
      [0, 1, 2, 3].forEach((i) => { const t = (i * Math.PI) / 2; if (!ellipseOpen(e) || angleIn(t, e.t0, e.t1)) P(ellipseAt(e, t), "quad"); });
      break;
    case "point": P(e.p, "node"); break;
    case "viewport": vpOutline(e).forEach((p) => P(p, "end")); P(e.p, "cen"); break;
    case "insert": P(e.p, "ins"); expandInsert(e).forEach((c) => out.push(...snapPoints(c))); break;
    case "table": tableLines(e).forEach(([a, b]) => { P(a, "end"); P(b, "end"); }); break;
    case "ray": P(e.p, "end"); break;
    case "text": case "attdef": P(e.p, "ins"); break;
    case "image": imageCorners(e).forEach((p) => P(p, "end")); break;
    case "sym": P(e.p || e.q, "ins"); break;
    default:
  }
  return out;
}

export function perpFoot(e, base, near) {
  let best = null;
  for (const s of segs(e)) {
    let q;
    if (s.t === "line") {
      const d = sub(s.b, s.a), t = dot(sub(base, s.a), d) / (dot(d, d) || 1);
      if (t < 0 || t > 1) continue;
      q = add(s.a, mul(d, t));
    } else {
      if (dist(base, s.c) < EPS) continue;
      q = polar(s.c, s.r, ang(s.c, base));
      if (!onArc(s, q)) q = polar(s.c, s.r, ang(s.c, base) + Math.PI);
      if (!onArc(s, q)) continue;
    }
    if (!best || dist(q, near) < dist(best, near)) best = q;
  }
  return best;
}

export function tangentPts(e, base) {
  if (e.type !== "circle" && e.type !== "arc") return [];
  const d = dist(base, e.c);
  if (d <= e.r) return [];
  const a = ang(e.c, base), da = Math.acos(e.r / d);
  return [polar(e.c, e.r, a + da), polar(e.c, e.r, a - da)].filter((p) => e.type === "circle" || angleIn(ang(e.c, p), e.a0, e.a1));
}

export { dimGeom } from "./dims";
export { ellipseAt, ellipseOpen, curveOf, curveParam, curveLength };
