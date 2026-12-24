// The feature list of a 3D model: what is sent to the geometry server, what depends on what, and sketches that follow
// named values and model edges. Pure functions; the commands are in commandsSketch.js.
import { polySegs, isClosed, dist, samplePts, add, polyArea, pointInPoly } from "./geom";
import { rimsOf, closeGaps } from "./paths";
import { splineNurbs, nurbsSub } from "./nurbs";
import { profilesFrom, closedLoops } from "./modify";
import { applyValues, isPar, makeCon, parsOf, swapName, syncCons, usedNames, valuesOf } from "./constrain";
import { modelEnts, outOfSpace } from "./spaces";
import { everyFeature, isComponent, mapFeatures } from "./parts";
import { calc } from "./calc";
import { variant } from "./configs";
import { sectionFor } from "./profiles";
import { densityOf } from "./materials";
import { instances } from "./varpat";

// ---------- sketches ----------
export const CONSTRUCTION = "Konstrüksiyon";
const GUIDE = new Set([CONSTRUCTION, "Eksen"]);
export const isGuide = (e) => GUIDE.has(e.layer) || e.type === "xline" || e.type === "ray";
const DRAWN = new Set(["line", "arc", "circle", "polyline", "ellipse", "spline"]);

function curvesOf(e) {
  switch (e.type) {
    case "line": return [{ id: e.id, t: "line", p1: e.p1, p2: e.p2 }];
    case "circle": return [{ id: e.id, t: "circle", c: e.c, r: e.r }];
    case "arc": return [{ id: e.id, t: "arc", c: e.c, r: e.r, a0: e.a0, a1: e.a1 }];
    case "ellipse": return [{ id: e.id, t: "ellipse", c: e.c, rx: e.rx, ry: e.ry, rot: e.rot || 0, ...(isClosed(e) ? {} : { t0: e.t0, t1: e.t1 }) }];
    case "spline": {
      let c = splineNurbs(e);
      const n = c.cv.length, a = c.kn[c.deg], b = c.kn[n];
      if (c.kn[0] < a - 1e-12 || c.kn[c.kn.length - 1] > b + 1e-12) c = nurbsSub(c, a, b); // the server wants its ends on the control points
      return [{ id: e.id, t: "nurbs", deg: c.deg, cv: c.cv, kn: c.kn, ...(c.w ? { w: c.w } : {}) }];
    }
    case "polyline": return polySegs(e).filter((s) => s.t !== "line" || dist(s.p1, s.p2) > 1e-7).map((s, i) => (s.t === "line" ? { id: `${e.id}.${i}`, t: "line", p1: s.p1, p2: s.p2 } : { id: `${e.id}.${i}`, t: "arc", c: s.c, r: s.r, a0: s.a0, a1: s.a1 }));
    default: return [];
  }
}
const known = new WeakMap();
export function sketchData(ents) {
  let d = known.get(ents);
  if (!d) {
    const own = ents.filter((e) => !isGuide(e) && DRAWN.has(e.type)), guides = ents.filter(isGuide);
    d = {
      curves: own.flatMap(curvesOf),
      texts: ents.filter((e) => e.type === "text" && e.cut && String(e.text).trim() && !isGuide(e)).map((e) => ({ id: e.id, p: e.p, h: e.h, rot: e.rot || 0, s: e.text, ...(e.font ? { font: e.font } : {}), ...(e.align ? { align: e.align } : {}), ...(e.wf ? { wf: e.wf } : {}) })),
      points: ents.filter((e) => e.type === "point" && !e.org).map((e) => ({ id: e.id, p: e.p })),
      axes: guides.filter((e) => e.type === "line" || e.dir).map((e) => ({ id: e.id, p1: e.p1 || e.p, p2: e.p2 || add(e.p, e.dir) })),
      ext: ents.filter((e) => e.xr).map((e) => ({ id: e.id, ref: e.xr })),
    };
    known.set(ents, d);
  }
  return d;
}
const crossing = (a, b) => { const n = a.filter((p) => pointInPoly(p, b)).length; return n > 0 && n < a.length; };
// The closed areas of a sketch for showing and picking: [{ outer, holes }]
export function areasOf(ents) {
  const own = ents.filter((e) => !isGuide(e) && DRAWN.has(e.type)), shut = closedLoops(own), used = new Set(shut.flatMap((l) => l.ids)), rest = own.filter((e) => !used.has(e.id)); // rest: lines that cross, overlap or lead nowhere
  let R = [...shut, ...(rest.length ? rimsOf(rest) : [])];
  if (R.some((a, i) => R.slice(i + 1).some((b) => crossing(a, b) || crossing(b, a)))) R = rimsOf(own); // together they are one profile
  const L = R.map((pts) => ({ pts, a: Math.abs(polyArea(pts)) })).sort((p, q) => q.a - p.a), out = [];
  L.forEach((l, i) => {
    l.up = L.slice(0, i).reverse().find((o) => pointInPoly(l.pts[0], o.pts));
    l.deep = l.up ? l.up.deep + 1 : 0;
    if (l.deep % 2) l.up.area.holes.push(l.pts); else out.push((l.area = { outer: l.pts, holes: [] }));
  });
  return out;
}

