// Application-level commands (file, view, settings) and the background 3D rebuild loop.
import axios from "axios";
import { register, run } from "./engine";
import { getState, setState, subscribe, log, resetDoc, newDoc, runtime, newTab, selectable } from "./store";
import { API, exportSolid, exportDXF, exportDWG, importFile, pickFile, pickFiles, IMPORT_ACCEPT, download, projectData, saveCloud } from "./io";
import "./commands2d";
import "./commands3d";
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

register("NEW", () => {
  if (getState().dirty && !window.confirm("Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?")) return;
  resetDoc(newDoc());
  log("Yeni çizim oluşturuldu");
}, { alias: ["YENI", "QNEW"] });
register("OPEN", async () => {
  // a drawing may be chosen together with the files of its pictures
  const F = await pickFiles(".ocad,.json,.dwg,.dxf,.zip,.step,.stp,.iges,.igs,.stl,.obj,.svg,.png,.jpg,.jpeg,.bmp,.gif"), main = F.find((f) => !/\.(png|jpe?g|bmp|gif)$/i.test(f.name));
  if (F.length && !main) return log("Bir çizim dosyası da seçin", "err");
  return importFile(main, true, F.filter((f) => f !== main));
}, { alias: ["AC"] });
register("IMPORT", async () => importFile(await pickFile(IMPORT_ACCEPT)), { alias: ["IMP", "ICEAKTAR"] });
register("SAVEAS", async () => {
  const d = getState().doc;
  if (!(await download(JSON.stringify(projectData()), `${d.name}.ocad`, "application/json"))) return;
  if (getState().doc === d) setState({ dirty: false });
  log(`${d.name}.ocad kaydedildi`, "result");
}, { alias: ["FARKLIKAYDET"] });
register("QSAVE", async () => {
  if (!runtime.signedIn) {
    log(runtime.authEnabled ? "Buluta kaydetmek için Google ile giriş yapın. Dosya olarak indiriliyor..." : "Çizim dosya olarak kaydediliyor...", runtime.authEnabled ? "warn" : "info");
    return run("SAVEAS");
  }
  try { await saveCloud(); } catch (e) { log(`Kaydetme hatası: ${e.response?.data?.detail || e.message}`, "err"); }
}, { alias: ["SAVE", "KAYDET"] });
register("PROJECTS", () => setState({ dialog: "projects" }), { alias: ["PROJELERIM", "MYPROJECTS"] });
register("EXPORTSTEP", () => exportSolid("step"), { alias: ["STEPOUT", "EXPORT", "STEP", "STP"] });
register("EXPORTSTL", () => exportSolid("stl"), { alias: ["STLOUT", "STL"] });
register("EXPORTIGES", () => exportSolid("iges"), { alias: ["IGESOUT", "IGES"] });
register("EXPORTDWG", () => exportDWG(), { alias: ["DWGOUT", "SAVEDWG", "DWG"] });
register("EXPORTDXF", () => exportDXF(), { alias: ["DXFOUT", "DXF", "SAVEDXF"] });
register("NEWTAB", () => newTab(), { alias: ["YENISEKME"] });
register("LAYER", () => setState({ dialog: "layers" }), { alias: ["LA", "KATMAN"] });
register("HELP", () => setState({ dialog: "help" }), { alias: ["?", "YARDIM"] });
register("ABOUT", () => setState({ dialog: "about" }), {});
register("NATIVE", () => window.open("/native", "_blank"), {});
register("OSNAP", toggle("osnap", "Nesne Kenetleme"), { transparent: true, alias: ["OS"] });
register("ORTHO", toggle("ortho", "Orto"), { transparent: true });
register("GRID", toggle("grid", "Izgara"), { transparent: true });
register("SNAP", toggle("snap", "Kenetleme"), { transparent: true, alias: ["SN"] });
register("POLAR", toggle("polar", "Polar izleme"), { transparent: true });
register("OTRACK", toggle("otrack", "Nesne izleme"), { transparent: true });
register("DYN", toggle("dyn", "Dinamik giriş"), { transparent: true });
register("2D", () => setState({ mode: "2d", ribbon: "giris" }), { alias: ["PLAN", "2B"] });
register("3D", () => setState({ mode: "3d", ribbon: "3b" }), { alias: ["3B", "MODEL"] });
register("ZE", () => setState(getState().mode === "3d" ? { zoomFit3d: Date.now() } : { zoomFit2d: Date.now() }), { alias: ["ZOOMEXTENTS"] });
register("REGEN", () => setState({ regen: Date.now() }), { alias: ["RE"], transparent: true });
register("SELECTALL", () => setState({ selection: selectable().map((e) => e.id) }), { alias: ["AI_SELALL"] });
const view = (v) => () => setState({ mode: "3d", viewReq: { v, t: Date.now() } });
[["TOP", "top"], ["BOTTOM", "bottom"], ["FRONT", "front"], ["BACK", "back"], ["LEFT", "left"], ["RIGHT", "right"], ["SWISO", "iso"], ["SEISO", "iso2"]].forEach(([n, v]) => register(`-VIEW${n}`, view(v), { alias: [`VIEW${n}`, ...(n === "SWISO" ? ["ISO"] : [])] }));
register("VSWIRE", () => setState({ visual: "wire", mode: "3d" }), { alias: ["WIREFRAME", "TELKAFES"] });
register("VSSHADED", () => setState({ visual: "shaded", mode: "3d" }), { alias: ["SHADED", "GOLGELI"] });
register("VSEDGES", () => setState({ visual: "shadedEdges", mode: "3d" }), { alias: ["SHADEDEDGES"] });
register("RENAME", function* () {
  const t = yield { kind: "text", msg: `Çizim adı <${getState().doc.name}>` };
  if (t.s?.trim()) setState((s) => ({ doc: { ...s.doc, name: t.s.trim() } }));
}, { alias: ["AD"] });

// --- background rebuild of the B-rep model whenever features change
let lastFeatures = null, timer = null, seq = 0;
subscribe(() => {
  const f = getState().doc.features;
  if (f === lastFeatures) return;
  lastFeatures = f;
  clearTimeout(timer);
  timer = setTimeout(rebuild, 250);
});

export async function rebuild() {
  const feats = getState().doc.features.filter((f) => f.type !== "mesh").map(({ params: { src, ...p }, ...f }) => ({ ...f, params: p }));
  const my = ++seq;
  if (!feats.length) return setState({ bodies: [], buildErrors: [] });
  setState({ building: true });
  try {
    const r = await axios.post(`${API}/cad/build`, { features: feats });
    if (my !== seq) return;
    setState({ bodies: r.data.bodies, buildErrors: r.data.errors, building: false });
    r.data.errors.forEach((e) => {
      const f = getState().doc.features.find((x) => x.id === e.id);
      log(`Özellik hatası (${f?.name || e.id}): ${e.message}`, "err");
    });
  } catch (e) {
    if (my === seq) { setState({ building: false }); log(`Model oluşturulamadı: ${e.message}`, "err"); }
  }
}
