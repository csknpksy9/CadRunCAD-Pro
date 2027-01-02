// Machine elements: opens the calculations, puts their result into the model and carries fits to the model and the drawing.
// doc.mech = [{ id, kind, name, v, at, roles }]: the values asked for, and which feature of the model plays which role.
import { register, run } from "./engine";
import { commit, getState, log, newTab, setState, subscribe, tabDoc, updateDoc } from "./store";
import { uid } from "./geom";
import { parseTol } from "./dims";
import { material } from "./materials";
import { word } from "@/i18n";
import { namedItem } from "./madeby";
import { MACH, ready, solve } from "./machcalc";
import { isProject } from "./machasm";
import { isAssembly } from "./parts";
import { pack } from "./spaces";
import { modelOf } from "./machmodel";
import { withMaterials } from "./machmats";
import { keyFor, KEY_LENGTHS } from "./machtables";
import { addFeature } from "./commands3d";
import { freeName, number, pick } from "./commandsSketch";
import { along, dot, facePoints, hollow, plus, refOf, sub, unit } from "./bodyfaces";
import { STD_FRAMES, toFrame } from "./solid";
import { shownValue } from "./commandsValue";
import { shaftProblems, withLen } from "./shaftedit";

const doc = () => getState().doc, clean = (v) => +v.toFixed(6);
export const matOf = (name) => material(doc(), name);
export const listOf = (d = doc()) => d.mech || [];

