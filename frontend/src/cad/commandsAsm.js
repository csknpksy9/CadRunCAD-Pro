// Assemblies: parts, their placed copies, mates between them, clashes, exploded view and the list of parts.
import axios from "axios";
import { register, run } from "./engine";
import { getState, setState, commit, log } from "./store";
import { fmt, uid } from "./geom";
import { addFeature } from "./commands3d";
import { densityOf } from "./materials";
import { partMaterials } from "./matfile";
import { closePart, countParts, everyFeature, freshIds, isAssembly, isComponent, mapFeatures, openPart, swap, usedParts, wouldLoop } from "./parts";
import { namesOf, payload, rewrite } from "./solid";
import { renameInConfs } from "./configs";
import { isPar, swapName, usedNames } from "./constrain";
import { listedIn, outOfSpace, pack } from "./spaces";
import { MATES, ONE, inverse, kindsFor, motion, moveBy, mul, placesOf, proposal, reflection, turnBy } from "./mates";
import { API, readSolid } from "./io";
import { OPENS } from "./formats";
import { choose, pick } from "./commandsSketch";
import { isComp, patchComp } from "./placing";

const doc = () => getState().doc;
const byId = (id) => doc().features.find((f) => f.id === id);
const fresh = (d, base) => { const N = new Set(Object.values(d.parts || {}).map((p) => p.name)); if (!N.has(base)) return base; let i = 2; while (N.has(`${base} ${i}`)) i++; return `${base} ${i}`; };
const shown = (more = {}) => setState({ selectedFeature: null, selectedBody: null, pick3d: [], hover3d: null, live: null, mode: "3d", ribbon: doc().part ? "3b" : "montaj", ...more });

// ---------- parts ----------
// Everything that was modelled so far becomes the first part, fixed where it is.
function toAssembly(d, name) {
  const pid = uid("p"), cid = uid("f");
  const { conf, ...rest } = swap(d, {});
  return { ...rest, parts: { ...d.parts, [pid]: { name: fresh(d, name), features: d.features, ...(conf ? { conf } : {}), ...swap({}, d) } }, rollback: null, features: [{ id: cid, type: "component", name: fresh(d, name), params: { part: pid, m: ONE, fixed: 1 }, suppressed: false }], ...(d.studies ? { studies: d.studies.map((q) => (q.part ? q : { ...q, part: pid })) } : {}) };
}
const loosePart = (d) => !isAssembly(d) && d.features.length > 0;
register("ASSEMBLY", function* () {
  const d = outOfSpace(doc());
  if (isAssembly(d)) return log("Bu belge zaten bir montaj", "warn");
  if (!d.features.length) return log("Boş belgeye PARCAEKLE ile parça ekleyin veya YENIPARCA ile yeni parça başlatın", "warn");
  const r = yield { kind: "text", msg: "Bu modelin parça adı <Parça1>" };
  if (r.type === "cancel") return;
  commit(() => toAssembly(d, r.s?.trim() || "Parça1"));
  shown();
  log("Model artık bir montajın ilk parçası ve yerinde sabit. Yeni parça: YENIPARCA, dosyadan parça: PARCAEKLE, ilişki: ILISKI", "result");
}, { alias: ["MONTAJ"], mode: "3d" });

