// Model space, paper layouts and block editing. The entities of whichever space is open live in doc.entities, so every
// command works there unchanged; doc.space tells which one it is, and doc.model holds the model while another space is open.
//   { kind: "layout", id }       the paper of a layout
//   { kind: "vp", id, vp }       the model, worked on through viewport vp of a layout
//   { kind: "block", name }      the definition of a block
//   { kind: "sketch", id }       the sketch of a 3D feature, on its own plane
import { sheetGeom, placement, fitScale, sheetFrom } from "./sheet";
import { uid } from "./geom";
import { closeParts, isComponent, mapFeatures, openPart, swap, usedParts } from "./parts";
import { valuesOf } from "./constrain";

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

// ---------- a part of an assembly by itself ----------
// The name of the model that is open: of the part or subassembly that was entered, or of the document
export const modelName = (doc) => doc.parts?.[doc.part]?.name || doc.name || "";
// The name of what is on the screen: a sheet that shows one part goes by the name of that part
export const shownName = (doc) => { const l = activeLayout(doc); return (l ? doc.parts?.[l.part]?.name : modelName(doc)) || doc.name || ""; };
// The features a parts list counts: of the subassembly that is open or on the sheet, or of the whole
export const listedIn = (doc) => { const l = activeLayout(doc), id = l ? l.part : doc.part, q = closeParts(outOfSpace(doc)), F = q.parts?.[id]?.features; return F?.some(isComponent) ? F : q.features; };
// The drawing to write to a file: from a sheet of one part, or with that part open, only the sheets of that part
export const drawnAlone = (doc) => { const l = activeLayout(doc), id = l ? l.part : doc.part, q = pack(doc), L = id && layoutsOf(q).filter((x) => x.part === id); return L?.length ? { ...q, layouts: L } : q; };
const loose = ({ part, ...e }, id) => (part && part !== id ? { ...e, part } : e);
// The open part as a document of its own, with the parts it is made of, its drawings and its analyses
export function partAlone(doc) {
  const id = doc.part, whole = pack(doc), d = openPart(whole, id), used = usedParts(d.features, d.parts), lists = [d.features, ...[...used].map((k) => d.parts[k].features)], ids = new Set(lists.flat().flatMap((f) => [f.id, ...(f.params.ents || []).map((e) => e.id)]));
  const { up, part, parts, rollback, cloudId, sid, mech, sensors, cost, conf, cam, startAs, sheet = {}, ...rest } = d, { title, number, from, material, mass, dims, volume, surface, ...page } = sheet;
  const out = {
    ...swap(rest, d), name: modelName(d), startAs: d.features.some(isComponent) ? "asm" : "part", cloudId: null, sheet: page,
    ...(used.size ? { parts: Object.fromEntries([...used].map((k) => [k, parts[k]])) } : {}), ...(parts[id].conf ? { conf: parts[id].conf } : {}),
    cons: (d.cons || []).filter((c) => c.a.every((r) => ids.has(r[0]))), mats: Object.fromEntries(Object.entries(d.mats || {}).filter(([k]) => ids.has(k.split(/\W/)[0]))),
    layouts: (d.layouts || []).filter((l) => l.part === id).map(({ part: p, model, ...l }) => ({ ...l, entities: (l.entities || []).map((e) => (e.type === "sym" ? loose(e, id) : e)) })), studies: (d.studies || []).filter((s) => s.part === id).map((s) => loose(s, id)),
  };
  if (!out.layouts.length) delete out.layouts;
  // the 2D drawing belongs to the assembly; it comes along only where the part takes shapes or sizes from it
  const bare = { ...out, entities: [], blocks: {} }, was = valuesOf({ ...out, entities: whole.entities }), now = valuesOf(bare), gone = Object.keys(was).filter((n) => now[n] === undefined), drawn = new Set(whole.entities.map((e) => e.id));
  const said = gone.length ? JSON.stringify([lists, out.params]).toLowerCase() : "", needed = lists.flat().some((f) => f.params.link && f.params.src?.some((x) => drawn.has(x))) || gone.some((n) => said.includes(n.toLowerCase()));
  return needed ? out : { ...bare, blocks: out.layouts ? out.blocks : {} };
}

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
