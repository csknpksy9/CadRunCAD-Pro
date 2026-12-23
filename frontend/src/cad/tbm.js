// Tolerance based machining: what a tolerance or a surface finish of the model asks of the machining. Pure functions.
// The tolerances come from doc.pmi: [{ id, k: dia | rad | dist | rough …, refs, v, tol, ra }], tol as in dims.js.
import { fit } from "./iso286";
import { tolText } from "./dims";

const mm = (v, n = 3) => String(+v.toFixed(n)).replace(".", ",");
export const WAYS = [["drill", "Matkap"], ["helix", "Helisel frezeleme"], ["bore", "Baralama"], ["ream", "Raybalama"]];
// Holes: the first row wide enough for the tolerance wins (width of the tolerance zone, mm, and diameters it goes for).
// Finish: the first row whose Ra is reached. Starting values from common practice, to be fitted to one's own machine.
export const newRules = () => ({
  mid: 1,
  holes: [{ to: 0.05, d0: 0, d1: 20, way: "ream" }, { to: 0.08, d0: 20, d1: 200, way: "bore" }, { to: 0.2, d0: 6, d1: 200, way: "helix" }, { to: 99, d0: 0, d1: 200, way: "drill" }],
  finish: [{ to: 0.8, spring: 1, f: 40 }, { to: 1.6, spring: 1, f: 60 }, { to: 3.2, spring: 0, f: 80 }, { to: 99, spring: 0, f: 100 }],
});
export const rulesOf = (cam) => ({ ...newRules(), ...cam.tbm });

const same = (a, b) => a.f && b.f && a.f === b.f && (a.i ?? 0) === (b.i ?? 0);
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
export function demands(rows, sizes, cam, faces = []) {
  const pmi = onFaces(sizes, faces);
  const R = rulesOf(cam), ways = new Map(), table = [], used = new Set(), face = (r) => faces.find((f) => same(f, r));
  const roughOn = (refs) => (pmi || []).filter((q) => q.k === "rough" && q.ra > 0 && touches(q, refs)).sort((a, b) => a.ra - b.ra)[0];
  const finishFor = (ra) => R.finish.find((q) => ra <= q.to + 1e-9) || R.finish[R.finish.length - 1];
  const note = (item, what, tol, way) => { used.add(item.id); table.push({ id: item.id, what, tol, way }); };
  for (const h of rows.filter((r) => r.k === "hole")) {
    const item = (pmi || []).find((q) => (q.k === "dia" || q.k === "rad") && q.tol && touches(q, h.refs)), k = item?.k === "rad" ? 2 : 1, z0 = item && zone(item, item.k === "rad" ? (item.v || h.d / 2) : h.d), z = z0 && z0.map((v) => v * k), ra = roughOn(h.refs);
    if (!z && !ra) continue;
    const width = z ? z[0] - z[1] : 99;
    let row = R.holes.find((q) => width <= q.to + 1e-9 && h.d >= q.d0 - 1e-9 && h.d <= q.d1 + 1e-9) || { way: "drill" }, way = row.way;
    if (ra && ra.ra <= 1.6 && way === "drill") way = h.d <= 20 ? "ream" : "bore"; // a drill does not leave such a wall
    const d = z && R.mid ? h.d + middle(z) : h.d, code = item?.tol?.t === "fit" ? item.tol.code.split("/").find((c) => /^[A-Z]/.test(c)) : null, text = [z && say(item, z), ra && `Ra ${mm(ra.ra, 2)}`].filter(Boolean).join(", ");
    ways.set(h, { way, d: way === "ream" ? h.d : d, code, note: `${text}: ${WAYS.find((w) => w[0] === way)[1]}${z && R.mid && Math.abs(d - h.d) > 5e-4 && ["helix", "bore"].includes(way) ? `, Ø${mm(d)} hedeflenir` : ""}` });
    const does = ways.get(h).note.split(": ")[1];
    if (z) note(item, `Delik Ø${mm(h.d)}`, say(item, z), does);
    if (ra) note(ra, `Delik Ø${mm(h.d)}`, `Ra ${mm(ra.ra, 2)}`, does);
  }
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
    const ra = roughOn(r.refs || []);
    if (!ra || !tool) return {};
    const ae = Math.max(0.02, 2 * Math.sqrt((tool.d / 2) * 2 * ((4 * ra.ra) / 1000)));
    if (!used.has(ra.id)) note(ra, "Eğri yüzey", `Ra ${mm(ra.ra, 2)}`, `Yana paso ${mm(ae, 2)} mm`);
    return { ae: +ae.toFixed(2), note: `Ra ${mm(ra.ra, 2)}` };
  };
  return { ways, walls, outside, surface, table, used };
}
// Outside diameters when turning: one allowance for the whole shape, when their tolerances agree on one
export function turnedTo(sizes, cam, faces) {
  const pmi = onFaces(sizes, faces);
  const R = rulesOf(cam), L = (pmi || []).filter((q) => q.k === "dia" && q.tol).map((q) => ({ q, z: zone(q, q.v, false), f: faces.find((f) => (q.refs || []).some((r) => same(f, r))) })).filter((x) => x.z), M = L.map((x) => middle(x.z) / 2), ra = (pmi || []).filter((q) => q.k === "rough" && q.ra > 0).sort((a, b) => a.ra - b.ra)[0];
  const alike = M.length && Math.max(...M) - Math.min(...M) < 1e-3, out = {};
  if (R.mid && alike && Math.abs(M[0]) > 5e-4) out.allow = +M[0].toFixed(4);
  if (ra) out.ra = ra.ra;
  return { out, clash: M.length > 1 && !alike, table: L.map(({ q, z }) => ({ id: q.id, what: `Çap Ø${mm(q.v)}`, tol: say(q, z), way: !R.mid ? "Anma ölçüsüne tornalanır" : alike ? "Toleransın ortasına tornalanır" : "Ortalar farklı: anma ölçüsüne tornalanır" })) };
}
// Feed per turn that leaves a finish with a nose radius: Ra ≈ f² / (32 r) · 1000 (µm)
export const feedForRa = (ra, rn) => +Math.max(0.03, Math.min(0.3, Math.sqrt((ra * 32 * rn) / 1000) * 0.8)).toFixed(3);
