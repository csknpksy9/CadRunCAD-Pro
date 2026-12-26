// Appearance of bodies, the scene, and pictures of the model.
import { register } from "./engine";
import { getState, log, runtime, setState } from "./store";
import { modelName } from "./spaces";
import { choose } from "./commandsSketch";
import { download } from "./io";

register("VSREAL", () => { setState((s) => ({ visual: s.visual === "real" ? "shadedEdges" : "real", mode: "3d" })); }, { alias: ["GERCEKCI", "REALVIEW"], mode: "3d" });
register("APPEARANCE", () => { setState((s) => ({ lookPanel: s.lookPanel === "look" ? null : "look", mode: "3d" })); }, { alias: ["GORUNUM3B", "MALZEMEGORUNUSU"], mode: "3d" });
register("SCENE", () => { setState((s) => ({ lookPanel: s.lookPanel === "scene" ? null : "scene", visual: "real", mode: "3d" })); }, { alias: ["SAHNE", "ISIK"], mode: "3d" });
register("RENDER3D", function* () {
  if (!getState().bodies.length && !getState().doc.features.some((f) => f.type === "mesh")) return log("Modelde gösterilecek gövde yok", "err");
  const size = yield* choose("Resim boyu", [["1", "1920 × 1080", [1920, 1080]], ["2", "3840 × 2160 (4K)", [3840, 2160]], ["3", "2048 × 2048 kare", [2048, 2048]], ["4", "1280 × 720 deneme", [1280, 720]]]);
  const n = size && (yield* choose("Kalite", [["N", "Normal", 64], ["Y", "Yüksek (daha uzun sürer)", 256], ["T", "Taslak", 16]]));
  const fit = n && (yield* choose("Çerçeve", [["S", "Modele sığdır", "fit"], ["B", "Şimdiki bakış", "now"]]));
  if (!fit) return;
  const { visual } = getState(), name = modelName(getState().doc);
  setState({ visual: "real", rendering: 0, pick3d: [], selectedFeature: null, selectedBody: null, hover3d: null });
  const tick = (k) => { setState({ rendering: k }); return !getState().renderStop; };
  setTimeout(async () => { // after the view has changed to the realistic one
    try {
      const b = await runtime.view3d.picture(...size, n, tick, fit === "fit");
      if (!b) log("Resim durduruldu", "warn");
      else if (await download(b, `${name}.png`, "image/png")) log(`${name}.png kaydedildi (${size.join(" × ")})`, "result");
    } catch (e) { log(`Resim oluşturulamadı: ${e.message}`, "err"); }
    setState({ rendering: null, renderStop: false, visual });
  }, 60);
}, { alias: ["RENDER", "RESIMOLUSTUR"], mode: "3d" });
register("IMAGE3D", () => {
  const name = modelName(getState().doc);
  runtime.view3d.snapshot().then((b) => download(b, `${name}-görünüş.png`, "image/png")).then((ok) => ok && log("Görünüş, üzerindeki ölçü ve işaretlerle birlikte resim olarak kaydedildi", "result"));
}, { alias: ["GORUNUSRESMI", "SCREENSHOT3D"], mode: "3d" });
