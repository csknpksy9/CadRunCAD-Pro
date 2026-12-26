// Changes geometry so that a dimension gets a new value. The shape keeps what it visibly has: horizontal and vertical
// sides, right angles, parallels, tangent arcs and joined ends. Whatever may stay in place does, and radii and other
// dimensions hold as long as the shape allows it. Found as a least squares solution over the points of the shape.
import { chamferTo } from "./quickdim";
import { dist, sub, add, mul, dot, cross, norm, perp, len, polar, ang, mid, span, rad, bbox, samplePts, polySegs, bulgeOf, snapPoints, transform, mTranslate, mScale, pointInPoly, isClosed, expandInsert, TAU } from "./geom";
import { findRefs, crossing, squareTo } from "./assoc";
import { dimGeom, linearDir } from "./dims";
import { regular, alikeCorners, chamfersOf } from "./regular";

const SHAPES = new Set(["line", "polyline", "circle", "arc", "ellipse", "spline"]);
const FEATURES = new Set([...SHAPES, "insert", "point", "text", "table", "image", "xline", "ray", "attdef", "sym"]);
const T = 1e-6, near = (a, b, t = T) => Math.abs(a[0] - b[0]) < t && Math.abs(a[1] - b[1]) < t;
export const measured = (d) => dimGeom({ ...d, vs: undefined }).text.value;

const arcEnds = (e) => [polar(e.c, e.r, e.a0), polar(e.c, e.r, e.a1)];
// End points and corners, where shapes hang together
const joints = (e) => {
  switch (e.type) {
    case "line": return [e.p1, e.p2];
    case "polyline": return e.pts;
    case "arc": return arcEnds(e);
    case "circle": return [e.c];
    case "point": return [e.p];
    case "ellipse": case "spline": return snapPoints(e).filter((s) => s.k === "end").map((s) => s.p);
    default: return [];
  }
};
const pieces = (e) => (e.type === "line" ? [{ t: "line", p1: e.p1, p2: e.p2 }] : e.type === "polyline" ? polySegs(e) : e.type === "arc" ? [{ t: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1 }] : []);
const straight = (e) => pieces(e).filter((s) => s.t === "line" && dist(s.p1, s.p2) > T);
const within = (p, a, b, t = T) => { const u = sub(b, a), L = len(u), k = dot(sub(p, a), u) / L; return Math.abs(cross(u, sub(p, a))) / L < t && k > t && k < L - t; };
// A point of an object: the number of a snap point, or a place on one of its pieces
const lie = (e, p) => { const S = pieces(e), pc = S.findIndex((s) => onPiece(p, s)); if (pc < 0) return e.type === "circle" ? { a: ang(e.c, p) } : null; const s = S[pc]; return s.t === "line" ? { pc, t: dist(p, s.p1) / dist(s.p1, s.p2) } : { pc, a: ang(s.c, p) }; };
const spot = (e, i) => { if (typeof i === "number") return snapPoints(e)[i].p; const s = i.pc == null ? e : pieces(e)[i.pc]; return i.t != null ? add(s.p1, mul(sub(s.p2, s.p1), i.t)) : polar(s.c, s.r, i.a); };
const onPiece = (p, s) => (s.t === "line" ? within(p, s.p1, s.p2) : Math.abs(dist(p, s.c) - s.r) < T);

// Everything that hangs together with the seeds: shared ends, ends on sides, circles touching a side
function connected(seeds, ents, limit = 400) {
  const boxes = new Map(), box = (e) => { let b = boxes.get(e.id); if (!b) boxes.set(e.id, (b = bbox(samplePts(e)))); return b; };
  const got = new Map(seeds.map((e) => [e.id, e])), queue = [...seeds], pool = ents.filter((e) => SHAPES.has(e.type) && !got.has(e.id));
  while (queue.length && got.size < limit) {
    const e = queue.pop();
    if (!SHAPES.has(e.type)) continue;
    const b = box(e), J = joints(e), S = pieces(e);
    for (const o of pool) {
      if (got.has(o.id)) continue;
      const q = box(o);
      if (q[0] > b[2] + T || q[2] < b[0] - T || q[1] > b[3] + T || q[3] < b[1] - T) continue;
      const K = joints(o), R = pieces(o);
      const touch = J.some((p) => K.some((r) => near(p, r)) || R.some((s) => onPiece(p, s))) || K.some((p) => S.some((s) => onPiece(p, s)))
        || (o.type === "circle" && S.some((s) => s.t === "line" && tangentTo(o, s))) || (e.type === "circle" && R.some((s) => s.t === "line" && tangentTo(e, s)));
      if (touch) { got.set(o.id, o); queue.push(o); }
    }
  }
  return [...got.values()];
}
const tangentTo = (c, s) => { const u = norm(sub(s.p2, s.p1)), k = dot(sub(c.c, s.p1), u); return Math.abs(Math.abs(cross(u, sub(c.c, s.p1))) - c.r) < T && k > -T && k < dist(s.p1, s.p2) + T; };

