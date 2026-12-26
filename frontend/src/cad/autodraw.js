// Technical drawings made by themselves: from what a part must say (machparts.js) and its projected views to a sheet with sizes,
// limits and fits, geometrical tolerances, datums, surface texture, section marks, tables and notes, none on top of another.
// Pure functions. Lengths are millimetres on paper; the origin of a view is where the origin of the part is seen.
import { add, boxOf, mul, transform, uid } from "./geom";
import { dimGeom, parseTol } from "./dims";
import { inRows } from "./quickdim";
import { SCALES, sheetGeom, titleBlock } from "./sheet";
import { annoGeom } from "./symbols";
import { textWidth } from "./font";
import { VIEW_NAMES, viewEntities, viewSym } from "./views";

const EMPTY = [Infinity, Infinity, -Infinity, -Infinity], grow = (b, c) => [Math.min(b[0], c[0]), Math.min(b[1], c[1]), Math.max(b[2], c[2]), Math.max(b[3], c[3])], shift = (b, o) => [b[0] + o[0], b[1] + o[1], b[2] + o[0], b[3] + o[1]];
const hit = (a, b, m = 0) => a[0] < b[2] + m && b[0] < a[2] + m && a[1] < b[3] + m && b[1] < a[3] + m, ptsBox = (P) => P.reduce((b, p) => grow(b, [p[0], p[1], p[0], p[1]]), EMPTY);
export const requests = (spec) => spec.views.map((v) => ({ id: v.id, n: v.n, x: v.x, cut: v.cut, hidden: v.hidden !== false, slice: v.slice, whole: v.whole, ...(v.spots ? { spots: true } : {}) }));