// ---------- the dialog ----------
export const COMMANDS = {
  fixture: ["CAMFIXTURE", "BAGLAMAKALIBI", "FIXTURE"], // registered in commandsFix.js
  shaft: ["MACHSHAFT", "MILHESABI"], key: ["MACHKEY", "KAMAHESABI"], bearing: ["MACHBEARING", "RULMAN"], press: ["MACHPRESS", "SIKIGECME"], fit: ["MACHFIT", "ISOGECME"], bolt: ["MACHBOLT", "CIVATAHESABI"], boltgroup: ["MACHBOLTGROUP", "CIVATAGRUBU"], weld: ["MACHWELD", "KAYNAKHESABI"], ring: ["MACHRING", "SEGMAN"],
  gear: ["MACHGEAR", "DISLI"], belt: ["MACHBELT", "KAYIS"], chain: ["MACHCHAIN", "ZINCIR"], screw: ["MACHSCREW", "HAREKETVIDASI"], spring: ["MACHSPRING", "BASMAYAYI"], tension: ["MACHTENSION", "CEKMEYAYI"], torsion: ["MACHTORSION", "BURULMAYAYI"], buckling: ["MACHBUCKLING", "BURKULMAHESABI"], stress: ["MACHSTRESS", "MOHR"],
  plain: ["MACHPLAIN", "KAYMALIYATAK"], spline: ["MACHSPLINE", "KAMALIMIL"], clamp: ["MACHCLAMP", "SIKMAGOBEK"], cone: ["MACHCONE", "KONIKGECME"], rivet: ["MACHRIVET", "PERCIN"], pin: ["MACHPIN", "ENINEPIM"], weldgroup: ["MACHWELDGROUP", "KAYNAKGRUBU"], weldfat: ["MACHWELDFAT", "KAYNAKYORULMASI"], vessel: ["MACHVESSEL", "BASINCLIKAP"], spot: ["MACHSPOT", "NOKTAKAYNAGI"], heat: ["MACHHEAT", "ONTAVLAMA"],
  flat: ["MACHFLATBELT", "DUZKAYIS"], vbelt: ["MACHVBELT", "VKAYISI"], steppulley: ["MACHSTEPPULLEY", "KADEMELIKASNAK"], cvt: ["MACHCVT", "VARIATOR"], bevel: ["MACHBEVEL", "KONIKDISLI"], worm: ["MACHWORM", "SONSUZVIDA"], power: ["MACHPOWER", "GUCTORK"], disc: ["MACHDISC", "DISKYAY"], section: ["MACHSECTION", "KESITHESABI"], beam: ["MACHBEAM", "KIRISHESABI"], fatigue: ["MACHFATIGUE", "YORULMAHESABI"], tensile: ["MACHTENSILE", "CEKMEDENEYI"],
  flange: ["MACHFLANGE", "FLANSLIKAPLIN"], sleeve: ["MACHSLEEVE", "KOVANLIKAPLIN"], muff: ["MACHMUFF", "ZARFLIKAPLIN"], pinbush: ["MACHPINBUSH", "PIMLIKAPLIN"], elastic: ["MACHELASTIC", "ELASTIKKAPLIN"], gearcoup: ["MACHGEARCOUP", "DISLIKAPLIN"], oldham: ["MACHOLDHAM", "OLDHAMKAPLINI"], cardan: ["MACHCARDAN", "KARDAN"], jaw: ["MACHJAW", "CENELIKAVRAMA"], disccl: ["MACHDISCCLUTCH", "DISKLIKAVRAMA"], conecl: ["MACHCONECLUTCH", "KONIKKAVRAMA"], centrif: ["MACHCENTRIFUGAL", "MERKEZKACKAVRAMA"], safety: ["MACHSAFETY", "EMNIYETKAVRAMASI"], hydro: ["MACHHYDRO", "HIDRODINAMIK"],
  bandbrake: ["MACHBANDBRAKE", "BANTLIFREN"], shoebrake: ["MACHSHOEBRAKE", "PABUCLUFREN"], flywheel: ["MACHFLYWHEEL", "VOLAN"], jib: ["MACHJIB", "DONERVINC"], bridge: ["MACHBRIDGE", "KOPRULUVINC"], mono: ["MACHMONO", "MONORAY"], tackle: ["MACHTACKLE", "PALANGA"], tower: ["MACHTOWER", "KULEVINC"], elevator: ["MACHELEVATOR", "ASANSOR"], winch: ["MACHWINCH", "CEKMEVINCI"], vise: ["MACHVISE", "MENGENE"],
  diecut: ["DIECUT", "KESMEKALIBI"], diebend: ["DIEBEND", "BUKMEKALIBI"], diecomp: ["DIECOMP", "KOMBINEKALIP"], finecut: ["DIEFINE", "HASSASKESMEKALIBI"], diehem: ["DIEHEM", "KIVIRMAKALIBI"], diecurl: ["DIECURL", "YUVARLAMAKALIBI"], diedraw: ["DIEDRAW", "CEKMEKALIBI"], rimcut: ["DIERIM", "FLANSKESMEKALIBI"], dieprog: ["DIEPROG", "BUKMELIADIMLIKALIP"], diepull: ["DIEPULL", "CEKMELIADIMLIKALIP"], diebox: ["DIEBOX", "KAREKAPKALIBI"], mould: ["MOULD", "ENJEKSIYONKALIBI"], thermoset: ["MOULDPRESS", "SIKISTIRMAKALIBI"], blow: ["MOULDBLOW", "SISIRMEKALIBI"], diecast: ["DIECAST", "BASINCLIDOKUMKALIBI"], forge: ["DIEFORGE", "DOVMEKALIBI"], thermoform: ["MOULDVACUUM", "VAKUMKALIBI"], extrusion: ["DIEEXTRUDE", "EKSTRUZYONKALIBI"], powder: ["DIEPOWDER", "TOZKALIBI"], porthole: ["DIEPORTHOLE", "KOPRULUKALIP"], gravity: ["DIEGRAVITY", "KOKILKALIBI"], lowpress: ["DIELOWPRESSURE", "ALCAKBASINCKALIBI"], tilt: ["DIETILT", "DEVIRMELIKALIP"], trim: ["DIETRIM", "CAPAKKALIBI"], pierce: ["DIEPIERCE", "ZARDELMEKALIBI"],
};
// v: values to begin with, name: what the calculation is to be called
export const openCalc = (kind, id = null, more) => setState({ dialog: "machine", mach: { kind, id, ...more } });
Object.entries(COMMANDS).filter(([k]) => !/^(die|fixture)/.test(k)).forEach(([k, [name, ...alias]]) => register(name, () => openCalc(k), { alias }));
register("MACHINE", () => { const last = listOf().at(-1); openCalc(last?.kind || "shaft", last?.id); }, { alias: ["MAKINE", "HESAPLAR"] });

// ---------- keeping ----------
export function keep(entry) {
  const L = listOf(), id = entry.id || uid("h"), old = L.find((e) => e.id === id), names = new Set(L.filter((e) => e.id !== id).map((e) => e.name));
  let name = (entry.name || "").trim() || MACH[entry.kind].label;
  for (let n = 2, base = name; names.has(name); n++) name = `${base} ${n}`;
  const e = { ...old, ...entry, id, name };
  updateDoc({ mech: old ? L.map((q) => (q.id === id ? e : q)) : [...L, e] });
  return e;
}
export const forget = (id) => updateDoc({ mech: listOf().filter((e) => e.id !== id) });

