// Application-level commands (file, view, settings) and the background 3D rebuild loop.
import axios from "axios";
import { register, run } from "./engine";
import { runtime, getState, setState, subscribe, log, selectable, layerOf } from "./store";
import { API, exportSolid, exportDXF, exportDWG, openFiles, pickFiles, pickOpen, saveDrawing, savePLT, savePart, saveProject } from "./io";
import { IMPORT_ACCEPT } from "./formats";
import { closeDoc, save, startNew } from "./session";
import { flipArrows, flipGrid } from "./theme";
import { build } from "./link";
import { hooks, step } from "./journal";
import { followModel, linked as follows, payload } from "./solid";
import { modelEnts } from "./spaces";
import "./commands2d";
import "./commands3d";
import "./commandsSketch";
import { seated } from "./commandsAsm";
import "./commandsSurf";
import "./commandsSheet";
import "./commandsProf";
import "./commandsMach";
import "./commandsProj";
import "./commandsParts";
import "./commandsDie";
import "./commandsEval";
import "./commandsShape";
import "./commandsRef";
import "./tabs";
import "./commandsPlane";
import "./commandsMesh";
import "./commandsDirect";
import "./commandsPmi";
import "./commandsSection";
import "./commandsGeotol";
import "./commandsCallout";
import "./commandsStandards";
import "./commandsGuess";
import "./commandsMark";
import "./commandsInk";
import "./predict";
import "./commandsLook";
import "./commandsCam";
import "./commandsFix";
import { followCut } from "./commandsSim";
import { freedoms, placesOf, solveMates, withPlaces } from "./mates";
import "./commands2dx";
import "./commandsAnno";
import "./commandsIso";
import "./commandsLayout";
import "./commandsDraft";
import "./commandsCon";
import "./commandsDyn";
import "./commandsValue";
import "./commandsView";

const toggle = (k, label) => () => { setState((s) => ({ [k]: !s[k] })); log(`<${label} ${getState()[k] ? "açık" : "kapalı"}>`); };

