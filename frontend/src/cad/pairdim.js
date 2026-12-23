// The dimension between two picked objects: the distance of parallel sides, the angle of others, the distance to a centre.
import { sub, add, mul, dot, cross, dist, norm, segInter, polySegs, distToSeg, distToArc } from "./geom";

const T = 1e-6;
// What was hit of an object: { line: [p1, p2] } or { c: centre }
export function partAt(e, p) {
  if (!e) return null;
  if (e.type === "line") return { line: [e.p1, e.p2] };
  if (e.type === "circle" || e.type === "arc" || e.type === "ellipse") return { c: e.c };
  if (e.type !== "polyline") return null;
  const far = (s) => (s.t === "line" ? distToSeg(p, s.p1, s.p2) : distToArc(p, s)), s = polySegs(e).reduce((a, b) => (far(b) < far(a) ? b : a));
  return s.t === "line" ? (dist(s.p1, s.p2) > T ? { line: [s.p1, s.p2] } : null) : { c: s.c };
}
// a, b: { e, p } picked objects and where. Returns the fields of a dimension without its place, or null when there is nothing between them.
export function pairDim(a, b) {
  const A = partAt(a.e, a.p), B = partAt(b.e, b.p);
  if (!A || !B) return null;
  if (A.c && B.c) return dist(A.c, B.c) > T ? { kind: "aligned", p1: A.c, p2: B.c } : null;
  if (A.c || B.c) { // from the side to the centre, square to the side
    const [l, c] = A.line ? [A.line, B.c] : [B.line, A.c], u = norm(sub(l[1], l[0])), k = (q) => Math.abs(dot(sub(c, q), u));
    return Math.abs(cross(u, sub(c, l[0]))) > T ? { kind: "linear", sq: 1, rotated: across(u), p1: k(l[0]) <= k(l[1]) + T ? l[0] : l[1], p2: c } : null;
  }
  const u = norm(sub(A.line[1], A.line[0])), v = norm(sub(B.line[1], B.line[0]));
  if (Math.abs(cross(u, v)) < T) {
    if (Math.abs(cross(u, sub(B.line[0], A.line[0]))) < T) return null; // the same line
    // the ends that face each other, and of equal ones those near the clicks
    const [p1, p2] = A.line.flatMap((p) => B.line.map((q) => [p, q])).sort(([p, q], [r, s]) => { const d = Math.abs(dot(sub(q, p), u)) - Math.abs(dot(sub(s, r), u)); return Math.abs(d) > T ? d : dist(p, a.p) + dist(q, b.p) - dist(r, a.p) - dist(s, b.p); })[0];
    return { kind: "linear", sq: 1, rotated: across(u), p1, p2 };
  }
  const X = segInter({ t: "line", a: A.line[0], b: A.line[1] }, { t: "line", a: B.line[0], b: B.line[1] }, true, true)[0];
  if (!X) return null;
  // up to the end on the picked side, so that the angle can follow the lines
  const leg = (l, p) => [...l].sort((s, t) => dist(t, X) - dist(s, X)).find((q) => dot(sub(q, X), sub(p, X)) > 1e-9) || add(X, mul(norm(sub(p, X)), 10));
  return { kind: "angular", c: X, p1: leg(A.line, a.p), p2: leg(B.line, b.p) };
}
const across = (u) => { const t = Math.atan2(u[0], -u[1]); return Math.abs(Math.sin(t)) < 1e-9 ? "h" : Math.abs(Math.cos(t)) < 1e-9 ? "v" : t; };
