// Fast lookups for large drawings: objects by id, and objects around a place. Everything is kept per entity list, which is never changed in place.
import { boxOf, polySegs, gctx } from "./geom";

const maps = new WeakMap(), sets = new WeakMap(), grids = new WeakMap(), counts = new WeakMap();
const kept = (cache, key, make) => { let v = cache.get(key); if (v === undefined) cache.set(key, (v = make())); return v; };
export const idMap = (ents) => kept(maps, ents, () => new Map(ents.map((e) => [e.id, e])));
export const entById = (ents, id) => (ents.length < 50 ? ents.find((e) => e.id === id) : idMap(ents).get(id));
export const idSet = (ids) => { const s = sets.get(ids); if (s && s.of === ids.length) return s; const n = new Set(ids); n.of = ids.length; sets.set(ids, n); return n; };
export const layerCounts = (ents) => kept(counts, ents, () => ents.reduce((m, e) => m.set(e.layer, (m.get(e.layer) || 0) + 1), new Map()));

// The box of an object widened by its centre and insertion point, so that its snap points lie inside
function reach(e) {
  const b = boxOf(e);
  let [x0, y0, x1, y1] = b;
  const on = (p) => { if (!p) return; x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
  if (Array.isArray(e.c)) on(e.c);
  if (Array.isArray(e.p)) on(e.p);
  if (e.type === "polyline" && e.bulges) polySegs(e).forEach((s) => s.t === "arc" && on(s.c));
  if (e.type === "insert") { const w = x1 - x0, h = y1 - y0; x0 -= w; x1 += w; y0 -= h; y1 += h; }
  return [x0, y0, x1, y1];
}
const FEW = 1000, key = (i, j) => i * 67108864 + j;
function build(ents) {
  const R = ents.map(reach), size = [];
  for (let i = 0, s = Math.max(1, Math.floor(ents.length / 500)); i < R.length; i += s) { const d = Math.max(R[i][2] - R[i][0], R[i][3] - R[i][1]); if (d > 0 && isFinite(d)) size.push(d); }
  size.sort((a, b) => a - b);
  const cell = (size[size.length >> 1] || 1) * 3, cells = new Map(), wide = [];
  R.forEach((r, n) => {
    const a = Math.floor(r[0] / cell), b = Math.floor(r[1] / cell), c = Math.floor(r[2] / cell), d = Math.floor(r[3] / cell);
    if (ents[n].type === "xline" || ents[n].type === "ray" || !((c - a + 1) * (d - b + 1) <= 64)) return wide.push(n);
    for (let i = a; i <= c; i++) for (let j = b; j <= d; j++) { const k = key(i, j), l = cells.get(k); l ? l.push(n) : cells.set(k, [n]); }
  });
  return { R, cell, cells, wide, anno: gctx.anno, blocks: gctx.blocks, look: gctx.look };
}
// Objects that may touch the box [x0, y0, x1, y1], in drawing order. Callers still test each one.
export function around(ents, [x0, y0, x1, y1]) {
  if (ents.length < FEW) return ents;
  const G = grids.get(ents) || [];
  let g = G.find((q) => q.anno === gctx.anno && q.blocks === gctx.blocks && q.look === gctx.look);
  if (!g) grids.set(ents, [(g = build(ents)), ...G.slice(0, 3)]);
  const a = Math.floor(x0 / g.cell), b = Math.floor(y0 / g.cell), c = Math.floor(x1 / g.cell), d = Math.floor(y1 / g.cell);
  if (!((c - a + 1) * (d - b + 1) < ents.length / 8)) return ents;
  const out = new Set(g.wide);
  for (let i = a; i <= c; i++) for (let j = b; j <= d; j++) { const l = g.cells.get(key(i, j)); if (l) for (const n of l) { const r = g.R[n]; if (r[2] >= x0 && r[0] <= x1 && r[3] >= y0 && r[1] <= y1) out.add(n); } }
  return [...out].sort((p, q) => p - q).map((n) => ents[n]);
}
export const aroundPoint = (ents, p, tol) => around(ents, [p[0] - tol, p[1] - tol, p[0] + tol, p[1] + tol]);
