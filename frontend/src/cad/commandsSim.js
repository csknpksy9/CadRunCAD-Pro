// Studies of the model: making them, running them on the server, showing what comes back. Also the tools that get a model ready for it.
import axios from "axios";
import { register } from "./engine";
import { commit, getState, log, runtime, setState } from "./store";
import { fmt, uid } from "./geom";
import { addFeature } from "./commands3d";
import { freeName, number, pick } from "./commandsSketch";
import { API, download } from "./io";
import { fromFrame, payload } from "./solid";
import { modelName, outOfSpace } from "./spaces";
import { FIXES, LOADS, bodiesIn, canEnter, heldBy, freshStudy, itemName, patchItem, patchStudy, sameStamp, stampOf, studiesOf, toSolver } from "./studies";
import { fieldsOf, firstFrame, follows, frameName, read, show, shown, valuesOfField } from "./results";
import { reportHtml } from "./simreport";

const doc = () => getState().doc;
const sim = () => getState().sim;
const setSim = (p) => setState((s) => ({ sim: { ...s.sim, ...(typeof p === "function" ? p(s.sim) : p) } }));
const setView = (p) => setSim((s) => (s.view ? { view: { ...s.view, ...p } } : {}));

// The study that is worked on: the chosen one of what is open now, or its last one
export function activeStudy(s = getState()) { const L = studiesOf(s.doc); return L.find((q) => q.id === s.sim.active) || L[L.length - 1] || null; }
export const resultOf = (s, id) => s.sim.results[id] || null;
export const isStale = (s, study, key = study?.id) => { const r = study && s.sim.results[key]; return !!r && !sameStamp(r.stamp, stampOf(s.doc, study)); };

// A look at the mesh is kept beside the solved result, not in its place
export const meshOf = (id) => `${id}:mesh`;
const ribbonSim = () => setState((s) => ({ mode: "3d", ribbon: s.ribbon === "hazirlik" ? "hazirlik" : "sim" }));
export function addStudy(type, name) {
  const s = freshStudy(doc(), type, uid("sim"), name);
  commit((d) => ({ ...outOfSpace(d), studies: [...(d.studies || []), s] }));
  setSim({ active: s.id, item: null, view: null });
  ribbonSim();
  log(`${s.name} analizi açıldı. ${{ modal: "Malzeme ve mesnet verip", drop: "Malzeme ile düşme yüksekliğini verip" }[type] || "Malzeme, mesnet ve yük verip"} ÇÖZ düğmesine basın`, "result");
  return s;
}
export function dropStudy(id) {
  stopRun(id);
  commit((d) => ({ ...d, studies: d.studies.filter((s) => s.id !== id) }));
  setSim((s) => { const { [id]: gone, [meshOf(id)]: too, ...results } = s.results; return { results, active: null, item: null, view: s.view?.study === id ? null : s.view }; });
}
register("SIMNEW", () => setState({ dialog: "study", mode: "3d" }), { alias: ["ANALIZ", "YENIANALIZ", "STUDY"] });
register("SIMCOPY", () => {
  const s = activeStudy();
  if (!s) return log("Kopyalanacak analiz yok", "warn");
  const n = { ...s, id: uid("sim"), name: freshStudy(doc(), s.type, "", s.name).name };
  commit((d) => ({ ...d, studies: [...d.studies, n] }));
  setSim({ active: n.id, item: null, view: null });
  return log(`${n.name} açıldı`, "result");
}, { alias: ["ANALIZKOPYA"], mode: "3d" });
register("SIMMATERIAL", () => setState({ dialog: "materials" }), { alias: ["MALZEME", "MATERIAL"] });

// ---------- supports and loads ----------
function studyFor(kind, thermal) {
  const s = activeStudy();
  const fits = (q) => thermal === undefined || (thermal ? q.type === "thermal" : heldBy(q.type));
  if (s && fits(s)) return s;
  if (s) {
    const L = studiesOf(doc()).filter(fits), last = L[L.length - 1];
    if (last) { setSim({ active: last.id, view: null }); log(`${last.name} analizine geçildi`); return last; }
  }
  return addStudy(thermal ? "thermal" : "static");
}
function addItem(s, list, kind, label, params) {
  const now = doc().studies.find((q) => q.id === s.id), it = { id: uid("si"), name: itemName(now, list, label), ...(kind ? { kind } : {}), ...params };
  commit((d) => patchStudy(d, s.id, (q) => ({ ...q, [list]: [...q[list], it] })));
  setSim({ active: s.id, item: { list, id: it.id }, view: null });
  setState({ pick3d: [], selectedFeature: null, selectedBody: null });
  ribbonSim();
  log(`${it.name} eklendi`, "result");
}
export const setItem = (s, list, id, p) => commit((d) => patchItem(d, s.id, list, id, p));
export function dropItem(s, list, id) { commit((d) => patchStudy(d, s.id, (q) => ({ ...q, [list]: q[list].filter((x) => x.id !== id) }))); setSim({ item: null }); }

