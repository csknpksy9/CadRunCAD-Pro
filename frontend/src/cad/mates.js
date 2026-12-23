// Puts the components of an assembly where their mates want them. Pure functions on the feature list.
// A component keeps its place as a row-major 3x4 matrix m. The server gives what each mate holds on to in the space of the
// component it belongs to: { c, t: "plane" | "axis" | "point", p, n or d, r }; c is null for what does not move.
import { evalFormula, namesOf } from "./solid";

export const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const dot3 = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross3 = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const minus = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], plus = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], size = (a) => Math.hypot(...a);
export const unit3 = (a) => { const l = size(a) || 1; return a.map((v) => v / l); };
export const turnBy = (m, v) => [0, 4, 8].map((i) => m[i] * v[0] + m[i + 1] * v[1] + m[i + 2] * v[2]);
export const moveBy = (m, p) => plus(turnBy(m, p), [m[3], m[7], m[11]]);
export const mul = (a, b) => [0, 4, 8].flatMap((i) => [0, 1, 2, 3].map((j) => a[i] * b[j] + a[i + 1] * b[j + 4] + a[i + 2] * b[j + 8] + (j === 3 ? a[i + 3] : 0)));
export const mirrored = (m) => dot3(cross3([m[0], m[4], m[8]], [m[1], m[5], m[9]]), [m[2], m[6], m[10]]) < 0;
// What mirrors in the plane through o with the normal n
export const reflection = (o, n) => { const u = unit3(n), k = 2 * dot3(u, o); return [0, 1, 2].flatMap((i) => [...[0, 1, 2].map((j) => (i === j ? 1 : 0) - 2 * u[i] * u[j]), k * u[i]]); };
export const inverse = (m) => { const t = [m[0], m[4], m[8], 0, m[1], m[5], m[9], 0, m[2], m[6], m[10], 0], o = turnBy(t, [m[3], m[7], m[11]]); [3, 7, 11].forEach((k, i) => { t[k] = -o[i]; }); return t; };
// A turn of the length of w (radians) about w through c, then a shift by d
export function motion(w, c = [0, 0, 0], d = [0, 0, 0]) {
  const a = size(w), [x, y, z] = a ? w.map((v) => v / a) : [0, 0, 1], s = Math.sin(a), k = 1 - Math.cos(a), q = 1 - k;
  const R = [q + x * x * k, x * y * k - z * s, x * z * k + y * s, 0, y * x * k + z * s, q + y * y * k, y * z * k - x * s, 0, z * x * k - y * s, z * y * k + x * s, q + z * z * k, 0];
  const t = plus(minus(c, turnBy(R, c)), d);
  [3, 7, 11].forEach((i, j) => { R[i] = t[j]; });
  return R;
}
// Rounding must not make a turned part grow or lean over the years
function straight(m) {
  const x = unit3([m[0], m[4], m[8]]), y0 = [m[1], m[5], m[9]], y = unit3(minus(y0, x.map((v) => v * dot3(x, y0)))), z0 = cross3(x, y), z = dot3(z0, [m[2], m[6], m[10]]) < 0 ? z0.map((v) => -v) : z0; // a mirrored part stays mirrored
  return [x[0], y[0], z[0], m[3], x[1], y[1], z[1], m[7], x[2], y[2], z[2], m[11]].map((v, i) => +v.toFixed(i % 4 === 3 ? 9 : 12) + 0);
}

// ---------- kinds ----------
export const MATES = {
  coincident: "Çakışık", concentric: "Eş merkezli", distance: "Mesafe", angle: "Açı", parallel: "Paralel", perpendicular: "Dik", tangent: "Teğet", lock: "Kilitle",
};
const dirOf = (g) => g.n || g.d;
// Kinds that make sense between two things, the likeliest first
export function kindsFor(a, b) {
  const T = [a.t, b.t].sort().join("-"), round = a.r > 0 || b.r > 0;
  const L = { "plane-plane": ["coincident", "distance", "parallel", "perpendicular", "angle"], "axis-axis": ["concentric", "distance", "parallel", "perpendicular", "angle"], "axis-plane": round ? ["tangent", "coincident", "distance", "parallel", "perpendicular", "angle"] : ["coincident", "distance", "parallel", "perpendicular", "angle"],
    "axis-point": ["coincident", "distance"], "plane-point": [...(round ? ["tangent"] : []), "coincident", "distance"], "point-point": ["coincident", "distance"] }[T] || [];
  return [...L, ...(T === "axis-axis" && a.r > 0 && b.r > 0 ? ["tangent"] : []), ...(a.c && b.c ? ["lock"] : [])];
}
const seen = (g, m) => ({ ...g, p: moveBy(m, g.p), ...(g.n ? { n: turnBy(m, g.n) } : {}), ...(g.d ? { d: turnBy(m, g.d) } : {}) });