// A sketch whose corners nearly meet, with them closed: { ents, cons: what holds them, gap }. null: nothing would be gained
export function mended(ents) {
  const own = ents.filter((e) => !isGuide(e) && !e.org && DRAWN.has(e.type)), r = closeGaps(own);
  if (!r.pairs.length) return null;
  const by = new Map(r.ents.map((e) => [e.id, e])), out = ents.map((e) => by.get(e.id) || e);
  if (areasOf(out).length <= areasOf(ents).length) return null;
  return { ents: out, cons: r.pairs.map((q) => makeCon("coin", q, out)).filter((c) => typeof c !== "string"), gap: r.gap };
}

// Whether a point lies in an area found by the server
export const pointIn = (c, p) => pointInPoly(p, c.outer) && !c.holes.some((h) => pointInPoly(p, h));

// ---------- values ----------
export const isFormula = (v) => typeof v === "string" && v[0] === "=";
// What was typed for a size: a number stays one, anything else is kept as a formula. null: can not be worked out
export function readValue(raw, doc) {
  const t = String(raw).trim().replace(/^=\s*/, ""), n = /^[-+]?\d+([.,]\d+)?$/.test(t) ? +t.replace(",", ".") : null;
  if (n != null) return n;
  return evalFormula(`=${t}`, namesOf(doc)) == null ? null : `=${t}`;
}
// The values a feature may use in a formula: sizes in the drawing and in the sketches, and the user's own
export const namesOf = (doc) => valuesOf(doc.space?.kind === "sketch" ? { ...doc, entities: [...parsOf(doc.model || []), ...doc.entities] } : { ...doc, entities: modelEnts(doc) });
export const evalFormula = (v, names) => (isFormula(v) ? calc(v.slice(1), (n) => names[n]) : v);
const deep = (v, names) => {
  if (isFormula(v)) return evalFormula(v, names) ?? v;
  if (Array.isArray(v)) return v.map((x) => deep(x, names));
  return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, deep(x, names)])) : v;
};

// ---------- what is sent ----------
// A solid made from shapes of the 2D drawing follows them as long as they are there.
function liveProfiles(doc, p) {
  if (!p.link || !p.src) return p.profiles;
  const by = new Map(modelEnts(doc).map((e) => [e.id, e])), E = p.src.map((i) => by.get(i));
  if (E.some((e) => !e)) return p.profiles;
  const { profiles } = profilesFrom(E);
  return profiles.length ? profiles : p.profiles;
}
export const activeFeatures = (doc) => { const i = doc.rollback ? doc.features.findIndex((f) => f.id === doc.rollback) : -1; return i < 0 ? doc.features : doc.features.slice(0, i + 1); };

