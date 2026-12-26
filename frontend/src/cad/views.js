// 2D entities of projected views, and cropping for detail views. Pure functions; the commands are in commandsView.js.
import { add, sub, mul, dist, polar, ang, segs, segInter, transform, uid, normA, span, TAU, pointInPoly, boxOf } from "./geom";
import { SCALES, freeAreas, sheetGeom, titleBlock } from "./sheet";

// The views seen when one side of the model is taken as the front: n looks out of the paper, x runs to the right.
const FRONTS = { front: [[0, -1, 0], [1, 0, 0]], back: [[0, 1, 0], [-1, 0, 0]], left: [[-1, 0, 0], [0, -1, 0]], right: [[1, 0, 0], [0, 1, 0]], top: [[0, 0, 1], [1, 0, 0]], bottom: [[0, 0, -1], [1, 0, 0]] };
export const VIEW_NAMES = { front: "Ön", top: "Üst", left: "Sol", right: "Sağ", bottom: "Alt", back: "Arka", iso: "İzometrik" };
const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]].map((c) => c + 0);
const minus = (a) => a.map((c) => 0 - c), plus = (...l) => [0, 1, 2].map((i) => l.reduce((s, a) => s + a[i], 0));
export function viewDirs(front = "front", turns = 0) {
  let [n, x] = Array.isArray(front) ? front : FRONTS[front];
  for (let i = 0; i < (turns % 4 + 4) % 4; i++) x = cross3(n, x);
  const y = cross3(n, x);
  return {
    front: { n, x }, top: { n: y, x }, bottom: { n: minus(y), x }, left: { n: minus(x), x: n }, right: { n: x, x: minus(n) }, back: { n: minus(n), x: minus(x) },
    iso: { n: plus(n, x, y), x: plus(x, minus(n)), hidden: false },
  };
}
export const DIRS = viewDirs();

// Origins of the views around the front view at `at`: first angle puts the top view below and the left view on the right,
// third angle puts the top view above and the right view on the right (ISO 5456-2).
export function arrange(boxes, at, gap, third) {
  const f = boxes.front, mid = [(f[0] + f[2]) / 2, (f[1] + f[3]) / 2], o = { front: sub(at, mid) }, [X0, Y0] = o.front;
  const right = (b, x) => [x + gap - b[0], Y0], above = (b) => Y0 + f[3] + gap - b[1], below = (b) => Y0 + f[1] - gap - b[3];
  const near = third ? "right" : "left", far = third ? "left" : "right";
  if (boxes.top) o.top = [X0, third ? above(boxes.top) : below(boxes.top)];
  if (boxes.bottom) o.bottom = [X0, third ? below(boxes.bottom) : above(boxes.bottom)];
  if (boxes[near]) o[near] = right(boxes[near], X0 + f[2]);
  if (boxes[far]) o[far] = [X0 + f[0] - gap - boxes[far][2], Y0];
  const side = boxes[near] ? o[near][0] + boxes[near][2] : X0 + f[2];
  if (boxes.back) o.back = right(boxes.back, side);
  if (boxes.iso) {
    const b = boxes.iso;
    // in the free corner; beside the others when there is no corner
    o.iso = boxes.top || boxes[near] ? [X0 + f[2] + gap - b[0], third ? above(b) : below(b)] : [side + gap - b[0], Y0 + mid[1] - (b[1] + b[3]) / 2];
  }
  return o;
}

