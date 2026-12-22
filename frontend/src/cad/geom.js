// 2D geometry kernel: entity sampling, hit-testing, transforms, intersections, snaps.
import { textWidth } from "./font";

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

// Document context (set by the store on every document change): block definitions, and `anno`,
// the model units per paper millimetre at the drawing scale (10 at 1:10).
export const gctx = { blocks: {}, anno: 1 };
// Annotative entities store paper sizes; eff() returns them sized for the model at the current scale.
const ANNO_KEYS = ["h", "th", "cw", "rh", "scale"];
const effCache = new WeakMap();
export function eff(e) {
  if (!e.anno || gctx.anno === 1) return e;
  const hit = effCache.get(e);
  if (hit && hit.k === gctx.anno) return hit.n;
  const n = { ...e, anno: false };
  for (const k of ANNO_KEYS) if (e[k]) n[k] = e[k] * gctx.anno;
  effCache.set(e, { k: gctx.anno, n });
  return n;
}
export const mMul = (m1, m2) => [m1[0] * m2[0] + m1[2] * m2[1], m1[1] * m2[0] + m1[3] * m2[1], m1[0] * m2[2] + m1[2] * m2[3], m1[1] * m2[2] + m1[3] * m2[3], m1[0] * m2[4] + m1[2] * m2[5] + m1[4], m1[1] * m2[4] + m1[3] * m2[5] + m1[5]];
const expCache = new WeakMap();
export function expandInsert(e) {
  const b = gctx.blocks?.[e.name];
  if (!b) return [];
  const hit = expCache.get(e);
  if (hit && hit.b === b) return hit.list;
  const co = Math.cos(e.rot || 0), si = Math.sin(e.rot || 0), sx = e.sx ?? 1, sy = e.sy ?? 1;
  const m = mMul([co * sx, si * sx, -si * sy, co * sy, e.p[0], e.p[1]], [1, 0, 0, 1, -b.base[0], -b.base[1]]);
  const list = b.entities.map((c) => {
    const t = c.type === "insert" ? { ...c, p: apply(m, c.p), rot: (c.rot || 0) + (e.rot || 0), sx: (c.sx ?? 1) * sx, sy: (c.sy ?? 1) * sy } : transform(c, m);
    const byBlock = c.layer === "0" || !c.layer;
    return { ...t, id: `${e.id}:${c.id}`, layer: byBlock ? e.layer : c.layer, color: (!c.color || c.color === "BYLAYER") && byBlock ? e.color : c.color === "BYBLOCK" ? e.color : c.color };
  });
  expCache.set(e, { b, list });
  return list;
}
export function tableLines(ent) {
  const e = eff(ent);
  const W = e.cw * e.cols, H = e.rh * e.rows, out = [];
  for (let i = 0; i <= e.rows; i++) out.push([[e.p[0], e.p[1] - i * e.rh], [e.p[0] + W, e.p[1] - i * e.rh]]);
  for (let j = 0; j <= e.cols; j++) out.push([[e.p[0] + j * e.cw, e.p[1]], [e.p[0] + j * e.cw, e.p[1] - H]]);
  return out;
}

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
    case "polyline": case "spline": case "ellipse": case "leader": case "wipeout": {
      const p = samplePts(e), out = [];
      for (let i = 0; i < p.length - 1; i++) out.push({ t: "line", a: p[i], b: p[i + 1] });
      return out;
    }
    case "dim": return dimGeom(e).lines.map(([a, b]) => ({ t: "line", a, b }));
    default: return [];
  }
}

export function samplePts(ent) {
  const e = eff(ent);
  switch (e.type) {
    case "line": return [e.p1, e.p2];
    case "polyline": return e.closed ? [...e.pts, e.pts[0]] : e.pts;
    case "leader": return e.pts;
    case "wipeout": return [...e.pts, e.pts[0]];
    case "spline": return catmull(e.pts, e.closed);
    case "ellipse": return ellipsePts(e);
    case "circle": return arcPts(e.c, e.r, 0, TAU, 96);
    case "arc": return arcPts(e.c, e.r, e.a0, e.a1);
    case "point": return [e.p];
    case "text": return textBox(e);
    case "hatch": return e.loops.flat();
    case "xline": case "ray": return [e.p];
    case "insert": { const l = expandInsert(e).flatMap(samplePts); return l.length ? l : [e.p]; }
    case "table": return [e.p, [e.p[0] + e.cw * e.cols, e.p[1] - e.rh * e.rows]];
    case "dim": {
      const g = dimGeom(e), w = textWidth(g.text.s, e.th || 2.5), x0 = g.text.align === "left" ? 0 : -w / 2;
      const u = [Math.cos(g.text.rot || 0), Math.sin(g.text.rot || 0)];
      const T = [[x0, 0], [x0 + w, 0], [x0 + w, e.th || 2.5], [x0, e.th || 2.5]].map(([x, y]) => [g.text.p[0] + x * u[0] - y * u[1], g.text.p[1] + x * u[1] + y * u[0]]);
      return [...g.lines.flat(), ...g.arcs.flatMap((a) => arcPts(a.c, a.r, a.a0, a.a1)), ...T];
    }
    default: return [];
  }
}

