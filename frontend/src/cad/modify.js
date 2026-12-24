// Editing algorithms: trim, extend, offset, fillet, chamfer, break, join, explode, profile chaining.
import { boxOf, eff, polyArea, pointInPoly, bbox, polySegs, bulgeOf, distToSeg, distToArc,
  add, sub, mul, dot, cross, dist, norm, perp, ang, polar, normA, span, angleIn, TAU, EPS,
  segs, segInter, entInter, uid, samplePts, isClosed, circleFrom3, expandInsert, tableLines, tableTexts,
} from "./geom";
import { trimPath, breakPath, cutInfinite, endPiece, withEndPiece, faceAt, extendEllipse, rimsOf, closeGaps } from "./paths";
import { curveOf } from "./nurbs";
import { annoGeom, isAnno, arrowPoly } from "./symbols";
import { gctx } from "./geom";

const base = (e) => ({ layer: e.layer, color: e.color, ...(e.lts ? { lts: e.lts } : {}), ...(e.tr ? { tr: e.tr } : {}), ...(e.lw ? { lw: e.lw } : {}), ...(e.ltype ? { ltype: e.ltype } : {}) });
const lineT = (e, p) => { const d = sub(e.p2, e.p1); return dot(sub(p, e.p1), d) / (dot(d, d) || 1); };
const arcT = (e, p) => normA(ang(e.c, p) - e.a0);

export function explodeEnt(ent, keepText = false) {
  const e = eff(ent);
  if (e.type === "polyline") {
    return polySegs(e).map((s) => ({ ...base(e), id: uid(), ...(s.t === "line" ? { type: "line", p1: s.p1, p2: s.p2 } : { type: "arc", c: s.c, r: s.r, a0: s.a0, a1: s.a1 }) }));
  }
  if (isAnno(e)) {
    const g = annoGeom(e), mk = (o) => ({ ...base(e), id: uid(), ...o });
    const seg = (l, o) => l.slice(1).map((q, i) => mk({ type: "line", p1: l[i], p2: q, ...o }));
    return [...g.lines.flatMap((l) => seg(l)), ...g.center.flatMap((l) => seg(l, { ltype: "Center" })), ...g.wide.flatMap((l) => seg(l, { lw: 0.5 })),
      ...g.arcs.map((a) => (a.a1 - a.a0 > TAU - 1e-9 ? mk({ type: "circle", c: a.c, r: a.r }) : mk({ type: "arc", ...a }))),
      ...[...g.fills, ...g.arrows.map((a) => arrowPoly(a, g.T))].map((l) => mk({ type: "hatch", pattern: "SOLID", loops: [l] })),
      ...g.texts.map((t) => mk({ type: "text", p: t.p, h: t.h, text: t.s, rot: t.rot }))];
  }
  // EXPLODE gives the attribute definitions back, BURST (keepText) leaves the values as text
  if (e.type === "insert") return (keepText || !gctx.blocks[e.name]?.entities.some((c) => c.type === "attdef") ? expandInsert(e) : expandInsert(e).map((c) => { const d = gctx.blocks[e.name].entities.find((q) => q.type === "attdef" && c.id === `${e.id}:${q.id}`); return d ? { ...c, type: "attdef", tag: d.tag, text: undefined } : c; })).map((c) => ({ ...c, id: uid() }));
  if (e.type === "table") return [...tableLines(e).map(([a, b]) => ({ ...base(e), id: uid(), type: "line", p1: a, p2: b })),
    ...tableTexts(e).map((t) => ({ ...base(e), id: uid(), type: "text", text: t.s, h: e.h, rot: 0, align: "center", p: t.p }))];
  if (e.type === "spline" || e.type === "ellipse") return explodeEnt({ ...e, type: "polyline", pts: samplePts(e).slice(0, isClosed(e) ? -1 : undefined), closed: isClosed(e) });
  return null;
}

function cutsOn(e, others) {
  const pts = [];
  for (const o of others) if (o.id !== e.id) pts.push(...entInter(e, o));
  return pts;
}

