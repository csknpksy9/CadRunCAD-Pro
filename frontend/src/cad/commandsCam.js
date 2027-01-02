// CAM: setups, operations, tool paths, simulation and programs for the machine. What a plan is made of lives in cam.js and tbm.js.
import { matching, threadOf, threadOp } from "./threads";
import { threadsFor } from "./threadfind";
import { hollow } from "./bodyfaces";
import { find as findFace } from "./pmi";
import { withThread } from "./passes";
import { partName } from "./partname";
import axios from "axios";
import { register as add, run } from "./engine";
import { getState, setState, commit, log, subscribe } from "./store";
import { API, download, pickFile } from "./io";
import { payload } from "./solid";
import { choose, number, pick } from "./commandsSketch";
import { Crib, OPS, autoValues, camOf, dropSetup, featureText, mapSetup, newCam, newOp, newSetup, newTilt, newSub, handedOver, leftFor, blank, R2, opName, plan, postName, putTilt, leftOut, machining, otherMaterial, holders, workpieces, ready, suits, fitsMachine, spindleOf, toolName, machineOf, wantsMore } from "./cam";
import { sentTool } from "./camtools";
import { caution, farText, isMade, sameMade } from "./toolfit";
import { anew, further, handGiven, holdFirst, inspect, lengthen, relieve } from "./commandsFix";
import { chain, followers, turnText, groupsOf, leftSet, onlyLeft, windowed } from "./camleft";
import { clashText } from "./fixture";
import { asks, demands, feedForRa, lensOn, sizesOn, turnedTo } from "./tbm";

// every command of CAM opens its tab: paths and simulation are only shown there
const register = (name, fn, o) => add(name, (api) => { if (getState().ribbon !== "cam" || getState().mode !== "3d") setState({ mode: "3d", ribbon: "cam" }); return fn(api); }, o);
const doc = () => getState().doc, cam = () => camOf(doc());
export const setCam = (fn) => commit((d) => ({ ...d, cam: fn(d.cam || firstCam(d)) }));
const firstCam = (d) => newCam(Object.values(d.mats || {})[0]);
export const selCam = (setup, op = null) => setState({ camSel: { setup, op }, pick3d: [] });
export const setupNow = (s = getState()) => { const L = camOf(s.doc).setups; return L.find((q) => q.id === s.camSel?.setup) || L[0] || null; };
const MESHES = { mesh: true }; // parts that came as a mesh are machined too
// The model as it is machined: without the jaws and plates that hold it
export const shapes = (d = doc()) => { const no = holders(d); return payload(d, MESHES).filter((f) => !no.has(f.id)); };
export const why = (e) => e.response?.data?.detail || e.message;

// the user's own tools, kept in the browser
const KEY = "opencad.camtools";
export function ownTools() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
export function keepTools(L) { try { localStorage.setItem(KEY, JSON.stringify(L.map(({ id, n, ...t }) => t))); return true; } catch (e) { return false; } }

// ---------- paths follow the model and the operations while the CAM tab is open ----------
export const sent = (s, c) => { const { ops, name, wcs, ...q } = s; const { ops: o, name: n, ...base } = c.setups.find((x) => x.id === s.on) || {}, turned = base.kind === "turn" && (o.some((x) => !x.off && ["trough", "tfinish"].includes(x.k)) || (!!base.from && handedOver(c, base) === 2)); return { ...q, ...(s.sub || s.from ? { after: handedOver(c, s) } : {}), ...(s.on ? { base: { ...base, ...(turned ? { turned: 1 } : {}), ...(base.sub || base.from ? { after: handedOver(c, base) } : {}) } } : {}), ops: (ops || []).map((x) => ready(x, c)) }; };
let last = [], timer = null, seq = 0, planning = 0, growing = 0, halted = false;
const inputs = (d) => [d.features, d.params, d.parts, d.rollback, d.cam.setups, d.cam.tools, d.cam.mat, d.cam.mach];
subscribe(() => {
  const s = getState();
  if (planning || growing || s.ribbon !== "cam" || !s.doc.cam) return; // what a plan passes through on its way is not worth its paths
  const now = inputs(s.doc);
  if (now.every((v, i) => v === last[i])) return;
  last = now;
  clearTimeout(timer);
  timer = setTimeout(paths, 250);
});
let waiting = null;
export function paths() { waiting = compute(); return waiting; }
async function compute() {
  clearTimeout(timer); timer = null;
  const my = ++seq, d = doc(), c = cam(), features = shapes(d);
  if (!features.length || !c.setups.length) return setState({ camRes: {}, camBusy: false, camSim: null });
  setState({ camBusy: true, camFlex: {} });
  for (const [i, s] of c.setups.entries()) {
    let r;
    step(`Takım yolları hesaplanıyor: ${i + 1}/${c.setups.length}`);
    const { ops, ...setup } = sent(s, c);
    try { r = (await axios.post(`${API}/cam/paths`, { features, setup, ops, tools: c.tools.map(sentTool), mach: c.mach })).data; } catch (e) { r = { error: why(e), ops: {} }; }
    if (my !== seq) return;
    if (halted && growing) { last = []; return setState({ camBusy: false }); }
    setState((q) => ({ camRes: { ...Object.fromEntries(Object.entries(q.camRes).filter(([k]) => c.setups.some((x) => x.id === k))), [s.id]: r }, camSim: null }));
  }
  if (my === seq) setState({ camBusy: false });
}
// Paths that belong to the document as it is, also while the CAM tab is closed: the cost needs their times
export async function current() {
  if (!doc().cam?.setups.length) return;
  const now = inputs(doc());
  if (timer || !now.every((v, i) => v === last[i]) || cam().setups.some((s) => !getState().camRes[s.id] && !getState().camBusy)) { last = now; paths(); }
  await settled();
}
// All paths as they are now
export async function settled() { for (;;) { const p = waiting; await p; if (p === waiting) return; } }

