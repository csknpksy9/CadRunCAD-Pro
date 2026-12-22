// Notes over views of the model.
import { register } from "./engine";
import { commit, getState, log, runtime, setState } from "./store";
import { uid } from "./geom";
import { COLORS } from "./marks";

export function openMark(id) {
  const m = getState().doc.marks.find((q) => q.id === id);
  setState({ mode: "3d", markup: { id, tool: null, color: getState().markup?.color || COLORS[0] } });
  runtime.view3d?.goto(m.cam);
}
export function dropMarkView(id) {
  if (getState().markup?.id === id) setState({ markup: null });
  commit((d) => ({ ...d, marks: d.marks.filter((m) => m.id !== id) }));
}
register("MARKUP", () => {
  const L = getState().doc.marks || [];
  let n = L.length + 1;
  while (L.some((m) => m.name === `İşaretleme ${n}`)) n++;
  const m = { id: uid("m"), name: `İşaretleme ${n}`, cam: runtime.view3d.camera(), items: [] };
  commit((d) => ({ ...d, marks: [...(d.marks || []), m] }));
  setState({ mode: "3d", markup: { id: m.id, tool: "pen", color: COLORS[0] }, pick3d: [], selectedFeature: null });
  log(`${m.name}: bu bakışın üzerine çizin. Yakınlaştırma ve kaydırma açık kalır; model dönerse çizimler gizlenir`, "result");
}, { alias: ["ISARETLE", "MARKUP3D"], mode: "3d" });
register("MARKUPCLOSE", () => setState({ markup: null }), { alias: ["ISARETKAPAT"], mode: "3d" });
