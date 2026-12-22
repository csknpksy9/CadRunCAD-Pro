// Model space, paper layouts and block editing. The entities of whichever space is open live in doc.entities, so every
// command works there unchanged; doc.space tells which one it is, and doc.model holds the model while another space is open.
//   { kind: "layout", id }       the paper of a layout
//   { kind: "vp", id, vp }       the model, worked on through viewport vp of a layout
//   { kind: "block", name }      the definition of a block
//   { kind: "sketch", id }       the sketch of a 3D feature, on its own plane
import { sheetGeom, placement, fitScale, sheetFrom } from "./sheet";
import { uid } from "./geom";
import { closeParts, mapFeatures } from "./parts";

export const FIRST = { id: "L1", name: "Layout1" };
export const layoutsOf = (doc) => (doc.layouts?.length ? doc.layouts : [FIRST]);
export const modelEnts = (doc) => doc.model || doc.entities;
export const activeLayout = (doc) => (doc.space && !["block", "sketch"].includes(doc.space.kind) ? layoutsOf(doc).find((l) => l.id === doc.space.id) : null);

// The document as it is saved and exported: no space and no part open.
export const pack = (doc) => closeParts(outOfSpace(doc));
// Every entity back in its own place; a part that is open stays open.
export function outOfSpace(doc) {
  const s = doc.space;
  if (!s) return doc;
  const { space, model, ...d } = doc;
  if (s.kind === "layout") return { ...d, entities: model, layouts: layoutsOf(doc).map((l) => (l.id === s.id ? { ...l, entities: doc.entities } : l)) };
  if (s.kind === "block") return { ...d, entities: model, blocks: { ...doc.blocks, [s.name]: { ...doc.blocks[s.name], entities: doc.entities } } };
  if (s.kind === "sketch") return { ...d, entities: model, features: putSketch(doc.features, s.id, doc.entities) };
  return d;
}
export const sketchOf = (doc, id) => doc.features.find((f) => f.id === id && f.type === "sketch");
const putSketch = (feats, id, ents) => (feats.some((f) => f.id === id && f.params.ents !== ents) ? feats.map((f) => (f.id === id ? { ...f, params: { ...f.params, ents } } : f)) : feats);

// Every object of a drawing, wherever it lives, changed by f
export const everyEnt = (d, f) => {
  const m = (l) => l && l.map(f);
  const q = mapFeatures(d, (F) => (F.some((x) => x.params?.ents) ? F.map((x) => (x.params?.ents ? { ...x, params: { ...x.params, ents: m(x.params.ents) } } : x)) : F));
  return { ...q, entities: m(d.entities), ...(d.model ? { model: m(d.model) } : {}), ...(d.layouts ? { layouts: d.layouts.map((l) => (l.entities ? { ...l, entities: m(l.entities) } : l)) } : {}), blocks: Object.fromEntries(Object.entries(d.blocks || {}).map(([n, b]) => [n, { ...b, entities: m(b.entities) }])) };
};

// The sheet of a layout: the first one shares the drawing's own page setup, the others keep what differs.
export const layoutSheet = (doc, l = activeLayout(doc) || layoutsOf(doc)[0]) => {
  const s = sheetFrom(doc, l.sheet);
  return { ...s, scale: s.scale || fitScale(doc, s) };
};

// The viewport a new layout starts with: the whole drawing at the sheet's scale, beside the title block.
export function autoViewport(doc, sheet, old = {}) {
  const { ext: b, area: a } = placement(doc, sheet), { H } = sheetGeom(sheet), g = 3;
  return { id: uid(), layer: "0", color: "BYLAYER", ...old, type: "viewport", auto: true, p: [a.x + a.w / 2, H - a.y - a.h / 2], w: a.w + 2 * g, h: a.h + 2 * g, vc: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], scale: sheet.scale };
}
export const layoutEnts = (doc, l, sheet = layoutSheet(doc, l)) => (doc.space?.kind === "layout" && doc.space.id === l.id ? doc.entities : l.entities || [autoViewport(doc, sheet)]).map((e) => (e.auto && e.type === "viewport" ? autoViewport(doc, sheet, e) : e));

export function enter(doc, space) {
  const d = outOfSpace(doc);
  if (!space) return d;
  if (space.kind === "layout") {
    const l = layoutsOf(d).find((x) => x.id === space.id) || layoutsOf(d)[0];
    return { ...d, layouts: layoutsOf(d), model: d.entities, entities: layoutEnts(d, l), space: { kind: "layout", id: l.id } };
  }
  if (space.kind === "block") return d.blocks[space.name] ? { ...d, model: d.entities, entities: d.blocks[space.name].entities, space } : d;
  if (space.kind === "sketch") return sketchOf(d, space.id) ? { ...d, model: d.entities, entities: sketchOf(d, space.id).params.ents || [], space } : d;
  const l = layoutsOf(d).find((x) => x.id === space.id);
  return { ...d, layouts: layoutsOf(d).map((x) => (x === l ? { ...x, entities: layoutEnts(d, x) } : x)), space };
}

// ---------- viewports ----------
export const vpToPaper = (vp, p) => [vp.p[0] + (p[0] - vp.vc[0]) * vp.scale, vp.p[1] + (p[1] - vp.vc[1]) * vp.scale];
export const vpToModel = (vp, p) => [vp.vc[0] + (p[0] - vp.p[0]) / vp.scale, vp.vc[1] + (p[1] - vp.p[1]) / vp.scale];
export const vpOutline = (vp) => vp.clip || [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, y]) => [vp.p[0] + (x * vp.w) / 2, vp.p[1] + (y * vp.h) / 2]);
export const activeVp = (doc) => (doc.space?.kind === "vp" ? activeLayout(doc)?.entities?.find((e) => e.id === doc.space.vp) : null);
export const patchVp = (doc, patch) => ({ ...doc, layouts: doc.layouts.map((l) => (l.id === doc.space.id ? { ...l, entities: l.entities.map((e) => (e.id === doc.space.vp ? { ...e, auto: false, ...patch } : e)) } : l)) });

// Viewports that were changed by hand no longer follow the page setup.
export const settle = (prev, ents) => {
  if (!ents.some((e) => e.auto && e.type === "viewport")) return ents;
  const old = new Map(prev.map((e) => [e.id, e]));
  return ents.map((e) => (e.auto && e.type === "viewport" && old.has(e.id) && old.get(e.id) !== e ? { ...e, auto: false } : e));
};
// Dimensions placed on paper over a viewport show the size in the model.
export const paperDims = (prev, ents) => {
  const vps = ents.filter((e) => e.type === "viewport");
  if (!vps.length) return ents;
  const old = new Set(prev.map((e) => e.id)), inside = (v, p) => p && Math.abs(p[0] - v.p[0]) <= v.w / 2 && Math.abs(p[1] - v.p[1]) <= v.h / 2;
  return ents.map((e) => { if (e.type !== "dim" || e.vs || old.has(e.id)) return e; const v = vps.find((x) => inside(x, e.p1 || e.c)); return v ? { ...e, vs: v.scale } : e; });
};
