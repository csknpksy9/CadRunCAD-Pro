// Standard features read from bare sizes: the list in the model, taking them over, and the word about them after a file is opened.
import { register } from "./engine";
import { commit, getState, log, runtime, setState } from "./store";
import { propose } from "./standards";

// Bodies that belong to this part; what stands in an assembly is read in its own part
export const ownBodies = (s) => { const C = new Set(s.doc.features.filter((f) => f.type === "component").map((f) => f.id)); return s.bodies.filter((b) => !C.has(b.id.split("/")[0])); };
let last = null;
export function proposals(s = getState()) {
  const { bodies, doc: { pmi, stdNo, features } } = s, key = [bodies, pmi, stdNo, features];
  if (!last || key.some((k, i) => k !== last.key[i])) last = { key, got: propose(ownBodies(s), s.doc) };
  return last.got;
}
// L: [[proposal, number of the choice]]
export function takeStandards(L) {
  if (!L.length) return;
  commit((d) => L.reduce((x, [q, i]) => q.choices[i].apply(x), d));
  setState({ pick3d: [], showPmi: true });
  log(`${L.length} standart özellik modele yazıldı. Teknik resme kendiliğinden gelir; vazgeçmek için geri alın`, "result");
}
export const refuseStandards = (L) => { commit((d) => ({ ...d, stdNo: [...(d.stdNo || []), ...L.flatMap((q) => q.ids)] })); setState({ pick3d: [] }); };
export const showOn = (q) => setState({ pick3d: q ? q.faces.map((f) => ({ ref: f })) : [] });

// Once after a file was opened, when its model is there
runtime.modelReady = () => {
  if (!runtime.askStandards) return; runtime.askStandards = false;
  const n = proposals().filter((q) => q.sure).length;
  const { doc } = getState(), own = ownBodies(getState()).some((b) => b.faces?.length);
  if (own && !(doc.pmi || []).some((e) => e.tol || e.k === "gtol")) log("Dosyada tolerans bilgisi yok, program tolerans tahmin etmez. Resimdeki tolerans ve dişleri tek pencereden girmek için DRAWINGSIZES", "warn");
  if (n) log(`Bu parçada standart ölçülere uyan ${n} yer bulundu (vida yuvası, kanal, kama yuvası gibi). Görmek ve onaylamak için STANDARDS`, "warn");
};

register("STANDARDS", () => {
  if (getState().stdPanel === true) return setState({ stdPanel: false, pick3d: [] });
  if (!ownBodies(getState()).some((b) => b.faces?.length)) return log("İncelenecek katı gövde yok", "err");
  setState({ stdPanel: true, lookPanel: null, mode: "3d" });
}, { alias: ["STANDARTBUL", "STANDARTLAR"], mode: "3d" });

register("DRAWINGSIZES", () => {
  if (getState().stdPanel === "sizes") return setState({ stdPanel: false, pick3d: [] });
  if (!ownBodies(getState()).some((b) => b.faces?.length)) return log("İncelenecek katı gövde yok", "err");
  setState({ stdPanel: "sizes", lookPanel: null, mode: "3d", pick3d: [] });
}, { alias: ["RESIMOLCU", "RESIMDEKIOLCULER"], mode: "3d" });
