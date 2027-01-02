// Grooves and undercuts of turned parts: the run-out of a thread (DIN 76-1) says the pitch of the thread beside it, the undercut before a
// shoulder (DIN 509, ISO 18388) says that there is none. Pure functions on the faces of a body.
import { along, dot, facePoints, fullRound, hollow, near, offAxis, len, sameAxis, sub } from "./bodyfaces";
import { THREADS, matching, threadOf } from "./threads";

// DIN 76-1: pitch, how much smaller the groove of an outer thread is, smallest floor g1 and largest width g2 of form A
const RUNOUT = [[0.2, 0.3, 0.45, 0.7], [0.25, 0.4, 0.55, 0.9], [0.3, 0.5, 0.6, 1.05], [0.35, 0.6, 0.7, 1.2], [0.4, 0.7, 0.8, 1.4], [0.45, 0.7, 1, 1.6], [0.5, 0.8, 1.1, 1.75], [0.6, 1, 1.2, 2.1], [0.7, 1.1, 1.5, 2.45], [0.75, 1.2, 1.6, 2.6], [0.8, 1.3, 1.7, 2.8], [1, 1.6, 2.1, 3.5], [1.25, 2, 2.7, 4.4], [1.5, 2.3, 3.2, 5.3], [1.75, 2.6, 3.9, 6.1], [2, 3, 4.5, 7], [2.5, 3.6, 5.6, 8.8], [3, 4.4, 6.7, 10.5], [3.5, 5, 7.7, 12.3], [4, 5.7, 9, 14], [4.5, 6.4, 10.5, 16], [5, 7, 11.5, 17.5], [5.5, 7.7, 12.5, 19], [6, 8.3, 14, 21]];
const wider = (P) => (P <= 0.3 ? 0.1 : P <= 0.45 ? 0.2 : P <= 0.8 ? 0.3 : 0.5); // how much wider than the thread the groove in a hole is
const finest = (d) => (d <= 3 ? 0.2 : d <= 6 ? 0.35 : d <= 12 ? 0.5 : d <= 30 ? 0.75 : d <= 60 ? 1 : 1.5); // a finer thread is made for special parts only
// DIN 509 / ISO 18388: radius, depth, width
const RELIEF = [[0.2, 0.1, 1], [0.4, 0.2, 2], [0.6, 0.2, 2], [0.6, 0.3, 2.5], [0.8, 0.3, 2.5], [1, 0.2, 2.5], [1, 0.4, 4], [1.2, 0.2, 2.5], [1.2, 0.4, 4], [1.6, 0.3, 4], [2.5, 0.4, 5], [4, 0.5, 7]];
const close = (a, b, e = 0.02) => Math.abs(a - b) <= e;

