// Work along lines, arcs, polylines and curves by position: cutting, extending, measuring, and finding the area around a point.
import { add, sub, mul, dot, dist, norm, ang, polar, normA, span, uid, TAU, polySegs, bulgeOf, segs, segInter, samplePts, isClosed, distToSeg, distToArc, polyArea, pointInPoly, bbox } from "./geom";
import { curveOf, curveParam, curveCrossings, curveLength } from "./nurbs";

const lerp = (a, b, t) => add(a, mul(sub(b, a), t));
export const segDist = (p, s) => (s.t === "line" ? distToSeg(p, s.a, s.b) : distToArc(p, s));
export const segLen = (s) => (s.t === "line" ? dist(s.a, s.b) : s.r * (s.full ? TAU : span(s.a0, s.a1)));

const onSeg = (s, p) => segDist(p, s) < 1e-6 * (1 + Math.abs(p[0]) + Math.abs(p[1]));
// Pieces of an ellipse or spline between two parameters, exact and of the same kind; bits of no length are left out.
const piece = (C, u0, u1) => (u1 - u0 > (C.b - C.a) * 1e-9 ? [{ ...C.sub(u0, u1), id: uid() }] : []);
function trimCurve(e, pick, others) {
  const C = curveOf(e), T = curveCrossings(C, others.flatMap(segs), onSeg), u = curveParam(C, pick), L = C.b - C.a;
  if (!T.length) return [];
  if (C.closed) {
    if (T.length < 2) return null;
    const lo = Math.max(...T.filter((t) => t <= u), -Infinity), hi = Math.min(...T.filter((t) => t > u), Infinity), from = hi === Infinity ? T[0] : hi, to = lo === -Infinity ? T[T.length - 1] : lo;
    return piece(C, from, to > from ? to : to + L);
  }
  return [...piece(C, C.a, Math.max(C.a, ...T.filter((t) => t <= u))), ...piece(C, Math.min(C.b, ...T.filter((t) => t > u)), C.b)];
}
function breakCurve(e, p1, p2) {
  const C = curveOf(e), a = curveParam(C, p1), b = curveParam(C, p2);
  if (C.closed) return piece(C, b, a > b + 1e-9 ? a : a + C.b - C.a);
  return [...piece(C, C.a, Math.min(a, b)), ...piece(C, Math.max(a, b), C.b)];
}
// Open ellipse or spline cut (or, for an ellipse, grown) at one end to a new length
export function setCurveLength(e, atEnd, L) {
  const C = curveOf(e), room = e.type === "ellipse" ? TAU - 1e-6 : C.b - C.a;
  const len = (d) => (atEnd ? curveLength(C, C.a, C.a + d) : curveLength(C, C.b - d, C.b));
  let lo = 0, hi = room;
  if (len(room) < L) return null;
  for (let i = 0; i < 50; i++) { const m = (lo + hi) / 2; if (len(m) < L) lo = m; else hi = m; }
  return { ...(atEnd ? C.sub(C.a, C.a + lo) : C.sub(C.b - lo, C.b)), id: e.id };
}
// Ellipse arc grown to the next crossing with the others
export function extendEllipse(e, atEnd, others) {
  const C = curveOf(e), full = curveOf({ ...e, t0: undefined, t1: undefined }), T = curveCrossings(full, others.flatMap(segs), onSeg);
  const d = T.map((t) => (atEnd ? normA(t - C.b) : normA(C.a - t))).filter((x) => x > 1e-7 && x < TAU - (C.b - C.a) - 1e-7);
  if (!d.length) return null;
  return atEnd ? { ...e, t0: C.a, t1: C.b + Math.min(...d) } : { ...e, t0: C.a - Math.min(...d), t1: C.b };
}

// Ellipses and splines as fine polylines, for work that needs straight pieces; polylines pass through unchanged.
export function curveAsPoly(e) {
  if (e.type === "polyline") return e;
  const { c, rx, ry, rot, t0, t1, cv, kn, deg, w, ...rest } = e, closed = isClosed(e), pts = samplePts(e);
  return { ...rest, type: "polyline", closed, pts: closed ? pts.slice(0, -1) : pts };
}

