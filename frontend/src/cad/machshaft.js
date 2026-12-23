// A stepped shaft on two bearings: bending in two planes, torque, deflection, slope, critical speed and fatigue. Pure functions.
// Lengths mm, forces N, moments N·mm, masses kg. The shaft lies along x and starts at 0.
import { between } from "./machtables";

const G9 = 9.81, sum = (L) => L.reduce((s, v) => s + v, 0);
// Shoulder stress concentration Kt = A·(r/d)^b by D/d (curve fits of Peterson's charts)
const BEND = [[1.01, 0.91938, -0.17032], [1.02, 0.96048, -0.17711], [1.03, 0.98061, -0.18381], [1.05, 0.98137, -0.19653], [1.07, 0.97527, -0.20958], [1.1, 0.9512, -0.23757], [1.2, 0.97098, -0.21796], [1.5, 0.93836, -0.25759], [2, 0.90879, -0.28598], [3, 0.89334, -0.3086], [6, 0.87868, -0.33243]];
const TWIST = [[1.09, 0.90337, -0.12692], [1.2, 0.83425, -0.21649], [1.33, 0.84897, -0.23161], [2, 0.86331, -0.23865]];
export const shoulder = (d, D, r) => [BEND, TWIST].map((T) => { const [A, b] = between(T, D / d); return Math.max(1, A * (r / d) ** b); });
// Neuber's notch sensitivity for steel; Rm in MPa, r in mm → [bending, torsion]
export function notch(Rm, r) {
  const s = Math.min(Math.max(Rm / 6.895, 50), 250), q = (a, b, c) => 1 / (1 + Math.max(0, a - b * s + c * s * s - 2.67e-8 * s ** 3) / Math.sqrt(r / 25.4));
  return [q(0.246, 3.08e-3, 1.51e-5), q(0.19, 2.51e-3, 1.35e-5)];
}
export const SURFACE = { ground: [1.58, -0.085], machined: [4.51, -0.265], rolled: [57.7, -0.718], forged: [272, -0.995] };
export const RELIABLE = { 50: 1, 90: 0.897, 95: 0.868, 99: 0.814, 99.9: 0.753 };
// Endurance limit of the part in rotating bending (Marin factors)
export function endurance(Rm, d, surface = "machined", rel = 99) {
  const [a, b] = SURFACE[surface], ka = Math.min(1, a * Rm ** b), kb = d < 2.79 ? 1 : d <= 51 ? 1.24 * d ** -0.107 : 1.51 * d ** -0.157;
  return Math.min(0.5 * Rm, 700) * ka * kb * RELIABLE[rel];
}
// Safety against fatigue (Goodman, reversed bending with steady torque) and against yielding
export function goodman({ d, M, T, Kf, Kfs, Se, Rm, Re }) {
  const w = 16 / (Math.PI * d ** 3), a = 2 * Kf * M * w, m = Math.sqrt(3) * Kfs * T * w;
  return { n: 1 / (a / Se + m / Rm || 1e-12), ny: Re / (Math.hypot(a, m) || 1e-12), a, m };
}

