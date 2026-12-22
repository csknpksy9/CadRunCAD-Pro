// Editing the value of a dimension, or a size of a selected shape, right on the drawing: the geometry takes the new size.
import { getState, setState, log, commit, layerOf, runtime } from "./store";
import { register, submitText, resolveName, isActive } from "./engine";
import { dimGeom, num } from "./dims";
import { drive, measured } from "./drive";
import { calc } from "./calc";
import { add, mul } from "./geom";
import { doc, ent, setSettings, yes } from "./ask";

export const shownValue = (d) => { const v = d.kind === "angular" ? measured(d) : (measured(d) / (d.vs || 1)) * (d.lfac || 1); return +v.toFixed(6); };
const DRIVEN = new Set(["linear", "aligned", "radius", "diameter", "jogged", "arclen", "angular"]);

// d: a dimension of the drawing, or a size offered by a selected shape; at: where the box appears
export function openValue(d, at) {
  if (d.id && !DRIVEN.has(d.kind)) return setState({ dialog: "text", editId: d.id, textDraft: null });
  const g = at ? null : dimGeom(d).text;
  setState({ valueEdit: { d, view: runtime.view2d, at: at || add(g.p, mul([-Math.sin(g.rot), Math.cos(g.rot)], g.h / 2)), value: num(shownValue(d), 4), key: Date.now(), error: null } });
}
export const closeValue = () => setState({ valueEdit: null });

// Returns an error text, or null when the shape has its new size.
export function applyValue(d, raw) {
  const v = calc(String(raw).replace(/^=/, "").replace(/[Ø°R]/gi, "").trim());
  if (v == null) { log(`"${raw}" bir sayı değil`, "err"); return "Bir sayı yazın"; }
  const { doc: cur } = getState(), now = d.id ? cur.entities.find((e) => e.id === d.id) || d : d, was = shownValue(now);
  const r = drive(now, v, cur.entities, (e) => layerOf(cur, e.layer).locked);
  if (r.error) { log(r.error, "err"); return r.error; }
  // a fixed text would hide the new value
  const fixed = now.id && now.text && !now.text.includes("<>");
  if (r.map.size || fixed) commit((c) => ({ ...c, entities: c.entities.map((e) => { const n = r.map.get(e.id) || e; return fixed && e.id === now.id ? { ...n, text: undefined } : n; }) }));
  log(`Ölçü ${num(was, 4)} → ${num(v, 4)}`, "result");
  return null;
}

// What was typed into the box: a number resizes, text with <> becomes the text of the dimension, a command name runs.
export function answerValue(d, raw, start) {
  const t = raw.trim();
  if (!t || t === start) { closeValue(); return; }
  if (d.id && t.includes("<>")) { closeValue(); return commit((c) => ({ ...c, entities: c.entities.map((e) => (e.id === d.id ? { ...e, text: t === "<>" ? undefined : t } : e)) })); }
  if (calc(t.replace(/^=/, "").replace(/[Ø°]/g, "")) == null && (resolveName(t) || isActive())) { closeValue(); return submitText(t); }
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
