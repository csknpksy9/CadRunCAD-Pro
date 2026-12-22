// 2D entities of projected views, and cropping for detail views. Pure functions; the commands are in commandsView.js.
import { add, sub, mul, dist, polar, ang, segs, segInter, transform, uid, normA, span, TAU, pointInPoly } from "./geom";

export const DIRS = {
  front: { n: [0, -1, 0], x: [1, 0, 0] }, top: { n: [0, 0, 1], x: [1, 0, 0] }, left: { n: [-1, 0, 0], x: [0, -1, 0] },
  right: { n: [1, 0, 0], x: [0, 1, 0] }, iso: { n: [1, -1, 1], x: [1, 1, 0], hidden: false },
};

// Origins of the views around the front view at `at`: first angle puts the top view below and the left view on the right,
// third angle puts the top view above and the right view on the right (ISO 5456-2).
export function arrange(boxes, at, gap, third) {
  const f = boxes.front, mid = [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2], o = { front: sub(at, mid) };
  const side = third ? "right" : "left", s = boxes[side], X = o.front[0] + f[2] + gap;
  if (boxes.top) o.top = [o.front[0], third ? o.front[1] + f[3] + gap - boxes.top[1] : o.front[1] + f[1] - gap - boxes.top[3]];
  if (s) o[side] = [X - s[0], o.front[1]];
  if (boxes.iso) o.iso = [X - boxes.iso[0], third ? o.front[1] + f[3] + gap - boxes.iso[1] : o.front[1] + f[1] - gap - boxes.iso[3]];
  return o;
}

// Entities of one projected view with its model origin at o. Ids are derived from the view so that an update keeps dimensions attached.
export function viewEntities(id, v, o, layers, anno) {
  const has = (n) => (layers.some((l) => l.name === n) ? n : "0"), out = [], P = (p) => add(p, o), ext = 3 * anno;
  const mk = (tag, e) => out.push({ id: `${id}:${tag}`, view: id, group: id, layer: "0", color: "BYLAYER", ...e });
  const curve = (tag, s, extra) => mk(tag, { ...extra, ...(s.t === "line" ? { type: "line", p1: P(s.p1), p2: P(s.p2) } : s.t === "poly" ? { type: "polyline", pts: s.pts.map(P), closed: false } : { type: s.t, c: P(s.c), r: s.r, ...(s.t === "arc" ? { a0: s.a0, a1: s.a1 } : {}) }) });
  v.hatches.forEach((loops, i) => mk(`t${i}`, { type: "hatch", anno: true, pattern: "ANSI31", scale: 2.5, angle: (i % 2) * (Math.PI / 2), lw: 0.25, loops: loops.map((l) => l.map(P)) }));
  v.visible.forEach((s, i) => curve(`v${i}`, s, {}));
  v.hidden.forEach((s, i) => curve(`h${i}`, s, { layer: has("Gizli"), ...(has("Gizli") === "0" ? { ltype: "Hidden", lw: 0.25 } : {}) }));
  const ax = { layer: has("Eksen"), ...(has("Eksen") === "0" ? { ltype: "Center", lw: 0.25 } : {}) };
  v.axes.forEach((s, i) => {
    if (s.t === "mark") { const c = P(s.c), L = s.r + ext; mk(`x${i}a`, { ...ax, type: "line", p1: add(c, [-L, 0]), p2: add(c, [L, 0]) }); mk(`x${i}b`, { ...ax, type: "line", p1: add(c, [0, -L]), p2: add(c, [0, L]) }); return; }
    const L = dist(s.p1, s.p2) || 1, u = mul(sub(s.p2, s.p1), ext / L);
    mk(`x${i}`, { ...ax, type: "line", p1: P(sub(s.p1, u)), p2: P(add(s.p2, u)) });
  });
  return out;
}