// Entities of one projected view with its model origin at o. Ids are derived from the view so that an update keeps dimensions attached.
// On paper the view is drawn at the scale k and carries it, so that dimensions show the size in the model.
export function viewEntities(id, v, o, layers, anno, k = null, centers = true) {
  const has = (n) => (layers.some((l) => l.name === n) ? n : "0"), out = [], K = k || 1, P = (p) => add(mul(p, K), o), ext = 3 * anno;
  const mk = (tag, e) => out.push({ id: `${id}:${tag}`, view: id, group: id, layer: "0", color: "BYLAYER", ...(k ? { vs: k } : {}), ...e });
  const curve = (tag, s, extra) => mk(tag, { ...extra, ...(s.t === "line" ? { type: "line", p1: P(s.p1), p2: P(s.p2) } : s.t === "poly" ? { type: "polyline", pts: s.pts.map(P), closed: false } : { type: s.t, c: P(s.c), r: s.r * K, ...(s.t === "arc" ? { a0: s.a0, a1: s.a1 } : {}) }) });
  v.hatches.forEach((loops, i) => mk(`t${i}`, { type: "hatch", anno: true, pattern: "ANSI31", scale: 2.5, angle: (i % 2) * (Math.PI / 2), lw: 0.25, loops: loops.map((l) => l.map(P)) }));
  v.visible.forEach((s, i) => curve(`v${i}`, s, {}));
  v.hidden.forEach((s, i) => curve(`h${i}`, s, { layer: has("Gizli"), ...(has("Gizli") === "0" ? { ltype: "Hidden", lw: 0.25 } : {}) }));
  (v.smooth || []).forEach((s, i) => curve(`s${i}`, s, { lw: 0.13 })); // where a rounding runs out
  if (!centers) return out;
  const ax = { layer: has("Eksen"), ...(has("Eksen") === "0" ? { ltype: "Center", lw: 0.25 } : {}) };
  v.axes.forEach((s, i) => {
    if (s.t === "mark") { const c = P(s.c), L = s.r * K + ext; mk(`x${i}a`, { ...ax, type: "line", p1: add(c, [-L, 0]), p2: add(c, [L, 0]) }); mk(`x${i}b`, { ...ax, type: "line", p1: add(c, [0, -L]), p2: add(c, [0, L]) }); return; }
    const L = dist(s.p1, s.p2) || 1, u = mul(sub(s.p2, s.p1), ext / L);
    mk(`x${i}`, { ...ax, type: "line", p1: P(sub(s.p1, u)), p2: P(add(s.p2, u)) });
  });
  return out;
}

