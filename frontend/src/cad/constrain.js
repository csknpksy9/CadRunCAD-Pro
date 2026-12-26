// Constraints that stay with the drawing: relations between objects (doc.cons) and dimensions that hold their value (dim.par).
// After every edit the objects tied together are solved again: what was edited stays, the others follow.
//   doc.cons: [{ id, k, a: [[entity id, part], ...], ... }]    dim.par: { name, expr }    doc.params: [{ name, expr }]
// A part is a point ("p1", "p2", "c", "a", "b", "p", a corner number, "m" + side number) or a curve ("e", "s" + side number).
import { everyFeature } from "./parts";
import { dist, sub, add, mul, dot, cross, norm, perp, len, polar, mid, span, polySegs, ellipseAt, ellipseOpen, isClosed, uid } from "./geom";
import { splineNurbs, nurbsPoint } from "./nurbs";
import { drive, again, measured, solve, tidy } from "./drive";
import { linearDir } from "./dims";
import { findRefs, retie, sideOn, sidesAt, recut } from "./assoc";
import { calc } from "./calc";
import { idMap } from "./lookup";
import { regular, alikeCorners, chamfersOf } from "./regular";

export const KINDS = {
  coin: { l: "Çakışık", g: "•" }, coll: { l: "Doğrusal hizalı", g: "⟋" }, conc: { l: "Eş merkezli", g: "◎" }, fix: { l: "Sabit", g: "⚓" }, par: { l: "Paralel", g: "∥" }, perp: { l: "Dik", g: "⊥" },
  hor: { l: "Yatay", g: "―" }, ver: { l: "Düşey", g: "❘" }, tan: { l: "Teğet", g: "⌒" }, smooth: { l: "Yumuşak geçiş", g: "∿" }, sym: { l: "Simetrik", g: "⋈" }, eq: { l: "Eşit", g: "=" }, reg: { l: "Düzgün çokgen", g: "⬡" },
};
const T = 1e-6;
const isCurve = (part) => part === "e" || /^s\d+$/.test(part);

// ---------- parts of an object ----------
// The unknowns of an object, and the object made from them again. t: "x"/"y" place, "l" length, "a" angle or ratio
// whole: also for a regular polygon all its corners, instead of its centre, size and direction
const codec = (e, whole) => {
  const pt = (p) => [["x", p[0]], ["y", p[1]]];
  switch (e.type) {
    case "line": return { v: [...pt(e.p1), ...pt(e.p2)], put: (x) => ({ ...e, p1: [x[0], x[1]], p2: [x[2], x[3]] }) };
    case "circle": return { v: [...pt(e.c), ["l", e.r]], put: (x) => ({ ...e, c: [x[0], x[1]], r: x[2] }) };
    case "arc": return { v: [...pt(e.c), ["l", e.r], ["a", e.a0], ["a", e.a1]], put: (x) => ({ ...e, c: [x[0], x[1]], r: x[2], a0: x[3], a1: x[4] }) };
    case "ellipse": return { v: [...pt(e.c), ["l", e.rx], ["l", e.ry], ["a", e.rot || 0]], put: (x) => ({ ...e, c: [x[0], x[1]], rx: x[2], ry: x[3], rot: x[4] }) };
    case "polyline": {
      const R = !whole && regular(e);
      if (R) {
        const J = e.pts.slice(0, R.m), B = J.map((_, i) => i).filter((i) => Math.abs(e.bulges?.[i] || 0) > 1e-9), a = (p) => { const t = Math.atan2(p[1] - R.c[1], p[0] - R.c[0]); return t < 1e-9 - Math.PI ? Math.PI : t; };
        return { reg: true, v: [...pt(R.c), ...J.flatMap((p) => [["l", dist(p, R.c)], ["a", a(p)]]), ...B.map((i) => ["a", e.bulges[i]])], put: (x) => ({ ...e, pts: e.pts.map((_, i) => { const j = i % R.m; return polar([x[0], x[1]], x[2 + 2 * j], x[3 + 2 * j] + Math.floor(i / R.m) * R.t); }), ...(B.length ? { bulges: e.bulges.map((b, i) => { const j = B.indexOf(i % R.m); return j < 0 ? b : x[2 + 2 * R.m + j]; }) } : {}) }) };
      }
      const n = e.pts.length, B = (e.bulges || []).map((b, i) => (Math.abs(b) > 1e-9 ? i : -1)).filter((i) => i >= 0 && i < n);
      return { n, B, v: [...e.pts.flatMap(pt), ...B.map((i) => ["a", e.bulges[i]])], put: (x) => ({ ...e, pts: e.pts.map((_, i) => [x[2 * i], x[2 * i + 1]]), ...(B.length ? { bulges: e.bulges.map((b, i) => { const j = B.indexOf(i); return j < 0 ? b : x[2 * n + j]; }) } : {}) }) };
    }
    case "spline": { const k = e.cv ? "cv" : "pts"; return { v: e[k].flatMap(pt), put: (x) => ({ ...e, [k]: e[k].map((_, i) => [x[2 * i], x[2 * i + 1]]) }) }; }
    case "xline": case "ray": return { v: [...pt(e.p), ["a", Math.atan2(e.dir[1], e.dir[0])]], put: (x) => ({ ...e, p: [x[0], x[1]], dir: [Math.cos(x[2]), Math.sin(x[2])] }) };
    default: return e.p ? { v: pt(e.p), put: (x) => ({ ...e, p: [x[0], x[1]] }) } : null;
  }
};
export const canTie = (e) => !!codec(e) && e.type !== "viewport";
// which unknowns a part depends on
const uses = (e, part, c) => {
  const all = c.v.map((_, i) => i);
  if (e.type === "line" && part !== "e" && part !== "m") return part === "p1" ? [0, 1] : [2, 3];
  if (part === "c") return [0, 1];
  if (c.reg) return all;
  if (e.type !== "polyline") return all;
  if (typeof part === "number") return [2 * part, 2 * part + 1];
  const i = +part.slice(1), j = (i + 1) % c.n, b = c.B.indexOf(i);
  return [2 * i, 2 * i + 1, 2 * j, 2 * j + 1, ...(b < 0 ? [] : [2 * c.n + b])];
};
const splineEnd = (e, part) => { const c = splineNurbs(e), n = c.cv.length; return part === "a" ? nurbsPoint(c, c.kn[c.deg]) : nurbsPoint(c, c.kn[n]); };
// The place of a point part, or null when the object has no such part
export function pointOf(e, part) {
  switch (e.type) {
    case "line": return part === "p1" ? e.p1 : part === "p2" ? e.p2 : part === "m" ? mid(e.p1, e.p2) : null;
    case "polyline": {
      if (typeof part === "number") return e.pts[part] || null;
      if (part === "c") return regular(e)?.c || null;
      const s = /^[mc]\d+$/.test(part) && polySegs(e)[+part.slice(1)];
      return !s ? null : part[0] === "c" ? s.c || null : s.t === "line" ? mid(s.p1, s.p2) : polar(s.c, s.r, s.a0 + span(s.a0, s.a1) / 2);
    }
    case "arc": return part === "c" ? e.c : part === "a" ? polar(e.c, e.r, e.a0) : part === "b" ? polar(e.c, e.r, e.a1) : part === "m" ? polar(e.c, e.r, e.a0 + span(e.a0, e.a1) / 2) : null;
    case "circle": return part === "c" ? e.c : null;
    case "ellipse": return part === "c" ? e.c : ellipseOpen(e) && part === "a" ? ellipseAt(e, e.t0) : ellipseOpen(e) && part === "b" ? ellipseAt(e, e.t1) : null;
    case "spline": return isClosed(e) || (part !== "a" && part !== "b") ? null : splineEnd(e, part);
    default: return part === "p" ? e.p || null : null;
  }
}
// A curve part: { t: "line", p1, p2 } or { t: "arc", c, r } or { t: "ellipse" | "spline", e }
export function curveOfPart(e, part) {
  switch (e.type) {
    case "line": return part === "e" ? { t: "line", p1: e.p1, p2: e.p2 } : null;
    case "xline": case "ray": return part === "e" ? { t: "line", p1: e.p, p2: add(e.p, e.dir) } : null;
    case "circle": case "arc": return part === "e" ? { t: "arc", c: e.c, r: e.r } : null;
    case "ellipse": case "spline": return part === "e" ? { t: e.type, e } : null;
    case "polyline": return (/^s\d+$/.test(part) && polySegs(e)[+part.slice(1)]) || null;
    default: return null;
  }
}
const sides = (e) => (e.type === "polyline" ? polySegs(e).map((_, i) => `s${i}`) : curveOfPart(e, "e") ? ["e"] : []);
const pointParts = (e) => (e.type === "polyline" ? [...e.pts.keys(), ...polySegs(e).flatMap((s, i) => (s.t === "arc" ? [`m${i}`, `c${i}`] : [`m${i}`])), ...(regular(e) ? ["c"] : [])] : ["p1", "p2", "m", "c", "a", "b", "p"]).filter((k) => pointOf(e, k));
const partOf = (e, part) => (isCurve(part) ? curveOfPart(e, part) : pointOf(e, part));
// The ends of a curve part as point parts
const endsOf = (e, part) => (e.type === "line" ? ["p1", "p2"] : e.type === "polyline" ? [+part.slice(1), (+part.slice(1) + 1) % e.pts.length] : ["a", "b"].filter((k) => pointOf(e, k)));