// ---------- what is taken on the paper ----------
const CELL = 1.5, OUT = 1, DIM = 2, TXT = 4, CUT = 8;
function field(box, room = 90) {
  const x0 = box[0] - room, y0 = box[1] - room, nx = Math.ceil((box[2] - box[0] + 2 * room) / CELL), ny = Math.ceil((box[3] - box[1] + 2 * room) / CELL), G = new Uint8Array(nx * ny), at = (x, y) => { const i = Math.floor((x - x0) / CELL), j = Math.floor((y - y0) / CELL); return i < 0 || j < 0 || i >= nx || j >= ny ? -1 : j * nx + i; };
  const walk = (a, b, f) => { const n = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / (CELL * 0.8))); let last = -1; for (let i = 0; i <= n; i++) { const c = at(a[0] + ((b[0] - a[0]) * i) / n, a[1] + ((b[1] - a[1]) * i) / n); if (c >= 0 && c !== last) f(c); last = c; } };
  const cells = (b, f) => { const i0 = Math.max(0, Math.floor((b[0] - x0) / CELL)), i1 = Math.min(nx - 1, Math.floor((b[2] - x0) / CELL)), j0 = Math.max(0, Math.floor((b[1] - y0) / CELL)), j1 = Math.min(ny - 1, Math.floor((b[3] - y0) / CELL)); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) f(j * nx + i); };
  return {
    line: (a, b, bit) => walk(a, b, (c) => { G[c] |= bit; }), box: (b, bit) => cells(b, (c) => { G[c] |= bit; }),
    boxCost: (b) => { let s = 0; cells(b, (c) => { const g = G[c]; if (g) s += g & TXT ? 60 : g & DIM ? 14 : g & OUT ? 9 : 1.5; }); return s; },
    lineCost: (a, b) => { let s = 0; walk(a, b, (c) => { const g = G[c]; if (g) s += g & TXT ? 40 : g & DIM ? 2.5 : g & OUT ? 0.6 : 0.4; }); return s; },
    // the hatched areas of a section, row by row
    fill: (loops) => { const b = ptsBox(loops.flat()); for (let y = b[1] + CELL / 2; y < b[3]; y += CELL) { const X = loops.flatMap((l) => l.flatMap((p, i) => { const q = l[(i + 1) % l.length]; return (p[1] > y) !== (q[1] > y) ? [p[0] + ((y - p[1]) / (q[1] - p[1])) * (q[0] - p[0])] : []; })).sort((p, q) => p - q); for (let i = 0; i + 1 < X.length; i += 2) walk([X[i], y], [X[i + 1], y], (c) => { G[c] |= CUT; }); } },
  };
}
const curvePts = (s) => { if (s.t === "line") return [s.p1, s.p2]; if (s.t === "poly") return s.pts; const a0 = s.a0 || 0, w = s.t === "arc" ? (((s.a1 - a0) % (2 * Math.PI)) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI : 2 * Math.PI, n = 24; return Array.from({ length: n + 1 }, (_, i) => [s.c[0] + s.r * Math.cos(a0 + (w * i) / n), s.c[1] + s.r * Math.sin(a0 + (w * i) / n)]); };
const textBox = (t) => { const w = textWidth(t.s, t.h), u = [Math.cos(t.rot || 0), Math.sin(t.rot || 0)], n = [-u[1], u[0]]; return ptsBox([[0, -0.2], [1, -0.2], [0, 1.1], [1, 1.1]].map(([a, b]) => add(t.p, add(mul(u, a * w), mul(n, b * t.h))))); };

// ---------- one view with everything on it ----------
// L: the view, got: its projection, k: scale, T: height of letters. → { ents, box }, relative to the origin of the view
function annotate(spec, L, got, k, T) {
  const id = L.id, P = (p) => mul(p, k), body = got.bbox.map((v) => v * k), F = field(body), ents = [], mine = (X) => (X || []).filter((q) => q.v === id), base = { anno: true, th: T, layer: "Ölçü", color: "BYLAYER" }, names = {};
  let box = [...body];
  for (const s of [...got.visible, ...got.hidden]) { const Q = curvePts(s); for (let i = 1; i < Q.length; i++) F.line(P(Q[i - 1]), P(Q[i]), OUT); }
  got.hatches.forEach((L0) => F.fill(L0.map((l) => l.map(P))));
  const take = (e, own) => { const g = annoGeom(e); g.texts.forEach((t) => { const b = textBox(t); F.box(b, TXT); box = grow(box, b); }); g.lines.forEach((l) => { for (let i = 1; i < l.length; i++) F.line(l[i - 1], l[i], DIM); box = grow(box, ptsBox(l)); }); if (own) { F.box(own, TXT); box = grow(box, own); } ents.push(e); return e; };
  const tolOf = (t) => (typeof t === "string" ? parseTol(t) : t) || undefined;
  // sizes in rows beside the view, the short ones next to it
  const D = mine(spec.dims), vs = k, near = (kind) => (kind === "h" && mine(spec.cuts).length ? 17 : 8), gap = Math.max(7, 2.8 * T);
  const make = (d, off) => ({ ...base, id: uid(), type: "dim", vs, kind: "linear", rotated: d.k, p1: P(d.a), p2: P(d.b), off, ...(d.tol ? { tol: tolOf(d.tol) } : {}), ...(d.pre ? { pre: d.pre } : {}), ...(d.text ? { text: d.text } : {}), ...(d.suf ? { suf: d.suf } : {}), nm: d.name });
  for (const kind of ["h", "v"]) for (const side of [-1, 1]) {
    const i = kind === "h" ? 1 : 0, edge = side > 0 ? body[i + 2] : body[i], off = edge + side * near(kind), G = D.filter((d) => d.k === kind && d.side === side).map((d) => make(d, i ? [0, off] : [off, 0])).filter((d) => Math.abs(d.p1[1 - i] - d.p2[1 - i]) > 1e-6);
    inRows(G, 1 - i, side, gap, [], (d) => Math.abs(d.p2[1 - i] - d.p1[1 - i])).forEach((d) => { const { nm, ...e } = d; take(e); if (nm) names[nm] = e; });
  }
  // sizes inside the view stand where they disturb least
  for (const d of D.filter((q) => (q.k === "h" || q.k === "v") && !q.side)) {
    const i = d.k === "h" ? 1 : 0, c0 = P(d.a)[i], best = [0, 4, -4, 8, -8, 12, -12, 18, -18, 24, -24].map((s) => { const { nm, ...e } = make(d, i ? [0, c0 + s] : [c0 + s, 0]), g = annoGeom(e); return { e, nm, cost: g.texts.reduce((q, t) => q + F.boxCost(textBox(t)), 0) + g.lines.reduce((q, l) => q + F.lineCost(l[0], l[1]), 0) + Math.abs(s) * 0.5 }; }).reduce((a, b) => (b.cost < a.cost ? b : a));
    take(best.e); if (best.nm) names[best.nm] = best.e;
  }
  // datums: on the line of a size for an axis, else on the surface; the frame lies beyond the view
  const tail = (e) => { const [a, b] = dimGeom(e).dl, up = e.rotated === "v", lo = up ? (a[1] < b[1] ? a : b) : a[0] < b[0] ? a : b; return { p: lo, dir: up ? [0, -1] : [-1, 0] }; };
  for (const d of mine(spec.datums)) {
    const src = d.on ? names[d.on] && tail(names[d.on]) : { p: P(d.p), dir: d.dir }; if (!src) continue;
    const best = Array.from({ length: 28 }, (_, n) => 5 + 2 * n).map((s) => { const q = add(src.p, mul(src.dir, s)), c = add(q, mul(src.dir, T)), b = [c[0] - T * 1.2, c[1] - T * 1.2, c[0] + T * 1.2, c[1] + T * 1.2]; return { q, b, cost: F.boxCost(b) + F.lineCost(add(src.p, mul(src.dir, 3)), q) + s * 0.8 + (hit(b, body) ? 60 : 0) }; }).reduce((a, b) => (b.cost < a.cost ? b : a));
    take({ ...base, id: uid(), type: "sym", kind: "datum", letter: d.letter, p: src.p, q: best.q, vs }, best.b);
  }
  // cutting planes of the sections
  for (const c of mine(spec.cuts)) { const x = P(c.p)[0], lo = Math.min(P(c.p)[1], body[1]) - 5, hi = Math.max(P(c.q)[1], body[3]) + 5; take({ ...base, id: uid(), type: "sym", kind: "cut", letter: c.letter, p: [x, lo], q: [x, hi], flip: !!c.flip, vs }); }
  // round holes: the size on a line that leaves the view
  for (const d of D.filter((q) => q.k === "dia")) {
    const c = P(d.c), r = d.r * k, best = []; for (const da of [0, 15, -15, 30, -30, 50, -50, 75, -75, 100, 180]) for (const far of [6, 10, 15, 22, 30, 40, 52]) { const a = ((d.ang + da) * Math.PI) / 180, off = add(c, [(r + far) * Math.cos(a), (r + far) * Math.sin(a)]), e = { ...base, id: uid(), type: "dim", vs, kind: "diameter", c, r, off, ...(d.tol ? { tol: tolOf(d.tol) } : {}), ...(d.pre ? { pre: d.pre } : {}), ...(d.text ? { text: d.text } : {}) }, t = annoGeom(e).texts.map(textBox).reduce(grow, EMPTY); best.push({ e, cost: F.boxCost(t) + F.lineCost(add(c, mul([Math.cos(a), Math.sin(a)], r)), off) + far * 0.6 + Math.abs(da) * 0.1 + (hit(t, body) ? 25 : 0) }); }
    take(best.reduce((a, b) => (b.cost < a.cost ? b : a)).e);
  }
  // signs with a pointer: looked for around the place they point at
  const pointed = (e0, p, { inside = 0, right = 0, reach = 66, dir } = {}) => {
    const g = annoGeom({ ...e0, q: [0, 0], p: { balloon: [0, 0], weld: [-0.01, 0] }[e0.kind], vs }), b0 = [...g.lines.map(ptsBox), ...g.texts.map(textBox)].reduce(grow, EMPTY), pad = 1, W = b0[2] - b0[0]; let best = null;
    for (let x = -W - reach + 12; x <= reach; x += 4) for (let y = -reach; y <= reach; y += 4) {
      const q = [p[0] + x, p[1] + y], b = [b0[0] + q[0] - pad, b0[1] + q[1] - pad, b0[2] + q[0] + pad, b0[3] + q[1] + pad]; if (p[0] > b[0] - 1 && p[0] < b[2] + 1 && p[1] > b[1] - 2 && p[1] < b[3] + 2) continue; if (right && x < 6) continue;
      const a = [Math.min(Math.max(p[0], b[0]), b[2]), Math.min(Math.max(p[1], b[1]), b[3])], len = Math.hypot(a[0] - p[0], a[1] - p[1]); if (best && len * 0.9 >= best.cost) continue;
      const u = [(a[0] - p[0]) / (len || 1), (a[1] - p[1]) / (len || 1)], cost = len * 0.9 + (hit(b, body) ? 14 : 0) + F.boxCost(b) + F.lineCost(add(p, mul(u, Math.min(3, len))), a) + (Math.abs(u[1]) < 0.17 && !inside && !dir ? 4 : 0) + (dir && u[0] * dir[0] + u[1] * dir[1] < 0.35 ? 45 : 0) + (e0.kind === "surface" && p[1] > q[1] ? (p[0] > q[0] ? 40 : 12) : 0);
      if (!best || cost < best.cost) best = { q, b, cost };
    }
    return best && take({ ...base, ...e0, id: uid(), type: "sym", p, q: best.q, vs }, best.b);
  };
  const surfaceAt = (r) => { // on the line itself where there is room, else with a pointer
    const p = P(r.p), S = r.span ? Array.from({ length: 9 }, (_, i) => P([r.span[0] + ((r.span[1] - r.span[0]) * (i + 0.5)) / 9, r.p[1]])) : [p];
    if (!r.inside) for (const q of S) { const e = { ...base, id: uid(), type: "sym", kind: "surface", base: "mrr", a: r.a, p: q, rot: 0, vs }, g = annoGeom(e), b = [...g.lines.map(ptsBox), ...g.texts.map(textBox)].reduce(grow, EMPTY); b[1] += 1.2; const free = r.span ? b[2] < P([r.span[1], 0])[0] + 8 : 0; if (free && F.boxCost(b) < 1) return take(e, b); }
    return pointed({ kind: "surface", base: "mrr", a: r.a, anno: true, th: T, type: "sym" }, p, { dir: r.dir });
  };
  mine(spec.rough).filter((r) => r.span).forEach(surfaceAt);
  for (const t of mine(spec.tols)) { const e = t.on && names[t.on], p = e ? (() => { const [a, b] = dimGeom(e).dl; return e.rotated === "v" ? (a[1] < b[1] ? b : a) : a[0] < b[0] ? b : a; })() : P(t.p); pointed({ kind: "fcf", rows: t.rows, anno: true, th: T, type: "sym" }, p, { dir: e ? undefined : t.dir }); }
  mine(spec.rough).filter((r) => !r.span).forEach(surfaceAt);
  for (const w of mine(spec.welds)) pointed({ kind: "weld", weld: "fillet", side: "arrow", size: w.size, around: w.around, anno: true, th: T, type: "sym" }, P(w.p), { right: 1, reach: 90 });
  for (const b of mine(spec.marks)) pointed({ kind: "balloon", text: b.text, qty: b.qty, name: b.name, ref: b.ref, material: b.material, anno: true, th: T, type: "sym" }, P(b.p), { reach: 100 });
  // thin lines: roots of threads, circles through holes
  const more = [...mine(spec.thin).map((l) => ({ id: uid(), type: "line", layer: "0", color: "BYLAYER", lw: 0.18, p1: P(l.p), p2: P(l.q), vs })), ...mine(spec.pitch).map((c) => ({ id: uid(), type: "circle", layer: "Eksen", color: "BYLAYER", c: P(c.c), r: c.r * k, vs }))];
  const label = [(body[0] + body[2]) / 2, box[3] + 3];
  if (L.label) box = grow(box, [label[0] - 9, body[1], label[0] + 9, box[3] + 8]);
  return { ents: [...ents, ...more], box, label };
}

// What an assembly drawing says, with a balloon at each kind of part. ids: { key: [placed copies] } → { spec, list }
export function withBalloons(asm, parts, ids, got) {
  const marks = [], list = [];
  parts.forEach((p, i) => { const own = ids[p.key] || [], at = asm.views.filter((w) => w.at !== "iso").map((w) => [w.id, Object.entries(got[w.id]?.spots || {}).find(([id]) => own.includes(id.split("/")[0]))?.[1]]).find(([, q]) => q), row = [String(i + 1), String(own.length), p.name, p.std || "", p.text]; list.push(row); if (at) marks.push({ v: at[0], p: at[1], text: row[0], qty: row[1], name: row[2], ref: row[3], material: row[4] }); });
  return { spec: { ...asm, marks, dims: [...(asm.dims || []), ...(asm.fits || []).map((f) => ({ ...f, k: "v", side: 0 }))]}, list };
}

// ---------- the sheet ----------
const NOTE = 1.75; // height of a line of the notes in letters
const PAPER = [["A4", "portrait"], ["A3", "landscape"], ["A2", "landscape"], ["A1", "landscape"], ["A0", "landscape"]];
function arrangeViews(spec, V) { // → origins of the views that hang together, first angle
  const o = {}, main = spec.views[0]; o[main.id] = [0, 0]; let right = V[main.id].box[2], low = V[main.id].box[1];
  for (const w of spec.views.slice(1)) {
    if (!V[w.id]) continue;
    const b = V[w.id].box;
    if (w.at === "right") { o[w.id] = [right + 8 - b[0], 0]; right = o[w.id][0] + b[2]; } else if (w.at === "below") { o[w.id] = [0, low - 8 - b[3]]; low = o[w.id][1] + b[1]; }
  }
  return o;
}
// The first free place of a box w × h in the area, looked for from a corner: "tr", "bl", "br"
function spot(w, h, area, taken, from) {
  const step = 4, nx = Math.floor((area[2] - area[0] - w) / step), ny = Math.floor((area[3] - area[1] - h) / step); let best = null;
  for (let i = 0; i <= nx; i++) for (let j = 0; j <= ny; j++) { const x = from.includes("r") ? area[2] - w - i * step : area[0] + i * step, y = from.includes("t") ? area[3] - h - j * step : area[1] + j * step, c = i + j; if (best && best.c <= c) continue; const b = [x, y, x + w, y + h]; if (!taken.some((t) => hit(b, t, 3))) best = { b, c }; }
  return best?.b;
}
function tryOut(o, sheet, k, T, notes) {
  const { spec, got } = o, g = sheetGeom(sheet), f = g.frame, tb = titleBlock(sheet), area = [f.x + 6, g.H - f.y - f.h + 6, f.x + f.w - 6, g.H - f.y - 6], title = [tb.x, g.H - tb.y - tb.h, tb.x + tb.w, g.H - tb.y], taken = [title], V = {};
  for (const w of spec.views) if (w.at !== "iso") { const b = got[w.id].bbox; if ((b[2] - b[0]) * k > f.w || (b[3] - b[1]) * k > f.h) return null; }
  for (const w of spec.views) if (w.at !== "iso") V[w.id] = o.cache[`${w.id}|${k}`] ||= annotate(spec, w, got[w.id], k, T);
  const org = arrangeViews(spec, V), all = Object.entries(org).map(([id, p]) => shift(V[id].box, p)).reduce(grow, EMPTY), w = all[2] - all[0], h = all[3] - all[1], ents = [], free = spec.views.filter((x) => x.at === "free");
  const list = o.list?.length ? { w: 180, h: (o.list.length + 1) * 7 } : null;
  if (list) { const b = [title[0] + title[2] - title[0] - 180, title[3], title[2], title[3] + list.h]; if (b[3] > area[3]) return null; taken.push(b); ents.push({ id: uid(), type: "table", anno: true, layer: "Ölçü", color: "BYLAYER", p: [b[0], b[3]], rows: o.list.length + 1, cols: 5, cw: 36, cws: [12, 14, 64, 50, 40], rh: 7, h: 2.5, cells: [...[...o.list].reverse(), ["Poz", "Adet", "Tanım", "Parça / standart no", "Malzeme"]] }); }
  const place = (centre) => {
    const X = centre ? (area[0] + area[2] - w) / 2 : area[0], Y = centre ? (Math.max(title[3], area[1]) + area[3] - h) / 2 : area[3] - h, L = centre ? [[X, Y], [area[0], (title[3] + area[3] - h) / 2], [area[0], area[3] - h]] : [[area[0], area[3] - h]];
    for (const [x, y] of L) { const b = [x, y, x + w, y + h]; if (b[0] >= area[0] - 1e-6 && b[1] >= area[1] - 1e-6 && b[2] <= area[2] + 1e-6 && b[3] <= area[3] + 1e-6 && !taken.some((t) => hit(b, t, 2))) return b; }
    return null;
  };
  for (const centre of [true, false]) {
    const b = place(centre); if (!b) continue;
    const T1 = [...taken, b], at = Object.fromEntries(Object.entries(org).map(([id, p]) => [id, [p[0] + b[0] - all[0], p[1] + b[1] - all[1]]])), own = {}, out = [...ents]; let ok = true;
    for (const v of free) { const q = V[v.id].box, s = spot(q[2] - q[0], q[3] - q[1], area, T1, "tr"); if (!s) { ok = false; break; } T1.push(s); at[v.id] = [s[0] - q[0], s[1] - q[1]]; }
    if (!ok) continue;
    if (spec.table?.length) { const cw = [Math.max(...spec.table.map((r) => textWidth(r[0], T))) + 4, Math.max(...spec.table.map((r) => textWidth(r[1], T))) + 4], s = spot(cw[0] + cw[1], spec.table.length * 6, area, T1, "tr"); if (!s) continue; T1.push(s); out.push({ id: uid(), type: "table", anno: true, layer: "Ölçü", color: "BYLAYER", p: [s[0], s[3]], rows: spec.table.length, cols: 2, cw: cw[0], cws: cw, rh: 6, h: T, cells: spec.table }); }
    if (notes.length) { const nw = Math.max(...notes.map((n) => textWidth(n, T))), nh = notes.length * T * NOTE, s = spot(nw, nh, area, T1, "bl"); if (!s) continue; T1.push(s); notes.forEach((n, i) => out.push({ id: uid(), type: "text", anno: true, layer: "Ölçü", color: "BYLAYER", p: [s[0], s[3] - (i + 1) * T * NOTE + T * 0.5], h: T, rot: 0, text: n })); }
    for (const v of spec.views.filter((x) => x.at === "iso")) { const q = got[v.id].bbox, s = SCALES.filter((x) => x <= k + 1e-9).slice(0, 5).map((x) => [x, spot((q[2] - q[0]) * x, (q[3] - q[1]) * x + 9, area, T1, "tr")]).find(([, r]) => r); if (s) { own[v.id] = s[0]; T1.push(s[1]); at[v.id] = [s[1][0] - q[0] * s[0], s[1][1] - q[1] * s[0]]; } }
    return { k, V, at, own, ents: out };
  }
  return null;
}

// The drawing of a part or an assembly.
//   o: { spec, got: { id: projection }, T, sheet: base settings, fields: title block, list: rows of the parts list, paper, scale, layers, src: what the views show (part or feats) }
// → { sheet, entities, scale }
export function compose(o) {
  const T = o.T || 2.5, S = { ...o, cache: {} }, main = o.got[o.spec.views[0].id].bbox, size = Math.max(main[2] - main[0], main[3] - main[1], 1e-6), wide = Math.max(1, Math.min(main[2] - main[0], main[3] - main[1])), notes = [...new Set(o.spec.notes || [])];
  let best = null;
  for (const [paper, orient] of PAPER.filter(([p]) => !o.paper || p === o.paper)) {
    if (o.list && best && size * best.k >= (paper === "A0" ? 90 : paper === "A1" ? 130 : 1e9)) break; // an assembly need not fill the largest sheets
    const L = SCALES.filter((s) => (o.scale ? s === o.scale : s <= 5 && s * size <= 700 && s * size >= 25)), sheet = { ...o.sheet, paper, orient: o.orient || orient };
    let got = null; for (const k of L) { got = tryOut(S, { ...sheet, scale: k }, k, T, notes); if (got) break; }
    if (!got) continue;
    if (!best || got.k > best.k) best = { ...got, sheet: { ...sheet, scale: got.k } };
    // large enough to be read, and the sizes of a slim part do not crowd
    if (got.k >= 1 ? size * got.k >= 50 || got.k >= 5 : size * got.k >= { A4: 90, A3: 140, A2: 200, A1: 300 }[paper] && wide * got.k >= Math.min(30, (size * got.k) / 6)) break;
  }
  if (!best) throw new Error("Çizim A0 kâğıda da sığmıyor");
  const entities = [];
  for (const w of o.spec.views) {
    const at = best.at[w.id]; if (!at) continue;
    const k = best.own[w.id] || best.k, v = o.got[w.id], id = uid("v"), iso = w.at === "iso";
    entities.push(...viewEntities(id, v, at, o.layers, 1, k, !iso), { th: T, layer: "Ölçü", color: "BYLAYER", ...viewSym(id, v, at, 1, { k, role: VIEW_NAMES[w.id] ? w.id : undefined, ...(w.cut ? { cut: w.cut } : {}), ...(w.slice ? { slice: true } : {}), ...(w.whole ? { whole: w.whole } : {}), ...(w.label ? { label: w.label } : {}), ...(iso && k !== best.k ? { label: "İzometrik", vs: k, of: "sheet" } : {}), hidden: w.hidden !== false, centers: !iso, ...o.src }), ...(w.label ? { q: add(at, best.V[w.id].label) } : {}) });
    if (best.V[w.id]) entities.push(...best.V[w.id].ents.map((e) => transform(e, [1, 0, 0, 1, ...at])));
  }
  return { sheet: { ...best.sheet, ...o.fields }, entities: [...entities, ...best.ents], scale: best.k };
}
// The same drawing at full size in the 2D drawing area: plain lines that can be changed freely. k: the scale it was arranged
// for, K: the scale of the whole drawing, which the size of letters goes by
export function toModel(entities, k, at = [0, 0], K = k) {
  const m = [1 / k, 0, 0, 1 / k, at[0], at[1]], P = (p) => [p[0] / k + at[0], p[1] / k + at[1]], f = K / k, sized = (e) => (e.anno && f !== 1 ? { ...e, ...Object.fromEntries(["h", "th", "cw", "rh", "scale"].filter((q) => e[q]).map((q) => [q, e[q] * f])), ...(e.cws ? { cws: e.cws.map((w) => w * f) } : {}) } : e);
  return entities.filter((e) => !(e.type === "sym" && e.kind === "view" && !e.label)).map(({ view, group, vs, ...e }) => {
    if (e.type === "sym" && e.kind === "view") return sized({ id: uid(), type: "text", anno: true, layer: "Ölçü", color: "BYLAYER", p: P(e.q), h: 3.5, rot: 0, text: e.label, align: "center" });
    return { ...sized(["text", "table"].includes(e.type) ? { ...e, p: P(e.p) } : { ...transform(e, m), ...(e.type === "hatch" ? { scale: e.scale } : {}) }), id: uid() };
  });
}
// What a drawing says, moved with its element: at is where the origin of the element stands in the model
export function shifted(spec, at) {
  if (!at.some(Boolean)) return spec;
  const dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], O = Object.fromEntries(spec.views.map((v) => { const n = v.n, l = Math.hypot(...n), lx = Math.hypot(...v.x); return [v.id, [dot(at, v.x) / lx, dot(at, cross(n, v.x)) / l / lx]]; }));
  const move = (e) => { const o = O[e.v]; if (!o) return e; const out = { ...e }; for (const k of ["p", "q", "a", "b", "c"]) if (Array.isArray(e[k])) out[k] = add(e[k], o); if (e.span) out.span = e.span.map((x) => x + o[0]); return out; };
  return { ...spec, views: spec.views.map((v) => (v.cut ? { ...v, cut: v.cut.map((c, i) => c + at[i]) } : v)), ...Object.fromEntries(["dims", "fits", "datums", "tols", "rough", "cuts", "thin", "pitch", "welds"].filter((k) => spec[k]).map((k) => [k, spec[k].map(move)])) };
}
export const extentOf = (ents) => ents.map(boxOf).reduce(grow, EMPTY);
