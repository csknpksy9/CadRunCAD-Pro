// Ready shapes that keep their form: regular polygons, and rectangles whose rounded or cut corners are all alike.
// e.reg = number of sides of the polygon (its corners may be rounded or cut as well), "c" = equal corners of a rectangle,
// false = released: every side may get its own length. Without it, an exactly regular outline (not a square) counts as regular.
import { add, sub, mul, dot, cross, norm, dist, ang, polar, polySegs, TAU } from "./geom";

const kept = new WeakMap();
const at = (c, q, t) => { const v = sub(q, c), s = Math.sin(t), k = Math.cos(t); return [c[0] + v[0] * k - v[1] * s, c[1] + v[0] * s + v[1] * k]; };
function find(e) {
  if (e.type !== "polyline" || !e.closed || e.reg === false || typeof e.reg === "string") return null;
  const N = e.pts.length, B = (i) => e.bulges?.[i] || 0, n = e.reg || (N !== 4 && !e.bulges?.some((b) => b) ? N : 0), m = N / n;
  if (!(n >= 3) || !Number.isInteger(m) || m < 1) return null;
  const c = mul(e.pts.reduce(add, [0, 0]), 1 / N), R = Math.max(...e.pts.map((p) => dist(p, c))), turn = ang(c, e.pts[m]) - ang(c, e.pts[0]), t = (Math.sin(turn) < 0 ? -TAU : TAU) / n;
  if (!(R > 1e-9)) return null;
  return e.pts.every((p, i) => dist(at(c, p, t), e.pts[(i + m) % N]) < R * 1e-5 && Math.abs(B(i) - B((i + m) % N)) < 1e-5) ? { n, m, c, t } : null;
}
// { n sides, m corners per side, c centre, t angle from one side to the next } or null
export function regular(e) {
  if (e?.type !== "polyline") return null;
  let r = kept.get(e);
  if (r === undefined) kept.set(e, (r = find(e)));
  return r;
}
// The pieces at the corners of a rectangle that stay alike, or null
export function alikeCorners(e) {
  if (e?.reg !== "c" || !e.closed || e.pts.length !== 8) return null;
  const S = polySegs(e), arc = S[0].t === "arc", L = (s) => (arc ? s.r : dist(s.p1, s.p2)), K = [0, 2, 4, 6];
  return K.every((i) => (S[i].t === "arc") === arc && S[i + 1].t === "line" && Math.abs(L(S[i]) - L(S[0])) < 1e-5 * Math.max(1, L(S[0]))) ? K : null;
}
// Cut corners of an outline: a short side between two longer ones that are square to each other. [side, side before, side after]
export function chamfersOf(e) {
  const S = polySegs(e), n = S.length, L = S.map((s) => (s.t === "line" ? dist(s.p1, s.p2) : 0)), u = S.map((s, i) => (L[i] > 1e-6 ? norm(sub(s.p2, s.p1)) : null));
  if (n < 4) return [];
  return S.flatMap((_, i) => {
    const a = e.closed ? (i - 1 + n) % n : i - 1, b = e.closed ? (i + 1) % n : i + 1;
    return u[i] && u[a] && u[b] && Math.abs(dot(u[a], u[b])) < 1e-6 && Math.abs(cross(u[a], u[i])) > 1e-6 && Math.abs(cross(u[b], u[i])) > 1e-6 && L[i] < Math.min(L[a], L[b]) ? [[i, a, b]] : [];
  });
}
// What stays together, in words
export const formOf = (e) => (regular(e) ? "Düzgün çokgen" : alikeCorners(e) ? "Eşit köşeler" : null);
// A polygon whose corner q was dragged to p: it turns and grows around its centre
export function dragged(e, { c }, q, p) {
  const k = dist(p, c) / dist(q, c), t = ang(c, p) - ang(c, q);
  return k > 1e-9 ? { ...e, pts: e.pts.map((x) => polar(c, dist(x, c) * k, ang(c, x) + t)) } : e;
}
// The regular polygon nearest to a closed outline
export function regularized(e) {
  const n = e.pts.length, c = mul(e.pts.reduce(add, [0, 0]), 1 / n), area = e.pts.reduce((s, p, i) => { const q = e.pts[(i + 1) % n]; return s + p[0] * q[1] - p[1] * q[0]; }, 0), t = (area < 0 ? -TAU : TAU) / n;
  // the mean of all corners turned back onto the first one
  const v = mul(e.pts.reduce((s, p, i) => add(s, sub(at(c, p, -t * i), c)), [0, 0]), 1 / n), o = add(c, v);
  return { ...e, bulges: undefined, reg: n, pts: e.pts.map((_, i) => at(c, o, t * i)) };
}