export function trimEnt(e, pick, all) {
  if (["polyline", "ellipse", "spline"].includes(e.type)) return trimPath(e, pick, all.filter((o) => o.id !== e.id));
  const cuts = cutsOn(e, all);
  if (e.type === "xline" || e.type === "ray") { const T = (p) => dot(sub(p, e.p), e.dir); return cutInfinite(e, cuts.map(T), T(pick)); }
  if (e.type === "line") {
    const tp = lineT(e, pick);
    const ts = cuts.map((p) => lineT(e, p)).filter((t) => t > 1e-7 && t < 1 - 1e-7);
    if (!ts.length) return [];
    const lo = Math.max(0, ...ts.filter((t) => t < tp)), hi = Math.min(1, ...ts.filter((t) => t > tp));
    const P = (t) => add(e.p1, mul(sub(e.p2, e.p1), t)), out = [];
    if (lo > 1e-7) out.push({ ...e, id: uid(), p1: e.p1, p2: P(lo) });
    if (hi < 1 - 1e-7) out.push({ ...e, id: uid(), p1: P(hi), p2: e.p2 });
    return out;
  }
  if (e.type === "circle") {
    const as = cuts.map((p) => ang(e.c, p));
    if (as.length < 2) return as.length ? null : [];
    const ap = ang(e.c, pick);
    const next = as.reduce((b, a) => (normA(a - ap) < normA(b - ap) ? a : b));
    const prev = as.reduce((b, a) => (normA(ap - a) < normA(ap - b) ? a : b));
    return [{ ...base(e), id: uid(), type: "arc", c: e.c, r: e.r, a0: next, a1: prev }];
  }
  if (e.type === "arc") {
    const S = span(e.a0, e.a1), tp = arcT(e, pick);
    const ts = cuts.map((p) => arcT(e, p)).filter((t) => t > 1e-7 && t < S - 1e-7);
    if (!ts.length) return [];
    const lo = Math.max(0, ...ts.filter((t) => t < tp)), hi = Math.min(S, ...ts.filter((t) => t > tp)), out = [];
    if (lo > 1e-7) out.push({ ...e, id: uid(), a0: e.a0, a1: e.a0 + lo });
    if (hi < S - 1e-7) out.push({ ...e, id: uid(), a0: e.a0 + hi, a1: e.a1 });
    return out;
  }
  return null;
}

export function extendEnt(e, pick, all) {
  const others = all.filter((o) => o.id !== e.id);
  if (e.type === "polyline" && !e.closed) {
    const n = e.pts.length, atEnd = dist(pick, e.pts[n - 1]) < dist(pick, e.pts[0]), res = extendEnt(endPiece(e, atEnd), e.pts[atEnd ? n - 1 : 0], others);
    return res && withEndPiece(e, atEnd, res);
  }
  if (e.type === "line") {
    const atEnd = dist(pick, e.p2) < dist(pick, e.p1);
    const ray = { t: "line", a: e.p1, b: e.p2 };
    let best = null;
    for (const o of others) for (const s of segs(o)) for (const p of segInter(ray, s, true, false)) {
      const t = lineT(e, p);
      if (atEnd ? t > 1 + 1e-7 : t < -1e-7) if (best === null || (atEnd ? t < best : t > best)) best = t;
    }
    if (best === null) return null;
    const P = add(e.p1, mul(sub(e.p2, e.p1), best));
    return atEnd ? { ...e, p2: P } : { ...e, p1: P };
  }
  if (e.type === "arc") {
    const atEnd = dist(pick, polar(e.c, e.r, e.a1)) < dist(pick, polar(e.c, e.r, e.a0));
    const full = { t: "arc", c: e.c, r: e.r, a0: 0, a1: TAU, full: true };
    let best = null;
    for (const o of others) for (const s of segs(o)) for (const p of segInter(full, s, false, false)) {
      const a = ang(e.c, p);
      if (angleIn(a, e.a0, e.a1)) continue;
      const d = atEnd ? normA(a - e.a1) : normA(e.a0 - a);
      if (best === null || d < best.d) best = { d, a };
    }
    if (!best) return null;
    return atEnd ? { ...e, a1: best.a } : { ...e, a0: best.a };
  }
  if (e.type === "ellipse" && !isClosed(e)) { const C = curveOf(e); return extendEllipse(e, dist(pick, C.at(C.b)) < dist(pick, C.at(C.a)), others); }
  return null;
}