register("NEW", () => setState({ dialog: "start" }), { alias: ["YENI", "QNEW", "START"] });
[["NEWPARTDOC", "part", "YENIPARCADOSYASI"], ["NEWASMDOC", "asm", "YENIMONTAJ"], ["NEWDRAWINGDOC", "sheet", "YENIRESIM"], ["NEW2DDOC", "flat", "YENICIZIM"]].forEach(([n, kind, a]) => register(n, () => startNew(kind), { alias: [a] }));
register("CLOSE", () => closeDoc(), { alias: ["KAPAT"] });
register("OPEN", async () => {
  // a drawing may be chosen together with the files of its pictures
  let F;
  try { F = await pickOpen(); } catch (e) { setState({ opening: { name: "", error: `Dosya açılamadı: ${e.message}` } }); return log(`Dosya açılamadı: ${e.message}`, "err"); }
  if (!F.length) return undefined;
  if (getState().dialog === "start") setState({ dialog: null });
  return openFiles(F, true);
}, { alias: ["AC"] });
register("IMPORT", async () => { const F = await pickFiles(IMPORT_ACCEPT); return F.length ? openFiles(F, false) : undefined; }, { alias: ["IMP", "ICEAKTAR", "PDFIMPORT"] });
register("EXPORT", () => setState({ dialog: "export" }), { alias: ["EXP", "DISAAKTAR"] });
// Saves in one of the formats of the export dialog
export async function saveAs(fmt, version) {
  const { doc } = getState();
  if (fmt === "cadrun") return run("SAVEAS");
  if (fmt === "pdf") return run("EXPORTPDF");
  if (fmt === "png") return run("EXPORTPNG");
  if (fmt === "svg") return run("EXPORTSVG");
  if (fmt === "plt") return savePLT(doc);
  return ["dwg", "dwt", "dxf"].includes(fmt) ? saveDrawing(doc, fmt, version) : exportSolid(fmt);
}
register("SAVEAS", () => { if (getState().doc.part) savePart(true); else saveProject(true); }, { alias: ["FARKLIKAYDET"] });
register("SAVEALL", () => { saveProject(!getState().file); }, { alias: ["MONTAJIKAYDET"] }); // the whole assembly, also while a part of it is open
register("QSAVE", () => { save(); }, { alias: ["SAVE", "KAYDET"] });
register("PROJECTS", () => setState({ dialog: "projects" }), { alias: ["PROJELERIM", "MYPROJECTS"] });
register("EXPORTSTEP", () => exportSolid("step"), { alias: ["STEPOUT", "STEP", "STP"] });
register("EXPORTSTL", () => exportSolid("stl"), { alias: ["STLOUT", "STL"] });
register("EXPORTIGES", () => exportSolid("iges"), { alias: ["IGESOUT", "IGES"] });
[["3MF", "3mf"], ["OBJ", "obj"], ["PLY", "ply"], ["GLB", "glb"], ["USD", "usda"], ["BREP", "brep"]].forEach(([n, f]) => register(`EXPORT${n}`, () => exportSolid(f), { alias: [`${n}OUT`] }));
register("EXPORTPLT", () => savePLT(getState().doc), { alias: ["PLTOUT", "HPGLOUT"] });
register("EXPORTDWG", () => exportDWG(), { alias: ["DWGOUT", "SAVEDWG", "DWG"] });
register("EXPORTDXF", () => exportDXF(), { alias: ["DXFOUT", "DXF", "SAVEDXF"] });
register("NEWTAB", () => startNew("flat"), { alias: ["YENISEKME"] });
register("LAYER", () => setState({ dialog: "layers" }), { alias: ["LA", "KATMAN"] });
register("HELP", () => setState({ dialog: "help" }), { alias: ["?", "YARDIM"] });
register("MANUAL", () => setState({ dialog: "manual" }), { alias: ["KILAVUZ", "USERMANUAL"] });
register("REPORT", () => setState({ dialog: "report" }), { alias: ["SORUNBILDIR", "HATABILDIR", "GUNLUK"], transparent: true });
register("ABOUT", () => setState({ dialog: "about" }), {});
register("OSNAP", toggle("osnap", "Nesne Kenetleme"), { transparent: true, alias: ["OS"] });
register("ORTHO", toggle("ortho", "Orto"), { transparent: true });
register("GRID", flipGrid, { transparent: true, alias: ["IZGARA"] });
register("AXESSHOW", flipArrows, { transparent: true, alias: ["KOORDINATOKLARI"] });
register("LANGUAGE", () => setState({ dialog: "lang" }), { alias: ["DIL", "SPRACHE"], transparent: true });
register("SCREENLOOK", () => setState({ dialog: "look" }), { alias: ["EKRANRENKLERI", "ARKAPLAN", "BACKGROUND"], transparent: true });
register("SNAP", toggle("snap", "Adımla kenetleme"), { transparent: true, alias: ["SN"] });
register("POLAR", toggle("polar", "Polar izleme"), { transparent: true });
register("OTRACK", toggle("otrack", "Nesne izleme"), { transparent: true });
register("DYN", toggle("dyn", "Dinamik giriş"), { transparent: true });
register("2D", () => setState({ mode: "2d", ribbon: "giris", area: "2d" }), { alias: ["PLAN", "2B"] });
register("3D", () => setState({ mode: "3d", ribbon: "3b" }), { alias: ["3B", "MODEL"] });
register("ZE", () => setState(getState().mode === "3d" ? { zoomFit3d: Date.now() } : { zoomFit2d: Date.now() }), { alias: ["ZOOMEXTENTS"] });
register("REGEN", () => setState({ regen: Date.now() }), { alias: ["RE"], transparent: true });
register("SELECTALL", () => setState({ selection: selectable().map((e) => e.id) }), { alias: ["AI_SELALL"] });
const view = (v) => () => setState({ mode: "3d", viewReq: { v, t: Date.now() } });
[["TOP", "top"], ["BOTTOM", "bottom"], ["FRONT", "front"], ["BACK", "back"], ["LEFT", "left"], ["RIGHT", "right"], ["SWISO", "iso"], ["SEISO", "iso2"]].forEach(([n, v]) => register(`-VIEW${n}`, view(v), { alias: [`VIEW${n}`, n === "SWISO" ? "ISO" : n] }));
register("VSWIRE", () => setState({ visual: "wire", mode: "3d" }), { alias: ["WIREFRAME", "TELKAFES"] });
register("VSSHADED", () => setState({ visual: "shaded", mode: "3d" }), { alias: ["SHADED", "GOLGELI"] });
register("VSEDGES", () => setState({ visual: "shadedEdges", mode: "3d" }), { alias: ["SHADEDEDGES"] });
register("RENAME", function* () {
  const t = yield { kind: "text", msg: `Çizim adı <${getState().doc.name}>` };
  if (t.s?.trim()) setState((s) => ({ doc: { ...s.doc, name: t.s.trim() } }));
}, { alias: ["AD"] });