// o.upTo: only what comes before this feature; o.mesh: mesh bodies too (for files)
export function payload(open, o = {}) {
  const doc = outOfSpace(open), names = namesOf(doc), all = activeFeatures(doc), i = o.upTo ? doc.features.findIndex((f) => f.id === o.upTo) : -1;
  return listed(doc, i < 0 ? all : doc.features.slice(0, i), names, o);
}
// A part is sent once for each of its variants in use.
const partKey = (doc, f) => (variant(doc, f.params.part, f.params.cfg) ? `${f.params.part}@${f.params.cfg}` : f.params.part);
// Each part that is placed comes first, once, however often it is placed.
function listed(doc, features, names, o) {
  const L = features.filter((f) => !f.suppressed && (o.mesh || f.type !== "mesh")), used = new Map(L.filter((f) => isComponent(f) && doc.parts?.[f.params.part]).map((f) => [partKey(doc, f), f.params]));
  return [...[...used].map(([key, { part, cfg }]) => {
    const own = variant(doc, part, cfg) || doc;
    return { id: key, type: "part", name: doc.parts[part].name, params: { features: listed(own, own.parts[part].features, own === doc ? names : namesOf(own), o) } };
  }), ...L.map(function send(f) {
    if (isComponent(f)) return { id: f.id, type: f.type, name: f.name, params: { part: partKey(doc, f), m: f.params.m } };
    if (f.type === "mate") return { id: f.id, type: f.type, name: f.name, params: { a: f.params.a, b: f.params.b } };
    const { src, link, ents, ...p } = f.params;
    if (f.type === "sketch") return { id: f.id, type: f.type, name: f.name, params: { plane: deep(p.plane, names), ...sketchData(ents || []) } };
    if (["member", "subs"].includes(f.type)) return { id: f.id, type: f.type, name: f.name, params: { ...deep(p, names), sec: sectionFor(p, doc) } };
    if (f.type === "com") return { id: f.id, type: f.type, name: f.name, params: { rho: Object.fromEntries(Object.entries(doc.mats || {}).map(([k, m]) => [k, densityOf(doc, m)]).filter(([, r]) => r > 0)) } };
    if (f.type === "varpat") return { id: f.id, type: f.type, name: f.name, params: { feats: p.feats, inst: instances(doc, features, p, names).map((r) => (r.error ? r : r.map(send))) } };
    if (p.profiles) p.profiles = liveProfiles(doc, f.params);
    if (["mesh", "imported"].includes(f.type)) return { id: f.id, type: f.type, name: f.name, params: p };
    return { id: f.id, type: f.type, name: f.name, params: deep(p, names) };
  })];
}
// Whether the model follows shapes of the 2D drawing
export const linked = (doc) => everyFeature(doc).some((f) => f.params.link);

// ---------- what depends on what ----------
const strings = (v, out) => { if (typeof v === "string") out.push(v); else if (Array.isArray(v)) v.forEach((x) => strings(x, out)); else if (v && typeof v === "object") Object.values(v).forEach((x) => strings(x, out)); return out; };
// Features that f needs. Names of faces start with the feature that made them, so they count too.
export function needs(f, feats) {
  const { ents, profiles, brep, positions, src, ...p } = f.params, words = new Set(strings([p, (ents || []).map((e) => e.xr)], []).flatMap((s) => s.split(/[/|.]/)));
  return feats.filter((x) => x.id !== f.id && words.has(x.id)).map((x) => x.id);
}
export function dependents(id, feats) {
  const gone = new Set([id]);
  for (let more = true; more;) { more = false; for (const f of feats) if (!gone.has(f.id) && needs(f, feats).some((n) => gone.has(n))) { gone.add(f.id); more = true; } }
  gone.delete(id);
  return feats.filter((f) => gone.has(f.id));
}
// Sketches that only this feature uses go with it
export const ownSketches = (id, feats) => { const f = feats.find((x) => x.id === id); return needs(f, feats).filter((n) => feats.find((x) => x.id === n).type === "sketch" && !feats.some((x) => x.id !== id && needs(x, feats).includes(n))); };
// Moves a feature to another place in the list; returns the new list or a text why not.
export function moveFeature(feats, id, to) {
  const from = feats.findIndex((f) => f.id === id), f = feats[from], L = feats.filter((x) => x.id !== id), at = Math.max(0, Math.min(L.length, to > from ? to - 1 : to));
  L.splice(at, 0, f);
  const pos = new Map(L.map((x, i) => [x.id, i]));
  for (const x of L) for (const n of needs(x, L)) if (pos.get(n) > pos.get(x.id)) return `${x.name}, ${L[pos.get(n)].name} özelliğine bağlı; ondan önce gelemez`;
  return L;
}
export function removeFeature(doc, id) {
  const F = doc.features, gone = new Set([id, ...dependents(id, F).map((f) => f.id)]);
  for (const g of [...gone]) if (g === id || gone.has(g)) ownSketches(g, F).forEach((s) => gone.add(s));
  const ents = new Set(F.filter((f) => gone.has(f.id)).flatMap((f) => (f.params.ents || []).map((e) => e.id))), left = F.filter((f) => !gone.has(f.id));
  const roll = doc.rollback && gone.has(doc.rollback) ? left[Math.min(left.length, F.findIndex((f) => f.id === doc.rollback)) - 1]?.id || null : doc.rollback;
  return { gone: F.filter((f) => gone.has(f.id)), doc: { ...doc, features: left, rollback: roll, cons: (doc.cons || []).filter((o) => !o.a.some((r) => ents.has(r[0]))) } };
}