// ---------- the least squares solver ----------
function gauss(A, b) { // symmetric positive definite
  const n = b.length;
  for (let j = 0; j < n; j++) {
    let d = A[j][j];
    for (let k = 0; k < j; k++) d -= A[j][k] * A[j][k];
    if (!(d > 0)) return null;
    A[j][j] = d = Math.sqrt(d);
    for (let i = j + 1; i < n; i++) { let s = A[i][j]; const Ai = A[i], Aj = A[j]; for (let k = 0; k < j; k++) s -= Ai[k] * Aj[k]; Ai[j] = s / d; }
  }
  for (let i = 0; i < n; i++) { let s = b[i]; for (let k = 0; k < i; k++) s -= A[i][k] * b[k]; b[i] = s / A[i][i]; }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let k = i + 1; k < n; k++) s -= A[k][i] * b[k]; b[i] = s / A[i][i]; }
  return b;
}
// cons: { w, d: indices of the unknowns it reads, f: (x) → deviation }; `home` holds what each unknown likes to be
export function solve(x, cons, home, weight, rounds) {
  const n = x.length;
  for (let it = 0; it < rounds; it++) {
    const A = Array.from({ length: n }, () => new Float64Array(n)), g = new Float64Array(n);
    for (const c of cons) {
      const f = c.f(x), J = c.d.map((i) => { const h = 1e-6, v = x[i]; x[i] = v + h; const p = c.f(x); x[i] = v - h; const m = c.f(x); x[i] = v; return (p - m) / (2 * h); });
      if (!isFinite(f)) return false;
      const w2 = c.w * c.w;
      c.d.forEach((i, a) => { if (!J[a]) return; g[i] -= w2 * J[a] * f; c.d.forEach((k, b) => { if (J[b]) A[i][k] += w2 * J[a] * J[b]; }); });
    }
    for (let i = 0; i < n; i++) { const w = weight ? weight[i] ** 2 : 1e-10; A[i][i] += w; if (weight) g[i] -= w * (x[i] - home[i]); }
    const s = gauss(A, g);
    if (!s) return false;
    let big = 0;
    for (let i = 0; i < n; i++) { x[i] += s[i]; big = Math.max(big, Math.abs(s[i])); }
    if (big < 1e-12) break;
  }
  return x.every(isFinite);
}