export function enterPart(id) {
  const d = doc();
  if (!d.parts?.[id]) return log("Parça bulunamadı", "err");
  setState({ doc: openPart(outOfSpace(d), id), dirty: true });
  shown({ zoomFit3d: Date.now(), explode: 0, section: null });
  log(`${d.parts[id].name} parçası açıldı. Bitince "Montaja dön".`);
}
export function leavePart() {
  if (!doc().part) return log("Açık bir parça yok", "warn");
  setState({ doc: closePart(outOfSpace(doc())) });
  shown({ zoomFit3d: Date.now() });
}
register("NEWPART", function* () {
  const r = yield { kind: "text", msg: "Yeni parçanın adı <Parça>" };
  if (r.type === "cancel") return;
  let d = outOfSpace(doc());
  if (loosePart(d)) d = toAssembly(d, "Parça1");
  const pid = uid("p"), name = fresh(d, r.s?.trim() || "Parça");
  commit(() => ({ ...d, parts: { ...d.parts, [pid]: { name, features: [] } }, features: [...d.features, { id: uid("f"), type: "component", name, params: { part: pid, m: ONE, ...(d.features.length ? {} : { fixed: 1 }) }, suppressed: false }] }));
  enterPart(pid);
}, { alias: ["YENIPARCA"], mode: "3d" });
register("EDITPART", function* () {
  const f = byId(getState().selectedFeature), q = f && isComponent(f) ? { ref: { feature: f.id } } : yield* pick("Açılacak bileşeni seçin", ["feature"]), c = q && byId(q.ref.feature);
  if (!c) return;
  if (!isComponent(c)) return log("Bu bir bileşen değil", "err");
  enterPart(c.params.part);
}, { alias: ["PARCADUZENLE"], mode: "3d" });
register("CLOSEPART", () => leavePart(), { alias: ["MONTAJADON"], mode: "3d" });

export function renamePart(id, name) {
  const d = doc(), old = d.parts[id].name;
  if (!name.trim() || name === old) return;
  const n = fresh(d, name.trim());
  commit((q) => mapFeatures({ ...q, parts: { ...q.parts, [id]: { ...q.parts[id], name: n } } }, (F) => (F.some((f) => isComponent(f) && f.params.part === id && f.name.startsWith(old)) ? F.map((f) => (isComponent(f) && f.params.part === id && f.name.startsWith(old) ? { ...f, name: n + f.name.slice(old.length) } : f)) : F)));
}
export const paintPart = (id, color) => commit((d) => ({ ...d, parts: { ...d.parts, [id]: { ...d.parts[id], color } } }));
export function dropPart(id) {
  const d = doc();
  if (everyFeature(d).some((f) => isComponent(f) && f.params.part === id) || d.part === id) return log("Bu parça montajda kullanılıyor", "warn");
  const { [id]: gone, ...parts } = d.parts;
  commit(() => ({ ...d, parts }));
  log(`${gone.name} belgeden çıkarıldı`, "result");
}

