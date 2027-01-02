// Questions about the faces of a computed body: what lies next to what, which round faces are holes, what a hole is made of.
export const sub = (a, b) => a.map((v, i) => v - b[i]), plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = len(a); return l > 1e-12 ? a.map((v) => v / l) : [0, 0, 1]; };
export const along = (a, b) => Math.abs(Math.abs(dot(a, b)) - 1) < 1e-6;
export const offAxis = (p, ax) => { const d = sub(p, ax.o); return plus(d, ax.n, -dot(d, ax.n)); };
export const sameAxis = (a, b) => along(a.n, b.n) && len(offAxis(b.o, a)) < 1e-4;
const tips = (b, g) => [b.edges.slice(g.s * 6, g.s * 6 + 3), b.edges.slice((g.s + g.c) * 6 - 3, (g.s + g.c) * 6)];
const meet = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5;
const reaches = (b, x, p) => b.edgeGroups.some((h) => h.e.includes(x) && tips(b, h).some((t) => meet(t, p)));
// The end p of an edge group as a lasting name: the edge and a third face that it meets there and only there. null when there is none
export function cornerRef(b, g, p) {
  const T = tips(b, g), x = b.edgeGroups.filter((h) => tips(b, h).some((t) => meet(t, p))).flatMap((h) => h.e).filter((n) => n && !g.e.includes(n)).sort().find((n) => !T.every((t) => reaches(b, n, t)));
  return x ? { ref: { e: g.e, i: g.i, n: g.n, p: g.p, x }, corner: true, body: b.id, p: [...p] } : null;
}
// Where such a corner of a body is now
export const cornerPlace = (b, ref) => { const g = b.edgeGroups?.find((q) => q.e[0] === ref.e[0] && q.e[1] === ref.e[1] && (ref.n !== q.n || ref.i === q.i)); return (g && tips(b, g).find((t) => reaches(b, ref.x, t))) || null; };
export const refOf = (f) => ({ f: f.f, i: f.i, n: f.n, p: f.p });
export const near = (b, f) => b.faces.filter((q) => q !== f && b.edgeGroups.some((g) => (g.e[0] === f.f && g.e[1] === q.f) || (g.e[1] === f.f && g.e[0] === q.f)));
const corner = (b, i) => b.positions.slice(i * 3, i * 3 + 3);
export const facePoints = (b, f) => [...new Set(b.indices.slice(f.s, f.s + f.c))].map((i) => corner(b, i));
// The material lies outside this round face
export const hollow = (b, f) => { const i = b.indices[f.s]; return dot(b.normals.slice(i * 3, i * 3 + 3), offAxis(corner(b, i), f.ax)) < 0; };
const twins = (b, f) => b.faces.filter((q) => q.t === "cylinder" && Math.abs(q.r - f.r) < 1e-6 && sameAxis(q.ax, f.ax));
// The middle of the end of a round face that looks away from the rest of the body
export function outerEnd(b, f) {
  const H = facePoints(b, f).map((p) => dot(sub(p, f.ax.o), f.ax.n)), lo = Math.min(...H), hi = Math.max(...H), all = []; for (let i = 0; i < b.positions.length; i += 3) all.push(dot(sub(b.positions.slice(i, i + 3), f.ax.o), f.ax.n));
  return plus(f.ax.o, f.ax.n, Math.max(...all) - hi < lo - Math.min(...all) ? hi : lo);
}
// Round all the way, unlike an inner fillet
export const fullRound = (b, f) => { const P = twins(b, f).flatMap((q) => facePoints(b, q)).map((p) => offAxis(p, f.ax)); const a = P[0], s = cross(f.ax.n, a || [0, 0, 0]), r2 = f.r * f.r; return !!a && P.some((p) => dot(p, a) < -0.8 * r2) && [1, -1].every((k) => P.some((p) => k * dot(p, s) > 0.7 * r2)); }; // the round end of a slot is only half of one
// One face for each cylindrical hole of a body
export const holesOf = (b) => b.faces.filter((f) => f.t === "cylinder" && hollow(b, f) && twins(b, f)[0] === f && fullRound(b, f));
// All faces of the hole that a round face belongs to: steps, countersinks and the bottom
export function holeOf(b, f) {
  const own = new Set([f]), todo = [f], round = (q) => ["cylinder", "cone"].includes(q.t) && sameAxis(f.ax, q.ax) && hollow(b, q);
  while (todo.length) for (const q of near(b, todo.pop())) {
    if (own.has(q) || !(round(q) || (q.t === "plane" && along(q.fr.n, f.ax.n) && near(b, q).every((x) => own.has(x) || round(x))))) continue;
    own.add(q); todo.push(q);
  }
  return [...own];
}