export function nearestPoint(e, p) { return pointParts(e).map((k) => [dist(pointOf(e, k), p), k]).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null; }
export function nearestSide(e, p) {
  const far = (s) => { if (s.t !== "line") return Math.abs(dist(s.c, p) - s.r); const u = sub(s.p2, s.p1), k = Math.max(0, Math.min(1, dot(sub(p, s.p1), u) / (dot(u, u) || 1))); return dist(p, add(s.p1, mul(u, k))); };
  const L = sides(e);
  return L.length < 2 ? L[0] || null : L.map((k) => [far(curveOfPart(e, k)), k]).sort((a, b) => a[0] - b[0])[0][1];
}

// ---------- what a constraint asks for ----------
const dirOf = (s) => norm(sub(s.p2, s.p1));
const along = (s, p) => { const u = dirOf(s); return cross(u, sub(p, s.p1)); };
// The direction in which a curve leaves its end point, and how strongly it bends there
function leaving(e, part, end) {
  const s = curveOfPart(e, part), p = pointOf(e, end);
  if (s.t === "line") return { u: norm(sub(near(s.p1, p) ? s.p2 : s.p1, p)), k: [0, 0] };
  if (s.t === "arc") {
    const first = e.type === "arc" ? end === "a" : (end === +part.slice(1)) !== !!s.cw, r = norm(sub(p, s.c));
    return { u: first ? perp(r) : mul(perp(r), -1), k: mul(r, -1 / s.r) };
  }
  if (s.t === "spline") {
    const c = splineNurbs(e), P = end === "a" ? c.cv : [...c.cv].reverse(), d = c.deg, kn = end === "a" ? c.kn : c.kn.map((v) => -v).reverse(), W = c.w ? (end === "a" ? c.w : [...c.w].reverse()) : null;
    const h1 = kn[d + 1] - kn[1], h2 = kn[d + 2] - kn[2], h = kn[d + 1] - kn[2], w = W ? W.map((q) => q / W[0]) : null;
    let d1 = mul(sub(P[1], P[0]), d / h1);
    let d2 = d > 1 && P[2] ? mul(sub(mul(sub(P[2], P[1]), d / h2), d1), (d - 1) / h) : [0, 0];
    if (w) { // derivatives of the quotient
      const H = P.slice(0, 3).map((q, i) => [q[0] * w[i], q[1] * w[i], w[i]]), D = (a, b, k) => a.map((v, i) => (b[i] - v) * k), A1 = D(H[0], H[1], d / h1), A2 = H[2] && d > 1 ? D(A1, D(H[1], H[2], d / h2), (d - 1) / h) : [0, 0, 0];
      d1 = [0, 1].map((i) => A1[i] - A1[2] * P[0][i]);
      d2 = [0, 1].map((i) => A2[i] - 2 * A1[2] * d1[i] - A2[2] * P[0][i]);
    }
    const L = len(d1) || 1e-12, u = mul(d1, 1 / L), z = cross(d1, d2) / L ** 3;
    return { u, k: mul(perp(u), z) };
  }
  const t = end === "a" ? e.t0 : e.t1, h = 1e-4 * (end === "a" ? 1 : -1), q = [0, h, 2 * h].map((v) => ellipseAt(e, t + v)), d1 = sub(q[1], q[0]), d2 = add(sub(q[2], mul(q[1], 2)), q[0]), L = len(d1);
  return { u: mul(d1, 1 / L), k: mul(perp(mul(d1, 1 / L)), cross(d1, d2) / L ** 3) };
}
const near = (a, b, t = T) => Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t;
const mirror = (p, s) => { const u = dirOf(s), v = sub(p, s.p1); return add(s.p1, sub(mul(u, 2 * dot(u, v)), v)); };