// ---------- setups ----------
function* setupOf(kind) {
  const M = machineOf(cam());
  if (!M[kind]) { log(`Seçili tezgah (${M.l}) ${kind === "mill" ? "torna; parça aynaya bağlanır, frezelenecek yönleri İşlem Planı bulur. Torna bağlaması ekleniyor" : "tornalama yapamaz; freze bağlaması ekleniyor"}`, "warn"); kind = kind === "mill" ? "turn" : "mill"; }
  const q = yield* pick(kind === "turn" ? "Dönme eksenini seçin: silindirik yüz, kenar veya eksen (Enter: parçanın kendi ekseni)" : "Takımın geldiği yönü verin: üste bakan düz yüz veya düzlem (Enter: Üst Düzlem)", kind === "turn" ? ["axis"] : ["plane"], {});
  const own = !q && kind === "turn" && spinning(), s = newSetup(cam(), kind, q ? { dir: q.ref } : own ? { dir: own.dir, flip: own.flip } : {});
  setCam((c) => ({ ...c, setups: [...c.setups, s] }));
  selCam(s.id);
  log(`${s.name} eklendi. Ham parçayı ve sıfır noktasını sağdaki panelden değiştirebilirsiniz; "İşlem Planı" işlemleri kendiliğinden oluşturur.`, "result");
}
register("CAMSETUP", function* () { yield* setupOf("mill"); }, { alias: ["BAGLAMA", "MILLSETUP"], mode: "3d" });
register("CAMTURN", function* () { yield* setupOf("turn"); }, { alias: ["TORNABAGLAMA", "TURNSETUP"], mode: "3d" });
register("CAMTILT", function* () {
  const s = setupHere();
  if (!s) return;
  const base = cam().setups.find((q) => q.id === s.on) || s, M = machineOf(cam()), turn = base.kind === "turn";
  if (turn ? !M.live : !M.tilt) return log(`Seçili tezgah (${M.l}) bunu yapamaz. Tezgah penceresinden ${turn ? "C eksenli torna veya çok görevli tezgah" : "4 veya 5 eksen freze"} seçin`, "err");
  const q = yield* pick(turn ? "Frezelenecek düz yüzü veya deliğin iç yüzünü seçin" : "Takımın dik geleceği eğik düz yüzü seçin", turn ? ["plane", "axis"] : ["plane"], { fresh: true });
  if (!q) return;
  const t = newTilt(cam(), base, q.ref);
  setCam((c) => putTilt(c, t));
  selCam(t.id);
  log(`${t.name}, ${base.name} ile aynı bağlamada ve aynı programda işlenir. "İşlem Planı" bu yüze dik delik ve cepleri bulur.`, "result");
}, { alias: ["EGIKDUZLEM", "3+2"], mode: "3d" });
register("CAMSUB", async () => {
  const now = setupNow(), s = now && cam().setups.find((q) => q.id === (now.sub || now.on || now.id)), M = machineOf(cam());
  if (!s || s.kind !== "turn") return log("Önce bir torna bağlaması ekleyin; ikinci iş mili parçayı ondan alır", "err");
  if (!M.turn) return log(`Seçili tezgah (${M.l}) torna değil. Tezgah penceresinden torna veya çok görevli tezgah seçin`, "err");
  if (cam().setups.some((q) => q.sub === s.id)) return log(`${s.name} için ikinci iş mili zaten var`, "warn");
  try {
    if (!s.ops.length) await makePlan(s.id);
    const main = () => cam().setups.find((q) => q.id === s.id);
    if (!main().ops.some((o) => o.k === "partoff" && !o.off)) return log(`${s.name}: parça ikinci iş miline geçerken çubuktan ayrılmalı. "Arkada (ayna)" değerini büyütüp İşlem Planını yenileyin veya Kesme işlemi ekleyin`, "err");
    await settled();
    const low = getState().camRes[s.id]?.part?.[2], t = newSub(cam(), main());
    setCam((c) => { const L = [...mapSetup(c, s.id, (x) => ({ ...x, ops: x.ops.map((o) => (o.k === "partoff" && blank(o.bot) && low !== undefined ? { ...o, bot: R2(low - t.stock.top, 3) } : o)) })).setups], k = L.reduce((m, q, i) => (q.id === s.id || q.on === s.id ? i : m), 0); L.splice(k + 1, 0, t); return { ...c, setups: L }; });
    selCam(t.id);
    log(`${t.name}: parça kesilmeden önce karşı ayna onu tutar, kesmeden sonra arka yüzü burada işlenir. Kesme yeri arkada ${t.stock.top} mm pay bırakır.`, "result");
    await makePlan(t.id);
    if (blank(cam().mach?.sub?.touch)) log("Program yazmadan önce Tezgah penceresinde ikinci iş milinin konumunu ve kodlarını girin", "warn");
  } catch (e) { log(`İkinci iş mili eklenemedi: ${why(e)}`, "err"); }
}, { alias: ["IKINCIISMILI", "PARCAAKTAR", "SUBSPINDLE"], mode: "3d" });
// The setup that is chosen. Where there is none that the machine can take, one that suits the machine and the part is made;
// what was made for another kind of machine goes, as no program could be written with it.
export function setupHere(kind) {
  const have = setupNow(), c = cam(), M = machineOf(c);
  if (have && fitsMachine(c, have)) return have;
  if (!shapes().length) { log("Modelde işlenecek parça yok. Önce bir parça çizin veya açın", "err"); return null; }
  const bad = c.setups.filter((q) => !fitsMachine(c, q)), keep = c.setups.filter((q) => !bad.includes(q)), S = getState(), own = [...new Set(S.pick3d.map((q) => q.body).filter(Boolean))], alone = own.length === 1 && S.bodies.length > 1 ? { bodies: own } : {};
  let s = keep.find((q) => !q.on);
  const fresh = !s, axis = spinning(alone.bodies), k = kind && M[kind] ? kind : !M.mill ? "turn" : !M.turn ? "mill" : axis ? "turn" : "mill";
  if (fresh) s = newSetup({ ...c, setups: keep }, k, { ...alone, ...(k === "turn" && axis ? { dir: axis.dir, flip: axis.flip } : {}) });
  setCam((x) => ({ ...x, setups: fresh ? [...keep, s] : keep })); selCam(s.id);
  if (bad.length) log(`${bad.map((q) => q.name).join(", ")} seçili tezgahta (${M.l}) işlenemediği için kaldırıldı; Ctrl+Z geri getirir`, "warn");
  if (fresh) log(`${s.name} eklendi (${k === "turn" ? axis ? `torna, dönme ekseni parçanın ekseni${axis.say ? `: ${axis.say}` : ""}` : "torna, dönme ekseni Z" : "takım yukarıdan, Z yönünde"}). Yönü, ham parçayı ve sıfır noktasını sağdaki panelden değiştirebilirsiniz.`, "result");
  return s;
}
// The axis of the turned part: of the body that was picked, or the first that is one
const spinning = (ids) => { for (const b of workpieces(doc(), getState().bodies, { bodies: ids })) { const a = spindleOf(b); if (a) return a; } return null; };
const needSetup = () => { const s = setupNow(); if (!s) log("Önce bir bağlama ekleyin (Freze Bağlaması veya Torna Bağlaması)", "err"); return s; };

register("CAMAXIS", function* () {
  const s = needSetup();
  if (!s) return;
  const q = yield* pick(s.kind === "turn" ? "Yeni dönme ekseni" : "Takımın geldiği yön: düz yüz, düzlem veya kenar", s.kind === "turn" ? ["axis"] : ["plane", "axis"], { fresh: true });
  if (q) setCam((c) => mapSetup(c, s.id, (x) => ({ ...x, dir: q.ref, flip: 0 })));
}, { alias: ["TAKIMYONU"], mode: "3d" });
register("CAMAVOID", function* () {
  const s = needSetup();
  if (!s) return;
  const L = yield* pick("Takımın girmeyeceği yerleri (bağlama pabuçları) çevreleyen kapalı taslakları seçin, sonra Enter", ["sketch"], { multi: true, fresh: true });
  setCam((c) => mapSetup(c, s.id, (x) => ({ ...x, avoid: (L || []).map((q) => q.ref.sketch) })));
  log(L ? `${L.length} yasak bölge` : "Yasak bölge kaldırıldı", "result");
}, { alias: ["YASAKBOLGE"], mode: "3d" });