function offsetPoly(pts, closed, d) {
  const n = pts.length, lines = [];
  const m = closed ? n : n - 1;
  for (let i = 0; i < m; i++) {
    const a = pts[i], b = pts[(i + 1) % n], o = mul(perp(norm(sub(b, a))), d);
    lines.push([add(a, o), add(b, o)]);
  }
  const X = (l1, l2) => {
    const r = sub(l1[1], l1[0]), s = sub(l2[1], l2[0]), den = cross(r, s);
    if (Math.abs(den) < EPS) return l1[1];
    return add(l1[0], mul(r, cross(sub(l2[0], l1[0]), s) / den));
  };
  const out = [];
  for (let i = 0; i < lines.length; i++) {
    if (!closed && i === 0) out.push(lines[0][0]);
    else out.push(X(lines[(i - 1 + lines.length) % lines.length], lines[i]));
  }
  if (!closed) out.push(lines[lines.length - 1][1]);
  return out;
}

// Offset of a polyline with arc pieces: every piece is shifted, then neighbours meet at their nearest intersection.
function offsetArcPoly(e, d, side) {
  const S = polySegs(e), near = (s) => (s.t === "line" ? distToSeg(side, s.a, s.b) : distToArc(side, s));
  const k = S.reduce((b, s, i) => (near(s) < near(S[b]) ? i : b), 0), s0 = S[k];
  const left = s0.t === "line" ? cross(sub(s0.p2, s0.p1), sub(side, s0.p1)) > 0 : dist(side, s0.c) < s0.r !== !!s0.cw, o = left ? d : -d;
  const T = S.map((s) => {
    if (s.t === "line") { const v = mul(perp(norm(sub(s.p2, s.p1))), o); return { ...s, p1: add(s.p1, v), p2: add(s.p2, v), a: add(s.a, v), b: add(s.b, v) }; }
    const r = s.r + (s.cw ? o : -o);
    return r > EPS ? { ...s, r, p1: polar(s.c, r, ang(s.c, s.p1)), p2: polar(s.c, r, ang(s.c, s.p2)) } : null;
  });
  if (T.some((t) => !t)) return null;
  const whole = (s) => (s.t === "arc" ? { ...s, full: true } : s), n = T.length;
  for (let i = 0; i < n; i++) {
    const a = T[i], b = T[(i + 1) % n];
    if ((!e.closed && i === n - 1) || dist(a.p2, b.p1) < 1e-7) continue;
    const X = segInter(whole(a), whole(b), true, true), m = mul(add(a.p2, b.p1), 0.5);
    if (!X.length) return null;
    a.p2 = b.p1 = X.reduce((q, p) => (dist(p, m) < dist(q, m) ? p : q));
  }
  T.forEach((s) => { if (s.t === "arc") { s.a0 = ang(s.c, s.cw ? s.p2 : s.p1); s.a1 = ang(s.c, s.cw ? s.p1 : s.p2); } });
  return { ...e, id: uid(), pts: [...T.map((s) => s.p1), ...(e.closed ? [] : [T[n - 1].p2])], bulges: T.map(bulgeOf) };
}