// The deviations of a constraint. k turns lengths into parts of the size of the shape.
function lack(o, get, k) {
  const E = o.a.map((r) => get(r[0])), G = o.a.map((r, i) => partOf(E[i], r[1])), [A, B, C] = G;
  if (G.some((g) => !g)) return [NaN];
  switch (o.k) {
    case "coin": {
      if (!isCurve(o.a[1][1])) return [(B[0] - A[0]) * k, (B[1] - A[1]) * k];
      if (B.t === "line") return [along(B, A) * k];
      if (B.t === "arc") return [(dist(A, B.c) - B.r) * k];
      if (B.t === "ellipse") { const q = sub(A, B.e.c), r = B.e.rot || 0, x = (q[0] * Math.cos(r) + q[1] * Math.sin(r)) / B.e.rx, y = (-q[0] * Math.sin(r) + q[1] * Math.cos(r)) / B.e.ry; return [(Math.hypot(x, y) - 1) * Math.min(B.e.rx, B.e.ry) * k]; }
      const f = foot(B.e, A); return [dot(sub(A, f.p), f.n) * k];
    }
    case "coll": return [along(A, B.p1) * k, along(A, B.p2) * k];
    case "conc": return [(A.c[0] - B.c[0]) * k, (A.c[1] - B.c[1]) * k];
    case "fix": return o.v.map((v, i) => { const q = codec(E[0], true), at = isCurve(o.a[0][1]) ? q.v[i] : ["x", A[i]]; return (at[1] - v) * (at[0] === "a" ? 1 : k); });
    case "cut": return [cross(dirOf(A), dirOf(B)) - o.v];
    case "par": return [cross(dirOf(A), dirOf(B))];
    case "perp": return [dot(dirOf(A), dirOf(B))];
    case "hor": case "ver": { const v = G.length === 1 ? dirOf(A) : mul(sub(B, A), k), t = (o.v || 0) + (o.k === "ver" ? Math.PI / 2 : 0); return [cross([Math.cos(t), Math.sin(t)], v)]; }
    case "tan": {
      if (o.at) { const p = leaving(E[0], o.a[0][1], o.at[0]), q = leaving(E[1], o.a[1][1], o.at[1]); return [cross(p.u, q.u)]; }
      const L = A.t === "line" ? A : B.t === "line" ? B : null, S = L === A ? B : A;
      if (L && S.t === "arc") return [(Math.abs(along(L, S.c)) - S.r) * k];
      if (L && S.t === "ellipse") { const n = perp(dirOf(L)), r = S.e.rot || 0; return [(Math.abs(along(L, S.e.c)) - Math.hypot(S.e.rx * dot(n, [Math.cos(r), Math.sin(r)]), S.e.ry * dot(n, [-Math.sin(r), Math.cos(r)]))) * k]; }
      if (A.t === "arc" && B.t === "arc") return [(dist(A.c, B.c) - (o.in ? Math.abs(A.r - B.r) : A.r + B.r)) * k];
      return [NaN];
    }
    case "smooth": { const p = leaving(E[0], o.a[0][1], o.at[0]), q = leaving(E[1], o.a[1][1], o.at[1]), d = sub(p.k, q.k); return [cross(p.u, q.u), (dot(d, perp(p.u)) / k) * 0.1]; }
    case "sym": {
      if (!isCurve(o.a[0][1])) { const m = mirror(A, C); return [(m[0] - B[0]) * k, (m[1] - B[1]) * k]; }
      if (A.t === "line") return [along(B, mirror(A.p1, C)) * k, along(B, mirror(A.p2, C)) * k];
      const m = mirror(A.c, C); return [(m[0] - B.c[0]) * k, (m[1] - B.c[1]) * k, (A.r - B.r) * k];
    }
    case "eq": return [((A.t === "line" ? dist(A.p1, A.p2) - dist(B.p1, B.p2) : A.r - B.r)) * k];
    default: return [];
  }
}
// The nearest place on a spline, with the normal there
function foot(e, p) {
  const c = splineNurbs(e), a = c.kn[c.deg], b = c.kn[c.cv.length], n = Math.max(24, c.cv.length * 6);
  let u = a, best = Infinity;
  for (let i = 0; i <= n; i++) { const t = a + ((b - a) * i) / n, d = dist(nurbsPoint(c, t), p); if (d < best) { best = d; u = t; } }
  let h = (b - a) / n, l = Math.max(a, u - h), r = Math.min(b, u + h);
  const g = (Math.sqrt(5) - 1) / 2;
  for (let i = 0; i < 40; i++) { const x = r - g * (r - l), y = l + g * (r - l); if (dist(nurbsPoint(c, x), p) < dist(nurbsPoint(c, y), p)) r = y; else l = x; }
  u = (l + r) / 2; h = (b - a) * 1e-5;
  return { p: nurbsPoint(c, u), n: perp(norm(sub(nurbsPoint(c, Math.min(b, u + h)), nurbsPoint(c, Math.max(a, u - h))))) };
}

// ---------- values held by dimensions ----------
const angular = (d) => d.kind === "angular";
const shown = (d) => (angular(d) ? measured(d) : (measured(d) / (d.vs || 1)) * (d.lfac || 1));
const inner = (d, v) => (angular(d) ? v : (v * (d.vs || 1)) / (d.lfac || 1));
const refOf = (d, ents) => (d.ref && Object.keys(d.ref).length ? d.ref : findRefs(d, ents));
export const isPar = (e) => e.type === "dim" && !!e.par;
const quick = (d) => (angular(d) ? measured(d) : d.r != null ? (d.kind === "diameter" ? 2 * d.r : d.kind === "arclen" ? measured(d) : d.r) : d.kind === "aligned" ? dist(d.p1, d.p2) : Math.abs(dot(sub(d.p2, d.p1), linearDir(d))));

// The dimensions with a name in a list of objects, and those in the sketches of 3D features that are not open
const parsIn = new WeakMap();
export const parsOf = (ents) => { let L = parsIn.get(ents); if (!L) parsIn.set(ents, (L = ents.filter(isPar))); return L; };
export const sketchPars = (doc) => everyFeature(doc).flatMap((f) => (f.type === "sketch" && f.params.ents && f.id !== doc.space?.id ? parsOf(f.params.ents) : []));

// All named values of a drawing: { name: number or null }, following the formulas. Sketches may use each other's sizes.
export function valuesOf(doc, ents = doc.entities) {
  const src = new Map([...sketchPars(doc).map((d) => d.par), ...ents.filter(isPar).map((d) => d.par), ...(doc.params || [])].map((q) => [q.name.toLowerCase(), q.expr])), out = Object.create(null), open = new Set();
  const get = (n) => {
    if (n in out) return out[n];
    if (!src.has(n) || open.has(n)) return null;
    open.add(n); const v = calc(src.get(n), get); open.delete(n);
    return (out[n] = v);
  };
  for (const n of src.keys()) get(n);
  return out;
}
export const nameOk = (n) => /^[a-zçğıöşü_][a-z0-9çğıöşü_]*$/i.test(n) && calc(`${n}(1)`) == null && n.toLowerCase() !== "pi";
// Names in use: in the open space, in the sketches and in the table of the user's own values
export const usedNames = (doc) => new Set([...doc.entities.filter(isPar), ...sketchPars(doc), ...(doc.space?.kind === "sketch" ? parsOf(doc.model || []) : [])].map((d) => d.par.name).concat((doc.params || []).map((p) => p.name)).map((n) => n.toLowerCase()));
export function freshName(doc, base) { const used = usedNames(doc); let i = 1; while (used.has(`${base}${i}`)) i++; return `${base}${i}`; }
export const baseName = (d) => ({ angular: "açı", radius: "yarıçap", jogged: "yarıçap", diameter: "çap" }[d.kind] || "d");
export const swapName = (expr, from, to) => String(expr).replace(/[a-zçğıöşü_][a-z0-9çğıöşü_]*/gi, (w) => (w.toLowerCase() === from.toLowerCase() ? to : w));

