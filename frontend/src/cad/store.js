import { areaOfTab } from "./areas";
import { useSyncExternalStore } from "react";
import { gctx, uid } from "./geom";
import { RIBBON } from "./menus";
import { idSet } from "./lookup";
import { syncDims } from "./assoc";
import { baseName, freedom, freshName, isPar, syncCons } from "./constrain";
import { fieldValue } from "./fields";
import { keepValues, solveSketches, valuesMoved } from "./solid";
import { measured } from "./drive";
import { hasViews, refit, viewDims } from "./views";
import { settle, paperDims, enter, activeLayout, activeVp, layoutsOf, autoViewport, layoutSheet } from "./spaces";

export const DEFAULT_LAYERS = [
  { name: "0", color: "#ffffff", ltype: "Continuous", on: true, locked: false, lw: 0.5 },
  { name: "Konstrüksiyon", color: "#64d2ff", ltype: "Dashed", on: true, locked: false, lw: 0.25 },
  { name: "Ölçü", color: "#30d158", ltype: "Continuous", on: true, locked: false, lw: 0.25 },
  { name: "Gizli", color: "#ffd60a", ltype: "Hidden", on: true, locked: false, lw: 0.25 },
  { name: "Eksen", color: "#ff3b30", ltype: "Center", on: true, locked: false, lw: 0.25 },
];

export const newDoc = () => ({
  name: "Çizim1",
  entities: [],
  blocks: {},
  features: [],
  layers: DEFAULT_LAYERS,
  currentLayer: "0",
  settings: { dimtxt: 2.5, textH: 2.5, hatchScale: 2, filletR: 0, chamferD: 2, dimprec: 2, dimdsep: "," },
  cloudId: null,
  curColor: "BYLAYER", curLtype: "BYLAYER", curLw: 0,
});

let state = {
  doc: newDoc(),
  selection: [],
  selectedFeature: null,
  selectedBody: null,
  mode: "2d",
  ribbon: "giris", ribbonTabs: {}, area: "2d", areaTabs: {}, allTabs: false, // the work area, the tab open last in each, and whether areas are switched off
  osnap: true, ortho: false, grid: true, polar: false, snap: false, otrack: true, dyn: true, polarInc: 15,
  snaps: { end: true, mid: true, cen: true, quad: true, int: true, perp: true, tan: true, node: true, ins: true, ext: true, gcen: false, near: false, par: false },
  snapOnce: null, angleLock: null, removing: false,
  bodies: [], buildErrors: [], building: false, frames: {}, owners: {}, pick3d: [], before3d: null, hover3d: null, plane3d: null, ghost: null, edit3d: null, turning: false, showPlanes: true, paths: {}, axes: {}, refs3d: {}, table3d: null, instant: true, pull3d: null, cells: null, drag3d: null, section: null, analysis: null, live: null, built: null, explode: 0, mates: {}, freedom: null, inserting: null, profSet: { prof: { k: "SHS", s: "40x40x3" }, angle: 0, at: "c", corner: "miter", mirror: 0 }, profFor: null,
  camRes: {}, camSel: null, camFound: {}, camBusy: false, camShow: { paths: true, rapid: true, stock: true }, camSim: null, camInfo: null, camTbm: null, camCode: null,
  sim: { active: null, item: null, jobs: {}, results: {}, failed: {}, view: null, probes: [], cut: null, pickFor: null }, checked: null, // analyses: what is shown and what runs; the studies themselves are in doc.studies
  log: [{ t: "CADRUN hazır. Komut yazın veya menüden seçin (YARDIM için ?).", k: "info" }],
  prompt: null,
  activeCmd: null,
  dialog: null,
  visual: "shadedEdges",
  viewReq: null,
  dirty: false, file: null, // unsaved changes; where the drawing is on the disk (desktop program)
  leaving: null, left: [], // the question before closing; unsaved work of earlier sessions
  vports: 1, space: "model", lwDisplay: false,
  tabs: [{ id: "t1", name: "Çizim1" }], activeTab: "t1",
};
let look = [];
const past = [], future = [];
const subs = new Set();