// ---------- placing ----------
const shift = (v) => motion([0, 0, 0], [0, 0, 0], v);
const boxOf = (list) => list.reduce((b, q) => q.bbox.map((v, i) => (i < 3 ? Math.min : Math.max)(v, b[i])), [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]);
// Beside what is there, standing free
function besides(id) {
  const all = getState().bodies, own = doc().features.find((f) => isComponent(f) && f.params.part === id), B = own && all.filter((b) => b.id.split("/")[0] === own.id);
  if (!all.length) return ONE;
  const a = boxOf(all), b = B?.length ? boxOf(B) : [0, 0, 0, 0, 0, 0], m = B?.length ? own.params.m : ONE;
  return mul(shift([a[3] + Math.max(5, (a[3] - a[0]) * 0.1) - b[0], 0, 0]), m);
}
function place(id, m) {
  const d = doc();
  if (wouldLoop(d, id)) return void log("Bir montaj kendi içine konamaz", "err");
  const f = addFeature("component", { part: id, m, ...(d.features.some(isComponent) ? {} : { fixed: 1 }) }, d.parts[id].name);
  const made = f && seats(doc(), f.id);
  if (made?.length) { commit((q) => ({ ...q, features: [...q.features, ...made] })); log(`${f.name}, aynı adlı montaj referansıyla yerine bağlandı (${made.length} ilişki)`, "result"); }
  return f;
}
// ---------- parts that find their place by themselves ----------
const refsIn = (d, c) => (d.parts?.[c.params.part]?.features || []).filter((f) => f.type === "materef" && !f.suppressed);
const inPart = (c, r) => (r.f ? { ...r, f: `${c}/${r.f}` } : r.e ? { ...r, e: r.e.map((x) => (x ? `${c}/${x}` : x)), ...(r.x ? { x: `${c}/${r.x}` } : {}) } : { ...r, c });
// Mates between a new component and the first other one that has a mate reference of the same name
export function seats(d, id) {
  const c = d.features.find((f) => f.id === id), key = (f) => f.name.trim().toLocaleLowerCase("tr").replace(/_\d+$/, "");
  for (const a of refsIn(d, c)) for (const o of d.features.filter((f) => isComponent(f) && f.id !== id && !f.suppressed)) {
    const b = refsIn(d, o).find((x) => key(x) === key(a));
    if (b) return ["a", "b", "c"].filter((k) => a.params[k] && b.params[k]).map((k, i) => { const kind = a.params[`k${k}`] || "coincident"; return { id: uid("f"), type: "mate", name: `${MATES[kind]} (${a.name}) ${i + 1}`, suppressed: false, params: { k: kind, a: inPart(id, a.params[k]), b: inPart(o.id, b.params[k]), flip: 0, seat: id } }; });
  }
  return [];
}
// Which way round such mates go is known once the geometry is there: flat faces come to lie on each other, and axes follow them.
export function seated(d, geo) {
  const L = d.features.filter((f) => f.type === "mate" && f.params.seat && geo[f.id]);
  if (!L.length) return d;
  const P = placesOf(d), dir = (g) => g.n || g.d, along = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], turn = new Map();
  for (const f of L) {
    const [a, b] = geo[f.id], lie = L.map((x) => geo[x.id]).find((g) => g[0].t === "plane" && g[1].t === "plane"), flat = a.t === "plane" && b.t === "plane", k = kindsFor(a, b);
    let flip = flat ? 1 : 0;
    if (!flat && dir(a) && dir(b)) { const way = lie && -along(dir(a), lie[0].n) * along(dir(b), lie[1].n); flip = way && Math.abs(way) > 0.01 ? (way < 0 ? 1 : 0) : proposal("concentric", [a, b], P).flip; }
    turn.set(f.id, { k: k.includes(f.params.k) ? f.params.k : k[0] || f.params.k, flip });
  }
  return { ...d, features: d.features.map((f) => { if (!turn.has(f.id)) return f; const { seat, ...p } = f.params; return { ...f, params: { ...p, ...turn.get(f.id) } }; }) };
}
export function insertPart(id) { setState({ inserting: id }); run("INSERTPART"); }
register("INSERTPART", function* () {
  let id = getState().inserting;
  setState({ inserting: null });
  if (!doc().parts?.[id]) {
    const r = yield* pick("Kopyası eklenecek bileşeni seçin", ["feature"], { options: [{ key: "D", label: "Dosyadan" }] });
    if (!r) return;
    if (r === "D") return void import("./io").then(async (io) => { const F = await io.pickFiles([".cadrun", ".kadran", ".ocad", ".json", ...OPENS.filter((o) => o.kind === "brep").flatMap((o) => o.ext).map((e) => `.${e}`)].join(",")), asm = F.find((f) => /\.(sldasm|iam|asm)$/i.test(f.name)); // an assembly takes its part files with it
      if (asm) await addPartFile(asm, F.filter((f) => f !== asm)); else for (const f of F) await addPartFile(f); });
    const f = byId(r.ref.feature);
    if (!f || !isComponent(f)) return log("Bu bir bileşen değil", "err");
    id = f.params.part;
  }
  const p = yield { kind: "point3d", msg: "Yerleştirilecek nokta <montajın yanına>" };
  if (p.type === "cancel") return;
  const m = p.type === "point3d" ? shift(p.p) : besides(id);
  if (loosePart(doc())) commit((d) => toAssembly(d, "Parça1"));
  place(id, m);
}, { alias: ["PARCAEKLE", "BILESENEKLE"], mode: "3d" });