// ---------- solving ----------
// The rounded and cut corners of an outline: the side number and what tells their size, a radius or the two legs of a chamfer
const cornersOf = (e) => [
  ...polySegs(e).flatMap((s, i) => (s.t === "arc" ? [{ i, read: (q) => [curveOfPart(q, `s${i}`).r ?? NaN] }] : [])),
  ...chamfersOf(e).map(([i, a, b]) => ({ i, read: (q) => { const [c, u, w] = [i, a, b].map((n) => curveOfPart(q, `s${n}`)), v = sub(c.p2, c.p1); return [dot(v, dirOf(u)), dot(v, dirOf(w))]; } })),
];
// ents: objects as they are now; prev: as they were before the edit; seeds: ids to start from; held: [{ d, v }] dimensions to hold
function solveGroup(ids, by, prev, cons, held, locked) {
  const E = ids.map((i) => by.get(i)), C = E.map((e) => codec(e)), pts = C.flatMap((c) => c.v.map(([t, v], i) => (t === "x" ? [v, c.v[i + 1][1]] : null)).filter(Boolean));
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  C.forEach((c, j) => c.reg && pts.push(...E[j].pts));
  for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }
  E.forEach((e) => { if (e.r) { x0 = Math.min(x0, e.c[0] - e.r); x1 = Math.max(x1, e.c[0] + e.r); } });
  const k = 1 / Math.max(x1 - x0, y1 - y0, 1e-9), x = [], weight = [], base = new Map(), slot = new Map();
  const inn = (t, v) => (t === "x" ? (v - x0) * k : t === "y" ? (v - y0) * k : t === "l" ? v * k : v), out = (t, v) => (t === "x" ? v / k + x0 : t === "y" ? v / k + y0 : t === "l" ? v / k : v);
  const tied = new Set(cons.flatMap((o) => (o.k === "coin" ? o.a.map((r) => r[0]) : []))), rest = [], pins = [], own = [], radii = [];
  E.forEach((e, j) => {
    const c = C[j], old = prev.get(e.id), o = old && old !== e && old.type === e.type ? codec(old) : null, like = o && o.v.length === c.v.length && o.reg === c.reg;
    slot.set(e.id, j);
    if (locked(e)) return;
    base.set(e.id, x.length);
    c.v.forEach(([t, v], i) => {
      const j2 = t === "x" ? i + 1 : t === "y" ? i - 1 : i, moved = old && old !== e && (!like || Math.abs(o.v[i][1] - v) > 1e-9 || Math.abs(o.v[j2][1] - c.v[j2][1]) > 1e-9);
      const n = x.length, h = inn(t, v), pin = { w: 1, d: [n], f: (X) => X[n] - h };
      if (moved) pins.push(pin); else if (t === "l") radii.push(pin);
      if (old && old !== e) own.push(pin);
      x.push(inn(t, v)); weight.push(moved ? 0.06 : t === "x" || t === "y" ? 1e-3 : t === "l" ? 0.02 : 4e-3);
    });
    // a line that hangs on nothing else keeps its length
    if (e.type === "line" && !tied.has(e.id) && !(old && old !== e)) { const b = base.get(e.id), L = dist(e.p1, e.p2) * k; rest.push({ w: 4e-3, d: [b, b + 1, b + 2, b + 3], f: (X) => Math.hypot(X[b + 2] - X[b], X[b + 3] - X[b + 1]) - L }); }
  });
  const make = (id, X) => { const j = slot.get(id); if (j == null) return by.get(id); const b = base.get(id); return b == null ? E[j] : C[j].put(C[j].v.map(([t], i) => out(t, X[b + i]))); };
  const reads = (list) => [...new Set(list.flatMap(([id, part]) => { const j = slot.get(id), b = base.get(id); return j == null || b == null ? [] : (part == null ? C[j].v.map((_, i) => i) : uses(E[j], part, C[j])).map((i) => b + i); }))];
  const hard = [];
  for (const o of cons) {
    const d = reads(o.a), n = lack(o, (id) => by.get(id), k).length;
    for (let i = 0; i < n; i++) hard.push({ w: 1, d, o, f: (X) => lack(o, (id) => make(id, X), k)[i] });
  }
  for (const { d, v } of held) {
    const R = d.ref, list = R.src ? [[R.src, R.pc != null ? `s${R.pc}` : "e"]] : Object.values(R).map(([id, i]) => { const e = by.get(id); return [id, e.type === "polyline" && typeof i === "number" && i < e.pts.length ? i : null]; });
    const z = angular(d) ? Math.PI / 180 : k, need = { get: null };
    hard.push({ w: 1, d: reads(list), o: d, f: (X) => { need.get = (id) => make(id, X); const m = again(d, need); return m ? (quick(m) - v) * z : NaN; } });
  }
  const start = [...x], bad = (X) => hard.some((c) => !(Math.abs(c.f(X)) < 1e-8)), sane = (X) => E.every((e) => { const n = make(e.id, X); return (n.r == null || n.r * k > 1e-7) && (n.rx == null || (n.rx * k > 1e-7 && n.ry * k > 1e-7)) && (n.type !== "line" || dist(n.p1, n.p2) * k > 1e-7) && (n.type !== "polyline" || polySegs(n).every((s, i) => dist(s.p1, s.p2) * k > 1e-7 || dist(e.pts[i], e.pts[(i + 1) % e.pts.length]) * k < 1e-7)); });
  if (!x.length) return bad(x) ? null : { map: new Map() };
  if (!bad(x)) return { map: new Map() };
  // what was edited stays exactly where it was put; only when that is impossible it gives way
  const sizes = [...radii, ...rest.map((c) => ({ ...c, w: 1 }))], tries = [[...own, ...sizes], [...own, ...radii], own, [...pins, ...sizes], [...pins, ...radii], pins, []];
  if (x.length > 200) tries.splice(0, 6, own, pins);
  // rounded and cut corners of an outline keep their size while its sides become longer or shorter
  const form = E.flatMap((e) => (e.type === "polyline" && base.has(e.id) && !regular(e) ? cornersOf(e).filter((c) => !held.some(({ d }) => d.ref.src === e.id && d.ref.pc === c.i)).flatMap((c) => c.read(e).map((h, i) => ({ w: 1, d: reads([[e.id, null]]), f: (X) => (c.read(make(e.id, X))[i] - h) * k }))) : []));
  const first = !form.length ? [] : (x.length > 200 ? [[...own, ...form]] : [[...own, ...sizes, ...form], [...own, ...form], [...pins, ...form], form]).filter((l, i, A) => !i || l.length !== A[i - 1].length);
  for (const pin of [...first, ...tries.filter((l, i) => i === tries.length - 1 || (l.length && (l.length !== tries[i + 1].length || i === 2))), null]) {
    const X = [...start], w = pin ? weight : weight.map(() => 1e-3), now = [...hard, ...(pin || [])];
    if (!solve(X, [...now, ...rest], start, w, 30) || (pin?.length && now.some((c) => !(Math.abs(c.f(X)) < 0.02)))) continue;
    if (!solve(X, now, null, null, 40)) continue;
    if (bad(X) || !sane(X)) continue;
    // what hardly moved stays exactly where it was
    const still = X.flatMap((v, i) => (Math.abs(v - start[i]) < 1e-5 ? [{ w: 1, d: [i], f: (Y) => Y[i] - start[i] }] : [])), Y = X.map((v, i) => (Math.abs(v - start[i]) < 1e-5 ? start[i] : v));
    if (still.length && solve(Y, [...hard, ...still], null, null, 20) && !bad(Y)) Y.forEach((v, i) => { X[i] = v; });
    const map = new Map();
    for (const id of base.keys()) { const o = by.get(id), n = tidy(make(id, X)), c = codec(n); if (c.v.some(([, v], i) => Math.abs(v - C[slot.get(id)].v[i][1]) > 1e-9)) map.set(id, n); }
    return { map };
  }
  return null;
}