// ---------- which drawing it goes into ----------
const drawnIn = (L) => (L || []).some((e) => !e.auto);
export const isBlank = (d) => { const q = pack(d); return !q.features.length && !q.model?.length && !drawnIn(q.entities) && !(q.layouts || []).some((l) => drawnIn(l.entities)); };
// A project can join an assembly, not a single part
export const canJoin = (entry, d = doc()) => { const q = pack(d); return !isProject(entry.kind) || !q.features.length || isAssembly(q); };
// "here" for what is already in this drawing, for an empty drawing, and for what was given a place in the open model; anything else gets a drawing of its own
export function placeOf(entry, d = doc()) {
  if (isBlank(d) || (entry.id && (entry.roles || entry.asm))) return "here";
  return pack(d).features.length && (entry.at || []).some((v) => +v) && canJoin(entry, d) ? "here" : "new";
}
function freeTabName(base) { const s = getState(), taken = new Set(s.tabs.filter((t) => t.id !== s.activeTab).map((t) => tabDoc(t.id)?.name || t.name)); let name = base; for (let n = 2; taken.has(name); n++) name = `${base} ${n}`; return name; }
// Opens the drawing the entry is to be made in and gives the entry for it
export function settle(entry, where = placeOf(entry)) {
  const given = (entry.name || "").trim(), { label } = MACH[entry.kind], auto = !given || given === label || !namedItem(given, label), base = auto ? word(given || label) : given, d = doc();
  if (where !== "new" && canJoin(entry, d)) {
    if (isBlank(d) && !getState().file && !d.cloudId && ["Çizim", "Parça", "Montaj"].some((w) => (d.name || "").startsWith(word(w)) && /^\d*$/.test(d.name.slice(word(w).length)))) commit((n) => ({ ...n, name: freeTabName(base) }));
    return entry;
  }
  const { matprops, sheet = {} } = pack(d), { id, asm, comps, roles, ...rest } = entry, own = Object.fromEntries(["owner", "company", "creator", "logo", "dept", "tb"].filter((k) => sheet[k] !== undefined).map((k) => [k, sheet[k]]));
  newTab();
  const name = freeTabName(base);
  commit((n) => ({ ...n, name, ...(matprops ? { matprops } : {}), sheet: { ...n.sheet, ...own } }));
  log(`${name} yeni sekmede açıldı; önceki çizim değişmedi`);
  return rest;
}

