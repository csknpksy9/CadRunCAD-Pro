// "Kalıp Araçları > Sac Metal": reads the sheet part of the open model, or closed lines picked in the 2D drawing, and opens the
// calculation of its cutting, compound, bending, hemming, curling or drawing die with it. The die itself is made like the projects (commandsProj.js) from
// diemodel.js, diecompmodel.js, diebendmodel.js, diehemmodel.js, diecurlmodel.js, diedrawmodel.js, dieprogmodel.js, diepullmodel.js and diepullboxmodel.js.
import axios from "axios";
import { register } from "./engine";
import { getState, log } from "./store";
import { API } from "./io";
import { boxOfPts, inside, loopsOf, points, sheetOf } from "./dieshape";
import { isCurl, isHem, waysOf } from "./diebend";
import { listOf, openCalc } from "./commandsMach";
import { pick } from "./commandsSketch";
import { madeOf } from "./machproj";
import { material } from "./materials";
import { payload, sketchData } from "./solid";
import { pack } from "./spaces";
import { waysHere } from "./dieprog";

const doc = () => getState().doc, CUT = "diecut", BEND = "diebend", COMP = "diecomp", HEM = "diehem", CURL = "diecurl", DRAW = "diedraw", PROG = "dieprog", PULL = "diepull", BOX = "diebox", MOULD = "mould", WARM = "thermoset", BLOWN = "blow", CAST = "diecast", KOKIL = "gravity", TILT = "tilt", LOW = "lowpress", FORGE = "forge", VACUUM = "thermoform", BAR = "extrusion", DUST = "powder", TRIM = "trim", RIM = "rimcut", FINE = "finecut", HOLED = "pierce", TUBE = "porthole", FORMS = [MOULD, WARM, CAST, KOKIL, TILT, LOW, FORGE, VACUUM, TRIM, HOLED], BENT = [BEND, HEM, CURL, DRAW, PULL, BOX, PROG, ...FORMS, BLOWN, DUST, RIM]; // BENT: dies whose part only a solid can tell
const opened = (kind, id, v, extra) => {
  if ([DRAW, PULL, BOX].includes(kind)) {
    if (v.part.box) { // a square cup has a die of its own
      if (kind === DRAW) return log(`${v.part.name}: kare kap. Bu kalıp yuvarlak kap içindir; flanşlı kare kap için KAREKAPKALIBI komutunu kullanın`, "err");
      if (kind === PULL) id = null;
      openCalc(BOX, id, { v: { ...v, lie: "auto" } });
      return log(`${v.part.name}: kare kap, içi ${v.a}×${v.b}, köşe R${v.rc}, iç derinlik ${v.h}, sac ${v.S} mm, flanş ${v.fa}×${v.fb} okundu`.replace(/(\d)\.(\d)/g, "$1,$2"), "result");
    }
    if (kind === BOX) return log(`${v.part.name}: kap yuvarlak. CEKMELIADIMLIKALIP komutunu kullanın`, "err");
    openCalc(kind, id, { v: kind === DRAW ? { ...v, stage: "1" } : v }); return log(`${v.part.name}: iç çap ${v.d}, iç derinlik ${v.h}, sac ${v.S} mm${v.dfl ? `, flanş çapı ${v.dfl}` : ""} okundu`.replace(/(\d)\.(\d)/g, "$1,$2"), "result");
  }
  if (FORMS.includes(kind)) { const { box: b, side, slides = [], lifts = [] } = v.part, hooks = kind === MOULD && lifts.length; if (kind !== MOULD) { v = { ...v, ...extra }; if (kind !== VACUUM || !["ABS", "PP", "HDPE", "PS", "PC", "PMMA"].includes(v.plastic)) delete v.plastic; } openCalc(kind, id, { v: { ...v, s: 0, n: ![CAST, KOKIL, TILT, LOW, FORGE, VACUUM, TRIM, HOLED].includes(kind) && v.part.gate && slides.length < 2 && !(hooks && lifts.some((c) => c.way < 0)) ? "2" : "1" } }); return log(`${v.part.name}: ${[b[3] - b[0], b[4] - b[1], b[5] - b[2]].map((c) => +c.toFixed(1)).join(" × ")} mm, et ${v.part.s} mm, açılma yönü ${v.part.way.toUpperCase()}${hooks ? `; içe bakan tırnaklar için ${hooks} eğik itici` : side ? `; ${side} yer kalıptan çıkmıyor` : slides.length ? `; yan delikler için ${slides.length} yan maça` : ""}`.replace(/(\d)\.(\d)/g, "$1,$2"), side && !hooks ? "warn" : "result"); }
  if (kind === RIM) { const b = boxOfPts(v.part.outline); openCalc(kind, id, { v: { ...v, w: 0 } }); return log(`${v.part.name}: flanş ${[b[2] - b[0], b[3] - b[1]].map((c) => +c.toFixed(1)).join(" × ")} mm, sac ${v.part.S} mm, derinlik ${+v.part.depth.toFixed(2)} mm okundu`.replace(/(\d)\.(\d)/g, "$1,$2"), "result"); }
  if (kind === BLOWN) { const b = v.part.box; openCalc(kind, id, { v: { ...v, s: 0, dp: 0 } }); return log(`${v.part.name}: ${[b[3] - b[0], b[5] - b[2], b[4]].map((c) => +c.toFixed(1)).join(" × ")} mm, et ${v.part.s} mm, hacim ${Math.round(v.part.hold / 1000)} ml, ağız Ø${v.part.neck}`.replace(/(\d)\.(\d)/g, "$1,$2"), "result"); }
  if (kind === BAR || kind === TUBE) { const hollow = v.part.loops.length > 1; if (hollow !== (kind === TUBE)) { log(hollow ? "Profilin içinde boşluk var; köprülü kalıp açıldı" : "Profilin içinde boşluk yok; düz kalıp açıldı", "warn"); kind = hollow ? TUBE : BAR; id = null; } const b = boxOfPts(points(v.part.loops[0], 6)); openCalc(kind, id, { v }); return log(`${v.part.name}: profil ${[b[2] - b[0], b[3] - b[1]].map((c) => +c.toFixed(1)).join(" × ")} mm${hollow ? `, ${v.part.loops.length - 1} boşluk` : ""} okundu`.replace(/(\d)\.(\d)/g, "$1,$2"), "result"); }
  if (kind === DUST) { const b = boxOfPts(points(v.part.loops[0], 6)), [h2, h1] = v.part.h; openCalc(kind, id, { v }); return log(`${v.part.name}: ${[b[2] - b[0], b[3] - b[1], h1 + h2].map((c) => +c.toFixed(1)).join(" × ")} mm, ${v.part.hub ? `flanş ${+h2.toFixed(2)} mm, göbek ${+h1.toFixed(2)} mm` : "tek basamak"}, ${v.part.loops.length - 1} delik okundu`.replace(/(\d)\.(\d)/g, "$1,$2"), "result"); }
  if (kind === BEND && !v.part.folds?.length) return log(`${v.part.name}: parçada büküm yok, bükme kalıbı yapılamaz. Düz parça için KESMEKALIBI komutunu kullanın`, "err");
  if (kind === COMP && v.part.loops.length < 2) return log(`${v.part.name}: parçada delik yok, kombine kalıp gerekmez. KESMEKALIBI komutunu kullanın`, "err");
  if (kind === HEM && !v.part.folds?.some(isHem)) return log(`${v.part.name}: parçada üst üste katlanan (180°) kenar yok. Kenar, Sac Levha sekmesindeki Kıvırma ile katlanır`, "err");
  if (kind === CURL && !v.part.folds?.some((f, i) => isCurl(v.part, i, v.S))) return log(`${v.part.name}: parçada yuvarlatılmış kenar yok. Kenar, Sac Levha sekmesindeki Kıvırma ile, türü Yuvarlak seçilerek yapılır`, "err");
  if (kind === PROG && !waysHere(v.part, v.S).length) return log(`${v.part.name}: tek 90° büküm ya da karşılıklı iki 90° büküm bulunamadı. ${v.part.folds?.length ? "BUKMEKALIBI" : "KESMEKALIBI"} komutunu kullanın`, "err");
  openCalc(kind, id, { v: [HEM, CURL, PROG].includes(kind) ? { ...v, way: "auto" } : kind === BEND ? { ...v, way: (extra?.one && waysOf(v.part, v.S).find((w) => w.kind === "L")?.id) || "auto" } : { ...v, ...extra } }); log(`${v.part.name}: ${v.part.loops.length - 1} delik${v.part.bends ? `, ${v.part.bends} büküm (açınımı alındı)` : ""}${v.part.stamps ? `, ${v.part.stamps.length} kabartma` : ""} okundu`, "result");
  if (kind !== PROG && (v.part.stamps || v.part.strange)) log("Parçada kabartma var; bu kalıp kabartma yapmaz. Bükümlü parçada BUKMELIADIMLIKALIP onu da basar", "warn");
  return undefined;
};
// What the body is called and made of
const naming = (d, body) => { const name = body && d.mats?.[body.src], m = name && material(d, name); return { name: (d.features.some((f) => f.type === "component") && body?.name) || d.name || "Parça", mat: m?.su > 0 ? { mat: name } : {} }; };
// The sizes of a round or a square cup
export async function readCup(body) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/cup`, { features: payload(d), params: { body: body.id } }), { name, mat } = naming(d, body);
  if (q.box) return { part: { name, cup: true, box: true, holes: q.holes, bores: q.bores }, ...Object.fromEntries(["a", "b", "rc", "h", "S", "r", "rf", "fa", "fb", "frc"].map((k) => [k, q[k]])), ...mat };
  return { part: { name, cup: true, holes: q.holes, bores: q.bores || [] }, d: q.d, h: q.h, S: q.S, r: q.r, dfl: q.dfl, ...(q.dfl ? { rf: q.rf } : {}), ...mat };
}
// What an injection mould needs to know about its part
const BOTTLES = { "PP": "PP", "PE-HD": "HDPE", "PE-LD": "LDPE", "PVC": "PVC", "PC": "PC" };
export async function readBottle(body, dir) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/blowpart`, { features: payload(d), params: { body: body.id, dir } }), plastic = BOTTLES[d.mats?.[body.src]];
  return { part: { ...q, blow: true, name: naming(d, body).name }, ...(plastic ? { plastic } : {}) };
}
const PLASTIC = { "ABS": "ABS", "POM": "POM", "Naylon (PA)": "PA6", PP: "PP", "PE-HD": "HDPE", PS: "PS", PC: "PC", PMMA: "PMMA", PBT: "PBT" };
export async function readPlastic(body, dir, how) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/mouldpart`, { features: payload(d), params: { body: body.id, dir, ...(how ? { [how]: 1 } : {}) } }), plastic = PLASTIC[d.mats?.[body.src]];
  return { part: { ...q, mould: true, name: naming(d, body).name }, ...(plastic ? { plastic } : {}) };
}
// A drawn part with a flat rim, for the die that trims it
export async function readRim(body) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/mouldpart`, { features: payload(d), params: { body: body.id, flange: 1 } }), { name, mat } = naming(d, body);
  return { part: { ...q, rim: true, name }, ...mat };
}
// The section of a bar for its extrusion die
const BARS = { "Alüminyum 7075-T6": "7075" };
export async function readBar(body) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/flat`, { features: payload(d), params: { body: body.id, bar: 1 } }), metal = BARS[d.mats?.[body.src]];
  return { part: { name: naming(d, body).name, bar: true, bends: 0, L: q.L, loops: loopsOf(q.curves) }, ...(metal ? { metal } : {}) };
}
// A part of one level, or a hub on a flange, for its powder die
export async function readPowder(body) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/flat`, { features: payload(d), params: { body: body.id, powder: 1 } }), [outer, ...L] = loopsOf(q.curves), i = q.hub ? L.reduce((m, l, k) => (Math.abs(inside(l).A - q.hub) < Math.abs(inside(L[m]).A - q.hub) ? k : m), 0) : -1;
  return { part: { name: naming(d, body).name, powder: true, bends: 0, loops: [outer, ...L.filter((_, k) => k !== i)], hub: L[i] || null, h: q.h } };
}
// The values that a part of the model brings along
export async function readPart(where, body, k = 0.44) {
  const d = doc(), { data: q } = await axios.post(`${API}/cad/flat`, { features: payload(d), params: { ...where, k, sheet: 1 } }), { name, mat } = naming(d, body);
  return { part: { name, bends: q.bends.filter((b) => !b.cross).length, ...sheetOf(q.curves, q.bends.filter((b) => !b.cross), q.stamps) }, S: +q.t.toFixed(3), ...mat };
}
export function readLines(d, ids) {
  const own = new Set(ids), { curves } = sketchData(d.entities.filter((e) => own.has(e.id)));
  return { part: { name: d.name || "Parça", bends: 0, loops: loopsOf(curves) } };
}
function* read(kind, id, extra, dir) {
  const s = getState();
  if (!BENT.includes(kind) && s.mode === "2d" && s.selection.length) { try { return opened(kind, id, readLines(s.doc, s.selection), extra); } catch (e) { return log(e.message, "err"); } }
  const B = s.bodies.filter((b) => b.solid);
  if (!B.length) { openCalc(kind, id, extra && !extra.one && { v: extra }); return log(`Açık çizimde katı parça yok; örnek parçayla açıldı. Kendi parçanız için parçayı açıp komutu yeniden verin${!BENT.includes(kind) ? " ya da 2B çizimde kapalı çizgileri seçin" : ""}`, "warn"); }
  let body = B.find((b) => b.id === s.selectedBody) || (B.length === 1 && B[0]), where = body && { body: body.id };
  if (!body) {
    const q = yield* pick(kind === RIM ? "Flanşı kesilecek parçanın bir yüzünü seçin" : [DRAW, PULL, BOX, BLOWN].includes(kind) ? "Kalıbı yapılacak kabın bir yüzünü seçin" : [CAST, KOKIL, TILT, LOW].includes(kind) ? "Kalıbı yapılacak döküm parçanın bir yüzünü seçin" : [FORGE, TRIM, HOLED].includes(kind) ? "Kalıbı yapılacak dövme parçanın bir yüzünü seçin" : kind === DUST ? "Kalıbı yapılacak toz metal parçanın bir yüzünü seçin" : kind === BAR || kind === TUBE ? "Kalıbı yapılacak profilin bir yüzünü seçin" : FORMS.includes(kind) ? "Kalıbı yapılacak plastik parçanın bir yüzünü seçin" : "Kalıbı yapılacak sac parçanın geniş düz yüzünü seçin", ["face"]);
    if (!q) return undefined;
    where = { face: q.ref }; body = B.find((b) => b.id === q.body) || B.find((b) => b.faces.some((f) => f.f === q.ref.f));
  }
  (FORMS.includes(kind) ? readPlastic(body, dir, { [MOULD]: "cross", [FORGE]: "forge", [TRIM]: "forge", [HOLED]: "forge", [VACUUM]: "form" }[kind]) : kind === BLOWN ? readBottle(body, dir) : kind === RIM ? readRim(body) : [DRAW, PULL, BOX].includes(kind) ? readCup(body) : kind === BAR || kind === TUBE ? readBar(body) : kind === DUST ? readPowder(body) : readPart(where, body)).then((v) => opened(kind, id, v, extra)).catch((e) => log(`Parça okunamadı: ${e.response?.data?.detail || e.message}`, "err"));
  return undefined;
}
const start = (kind, extra) => function* () {
  const own = listOf().filter((e) => e.kind === kind && madeOf(pack(doc()), e)).at(-1);
  if (own) return openCalc(kind, own.id); // the drawing holds a die already
  return yield* read(kind, null, extra);
};
register("DIECUT", start(CUT), { alias: ["KESMEKALIBI", "SACKALIBI"] });
register("DIESIDE", start(CUT, { stopby: "side" }), { alias: ["YANCAKILIKALIP"] });
register("DIEFINE", start(FINE), { alias: ["HASSASKESMEKALIBI"] });
register("DIEBEND", start(BEND), { alias: ["BUKMEKALIBI"] });
register("DIECOMP", start(COMP), { alias: ["KOMBINEKALIP"] });
register("DIEBENDL", start(BEND, { one: true }), { alias: ["LBUKMEKALIBI"] });
register("DIEHEM", start(HEM), { alias: ["KIVIRMAKALIBI"] });
register("DIECURL", start(CURL), { alias: ["YUVARLAMAKALIBI"] });
register("DIEDRAW", start(DRAW), { alias: ["CEKMEKALIBI"] });
register("DIERIM", start(RIM), { alias: ["FLANSKESMEKALIBI"] });
register("DIEPROG", start(PROG), { alias: ["BUKMELIADIMLIKALIP"] });
register("DIEPULL", start(PULL), { alias: ["CEKMELIADIMLIKALIP"] });
register("DIEBOX", start(BOX), { alias: ["KAREKAPKALIBI"] });
register("MOULD", start(MOULD), { alias: ["ENJEKSIYONKALIBI", "PLASTIKKALIBI"] });
register("MOULDPRESS", start(WARM, { process: "press" }), { alias: ["SIKISTIRMAKALIBI"] });
register("MOULDTRANSFER", start(WARM, { process: "transfer" }), { alias: ["TRANSFERKALIBI"] });
register("MOULDBLOW", start(BLOWN), { alias: ["SISIRMEKALIBI"] });
register("DIECAST", start(CAST), { alias: ["BASINCLIDOKUMKALIBI", "METALENJEKSIYONKALIBI"] });
register("DIECASTHOT", start(CAST, { metal: "ZP5" }), { alias: ["SICAKKAMARAKALIBI", "ZAMAKKALIBI"] });
register("DIEFORGE", start(FORGE), { alias: ["DOVMEKALIBI"] });
register("DIEFORGEOPEN", () => openCalc(FORGE, listOf().filter((e) => e.kind === FORGE).at(-1)?.id), { alias: ["DOVMEKALIBIHESABI"] });
const after = (kind) => function* () { // the forging die that leaves flash and web knows the part and them already
  const f = !listOf().some((e) => e.kind === kind) && listOf().filter((e) => e.kind === FORGE && e.v.part && (kind === TRIM || e.v.part.under)).at(-1);
  if (!f) return yield* start(kind)();
  const { part, metal, tf, wf } = f.v;
  openCalc(kind, null, { v: { part, metal, tf, ...(kind === TRIM ? { wf } : {}) } });
  return log(`${part.name}: parça ve çapak değerleri bu dosyadaki dövme kalıbından alındı`, "result");
};
register("DIETRIM", after(TRIM), { alias: ["CAPAKKALIBI", "CAPAKKESMEKALIBI"] });
register("DIEPIERCE", after(HOLED), { alias: ["ZARDELMEKALIBI"] });
register("DIEPIERCEOPEN", () => openCalc(HOLED, listOf().filter((e) => e.kind === HOLED).at(-1)?.id), { alias: ["ZARDELMEKALIBIHESABI"] });
register("DIETRIMOPEN", () => openCalc(TRIM, listOf().filter((e) => e.kind === TRIM).at(-1)?.id), { alias: ["CAPAKKALIBIHESABI"] });
let into = null;
export const readInto = (kind, id, dir) => { into = [kind, id || null, dir]; }; // dir: the opening direction of a mould, when it is chosen by hand
register("DIEREAD", function* () { const [kind, id, dir] = into || [CUT, null]; into = null; yield* read(kind, id, null, dir); }, { alias: ["KALIPPARCASI"] });
const values = (kind) => () => openCalc(kind, listOf().filter((e) => e.kind === kind).at(-1)?.id);
register("DIEOPEN", values(CUT), { alias: ["KESMEKALIBIHESABI"] });
register("DIEFINEOPEN", values(FINE), { alias: ["HASSASKESMEKALIBIHESABI"] });
register("DIECOMPOPEN", values(COMP), { alias: ["KOMBINEKALIPHESABI"] });
register("DIEHEMOPEN", values(HEM), { alias: ["KIVIRMAKALIBIHESABI"] });
register("DIECURLOPEN", values(CURL), { alias: ["YUVARLAMAKALIBIHESABI"] });
register("DIERIMOPEN", values(RIM), { alias: ["FLANSKESMEKALIBIHESABI"] });
register("DIEDRAWOPEN", values(DRAW), { alias: ["CEKMEKALIBIHESABI"] });
register("DIEPROGOPEN", values(PROG), { alias: ["BUKMELIADIMLIKALIPHESABI"] });
register("DIEPULLOPEN", values(PULL), { alias: ["CEKMELIADIMLIKALIPHESABI"] });
register("DIEBOXOPEN", values(BOX), { alias: ["KAREKAPKALIBIHESABI"] });
register("MOULDOPEN", values(MOULD), { alias: ["ENJEKSIYONKALIBIHESABI"] });
register("MOULDPRESSOPEN", values(WARM), { alias: ["SIKISTIRMAKALIBIHESABI", "TRANSFERKALIBIHESABI"] });
register("MOULDBLOWOPEN", values(BLOWN), { alias: ["SISIRMEKALIBIHESABI"] });
register("MOULDVACUUM", start(VACUUM), { alias: ["VAKUMKALIBI", "TERMOFORMKALIBI"] });
register("MOULDVACUUMOPEN", values(VACUUM), { alias: ["VAKUMKALIBIHESABI"] });
register("DIELOWPRESSURE", start(LOW), { alias: ["ALCAKBASINCKALIBI", "ALCAKBASINCLIDOKUMKALIBI"] });
register("DIELOWPRESSUREOPEN", values(LOW), { alias: ["ALCAKBASINCKALIBIHESABI"] });
register("DIETILT", start(TILT), { alias: ["DEVIRMELIKALIP", "DEVIRMELIDOKUMKALIBI"] });
register("DIETILTOPEN", values(TILT), { alias: ["DEVIRMELIKALIPHESABI"] });
register("DIEGRAVITY", start(KOKIL), { alias: ["KOKILKALIBI", "KOKILDOKUMKALIBI"] });
register("DIEGRAVITYOPEN", values(KOKIL), { alias: ["KOKILKALIBIHESABI"] });
register("DIECASTOPEN", values(CAST), { alias: ["BASINCLIDOKUMKALIBIHESABI"] });
register("DIEEXTRUDE", start(BAR), { alias: ["EKSTRUZYONKALIBI", "PROFILKALIBI"] });
register("DIEPORTHOLE", start(TUBE), { alias: ["KOPRULUKALIP", "BORUKALIBI"] });
register("DIEPORTHOLEOPEN", values(TUBE), { alias: ["KOPRULUKALIPHESABI"] });
register("DIEEXTRUDEOPEN", values(BAR), { alias: ["EKSTRUZYONKALIBIHESABI"] });
register("DIEPOWDER", start(DUST), { alias: ["TOZKALIBI", "TOZMETALKALIBI"] });
register("DIEPOWDEROPEN", values(DUST), { alias: ["TOZKALIBIHESABI"] });
register("DIEBENDOPEN", values(BEND), { alias: ["BUKMEKALIBIHESABI"] });
