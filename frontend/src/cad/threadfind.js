// Threads that a model without thread data may have: a hole as wide as the drill or the core of a standard thread, a shaft as thick as its
// outer diameter. Only proposals, since a plain hole can have the same size; standards.js shows them and applies what the person picks.
import { dot, facePoints, fullRound, hollow, refOf, sameAxis, sub } from "./bodyfaces";
import { coreOf, matching } from "./threads";
import { reliefOf, runGrooves, runouts } from "./undercuts";
import { getState } from "./store";
import { fmt, uid } from "./geom";
import { besides } from "./geotol";
import { word } from "@/i18n";

// The threads that a round wall is likely to have, the likeliest first: { L: rows of the table, n: how many of them the groove beside it
// speaks for, groove: that groove, sure, from: the end where the thread starts, floor: the wall is itself the floor of a groove }
export function threadsFor(b, f) {
  const inner = hollow(b, f), same = (w) => w === f || (Math.abs(w.r - f.r) < 1e-4 && sameAxis(w.ax, f.ax) && level(w, f)), L = matching(2 * f.r, inner);
  if (runGrooves(b).some((g) => same(g.c.f))) return { L, n: 0, sure: false, floor: true };
  const e = runouts(b).find((q) => same(q.wall.f)); if (!e) return { L, n: 0, sure: false };
  const own = [...e.first, ...e.rest], all = [...own, ...L.filter((t) => !own.some((q) => q.n === t.n))];
  return { L: all, n: e.first.length, sure: e.sure, groove: e.g, from: e.from };
}
const f2 = (v) => fmt(v, 2).replace(".", ",");
const whole = (d) => Math.abs(d - Math.round(d)) < 1e-3;
const free = (F, base) => { let n = 1; while (F.some((f) => f.name === `${base}${n}`)) n++; return `${base}${n}`; };
// The document with a plain thread on each of the faces
export function withThreads(doc, faces, name, from) {
  const made = []; for (const face of faces) made.push({ id: uid("f"), type: "thread", name: free([...doc.features, ...made], word("Diş")), params: { face, size: name, pitch: 0, len: 0, flip: 0, ...(from ? { from } : {}), left: 0, real: 0 }, suppressed: false });
  return { ...doc, features: [...doc.features, ...made] };
}
// [{ id, what, faces, choices: [{ label, why, apply }], inner, d, sure }], equal holes of a body together; the likeliest thread first.
// sure: the size is seldom used for anything but a thread; a shaft of 25.4 or 20.4 may well be a plain one and is only a maybe. rows: the threads that the model has already.
export function threadFinder(b, doc, rows = getState().threads3d || []) {
  if (!b?.faces || !b.indices || doc.features.some((f) => f.type === "component" && f.id === b.id.split("/")[0])) return [];
  const fitted = new Set((doc.pmi || []).filter((e) => e.k === "dia" && e.tol?.t === "fit").flatMap((e) => (e.refs || []).map((r) => r.f)));
  const done = (f) => rows.some((q) => q.body === b.id && Math.abs(q.r - f.r) < 0.02 && sameAxis({ o: q.o, n: q.dir }, f.ax));
  // one face for each round wall, also where two equal holes lie on one axis
  const walls = b.faces.filter((f) => f.t === "cylinder").map((f) => ({ f, inner: hollow(b, f) })), floors = new Set(runGrooves(b).map((g) => g.c.f.f)), own = walls.filter((w, i) => fullRound(b, w.f) && walls.findIndex((g) => g.inner === w.inner && Math.abs(g.f.r - w.f.r) < 1e-4 && sameAxis(g.f.ax, w.f.ax) && level(g.f, w.f)) === i), G = new Map();
  for (const { f, inner } of own) { // equal holes together; every section of a shaft by itself, for a thread on one is seldom meant for all
    if (fitted.has(f.f) || done(f) || floors.has(f.f)) continue;
    const k = `${inner ? "in" : "out"}:${(2 * f.r).toFixed(2)}${inner ? "" : `:${f.f}:${f.i || 0}`}`; if (!G.has(k)) G.set(k, { inner, d: 2 * f.r, L: [] }); G.get(k).L.push(f);
  }
  return [...G].flatMap(([k, { inner, d, L }]) => {
    const long = Math.min(...L.map((f) => { const h = facePoints(b, f).map((p) => dot(p, f.ax.n)); return Math.max(...h) - Math.min(...h); })); // the floor of a narrow groove is no thread, whatever its size
    const s = threadsFor(b, L[0]), T = s.L.filter((t) => long >= 1.5 * (t.P || 0)).slice(0, 6); if (!T.length) return [];
    const from = L.length === 1 ? s.from : undefined, run = s.groove && `yanındaki kanal Ø${f2(2 * s.groove.c.r)}`;
    const faces = L.map(refOf), fits = new Set(s.L.slice(0, s.n)), said = (t) => (fits.has(t) ? `dış çap ${f2(t.d)}, ${run}: diş çıkış kanalı DIN 76, hatve ${f2(t.P)}` : !inner ? `dış çap ${f2(t.d)}` : Math.abs(d - t.drill) <= Math.abs(d - coreOf(t)) + 0.02 ? `matkap çapı ${f2(t.drill)}` : `diş dibi çapı ${f2(coreOf(t))}`);
    return [{ id: `thread:${b.id}:${k}`, what: "Diş", inner, d: +d.toFixed(3), sure: s.sure || (!s.groove && !whole(d) && (inner || !whole(10 * d))), maybe: !whole(d) || !!s.groove, pitch: s.groove && !s.sure, faces, choices: T.map((t) => ({ label: t.n, why: said(t), apply: (q) => withThreads(q, faces, t.n, from) })) }];
  });
}
// Halves of one round wall lie at the same height; other sections of the same size are walls of their own
const level = (g, f) => g === f || Math.abs(dot(sub(g.p, f.p), f.ax.n)) < 1e-3;
// Grooves with a standard of their own, for the note on the drawing
export const reliefFinder = (b) => {
  if (!b?.faces || !b.indices || !b.edgeGroups) return [];
  const ends = runouts(b).filter((e) => e.sure), at = (g) => refOf(g.c.f);
  const row = (g, what, label, why) => { const id = `relief:${b.id}:${g.c.f.f}:${g.c.f.i || 0}`; return { id, what, faces: [at(g)], sure: true, choices: [{ label, why, apply: (d) => notes(d, b, g.c.f, label, id) }] }; };
  return [
    ...ends.map((e) => row(e.g, "Diş çıkış kanalı", "DIN 76", `kanal Ø${f2(2 * e.g.c.r)}, genişlik ${f2(e.g.w)}, hatve ${f2(e.first[0].P)}`)),
    ...runGrooves(b).flatMap((g) => { const q = reliefOf(g); return q ? [row(g, "Omuz dibi kanalı", `DIN 509 – ${q.name}`, `derinlik ${f2(Math.min(g.a.r, g.z.r) - g.c.r)}, genişlik ${f2(g.w)}`)] : []; }),
  ];
};
const notes = (d, b, f, text, std) => ({ ...d, pmi: [...(d.pmi || []), { id: uid("m"), k: "note", text, refs: [refOf(f)], ...besides(b, f, Math.hypot(...sub(b.bbox.slice(3), b.bbox.slice(0, 3)))), std }] });
