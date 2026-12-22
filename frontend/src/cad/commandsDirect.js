// Direct editing: a body changed by its faces, whatever it was made of, also when it came from another program.
import { register } from "./engine";
import { getState, log } from "./store";
import { dist, fmt } from "./geom";
import { addFeature } from "./commands3d";
import { freeName, number, pick } from "./commandsSketch";

const sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len = (a) => Math.hypot(...a);
const offAxis = (p, ax) => { const d = sub(p, ax.o), k = dot(d, ax.n); return d.map((v, i) => v - ax.n[i] * k); };
const sameAxis = (a, b) => Math.abs(Math.abs(dot(a.n, b.n)) - 1) < 1e-6 && len(offAxis(b.o, a)) < 1e-4;
const refOf = (f) => ({ f: f.f, i: f.i, n: f.n, p: f.p });
const near = (b, f) => b.faces.filter((q) => q !== f && b.edgeGroups.some((g) => (g.e[0] === f.f && g.e[1] === q.f) || (g.e[1] === f.f && g.e[0] === q.f)));
const hollow = (b, f) => { // the material lies outside the round face
  const i = b.indices[f.s] * 3;
  return dot(b.normals.slice(i, i + 3), offAxis(b.positions.slice(i, i + 3), f.ax)) < 0;
};

// All faces of the hole that a round face belongs to: steps, countersinks and the bottom
export function holeOf(b, f) {
  const own = new Set([f]), todo = [f];
  while (todo.length) for (const q of near(b, todo.pop())) {
    if (own.has(q)) continue;
    const round = ["cylinder", "cone"].includes(q.t) && sameAxis(f.ax, q.ax) && hollow(b, q);
    const flat = q.t === "plane" && Math.abs(Math.abs(dot(q.fr.n, f.ax.n)) - 1) < 1e-6 && near(b, q).every((x) => own.has(x) || (["cylinder", "cone"].includes(x.t) && sameAxis(f.ax, x.ax) && hollow(b, x)));
    if (round || flat) { own.add(q); todo.push(q); }
  }
  return [...own];
}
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
    F = B.flatMap((b) => b.faces.filter((f) => f.t === "cylinder" && 2 * f.r <= d + 1e-6 && hollow(b, f) && full(b, f)).flatMap((f) => holeOf(b, f)));
  } else for (const q of L) { const { b, f } = faceOf(q); if (!hollow(b, f)) return log("Seçilenlerden biri delik değil, dışa bakan bir yüz", "err"); F.push(...holeOf(b, f)); }
  F = [...new Set(F)];
  if (!F.length) return log("Bu ölçüde delik yok", "warn");
  addFeature("delface", { refs: F.map(refOf) }, freeName("DelikSilme"));
}, { alias: ["DELIKSIL"], mode: "3d" });
// Round all the way, unlike an inner fillet
const full = (b, f) => {
  const P = new Set(b.indices.slice(f.s, f.s + f.c)), x = b.positions, a = offAxis(x.slice(b.indices[f.s] * 3, b.indices[f.s] * 3 + 3), f.ax), others = b.faces.filter((q) => q !== f && q.t === "cylinder" && Math.abs(q.r - f.r) < 1e-6 && sameAxis(q.ax, f.ax));
  for (const q of others) b.indices.slice(q.s, q.s + q.c).forEach((i) => P.add(i));
  return [...P].some((i) => dot(a, offAxis(x.slice(i * 3, i * 3 + 3), f.ax)) < -0.8 * f.r * f.r);
};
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
