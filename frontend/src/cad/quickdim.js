// Quick dimensioning: which places of the picked objects are measured, and in which row each dimension line stands, so
// that no line or text lies on another. Also the dimension of a chamfer (1×45°).
import { add, sub, mul, dot, dist, norm, polySegs, polar, span, segInter, distToSeg } from "./geom";
import { dimGeom } from "./dims";

const DEG = Math.PI / 180, near = (a, b, t = 1e-3) => Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t;
const isAxis = (e) => e.layer === "Eksen" || e.layer === "Konstrüksiyon" || e.ltype === "Center";
const isHidden = (e) => e.layer === "Gizli" || e.ltype === "Hidden";
// The straight pieces, small roundings and single places of an object
function partsOf(e) {
  const L = { lines: [], arcs: [], points: [] }, one = (s) => { if (s.t === "line") L.lines.push([s.p1, s.p2]); else if (span(s.a0, s.a1) > 170 * DEG) L.points.push(s.c); else L.arcs.push([polar(s.c, s.r, s.a0), polar(s.c, s.r, s.a1)]); };
  if (e.type === "line") L.lines.push([e.p1, e.p2]);
  else if (e.type === "arc") one({ t: "arc", ...e });
  else if (e.type === "polyline" && !e.view) {
    const S = polySegs(e).filter((s) => s.t !== "line" || dist(s.p1, s.p2) > 1e-9), smooth = S.length > 40; // a curve drawn as many short pieces only counts with its ends
    if (!smooth) S.forEach(one); else if (!e.closed) L.points.push(e.pts[0], e.pts[e.pts.length - 1]);
  } else if (e.pts?.length) L.points.push(e.pts[0], e.pts[e.pts.length - 1]);
  else if (e.c) L.points.push(e.c);
  return L;
}
const along = ([p, q], k) => Math.abs(p[1 - k] - q[1 - k]) < 1e-3 && Math.abs(p[k] - q[k]) > 1e-3;

// Where a curve goes on without a corner: exactly two pieces end there, in opposite directions
function smoothAt(ents) {
  const ends = [], put = (p, u) => ends.push([p, norm(u)]);
  const seg = (s) => { if (s.t === "line") { put(s.p1, sub(s.p2, s.p1)); put(s.p2, sub(s.p1, s.p2)); } else for (const [a, w] of [[s.a0, 1], [s.a1, -1]]) put(polar(s.c, s.r, a), [-Math.sin(a) * w, Math.cos(a) * w]); };
  for (const e of ents) {
    if (e.type === "line") seg({ t: "line", ...e });
    else if (e.type === "arc") seg({ t: "arc", ...e });
    else if (e.type === "polyline" && !e.view) polySegs(e).forEach((s) => (s.t !== "line" || dist(s.p1, s.p2) > 1e-9) && seg(s));
    else if (e.pts?.length > 1) { const P = e.pts, n = P.length; put(P[0], sub(P[1], P[0])); put(P[n - 1], sub(P[n - 2], P[n - 1])); }
  }
  return (p) => { const L = ends.filter(([q]) => near(q, p, 5e-3)); return L.length === 2 && dot(L[0][1], L[1][1]) < -0.95; };
}

// The places to measure in direction k (0 sideways, 1 upwards): [{ at, pts }], in order. Where a chamfer or rounding runs out is left out.
export function places(ents, k) {
  const P = ents.map(partsOf), lines = P.flatMap((x) => x.lines), arcs = P.flatMap((x) => x.arcs), smooth = smoothAt(ents);
  let pts = [...[...lines.flat(), ...arcs.flat()].filter((p) => !smooth(p)), ...P.flatMap((x) => x.points.filter((p) => !smooth(p)))];
  if (!pts.length) return [];
  // the curves of a view come in many pieces: there the faces across, slopes, centres and the two ends count
  if (ents.every((e) => e.view)) {
    const v = pts.map((p) => p[k]), lo = Math.min(...v), hi = Math.max(...v), F = lines.filter((l) => dist(...l) > 0.05 && !along(l, k)).flat();
    pts = [...F, ...P.flatMap((x, i) => (ents[i].type === "polyline" ? [] : x.points)), ...pts.filter((p) => p[k] < lo + 5e-3 || p[k] > hi - 5e-3)];
  }
  const all = pts.map((p) => p[k]), size = Math.max(...all) - Math.min(...all), out = [], touches = (p, way, not) => lines.some((l) => l !== not && along(l, way) && (near(l[0], p) || near(l[1], p)));
  for (const s of [...lines.filter((l) => !along(l, 0) && !along(l, 1)), ...arcs]) {
    if (Math.abs(s[0][k] - s[1][k]) > size * 0.12) continue;
    const par = s.map((p) => touches(p, k, s)), perp = s.map((p) => touches(p, 1 - k, s)), i = par[0] !== par[1] ? (par[0] ? 0 : 1) : perp[0] !== perp[1] ? (perp[0] ? 1 : 0) : -1;
    if (i >= 0) out.push(s[i][k]);
  }
  const by = [];
  for (const p of pts.filter((q) => !out.some((v) => Math.abs(v - q[k]) < 5e-3)).sort((a, b) => a[k] - b[k])) { const last = by[by.length - 1]; if (last && p[k] - last.at < 0.01) last.pts.push(p); else by.push({ at: p[k], pts: [p] }); }
  return by;
}