const segT = (s, p) => {
  if (s.t === "line") { const d = sub(s.b, s.a); return Math.max(0, Math.min(1, dot(sub(p, s.a), d) / (dot(d, d) || 1))); }
  const S = s.full ? TAU : span(s.a0, s.a1), a = normA(ang(s.c, p) - s.a0), t = a > S ? (a - S < TAU - a ? 1 : 0) : a / S;
  return s.cw ? 1 - t : t;
};
const pointAt = (s, t) => (s.t === "line" ? lerp(s.a, s.b, t) : polar(s.c, s.r, s.cw ? s.a1 - t * span(s.a0, s.a1) : s.a0 + t * (s.full ? TAU : span(s.a0, s.a1))));
const clip = (s, t0, t1) => {
  if (s.t === "line") return { ...s, p1: pointAt(s, t0), p2: pointAt(s, t1) };
  const S = span(s.a0, s.a1);
  return { ...s, p1: pointAt(s, t0), p2: pointAt(s, t1), ...(s.cw ? { a0: s.a1 - t1 * S, a1: s.a1 - t0 * S } : { a0: s.a0 + t0 * S, a1: s.a0 + t1 * S }) };
};
const nearest = (S, p) => S.reduce((b, s, i) => (segDist(p, s) < segDist(p, S[b]) ? i : b), 0);
// Start and end width of a polyline piece
export const widthsOf = (e, i) => e.wd?.[i] || e.wd?.[e.wd.length - 1] || [0, 0];
// Position on a polyline: piece number plus the fraction of that piece.
export const paramOf = (e, p) => { const S = polySegs(e), i = nearest(S, p); return i + segT(S[i], p); };

// Open polyline between two positions; on a closed one u1 may run past the start (u1 up to 2n).
export function subPath(e, u0, u1) {
  const S = polySegs(e), n = S.length, out = [], wd = [];
  for (let i = Math.floor(u0 + 1e-9); i < u1 - 1e-9; i++) {
    if (e.wd) { const [a, b] = widthsOf(e, i % n), at = (t) => a + (b - a) * t; wd.push([at(Math.max(0, u0 - i)), at(Math.min(1, u1 - i))]); }
    out.push(clip(S[i % n], Math.max(0, u0 - i), Math.min(1, u1 - i)));
  }
  if (!out.length) return null;
  const bulges = out.map(bulgeOf);
  return { ...e, id: uid(), closed: false, pts: [out[0].p1, ...out.map((s) => s.p2)], bulges: bulges.some((b) => b) ? bulges : undefined, ...(e.wd ? { wd } : {}) };
}

// Removes the piece of a polyline or curve around the picked point, up to the nearest crossings.
export function trimPath(ent, pick, others) {
  if (ent.type !== "polyline") return trimCurve(ent, pick, others);
  const e = curveAsPoly(ent), S = polySegs(e), n = S.length, u = paramOf(e, pick), cuts = [];
  S.forEach((s, i) => {
    for (const o of others) for (const q of segs(o)) for (const p of segInter(s, q)) cuts.push(i + segT(s, p));
    for (let j = i + 2; j < n; j++) if (!(e.closed && i === 0 && j === n - 1)) for (const p of segInter(s, S[j])) cuts.push(i + segT(s, p), j + segT(S[j], p));
  });
  const T = [...new Set(cuts.map((c) => +(c % (e.closed ? n : Infinity)).toFixed(9)))].sort((a, b) => a - b);
  // nothing crosses it: only the picked straight or arc piece goes
  if (!T.length) { T.push(Math.min(Math.floor(u), n - 1), (Math.min(Math.floor(u), n - 1) + 1) % (e.closed ? n : Infinity)); T.sort((a, b) => a - b); }
  if (e.closed) {
    if (T.length < 2) return null;
    const lo = Math.max(...T.filter((t) => t <= u), -Infinity), hi = Math.min(...T.filter((t) => t > u), Infinity);
    const from = hi === Infinity ? T[0] : hi, to = lo === -Infinity ? T[T.length - 1] : lo;
    return [subPath(e, from, to > from ? to : to + n)].filter(Boolean);
  }
  const lo = Math.max(0, ...T.filter((t) => t <= u)), hi = Math.min(n, ...T.filter((t) => t > u));
  return [subPath(e, 0, lo), subPath(e, hi, n)].filter(Boolean);
}

export function breakPath(ent, p1, p2) {
  if (ent.type !== "polyline") return breakCurve(ent, p1, p2);
  const e = curveAsPoly(ent), n = polySegs(e).length, a = paramOf(e, p1), b = paramOf(e, p2);
  if (e.closed) return [subPath(e, b, a > b + 1e-9 ? a : a + n)].filter(Boolean);
  return [subPath(e, 0, Math.min(a, b)), subPath(e, Math.max(a, b), n)].filter(Boolean);
}