// Another document as a part of this one: its own sketches, values and parts come along under names of their own.
export function asPart(d, data, name) {
  const src = pack({ entities: [], blocks: {}, ...data }), vals = namesOf(src), all = everyFeature(src), used = usedNames(d), swaps = new Map();
  const own = [...all.flatMap((f) => (f.params.ents || []).filter(isPar).map((e) => e.par.name)), ...(src.params || []).map((p) => p.name)], taken = new Set([...used, ...own.map((n) => n.toLowerCase())]);
  for (const n of own) if (used.has(n.toLowerCase())) { let i = 2; while (taken.has(`${n}_${i}`.toLowerCase())) i++; taken.add(`${n}_${i}`.toLowerCase()); swaps.set(n.toLowerCase(), `${n}_${i}`); }
  const mine = new Set(own.map((n) => n.toLowerCase())), out = Object.keys(vals).filter((n) => !mine.has(n)); // sizes of its 2D drawing stay behind as numbers
  const re = (x) => [...swaps].reduce((s, [a, b]) => swapName(s, a, `${b}`), out.reduce((s, n) => (vals[n] == null ? s : swapName(s, n, String(+vals[n].toFixed(6)))), x));
  const fix = (F) => rewrite(F, re).map((f) => { const { link, ...p } = f.params; return { ...f, params: p.ents ? { ...p, ents: p.ents.map((e) => (isPar(e) && swaps.has(e.par.name.toLowerCase()) ? { ...e, par: { ...e.par, name: swaps.get(e.par.name.toLowerCase()) } } : e)) } : p }; });
  const table = (q) => [...swaps].reduce((x, [a, b]) => renameInConfs({ conf: x }, a, b).conf, q);
  const got = freshIds({ features: fix(src.features || []), parts: Object.fromEntries(Object.entries(src.parts || {}).map(([k, p]) => [k, { ...p, features: fix(p.features), ...(p.conf ? { conf: table(p.conf) } : {}) }])), ...(src.conf ? { conf: table(src.conf) } : {}), cons: src.cons, mats: src.mats, ...swap({}, src) }, uid);
  const id = uid("p"), parts = { ...d.parts };
  for (const [k, p] of Object.entries(got.parts)) parts[k] = { ...p, name: fresh({ parts }, p.name) };
  parts[id] = { name: fresh({ parts }, name), features: got.features, ...(got.conf ? { conf: got.conf } : {}), ...swap({}, got) };
  return { id, doc: { ...d, parts, cons: [...(d.cons || []), ...got.cons], mats: { ...d.mats, ...got.mats }, ...(src.profs ? { profs: { ...src.profs, ...d.profs } } : {}), params: [...(d.params || []), ...(src.params || []).map((p) => ({ ...p, name: swaps.get(p.name.toLowerCase()) || p.name, expr: re(p.expr) }))] } };
}
// An assembly read from a file: { parts: { id: { name, color, features } }, components: [feature] }
export function addAssembly(data, name) {
  const got = freshIds({ features: data.components, parts: data.parts }, uid), base = outOfSpace(doc()), d0 = loosePart(base) ? toAssembly(base, "Parça1") : base, parts = { ...d0.parts };
  for (const [k, p] of Object.entries(got.parts)) parts[k] = { ...p, name: fresh({ parts }, p.name) };
  let mats = [];
  const told = (d) => { const r = partMaterials(d, d0); mats = r.said; return r.d; };
  if (!d0.features.length) commit(() => told({ ...d0, parts, features: got.features, ...(data.info ? { info: data.info } : {}), ...(data.gaps ? { gaps: data.gaps } : {}) }));
  else { const id = uid("p"); parts[id] = { name: fresh({ parts }, name), features: got.features, ...(data.info ? { info: data.info } : {}), ...(data.gaps ? { gaps: data.gaps } : {}) }; commit(() => told({ ...d0, parts })); place(id, besides(id)); }
  mats.slice(0, 8).forEach((t) => log(t, "result"));
  shown({ zoomFit3d: Date.now() });
  log(`${name}: ${got.features.length} bileşen, ${usedParts(got.features, got.parts).size} parça`, "result");
  const n = Object.values(got.parts).filter((p) => p.info).length;
  if (n) log(`${n} parçanın dosyasında özellik ya da not var; bileşeni seçince sağdaki Parça Bilgileri listesinde görünür`, "result");
}
async function addPartFile(file, beside = []) {
  const ext = file.name.split(".").pop().toLowerCase(), base = file.name.replace(/\.[^.]+$/, "");
  setState({ building: true });
  try {
    let data;
    if (["cadrun", "kadran", "ocad", "json"].includes(ext)) data = JSON.parse(await file.text());
    else {
      const got = await readSolid(file, beside);
      if (got.notes.length) log(got.notes.join(", "), "warn");
      data = got.one ? { ...got.own, features: [{ id: got.own.features[0].id, type: "imported", name: base, params: got.one }] } : { features: got.components, parts: got.parts, ...(got.info ? { info: got.info } : {}), ...(got.gaps ? { gaps: got.gaps } : {}) };
    }
    if (!data.features?.length) throw new Error("dosyada 3B model yok");
    const d = outOfSpace(doc()), start = loosePart(d) ? toAssembly(d, "Parça1") : d, r = asPart(start, data, data.name || base), m = partMaterials(r.doc, start);
    commit(() => m.d);
    m.said.slice(0, 8).forEach((t) => log(t, "result"));
    place(r.id, besides(r.id));
    setState({ zoomFit3d: Date.now() });
    if (!data.entities) (await import("./commandsGuess")).offerMissing();
  } catch (e) { log(`${file.name} eklenemedi: ${e.response?.data?.detail || e.message}`, "err"); } finally { setState({ building: false }); }
}