// How far a dimension reaches along its line, and where its text lies: [from, to]
function reach(d, k) {
  const g = dimGeom(d), T = g.text.h || 1, ends = [g.dl[0][k], g.dl[1][k]], on = g.dl[0][1 - k], line = g.lines.filter((l) => l.every((p) => Math.abs(p[1 - k] - on) < 1e-6)).flat().map((p) => p[k]), txt = [g.text.p[k] - g.text.w / 2 - T * 0.2, g.text.p[k] + g.text.w / 2 + T * 0.2];
  return { a: Math.min(...ends, ...line, ...txt), b: Math.max(...ends, ...line, ...txt), txt, ends, on, outside: txt[1] > Math.max(...ends) + 1e-6 };
}
// Moves dimensions that measure in direction k into rows outwards from the first, past the ones already there
export function inRows(dims, k, side, gap, there = [], inner = null) {
  const rows = new Map(), old = there.map((d) => reach(d, k)), done = [], n = k ? [side, 0] : [0, side];
  const hits = (x, y) => x.a < y.b - 1e-6 && y.a < x.b - 1e-6;
  const L = dims.map((d) => ({ d, r: reach(d, k) }));
  // those with room for their text first, the others from the far end back, because their text stands beyond them
  L.sort((x, y) => inner ? inner(x.d) - inner(y.d) : x.r.outside - y.r.outside || (x.r.outside ? y.r.ends[1] - x.r.ends[1] : 0));
  for (const { d, r } of L) {
    let i = 0;
    for (; i < 200; i++) {
      const on = r.on + side * gap * i;
      if ((rows.get(i) || []).some((q) => hits(q, r)) || old.some((q) => Math.abs(q.on - on) < gap * 0.8 && hits(q, r))) continue;
      break;
    }
    rows.set(i, [...(rows.get(i) || []), r]);
    done.push({ ...d, off: add(d.off, mul(n, gap * i)) });
  }
  return done;
}

const boxFar = (L, c) => { const p = L.flatMap((e) => (e.type === "line" ? [e.p1, e.p2] : e.pts || (e.c ? [e.c] : []))), g = [0, 1].map((i) => Math.max(Math.min(...p.map((q) => q[i])) - c[i], c[i] - Math.max(...p.map((q) => q[i])), 0)); return Math.hypot(...g); };
// The quick dimensions of objects at place c. o: { mk makes a dimension, gap between rows, there: dimensions already drawn, round(d): is this the diameter of a round face }
export function quickDims(ents, vert, c, { mk, gap, there = [], round = () => false }) {
  const views = new Map(); // of several views the one next to the picked place is measured
  for (const e of ents) if (!["dim", "sym", "text", "leader", "hatch", "table"].includes(e.type)) views.set(e.view || "", [...(views.get(e.view || "") || []), e]);
  const groups = [...views.values()], mine = groups.length > 1 && !views.has("") ? groups.sort((a, b) => boxFar(a, c) - boxFar(b, c))[0] : groups.flat();
  const real = mine.filter((e) => !isAxis(e) && !(e.view && isHidden(e)) && !(e.view && /:s\d+$/.test(e.id))), k = vert ? 1 : 0, S = places(real.length ? real : mine, k);
  if (S.length < 2) return [];
  const mid = (Math.min(...S.flatMap((s) => s.pts.map((p) => p[1 - k]))) + Math.max(...S.flatMap((s) => s.pts.map((p) => p[1 - k])))) / 2, side = c[1 - k] < mid ? -1 : 1;
  const face = (s) => s.pts.reduce((a, b) => (Math.abs(b[1 - k] - c[1 - k]) < Math.abs(a[1 - k] - c[1 - k]) ? b : a)), near1 = (d) => d.kind !== "angular" && d.p1 && d.p2;
  const dim = (a, b, more) => mk({ kind: "linear", rotated: vert ? "v" : "h", p1: face(a), p2: face(b), off: c, ...more }), old = there.filter((d) => near1(d) && (() => { const g = dimGeom(d); return g.dl && Math.abs(g.dl[0][1 - k] - g.dl[1][1 - k]) < 1e-6; })());
  // a turned part measured across its axis has diameters, one outside the other
  const axes = mine.filter((e) => isAxis(e) && e.type === "line" && along([e.p1, e.p2], 1 - k)).map((e) => e.p1[k]);
  for (const x of axes) {
    const pairs = S.filter((s) => s.at > x + 1e-3).map((s) => [S.find((q) => Math.abs(q.at + s.at - 2 * x) < 2e-3), s]).filter(([q]) => q), vs = real[0]?.vs || 1, dia = pairs.filter(([q, s]) => round((s.at - q.at) / vs));
    if (dia.length) return inRows(dia.map(([q, s]) => dim(q, s, { pre: "Ø" })), k, side, gap, old, (d) => d.p2[k] - d.p1[k]);
  }
  return inRows(S.slice(1).map((s, i) => dim(S[i], s)), k, side, gap, old);
}

