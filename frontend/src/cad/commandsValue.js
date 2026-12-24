// Editing the value of a dimension, or a size of a selected shape, right on the drawing: the geometry takes the new size.
import { renameInConfs } from "./configs";
import { mapFeatures } from "./parts";
import { getState, setState, log, commit, layerOf, runtime } from "./store";
import { register, submitText, resolveName, isActive } from "./engine";
import { dimGeom, num } from "./dims";
import { measured } from "./drive";
import { findRefs } from "./assoc";
import { regular } from "./regular";
import { isPar, driveTied, freshName, baseName, nameOk, sketchPars, swapName, usedNames, valuesOf } from "./constrain";
import { rewrite } from "./solid";
import { resize } from "./shaftedit";
import { calc } from "./calc";
import { add, mul } from "./geom";
import { doc, ent, setSettings, yes } from "./ask";

export const shownValue = (d) => { const v = d.kind === "angular" ? measured(d) : (measured(d) / (d.vs || 1)) * (d.lfac || 1); return +v.toFixed(6); };
const DRIVEN = new Set(["linear", "aligned", "radius", "diameter", "jogged", "arclen", "angular"]);

// d: a dimension of the drawing, or a size offered by a selected shape; at: where the box appears
export function openValue(d, at) {
  if (d.id && !DRIVEN.has(d.kind)) return setState({ dialog: "text", editId: d.id, textDraft: null });
  const g = at ? null : dimGeom(d).text;
  setState({ valueEdit: { d, view: runtime.view2d, at: at || add(g.p, mul([-Math.sin(g.rot), Math.cos(g.rot)], g.h / 2)), value: (d.par ? parText(d) : num(shownValue(d), 4)), key: Date.now(), error: null } });
}
export const closeValue = () => setState({ valueEdit: null });

// ---------- dimensions that hold their value ----------
export const parText = (d) => `${d.par.name}=${d.par.expr}`;
// All sizes of a regular polygon belong together: other dimensions on it that hold a number grow by the same factor.
function together(ents, d, v) {
  const refs = (q) => { const r = q.ref && Object.keys(q.ref).length ? q.ref : findRefs(q, ents); return new Set(r.src ? [r.src] : Object.values(r).map((x) => x[0])); };
  const own = refs(d), e = own.size === 1 && ents.find((x) => own.has(x.id)), k = v / shownValue(d);
  if (!e || d.kind === "angular" || regular(e)?.m !== 1 || !(k > 0) || Math.abs(k - 1) < 1e-12) return ents;
  return ents.map((q) => { if (q.id === d.id || !isPar(q) || q.kind === "angular" || !/^\s*[\d.,]+\s*$/.test(q.par.expr)) return q; const R = refs(q), n = calc(q.par.expr); return R.size === 1 && R.has(e.id) && n > 0 ? { ...q, par: { ...q.par, expr: String(+(n * k).toFixed(9)) } } : q; });
}
// Gives a dimension a name and a value or formula ("40", "d1/2", "genişlik=d1*2") that the drawing keeps from now on.
export function setPar(d, raw) {
  const cur = getState().doc, m = String(raw).match(/^\s*([^=]*?)\s*(?:=\s*(.*?)\s*)?$/), named = m[2] != null && m[1] !== "", now = [...cur.entities, ...sketchPars(cur)].find((e) => e.id === d.id) || d, here = cur.entities.some((e) => e.id === d.id);
  const expr = m[2] ?? m[1], name = named ? m[1] : now.par?.name || freshName(cur, baseName(now)), old = now.par?.name, bad = (t) => { log(t, "err"); return t; };
  if (!nameOk(name)) return bad(`"${name}" ad olamaz: harfle başlayın, boşluk kullanmayın`);
  if (old?.toLowerCase() !== name.toLowerCase() && usedNames(cur).has(name.toLowerCase())) return bad(`"${name}" adı kullanılıyor`);
  const re = (x) => (old && old.toLowerCase() !== name.toLowerCase() ? swapName(x, old, name) : x);
  const own = (e) => (e.id === d.id ? { ...e, text: e.text && !e.text.includes("<>") ? undefined : e.text, par: { name, expr: re(expr) } } : e);
  const next = { ...mapFeatures(cur, (F) => rewrite(here ? F : F.map((f) => (f.params.ents?.some((e) => e.id === d.id) ? { ...f, params: { ...f.params, ents: f.params.ents.map(own) } } : f)), re)), params: cur.params?.map((p) => ({ ...p, expr: re(p.expr) })), entities: cur.entities.map((e) => (e.id === d.id ? own(e) : e.par ? { ...e, par: { ...e.par, expr: re(e.par.expr) } } : e)) };
  const v = valuesOf(next)[name.toLowerCase()];
  if (v == null) return bad(`"${expr}" hesaplanamıyor`);
  // a size of a shaft from the machine elements changes its own step only
  const mill = here && cur.space?.kind === "sketch" && (!old || old === name) && resize(cur, cur.space.id, now, v, { name, expr: re(expr) });
  if (mill) { const no = mill.error || commit(() => mill.doc); if (mill.error) log(no, "err"); else if (!no) log(`${name} = ${num(v, 4)}`, "result"); return no; }
  if (here) next.entities = together(next.entities, next.entities.find((e) => e.id === d.id), v);
  const err = commit(() => (old ? renameInConfs(next, old, name) : next));
  if (!err) log(`${name} = ${expr}${String(+v.toFixed(6)) === String(expr).replace(",", ".") ? "" : ` = ${num(v, 4)}`}`, "result");
  return err;
}

