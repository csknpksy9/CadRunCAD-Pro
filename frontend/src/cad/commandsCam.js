// CAM: setups, operations, tool paths, simulation and programs for the machine. What a plan is made of lives in cam.js and tbm.js.
import axios from "axios";
import { register as add, run } from "./engine";
import { getState, setState, commit, log, subscribe } from "./store";
import { API, download, pickFile } from "./io";
import { payload } from "./solid";
import { number, pick } from "./commandsSketch";
import { Crib, OPS, autoValues, camOf, dropSetup, featureText, mapSetup, newCam, newOp, newSetup, newTilt, opName, plan, postName, putTilt, ready, suits, toolName, machineOf } from "./cam";
import { sentTool } from "./camtools";
import { asks, demands, feedForRa, sizesOn, turnedTo } from "./tbm";

// every command of CAM opens its tab: paths and simulation are only shown there
const register = (name, fn, o) => add(name, (api) => { if (getState().ribbon !== "cam" || getState().mode !== "3d") setState({ mode: "3d", ribbon: "cam" }); return fn(api); }, o);
const doc = () => getState().doc, cam = () => camOf(doc());
export const setCam = (fn) => commit((d) => ({ ...d, cam: fn(d.cam || firstCam(d)) }));
const firstCam = (d) => newCam(Object.values(d.mats || {})[0]);
export const selCam = (setup, op = null) => setState({ camSel: { setup, op }, pick3d: [] });
export const setupNow = (s = getState()) => { const L = camOf(s.doc).setups; return L.find((q) => q.id === s.camSel?.setup) || L[0] || null; };
const MESHES = { mesh: true }; // parts that came as a mesh are machined too
const why = (e) => e.response?.data?.detail || e.message;

// the user's own tools, kept in the browser
const KEY = "opencad.camtools";
export function ownTools() { try { return JSON.parse(localStorage.getItem(KEY)) || []; } catch (e) { return []; } }
export function keepTools(L) { try { localStorage.setItem(KEY, JSON.stringify(L.map(({ id, n, ...t }) => t))); return true; } catch (e) { return false; } }

// ---------- paths follow the model and the operations while the CAM tab is open ----------
const sent = (s, c) => { const { ops, name, wcs, ...q } = s; const { ops: o, name: n, ...base } = c.setups.find((x) => x.id === s.on) || {}, turned = base.kind === "turn" && o.some((x) => !x.off && ["trough", "tfinish"].includes(x.k)); return { ...q, ...(s.on ? { base: turned ? { ...base, turned: 1 } : base } : {}), ops: (ops || []).map((x) => ready(x, c)) }; };
let last = [], timer = null, seq = 0;
subscribe(() => {
  const s = getState();
  if (s.ribbon !== "cam" || !s.doc.cam) return;
  const now = [s.doc.features, s.doc.params, s.doc.parts, s.doc.rollback, s.doc.cam.setups, s.doc.cam.tools, s.doc.cam.mat, s.doc.cam.mach];
  if (now.every((v, i) => v === last[i])) return;
  last = now;
  clearTimeout(timer);
  timer = setTimeout(paths, 250);
});
let waiting = null;
export function paths() { waiting = compute(); return waiting; }
async function compute() {
  clearTimeout(timer);
  const my = ++seq, d = doc(), c = cam(), features = payload(d, MESHES);
  if (!features.length || !c.setups.length) return setState({ camRes: {}, camBusy: false, camSim: null });
  setState({ camBusy: true });
  for (const s of c.setups) {
    let r;
    const { ops, ...setup } = sent(s, c);
    try { r = (await axios.post(`${API}/cam/paths`, { features, setup, ops, tools: c.tools.map(sentTool), mach: c.mach })).data; } catch (e) { r = { error: why(e), ops: {} }; }
    if (my !== seq) return;
    setState((q) => ({ camRes: { ...Object.fromEntries(Object.entries(q.camRes).filter(([k]) => c.setups.some((x) => x.id === k))), [s.id]: r }, camSim: null }));
  }
  if (my === seq) setState({ camBusy: false });
}
// All paths as they are now
export async function settled() { for (;;) { const p = waiting; await p; if (p === waiting) return; } }

