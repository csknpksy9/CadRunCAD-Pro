// What a turning tool looks like: the insert in its ISO shape and size, its screw, and the holder or the bar behind it. In the plane
// [z, r] of the lathe around the programmed tip, z away from the chuck; the rake face lies at height 0. Pure, no drawing.
import { kindOf } from "./camtools";

const rad = (a) => (a * Math.PI) / 180, dir = (a) => [Math.sin(rad(a)), Math.cos(rad(a))], add = (p, q, k = 1) => [p[0] + q[0] * k, p[1] + q[1] * k];
// Corners rounded with a radius
export function rounded(L, r, n = 8) {
  const P = L.filter((p, i) => { const q = L[(i + L.length - 1) % L.length]; return L.length < 2 || Math.hypot(p[0] - q[0], p[1] - q[1]) > 1e-9; }); // a corner given twice is one corner
  if (P.length < 3) return P;
  return P.flatMap((p, i) => {
    const a = P[(i + P.length - 1) % P.length], b = P[(i + 1) % P.length], u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v), half = Math.acos(Math.max(-1, Math.min(1, (u[0] * v[0] + u[1] * v[1]) / (lu * lv)))) / 2;
    if (!(r > 0) || half > Math.PI / 2 - 0.02 || half < 1e-3) return [p]; // no corner here, or one that folds back on itself
    const cut = Math.min(r / Math.tan(half), lu * 0.49, lv * 0.49), q = cut * Math.tan(half), s = add(p, u, cut / lu), e = add(p, v, cut / lv), m = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], c = add(p, m, Math.hypot(q, cut) / Math.hypot(...m)), a0 = Math.atan2(s[1] - c[1], s[0] - c[0]);
    let d = Math.atan2(e[1] - c[1], e[0] - c[0]) - a0; while (d > Math.PI) d -= 2 * Math.PI; while (d < -Math.PI) d += 2 * Math.PI;
    return Array.from({ length: n + 1 }, (_, k) => [c[0] + q * Math.cos(a0 + (d * k) / n), c[1] + q * Math.sin(a0 + (d * k) / n)]);
  });
}
// The outline around some points; of points on one line the two ends, of one place that place
export function hull(pts) {
  const P = pts.filter((p) => p.every(Number.isFinite)).sort((a, b) => a[0] - b[0] || a[1] - b[1]).filter((p, i, A) => !i || p[0] !== A[i - 1][0] || p[1] !== A[i - 1][1]);
  if (P.length < 3) return P;
  const half = (L) => { const H = []; for (const p of L) { while (H.length > 1 && (H[H.length - 1][0] - H[H.length - 2][0]) * (p[1] - H[H.length - 2][1]) - (H[H.length - 1][1] - H[H.length - 2][1]) * (p[0] - H[H.length - 2][0]) <= 1e-12) H.pop(); H.push(p); } return H.slice(0, -1); };
  return [...half(P), ...half([...P].reverse())];
}
const circle = (c, r, n = 40) => Array.from({ length: n }, (_, i) => [c[0] + r * Math.cos((2 * Math.PI * i) / n), c[1] + r * Math.sin((2 * Math.PI * i) / n)]);
const rect = (z0, r0, z1, r1) => [[z0, r0], [z1, r0], [z1, r1], [z0, r1]];
// A turning insert: { P: outline, c: its middle, ic: the circle inside }
function plate(t, L) {
  const rn = Math.max(+t.rc || 0, 0.05), lead = t.lead ?? 5, ang = t.ang ?? 80;
  if (t.ins === "R" || !(ang > 0)) return { P: circle([rn, rn], rn), c: [rn, rn], ic: 2 * rn };
  const a = dir(lead), b = dir(lead + ang), m = dir(lead + ang / 2), O = add([rn, rn], m, -rn / Math.sin(rad(ang / 2)));
  if (t.ins === "W") { const R = (L * Math.sin(rad(80))) / Math.sin(rad(60)), q = (R * Math.sin(rad(40))) / Math.sin(rad(80)), c = add(O, m, R), at = (k, r) => add(c, dir(lead + ang / 2 + 180 + 60 * k), r); return { P: rounded([0, 1, 2, 3, 4, 5].map((k) => at(k, k % 2 ? q : R)), rn), c, ic: 2 * q * Math.cos(rad(10)) }; }
  const A = add(O, a, L), B = add(O, b, t.ins === "K" ? L * 0.6 : L);
  if (t.ins === "T") return { P: rounded([O, A, B], rn), c: [(O[0] + A[0] + B[0]) / 3, (O[1] + A[1] + B[1]) / 3], ic: L * 0.577 };
  const F = [A[0] + B[0] - O[0], A[1] + B[1] - O[1]];
  return { P: rounded([O, A, F, B], rn), c: [(O[0] + F[0]) / 2, (O[1] + F[1]) / 2], ic: L * Math.sin(rad(ang)) * (t.ins === "K" ? 0.6 : 1) };
}
// How far the tip of an inside tool stands out over its bar, as usual bars have it
export const overhang = (t) => Math.max(Math.min(4, (+t.d || 16) * 0.2), t.k === "gin" ? +t.dep || 1.5 * (+t.w || 3) : 0);
// { insert: { P, th }, screw: { c, r } | null, solids: [{ P, y0, y1 }], bars: [{ r, R, z0, z1, half }] }, or null for tools that are round
// themselves. solids reach from height y0 down to y1; half: only the lower half of the bar is there, under the insert.
export function turnTool(t, op = {}) {
  const k = kindOf(t), face = t.k === "gface";
  if (!["tod", "tid", "thread", "groove"].includes(k) && !face) return null;
  const inside = !!(op.inside || ["tid", "gin"].includes(t.k) || op.k === "bore" || op.k === "borefin"), [h, b] = String(t.kw || "25x25").split(/[x×*]/i).map((v) => +v || 25), w = Math.max(0.3, +t.w || 3), D = +t.d || 16, out = { screw: null, solids: [], bars: [], inside };
  if (face) { // straight into the face: the blade along the axis, the shank across it
    const l = Math.min(8, (+t.dep || 10) + 1), dep = (+t.dep || 10) + 2;
    out.insert = { P: rounded(rect(0, 0, l, w), Math.min(+t.rc || 0, w / 3)), th: 4 };
    out.solids.push({ P: rect(Math.min(3, l / 2), w * 0.1, dep + 1, w * 0.9), y0: -1, y1: -h * 0.7 }, { P: rect(dep, 0, dep + b, 90), y0: 0, y1: -h });
    return out;
  }
  let far, mid; // the insert reaches this deep from the tip
  if (k === "groove") {
    const deep = +t.dep || (inside ? 1.5 * w : 12), l = Math.min(inside ? deep + 1 : 9, deep + 1);
    out.insert = { P: rounded(rect(0, 0, w, l), Math.min(+t.rc || 0, w / 3)), th: inside ? Math.min(4, D / 4) : 4 };
    if (!inside) { out.solids.push({ P: rect(w * 0.1, Math.min(3, l / 2), w * 0.9, deep + 3), y0: -1, y1: -h }, { P: rect(w * 0.1, deep + 2, w * 0.1 + b, deep + 2 + 80), y0: 0, y1: -h }); return out; }
    far = l; mid = w;
  } else {
    const L = +t.le || (t.k === "tod" ? 12 : k === "thread" ? (inside ? Math.min(11, Math.max(6, D * 0.55)) : 16) : Math.min(12, Math.max(D < 6 ? 0 : 4, D * 0.55)) /* below Ø6 a bar is ground from solid carbide, its edge no longer than it is thick */);
    const q = plate(k === "thread" ? { ins: "T", ang: +t.ang || 60, lead: -(+t.ang || 60) / 2, rc: 0.1 } : t, L), T = k === "thread" ? q.P.map(([z, r]) => [z - 0.1, r]) : q.P, c = k === "thread" ? add(q.c, [-0.1, 0]) : q.c;
    out.insert = { P: T, th: Math.min(inside ? D / 4 : 9, Math.max(1.6, L * 0.38, t.ins === "R" ? q.ic * 0.35 : 0)) };
    out.screw = { c, r: Math.max(0.6, q.ic * 0.2) };
    far = Math.max(...T.map((p) => p[1])); mid = Math.max(...T.map((p) => p[0]));
    if (!inside) {
      // seat: the insert stands out over it at its cutting edges. The shank stays inside the two edges, where the paths know the tool to be
      const seat = T.map((p) => add(c, [p[0] - c[0], p[1] - c[1]], 0.86)), z0 = k === "thread" ? -b * 0.3 : t.ins === "R" || !(t.ang > 0) ? 2 * (+t.rc || 4) * 0.2 : b * 0.28, open = k === "thread" ? 90 : (t.lead ?? 5) + (t.ang ?? 80), r0 = Math.max(far + 3, open < 89 && open > 3 && t.ins !== "R" ? (z0 + b) / Math.tan(rad(open - 3)) : 0);
      const lean = k !== "thread" && t.ins !== "R" && (t.lead ?? 5) > 0 ? z0 / Math.tan(rad(t.lead ?? 5)) : 1e3; // how far the shank may go before the leading edge would pass it
      out.solids.push({ P: hull([...seat, [z0, r0], [z0 + b, r0]]), y0: -out.insert.th * 0.3, y1: -h }, { P: rect(z0, r0 - 0.01, z0 + b, Math.min(r0 + 80, Math.max(r0 + 40, lean))), y0: 0, y1: -h });
      return out;
    }
  }
  const flip = (P) => P.map(([z, r]) => [z, -r]);
  // inside: a bar along the axis, its front cut away down to the middle for the insert
  const R = D / 2, ax = R + overhang(t), z0 = k === "groove" ? w * 0.1 : k === "thread" ? 0 : Math.max(0.4, D * Math.tan(rad(Math.max(0, t.lead ?? 5)))), z1 = Math.max(z0 + 2, mid + R * 0.5);
  out.solids.push({ P: flip(hull([...out.insert.P.map((p) => { const c = out.screw?.c || [w / 2, far / 2]; return add(c, [p[0] - c[0], p[1] - c[1]], 0.8); }), [z0, ax], [z1, ax]])), y0: -out.insert.th * 0.3, y1: -out.insert.th * 0.3 - R * 0.6 });
  out.bars.push({ r: ax, R, z0, z1, half: true }, { r: ax, R, z0: z1, z1: z1 + (+t.out || 4 * D), half: false });
  if (k !== "groove" && far > D) out.insert.P = out.insert.P.map(([z, r]) => [z, Math.min(r, D)]);
  return { ...out, insert: { ...out.insert, P: flip(out.insert.P) }, screw: out.screw && { ...out.screw, c: [out.screw.c[0], -out.screw.c[1]] }, bars: out.bars.map((q) => ({ ...q, r: -q.r })) };
}
