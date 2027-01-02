// The layout of the title block: cells in millimetres, y down from its upper left corner. The one of ISO 7200 stands in
// for sheets without a layout of their own (sheet.tb = { w, h, cells: [{ id, key, x, y, w, h, size?, label?, text? }] }).
import { uid } from "./geom";
import { sheetById, valuesOf } from "./sheettpl";
import { TOLERANCES } from "./stdsheets";

// Title block fields: [key, label]. The first group is required by ISO 7200.
export const FIELDS = [
  ["owner", "Yasal sahip"], ["title", "Başlık"], ["number", "Belge no"], ["docType", "Belge türü"],
  ["creator", "Hazırlayan"], ["approver", "Onaylayan"], ["date", "Yayın tarihi"], ["sheetNo", "Sayfa"],
  ["subtitle", "Ek başlık"], ["dept", "Sorumlu bölüm"], ["ref", "Teknik referans"], ["status", "Belge durumu"],
  ["rev", "Rev."], ["lang", "Dil"], ["tol", "Genel tolerans"], ["material", "Malzeme"], ["mass", "Kütle"],
];
// Values that come from the model besides material and mass
export const MODEL_FIELDS = [["dims", "Dış ölçüler"], ["volume", "Hacim"], ["surface", "Yüzey alanı"]];
export const LABELS = { ...Object.fromEntries([...FIELDS, ...MODEL_FIELDS]), company: "Firma bilgisi", scale: "Ölçek", paper: "Kâğıt", logo: "", projection: "", text: "" };
// What a cell can show, as offered in the editor
export const CONTENTS = [
  ["", "Boş"], ...FIELDS.filter(([k]) => k !== "subtitle"), ["company", "Firma bilgisi"], ["logo", "Logo"], ["scale", "Ölçek"], ["projection", "İzdüşüm simgesi"], ["paper", "Kâğıt boyu"], ...MODEL_FIELDS, ["text", "Sabit yazı"], ["own", "Kendi alanım"],
];
export const isOwn = (key) => /^f_/.test(key);
const BIG = new Set(["owner", "title", "number", "scale"]);
export const sizeOf = (c) => c.size || (BIG.has(c.key) ? 3.5 : 2.5);

const C = (key, x, y, w, h) => ({ id: key, key, x, y, w, h });
export const ISO = { w: 180, h: 40, cells: [
  C("tol", 0, 0, 60, 8), C("material", 60, 0, 45, 8), C("mass", 105, 0, 22, 8), C("scale", 127, 0, 23, 8), C("projection", 150, 0, 30, 8),
  C("dept", 0, 8, 40, 8), C("ref", 40, 8, 45, 8), C("creator", 85, 8, 47, 8), C("approver", 132, 8, 48, 8),
  C("owner", 0, 16, 60, 24), C("docType", 60, 16, 60, 8), C("status", 120, 16, 60, 8),
  C("title", 60, 24, 60, 16), C("number", 120, 24, 60, 8),
  C("rev", 120, 32, 12, 8), C("date", 132, 32, 24, 8), C("lang", 156, 32, 10, 8), C("sheetNo", 166, 32, 14, 8),
] };
export const MIN = 4; // the smallest side of a cell
const EPS = 0.02, r2 = (v) => Math.round(v * 100) / 100, near = (a, b) => Math.abs(a - b) < EPS;

// Every edge goes through f, so that cells that touch keep touching
const warp = (tb, fx, fy) => ({ ...tb, w: fx(tb.w), h: fy(tb.h), cells: tb.cells.map((c) => { const x = fx(c.x), y = fy(c.y); return { ...c, x, y, w: r2(fx(r2(c.x + c.w)) - x), h: r2(fy(r2(c.y + c.h)) - y) }; }) });
export function resized(tb, w, h) {
  const kx = w / tb.w, ky = h / tb.h, small = (k, side) => tb.cells.some((c) => c[side] * k < MIN - EPS);
  if (!(w > 0) || !(h > 0) || (kx < 1 && small(kx, "w")) || (ky < 1 && small(ky, "h"))) return tb;
  return warp(tb, (x) => r2(x * kx), (y) => r2(y * ky));
}
// The title block of a sheet, made smaller where the frame has no room for it
export function tbOf(sheet, frame) {
  const tb = sheet.tb?.cells?.length ? sheet.tb : ISO, kx = Math.min(1, frame.w / tb.w), ky = Math.min(1, (frame.h * 0.8) / tb.h);
  return kx < 1 || ky < 1 ? warp(tb, (x) => r2(x * kx), (y) => r2(y * ky)) : tb;
}