// ---------- chamfers ----------
// The lines that a sloped line runs into: { p1, p2, dirs } with the directions a chamfer there is measured in, or null when it is no chamfer
export function chamferAt([p1, p2], ents) {
  const L = ents.filter((e) => !isAxis(e)).flatMap((e) => partsOf(e).lines).filter((l) => !(near(l[0], p1) && near(l[1], p2)) && !(near(l[0], p2) && near(l[1], p1))), u = norm(sub(p2, p1)), dirs = [];
  if (dist(p1, p2) < 1e-6) return null;
  const next = L.filter((l) => [p1, p2].some((p) => near(l[0], p) || near(l[1], p)));
  if (next.length && next.every((l) => dist(...l) < dist(p1, p2))) return null; // the side between two chamfers
  for (const l of next) { const v = norm(sub(l[1], l[0])), c = Math.abs(dot(u, v)); if (c < 0.996 && c > 0.087 && !dirs.some((d) => Math.abs(dot(d, v)) > 0.9999)) dirs.push(v); }
  if (!dirs.length) for (const v of [[1, 0], [0, 1]]) if (Math.abs(dot(u, v)) < 0.996 && Math.abs(dot(u, v)) > 0.087) dirs.push(v);
  return dirs.length ? { p1, p2, dirs } : null;
}
// The chamfer next to a click: small ones are hard to hit, so any within `far` counts
export function chamferNear(p, ents, far) {
  const L = ents.filter((e) => !isAxis(e) && !isHidden(e)).flatMap((e) => partsOf(e).lines).map((l) => [distToSeg(p, ...l), l]).filter(([d]) => d <= far).sort((x, y) => x[0] - y[0]);
  for (const [, l] of L) { const c = !along(l, 0) && !along(l, 1) && chamferAt(l, ents); if (c) return c; }
  for (const [, l] of L) { const c = chamferAt(l, ents); if (c) return c; }
  return null;
}
// The dimension of a chamfer with its line at c: measured along the side whose dimension line lies further out there
export function chamferDim({ p1, p2, dirs }, c) {
  const out = (v) => { const n = [-v[1], v[0]], a = dot(p1, n), b = dot(p2, n), q = dot(c, n); return Math.max(Math.min(a, b) - q, q - Math.max(a, b), 0); }, v = [...dirs].sort((a, b) => out(b) - out(a))[0];
  const a = Math.atan2(v[1], v[0]), flat = Math.abs(Math.sin(a)) < 1e-6, up = Math.abs(Math.cos(a)) < 1e-6;
  return { kind: "linear", ch: 1, rotated: flat ? "h" : up ? "v" : a, p1, p2, off: c };
}
// The chamfer made larger or smaller at its corner, with its angle kept: map from id to the new object, or null
export function chamferTo(d, k, ents) {
  const { p1, p2 } = d, L = ents.filter((e) => (e.type === "line" || (e.type === "polyline" && !e.reg)) && !isAxis(e)), lines = L.flatMap((e) => partsOf(e).lines);
  const side = (p, o) => lines.find((l) => (near(l[0], p, 1e-5) || near(l[1], p, 1e-5)) && !near(l[0], o, 1e-5) && !near(l[1], o, 1e-5)), A = side(p1, p2), B = side(p2, p1);
  const X = A && B && segInter({ t: "line", a: A[0], b: A[1] }, { t: "line", a: B[0], b: B[1] }, true, true)[0];
  if (!X) return null;
  const n1 = add(X, mul(sub(p1, X), k)), n2 = add(X, mul(sub(p2, X), k)), left = (l, p, n) => { const o = near(l[0], p, 1e-5) ? l[1] : l[0]; return dot(sub(o, n), sub(o, p)) > 1e-9; };
  if (!left(A, p1, n1) || !left(B, p2, n2)) return { error: "Bu pah için kenarda yer yok" };
  const go = (p) => (near(p, p1, 1e-5) ? n1 : near(p, p2, 1e-5) ? n2 : p), map = new Map();
  for (const e of L) { const q = e.type === "line" ? { ...e, p1: go(e.p1), p2: go(e.p2) } : { ...e, pts: e.pts.map(go) }; if (e.type === "line" ? q.p1 !== e.p1 || q.p2 !== e.p2 : q.pts.some((p, i) => p !== e.pts[i])) map.set(e.id, q); }
  return { map, dim: { ...d, p1: n1, p2: n2 } };
}