// ---------- features and plan ----------
async function find(s, c = cam(), reach) {
  const { ops, ...setup } = { ...sent(s, c), ...(reach ? { reach: 1 } : {}) }, { data } = await axios.post(`${API}/cam/features`, { features: shapes(), setup, mach: c.mach });
  sameDoc();
  setState((q) => ({ camFound: { ...q.camFound, [s.id]: data.features } }));
  data.features.frame = data.frame;
  data.features.sides = data.sides || []; data.features.base = getState().camFound[s.on]?.frame;
  return data.features;
}
register("CAMFEATURES", async () => {
  const s = setupHere();
  if (!s) return;
  try {
    const L = await find(s);
    log(L.length ? `${s.name}: ${L.length} özellik bulundu` : `${s.name}: bu yönden işlenecek bir şey bulunmadı`, "result");
    L.forEach((r) => log(featureText(r)));
  } catch (e) { log(`Özellikler tanınamadı: ${why(e)}`, "err"); }
}, { alias: ["OZELLIKTANI", "EMF"] });

// a hole in the middle is turned on a lathe, whatever a mill would do with it
const withTurned = (table, T) => [...table.filter((q) => !T.some((t) => t.id === q.id)), ...T];
export const matText = (M, now) => (M.use ? `Parçanın malzemesi ${M.name}, kesme değerleri ise ${now} için. Yanlış hız takımı kırabilir; CAM malzemesini ${M.use} yapın` : `${M.name} için kesme değeri bilinmiyor, ${now} değerleri kullanılıyor. Takım üreticisinin değerlerini girin veya listeden yakın bir malzeme seçin`);
export const leftText = (c) => `${leftOut(c).join(", ")}: frezeleme Mazatrol birimi olarak yazılamıyor; tornadan sonra çalışacak ayrı bir EIA programı olarak verilir. Hepsini tek programda almak için kumandayı Mazak (EIA/ISO) seçin; tezgahınızda EIA/ISO programlamanın açık olması gerekir`;
const facesNow = () => getState().bodies.flatMap((b) => b.faces || []);
// The faces that the clampings before a further one leave to it, without those that its jaws cover
let keptLeft = null;
export async function leftTo(s, fresh) {
  const c = cam(), main = c.setups.find((q) => q.id === s.on) || s;
  if (!main.from) return null;
  if (!fresh && keptLeft?.id === main.id) return keptLeft.set;
  const groups = groupsOf(c, chain(c, main.id, true), sent), { ops, ...setup } = sent(main, c), { data } = await axios.post(`${API}/cam/remain`, { features: shapes(), groups, setup, mach: c.mach, options: false });
  sameDoc();
  keptLeft = { id: main.id, set: leftSet(data.left) };
  return keptLeft.set;
}
// While a plan grows, direction by direction, its paths wait: they are made once, at the end
export async function makePlan(sid, tbm) {
  if (planning) throw new Error("Bir işlem planı zaten hesaplanıyor; bitmesini bekleyin");
  if (!growing) halted = false;
  planning++; planFor = here();
  try { await tidy(sid); return await planned(sid, tbm); } finally { planning--; setState(growing ? {} : { camStep: null }); }
}
// A command that needs the plan waits for the one that is being made, with its further clampings. → whether to go on: not when it was
// given again meanwhile, or in another drawing
let asked = 0;
// Every clamping planned anew; the passes the user has set by hand are put back, also when the plan was stopped on its way
async function wholePlan(sid, tbm) {
  const at = here();
  anew(sid);
  try { const r = await makePlan(sid, tbm); if (!tbm || r) { await holdFirst(sid); await further(sid); setCam((c) => ({ ...c, planFor: c.mach?.kind || "" })); } return tbm ? r : true; } finally { if (at === here()) handGiven(); }
}
const whole = async (f) => { growing++; halted = false; try { return await f(); } finally { growing--; setState({ camStep: null }); } };
// What the plan is at, for the panel; a part with many directions takes minutes
export const step = (text) => { if (planning || growing) setState((s) => ({ camStep: { text, t0: s.camStep?.t0 || Date.now() } })); };
export const haltPlan = () => { halted = true; step("Durduruluyor"); };