// What is still wrong with a mate, as numbers that become zero; directions count as much as a length of L
function gaps(q, A, B, L) {
  const { k, v } = q, s = q.flip ? -1 : 1, T = `${A.t}-${B.t}`;
  if (k === "lock" && !q.rel) return [];
  if (k === "lock") return [[0, 0, 0], [L, 0, 0], [0, L, 0]].flatMap((p) => minus(moveBy(B.m, p), moveBy(A.m, moveBy(q.rel, p))));
  if (["axis-plane", "point-plane", "point-axis"].includes(T)) return gaps(q, B, A, L);
  const same = () => minus(dirOf(A), dirOf(B).map((x) => x * s)).map((x) => x * L), across = () => [dot3(dirOf(A), dirOf(B)) * L], off = minus(B.p, A.p);
  const beside = (d) => { const h = dot3(off, d); return plus(off, d, -h); };
  if (k === "angle") return [(dot3(dirOf(A), dirOf(B)) - Math.cos((v * Math.PI) / 180)) * L];
  if (k === "parallel") return T === "plane-axis" ? across() : same();
  if (k === "perpendicular") return T === "plane-axis" ? same() : across();
  const d = k === "distance" ? v : 0;
  if (T === "plane-plane") return [...same(), dot3(off, A.n) - d];
  if (T === "plane-axis") return [...across(), dot3(off, A.n) - (k === "tangent" ? B.r * s : d)];
  if (T === "plane-point") return [dot3(off, A.n) - (k === "tangent" ? B.r * s : d)];
  if (T === "axis-axis") return k === "tangent" ? [...cross3(A.d, B.d).map((x) => x * L), size(beside(A.d)) - (q.flip ? Math.abs(A.r - B.r) : A.r + B.r)] : [...same(), ...(d ? [size(beside(A.d)) - Math.abs(d)] : beside(A.d))];
  if (T === "axis-point") return d ? [size(beside(A.d)) - Math.abs(d)] : beside(A.d);
  return d ? [size(off) - Math.abs(d)] : off; // point-point
}

// ---------- the system ----------
// The mates that count, with their sizes worked out: { id, k, flip, v, rel, g: [side a, side b] }
export function matesOf(doc, geo) {
  const names = namesOf(doc), at = new Set(doc.features.filter((f) => f.type === "component" && !f.suppressed).map((f) => f.id));
  return doc.features.filter((f) => f.type === "mate" && !f.suppressed && geo[f.id] && geo[f.id].every((g) => !g.c || at.has(g.c)))
    .map((f) => ({ id: f.id, k: f.params.k, flip: !!f.params.flip, v: +evalFormula(f.params.k === "angle" ? f.params.angle : f.params.d, names) || 0, rel: f.params.rel, g: geo[f.id] }));
}
export const placesOf = (doc) => new Map(doc.features.filter((f) => f.type === "component").map((f) => [f.id, { m: f.params.m || ONE, fixed: !!f.params.fixed }]));
export const errorOf = (q, P, L = 100) => Math.max(0, ...sides(q, P).reduce((A, B) => gaps(q, A, B, L)).map(Math.abs));
const sides = (q, P) => q.g.map((g) => { const m = g.c ? P.get(g.c).m : ONE; return { ...seen(g, m), m }; });

// Components that hang together through mates; what is fixed does not pass anything on
export function groupsOf(mates, P) {
  const up = new Map(), top = (x) => { while (up.get(x) !== x) x = up.get(x); return x; }, free = (q) => q.g.map((g) => g.c).filter((c) => c && !P.get(c).fixed);
  for (const q of mates) { const F = free(q); F.forEach((c) => up.has(c) || up.set(c, c)); if (F.length > 1) up.set(top(F[0]), top(F[1])); }
  const G = new Map();
  for (const c of up.keys()) { const r = top(c); if (!G.has(r)) G.set(r, { comps: [], mates: [] }); G.get(r).comps.push(c); }
  for (const q of mates) { const F = free(q); if (F.length) G.get(top(F[0])).mates.push(q); }
  return [...G.values()];
}

