// Cutting the raw stock along tool paths for the simulation: a field of heights for milling, an inner and an outer radius along
// the axis for turning. Everything in the coordinates of the setup. Pure, no drawing.

import { cutting, kindOf, widest } from "./camtools";

// The points of an arc move that starts at a, without the first; turning: x is a radius and the arc lies in z and x.
export function arcPoints(m, a, turning, chord = 0.05) {
  if (turning) return arcPoints([m[0], m[3], m[1], 0, m[5], m[4], m[6]], [a[2], a[0], 0], false, chord).map((q) => [q[1], 0, q[0]]);
  const turn = m[0] === 3 ? 1 : -1, [, x, y, z, cx, cy] = m, r = Math.hypot(a[0] - cx, a[1] - cy), t0 = Math.atan2(a[1] - cy, a[0] - cx), W = 2 * Math.PI;
  let s = (((Math.atan2(y - cy, x - cx) - t0) * turn) % W + W) % W;
  if (s < 1e-9) s = W;
  const n = Math.max(2, Math.ceil(s / Math.max(0.05, 2 * Math.acos(Math.max(-1, 1 - chord / Math.max(r, chord))))), Math.ceil(s / 0.6)), out = [];
  for (let i = 1; i < n; i++) out.push([cx + r * Math.cos(t0 + (turn * s * i) / n), cy + r * Math.sin(t0 + (turn * s * i) / n), a[2] + ((z - a[2]) * i) / n]);
  return [...out, [x, y, z]];
}
const LIVE = ["drill", "rotary", "rline"]; // done with a driven tool on a lathe
// The moves of an operation as straight pieces: [{ a, b, rapid, l, t (min), i (move) }]
export function pieces(moves, op, turning) {
  const out = [], per = turning && op.k !== "tdrill" && !LIVE.includes(op.k);
  let at = null;
  moves.forEach((m, i) => {
    if (m[0] === "comp") return;
    const arc = m[0] === 2 || m[0] === 3, P = !at ? [] : arc ? arcPoints(m, at, turning) : [m.slice(1, 4)], rapid = m[0] === 0, f = m[0] === "thread" ? m[4] : m[m.length - 1];
    for (const b of P) {
      const l = Math.hypot(b[0] - at[0], b[1] - at[1], b[2] - at[2]), r = Math.max(0.5, (Math.abs(at[0]) + Math.abs(b[0])) / 2);
      const v = rapid ? 15000 : turning && !LIVE.includes(op.k) ? f * (per && op.vc ? Math.min((op.vc * 1000) / (2 * Math.PI * r), op.smax || 3000) : op.s || 1000) : f;
      if (l > 1e-9) out.push({ a: at, b, rapid, l, t: l / Math.max(v, 1e-6), i });
      at = b;
    }
    if (!at) at = m.slice(1, 4);
  });
  return out;
}

