// The sizes of a feature written on the model: those of its sketches and its own values, each changed in place.
import { getState, setState, setFeatures, commit, log, within } from "./store";
import { SOLID, isSolid, screwed } from "./featuredefs";
import { paramsOf } from "./commands3d";
import { evalFormula, fromFrame, isFormula, isGuide, namesOf, needs, readValue, sketchLines, toFrame } from "./solid";
import { sketchOf } from "./spaces";
import { dimGeom, num } from "./dims";
import { sizesOf } from "./drive";
import { applyValue, parText, shownValue } from "./commandsValue";
import { samplePts } from "./geom";
import { calc } from "./calc";
import { entsOf, readShaft, resize, shaftOf } from "./shaftedit";

const SIGN = { diameter: "Ø", radius: "R", jogged: "R" };
const HELD = new Set(["linear", "aligned", "radius", "diameter", "angular", "arclen", "jogged"]);
export const sketchesOf = (f, F) => (f.type === "sketch" ? [f.id] : needs(f, F).filter((n) => F.some((x) => x.id === n && x.type === "sketch" && x.params.ents)));

// The sizes that say how large the shapes of a sketch are: its dimensions, then what no dimension tells yet.
export function sketchSizes(ents) {
  const dims = ents.filter((e) => e.type === "dim" && HELD.has(e.kind)), seen = new Set(), out = [];
  const key = (d) => {
    const v = +shownValue(d).toFixed(3);
    if (d.kind === "angular") return `a${v}`;
    if (d.c) return `r${+d.r.toFixed(3)}`;
    const q = d.rotated === "h" ? [1, 0] : d.rotated === "v" ? [0, 1] : [d.p2[0] - d.p1[0], d.p2[1] - d.p1[1]], a = ((Math.atan2(q[1], q[0]) * 180) / Math.PI + 360.05) % 180;
    return `l${v}/${Math.floor(a * 10)}`;
  };
  for (const d of dims) { seen.add(key(d)); out.push(d); }
  for (const e of ents) if (e.type !== "dim" && !isGuide(e) && !e.org && !e.xr) for (const d of sizesOf(e)) {
    const k = key(d);
    if (seen.has(k) || out.length >= 40) continue; // the other side of a rectangle says the same
    seen.add(k); out.push(d);
  }
  return out;
}

// A shaft of the machine elements is told by its steps: their lengths, their diameters, and the whole length
function shaftItems(s, sk, up) {
  const e = shaftOf(s.doc, sk), ents = e && entsOf(s.doc, sk), sh = ents && readShaft(e, ents);
  if (!sh) return null;
  const set = (where) => (raw) => {
    const v = calc(String(raw).replace(/^=/, "").replace(/[Ø]/g, "").trim());
    if (v == null) return "Bir sayı yazın";
    return within({ kind: "sketch", id: sk }, () => { const r = resize(getState().doc, sk, where, v), no = r ? r.error || commit(() => r.doc) : "Mil kesiti elle değiştirilmiş; taslağı açıp düzenleyin"; if (!no) log(`${where === "total" ? "Toplam boy" : `${where[1] + 1}. kademe ${where[0] === "L" ? "boyu" : "çapı"}`} ${num(v, 4)} mm`, "result"); return no; });
  };
  const top = Math.max(...sh.S.map((q) => q.r)), gap = top * 0.35, item = (key, name, sign, v, p, lines, where) => ({ key: `${sk}/${key}`, name, text: `${sign}${num(v, 4)}`, start: num(v, 4), at: up(p), row: 0, lines: lines.map((l) => l.map(up)), set: set(where) });
  const bar = (x0, x1, y) => [[[x0, y], [x1, y]], [[x0, y - gap / 4], [x0, y + gap / 4]], [[x1, y - gap / 4], [x1, y + gap / 4]]], hi = sh.y + top + gap, all = sh.y + top + 2.6 * gap;
  return [...sh.S.map((q, i) => item(`L${i}`, null, "", q.x1 - q.x0, [(q.x0 + q.x1) / 2, hi], bar(q.x0, q.x1, hi), ["L", i])), ...sh.S.map((q, i) => item(`d${i}`, null, "Ø", 2 * q.r, [(q.x0 + q.x1) / 2, sh.y - q.r], [], ["d", i])),
    ...(sh.S.length > 1 ? [item("all", "Toplam", "", sh.x1 - sh.x0, [(sh.x0 + sh.x1) / 2, all], bar(sh.x0, sh.x1, all), "total")] : [])];
}

