// Sizes and tolerances that sit on the 3D model (model based definition).
// doc.pmi = [{ id, k, refs, v, tol, ra, on, at, ... }]: k is dia, rad, dist, angle, rough, datum or gtol; refs are lasting names
// of faces and edges; v is the size as measured (mm or degrees); tol as in 2D dimensions (dims.js); ra in µm; `on` is the place
// that was clicked and `at` that of the text. Symbols also keep the fields of their 2D counterparts (symbols.js).
import { label } from "./dims";
import { along, cross, dot, facePoints, holesOf, len, offAxis, plus, refOf, sub, unit } from "./bodyfaces";

export const DIMS = new Set(["dist", "dia", "rad", "angle"]);
export const KINDS = { dist: "Uzaklık", dia: "Çap", rad: "Yarıçap", angle: "Açı", rough: "Yüzey dokusu", datum: "Referans", gtol: "Geometrik tolerans" };
export const SYM = { gtol: "fcf", rough: "surface", datum: "datum" };

const pick = (L, ref) => { const M = L.filter((x) => x.n === ref.n && x.i === ref.i); return M[0] || [...L].sort((a, b) => len(sub(a.p, ref.p)) - len(sub(b.p, ref.p)))[0] || null; };
// The face of a body that a reference names, or null
export const faceOf = (b, ref) => pick((b.faces || []).filter((x) => x.f === ref.f), ref);
const edgePoints = (b, g) => { const out = []; for (let i = g.s; i < g.s + g.c; i++) out.push(b.edges.slice(i * 6, i * 6 + 3)); out.push(b.edges.slice((g.s + g.c) * 6 - 3, (g.s + g.c) * 6)); return out; };
// What a reference stands for in the model as it is now: { kind: plane | axis | line | other, o, n, r, pts } or null
export function find(bodies, ref) {
  for (const b of bodies) {
    if (ref.f) {
      const f = pick(b.faces.filter((x) => x.f === ref.f), ref);
      if (f) return { b, f, pts: facePoints(b, f), p: f.p, ...(f.t === "plane" ? { kind: "plane", o: f.fr.o, n: f.fr.n } : f.ax ? { kind: "axis", o: f.ax.o, n: f.ax.n, r: f.r } : { kind: "other" }) };
    } else if (ref.e) {
      const g = pick(b.edgeGroups.filter((x) => x.e[0] === ref.e[0] && x.e[1] === ref.e[1]), ref);
      if (g) return { b, g, pts: edgePoints(b, g), p: g.p, ...(g.t === "line" ? { kind: "line", o: g.ax.o, n: g.ax.n, l: g.l } : g.t === "circle" ? { kind: "axis", o: g.ax.o, n: g.ax.n, r: g.r } : { kind: "other" }) };
    }
  }
  return null;
}
const nearest = (P, at) => P.reduce((m, p) => (len(sub(p, at)) < len(sub(m, at)) ? p : m));
// The place on the axis of a round thing beside a point, not beyond its ends
const onAxis = (q, at) => { const T = q.pts.map((p) => dot(sub(p, q.o), q.n)), t = Math.min(Math.max(...T), Math.max(Math.min(...T), dot(sub(at, q.o), q.n))); return plus(q.o, q.n, t); };
const foot = (q, at) => (q.kind === "plane" || q.kind === "line" ? nearest(q.pts, at) : onAxis(q, at));