export function offsetEnt(e, d, side) {
  const n = { ...e, id: uid() };
  if (e.type === "line") {
    const nn = perp(norm(sub(e.p2, e.p1))), s = Math.sign(dot(sub(side, e.p1), nn)) || 1;
    return { ...n, p1: add(e.p1, mul(nn, d * s)), p2: add(e.p2, mul(nn, d * s)) };
  }
  if (e.type === "circle" || e.type === "arc") {
    const r = dist(side, e.c) > e.r ? e.r + d : e.r - d;
    return r > EPS ? { ...n, r } : null;
  }
  if (e.type === "ellipse") {
    const s = dist(side, e.c) > Math.max(e.rx, e.ry) * 0.9 ? 1 : -1;
    // the parallel of an ellipse is not an ellipse: it becomes a spline through exact points of the parallel
    if (s < 0 && d >= Math.min(e.rx, e.ry) ** 2 / Math.max(e.rx, e.ry)) return null;
    const C = curveOf(e), k = isClosed(e) ? 48 : 32, at = (u) => { const t = norm(sub(C.at(u + 1e-5), C.at(u - 1e-5))); return add(C.at(u), mul([t[1], -t[0]], s * d)); };
    const { c, rx, ry, rot, t0, t1, ...rest } = n;
    return { ...rest, type: "spline", closed: isClosed(e), pts: Array.from({ length: k + (isClosed(e) ? 0 : 1) }, (_, i) => at(C.a + ((C.b - C.a) * i) / k)) };
  }
  if (e.type === "polyline" && e.bulges?.some((b) => b)) return offsetArcPoly(e, d, side);
  if (e.type === "polyline" || e.type === "spline") {
    const pts = e.type === "spline" ? samplePts(e).slice(0, e.closed ? -1 : undefined) : e.pts;
    let bi = 0, bd = Infinity;
    for (let i = 0; i < pts.length - (e.closed ? 0 : 1); i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length], dd = Math.abs(cross(sub(b, a), sub(side, a))) / (dist(a, b) || 1);
      if (dd < bd) { bd = dd; bi = i; }
    }
    const a = pts[bi], b = pts[(bi + 1) % pts.length], s = Math.sign(cross(sub(b, a), sub(side, a))) || 1;
    return { ...n, type: "polyline", pts: offsetPoly(pts, e.closed, d * s), closed: e.closed };
  }
  return null;
}

// Fillet (r>0) or sharp corner (r=0) between two lines; chamfer when ch = [d1, d2]
export function filletLines(e1, k1, e2, k2, r, ch) {
  const X = segInter({ t: "line", a: e1.p1, b: e1.p2 }, { t: "line", a: e2.p1, b: e2.p2 }, true, true)[0];
  if (!X) return null;
  const dirTo = (e, k) => { const d = norm(sub(e.p2, e.p1)); return dot(sub(k, X), d) >= 0 ? d : mul(d, -1); };
  const u1 = dirTo(e1, k1), u2 = dirTo(e2, k2);
  const far = (e, u) => (dot(sub(e.p1, X), u) > dot(sub(e.p2, X), u) ? e.p1 : e.p2);
  const th = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
  if (th < 1e-6 || Math.abs(th - Math.PI) < 1e-6) return null;
  let t1, t2, extra = null;
  if (ch) { t1 = ch[0]; t2 = ch[1]; }
  else { t1 = t2 = r / Math.tan(th / 2); }
  const T1 = add(X, mul(u1, t1)), T2 = add(X, mul(u2, t2));
  if (ch && (t1 > 0 || t2 > 0)) extra = { ...base(e1), id: uid(), type: "line", p1: T1, p2: T2 };
  else if (r > 0) {
    const bis = norm(add(u1, u2)), C = add(X, mul(bis, r / Math.sin(th / 2)));
    let a0 = ang(C, T1), a1 = ang(C, T2);
    if (span(a0, a1) > Math.PI) [a0, a1] = [a1, a0];
    extra = { ...base(e1), id: uid(), type: "arc", c: C, r, a0, a1 };
  }
  return [{ ...e1, p1: far(e1, u1), p2: T1 }, { ...e2, p1: far(e2, u2), p2: T2 }, extra].filter(Boolean);
}

