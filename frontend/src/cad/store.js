import { useSyncExternalStore } from "react";

export const DEFAULT_LAYERS = [
  { name: "0", color: "#ffffff", ltype: "Continuous", on: true, locked: false },
  { name: "Konstrüksiyon", color: "#64d2ff", ltype: "Dashed", on: true, locked: false },
  { name: "Ölçü", color: "#30d158", ltype: "Continuous", on: true, locked: false },
  { name: "Gizli", color: "#ffd60a", ltype: "Hidden", on: true, locked: false },
  { name: "Eksen", color: "#ff3b30", ltype: "Center", on: true, locked: false },
];

export const newDoc = () => ({
  name: "Çizim1",
  entities: [],
  features: [],
  layers: DEFAULT_LAYERS,
  currentLayer: "0",
  settings: { dimtxt: 2.5, textH: 2.5, hatchScale: 2, filletR: 0, chamferD: 2 },
  cloudId: null,
});

let state = {
  doc: newDoc(),
  selection: [],
  selectedFeature: null,
  selectedBody: null,
  mode: "2d",
  ribbon: "giris",
  osnap: true, ortho: false, grid: true, polar: false, snap: false,
  bodies: [], buildErrors: [], building: false,
  log: [{ t: "OpenCAD Pro hazır. Komut yazın veya menüden seçin (YARDIM için ?).", k: "info" }],
  prompt: null,
  activeCmd: null,
  dialog: null,
  visual: "shadedEdges",
  viewReq: null,
  dirty: false,
};
const past = [], future = [];
const subs = new Set();

export const getState = () => state;
export function setState(patch) {
  state = { ...state, ...(typeof patch === "function" ? patch(state) : patch) };
  subs.forEach((f) => f());
}
export const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useStore = (sel) => useSyncExternalStore(subscribe, () => sel(state));

export function commit(fn) {
  past.push(state.doc);
  if (past.length > 200) past.shift();
  future.length = 0;
  setState({ doc: fn(state.doc), dirty: true });
}
export const updateDoc = (patch) => commit((d) => ({ ...d, ...patch }));
export const setEntities = (fn) => commit((d) => ({ ...d, entities: fn(d.entities) }));
export const setFeatures = (fn) => commit((d) => ({ ...d, features: fn(d.features) }));

export function undo() {
  if (!past.length) return false;
  future.push(state.doc);
  setState({ doc: past.pop(), selection: [] });
  return true;
}
export function redo() {
  if (!future.length) return false;
  past.push(state.doc);
  setState({ doc: future.pop(), selection: [] });
  return true;
}
export function resetDoc(doc) {
  past.length = 0; future.length = 0;
  setState({ doc: { ...newDoc(), ...doc }, selection: [], selectedFeature: null, selectedBody: null, dirty: false });
}

export function log(t, k = "info") {
  setState((s) => ({ log: [...s.log.slice(-300), { t, k }] }));
}

export const layerOf = (doc, name) => doc.layers.find((l) => l.name === name) || doc.layers[0];
export const entColor = (doc, e) => (e.color && e.color !== "BYLAYER" ? e.color : layerOf(doc, e.layer).color);

// Shared, non-reactive runtime values (cursor, auth token getter, view hooks)
export const runtime = { cursor: [0, 0], getToken: null, signedIn: false, view2d: null, view3d: null, cursorSubs: new Set() };
export function setCursor(p) {
  runtime.cursor = p;
  runtime.cursorSubs.forEach((f) => f(p));
}