// ---------- the model ----------
// What is to be told once the server has built the present features
function whenBuilt(run) {
  const before = getState().bodies, stop = subscribe(() => { const s = getState(); if (s.building || s.bodies === before) return; stop(); clearTimeout(end); setTimeout(run); }), end = setTimeout(stop, 120000);
}
// The document with the features of an element made or renewed. The ones it had keep their ids, so what was built on them stays.
export function withModel(d, entry, fresh = () => uid("f")) {
  const had = new Set(d.features.map((f) => f.id)), ids = {}, ref = (role) => (ids[role] ||= had.has(entry.roles?.[role]) ? entry.roles[role] : fresh());
  const v = ready(entry.kind, entry.v, (n) => material(d, n)), M = modelOf(entry.kind, v, solve(entry.kind, entry.v, (n) => material(d, n)), (entry.at || [0, 0, 0]).map(Number), ref);
  const own = new Set(Object.values(entry.roles || {})), first = d.features.findIndex((f) => own.has(f.id)), rest = d.features.filter((f) => !own.has(f.id)), taken = new Set(rest.map((f) => f.name));
  const made = M.L.map(({ role, type, name, params }) => {
    let nm = name; for (let n = 2; taken.has(nm); n++) nm = `${name}_${n}`;
    taken.add(nm);
    return { id: ref(role), type, name: nm, params, suppressed: false };
  });
  const at = first < 0 ? rest.length : d.features.slice(0, first).filter((f) => !own.has(f.id)).length;
  const { mats, entry: next } = withMaterials(d.mats, { ...entry, roles: Object.fromEntries(M.L.map((f) => [f.role, ref(f.role)])) });
  return { doc: { ...d, mats, features: [...rest.slice(0, at), ...made, ...rest.slice(at)], ...(first < 0 ? { rollback: null } : {}), mech: listOf(d).map((e) => (e.id === entry.id ? next : e)) }, entry: next, M, isNew: first < 0 };
}
export const modelled = (e, d = doc()) => !!e?.roles && Object.values(e.roles).some((id) => d.features.some((f) => f.id === id));
export function putModel(entry, where) {
  withModel(doc(), entry); // tells what is wrong before anything changes
  const e = keep(settle(entry, where)), got = withModel(doc(), e);
  commit(() => got.doc);
  setState({ mode: "3d", ribbon: "makine", dialog: null, selectedFeature: null, pick3d: [] });
  got.M.warn.forEach((w) => log(w, "warn"));
  log(`${e.name}: model ${got.isNew ? "kuruldu" : "güncellendi"}. Ölçüleri model ağacından da değiştirebilirsiniz`, "result");
  whenBuilt(() => { if (got.isNew) setState({ zoomFit3d: Date.now() }); seatTolerances(e.id, got.M.seats); });
  return got.entry;
}
// How the whole length of a shaft follows a changed step
export const setLen = (id, patch) => commit((d) => withLen(d, id, patch));
// A keyway that leaves its step, or an outline that crosses itself, is told as soon as it happens, however it came about
let seen = null, told = new Set();
const watch = () => {
  const d = doc(), key = [d.features, d.mech, d.space ? d.entities : null];
  if (seen && key.every((v, i) => v === seen[i])) return;
  seen = key;
  const now = new Set(listOf(d).filter((e) => e.kind === "shaft" && e.roles).flatMap((e) => shaftProblems(d, e)));
  for (const t of now) if (!told.has(t)) log(t, "warn");
  told = now;
};
let waiting = null;
subscribe(() => { if (listOf().length || told.size) { clearTimeout(waiting); waiting = setTimeout(watch, 60); } });
// The fits written for the seats of a shaft become 3D sizes on its faces; CAM plans with them
function seatTolerances(id, seats = []) {
  const s = getState(), F = s.bodies.flatMap((b) => b.faces), old = (s.doc.pmi || []).filter((p) => p.mech?.[0] === id), L = [];
  for (const q of seats) {
    const f = q.code && F.find((x) => x.f === `${q.body}/s/${q.curve}` && x.t === "cylinder"), tol = f && parseTol(q.code);
    if (f && tol?.t !== "fit") { log(`"${q.code}" bir geçme sınıfı değil (örnek: k6)`, "warn"); continue; }
    if (f) L.push(sizeOn(f, tol, old.find((p) => p.mech[1] === q.curve), [id, q.curve]));
  }
  if (!L.length && !old.length) return;
  updateDoc({ pmi: [...(s.doc.pmi || []).filter((p) => p.mech?.[0] !== id), ...L] });
  if (L.length) { setState({ showPmi: true }); log(`${L.length} yüzün geçme toleransı modele yazıldı; CAM sekmesindeki Toleranslı Plan bunları okur`, "result"); }
}
function sizeOn(f, tol, old, mech) {
  const out = unit(sub(sub(f.p, f.ax.o), f.ax.n.map((n) => n * dot(sub(f.p, f.ax.o), f.ax.n)))), way = Number.isFinite(out[0]) && Math.hypot(...out) > 0.5 ? out : [0, 0, 1];
  return { id: uid("m"), k: "dia", at: plus(f.p, way, Math.max(10, f.r)), ...old, on: f.p, refs: [refOf(f)], v: clean(2 * f.r), tol, ...(mech ? { mech } : {}) };
}