const AXES = ["X", "Y", "Z"].flatMap((a) => [{ key: a, label: `${a} yönü` }, { key: `-${a}`, label: `Ters ${a}` }]);
// A direction: typed as an axis, or picked in the model → { dir, flip }
function* direction(msg, extra = []) {
  const q = yield* pick(msg, ["axis"], { fresh: true, options: [...extra, ...AXES] });
  if (!q) return null;
  if (typeof q !== "string") return { dir: q.ref, flip: 0 };
  return /^-?[XYZ]$/.test(q) ? { dir: { axis: q.slice(-1) }, flip: q[0] === "-" ? 1 : 0 } : q;
}
const refsOf = (L) => L.map((q) => q.ref);
const faces = function* (label, accept = ["face"], what = "yüzleri") {
  const L = yield* pick(`${label}: ${what} seçin, sonra Enter`, accept, { multi: true });
  return L ? refsOf(L) : null;
};
const hasBody = () => { const s = activeStudy(); return getState().bodies.some((b) => canEnter(s, b)); };
const BOTH = ["face", "edge"], WHERE = "yüzleri veya kenarları";
const add = (list, kind, alias, ask) => {
  const D = (list === "fixtures" ? FIXES : LOADS)[kind];
  register(D.cmd, function* () {
    if (!hasBody()) return log("Önce katı bir model oluşturun veya açın", "err");
    const p = yield* ask(D);
    if (p) addItem(studyFor(kind, list === "fixtures" ? false : !!D.heat), list, kind, D.label, p);
  }, { alias, mode: "3d" });
};
const simple = (accept, what) => function* (D) { const refs = yield* faces(D.label, accept, what); return refs && { refs }; };
// Faces and one number
const valued = (accept, what) => function* (D) {
  const refs = yield* faces(D.label, accept, what);
  if (!refs) return null;
  const out = { refs };
  for (const d of D.params) if (d.t === "num") { const v = yield* number(d.l, d.d); if (v == null) return null; out[d.k] = v; }
  return out;
};
add("fixtures", "fixed", ["ANKASTRE"], simple(BOTH, WHERE));
add("fixtures", "slider", ["KIZAK"], simple());
add("fixtures", "hinge", ["MENTESE"], simple(["face"], "silindirik yüzleri"));
add("fixtures", "disp", ["VERILENYER"], function* (D) {
  const refs = yield* faces(D.label, BOTH, WHERE), out = { refs };
  if (!refs) return null;
  for (const k of ["x", "y", "z"]) { const r = yield { kind: "text", msg: `${k.toUpperCase()} yönünde yer değiştirme, mm (boş: serbest)` }; if (r.type === "cancel") return null; const t = (r.s || "").trim().replace(",", "."); if (t && Number.isFinite(+t)) out[k] = +t; }
  return out;
});
add("fixtures", "spring", ["YAYLIMESNET"], valued());
add("loads", "force", ["KUVVET"], function* (D) {
  const refs = yield* faces(D.label, BOTH, WHERE);
  if (!refs) return null;
  const v = yield* number("Toplam kuvvet (N)", 1000);
  if (v == null) return null;
  const line = refs.some((r) => r.e), d = yield* direction(line ? "Kuvvetin yönü" : "Kuvvetin yönü <Yüze dik>", line ? [] : [{ key: "D", label: "Yüze dik" }]);
  if (!d || d === "D") return line ? { refs, v, how: "dir", dir: { axis: "Z" }, flip: 1 } : { refs, v, how: "normal" };
  return { refs, v, how: "dir", ...d };
});
add("loads", "pressure", ["BASINC"], valued());
add("loads", "torque", ["TORK"], function* (D) {
  const refs = yield* faces(D.label);
  if (!refs) return null;
  const v = yield* number("Tork (N·mm)", 10000);
  if (v == null) return null;
  const round = getState().bodies.some((b) => b.faces?.some((f) => refs.some((r) => r.f === f.f) && (f.t === "cylinder" || f.t === "cone"))), d = round ? null : yield* direction("Torkun ekseni");
  return { refs, v, flip: d?.flip || 0, ...(d ? { axis: d.dir } : {}) };
});
add("loads", "remote", ["UZAKYUK"], function* (D) {
  const refs = yield* faces(D.label);
  if (!refs) return null;
  const three = function* (msg) { const r = yield { kind: "text", msg: `${msg} <0,0,0>` }; const v = (r.s || "").split(/[,; ]+/).filter(Boolean).map(Number); return r.type === "cancel" ? null : [0, 1, 2].map((i) => v[i] || 0); };
  const p = yield* three("Yükün uygulandığı nokta x,y,z (mm)"), f = p && (yield* three("Kuvvet Fx,Fy,Fz (N)")), m = f && (yield* three("Moment Mx,My,Mz (N·mm)"));
  return m && { refs, ...Object.fromEntries(["x", "y", "z"].flatMap((k, i) => [[`p${k}`, p[i]], [`f${k}`, f[i]], [`m${k}`, m[i]]])) };
});
add("loads", "bearing", ["YATAKYUKU"], function* (D) {
  const refs = yield* faces(D.label, ["face"], "silindirik yüzleri"), v = refs && (yield* number("Toplam kuvvet (N)", 1000)), d = v != null && (yield* direction("Kuvvetin yönü"));
  return d && { refs, v, ...d };
});
add("loads", "gravity", ["YERCEKIMI"], function* () { const d = yield* direction("Yer çekiminin yönü <Ters Z>"); return { v: 9.81, ...(d || { dir: { axis: "Z" }, flip: 1 }) }; });
add("loads", "spin", ["MERKEZKAC"], function* () { const d = yield* direction("Dönme ekseni"), v = d && (yield* number("Devir (dev/dk)", 1000)); return v && { axis: d.dir, v }; });
add("loads", "temp", ["SICAKLIKYUKU"], function* () { const v = yield* number("Parçaların sıcaklığı (°C)", 80); return v == null ? null : { v }; });
add("loads", "mass", ["DAGITILMISKUTLE"], valued());
add("loads", "tfix", ["SICAKLIK"], valued());
add("loads", "conv", ["TASINIM"], valued());
add("loads", "glow", ["ISINIM"], valued());
add("loads", "flux", ["ISIAKISI"], valued());
add("loads", "power", ["ISIGUCU"], function* (D) {
  const L = yield* pick("Isı gücü: yüzleri seçip Enter", ["face"], { multi: true, options: [{ key: "H", label: "Bütün hacim" }] });
  if (!L) return null;
  const v = yield* number(D.params[1].l, 10);
  return v == null ? null : { refs: L === "H" ? [] : refsOf(L), v };
});
register("SIMCONTACT", function* () {
  const refs = yield* faces("Temas", ["face"], "birbirine değen yüzleri");
  if (!refs) return;
  const r = yield { kind: "text", msg: "Bu yüzler nasıl davransın? [Yapışık/Temas/Serbest] <Temas>" };
  if (r.type === "cancel") return;
  const k = (r.s || "").trim().toLowerCase()[0], kind = k === "y" ? "bonded" : k === "s" ? "free" : "contact", s = studyFor(), mu = kind === "contact" && s.type === "static" ? yield* number("Sürtünme katsayısı (0: sürtünmesiz)", 0) : 0;
  if (mu == null) return;
  addItem(s, "pairs", kind, "Temas", { refs, ...(mu > 0 ? { mu } : {}) });
}, { alias: ["TEMAS"], mode: "3d" });
register("SIMREFINE", function* () {
  const refs = yield* faces("Yerel ağ", BOTH, WHERE), h = refs && (yield* number("Buradaki eleman boyu (mm)", 2));
  if (!(h > 0)) return;
  const s = studyFor();
  commit((d) => patchStudy(d, s.id, (q) => ({ ...q, mesh: { ...q.mesh, refine: [...(q.mesh.refine || []), { id: uid("r"), refs, size: h }] } })));
  ribbonSim(); setState({ pick3d: [] });
  log(`${refs.length} yerde eleman boyu ${fmt(h, 3)} mm`, "result");
}, { alias: ["YERELAG"], mode: "3d" });