// Rows of the derivative by central differences; every mate only looks at its own two components
function rows(group, P, C, L) {
  const at = new Map(group.comps.map((c, i) => [c, i])), out = [];
  const H = 1e-5;
  for (const q of group.mates) {
    const r0 = sides(q, P).reduce((A, B) => gaps(q, A, B, L)), R = r0.map((r) => ({ r, j: [] }));
    for (const c of new Set(q.g.map((g) => g.c))) {
      if (!at.has(c)) continue;
      const own = P.get(c);
      for (let v = 0; v < 6; v++) {
        const probe = (h) => { const e = [0, 0, 0]; e[v % 3] = h; const Q = new Map(P); Q.set(c, { ...own, m: mul(v < 3 ? motion([0, 0, 0], C.get(c), e) : motion(e.map((x) => x / L), C.get(c)), own.m) }); return sides(q, Q).reduce((A, B) => gaps(q, A, B, L)); };
        const a = probe(H), b = probe(-H);
        r0.forEach((_, i) => { const d = (a[i] - b[i]) / (2 * H); if (Math.abs(d) > 1e-12) R[i].j.push([at.get(c) * 6 + v, d]); });
      }
    }
    out.push(...R);
  }
  return out;
}
// Solves A x = b for a symmetric positive matrix kept as rows
function cholesky(A, b) {
  const n = b.length;
  for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) {
    let s = A[i][j];
    for (let k = 0; k < j; k++) s -= A[i][k] * A[j][k];
    if (i === j) { if (s <= 0) return null; A[i][i] = Math.sqrt(s); } else A[i][j] = s / A[j][j];
  }
  const x = b.slice();
  for (let i = 0; i < n; i++) { for (let k = 0; k < i; k++) x[i] -= A[i][k] * x[k]; x[i] /= A[i][i]; }
  for (let i = n - 1; i >= 0; i--) { for (let k = i + 1; k < n; k++) x[i] -= A[k][i] * x[k]; x[i] /= A[i][i]; }
  return x;
}
const TOL = 1e-7;

// pull: { c, p (in the space of c), to, w }: a point that wants to be somewhere; easy: components that should rather move
function solveGroup(group, P0, L, { pull, easy, tries = 5, steps = 60, tol = TOL } = {}) {
  let best = null;
  const lazy = (c) => (easy && !easy.has(c) ? 0.03 : 1);
  for (let t = 0; t < tries; t++) {
    let P = new Map(P0);
    if (t) for (const [i, c] of group.comps.entries()) if (!easy || easy.has(c) || t > 2) { // start again from a slightly turned place: opposite directions give no hint which way to turn
      const o = P.get(c), g = group.mates.flatMap((q) => q.g).find((x) => x.c === c), w = [Math.sin(t * 7 + i), Math.cos(t * 5 + i * 3), Math.sin(t * 3 + i * 5 + 1)].map((x) => x * 0.35 * t);
      P.set(c, { ...o, m: mul(motion(w, moveBy(o.m, g.p)), o.m) });
    }
    const C = new Map(group.comps.map((c) => { const G = group.mates.flatMap((q) => q.g).filter((g) => g.c === c).map((g) => moveBy(P.get(c).m, g.p)); return [c, G.reduce((a, b) => plus(a, b), [0, 0, 0]).map((v) => v / G.length)]; }));
    const n = group.comps.length * 6, at = new Map(group.comps.map((c, i) => [c, i]));
    const system = (Q) => {
      const R = rows(group, Q, C, L);
      if (pull && at.has(pull.c)) {
        const p = moveBy(Q.get(pull.c).m, pull.p), o = minus(p, C.get(pull.c)), i = at.get(pull.c) * 6;
        minus(p, pull.to).forEach((r, k) => { const j = [[i + k, pull.w]]; for (let v = 0; v < 3; v++) { const e = [0, 0, 0]; e[v] = 1 / L; const d = cross3(e, o)[k]; if (d) j.push([i + 3 + v, d * pull.w]); } R.push({ r: r * pull.w, j }); });
      }
      return R;
    };
    let R = system(P), cost = R.reduce((s, q) => s + q.r * q.r, 0), lam = 1e-6;
    for (let step = 0; step < steps && (pull || Math.max(0, ...R.map((q) => Math.abs(q.r))) > tol); step++) {
      const A = Array.from({ length: n }, () => new Float64Array(n)), b = new Array(n).fill(0);
      for (const { r, j } of R) for (const [i, x] of j) { const wi = lazy(group.comps[(i / 6) | 0]); b[i] -= x * r * wi; for (const [k, y] of j) A[i][k] += x * y * wi * lazy(group.comps[(k / 6) | 0]); }
      let done = false;
      for (let k = 0; k < 12; k++) {
        const M = A.map((row, i) => { const c = row.slice(); c[i] += lam * (1 + row[i]); return c; }), x = cholesky(M, b);
        if (x) {
          const Q = new Map(P);
          let far = 0;
          group.comps.forEach((c, i) => { const y = x.slice(i * 6, i * 6 + 6).map((v) => v * lazy(c)), w = y.slice(3).map((v) => v / L), turn = size(w), cap = turn > 0.6 ? 0.6 / turn : 1; far = Math.max(far, size(y.slice(0, 3)), size(y.slice(3))); Q.set(c, { ...P.get(c), m: straight(mul(motion(w.map((v) => v * cap), C.get(c), y.slice(0, 3)), P.get(c).m)) }); });
          const S = system(Q), next = S.reduce((s, q) => s + q.r * q.r, 0);
          if (next < cost || next < tol * tol) { done = cost - next < 1e-15 * cost || far < 1e-10; P = Q; R = S; cost = next; lam = Math.max(1e-12, lam / 10); group.comps.forEach((c) => { const G = group.mates.flatMap((q) => q.g).filter((g) => g.c === c).map((g) => moveBy(P.get(c).m, g.p)); C.set(c, G.reduce((a, q) => plus(a, q), [0, 0, 0]).map((v) => v / G.length)); }); R = system(P); break; }
        }
        lam = Math.max(lam * 10, 1e-10);
        if (k === 11) done = true;
      }
      if (done) break;
    }
    const err = Math.max(0, ...group.mates.map((q) => errorOf(q, P, L)));
    if (!best || err < best.err) best = { P, err };
    if (err <= 1e-5 || pull) break;
  }
  return best;
}
const reach = (mates, P) => { const V = mates.flatMap((q) => q.g.map((g) => moveBy(g.c ? P.get(g.c).m : ONE, g.p))); return Math.max(20, ...[0, 1, 2].map((i) => { const X = V.map((p) => p[i]); return X.length ? Math.max(...X) - Math.min(...X) : 0; })); };