// Returns an error text, or null when the shape has its new size.
export function applyValue(d, raw) {
  if (d.id && getState().doc.entities.find((e) => e.id === d.id)?.par) return setPar(d, raw);
  const v = calc(String(raw).replace(/^=/, "").replace(/[Ø°R]/gi, "").trim());
  if (v == null) { log(`"${raw}" bir sayı değil`, "err"); return "Bir sayı yazın"; }
  const { doc: drawn } = getState(), now = d.id ? drawn.entities.find((e) => e.id === d.id) || d : d, was = shownValue(now);
  const mill = drawn.space?.kind === "sketch" && !(now.text && !now.text.includes("<>")) && resize(drawn, drawn.space.id, now, v);
  if (mill) { const no = mill.error || commit(() => mill.doc); if (no) { if (mill.error) log(no, "err"); return no; } log(`Ölçü ${num(was, 4)} → ${num(v, 4)}`, "result"); return null; }
  const cur = { ...drawn, entities: together(drawn.entities, now, v) };
  const r = driveTied(now, v, cur.entities, cur, (e) => layerOf(cur, e.layer).locked);
  if (r.error) { log(r.error, "err"); return r.error; }
  // a fixed text would hide the new value
  const fixed = now.id && now.text && !now.text.includes("<>");
  const no = (r.map.size || fixed) && commit((c) => ({ ...c, entities: cur.entities.map((e) => { const n = r.map.get(e.id) || e; return fixed && e.id === now.id ? { ...n, text: undefined } : n; }) }));
  if (no) return no;
  log(`Ölçü ${num(was, 4)} → ${num(v, 4)}`, "result");
  return null;
}

// What was typed into the box: a number resizes, text with <> becomes the text of the dimension, a command name runs.
export function answerValue(d, raw, start) {
  const t = raw.trim();
  if (!t || t === start) { closeValue(); return; }
  if (d.id && /^[^=\s\d][^=]*=/.test(t)) { const e = setPar(d, t); return e ? setState((s) => ({ valueEdit: s.valueEdit && { ...s.valueEdit, error: e } })) : closeValue(); }
  if (d.id && t.includes("<>")) { closeValue(); return commit((c) => ({ ...c, entities: c.entities.map((e) => (e.id === d.id ? { ...e, text: t === "<>" ? undefined : t } : e)) })); }
  if (!d.par && calc(t.replace(/^=/, "").replace(/[Ø°]/g, "")) == null && (resolveName(t) || isActive())) { closeValue(); return submitText(t); }
  const error = applyValue(d, t);
  if (error) setState((s) => ({ valueEdit: s.valueEdit && { ...s.valueEdit, error } })); else closeValue();
}

const ASKS = new Set(["DIMLINEAR", "DIMALIGNED", "DIMRADIUS", "DIMDIAMETER", "DIMANGULAR", "DIMARC", "DIMJOGGED"]);
runtime.finished = (name) => {
  const E = doc().entities, last = E[E.length - 1], old = runtime.before || [];
  if (ASKS.has(name) && doc().settings.dimAsk !== false && last?.type === "dim" && E.length === old.length + 1 && old[old.length - 1]?.id !== last.id) openValue(last);
};

register("DIMVALUE", function* () {
  const r = yield* ent("Değeri değişecek ölçüyü seçin");
  if (!r?.e) return;
  if (r.e.type !== "dim") return log("Bir ölçü seçin. Şekillerin ölçüleri ise şekil seçilince üzerinde görünür.", "err");
  openValue(r.e);
}, { alias: ["DV", "OLCUDEGERI", "BCPARAMETER"] });
register("DIMASK", function* () { const on = yield* yes("Yeni ölçü yerleşince değer kutusu açılsın mı?", doc().settings.dimAsk !== false); setSettings({ dimAsk: on }); });
