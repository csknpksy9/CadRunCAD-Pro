// Standard shapes read from bare sizes: what a groove, a step, a slot or a hole of an opened file is likely to be. Every find is only
// a proposal; nothing goes to the model before the person accepts it. Pure functions.
//   A finder (b, doc) → [{ id (stays the same), what, faces: [refs], sure, choices: [{ label, why, apply(doc) → doc }] }], the likeliest first.
import { reliefFinder, threadFinder } from "./threadfind";
import { word } from "@/i18n";
import { along, cross, dot, facePoints, fullRound, hollow, holeOf, holesOf, len, near, offAxis, plus, refOf, sameAxis, sub, unit } from "./bodyfaces";
import { parseTol } from "./dims";
import { uid } from "./geom";
import { besides } from "./geotol";
import { BEARINGS, keyFor } from "./machtables";
import { facing } from "./tbm";

const close = (a, b, e = 0.02) => Math.abs(a - b) <= e, f2 = (v) => String(+v.toFixed(2)).replace(".", ",");
// DIN 471 for shafts and DIN 472 for bores: size, groove diameter, ring thickness; the groove is a little wider than the ring
const SHAFT = [[8, 7.6, 0.8], [9, 8.6, 1], [10, 9.6, 1], [11, 10.5, 1], [12, 11.5, 1], [13, 12.4, 1], [14, 13.4, 1], [15, 14.3, 1], [16, 15.2, 1], [17, 16.2, 1], [18, 17, 1.2], [19, 18, 1.2], [20, 19, 1.2], [21, 20, 1.2], [22, 21, 1.2], [24, 22.9, 1.2], [25, 23.9, 1.2], [26, 24.9, 1.2], [28, 26.6, 1.5], [29, 27.6, 1.5], [30, 28.6, 1.5], [32, 30.3, 1.5], [34, 32.3, 1.5], [35, 33, 1.5], [36, 34, 1.75], [38, 36, 1.75], [40, 37.5, 1.75], [42, 39.5, 1.75], [45, 42.5, 1.75], [48, 45.5, 1.75], [50, 47, 2], [52, 49, 2], [55, 52, 2], [56, 53, 2], [58, 55, 2], [60, 57, 2], [62, 59, 2], [63, 60, 2], [65, 62, 2.5], [68, 65, 2.5], [70, 67, 2.5], [72, 69, 2.5], [75, 72, 2.5], [78, 75, 2.5], [80, 76.5, 2.5], [82, 78.5, 2.5], [85, 81.5, 3], [88, 84.5, 3], [90, 86.5, 3], [95, 91.5, 3], [100, 96.5, 3]];
const BORE = [[8, 8.4, 0.8], [9, 9.4, 0.8], [10, 10.4, 1], [11, 11.4, 1], [12, 12.5, 1], [13, 13.6, 1], [14, 14.6, 1], [15, 15.7, 1], [16, 16.8, 1], [17, 17.8, 1], [18, 19, 1], [19, 20, 1], [20, 21, 1], [21, 22, 1], [22, 23, 1], [24, 25.2, 1.2], [25, 26.2, 1.2], [26, 27.2, 1.2], [28, 29.4, 1.2], [30, 31.4, 1.2], [31, 32.7, 1.2], [32, 33.7, 1.2], [34, 35.7, 1.5], [35, 37, 1.5], [36, 38, 1.5], [37, 39, 1.5], [38, 40, 1.5], [40, 42.5, 1.75], [42, 44.5, 1.75], [45, 47.5, 1.75], [47, 49.5, 1.75], [48, 50.5, 1.75], [50, 53, 2], [52, 55, 2], [55, 58, 2], [56, 59, 2], [58, 61, 2], [60, 63, 2], [62, 65, 2], [63, 66, 2], [65, 68, 2.5], [68, 71, 2.5], [70, 73, 2.5], [72, 75, 2.5], [75, 78, 2.5], [78, 81, 2.5], [80, 83.5, 2.5], [82, 85.5, 2.5], [85, 88.5, 3], [88, 91.5, 3], [90, 93.5, 3], [92, 95.5, 3], [95, 98.5, 3], [98, 101.5, 3], [100, 103.5, 3]];
const slotOf = (s) => ({ 0.8: 0.9, 1: 1.1, 1.2: 1.3, 1.5: 1.6, 1.75: 1.85, 2: 2.15, 2.5: 2.65, 3: 3.15 })[s];
// Above 78 mm the tables that were compared do not agree on the grade, so none is proposed there
const gradeOf = (d, inner) => { const g = d < 10 ? 10 : d <= 22 ? 11 : d <= 78 ? 12 : 0; return g ? `${inner ? "H" : "h"}${d < 10 && inner ? 10 : g}` : null; };
// Cross sections of O-rings: ISO 3601-1 and the usual metric ones
const RINGS = [1.78, 2.62, 3.53, 5.33, 6.99, 1.5, 2, 2.5, 3, 4, 5, 6];
// Screws: clearance holes ISO 273 [fine, medium, coarse], counterbores for ISO 4762 [from, to], theoretical head of ISO 10642
const SCREWS = [["M3", 3, [3.2, 3.4, 3.6], [6, 6.6], 6.72], ["M4", 4, [4.3, 4.5, 4.8], [8, 8.3], 8.96], ["M5", 5, [5.3, 5.5, 5.8], [9.5, 10.2], 11.2], ["M6", 6, [6.4, 6.6, 7], [11, 11.5], 13.44], ["M8", 8, [8.4, 9, 10], [14, 15], 17.92], ["M10", 10, [10.5, 11, 12], [17, 18.1], 22.4], ["M12", 12, [13, 13.5, 14.5], [19, 20.1], 26.88], ["M16", 16, [17, 17.5, 18.5], [25, 26.2], 33.6], ["M20", 20, [21, 22, 24], [31, 33.2], 40.32], ["M24", 24, [25, 26, 28], [37, 40], null], ["M30", 30, [31, 33, 35], [47, 50], null]];
const FIT = ["ince seri", "orta seri", "kaba seri"];

