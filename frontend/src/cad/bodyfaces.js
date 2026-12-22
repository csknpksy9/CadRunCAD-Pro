// Questions about the faces of a computed body: what lies next to what, which round faces are holes, what a hole is made of.
export const sub = (a, b) => a.map((v, i) => v - b[i]), plus = (a, b, k = 1) => a.map((v, i) => v + b[i] * k), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
export const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const unit = (a) => { const l = len(a); return l > 1e-12 ? a.map((v) => v / l) : [0, 0, 1]; };
export const along = (a, b) => Math.abs(Math.abs(dot(a, b)) - 1) < 1e-6;
export const offAxis = (p, ax) => { const d = sub(p, ax.o); return plus(d, ax.n, -dot(d, ax.n)); };
export const sameAxis = (a, b) => along(a.n, b.n) && len(offAxis(b.o, a)) < 1e-4;
export const refOf = (f) => ({ f: f.f, i: f.i, n: f.n, p: f.p });
export const near = (b, f) => b.faces.filter((q) => q !== f && b.edgeGroups.some((g) => (g.e[0] === f.f && g.e[1] === q.f) || (g.e[1] === f.f && g.e[0] === q.f)));
const corner = (b, i) => b.positions.slice(i * 3, i * 3 + 3);
export const facePoints = (b, f) => [...new Set(b.indices.slice(f.s, f.s + f.c))].map((i) => corner(b, i));
// The material lies outside this round face
export const hollow = (b, f) => { const i = b.indices[f.s]; return dot(b.normals.slice(i * 3, i * 3 + 3), offAxis(corner(b, i), f.ax)) < 0; };
const twins = (b, f) => b.faces.filter((q) => q.t === "cylinder" && Math.abs(q.r - f.r) < 1e-6 && sameAxis(q.ax, f.ax));
// Round all the way, unlike an inner fillet
export const fullRound = (b, f) => { const P = twins(b, f).flatMap((q) => facePoints(b, q)).map((p) => offAxis(p, f.ax)); return P.some((p) => dot(p, P[0]) < -0.8 * f.r * f.r); };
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