// Lines without an end (construction lines, rays): cut at the crossings around the pick, or at two given points.
export function cutInfinite(e, ts, tp) {
  const at = (t) => add(e.p, mul(e.dir, t)), base = { layer: e.layer, color: e.color, ...(e.lw ? { lw: e.lw } : {}), ...(e.ltype ? { ltype: e.ltype } : {}) };
  const ok = e.type === "ray" ? ts.filter((t) => t > 1e-9) : ts, lo = Math.max(...ok.filter((t) => t <= tp), -Infinity), hi = Math.min(...ok.filter((t) => t >= tp), Infinity), out = [];
  if (lo > -Infinity) out.push(e.type === "ray" ? { ...base, id: uid(), type: "line", p1: e.p, p2: at(lo) } : { ...base, id: uid(), type: "ray", p: at(lo), dir: mul(e.dir, -1) });
  if (hi < Infinity) out.push({ ...base, id: uid(), type: "ray", p: at(hi), dir: e.dir });
  return out;
}

// The end piece of an open polyline as a line or arc of its own, and the polyline with that piece replaced.
export function endPiece(e, atEnd) {
  const S = polySegs(e), s = S[atEnd ? S.length - 1 : 0];
  return s.t === "line" ? { id: e.id, type: "line", p1: s.p1, p2: s.p2 } : { id: e.id, type: "arc", c: s.c, r: s.r, a0: s.a0, a1: s.a1, cw: s.cw };
}
export function withEndPiece(e, atEnd, x) {
  const pts = [...e.pts], bulges = e.pts.map((_, i) => e.bulges?.[i] || 0), i = atEnd ? pts.length - 2 : 0;
  const [p1, p2] = x.type === "line" ? [x.p1, x.p2] : x.cw ? [polar(x.c, x.r, x.a1), polar(x.c, x.r, x.a0)] : [polar(x.c, x.r, x.a0), polar(x.c, x.r, x.a1)];
  if (atEnd) pts[pts.length - 1] = p2; else pts[0] = p1;
  bulges[i] = x.type === "line" ? 0 : bulgeOf({ ...x, t: "arc" });
  return { ...e, pts, ...(bulges.some((b) => b) ? { bulges } : {}) };
}
// Open polyline brought to a new total length at one end.
export function setPathLength(e, atEnd, L) {
  const S = polySegs(e), n = S.length, total = S.reduce((a, s) => a + segLen(s), 0);
  if (L >= total) {
    const x = endPiece(e, atEnd), d = L - total;
    if (x.type === "line") { const u = norm(sub(x.p2, x.p1)); return withEndPiece(e, atEnd, atEnd ? { ...x, p2: add(x.p2, mul(u, d)) } : { ...x, p1: sub(x.p1, mul(u, d)) }); }
    const sweep = Math.min(d / x.r, TAU - 1e-3 - span(x.a0, x.a1));
    return withEndPiece(e, atEnd, atEnd !== !!x.cw ? { ...x, a1: x.a1 + sweep } : { ...x, a0: x.a0 - sweep });
  }
  let left = atEnd ? L : total - L, i = 0;
  while (i < n - 1 && left > segLen(S[i])) left -= segLen(S[i++]);
  const u = i + left / (segLen(S[i]) || 1);
  return { ...(atEnd ? subPath(e, 0, u) : subPath(e, u, n)), id: e.id };
}

// Points at equal steps along an entity, exact on lines and arcs. A closed entity starts with a point at its beginning.
export function pointsAlong(e, step, count) {
  const S = segs(e), L = S.reduce((a, s) => a + segLen(s), 0), closed = isClosed(e), d = count ? L / count : step, out = [];
  let i = 0, acc = 0;
  for (let k = closed && count ? 0 : 1; k * d < L - 1e-7 && out.length < 5000; k++) {
    while (i < S.length - 1 && k * d > acc + segLen(S[i]) + 1e-9) acc += segLen(S[i++]);
    out.push(pointAt(S[i], (k * d - acc) / (segLen(S[i]) || 1)));
  }
  return out;
}

// The line, arc or circle under a pick: polylines answer with the picked piece, tagged with its number.
export function pieceAt(e, p) {
  if (e.type !== "polyline") return e;
  const S = polySegs(e), i = nearest(S, p), s = S[i];
  return s.t === "line" ? { type: "line", p1: s.p1, p2: s.p2 } : { type: "arc", c: s.c, r: s.r, a0: s.a0, a1: s.a1 };
}