// ---------- what an accepted proposal leaves on the model ----------
const same = (r, f) => r.f === f.f && (r.i ?? 0) === (f.i ?? 0), sizeOf = (b) => len(sub(b.bbox.slice(3), b.bbox.slice(0, 3)));
const add = (d, e) => ({ ...d, pmi: [...(d.pmi || []), e] });
function dia(d, b, f, tol, std) {
  const t = parseTol(tol) || undefined, old = (d.pmi || []).find((e) => e.k === "dia" && e.refs.some((r) => same(r, f)));
  if (old) return { ...d, pmi: d.pmi.map((e) => (e === old && !e.tol && t ? { ...e, tol: t, std } : e)) };
  return add(d, { id: uid("m"), k: "dia", refs: [refOf(f)], v: +(2 * f.r).toFixed(6), at: besides(b, f, sizeOf(b)).at, ...(t ? { tol: t } : {}), std });
}
function wide(d, b, f, q, v, tol, std) {
  const t = parseTol(tol) || undefined, old = (d.pmi || []).find((e) => e.k === "dist" && e.refs.length === 2 && [f, q].every((x) => e.refs.some((r) => same(r, x)))), mid = plus(f.p, sub(q.p, f.p), 0.5);
  if (old) return { ...d, pmi: d.pmi.map((e) => (e === old && !e.tol && t ? { ...e, tol: t, std } : e)) };
  const n = f.fr.n, c = b.bbox.slice(0, 3).map((x, i) => (x + b.bbox[i + 3]) / 2), out = sub(mid, c), side = plus(out, n, -dot(out, n)), u = len(side) > 1e-6 ? unit(side) : unit(cross(n, Math.abs(n[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
  return add(d, { id: uid("m"), k: "dist", refs: [refOf(f), refOf(q)], v: +v.toFixed(6), at: plus(mid, u, 0.15 * sizeOf(b)), ...(t ? { tol: t } : {}), std });
}
const note = (d, b, f, text, std) => add(d, { id: uid("m"), k: "note", text: word(text), refs: [refOf(f)], ...besides(b, f, sizeOf(b)), std });

// ---------- shapes ----------
const reach = (b, f, ax) => { const T = facePoints(b, f).map((p) => dot(sub(p, ax.o), ax.n)); return [Math.min(...T), Math.max(...T)]; }, radii = (b, f, ax) => { const R = facePoints(b, f).map((p) => len(offAxis(p, ax))); return [Math.min(...R), Math.max(...R)]; };
const keyOf = (b, kind, f) => `${kind}:${b.id}:${f.f}:${f.i ?? 0}`, rounds = (b) => b.faces.filter((f) => f.t === "cylinder" && fullRound(b, f)).filter((f, i, L) => L.findIndex((q) => Math.abs(q.r - f.r) < 1e-6 && sameAxis(q.ax, f.ax) && close(reach(b, q, f.ax)[0], reach(b, f, f.ax)[0], 1e-3)) === i);
// Grooves that run round: the floor f, its two walls, width and the diameter of what they are cut into
export function groovesOf(b) {
  return rounds(b).flatMap((f) => {
    const inner = hollow(b, f), W = near(b, f).filter((q) => q.t === "plane" && along(q.fr.n, f.ax.n)); if (W.length !== 2 || facing(W[0], W[1]) !== -1) return [];
    const R = W.map((q) => radii(b, q, f.ax)[inner ? 0 : 1]); if (R.some((r) => (inner ? r > f.r - 1e-3 : r < f.r + 1e-3))) return [];
    const [t0, t1] = reach(b, f, f.ax); return [{ f, W, inner, w: t1 - t0, d: 2 * (inner ? Math.max(...R) : Math.min(...R)), d2: 2 * f.r }];
  });
}
const circlips = (g) => (g.inner ? BORE : SHAFT).filter(([d, d2, s]) => close(d, g.d, 0.1) && close(d2, g.d2, 0.11) && g.w > s && g.w < slotOf(s) + 0.35);
function grooveFinder(b) {
  return groovesOf(b).flatMap((g) => {
    const id = keyOf(b, "groove", g.f), faces = [g.f, ...g.W].map(refOf), choices = [];
    for (const [d, , s] of circlips(g)) {
      const name = `Segman DIN ${g.inner ? 472 : 471} – ${f2(d)}×${f2(s)}`;
      choices.push({ label: name, why: `kanal Ø${f2(g.d2)}, genişlik ${f2(g.w)}`, exact: close(g.w, slotOf(s)), apply: (doc) => { let n = dia(doc, b, g.f, gradeOf(d, g.inner), id); n = wide(n, b, g.W[0], g.W[1], g.w, "H13", id); return note(n, b, g.f, name, id); } });
    }
    const deep = Math.abs(g.d - g.d2) / 2;
    const seals = RINGS.map((c) => ({ c, squeeze: 1 - deep / c, k: g.w / c })).filter((q) => q.squeeze > 0.08 && q.squeeze < 0.3 && q.k > 1.2 && q.k < 1.6).sort((x, y) => Math.abs(x.k - 1.35) + Math.abs(x.squeeze - 0.18) - Math.abs(y.k - 1.35) - Math.abs(y.squeeze - 0.18)).slice(0, 3);
    for (const { c, squeeze } of seals) { const name = `O-ring kanalı, kesit Ø${f2(c)}`; choices.push({ label: name, why: `derinlik ${f2(deep)}, genişlik ${f2(g.w)}, sıkışma yaklaşık %${Math.round(100 * squeeze)}`, apply: (doc) => note(wide(dia(doc, b, g.f, "", id), b, g.W[0], g.W[1], g.w, "", id), b, g.f, name, id) }); }
    return choices.length ? [{ id, what: g.inner ? "Delik içi kanal" : "Mil kanalı", faces, sure: !!choices[0].exact, choices }] : [];
  });
}

// Keyways: two walls that look at each other along a shaft or in a bore
function keyFinder(b) {
  const out = [], used = new Set(), C = rounds(b), P = b.faces.filter((f) => f.t === "plane");
  for (const c of C) {
    const inner = hollow(b, c), k = keyFor(2 * c.r); if (!k) continue;
    const side = P.filter((f) => !used.has(f) && Math.abs(dot(f.fr.n, c.ax.n)) < 1e-6);
    for (const f of side) for (const q of side) {
      if (used.has(f) || used.has(q) || side.indexOf(q) <= side.indexOf(f) || facing(f, q) !== -1) continue;
      const w = Math.abs(dot(sub(q.fr.o, f.fr.o), f.fr.n)), mids = [f, q].map((x) => dot(sub(x.fr.o, c.ax.o), f.fr.n)); if (!close(w, k.b) || !close(mids[0], -mids[1], 0.05)) continue;
      const floor = near(b, f).find((x) => x.t === "plane" && Math.abs(dot(x.fr.n, f.fr.n)) < 1e-6 && Math.abs(dot(x.fr.n, c.ax.n)) < 1e-6 && near(b, x).includes(q)); if (!floor) continue;
      const h = Math.abs(dot(sub(floor.fr.o, c.ax.o), floor.fr.n)), t = inner ? h - c.r : c.r - h; if (!close(t, inner ? k.t2 : k.t1, 0.35)) continue;
      const S = reach(b, floor, c.ax), own = reach(b, c, c.ax); if (S[1] < own[0] || S[0] > own[1]) continue;
      used.add(f); used.add(q); const id = keyOf(b, "key", floor), L = S[1] - S[0], name = `Kama yuvası DIN 6885 – ${k.b}×${k.h}`, faces = [f, q, floor].map(refOf), why = inner ? `Ø${f2(2 * c.r)} delikte genişlik ${f2(w)}, derinlik ${f2(t)}, boy ${f2(Math.round(10 * L) / 10)}` : `Ø${f2(2 * c.r)} milde genişlik ${f2(w)}, derinlik ${f2(t)}, boy ${f2(Math.round(10 * L) / 10)}`;
      const make = (tol, l) => ({ label: `${name}, ${l} (${tol})`, why, apply: (doc) => note(wide(doc, b, f, q, w, tol, id), b, floor, `Kama yuvası DIN 6885 – ${k.b}×${k.h}, derinlik ${f2(t)}`, id) });
      out.push({ id, what: "Kama yuvası", faces, sure: close(t, inner ? k.t2 : k.t1, 0.11), choices: inner ? [make("JS9", "normal geçme"), make("P9", "sıkı geçme")] : [make("N9", "normal geçme"), make("P9", "sıkı geçme")] });
    }
  }
  return out;
}

// Holes for screws: with room for a cylinder head or a countersunk head, or plain
function screwFinder(b) {
  const groups = new Map(), seen = new Set();
  for (const f of holesOf(b)) {
    if (seen.has(f)) continue;
    const own = holeOf(b, f), cyl = own.filter((q) => q.t === "cylinder"); cyl.forEach((q) => seen.add(q));
    if (cyl.some((q) => !sameAxis(q.ax, f.ax))) continue;
    const R = [...new Set(cyl.map((q) => +q.r.toFixed(4)))].sort((x, y) => x - y), cones = own.filter((q) => q.t === "cone"), low = cyl.find((q) => close(q.r, R[0], 1e-3)); if (R.length > 2) continue;
    const cap = R.length === 2 ? cyl.find((q) => close(q.r, R[1], 1e-3)) : null, T = cap && reach(b, cap, f.ax);
    let sink = null; if (!cap && cones.length === 1) { const [r0, r1] = radii(b, cones[0], f.ax), [z0, z1] = reach(b, cones[0], f.ax); if (close(r1 - r0, z1 - z0, 0.02 * (r1 - r0) + 1e-3) && close(r0, R[0], 0.02)) sink = 2 * r1; }
    const through = !own.some((q) => q.t === "plane" && radii(b, q, f.ax)[0] < 0.5 * R[0]) && !cones.some((q) => radii(b, q, f.ax)[0] < 0.5 * R[0]), key = [f2(2 * R[0]), cap ? `${f2(2 * R[1])}/${f2(T[1] - T[0])}` : "", sink ? f2(sink) : "", through].join("|");
    const g = groups.get(key) || { L: [], d: 2 * R[0], D: cap && 2 * R[1], deep: cap && T[1] - T[0], sink, through, cones: cones.length }; g.L.push({ low, own }); groups.set(key, g);
  }
  return [...groups.values()].flatMap((g) => {
    const n = g.L.length, id = keyOf(b, "screw", g.L[0].low), pre = n > 1 ? `${n}× ` : "", faces = g.L.flatMap((h) => h.own.filter((q) => ["cylinder", "cone"].includes(q.t)).map(refOf)), choices = []; if (!g.through) return [];
    for (const [m, d, holes, [c0, c1], head] of SCREWS) {
      const i = holes.findIndex((h) => close(h, g.d)); if (i < 0) continue;
      let name = null, text, why;
      if (g.D && g.D > c0 - 0.02 && g.D < c1 + 0.02 && g.deep > 0.85 * d) { name = `${m} silindir başlı cıvata yuvası (ISO 4762)`; text = `${pre}Ø${f2(g.d)}, havşa Ø${f2(g.D)} derinlik ${f2(g.deep)} – ${m} ISO 4762`; why = `delik Ø${f2(g.d)}, başın yuvası Ø${f2(g.D)}`; }
      else if (g.sink && head && g.sink > 0.9 * head && g.sink < 1.2 * head) { name = `${m} havşa başlı cıvata yuvası (ISO 10642)`; text = `${pre}Ø${f2(g.d)}, havşa Ø${f2(g.sink)}×90° – ${m} ISO 10642`; why = `delik Ø${f2(g.d)}, havşa Ø${f2(g.sink)}×90°`; }
      else if (!g.D && !g.sink && !g.cones) { name = `${m} geçiş deliği (ISO 273 ${FIT[i]})`; text = `${pre}Ø${f2(g.d)} – ${m} geçiş deliği`; why = `delik Ø${f2(g.d)}, boydan boya`; }
      if (name) choices.push({ label: name, why, rank: i === 1 ? 0 : 1, apply: (doc) => note(doc, b, g.L[0].low, text, id) });
    }
    choices.sort((x, y) => x.rank - y.rank); const plain = !g.D && !g.sink;
    return choices.length ? [{ id, what: `${pre}${plain ? "Delik" : "Havşalı delik"}`, faces, n, d: g.d, sure: !plain || (choices[0].rank === 0 && n > 1 && !Number.isInteger(+g.d.toFixed(3))), choices }] : [];
  });
}

// Bearing seats: a step of a shaft or a recess of a housing with the size and width of a ball bearing, beside a shoulder
function bearingFinder(b) {
  const G = groovesOf(b), floors = new Set(G.map((g) => g.f)), walls = new Set(G.flatMap((g) => g.W));
  return rounds(b).filter((f) => !floors.has(f)).flatMap((f) => {
    const inner = hollow(b, f), [t0, t1] = reach(b, f, f.ax), L = t1 - t0, d = 2 * f.r, wall = near(b, f).filter((q) => q.t === "plane" && along(q.fr.n, f.ax.n)).some((q) => { const [r0, r1] = radii(b, q, f.ax); return inner ? r0 < f.r - 0.4 && r1 < f.r + 1e-3 : r1 > f.r + 0.4 && r0 > f.r - 1e-3; }); if (!wall) return [];
    const kept = near(b, f).some((q) => walls.has(q)); // up to the groove of a ring the seat is as long as the bearing is wide
    const got = BEARINGS.filter((q) => close(inner ? q.D : q.d, d) && L > q.B - (kept ? 0.3 : 2.6) && L < q.B + 0.6).sort((x, y) => Math.abs(x.B - L) - Math.abs(y.B - L)).slice(0, 4); if (!got.length) return [];
    const id = keyOf(b, "seat", f), tol = inner ? "H7" : "k6";
    return [{ id, what: inner ? "Rulman yuvası" : "Rulman yeri", faces: [refOf(f)], sure: Math.abs(got[0].B - L) < 0.11, choices: got.map((q) => ({ label: `${q.name} rulman (${q.d}×${q.D}×${q.B}), ${tol}`, why: `Ø${f2(d)}, boy ${f2(L)}`, apply: (doc) => note(dia(doc, b, f, tol, id), b, f, `${q.name} rulman yeri`, id) })) }];
  });
}

export const finders = [grooveFinder, keyFinder, screwFinder, bearingFinder, reliefFinder, threadFinder];
const MANY = 4000; // faces: beyond that the search would hold up the screen
// All proposals for the bodies that are still open: not accepted before, not turned down
export function propose(bodies, doc, L = finders) {
  const B = bodies.filter((b) => b.edgeGroups && b.faces?.length); if (B.reduce((s, b) => s + b.faces.length, 0) > MANY) return [];
  const done = new Set([...(doc.pmi || []).map((e) => e.std).filter(Boolean), ...(doc.stdNo || [])]);
  const all = B.flatMap((b) => L.flatMap((find) => find(b, doc))).filter((q) => q.choices.length), out = [];
  // a face of a groove, keyway, seat or screw head is no thread; a whole size is asked about only where a common tapping hole has it
  const taken = all.filter((q) => (q.sure || q.id.startsWith("groove")) && !q.id.startsWith("thread")).flatMap((q) => q.faces);
  const free = all.filter((q) => !q.id.startsWith("thread") || ((q.sure || q.maybe || (q.inner && /^M\d+$/.test(q.choices[0].label))) && !q.faces.some((r) => taken.some((s) => same(r, s))))).filter((q) => !done.has(q.id));
  // the same hole seen by two finders is one line with all choices
  for (const q of free) {
    const twin = out.find((x) => x.faces.some((r) => q.faces.some((s) => same(r, s))) && !/^(groove|key|seat)/.test(x.id + q.id));
    if (!twin) { out.push({ ...q, ids: [q.id] }); continue; }
    const [a, z] = q.sure && !twin.sure ? [q, twin] : [twin, q]; Object.assign(twin, { what: a.what, sure: a.sure || z.sure, choices: [...a.choices, ...z.choices], ids: [...twin.ids, q.id] });
  }
  return out.sort((a, b) => !!b.sure - !!a.sure);
}