async function planReady() {
  const my = ++asked, at = here();
  if (!planning && !growing) return true;
  log("İşlem planı hâlâ hesaplanıyor; bu komut plan bitince kendiliğinden sürecek", "warn");
  while (planning || growing) await new Promise((ok) => setTimeout(ok, 150));
  return my === asked && at === here();
}
// A plan belongs to the drawing it was started in: in another tab its answers would go into the wrong document
let planFor = null;
export const here = () => { const s = getState(); return `${s.activeTab}|${s.opened || ""}`; };
export const sameDoc = () => { if (halted && (planning || growing)) throw new Error("Durdurdunuz. O ana kadar oluşan işlemler duruyor; Ctrl+Z geri alır"); if (planning && planFor !== here()) throw new Error("Plan hesaplanırken başka bir sekmeye geçildi, bu yüzden durdu. O sekmeye dönüp İşlem Planı'nı yeniden çalıştırın; kaldığı yerden sürer"); };
// What an earlier plan or machine left behind and would stop every new plan: clampings that the chosen machine can not take, and
// directions that stood on a face that is gone (a changed part, or a jaw that is no longer taken for the part)
const FOUND = 2; // raised when the plan learns to find more directions
async function tidy(sid) {
  const c = cam(), bad = c.setups.filter((q) => q.id !== sid && !q.on && !fitsMachine(c, q));
  if (bad.length && fitsMachine(c, c.setups.find((q) => q.id === sid))) {
    setCam((x) => bad.reduce((y, q) => dropSetup({ ...y, setups: y.setups.map((t) => (t.from === q.id ? { ...t, from: q.from } : t)) }, q.id), x));
    log(`${bad.map((q) => q.name).join(", ")} seçili tezgahta (${machineOf(c).l}) işlenemediği için kaldırıldı; Ctrl+Z geri getirir`, "warn");
  }
  // a plan from before openings through walls were found: its own directions are looked for once more
  const main = cam().setups.find((q) => q.id === sid);
  if (main && !main.on && main.ops.length && main.found !== FOUND && cam().setups.some((t) => t.on === sid && t.auto)) setCam((x) => ({ ...x, setups: x.setups.filter((t) => !(t.auto && t.on === sid)) }));
  const F = new Set(facesNow().map((f) => f.f)), gone = [];
  for (const t of cam().setups) {
    if (t.dir?.f ? F.has(t.dir.f) : !t.dir?.e) continue;
    try { await find(t, cam(), t.ops.length > 0); } catch (e) { sameDoc(); if (/artık modelde yok/.test(why(e))) gone.push(t); }
  }
  const own = gone.filter((t) => !t.auto);
  if (own.length) throw new Error(`${own.map((t) => t.name).join(", ")}: yönünü veren yüz artık modelde yok. Sağdaki panelden yönünü yeniden seçin ya da silin`);
  if (!gone.length) return;
  const on = new Set(gone.map((t) => t.on)); // the directions of these clampings are looked for anew
  setCam((x) => ({ ...x, setups: x.setups.filter((t) => !(t.auto && on.has(t.on))) }));
  log(`${gone.length} yönün yüzü artık modelde yok; yönler yeniden aranıyor`, "warn");
}
async function planned(sid, tbm) {
  step("Parça taranıyor");
  const s = cam().setups.find((q) => q.id === sid), rows = (await find(s, cam(), true)), c = cam(), d = doc(), kept = await leftTo(s, true), sides = rows.sides;
  if (s.later?.length) { const all = [...rows]; rows.splice(0, rows.length, ...all.filter((r) => r.k !== "hole" || !putOff(sid, r.refs))); }
  if (kept) { const all = [...rows]; rows.splice(0, rows.length, ...onlyLeft(c, s, all, kept)); rows.sides = sides.filter((q) => [q.ref, ...(q.refs || [])].some((w) => kept.has(`${w.f}/${w.i || 0}`))); }
  if (s.sub) rows.splice(0, rows.length, ...leftFor(c, s, rows));
  // two walls in line of which the other end could not reach its own: both are drilled from here
  rows.forEach((r, i) => { if (kept && r.fit?.whole && r.fit.far.every((w) => kept.has(`${w.f}/${w.i || 0}`))) rows[i] = { ...r, fit: r.fit.whole }; });
  if (!rows.length && !(kept && rows.sides.length)) return log(`${s.name}: bu yönden işlenecek bir şey bulunmadı`, "warn");
  const o = { features: d.features, own: ownTools(), square: [], live: machineOf(c).live !== undefined };
  const face = rows.sides?.find((q) => q.n[2] > 1 - 1e-6), seen = !s.on ? await otherSides(s, rows) : null; // what the new directions show, so as not to ask twice
  for (const t of c.setups.filter((q) => q.on === sid)) { // left to the tilted planes: their slopes, holes and pockets with their walls
    const R = seen?.get(t.id) || await find(t, cam(), t.ops.length > 0), slope = t.dir?.f?.split("/")[0];
    if (t.dir?.f) o.square.push(t.dir);
    for (const r of R) { if (r.k === "hole") o.square.push(...r.refs); if (r.k === "pocket" || r.k === "window") o.square.push(...r.refs, ...r.refs.map((q) => q.f.split("/")[0]).filter((q) => q !== slope).map((all) => ({ all }))); }
  }
  o.front = s.kind === "turn" && faceSide(s, rows, face);
  let table = null;
  if (tbm) {
    const D = demands(rows, d.pmi, c, facesNow(), s.kind === "turn" ? null : rows.frame);
    Object.assign(o, { ways: D.ways, walls: D.walls, surface: D.surface, floor: D.floor, top: D.top, outside: s.kind === "turn" ? undefined : D.outside() });
    if (s.kind === "turn") { const t = turnedTo(d.pmi, c, facesNow(), rows, rows.frame); D.table = withTurned(D.table, t.table); o.turned = { ...lensOn(t.out, sizesOn(t.out.sizes)), ...(t.out.ra ? { f: feedForRa(t.out.ra, 0.4) } : {}) }; o.tight = [...D.ways.keys()].some((h) => !h.off); o.bore = lensOn(t.out, sizesOn(t.out.bore)); o.lens = t.out; o.grooves = t.out.sizes; }
    table = D.table;
  }
  const { ops: made, tools, notes, left } = plan(rows, s, { ...c, tools: cam().tools }, o), mine = s.kind === "turn" && !s.on ? (c.threads || []).filter((q) => q.su === s.name && tools.some((t) => t.id === q.op.tool)) : [], ops = mine.reduce((L, q) => withThread(L, q.op), kept ? windowed(made, rows, s) : made);
  setCam((x) => ({ ...mapSetup(x, sid, (q) => ({ ...q, ops, left, found: FOUND })), tools }));
  selCam(sid);
  log(`${s.name}: ${ops.length} işlem oluşturuldu${s.ops.length ? `. Önceki ${s.ops.length} işlemin yerine geçti; Ctrl+Z geri alır` : ""}`, "result");
  ops.forEach((q, i) => log(`${i + 1}. ${opName(q)}: ${toolName(tools.find((t) => t.id === q.tool))}`));
  if (mine.length) log(`Elle verilen diş korundu: ${mine.map((q) => q.op.std || `Ø${q.op.d}`).join(", ")}`, "result");
  notes.forEach((n) => log(n, "warn"));
  if (s.on) left.forEach((q) => log(q.t, "warn"));
  if (table) setState({ camTbm: { setup: sid, table, left: (d.pmi || []).filter(asks).length - new Set(table.map((q) => q.id)).size, done: ops.length } });
  const far = rows.flatMap((r) => (r.fit?.far ? [r] : []));
  if (!s.on) await planSides(sid, far, o.ways);
  if (!s.on) settleLeft(sid, far);
  keepMade();
  const L = machining(cam(), sid);
  if (L.length > 1 && L[L.length - 1].last) log("Parçayı kesme en son yapılır: aynı bağlamadaki bütün frezelemeden sonra", "result");
  const M = otherMaterial(doc(), getState().bodies, s);
  if (M) log(matText(M, cam().mat), "warn");
  if (leftOut(cam()).length) log(leftText(cam()), "warn");
  return { ops, table };
}
// Directions that the machine can turn to the tool in the same clamping, for what can not be made from the main one
async function otherSides(s, rows) {
  const c = cam(), M = machineOf(c), turn = s.kind === "turn";
  if (!(turn ? M.live : c.mach?.kind && M.tilt) || c.setups.some((q) => q.on === s.id)) return null; // a turned part with something to mill needs driven tools, also where no machine is chosen yet
  const seen = new Map();
  let n = 0;
  let k = 0;
  for (const q of rows.sides) {
    step(`İşleme yönleri aranıyor: ${++k}/${rows.sides.length}`);
    if (!turn && !q.holes && (Math.abs(q.n[2]) < 1e-6 || Math.abs(q.n[2]) > 1 - 1e-6)) continue; // upright walls are cut from above
    if (turn && q.n[2] < -1e-6 && !M.b) continue;
    if (s.sub && (q.n[2] < 1e-6 || c.setups.some((x) => x.on === s.sub && x.dir?.f && x.dir.f === q.ref.f))) continue; // the first spindle has these
    if (n >= 60) { log("60'tan çok yön var; kalanları Eğik Düzlem ile kendiniz ekleyin", "warn"); break; }
    const t = { ...newTilt(cam(), s, q.ref), flip: q.flip, auto: 1 };
    try {
      const left = await leftTo(s), all = await find(t), found = seen.set(t.id, all) && toMill(left ? onlyLeft(cam(), t, all, left) : all, turn && q.n[2] > 1 - 1e-6);
      if (!found.length) continue;
    } catch (e) { sameDoc(); log(`${t.name}: ${why(e)}`, "warn"); continue; }
    setCam((x) => putTilt(x, t)); n++;
  }
  if (n) log(`${n} yön daha bulundu; aynı bağlamada işlenecek`, "result");
  if (n && !c.mach?.kind) log("Tezgah seçilmemiş: frezelenecek yerler için canlı takımlı, Y eksenli torna varsayıldı. Tezgahınız farklıysa listeden seçip İşlem Planı'nı yeniden çalıştırın", "warn");
  return seen;
}
const toMill = (rows, face) => rows.filter((r) => ["hole", "pocket", "step", "top", "window"].includes(r.k) && r.refs?.length && !(r.k === "hole" && face && !wantsMore(r, doc().features)));
// What of a turned part only a driven tool could make, on a lathe that has none: [rows]
export async function needsDriven(s) {
  const c = cam(), out = [], had = new Set();
  if (s.kind !== "turn" || s.on || machineOf(c).live) return out;
  const was = getState().camFound, asIf = (t) => ({ ...c, mach: { ...c.mach, kind: "ty" }, setups: [...c.setups, t] });
  for (const q of ((await find(s, c, true)).sides || []).slice(0, 12)) {
    const t = { ...newTilt(c, s, q.ref), flip: q.flip };
    let all;
    try { all = await find(t, asIf(t), true); } catch { sameDoc(); continue; } // a direction that shows nothing
    for (const r of toMill(all, q.n[2] > 1 - 1e-6)) if (!r.refs.some((w) => had.has(faceKey(w)))) { r.refs.forEach((w) => had.add(faceKey(w))); out.push(r); }
  }
  setState({ camFound: was });
  return out;
}
// On a lathe with driven tools the holes beside the axis get their counterbores, countersinks and threads from a milling direction on the face.
// Where the directions are there from an earlier plan it is added, or planned anew when it leaves them out. → whether there is one
function faceSide(s, rows, face) {
  const M = machineOf(cam()), L = rows.filter((r) => r.k === "hole" && r.off && r.refs?.length && wantsMore(r, doc().features)), at = () => cam().setups.find((q) => q.on === s.id && q.dir?.f && faceKey(q.dir) === faceKey(face.ref));
  if (!face || !M.live) return false;
  let t = at();
  if (!t && L.length) { setCam((x) => putTilt(x, { ...newTilt(x, s, face.ref), flip: face.flip, auto: 1 })); t = at(); }
  if (!t) return false;
  const made = new Set(t.ops.filter((q) => q.cycle !== "spot").flatMap((q) => (q.refs || []).map(faceKey)));
  if (!t.ops.length || L.every((r) => r.refs.every((q) => made.has(faceKey(q))))) return true;
  if (!t.auto) return false;
  setCam((x) => mapSetup(x, t.id, (q) => ({ ...q, ops: [] })));
  return true;
}
// The tools that were worked out for this part go into the user's own library, each once
export function keepMade(only) {
  const own = ownTools(), used = new Set(cam().setups.flatMap((s) => s.ops.map((o) => o.tool))), L = cam().tools.filter((t) => isMade(t) && used.has(t.id) && (!only || only.has(t.id))), fresh = L.filter((t) => !own.some((q) => sameMade(q, t)));
  if (!L.length) return;
  if (fresh.length && keepTools([...own, ...fresh])) log(`${fresh.length} takım parçadan hesaplandı ve kitaplığınıza (Kendi takımlarım) eklendi`, "result");
  for (const t of L) { const c = caution(t); if (c) log(`T${t.n} ${toolName(t)}: ${c}`, "warn"); }
}
const faceKey = (q) => `${q.f || (q.e || []).join("&")}|${q.i ?? 0}`;
const drilledIn = (sid) => new Set(cam().setups.filter((s) => s.id === sid || s.on === sid).flatMap((s) => s.ops.filter((o) => o.k === "drill" && o.cycle !== "spot").flatMap((o) => (o.refs || []).map(faceKey))));
// What one direction could not drill and another one did is done; the far one of two walls in line that no direction got to is named
function settleLeft(sid, far) {
  const D = drilledIn(sid), done = (L) => L.length > 0 && L.every((q) => D.has(faceKey(q))), open = [];
  for (const r of far) if (!done(r.fit.far) && !open.some((q) => q.d === r.d && faceKey(q.fit.far[0]) === faceKey(r.fit.far[0]))) open.push(r);
  setCam((x) => ({ ...x, setups: x.setups.map((s) => (s.id !== sid && s.on !== sid ? s : { ...s, left: [...(s.left || []).filter((q) => !done(q.refs)), ...(s.id === sid ? open.map((r) => ({ refs: r.fit.far, why: "yon", t: farText(r) })) : [])] })) }));
  for (const s of cam().setups.filter((q) => q.id === sid || q.on === sid)) s.left.forEach((q) => log(`${s.name}: ${q.t}`, "warn"));
}
// A long opening that two directions see from both its ends is cut half from each, with shorter tools
const halved = (sid, t, r) => r.half && r.refs.length > 0 && cam().setups.some((s) => s.on === sid && s.id !== t.id && (getState().camFound[s.id] || []).some((q) => q.k === "window" && r.refs.every((w) => q.refs.some((v) => faceKey(v) === faceKey(w)))));
// An opening through a wall can be seen from two sides: it is made once, and from the nearer one where that is a direction too
const elsewhere = (sid, t, r) => { const on = new Set(r.refs.map(faceKey)), has = (L) => (L || []).some((q) => on.has(faceKey(q))), G = cam().setups.filter((s) => s.id === sid || s.on === sid); return G.some((s) => s.ops.some((o) => ["pocket", "contour"].includes(o.k) && !(o.half && halved(sid, t, r)) && has(o.refs))) || (!!r.far && G.some((s) => s.id !== t.id && (getState().camFound[s.id] || []).some((q) => q.k === "window" && !q.far && has(q.refs)))); };
// What a clamping leaves to the next one on purpose: the milling near the chuck (further() in commandsFix.js)
const putOff = (sid, refs) => { const on = new Set((cam().setups.find((q) => q.id === sid)?.later || []).map(faceKey)); return on.size > 0 && !!refs?.length && refs.every((q) => on.has(faceKey(q))); };
// What the opposite end of a turned part shows, with the tools that get there: [rows]
export async function fromBehind(s, milled) {
  const q = { ...newSetup(cam(), "turn"), dir: s.dir, flip: s.flip ? 0 : 1, bodies: s.bodies, stock: s.stock, org: s.org }, rows = await find(q, cam(), true), face = milled && rows.sides?.find((w) => w.n[2] > 1 - 1e-6);
  if (!face) return [...rows];
  const t = { ...newTilt(cam(), q, face.ref), flip: face.flip }, c = cam();
  return [...rows, ...(await find(t, { ...c, setups: [...c.setups, q] }, true))];
}
// Plans the directions of a clamping again after that has changed; those that are left without work go
export async function planAgain(sid, tilts) {
  if (planning) throw new Error("Bir işlem planı zaten hesaplanıyor; bitmesini bekleyin");
  if (!growing) halted = false;
  planning++; planFor = here();
  try {
    setCam((x) => ({ ...x, setups: x.setups.map((q) => (tilts.includes(q.id) ? { ...q, ops: [] } : q)) }));
    const far = [];
    await planSides(sid, far);
    settleLeft(sid, far);
  } finally { planning--; setState(growing ? {} : { camStep: null }); }
}
async function planSides(sid, far, given) {
  const T = cam().setups.filter((q) => q.on === sid && q.auto && !q.ops.length);
  for (const [i, t] of T.entries()) {
    step(`Takımlar seçiliyor: yön ${i + 1}/${T.length}`);
    const D = drilledIn(sid), all = await find(t, cam(), true), kept = await leftTo(t), rows = (kept ? onlyLeft(cam(), t, [...all], kept) : all).filter((r) => r.k !== "hole" || !(r.fit?.near || r.refs).length || !(r.fit?.near || r.refs).every((q) => D.has(faceKey(q)))).filter((r) => r.k !== "window" || !elsewhere(sid, t, r)).filter((r) => !putOff(sid, r.refs)).map((r) => (r.k === "window" && halved(sid, t, r) ? { ...r, fit: r.half.fit, bot: r.half.bot } : r)), front = cam().setups.find((q) => q.id === sid).kind === "turn", M = machineOf(cam()), ways = new Map(rows.flatMap((r) => { const q = r.k === "hole" && [...(given || [])].find(([h]) => h.refs?.[0] && r.refs[0] && faceKey(h.refs[0]) === faceKey(r.refs[0])); return q ? [[r, q[1]]] : []; })),
      { ops, tools, notes, left } = plan(front ? rows.filter((r) => !(r.k === "hole" && !wantsMore(r, doc().features, ways) && Math.abs(all.frame.n[0] * all.base.n[0] + all.frame.n[1] * all.base.n[1] + all.frame.n[2] * all.base.n[2] - 1) < 1e-6)) : rows, t, cam(), { features: doc().features, own: ownTools(), ways, ...(front && !M.b ? { tap: false } : {}), noY: front && !M.y && Math.abs(all.frame.n.reduce((a, v, i) => a + v * all.base.n[i], 0)) < 1e-6 });
    far.push(...rows.filter((r) => r.fit?.far && !putOff(sid, r.fit.far)));
    if (!ops.length && !left.length) { setCam((x) => dropSetup(x, t.id)); continue; }
    setCam((x) => ({ ...mapSetup(x, t.id, (q) => ({ ...q, ops, left })), tools }));
    log(`${t.name}: ${ops.length} işlem`, "result");
    notes.forEach((n) => log(`${t.name}: ${n}`, "warn"));
  }
}
register("CAMPLAN", async () => {
  const s = setupHere();
  if (!s) return;
  try { await whole(async () => { if (await wholePlan(s.id)) { await lengthen(s.id); await relieve(s.id); await inspect(s.id); } }); } catch (e) { log(`İşlem planı oluşturulamadı: ${why(e)}`, "err"); }
}, { alias: ["ISLEMPLANI", "GOP"] });
register("CAMPATHS", async () => {
  if (!(await planReady())) return;
  last = []; await paths(); await settled();
  const c = cam(), R = getState().camRes; let n = 0, bad = 0;
  for (const s of c.setups) { if (R[s.id]?.error) log(`${s.name}: ${R[s.id].error}`, "err"); for (const o of s.ops) { const r = R[s.id]?.ops[o.id]; if (r?.error) { bad++; log(`${s.name}, ${opName(o)}: ${r.error}`, "err"); } else if (r) { n++; if (r.clash) log(`${s.name}, ${opName(o)}: ${clashText(r.clash)}`, "err"); r.notes.forEach((t) => log(`${opName(o)}: ${t}`, "warn")); } } }
  log(n || bad ? `${n} takım yolu hazır${bad ? `, ${bad} işlem hesaplanamadı` : ""}` : "Hesaplanacak işlem yok", bad ? "err" : "result");
}, { alias: ["TAKIMYOLU", "GTP"] });