// A size between things of the model: { v, lines, ends, mid } with the text at `at`, or { error }
export function measure(k, Q, at) {
  if (Q.some((q) => !q)) return { error: "Ölçünün bağlı olduğu yüz veya kenar artık yok" };
  const [a, b] = Q;
  if (k === "dia" || k === "rad") {
    if (!a.r) return { error: "Bu yüzün çapı yok" };
    const c = onAxis(a, at), d = offAxis(at, a), u = unit(len(d) > 1e-6 ? d : cross(a.n, Math.abs(a.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), s = plus(c, u, a.r);
    return { v: k === "dia" ? 2 * a.r : a.r, lines: [[s, at]], ends: [[s, at]], mark: k === "dia" ? "Ø" : "R" };
  }
  if (k === "angle") {
    if (!["plane", "line"].includes(a.kind) || a.kind !== b?.kind) return { error: "Açı iki düz yüz ya da iki doğru kenar arasında ölçülür" };
    const L0 = cross(a.n, b.n);
    if (len(L0) < 1e-6) return { error: "Bunlar paralel; aralarında açı yok" };
    const L = unit(L0);
    let O;
    if (a.kind === "plane") { // where both planes meet, beside the text
      const e = dot(a.n, b.n), x = dot(sub(a.o, at), a.n), y = dot(sub(b.o, at), b.n), D = 1 - e * e;
      O = plus(plus(at, a.n, (x - e * y) / D), b.n, (y - e * x) / D);
    } else { const w = sub(b.o, a.o), D = dot(L0, L0); O = plus(a.o, a.n, dot(cross(w, b.n), L0) / D); }
    const side = (q) => { const d = a.kind === "plane" ? unit(cross(L, q.n)) : q.n, m = q.pts.reduce((s, p) => plus(s, p, 1 / q.pts.length), [0, 0, 0]); return dot(sub(m, O), d) < 0 ? d.map((x) => -x) : d; };
    const u = side(a), w = side(b), ang = Math.acos(Math.max(-1, Math.min(1, dot(u, w)))), R = Math.max(len(offAxis(at, { o: O, n: L })), 1e-6), t = unit(plus(w, u, -dot(w, u)));
    const arc = Array.from({ length: 25 }, (_, i) => { const x = (ang * i) / 24; return plus(plus(O, u, R * Math.cos(x)), t, R * Math.sin(x)); });
    return { v: (ang * 180) / Math.PI, lines: [arc, [O, plus(O, u, R * 1.05)], [O, plus(O, w, R * 1.05)]], ends: [[arc[0], arc[1]], [arc[24], arc[23]]], text: arc[12] };
  }
  let n, p = a.o, q;
  if (!b) {
    if (a.kind !== "line") return { error: "Tek seçimde boyu ölçmek için doğru bir kenar gerekir" };
    [p, q] = [a.pts[0], a.pts[a.pts.length - 1]]; n = unit(sub(q, p));
  } else {
    q = b.o;
    const flat = [a, b].filter((x) => x.kind === "plane"), other = [a, b].find((x) => x.kind !== "plane");
    if ([a, b].some((x) => x.kind === "other")) return { error: "Eğri yüzler arasında ölçü verilemez; düz yüz, silindir veya kenar seçin" };
    if (flat.length === 2) { if (!along(a.n, b.n)) return { error: "Bu yüzler paralel değil; açı ölçüsü verin" }; n = a.n; }
    else if (flat.length === 1) { if (Math.abs(dot(flat[0].n, other.n)) > 1e-6 && !(other.g?.t === "circle" && along(flat[0].n, other.n))) return { error: "Bu kenar veya eksen yüze paralel değil" }; n = flat[0].n; }
    else {
      if (!along(a.n, b.n)) return { error: "Bu kenarlar veya eksenler paralel değil" };
      n = offAxis(b.o, a);
      if (len(n) < 1e-6) { if (!a.g || !b.g) return { error: "Bunlar aynı eksende; aralarında uzaklık yok" }; n = a.n; } else n = unit(n);
    }
  }
  const v = Math.abs(dot(sub(q, p), n));
  if (v < 1e-6) return { error: "Aralarında uzaklık yok" };
  const A = b ? foot(a, at) : p, B = b ? foot(b, at) : q, level = (x) => plus(at, n, dot(sub(x, at), n)), a2 = level(p), b2 = level(q), over = (from, to) => { const d = sub(to, from), l = len(d); return l > 1e-9 ? plus(to, d, 0.03) : to; };
  const t = dot(sub(at, a2), n) / dot(sub(b2, a2), n), out = t < 0 ? a2 : t > 1 ? b2 : null;
  return { v, lines: [[A, over(A, a2)], [B, over(B, b2)], [a2, b2], ...(out ? [[out, at]] : [])], ends: [[a2, b2], [b2, a2]] };
}
// Where a symbol touches the model: the clicked place, moved onto the face or edge as it is now
export function touch(q, on) {
  if (q.kind === "plane") return plus(on, q.n, dot(sub(q.o, on), q.n));
  if (q.f && q.r && q.f.t === "cylinder") { const c = plus(q.o, q.n, dot(sub(on, q.o), q.n)); return plus(c, unit(offAxis(on, q)), q.r); }
  return nearest(q.pts, on);
}
export const solve = (e, bodies) => { const Q = e.refs.map((r) => find(bodies, r)); if (DIMS.has(e.k)) return measure(e.k, Q, e.at); return Q[0] ? { on: touch(Q[0], e.on) } : { error: "Bağlı olduğu yüz veya kenar artık yok" }; };
// Which size suits what was chosen: { k } or { error }
export function kindFor(Q) {
  if (Q.length > 2) return { error: "En çok iki yüz veya kenar seçin" };
  const [a, b] = Q;
  if (!b) return a.r ? { k: "dia" } : a.kind === "line" ? { k: "dist" } : { error: "Düz yüz için karşısındaki yüzü de seçin; tek seçim yuvarlak yüz veya doğru kenar içindir" };
  return { k: ["plane", "line"].includes(a.kind) && a.kind === b.kind && !along(a.n, b.n) ? "angle" : "dist" };
}

// ---------- drawn in the picture ----------
const SIGN = { type: "sym", layer: "0" };
// Lines and texts in pixels, y upwards; at(p) gives the place of a point of the model in the picture. → { ent, box } or null
export function drawn(e, r, at, T = 13) {
  if (r.error) return null;
  const color = e.color || "#ffd479";
  if (!DIMS.has(e.k)) {
    const p = at(r.on), q = at(e.at), { rows, note, around, letter, base, a, a2, c, lay, allow } = e;
    const ent = { ...SIGN, kind: SYM[e.k], th: T, color, p, q, rows, note, around, letter, base, a, a2, c, lay, allow };
    return { ent, box: [q[0] - T * 2, q[1] - T * 2.2, q[0] + T * (e.k === "gtol" ? 9 : 5), q[1] + T * 2.5] };
  }
  const o = { lines: r.lines.map((l) => l.map(at)), arcs: [], arrows: [], fills: [], texts: [], wide: [], center: [] };
  const t = label({ tol: e.tol, pre: e.pre, suf: e.suf, prec: e.prec }, r.mark || "", r.v, e.k === "angle" ? "°" : ""), w = t.w * T, h = t.h * T, m = at(r.text || e.at), x = m[0] - w / 2, y = m[1] - T / 2;
  const [d0, d1] = r.ends.map((l) => l.map(at)), room = d1 ? Math.hypot(d1[0][0] - d0[0][0], d1[0][1] - d0[0][1]) : 99;
  for (const [tip, from] of r.ends.map((l) => l.map(at))) { const d = [tip[0] - from[0], tip[1] - from[1]], l = Math.hypot(...d) || 1, s = room < 3 * T ? -1 : 1; o.arrows.push({ p: tip, dir: [(s * d[0]) / l, (s * d[1]) / l] }); }
  t.runs.forEach((q) => o.texts.push({ p: [x + q.x * T, y + q.y * T], s: q.s, h: q.h * T, rot: 0 }));
  const box = [x - 5, y - (t.runs.some((q) => q.y < 0) ? 0.35 * T : 0) - 4, x + w + 5, y + h + 5];
  if (t.boxed) o.lines.push([[box[0], box[1]], [box[2], box[1]], [box[2], box[3]], [box[0], box[3]], [box[0], box[1]]]);
  return { ent: { ...SIGN, kind: "raw", geo: o, th: T, color }, box, plate: true };
}
// What the list says of one
export function said(e, r) {
  if (!DIMS.has(e.k)) return e.k === "datum" ? e.letter : e.k === "rough" ? e.a || "" : e.rows.map((q) => [q.c, q.v, ...(q.d || [])].join(" ")).join(" | ");
  return label({ tol: e.tol, pre: e.pre, suf: e.suf, prec: e.prec }, r.mark || "", r.error ? e.v : r.v, e.k === "angle" ? "°" : "").runs.map((q) => q.s).join(" ");
}
export const nextLetter = (L) => { const own = new Set(L.filter((e) => e.k === "datum").map((e) => e.letter)); return "ABCDEFGHJKLMNPRSTUVWXYZ".split("").find((c) => !own.has(c)) || "AA"; };

// ---------- sizes found by the program ----------
const seen3 = (n) => n[2] - n[0] - n[1]; // of equal faces the one that the usual view shows
const areaOf = (b, f) => { let s = 0; for (let i = f.s; i < f.s + f.c; i += 3) { const [p, q, r] = [0, 1, 2].map((k) => { const j = b.indices[i + k] * 3; return b.positions.slice(j, j + 3); }); s += len(cross(sub(q, p), sub(r, p))) / 2; } return s; };
// Three faces that stand square to each other as datums, the outer sizes, and the size and place of every hole
export function automatic(b, tol = "0,1") {
  const F = b.faces.filter((f) => f.t === "plane").map((f) => ({ f, a: areaOf(b, f), n: f.fr.n })).sort((x, y) => (Math.abs(y.a - x.a) > 1e-6 * y.a ? y.a - x.a : seen3(y.n) - seen3(x.n))), out = [];
  const lo = b.bbox.slice(0, 3), hi = b.bbox.slice(3), mid = lo.map((v, i) => (v + hi[i]) / 2), S = len(sub(hi, lo)), far = 0.14 * S;
  const D = [];
  for (const x of F) if (D.length < 3 && D.every((d) => Math.abs(dot(d.n, x.n)) < 1e-6)) D.push(x);
  const reach = (n) => { const T = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => dot(sub([0, 1, 2].map((i) => ((k >> i) & 1 ? hi[i] : lo[i])), mid), n)); return Math.max(...T); };
  D.forEach((d, i) => {
    const s = d.f.p, q = i ? plus(plus(s, d.n, far * 0.5), D[0].n, -far * 0.9) : plus(plus(s, d.n, far * 0.9), D[1]?.n || d.n, -far * 0.8);
    out.push({ k: "datum", refs: [refOf(d.f)], letter: "ABC"[i], on: s, at: q });
  });
  // outer sizes: the two faces furthest apart across each datum
  D.forEach((d, i) => {
    const L = F.filter((x) => along(x.n, d.n)).map((x) => ({ x, t: dot(sub(x.f.fr.o, mid), d.n) })).sort((x, y) => x.t - y.t), [x, y] = [L[0], L[L.length - 1]];
    if (!y || y.t - x.t < 1e-6) return;
    const u = (i ? D[3 - i] : D[1])?.n || d.n, v = (i ? D[0] : D[2])?.n || d.n, at = plus(plus(plus(mid, d.n, (x.t + y.t) / 2), u, -(reach(u) + far)), v, i ? reach(v) : -reach(v)); // behind the part, away from the rows of the holes
    out.push({ k: "dist", refs: [refOf(x.x.f), refOf(y.x.f)], v: y.t - x.t, at });
  });
  const H = holesOf(b), sets = [], seen = new Set();
  for (const f of H) { const g = sets.find((s) => Math.abs(s[0].r - f.r) < 1e-6 && along(s[0].ax.n, f.ax.n)); if (g) g.push(f); else sets.push([f]); }
  const R = D.map((_, i) => "ABC"[i]);
  sets.forEach((g, i) => {
    const f = g[0], P = facePoints(b, f), n = D.length && D.find((d) => along(d.n, f.ax.n))?.n, up = n || f.ax.n, top = P.reduce((m, p) => (dot(sub(p, m), up) > 0 ? p : m)), c = plus(f.ax.o, f.ax.n, dot(sub(top, f.ax.o), f.ax.n));
    const w = unit(plus(offAxis(sub(c, mid).map((x, k) => x + f.ax.o[k] + 1e-6 * (k + 1)), f.ax), up, 0.9)), at = plus(c, w, f.r + far * (1 + 0.35 * (i % 3)));
    out.push({ k: "dia", refs: g.map(refOf), v: 2 * f.r, at, ...(g.length > 1 ? { pre: `${g.length}× ` } : {}) });
    if (D.length === 3 && n) out.push({ k: "gtol", refs: g.map(refOf), on: plus(c, unit(offAxis(at, f.ax)), f.r), at: plus(at, up, far * 0.8), rows: [{ c: "⌖", v: `Ø${tol}`, d: R }] });
    // places are exact: the position tolerance above says how far a hole may be off
    if (D.length === 3 && n) for (const h of g) D.filter((d) => !along(d.n, h.ax.n)).forEach((d) => {
      const t = Math.abs(dot(sub(h.ax.o, d.f.fr.o), d.n)), key = `${d.f.f}|${t.toFixed(4)}`;
      if (t < 1e-6 || seen.has(key) || seen.size >= 12) return;
      seen.add(key);
      const other = D.find((x) => x !== d && !along(x.n, h.ax.n)), row = [...seen].filter((s) => s.startsWith(`${d.f.f}|`)).length, base = plus(h.ax.o, h.ax.n, dot(sub(c, h.ax.o), h.ax.n)), lift = reach(other.n) + far * (0.55 + 0.4 * row) - dot(sub(base, mid), other.n);
      out.push({ k: "dist", refs: [refOf(d.f), refOf(h)], v: t, tol: { t: "ted" }, at: plus(plus(base, d.n, t / 2), other.n, lift) });
    });
  });
  return out;
}