let quiet = false;
export const getState = () => state;
const spot = (d) => d.space && `${d.space.kind}:${d.space.id || d.space.name}:${d.space.vp || ""}`;
export function setState(patch) {
  const was = state, p = typeof patch === "function" ? patch(state) : patch;
  state = { ...state, ...p };
  if (p.ribbon && p.ribbon !== "taslak") { state.area = areaOfTab(p.ribbon, state.area); state.areaTabs = { ...state.areaTabs, [state.area]: p.ribbon }; }
  // every change of the drawing is unsaved work, unless the caller knows better; looking at another space of it is none
  if (p.doc && p.doc !== was.doc && !("dirty" in p) && spot(p.doc) === spot(was.doc)) state.dirty = true;
  if (state.mode === "3d" && state.doc.space) state = { ...state, doc: enter(state.doc, null), selection: [] }; // solids are built from the model
  const looks = [state.doc.styles, state.doc.dimstyles, state.doc.settings]; // sizes of texts and dimensions depend on these
  if (looks.some((x, i) => x !== look[i])) { look = looks; gctx.look = (gctx.look || 0) + 1; }
  gctx.blocks = state.doc.blocks || {};
  gctx.styles = state.doc.styles || {}; gctx.dimstyles = state.doc.dimstyles || {}; gctx.stamp = state.doc; gctx.field = fieldValue;
  const sp = state.doc.space?.kind;
  state.space = sp === "layout" || sp === "vp" ? "layout" : "model";
  gctx.anno = sp === "layout" ? 1 : 1 / (activeVp(state.doc)?.scale || state.doc.sheet?.scale || 1);
  gctx.dec = state.doc.settings.dimdsep || ",";
  gctx.prec = state.doc.settings.dimprec ?? 2;
  if (!quiet) subs.forEach((f) => f());
}
// The ribbon that goes with the 3D view: an assembly keeps its own
export const tab3d = (s = state) => (RIBBON[s.ribbon]?.d3 && s.ribbon !== "montaj" ? s.ribbon : s.ribbon === "montaj" && s.doc.features.some((f) => f.type === "component") ? "montaj" : "3b");
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useStore = (sel) => useSyncExternalStore(subscribe, () => sel(state));

const onLocked = (doc) => (e) => !!layerOf(doc, e.layer).locked;
// In a sketch a new dimension holds its value from the start
const HELD = new Set(["linear", "aligned", "radius", "diameter", "angular"]);
function holdDims(prev, doc) {
  if (doc.space?.kind !== "sketch" || doc.entities.length <= prev.length || doc.entities.length > prev.length + 50) return doc;
  const old = new Set(prev.map((e) => e.id));
  let d = doc, open;
  const few = doc.entities.filter((e) => e.type === "dim" && !old.has(e.id)).length < 4;
  for (const e of doc.entities) if (e.type === "dim" && !old.has(e.id) && !isPar(e) && HELD.has(e.kind)) {
    const v = measured(e), near = +v.toFixed(4), par = { name: freshName(d, baseName(e)), expr: String(Math.abs(v - near) < 1e-7 ? near : +v.toFixed(9)) };
    const next = { ...d, entities: d.entities.map((x) => (x.id === e.id ? { ...x, par } : x)) };
    if (few) { // a size that follows from the others only informs
      if (open === undefined) open = freedom(d);
      const left = open == null ? null : freedom(next);
      if (left != null && left === open) { log("Bu ölçü zaten belirli; yalnızca bilgi olarak eklendi", "warn"); continue; }
      open = left;
    }
    d = next;
  }
  return d;
}
// One step of the undo history. An edit that the constraints of the drawing do not allow is refused, and its reason returned.
export function commit(fn) {
  let doc = fn(state.doc);
  const prev = state.doc.entities, same = (doc.space?.id || doc.space?.name) === (state.doc.space?.id || state.doc.space?.name);
  let entities = doc.entities;
  if (same) {
    if (doc.space?.kind === "layout") entities = viewDims(prev, paperDims(prev, settle(prev, entities)));
    const cur = entities === doc.entities ? doc : { ...doc, entities }, held = holdDims(prev, cur);
    let r = syncCons(state.doc, held, state.activeCmd, onLocked(doc));
    if (r.error && held !== cur) { r = syncCons(state.doc, cur, state.activeCmd, onLocked(doc)); if (!r.error) log("Bu ölçü zaten belirli; yalnızca bilgi olarak eklendi", "warn"); }
    if (r.error) { log(r.error, "err"); return r.error; }
    doc = r.doc; entities = syncDims(prev, doc.entities);
  }
  if (doc !== state.doc) { doc = keepValues(state.doc, entities === doc.entities ? doc : { ...doc, entities }); entities = doc.entities; }
  if (valuesMoved(state.doc, doc)) { const r = solveSketches(doc, onLocked(doc)); if (r.error) { log(r.error, "err"); return r.error; } doc = r.doc; }
  past.push(state.doc);
  if (past.length > 200) past.shift();
  future.length = 0;
  setState({ doc: entities === doc.entities ? doc : { ...doc, entities }, dirty: true });
  return null;
}
// Changes a space that stays closed, such as a sketch whose sizes are edited on the model, as one step of the history.
export function within(space, fn) {
  const home = state.doc, mode = state.mode, top = past[past.length - 1];
  quiet = true;
  try {
    setState({ mode: "2d", doc: enter(home, space) });
    const inside = state.doc, r = fn(), changed = state.doc !== inside;
    if (past[past.length - 1] !== top) past[past.length - 1] = home;
    setState({ mode, doc: changed ? enter(state.doc, home.space || null) : home });
    return r;
  } finally { quiet = false; setState({ mode }); }
}
export const updateDoc = (patch) => commit((d) => ({ ...d, ...patch }));
export const setEntities = (fn) => commit((d) => ({ ...d, entities: fn(d.entities) }));
export const setFeatures = (fn) => commit((d) => ({ ...d, features: fn(d.features) }));

