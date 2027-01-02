// What the technical drawing of any part must say, read from its computed shape: the views it needs, its sizes, holes and radii.
// The result is a spec as in machparts.js, which autodraw.js puts on paper. Pure functions.
//   bodies: computed bodies with their faces, threads: rows of the server (threads.py)
import { along, cross, dot, facePoints, hollow, holeOf, fullRound, len, near, offAxis, plus, sameAxis, sub, unit } from "./bodyfaces";
import { threadText } from "./threadnotes";
import { word } from "@/i18n";

const num = (v) => String(+(+v).toFixed(2)).replace(".", ","), minus = (a) => a.map((c) => 0 - c), EPS = 0.02;
const spread = (L) => [Math.min(...L), Math.max(...L)], same = (a, b, t = EPS) => Math.abs(a - b) < t;
const MAX_LEVELS = 9, MAX_PLACES = 8, MAX_KINDS = 8;

function facesOf(bodies) {
  return bodies.filter((b) => b.solid !== false && b.faces?.length).flatMap((b) => b.faces.map((f) => {
    const P = (i) => { const k = b.indices[i] * 3; return [b.positions[k], b.positions[k + 1], b.positions[k + 2]]; }; let area = 0;
    for (let i = f.s; i < f.s + f.c; i += 3) area += len(cross(sub(P(i + 1), P(i)), sub(P(i + 2), P(i)))) / 2;
    return { b, f, t: f.t, r: f.r, ax: f.ax && { o: f.ax.o, n: unit(f.ax.n) }, n: f.fr && unit(f.fr.n), pts: facePoints(b, f), area };
  }));
}
// How far the part reaches in a direction; the computed shape is made of flat pieces, so round faces are asked for the exact place
function reachOf(F, P, d) {
  const [a, b] = spread(P.map((p) => dot(p, d))), ends = [[], []];
  for (const q of F) if (q.r && (q.t === "sphere" || (q.t === "cylinder" && Math.abs(dot(q.ax.n, d)) < 1e-6))) { const c = dot(q.ax.o, d); ends[0].push(c - q.r); ends[1].push(c + q.r); }
  const fit = (v, L, k) => { const s = L.filter((e) => k * (e - v) >= -1e-6 && Math.abs(e - v) < 0.02 + Math.abs(b - a) * 4e-3); return s.length ? s.reduce((m, e) => (Math.abs(e - v) < Math.abs(m - v) ? e : m)) : v; };
  return [fit(a, ends[0], -1), fit(b, ends[1], 1)];
}
const pointsOf = (bodies) => bodies.flatMap((b) => { const L = []; for (let i = 0; i < b.positions.length; i += 3) L.push([b.positions[i], b.positions[i + 1], b.positions[i + 2]]); return L; });

// ---------- holes ----------
// Every hole with its steps: { o: a point on the axis at the opening, n: out of the opening, r: the smallest radius, steps, cones, blind, deep, text, row }
function readHoles(F, threads) {
  const out = [], seen = new Set();
  for (const b of new Set(F.map((q) => q.b))) for (const f of b.faces.filter((q) => q.t === "cylinder" && hollow(b, q) && fullRound(b, q))) { // two blind holes may share one axis
    if (seen.has(f)) continue;
    const S = holeOf(b, f); S.forEach((q) => seen.add(q));
    const o = f.ax.o, n = unit(f.ax.n), at = (q) => spread(facePoints(b, q).map((p) => dot(sub(p, o), n))), far = (q) => spread(facePoints(b, q).map((p) => len(offAxis(p, { o, n }))));
    const cyl = S.filter((q) => q.t === "cylinder").map((q) => ({ r: q.r, t: at(q) })), cone = S.filter((q) => q.t === "cone").map((q) => ({ t: at(q), w: far(q) })), discs = S.filter((q) => q.t === "plane" && same(...far(q), 1e-3 + far(q)[1] * 0.02)), tip = cone.find((c) => c.w[0] < 1e-2 + c.w[1] * 0.02);
    const all = [...cyl, ...cone].map((c) => c.t), [lo, hi] = [Math.min(...all.map((t) => t[0])), Math.max(...all.map((t) => t[1]))], floor = tip ? (same(tip.t[0], lo) ? lo : hi) : discs.length ? at(discs[0])[0] : null, blind = floor != null;
    const wide = (end) => Math.max(0, ...cyl.filter((c) => same(c.t[end], end ? hi : lo)).map((c) => c.r), ...cone.filter((c) => c !== tip && same(c.t[end], end ? hi : lo)).map((c) => c.w[1]));
    const up = blind ? Math.abs(floor - lo) < Math.abs(floor - hi) : wide(1) >= wide(0), top = up ? hi : lo, deep = (t) => (up ? top - t[0] : t[1] - top), r = Math.min(...cyl.map((c) => c.r)), steps = [];
    // what widens again beyond the narrowest place belongs to the other end
    const slim = cyl.filter((c) => same(c.r, r, 1e-3)), beyond = (c) => !blind && c.r > r + 1e-3 && (up ? c.t[1] <= Math.min(...slim.map((q) => q.t[0])) + EPS : c.t[0] >= Math.max(...slim.map((q) => q.t[1])) - EPS), rear = cyl.filter(beyond).sort((a, c) => a.r - c.r);
    for (const c of cyl.filter((q) => !beyond(q))) { const s = steps.find((q) => same(q.r, c.r, 1e-3)); if (s) s.deep = Math.max(s.deep, deep(c.t)); else steps.push({ r: c.r, deep: deep(c.t) }); }
    steps.sort((a, c) => a.r - c.r);
    const cones = cone.filter((c) => c !== tip).map((c) => ({ r: c.w[1], low: c.w[0], a: (2 * Math.atan((c.w[1] - c.w[0]) / Math.max(1e-9, c.t[1] - c.t[0])) * 180) / Math.PI })), dir = up ? n : minus(n);
    const row = threads.find((q) => q.inner && along(unit(q.dir), n) && len(offAxis(q.o, { o, n })) < 1e-2);
    const behind = rear.map((c) => `Ø${num(2 * c.r)} × ${num(up ? c.t[1] - lo : hi - c.t[0])}`), ahead = steps.slice(1).map((s) => `Ø${num(2 * s.r)} × ${num(s.deep)}`), twice = behind.length > 0 && behind.join() === ahead.join();
    const rearWord = word("arka yüzden"), main = row ? threadText(row) : `Ø${num(2 * r)}${blind ? ` × ${num(steps[0].deep)}` : ""}`, more = [...steps.filter((s) => !row || s.r > row.major / 2 + EPS).slice(row ? 0 : 1).map((s) => `Ø${num(2 * s.r)} × ${num(s.deep)}`), ...cones.map((c) => `Ø${num(2 * c.r)} × ${num(c.a)}°`), ...(twice ? [] : behind.map((t) => `${rearWord} ${t}`))];
    out.push({ b, o: plus(o, n, top), n: dir, r, R: Math.max(...steps.map((s) => s.r), ...cones.map((c) => c.r)), blind, text: `${[main, ...more].join(" / ")}${twice ? ` (${word("iki uçta")})` : ""}`, plain: !row && !blind && !more.length, both: !blind && !more.length, ax: { o, n }, row, faces: S });
  }
  return out;
}
const groupBy = (L, key) => { const m = new Map(); for (const x of L) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k).push(x); } return [...m.values()]; };

