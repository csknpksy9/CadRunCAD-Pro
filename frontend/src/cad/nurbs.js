// Exact curves: NURBS evaluation and splitting, and ellipses and splines handled by parameter so that cut pieces keep their type.
const TAU = Math.PI * 2;
const homog = (P, w) => P.map((p, i) => { const k = w ? w[i] : 1; return [p[0] * k, p[1] * k, k]; });
const span = (kn, p, n, u) => { let i = p; while (i < n - 1 && u >= kn[i + 1]) i++; return i; };

export function nurbsPoint({ deg: p, cv, kn, w }, u) {
  const n = cv.length, k = span(kn, p, n, Math.max(kn[p], Math.min(kn[n], u))), d = homog(cv, w).slice(k - p, k + 1);
  for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
    const i = j + k - p, den = kn[i + p - r + 1] - kn[i], a = den ? (u - kn[i]) / den : 0;
    d[j] = d[j].map((v, c) => (1 - a) * d[j - 1][c] + a * v);
  }
  return [d[p][0] / d[p][2], d[p][1] / d[p][2]];
}

function insertKnot({ deg: p, H, kn }, u) {
  const n = H.length, k = kn.reduce((b, v, i) => (i < n && v <= u ? i : b), p), out = [];
  for (let i = 0; i <= n; i++) {
    if (i <= k - p) out.push(H[i]);
    else if (i > k) out.push(H[i - 1]);
    else { const den = kn[i + p] - kn[i], a = den ? (u - kn[i]) / den : 0; out.push(H[i].map((v, c) => a * v + (1 - a) * H[i - 1][c])); }
  }
  return { deg: p, H: out, kn: [...kn.slice(0, k + 1), u, ...kn.slice(k + 1)] };
}

// The part of a clamped or unclamped curve between two parameters, as a clamped curve of the same degree.
export function nurbsSub(c, u0, u1) {
  const p = c.deg;
  let s = { deg: p, H: homog(c.cv, c.w), kn: c.kn.map((v) => (Math.abs(v - u0) < 1e-9 ? u0 : Math.abs(v - u1) < 1e-9 ? u1 : v)) };
  for (const u of [u0, u1]) for (let m = s.kn.filter((v) => v === u).length; m < p; m++) s = insertKnot(s, u);
  const a = s.kn.lastIndexOf(u0) - p, b = s.kn.indexOf(u1) - 1, H = s.H.slice(Math.max(0, a), b + 1), inner = s.kn.filter((v) => v > u0 && v < u1);
  return { deg: p, cv: H.map((h) => [h[0] / h[2], h[1] / h[2]]), kn: [...Array(p + 1).fill(u0), ...inner, ...Array(p + 1).fill(u1)], ...(c.w ? { w: H.map((h) => h[2]) } : {}) };
}

// b continues where a ends (both clamped, same degree)
export function nurbsJoin(a, b) {
  const p = a.deg, end = a.kn[a.kn.length - 1], sh = end - b.kn[0], k = a.w && b.w ? a.w[a.w.length - 1] / b.w[0] : 1;
  return { deg: p, cv: [...a.cv, ...b.cv.slice(1)], kn: [...a.kn.slice(0, -1), ...b.kn.slice(p + 1).map((v) => v + sh)], ...(a.w ? { w: [...a.w, ...b.w.slice(1).map((v) => v * k)] } : {}) };
}

export const clampedKnots = (n, p) => Array.from({ length: n + p + 1 }, (_, i) => Math.max(0, Math.min(n - p, i - p)));
export const reverseNurbs = (c) => { const a = c.kn[0], b = c.kn[c.kn.length - 1]; return { ...c, cv: [...c.cv].reverse(), kn: c.kn.map((v) => a + b - v).reverse(), ...(c.w ? { w: [...c.w].reverse() } : {}) }; };

// The smooth curve through fit points (the same one the screen shows) written as an exact cubic B-spline.
export function fitToNurbs(pts, closed) {
  if (pts.length === 2) return { deg: 1, cv: pts, kn: [0, 0, 1, 1] };
  const P = closed ? [pts[pts.length - 1], ...pts, pts[0], pts[1]] : [pts[0], ...pts, pts[pts.length - 1]], n = P.length - 3, cv = [P[1]], kn = [0, 0, 0, 0];
  for (let i = 1; i <= n; i++) {
    const [a, b, c, d] = [P[i - 1], P[i], P[i + 1], P[i + 2]];
    cv.push([b[0] + (c[0] - a[0]) / 6, b[1] + (c[1] - a[1]) / 6], [c[0] - (d[0] - b[0]) / 6, c[1] - (d[1] - b[1]) / 6], c);
    kn.push(i, i, i);
  }
  return { deg: 3, cv, kn: [...kn, n] };
}
export const splineNurbs = (e) => (e.cv ? { deg: e.deg, cv: e.cv, kn: e.kn, ...(e.w ? { w: e.w } : {}) } : fitToNurbs(e.pts, e.closed));

