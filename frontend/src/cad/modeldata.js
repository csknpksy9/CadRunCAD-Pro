// What the title block knows from the model: material, mass, size. Values that were taken from the model (sheet.from)
// follow it; a value typed by hand stays.
import { fmt } from "./geom";
import { densityOf } from "./materials";
import { mechMaterial } from "./machmats";

const num = (v, n) => fmt(v, n).replace(".", ",");
export function facts(doc, bodies) {
  const B = (bodies || []).filter((b) => b.solid);
  if (!B.length) return {};
  const own = B.map((b) => { const m = mechMaterial(doc, b.src), set = doc.mats?.[b.src]; return set && set !== m?.name ? { name: set, text: set } : m || null; });
  const texts = [...new Set(own.map((m) => m?.text).filter(Boolean))], g = B.reduce((s, b, i) => s + (b.volume * (densityOf(doc, own[i]?.name) || NaN)) / 1000, 0);
  const box = [0, 1, 2].map((i) => Math.max(...B.map((b) => b.bbox[i + 3])) - Math.min(...B.map((b) => b.bbox[i]))), V = B.reduce((s, b) => s + b.volume, 0) / 1000, A = B.reduce((s, b) => s + (b.area || 0), 0) / 100;
  return {
    ...(texts.length && own.every(Boolean) ? { material: texts.length > 3 ? "Parça listesine bakın" : texts.join(" / ") } : {}),
    ...(g > 0 ? { mass: g >= 1000 ? `${num(g / 1000, 2)} kg` : `${num(g, 1)} g` } : {}),
    ...(box.every(Number.isFinite) ? { dims: box.map((v) => num(v, 1)).join(" × ") } : {}),
    ...(V > 0 ? { volume: `${num(V, 2)} cm³` } : {}), ...(A > 0 ? { surface: `${num(A, 1)} cm²` } : {}),
  };
}
// The changes a sheet needs to follow the model, or null
export function followed(sheet, now) {
  const from = sheet?.from || {}, patch = {};
  for (const k of new Set([...Object.keys(now), ...Object.keys(from)])) if ((sheet?.[k] ?? "") === (from[k] ?? "") && (now[k] ?? "") !== (from[k] ?? "")) patch[k] = now[k] ?? "";
  return Object.keys(patch).length ? { ...patch, from: { ...from, ...patch } } : null;
}
// A material chosen in the title block goes to the bodies that have none: the materials of the drawing with it, or null
export function given(doc, bodies, name) {
  if (!densityOf(doc, name)) return null;
  const L = (bodies || []).filter((b) => b.solid && !doc.mats?.[b.src] && !mechMaterial(doc, b.src)).map((b) => b.src);
  return L.length ? { ...doc.mats, ...Object.fromEntries(L.map((id) => [id, name])) } : null;
}
