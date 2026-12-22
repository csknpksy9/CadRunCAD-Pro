// Turns a stroke drawn by hand into a clean shape: line, arc, circle, ellipse, rectangle, polygon or a smooth curve.
import { add, dist, mul, norm, perp, sub, dot } from "./geom";

const lengthOf = (P) => P.reduce((s, p, i) => (i ? s + dist(p, P[i - 1]) : 0), 0);
// n points at equal steps along the stroke
function even(P, n) {
  const step = lengthOf(P) / (n - 1), out = [P[0]];
  let left = step;
  for (let i = 1; i < P.length; i++) {
    let a = P[i - 1], l = dist(a, P[i]);
    while (l >= left && l > 0) { a = add(a, mul(sub(P[i], a), left / l)); out.push(a); l -= left; left = step; }
    left -= l;
  }
  while (out.length < n) out.push(P[P.length - 1]);
  return out.slice(0, n);
}
const offLine = (p, a, b) => { const l = dist(a, b); return l < 1e-12 ? dist(p, a) : Math.abs(dot(sub(p, a), perp(sub(b, a)))) / l; };
export function thin(P, tol) {
  let at = 0, best = 0;
  for (let i = 1; i < P.length - 1; i++) { const d = offLine(P[i], P[0], P[P.length - 1]); if (d > best) { best = d; at = i; } }
  return best > tol ? [...thin(P.slice(0, at + 1), tol).slice(0, -1), ...thin(P.slice(at), tol)] : [P[0], P[P.length - 1]];
}
// Circle nearest to the points (Kasa), with the mean distance from it as a share of the radius
function circleOf(P) {
  const n = P.length, m = P.reduce((s, p) => add(s, mul(p, 1 / n)), [0, 0]);
  let uu = 0, uv = 0, vv = 0, ur = 0, vr = 0;
  for (const p of P) { const [u, v] = sub(p, m), r = u * u + v * v; uu += u * u; uv += u * v; vv += v * v; ur += u * r; vr += v * r; }
  const D = 2 * (uu * vv - uv * uv);
  if (Math.abs(D) < 1e-12 * (uu + vv) ** 2) return null;
  const c = add(m, [(ur * vv - vr * uv) / D, (vr * uu - ur * uv) / D]), r = P.reduce((s, p) => s + dist(p, c) / n, 0);
  return { c, r, off: P.reduce((s, p) => s + Math.abs(dist(p, c) - r) / n, 0) / r };
}
function ellipseOf(P) {
  let best = null;
  const n = P.length, m = P.reduce((s, p) => add(s, mul(p, 1 / n)), [0, 0]), q = P.map((p) => sub(p, m)), a = 0.5 * Math.atan2(2 * q.reduce((s, p) => s + p[0] * p[1], 0), q.reduce((s, p) => s + p[0] * p[0] - p[1] * p[1], 0));
  for (const rot of [0, a]) {
    const u = [Math.cos(rot), Math.sin(rot)], v = perp(u), X = P.map((p) => dot(p, u)), Y = P.map((p) => dot(p, v)), [x0, x1, y0, y1] = [Math.min(...X), Math.max(...X), Math.min(...Y), Math.max(...Y)], rx = (x1 - x0) / 2, ry = (y1 - y0) / 2;
    if (rx < 1e-9 || ry < 1e-9) continue;
    const off = P.reduce((s, p, i) => s + Math.abs(Math.hypot((X[i] - (x0 + x1) / 2) / rx, (Y[i] - (y0 + y1) / 2) / ry) - 1) / n, 0);
    if (!best || off < best.off - 0.02) best = { c: add(mul(u, (x0 + x1) / 2), mul(v, (y0 + y1) / 2)), rx, ry, rot, off };
  }
  return best;
}
// Mean distance of the stroke from straight lines between corners, as a share of its size
const miss = (P, Q, D, shut) => P.reduce((s, p) => s + Math.min(...Q.slice(shut ? 0 : 1).map((q, i) => { const a = shut ? Q[(i + 1) % Q.length] : Q[i], d = sub(a, q), l = dot(d, d), t = l ? Math.max(0, Math.min(1, dot(sub(p, q), d) / l)) : 0; return dist(p, add(q, mul(d, t))); })), 0) / P.length / D;
const turnOf = (a, b, c) => { const u = norm(sub(b, a)), v = norm(sub(c, b)); return Math.acos(Math.max(-1, Math.min(1, dot(u, v)))); };
// A direction that is nearly level or upright becomes exactly so
const square = (a, b, tol = 0.12) => { const t = Math.atan2(b[1] - a[1], b[0] - a[0]), k = Math.round(t / (Math.PI / 2)); return Math.abs(t - (k * Math.PI) / 2) > tol ? b : k % 2 ? [a[0], b[1]] : [b[0], a[1]]; };