const FACE_TYPES = new Set(["line", "polyline", "arc", "circle", "ellipse", "spline", "xline", "ray"]);
// Lines that may run past each other, cut where they meet: the areas between them. a: below zero for the outline of what hangs together.
function mesh(ents) {
  const items = [];
  for (const e of ents) if (FACE_TYPES.has(e.type)) for (const s of segs(e)) {
    if (s.t === "line" && dist(s.a, s.b) < 1e-9) continue;
    const box = s.t === "line" ? bbox([s.a, s.b]) : [s.c[0] - s.r, s.c[1] - s.r, s.c[0] + s.r, s.c[1] + s.r];
    items.push({ s, id: e.id, box, cuts: s.full ? [0, 0.5, 1] : [0, 1] });
  }
  if (items.length > 40000) return null;
  const row = [...items].sort((a, b) => a.box[0] - b.box[0]);
  for (let i = 0; i < row.length; i++) for (let j = i + 1; j < row.length && row[j].box[0] <= row[i].box[2] + 1e-6; j++) {
    const a = row[i], b = row[j];
    if (a.box[1] > b.box[3] + 1e-6 || b.box[1] > a.box[3] + 1e-6) continue;
    for (const p of segInter(a.s, b.s)) { a.cuts.push(segT(a.s, p)); b.cuts.push(segT(b.s, p)); }
    if (a.s.t === "line" && b.s.t === "line") for (const [s, o] of [[a, b], [b, a]]) for (const p of [o.s.a, o.s.b]) { const t = segT(s.s, p); if (t > 0 && t < 1 && dist(pointAt(s.s, t), p) < 1e-6) s.cuts.push(t); } // one along the other
  }
  const nodes = [], grid = new Map(), G = 1e-4;
  const nodeOf = (p) => {
    const gx = Math.round(p[0] / G), gy = Math.round(p[1] / G);
    for (let x = gx - 1; x <= gx + 1; x++) for (let y = gy - 1; y <= gy + 1; y++) { const k = grid.get(`${x},${y}`); if (k != null) return k; }
    grid.set(`${gx},${gy}`, nodes.length);
    return nodes.push({ p, out: [] }) - 1;
  };
  const half = [], seen = new Set();
  for (const { s, id, cuts } of items) {
    const T = cuts.sort((a, b) => a - b), L = segLen(s);
    for (let i = 0; i < T.length - 1; i++) {
      if ((T[i + 1] - T[i]) * L < G) continue;
      const k = s.t === "line" ? 1 : Math.max(2, Math.ceil(((T[i + 1] - T[i]) * L) / s.r / 0.08)), pts = Array.from({ length: k + 1 }, (_, j) => pointAt(s, T[i] + ((T[i + 1] - T[i]) * j) / k));
      const a = nodeOf(pts[0]), b = nodeOf(pts[k]), m = pointAt(s, (T[i] + T[i + 1]) / 2), key = `${Math.min(a, b)}|${Math.max(a, b)}|${nodeOf(m)}`;
      if (seen.has(key)) continue;
      seen.add(key);
      pts[0] = nodes[a].p; pts[k] = nodes[b].p;
      const h = half.length;
      half.push({ a, b, pts, id, twin: h + 1 }, { a: b, b: a, pts: [...pts].reverse(), id, twin: h });
      nodes[a].out.push(h); nodes[b].out.push(h + 1);
    }
  }
  // loose ends enclose nothing
  const queue = nodes.map((_, i) => i).filter((i) => nodes[i].out.length === 1);
  while (queue.length) {
    const v = nodes[queue.pop()];
    if (v.out.length !== 1) continue;
    const h = v.out[0], w = half[h].b;
    v.out = []; half[h].dead = half[half[h].twin].dead = true;
    nodes[w].out = nodes[w].out.filter((x) => x !== half[h].twin);
    if (nodes[w].out.length === 1) queue.push(w);
  }
  nodes.forEach((v) => {
    v.out.sort((x, y) => ang(v.p, half[x].pts[1]) - ang(v.p, half[y].pts[1]));
    v.out.forEach((h, i) => (half[h].pos = i));
  });
  const faces = [];
  half.forEach((h0, i0) => {
    if (h0.dead || h0.face != null) return;
    const pts = [], ids = new Set(), own = [];
    for (let i = i0; half[i].face == null;) {
      const h = half[i], v = nodes[h.b].out;
      h.face = faces.length; ids.add(h.id); own.push(h.a);
      for (let k = 0; k < h.pts.length - 1; k++) pts.push(h.pts[k]);
      i = v[(half[h.twin].pos - 1 + v.length) % v.length];
    }
    faces.push({ pts, ids: [...ids], a: polyArea(pts), nodes: own });
  });
  return { faces, half, nodes };
}
// Outlines around everything that crossing, overlapping or overlong lines enclose: [[point]]
export const rimsOf = (ents) => (mesh(ents)?.faces || []).filter((f) => f.a < -1e-9).map((f) => Object.assign([...f.pts, f.pts[0]].reverse(), { ids: f.ids }));
// Smallest area enclosed around a point: { loops, ids } with the islands in it, or null.
export function faceAt(pt, ents) {
  const M = mesh(ents);
  if (!M) return null;
  const { faces, half, nodes } = M;
  const face = faces.filter((f) => f.a > 1e-9 && pointInPoly(pt, f.pts)).sort((a, b) => a.a - b.a)[0];
  if (!face) return null;
  const own = new Set(face.nodes), part = nodes.map((_, i) => i), root = (i) => { while (part[i] !== i) i = part[i] = part[part[i]]; return i; };
  half.forEach((h) => { if (!h.dead) part[root(h.a)] = root(h.b); });
  const home = root(face.nodes[0]);
  const isles = faces.filter((f) => f.a < -1e-9 && root(f.nodes[0]) !== home && !own.has(f.nodes[0]) && pointInPoly(f.pts[0], face.pts));
  const holes = isles.filter((f) => !isles.some((g) => g !== f && pointInPoly(f.pts[0], g.pts)));
  // every loop starts at its lowest left corner, so that the same area always gives the same loop
  const loop = (l) => { const k = l.reduce((b, p, i) => (p[0] < l[b][0] - 1e-7 || (Math.abs(p[0] - l[b][0]) < 1e-7 && p[1] < l[b][1]) ? i : b), 0); return [...l.slice(k), ...l.slice(0, k), l[k]]; };
  return { loops: [face, ...holes].map((f) => loop(f.pts)), ids: [...new Set([face, ...holes].flatMap((f) => f.ids))] };
}