// Belonging to a sheet set is not part of the history
const back = (d) => (state.doc.sid && d.sid !== state.doc.sid ? { ...d, sid: state.doc.sid } : d);
// Stepping back over the start of a sketch leads back to the model
const step = (doc) => setState((s) => ({ doc, dirty: true, selection: [], ...(s.doc.space?.kind === "sketch" && !doc.space ? { mode: "3d", ribbon: "3b", ghost: null } : {}) }));
export function undo() {
  if (!past.length) return false;
  future.push(state.doc);
  step(back(past.pop()));
  return true;
}
export function redo() {
  if (!future.length) return false;
  past.push(state.doc);
  step(back(future.pop()));
  return true;
}
export function resetDoc(doc, { dirty = false, file = null } = {}) {
  past.length = 0; future.length = 0;
  setState({ doc: { ...newDoc(), ...doc }, selection: [], selectedFeature: null, selectedBody: null, pick3d: [], edit3d: null, ghost: null, dirty, file, opened: uid("d"), sim: { ...state.sim, active: null, item: null, view: null, probes: [], cut: null } });
}

export function log(t, k = "info") {
  setState((s) => ({ log: [...s.log.slice(-300), { t, k }] }));
}

const layerMaps = new WeakMap();
export function layerOf(doc, name) {
  let m = layerMaps.get(doc.layers);
  if (!m) layerMaps.set(doc.layers, (m = new Map(doc.layers.map((l) => [l.name, l]))));
  return m.get(name) || doc.layers[0];
}
// Points the geometry code at the blocks and styles of a drawing
export function aim(doc) {
  gctx.blocks = doc.blocks || {}; gctx.styles = doc.styles || {}; gctx.dimstyles = doc.dimstyles || {}; gctx.stamp = doc;
  gctx.dec = doc.settings.dimdsep || ","; gctx.prec = doc.settings.dimprec ?? 2; gctx.look = (gctx.look || 0) + 1;
}
export const layerShown = (l) => l.on !== false && !l.frozen;
// Goes to the model (null), a layout, a viewport of a layout or a block definition.
export function goSpace(space) { setState((s) => ({ doc: enter(s.doc, space), selection: [], mode: "2d" })); }
// Changes the page setup of the open layout, and with it the viewports that still follow it.
export function setSheet(patch) {
  const d = state.doc, l = activeLayout(d), first = !l || l.id === layoutsOf(d)[0].id;
  let n = first ? { ...d, sheet: { ...d.sheet, ...patch } } : { ...d, layouts: d.layouts.map((x) => (x.id === l.id ? { ...x, sheet: { ...x.sheet, ...patch } } : x)) };
  if (n.space?.kind === "layout" && hasViews(n.entities)) n = { ...n, entities: refit(n.entities, layoutSheet(d), layoutSheet(n)) };
  if (n.space?.kind === "layout") { const sheet = layoutSheet(n); n = { ...n, entities: n.entities.map((e) => (e.auto ? autoViewport(n, sheet, e) : e)) }; }
  setState({ doc: n, dirty: true });
}
export const entColor = (doc, e) => (e.color && e.color !== "BYLAYER" ? e.color : layerOf(doc, e.layer).color);

