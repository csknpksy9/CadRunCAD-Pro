// The parts of an assembly. doc.parts = { id: { name, color, features } }; a feature of type "component" places one.
// While a part is open its features are doc.features, doc.part is its id and doc.up is what was open before:
// { features (only for the top assembly), rollback, part, up }. The drawing, named values and constraints are shared.

import { mirrored } from "./mates";

// The feature lists that are not open now, each with a way to put another in its place
const others = (doc) => {
  const out = [];
  for (let u = doc.up, path = []; u; path = [...path, "up"], u = u.up) if (u.features) out.push([u.features, { path }]);
  for (const [id, p] of Object.entries(doc.parts || {})) if (id !== doc.part) out.push([p.features, { id }]);
  return out;
};
// Every feature of the document: of what is open, of the assemblies above it and of all parts
export const everyFeature = (doc) => (doc.parts ? [...(doc.features || []), ...others(doc).flatMap(([l]) => l)] : doc.features || []);
const setUp = (u, path, features) => (path.length ? { ...u, up: setUp(u.up, path.slice(1), features) } : { ...u, features });
// The document with f done to every feature list; lists that f returns unchanged keep their identity
export function mapFeatures(doc, f) {
  const own = f(doc.features || []);
  let d = own === doc.features ? doc : { ...doc, features: own };
  if (doc.parts) for (const [l, { id, path }] of others(doc)) {
    const n = f(l);
    if (n !== l) d = id ? { ...d, parts: { ...d.parts, [id]: { ...d.parts[id], features: n } } } : { ...d, up: setUp(d.up, path, n) };
  }
  return d;
}

export const isComponent = (f) => f.type === "component";
export const isAssembly = (doc) => (doc.features || []).some(isComponent);
// What else belongs to one part or to the top assembly and changes place with its features
const OWN = ["pmi", "marks", "looks", "paint", "info", "gaps"], own = (d) => Object.fromEntries(OWN.map((k) => [k, d[k]]));
// d with the ones of another
export const swap = (d, from) => { const n = { ...d }; for (const k of OWN) if (from[k]) n[k] = from[k]; else delete n[k]; return n; };
const keep = (doc) => (doc.part ? { ...doc.parts, [doc.part]: swap({ ...doc.parts[doc.part], features: doc.features }, doc) } : doc.parts);
export function openPart(doc, id) {
  if (!doc.parts?.[id] || doc.part === id) return doc;
  const { up, part, rollback, ...d } = doc, parts = keep(doc);
  return { ...swap(d, parts[id]), parts, features: parts[id].features, rollback: null, part: id, up: { ...(part ? { part } : { features: doc.features, ...own(doc) }), rollback: rollback || null, ...(up ? { up } : {}) } };
}
export function closePart(doc) {
  if (!doc.part) return doc;
  const { up, part, ...d } = doc, parts = keep(doc);
  return { ...swap(d, up.part ? parts[up.part] : up), parts, features: up.part ? parts[up.part].features : up.features, rollback: up.rollback, ...(up.part ? { part: up.part, up: up.up } : {}) };
}
export const closeParts = (doc) => { let d = doc; while (d.part) d = closePart(d); return d; };
// The parts that a feature list places, also through assemblies inside it
export function usedParts(features, parts, seen = new Set()) {
  for (const f of features) if (isComponent(f) && !seen.has(f.params.part) && parts[f.params.part]) { seen.add(f.params.part); usedParts(parts[f.params.part].features, parts, seen); }
  return seen;
}
// Whether placing part `id` in what is open would put something inside itself
export const wouldLoop = (doc, id) => { const open = []; for (let u = doc; u?.part; u = u.up) open.push(u.part); return open.includes(id) || [...usedParts(doc.parts[id].features, doc.parts)].some((x) => open.includes(x)); };