// ---------- one shape, or several joined ones ----------
function reshape(comp, d, value, others, bodies = []) {
  const all = comp.flatMap((e) => (SHAPES.has(e.type) ? samplePts(e) : joints(e))), B = bbox(all), k = 1 / Math.max(B[2] - B[0], B[3] - B[1], 1e-9), O = [B[0], B[1]];
  const N = (p) => mul(sub(p, O), k), x = [], weight = [], P = [];
  const scalar = (v, w) => { x.push(v); weight.push(w); return x.length - 1; };
  const point = (p, w = 1e-3) => { let i = P.findIndex((q) => near(q.p, p)); if (i < 0) { i = P.length; P.push({ p, i: x.length }); x.push(...N(p)); weight.push(w, w); } return P[i].i; };
  const at = (i, X) => [X[i], X[i + 1]], out = (p) => add(mul(p, 1 / k), O), KEEP = 0.03, FIRM = 0.5;
  const model = new Map(), S = [], cons = [], hard = (ix, f, o = {}) => cons.push({ w: 1, d: [...new Set(ix)], f, ...o });
  const arcOf = (s, X) => { const a = at(s.a, X), b = at(s.b, X), g = X[s.g], c = add(mid(a, b), mul(perp(sub(b, a)), (1 - g * g) / (4 * g))); return { a, b, c, r: dist(a, c), cw: g < 0 }; };
  const piece = (e, s, a, b, g) => {
    const q = { e, t: s.t, a, b, s };
    if (s.t === "arc") {
      q.g = scalar(g, 1e-4);
      q.d = [a, a + 1, b, b + 1, q.g];
      const r0 = s.r * k;
      cons.push({ w: regular(e) || alikeCorners(e) ? FIRM : KEEP, d: q.d, f: (X) => arcOf(q, X).r - r0, tag: "r", q });
    }
    S.push(q);
    return q;
  };
  for (const e of comp) {
    if (e.type === "line") { const a = point(e.p1), b = point(e.p2), q = piece(e, pieces(e)[0], a, b); model.set(e.id, { d: [a, a + 1, b, b + 1], q, make: (X) => ({ ...e, p1: out(at(q.a, X)), p2: out(at(q.b, X)) }) }); }
    else if (e.type === "polyline") {
      const I = e.pts.map((p) => point(p)), Q = polySegs(e).map((s, i) => piece(e, s, I[i], I[(i + 1) % I.length], bulgeOf(s)));
      model.set(e.id, { d: [...I.flatMap((i) => [i, i + 1]), ...Q.filter((q) => q.g != null).map((q) => q.g)], Q, make: (X) => ({ ...e, pts: I.map((i) => out(at(i, X))), ...(e.bulges ? { bulges: e.bulges.map((b, i) => (Q[i]?.g != null ? X[Q[i].g] : b)) } : {}) }) });
    } else if (e.type === "arc") {
      const [p, q0] = arcEnds(e), a = point(p), b = point(q0), q = piece(e, pieces(e)[0], a, b, Math.tan(span(e.a0, e.a1) / 4));
      model.set(e.id, { d: q.d, q, make: (X) => { const r = arcOf(q, X), c = out(r.c); return { ...e, c, r: r.r / k, a0: ang(r.c, r.a), a1: ang(r.c, r.b) }; } });
      q.cen = (X) => arcOf(q, X).c;
    } else if (e.type === "circle") {
      const c = point(e.c), r = scalar(e.r * k, KEEP);
      model.set(e.id, { d: [c, c + 1, r], c, r, make: (X) => ({ ...e, c: out(at(c, X)), r: X[r] / k }) });
    } else if (e.type === "ellipse") {
      const c = point(e.c), a = scalar(e.rx * k, KEEP), b = scalar(e.ry * k, KEEP);
      model.set(e.id, { d: [c, c + 1, a, b], c, make: (X) => ({ ...e, c: out(at(c, X)), rx: X[a] / k, ry: X[b] / k }) });
    } else if (e.type === "spline") {
      const b = bbox(samplePts(e)), o = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], n = N(o), i = scalar(n[0], 1e-3), j = scalar(n[1], 1e-3), u = scalar(1, KEEP), v = scalar(1, KEEP);
      model.set(e.id, { d: [i, j, u, v], make: (X) => { const q = out([X[i], X[j]]); return transform(e, [X[u], 0, 0, X[v], q[0] - o[0] * X[u], q[1] - o[1] * X[v]]); } });
    } else if (e.type === "point") { const p = point(e.p); model.set(e.id, { d: [p, p + 1], make: (X) => ({ ...e, p: out(at(p, X)) }) }); }
  }
  // shapes tied to this one only by a dimension keep their form and just move
  for (const body of bodies) { const i = scalar(0, 1e-3), j = scalar(0, 1e-3); for (const e of body) model.set(e.id, { d: [i, j], make: (X) => (X[i] || X[j] ? transform(e, mTranslate(X[i] / k, X[j] / k)) : e) }); }
  const both = (ix, f, o) => { hard(ix, (X) => f(X)[0], o); hard(ix, (X) => f(X)[1], o); };
  // ready shapes keep their form: every side of a regular polygon is the one before it, turned
  const centre = new Map(), cut = new Set();
  for (const e of comp) {
    const { Q } = model.get(e.id) || {}, R = regular(e), K = !R && alikeCorners(e);
    if (R) {
      const s = Math.sin(R.t), c = Math.cos(R.t), I = Q.map((q) => q.a), ix = [...new Set(I)].flatMap((i) => [i, i + 1]);
      for (let i = 0; i + R.m < I.length - 1; i++) { const j = i + R.m; both([I[i], I[i + 1], I[j], I[j + 1]].flatMap((v) => [v, v + 1]), (X) => { const u = sub(at(I[i + 1], X), at(I[i], X)); return sub(sub(at(I[j + 1], X), at(I[j], X)), [u[0] * c - u[1] * s, u[0] * s + u[1] * c]); }); }
      for (let i = R.m; i < Q.length; i++) if (Q[i].g != null) hard([Q[i].g, Q[i - R.m].g], (X) => X[Q[i].g] - X[Q[i - R.m].g]);
      centre.set(e.id, { d: ix, f: (X) => mul(I.reduce((m, i) => add(m, at(i, X)), [0, 0]), 1 / I.length) });
    } else if (K) for (const i of K.slice(1)) {
      cut.add(Q[0]).add(Q[i]);
      if (i === K[1] && Q[0].g == null) { const [q, o] = Q, w = (X) => cross(norm(sub(at(q.b, X), at(q.a, X))), norm(sub(at(o.b, X), at(o.a, X)))), w0 = w(x); hard([q.a, q.b, o.b].flatMap((v) => [v, v + 1]), (X) => w(X) - w0); } // and its slope
      const q = Q[i], o = Q[K[0]], size = (p, X) => (p.g != null ? arcOf(p, X).r : dist(at(p.a, X), at(p.b, X)));
      if (i === K[1] && o.g == null) { const l = size(o, x); cons.push({ w: FIRM, d: [o.a, o.a + 1, o.b, o.b + 1], f: (X) => size(o, X) - l }); } // a cut keeps its size
      hard([...(q.d || [q.a, q.a + 1, q.b, q.b + 1]), ...(o.d || [o.a, o.a + 1, o.b, o.b + 1])], (X) => size(q, X) - size(o, X));
    }
  }
  const stay = (id) => { const c = centre.get(id), h = c && c.f(x); if (c) both(c.d, (X) => sub(c.f(X), h)); return !!c; };
  // a measured point: a corner of the shape, or any snap point of an object
  const where = (p, ref) => {
    const v = !bodies.some((l) => l.some((e) => e.id === ref?.[0])) && P.find((q) => near(q.p, p));
    if (v) return { d: [v.i, v.i + 1], f: (X) => at(v.i, X) };
    const m = ref && model.get(ref[0]), o = m && ref[1]?.x && model.get(ref[1].x[1]);
    if (ref?.[1]?.x) return o ? { d: [...new Set([...m.d, ...o.d])], f: (X) => { const q = crossing(ref, { get: (id) => model.get(id).make(X) }); return q ? N(q) : [NaN, NaN]; } } : null; // where two sides would meet
    return m ? { d: m.d, f: (X) => N(spot(m.make(X), ref[1])) } : null;
  };
    // ends of curves whose points are not unknowns themselves
  for (const e of comp) if (e.type === "ellipse" || e.type === "spline") {
    const m = model.get(e.id);
    snapPoints(e).forEach((s, i) => {
      const v = s.k === "end" && P.find((q) => near(q.p, s.p));
      if (v) both([...m.d, v.i, v.i + 1], (X) => sub(N(snapPoints(m.make(X))[i].p), at(v.i, X)));
    });
  }
  // circles around the centre of an arc
  S.forEach((q, i) => {
    if (q.t !== "arc") return;
    const v = P.find((u) => near(u.p, q.s.c));
    if (v) both([...q.d, v.i, v.i + 1], (X) => sub(arcOf(q, X).c, at(v.i, X)));
    else { const o = S.slice(0, i).find((u) => u.t === "arc" && near(u.s.c, q.s.c)); if (o) both([...q.d, ...o.d], (X) => sub(arcOf(q, X).c, arcOf(o, X).c)); }
  });
  // a cut corner keeps its size while the sides next to it become longer or shorter
  for (const e of comp) if (e.type === "polyline" && !regular(e) && !alikeCorners(e)) for (const [i, a, b] of chamfersOf(e)) {
    const { Q } = model.get(e.id), v = (q, X) => sub(at(q.b, X), at(q.a, X));
    for (const o of [Q[a], Q[b]]) { const leg = (X) => dot(v(Q[i], X), norm(v(o, X))), l = leg(x); cons.push({ w: FIRM, d: [Q[i], o].flatMap((q) => [q.a, q.a + 1, q.b, q.b + 1]), f: (X) => leg(X) - l }); }
  }
  const lines = S.filter((q) => q.t === "line" && q.a !== q.b), D = (q) => [q.a, q.a + 1, q.b, q.b + 1], vec = (q, X) => sub(at(q.b, X), at(q.a, X));
  const L0 = (q) => dist(q.s.p1, q.s.p2) * k;
  // the legs of an angle and the measured direction are set by the dimension itself
  const free = new Set();
  let target;
  if (d.kind === "angular") {
    const leg = (p) => lines.find((q) => [[q.a, q.b], [q.b, q.a]].some(([u, w]) => near(out(at(u, x)), d.c, 1e-5) && near(out(at(w, x)), p, 1e-5))) || lines.find((q) => Math.abs(cross(norm(sub(q.s.p2, q.s.p1)), norm(sub(p, d.c)))) < 1e-7 && [q.s.p1, q.s.p2].some((u) => near(u, p, 1e-5)));
    let q1 = leg(d.p1), q2 = leg(d.p2);
    if (!q1 || !q2 || q1 === q2) return null;
    if (q2.a === q1.a || q2.a === q1.b || q2.b === q1.a || q2.b === q1.b || true) free.add(q2);
    const sgn = (q, p) => (dot(sub(q.s.p2, q.s.p1), sub(p, d.c)) > 0 ? 1 : -1), s1 = sgn(q1, d.p1), s2 = sgn(q2, d.p2), turn = cross(sub(d.p1, d.c), sub(d.p2, d.c)) > 0 ? 1 : -1;
    // seen from the side of the dimension arc the angle may be the outer one
    const outer = Math.abs(measured(d) - (Math.abs(Math.atan2(cross(sub(d.p1, d.c), sub(d.p2, d.c)), dot(sub(d.p1, d.c), sub(d.p2, d.c)))) * 180) / Math.PI) > 1e-3;
    target = (v) => {
      const a = rad(outer ? 360 - v : v) * turn;
      hard([...D(q1), ...D(q2)], (X) => { const u = norm(mul(vec(q1, X), s1)), w = norm(mul(vec(q2, X), s2)), r = [u[0] * Math.cos(a) - u[1] * Math.sin(a), u[0] * Math.sin(a) + u[1] * Math.cos(a)]; return Math.atan2(cross(r, w), dot(r, w)); }, { goal: true });
    };
    const c = P.find((q) => near(q.p, d.c, 1e-5));
    if (c) { const h = at(c.i, x), w = vec(q1, x); both([c.i, c.i + 1], (X) => sub(at(c.i, X), h)); hard(D(q1), (X) => cross(vec(q1, X), w)); }
    const l2 = L0(q2); cons.push({ w: 0.1, d: D(q2), f: (X) => len(vec(q2, X)) - l2 });
  } else if (d.r != null) {
    const { src, pc } = d.ref, m = model.get(src);
    if (!m) return null;
    const q = pc != null ? m.Q[pc] : m.q, e = comp.find((o) => o.id === src);
    if (m.r != null) { const h = at(m.c, x); both([m.c, m.c + 1], (X) => sub(at(m.c, X), h)); target = (v) => hard([m.r], (X) => X[m.r] - v * k * (d.kind === "diameter" ? 0.5 : 1), { goal: true }); }
    else if (!q) return null;
    else {
      const drop = cons.findIndex((c) => c.tag === "r" && c.q === q); cons.splice(drop, 1);
      const linked = [q.a, q.b].some((i) => S.some((o) => o !== q && (o.a === i || o.b === i)));
      stay(src);
      if (d.kind === "arclen") {
        const h = arcOf(q, x);
        both(q.d, (X) => sub(arcOf(q, X).c, h.c)); hard(q.d, (X) => arcOf(q, X).r - h.r); both([q.a, q.a + 1], (X) => sub(at(q.a, X), h.a));
        target = (v) => hard(q.d, (X) => 4 * Math.atan(Math.abs(X[q.g])) * h.r - v * k, { goal: true });
      } else {
        if (!linked && e.type === "arc") return new Map([[e.id, { ...e, r: d.kind === "diameter" ? value / 2 : value }]]);
        target = (v) => hard(q.d, (X) => arcOf(q, X).r - v * k * (d.kind === "diameter" ? 0.5 : 1), { goal: true });
      }
    }
  } else {
    const A = where(d.p1, d.ref.p1), Z = where(d.p2, d.ref.p2);
    if (!A || !Z) return null;
    const aligned = d.kind === "aligned", dir = aligned ? norm(sub(d.p2, d.p1)) : linearDir(d), s = dot(sub(d.p2, d.p1), dir) < 0 ? -1 : 1, ix = [...A.d, ...Z.d];
    const one = d.ref.p1 && d.ref.p2 && d.ref.p1[0] === d.ref.p2[0] && comp.find((e) => e.id === d.ref.p1[0]);
    const c = one && ["circle", "ellipse"].includes(one.type) && model.get(one.id).c, h = c != null && c !== false ? at(c, x) : A.f(x);
    if (c != null && c !== false) both([c, c + 1], (X) => sub(at(c, X), h)); else if (!one || !stay(one.id)) both(A.d, (X) => sub(A.f(X), h));
    target = (v) => hard(ix, (X) => dot(sub(Z.f(X), A.f(X)), dir) - s * v * k, { goal: true });
    // measured square to a side: that side keeps its direction
    const side = d.ref.n && lines.find((q) => q.e.id === d.ref.n[0] && q === (model.get(q.e.id).Q?.[d.ref.n[1].s] || q));
    if (side) hard(D(side), (X) => dot(dir, vec(side, X)));
    if (aligned) hard(ix, (X) => cross(dir, sub(Z.f(X), A.f(X))), { soft: true });
  }
  // what the shape visibly has
  const rel = [];
  for (const q of lines) {
    if (free.has(q)) continue;
    const u = sub(q.s.p2, q.s.p1), L = len(u);
    if (Math.abs(u[1]) < L * 1e-7) hard([q.a + 1, q.b + 1], (X) => X[q.b + 1] - X[q.a + 1], { rule: 2 });
    else if (Math.abs(u[0]) < L * 1e-7) hard([q.a, q.b], (X) => X[q.b] - X[q.a], { rule: 2 });
    else {
      const o = rel.find((r) => Math.abs(cross(sub(r.s.p2, r.s.p1), u)) < 1e-7 * L * dist(r.s.p1, r.s.p2) || Math.abs(dot(sub(r.s.p2, r.s.p1), u)) < 1e-7 * L * dist(r.s.p1, r.s.p2));
      if (o) { const f = Math.abs(cross(sub(o.s.p2, o.s.p1), u)) < Math.abs(dot(sub(o.s.p2, o.s.p1), u)) ? cross : dot, z = 1 / (L0(o) || 1); hard([...D(o), ...D(q)], (X) => f(vec(o, X), vec(q, X)) * z, { rule: 1 }); }
      else rel.push(q);
    }
  }
  // sides prefer to stay on their own line
  for (const q of lines) if (!free.has(q) && !centre.has(q.e.id) && !cut.has(q)) { const n = perp(norm(vec(q, x))), h = at(q.a, x); for (const i of [q.a, q.b]) cons.push({ w: 0.01, d: [i, i + 1], f: (X) => dot(sub(at(i, X), h), n), side: true }); }
  // ends and corners lying on a side; circles and arcs touching sides
  for (const v of P) for (const q of lines) if (within(v.p, q.s.p1, q.s.p2)) hard([v.i, v.i + 1, ...D(q)], (X) => cross(norm(vec(q, X)), sub(at(v.i, X), at(q.a, X))), { rule: 2 });
  for (const v of P) for (const q of S) if (q.t === "arc" && v.i !== q.a && v.i !== q.b && Math.abs(dist(v.p, q.s.c) - q.s.r) < T && v.p !== q.s.c) hard([v.i, v.i + 1, ...q.d], (X) => { const a = arcOf(q, X); return dist(at(v.i, X), a.c) - a.r; }, { rule: 1 });
  for (const e of comp) if (e.type === "circle") {
    const m = model.get(e.id);
    for (const q of lines) if (tangentTo(e, q.s)) { const g = Math.sign(cross(sub(q.s.p2, q.s.p1), sub(e.c, q.s.p1))); hard([...m.d, ...D(q)], (X) => cross(norm(vec(q, X)), sub(at(m.c, X), at(q.a, X))) * g - X[m.r], { rule: 2 }); }
    for (const v of P) if (v.i !== m.c && Math.abs(dist(v.p, e.c) - e.r) < T) hard([v.i, v.i + 1, ...m.d], (X) => dist(at(v.i, X), at(m.c, X)) - X[m.r], { rule: 2 });
  }
  const tangents = (q, i, X) => { if (q.t === "line") return norm(vec(q, X)); const a = arcOf(q, X), r = sub(at(i, X), a.c); return norm(a.cw ? [r[1], -r[0]] : [-r[1], r[0]]); };
  for (let i = 0; i < S.length; i++) for (let j = 0; j < i; j++) {
    const a = S[i], b = S[j];
    if (a.t === "line" && b.t === "line") continue;
    for (const v of [a.a, a.b]) if ((v === b.a || v === b.b) && Math.abs(cross(tangents(a, v, x), tangents(b, v, x))) < 1e-6) hard([...(a.d || D(a)), ...(b.d || D(b))], (X) => cross(tangents(a, v, X), tangents(b, v, X)), { rule: 2 });
  }
  // the other dimensions hold where they can
  for (const o of others) {
    if (o.r != null || !o.p1 || o.kind === "angular") continue;
    const A = where(o.p1, o.ref?.p1), Z = where(o.p2, o.ref?.p2);
    if (!A || !Z) continue;
    const dir = o.kind === "aligned" ? null : linearDir(o), f = (X) => { const v = sub(Z.f(X), A.f(X)); return dir ? dot(v, dir) : len(v); }, v0 = f(x);
    cons.push({ w: KEEP, d: [...new Set([...A.d, ...Z.d])], f: (X) => f(X) - v0, dim: true });
  }
  const was = measured(d), x0 = [...x], steps = d.kind === "angular" ? 6 : 1 + Math.min(10, Math.ceil(Math.abs(Math.log(value / Math.max(was, 1e-9))) * 4));
  for (const rule of [0, 2, 3]) { // when the shape cannot keep everything, right angles go first, then all rules
    const base = cons.filter((c) => !c.goal && !(c.rule && c.rule < rule) && !(rule === 3 && c.soft)), X = [...x0];
    let ok = true;
    for (let i = 1; ok && i <= steps; i++) {
      cons.length = 0; target(was + ((value - was) * i) / steps);
      const now = [...base, ...cons];
      ok = solve(X, now, x0, weight, 12);
      if (i < steps || !ok) continue;
      // the wishes that nearly came true are met exactly, unless they contradict each other
      const exact = (l) => { const Y = [...X]; if (!solve(Y, l.map((c) => ({ ...c, w: 1 })), null, null, 40) || l.some((c) => Math.abs(c.f(Y)) > 1e-9)) return false; Y.forEach((v, n) => { X[n] = v; }); return true; };
      const firm = now.filter((c) => c.w === 1);
      x0.forEach((v, n) => { if (Math.abs(X[n] - v) < 1e-4) now.push({ w: 0, d: [n], f: (Y) => Y[n] - v, side: true }); });
      const wish = (no) => exact(now.filter((c) => c.w === 1 || (!no.some((t) => c[t]) && Math.abs(c.f(X)) < 0.01)));
      ok = wish([]) || wish(["dim"]) || wish(["side"]) || wish(["dim", "side"]) || exact(firm);
    }
    if (!ok) continue;
    // no side may have turned over, no radius may have vanished
    if (lines.some((q) => !free.has(q) && dot(vec(q, X), vec(q, x0)) <= 0) || S.some((q) => q.g != null && X[q.g] * x0[q.g] <= 0)) continue;
    const res = new Map();
    for (const [id, m] of model) { const e = comp.find((o) => o.id === id) || bodies.flat().find((o) => o.id === id), n = tidy(m.make(X)); if ((n.r != null && !(n.r > 0)) || (n.rx != null && !(n.rx > 0 && n.ry > 0))) return null; if (JSON.stringify(n) !== JSON.stringify(e)) res.set(id, n); }
    return res;
  }
  return null;
}
const round = (v) => { const r = Math.round(v * 1e9) / 1e9, q = Math.round(v * 1e6) / 1e6; return Math.abs(r - q) < 3e-9 ? q : r; };
export const tidy = (e) => { const f = (v) => (typeof v === "number" ? round(v) : Array.isArray(v) ? v.map(f) : v), n = { ...e }; for (const k of ["p1", "p2", "pts", "c", "r", "rx", "ry", "p"]) if (n[k] != null) n[k] = f(n[k]); return n; };