// ---------- milling ----------
// How high the tool stands above its tip at a distance from its axis
export function profileOf(t) {
  const P = cutting(t), R = widest(t), N = 160, H = new Float64Array(N + 1).fill(Infinity);
  if (["flat", "hog"].includes(t.k)) return { R, h: () => 0 };
  if (t.k === "ball") return { R, h: (d) => R - Math.sqrt(Math.max(0, R * R - d * d)) };
  for (let i = 0; i <= N; i++) { // the lowest place of the outline that is at least this far from the axis
    const r = (R * i) / N;
    for (let k = 1; k < P.length; k++) { const [r0, z0] = P[k - 1], [r1, z1] = P[k]; if (Math.max(r0, r1) < r - 1e-9) continue; const z = r0 >= r - 1e-9 ? z0 : z0 + ((z1 - z0) * (r - r0)) / (r1 - r0); if (z < H[i]) H[i] = z; }
  }
  return { R, h: (d) => { const u = Math.min(N, (d / R) * N), i = Math.min(N - 1, Math.floor(u)); return H[i] + (H[i + 1] - H[i]) * (u - i); } };
}
export class MillStock {
  // res: what the server answered (box, outline), n: cells along the longer side
  constructor(res, n = 300) {
    const [x0, y0, z0, x1, y1, z1] = res.box, c = Math.max((x1 - x0) / n, (y1 - y0) / n, 0.05);
    Object.assign(this, { x0: x0 - c / 2, y0: y0 - c / 2, z0, z1, c, nx: Math.ceil((x1 - x0) / c) + 2, ny: Math.ceil((y1 - y0) / c) + 2, worst: null });
    this.H = new Float32Array(this.nx * this.ny); this.by = new Uint8Array(this.nx * this.ny);
    const loops = res.outline || [];
    for (let i = 0; i < this.nx; i++) { // which cells lie in the stock, seen from above
      const x = this.x0 + i * c, cross = [];
      for (const L of loops) for (let k = 0; k + 3 < L.length; k += 2) if (L[k] > x !== L[k + 2] > x) cross.push(L[k + 1] + ((x - L[k]) / (L[k + 2] - L[k])) * (L[k + 3] - L[k + 1]));
      cross.sort((p, q) => p - q);
      for (let j = 0; j < this.ny; j++) { const y = this.y0 + j * c; let k = 0; while (k < cross.length && cross[k] < y) k++; this.H[i * this.ny + j] = k % 2 ? z1 : z0; }
    }
    this.clean();
  }
  clean() { this.dirty = [this.nx, this.ny, -1, -1]; }
  // Whether there is material at a place of this setup
  solid(q) { const u = (q[0] - this.x0) / this.c, v = (q[1] - this.y0) / this.c, i = Math.floor(u), j = Math.floor(v); if (i < 0 || j < 0 || i >= this.nx - 1 || j >= this.ny - 1 || q[2] < this.z0 - 1e-6) return false; const k = i * this.ny + j, a = u - i, b = v - j, G = this.H; return q[2] < (1 - a) * ((1 - b) * G[k] + b * G[k + 1]) + a * ((1 - b) * G[k + this.ny] + b * G[k + this.ny + 1]); }
  // What another setup of the same clamping has left, seen from here. there: this place → the place in the other setup
  seen(from, there) {
    const { nx, ny, x0, y0, c, z0, z1, H } = this, n = Math.ceil((z1 - z0) / Math.max((from.c || from.dz) * 0.8, (z1 - z0) / 400)), solid = (x, y, z) => from.solid(there(x, y, z));
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const k = i * ny + j, x = x0 + i * c, y = y0 + j * c, top = H[k];
      if (top <= z0) continue;
      H[k] = z0;
      for (let m = 0; m <= n; m++) { let lo = top - ((top - z0) * m) / n; if (!solid(x, y, lo)) continue; if (m) { let hi = lo + (top - z0) / n; for (let b = 0; b < 6; b++) { const q = (lo + hi) / 2; if (solid(x, y, q)) lo = q; else hi = q; } } H[k] = lo; break; }
    }
    this.clean();
  }
  // One straight piece with a tool. Returns how much a rapid move cut into the material, mm.
  cut(q, prof, mark = 1) {
    const { x0, y0, c, nx, ny, H, by, z0 } = this, { R, h } = prof, { a, b, rapid } = q, dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy, most = 4 * R + 4 * c;
    if (L2 > most * most && Math.abs(dx) > c && Math.abs(dy) > c) { // long slanting ones in parts, so that the box around them stays small
      const n = Math.ceil(Math.sqrt(L2) / most), at = (k) => a.map((v, i) => v + ((b[i] - v) * k) / n);
      let bad = 0; for (let k = 0; k < n; k++) bad = Math.max(bad, this.cut({ a: at(k), b: at(k + 1), rapid }, prof, mark));
      return bad;
    }
    const i0 = Math.max(0, Math.ceil((Math.min(a[0], b[0]) - R - x0) / c)), i1 = Math.min(nx - 1, Math.floor((Math.max(a[0], b[0]) + R - x0) / c)), j0 = Math.max(0, Math.ceil((Math.min(a[1], b[1]) - R - y0) / c)), j1 = Math.min(ny - 1, Math.floor((Math.max(a[1], b[1]) + R - y0) / c));
    let bad = 0;
    const low = Math.min(a[2], b[2]);
    if (low > this.z1) return 0;
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i * ny + j;
      if (H[k] <= low || H[k] <= z0) continue;
      const px = x0 + i * c - a[0], py = y0 + j * c - a[1], u = L2 > 1e-12 ? (px * dx + py * dy) / L2 : 0;
      let z;
      if (L2 <= 1e-12) { const d = Math.hypot(px, py); if (d > R) continue; z = low + h(d); } else {
        // the lowest the tool gets here: at the nearest place, and for a sloping move at the lower end of its reach
        const t = Math.max(0, Math.min(1, u)), d = Math.hypot(px - t * dx, py - t * dy);
        if (d > R) continue;
        z = a[2] + (b[2] - a[2]) * t + h(d);
        if (a[2] !== b[2]) { const w = Math.sqrt(Math.max(0, (R * R - d * d) / L2)), e = Math.max(0, Math.min(1, b[2] < a[2] ? u + w : u - w)), g = Math.hypot(px - e * dx, py - e * dy); if (g <= R + 1e-9) z = Math.min(z, a[2] + (b[2] - a[2]) * e + h(Math.min(g, R))); }
      }
      if (z < H[k]) {
        if (rapid) bad = Math.max(bad, H[k] - z);
        H[k] = Math.max(z, z0); by[k] = mark;
        const D = this.dirty; if (i < D[0]) D[0] = i; if (j < D[1]) D[1] = j; if (i > D[2]) D[2] = i; if (j > D[3]) D[3] = j;
      }
    }
    return bad;
  }
  // The part seen from above on the same grid; tris: [x, y, z, …] in the coordinates of the setup
  part(tris) {
    const { x0, y0, c, nx, ny, z0 } = this, P = new Float32Array(nx * ny).fill(z0);
    for (let q = 0; q + 8 < tris.length; q += 9) {
      const [ax, ay, az, bx, by, bz, cx, cy, cz] = tris.slice(q, q + 9), D = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(D) < 1e-12) continue;
      const i0 = Math.max(0, Math.ceil((Math.min(ax, bx, cx) - x0) / c - 1e-6)), i1 = Math.min(nx - 1, Math.floor((Math.max(ax, bx, cx) - x0) / c + 1e-6)), j0 = Math.max(0, Math.ceil((Math.min(ay, by, cy) - y0) / c - 1e-6)), j1 = Math.min(ny - 1, Math.floor((Math.max(ay, by, cy) - y0) / c + 1e-6));
      for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
        const x = x0 + i * c - ax, y = y0 + j * c - ay, u = (x * (cy - ay) - (cx - ax) * y) / D, v = ((bx - ax) * y - x * (by - ay)) / D;
        if (u < -1e-6 || v < -1e-6 || u + v > 1 + 1e-6) continue;
        const z = az + u * (bz - az) + v * (cz - az), k = i * ny + j;
        if (z > P[k]) P[k] = z;
      }
    }
    return P;
  }
  // How the stock differs from the part: the deepest gouge and the most that is left, away from the walls, where a cell says little
  // The lowest and highest place of the part around a cell; w: how many cells the edges of the two may be apart
  around(P, k, w = 1) { let lo = Infinity, hi = -Infinity; for (let i = -w; i <= w; i++) for (let j = -w; j <= w; j++) if (w > 1 || !i || !j) { const v = P[k + i * this.ny + j]; if (v < lo) lo = v; if (v > hi) hi = v; } return [lo, hi]; }
  compare(P, w = 1) {
    const { nx, ny, H, c, x0, y0 } = this; let gouge = 0, left = 0, at = null;
    for (let i = w; i < nx - w; i++) for (let j = w; j < ny - w; j++) {
      const k = i * ny + j, [lo, hi] = this.around(P, k, w);
      if (H[k] < lo - gouge) { gouge = lo - H[k]; at = [x0 + i * c, y0 + j * c, H[k]]; }
      if (H[k] > hi + left) left = H[k] - hi;
    }
    return { gouge, left, at };
  }
}