// ---------- moving ----------
register("FIXCOMPONENT", function* () {
  const sel = byId(getState().selectedFeature), q = sel && isComponent(sel) ? { ref: { feature: sel.id } } : yield* pick("Sabitlenecek veya serbest bırakılacak bileşeni seçin", ["feature"]), f = q && byId(q.ref.feature);
  if (!f) return;
  if (!isComponent(f)) return log("Bu bir bileşen değil", "err");
  patchComp(f.id, (p) => ({ ...p, fixed: p.fixed ? 0 : 1 }));
  log(`${f.name} ${f.params.fixed ? "serbest" : "yerinde sabit"}`, "result");
}, { alias: ["SABITLE"], mode: "3d" });
register("DRAGPART", function* () {
  for (;;) { const r = yield { kind: "move3d", msg: "Bileşeni fareyle sürükleyin; Shift ile sürüklerseniz döner (bitirmek için Enter)" }; if (r.type !== "moved") break; }
}, { alias: ["PARCATASI"], mode: "3d" });

// Where a picked straight or round thing points, and through which point
function axisOf(q) {
  if (q.ref.axis) return { o: [0, 0, 0], n: { X: [1, 0, 0], Y: [0, 1, 0], Z: [0, 0, 1] }[q.ref.axis] };
  return q.ax || q.frame || null;
}
register("COMPONENTPATTERN", function* () {
  const q = yield* pick("Çoğaltılacak bileşeni seçin", ["feature"]), f = q && byId(q.ref.feature);
  if (!f) return;
  if (!isComponent(f)) return log("Bu bir bileşen değil", "err");
  const r = yield* pick("Yönü verecek kenarı, yüzü veya ekseni seçin", ["axis"], { fresh: true, options: [{ key: "X", label: "X" }, { key: "Y", label: "Y" }, { key: "Z", label: "Z" }] });
  const a = r && axisOf(typeof r === "string" ? { ref: { axis: r } } : r);
  if (!a) return log("Yön anlaşılamadı", "err");
  const w = yield { kind: "number", msg: "Çoğaltma [Doğrusal / Çevresinde] <Doğrusal>", options: [{ key: "D", label: "Doğrusal" }, { key: "C", label: "Çevresinde" }] };
  if (w.type === "cancel") return;
  const round = w.type === "keyword" && w.key === "C", ask = function* (msg, def) { const n = yield { kind: "number", msg: `${msg} <${def}>` }; return n.type === "number" ? n.v : n.type === "enter" ? def : null; };
  const n = yield* ask("Toplam adet", round ? 6 : 3); if (n == null) return;
  const s = yield* ask(round ? "Toplam açı°" : "Aralık", round ? 360 : 20); if (s == null) return;
  if (!(n >= 2 && n <= 500)) return log("Adet 2 ile 500 arasında olmalı", "err");
  const step = round ? ((s * Math.PI) / 180) / (Math.abs(s) >= 360 ? n : n - 1) : s, names = new Set(doc().features.map((x) => x.name)), next = () => { let k = 2; while (names.has(`${f.name}_${k}`)) k++; names.add(`${f.name}_${k}`); return `${f.name}_${k}`; };
  const born = Array.from({ length: Math.round(n) - 1 }, (_, i) => ({ id: uid("f"), type: "component", name: next(), suppressed: false, params: { part: f.params.part, fixed: f.params.fixed, m: mul(round ? motion(a.n.map((v) => v * step * (i + 1)), a.o) : shift(a.n.map((v) => v * step * (i + 1))), f.params.m || ONE) } }));
  commit((d) => ({ ...d, features: [...d.features, ...born] }));
  shown();
  log(`${born.length} bileşen eklendi`, "result");
}, { alias: ["BILESENDESENI"], mode: "3d" });