// How often each part is in the assembly, counting what is inside assemblies: [{ id, n, cfg? }] of parts that are no assembly themselves
export function countParts(doc, features) {
  const d = closeParts(doc), n = new Map();
  const walk = (features, turned = false) => { for (const f of features) { const flip = turned !== (!!f.params.m && mirrored(f.params.m)), p = isComponent(f) && !f.suppressed && d.parts[f.params.part]; if (!p) continue; if (p.features.some(isComponent)) walk(p.features, flip); else { const k = `${f.params.part}@${f.params.cfg && f.params.cfg !== p.conf?.on ? f.params.cfg : ""}@${flip ? 1 : ""}`; n.set(k, (n.get(k) || 0) + 1); } } };
  walk(features || d.features);
  return [...n].map(([k, count]) => { const [id, cfg, flip] = k.split("@"); return { id, n: count, ...(cfg ? { cfg } : {}), ...(flip ? { flip: true } : {}) }; });
}
const TINT = ["#9aa9bd", "#c9a46a", "#7fb0a0", "#b08cb8", "#8aa7d8", "#c98a7a", "#a3b56f", "#8f9aa8"];
export const partColor = (doc, id) => doc.parts?.[id]?.color || TINT[Math.max(0, Object.keys(doc.parts || {}).indexOf(id)) % TINT.length];

// The colour that a part or an assembly around it was given, for a computed body: the outermost counts, then what is inside; null: none was
export function givenColor(doc, id) {
  let list = doc.features, rest = id;
  for (let deep = 0; list && deep < 20; deep++) {
    const head = rest && rest.split("/")[0], f = head ? list.find((x) => x.id === head) : list.find((x) => isComponent(x) && !x.suppressed), part = f && isComponent(f) && doc.parts?.[f.params.part];
    if (!part) return null;
    if (part.color) return part.color;
    list = part.features; rest = head ? rest.slice(head.length + 1) : "";
  }
  return null;
}
// The colour a placed body is shown in without a look of its own; undefined for a body of what is open itself
export function bodyTint(doc, id) {
  const f = (doc.features || []).find((x) => x.id === id.split("/")[0]);
  return f && isComponent(f) ? givenColor(doc, id) || partColor(doc, f.params.part) : undefined;
}

// ---------- bringing in another document ----------
const WORD = /[A-Za-z0-9_]+/g, RAW = new Set(["name", "brep", "text", "positions", "expr", "color", "part_name", "form", "k", "letter"]);
function swapIds(v, map, key) {
  if (key === "info") return v; // words of a file, never ids
  if (RAW.has(key) || (key === "rows" && v?.[0]?.c)) return v; // tolerance frames hold letters, a table of configurations holds ids
  if (typeof v === "string") return v[0] === "=" ? v : v.replace(WORD, (w) => map.get(w) || w);
  if (Array.isArray(v)) return typeof v[0] === "number" ? v : v.map((x) => swapIds(x, map));
  return v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [map.get(k) || k, swapIds(x, map, k)])) : v;
}
// The same feature lists, constraints and materials under ids of their own, so that a file can be brought in twice.
export function freshIds({ features, parts = {}, cons = [], mats = {}, conf, ...rest }, uid) {
  const map = new Map(), all = [...features, ...Object.values(parts).flatMap((p) => p.features)];
  for (const id of Object.keys(parts)) map.set(id, uid("p"));
  for (const f of all) { map.set(f.id, uid("f")); (f.params.ents || []).forEach((e) => map.set(e.id, uid())); }
  const ents = new Set(all.flatMap((f) => (f.params.ents || []).map((e) => e.id)));
  return { features: swapIds(features, map), parts: swapIds(parts, map), mats: swapIds(mats, map), ...(conf ? { conf: swapIds(conf, map) } : {}), ...swapIds(swap({}, rest), map), cons: cons.filter((c) => c.a.every((r) => ents.has(r[0]))).map((c) => ({ ...swapIds(c, map), id: uid("k") })) };
}