// ---------- operations added by hand ----------
const STARTS = { CAMFACE: ["face"], CAMROUGH: ["rough"], CAMPOCKET: ["pocket"], CAMSLOT: ["slot"], CAMCONTOUR: ["contour"], CAMDRILL: ["drill", { cycle: "drill" }], CAMTAP: ["drill", { cycle: "tap" }], CAMREAM: ["drill", { cycle: "ream" }], CAMBORE: ["drill", { cycle: "bore" }], CAMSPOT: ["drill", { cycle: "spot" }], CAMHELIX: ["helix"], CAMTHREADMILL: ["threadmill"], CAMENGRAVE: ["engrave"], CAMUNDER: ["under"], CAMPROBE: ["probe", { cool: "off" }], CAMPROBECHECK: ["probe", { cool: "off", act: "check" }], CAMCHAMFER: ["chamfer"], CAMPARALLEL: ["parallel"], CAMWATERLINE: ["waterline"], CAMFIVE: ["five"], CAMROTARY: ["rotary"], CAMRLINE: ["rline"],
  CAMTFACE: ["tface"], CAMTROUGH: ["trough", { allow: 0.4 }], CAMTFINISH: ["tfinish"], CAMTBACK: ["tback", { allow: 0.3 }], CAMTDRILL: ["tdrill"], CAMTBORE: ["bore", { allow: 0.3 }], CAMTBOREFIN: ["borefin"], CAMGROOVE: ["groove"], CAMFGROOVE: ["fgroove"], CAMTHREAD: ["thread"], CAMPARTOFF: ["partoff"] };