// Tangent curves that share an end meet there; looked up from the coincident points of the drawing.
function joints(cons, get) {
  const tied = new Set(), key = (r) => `${r[0]}|${r[1]}`;
  for (const o of cons) if (o.k === "coin" && !isCurve(o.a[1][1])) { tied.add(key(o.a[0]) + "~" + key(o.a[1])); tied.add(key(o.a[1]) + "~" + key(o.a[0])); }
  return cons.map((o) => {
    if (o.k !== "tan" && o.k !== "smooth") return o;
    const [p, q] = o.a, A = endsOf(get(p[0]), p[1]), B = endsOf(get(q[0]), q[1]);
    for (const a of A) for (const b of B) if (tied.has(`${key([p[0], a])}~${key([q[0], b])}`) || (p[0] === q[0] && a === b)) return { ...o, at: [a, b] };
    return o.k === "tan" ? { ...o, at: undefined } : o;
  });
}

// The corners of a rectangle that stay alike
const alike = (ids, by) => [...new Set(ids)].flatMap((id) => {
  const e = by.get(id), K = alikeCorners(e);
  if (!K) return [];
  const s = curveOfPart(e, "s0"), flat = line(s) ? [{ k: "cut", a: [[id, "s0"], [id, "s1"]], v: cross(dirOf(s), dirOf(curveOfPart(e, "s1"))) }] : [];
  return [...K.slice(1).map((i) => ({ k: "eq", a: [[id, "s0"], [id, `s${i}`]] })), ...flat];
});

// Solves everything tied to the seeds. Returns { map } or { error }.
export function settle(seeds, ents, prevEnts, doc, opt = {}) {
  const by = idMap(ents), prev = idMap(prevEnts), vals = valuesOf(doc, ents), locked = opt.locked || (() => false);
  const cons = joints([...(doc.cons || []).filter((o) => o.a.every((r) => by.has(r[0]))), ...alike(seeds, by)], (id) => by.get(id));
  const held = ents.filter((d) => isPar(d) && d.id !== opt.hold?.d.id).map((d) => { const v = vals[d.par.name.toLowerCase()]; return { d: { ...d, ref: refOf(d, prevEnts) }, v: v > 0 && !opt.loose ? inner(d, v) : quick(again({ ...d, ref: refOf(d, prevEnts) }, by) || d) }; });
  if (opt.hold) held.push(opt.hold);
  const idsOf = (h) => (h.d.ref.src ? [h.d.ref.src] : Object.values(h.d.ref).map((r) => r[0]));
  const usable = held.filter((h) => { const l = idsOf(h); return l.length && l.every((i) => by.has(i)) && again(h.d, by); });
  const links = new Map(), link = (l, item) => l.forEach((i) => { if (!links.has(i)) links.set(i, []); links.get(i).push([l, item]); });
  cons.forEach((o) => link([...new Set(o.a.map((r) => r[0]))], o));
  usable.forEach((h) => link([...new Set(idsOf(h))], h));
  const map = new Map(), seen = new Set();
  for (const s of seeds) {
    if (seen.has(s) || !links.has(s)) continue;
    const ids = [], items = new Set(), queue = [s]; seen.add(s);
    while (queue.length) { const i = queue.pop(); ids.push(i); for (const [l, item] of links.get(i) || []) { items.add(item); for (const n of l) if (!seen.has(n)) { seen.add(n); queue.push(n); } } }
    const L = [...items], r = solveGroup(ids, by, prev, L.filter((o) => o.k), L.filter((o) => o.d), locked);
    if (!r) return { error: "Kısıtlar bu değişikliğe izin vermiyor", ids };
    r.map.forEach((e, i) => map.set(i, e));
  }
  return { map };
}

// A dimension gets a new value in a drawing with constraints: the shape is resized first, then everything tied to it follows.
export function driveTied(d, value, ents, doc, locked, loose) {
  const r = drive(d, value, ents, locked), tied = (doc.cons || []).length || ents.some(isPar);
  if (!tied || d.box) return r;
  const next = r.error ? ents : ents.map((e) => r.map.get(e.id) || e), ref = r.dim?.ref || refOf(d, ents);
  if (r.error && !Object.keys(ref).length) return r;
  const seeds = [...(r.map?.keys() || []), ...(ref.src ? [ref.src] : Object.values(ref).map((q) => q[0]))], s = settle(seeds, next, ents, doc, { locked, loose, hold: { d: { ...(r.dim || d), ref }, v: inner(d, value) } });
  if (s.error) return s;
  const map = new Map([...(r.map || []), ...s.map]);
  return !map.size && r.error ? r : { map };
}

// Brings all dimensions that hold a value to it. Returns { ents } or { error }.
export function applyValues(doc, ents, locked) {
  const tied = (e) => { const ref = isPar(e) && !e.ref && refOf(e, ents); return ref ? { ...e, ref } : e; }; // a dimension that does not know its shape yet would move it twice
  let now = ents.some((e) => tied(e) !== e) ? ents.map(tied) : ents;
  for (let round = 0; round < 6; round++) {
    const vals = valuesOf(doc, now);
    let off = null;
    for (const d of now) if (isPar(d)) {
      const v = vals[d.par.name.toLowerCase()];
      if (v == null) return { error: `"${d.par.name} = ${d.par.expr}" hesaplanamıyor` };
      if (!(v > 0)) return { error: `"${d.par.name}" sıfırdan büyük olmalı` };
      const ref = refOf(d, now), m = again({ ...d, ref }, idMap(now)) || d;
      if (Math.abs(shown(m) - v) > 1e-6 * Math.max(1, v)) { off = [{ ...m, ref }, v]; if (round < 5) { const M = idMap(now), view = now.map((e) => (isPar(e) && e.ref ? again(e, M) || e : e)), r = driveTied(...off, view, { ...doc, entities: view }, locked, true); if (r.error) return r; const got = r.map; now = now.map((e) => got.get(e.id) || e); } }
    }
    if (!off) return { ents: now };
  }
  return { error: "Kısıtlar bu değere izin vermiyor" };
}

// How many ways the shapes of a space can still move: 0 means that sizes and constraints fix everything. null: too many to tell.
export function freedom(doc) {
  const E = doc.entities.filter((e) => canTie(e) && !["text", "insert", "image", "table", "attdef", "dim", "sym", "leader"].includes(e.type)), C = E.map((e) => codec(e)), base = new Map(), x = [];
  E.forEach((e, i) => { base.set(e.id, x.length); x.push(...C[i].v.map((q) => q[1])); });
  if (x.length > 240) return null;
  const by = idMap(doc.entities), at = new Map(E.map((e, i) => [e.id, i])), make = (id, X) => { const i = at.get(id); return i == null ? by.get(id) : C[i].put(C[i].v.map((_, j) => X[base.get(id) + j])); }, L = Math.max(1, ...x.map(Math.abs)), F = [];
  for (const o of joints((doc.cons || []).filter((c) => c.a.every((r) => by.has(r[0]))), (id) => by.get(id))) F.push([o.a.map((r) => r[0]), (X) => lack(o, (id) => make(id, X), 1 / L)]);
  for (const d of doc.entities.filter(isPar)) {
    const ref = refOf(d, doc.entities), ids = ref.src ? [ref.src] : Object.values(ref).map((r) => r[0]);
    if (ids.length && ids.every((i) => by.has(i))) F.push([ids, (X) => { const m = again({ ...d, ref }, { get: (id) => make(id, X) }); return [m ? quick(m) * (angular(d) ? Math.PI / 180 : 1 / L) : NaN]; }]);
  }
  const rows = [];
  for (const [ids, f] of F) {
    const cols = [...new Set(ids)].filter((i) => base.has(i)).flatMap((i) => C[at.get(i)].v.map((q, j) => [base.get(i) + j, q[0] === "a" ? 1 : L])), out = f(x).map(() => new Float64Array(x.length));
    for (const [c, s] of cols) { const v = x[c], h = 1e-6 * s; x[c] = v + h; const p = f(x); x[c] = v - h; const m = f(x); x[c] = v; out.forEach((r, i) => { const g = ((p[i] - m[i]) / (2 * h)) * s; if (isFinite(g)) r[c] = g; }); }
    rows.push(...out);
  }
  let rank = 0;
  for (let c = 0; c < x.length && rank < rows.length; c++) {
    let p = rank;
    for (let i = rank; i < rows.length; i++) if (Math.abs(rows[i][c]) > Math.abs(rows[p][c])) p = i;
    if (Math.abs(rows[p][c]) < 1e-5) continue;
    [rows[p], rows[rank]] = [rows[rank], rows[p]];
    for (let i = rank + 1; i < rows.length; i++) { const k = rows[i][c] / rows[rank][c]; if (k) for (let j = c; j < x.length; j++) rows[i][j] -= k * rows[rank][j]; }
    rank++;
  }
  return x.length - rank;
}