const inside = (s, p) => (s.t === "line" ? dot(sub(p, s.a), sub(s.b, s.a)) : 0);
// Shortens (or lengthens) a line or arc to end at T, keeping the part that holds the picked point k. Circles stay whole.
function trimTo(e, T, k) {
  if (e.type === "circle") return e;
  if (e.type === "line") { const s = { t: "line", a: e.p1, b: e.p2 }; return inside(s, k) > inside(s, T) ? { ...e, p1: T } : { ...e, p2: T }; }
  const am = e.a0 + span(e.a0, e.a1) / 2, off = (p) => { const d = normA(ang(e.c, p) - am); return d > Math.PI ? d - TAU : d; };
  return off(T) > off(k) ? { ...e, a1: ang(e.c, T) } : { ...e, a0: ang(e.c, T) };
}
// Fillet between any two of line, arc and circle; r = 0 brings them to a sharp corner.
export function filletAny(e1, k1, e2, k2, r) {
  if (e1.type === "line" && e2.type === "line") return filletLines(e1, k1, e2, k2, r);
  const S = [e1, e2].map((e) => segs(e)[0]), whole = (s) => (s.t === "arc" ? { ...s, full: true } : s);
  const best = (l, f) => (l.length ? l.reduce((a, b) => (f(b) < f(a) ? b : a)) : null);
  if (!(r > 0)) {
    const X = best(segInter(whole(S[0]), whole(S[1]), true, true), (p) => dist(p, k1) + dist(p, k2));
    return X && [trimTo(e1, X, k1), trimTo(e2, X, k2)];
  }
  const foot = (s, c) => (s.t === "line" ? add(s.a, mul(sub(s.b, s.a), dot(sub(c, s.a), sub(s.b, s.a)) / dot(sub(s.b, s.a), sub(s.b, s.a)))) : null);
  const offs = (s) => {
    if (s.t === "line") { const n = mul(perp(norm(sub(s.b, s.a))), r); return [1, -1].map((g) => ({ t: "line", a: add(s.a, mul(n, g)), b: add(s.b, mul(n, g)) })); }
    return [s.r + r, Math.abs(s.r - r)].filter((x) => x > EPS).map((x) => ({ t: "arc", c: s.c, r: x, a0: 0, a1: TAU, full: true }));
  };
  const touch = (s, c) => { if (s.t === "line") return foot(s, c); const d = norm(sub(c, s.c)); return add(s.c, mul(d, dist(c, s.c) < 1e-9 || (r > s.r && dist(c, s.c) < r) ? -s.r : s.r)); };
  const cands = offs(S[0]).flatMap((a) => offs(S[1]).flatMap((b) => segInter(a, b, true, true))).map((c) => ({ c, T1: touch(S[0], c), T2: touch(S[1], c) }))
    .filter((x) => Math.abs(dist(x.c, x.T1) - r) < 1e-6 && Math.abs(dist(x.c, x.T2) - r) < 1e-6 && dist(x.T1, x.T2) > 1e-9);
  const f = best(cands, (x) => dist(x.T1, k1) + dist(x.T2, k2));
  if (!f) return null;
  let a0 = ang(f.c, f.T1), a1 = ang(f.c, f.T2);
  if (span(a0, a1) > Math.PI) [a0, a1] = [a1, a0];
  return [trimTo(e1, f.T1, k1), trimTo(e2, f.T2, k2), { ...base(e1), id: uid(), type: "arc", c: f.c, r, a0, a1 }];
}

// Rounds (r) or chamfers (ch) the given corners of a polyline; corners next to an arc or with too short sides stay as they are.
export function filletPoly(e, corners, r, ch) {
  const n = e.pts.length, S = polySegs(e), pts = [], bulges = [], used = S.map(() => 0);
  let done = 0;
  for (let i = 0; i < n; i++) {
    const A = S[e.closed ? (i - 1 + n) % n : i - 1], B = S[i], P = e.pts[i];
    let ok = corners.has(i) && A?.t === "line" && B?.t === "line", t = 0, th = 0;
    const u1 = ok && norm(sub(A.p1, P)), u2 = ok && norm(sub(B.p2, P));
    if (ok) {
      th = Math.acos(Math.max(-1, Math.min(1, dot(u1, u2))));
      ok = th > 1e-6 && Math.PI - th > 1e-6;
      t = ch || r / Math.tan(th / 2);
      const ia = S.indexOf(A);
      ok = ok && t > 0 && used[ia] + t <= dist(A.p1, A.p2) + 1e-9 && used[i] + t <= dist(B.p1, B.p2) + 1e-9;
      if (ok) { used[ia] += t; used[i] += t; }
    }
    if (!ok) { pts.push(P); bulges.push(B ? bulgeOf(B) : 0); continue; }
    done++;
    pts.push(add(P, mul(u1, t)), add(P, mul(u2, t)));
    bulges.push(ch ? 0 : Math.tan((Math.PI - th) / 4) * Math.sign(cross(u2, u1)), 0);
  }
  return { ent: { ...e, pts, bulges }, done };
}
// Index of the corner shared by the picked pieces of one polyline, or null.
export function sharedCorner(e, k1, k2) {
  const S = polySegs(e), n = S.length, pick = (k) => S.reduce((b, s, i) => { const d = (q) => (q.t === "line" ? distToSeg(k, q.a, q.b) : distToArc(k, q)); return d(s) < d(S[b]) ? i : b; }, 0);
  const [i, j] = [pick(k1), pick(k2)].sort((a, b) => a - b);
  return j === i + 1 ? j : e.closed && i === 0 && j === n - 1 ? 0 : null;
}