// ---------- views ----------
const viewAt = (id, n, x, more) => ({ id, n, x, ...more }), onto = (V, p) => { const y = cross(V.n, V.x); return [dot(p, V.x), dot(p, y)]; };
// front looks against N with X to the right; the others follow in first or third angle
function viewSet(N, X, third) {
  const Y = cross(N, X);
  return { front: viewAt("front", N, X), flatSide: third ? viewAt("bottom", minus(Y), X, { at: "below" }) : viewAt("top", Y, X, { at: "below" }), side: third ? viewAt("right", X, minus(N), { at: "right" }) : viewAt("left", minus(X), N, { at: "right" }), iso: { id: "iso", n: plus(plus(N, minus(X)), Y), x: plus(X, N), hidden: false, at: "iso" } };
}

// The notes and places of holes that are seen along their axis in a view
function holesIn(V, H, spec, datum, { places = true, table = true } = {}) {
  if (!H.length) return;
  const at = (h) => onto(V, h.o), back = (h) => !h.both && dot(h.n, V.n) < 0, G = groupBy(H, (h) => `${h.text}|${back(h) ? 1 : 0}`), C = H.map(at), [cx, cy] = [0, 1].map((i) => C.reduce((s, c) => s + c[i], 0) / C.length);
  const uniq = (i) => C.map((c) => c[i]).sort((a, b) => a - b).filter((v, j, L) => !j || v - L[j - 1] > EPS), X = uniq(0), Y = uniq(1);
  const mark = (h) => { const c = at(h), a = Math.atan2(c[1] - cy, c[0] - cx) || 0.8, w = h.row ? h.row.major / 2 : h.R; return { c, ang: (a * 180) / Math.PI, p: [c[0] + w * Math.cos(a), c[1] + w * Math.sin(a)] }; };
  const end = (h) => (back(h) ? ` (${word("arka yüz")})` : "");
  // equal holes on one circle are told by the circle
  const rings = new Map();
  for (const L of G) {
    if (L.length < 3) continue;
    const P = L.map(at), c = [0, 1].map((i) => P.reduce((s, p) => s + p[i], 0) / P.length), R = P.map((p) => Math.hypot(p[0] - c[0], p[1] - c[1])), A = P.map((p) => Math.atan2(p[1] - c[1], p[0] - c[0])).sort((a, b) => a - b), step = A.map((a, i) => (i ? a - A[i - 1] : a + 2 * Math.PI - A[A.length - 1]));
    if (Math.max(...R) - Math.min(...R) < 0.03 && Math.max(...step) - Math.min(...step) < 0.01 && (spec.centres || []).some((q) => q.v === V.id && Math.hypot(q.c[0] - c[0], q.c[1] - c[1]) < EPS) && (L.length !== 4 || spec.round)) rings.set(L, { c, r: R[0] });
  }
  const loose = H.filter((h) => ![...rings.keys()].some((L) => L.includes(h)));
  if (table && places && (G.length > MAX_KINDS || X.length > MAX_PLACES || Y.length > MAX_PLACES)) {
    // too many for lines beside the view: letters at the holes and a table of their places
    const rows = []; G.sort((a, b) => b.length - a.length).forEach((L, i) => { const name = i < 26 ? String.fromCharCode(65 + i) : `A${String.fromCharCode(65 + (i % 26))}`; L.sort((a, b) => at(b)[1] - at(a)[1] || at(a)[0] - at(b)[0]).forEach((h, j) => { const c = at(h); rows.push([`${name}${j + 1}`, num(c[0] - datum[0]), num(c[1] - datum[1]), `${h.text}${end(h)}`]); spec.tags.push({ v: V.id, p: c, r: h.row ? h.row.major / 2 : h.R, text: `${name}${j + 1}` }); }); });
    spec.grids.push({ head: [word("Delik"), "X", "Y", word("Ölçü")], rows }); spec.notes.push("Delik yerleri ana görünüşün sol alt köşesinden ölçülür"); return;
  }
  for (const L of G) {
    const n = L.length > 1 ? `${L.length}× ` : "", h = L.reduce((a, b) => { const d = (q) => { const c = at(q); return Math.hypot(c[0] - cx, c[1] - cy); }; return d(b) > d(a) + 1e-6 ? b : a; }), m = mark(h), ring = rings.get(L);
    if (h.plain) spec.dims.push({ v: V.id, k: "dia", c: m.c, r: h.r, ang: m.ang, pre: n }); else spec.words.push({ v: V.id, p: m.p, text: `${n}${h.text}${end(h)}`, holes: L.map(at) });
    if (ring && !spec.pitch.some((q) => q.v === V.id && same(q.r, ring.r))) { spec.pitch.push({ v: V.id, ...ring }); spec.dims.push({ v: V.id, k: "dia", ...ring, ang: 215 }); }
  }
  if (!places) return;
  for (const i of [0, 1]) for (const v of i ? Y : X) {
    const c = loose.map(at).filter((q) => same(q[i], v)).sort((a, b) => a[1 - i] - b[1 - i])[0];
    if (c) level(spec, V.id, i, datum, v, c, -1);
  }
}
// A size from the datum edge to a place, once for each view and direction
function level(spec, v, i, datum, value, p, side, far) {
  const key = `${v}|${i}|${value.toFixed(2)}`; if (spec.told.has(key) || Math.abs(value - datum[i]) < EPS) return; spec.told.add(key);
  const b = [...p]; b[i] = value; const a = [...datum]; if (far && far[i] - value < value - datum[i]) a[i] = far[i]; spec.dims.push({ v, k: i ? "v" : "h", a, b, side });
}
const blank = (views, more) => ({ views, dims: [], words: [], pitch: [], notes: [], tags: [], grids: [], cuts: [], centres: [], told: new Set(), ...more });
const finished = (spec) => { const { told, centres, round, ...rest } = spec; return rest; };
const chamferWords = (spec, L) => groupBy(L, (c) => c.text).forEach((G) => spec.words.push({ v: G[0].v, p: G[0].p, text: `${G.length > 1 ? `${G.length}× ` : ""}${G[0].text}` }));