// ---------- changing the layout ----------
const over = (a0, a1, b0, b1) => Math.min(a1, b1) - Math.max(a0, b0) > EPS;
const side = (axis) => (axis === "x" ? ["x", "w", "y", "h"] : ["y", "h", "x", "w"]);
// The border at a place: the cells before and after it that have to move together. axis "x" is a border that moves sideways.
export function borderOf(tb, axis, at, along) {
  const [p, s, q, t] = side(axis), before = [], after = [];
  const add = (c, L) => {
    if (L.includes(c)) return;
    L.push(c);
    for (const o of tb.cells) if (over(o[q], o[q] + o[t], c[q], c[q] + c[t])) { if (L === before && near(o[p], at)) add(o, after); if (L === after && near(o[p] + o[s], at)) add(o, before); }
  };
  for (const c of tb.cells) if (along > c[q] - EPS && along < c[q] + c[t] + EPS) { if (near(c[p] + c[s], at)) add(c, before); else if (near(c[p], at)) add(c, after); }
  if (!before.length && !after.length) return null;
  const all = [...before, ...after];
  return { axis, at, before: before.map((c) => c.id), after: after.map((c) => c.id), from: Math.min(...all.map((c) => c[q])), to: Math.max(...all.map((c) => c[q] + c[t])) };
}
// The border nearest to a point, within `tol`
export function borderAt(tb, [x, y], tol) {
  let best = null;
  for (const c of tb.cells) for (const [axis, at, v, along, a0, a1] of [["x", c.x, x, y, c.y, c.y + c.h], ["x", c.x + c.w, x, y, c.y, c.y + c.h], ["y", c.y, y, x, c.x, c.x + c.w], ["y", c.y + c.h, y, x, c.x, c.x + c.w]]) {
    const d = Math.abs(v - at);
    if (d <= tol && along >= a0 - EPS && along <= a1 + EPS && (!best || d < best.d)) best = { d, axis, at: r2(at), along };
  }
  return best && borderOf(tb, best.axis, best.at, best.along);
}
// Moves a border by d. The block stands in the lower right corner of the sheet, so its left and upper sides make it larger or smaller.
export function moveBorder(tb, b, d) {
  const [p, s] = side(b.axis), one = (id) => tb.cells.find((c) => c.id === id), outer = near(b.at, 0), end = near(b.at, tb[s]);
  if (outer || end) {
    const L = tb.cells.filter((c) => (outer ? near(c[p], 0) : near(c[p] + c[s], tb[s]))), g = r2(Math.max(outer ? -d : d, ...L.map((c) => MIN - c[s])));
    return { ...tb, [s]: r2(tb[s] + g), cells: tb.cells.map((c) => (L.includes(c) ? { ...c, [s]: r2(c[s] + g) } : outer ? { ...c, [p]: r2(c[p] + g) } : c)) };
  }
  const lo = Math.max(...b.before.map((id) => MIN - one(id)[s])), hi = Math.min(...b.after.map((id) => one(id)[s] - MIN)), g = r2(Math.min(Math.max(d, lo), hi));
  return { ...tb, cells: tb.cells.map((c) => (b.before.includes(c.id) ? { ...c, [s]: r2(c[s] + g) } : b.after.includes(c.id) ? { ...c, [p]: r2(c[p] + g), [s]: r2(c[s] - g) } : c)) };
}
// A cell gets the width or height that was typed: its right or lower border moves, on the edge of the block the other one
export function setSide(tb, id, s, v) {
  const c = tb.cells.find((x) => x.id === id), axis = s === "w" ? "x" : "y", [p, , q, t] = side(axis);
  if (!c || !(v >= MIN)) return tb;
  const last = near(c[p] + c[s], tb[s]), b = borderOf(tb, axis, r2(last ? c[p] : c[p] + c[s]), c[q] + c[t] / 2);
  return moveBorder(tb, b, last ? c[s] - v : v - c[s]);
}
export function split(tb, id, s) {
  const c = tb.cells.find((x) => x.id === id), p = s === "w" ? "x" : "y", half = Math.round(c[s]) / 2;
  if (c[s] < 2 * MIN) return { tb, id };
  const n = { id: uid("t"), key: "", x: c.x, y: c.y, w: c.w, h: c.h, [p]: r2(c[p] + half), [s]: r2(c[s] - half) };
  return { tb: { ...tb, cells: tb.cells.flatMap((x) => (x === c ? [{ ...c, [s]: half }, n] : [x])) }, id: n.id };
}
// Takes a cell out: the neighbours along one whole side grow into its place. Without such a side it only becomes empty.
export function removed(tb, id) {
  const c = tb.cells.find((x) => x.id === id);
  if (tb.cells.length < 2) return tb;
  for (const [axis, first] of [["x", 1], ["x", 0], ["y", 1], ["y", 0]]) {
    const [p, s, q, t] = side(axis), L = tb.cells.filter((o) => o !== c && near(first ? o[p] + o[s] : o[p], first ? c[p] : c[p] + c[s]) && over(o[q], o[q] + o[t], c[q], c[q] + c[t]));
    if (!L.length || !L.every((o) => o[q] > c[q] - EPS && o[q] + o[t] < c[q] + c[t] + EPS) || !near(L.reduce((n, o) => n + o[t], 0), c[t])) continue;
    return { ...tb, cells: tb.cells.filter((o) => o !== c).map((o) => (L.includes(o) ? { ...o, [s]: r2(o[s] + c[s]), ...(first ? {} : { [p]: c[p] }) } : o)) };
  }
  return { ...tb, cells: tb.cells.map((o) => (o === c ? { id: c.id, key: "", x: c.x, y: c.y, w: c.w, h: c.h } : o)) };
}
// A new row above the others
export function addRow(tb, h = 8) {
  const id = uid("t");
  return { id, tb: { ...tb, h: r2(tb.h + h), cells: [{ id, key: "", x: 0, y: 0, w: tb.w, h }, ...tb.cells.map((c) => ({ ...c, y: r2(c.y + h) }))] } };
}
export const setCell = (tb, id, patch) => ({ ...tb, cells: tb.cells.map((c) => (c.id === id ? { ...c, ...patch } : c)) });