const ASK = { probe: ["Ölçülecek yüzleri seçin (düz yüz Z, yan yüz X veya Y, delik ya da göbek X ve Y verir), sonra Enter", ["face"]], slot: ["Kama kanallarının düz tabanlarını seçin, sonra Enter", ["face"]], pocket: ["Cep tabanlarını seçin, sonra Enter", ["face"]], drill: ["Deliklerin silindirik yüzlerini veya noktalı bir taslağı seçin, sonra Enter", ["face", "sketch"]], helix: ["Deliklerin silindirik yüzlerini seçin, sonra Enter", ["face"]], threadmill: ["Deliklerin silindirik yüzlerini seçin, sonra Enter", ["face"]], under: ["T-kanalın veya kırlangıcın tabanını ya da yan duvarlarını seçin, sonra Enter", ["face"]], engrave: ["Takımın izleyeceği kenarları veya taslağı seçin, sonra Enter", ["edge", "sketch"]], chamfer: ["Pah kırılacak kenarları seçin, sonra Enter", ["edge"]],
  contour: ["İşlenecek duvarları veya tabanları seçin, sonra Enter (seçmeden Enter: parçanın dışı)", ["face"]], parallel: ["İşlenecek yüzeyleri seçin, sonra Enter (seçmeden Enter: bütün parça)", ["face"]], five: ["İşlenecek yüzeyleri seçin, sonra Enter (seçmeden Enter: bütün parça)", ["face"]], rotary: ["Eksen boyunca sınırı veren yüzleri seçin, sonra Enter (seçmeden Enter: bütün boy)", ["face"]], rline: ["Yuvarlak yüzdeki kenarları veya taslağı seçin, sonra Enter", ["edge", "sketch"]], waterline: ["İşlenecek yüzeyleri seçin, sonra Enter (seçmeden Enter: bütün parça)", ["face"]] };