// The objects changed so that dimension d measures `shown`, as { map } from id to the new object, or { error }.
// What is measured from an axis or another guide line moves; the guide line stays, whichever point was picked first.
export function drive(d, shown, ents, locked) {
  const guide = (p) => p && ents.some((e) => (e.layer === "Konstrüksiyon" || e.layer === "Eksen") && e.type === "line" && (near(e.p1, p, 1e-5) || near(e.p2, p, 1e-5) || within(p, e.p1, e.p2, 1e-5)));
  if (d.ch) {
    const got = shown > 0 && !ents.some((e) => e.view && e.id === d.ref?.p1?.[0]) && chamferTo(d, (shown * (d.vs || 1)) / measured(d), ents);
    if (got?.map && [...got.map.keys()].some((id) => ents.find((e) => e.id === id).view)) return { error: "Bu ölçü 3B modeli gösteriyor. Boyutu modelde değiştirin, görünüş kendiliğinden yenilenir" };
    if (got?.map && locked && [...got.map.keys()].some((id) => locked(ents.find((e) => e.id === id)))) return { error: "Şekil kilitli bir katmanda" };
    if (got) return got;
  }
  if (d.kind === "angular" || d.r != null || d.box || !d.p1 || !d.p2 || d.ref?.n || !guide(d.p2) || guide(d.p1)) return driveFrom(d, shown, ents, locked);
  const turn = (q) => ({ ...q, p1: q.p2, p2: q.p1, ...(q.ref ? { ref: { ...q.ref, p1: q.ref.p2, p2: q.ref.p1 } } : {}) }), tidyRef = (q) => (q.ref ? { ...q, ref: Object.fromEntries(Object.entries(q.ref).filter(([, v]) => v)) } : q);
  const r = driveFrom(tidyRef(turn(d)), shown, ents, locked);
  if (r.dim) r.dim = tidyRef(turn(r.dim));
  if (r.map?.has(d.id)) r.map.set(d.id, tidyRef(turn(r.map.get(d.id))));
  return r;
}
function driveFrom(d, shown, ents, locked = () => false) {
  const angular = d.kind === "angular", value = angular ? shown : (shown * (d.vs || 1)) / (d.lfac || 1), was = measured(d);
  if (!(value > 0) || (angular && value >= 360)) return { error: "Ölçü değeri sıfırdan büyük olmalı" };
  if (Math.abs(value - was) < 1e-9) return { map: new Map() };
  if (d.box) { // overall width or height: stretched from the lower left corner
    const e = ents.find((o) => o.id === d.box), k = value / was, w = d.rotated === "h", o = d.p1;
    if (locked(e)) return { error: "Şekil kilitli bir katmanda" };
    // pictures and turned blocks grow evenly
    const turned = e.type === "image" || (e.type !== "spline" && e.type !== "polyline" && e.type !== "ellipse" && Math.abs(Math.sin(2 * (e.rot || 0))) > 1e-9), sx = w || turned || e.type === "ellipse" ? k : 1, sy = !w || turned || e.type === "ellipse" ? k : 1;
    const n = transform(e, [sx, 0, 0, sy, o[0] * (1 - sx), o[1] * (1 - sy)]);
    return { map: new Map([[e.id, n]]), dim: d };
  }
  const by = new Map(ents.map((e) => [e.id, e])), live = d.ref && Object.keys(d.ref).length && [d.ref.src, d.ref.p1?.[0], d.ref.p2?.[0]].every((i) => !i || by.has(i));
  const ref = live ? { ...d.ref } : findRefs(d, ents);
  if ([ref.src, ref.p1?.[0], ref.p2?.[0]].some((i) => by.get(i)?.view)) return { error: "Bu ölçü 3B modeli gösteriyor. Boyutu modelde değiştirin, görünüş kendiliğinden yenilenir" };
  const pool = ents.filter((e) => FEATURES.has(e.type)), D = { ...d, ref };
  // a point that is no snap point of anything may still lie on an object
  const lying = (p) => pool.find((e) => pieces(e).some((s) => onPiece(p, s)) || (e.type === "circle" && Math.abs(dist(p, e.c) - e.r) < T));
  const owner = (r, p) => by.get(r?.[0]) || (p && lying(p));
  let a, b;
  const loose = [];
  if (ref.src) a = b = by.get(ref.src);
  else if (angular) { const leg = (p) => pool.find((e) => straight(e).some((s) => Math.abs(cross(norm(sub(s.p2, s.p1)), norm(sub(p, d.c)))) < 1e-6 && (near(s.p1, p, 1e-5) || near(s.p2, p, 1e-5) || within(p, s.p1, s.p2, 1e-5)))); a = owner(ref.p1) || leg(d.p1); b = owner(ref.p2) || leg(d.p2); }
  else {
    a = owner(ref.p1, d.p1); b = owner(ref.p2, d.p2);
    if (a && !ref.p1) loose.push("p1") && (ref.p1 = [a.id, lie(a, d.p1)]);
    if (b && !ref.p2) loose.push("p2") && (ref.p2 = [b.id, lie(b, d.p2)]);
  }
  if (!a || !b) return { error: "Bu ölçü bir şeklin üzerinde değil, bu yüzden yalnızca yazısı değiştirilebilir" };
  const solid = pool.filter((e) => !locked(e)), others = ents.filter((e) => e.type === "dim" && e.id !== d.id);
  if (locked(a) || locked(b)) return { error: "Şekil kilitli bir katmanda" };
  const done = (map) => {
    const next = [...map.values()].reduce((m, e) => m.set(e.id, e), new Map(by)), n = again(D, next);
    if (!n || Math.abs(measured(n) - value) > 1e-5 * Math.max(1, value)) return { error: "Şekil bozulmadan bu ölçüye getirilemiyor" };
    // hatches that are not tied to their outline follow its corners
    const moved = [];
    for (const [id, e] of map) { const o = by.get(id), A = joints(o), Z = joints(e); if (A.length === Z.length) A.forEach((p, i) => moved.push([p, Z[i]])); }
    for (const h of ents) if (h.type === "hatch" && !h.bnd) { let hit = 0; const loops = h.loops.map((l) => l.map((p) => { const m = moved.find(([q]) => near(p, q, 1e-5)); if (m) hit++; return m ? m[1] : p; })); if (hit > 1) map.set(h.id, { ...h, loops }); }
    // a dimension that is tied to no snap point does not follow by itself
    if (loose.length && by.has(d.id)) map.set(d.id, { ...by.get(d.id), p1: tidy(n).p1, p2: tidy(n).p2, ref: {} });
    return { map, dim: n };
  };
  // a block, picture, text or table measured on itself grows evenly
  if (a === b && !SHAPES.has(a.type)) return done(new Map([[a.id, transform(a, mScale(d.p1, value / was))]]));
  const A = connected([a], solid), poly = a === b && regular(a);
  if (poly && angular && poly.m === 1) return { error: "Düzgün çokgenin açıları değişmez. Ayrı ayrı değiştirmek için çokgeni seçip sağdaki \"Düzgün çokgen\" kısıtını silin" };
  if (poly?.m === 1 && A.length === 1) return done(new Map([[a.id, tidy(transform(a, mScale(poly.c, value / was)))]]));
  const one = A.some((e) => e.id === b.id);
  if (!one && !angular) {
    // two separate shapes: the smaller one moves and takes along what lies inside it
    const Z = connected([b], solid), size = (l) => { const q = bbox(l.flatMap(samplePts)); return (q[2] - q[0]) * (q[3] - q[1]) + (q[2] - q[0]) + (q[3] - q[1]); }, first = size(A) < size(Z) * (1 - 1e-9);
    const dir = d.kind === "aligned" ? norm(sub(d.p2, d.p1)) : linearDir(d), s = (dot(sub(d.p2, d.p1), dir) < 0 ? -1 : 1) * (first ? -1 : 1), v = mul(dir, s * (value - was)), M = first ? A : Z, stay = new Set((first ? Z : A).map((e) => e.id));
    const rings = M.filter(isClosed).map(samplePts), ids = new Set(M.map((e) => e.id)), groups = new Set(M.map((e) => e.group).filter(Boolean));
    for (const e of solid) if (!ids.has(e.id) && !stay.has(e.id) && (groups.has(e.group) || (rings.length && rings.some((r) => samplePts(e).every((p) => isFinite(p[0]) && pointInPoly(p, r)))))) ids.add(e.id);
    return done(new Map([...ids].map((i) => [i, tidy(transform(by.get(i), mTranslate(...v)))])));
  }
  const comp = one ? A : [...new Set([...A, ...connected([b], solid)])];
  if (comp.length >= 400 || comp.reduce((n, e) => n + joints(e).length, 0) > 260) return big(D, value, was, comp, done);
  // shapes that another dimension ties to this one
  const bodies = [], ids = new Set(comp.map((e) => e.id));
  for (let i = 0; i < others.length && bodies.length < 40; i++) {
    const r = others[i].ref || {}, at = [r.p1?.[0], r.p2?.[0]].map((id) => by.get(id));
    if (!at[0] || !at[1] || ids.has(at[0].id) === ids.has(at[1].id)) continue;
    const e = ids.has(at[0].id) ? at[1] : at[0];
    if (locked(e)) continue;
    const l = connected([e], solid);
    bodies.push(l); l.forEach((o) => ids.add(o.id)); i = -1; // it may be tied to further ones
  }
  const map = reshape(comp, D, value, others, bodies);
  return map ? done(map) : { error: `Şekil bozulmadan bu ölçüye getirilemiyor${comp.some(regular) ? ". Düzgün çokgeni serbest bırakmak için seçip sağdaki kısıtını silin" : ""}` };
}
// Very large outlines: everything from the second point onwards moves, as with STRETCH.
function big(d, value, was, comp, done) {
  if (!d.p1 || d.kind === "angular") return { error: "Şekil bu işlem için çok parçalı" };
  const dir = d.kind === "aligned" ? norm(sub(d.p2, d.p1)) : linearDir(d), s = dot(sub(d.p2, d.p1), dir) < 0 ? -1 : 1, v = mul(dir, s * (value - was)), lim = dot(d.p2, dir) * s - T, far = (p) => dot(p, dir) * s >= lim, mv = (p) => (far(p) ? add(p, v) : p);
  const map = new Map();
  for (const e of comp) {
    if (e.type === "line") map.set(e.id, { ...e, p1: mv(e.p1), p2: mv(e.p2) });
    else if (e.type === "polyline") map.set(e.id, { ...e, pts: e.pts.map(mv) });
    else if (joints(e).length && samplePts(e).every(far)) map.set(e.id, transform(e, mTranslate(...v)));
  }
  return done(map);
}
// The dimension measured again on changed objects
export function again(d, next) {
  const n = { ...d };
  if (d.ref.src) { const e = next.get(d.ref.src), s = d.ref.pc == null ? e : polySegs(e)[d.ref.pc]; if (s?.r == null) return null; n.c = s.c; n.r = s.r; if (d.kind === "arclen") { n.a0 = s.a0; n.a1 = s.a1; } n.off = add(s.c, sub(d.off, d.c)); return n; }
  for (const k of ["p1", "p2", ...(d.kind === "angular" ? ["c"] : [])]) { const r = d.ref[k]; if (r) n[k] = r[1]?.x ? crossing(r, next) : spot(next.get(r[0]), r[1]); if (r && !n[k]) return null; }
  if (d.ref.n) { const t = squareTo(next.get(d.ref.n[0]), d.ref.n[1].s); if (t != null) n.rotated = t; }
  if (d.kind === "angular" && !["c", "p1", "p2"].every((k) => d.ref[k])) return null;
  return n;
}

