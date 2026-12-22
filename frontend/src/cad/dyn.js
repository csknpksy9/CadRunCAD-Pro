// Dynamic blocks: a block definition may carry parameters (block.dyn), and every insert its own values (insert.dyn).
//   { k: "stretch", name, p1, p2, box, list? }  length of p1 → p2; what lies in the box moves along
//   { k: "array", name, p1, p2, ids }           number of copies, one step being p1 → p2
//   { k: "rotate", name, c, p, ids }            angle in degrees around c; the grip starts at p
//   { k: "flip", name, p1, p2, ids }            mirrored about the line p1 → p2
//   { k: "vis", name, p, states: [{ n, hide }] }  named states, each hiding some of the parts
import { add, sub, mul, dot, dist, norm, polar, ang, rad, deg, transform, mTranslate, mRotate, mMirror, boxOf, gctx } from "./geom";

export const DYN = { stretch: "Uzat", array: "Dizi", rotate: "Döndür", flip: "Aynala", vis: "Görünürlük" };
export const startValue = (q) => (q.k === "stretch" ? dist(q.p1, q.p2) : q.k === "array" ? 1 : q.k === "rotate" ? 0 : q.k === "flip" ? false : q.states[0]?.n);
export const valueOf = (e, q) => e.dyn?.[q.name] ?? startValue(q);

const inBox = (p, b) => p[0] >= b[0] - 1e-9 && p[0] <= b[2] + 1e-9 && p[1] >= b[1] - 1e-9 && p[1] <= b[3] + 1e-9;
// The part of an object inside the box moves by d
function pull(e, b, d) {
  const mv = (p) => (inBox(p, b) ? add(p, d) : p), whole = () => transform(e, mTranslate(...d));
  if (e.type === "line") return { ...e, p1: mv(e.p1), p2: mv(e.p2) };
  if (["polyline", "leader", "wipeout"].includes(e.type)) return { ...e, pts: e.pts.map(mv) };
  if (e.type === "spline" && !e.cv) return { ...e, pts: e.pts.map(mv) };
  if (e.type === "hatch" && e.loops) return { ...e, loops: e.loops.map((l) => l.map(mv)), ...(e.seed ? { seed: mv(e.seed) } : {}) };
  if (e.type === "dim" && e.p1 && e.p2) return { ...e, p1: mv(e.p1), p2: mv(e.p2), off: mv(e.off), ...(e.c ? { c: mv(e.c) } : {}) };
  if (e.type === "circle" || e.type === "ellipse") return inBox(e.c, b) ? whole() : e;
  if (e.p) return inBox(e.p, b) ? whole() : e;
  const q = boxOf(e);
  return inBox([q[0], q[1]], b) && inBox([q[2], q[3]], b) ? whole() : e;
}
const own = (e) => String(e.id).split("#")[0];

// The parts of a block, and its parameters, as they stand with the values of an insert
const cache = new WeakMap();
export function dynParts(b, vals) {
  if (!b.dyn?.length || !vals || !Object.keys(vals).length) return { entities: b.entities, dyn: b.dyn || [] };
  let m = cache.get(b); if (!m) cache.set(b, (m = new Map()));
  const key = JSON.stringify(vals), hit = m.get(key);
  if (hit) return hit;
  let E = b.entities, P = b.dyn;
  const each = (ids, f) => { const s = new Set(ids); E = E.map((e) => (s.has(own(e)) ? f(e) : e)); };
  for (let i = 0; i < P.length; i++) {
    const q = P[i], v = vals[q.name];
    if (v == null || v === startValue(b.dyn[i])) continue;
    if (q.k === "stretch") {
      const d = mul(norm(sub(q.p2, q.p1)), v - dist(b.dyn[i].p1, b.dyn[i].p2)), mv = (p) => (p && inBox(p, q.box) ? add(p, d) : p);
      E = E.map((e) => pull(e, q.box, d));
      // the other parameters go along with what they act on
      P = P.map((o) => (o === q ? { ...o, p2: add(o.p2, d) } : { ...o, ...(o.p1 ? { p1: mv(o.p1), p2: mv(o.p2) } : {}), ...(o.p ? { p: mv(o.p) } : {}), ...(o.c ? { c: mv(o.c) } : {}) }));
    } else if (q.k === "array") {
      const s = new Set(q.ids), L = E.filter((e) => s.has(own(e))), d = sub(q.p2, q.p1);
      for (let n = 1; n < Math.min(v, 1000); n++) E = [...E, ...L.map((e) => ({ ...transform(e, mTranslate(d[0] * n, d[1] * n)), id: `${e.id}#${n}` }))];
    } else if (q.k === "rotate") { const M = mRotate(q.c, rad(v)); each(q.ids, (e) => transform(e, M)); }
    else if (q.k === "flip" && v) { const M = mMirror(q.p1, q.p2); each(q.ids, (e) => transform(e, M)); }
    else if (q.k === "vis") { const h = new Set(q.states.find((s) => s.n === v)?.hide || []); if (h.size) E = E.filter((e) => !h.has(own(e))); }
  }
  // the first state hides its parts too when nothing else was chosen
  for (const q of P) if (q.k === "vis" && (vals[q.name] == null || vals[q.name] === q.states[0]?.n)) { const h = new Set(q.states[0]?.hide || []); if (h.size) E = E.filter((e) => !h.has(own(e))); }
  const r = { entities: E, dyn: P };
  if (m.size > 200) m.clear();
  m.set(key, r);
  return r;
}
// Without values of its own an insert shows the first state of the block
const plain = (b) => { const v = b.dyn?.find((q) => q.k === "vis" && q.states[0]?.hide.length); return v ? { [v.name]: v.states[0].n } : null; };
export const partsOf = (b, e) => (b.dyn?.length ? dynParts(b, { ...plain(b), ...e.dyn }).entities : b.entities);