// ---------- a turned part ----------
function axisOf(F, P) {
  const total = F.reduce((s, q) => s + q.area, 0); let best = null;
  for (const q of F) {
    if (q.t !== "cylinder" || hollow(q.b, q.f) || !fullRound(q.b, q.f) || (best && sameAxis(best.ax, q.ax))) continue;
    const ax = q.ax, own = F.filter((w) => (w.ax && sameAxis(ax, w.ax)) || (w.t === "plane" && along(w.n, ax.n))).reduce((s, w) => s + w.area, 0);
    if (!best || own > best.own) best = { ax, own };
  }
  if (!best || best.own < total * 0.6) return null;
  const { ax } = best, u = unit(cross(ax.n, Math.abs(ax.n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0])), w = cross(ax.n, u), R = Math.max(...P.map((p) => len(offAxis(p, ax))));
  // as wide as round in every direction; a hexagon or a plate with a boss is not
  for (let i = 0; i < 12; i++) { const d = plus(u.map((v) => v * Math.cos((i * Math.PI) / 12)), w, Math.sin((i * Math.PI) / 12)), [a, b] = spread(P.map((p) => dot(sub(p, ax.o), d))); if (b - a < 1.94 * R) return null; }
  return { ax, R };
}
function turnedSpec(F, P, H, { ax, R }, third) {
  let X = ax.n; const on = (q) => q.ax && sameAxis(ax, q.ax), off = H.filter((h) => !sameAxis(ax, h.ax)), ends = off.filter((h) => along(h.ax.n, ax.n)), cross3 = off.filter((h) => Math.abs(dot(h.ax.n, ax.n)) < 1e-6);
  const flats = F.filter((q) => q.t === "plane" && Math.abs(dot(q.n, ax.n)) < 1e-6);
  // keyways and flats: a level surface beside the axis, with its two sides
  const seats = []; for (const q of flats) { const h = dot(sub(q.pts[0], ax.o), q.n), inner = h < 0, walls = flats.filter((w) => w !== q && Math.abs(dot(w.n, q.n)) < 1e-6 && near(q.b, q.f).includes(w.f)); if (!walls.length && inner) continue; if (walls.length === 1) continue; if (walls.length >= 2 || Math.abs(h) < R) seats.push({ q, h, inner, walls }); }
  const real = seats.filter((s) => s.walls.length || !seats.some((o) => o !== s && o.walls.some((w) => w === s.q))), lead = real.find((s) => s.walls.length) || real[0];
  const first = lead ? (lead.inner ? minus(lead.q.n) : lead.q.n) : cross3[0] ? cross3[0].n : ends[0] ? offAxis(ends[0].o, ax) : null, side0 = [0, 0, 1].map((v, i) => v - X[i] * X[2]), U0 = unit(first && len(first) > 1e-6 ? first : len(side0) > 0.1 ? side0 : [0, 1, 0].map((v, i) => v - X[i] * X[1]));
  const U = third && (cross3.length || (lead && !lead.inner)) ? minus(U0) : U0; // the view below shows the side that looks down in third angle
  // what opens on one end is seen from the left
  if (ends.length && ends.filter((h) => !h.both && dot(h.n, X) > 0).length > ends.filter((h) => !h.both && dot(h.n, X) < 0).length) X = minus(X);
  if (third) X = minus(X);
  const N = cross(X, U), S = viewSet(N, X, third), x = (p) => dot(p, X), o = onto(S.front, ax.o)[1], rad = (p) => len(offAxis(p, ax)), steps = (L) => { const out = []; for (const q of L) { const [a, b] = spread(q.pts.map(x)), s = out.find((w) => same(w.r, q.r, 1e-3) && a < w.b + EPS && b > w.a - EPS); if (s) { s.a = Math.min(s.a, a); s.b = Math.max(s.b, b); } else out.push({ a, b, r: q.r }); } return out.sort((p, q) => p.a - q.a || q.r - p.r); };
  const coax = F.filter(on), out = steps(coax.filter((q) => q.t === "cylinder" && !hollow(q.b, q.f) && fullRound(q.b, q.f))), bore = steps(coax.filter((q) => q.t === "cylinder" && hollow(q.b, q.f))), [x0, x1] = reachOf(F, P, X), L = x1 - x0;
  const cut = coax.some((q) => q.ax && hollow(q.b, q.f) && !q.pts.every((p, i, A) => Math.abs(x(p) - x(A[0])) < Math.max(3, R * 0.08) && rad(p) > 0.9 * R)), top = cross3.length || (lead && !lead.inner) ? { ...S.flatSide, hidden: false } : null, end = ends.length || lead?.inner || flats.filter((q) => !real.some((s) => s.q === q || s.walls.includes(q) || s.walls.some((w) => near(w.b, w.f).includes(q.f) && s.walls.length))).length > 1 ? { ...S.side, hidden: false } : null;
  const spec = blank([{ ...S.front, hidden: false, ...(cut ? { cut: [...ax.o] } : {}) }, ...(top ? [top] : []), ...(end ? [end] : []), S.iso], { round: 1 }), v = "front";
  if (end) spec.centres.push({ v: end.id, c: onto(end, ax.o) });
  const big = Math.max(...out.map((s) => s.r));
  // diameters: on the side they can be seen from, each one once
  const told = new Set(), dia = (s, list, inner) => { const key = `${inner ? "i" : "o"}${s.r.toFixed(3)}`; if (told.has(key)) return; told.add(key); const wider = (q) => (inner ? q.r >= s.r - 1e-6 : q.r <= s.r + 1e-6), left = list.filter((q) => q.a < s.a - EPS).every(wider) && (inner ? same(list[0].a, x0, L * 0.1 + 2) : true), right = !left && list.filter((q) => q.b > s.b + EPS).every(wider) && (inner ? same(Math.max(...list.map((q) => q.b)), x1, L * 0.1 + 2) : true), round2 = s.at != null && (same(s.at, x0) ? -1 : same(s.at, x1) ? 1 : 0), at = s.at != null ? s.at : left ? s.a : right ? s.b : (s.a + s.b) / 2; spec.dims.push({ v, k: "v", a: [at, o - s.r], b: [at, o + s.r], side: s.at != null ? round2 : left ? -1 : right ? 1 : 0, pre: "Ø", ...((s.at != null ? round2 : left || right) ? {} : { clear: 1 }) }); };
  out.forEach((s) => dia(s, out)); bore.forEach((s) => dia(s, bore, true));
  // shoulders and ends
  const walls = F.filter((q) => q.t === "plane" && along(q.n, ax.n)).map((q) => { const A = near(q.b, q.f).map((f) => F.find((w) => w.b === q.b && w.f === f)).filter((w) => w?.ax && sameAxis(w.ax, ax)), outer = A.some((w) => ["cylinder", "cone"].includes(w.t) && !hollow(w.b, w.f)) || !A.length || A.some((w) => w.t === "other" || w.t === "torus"); return { x: x(q.pts[0]), r: Math.max(...q.pts.map(rad)), low: Math.min(...q.pts.map(rad)), outer: outer || Math.max(...q.pts.map(rad)) > big * 0.98 }; });
  const chamfers = [], slopes = coax.filter((q) => q.t === "cone").map((q) => { const [a, b] = spread(q.pts.map(x)), [lo, hi] = spread(q.pts.map(rad)), inner = hollow(q.b, q.f); return { a, b, lo, hi, inner, mid: q.pts.length ? [(a + b) / 2, o + (lo + hi) / 2] : null, deg: (Math.atan((hi - lo) / Math.max(1e-9, b - a)) * 180) / Math.PI, tip: lo < 1e-2, rises: q.pts.some((p) => rad(p) > hi - 1e-3 && x(p) > (a + b) / 2) }; });
  for (const c of slopes) {
    if (c.tip) continue; const w = c.b - c.a;
    if (Math.min(w, c.hi - c.lo) <= Math.max(3, R * 0.08) && c.deg > 10 && c.deg < 80) { chamfers.push({ v, p: c.mid, text: `${num(w)}×${num(c.deg)}°`, inner: c.inner }); continue; }
    for (const [r, at] of [[c.lo, 0], [c.hi, 1]]) { const s = (c.inner ? bore : out).some((q) => same(q.r, r, 5e-3)); if (!s) dia({ r, a: c.a, b: c.b, at: at === (c.rises ? 1 : 0) ? c.b : c.a }, c.inner ? bore.length ? bore : [{ a: c.a, b: c.b, r }] : out, c.inner); walls.push({ x: c.a, r: c.hi, low: c.lo, outer: !c.inner }, { x: c.b, r: c.hi, low: c.lo, outer: !c.inner }); }
  }
  chamferWords(spec, chamfers.filter((c) => !c.inner || cut));
  const uniq = (Q) => Q.sort((a, b) => a.x - b.x).filter((q, i, A) => !i || q.x - A[i - 1].x > EPS), ow = uniq(walls.filter((w) => w.outer)), edge = (w, s) => [w.x, o + s * w.r];
  if (!ow.length || ow[0].x - x0 > EPS) ow.unshift({ x: x0, r: 0 }); if (x1 - ow[ow.length - 1].x > EPS) ow.push({ x: x1, r: 0 });
  // the longest step stays open, so that the chain is not closed
  if (ow.length > 2) { const gaps = ow.slice(1).map((w, i) => w.x - ow[i].x), open = gaps.indexOf(Math.max(...gaps)); gaps.forEach((g, i) => { if (i !== open) spec.dims.push({ v, k: "h", a: edge(ow[i], -1), b: edge(ow[i + 1], -1), side: -1 }); }); }
  spec.dims.push({ v, k: "h", a: edge(ow[0], -1), b: edge(ow[ow.length - 1], -1), side: -1 });
  for (const w of uniq(walls.filter((q) => !q.outer && !ow.some((z) => same(z.x, q.x))))) { const left = w.x - x0 <= x1 - w.x, e = left ? ow[0] : ow[ow.length - 1]; spec.dims.push({ v, k: "h", a: left ? edge(e, 1) : edge(w, 1), b: left ? edge(w, 1) : edge(e, 1), side: 1 }); }
  // a quarter round between two steps
  const quarter = (q) => { const [a, b] = spread(q.pts.map(x)), [c, d] = spread(q.pts.map(rad)), r = b - a; return Math.abs(r - (d - c)) < 0.02 * r + 0.01 && [[a, c], [a, d], [b, c], [b, d]].some(([s, t]) => q.pts.every((p) => Math.abs(Math.hypot(x(p) - s, rad(p) - t) - r) < 0.02 * r + 0.01)) ? r : null; }, rounds = new Map(F.filter((q) => q.t === "other").map((q) => [q, quarter(q)]));
  const balls = [...rounds].filter(([q, r]) => r && Math.min(...q.pts.map(rad)) < 1e-2).map(([q, r]) => { const [a, b] = spread(q.pts.map(x)), w = q.pts.reduce((m, p) => (rad(p) > rad(m) ? p : m)); rounds.delete(q); return { ...q, r, ax: { o: plus(ax.o, X, (Math.abs(x(w) - a) < Math.abs(x(w) - b) ? a : b) - x(ax.o)) } }; }), known = new Set(balls.map((q) => q.f));
  const fil = [...new Set([...rounds.values()].map((r) => (r ? num(r) : null)))];
  for (const G of groupBy([...F.filter((q) => q.t === "sphere" && len(offAxis(q.ax.o, ax)) < 1e-3), ...balls], (q) => `${q.r.toFixed(3)}|${x(q.ax.o).toFixed(2)}`)) { const c = [x(G[0].ax.o), o], m = G.flatMap((q) => q.pts).reduce((s, p, i, A) => s + x(p) / A.length, 0); spec.dims.push({ v, k: "rad", c, r: G[0].r, ang: m >= c[0] ? 40 : 140, pre: "S" }); }
  if (fil.some(Boolean)) spec.notes.push(`Kademe geçiş yarıçapları: ${fil.filter(Boolean).sort((a, b) => parseFloat(a.replace(",", ".")) - parseFloat(b.replace(",", "."))).map((r) => `R${r}`).join(", ")}`);
  let free = F.some((q) => q.t === "other" && !known.has(q.f) && !rounds.get(q));
  // holes beside the axis and across it
  if (end) holesIn(end, ends, spec, onto(end, ax.o), { table: false });
  if (top) { const Q = cross3.filter((h) => along(h.ax.n, top.n)), datum = [x0, onto(top, ax.o)[1]]; holesIn(top, Q, spec, datum, { table: false }); if (Q.length < cross3.length) free = true; }
  // keyways: width and depth in a section of their own, length and place from above
  const letters = "CDEFGH"; let k = 0;
  for (const s of real.filter((q) => !q.inner).slice(0, 4)) {
    const ends2 = near(s.q.b, s.q.f).map((f) => F.find((w) => w.b === s.q.b && w.f === f)).filter((w) => w?.t === "cylinder" && along(w.ax.n, s.q.n)).flatMap((w) => { const c = x(w.ax.o), mid = spread(w.pts.map(x)); return [mid[0] < c - w.r * 0.9 ? c - w.r : c, mid[1] > c + w.r * 0.9 ? c + w.r : c]; }), [a, b] = spread([...s.q.pts.map(x).filter((v) => !ends2.length || (v > Math.min(...ends2) && v < Math.max(...ends2))), ...s.walls.flatMap((w) => w.pts.map(x)), ...ends2]), m = (a + b) / 2, up = s.q.n, step = out.find((q) => q.a - EPS <= m && q.b + EPS >= m) || { r: R, a: x0 }, from = out.some((q) => q.b < step.a + EPS) ? step.a : x0, wide = s.walls.length ? spread(s.q.pts.map((p) => dot(sub(p, ax.o), cross(X, up)))) : null, own = spread(s.q.pts.map(x));
    if (real.slice(0, real.indexOf(s)).some((q) => !q.inner && same(spread(q.q.pts.map(x))[0], own[0]) && same(q.h, s.h) && !q.walls.length === !s.walls.length)) continue;
    const C = letters[k++], id = `k${C}`, V = viewAt(id, minus(X), cross(minus(X), minus(up)), {}), c = onto({ ...V }, ax.o), yy = onto(V, plus(ax.o, up))[1] > c[1] ? 1 : -1;
    spec.views.push({ ...V, cut: plus(ax.o, X, m - x(ax.o)), slice: 1, hidden: false, at: "free", label: `${C}-${C}` }); spec.cuts.push({ v, letter: C, p: [m, o - step.r - 2], q: [m, o + step.r + 2], flip: 1 });
    if (wide) spec.dims.push({ v: id, k: "h", a: [c[0] - (wide[1] - wide[0]) / 2, c[1] + yy * s.h], b: [c[0] + (wide[1] - wide[0]) / 2, c[1] + yy * s.h], side: yy });
    const e = [c[0] + (wide ? (wide[1] - wide[0]) / 2 : 0), c[1] + yy * s.h], f = [c[0], c[1] - yy * step.r]; spec.dims.push({ v: id, k: "v", a: yy > 0 ? f : e, b: yy > 0 ? e : f, side: 1 });
    if (top && along(up, top.n)) { const y = onto(top, ax.o)[1], half = wide ? (wide[1] - wide[0]) / 2 : 0; const [p, q] = spread([a, b]); spec.dims.push({ v: top.id, k: "h", a: [p, y + half], b: [q, y + half], side: 1 }); if (p - from > EPS) spec.dims.push({ v: top.id, k: "h", a: [from, y - step.r], b: [p, y], side: -1 }); }
  }
  if (end && lead?.inner) { const s = lead, W = s.walls.length >= 2 && spread(s.q.pts.map((p) => dot(sub(p, ax.o), cross(X, s.q.n)))), c = onto(end, ax.o), h = -s.h, r = bore.length ? Math.max(...bore.filter((q) => q.r < h).map((q) => q.r), 0) : 0; if (W && r) spec.dims.push({ v: end.id, k: "h", a: [c[0] - (W[1] - W[0]) / 2, c[1] + h], b: [c[0] + (W[1] - W[0]) / 2, c[1] + h], side: 1 }, { v: end.id, k: "v", a: [c[0], c[1] - r], b: [c[0] + (W[1] - W[0]) / 2, c[1] + h], side: 1 }); }
  const told3 = new Set([...H.flatMap((h) => h.faces), ...real.flatMap((s) => near(s.q.b, s.q.f))]); if (off.length > ends.length + cross3.length || F.some((q) => ["cylinder", "cone"].includes(q.t) && !on(q) && !told3.has(q.f))) free = true;
  return { spec, free };
}