// Section plane from a cutting line p-q drawn on a view: `look` is the 2D viewing direction (arrow direction).
export function sectionFrame(view, p, q, look) {
  const V = (a) => [0, 1, 2].map((i) => a[0] * view.x[i] + a[1] * view.y[i]), neg = (a) => a.map((c) => -c + 0);
  const n = neg(V(look)), d = sub(q, p), upright = Math.abs(d[1]) >= Math.abs(d[0]);
  // the section keeps the orientation of its parent: lines parallel to the cut stay parallel to it
  const along = V(mul(d, (upright ? Math.sign(d[1]) : Math.sign(d[0])) / Math.hypot(...d)));
  return { n, x: upright ? cross3(along, n) : along, cut: V(mul(sub(p, view.p), 1 / (view.k || 1))), upright };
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

export function detailEntities(ents, c, r, k, to, id = uid("w")) {
  const m = [k, 0, 0, k, to[0] - k * c[0], to[1] - k * c[1]];
  return ents.filter((e) => !["dim", "sym", "leader", "text", "table", "xline", "ray"].includes(e.type)).flatMap((e) => cropToCircle(e, c, r)).map((e) => ({ ...transform(e, m), ...(e.type === "hatch" ? { scale: e.scale } : {}), group: id, vs: k * (e.vs || 1) }));
}

// ---------- views on a sheet ----------
const SOFT = new Set(["dim", "sym", "leader", "text", "table", "viewport"]);
// The view a point belongs to: { id, k, sym, box }, by the distance to what is drawn of it
export function viewNear(ents, p, all = true) {
  const V = new Map();
  for (const e of ents) {
    const id = e.view || (all && e.vs && e.group);
    if (!id) continue;
    if (!V.has(id)) V.set(id, { id, k: null, sym: null, box: [Infinity, Infinity, -Infinity, -Infinity] });
    const v = V.get(id);
    if (e.type === "sym") { if (e.kind === "view") v.sym = e; continue; }
    if (SOFT.has(e.type)) continue;
    v.k = v.k || e.vs || null;
    const b = boxOf(e);
    v.box = [Math.min(v.box[0], b[0]), Math.min(v.box[1], b[1]), Math.max(v.box[2], b[2]), Math.max(v.box[3], b[3])];
  }
  const far = (b) => Math.hypot(Math.max(b[0] - p[0], 0, p[0] - b[2]), Math.max(b[1] - p[1], 0, p[1] - b[3])), size = (b) => (b[2] - b[0]) * (b[3] - b[1]);
  return [...V.values()].filter((v) => v.box[0] <= v.box[2]).reduce((m, v) => { const d = far(v.box) - (m ? far(m.box) : 0); return !m || d < -1e-9 || (Math.abs(d) <= 1e-9 && size(v.box) < size(m.box)) ? v : m; }, null);
}
export const hasViews = (ents) => !!ents?.some((e) => e.type === "sym" && e.kind === "view" && e.n);
// Dimensions placed on views without touching an object of theirs still show the size in the model.
export const viewDims = (prev, ents) => {
  if (!hasViews(ents) || ents.length <= prev.length) return ents;
  const old = new Set(prev.map((e) => e.id));
  return ents.map((e) => { const p = e.type === "dim" && !e.vs && !old.has(e.id) && (e.p1 || e.c), v = p && viewNear(ents, p); return v?.k ? { ...e, vs: v.k } : e; });
};

const GAP = 25, RIM = 8;
const grow = (b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])];
// Where the views go on a sheet: { scale, iso, at: { view: origin }, fits }. Without a wanted scale the largest standard one that
// fits is taken; the isometric view may be smaller than the others, down to a fifth, when it alone stands in the way.
export function placeViews(boxes, sheet, third, wanted) {
  const { H } = sheetGeom(sheet), A = freeAreas(sheet);
  const at = (k, iso = k) => {
    const B = Object.fromEntries(Object.entries(boxes).map(([n, b]) => [n, b.map((x) => x * (n === "iso" ? iso : k))])), org = arrange(B, [0, 0], GAP, third);
    const all = Object.entries(org).map(([n, o]) => [B[n][0] + o[0], B[n][1] + o[1], B[n][2] + o[0], B[n][3] + o[1]]).reduce(grow), w = all[2] - all[0] + 2 * RIM, h = all[3] - all[1] + 2 * RIM;
    const a = A.find((r) => w <= r.w && h <= r.h), r = a || A[0], c = [r.x + r.w / 2 - (all[0] + all[2]) / 2, H - r.y - r.h / 2 - (all[1] + all[3]) / 2];
    return { scale: k, iso, fits: !!a, at: Object.fromEntries(Object.entries(org).map(([n, o]) => [n, add(o, c)])) };
  };
  const best = (k) => (boxes.iso ? SCALES.filter((s) => s <= k && s >= k / 5 - 1e-9) : [k]).map((s) => at(k, s)).find((r) => r.fits);
  if (wanted) return best(wanted) || at(wanted);
  for (const k of SCALES) { const r = best(k); if (r) return r; }
  return at(SCALES[SCALES.length - 1]);
}
// The label object that remembers how a view was taken; p is its origin on the paper
export const viewSym = (id, v, o, anno, extra = {}) => { const k = extra.k || 1; return { id: uid(), type: "sym", anno: true, kind: "view", view: id, group: id, p: o, n: v.n, x: v.x, y: v.y, q: add(o, [((v.bbox[0] + v.bbox[2]) / 2) * k, v.bbox[3] * k + 6 * anno]), ...extra }; };