export function breakEnt(e, p1, p2) {
  if (e.type === "line") {
    let [a, b] = [lineT(e, p1), lineT(e, p2)].sort((x, y) => x - y);
    a = Math.max(0, a); b = Math.min(1, b);
    const P = (t) => add(e.p1, mul(sub(e.p2, e.p1), t)), out = [];
    if (a > 1e-7) out.push({ ...e, id: uid(), p2: P(a) });
    if (b < 1 - 1e-7) out.push({ ...e, id: uid(), p1: P(b) });
    return out;
  }
  if (e.type === "circle") return [{ ...base(e), id: uid(), type: "arc", c: e.c, r: e.r, a0: ang(e.c, p2), a1: ang(e.c, p1) }];
  if (e.type === "arc") {
    let [a, b] = [arcT(e, p1), arcT(e, p2)].sort((x, y) => x - y);
    const S = span(e.a0, e.a1), out = [];
    if (a > 1e-7) out.push({ ...e, id: uid(), a1: e.a0 + a });
    if (b < S - 1e-7) out.push({ ...e, id: uid(), a0: e.a0 + b });
    return out;
  }
  if (["polyline", "ellipse", "spline"].includes(e.type)) return breakPath(e, p1, p2);
  if (e.type === "xline" || e.type === "ray") {
    const T = [p1, p2].map((p) => dot(sub(p, e.p), e.dir)), [a, b] = T.sort((x, y) => x - y);
    return cutInfinite(e, b - a < 1e-7 ? [a] : [a, b], (a + b) / 2);
  }
  return null;
}

// Converts entities into ordered chains of line/arc segments (closed loops → profiles).
const segOf = (e) => {
  if (e.type === "line") return [{ t: "line", p1: e.p1, p2: e.p2 }];
  if (e.type === "arc") return [{ t: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1, p1: polar(e.c, e.r, e.a0), p2: polar(e.c, e.r, e.a1) }];
  if (e.type === "polyline") return polySegs(e).map((s) => (s.t === "line" ? { t: "line", p1: s.p1, p2: s.p2 } : { t: "arc", c: s.c, r: s.r, a0: s.a0, a1: s.a1, p1: s.p1, p2: s.p2 }));
  if (e.type === "spline" || e.type === "ellipse") {
    const p = samplePts(e), out = [];
    for (let i = 0; i < p.length - 1; i++) out.push({ t: "line", p1: p[i], p2: p[i + 1] });
    return out;
  }
  return [];
};