export function textBox(ent) {
  const e = eff(ent), lines = String(e.text || "").split("\n");
  const w = textWidth(e.text || "", e.h), x0 = { center: -w / 2, right: -w }[e.align] || 0, y0 = -(lines.length - 1) * e.h * 1.4;
  const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0);
  return [[x0, y0], [x0 + w, y0], [x0 + w, e.h], [x0, e.h]].map(([x, y]) => [e.p[0] + x * c - y * s, e.p[1] + x * s + y * c]);
}

// Hatch strokes clipped to the even-odd area of the loops; a line through the origin keeps neighbouring hatches aligned.
const HATCH_ANGLES = { ANSI37: [Math.PI / 4, -Math.PI / 4], NET: [0, Math.PI / 2] };
const hatchCache = new WeakMap();
export function hatchLines(e, gap = e.scale || 2) {
  const hit = hatchCache.get(e);
  if (hit && hit.gap === gap) return hit.out;
  const out = [];
  for (const a of HATCH_ANGLES[e.pattern] || [Math.PI / 4]) {
    const u = [Math.cos(a), Math.sin(a)], n = [-u[1], u[0]], rows = new Map();
    for (const l of e.loops) for (let i = 0; i < l.length; i++) {
      const p = l[i], q = l[(i + 1) % l.length], sp = dot(p, n) / gap, sq = dot(q, n) / gap;
      if (Math.abs(sp - sq) < 1e-12) continue;
      for (let k = Math.ceil(Math.min(sp, sq)); k < Math.max(sp, sq); k++) {
        const t = (k - sp) / (sq - sp), x = dot(p, u) + t * (dot(q, u) - dot(p, u));
        rows.has(k) ? rows.get(k).push(x) : rows.set(k, [x]);
      }
    }
    for (const [k, xs] of rows) {
      xs.sort((x, y) => x - y);
      for (let i = 0; i + 1 < xs.length; i += 2) if (xs[i + 1] - xs[i] > 1e-9) out.push([xs[i], xs[i + 1]].map((x) => [u[0] * x + n[0] * k * gap, u[1] * x + n[1] * k * gap]));
    }
  }
  hatchCache.set(e, { gap, out });
  return out;
}

export function bbox(pts) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  return [x0, y0, x1, y1];
}
export const entBox = (e) => bbox(samplePts(e));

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
  if (e.type === "text") return pointInPoly(p, textBox(e)) ? 0 : Math.min(...textBox(e).map((q) => dist(q, p)));
  if (e.type === "hatch") return e.loops.reduce((n, l) => n ^ pointInPoly(p, l), 0) ? 0 : Infinity;
  if (e.type === "insert") return Math.min(dist(p, e.p) + 1e-6, ...expandInsert(e).map((c) => hitDist(c, p)));
  let best = Infinity;
  for (const s of segs(e)) best = Math.min(best, s.t === "line" ? distToSeg(p, s.a, s.b) : distToArc(p, s));
  if (e.type === "dim") best = Math.min(best, dist(p, dimGeom(e).text.p));
  return best;
}

export const isClosed = (e) => e.type === "circle" || e.type === "ellipse" || ((e.type === "polyline" || e.type === "spline") && e.closed);

