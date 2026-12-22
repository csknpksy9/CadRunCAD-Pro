// Application-level commands (file, view, settings) and the background 3D rebuild loop.
import axios from "axios";
import { register, run } from "./engine";
import { getState, setState, subscribe, log, resetDoc, newDoc, runtime, newTab, selectable } from "./store";
import { API, exportSolid, exportDXF, importFile, pickFile, IMPORT_ACCEPT, download, projectData, saveCloud } from "./io";
import "./commands2d";
import "./commands3d";
import "./commands2dx";
import "./commandsAnno";
import "./commandsIso";
import "./commandsView";

const toggle = (k, label) => () => { setState((s) => ({ [k]: !s[k] })); log(`<${label} ${getState()[k] ? "açık" : "kapalı"}>`); };

register("NEW", () => {
  if (getState().dirty && !window.confirm("Kaydedilmemiş değişiklikler kaybolacak. Devam edilsin mi?")) return;
  resetDoc(newDoc());
  log("Yeni çizim oluşturuldu");
}, { alias: ["YENI", "QNEW"] });
register("OPEN", async () => importFile(await pickFile(".ocad,.json,.dxf,.step,.stp,.iges,.igs,.stl,.obj,.svg")), { alias: ["AC"] });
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
register("EXPORTDXF", () => exportDXF(), { alias: ["DXFOUT", "DXF", "SAVEDXF"] });
register("NEWTAB", () => newTab(), { alias: ["YENISEKME"] });
register("LAYER", () => setState({ dialog: "layers" }), { alias: ["LA", "KATMAN"] });
register("HELP", () => setState({ dialog: "help" }), { alias: ["?", "YARDIM"] });
register("ABOUT", () => setState({ dialog: "about" }), {});
register("NATIVE", () => window.open("/native", "_blank"), {});
register("OSNAP", toggle("osnap", "Nesne Kenetleme"), { alias: ["OS"] });
register("ORTHO", toggle("ortho", "Orto"), {});
register("GRID", toggle("grid", "Izgara"), {});
register("SNAP", toggle("snap", "Kenetleme"), { alias: ["SN"] });
register("POLAR", toggle("polar", "Polar izleme"), {});
register("2D", () => setState({ mode: "2d", ribbon: "giris" }), { alias: ["PLAN", "2B"] });
register("3D", () => setState({ mode: "3d", ribbon: "3b" }), { alias: ["3B", "MODEL"] });
register("ZOOM", function* () {
  const r = yield { kind: "point", msg: "Pencere köşesi veya [Kapsam (E) / Tümü (A)]", options: [{ key: "E", label: "Kapsam" }, { key: "A", label: "Tümü" }] };
  if (r.type === "keyword" || r.type === "enter") return setState(getState().mode === "3d" ? { zoomFit3d: Date.now() } : { zoomFit2d: Date.now() });
  if (r.type !== "point") return;
  const q = yield { kind: "point", msg: "Karşı köşe", base: r.p, preview: (c) => [{ type: "polyline", closed: true, ltype: "Dashed", pts: [r.p, [c[0], r.p[1]], c, [r.p[0], c[1]]] }] };
  if (q.type === "point") setState({ zoomWindow: [r.p, q.p, Date.now()] });
}, { alias: ["Z"] });
register("ZE", () => setState(getState().mode === "3d" ? { zoomFit3d: Date.now() } : { zoomFit2d: Date.now() }), { alias: ["ZOOMEXTENTS"] });
register("REGEN", () => setState({ regen: Date.now() }), { alias: ["RE"] });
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