// ---------- fits on the model or on sizes of the drawing ----------
let fit = null; // { l, d, code, hole }
export function sendFit(q) { fit = q; setState({ dialog: null }); return run("MACHSETFIT"); }
register("MACHSETFIT", function* () {
  if (!fit) return log("Önce bir geçme hesabında \"yaz\" düğmesine basın", "warn");
  const q = fit, tol = { t: "fit", code: q.code }, name = `Ø${String(+q.d.toFixed(3)).replace(".", ",")} ${q.code}`;
  if (getState().mode !== "3d") {
    const r = yield { kind: "select", msg: `${name} yazılacak ölçüleri seçin` }, ids = new Set(r.type === "select" ? r.ids : []), D = doc().entities.filter((e) => ids.has(e.id) && e.type === "dim"), good = new Set(D.filter((e) => Math.abs(shownValue(e) - q.d) < 0.01).map((e) => e.id));
    if (D.length > good.size) log(`${D.length - good.size} ölçü ${String(q.d).replace(".", ",")} mm olmadığı için değiştirilmedi`, "warn");
    if (!good.size) return D.length ? undefined : log("Ölçü seçilmedi", "warn");
    commit((d) => ({ ...d, entities: d.entities.map((e) => (good.has(e.id) ? { ...e, tol } : e)) }));
    setState({ selection: [] });
    return log(`${good.size} ölçüye ${q.code} yazıldı`, "result");
  }
  const p = yield* pick(`${name} yazılacak ${q.hole ? "deliğin" : "milin"} yuvarlak yüzüne tıklayın`, ["face"], { fresh: true });
  if (!p) return;
  const b = getState().bodies.find((x) => x.faces.some((f) => f.f === p.ref.f)), f = b?.faces.find((x) => x.f === p.ref.f && x.i === p.ref.i) || b?.faces.find((x) => x.f === p.ref.f);
  if (f?.t !== "cylinder") return log("Yuvarlak (silindirik) bir yüz seçin", "err");
  if (Math.abs(2 * f.r - q.d) > 0.01) return log(`Bu yüzün çapı ${String(clean(2 * f.r)).replace(".", ",")} mm, hesaptaki çap ${String(q.d).replace(".", ",")} mm. Önce modelin ölçüsünü düzeltin`, "err");
  if (hollow(b, f) !== !!q.hole) return log(q.hole ? "Bu yüz bir mil yüzü; deliğin iç yüzünü seçin" : "Bu yüz bir delik; milin dış yüzünü seçin", "err");
  const old = (doc().pmi || []).find((e) => e.k === "dia" && e.refs?.length === 1 && e.refs[0].f === f.f), e = sizeOn({ ...f, p: p.p || f.p }, tol, old);
  updateDoc({ pmi: old ? doc().pmi.map((x) => (x.id === old.id ? { ...e, id: old.id } : x)) : [...(doc().pmi || []), e] });
  setState({ pick3d: [], showPmi: true });
  log(`${name} modele yazıldı; CAM sekmesindeki Toleranslı Plan bunu okur`, "result");
});

// The tolerances of the model's diameters, written on the sizes of a drawing that show the same diameter
const onAxis = (e, L) => L.some((a) => { const u = unit([a.p2[0] - a.p1[0], a.p2[1] - a.p1[1], 0]), s = (p) => (p[0] - a.p1[0]) * -u[1] + (p[1] - a.p1[1]) * u[0], [x, y] = [s(e.p1), s(e.p2)]; return Math.abs(x + y) < 1e-3 && Math.abs(x) > 1e-3; });
export function carryTolerances(ents, pmi) {
  const by = new Map(), done = [], unsure = [], lines = ents.filter((e) => e.type === "line" && (e.layer === "Eksen" || e.ltype === "Center"));
  (pmi || []).filter((p) => p.k === "dia" && p.tol && p.v).forEach((p) => { const k = p.v.toFixed(3); by.set(k, [...(by.get(k) || []), p.tol]); });
  const out = ents.map((e) => {
    if (e.type !== "dim" || e.tol || !(e.kind === "diameter" || (["linear", "aligned"].includes(e.kind) && (/[Øø⌀]|%%c/i.test(e.pre || "") || onAxis(e, lines))))) return e;
    const T = by.get(shownValue(e).toFixed(3)); if (!T) return e;
    if (new Set(T.map((t) => JSON.stringify(t))).size > 1) { unsure.push(shownValue(e)); return e; }
    done.push(e.id);
    return { ...e, tol: { ...T[0] }, ...(e.kind !== "diameter" && !e.pre ? { pre: "Ø" } : {}) };
  });
  return { ents: out, done, unsure };
}
register("MACHTOL", () => {
  if (!(doc().pmi || []).some((p) => p.k === "dia" && p.tol)) return log("Modelde toleranslı çap yok. Önce bir geçme hesabından \"modele yaz\" deyin", "warn");
  const { ents, done, unsure } = carryTolerances(doc().entities, doc().pmi);
  if (done.length) commit((d) => ({ ...d, entities: ents }));
  if (unsure.length) log(`${[...new Set(unsure)].map((v) => `Ø${String(v).replace(".", ",")}`).join(", ")} modelde birden çok toleransla geçiyor; bu ölçüleri DIMTOL ile kendiniz seçin`, "warn");
  log(done.length ? `${done.length} ölçüye modeldeki tolerans yazıldı` : "Çizimde, modeldeki toleranslı çaplara uyan toleranssız ölçü yok. Önce çap ölçülerini koyun", done.length ? "result" : "warn");
}, { alias: ["TOLERANSAKTAR"] });