export function polyArea(pts) {
  let a = 0;
  for (let i = 0; i < pts.length; i++) a += cross(pts[i], pts[(i + 1) % pts.length]);
  return a / 2;
}
export function entArea(e) {
  if (e.type === "circle") return Math.PI * e.r * e.r;
  if (e.type === "ellipse") return Math.PI * e.rx * e.ry;
  return Math.abs(polyArea(samplePts(e).slice(0, -1)));
}
export function entLength(e) {
  if (e.type === "circle") return TAU * e.r;
  if (e.type === "arc") return e.r * span(e.a0, e.a1);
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

export function transform(e, m) {
  const det = m[0] * m[3] - m[1] * m[2], s = Math.sqrt(Math.abs(det)), rot = Math.atan2(m[1], m[0]);
  const P = (p) => apply(m, p);
  const n = { ...e };
  for (const k of ["p", "p1", "p2", "p3", "c", "off"]) if (e[k]) n[k] = P(e[k]);
  if (e.pts) n.pts = e.pts.map(P);
  if (e.loops) n.loops = e.loops.map((l) => l.map(P));
  if (e.dir) n.dir = norm(sub(P(add(e.p, e.dir)), n.p));
  if (e.type === "insert") Object.assign(n, { rot: (e.rot || 0) + rot, sx: (e.sx ?? 1) * s, sy: (e.sy ?? 1) * s * (det < 0 ? -1 : 1) });
  if (e.type === "table") Object.assign(n, { cw: e.cw * s, rh: e.rh * s, h: e.h * s });
  if (e.r) n.r = e.r * s;
  if (e.type === "arc") {
    let a0 = ang(n.c, P(polar(e.c, e.r, e.a0))), a1 = ang(n.c, P(polar(e.c, e.r, e.a1)));
    if (det < 0) [a0, a1] = [a1, a0];
    Object.assign(n, { a0, a1 });
  }
  if (e.type === "ellipse") {
    const ax = sub(P(polar(e.c, e.rx, e.rot || 0)), n.c);
    Object.assign(n, { rx: e.rx * s, ry: e.ry * s, rot: Math.atan2(ax[1], ax[0]) });
  }
  if (e.type === "text") Object.assign(n, { h: e.h * s, rot: (e.rot || 0) + (det < 0 ? 0 : rot) });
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
    case "polyline": case "leader": {
      const pts = e.closed ? [...e.pts, e.pts[0]] : e.pts;
      pts.forEach((p) => P(p, "end"));
      for (let i = 0; i < pts.length - 1; i++) P(mid(pts[i], pts[i + 1]), "mid");
      break;
    }
    case "spline": e.pts.forEach((p) => P(p, "end")); break;
    case "circle": P(e.c, "cen"); for (let i = 0; i < 4; i++) P(polar(e.c, e.r, (i * Math.PI) / 2), "quad"); break;
    case "arc": {
      P(e.c, "cen"); P(polar(e.c, e.r, e.a0), "end"); P(polar(e.c, e.r, e.a1), "end");
      P(polar(e.c, e.r, e.a0 + span(e.a0, e.a1) / 2), "mid");
      for (let i = 0; i < 4; i++) if (angleIn((i * Math.PI) / 2, e.a0, e.a1)) P(polar(e.c, e.r, (i * Math.PI) / 2), "quad");
      break;
    }
    case "ellipse": P(e.c, "cen"); ellipsePts(e, 4).slice(0, 4).forEach((p) => P(p, "quad")); break;
    case "point": P(e.p, "node"); break;
    case "insert": P(e.p, "ins"); expandInsert(e).forEach((c) => out.push(...snapPoints(c))); break;
    case "table": tableLines(e).forEach(([a, b]) => { P(a, "end"); P(b, "end"); }); break;
    case "ray": P(e.p, "end"); break;
    case "text": P(e.p, "ins"); break;
    case "dim": P(dimGeom(e).text.p, "ins"); break;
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

// --- dimension geometry
export function dimGeom(ent) {
  const e = eff(ent), T = e.th || 2.5, out = { lines: [], arrows: [], text: { p: [0, 0], s: "", rot: 0 }, arcs: [] };
  const dec = e.prec ?? 2;
  if (e.kind === "linear" || e.kind === "aligned") {
    let dir;
    if (e.kind === "aligned") dir = norm(sub(e.p2, e.p1));
    else {
      const m = mid(e.p1, e.p2), dx = Math.abs(e.off[0] - m[0]), dy = Math.abs(e.off[1] - m[1]);
      const horiz = e.rotated != null ? e.rotated === "h" : dy >= dx;
      dir = horiz ? [1, 0] : [0, 1];
    }
    const n = perp(dir);
    const off = dot(sub(e.off, e.p1), n);
    const d1 = add(e.p1, mul(n, off)), d2raw = add(e.p2, mul(n, dot(sub(e.off, e.p2), n)));
    const d2 = add(d1, mul(dir, dot(sub(d2raw, d1), dir)));
    const value = Math.abs(dot(sub(e.p2, e.p1), dir));
    const ext = (p, d) => { const v = sub(d, p), l = len(v); if (l < EPS) return; const u = mul(v, 1 / l); out.lines.push([add(p, mul(u, T * 0.25)), add(d, mul(u, T * 0.5))]); };
    ext(e.p1, d1); ext(e.p2, d2);
    out.lines.push([d1, d2]);
    const u = norm(sub(d2, d1));
    out.arrows.push({ p: d1, dir: mul(u, -1) }, { p: d2, dir: u });
    let rot = Math.atan2(u[1], u[0]);
    if (rot > Math.PI / 2 + 1e-6 || rot < -Math.PI / 2 + 1e-6) rot += Math.PI;
    const tn = perp([Math.cos(rot), Math.sin(rot)]);
    out.text = { p: add(add(mid(d1, d2), mul(tn, T * 0.4)), e.tOff || [0, 0]), s: e.text || fmt(value, dec), rot: e.tRot != null ? e.tRot : rot, value };
  } else if (e.kind === "radius" || e.kind === "diameter") {
    const a = ang(e.c, e.off), p = polar(e.c, e.r, a);
    const q = e.kind === "diameter" ? polar(e.c, e.r, a + Math.PI) : e.c;
    out.lines.push([q, dist(e.off, e.c) > e.r ? e.off : p]);
    out.arrows.push({ p, dir: norm(sub(p, e.c)) });
    if (e.kind === "diameter") out.arrows.push({ p: q, dir: norm(sub(q, e.c)) });
    const value = e.kind === "diameter" ? e.r * 2 : e.r;
    out.text = { p: add(e.off, [T * 0.3, T * 0.3]), s: e.text || `${e.kind === "diameter" ? "Ø" : "R"}${fmt(value, dec)}`, rot: 0, value };
  } else if (e.kind === "arclen") {
    const r = Math.max(dist(e.c, e.off), e.r + T * 0.5);
    out.arcs.push({ c: e.c, r, a0: e.a0, a1: e.a1 });
    [e.a0, e.a1].forEach((a) => out.lines.push([polar(e.c, e.r + T * 0.2, a), polar(e.c, r + T * 0.4, a)]));
    out.arrows.push({ p: polar(e.c, r, e.a0), dir: perp([Math.cos(e.a0), Math.sin(e.a0)]).map((v) => -v) }, { p: polar(e.c, r, e.a1), dir: perp([Math.cos(e.a1), Math.sin(e.a1)]) });
    const am = e.a0 + span(e.a0, e.a1) / 2, value = e.r * span(e.a0, e.a1);
    out.text = { p: polar(e.c, r + T * 0.6, am), s: e.text || `⌒${fmt(value, dec)}`, rot: 0, value };
  } else if (e.kind === "jogged") {
    const a = ang(e.c, e.off), p = polar(e.c, e.r, a), o = e.jog || polar(e.c, e.r * 0.3, a + 0.6);
    const m1 = add(o, mul(sub(p, o), 0.45)), m2 = add(m1, mul(perp(norm(sub(p, o))), T * 0.8));
    out.lines.push([o, m1], [m1, m2], [m2, p]);
    out.arrows.push({ p, dir: norm(sub(p, m2)) });
    out.text = { p: add(e.off, [T * 0.3, T * 0.3]), s: e.text || `R${fmt(e.r, dec)}`, rot: 0, value: e.r };
  } else if (e.kind === "angular") {
    const r = dist(e.c, e.off);
    let a0 = ang(e.c, e.p1), a1 = ang(e.c, e.p2);
    if (!angleIn(ang(e.c, e.off), a0, a1)) [a0, a1] = [a1, a0];
    out.arcs.push({ c: e.c, r, a0, a1 });
    out.arrows.push({ p: polar(e.c, r, a0), dir: perp([Math.cos(a0), Math.sin(a0)]).map((v) => -v) }, { p: polar(e.c, r, a1), dir: perp([Math.cos(a1), Math.sin(a1)]) });
    const am = a0 + span(a0, a1) / 2, value = deg(span(a0, a1));
    out.text = { p: polar(e.c, r + T * 0.6, am), s: e.text || `${fmt(value, 1)}°`, rot: 0, value };
  }
  return out;
}
