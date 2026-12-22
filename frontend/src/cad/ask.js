// Prompts shared by the command files. Each helper returns the answer, or null when the user just presses Enter.
import { getState, setEntities, commit } from "./store";
import { uid, fmt, rad, ang, dist } from "./geom";
import { ucs } from "./engine";
import { entById } from "./lookup";

export const doc = () => getState().doc;
export const byId = (id) => entById(doc().entities, id);
export const mk = (e) => {
  const d = doc(), o = { id: uid(), layer: d.currentLayer, color: d.curColor || "BYLAYER", ...e };
  if (d.curLtype && d.curLtype !== "BYLAYER" && !o.ltype) o.ltype = d.curLtype;
  if (d.curLw && o.lw == null) o.lw = d.curLw;
  return o;
};
export const addEnts = (...es) => setEntities((l) => [...l, ...es.map(mk)]);
export const replace = (map) => setEntities((l) => l.map((e) => map[e.id] || e));
export const setDoc = (patch) => commit((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));
export const setSettings = (patch) => setDoc((d) => ({ settings: { ...d.settings, ...patch } }));
export const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; });

export function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
// A point or the key of an option
export function* ptOr(msg, o = {}) { const r = yield { kind: "point", msg, ...o, options: opts(o.options) }; return r.type === "point" ? r.p : r.type === "keyword" ? r.key : r.type === "number" ? r.v : null; }
export function* sel(msg = "Nesneleri seçin", o = {}) { const r = yield { kind: "select", msg, ...o }; return r.type === "select" && r.ids.length ? r.ids : null; }
export function* ent(msg, o = {}) { const r = yield { kind: "entity", msg, ...o }; return r.type === "entity" ? { ...r, e: byId(r.id) } : r.type === "keyword" ? r.key : null; }
export function* num(msg, def) {
  const r = yield { kind: "number", msg: def != null ? `${msg} <${fmt(def)}>` : msg };
  return r.type === "number" ? r.v : r.type === "enter" ? def ?? null : null;
}
// A distance, typed or shown with a point from base
export function* gap(msg, base, def) {
  const r = yield { kind: "dist", msg: def != null ? `${msg} <${fmt(def)}>` : msg, base, def };
  return r.type === "number" ? r.v : r.type === "point" && base ? dist(base, r.p) : r.type === "enter" ? def ?? null : null;
}
// An angle in radians, typed in degrees or shown from base
export function* angle(msg, base, def = 0, o = {}) {
  const r = yield { kind: "point", msg: `${msg} <${fmt((def * 180) / Math.PI, 2)}>`, base, acceptNumber: true, ...o };
  return r.type === "number" ? rad(r.v) + (base ? ucs().a : 0) : r.type === "point" && base ? ang(base, r.p) : r.type === "enter" ? def : null;
}
export function* txt(msg, def) { const r = yield { kind: "text", msg: def ? `${msg} <${def}>` : msg }; return r.type === "text" ? (r.s.trim() ? r.s : def ?? "") : null; }
export function* pick(msg, options, def) { const O = opts(options), r = yield { kind: "point", msg: def ? `${msg} <${O.find((o) => o.key === def)?.label}>` : msg, options: O }; return r.type === "keyword" ? r.key : def ?? null; }
export function* yes(msg, def = false) { return (yield* pick(msg, "E:Evet H:Hayır", def ? "E" : "H")) === "E"; }