// The sizes a single object offers for editing: { d: dimension-like, set?: (value) → new object }
function overall(e) {
  const pts = e.type === "insert" ? expandInsert(e).flatMap(samplePts) : samplePts(e);
  if (!pts.length || !pts.every((p) => isFinite(p[0]))) return [];
  const [x0, y0, x1, y1] = bbox(pts), o = [x0, y0], s = (p2, off, rotated) => ({ type: "dim", kind: "linear", rotated, p1: o, p2, off, box: e.id });
  return [x1 - x0 > T && s([x1, y0], [(x0 + x1) / 2, y0], "h"), y1 - y0 > T && s([x0, y1], [x0, (y0 + y1) / 2], "v")].filter(Boolean);
}
export function sizesOf(e) {
  const al = (p1, p2, i, j) => ({ type: "dim", kind: "aligned", p1, p2, off: mid(p1, p2), ref: { p1: [e.id, i], p2: [e.id, j] } });
  switch (e.type) {
    case "line": return [al(e.p1, e.p2, 0, 1)];
    case "circle": return [{ type: "dim", kind: "diameter", c: e.c, r: e.r, off: polar(e.c, e.r * 0.5, Math.PI / 4), ref: { src: e.id } }];
    case "arc": return [{ type: "dim", kind: "radius", c: e.c, r: e.r, off: polar(e.c, e.r * 0.6, e.a0 + span(e.a0, e.a1) / 2), ref: { src: e.id } }];
    case "ellipse": { if (e.t0 != null) return overall(e); const q = [0, 1, 2, 3].map((i) => polar([0, 0], 1, (i * TAU) / 4)).map((v) => { const c = Math.cos(e.rot || 0), s = Math.sin(e.rot || 0), x = v[0] * e.rx, y = v[1] * e.ry; return add(e.c, [x * c - y * s, x * s + y * c]); }); return [al(q[2], q[0], 3, 1), al(q[3], q[1], 4, 2)]; }
    case "polyline": {
      const R = regular(e), S = R ? polySegs(e).slice(0, R.m) : polySegs(e); // one side stands for all of a regular polygon
      if (S.length > 24) return overall(e);
      const n = e.pts.length;
      return S.flatMap((s, i) => (s.t === "line" ? (dist(s.p1, s.p2) > T ? [al(s.p1, s.p2, i, (i + 1) % n)] : []) : [{ type: "dim", kind: "radius", c: s.c, r: s.r, off: polar(s.c, s.r * 0.6, s.a0 + span(s.a0, s.a1) / 2), ref: { src: e.id, pc: i } }]));
    }
    case "spline": case "insert": case "image": return overall(e);
    default: return [];
  }
}