// ---------- keeping the list in step with the drawing ----------
const RELAX = new Set(["TRIM", "EXTEND", "BREAK", "BREAKATPOINT", "FILLET", "CHAMFER", "LENGTHEN", "JOIN", "PEDIT", "SPLINEDIT"]);
// The same part on an object that was cut or got other corners
function refind(e, old, part) {
  const g = partOf(old, part);
  if (!g) return null;
  if (!isCurve(part)) { const k = pointParts(e).find((q) => near(pointOf(e, q), g)); return k ?? null; }
  if (e.type === "polyline" && old.type === "polyline") { const i = sideOn(e, g); return i == null ? null : `s${i}`; }
  return sides(e).find((q) => {
    const s = curveOfPart(e, q);
    if (s.t !== g.t) return false;
    if (s.t === "arc") return near(s.c, g.c) && Math.abs(s.r - g.r) < T;
    if (s.t !== "line") return true;
    const u = dirOf(g), a = dot(sub(s.p1, g.p1), u), b = dot(sub(s.p2, g.p1), u), L = dist(g.p1, g.p2);
    return Math.abs(cross(u, sub(s.p1, g.p1))) < T && Math.abs(cross(u, sub(s.p2, g.p1))) < T && Math.max(a, b) > T && Math.min(a, b) < L - T;
  }) ?? null;
}

// prev → next is one edit. Returns the drawing with everything solved, and a text when the edit was refused.
export function syncCons(prev, next, cmd, locked = () => false) {
  const ents = next.entities, old = prev.entities;
  const tied = (next.cons || []).length, pars = ents.some(isPar);
  const infer = next.space?.kind === "sketch" ? next.settings.skInfer !== false : next.settings.conInfer; // a sketch is tied together while it is drawn
  if (!tied && !pars && !(infer && (ents.length > old.length || cmd === "FILLET"))) return { doc: next };
  const was = idMap(old), by = idMap(ents), relax = RELAX.has(cmd);
  let cons = next.cons || [];
  if (ents !== old && cons.length) {
    const swap = [];
    const older = new Set((prev.cons || []).map((o) => o.id));
    for (const o of cons) {
      if (!older.has(o.id)) { swap.push(o); continue; }
      // an object that was erased takes its constraints along; one from another space rests
      if (o.a.some((r) => was.has(r[0]) && !by.has(r[0]))) continue;
      // a point on a corner that was rounded stays where the two sides of it would meet
      const c0 = o.k === "coin" && !o.conc && o.a.every((r) => !isCurve(r[1])) ? o.a.findIndex((r) => typeof r[1] === "number" && recut(was.get(r[0]), by.get(r[0])) && refind(by.get(r[0]), was.get(r[0]), r[1]) == null) : -1;
      if (c0 >= 0) {
        const [id, i] = o.a[c0], other = o.a[1 - c0], S = sidesAt(was.get(id), by.get(id), i), q = recut(was.get(other[0]), by.get(other[0])) ? refind(by.get(other[0]), was.get(other[0]), other[1]) : other[1];
        if (S && q != null) swap.push(...S.map((n, j) => ({ ...o, id: j ? uid("k") : o.id, a: [[other[0], q], [id, `s${n}`]] })));
        continue;
      }
      let keep = true;
      const a = o.a.map((r) => {
        const e = by.get(r[0]), p = was.get(r[0]);
        if (!e || !p || e === p) return r;
        const c = codec(e, true), q = codec(p, true), alike = c && q && partOf(e, r[1]) && e.type === p.type && c.v.length === q.v.length && isClosed(e) === isClosed(p);
        if (alike && !(relax && (o.k === "coin" || o.k === "eq" || o.k === "fix" || o.k === "sym"))) return r;
        if (alike && isCurve(r[1]) && o.k !== "eq" && o.k !== "fix") return r;
        const k = c && refind(e, p, r[1]);
        if (k == null || ((o.k === "eq" || o.k === "fix") && JSON.stringify(partOf(e, k)) !== JSON.stringify(partOf(p, r[1])))) keep = false;
        return [r[0], k];
      });
      if (keep) swap.push(a.every((r, i) => r === o.a[i]) ? o : { ...o, a });
    }
    // copies made by moving keep the relations among themselves
    const born = ents.filter((e) => !was.has(e.id));
    if (born.length && born.length < 5000) {
      const src = [...new Set(cons.flatMap((o) => o.a.map((r) => r[0])))].map((i) => was.get(i)).filter(Boolean), groups = new Map();
      for (const n of born) for (const s of src) {
        if (n.type !== s.type) continue;
        const a = codec(n, true).v, b = codec(s, true).v;
        if (a.length !== b.length) continue;
        const d = [a[0][1] - b[0][1], a[1][1] - b[1][1]];
        if (a.every(([t, v], i) => Math.abs(v - b[i][1] - (t === "x" ? d[0] : t === "y" ? d[1] : 0)) < 1e-7)) { const k = d.map((v) => Math.round(v * 1e5)).join(); if (!groups.has(k)) groups.set(k, new Map()); if (!groups.get(k).has(s.id)) groups.get(k).set(s.id, n.id); }
      }
      for (const g of groups.values()) for (const o of cons) if (o.k !== "fix" && o.a.every((r) => g.has(r[0]))) swap.push({ ...o, id: uid("k"), a: o.a.map((r) => [g.get(r[0]), r[1]]) });
    }
    if (swap.length !== cons.length || swap.some((o, i) => o !== cons[i])) cons = swap;
  }
  let list = ents;
  if (pars) {
    // a copied dimension does not hold a value under the same name; formulas keep the last value of an erased one
    const names = new Set(old.filter((d) => isPar(d) && by.get(d.id)?.par).map((d) => d.par.name.toLowerCase())), gone = old.filter((d) => isPar(d) && !by.has(d.id)), v = gone.length && valuesOf(prev);
    list = ents.map((q) => {
      if (!isPar(q)) return q;
      const e = q.ref && Object.keys(q.ref).length ? q : { ...q, ref: findRefs(was.get(q.id) || q, was.has(q.id) ? old : ents) }, d = was.has(q.id) ? retie(e, was.get(q.id), old, was, by) : e;
      const n = d.par.name.toLowerCase();
      if (!was.has(d.id)) { if (names.has(n)) { const { par, ...r } = d; return r; } names.add(n); }
      let x = d.par.expr;
      for (const g of gone) x = swapName(x, g.par.name, `${+(v[g.par.name.toLowerCase()] ?? shown(g)).toFixed(6)}`);
      return x === d.par.expr ? d : { ...d, par: { ...d.par, expr: x } };
    });
    if (list.every((e, i) => e === ents[i])) list = ents;
  }
  if (infer && ents.length > old.length && ents.length - old.length < 200) {
    const born = list.filter((e) => !was.has(e.id) && canTie(e) && e.type !== "text" && e.type !== "insert");
    if (born.length) cons = [...cons, ...detect(born, list, cons)];
  }
  if (infer && (cmd === "FILLET")) {
    // new fillets of an outline stay tangent to its sides
    const cut = list.filter((e) => recut(was.get(e.id), e));
    if (cut.length) cons = [...cons, ...detect(cut, cut, cons).filter((o) => o.k === "tan")];
  }
  let doc = cons === (next.cons || []) && list === ents ? next : { ...next, cons, entities: list };
  const seeds = list.filter((e) => e !== was.get(e.id) && e.type !== "dim").map((e) => e.id);
  const fail = (error) => ({ doc: null, error });
  if (seeds.length || cons !== prev.cons) {
    if (cons !== (prev.cons || [])) { const K = new Set((prev.cons || []).map((o) => o.id)); cons.forEach((o) => !K.has(o.id) && seeds.push(...o.a.map((r) => r[0]))); }
    const r = settle(seeds, list, old, doc, { locked });
    if (r.error) return fail(r.error);
    if (r.map.size) doc = { ...doc, entities: list.map((e) => r.map.get(e.id) || e) };
  }
  if (doc.entities.some(isPar)) {
    const r = applyValues(doc, doc.entities, locked);
    if (r.error) return fail(r.error);
    if (r.ents !== doc.entities) doc = { ...doc, entities: r.ents };
  }
  return { doc };
}