// Objects the user can pick: on a visible, unlocked layer.
export const selectable = () => state.doc.entities.filter((e) => { const l = layerOf(state.doc, e.layer); return !e.hid && layerShown(l) && !l.locked; });

export function expandGroups(ids) {
  const ents = state.doc.entities, own = idSet(ids);
  const groups = new Set(ents.filter((e) => e.group && own.has(e.id)).map((e) => e.group));
  if (!groups.size) return [...own];
  const set = new Set(ids);
  ents.forEach((e) => e.group && groups.has(e.group) && set.add(e.id));
  return [...set];
}

// Document tabs: inactive drawings are parked here with their own undo history.
const parked = {};
export function switchTab(id) {
  if (id === state.activeTab) return;
  parked[state.activeTab] = { ui: { mode: state.mode, ribbon: state.ribbon, area: state.area }, doc: state.doc, dirty: state.dirty, file: state.file, past: [...past], future: [...future] };
  const p = parked[id] || { doc: newDoc(), past: [], future: [] };
  past.length = 0; future.length = 0; past.push(...p.past); future.push(...p.future);
  setState({ ...p.ui, doc: p.doc, dirty: !!p.dirty, file: p.file || null, activeTab: id, selection: [], pick3d: [], selectedFeature: null, ghost: null, tabs: state.tabs.map((t) => (t.id === state.activeTab ? { ...t, name: state.doc.name } : t)), zoomFit2d: Date.now(), opened: id, sim: { ...state.sim, active: null, item: null, view: null, probes: [], cut: null } });
}
export const tabDoc = (id) => (id === state.activeTab ? state.doc : parked[id]?.doc);
export const tabDirty = (id) => (id === state.activeTab ? state.dirty : !!parked[id]?.dirty);
// Nothing was drawn, opened or saved in the open tab
export const untouched = () => !state.dirty && !state.file && !state.doc.cloudId && !state.doc.features.length && !state.doc.entities.some((e) => !e.auto) && !state.doc.model?.length && !state.doc.layouts?.some((l) => l.entities?.some((e) => !e.auto));
// The drawing of a tab was written to a file; what was changed while it was being written stays unsaved
export function saved(id, doc, { file = null, name = doc.name } = {}) {
  if (id !== state.activeTab) { const p = parked[id]; if (p) Object.assign(p, { file, dirty: p.dirty && p.doc !== doc, doc: { ...p.doc, name } }); setState({ tabs: state.tabs.map((t) => (t.id === id ? { ...t, name } : t)) }); return; }
  setState({ file, dirty: state.dirty && state.doc !== doc, doc: name === state.doc.name ? state.doc : { ...state.doc, name } });
}
export function newTab() {
  const id = `t${Date.now().toString(36)}`, n = state.tabs.length + 1;
  setState({ tabs: [...state.tabs, { id, name: `Çizim${n}` }] });
  parked[id] = { doc: { ...newDoc(), name: `Çizim${n}` }, past: [], future: [] };
  switchTab(id);
}
export function closeTab(id) {
  if (state.tabs.length === 1) return;
  const rest = state.tabs.filter((t) => t.id !== id);
  if (id === state.activeTab) switchTab(rest[0].id);
  delete parked[id];
  setState({ tabs: rest });
}

// Shared, non-reactive runtime values (cursor, auth token getter, view hooks)
export const runtime = { cursor: [0, 0], getToken: null, signedIn: false, view2d: null, view3d: null, cursorSubs: new Set() };
export function setCursor(p) {
  runtime.cursor = p;
  runtime.cursorSubs.forEach((f) => f(p));
}