// A new drawing sheet from projected views: { layout, scale, fits }
//   o: { id, name, part (the part of an assembly that it shows), front, turns, sheet: { paper, orient, projection, ... }, scale, hidden, smooth, centers }
export function drawingSheet(o, projected, base) {
  const third = o.sheet.projection === 3, P = placeViews(Object.fromEntries(projected.map((v) => [v.id, v.bbox])), o.sheet, third, o.scale), k = P.scale;
  const entities = projected.flatMap((v) => { const id = uid("v"), at = P.at[v.id], own = v.id === "iso" ? P.iso : k; return [...viewEntities(id, v, at, base.layers, 1, own, o.centers), { th: base.settings.dimtxt, layer: base.layers.some((l) => l.name === "Ölçü") ? "Ölçü" : "0", color: "BYLAYER", ...viewSym(id, v, at, 1, { ...(o.part ? { part: o.part } : {}), k: own, ...(own !== k ? { label: VIEW_NAMES.iso, vs: own, of: "sheet" } : {}), role: v.id, hidden: o.hidden && v.id !== "iso", smooth: o.smooth, centers: o.centers }) }]; });
  return { layout: { id: o.id, name: o.name, ...(o.part ? { part: o.part } : {}), sheet: { ...o.sheet, scale: k }, entities }, scale: k, fits: P.fits };
}

// The objects of a sheet after its paper or scale changed: views, sizes and notes move together, letters keep their height.
export function refit(ents, was, now) {
  const mid = (s) => { const a = freeAreas(s)[0]; return [a.x + a.w / 2, sheetGeom(s).H - a.y - a.h / 2]; }, r = now.scale / was.scale, a = mid(was), b = mid(now);
  if (Math.abs(r - 1) < 1e-9 && dist(a, b) < 1e-9) return ents;
  const m = [r, 0, 0, r, b[0] - r * a[0], b[1] - r * a[1]];
  return ents.map((e) => {
    if (e.type === "viewport") return e;
    if (["text", "table", "insert", "image"].includes(e.type) && !e.vs) return transform(e, [1, 0, 0, 1, (r - 1) * e.p[0] + m[4], (r - 1) * e.p[1] + m[5]]);
    return { ...transform(e, m), ...(e.vs ? { vs: e.vs * r } : {}), ...(e.kind === "view" && e.k ? { k: e.k * r } : {}) };
  });
}
// The largest standard scale at which what is drawn on the sheet still fits
export function sheetFit(ents, sheet) {
  const L = ents.filter((e) => e.type !== "viewport"), b = L.length ? L.map(boxOf).reduce(grow) : [0, 0, 1, 1], A = freeAreas(sheet);
  return SCALES.find((s) => A.some((a) => ((b[2] - b[0]) * s) / sheet.scale <= a.w && ((b[3] - b[1]) * s) / sheet.scale <= a.h)) || SCALES[SCALES.length - 1];
}
export function offSheet(ents, sheet) {
  const g = sheetGeom(sheet), f = g.frame, t = titleBlock(sheet), tb = [t.x, g.H - t.y];
  return ents.some((e) => { if (!e.vs) return false; const b = boxOf(e); return b[0] < f.x || b[2] > f.x + f.w || b[1] < g.H - f.y - f.h || b[3] > g.H - f.y || (b[2] > tb[0] && b[1] < tb[1]); });
}

// The objects of a sheet (or of the model) with their views taken anew; `got` maps view ids to projections.
export function renewViews(ents, got, layers, anno) {
  const L = ents.filter((e) => e.type === "sym" && e.kind === "view" && got.has(e.view));
  if (!L.length) return ents;
  const fresh = L.flatMap((s) => viewEntities(s.view, got.get(s.view), s.p, layers, anno, s.k || null, s.centers !== false));
  let out = [...ents.filter((e) => !(got.has(e.view) && e.type !== "sym")), ...fresh];
  // enlarged details are cut out of the new views
  for (const d of out.filter((e) => e.type === "sym" && e.kind === "view" && e.times)) {
    const ring = out.find((e) => e.id === d.of);
    if (!ring) continue;
    const src = out.filter((e) => e.group !== d.group && e.view);
    out = [...out.filter((e) => e.group !== d.group || e.type === "sym" || e.edge), ...detailEntities(src, ring.p, ring.r, d.times, d.p, d.group)];
  }
  return out;
}