// ---------- a keyway in a shaft or a hub that is already there ----------
register("KEYSEAT", function* () {
  const p = yield* pick("Kama yuvası açılacak mil veya delik yüzüne, yuvanın ortasına tıklayın", ["face"], { fresh: true });
  if (!p) return;
  const b = getState().bodies.find((x) => x.faces.some((f) => f.f === p.ref.f)), f = b?.faces.find((x) => x.f === p.ref.f && x.i === p.ref.i) || b?.faces.find((x) => x.f === p.ref.f);
  if (f?.t !== "cylinder") return log("Yuvarlak (silindirik) bir yüz seçin", "err");
  const k = keyFor(+(2 * f.r).toFixed(4)), a = [0, 1, 2].find((i) => along(f.ax.n, [0, 1, 2].map((j) => +(i === j)))), hole = hollow(b, f);
  if (!k) return log("DIN 6885 kaması 6-230 mm arası çaplar içindir", "err");
  if (a == null) return log("Bu yüzün ekseni X, Y veya Z yönünde değil; yuvayı düzlem ve taslakla açın", "err");
  const mid = p.p || f.p, id = uid("f"), line = (n, p1, p2) => ({ id: `${id}${n}`, type: "line", layer: "0", color: "BYLAYER", p1, p2 }), arc = (n, c, r, a0, a1) => ({ id: `${id}${n}`, type: "arc", layer: "0", color: "BYLAYER", c, r, a0, a1 }), h = k.b / 2;
  const sketch = (std, d, ents) => commit((s) => ({ ...s, features: [...s.features, { id, type: "sketch", name: freeName("KamaYuvasıTaslağı"), params: { plane: { std, d: clean(d) }, ents }, suppressed: false }] }));
  if (hole) {
    const std = ["YZ", "XZ", "XY"][a], F = STD_FRAMES[std], c = toFrame(F, f.ax.o), top = f.r + k.t2, P = [[c[0] - h, c[1]], [c[0] + h, c[1]], [c[0] + h, c[1] + top], [c[0] - h, c[1] + top]].map((q) => q.map(clean));
    sketch(std, 0, P.map((q, i) => line(`s${i}`, q, P[(i + 1) % 4])));
    addFeature("extrude", { sketch: id, op: "cut", end: "all", both: 1, target: b.id }, "GöbekKamaKanalı");
    return log(`${k.b}×${k.h} kama için kanal: derinlik t2 = ${String(k.t2).replace(".", ",")} mm`, "result");
  }
  const std = a === 2 ? "XZ" : "XY", F = STD_FRAMES[std], c = toFrame(F, f.ax.o), m = toFrame(F, mid), i = a === 0 ? 0 : 1; // which direction of the sketch runs along the shaft
  const L = yield* number("Kama boyu", KEY_LENGTHS.find((q) => q >= 1.2 * 2 * f.r) || KEY_LENGTHS.at(-1));
  if (!(L > k.b)) return L == null ? undefined : log(`Kama boyu eninden (${k.b} mm) uzun olmalı`, "err");
  // the slot stays on the round face, also when the click was close to its end
  const span = facePoints(b, f).map((q) => toFrame(F, q)[i]), lo = Math.min(...span) + L / 2, hi = Math.max(...span) - L / 2;
  if (lo > hi + 1e-6) return log(`Bu yüz ${String(clean(hi - lo + L)).replace(".", ",")} mm uzunluğunda; ${L} mm kama sığmıyor`, "err");
  const s0 = clean(Math.min(hi, Math.max(lo, m[i]))), at = (u, w) => (i ? [clean(c[0] + w), clean(s0 + u)] : [clean(s0 + u), clean(c[1] + w)]), l = L / 2 - h, T = Math.PI / 2;
  const ends = i ? [arc("s1", at(l, 0), h, 0, 2 * T), arc("s3", at(-l, 0), h, 2 * T, 4 * T)] : [arc("s1", at(l, 0), h, -T, T), arc("s3", at(-l, 0), h, T, 3 * T)];
  sketch(std, c[2] + f.r - k.t1, [line("s0", at(-l, -h), at(l, -h)), line("s2", at(l, h), at(-l, h)), ...ends]);
  addFeature("extrude", { sketch: id, op: "cut", h: k.t1 + 1, flip: 1, target: b.id }, "KamaYuvası");
  log(`DIN 6885 ${k.b}×${k.h}×${L} yuvası: derinlik t1 = ${String(k.t1).replace(".", ",")} mm`, "result");
}, { alias: ["KAMAYUVASI", "KEYWAY"], mode: "3d" });
