// Direct editing: a body changed by its faces, whatever it was made of, also when it came from another program.
import { register } from "./engine";
import { getState, log } from "./store";
import { dist, fmt } from "./geom";
import { addFeature } from "./commands3d";
import { freeName, number, pick } from "./commandsSketch";
import { holeOf, holesOf, hollow, refOf, sameAxis, sub } from "./bodyfaces";

const faceOf = (q) => { const b = getState().bodies.find((x) => x.id === q.body); return b && { b, f: b.faces.find((x) => x.f === q.ref.f && x.i === q.ref.i) }; };

register("ROUNDSIZE", function* () {
  const q = yield* pick("Çapı değişecek deliğe veya mile tıklayın", ["round"], { fresh: true });
  if (!q) return;
  const { b, f } = faceOf(q);
  if (f.t !== "cylinder") return log("Konik yüzün tek bir çapı yok; silindirik bir yüz seçin", "err");
  const d = yield* number(`Yeni çap (şimdi ${fmt(2 * f.r)})`, +(2 * f.r).toFixed(4));
  if (!(d > 0) || Math.abs(d - 2 * f.r) < 1e-9) return;
  const all = b.faces.filter((x) => x.t === "cylinder" && Math.abs(x.r - f.r) < 1e-6 && sameAxis(f.ax, x.ax) && hollow(b, x) === hollow(b, f)), out = (d / 2 - f.r) * (hollow(b, f) ? -1 : 1);
  addFeature("moveface", { refs: all.map(refOf), d: Math.abs(out), flip: out < 0 ? 1 : 0 }, freeName("ÇapDeğişikliği"));
  log(`Çap ${fmt(2 * f.r)} yerine ${fmt(d)} oldu`, "result");
}, { alias: ["CAPDEGISTIR"], mode: "3d" });
register("DELETEHOLE", function* () {
  const L = yield* pick("Silinecek deliklerin içine tıklayın, sonra Enter", ["round"], { multi: true, fresh: true, options: [{ key: "C", label: "Bir çapa kadar olanların hepsi" }] });
  if (!L) return;
  let F = [];
  if (L === "C") {
    const d = yield* number("Bu çapa kadar (bu çap dahil) bütün delikler silinsin", 10);
    if (!(d > 0)) return;
    const B = getState().bodies;
    if (B.length > 1) return log("Modelde birden çok gövde var; delikleri tek tek seçin", "err");
    F = B.flatMap((b) => holesOf(b).filter((f) => 2 * f.r <= d + 1e-6).flatMap((f) => holeOf(b, f)));
  } else for (const q of L) { const { b, f } = faceOf(q); if (!hollow(b, f)) return log("Seçilenlerden biri delik değil, dışa bakan bir yüz", "err"); F.push(...holeOf(b, f)); }
  F = [...new Set(F)];
  if (!F.length) return log("Bu ölçüde delik yok", "warn");
  addFeature("delface", { refs: F.map(refOf) }, freeName("DelikSilme"));
}, { alias: ["DELIKSIL"], mode: "3d" });
register("COPYBODY", function* () {
  const r = yield { kind: "body", msg: "Kopyalanacak gövdeyi seçin" };
  if (r.type !== "body") return;
  if (!getState().bodies.some((b) => b.id === r.id && !b.id.includes("/"))) return log("Mesh'ler ve bileşenler böyle kopyalanmaz; bileşen için Parça Ekle kullanın", "err");
  const a = yield { kind: "point3d", msg: "Taban noktası <0,0,0>" }, from = a.type === "point3d" ? a.p : a.type === "enter" ? [0, 0, 0] : null;
  if (!from) return;
  for (let n = 0; ; n++) {
    const q = yield { kind: "point3d", msg: n ? "Bir kopya daha için nokta <bitir>" : "Kopyanın noktası (x,y,z yazabilirsiniz)" };
    if (q.type !== "point3d") return;
    const [x, y, z] = sub(q.p, from);
    if (dist([x, y], [0, 0]) + Math.abs(z) < 1e-9) continue;
    addFeature("move", { target: r.id, x, y, z, rx: 0, ry: 0, rz: 0, copy: 1 }, freeName("Kopya"));
  }
}, { alias: ["GOVDEKOPYALA"], mode: "3d" });