// The other hand of a component, or the same part put where its mirror image would be
register("COMPONENTMIRROR", function* () {
  const had = getState().selectedFeature && byId(getState().selectedFeature), q = had && isComponent(had) ? [{ ref: { feature: had.id } }] : yield* pick("Aynalanacak bileşenleri seçin, sonra Enter", ["feature"], { multi: true });
  const L = [...new Map((q || []).map((x) => byId(x.ref.feature)).filter((f) => f && isComponent(f)).map((f) => [f.id, f])).values()];
  if (!q) return;
  if (!L.length) return log("Bileşen seçilmedi", "err");
  const r = yield* pick("Ayna düzlemini seçin: düzlem veya düz yüz", ["plane", "face"], { fresh: true, options: [{ key: "X", label: "Sağ düzlem (YZ)" }, { key: "Y", label: "Ön düzlem (XZ)" }, { key: "Z", label: "Üst düzlem (XY)" }] });
  if (!r) return;
  const F = typeof r === "string" ? { o: [0, 0, 0], n: ["X", "Y", "Z"].map((k) => (k === r ? 1 : 0)) } : r.flat !== false && r.frame;
  if (!F) return log("Düz bir yüz veya düzlem seçin", "err");
  const how = yield* choose("Kopya", [["T", "Ters el: biçimi de aynalı", "hand"], ["A", "Aynı parça, simetrik konumda", "same"]]);
  if (!how) return;
  const S = reflection(F.o, F.n), names = new Set(doc().features.map((x) => x.name)), next = (n) => { let k = 1, s = `${n}_ayna`; while (names.has(s)) s = `${n}_ayna${++k}`; names.add(s); return s; };
  const born = L.map((f) => {
    const m = f.params.m || ONE, { fixed, ...p } = f.params;
    let back = ONE;
    if (how === "same") { // turned round once more about the middle of the part, along its side that lies nearest to the mirror's direction
      const B = getState().bodies.filter((b) => b.id.split("/")[0] === f.id), n = turnBy(inverse(m), F.n), i = [0, 1, 2].reduce((a, k) => (Math.abs(n[k]) > Math.abs(n[a]) + 1e-9 ? k : a), 0), P = B.flatMap((b) => Array.from({ length: b.positions.length / 3 }, (_, k) => moveBy(inverse(m), b.positions.slice(3 * k, 3 * k + 3))[i])), at = P.length ? (P.reduce((a, b) => Math.min(a, b), Infinity) + P.reduce((a, b) => Math.max(a, b), -Infinity)) / 2 : 0;
      back = reflection([0, 1, 2].map((k) => (k === i ? at : 0)), [0, 1, 2].map((k) => (k === i ? 1 : 0)));
    }
    return { id: uid("f"), type: "component", name: next(f.name), suppressed: false, params: { ...p, ...(fixed ? { fixed } : {}), m: mul(mul(S, m), back) } };
  });
  commit((d) => ({ ...d, features: [...d.features, ...born] }));
  shown();
  log(`${born.length} aynalı bileşen eklendi`, "result");
}, { alias: ["BILESENAYNALA", "MIRRORCOMPONENT"], mode: "3d" });