// Faces, edges or a direction of an item picked again
register("SIMREPICK", function* () {
  const { pickFor } = sim(), s = activeStudy();
  if (!pickFor || !s) return;
  const { list, id, def } = pickFor, it = list === "refine" ? s.mesh.refine.find((q) => q.id === id) : s[list].find((q) => q.id === id);
  if (!it) return;
  const many = def.t === "refs", L = yield* pick(`${it.name || "Yerel ağ"}: ${def.l.toLowerCase()} seçin${many ? ", sonra Enter" : ""}`, many ? def.acc : ["axis"], { fresh: true, multi: many, ...(many ? { start: (it.refs || []).map((ref) => ({ ref })) } : {}) });
  setSim({ pickFor: null });
  if (!L) return;
  if (list === "refine") commit((d) => patchStudy(d, s.id, (q) => ({ ...q, mesh: { ...q.mesh, refine: q.mesh.refine.map((r) => (r.id === id ? { ...r, refs: refsOf(L) } : r)) } })));
  else setItem(s, list, id, { [def.k]: many ? refsOf(L) : L.ref });
  setState({ pick3d: [] });
}, {});

// ---------- running ----------
const live = new Map(); // study → id of its job on the server
const pause = (ms) => new Promise((r) => { setTimeout(r, ms); });
const reason = (e) => (typeof e.response?.data?.detail === "string" ? e.response.data.detail : e.message);
export function stopRun(id) { const j = live.get(id); if (j) axios.delete(`${API}/cae/job/${j}`).catch(() => {}); live.delete(id); setSim((s) => { const { [id]: gone, ...jobs } = s.jobs; return { jobs }; }); }
export async function runStudy(id, only) {
  const s = doc().studies.find((q) => q.id === id), q = toSolver(outOfSpace(doc()), getState().bodies, s, only);
  if (q.error) { log(q.error, "err"); setSim((x) => ({ failed: { ...x.failed, [id]: q.error } })); return null; }
  if (live.has(id)) stopRun(id);
  const stamp = stampOf(doc(), s), put = (p) => setSim((x) => ({ jobs: { ...x.jobs, [id]: { ...x.jobs[id], ...p } } }));
  setSim((x) => ({ active: id, view: null, failed: { ...x.failed, [id]: null } }));
  put({ part: 0, text: "Gönderiliyor", t0: Date.now() });
  let job = null;
  try {
    job = (await axios.post(`${API}/cae/run`, { features: payload(doc()), study: q.study })).data.job;
    live.set(id, job);
    for (let wait = 250; ; wait = Math.min(1000, wait * 1.3)) {
      await pause(wait);
      if (live.get(id) !== job) return null;
      const { data } = await axios.get(`${API}/cae/job/${job}`);
      if (live.get(id) !== job) return null;
      if (data.state === "done") {
        const r = read(data.result), key = only === "mesh" ? meshOf(id) : id, kept = Object.entries(sim().results).filter(([k]) => k !== key).slice(-5);
        live.delete(id);
        setSim((x) => { const { [id]: gone, ...jobs } = x.jobs; return { jobs, results: { ...Object.fromEntries(kept), [key]: { r, stamp, job } } }; });
        openResult(key);
        tell(s, r);
        return r;
      }
      if (data.state === "failed") throw new Error(data.text);
      if (data.state === "stopped") { stopRun(id); return null; }
      put({ part: data.part, text: data.text });
    }
  } catch (e) {
    if (job && live.get(id) !== job) return null;
    stopRun(id);
    const t = reason(e);
    setSim((x) => ({ failed: { ...x.failed, [id]: t } }));
    log(`${s.name}: ${t}`, "err");
    return null;
  }
}
function tell(s, r) {
  const q = r.summary, L = [`${s.name}: ${q.elements.toLocaleString("tr")} eleman, ${show(r.seconds, 3)} s`];
  if (q.vm != null) L.push(`en yüksek gerilme ${show(q.vm)} MPa`, `yer değiştirme ${show(q.disp)} mm`);
  if (q.peeq > 0) L.push(`kalıcı uzama %${show(q.peeq * 100, 3)}`);
  if (q.force != null) L.push(`en büyük çarpma kuvveti ${show(q.force)} N`);
  if (q.fos != null) L.push(`en düşük emniyet ${shown("fos", q.fos)}`);
  if (q.life != null) L.push(`ömür ${shown("life", q.life)}${q.life < 1e12 ? " çevrim" : ""}`);
  if (r.type === "modal") L.push(`frekanslar ${q.hz.map((v) => show(v)).join("; ")} Hz`);
  if (q.factors) L.push(`burkulma katsayısı ${show(q.factors[0])}`);
  if (r.type === "thermal") L.push(`sıcaklık ${show(q.tmin)} ile ${show(q.tmax)} °C arası`);
  log(L.join(", "), "result");
  (r.notes || []).forEach((n) => log(n, "warn"));
}
export function openResult(id, more = {}) {
  const got = sim().results[id];
  if (!got) return;
  const have = fieldsOf(got.r), key = { modal: "disp", buckling: "disp", thermal: "temp", fatigue: "life", drop: "vmax" }[got.r.type] || "vm";
  setSim({ view: { id, study: id.split(":")[0], key: have.includes(key) ? key : have[0] || null, frame: firstFrame(got.r), scale: null, mesh: got.r.type === "mesh", bands: 12, ramp: "classic", ends: true, anim: false, ...more }, probes: [] });
  setState({ mode: "3d", pick3d: [], hover3d: null, selectedFeature: null });
}
export const closeResult = () => setSim({ view: null, probes: [] });
const needStudy = (f) => () => { const s = activeStudy(); return s ? f(s) : log("Önce SIMNEW (ANALIZ) ile bir analiz açın", "warn"); };
register("SIMRUN", needStudy((s) => { ribbonSim(); runStudy(s.id); }), { alias: ["COZ", "SOLVE"], mode: "3d" });
register("SIMSTOP", needStudy((s) => { if (live.has(s.id)) { stopRun(s.id); log(`${s.name} durduruldu`, "warn"); } else log("Çalışan analiz yok"); }), { alias: ["ANALIZDURDUR"] });
register("SIMMESH", function* () {
  if (!hasBody()) return log("Önce katı bir model oluşturun veya açın", "err");
  runStudy((activeStudy() || addStudy("static")).id, "mesh");
}, { alias: ["AGOR", "MESH"], mode: "3d" });
register("SIMSHOW", needStudy((s) => { if (sim().view) return closeResult(); return sim().results[s.id] ? openResult(s.id) : log("Bu analizin sonucu yok; önce ÇÖZ", "warn"); }), { alias: ["SONUC"], mode: "3d" });
register("SIMANIM", () => { const v = sim().view; if (!v) return log("Önce bir sonuç açın", "warn"); return setView({ anim: !v.anim }); }, { alias: ["CANLANDIR"], mode: "3d" });
register("SIMPROBE", function* () {
  if (!sim().view?.key) return log("Önce bir sonuç açın", "warn");
  for (;;) {
    const r = yield { kind: "probe", msg: "Değeri okunacak noktalara tıklayın (Enter: bitir)", options: [{ key: "T", label: "Etiketleri temizle" }] };
    if (r.type === "keyword") { setSim({ probes: [] }); continue; }
    if (r.type !== "probe") return;
    const { r: res } = sim().results[sim().view.id], { key, frame } = sim().view, p = [0, 1, 2].map((i) => res.pos[3 * r.node + i]);
    setSim((s) => ({ probes: [...s.probes, r.node] }));
    log(`${p.map((v) => fmt(v, 3)).join(", ")}: ${shown(key, valuesOfField(res, key, frame)[r.node])}`, "result");
  }
}, { alias: ["DEGEROKU"], mode: "3d" });