// ---------- making constraints ----------
const line = (s) => s?.t === "line";
// Checks what was picked and returns the constraint, or a text saying what it needs
export function makeCon(k, a, ents, o = {}) {
  const by = idMap(ents), E = a.map((r) => by.get(r[0])), G = a.map((r, i) => E[i] && partOf(E[i], r[1])), con = { id: uid("k"), k, a, ...o };
  if (G.some((g) => !g)) return "Bu nesneye bu kısıt verilemez";
  if (a.length > 1 && a[0][0] === a[1][0] && a[0][1] === a[1][1]) return "Aynı yeri iki kez seçtiniz";
  const [A, B, C] = G;
  switch (k) {
    case "par": case "perp": case "coll": return line(A) && line(B) ? con : "İki çizgi seçin";
    case "hor": case "ver": return G.length === 2 || line(A) ? con : "Bir çizgi veya iki nokta seçin";
    case "conc": { const c = (g) => (g.t === "ellipse" ? { c: g.e.c } : g); return c(A).c && c(B).c ? { ...con, k: "coin", a: a.map((r) => [r[0], r[1] === "e" ? "c" : `c${r[1].slice(1)}`]), conc: true } : "Daire, yay veya elips seçin"; }
    case "fix": return { ...con, v: isCurve(a[0][1]) ? codec(E[0], true).v.map((q) => q[1]) : [...A] };
    case "tan": {
      if (line(A) && line(B)) return "Teğet için en az bir daire, yay veya eğri gerekir";
      const at = meet(E, a), ok = at || (line(A) && ["arc", "ellipse"].includes(B.t)) || (line(B) && ["arc", "ellipse"].includes(A.t)) || (A.t === "arc" && B.t === "arc");
      if (!ok) return "Eğri uçları birleşmeden bu ikisi teğet yapılamaz";
      return at ? { ...con, at } : A.t === "arc" && B.t === "arc" ? { ...con, in: dist(A.c, B.c) < Math.max(A.r, B.r) } : con;
    }
    case "smooth": {
      if (A.t !== "spline") return "Önce bir spline seçin";
      const at = nearestEnds(E, a);
      return at ? { ...con, at } : "Yumuşak geçiş için ucu açık eğriler seçin";
    }
    case "sym": return !line(C) ? "Simetri ekseni bir çizgi olmalı" : !isCurve(a[0][1]) || (A.t === B.t && ["line", "arc"].includes(A.t)) ? con : "Aynı türden iki nesne seçin";
    case "eq": return A.t === B.t && ["line", "arc"].includes(A.t) ? con : "İki çizgi veya iki daire/yay seçin";
    default: return con;
  }
}
const nearestEnds = (E, a) => endsOf(E[0], a[0][1]).flatMap((p) => endsOf(E[1], a[1][1]).map((q) => [dist(pointOf(E[0], p), pointOf(E[1], q)), p, q])).sort((x, y) => x[0] - y[0])[0]?.slice(1);
const meet = (E, a) => { const n = nearestEnds(E, a); return n && near(pointOf(E[0], n[0]), pointOf(E[1], n[1]), 1e-5) ? n : null; };

// Adds constraints; the first object stays, the others come to it. Returns { doc } or { error }.
export function addCons(doc, list, locked = () => false, stay = null) {
  const cons = [...(doc.cons || []), ...list.flatMap((o) => (o.at && (o.k === "smooth" || o.k === "tan") && !linked(doc.cons || [], o) ? [{ id: uid("k"), k: "coin", a: [[o.a[0][0], o.at[0]], [o.a[1][0], o.at[1]]] }, o] : [o]))];
  // a smooth joint needs a curve with control points
  const need = new Set(list.filter((o) => o.k === "smooth").flatMap((o) => o.a.map((r) => r[0]))), base = need.size ? doc.entities.map((e) => { if (!need.has(e.id) || e.type !== "spline" || e.cv) return e; const { pts, closed, ...r } = e; return { ...r, ...splineNurbs(e) }; }) : doc.entities;
  // objects named first count as edited, so that they stay in place
  const ghost = stay ? base.map((e) => (stay.has(e.id) ? shifted(e) : e)) : base, r = settle(list.flatMap((o) => o.a.map((q) => q[0])), base, ghost, { ...doc, entities: base, cons }, { locked });
  return r.error ? { error: "Bu kısıt öbür kısıtlarla çelişiyor" } : { doc: { ...doc, cons, entities: r.map.size || base !== doc.entities ? base.map((e) => r.map.get(e.id) || e) : doc.entities } };
}
const shifted = (e) => { const c = codec(e); return c.put(c.v.map(([, v]) => v + 1e3)); };
const linked = (cons, o) => (o.a[0][0] === o.a[1][0]) || cons.some((c) => c.k === "coin" && [0, 1].every((i) => c.a.some((r) => r[0] === o.a[i][0] && r[1] === o.at[i])));

