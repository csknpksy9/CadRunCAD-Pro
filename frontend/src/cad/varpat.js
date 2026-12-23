// Copies that differ: a table whose columns are sizes of the repeated features and of their sketches, one row for each copy.
import { FEATURES, SOLID, isSolid } from "./featuredefs";
import { applyValues, isPar, parsOf } from "./constrain";
import { mTranslate, transform } from "./geom";
import { evalFormula, isFormula, needs } from "./solid";

const SHIFT = { dx: "yatay kaydırma", dy: "düşey kaydırma" };
const defsOf = (f) => (isSolid(f) ? SOLID[f.type].params.filter((d) => ["num", "len"].includes(d.t) && !d.in && (!d.when || d.when(f.params))) : (FEATURES[f.type]?.params || []).concat(FEATURES[f.type]?.pos ? [["x", "X", 0], ["y", "Y", 0], ["z", "Z", 0]] : []).filter(([, , d]) => typeof d === "number").map(([k, l, d]) => ({ k, l, d })));
const sketchesFor = (feats, F) => F.filter((s) => s.type === "sketch" && s.params.ents && F.some((f) => feats.includes(f.id) && needs(f, F).includes(s.id)));
export const sameCol = (a, b) => a.f === b.f && a.k === b.k && a.e === b.e;

// Every size that may change from copy to copy: { f: feature, k: its value } or { f: sketch, e: dimension } or { f: sketch, k: "dx" | "dy" }
export function columnsFor(feats, F) {
  return [...sketchesFor(feats, F).flatMap((s) => [...Object.keys(SHIFT).map((k) => ({ f: s.id, k })), ...parsOf(s.params.ents).map((d) => ({ f: s.id, e: d.id }))]), ...F.filter((f) => feats.includes(f.id)).flatMap((f) => defsOf(f).map((d) => ({ f: f.id, k: d.k })))];
}
export function colName(c, F) {
  const f = F.find((x) => x.id === c.f);
  if (!f) return "?";
  if (c.e) return `${f.name}: ${f.params.ents?.find((e) => e.id === c.e)?.par?.name || "?"}`;
  if (f.type === "sketch") return `${f.name}: ${SHIFT[c.k]}`;
  return `${f.name}: ${(defsOf(f).find((d) => d.k === c.k)?.l || c.k).replace(/ \(.*\)$/, "")}`;
}
// What the size is in the feature that is repeated, as it would be typed
export function colNow(c, F) {
  const f = F.find((x) => x.id === c.f);
  if (!f) return 0;
  if (c.e) { const x = f.params.ents.find((e) => e.id === c.e)?.par?.expr ?? "0"; return isNaN(+x) ? `=${x}` : +x; }
  return f.type === "sketch" ? 0 : f.params[c.k] ?? defsOf(f).find((d) => d.k === c.k)?.d ?? 0;
}
// Where the copies differ first: the place, then the main size
export function firstCols(feats, F) {
  const all = columnsFor(feats, F), place = all.filter((c) => ["dx", "dy", "u", "v", "x", "y"].includes(c.k)).slice(0, 2), size = all.find((c) => c.e || ["d", "h", "r", "l"].includes(c.k));
  return [...place, ...(size ? [size] : [])];
}

// The features of every copy with their own sizes: [[feature]], or { error } in place of a copy that can not be worked out
export function instances(doc, F, p, names) {
  const seeds = F.filter((f) => (p.feats || []).includes(f.id)), cols = (p.cols || []).filter((c) => F.some((f) => f.id === c.f)), at = new Map(cols.map((c) => [c, p.cols.indexOf(c)]));
  return (p.rows || []).map((row) => {
    const val = (c) => { const v = row[at.get(c)]; return v == null || v === "" ? null : isFormula(v) ? evalFormula(v, names) : +v; };
    const bad = cols.find((c) => isFormula(row[at.get(c)]) && val(c) == null);
    if (bad) return { error: `${row[at.get(bad)]} hesaplanamıyor` };
    const out = [];
    for (const f of [...sketchesFor(p.feats || [], F), ...seeds]) {
      const own = cols.filter((c) => c.f === f.id && val(c) != null);
      if (f.type !== "sketch") { out.push({ ...f, params: { ...f.params, ...Object.fromEntries(own.map((c) => [c.k, val(c)])) } }); continue; }
      if (!own.length) continue;
      const by = new Map(own.filter((c) => c.e).map((c) => [c.e, val(c)])), get = (k) => val(own.find((c) => c.k === k) || {}) || 0;
      let ents = f.params.ents.map((e) => { const { xr, ...q } = e; return by.has(e.id) && isPar(e) ? { ...q, par: { ...e.par, expr: String(by.get(e.id)) } } : q; });
      if (by.size) { const r = applyValues({ ...doc, entities: ents }, ents, () => false); if (r.error) return { error: r.error }; ents = r.ents; }
      if (get("dx") || get("dy")) ents = ents.map((e) => (e.type === "dim" || e.org ? e : transform(e, mTranslate(get("dx"), get("dy")))));
      out.push({ ...f, params: { ...f.params, ents } });
    }
    return out;
  });
}