// ---------- any other part ----------
const halfRound = (q) => { const c = q.pts.reduce((s, p) => plus(s, offAxis(p, q.ax), 1 / q.pts.length), [0, 0, 0]), l = len(c); return l > 1e-6 && Math.min(...q.pts.map((p) => dot(offAxis(p, q.ax), c) / l)) < 0.03 * q.r; };
function frameOf3(F, P, H) {
  const total = F.reduce((s, q) => s + q.area, 0), dirs = [];
  for (const q of F) { if (q.t !== "plane") continue; const d = dirs.find((w) => along(w.n, q.n)); if (d) { d.area += q.area; dot(d.n, q.n) > 0 ? (d.plus += q.area) : (d.minus += q.area); } else dirs.push({ n: q.n, area: q.area, plus: q.area, minus: 0 }); }
  for (const n of [[0, 0, 1], [0, 1, 0], [1, 0, 0]]) if (!dirs.length || (!dirs.some((d) => along(d.n, n)) && dirs.every((d) => d.area < total * 0.05))) dirs.push({ n, area: 1, plus: 1, minus: 0 });
  const thick = (n) => { const [a, b] = spread(P.map((p) => dot(p, n))); return b - a; }, slots = F.filter((q) => q.t === "cylinder" && hollow(q.b, q.f) && halfRound(q)), open2 = (n) => H.filter((h) => along(h.ax.n, n)).length + slots.filter((q) => along(q.ax.n, n)).length / 2, most = Math.max(1, ...dirs.map((d) => open2(d.n))), wide = Math.max(...dirs.map((d) => d.area));
  const score = (d) => d.area / wide + (0.8 * open2(d.n)) / most, N0 = [...dirs].sort((a, b) => score(b) - score(a))[0], open = H.filter((h) => !h.both && along(h.ax.n, N0.n)), kinds = (k) => new Set(open.filter((h) => k * dot(h.n, N0.n) > 0).map((h) => h.text)).size;
  // the side with more to be seen: steps and slopes that face it, and the kinds of holes that open there
  const floors = new Set(H.flatMap((h) => h.faces)), shows = (n) => new Set(F.filter((q) => !floors.has(q.f) && q.t === "plane" && dot(q.n, n) > 0.05).map((q) => `${along(q.n, n) ? 1 : 0}|${dot(q.pts[0], n).toFixed(1)}`)).size, more = 1.5 * (shows(N0.n) - shows(minus(N0.n))) + kinds(1) - kinds(-1);
  const N = (more || N0.plus - N0.minus * 1.0001) >= 0 ? N0.n : minus(N0.n), side = dirs.filter((d) => Math.abs(dot(d.n, N)) < 1e-6).sort((a, b) => b.area - a.area)[0];
  let X = side ? side.n : unit(cross(N, Math.abs(N[2]) < 0.9 ? [0, 0, 1] : [0, 1, 0])); if (!side) X = unit(cross(X, N));
  const Y = cross(N, X); if (thick(Y) > thick(X) * 1.02) X = Y;
  // upright and to the right as in the model, as far as that is possible
  const big = X.reduce((m, v, i) => (Math.abs(v) > Math.abs(X[m]) + 1e-9 ? i : m), 0); if (X[big] < 0) X = minus(X);
  return { N, X };
}
function blockSpec(F, P, H, third) {
  let { N, X } = frameOf3(F, P, H); const beside = H.filter((h) => !along(h.ax.n, N));
  // turned half round when more holes open at the far sides then
  const seen = (x) => { const S = viewSet(N, x, third); return beside.filter((h) => h.both || [S.flatSide, S.side].some((V) => dot(h.n, V.n) > 0.999)).length; }; if (seen(minus(X)) > seen(X)) X = minus(X);
  const S = viewSet(N, X, third), Y = cross(N, X), B = [X, Y, N].map((d) => reachOf(F, P, d)), size = B.map(([a, b]) => b - a), total = F.reduce((s, q) => s + q.area, 0), v = "front";
  const axes = [X, Y, N], planes = F.filter((q) => q.t === "plane"), inHole = new Set(H.flatMap((h) => h.faces)), levels = [[], [], []], chamfers = [], tilted = []; let free = F.filter((q) => q.t === "other").reduce((s, q) => s + q.area, 0) > 0.01 * total;
  // the sides of a slot are told by its round ends, those of a hexagon by their distance
  const ends = F.filter((q) => q.t === "cylinder" && hollow(q.b, q.f) && halfRound(q) && !inHole.has(q.f)), slotSide = (q) => ends.some((e) => e.b === q.b && Math.abs(dot(e.ax.n, q.n)) < 1e-6 && same(Math.abs(dot(sub(q.pts[0], e.ax.o), q.n)), e.r, 5e-3) && near(e.b, e.f).includes(q.f));
  const middle = [0, 0, 0].map((_, i) => axes.reduce((s, d, k) => s + (d[i] * (B[k][0] + B[k][1])) / 2, 0)), hex = axes.map((d) => { const L = planes.filter((q) => Math.abs(dot(q.n, d)) < 1e-6 && !inHole.has(q.f)), D = L.map((q) => dot(sub(q.pts[0], middle), q.n)); return [6, 8].includes(L.length) && D.every((v) => same(v, D[0], 5e-3)) ? new Set(L) : null; });
  for (const q of planes) {
    if (slotSide(q) || hex.some((L) => L?.has(q) && !axes.some((d) => along(d, q.n)))) continue;
    if (inHole.has(q.f)) continue; const i = axes.findIndex((d) => along(d, q.n));
    if (i >= 0) { levels[i].push({ at: dot(q.pts[0], axes[i]), area: q.area, q }); continue; }
    const j = axes.findIndex((d) => Math.abs(dot(d, q.n)) < 1e-6); if (j < 0) { free = true; continue; }
    const [a, b] = [0, 1, 2].filter((k) => k !== j), [pa, pb] = [a, b].map((k) => spread(q.pts.map((p) => dot(p, axes[k])))), c = [pa[1] - pa[0], pb[1] - pb[0]];
    if (same(c[0], c[1], 5e-3) && c[0] <= Math.max(5, Math.min(...size) * 0.1)) chamfers.push({ j, text: `${num(c[0])}×45°`, q }); else tilted.push({ j, a, b, pa, pb, q });
  }
  const inner = levels[2].filter((l) => !same(l.at, B[2][0]) && !same(l.at, B[2][1])), slabby = size[2] < 0.35 * Math.min(size[0], size[1]), wants = (V) => beside.some((h) => along(h.ax.n, V.n)), lying = size[0] >= size[1] * 0.9;
  const two = { flat: lying, side: !lying }; if (wants(S.flatSide)) two.flat = true; if (wants(S.side)) two.side = true; if ((inner.length || tilted.some((t) => t.j < 2) || !slabby) && !(slabby && !inner.length)) two.flat = two.side = true;
  const spec = blank([S.front, ...(two.flat ? [S.flatSide] : []), ...(two.side ? [S.side] : []), S.iso], {}), views = spec.views.slice(0, -1);
  for (const q of F) if (q.ax) for (const V of views) if (along(q.ax.n, V.n) && ["cylinder", "cone"].includes(q.t)) spec.centres.push({ v: V.id, c: onto(V, q.ax.o) });
  const box = Object.fromEntries(views.map((V) => { const y = cross(V.n, V.x); return [V.id, [reachOf(F, P, V.x), reachOf(F, P, y)]]; })), datum = (V) => box[V.id].map((b) => b[0]);
  // where a size along one of the three directions of the part stands: [view, 0 across or 1 upwards, turned round]
  const homes = axes.map((d) => views.flatMap((V) => [V.x, cross(V.n, V.x)].flatMap((w, i) => (along(w, d) ? [[V, i, dot(w, d) < 0]] : [])))), home = (k) => homes[k][0], whole = [home(0), home(1), homes[2][0]];
  whole.forEach((h, k) => { if (!h) return; const [V, i] = h, [b0, b1] = [box[V.id][0], box[V.id][1]], a = [b0[0], b1[0]], b = [...a]; b[i] = box[V.id][i][1]; spec.told.add(`${V.id}|${i}|${b[i].toFixed(2)}`); spec.dims.push({ v: V.id, k: i ? "v" : "h", a, b, side: k === 2 && i === 0 ? 1 : -1 }); });
  const put = (k, value, pts, area) => { const h = homes[k].find(([V]) => V.id !== v) && k < 2 && pts.deep ? homes[k].find(([V]) => V.id !== v) : home(k); if (!h) { free = true; return; } const [V, i, neg] = h, at = neg ? -value : value, q = pts.L.map((p) => onto(V, p)), mid = (box[V.id][1 - i][0] + box[V.id][1 - i][1]) / 2, m = q.reduce((s, p) => s + p[1 - i], 0) / q.length, side = k === 2 ? 1 : m > mid + 1e-6 ? 1 : -1, p = q.reduce((a, b) => (side * b[1 - i] > side * a[1 - i] ? b : a)); found[k].push({ V, i, at, p, side, area }); }, found = [[], [], []];
  levels.forEach((L, k) => groupBy(L, (l) => l.at.toFixed(2)).forEach((G) => { if (B[k].some((e) => same(e, G[0].at))) return; put(k, G[0].at, { L: G.flatMap((g) => g.q.pts) }, G.reduce((s, g) => s + g.area, 0)); }));
  for (const t of tilted) for (const [k, L] of [[t.a, t.pa], [t.b, t.pb]]) for (const e of L) if (!B[k].some((w) => same(w, e))) put(k, e, { L: t.q.pts.filter((p) => same(dot(p, axes[k]), e)) }, t.q.area);
  // rounded ends of slots are placed by their middle, other roundings only have a radius
  const arcs = F.filter((q) => q.t === "cylinder" && !inHole.has(q.f) && !fullRound(q.b, q.f)), bosses = F.filter((q) => q.t === "cylinder" && !inHole.has(q.f) && !hollow(q.b, q.f) && fullRound(q.b, q.f));
  for (const G of groupBy(arcs, (q) => `${q.r.toFixed(2)}|${hollow(q.b, q.f) ? 1 : 0}|${axes.findIndex((d) => along(d, q.ax.n))}`)) {
    const V = views.find((w) => along(w.n, G[0].ax.n)); if (!V) { free ||= G.some((q) => q.area > total * 0.01); if (!free) spec.notes.push(`Belirtilmeyen yuvarlatmalar R${num(G[0].r)}`); continue; }
    const turn = (q) => { const c = onto(V, q.ax.o), D = q.pts.map((p) => { const z = onto(V, p); return [z[0] - c[0], z[1] - c[1]]; }), m = D.reduce((s, d) => [s[0] + d[0], s[1] + d[1]], [0, 0]), l = Math.hypot(...m) || 1, u = [m[0] / l, m[1] / l]; return { c, u, half: halfRound(q) }; }, T = G.map(turn), t = T[0], sites = new Set(T.map(({ c, u }) => [...c, ...u].map((z) => z.toFixed(1)).join()));
    spec.dims.push({ v: V.id, k: "rad", c: t.c, r: G[0].r, ang: (Math.atan2(t.u[1], t.u[0]) * 180) / Math.PI, pre: sites.size > 1 ? `${sites.size}× ` : "" });
    if (hollow(G[0].b, G[0].f)) T.filter((q) => q.half).forEach((q) => { for (const i of [0, 1]) { const k = axes.findIndex((d) => along(d, i ? cross(V.n, V.x) : V.x)); if (found[k]) found[k].push({ V, i, at: q.c[i], p: q.c, side: -1, area: total }); } });
  }
  for (const G of groupBy(bosses, (q) => `${q.r.toFixed(2)}|${axes.findIndex((d) => along(d, q.ax.n))}`)) {
    const V = views.find((w) => along(w.n, G[0].ax.n)); if (!V) { free = true; continue; } const C = groupBy(G.map((q) => onto(V, q.ax.o)), (c) => c.map((z) => z.toFixed(1)).join()).map((L) => L[0]);
    spec.dims.push({ v: V.id, k: "dia", c: C[0], r: G[0].r, ang: 40, pre: C.length > 1 ? `${C.length}× ` : "" });
    for (const c of C) for (const i of [0, 1]) { if (C.length === 1 && hex.some(Boolean)) continue; const k = axes.findIndex((d) => along(d, i ? cross(V.n, V.x) : V.x)); if (found[k]) found[k].push({ V, i, at: c[i], p: c, side: -1, area: total }); }
  }
  chamferWords(spec, chamfers.flatMap((c) => { const V = views.find((w) => along(w.n, axes[c.j])); return V ? [{ v: V.id, text: c.text, p: onto(V, c.q.pts.reduce((s, p) => plus(s, p, 1 / c.q.pts.length), [0, 0, 0])) }] : []; }));
  let left = 0; for (const [k, L] of found.entries()) { const G = groupBy(L, (q) => `${q.V.id}|${q.i}|${q.at.toFixed(2)}`).map((q) => q.reduce((a, b) => (b.area > a.area ? b : a))).sort((a, b) => b.area - a.area); left += Math.max(0, G.length - MAX_LEVELS); G.slice(0, MAX_LEVELS).forEach((q) => level(spec, q.V.id, q.i, datum(q.V), q.at, q.p, q.side, k === 2 ? box[q.V.id].map((w) => w[1]) : null)); }
  for (const V of views) holesIn(V, H.filter((h) => along(h.ax.n, V.n)), spec, datum(V), { table: V === S.front });
  if (H.some((h) => !views.some((V) => along(h.ax.n, V.n)))) free = true;
  return { spec, free: free || left > 0 || F.some((q) => q.t === "sphere") };
}

// → { spec, free: surfaces are left that the drawing gives no size for }
export function partSpec(bodies, { threads = [], third = false } = {}) {
  const S = bodies.filter((b) => b.solid !== false), F = facesOf(S), P = pointsOf(S); if (!F.length) throw new Error("Parçada katı gövde yok");
  const H = readHoles(F, threads), turned = S.length === 1 && axisOf(F, P), { spec, free } = turned ? turnedSpec(F, P, H, turned, third) : blockSpec(F, P, H, third);
  if (free) spec.notes.push("Ölçüsü yazılmayan yüzeyler 3B modele göredir");
  return { spec: finished(spec), free };
}