// Finds the relations a drawing visibly has. born: objects to look at; ents: all objects they may be tied to
export function detect(born, ents, cons = [], o = {}) {
  const out = [], bornIds = new Set(born.map((e) => e.id)), pool = o.only ? born : ents.filter((e) => canTie(e) && !["text", "insert", "image", "table", "attdef"].includes(e.type)), has = new Set(cons.flatMap((c) => [JSON.stringify([c.k, ...c.a]), JSON.stringify([c.k, ...[...c.a].reverse()])]));
  const push = (k, a, x = {}) => { const s = JSON.stringify([k, ...a]), t = JSON.stringify([k, ...[...a].reverse()]); if (has.has(s) || has.has(t)) return; has.add(s); has.add(t); out.push({ id: uid("k"), k, a, ...x }); };
  const tol = o.tol || 1e-5, cells = new Map(), key = (p) => `${Math.round(p[0] / (tol * 10))},${Math.round(p[1] / (tol * 10))}`;
  const ends = (e) => (e.type === "circle" ? ["c"] : e.type === "polyline" ? [...e.pts.keys(), ...(regular(e) ? ["c"] : [])] : ["p1", "p2", "a", "b", "c", "p"].filter((k) => pointOf(e, k)));
  const P = pool.flatMap((e) => ends(e).map((k) => ({ e, k, p: pointOf(e, k), cen: k === "c" })));
  const free = []; // one representative of every place
  for (const q of P) {
    const [x, y] = key(q.p).split(",").map(Number);
    let hit = null;
    for (let i = -1; i < 2 && !hit; i++) for (let j = -1; j < 2 && !hit; j++) hit = (cells.get(`${x + i},${y + j}`) || []).find((r) => r.e !== q.e && dist(r.p, q.p) < tol);
    if (hit) { if (bornIds.has(q.e.id) || bornIds.has(hit.e.id)) push("coin", [[hit.e.id, hit.k], [q.e.id, q.k]], hit.cen && q.cen ? { conc: true } : {}); } else free.push(q);
    const c = key(q.p); if (!cells.has(c)) cells.set(c, []); cells.get(c).push(q);
  }
  const S = pool.flatMap((e) => sides(e).map((k) => ({ e, k, s: curveOfPart(e, k) }))), L = S.filter((q) => line(q.s) && dist(q.s.p1, q.s.p2) > tol);
  if (S.length < 600) for (const q of P) if (!q.cen) for (const r of S) {
    if (r.e === q.e || !(bornIds.has(r.e.id) || bornIds.has(q.e.id)) || !["line", "arc"].includes(r.s.t)) continue;
    if (endsOf(r.e, r.k).some((k) => pointOf(r.e, k) && dist(pointOf(r.e, k), q.p) < tol)) continue;
    const on = r.s.t === "line" ? Math.abs(along(r.s, q.p)) < tol && dot(sub(q.p, r.s.p1), sub(q.p, r.s.p2)) < 0 : Math.abs(dist(q.p, r.s.c) - r.s.r) < tol;
    if (on) push("coin", [[q.e.id, q.k], [r.e.id, r.k]]);
  }
  const u = o.a || 0, X = [Math.cos(u), Math.sin(u)], classes = [];
  // one side tells the direction of a regular polygon, the others follow from it
  const lead = new Map(), level = (q) => Math.abs(cross(X, dirOf(q.s))) < 1e-6 || Math.abs(dot(X, dirOf(q.s))) < 1e-6;
  for (const q of L) if (regular(q.e) && (!lead.has(q.e) || (level(q) && !level(lead.get(q.e))))) lead.set(q.e, q);
  for (const q of L) {
    if (lead.has(q.e) && lead.get(q.e) !== q) continue;
    const mine = bornIds.has(q.e.id), d = dirOf(q.s), endless = q.e.type === "xline" || q.e.type === "ray";
    if (Math.abs(cross(X, d)) < 1e-6) { if (mine) push("hor", [[q.e.id, q.k]], u ? { v: u } : {}); continue; }
    if (Math.abs(dot(X, d)) < 1e-6) { if (mine) push("ver", [[q.e.id, q.k]], u ? { v: u } : {}); continue; }
    if (endless) continue;
    const c = classes.find((r) => Math.abs(cross(dirOf(r.s), d)) < 1e-6), p = !c && classes.find((r) => Math.abs(dot(dirOf(r.s), d)) < 1e-6);
    if (c && (mine || bornIds.has(c.e.id))) push("par", [[c.e.id, c.k], [q.e.id, q.k]]); else if (p && (mine || bornIds.has(p.e.id))) push("perp", [[p.e.id, p.k], [q.e.id, q.k]]);
    if (!c) classes.push(q);
  }
  const R = S.filter((q) => q.s.t === "arc");
  if (S.length < 600) for (const q of R) for (const r of S) {
    if (r === q || !["line", "arc"].includes(r.s.t) || (r.s.t === "arc" && R.indexOf(r) < R.indexOf(q)) || !(bornIds.has(q.e.id) || bornIds.has(r.e.id))) continue;
    const E = [r.e, q.e], a = [[r.e.id, r.k], [q.e.id, q.k]], at = meet(E, a), open = q.e.type === "arc" || q.e.type === "polyline" || r.e.type === "polyline";
    if (at) { if (Math.abs(cross(leaving(r.e, r.k, at[0]).u, leaving(q.e, q.k, at[1]).u)) < 1e-6) push("tan", a, { at }); }
    else if (line(r.s) ? !open && Math.abs(Math.abs(along(r.s, q.s.c)) - q.s.r) < tol && (() => { const f = dot(sub(q.s.c, r.s.p1), dirOf(r.s)); return f > -tol && f < dist(r.s.p1, r.s.p2) + tol; })() : !open && r.e.type === "circle" && (Math.abs(dist(q.s.c, r.s.c) - q.s.r - r.s.r) < tol || (dist(q.s.c, r.s.c) > tol && Math.abs(dist(q.s.c, r.s.c) - Math.abs(q.s.r - r.s.r)) < tol))) push("tan", a, line(r.s) ? {} : { in: dist(q.s.c, r.s.c) < Math.max(q.s.r, r.s.r) });
  }
  if (o.equal) { const G = []; for (const q of S) { if (regular(q.e)) continue; const v = line(q.s) ? dist(q.s.p1, q.s.p2) : q.s.t === "arc" ? q.s.r : null; if (v == null) continue; const g = G.find((r) => r.s.t === q.s.t && Math.abs(r.v - v) < tol); if (g) push("eq", [[g.e.id, g.k], [q.e.id, q.k]]); else G.push({ ...q, v }); } }
  return out;
}

// Where the mark of a constraint is drawn: a place for each object it ties
export function marksOf(o, by) {
  return o.a.map((r) => {
    const e = by.get(r[0]); if (!e) return null;
    if (!isCurve(r[1])) return pointOf(e, r[1]);
    const s = curveOfPart(e, r[1]);
    return !s ? null : s.t === "line" ? (e.type === "xline" || e.type === "ray" ? e.p : mid(s.p1, s.p2)) : s.t === "arc" ? (e.type === "circle" ? polar(e.c, e.r, Math.PI / 4) : e.type === "arc" ? pointOf(e, "m") : polar(s.c, s.r, s.a0 + span(s.a0, s.a1) / 2)) : s.t === "ellipse" ? ellipseAt(e, Math.PI / 4) : nurbsPoint(splineNurbs(e), splineNurbs(e).kn[splineNurbs(e).cv.length >> 1]);
  });
}
export { shown as shownPar };