const valueText = (raw, names, unit) => { const v = evalFormula(raw, names); return `${v == null ? "?" : num(+v, 4)}${unit}${isFormula(raw) ? " ƒ" : ""}`; };
// The middle of the model dropped onto a reference plane
function onPlane(s, id) {
  const F = s.frames[id], B = s.bodies, c = B.length ? [0, 1, 2].map((i) => (Math.min(...B.map((b) => b.bbox[i])) + Math.max(...B.map((b) => b.bbox[i + 3]))) / 2) : [0, 0, 0];
  return F && fromFrame(F, ...toFrame(F, c).slice(0, 2));
}
// What is written on the model for a feature: { key, text, start, at, lines, row, set(text) → error or null }
export function editItems(s, id) {
  const F = s.doc.features, f = F.find((x) => x.id === id);
  if (!f) return [];
  const names = namesOf(s.doc), out = [], own = sketchesOf(f, F);
  for (const sk of own) {
    const fr = s.frames[sk];
    if (!fr) continue;
    const up = (p) => fromFrame(fr, p[0], p[1]), steps = shaftItems(s, sk, up);
    if (steps) { out.push(...steps); continue; }
    for (const [i, d] of sketchSizes(sketchOf(s.doc, sk).params.ents).entries()) {
      const g = dimGeom(d), v = shownValue(d);
      out.push({ key: `${sk}/${d.id || i}`, text: `${SIGN[d.kind] || ""}${num(v, 4)}${d.kind === "angular" ? "°" : ""}${d.par && isNaN(+d.par.expr) ? " ƒ" : ""}`, start: d.par ? parText(d) : num(v, 4), at: up(g.text.p), row: 0,
        lines: d.id || d.c ? g.lines.map((l) => l.map(up)) : [], set: (raw) => within({ kind: "sketch", id: sk }, () => applyValue(d, raw)) });
    }
  }
  const box = isSolid(f) ? f.params : null, defs = f.type === "sketch" ? [] : isSolid(f) ? SOLID[f.type].params.filter((d) => ["num", "len"].includes(d.t) && !d.in && (!d.when || d.when(f.params)) && (d.t === "len" || (f.params[d.k] ?? d.d) !== 0)) : paramsOf(f.type).map(([k, l, d]) => ({ k, l, d, t: "num" }));
  const face = s.bodies.flatMap((b) => b.faces || []).find((x) => x.f.split("/")[0] === f.id), body = s.bodies.find((b) => b.id === (s.owners[f.id] || f.params.target || f.id)), spot = face?.p || (body && [0, 1, 2].map((i) => (body.bbox[i] + body.bbox[i + 3]) / 2)) || (f.type === "plane" && onPlane(s, f.id)) || [0, 0, 0];
  let row = 0;
  for (const d of defs) {
    const raw = f.params[d.k] ?? d.d, rise = box && f.type === "extrude" && d.k === "h" && lift(s, f, own[0], +evalFormula(raw, names)), deg = /°$/.test(d.l);
    out.push({ key: `${f.id}/${d.k}`, name: rise ? null : d.l.replace(/°$/, ""), text: valueText(raw, names, deg ? "°" : ""), start: String(raw).replace(".", isFormula(raw) ? "." : ","), at: rise ? rise.at : spot, row: rise ? 0 : row++, lines: rise ? rise.lines : [], own: true, set: (t) => setParam(f.id, d, t) });
  }
  return out;
}
// The arrow along the height of an extrusion, beside its profile
function lift(s, f, sk, h) {
  const fr = s.frames[sk], p = f.params;
  if (!fr || !(h > 0)) return null;
  const P = sketchLines(sketchOf(s.doc, sk).params.ents).filter((q) => !q.guide).flatMap((q) => q.pts);
  if (!P.length) return null;
  const lo = [0, 1].map((k) => Math.min(...P.map((q) => q[k]))), hi = [0, 1].map((k) => Math.max(...P.map((q) => q[k]))), out = Math.hypot(hi[0] - lo[0], hi[1] - lo[1]) * 0.08;
  const way = (p.flip ? -1 : 1) * (p.op === "cut" ? -1 : 1), from = +evalFormula(p.from || 0, namesOf(s.doc)) || 0, a = p.end === "sym" ? from - h / 2 : from, b = p.end === "sym" ? from + h / 2 : from + way * h, at = (x, w) => fromFrame(fr, x, lo[1], w), x = lo[0] - out;
  return { at: at(x, (a + b) / 2), lines: [[at(x, a), at(x, b)], [at(lo[0], a), at(x - out * 0.3, a)], [at(lo[0], b), at(x - out * 0.3, b)]] };
}
function setParam(id, d, raw) {
  const v = readValue(raw, getState().doc);
  if (v == null) return `"${raw}" hesaplanamıyor`;
  if (d.t === "len" && typeof v === "number" && !(v > 0)) return "Sıfırdan büyük olmalı";
  return setFeatures((l) => l.map((x) => (x.id !== id ? x : { ...x, params: x.type === "hole" && d.k === "size" ? screwed({ ...x.params, [d.k]: v }) : { ...x.params, [d.k]: v } })));
}
// The far face of an extrusion can be pulled: where from, which way, and how its height follows
export function pullOf(s, f, q) {
  const p = f?.params, end = p?.end || "blind";
  if (f?.type !== "extrude" || !isSolid(f) || !q.flat || q.ref.f !== `${f.id}/end` || !q.nrm || !["blind", "sym"].includes(end) || typeof (p.h ?? 20) !== "number") return null;
  const h = p.h ?? 20, k = (p.op === "cut" ? -1 : 1) * (end === "sym" ? 2 : 1);
  return { h, to: (t) => +(h + k * t).toFixed(6), set: (v) => setParam(f.id, { k: "h", t: "len" }, String(v)) };
}
// Outlines of the sketches of a feature, in space
export const editLines = (s, id) => { const f = s.doc.features.find((x) => x.id === id); return f ? sketchesOf(f, s.doc.features).flatMap((sk) => (s.frames[sk] ? sketchOf(s.doc, sk).params.ents.filter((e) => !["dim", "text", "mtext", "point"].includes(e.type) && !isGuide(e)).map((e) => samplePts(e).map((p) => fromFrame(s.frames[sk], p[0], p[1]))) : [])) : []; };

export function editFeature(id) {
  const s = getState(), f = s.doc.features.find((x) => x.id === id);
  if (!f) return false;
  setState({ edit3d: id, selectedFeature: id, selectedBody: null, pick3d: [], hover3d: null, mode: "3d" });
  if (!editItems(getState(), id).length) { setState({ edit3d: null }); log(`${f.name} için model üzerinde değişecek bir ölçü yok; sağdaki panele bakın`, "warn"); return false; }
  log(`${f.name}: değiştirmek istediğiniz ölçüye tıklayın, yeni değeri yazıp Enter'a basın. Bitince Esc.`);
  return true;
}
export const endEdit = () => { if (getState().edit3d) setState({ edit3d: null }); };