// ---------- sketches that follow ----------
// Renames or replaces a name in every formula of sketches and features
export const rewrite = (feats, re) => feats.map((f) => {
  const go = (v) => (isFormula(v) ? `=${re(v.slice(1))}` : Array.isArray(v) ? v.map(go) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, go(x)])) : v);
  if (["mesh", "imported"].includes(f.type)) return f;
  const { ents, ...p } = f.params;
  return { ...f, params: { ...go(p), ...(ents ? { ents: ents.map((e) => (isPar(e) ? { ...e, par: { ...e.par, expr: re(e.par.expr) } } : e)) } : {}) } };
});
// Whether a change of the document can move sketches that are not open
export const valuesMoved = (a, b) => {
  if (a.params !== b.params) return true;
  if (!everyFeature(b).some((f) => f.type === "sketch")) return false;
  const p = namesOf(a), q = namesOf(b), k = Object.keys(q);
  return k.length !== Object.keys(p).length || k.some((n) => p[n] !== q[n]);
};
// A formula of a feature or of another sketch keeps the last value of a size that is erased.
export function keepValues(prev, doc) {
  if ((!doc.features.length && !doc.parts) || (prev.entities === doc.entities && prev.features === doc.features)) return doc;
  const left = usedNames(doc), gone = [...usedNames(prev)].filter((n) => !left.has(n));
  if (!gone.length) return doc;
  const v = namesOf(prev), text = (F) => JSON.stringify(F.map((f) => f.params.ents || (["mesh", "imported"].includes(f.type) ? 0 : f.params)));
  return mapFeatures(doc, (F) => { const n = rewrite(F, (x) => gone.reduce((s, k) => (v[k] == null ? s : swapName(s, k, String(+v[k].toFixed(6)))), x)); return text(n) === text(F) ? F : n; });
}
// Brings the sketches that are not open to the named values. Returns { doc } or { error }.
export function solveSketches(doc, locked) {
  const whole = outOfSpace(doc);
  let error = null;
  const next = mapFeatures(doc, (F) => {
    let changed = false;
    const features = F.map((f) => {
      if (error || f.type !== "sketch" || f.id === doc.space?.id || !f.params.ents?.some(isPar)) return f;
      const r = applyValues({ ...whole, entities: f.params.ents }, f.params.ents, locked);
      if (r.error) error = `${f.name}: ${r.error}`;
      if (r.error || r.ents === f.params.ents) return f;
      changed = true;
      return { ...f, params: { ...f.params, ents: r.ents } };
    });
    return changed ? features : F;
  });
  return error ? { error } : { doc: next };
}
// A copied model edge as an object of the sketch
export const extEntity = (c, base) => (c.t === "poly" ? { ...base, type: "spline", pts: c.pts } : { ...base, type: c.t, ...(c.t === "line" ? { p1: c.p1, p2: c.p2 } : { c: c.c, r: c.r, ...(c.t === "arc" ? { a0: c.a0, a1: c.a1 } : {}) }) });
const place = (e) => (e.type === "line" ? [...e.p1, ...e.p2] : e.type === "spline" ? e.pts.flat() : [...e.c, e.r, ...(e.type === "arc" ? [e.a0, e.a1] : [])]);
const alike = (a, b) => a.type === b.type && place(a).length === place(b).length && place(a).every((v, i) => Math.abs(v - place(b)[i]) < 1e-5);
// ext: { sketch id: { object id: curve } } as the model has them now. Returns a changed doc, or null when all is as it was.
export function followModel(doc, ext, locked) {
  let cons = doc.cons, any = false;
  const next = mapFeatures(doc, (F) => { let own = false; const features = F.map((f) => {
    const new_ = ext[f.id], ents = f.params.ents;
    if (!new_ || !ents || doc.space?.id === f.id) return f;
    const moved = new Map();
    for (const e of ents) if (e.xr && new_[e.id]) { const { p1, p2, c, r, a0, a1, pts, type, ...base } = e, n = extEntity(new_[e.id], base); if (!alike(e, n)) moved.set(e.id, n); }
    if (!moved.size) return f;
    const next = ents.map((e) => moved.get(e.id) || e), held = (cons || []).map((o) => (o.k === "fix" && moved.has(o.a[0][0]) ? { ...makeCon("fix", o.a, next), id: o.id } : o));
    const was = { ...doc, entities: ents, space: null }, r = syncCons({ ...was, cons: held }, { ...was, cons: held, entities: next }, null, locked);
    cons = held; own = any = true;
    return { ...f, params: { ...f.params, ents: r.doc ? r.doc.entities : next } };
  }); return own ? features : F; });
  return any ? { ...next, cons } : null;
}