// Stroke → { type, ... } fields of a drawing object, { scratch: [x0, y0, x1, y1] } for crossing out, or null when too short
export function recognise(raw, small = 1) {
  const L = lengthOf(raw);
  if (raw.length < 2 || L < 4 * small) return null;
  const P = even(raw, 96), xs = P.map((p) => p[0]), ys = P.map((p) => p[1]), box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], D = Math.hypot(box[2] - box[0], box[3] - box[1]);
  const corners = thin(P, 0.05 * D), turns = corners.slice(1, -1).map((p, i) => turnOf(corners[i], p, corners[i + 2]));
  if (L > 3.2 * D && turns.filter((t) => t > 2.1).length >= 4) return { scratch: box };
  const [a, b] = [P[0], P[P.length - 1]], shut = dist(a, b) < 0.18 * D && L > 1.8 * D;
  if (!shut) {
    if (Math.max(...P.map((p) => offLine(p, a, b))) < 0.05 * dist(a, b)) return { type: "line", p1: a, p2: square(a, b) };
    const sharp = turns.filter((t) => t > 0.6).length, c = circleOf(P);
    if (c && c.off < 0.035 && c.r < 20 * D && !(sharp && c.off > 0.02)) {
      const A = (p) => Math.atan2(p[1] - c.c[1], p[0] - c.c[0]);
      const way = Math.sign(P.slice(1).reduce((s, p, i) => { const u = sub(P[i], c.c), v = sub(p, c.c); return s + u[0] * v[1] - u[1] * v[0]; }, 0)) || 1;
      return { type: "arc", c: c.c, r: c.r, a0: A(way > 0 ? a : b), a1: A(way > 0 ? b : a) };
    }
    if (corners.length <= 12 && turns.length && turns.every((t) => t > 0.5) && miss(P, corners, D) < 0.012) { // straight stretches with corners between them
      const Q = [corners[0]];
      for (const p of corners.slice(1)) Q.push(square(Q[Q.length - 1], p));
      return { type: "polyline", pts: Q, closed: false };
    }
    return { type: "spline", pts: thin(P, 0.012 * D) };
  }
  const c = circleOf(P);
  if (c && c.off < 0.055) return { type: "circle", c: c.c, r: c.r };
  // corners of a closed shape, the start anywhere: begin again at the sharpest one
  const far = P.reduce((m, p, i) => (dist(p, c?.c || a) > dist(P[m], c?.c || a) ? i : m), 0), R = [...P.slice(far, -1), ...P.slice(0, far + 1)];
  let Q = thin(R, 0.055 * D).slice(0, -1);
  Q = Q.filter((p, i) => turnOf(Q[(i + Q.length - 1) % Q.length], p, Q[(i + 1) % Q.length]) > 0.35);
  const e = ellipseOf(P), poly = Q.length > 2 ? miss(P, Q, D, true) : 1;
  if (Q.length >= 3 && Q.length <= 8 && !(e && e.off < 0.05 && poly > 0.012)) {
    if (Q.length === 4) {
      const t = Q.map((p, i) => turnOf(Q[(i + 3) % 4], p, Q[(i + 1) % 4])), u = norm(sub(Q[1], Q[0]));
      if (t.every((x) => Math.abs(x - Math.PI / 2) < 0.35)) {
        const level = Math.min(Math.abs(u[0]), Math.abs(u[1])) < 0.17, v = level ? [1, 0] : u, w = perp(v), m = mul(Q.reduce(add), 0.25), h = (d) => (Math.abs(dot(sub(Q[0], m), d)) + Math.abs(dot(sub(Q[1], m), d)) + Math.abs(dot(sub(Q[2], m), d)) + Math.abs(dot(sub(Q[3], m), d))) / 4, [x, y] = [h(v), h(w)];
        return { type: "polyline", closed: true, pts: [[-x, -y], [x, -y], [x, y], [-x, y]].map(([i, j]) => add(m, add(mul(v, i), mul(w, j)))) };
      }
    }
    return { type: "polyline", closed: true, pts: Q };
  }
  if (e && e.off < 0.09) return { type: "ellipse", c: e.c, rx: e.rx, ry: e.ry, rot: e.rot };
  return { type: "spline", closed: true, pts: thin(R, 0.012 * D).slice(0, -1) };
}
export const NAMES = { line: "Çizgi", arc: "Yay", circle: "Daire", ellipse: "Elips", spline: "Eğri", polyline: "Çoklu çizgi" };