// ---------- mates ----------
const KEY = { coincident: "C", concentric: "E", distance: "M", angle: "A", parallel: "P", perpendicular: "D", tangent: "T", lock: "K" };
// What a pick is for a mate, in the space of its component; null when nothing can hold on to it
export function sideOf(q, P) {
  const r = q.ref, c = isComp((r.f || r.e?.find(Boolean) || "").split("/")[0])?.id || r.c || null, i = c ? inverse(P.get(c).m) : ONE;
  if (q.corner) return { c, t: "point", p: moveBy(i, q.p) };
  const F = q.shape ? q.ax : q.frame || q.ax;
  if (!F) return null;
  const t = q.kind === "sphere" ? "point" : q.shape || q.round ? "axis" : "plane", n = turnBy(i, F.n);
  return { c, t, p: moveBy(i, F.o), ...(t === "plane" ? { n } : t === "axis" ? { d: n } : {}), ...(q.r && !q.shape ? { r: q.r } : {}) };
}
register("MATE", function* () {
  if (!doc().features.some(isComponent)) return log("Önce montajı başlatın: MONTAJ veya PARCAEKLE", "warn");
  const acc = ["corner", "face", "edge", "plane"], had = getState().pick3d, P = placesOf(doc());
  let q = had.length === 2 ? [...had] : null;
  if (!q) {
    const a = yield* pick("Bir bileşenin yüzünü, kenarını veya köşesini seçin (ilişkiye bu bileşen gelir)", acc);
    if (!a) return;
    const b = yield* pick("Öbür bileşenin yüzünü, kenarını, köşesini veya bir düzlemi seçin", acc, { fresh: true, start: [a] });
    if (!b) return;
    q = [a, b];
  }
  const g = q.map((x) => sideOf(x, P));
  if (g.some((x) => !x)) return log("Düz, silindirik, konik veya küresel yüz, düz ya da daire kenar veya düzlem seçin", "err");
  if (g[0].c === g[1].c) return log("İki ayrı bileşen seçin", "err");
  const kinds = kindsFor(...g);
  if (!kinds.length) return log("Bu iki seçim arasında ilişki kurulamaz", "err");
  setState({ pick3d: q });
  const r = yield { kind: "number", msg: `İlişki <${MATES[kinds[0]]}>`, options: kinds.map((k) => ({ key: KEY[k], label: MATES[k] })) };
  if (r.type === "cancel") return setState({ pick3d: [] });
  let k = r.type === "keyword" ? kinds.find((x) => KEY[x] === r.key) : r.type === "number" && kinds.includes("distance") ? "distance" : kinds[0];
  const more = proposal(k, g, P);
  if (r.type === "number" && k === "distance") more.d = r.v;
  else if (k === "distance" || k === "angle") {
    const f = k === "angle" ? "angle" : "d", v = yield { kind: "number", msg: `${MATES[k]} <${more[f]}>` };
    if (v.type === "cancel") return setState({ pick3d: [] });
    if (v.type === "number") more[f] = v.v;
  }
  if (g.every((x) => !x.c || P.get(x.c).fixed)) log("İki bileşen de sabit; ilişki onları yerinden oynatamaz", "warn");
  let n = 1; while (doc().features.some((f) => f.name === `${MATES[k]}${n}`)) n++;
  addFeature("mate", { k, a: q[0].ref, b: q[1].ref, ...more }, `${MATES[k]}${n}`);
}, { alias: ["ILISKI", "MATES"], mode: "3d" });