// The nearest allowed value
export function fitValue(q, v) {
  if (q.k === "stretch") { const x = Math.max(1e-3, v); return q.list?.length ? q.list.reduce((a, c) => (Math.abs(c - x) < Math.abs(a - x) ? c : a)) : +x.toFixed(6); }
  if (q.k === "array") return Math.max(1, Math.min(1000, Math.round(v)));
  if (q.k === "rotate") return +((((v % 360) + 360) % 360).toFixed(6));
  return v;
}
export const setDyn = (e, q, v) => { const dyn = { ...e.dyn, [q.name]: fitValue(q, v) }; if (dyn[q.name] === startValue(gctx.blocks[e.name].dyn.find((o) => o.name === q.name))) delete dyn[q.name]; const { dyn: _, ...r } = e; return Object.keys(dyn).length ? { ...r, dyn } : r; };

// Grips of an insert: { p, to(point) } or { p, act() } in the space of the insert. m: from the block to that space
export function dynGrips(e, m) {
  const b = gctx.blocks?.[e.name];
  if (!b?.dyn?.length) return [];
  const D = m[0] * m[3] - m[1] * m[2], W = (p) => [m[0] * p[0] + m[2] * p[1] + m[4], m[1] * p[0] + m[3] * p[1] + m[5]], I = (p) => { const x = p[0] - m[4], y = p[1] - m[5]; return [(m[3] * x - m[2] * y) / D, (m[0] * y - m[1] * x) / D]; };
  return dynParts(b, e.dyn).dyn.map((q) => {
    const v = valueOf(e, q);
    if (q.k === "stretch") { const u = norm(sub(q.p2, q.p1)); return { k: q.k, q, p: W(q.p2), to: (p) => setDyn(e, q, dot(sub(I(p), q.p1), u)) }; }
    if (q.k === "array") { const s = sub(q.p2, q.p1), L = dist(q.p1, q.p2); return { k: q.k, q, p: W(add(q.p1, mul(s, v))), to: (p) => setDyn(e, q, dot(sub(I(p), q.p1), s) / (L * L)) }; }
    if (q.k === "rotate") return { k: q.k, q, p: W(polar(q.c, dist(q.c, q.p), ang(q.c, q.p) + rad(v))), to: (p) => setDyn(e, q, deg(ang(q.c, I(p)) - ang(q.c, q.p))) };
    if (q.k === "flip") return { k: q.k, q, p: W(mul(add(q.p1, q.p2), 0.5)), act: () => setDyn(e, q, !v) };
    const i = q.states.findIndex((s) => s.n === v);
    return { k: q.k, q, p: W(q.p), act: () => setDyn(e, q, q.states[(i + 1) % q.states.length].n) };
  });
}

// For file formats without dynamic blocks: every set of values becomes a block of its own
export function bakeDyn(doc) {
  const has = Object.entries(doc.blocks || {}).filter(([, b]) => b.dyn?.length);
  if (!has.length) return doc;
  const blocks = { ...doc.blocks }, made = new Map();
  const fix = (e) => {
    const b = e.type === "insert" && doc.blocks[e.name];
    if (!b?.dyn?.length) return e;
    const parts = partsOf(b, e), { dyn, ...r } = e;
    if (parts === b.entities) return r;
    const key = JSON.stringify([e.name, dyn || {}]);
    let n = made.get(key);
    if (!n) {
      let i = 1; while (blocks[`${e.name}_${i}`]) i++;
      made.set(key, (n = `${e.name}_${i}`)); blocks[n] = { base: b.base, entities: [] };
      blocks[n].entities = parts.map((c) => fix({ ...c, id: String(c.id).replace("#", "_") }));
    }
    return { ...r, name: n };
  };
  for (const [n, b] of Object.entries(doc.blocks)) { const { dyn, ...r } = b; blocks[n] = { ...r, entities: b.entities.map(fix) }; }
  return { ...doc, entities: doc.entities.map(fix), ...(doc.layouts ? { layouts: doc.layouts.map((l) => (l.entities ? { ...l, entities: l.entities.map(fix) } : l)) } : {}), blocks };
}