// Section plane from a cutting line p-q drawn on a view: `look` is the 2D viewing direction (arrow direction).
export function sectionFrame(view, p, q, look) {
  const V = (a) => [0, 1, 2].map((i) => a[0] * view.x[i] + a[1] * view.y[i]), neg = (a) => a.map((c) => -c + 0);
  const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const n = neg(V(look)), d = sub(q, p), upright = Math.abs(d[1]) >= Math.abs(d[0]);
  // the section keeps the orientation of its parent: lines parallel to the cut stay parallel to it
  const along = V(mul(d, (upright ? Math.sign(d[1]) : Math.sign(d[0])) / Math.hypot(...d)));
  return { n, x: upright ? cross3(along, n) : along, cut: V(sub(p, view.p)), upright };
}

// The part of an entity inside the circle (c, r), as new entities.
export function cropToCircle(e, c, r) {
  const ring = { t: "arc", c, r, a0: 0, a1: TAU, full: true }, inC = (p) => dist(p, c) < r;
  if (e.type === "hatch") {
    const loops = e.loops.map((l) => clipToCircle(l, c, r)).filter((l) => l.length > 2);
    return loops.length ? [{ ...e, id: uid(), loops, bnd: undefined, seed: undefined }] : [];
  }
  const base = { layer: e.layer, color: e.color, ...(e.lw ? { lw: e.lw } : {}), ...(e.ltype ? { ltype: e.ltype } : {}) }, out = [];
  for (const s of segs(e)) {
    const X = segInter(s, ring);
    if (s.t === "line") {
      const L = dist(s.a, s.b);
      if (L < 1e-9) continue;
      const T = [0, ...X.map((p) => dist(s.a, p) / L).sort((a, b) => a - b), 1], at = (t) => add(s.a, mul(sub(s.b, s.a), t));
      for (let i = 0; i < T.length - 1; i++) if (T[i + 1] - T[i] > 1e-9 && inC(at((T[i] + T[i + 1]) / 2))) out.push({ ...base, id: uid(), type: "line", p1: at(T[i]), p2: at(T[i + 1]) });
    } else {
      const S = span(s.a0, s.a1);
      if (s.full && !X.length) { if (inC(polar(s.c, s.r, 0))) out.push({ ...base, id: uid(), type: "circle", c: s.c, r: s.r }); continue; }
      const start = s.full ? ang(s.c, X[0]) : s.a0, T = [0, ...X.map((p) => normA(ang(s.c, p) - start)).filter((t) => t > 1e-9 && t < S - 1e-9).sort((a, b) => a - b), S];
      for (let i = 0; i < T.length - 1; i++) if (inC(polar(s.c, s.r, start + (T[i] + T[i + 1]) / 2))) out.push({ ...base, id: uid(), type: "arc", c: s.c, r: s.r, a0: start + T[i], a1: start + T[i + 1] });
    }
  }
  return out;
}
// Sutherland-Hodgman clipping of a loop against a fine polygon standing in for the circle.
function clipToCircle(loop, c, r) {
  const N = 72, C = Array.from({ length: N }, (_, i) => polar(c, r, (i * TAU) / N));
  let L = loop;
  if (L.every((p) => pointInPoly(p, C))) return L;
  for (let i = 0; i < N && L.length; i++) {
    const a = C[i], b = C[(i + 1) % N], side = (p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]), out = [];
    L.forEach((p, k) => {
      const q = L[(k + 1) % L.length], sp = side(p), sq = side(q);
      if (sp >= 0) out.push(p);
      if (sp * sq < 0) out.push(add(p, mul(sub(q, p), sp / (sp - sq))));
    });
    L = out;
  }
  return L;
}

export function detailEntities(ents, c, r, k, to) {
  const m = [k, 0, 0, k, to[0] - k * c[0], to[1] - k * c[1]], id = uid("w");
  return ents.filter((e) => !["dim", "sym", "leader", "text", "table", "xline", "ray"].includes(e.type)).flatMap((e) => cropToCircle(e, c, r)).map((e) => ({ ...transform(e, m), ...(e.type === "hatch" ? { scale: e.scale } : {}), group: id, vs: k * (e.vs || 1) }));
}
