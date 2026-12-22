// Paths of other programs (PDF, SVG, plotter files) as drawing objects: lines, arcs and circles are found again in their curves.
// A path is { s: start, segs: [[x, y] | [x1, y1, x2, y2, x, y]], z: closed } with y upwards, in mm.
import { circleFrom3, cross, dist, sub, uid } from "./geom";

const bez = (p, q, t) => { const u = 1 - t, a = u * u * u, b = 3 * u * u * t, c = 3 * u * t * t, d = t * t * t; return [0, 1].map((k) => a * p[k] + b * q[k] + c * q[k + 2] + d * q[k + 4]); };

// A curve as { bulge } if it is an arc, { line } if it is straight, or its points
function curve(p, q, tol) {
  const e = [q[4], q[5]], S = [0.125, 0.25, 0.375, 0.5, 0.625, 0.75, 0.875].map((t) => bez(p, q, t)), chord = dist(p, e);
  if (chord > tol && [[q[0], q[1]], [q[2], q[3]]].every((c) => Math.abs(cross(sub(e, p), sub(c, p))) / chord < tol / 10)) return { line: true };
  const c = chord > tol && circleFrom3(p, S[3], e);
  if (c && c.r < 1e5 && S.every((s) => Math.abs(dist(s, c.c) - c.r) < Math.max(tol, c.r * 4e-4))) {
    const h = cross(sub(S[3], p), sub(e, p)), mid = [(p[0] + e[0]) / 2, (p[1] + e[1]) / 2];
    return { bulge: (Math.sign(h) * 2 * dist(S[3], mid)) / chord, on: S };
  }
  const L = dist(p, [q[0], q[1]]) + dist([q[0], q[1]], [q[2], q[3]]) + dist([q[2], q[3]], e), n = Math.max(4, Math.min(48, Math.ceil(Math.sqrt(L / Math.max(tol, 1e-3)) / 2)));
  return { pts: Array.from({ length: n }, (_, i) => bez(p, q, (i + 1) / n)) };
}

// The circle through points that follow each other on an arc, or null if they are not on one
function through(on, tol) {
  const n = on.length, c = circleFrom3(on[0], on[n >> 1], on[n - 1]);
  return c && on.every((p) => Math.abs(dist(p, c.c) - c.r) < Math.max(tol, c.r * 4e-4)) ? c : null;
}

// One path → its corner points and bulges, or null if nothing of it is left
export function polyOf({ s, segs, z }, tol = 0.02) {
  const pts = [s], bulges = [];
  let at = s, all = [s], run = null; // all: points of a path that has only arcs; run: the arc that the next piece may continue
  const to = (p, b = 0) => { if (dist(p, at) < 1e-6 && !b) return; bulges.push(b); pts.push(p); at = p; };
  for (const q of segs) {
    if (q.length === 2) { run = null; if (dist(q, at) > 1e-6) all = null; to(q); continue; }
    const r = curve(at, q, tol);
    if (!r.bulge) { all = run = null; r.line ? to([q[4], q[5]]) : r.pts.forEach((p) => to(p)); continue; }
    const e = [q[4], q[5]], turn = Math.atan(r.bulge) * 4;
    all?.push(...r.on, e);
    if (run && run.turn * turn > 0 && Math.abs(run.turn + turn) < 4.8 && through([...run.on, ...r.on, e], tol)) { // goes on around the same centre
      run.turn += turn; run.on.push(...r.on, e);
      bulges[bulges.length - 1] = Math.tan(run.turn / 4); pts[pts.length - 1] = at = e;
    } else { run = { on: [at, ...r.on, e], turn }; to(e, r.bulge); }
  }
  const closed = pts.length > 2 && (z || dist(pts[0], at) < 1e-4);
  if (closed && dist(pts[0], at) < 1e-4) pts.pop(); // bulges keep the one that leads back
  if (pts.length < 2) return null;
  const round = closed && all?.length > 8 && Math.abs(Math.abs(bulges.reduce((a, b) => a + Math.atan(b) * 4, 0)) - Math.PI * 2) < 0.05;
  const c = round && through(all.slice(0, Math.ceil(all.length * 0.7)), tol);
  if (c && all.every((p) => Math.abs(dist(p, c.c) - c.r) < Math.max(tol, c.r * 4e-4))) return { circle: c };
  return { pts, closed, ...(bulges.some((b) => b) ? { bulges: pts.map((_, i) => bulges[i] || 0) } : {}) };
}

// The objects a stroked path becomes
export function strokeOf(path, props, tol) {
  const p = polyOf(path, tol), E = (type, o) => ({ id: uid(), type, layer: "0", color: "BYLAYER", ...props, ...o });
  if (!p) return [];
  if (p.circle) return [E("circle", p.circle)];
  if (p.pts.length === 2 && !p.closed) {
    const [a, b] = p.pts, k = p.bulges?.[0];
    if (!k) return [E("line", { p1: a, p2: b })];
    const c = arcOf(a, b, k);
    return [E("arc", c)];
  }
  return [E("polyline", { pts: p.pts, closed: !!p.closed, ...(p.bulges ? { bulges: p.bulges } : {}) })];
}
export function arcOf(a, b, k) {
  const m = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], f = (1 - k * k) / (4 * k), c = [m[0] - (b[1] - a[1]) * f, m[1] + (b[0] - a[0]) * f], A = (p) => Math.atan2(p[1] - c[1], p[0] - c[0]);
  return { c, r: dist(c, a), a0: A(k > 0 ? a : b), a1: A(k > 0 ? b : a) };
}

// Closed outlines of a filled path, as points
export function loopsOf(paths, tol = 0.02) {
  return paths.map((p) => {
    const q = polyOf(p, tol);
    if (!q) return null;
    if (q.circle) return Array.from({ length: 64 }, (_, i) => [q.circle.c[0] + q.circle.r * Math.cos((i * Math.PI) / 32), q.circle.c[1] + q.circle.r * Math.sin((i * Math.PI) / 32)]);
    return q.pts.flatMap((a, i) => {
      const k = q.bulges?.[i], b = q.pts[(i + 1) % q.pts.length];
      if (!k || (!q.closed && i === q.pts.length - 1)) return [a];
      const c = arcOf(a, b, k), t0 = Math.atan2(a[1] - c.c[1], a[0] - c.c[0]), sw = Math.atan(k) * 4, n = Math.max(2, Math.ceil(Math.abs(sw) / 0.1));
      return Array.from({ length: n }, (_, j) => [c.c[0] + c.r * Math.cos(t0 + (sw * j) / n), c.c[1] + c.r * Math.sin(t0 + (sw * j) / n)]);
    });
  }).filter((l) => l?.length > 2);
}