// ---------- checks and lists ----------
const compName = (id) => byId(id.split("/")[0])?.name || id;
register("INTERFERE", function* () {
  const r = yield { kind: "number", msg: "Girişim denetimi: bundan yakın olanları da söyle (mm) <0>" };
  if (r.type === "cancel") return;
  setState({ building: true });
  axios.post(`${API}/cad/clashes`, { features: payload(doc()), clearance: r.type === "number" ? Math.max(0, r.v) : 0 }).then(({ data }) => {
    if (!data.length) return log("Birbirine giren parça yok", "result");
    data.forEach((x) => log(x.volume ? `${compName(x.a)} ile ${compName(x.b)} iç içe: ${fmt(x.volume, 2)} mm³` : `${compName(x.a)} ile ${compName(x.b)} arası ${fmt(x.gap, 3)} mm`, x.volume ? "err" : "warn"));
    setState({ hlBodies: [...new Set(data.flatMap((x) => [x.a, x.b]))] });
    setTimeout(() => setState({ hlBodies: [] }), 6000);
  }).catch((e) => log(`Denetlenemedi: ${e.message}`, "err")).finally(() => setState({ building: false }));
}, { alias: ["GIRISIM", "INTERFERENCE"], mode: "3d" });
register("EXPLODEVIEW", function* () {
  if (getState().explode) { setState({ explode: 0 }); return log("Parçalar yerine döndü", "result"); }
  const r = yield { kind: "number", msg: "Dağıtma oranı <1>" };
  if (r.type === "cancel") return;
  setState({ explode: r.type === "number" ? Math.max(0, r.v) : 1, zoomFit3d: Date.now() });
  log("Parçalar yalnızca görünüşte ayrıldı. Geri toplamak için komutu yeniden verin", "result");
}, { alias: ["PATLAT", "DAGIT"], mode: "3d" });

// Rows for the parts list: name, count, material and mass (g) of one piece
export function billOf(d, bodies) {
  const all = new Map(bodies.map((b) => [b.src, b]));
  const F = listedIn(d);
  return countParts(d, F).map(({ id, n, cfg, flip }) => {
    const p = d.parts[id], c = F.find((f) => isComponent(f) && f.params.part === id && (f.params.cfg || p.conf?.on) === (cfg || p.conf?.on)), mine = c && bodies.filter((b) => b.id.split("/")[0] === c.id), src = mine?.length ? new Map(mine.map((b) => [b.src, b])) : all, row = p.conf?.rows.find((r) => r.id === (cfg || p.conf.on));
    const own = p.features.filter((f) => src.has(f.id)), mats = [...new Set(own.map((f) => d.mats?.[f.id]).filter(Boolean))], known = own.length && own.every((f) => densityOf(d, d.mats?.[f.id]));
    return { id, name: `${row && p.conf.rows.length > 1 ? `${p.name} (${row.name})` : p.name}${flip ? " (aynalı)" : ""}`, n, material: mats.join(", "), mass: known ? own.reduce((s, f) => s + (src.get(f.id).volume * densityOf(d, d.mats[f.id])) / 1000, 0) : null };
  });
}
register("ASMLIST", () => {
  const L = billOf(doc(), getState().bodies);
  if (!L.length) return log("Montajda parça yok", "warn");
  L.forEach((r, i) => log(`${i + 1}. ${r.name}: ${r.n} adet${r.material ? `, ${r.material}` : ""}${r.mass != null ? `, tanesi ${fmt(r.mass, 1)} g` : ""}`, "result"));
  if (L.every((r) => r.mass != null)) log(`Toplam kütle: ${fmt(L.reduce((s, r) => s + r.mass * r.n, 0) / 1000, 3)} kg`, "result");
  log("Resme tablo olarak koymak için 2B'de PARTSLIST");
}, { alias: ["PARCALAR"], mode: "3d" });