// → { moved: Map(component → m), bad: [mate ids that can not be met together] }
export function solveMates(doc, geo) {
  const P = placesOf(doc), mates = matesOf(doc, geo), moved = new Map(), bad = [];
  for (const q of mates) if (q.g.every((g) => !g.c || P.get(g.c).fixed) && errorOf(q, P) > 1e-4) bad.push(q.id);
  for (const G of groupsOf(mates, P)) {
    const L = reach(G.mates, P), off = G.mates.filter((q) => errorOf(q, P, L) > 1e-6);
    if (!off.length) continue;
    // the newest mate brings its first side to the second; the rest stays as it is where that is possible
    const last = off[off.length - 1], easy = new Set([last.g.map((g) => g.c).find((c) => c && !P.get(c).fixed)]);
    let r = solveGroup(G, P, L, { easy });
    if (r.err > 1e-4) r = solveGroup(G, P, L);
    if (r.err > 1e-4) { // which one does not fit: the newest whose absence makes the rest work
      const at = [...G.mates].reverse().find((q) => { const rest = { ...G, mates: G.mates.filter((x) => x !== q) }, still = new Set(rest.mates.flatMap((x) => x.g.map((g) => g.c))); rest.comps = G.comps.filter((c) => still.has(c)); return solveGroup(rest, P, L, { tries: 2 }).err <= 1e-4; });
      bad.push((at || last).id);
      continue;
    }
    for (const c of G.comps) { const a = P.get(c).m, b = r.P.get(c).m; if (a.some((v, i) => Math.abs(v - b[i]) > 1e-9)) moved.set(c, b); }
  }
  return { moved, bad };
}
export const withPlaces = (doc, moved) => (moved.size ? { ...doc, features: doc.features.map((f) => (moved.has(f.id) ? { ...f, params: { ...f.params, m: moved.get(f.id) } } : f)) } : doc);