// ---------- a cut through the results ----------
let cutTimer = null, cutFor = "";
export function followCut(s = getState()) {
  const v = s.sim.view, q = s.section, got = v && s.sim.results[v.id];
  if (!q || !got || !v.key && got.r.type !== "mesh") { if (s.sim.cut) setSim({ cut: null }); cutFor = ""; return; }
  const want = JSON.stringify([v.id, got.job, v.key, v.frame, q.F, q.d]);
  if (want === cutFor) return;
  cutFor = want;
  clearTimeout(cutTimer);
  cutTimer = setTimeout(async () => {
    const plain = ["disp", "ux", "uy", "uz"].includes(v.key) || !v.key;
    try {
      const { data } = await axios.post(`${API}/cae/job/${got.job}/cut`, { o: fromFrame(q.F, 0, 0, q.d), n: q.F.n, field: plain ? null : v.key, frame: got.r.frames.length ? v.frame : null });
      if (want === cutFor) setSim({ cut: data.nodes ? { raw: data, key: v.key } : null });
    } catch (e) { if (want === cutFor) { setSim({ cut: null }); log(`Kesit boyanamadı: ${reason(e)}`, "warn"); } }
  }, 120);
}

// ---------- report ----------
export async function makeReport(id) {
  const s = doc().studies.find((q) => q.id === id), got = sim().results[id];
  if (!got) return log("Rapor için önce analizi çözün", "warn");
  const before = sim().view, shots = [], want = { static: ["vm", "disp", "fos", "peeq"], drop: ["vmax", "disp", "fos", "peeq"], fatigue: ["vm", "life", "fsafe"], harmonic: ["disp", "vm"], thermal: ["temp", "flux"] }[got.r.type];
  const views = want ? want.filter((k) => fieldsOf(got.r).includes(k)).map((key) => ({ key, frame: firstFrame(got.r) })) : got.r.frames.slice(0, 6).map((_, frame) => ({ key: "disp", frame }));
  for (const v of views) {
    openResult(id, { ...(before?.id === id ? { bands: before.bands, ramp: before.ramp } : {}), ...v });
    const src = runtime.view3d?.shot?.();
    if (src) shots.push({ src, key: v.key, frame: got.r.frames.length && got.r.type !== "thermal" ? frameName(got.r.type, got.r.frames[v.frame], v.frame) : null, view: sim().view });
  }
  setSim({ view: before });
  const html = reportHtml({ doc: outOfSpace(doc()), bodies: bodiesIn(doc(), getState().bodies, s), study: s, r: got.r, shots, stale: isStale(getState(), s) });
  if (await download(html, `${modelName(doc())} - ${s.name}.html`, "text/html")) log("Rapor kaydedildi. Tarayıcıda açıp PDF olarak yazdırabilirsiniz", "result");
  return html;
}
register("SIMREPORT", needStudy((s) => { makeReport(s.id); }), { alias: ["ANALIZRAPORU"], mode: "3d" });