const spans = new WeakMap();
const span = (b, f, ax) => { const T = facePoints(b, f).map((p) => dot(sub(p, ax.o), ax.n)); return [Math.min(...T), Math.max(...T)]; };
// The round walls of a body on one axis each, in the order along it: [{ f, z: [from, to], r, inner }]
function lines(b) {
  if (spans.has(b)) return spans.get(b);
  const out = [];
  for (const f of b.faces) {
    if (f.t !== "cylinder" || !fullRound(b, f)) continue;
    const inner = hollow(b, f), L = out.find((q) => q.inner === inner && sameAxis(q.ax, f.ax)) || out[out.push({ ax: f.ax, inner, walls: [] }) - 1], z = span(b, f, L.ax);
    const half = L.walls.find((w) => close(w.r, f.r, 1e-4) && close(w.z[0], z[0], 1e-3) && close(w.z[1], z[1], 1e-3)); // the other half of the same wall
    if (!half) L.walls.push({ f, r: f.r, z, inner });
  }
  out.forEach((L) => L.walls.sort((p, q) => p.z[0] + p.z[1] - q.z[0] - q.z[1])); spans.set(b, out); return out;
}
export const wallsOf = (b) => lines(b).flatMap((L) => L.walls);
// Grooves that run round, also with slanted or rounded sides: the floor c between the walls a and z, [from, to] along the axis
export function runGrooves(b) {
  return lines(b).flatMap(({ ax, inner, walls }) => walls.flatMap((c, i) => {
    const a = walls[i - 1], z = walls[i + 1], s = inner ? -1 : 1; if (!a || !z || s * (a.r - c.r) < 0.03 || s * (z.r - c.r) < 0.03) return [];
    const gap = [a.z[1], z.z[0]], sides = b.faces.filter((f) => f !== c.f && f.t !== "cylinder").map((f) => ({ f, z: span(b, f, ax) })).filter((q) => q.z[0] > gap[0] - 1e-3 && q.z[1] < gap[1] + 1e-3 && len(offAxis(q.f.p, ax)) < Math.max(a.r, z.r, c.r) + 1e-3);
    const flat = sides.filter((q) => q.f.t === "plane" && along(q.f.fr.n, ax.n)), lo = flat.filter((q) => q.z[1] <= c.z[0] + 1e-3).map((q) => q.z[1]), hi = flat.filter((q) => q.z[0] >= c.z[1] - 1e-3).map((q) => q.z[0]);
    const from = Math.max(gap[0], ...lo), to = Math.min(gap[1], ...hi), slant = (w) => near(b, w.f).some((q) => q.t === "cone" && sides.some((x) => x.f === q && x.z[0] > from - 1e-3 && x.z[1] < to + 1e-3)); // not the chamfer of a shoulder
    return [{ ax, inner, c, a, z, from, to, slants: [slant(a), slant(z)], rounds: sides.filter((q) => q.f.t === "other"), walls, flat }];
  })).map((g) => ({ ...g, w: g.to - g.from })).filter((g) => g.w < 2.2 * g.c.r);
}
// A groove of which the wall on side k (0 or 1) may carry a thread up to it: that wall ends free
function free(g, k) {
  const w = k ? g.z : g.a, o = k ? g.a : g.z, s = g.inner ? -1 : 1, i = g.walls.indexOf(w); if (s * (w.r - o.r) > 0.02) return null;
  const out = k ? g.walls.slice(i + 1) : g.walls.slice(0, i); if (out.some((q) => s * (q.r - w.r) > 0.02)) return null;
  const t = k ? w.z[1] : w.z[0]; return { wall: w, from: g.ax.o.map((v, j) => v + g.ax.n[j] * t) };
}
const METRIC = [...new Set(THREADS.filter((t) => ["M", "MF"].includes(t.f)).map((t) => t.d))];
const named = (d, P) => threadOf(`M${d}x${P}`);
function outside(g, w, soft) {
  const d = 2 * w.r, D = METRIC.concat(Math.round(d)).sort((x, y) => Math.abs(x - d) - Math.abs(y - d))[0]; if (!(D - d < 0.15 && D - d > -0.03)) return null;
  const off = D - 2 * g.c.r, hits = RUNOUT.filter(([P, o, , g2]) => close(off, o, 0.031) && P >= finest(D) && P < 0.3 * D && g.w < 1.3 * g2 && g.w > 1.2 * P).sort((x, y) => Math.abs(off - x[1]) - Math.abs(off - y[1]) || (named(D, y[0])?.f === "M") - (named(D, x[0])?.f === "M") || x[0] - y[0]);
  // no pitch of the table, yet a slanted side as such grooves have: the threads of this size that are no deeper than the groove
  const fit = !soft ? [] : THREADS.filter((t) => ["M", "MF"].includes(t.f) && t.d === D && D - 2 * t.ho > 2 * g.c.r - 0.05 && g.w > 1.2 * t.P);
  const first = hits.map(([P]) => named(D, P)).filter(Boolean), rest = (hits.length ? THREADS.filter((t) => ["M", "MF"].includes(t.f) && t.d === D) : fit).filter((t) => !first.some((q) => q.n === t.n));
  return first.length || rest.length ? { first, rest } : null;
}
function inside(g, w) {
  const L = matching(2 * w.r, true).filter((t) => ["M", "MF"].includes(t.f)), first = L.filter((t) => close(2 * g.c.r, t.d + wider(t.P), 0.061) && g.w > 1.8 * t.P && g.w < 7 * t.P);
  return first.length ? { first, rest: L.filter((t) => !first.includes(t)) } : null;
}
// Threads that end in a groove: [{ g, wall, from: where the thread starts, first: threads that the groove fits, rest: others of that size, sure }]
export function runouts(b) {
  return runGrooves(b).flatMap((g) => {
    const E = [0, 1].map((k) => { const q = free(g, k), t = q && (g.inner ? inside : outside)(g, q.wall, g.slants[k]); return t && { g, ...q, ...t, slant: g.slants[k] }; }).filter(Boolean);
    // the thread is on the side with the slanted wall, else on the shorter end
    E.sort((p, q) => q.slant - p.slant || (p.wall.z[1] - p.wall.z[0]) - (q.wall.z[1] - q.wall.z[0]));
    if (!E.length || reliefOf(g)) return [];
    const e = E[0], soft = g.slants.some(Boolean) || g.rounds.length > 0; return [{ ...e, sure: e.first.length === 1 && soft }];
  });
}
// The undercut before a shoulder: { name } such as E0,6×0,3, or null
export function reliefOf(g) {
  if (g.inner) return null;
  const k = [1, 0].find((i) => { const w = i ? g.z : g.a, o = i ? g.a : g.z; return w.r > o.r + 0.05 && g.slants[1 - i] && !g.slants[i]; }); if (k === undefined) return null;
  const o = k ? g.a : g.z, deep = o.r - g.c.r, end = k ? g.to : g.from, R = g.rounds.filter((q) => (k ? q.z[0] >= g.c.z[1] - 1e-3 : q.z[1] <= g.c.z[0] + 1e-3)).map((q) => q.z[1] - q.z[0]), r = Math.max(0, ...R);
  const hit = RELIEF.filter(([, t, f]) => close(deep, t, 0.011) && close(g.w, f, 0.16 * f)).sort((x, y) => Math.abs(x[0] - r) - Math.abs(y[0] - r))[0]; if (!hit || (r > 0 && Math.abs(hit[0] - r) > 0.35 * hit[0])) return null;
  const n = (v) => String(v).replace(".", ","), deeper = g.flat.some((q) => close((k ? 1 : -1) * (q.z[0] - end), hit[0] >= 0.8 ? 0.2 : 0.1, 0.06)) && (k ? g.c.z[1] + r > end + 0.02 : g.c.z[0] - r < end - 0.02);
  return { name: `${deeper ? "F" : "E"}${n(hit[0])}×${n(hit[1])}` };
}