// Pulls a point of a component towards a place, as far as the mates let it. → Map(component → m)
export function pullTo(doc, geo, { c, p, to, turn }) {
  const P = placesOf(doc), out = new Map();
  if (!P.has(c) || P.get(c).fixed) return out;
  const G = groupsOf(matesOf(doc, geo), P).find((g) => g.comps.includes(c)), own = P.get(c);
  if (!G) { out.set(c, mul(turn ? motion(turn, moveBy(own.m, p)) : motion([0, 0, 0], [0, 0, 0], minus(to, moveBy(own.m, p))), own.m)); return out; }
  const L = reach(G.mates, P), Q = new Map(P);
  if (turn) Q.set(c, { ...own, m: mul(motion(turn, moveBy(own.m, p)), own.m) });
  const soft = turn ? { P: Q } : solveGroup(G, P, L, { pull: { c, p, to, w: 0.02 }, steps: 25 }), hard = solveGroup(G, soft.P, L, { tries: 1 });
  if (hard.err > 1e-4) return out;
  for (const k of G.comps) out.set(k, hard.P.get(k).m);
  return out;
}

// How each component can still move: Map(component → degrees of freedom of its own, 0 when it is held)
export function freedoms(doc, geo) {
  const P = placesOf(doc), mates = matesOf(doc, geo), out = new Map([...P].map(([c, q]) => [c, q.fixed ? 0 : 6]));
  for (const G of groupsOf(mates, P)) {
    const L = reach(G.mates, P), C = new Map(G.comps.map((c) => [c, moveBy(P.get(c).m, G.mates.flatMap((q) => q.g).find((g) => g.c === c).p)])), n = G.comps.length * 6;
    const M = rows(G, P, C, L).map(({ j }) => { const r = new Float64Array(n); j.forEach(([i, x]) => { r[i] = x; }); return r; }), lead = [];
    let k = 0;
    for (let col = 0; col < n && k < M.length; col++) {
      let b = k; for (let i = k; i < M.length; i++) if (Math.abs(M[i][col]) > Math.abs(M[b][col])) b = i;
      if (Math.abs(M[b][col]) < 1e-5) continue;
      [M[k], M[b]] = [M[b], M[k]];
      const d = M[k][col]; for (let j = col; j < n; j++) M[k][j] /= d;
      for (let i = 0; i < M.length; i++) if (i !== k && M[i][col]) { const f = M[i][col]; for (let j = col; j < n; j++) M[i][j] -= f * M[k][j]; }
      lead.push(col); k++;
    }
    const loose = [...Array(n).keys()].filter((c) => !lead.includes(c)), null_ = loose.map((c) => { const v = new Float64Array(n); v[c] = 1; lead.forEach((l, i) => { v[l] = -M[i][c]; }); return v; });
    G.comps.forEach((c, i) => { // the rank of what the free movements do to this component
      const V = null_.map((v) => [...v.slice(i * 6, i * 6 + 6)]); let rank = 0;
      for (let col = 0; col < 6 && rank < V.length; col++) { let b = rank; for (let r = rank; r < V.length; r++) if (Math.abs(V[r][col]) > Math.abs(V[b][col])) b = r; if (Math.abs(V[b][col]) < 1e-5) continue; [V[rank], V[b]] = [V[b], V[rank]]; for (let r = rank + 1; r < V.length; r++) { const f = V[r][col] / V[rank][col]; for (let j = col; j < 6; j++) V[r][j] -= f * V[rank][j]; } rank++; }
      out.set(c, rank);
    });
  }
  return out;
}

// The way round and the size a new mate starts with: the nearest to how things are now
export function proposal(k, g, P) {
  const [A, B] = g.map((x) => seen(x, x.c ? P.get(x.c).m : ONE)), a = dirOf(A), b = dirOf(B), c = a && b ? dot3(a, b) : 1, facing = A.t === "plane" && B.t === "plane";
  if (k === "lock") return { rel: mul(inverse(P.get(g[0].c)?.m || ONE), P.get(g[1].c)?.m || ONE) };
  if (k === "angle") return { angle: +((Math.acos(Math.max(-1, Math.min(1, c))) * 180) / Math.PI).toFixed(2) };
  const flip = k === "tangent" ? 0 : (facing ? c < 0.2 : c < 0) ? 1 : 0;
  if (k !== "distance") return { flip };
  const plane = A.t === "plane" ? [A, B] : B.t === "plane" ? [B, A] : null, off = minus(B.p, A.p);
  const d = plane ? dot3(minus(plane[1].p, plane[0].p), plane[0].n) : A.d || B.d ? size(plus(off, A.d || B.d, -dot3(off, A.d || B.d))) : size(off);
  return { flip, d: +d.toFixed(2) || 10 };
}