const ALL = { pocket: (r) => r.k === "pocket", slot: (r) => r.k === "pocket" && r.corner > 0 && Math.abs(r.room - 2 * r.corner) < 0.02 * r.room + 0.01, drill: (r) => r.k === "hole", helix: (r) => r.k === "hole" };
for (const [name, [k, p = {}]] of Object.entries(STARTS)) register(name, function* () {
  const D = OPS[k], held = getState().pick3d, s = setupHere(D.turn ? "turn" : D.both ? undefined : "mill"), M = machineOf(cam());
  if (!s) return;
  if (held.length) setState({ pick3d: held }); // what was picked before the command still counts
  if (D.turn && s.kind !== "turn") return log("Bu işlem torna bağlaması ister. Listeden torna bağlamasını seçin veya Torna Bağlaması ekleyin", "err");
  if (!D.turn && !D.both && s.kind === "turn") return log(M.live ? "Tornada frezeleme bir yöne bağlanır: önce Bağlama listesinden Frezeleme Yönü ile yüzü seçin ya da İşlem Planı'nı çalıştırın, yönleri kendisi bulur" : `Seçili tezgahta (${M.l}) canlı takım yok; Tezgah penceresinden C eksenli torna veya çok görevli tezgah seçin`, "err");
  if (k === "drill" && s.kind === "turn" && p.cycle === "tap") return log("Canlı takımla kılavuz yalnızca Frezeleme Yönü içinde ve çok görevli tezgahta yazılır", "err");
  const o = { ...p };
  if (ALL[k]) { setState((q) => ({ camFound: { ...q.camFound, [s.id]: undefined } })); find(s).catch(() => {}); } // known by the time nothing was picked
  if (ASK[k]) {
    const L = yield* pick(ASK[k][0], ASK[k][1], { multi: true });
    let refs = (L || []).filter((q) => q.ref.f || q.ref.e).map((q) => q.ref), sizes = (L || []).filter((q) => q.r).map((q) => q.r);
    const sketches = (L || []).filter((q) => q.ref.sketch).map((q) => q.ref.sketch);
    if (!L && ALL[k]) { // nothing picked: everything of this kind that is there
      const found = getState().camFound[s.id], rows = found?.filter(ALL[k]) || [];
      if (!found) return log("Parça hâlâ inceleniyor; birkaç saniye sonra yeniden deneyin", "warn");
      refs = rows.flatMap((r) => r.refs || []); sizes = rows.filter((r) => r.d).map((r) => r.d / 2);
      if (refs.length) log(`Seçim yapılmadı; bulunan ${rows.length} ${{ pocket: "cep", slot: "kama kanalı" }[k] || "delik"} alındı`, "info");
    }
    if (!refs.length && !sketches.length && D.need) return log(`${D.need}. Seçim yapılmadığı için işlem eklenmedi`, "err");
    if (refs.length) o.refs = refs;
    if (sketches.length) o.sketches = sketches;
    if (k === "drill" && sizes.length && ["drill", "ream", "bore", "tap"].includes(o.cycle)) o.dia = 2 * sizes[0];
    if (["helix", "threadmill"].includes(k)) o.dia = 2 * Math.min(...sizes);
  }
  if (k === "groove") {
    const z1 = yield* number("Kanalın sağ kenarının Z değeri", 0);
    if (z1 == null) return;
    const w = yield* number("Kanal genişliği", 3);
    if (!(w > 0)) return;
    Object.assign(o, { z1, z0: +(z1 - w).toFixed(4) });
  }
  if (k === "fgroove") {
    const d0 = yield* number("Alın kanalının iç çapı", 20), d1 = d0 && (yield* number("Dış çapı", 30)), h = d1 && (yield* number("Derinliği", 3));
    if (!(h > 0)) return;
    Object.assign(o, { d0, d1, depth: h });
  }
  if (k === "thread") {
    // picked on the part: the thread stands on that section alone; nothing picked: from the end of the part to its first groove or shoulder
    const on = yield* pick("Diş açılacak silindirik yüzü seçin, sonra Enter (seçmeden Enter: parçanın ucundan ilk kanala ya da omuza kadar)", ["face"], { multi: true }), round = (on || []).filter((q) => q.r);
    if (on?.length && !round.length) return log("Diş için silindirik bir yüz seçin", "err");
    const face = round[0] && findFace(getState().bodies, round[0].ref), hole = face?.f ? hollow(face.b, face.f) : false, fit = face?.f ? threadsFor(face.b, face.f).L[0]?.n : "", def = fit || "M20";
    if (round.length) Object.assign(o, { refs: round.map((q) => q.ref), hand: 1 });
    const r = yield { kind: "text", msg: `${round.length ? `Ø${+(2 * round[0].r).toFixed(3)} ${hole ? "delik" : "mil"} için diş` : "Diş"} (örn. M20×1,5, G 1/2, BSW 1/4, Tr 20×4) veya çap <${def}>` }, s0 = (r.s || "").trim() || def, th = threadOf(s0), d = th ? th.d : +s0.replace(",", ".");
    if (r.type === "cancel") return;
    if (!(d > 0)) return log(`"${s0}" anlaşılamadı`, "err");
    const inside = face?.f ? (hole ? 1 : 0) : yield* choose("Diş", [["D", "Dış diş", 0], ["I", "İç diş", 1]]), q = inside == null ? 0 : th ? th.P : yield* number("Hatve", 1.5);
    if (!(q > 0)) return;
    Object.assign(o, { d, pitch: q, ...(inside ? { inside: 1 } : {}), ...(th ? threadOp(th, inside) : {}) });
    const R = round[0]?.r, more = R && !inside ? +(d / 2 - R).toFixed(4) : 0;
    if (more < -0.02) { // the section is thicker than the thread
      if (!(yield* choose(`Seçilen bölüm Ø${+(2 * R).toFixed(3)}, ${th?.n || `Ø${+d.toFixed(3)}`} dış çapı Ø${+d.toFixed(3)}. Bölüm önce Ø${+d.toFixed(3)} ölçüsüne tornalansın mı?`, [["E", "Evet, önce tornala", 1], ["H", "Hayır, vazgeç", 0]]))) return log("Diş eklenmedi: bölümün çapı dişin dış çapından büyük", "warn");
      o.sizes = [{ refs: o.refs, a: more }];
    }
    const len = yield* number("Diş boyu, yüzün takım tarafındaki ucundan (0: kanala ya da omuza kadar)", 0);
    if (len == null) return;
    if (len > 0) o.len = len;
    if (hole && round[0]) o.pilot = +(2 * round[0].r).toFixed(3);
  }
  const { dia, ...rest } = o, crib = new Crib(cam().tools, ownTools()), near = dia && o.cycle === "tap" ? matching(dia, true)[0] : null, own = o.cycle === "tap" && (getState().camFound[s.id] || []).find((r) => r.th && r.refs?.some((q) => o.refs?.some((x) => x.f === q.f)))?.th, said = own || (near && { n: near.n, d: near.d, pitch: near.P, a: near.a, t: near.t });
  if (said) log(`Kılavuz: ${said.n}${own ? "" : " (delik çapından; başka bir diş istiyorsanız takımı değiştirin)"}`, "info");
  const t = said ? crib.tap(said) : k === "thread" && o.std ? crib.insert({ a: o.a, pitch: o.pitch }) : dia && k === "drill" && o.cycle !== "tap" ? (o.cycle === "drill" ? crib.drill(+dia.toFixed(3)) : crib.sized(o.cycle, +dia.toFixed(3))) : suits(k, crib, { ...o, dia: Number.isFinite(dia) ? dia : 0 }), q = newOp(k, t, rest);
  setCam((c) => ({ ...mapSetup(c, s.id, (x) => ({ ...x, ops: k === "probe" && q.act !== "check" ? [q, ...x.ops] : k === "thread" && q.refs ? withThread(x.ops, q) : [...x.ops, q] })), tools: crib.tools }));
  selCam(s.id, q.id);
}, { mode: "3d" });