// The values a sheet is asked for: those of ISO 7200, the company, and what its own title block shows besides them
export function fieldsOf(sheet) {
  if (sheet.tpl) { const L = valuesOf(sheet.tpl); return [...["title", "number"].filter((k) => !L.some(([q]) => q === k)).map((k) => [k]), ...L, ["sheetNo"]].map(([k, l]) => [k, l || LABELS[k] || k]); }
  const cells = sheet.tb?.cells || [], has = (k) => cells.some((c) => c.key === k);
  const F = [...FIELDS.slice(0, 3), ...FIELDS.filter(([k]) => k === "material" || k === "mass"), ...FIELDS.slice(3).filter(([k]) => k !== "material" && k !== "mass")];
  return [...F, ...MODEL_FIELDS.filter(([k]) => has(k)), ...cells.filter((c) => isOwn(c.key)).map((c) => [c.key, c.label || "Kendi alanım"])];
}

// ---------- the template for later drawings ----------
const KEY = "ocad.titleblock", KEPT = ["owner", "company", "logo", "tb", "dept", "creator", "approver", "tol", "paper", "orient", "projection", "tpl", ...TOLERANCES.map(([k]) => k)];
const kept = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
// of a sheet template only its name in the list is kept
export const template = () => { const { tpl, ...t } = kept(), own = tpl && sheetById(tpl); return own ? { ...t, tpl: own } : t; };
export function keepTemplate(sheet, keys = KEPT) {
  const now = kept();
  for (const k of keys) { if (sheet[k] || (sheet[k] === "" && TOLERANCES.some(([t]) => t === k))) now[k] = k === "tpl" ? sheet.tpl.id : sheet[k]; else delete now[k]; }
  try { localStorage.setItem(KEY, JSON.stringify(now)); return true; } catch { return false; }
}