// o: { seg: [{ L, d, r, key }], xA, xB, loads: [{ x, Fy, Fz, T, m }], E, G, Re, Rm, rho, weight, surface, rel }
export function shaft(o) {
  const L = sum(o.seg.map((s) => s.L)), ends = o.seg.map((_, i) => sum(o.seg.slice(0, i + 1).map((s) => s.L)));
  const X = [...new Set([0, L, ...ends, o.xA, o.xB, ...o.loads.map((q) => q.x), ...Array.from({ length: 401 }, (_, i) => (i * L) / 400)].map((v) => +v.toFixed(6)))].sort((a, b) => a - b);
  const N = X.length, segAt = (x) => { const i = ends.findIndex((e) => x < e - 1e-9); return i < 0 ? o.seg.length - 1 : i; };
  const mids = X.slice(1).map((x, i) => (x + X[i]) / 2), dia = mids.map((x) => o.seg[segAt(x)].d), I = dia.map((d) => (Math.PI * d ** 4) / 64), at = (x) => X.reduce((m, v, i) => (Math.abs(v - x) < Math.abs(X[m] - x) ? i : m), 0);
  const iA = at(o.xA), iB = at(o.xB), span = X[iB] - X[iA];
  // Forces on the nodes, up is positive → reactions, moment and deflection
  const bend = (F) => {
    const RB = -sum(F.map((f, i) => f * (X[i] - X[iA]))) / span, RA = -sum(F) - RB, P = [...F];
    P[iA] += RA; P[iB] += RB;
    const M = [0], V = []; let v = 0;
    for (let i = 0; i < N - 1; i++) { v += P[i]; V.push(v); M.push(M[i] + v * (X[i + 1] - X[i])); }
    const s = [0], y = [0]; // the moment is a straight line within each step, so this is exact
    for (let i = 0; i < N - 1; i++) { const h = X[i + 1] - X[i], k = 1 / (o.E * I[i]); s.push(s[i] + (k * h * (M[i] + M[i + 1])) / 2); y.push(y[i] + s[i] * h + (k * h * h * (2 * M[i] + M[i + 1])) / 6); }
    const c = (y[iB] - y[iA]) / span;
    return { RA, RB, M, V, y: y.map((q, i) => q - y[iA] - c * (X[i] - X[iA])), s: s.map((q) => q - c) };
  };
  const mass = X.map(() => 0);
  dia.forEach((d, i) => { const m = (o.rho * 1e-6 * Math.PI * d * d * (X[i + 1] - X[i])) / 4 / 2; mass[i] += m; mass[i + 1] += m; });
  const own = sum(mass), Fy = X.map((_, i) => (o.weight ? -mass[i] * G9 : 0)), Fz = X.map(() => 0), torque = X.map(() => 0);
  for (const q of o.loads) { const i = at(q.x); Fy[i] += (q.Fy || 0) - (o.weight ? (q.m || 0) * G9 : 0); Fz[i] += q.Fz || 0; torque[i] += (q.T || 0) * 1000; mass[i] += q.m || 0; }
  const a = bend(Fy), b = bend(Fz), M = a.M.map((v, i) => Math.hypot(v, b.M[i])), y = a.y.map((v, i) => Math.hypot(v, b.y[i])), s = a.s.map((v, i) => Math.hypot(v, b.s[i]));
  const T = []; let t = 0, turn = 0;
  for (let i = 0; i < N - 1; i++) { t += torque[i]; T.push(t); turn += (t * (X[i + 1] - X[i])) / (2 * o.G * I[i]); }
  const left = t + torque[N - 1];
  // first bending frequency: the shape that its own inertia forces keep up
  let shape = X.map((x) => (x < X[iA] || x > X[iB] ? -1 : 1)), w2 = 0;
  for (let k = 0; k < 40; k++) { const F = shape.map((v, i) => v * mass[i]), u = bend(F).y, old = w2; w2 = (1000 * sum(F.map((f, i) => f * u[i]))) / sum(u.map((v, i) => mass[i] * v * v)); const top = Math.max(...u.map(Math.abs)); shape = u.map((v) => v / top); if (Math.abs(w2 - old) < 1e-9 * w2) break; }
  // safety: along every step, at every shoulder and in every keyway
  const spots = [], check = (x, d, m, tq, Kf, Kfs, what) => { if (m < 1e-6 && Math.abs(tq) < 1e-6) return; const Se = endurance(o.Rm, d, o.surface, o.rel); spots.push({ x, d, M: m, T: Math.abs(tq), Kf, Kfs, Se, what, ...goodman({ d, M: m, T: Math.abs(tq), Kf, Kfs, Se, Rm: o.Rm, Re: o.Re }) }); };
  for (let i = 0; i < N - 1; i++) {
    const g = o.seg[segAt(mids[i])], [Kf, Kfs] = g.key ? keyway(o.Rm, g.d) : [1, 1];
    for (const k of [i, i + 1]) check(X[k], g.d, M[k], T[i], Kf, Kfs, g.key ? "Kama yuvası" : "Düz kesit");
  }
  const sharp = [];
  for (let j = 0; j < o.seg.length - 1; j++) {
    const p = o.seg[j], q = o.seg[j + 1], d = Math.min(p.d, q.d), D = Math.max(p.d, q.d), i = at(ends[j]);
    if (D - d < 1e-9) continue;
    if (!(p.r > 0)) sharp.push(ends[j]);
    const r = p.r > 0 ? p.r : 0.02 * d, [Kt, Kts] = shoulder(d, D, r), [k, ks] = notch(o.Rm, r);
    check(X[i], d, M[i], Math.max(Math.abs(T[i - 1] || 0), Math.abs(T[i] || 0)), 1 + k * (Kt - 1), 1 + ks * (Kts - 1), "Kademe");
  }
  const worst = spots.length ? spots.reduce((m, q) => (q.n < m.n ? q : m)) : null, yields = spots.length ? spots.reduce((m, q) => (q.ny < m.ny ? q : m)) : null, big = (A) => A.reduce((m, v, i) => (Math.abs(v) > Math.abs(A[m]) ? i : m), 0), iM = big(M), iy = big(y);
  return { X, M, T, V: [a.V, b.V], My: a.M, Mz: b.M, y, L, ends, RA: Math.hypot(a.RA, b.RA), RB: Math.hypot(b.RB, a.RB), RAv: [a.RA, b.RA], RBv: [a.RB, b.RB], slopeA: s[iA], slopeB: s[iB], Mmax: M[iM], xM: X[iM], ymax: y[iy], xy: X[iy], turn, left, ncr: (30 / Math.PI) * Math.sqrt(w2), own, worst, yields, sharp, vm: Math.max(0, ...spots.map((q) => goodman({ ...q, Kf: 1, Kfs: 1, Rm: o.Rm, Re: o.Re })).map((q) => Math.hypot(q.a, q.m))) };
}
// An end milled keyway with the usual rounding of 0.02·d at its bottom (Kt 2.14, Kts 3.0)
export function keyway(Rm, d) { const [q, qs] = notch(Rm, 0.02 * d); return [1 + q * 1.14, 1 + qs * 2]; }
// The diameter that a spot needs for the wanted safety, with the same notch
export const wantedD = (q, S, Rm, Re) => Math.max(((16 * S) / Math.PI * ((2 * q.Kf * q.M) / q.Se + (Math.sqrt(3) * q.Kfs * q.T) / Rm)) ** (1 / 3), ((16 * S) / (Math.PI * Re) * Math.hypot(2 * q.Kf * q.M, Math.sqrt(3) * q.Kfs * q.T)) ** (1 / 3));