// ---------- turning ----------
// The cutting end of a turning tool as [z, r] points around the programmed tip; s: -1 when it works inside
export function insertOf(t, op) {
  if (t.d && ["drill", "spot", "tap", "ream", "flat"].includes(kindOf(t))) return null;
  const s = op.inside || op.k === "bore" || op.k === "borefin" ? -1 : 1, H = 60;
  if (kindOf(t) === "groove") { const w = t.w || 3; return [[0, 0], [w, 0], [w, s * H], [0, s * H]]; }
  if (t.k === "thread") return [[0, 0], [H * 0.577, s * H], [-H * 0.577, s * H]];
  const rn = Math.max(t.rc || 0, 1e-3), lead = ((t.lead ?? 5) * Math.PI) / 180, e = lead + ((t.ang ?? 80) * Math.PI) / 180, P = [];
  // the nose from the flank at the left, under it, to the flank at the right
  for (let i = 0; i <= 12; i++) { const u = Math.PI - lead + ((Math.PI + lead - e) * i) / 12; P.push([rn + rn * Math.cos(u), rn + rn * Math.sin(u)]); }
  const a = P[0], b = P[P.length - 1];
  return [[a[0] + Math.sin(lead) * H, a[1] + Math.cos(lead) * H], ...P, [b[0] + Math.sin(e) * H, b[1] + Math.cos(e) * H]].map(([z, r]) => [z, s * r]);
}
export class TurnStock {
  constructor(res, hole = 0, n = 700) {
    const [x0, , z0, , , z1] = res.box;
    Object.assign(this, { z0, z1, R: -x0, n, dz: (z1 - z0) / n, out: new Float32Array(n + 1).fill(-x0), in: new Float32Array(n + 1).fill(hole / 2), dirty: true });
  }
  solid(q) { const k = Math.round((q[2] - this.z0) / this.dz), r = Math.hypot(q[0], q[1]); return k >= 0 && k <= this.n && r <= this.out[k] && r >= this.in[k]; }
  cut(q, tool, op) {
    const { z0, dz, n } = this, { a, b, rapid } = q;
    let bad = 0;
    const lower = (k, r) => { if (k >= 0 && k <= n && r < this.out[k]) { if (rapid && this.out[k] > this.in[k]) bad = Math.max(bad, this.out[k] - Math.max(r, this.in[k])); this.out[k] = Math.max(r, 0); this.dirty = true; } };
    const raise = (k, r) => { if (k >= 0 && k <= n && r > this.in[k]) { if (rapid && this.in[k] < this.out[k]) bad = Math.max(bad, Math.min(r, this.out[k]) - this.in[k]); this.in[k] = Math.min(r, this.R); this.dirty = true; } };
    if (LIVE.includes(op.k) || op.k === "fgroove") return 0; // a driven tool beside the axis: not to be seen in a turned shape
    const shape = insertOf(tool, op);
    if (!shape) { // a drill on the axis
      const R = (tool.d || 10) / 2, tip = R / Math.tan(((tool.ang || 118) * Math.PI) / 360), zt = Math.min(a[2], b[2]);
      for (let k = Math.max(0, Math.ceil((zt - z0) / dz)); k <= n; k++) raise(k, Math.min(R, ((z0 + k * dz - zt) / tip) * R));
      return bad;
    }
    const inside = op.inside || op.k === "bore" || op.k === "borefin", steps = Math.max(1, Math.ceil(Math.max(Math.abs(b[2] - a[2]) / dz, Math.abs(b[0] - a[0]) / 0.1) / (rapid ? 4 : 1)));
    if (inside ? Math.max(a[0], b[0]) <= 0 : Math.min(a[0], b[0]) > this.R) return 0;
    const lo = Math.min(...shape.map((p) => p[0])), hi = Math.max(...shape.map((p) => p[0])), E = shape.map((p, i) => [p, shape[(i + 1) % shape.length]]);
    const edge = (z) => { let v = inside ? -Infinity : Infinity; for (const [p, w] of E) if ((p[0] <= z) !== (w[0] <= z) || p[0] === z) { const r = p[0] === w[0] ? p[1] : p[1] + ((z - p[0]) / (w[0] - p[0])) * (w[1] - p[1]); v = inside ? Math.max(v, r) : Math.min(v, r); } return v; };
    for (let s = 0; s <= steps; s++) {
      const r = a[0] + ((b[0] - a[0]) * s) / steps, z = a[2] + ((b[2] - a[2]) * s) / steps;
      for (let k = Math.max(0, Math.ceil((z + lo - z0) / dz)); k <= Math.min(n, Math.floor((z + hi - z0) / dz)); k++) { const e = edge(z0 + k * dz - z); if (Number.isFinite(e)) (inside ? raise : lower)(k, r + e); }
    }
    return bad;
  }
}