// ---------- getting a model ready ----------
register("CAECHECK", async () => {
  if (!doc().features.length) return log("Model boş", "warn");
  setState({ building: true });
  try {
    const { data } = await axios.post(`${API}/cae/check`, { features: payload(doc()) });
    setState({ checked: { list: data, of: doc().features }, dialog: null });
    if (!data.length) return log("Geometri denetimi: sorun bulunmadı, model analize hazır", "result");
    data.forEach((q) => log(`${getState().bodies.find((b) => b.id === q.body)?.name || q.body}: ${q.text}`, q.bad ? "err" : "warn"));
    return setState({ pick3d: data.flatMap((q) => q.refs).slice(0, 60).map((ref) => ({ ref })), selectedFeature: null });
  } catch (e) { return log(`Denetlenemedi: ${reason(e)}`, "err"); } finally { setState({ building: false }); }
}, { alias: ["GEOMETRIDENETLE"], mode: "3d" });
register("CAESMALL", function* () {
  const h = yield* number("Bu çapa kadar olan delikler kalksın (0: hiçbiri)", 6);
  if (h == null) return;
  const r = yield* number("Bu yarıçapa kadar olan kavisler kalksın (0: hiçbiri)", 3);
  if (r == null || !(h > 0 || r > 0)) return;
  setState({ building: true });
  const at = doc();
  axios.post(`${API}/cae/small`, { features: payload(doc()), hole: Math.max(0, h), fillet: Math.max(0, r) }).then(({ data }) => {
    if (doc() !== at) return log("Model bu arada değişti; komutu yeniden verin", "warn");
    if (!data.length) return log("Kaldırılabilecek küçük delik veya kavis bulunmadı", "result");
    const holes = data.filter((q) => q.kind === "hole").length;
    addFeature("delface", { refs: data.flatMap((q) => q.refs) }, freeName("Sadeleştirme"));
    setState((s) => ({ ribbon: s.ribbon === "3b" ? "hazirlik" : s.ribbon }));
    return log(`${holes} delik ve ${data.length - holes} kavis grubu kaldırıldı. Ağaçtaki Sadeleştirme satırını gözle bastırınca geri gelir`, "result");
  }).catch((e) => log(`Sadeleştirilemedi: ${reason(e)}`, "err")).finally(() => setState({ building: false }));
}, { alias: ["SADELESTIR", "DEFEATURE"], mode: "3d" });
register("SPLITFACE", function* () {
  const L = yield* pick("Bölünecek yüzleri seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  const q = yield* pick("Bölen taslağı veya düzlemi seçin", ["sketch", "plane"], { fresh: true });
  if (q) addFeature("splitface", { refs: refsOf(L), ...(q.ref.sketch ? { sketch: q.ref.sketch } : { about: q.ref }) });
}, { alias: ["YUZBOL", "SPLITLINE"], mode: "3d" });

export { setSim, setView };