// ---------- ends that nearly meet ----------
const endsOf = (e) => (e.type === "line" ? [["p1", e.p1], ["p2", e.p2]] : e.type === "polyline" && !isClosed(e) ? [[0, e.pts[0]], [e.pts.length - 1, e.pts[e.pts.length - 1]]] : ["arc", "spline", "ellipse"].includes(e.type) && !isClosed(e) ? ((P) => [["a", P[0]], ["b", P[P.length - 1]]])(samplePts(e)) : []);
const bends = (e, k) => e.type === "polyline" && e.bulges?.[k === 0 ? 0 : k - 1];
const moved = (e, k, p) => (e.type === "line" ? { ...e, [k]: p } : { ...e, pts: e.pts.map((q, i) => (i === k ? p : q)) });
// Free ends closer than a hundredth of the whole are brought together. Lines meet where they point to, curves stay as they are.
// { ents, gap: the widest one, pairs: [[id, end], [id, end]] }
export function closeGaps(ents) {
  const E = ents.flatMap((e) => endsOf(e).map(([k, p]) => ({ e, k, p, soft: (e.type === "line" || e.type === "polyline") && !bends(e, k) }))), b = bbox(E.map((x) => x.p)), far = E.length ? Math.hypot(b[2] - b[0], b[3] - b[1]) / 100 : 0;
  const free = E.filter((x) => !E.some((y) => y !== x && dist(x.p, y.p) < 1e-4)), next = (x) => free.filter((y) => y.e !== x.e || y.k !== x.k).reduce((m, y) => (!m || dist(x.p, y.p) < dist(x.p, m.p) ? y : m), null);
  const by = new Map(ents.map((e) => [e.id, e])), pairs = [];
  let gap = 0;
  for (const x of free) {
    const y = next(x), d = y ? dist(x.p, y.p) : Infinity;
    if (d > far || next(y) !== x || pairs.some((q) => q.includes(x)) || !(x.soft || y.soft)) continue;
    let at = x.soft ? (y.soft ? mul(add(x.p, y.p), 0.5) : y.p) : x.p;
    if (x.soft && y.soft && x.e.type === "line" && y.e.type === "line") { const [m] = segInter({ t: "line", a: x.e.p1, b: x.e.p2 }, { t: "line", a: y.e.p1, b: y.e.p2 }, true, true); if (m && Math.max(dist(m, x.p), dist(m, y.p)) < 2 * d) at = m; }
    for (const q of [x, y]) if (q.soft) by.set(q.e.id, moved(by.get(q.e.id), q.k, at));
    pairs.push([x, y]); gap = Math.max(gap, d);
  }
  return { ents: pairs.length ? ents.map((e) => by.get(e.id)) : ents, gap, pairs: pairs.map((q) => q.map((x) => [x.e.id, x.k])) };
}