// --- the journal
hooks.names = () => { const { doc, tabs, file } = getState(); return [doc.name, file, ...tabs.map((t) => t.name), ...Object.keys(doc.blocks || {}), ...Object.keys(doc.params || {}), ...doc.layers.map((l) => l.name), ...doc.features.map((f) => f.name)].filter((n) => typeof n === "string" && n); };
let said = false;
hooks.fault = () => { if (!said) { said = true; log("Programda bir hata oluştu ve günlüğe yazıldı. Bize iletmek için: Yardım > Sorun Bildir (REPORT)", "warn"); } };

// --- background rebuild of the B-rep model whenever features, named values or the shapes they are made from change
let last = [], timer = null, seq = 0;
subscribe(() => {
  const { doc, before3d } = getState(), linked = follows(doc), now = [doc.features, doc.params, doc.rollback, doc.parts, linked && modelEnts(doc), before3d, doc.features.some((f) => f.type === "com") && doc.mats];
  if (now.every((v, i) => v === last[i])) return;
  last = now;
  clearTimeout(timer);
  timer = setTimeout(rebuild, 150);
});

subscribe(() => followCut());

let told = "", unmet = "";
export async function rebuild() {
  const { before3d, doc: { features: builtFor } } = getState(), built = placesOf(getState().doc), features = payload(getState().doc, before3d ? { upTo: before3d } : {}), my = ++seq;
  if (!features.length) return setState({ bodies: [], buildErrors: [], frames: {}, owners: {}, paths: {}, axes: {}, refs3d: {}, threads3d: [], freedom: null, building: false, builtFor });
  setState({ building: true });
  try {
    const data = await build(features, (some) => {
      if (my !== seq) return false;
      const here = new Set(some.bodies.map((b) => b.id)), wanted = new Set(features.map((f) => f.id));
      setState({ bodies: [...some.bodies, ...getState().bodies.filter((b) => !here.has(b.id) && wanted.has(b.id.split("/")[0]))], built, live: null }); // parts show up as they are ready
      return true;
    });
    if (!data || my !== seq) return;
    if (before3d) return setState({ bodies: data.bodies, built, live: null, frames: data.frames || {}, paths: data.paths || {}, axes: data.axes || {}, refs3d: data.refs || {}, threads3d: data.threads || [], building: false, builtFor });
    setState({ bodies: data.bodies, built, live: null, buildErrors: data.errors, mates: data.mates || {}, frames: data.frames || {}, owners: data.owners || {}, paths: data.paths || {}, axes: data.axes || {}, refs3d: data.refs || {}, threads3d: data.threads || [], building: false, builtFor });
    const say = JSON.stringify(data.errors);
    if (say !== told) data.errors.forEach((e) => {
      const f = getState().doc.features.find((x) => x.id === e.id);
      step(f?.type, e.warn);
      log(`${e.warn ? "Uyarı" : "Özellik hatası"} (${f?.name || e.id}): ${e.message}`, e.warn ? "warn" : "err");
    });
    told = say;
    if (!data.errors.some((e) => !e.warn)) runtime.modelReady?.();
    // edges copied into sketches come along with the model; the next round builds what stands on them
    const doc = getState().doc, next = data.ext && followModel(doc, data.ext, (e) => !!layerOf(doc, e.layer).locked);
    if (next) return setState({ doc: next, dirty: true });
    if (!Object.keys(data.mates || {}).length) return setState({ freedom: doc.features.some((f) => f.type === "component") ? freedoms(doc, {}) : null });
    const placed = seated(doc, data.mates);
    if (placed !== doc) return setState({ doc: placed, dirty: true }); // the new mates are solved in the next round
    const { moved, bad } = solveMates(doc, data.mates);
    if (bad.length) {
      setState({ buildErrors: [...data.errors, ...bad.map((id) => ({ id, message: "Bu ilişki öbürleriyle birlikte sağlanamıyor. Silin, ters çevirin veya değerini değiştirin" }))] });
      const now = bad.join();
      if (now !== unmet) bad.forEach((id) => log(`${doc.features.find((f) => f.id === id).name}: öbür ilişkilerle birlikte sağlanamıyor`, "err"));
    }
    unmet = bad.join();
    if (moved.size) setState({ doc: withPlaces(doc, moved), dirty: true }); else setState({ freedom: freedoms(doc, data.mates) });
  } catch (e) {
    if (my === seq) { setState({ building: false, builtFor }); log(`Model oluşturulamadı: ${e.message}`, "err"); }
  }
}
