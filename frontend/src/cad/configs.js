// Variants of a part: one table for the open model (doc.conf) and one for each part (doc.parts[id].conf).
//   conf = { cols: [{ n: name of a value } | { f: feature id }], rows: [{ id, name, v: { [name or feature id]: formula or 0/1 } }], on: row id }
// The row that is on is what the model is now, so its cells are read from the model; the other rows keep theirs.
// A placed copy may use another row of its part: component.params.cfg.
import { everyFeature, mapFeatures } from "./parts";
import { isPar, swapName } from "./constrain";
import { solveSketches } from "./solid";
import { outOfSpace } from "./spaces";

export const keyOf = (c) => c.f || c.n.toLowerCase();
// part: a part's id, or null for a model that is no part
export const confOf = (doc, part = doc.part) => (part ? doc.parts?.[part]?.conf : doc.conf) || null;
export const withConf = (doc, part, conf) => (part ? { ...doc, parts: { ...doc.parts, [part]: { ...doc.parts[part], conf } } } : { ...doc, conf });
const featuresOf = (doc, part) => (!part || part === doc.part ? doc.features : doc.parts?.[part]?.features || []);

const dimsOf = (doc) => [...(doc.entities || []), ...(doc.model || []), ...everyFeature(doc).flatMap((f) => f.params.ents || [])].filter(isPar);
// The formula of a named value as it is now
const exprOf = (doc, n) => (doc.params || []).find((p) => p.name.toLowerCase() === n)?.expr ?? dimsOf(doc).find((d) => d.par.name.toLowerCase() === n)?.par.expr;
export const nowOf = (doc, part, c) => { if (!c.f) return exprOf(doc, c.n.toLowerCase()); const f = featuresOf(doc, part).find((x) => x.id === c.f); return f && (f.suppressed ? 0 : 1); };
// Columns of values and features that still exist
export const liveCols = (doc, part = doc.part) => (confOf(doc, part)?.cols || []).filter((c) => nowOf(doc, part, c) !== undefined);
export const cell = (doc, part, row, c) => { const conf = confOf(doc, part); return row.id === conf.on ? nowOf(doc, part, c) : row.v[keyOf(c)] ?? nowOf(doc, part, c); };
// What may become a column: the values and the features that make shape
export function choices(doc, part = doc.part) {
  const have = new Set((confOf(doc, part)?.cols || []).map(keyOf)), own = featuresOf(doc, part);
  const names = [...new Map([...(doc.params || []).map((p) => p.name), ...own.flatMap((f) => (f.params.ents || []).filter(isPar).map((d) => d.par.name)), ...(doc.model || doc.entities || []).filter(isPar).map((d) => d.par.name)].map((n) => [n.toLowerCase(), n])).values()];
  return [...names.map((n) => ({ n, l: n })), ...own.filter((f) => !["sketch", "plane"].includes(f.type)).map((f) => ({ f: f.id, l: f.name }))].filter((c) => !have.has(keyOf(c)));
}

// ---------- changing the table ----------
const patchConf = (doc, part, fn) => withConf(doc, part, fn(confOf(doc, part) || { cols: [], rows: [{ id: "k1", name: "Standart", v: {} }], on: "k1" }));
export const addColumn = (doc, part, c) => patchConf(doc, part, (q) => ({ ...q, cols: [...q.cols, c.f ? { f: c.f } : { n: c.n }], rows: q.rows.map((r) => ({ ...r, v: { ...r.v, [keyOf(c)]: nowOf(doc, part, c) } })) }));
export const dropColumn = (doc, part, c) => patchConf(doc, part, (q) => ({ ...q, cols: q.cols.filter((x) => keyOf(x) !== keyOf(c)) }));
// A new row starts as a copy of the model as it is
export function addRow(doc, part, name) {
  return patchConf(doc, part, (q) => {
    let k = q.rows.length + 1;
    while (q.rows.some((r) => r.id === `k${k}`)) k++;
    let n = name || `Çeşit ${k}`;
    for (let i = 2; q.rows.some((r) => r.name === n); i++) n = `${name || `Çeşit ${k}`} ${i}`;
    return { ...q, rows: [...q.rows, { id: `k${k}`, name: n, v: Object.fromEntries(q.cols.map((c) => [keyOf(c), nowOf(doc, part, c)])) }] };
  });
}
export const usesRow = (doc, part, id) => everyFeature(doc).some((f) => f.type === "component" && f.params.part === part && f.params.cfg === id);
export const dropRow = (doc, part, id) => patchConf(doc, part, (q) => (q.on === id ? q : { ...q, rows: q.rows.filter((r) => r.id !== id) }));
export const patchRow = (doc, part, id, p) => patchConf(doc, part, (q) => ({ ...q, rows: q.rows.map((r) => (r.id === id ? { ...r, ...p, v: { ...r.v, ...p.v } } : r)) }));

