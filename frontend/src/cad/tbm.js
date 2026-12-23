// Tolerance based machining: what a tolerance or a surface finish of the model asks of the machining. Pure functions.
// The tolerances come from doc.pmi: [{ id, k: dia | rad | dist | rough …, refs, v, tol, ra }], tol as in dims.js.
import { fit } from "./iso286";
import { tolText } from "./dims";

const mm = (v, n = 3) => String(+v.toFixed(n)).replace(".", ",");
export const WAYS = [["drill", "Matkap"], ["helix", "Helisel frezeleme"], ["bore", "Baralama"], ["ream", "Raybalama"]];
// Holes: the first row wide enough for the tolerance wins (width of the tolerance zone, mm, and diameters it goes for).
// Finish: the first row whose Ra is reached. Starting values from common practice, to be fitted to one's own machine.
export const newRules = () => ({
  mid: 1, pos: 0.05,
  holes: [{ to: 0.05, d0: 0, d1: 20, way: "ream" }, { to: 0.08, d0: 20, d1: 200, way: "bore" }, { to: 0.2, d0: 6, d1: 200, way: "helix" }, { to: 99, d0: 0, d1: 200, way: "drill" }],
  finish: [{ to: 0.8, spring: 1, f: 40 }, { to: 1.6, spring: 1, f: 60 }, { to: 3.2, spring: 0, f: 80 }, { to: 99, spring: 0, f: 100 }],
});
// What the machining has to answer for: open tolerances of size, surface finish, geometric tolerances
export const asks = (q) => (q.tol && !["ted", "ref"].includes(q.tol.t)) || q.k === "rough" || q.k === "gtol";
export const rulesOf = (cam) => ({ ...newRules(), ...cam.tbm });

const same = (a, b) => a.f && b.f && a.f === b.f && (a.i ?? 0) === (b.i ?? 0);
export const gval = (v) => parseFloat(String(v ?? "").replace(/[^\d.,-]/g, "").replace(",", ".")) || 0; // "Ø0,1 Ⓜ" → 0.1
export const touches = (item, refs) => (item.refs || []).some((r) => refs.some((q) => same(r, q)));
// Deviations [upper, lower] in mm, or null where a dimension has none. Which half of "H7/g6" counts depends on hole or shaft.
export function zone(item, d, hole = true) {
  const t = item.tol;
  if (!t || t.t === "ted" || t.t === "ref") return null;
  if (t.t === "sym") return [t.up, -t.up];
  if (t.t === "dev" || t.t === "lim") return [t.up, t.lo];
  if (t.t !== "fit") return null;
  const L = t.code.split("/"), code = L.length === 2 ? L.find((c) => /^[A-Z]/.test(c) === hole) : L[0];
  return code ? fit(d, code) : null;
}
const middle = (z) => (z[0] + z[1]) / 2;
const say = (item, z) => `${tolText(item.tol) || ""} (${z[0] >= 0 ? "+" : ""}${mm(z[0])} / ${z[1] >= 0 ? "+" : ""}${mm(z[1])})`;

// How a wall faces: two flat faces that look at each other stand around a slot, two that look away are the sides of a block.
export function facing(a, b) {
  const p = a?.fr, q = b?.fr;
  if (!p || !q) return 0;
  const d = [0, 1, 2].reduce((s, i) => s + p.n[i] * q.n[i], 0), g = [0, 1, 2].reduce((s, i) => s + (b.p[i] - a.p[i]) * p.n[i], 0);
  return d > -0.999 || Math.abs(g) < 1e-6 ? 0 : g > 0 ? -1 : 1; // -1: a slot
}