// ---------- planes ----------
export const PLANES = { XY: "Üst Düzlem", XZ: "Ön Düzlem", YZ: "Sağ Düzlem" };
export const STD_FRAMES = {
  XY: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] },
  XZ: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 0, 1], n: [0, -1, 0] },
  YZ: { o: [0, 0, 0], x: [0, 1, 0], y: [0, 0, 1], n: [1, 0, 0] },
};
export const toFrame = (F, p) => { const d = p.map((v, i) => v - F.o[i]), k = (a) => d[0] * a[0] + d[1] * a[1] + d[2] * a[2]; return [k(F.x), k(F.y), k(F.n)]; };
export const fromFrame = (F, u, v, w = 0) => [0, 1, 2].map((i) => F.o[i] + F.x[i] * u + F.y[i] * v + F.n[i] * w);
const drawn = (e) => DRAWN.has(e.type) || (e.type === "text" && e.cut);
export const sketchLines = (ents) => ents.filter(drawn).map((e) => ({ id: e.id, guide: isGuide(e), pts: samplePts(e) }));

// What a picked thing is called in the property panel
export function refName(ref, doc) {
  if (!ref) return "Seçilmedi";
  const F = doc.features, by = (id) => F.find((f) => f.id === id)?.name || "?", from = (n) => by(n.split("/")[0]);
  if (ref.std) return PLANES[ref.std] + (ref.d ? ` + ${ref.d}` : "");
  if (ref.area) return "Bölge";
  if (ref.ax) return by(ref.ax);
  if (ref.pt) return by(ref.pt);
  if (ref.axis) return `${ref.axis} ekseni`;
  if (ref.plane) return by(ref.plane);
  if (ref.line) return `${by(ref.sketch)} çizgisi`;
  if (ref.sketch) return by(ref.sketch);
  if (ref.x) return `Köşe (${from(ref.x)})`;
  if (ref.e) return `Kenar (${from(ref.e[1] || ref.e[0])})`;
  if (ref.f) return `Yüz (${from(ref.f)})`;
  return "?";
}
export const sameRef = (a, b) => JSON.stringify([a.std, a.axis, a.ax, a.plane, a.sketch, a.line, a.area, a.e, a.f, a.i, a.x, a.pt]) === JSON.stringify([b.std, b.axis, b.ax, b.plane, b.sketch, b.line, b.area, b.e, b.f, b.i, b.x, b.pt]);