// ---------- using a row ----------
// The document with the values of a row; sketches are not solved yet
function put(doc, part, cols, v) {
  const names = new Map(cols.filter((c) => c.n && v[keyOf(c)] != null).map((c) => [keyOf(c), String(v[keyOf(c)])])), off = new Map(cols.filter((c) => c.f && v[c.f] != null).map((c) => [c.f, !v[c.f]]));
  const dim = (e) => { const x = isPar(e) && names.get(e.par.name.toLowerCase()); return x && x !== e.par.expr ? { ...e, par: { ...e.par, expr: x } } : e; }, list = (L) => (L && L.some((e) => dim(e) !== e) ? L.map(dim) : L);
  const d = mapFeatures(doc, (F) => { const n = F.map((f) => { const ents = list(f.params.ents), s = off.get(f.id); return ents === f.params.ents && (s == null || s === !!f.suppressed) ? f : { ...f, ...(s == null ? {} : { suppressed: s }), params: ents === f.params.ents ? f.params : { ...f.params, ents } }; }); return n.some((f, i) => f !== F[i]) ? n : F; });
  return { ...d, entities: list(d.entities), ...(d.model ? { model: list(d.model) } : {}), params: (d.params || []).map((p) => (names.has(p.name.toLowerCase()) ? { ...p, expr: names.get(p.name.toLowerCase()) } : p)) };
}
// Makes a row the state of the model; the row that was on keeps the model as it was.
export function applyRow(doc, part, id) {
  const q = confOf(doc, part), row = q?.rows.find((r) => r.id === id);
  if (!row || q.on === id) return doc;
  const cols = liveCols(doc, part), was = Object.fromEntries(cols.map((c) => [keyOf(c), nowOf(doc, part, c)]));
  return put(withConf(doc, part, { ...q, on: id, rows: q.rows.map((r) => (r.id === q.on ? { ...r, v: { ...r.v, ...was } } : r)) }), part, cols, row.v);
}

// The document with another value under a name, with its sketches brought to it: { doc } or { error }
export function withValue(doc, n, expr) { return solveSketches(put(doc, null, [{ n }], { [n.toLowerCase()]: expr })); }

const kept = new Map(); // "part@row" → { on: what it was made from, doc }
// The document as a placed copy with this row sees it, or null when the part has no such row or is in it already
export function variant(open, part, id) {
  const q = confOf(open, part), row = id && q?.rows.find((r) => r.id === id);
  if (!row || q.on === id) return null;
  const doc = outOfSpace(open), key = `${part}@${id}`, on = [doc.features, doc.parts, doc.params, doc.cons, doc.entities, row], old = kept.get(key);
  if (old && old.on.every((x, i) => x === on[i])) return old.doc;
  const d = put(doc, part, liveCols(doc, part), row.v), r = solveSketches(d), out = r.doc || { ...d, broken: r.error };
  if (kept.size > 50) kept.clear();
  kept.set(key, { on, doc: out });
  return out;
}

// A value that gets another name keeps its column.
export function renameInConfs(doc, from, to) {
  const a = from.toLowerCase(), b = to.toLowerCase();
  const go = (q) => q && { ...q, cols: q.cols.map((c) => (c.n?.toLowerCase() === a ? { n: to } : c)), rows: q.rows.map((r) => ({ ...r, v: Object.fromEntries(Object.entries(r.v).map(([k, x]) => [k === a ? b : k, typeof x === "string" ? swapName(x, from, to) : x])) })) };
  if (from === to || !(doc.conf || Object.values(doc.parts || {}).some((p) => p.conf))) return doc;
  return { ...doc, ...(doc.conf ? { conf: go(doc.conf) } : {}), ...(doc.parts ? { parts: Object.fromEntries(Object.entries(doc.parts).map(([k, p]) => [k, p.conf ? { ...p, conf: go(p.conf) } : p])) } : {}) };
}
