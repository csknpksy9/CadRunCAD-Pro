// Sheet sets: the sheets of several drawings, numbered, listed and printed together.
//   set: { name, fields: { owner, ... }, prefix, sheets: [{ id, src, layout, no, title, group }], sources: { id: { name, doc, link, stamp } } }
// A set carries a copy of every drawing; copies are renewed from open tabs and linked files. A drawing carries the id of its copy (doc.sid).
import { getState, setState, log, newTab, resetDoc, switchTab, tabDoc, goSpace } from "./store";
import { uid } from "./geom";
import { store } from "./autosave";
import { layoutsOf, layoutSheet, pack } from "./spaces";
import { pickLinked, readLinked } from "./files";
import { download, pickFile, readDrawing } from "./io";
import { plotPages } from "./plot";

export const emptySet = () => ({ name: "Pafta seti", fields: {}, prefix: "", sheets: [], sources: {} });
const keep = (set) => { store("readwrite", (o) => o.put(JSON.stringify(set), "sheetset")).catch(() => {}); };
export function putSet(f) { const set = typeof f === "function" ? f(getState().sheetset || emptySet()) : f; setState({ sheetset: set }); keep(set); }
export async function loadSet() { if (!getState().sheetset) { const s = await store("readonly", (o) => o.get("sheetset")).catch(() => null); setState({ sheetset: s ? JSON.parse(s) : emptySet() }); } }

const pad = (i, n) => String(i).padStart(Math.max(2, String(n).length), "0");
export const renumber = (set) => ({ ...set, sheets: set.sheets.map((s, i) => ({ ...s, no: `${set.prefix || ""}${pad(i + 1, set.sheets.length)}` })) });
const bound = new Map(); // copy → the tab it came from in this session, which may be renamed
// Adds the layouts of a drawing that the set does not have yet
export function addDrawing(set, doc, more = {}) {
  const d = pack(doc), known = set.sources[d.sid], id = known && (known.name === d.name || (more.tab && bound.get(d.sid) === more.tab)) ? d.sid : uid("s"), old = set.sources[id];
  d.sid = id;
  const have = new Set(set.sheets.filter((s) => s.src === id).map((s) => s.layout)), L = layoutsOf(d).filter((l) => !have.has(l.id));
  const sheets = L.map((l) => { const s = layoutSheet(d, l); return { id: uid("p"), src: id, layout: l.id, no: "", title: l.sheet?.title || (layoutsOf(d).length > 1 ? `${s.title} ${l.name}`.trim() : s.title), group: "" }; });
  const n = set.sheets.length;
  return { ...set, sources: { ...set.sources, [id]: { ...old, name: d.name, doc: d, ...(more.link ? more : {}) } }, sheets: [...set.sheets, ...sheets.map((s, i) => ({ ...s, no: `${set.prefix || ""}${pad(n + i + 1, n + sheets.length)}` }))] };
}
export function addOpen() {
  const tab = getState().activeTab;
  putSet((s) => {
    const next = addDrawing(s, getState().doc, { tab }), id = Object.keys(next.sources).find((k) => next.sources[k] !== s.sources[k]);
    bound.set(id, tab);
    setState((x) => ({ doc: { ...x.doc, sid: id } }));
    return next;
  });
}
export async function addFile() {
  const { file, link } = await pickLinked(".dwg,.dxf,.cadrun,.kadran,.ocad,.zip");
  if (!file) return;
  const { doc } = await readDrawing(file);
  putSet((s) => addDrawing(s, { ...doc, name: file.name.replace(/\.[^.]+$/, "") }, link ? { link, stamp: file.lastModified } : {}));
}
export function dropSheet(id) { putSet((s) => { const sheets = s.sheets.filter((p) => p.id !== id), used = new Set(sheets.map((p) => p.src)); return { ...s, sheets, sources: Object.fromEntries(Object.entries(s.sources).filter(([k]) => used.has(k))) }; }); }
export const moveSheet = (i, d) => putSet((s) => { const l = [...s.sheets], j = i + d; if (j < 0 || j >= l.length) return s; [l[i], l[j]] = [l[j], l[i]]; return { ...s, sheets: l }; });
export const patchSheet = (id, p) => putSet((s) => ({ ...s, sheets: s.sheets.map((x) => (x.id === id ? { ...x, ...p } : x)) }));

const openTab = (id, src) => getState().tabs.find((t) => { const d = tabDoc(t.id); return d?.sid === id && (d.name === src.name || bound.get(id) === t.id); });
// Brings the copies up to date
export async function renew(ask = true) {
  const set = getState().sheetset, sources = { ...set.sources };
  for (const [id, s] of Object.entries(sources)) {
    const t = openTab(id, s);
    if (t) { sources[id] = { ...s, doc: pack(tabDoc(t.id)), name: tabDoc(t.id).name }; continue; }
    if (!s.link) continue;
    const r = await readLinked(s.link, ask);
    if (r.file && r.file.lastModified !== s.stamp) try { sources[id] = { ...s, doc: { ...(await readDrawing(r.file)).doc, name: s.name }, stamp: r.file.lastModified }; } catch (e) { log(`${s.name} okunamadı: ${e.message}`, "err"); }
  }
  // sheets whose layout was deleted meanwhile leave the set
  const lost = set.sheets.filter((p) => !layoutsOf(sources[p.src].doc).some((l) => l.id === p.layout));
  if (lost.length) log(`Paftası silinmiş ${lost.length} satır setten çıkarıldı: ${lost.map((p) => p.title).join(", ")}`, "warn");
  putSet((s) => ({ ...s, sources, sheets: s.sheets.filter((p) => !lost.includes(p)) }));
  return getState().sheetset;
}
// What a sheet says in its title block as part of the set
export const pageOf = (set, p, i) => {
  const { doc } = set.sources[p.src], l = layoutsOf(doc).find((x) => x.id === p.layout) || layoutsOf(doc)[0], own = Object.fromEntries(Object.entries(set.fields).filter(([, v]) => v));
  return [{ ...layoutSheet(doc, l), ...own, title: p.title, number: p.no, sheetNo: `${i + 1}/${set.sheets.length}` }, l, doc];
};
export async function publish() {
  const set = await renew();
  if (!set.sheets.length) return log("Sette pafta yok", "err");
  return plotPages(set.sheets.map((p, i) => pageOf(set, p, i)), set.name);
}
export function openSheet(p) {
  const set = getState().sheetset, s = set.sources[p.src], t = openTab(p.src, s);
  setState({ dialog: null });
  if (t) switchTab(t.id);
  else { newTab(); resetDoc({ ...s.doc, sid: p.src }); bound.set(p.src, getState().activeTab); }
  goSpace({ kind: "layout", id: p.layout });
  setState({ zoomFit2d: Date.now() });
}
export function saveSet() { const s = getState().sheetset; return download(JSON.stringify({ app: "CADRUN", kind: "sheetset", version: 1, ...s }), `${s.name.replace(/[^\wğüşöçıİĞÜŞÖÇ -]/g, "") || "set"}.cadrunset`, "application/json"); }
export async function openSet() {
  const f = await pickFile(".cadrunset,.kadranset,.ocset");
  if (!f) return;
  const { app, kind, version, ...s } = JSON.parse(await f.text());
  if (kind !== "sheetset") throw new Error("Bu dosya bir pafta seti değil");
  putSet({ ...emptySet(), ...s });
}
// Rows of the sheet list
export const listCells = (set) => [["No", "Başlık", "Çizim", "Grup"], ...set.sheets.map((p) => [p.no, p.title, set.sources[p.src]?.name || "", p.group || ""])];