// ---------- setups ----------
function* setupOf(kind) {
  const q = yield* pick(kind === "turn" ? "Dönme eksenini seçin: silindirik yüz, kenar veya eksen (Enter: Z ekseni)" : "Takımın geldiği yönü verin: üste bakan düz yüz veya düzlem (Enter: Üst Düzlem)", kind === "turn" ? ["axis"] : ["plane"], {});
  const s = newSetup(cam(), kind, q ? { dir: q.ref } : {});
  setCam((c) => ({ ...c, setups: [...c.setups, s] }));
  selCam(s.id);
  log(`${s.name} eklendi. Ham parçayı ve sıfır noktasını sağdaki panelden değiştirebilirsiniz; "İşlem Planı" işlemleri kendiliğinden oluşturur.`, "result");
}
register("CAMSETUP", function* () { yield* setupOf("mill"); }, { alias: ["BAGLAMA", "MILLSETUP"], mode: "3d" });
register("CAMTURN", function* () { yield* setupOf("turn"); }, { alias: ["TORNABAGLAMA", "TURNSETUP"], mode: "3d" });
register("CAMTILT", function* () {
  const s = needSetup();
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
// The setup that is chosen. Where there is none yet, one that suits the machine and the part that was picked is made.
function setupHere(kind) {
  const have = setupNow();
  if (have) return have;
  const M = machineOf(cam()), k = kind || (M.mill ? "mill" : "turn"), S = getState(), own = [...new Set(S.pick3d.map((q) => q.body).filter(Boolean))], s = newSetup(cam(), k, own.length === 1 && S.bodies.length > 1 ? { bodies: own } : {});
  if (!payload(doc(), MESHES).length) { log("Modelde işlenecek parça yok. Önce bir parça çizin veya açın", "err"); return null; }
  setCam((c) => ({ ...c, setups: [...c.setups, s] })); selCam(s.id);
  log(`${s.name} eklendi (${k === "turn" ? "dönme ekseni Z" : "takım yukarıdan, Z yönünde"}). Yönü, ham parçayı ve sıfır noktasını sağdaki panelden değiştirebilirsiniz.`, "result");
  return s;
}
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
async function find(s, c = cam()) {
  const { ops, ...setup } = sent(s, c), { data } = await axios.post(`${API}/cam/features`, { features: payload(doc(), MESHES), setup, mach: c.mach });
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
const facesNow = () => getState().bodies.flatMap((b) => b.faces || []);
export async function makePlan(sid, tbm) {
  const s = cam().setups.find((q) => q.id === sid), rows = await find(s), c = cam(), d = doc();
  if (!rows.length) return log(`${s.name}: bu yönden işlenecek bir şey bulunmadı`, "warn");
  const o = { features: d.features, own: ownTools(), square: [], live: machineOf(c).live !== undefined };
  if (!s.on) await otherSides(s, rows);
  for (const t of c.setups.filter((q) => q.on === sid)) { // left to the tilted planes: their slopes, holes and pockets with their walls
    const R = await find(t), slope = t.dir?.f?.split("/")[0];
    if (t.dir?.f) o.square.push(t.dir);
    for (const r of R) { if (r.k === "hole") o.square.push(...r.refs); if (r.k === "pocket") o.square.push(...r.refs, ...r.refs.map((q) => q.f.split("/")[0]).filter((q) => q !== slope).map((all) => ({ all }))); }
  }
  let table = null;
  if (tbm) {
    const D = demands(rows, d.pmi, c, facesNow(), s.kind === "turn" ? null : rows.frame);
    Object.assign(o, { ways: D.ways, walls: D.walls, surface: D.surface, floor: D.floor, top: D.top, outside: s.kind === "turn" ? undefined : D.outside() });
    if (s.kind === "turn") { const t = turnedTo(d.pmi, c, facesNow(), rows); D.table = withTurned(D.table, t.table); o.turned = { ...sizesOn(t.out.sizes), ...(t.out.ra ? { f: feedForRa(t.out.ra, 0.4) } : {}) }; o.tight = [...D.ways.keys()].some((h) => !h.off); o.bore = sizesOn(t.out.bore); o.grooves = t.out.sizes; }
    table = D.table;
  }
  const { ops, tools, notes } = plan(rows, s, { ...c, tools: cam().tools }, o);
  setCam((x) => ({ ...mapSetup(x, sid, (q) => ({ ...q, ops })), tools }));
  selCam(sid);
  log(`${s.name}: ${ops.length} işlem oluşturuldu`, "result");
  ops.forEach((q, i) => log(`${i + 1}. ${opName(q)}: ${toolName(tools.find((t) => t.id === q.tool))}`));
  notes.forEach((n) => log(n, "warn"));
  if (table) setState({ camTbm: { setup: sid, table, left: (d.pmi || []).filter(asks).length - new Set(table.map((q) => q.id)).size } });
  if (!s.on) await planSides(sid);
  return { ops, table };
}
// Directions that the machine can turn to the tool in the same clamping, for what can not be made from the main one
async function otherSides(s, rows) {
  const c = cam(), M = machineOf(c), turn = s.kind === "turn";
  if (!c.mach?.kind || !(turn ? M.live : M.tilt) || c.setups.some((q) => q.on === s.id)) return;
  let n = 0;
  for (const q of rows.sides) {
    if (!turn && !q.holes && (Math.abs(q.n[2]) < 1e-6 || Math.abs(q.n[2]) > 1 - 1e-6)) continue; // upright walls are cut from above
    if (turn && q.n[2] < -1e-6 && !M.b) continue;
    if (n >= 12) { log("On ikiden çok yön var; kalanları Eğik Düzlem ile kendiniz ekleyin", "warn"); break; }
    const t = { ...newTilt(cam(), s, q.ref), flip: q.flip, auto: 1 };
    try {
      const found = (await find(t)).filter((r) => ["hole", "pocket", "step", "top"].includes(r.k) && r.refs?.length && !(r.k === "hole" && turn && q.n[2] > 1 - 1e-6));
      if (!found.length) continue;
    } catch (e) { log(`${t.name}: ${why(e)}`, "warn"); continue; }
    setCam((x) => putTilt(x, t)); n++;
  }
  if (n) log(`${n} yön daha bulundu; aynı bağlamada işlenecek`, "result");
}
async function planSides(sid) {
  for (const t of cam().setups.filter((q) => q.on === sid && q.auto && !q.ops.length)) {
    const rows = await find(t), front = cam().setups.find((q) => q.id === sid).kind === "turn", { ops, tools, notes } = plan(front ? rows.filter((r) => !(r.k === "hole" && Math.abs(rows.frame.n[0] * rows.base.n[0] + rows.frame.n[1] * rows.base.n[1] + rows.frame.n[2] * rows.base.n[2] - 1) < 1e-6)) : rows, t, cam(), { features: doc().features, own: ownTools() });
    if (!ops.length) { setCam((x) => dropSetup(x, t.id)); continue; }
    setCam((x) => ({ ...mapSetup(x, t.id, (q) => ({ ...q, ops })), tools }));
    log(`${t.name}: ${ops.length} işlem`, "result");
    notes.forEach((n) => log(`${t.name}: ${n}`, "warn"));
  }
}
register("CAMPLAN", async () => {
  const s = setupHere();
  if (!s) return;
  if (s.ops.length && !window.confirm(`${s.name} içindeki ${s.ops.length} işlem silinip yeniden oluşturulsun mu? (Ctrl+Z ile geri alınabilir)`)) return;
  try { await makePlan(s.id); } catch (e) { log(`İşlem planı oluşturulamadı: ${why(e)}`, "err"); }
}, { alias: ["ISLEMPLANI", "GOP"] });
register("CAMPATHS", async () => {
  last = []; await paths();
  const c = cam(), R = getState().camRes; let n = 0, bad = 0;
  for (const s of c.setups) { if (R[s.id]?.error) log(`${s.name}: ${R[s.id].error}`, "err"); for (const o of s.ops) { const r = R[s.id]?.ops[o.id]; if (r?.error) { bad++; log(`${s.name}, ${opName(o)}: ${r.error}`, "err"); } else if (r) { n++; r.notes.forEach((t) => log(`${opName(o)}: ${t}`, "warn")); } } }
  log(n || bad ? `${n} takım yolu hazır${bad ? `, ${bad} işlem hesaplanamadı` : ""}` : "Hesaplanacak işlem yok", bad ? "err" : "result");
}, { alias: ["TAKIMYOLU", "GTP"] });

// ---------- operations added by hand ----------
const STARTS = { CAMFACE: ["face"], CAMROUGH: ["rough"], CAMPOCKET: ["pocket"], CAMCONTOUR: ["contour"], CAMDRILL: ["drill", { cycle: "drill" }], CAMTAP: ["drill", { cycle: "tap" }], CAMREAM: ["drill", { cycle: "ream" }], CAMBORE: ["drill", { cycle: "bore" }], CAMSPOT: ["drill", { cycle: "spot" }], CAMHELIX: ["helix"], CAMTHREADMILL: ["threadmill"], CAMENGRAVE: ["engrave"], CAMUNDER: ["under"], CAMCHAMFER: ["chamfer"], CAMPARALLEL: ["parallel"], CAMWATERLINE: ["waterline"], CAMFIVE: ["five"], CAMROTARY: ["rotary"], CAMRLINE: ["rline"],
  CAMTFACE: ["tface"], CAMTROUGH: ["trough", { allow: 0.4 }], CAMTFINISH: ["tfinish"], CAMTDRILL: ["tdrill"], CAMTBORE: ["bore", { allow: 0.3 }], CAMTBOREFIN: ["borefin"], CAMGROOVE: ["groove"], CAMFGROOVE: ["fgroove"], CAMTHREAD: ["thread"], CAMPARTOFF: ["partoff"] };
const ASK = { pocket: ["Cep tabanlarını seçin, sonra Enter", ["face"]], drill: ["Deliklerin silindirik yüzlerini veya noktalı bir taslağı seçin, sonra Enter", ["face", "sketch"]], helix: ["Deliklerin silindirik yüzlerini seçin, sonra Enter", ["face"]], threadmill: ["Deliklerin silindirik yüzlerini seçin, sonra Enter", ["face"]], under: ["T-kanalın veya kırlangıcın tabanını ya da yan duvarlarını seçin, sonra Enter", ["face"]], engrave: ["Takımın izleyeceği kenarları veya taslağı seçin, sonra Enter", ["edge", "sketch"]], chamfer: ["Pah kırılacak kenarları seçin, sonra Enter", ["edge"]],
  contour: ["İşlenecek duvarları veya tabanları seçin, sonra Enter (seçmeden Enter: parçanın dışı)", ["face"]], parallel: ["İşlenecek yüzeyleri seçin, sonra Enter (seçmeden Enter: bütün parça)", ["face"]], five: ["İşlenecek yüzeyleri seçin, sonra Enter (seçmeden Enter: bütün parça)", ["face"]], rotary: ["Eksen boyunca sınırı veren yüzleri seçin, sonra Enter (seçmeden Enter: bütün boy)", ["face"]], rline: ["Yuvarlak yüzdeki kenarları veya taslağı seçin, sonra Enter", ["edge", "sketch"]], waterline: ["İşlenecek yüzeyleri seçin, sonra Enter (seçmeden Enter: bütün parça)", ["face"]] };
const ALL = { pocket: (r) => r.k === "pocket", drill: (r) => r.k === "hole", helix: (r) => r.k === "hole" };
for (const [name, [k, p = {}]] of Object.entries(STARTS)) register(name, function* () {
  const D = OPS[k], held = getState().pick3d, s = setupHere(D.turn ? "turn" : undefined), M = machineOf(cam());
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
      if (refs.length) log(`Seçim yapılmadı; bulunan ${rows.length} ${k === "pocket" ? "cep" : "delik"} alındı`, "info");
    }
    if (!refs.length && !sketches.length && D.need) return log(`${D.need}. Seçim yapılmadığı için işlem eklenmedi`, "err");
    if (refs.length) o.refs = refs;
    if (sketches.length) o.sketches = sketches;
    if (k === "drill" && sizes.length && ["drill", "ream", "bore"].includes(o.cycle)) o.dia = 2 * sizes[0];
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
    const d = yield* number("Diş çapı", 20), q = d && (yield* number("Hatve", 1.5));
    if (!d || !(q > 0)) return;
    Object.assign(o, { d, pitch: q });
  }
  const { dia, ...rest } = o, crib = new Crib(cam().tools, ownTools()), t = dia && k === "drill" ? (o.cycle === "drill" ? crib.drill(+dia.toFixed(3)) : crib.sized(o.cycle, +dia.toFixed(3))) : suits(k, crib, { ...o, dia: Number.isFinite(dia) ? dia : 0 }), q = newOp(k, t, rest);
  setCam((c) => ({ ...mapSetup(c, s.id, (x) => ({ ...x, ops: [...x.ops, q] })), tools: crib.tools }));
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
  const s = needSetup();
  if (!s) return;
  if (!getState().camRes[s.id]) await paths();
  await settled();
  const r = getState().camRes[s.id];
  if (!r || r.error) return log(r?.error || "Takım yolu yok", "err");
  if (!s.ops.some((o) => !o.off && r.ops[o.id]?.moves)) return log(`${s.name}: hesaplanmış takım yolu yok`, "err");
  setState({ camSim: { setup: s.id, at: 0, playing, speed: 20, stamp: Date.now() }, mode: "3d" });
};
register("CAMSIM", simulate(true), { alias: ["SIMULASYON", "SIMTP"] });
register("CAMSTEP", simulate(false), { alias: ["ADIMADIM", "STEPTP"] });

// ---------- programs and lists ----------
register("CAMPOST", async () => {
  const c = cam();
  if (!c.setups.some((s) => s.ops.some((o) => !o.off))) return log("Program için en az bir işlem gerekli", "err");
  setState({ dialog: "camcode", camCode: { busy: true } });
  await program();
}, { alias: ["GKOD", "POSTPROCESS", "NCKOD"] });
export async function program() {
  const c = cam(), d = doc();
  try {
    const { data } = await axios.post(`${API}/cam/program`, { features: payload(d, MESHES), cam: { post: c.post, mat: c.mat, mach: c.mach, prog: { name: d.name, ...c.prog }, tools: c.tools.map((t) => ({ ...sentTool(t), name: toolName(t) })) }, setups: c.setups.filter((s) => c.setups.some((q) => (q.id === s.id || q.on === s.id) && q.ops.some((o) => !o.off))).map((s) => ({ ...sent(s, c), ops: s.ops.map((o) => ({ ...ready(o, c), name: opName(o) })), name: s.name, wcs: s.wcs })) });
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
  const s = needSetup();
  if (!s) return;
  try {
    const rows = await find(s), c = cam(), d = doc(), D = demands(rows, d.pmi, c, facesNow(), s.kind === "turn" ? null : rows.frame);
    if (s.kind === "turn") D.table = withTurned(D.table, turnedTo(d.pmi, c, facesNow(), rows).table); else { const W = rows.filter((r) => r.k === "pocket" || r.k === "step"); D.walls(W); W.forEach(D.floor); D.outside(); const f = rows.find((r) => r.k === "surface"); if (f) D.surface(f, new Crib(c.tools, ownTools()).most("ball", (t) => t.d <= 10)); }
    const left = (d.pmi || []).filter((q) => asks(q) && !D.table.some((t) => t.id === q.id)).length;
    setState({ camTbm: { setup: s.id, table: D.table, left }, dialog: "camtbm" });
  } catch (e) { log(`Toleranslar okunamadı: ${why(e)}`, "err"); }
}, { alias: ["TOLERANSTANI"] });
register("CAMTBM", async () => {
  const s = needSetup();
  if (!s) return;
  if (!(doc().pmi || []).some(asks)) return log("Modelde tolerans yok. Önce modele toleranslı ölçü verin", "err");
  if (s.ops.length && !window.confirm(`${s.name} içindeki ${s.ops.length} işlem silinip toleranslara göre yeniden oluşturulsun mu? (Ctrl+Z ile geri alınabilir)`)) return;
  try { if (await makePlan(s.id, true)) setState({ dialog: "camtbm" }); } catch (e) { log(`Plan oluşturulamadı: ${why(e)}`, "err"); }
}, { alias: ["TOLERANSLIPLAN", "TBM"] });

export { autoValues, postName, run };