export function chainSegments(list, tol = 1e-4) {
  const chains = [], rev = (s) => ({ ...s, p1: s.p2, p2: s.p1 }), used = new Uint8Array(list.length), ends = new Map(), cell = (v) => Math.round(v / tol);
  list.forEach((s, n) => [s.p1, s.p2].forEach((p) => { const k = `${cell(p[0])},${cell(p[1])}`, l = ends.get(k); l ? l.push(n) : ends.set(k, [n]); }));
  // the first free segment with an end at p
  const at = (p) => {
    const x = cell(p[0]), y = cell(p[1]);
    let best = Infinity;
    for (let i = x - 1; i <= x + 1; i++) for (let j = y - 1; j <= y + 1; j++) for (const n of ends.get(`${i},${j}`) || []) if (n < best && !used[n] && (dist(list[n].p1, p) < tol || dist(list[n].p2, p) < tol)) best = n;
    return best;
  };
  for (let first = 0; first < list.length; first++) {
    if (used[first]) continue;
    used[first] = 1;
    const chain = [list[first]], before = [];
    for (;;) {
      const end = chain[chain.length - 1].p2, start = (before[before.length - 1] || chain[0]).p1;
      if (chain.length + before.length > 1 && dist(end, start) < tol) break;
      const n = Math.min(at(end), at(start));
      if (n === Infinity) break;
      const s = list[n];
      used[n] = 1;
      if (dist(s.p1, end) < tol) chain.push({ ...s, p1: end });
      else if (dist(s.p2, end) < tol) chain.push({ ...rev(s), p1: end });
      else if (dist(s.p2, start) < tol) before.push({ ...s, p2: start });
      else before.push({ ...rev(s), p2: start });
    }
    chains.push([...before.reverse(), ...chain]);
  }
  return chains;
}

export function profilesFrom(ents, last) {
  const profiles = [], loose = [];
  for (const e of ents) {
    if (e.type === "circle") profiles.push({ kind: "circle", c: e.c, r: e.r });
    else if (e.type === "ellipse" && isClosed(e)) profiles.push({ kind: "ellipse", c: e.c, rx: e.rx, ry: e.ry, rot: e.rot || 0 });
    else loose.push(...segOf(e).map((s) => ({ ...s, of: e })));
  }
  const rest = new Set();
  let open = 0;
  for (const ch of chainSegments(loose)) {
    if (ch.length > 1 && dist(ch[0].p1, ch[ch.length - 1].p2) < 1e-4) {
      ch[ch.length - 1] = { ...ch[ch.length - 1], p2: ch[0].p1 };
      profiles.push({ kind: "path", segs: ch.map(({ of, ...s }) => s) });
    } else { open++; ch.forEach((s) => rest.add(s.of)); }
  }
  if (rest.size && !last) { // lines that cross, overlap or nearly meet
    const L = [...rest], straight = L.every((e) => e.type === "line" || (e.type === "polyline" && !e.bulges?.some((b) => b))), rims = straight ? rimsOf(L) : [], shut = rims.length ? null : closeGaps(L);
    const more = rims.length ? rims.map((r) => ({ kind: "path", segs: r.slice(0, -1).map((p, i) => ({ t: "line", p1: p, p2: r[i + 1] })) })) : shut.pairs.length ? profilesFrom(shut.ents, true).profiles : [];
    if (more.length) return { profiles: [...profiles, ...more], open: 0 };
  }
  return { profiles, open };
}

export function closedLoops(ents) {
  const out = [], loose = [];
  for (const e of ents) {
    if (isClosed(e)) out.push(Object.assign(samplePts(e).slice(), { ids: [e.id] }));
    else if (["line", "arc", "polyline", "spline", "ellipse"].includes(e.type)) loose.push(...segOf(e).map((s) => ({ ...s, id: e.id })));
  }
  for (const ch of chainSegments(loose)) {
    if (ch.length < 2 || dist(ch[0].p1, ch[ch.length - 1].p2) > 1e-4) continue;
    const pts = [];
    for (const s of ch) {
      if (s.t === "line") pts.push(s.p1);
      else {
        let a0 = ang(s.c, s.p1), a1 = ang(s.c, s.p2);
        const fwd = dist(polar(s.c, s.r, s.a0), s.p1) < 1e-4;
        const sp = fwd ? span(a0, a1) : -span(a1, a0), n = Math.max(6, Math.ceil(Math.abs(sp) / 0.1));
        for (let k = 0; k < n; k++) pts.push(polar(s.c, s.r, a0 + (sp * k) / n));
      }
    }
    pts.push(pts[0]);
    out.push(Object.assign(pts, { ids: [...new Set(ch.map((s) => s.id))] }));
  }
  return out;
}