// Sizes may hang on edges { e: [face, face] }: the faces that they mean, so that machining finds them
export function onFaces(pmi, faces) {
  const far = (f, p) => Math.hypot(...[0, 1, 2].map((i) => f.p[i] - (p?.[i] ?? f.p[i]))), of = (r, ok = () => true) => (r.f ? [r] : faces.filter((f) => r.e?.includes(f.f) && ok(f)).sort((a, b) => far(a, r.p) - far(b, r.p)).map((f) => ({ f: f.f, i: f.i, n: f.n, p: f.p })));
  const whole = (r) => faces.find((f) => same(f, r));
  return (pmi || []).map((q) => {
    if (!q.refs?.some((r) => r.e)) return q;
    if (q.k === "dia" || q.k === "rad") { const R = q.k === "dia" ? q.v / 2 : q.v; return { ...q, refs: q.refs.flatMap((r) => (r.f ? [r] : of(r, (f) => Math.abs((f.r || 0) - R) < 1e-3).slice(0, 1))) }; }
    if (q.k === "dist" && q.refs.length === 2) {
      const apart = (a, b) => Math.abs([0, 1, 2].reduce((s, i) => s + (b.p[i] - a.p[i]) * a.fr.n[i], 0));
      for (const a of of(q.refs[0])) for (const b of of(q.refs[1])) if (facing(whole(a), whole(b)) && Math.abs(apart(whole(a), whole(b)) - q.v) < 1e-3) return { ...q, refs: [a, b] };
    }
    return q; // a surface finish on an edge says nothing about a face
  });
}
// What the plan needs to know. rows: recognised features; faces: every face of the bodies { f, i, p, fr, … }.
// → the same options as plan() takes, and a table for the screen: [{ what, tol, way }]
export function demands(rows, sizes, cam, faces = [], frame = null) {
  const pmi = onFaces(sizes, faces);
  const R = rulesOf(cam), ways = new Map(), table = [], used = new Set(), face = (r) => faces.find((f) => same(f, r));
  const roughOn = (refs) => (pmi || []).filter((q) => q.k === "rough" && q.ra > 0 && touches(q, refs)).sort((a, b) => a.ra - b.ra)[0];
  const finishFor = (ra) => R.finish.find((q) => ra <= q.to + 1e-9) || R.finish[R.finish.length - 1];
  const note = (item, what, tol, way) => { used.add(item.id); table.push({ id: item.id, what, tol, way }); };
  const form = (signs, refs) => (pmi || []).filter((q) => q.k === "gtol" && touches(q, refs)).flatMap((q) => (q.rows || []).filter((r) => signs.includes(r.c) && gval(r.v) > 0).map((r) => ({ q, c: r.c, v: gval(r.v) }))).sort((a, b) => a.v - b.v)[0];
  for (const h of rows.filter((r) => r.k === "hole")) {
    const item = (pmi || []).find((q) => (q.k === "dia" || q.k === "rad") && q.tol && touches(q, h.refs)), k = item?.k === "rad" ? 2 : 1, z0 = item && zone(item, item.k === "rad" ? (item.v || h.d / 2) : h.d), z = z0 && z0.map((v) => v * k), ra = roughOn(h.refs), geo = form("⌖◎⊥⌭", h.refs), tight = geo && geo.v <= R.pos + 1e-9;
    if (!z && !ra && !geo) continue;
    const width = z ? z[0] - z[1] : 99;
    let row = R.holes.find((q) => width <= q.to + 1e-9 && h.d >= q.d0 - 1e-9 && h.d <= q.d1 + 1e-9) || { way: "drill" }, way = row.way;
    if (ra && ra.ra <= 1.6 && way === "drill") way = h.d <= 20 ? "ream" : "bore"; // a drill does not leave such a wall
    if (tight && ["drill", "helix"].includes(way) && h.d >= 6) way = "bore"; // a drill wanders, and what follows it does too
    const d = z && R.mid ? h.d + middle(z) : h.d, code = item?.tol?.t === "fit" ? item.tol.code.split("/").find((c) => /^[A-Z]/.test(c)) : null, text = [z && say(item, z), ra && `Ra ${mm(ra.ra, 2)}`, geo && `${geo.c} ${mm(geo.v)}`].filter(Boolean).join(", ");
    ways.set(h, { way, ...(tight ? { pos: 1 } : {}), d: way === "ream" ? h.d : d, code, note: `${text}: ${WAYS.find((w) => w[0] === way)[1]}${z && R.mid && Math.abs(d - h.d) > 5e-4 && ["helix", "bore"].includes(way) ? `, Ø${mm(d)} hedeflenir` : ""}` });
    const does = ways.get(h).note.split(": ")[1];
    if (z) note(item, `Delik Ø${mm(h.d)}`, say(item, z), does);
    if (geo) note(geo.q, `Delik Ø${mm(h.d)}`, `${geo.c} ${mm(geo.v)}`, !tight ? does : h.d < 6 ? `${does}; bara için küçük, ölçerek denetleyin` : way === "ream" && h.d >= 8 ? "Baralama, sonra raybalama" : does);
    if (ra) note(ra, `Delik Ø${mm(h.d)}`, `Ra ${mm(ra.ra, 2)}`, does);
  }
  // heights and depths: a floor (or the top) goes to the middle of the tolerance; what is measured from it goes along
  const id = (f) => `${f.f}|${f.i ?? 0}`, deep = new Map(), clash = new Set(), notes = new Map(), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  if (frame) {
    const zt = rows.find((r) => r.k === "top"), high = (f) => dot([0, 1, 2].map((i) => f.p[i] - frame.o[i]), frame.n), made = new Set(rows.filter((r) => ["pocket", "step"].includes(r.k)).flatMap((r) => r.refs || []).concat(rows.flatMap((r) => r.bore?.floors || [])).map(id));
    const L = (pmi || []).filter((q) => q.k === "dist" && q.tol && q.refs?.length === 2).map((q) => { const [a, b] = q.refs.map(face), z = zone(q, q.v); if (!a?.fr || !b?.fr || !z || [a, b].some((f) => Math.abs(dot(f.fr.n, frame.n)) < 0.9999)) return null; const [hi, lo] = high(a) >= high(b) ? [a, b] : [b, a]; return { q, z, hi, lo, top: !!zt && Math.abs(high(hi) - zt.z) < 1e-3 }; }).filter(Boolean);
    L.sort((a, b) => made.has(id(a.lo)) - made.has(id(b.lo)) || high(b.hi) - high(a.hi) || high(b.lo) - high(a.lo));
    for (const { q, z, hi, lo, top } of L) {
      const down = made.has(id(lo)), at = down ? lo : made.has(id(hi)) || top ? hi : null, k = at && id(at);
      if (!at) continue;
      const v = +((deep.get(id(down ? hi : lo)) || 0) + (R.mid ? middle(z) * (down ? -1 : 1) : 0)).toFixed(4), t = say(q, z);
      if (deep.has(k) && Math.abs(deep.get(k) - v) > 5e-4) { clash.add(k); note(q, `${down ? "Derinlik" : "Yükseklik"} ${mm(q.v)}`, t, "Başka bir ölçüyle çelişiyor; ilk ölçüye göre işlenir"); continue; }
      deep.set(k, v); notes.set(k, t);
      note(q, `${down ? "Derinlik" : "Yükseklik"} ${mm(q.v)}`, t, Math.abs(v) < 5e-4 ? "Anma ölçüsüne işlenir" : `Yüz ${mm(Math.abs(v))} mm ${v < 0 ? "aşağı" : "yukarı"} işlenir`);
    }
  }
  const flatOf = (refs) => { const g = form("⏥∥⊥⌓⌖", refs); if (g && !used.has(g.q.id)) note(g.q, "Düz yüz", `${g.c} ${mm(g.v)}`, "Ayrı bir finiş pasosuyla işlenir"); return g; };
  const floor = (r) => { const refs = r.refs || [], k = refs.map(id).find((q) => deep.has(q)), g = flatOf(refs), v = k ? deep.get(k) : 0; return { ...(Math.abs(v) > 5e-4 ? { shift: v } : {}), ...(k || g ? { fine: 1, note: [k && notes.get(k), g && `${g.c} ${mm(g.v)}`].filter(Boolean).join(", ") } : {}) }; };
  const upper = frame && rows.some((r) => r.k === "top") ? floor({ refs: faces.filter((f) => f.fr && dot(f.fr.n, frame.n) > 0.9999 && Math.abs(dot([0, 1, 2].map((i) => f.p[i] - frame.o[i]), frame.n) - rows.find((r) => r.k === "top").z) < 1e-3) }) : {};
  // walls: machined to the middle of the tolerance by a small allowance, smoother with an empty pass and a slower feed
  const walls = (L) => {
    const refs = L.flatMap((r) => r.refs || []), names = new Set(refs.map((r) => r.f.split("/")[0])), out = {}, near = (q) => (q.refs || []).some((r) => r.f && names.has(r.f.split("/")[0]));
    const w = (pmi || []).filter((q) => q.k === "dist" && q.tol && near(q) && q.refs?.length === 2), M = [];
    for (const q of w) { const s = facing(face(q.refs[0]), face(q.refs[1])), z = zone(q, q.v, s < 0); if (s && z) { M.push(R.mid ? (s * middle(z)) / 2 : 0); if (!used.has(q.id)) note(q, s < 0 ? `Cep genişliği ${mm(q.v)}` : `Genişlik ${mm(q.v)}`, say(q, z), R.mid ? "Toleransın ortasına işlenir" : "Anma ölçüsüne işlenir"); } }
    if (M.length && Math.max(...M) - Math.min(...M) < 5e-4) { if (Math.abs(M[0]) > 5e-4) out.allow = +M[0].toFixed(4); } else if (M.length) out.clash = 1;
    const ra = (pmi || []).filter((q) => q.k === "rough" && q.ra > 0 && near(q)).sort((a, b) => a.ra - b.ra)[0];
    if (ra) { const f = finishFor(ra.ra); if (f.spring) out.spring = f.spring; out.slow = f.f; if (!used.has(ra.id)) note(ra, "Duvar", `Ra ${mm(ra.ra, 2)}`, `İlerleme %${f.f}${f.spring ? ", boş paso" : ""}`); }
    return out;
  };
  // the outside of the part: sizes over two faces that look away from each other
  const outside = () => {
    const M = [];
    for (const q of (pmi || []).filter((x) => x.k === "dist" && x.tol && x.refs?.length === 2 && !used.has(x.id))) if (facing(face(q.refs[0]), face(q.refs[1])) > 0) { const z = zone(q, q.v, false); if (z) { M.push(R.mid ? middle(z) / 2 : 0); note(q, `Genişlik ${mm(q.v)}`, say(q, z), R.mid ? "Toleransın ortasına işlenir" : "Anma ölçüsüne işlenir"); } }
    if (!M.length) return {};
    return Math.max(...M) - Math.min(...M) < 5e-4 ? (Math.abs(M[0]) > 5e-4 ? { allow: +M[0].toFixed(4) } : {}) : { clash: 1 };
  };
  // freeform: the ridges between two passes stay under four times Ra
  const surface = (r, tool) => {
    const ra = roughOn(r.refs || []), geo = form("⌓⌒", r.refs || []);
    if ((!ra && !geo) || !tool) return {};
    // the ridges take at most a tenth of the tolerance of the shape, and the path follows it as closely
    const h = Math.min(ra ? (4 * ra.ra) / 1000 : 9, geo ? geo.v / 10 : 9), ae = Math.max(0.02, 2 * Math.sqrt((tool.d / 2) * 2 * h));
    if (ra && !used.has(ra.id)) note(ra, "Eğri yüzey", `Ra ${mm(ra.ra, 2)}`, `Yana paso ${mm(ae, 2)} mm`);
    if (geo && !used.has(geo.q.id)) note(geo.q, "Eğri yüzey", `${geo.c} ${mm(geo.v)}`, `Yana paso ${mm(ae, 2)} mm`);
    return { ae: +ae.toFixed(2), ...(geo ? { tol: +Math.max(0.002, Math.min(0.01, geo.v / 10)).toFixed(4) } : {}), note: [ra && `Ra ${mm(ra.ra, 2)}`, geo && `${geo.c} ${mm(geo.v)}`].filter(Boolean).join(", ") };
  };
  return { ways, walls, outside, surface, floor, top: upper, table, used };
}
// Diameters when turning: each goes to the middle of its own tolerance. rows: recognised features; those of the outside and of the
// hole in the middle name the faces that a lathe can turn (rounds). a: how much larger the radius is made
export function turnedTo(sizes, cam, faces, rows = []) {
  const pmi = onFaces(sizes, faces), R = rulesOf(cam), out = {}, table = [];
  const inner = rows.find((r) => r.k === "inside")?.rounds || [], outer = rows.find((r) => r.k === "outside")?.rounds;
  const lists = { sizes: [], bore: [] };
  for (const q of (pmi || []).filter((x) => (x.k === "dia" || x.k === "rad") && x.tol)) {
    const hole = touches(q, inner), k = q.k === "rad" ? 2 : 1;
    if (!hole && outer && !touches(q, outer)) continue; // a hole beside the axis, a rounding
    const z = zone(q, q.v, hole);
    if (!z) continue;
    const a = R.mid ? (middle(z) * k) / 2 : 0, d = q.v * k, sign = k === 2 ? "R" : "Ø", to = `${sign}${mm((d + 2 * a) / k, 4)}`, on = hole ? "bore" : "sizes";
    table.push({ id: q.id, what: `${hole ? "Delik" : "Çap"} ${sign}${mm(q.v)}`, tol: say(q, z), way: !R.mid ? "Anma ölçüsüne tornalanır" : `Toleransın ortasına tornalanır (${to})` });
    if (Math.abs(a) > 5e-5) lists[on].push({ refs: q.refs.filter((r) => r.f).map(({ f, i, n, p }) => ({ f, i, n, p })), a: +a.toFixed(5), d, note: `${sign}${mm(q.v)} ${tolText(q.tol) || ""}: ${to}` });
  }
  for (const [k, L] of Object.entries(lists)) if (L.length) out[k] = L;
  const ra = (pmi || []).filter((q) => q.k === "rough" && q.ra > 0).sort((a, b) => a.ra - b.ra)[0];
  if (ra) out.ra = ra.ra;
  return { out, table };
}
// What such a list puts on an operation
export const sizesOn = (L) => (L?.length ? { sizes: L.map(({ refs, a }) => ({ refs, a })), note: L.map((s) => s.note).join("; ") } : {});
// Feed per turn that leaves a finish with a nose radius: Ra ≈ f² / (32 r) · 1000 (µm)
export const feedForRa = (ra, rn) => +Math.max(0.03, Math.min(0.3, Math.sqrt((ra * 32 * rn) / 1000) * 0.8)).toFixed(3);