export function nurbsPts(c, per = 12) {
  const ks = [...new Set(c.kn.slice(c.deg, c.cv.length + 1))], out = [];
  if (c.deg === 1 && !c.w) return c.cv;
  for (let i = 0; i < ks.length - 1; i++) for (let k = 0; k < per; k++) out.push(nurbsPoint(c, ks[i] + ((ks[i + 1] - ks[i]) * k) / per));
  out.push(nurbsPoint(c, ks[ks.length - 1]));
  return out;
}

export const ellipseAt = (e, t) => {
  const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), x = e.rx * Math.cos(t), y = e.ry * Math.sin(t);
  return [e.c[0] + x * c - y * s, e.c[1] + x * s + y * c];
};
export const ellipseOpen = (e) => e.t0 != null;
export const ellipseEnd = (e) => { const s = (((e.t1 - e.t0) % TAU) + TAU) % TAU; return e.t0 + (s < 1e-9 ? TAU : s); };

// One face for both kinds of curve: { a, b, closed, at(u), sub(u0, u1) } with sub going past b on a closed curve.
export function curveOf(e) {
  if (e.type === "ellipse") {
    const open = ellipseOpen(e), a = open ? e.t0 : 0, b = open ? ellipseEnd(e) : TAU;
    return { a, b, closed: !open, at: (u) => ellipseAt(e, u), sub: (u0, u1) => ({ ...e, t0: u0, t1: u1 }) };
  }
  const c = splineNurbs(e), a = c.kn[c.deg], b = c.kn[c.cv.length], { pts, cv, kn, deg, w, closed, ...rest } = e;
  const sub = (u0, u1) => ({ ...rest, closed: false, ...(u1 > b + 1e-9 ? (u0 >= b - 1e-9 ? nurbsSub(c, u0 - b + a, u1 - b + a) : nurbsJoin(nurbsSub(c, u0, b), nurbsSub(c, a, u1 - b + a))) : nurbsSub(c, u0, Math.min(u1, b))) });
  return { a, b, closed: !!e.closed, at: (u) => nurbsPoint(c, u), sub };
}

// Parameter of the curve point nearest to p
export function curveParam(C, p, n = 256) {
  const d = (u) => { const q = C.at(u); return Math.hypot(q[0] - p[0], q[1] - p[1]); }, h = (C.b - C.a) / n;
  let best = C.a, bd = Infinity;
  for (let i = 0; i <= n; i++) { const u = C.a + i * h, v = d(u); if (v < bd) { bd = v; best = u; } }
  let lo = Math.max(C.a, best - h), hi = Math.min(C.b, best + h);
  for (let i = 0; i < 60; i++) { const m1 = lo + (hi - lo) * 0.382, m2 = lo + (hi - lo) * 0.618; if (d(m1) < d(m2)) hi = m2; else lo = m1; }
  const u = (lo + hi) / 2;
  return Math.abs(d(C.a) - 0) < 1e-9 ? C.a : Math.abs(d(C.b)) < 1e-9 ? C.b : u;
}

// Parameters where the curve meets lines and arcs ({ t, a, b } or { t, c, r }); `on` tells if a point lies on the bounded piece.
export function curveCrossings(C, segsOther, on) {
  const n = 240, h = (C.b - C.a) / n, P = Array.from({ length: n + 1 }, (_, i) => C.at(C.a + i * h)), out = [];
  for (const s of segsOther) {
    const f = s.t === "line"
      ? (p) => ((s.b[0] - s.a[0]) * (p[1] - s.a[1]) - (s.b[1] - s.a[1]) * (p[0] - s.a[0])) / (Math.hypot(s.b[0] - s.a[0], s.b[1] - s.a[1]) || 1)
      : (p) => Math.hypot(p[0] - s.c[0], p[1] - s.c[1]) - s.r;
    const F = P.map(f);
    for (let i = 0; i < n; i++) {
      if (F[i] === 0 ? i > 0 && F[i - 1] * F[i + 1] > 0 : F[i] * F[i + 1] > 0 || (F[i + 1] === 0 && i < n - 1)) continue;
      let lo = C.a + i * h, hi = lo + h, flo = F[i];
      if (flo !== 0) for (let k = 0; k < 60; k++) { const m = (lo + hi) / 2, fm = f(C.at(m)); if (flo * fm <= 0) hi = m; else { lo = m; flo = fm; } }
      const u = flo === 0 ? lo : (lo + hi) / 2;
      if (on(s, C.at(u))) out.push(u);
    }
  }
  return [...new Set(out.map((u) => +u.toFixed(10)))].sort((x, y) => x - y);
}

export function curveLength(C, u0 = C.a, u1 = C.b, n = 400) {
  let L = 0, p = C.at(u0);
  for (let i = 1; i <= n; i++) { const q = C.at(u0 + ((u1 - u0) * i) / n); L += Math.hypot(q[0] - p[0], q[1] - p[1]); p = q; }
  return L;
}