// Smallest closed area around a point: { loops, ids } with the islands inside it, or null.
export function boundaryAt(pt, ents) {
  if (ents.length > 300) {
    // large drawing: look in a growing window; an area that lies wholly inside it cannot be cut by anything outside
    const boxes = ents.map(boxOf), endless = ents.map((e) => e.type === "xline" || e.type === "ray"), all = bbox(boxes.filter((b, i) => !endless[i] && isFinite(b[0])).flatMap((b) => [[b[0], b[1]], [b[2], b[3]]]));
    for (let w = (Math.max(all[2] - all[0], all[3] - all[1]) / Math.sqrt(ents.length)) * 2; w > 0; w *= 2.5) {
      const near = ents.filter((e, i) => { const b = boxes[i]; return endless[i] || (b[2] >= pt[0] - w && b[0] <= pt[0] + w && b[3] >= pt[1] - w && b[1] <= pt[1] + w); });
      if (near.length === ents.length) break;
      const f = faceAt(pt, near), b = f && bbox(f.loops[0]);
      if (f && b[0] > pt[0] - w && b[2] < pt[0] + w && b[1] > pt[1] - w && b[3] < pt[1] + w) return f;
    }
  }
  const face = faceAt(pt, ents);
  if (face) return face;
  const all = closedLoops(ents).map((pts) => ({ pts, ids: pts.ids, a: Math.abs(polyArea(pts)), b: bbox(pts) }));
  const outer = all.filter((x) => pointInPoly(pt, x.pts)).sort((a, b) => a.a - b.a)[0];
  if (!outer) return null;
  const o = outer.b, holes = all.filter((x) => x !== outer && !pointInPoly(pt, x.pts) && x.b[0] >= o[0] && x.b[2] <= o[2] && x.b[1] >= o[1] && x.b[3] <= o[3] && pointInPoly(x.pts[0], outer.pts));
  return { loops: [outer, ...holes].map((x) => x.pts.slice()), ids: [...new Set([outer, ...holes].flatMap((x) => x.ids))] };
}

// With keep, objects that touch no other stay as they are.
export function joinEnts(ents, keep) {
  const chains = chainSegments(ents.filter((e) => ["line", "polyline", "arc"].includes(e.type)).flatMap((e) => segOf(e).map((s) => ({ ...s, of: e }))));
  return chains.map((ch) => {
    if (keep && ch.every((s) => s.of === ch[0].of)) return ch[0].of;
    const pts = [ch[0].p1, ...ch.map((s) => s.p2)], closed = pts.length > 2 && dist(pts[0], pts[pts.length - 1]) < 1e-4;
    const bulges = ch.map((s) => bulgeOf({ ...s, cw: s.t === "arc" && dist(polar(s.c, s.r, s.a0), s.p1) > 1e-3 }));
    return { ...base(keep ? ch[0].of : ents[0]), id: uid(), type: "polyline", pts: closed ? pts.slice(0, -1) : pts, closed, ...(bulges.some((b) => b) ? { bulges } : {}) };
  });
}

// Circle tangent to two entities with radius r (TTR)
export function ttrCircle(e1, k1, e2, k2, r) {
  const offs = (e) => {
    const out = [];
    for (const s of segs(e)) {
      if (s.t === "line") { const n = mul(perp(norm(sub(s.b, s.a))), r); out.push({ t: "line", a: add(s.a, n), b: add(s.b, n) }, { t: "line", a: sub(s.a, n), b: sub(s.b, n) }); }
      else { out.push({ ...s, r: s.r + r, full: true }); if (s.r > r) out.push({ ...s, r: s.r - r, full: true }); }
    }
    return out;
  };
  const cands = [];
  for (const a of offs(e1)) for (const b of offs(e2)) cands.push(...segInter(a, b, a.t === "line", b.t === "line"));
  if (!cands.length) return null;
  const c = cands.reduce((b, p) => (dist(p, k1) + dist(p, k2) < dist(b, k1) + dist(b, k2) ? p : b));
  return { c, r };
}

export { circleFrom3 };