// Faces, edges or sketches of an operation picked again from the panel
register("CAMREPICK", function* () {
  const { camSel, camPick } = getState(), def = camPick, s = setupNow(), op = s?.ops.find((o) => o.id === camSel?.op);
  if (!op || !def) return;
  const have = (op[def.k] || []).map((x) => ({ ref: def.id ? { sketch: x } : x, flat: true, round: true }));
  const L = yield* pick("Seçin, sonra Enter (Ctrl gerekmez; seçiliye tıklamak çıkarır)", def.acc, { multi: true, fresh: true, start: have });
  if (!L) return;
  setCam((c) => mapSetup(c, s.id, (x) => ({ ...x, ops: x.ops.map((o) => (o.id === op.id ? { ...o, [def.k]: L.map((q) => (def.id ? q.ref.sketch : q.ref)) } : o)) })));
}, { mode: "3d" });

// ---------- simulation ----------
const simulate = (playing) => async () => {
  if (!needSetup() || !(await planReady())) return;
  const s = setupNow();
  if (!s) return;
  if (getState().camBusy) log("Takım yolları hesaplanıyor; simülasyon bitince açılacak", "info");
  await current();
  const R = getState().camRes, L = machining(cam(), s.id), open = (q) => q.ops.filter(([o]) => !o.off), lost = L.flatMap((q) => (R[q.s.id]?.error ? [`${q.s.name}: ${R[q.s.id].error}`] : open(q).filter(([o]) => !R[q.s.id]?.ops?.[o.id]?.moves).map(([o]) => `${q.s.name}, ${opName(o)}: ${R[q.s.id]?.ops?.[o.id]?.error || "takım yolu yok"}`)));
  [...new Set(lost)].forEach((t) => log(`Simülasyona alınmadı: ${t}`, "warn"));
  if (!L.some((q) => open(q).some(([o]) => R[q.s.id]?.ops?.[o.id]?.moves))) return log(`${s.name}: hesaplanmış takım yolu yok`, "err");
  const next = followers(cam(), s.on || s.id)[0];
  if (next) log(`DURAK: bu simülasyon ${cam().setups.find((q) => q.id === next.from)?.name} sonuna kadardır. ${turnText(cam(), next)}. Sonrası için ${next.name} seçip simülasyonu yeniden açın`, "warn");
  setState({ camSim: { setup: s.id, at: 0, playing, speed: 20, stamp: Date.now() }, mode: "3d" });
};
register("CAMSIM", simulate(true), { alias: ["SIMULASYON", "SIMTP"] });
register("CAMSTEP", simulate(false), { alias: ["ADIMADIM", "STEPTP"] });

// ---------- programs and lists ----------
register("CAMPOST", async () => {
  if (!(await planReady())) return;
  const c = cam();
  if (!c.setups.some((s) => s.ops.some((o) => !o.off))) return log("Program için en az bir işlem gerekli", "err");
  setState({ dialog: "camcode", camCode: { busy: true } });
  await program();
}, { alias: ["GKOD", "POSTPROCESS", "NCKOD"] });
export async function program() {
  const c = cam(), d = doc(), { part, of, ...prog } = c.prog || {}; // the file and its first line carry the name of the part
  try {
    const { data } = await axios.post(`${API}/cam/program`, { features: shapes(d), cam: { post: c.post, mat: c.mat, mach: c.mach, prog: { ...prog, name: partName(d) }, tools: c.tools.map((t) => ({ ...sentTool(t), name: toolName(t) })) }, setups: c.setups.filter((s) => c.setups.some((q) => (q.id === s.id || q.on === s.id) && q.ops.some((o) => !o.off))).map((s) => ({ ...sent(s, c), ops: s.ops.map((o) => ({ ...ready(o, c), name: opName(o) })), name: s.name, wcs: s.wcs })) });
    setState({ camCode: { ...data, post: c.post } });
  } catch (e) { setState({ camCode: { error: why(e), post: c.post } }); }
}
export const savePart = (f) => (f.data ? download(Uint8Array.from(atob(f.data), (c) => c.charCodeAt(0)), f.name) : download(f.text, f.name, "text/plain"));
// A program saved at a Mazatrol control, shown with the units and columns of its screen
export async function showProgram(file) {
  const fd = new FormData(); fd.append("file", file);
  const { data } = await axios.post(`${API}/cam/mazatrol`, fd);
  setState({ dialog: "camcode", camCode: { shown: file.name, files: [{ name: file.name.replace(/\.[^.]+$/, "") + ".txt", text: data.text }], notes: data.notes } });
}
register("CAMREAD", async () => {
  const f = await pickFile(".pbq,.PBQ");
  if (!f) return;
  try { await showProgram(f); } catch (e) { log(`${f.name} okunamadı: ${why(e)}`, "err"); }
}, { alias: ["MAZATROL", "PBQ"] });
register("CAMTOOLS", () => setState({ dialog: "camtools" }), { alias: ["TAKIMLISTESI", "TOOLCRIB"] });
register("CAMMACHINE", () => { if (!doc().cam) setCam((c) => c); setState({ dialog: "cammachine" }); }, { alias: ["TEZGAH", "DEFINEMACHINE"] });
register("CAMSHEET", async () => {
  if (!cam().setups.some((s) => s.ops.length)) return log("Listelenecek işlem yok", "err");
  await settled(); setState({ dialog: "camsheet" });
}, { alias: ["AYARSAYFASI", "SETUPSHEET"] });

// ---------- tolerance based machining ----------
register("CAMTBMSET", () => { if (!doc().cam) setCam((c) => c); setState({ dialog: "camtbmset" }); }, { alias: ["TOLERANSAYARI", "TBMSETTINGS"] });
register("CAMTBMLIST", async () => {
  const s = setupHere();
  if (!s) return;
  try {
    const rows = await find(s), c = cam(), d = doc(), D = demands(rows, d.pmi, c, facesNow(), s.kind === "turn" ? null : rows.frame);
    if (s.kind === "turn") D.table = withTurned(D.table, turnedTo(d.pmi, c, facesNow(), rows, rows.frame).table); else { const W = rows.filter((r) => r.k === "pocket" || r.k === "step"); D.walls(W); W.forEach(D.floor); D.outside(); const f = rows.find((r) => r.k === "surface"); if (f) D.surface(f, new Crib(c.tools, ownTools()).most("ball", (t) => t.d <= 10)); }
    const left = (d.pmi || []).filter((q) => asks(q) && !D.table.some((t) => t.id === q.id)).length;
    setState({ camTbm: { setup: s.id, table: D.table, left }, dialog: "camtbm" });
  } catch (e) { log(`Toleranslar okunamadı: ${why(e)}`, "err"); }
}, { alias: ["TOLERANSTANI"] });
register("CAMTBM", async () => {
  const s = setupHere();
  if (!s) return;
  if (!(doc().pmi || []).some(asks)) return log("Modelde tolerans yok. Resimdeki değerleri DRAWINGSIZES ile girin", "err");
  try { await whole(async () => { if (await wholePlan(s.id, true)) { await lengthen(s.id); await relieve(s.id); await inspect(s.id); setState({ dialog: "camtbm" }); } }); } catch (e) { log(`Plan oluşturulamadı: ${why(e)}`, "err"); }
}, { alias: ["TOLERANSLIPLAN", "TBM"] });

export { autoValues, postName, run };
