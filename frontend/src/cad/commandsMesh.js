// Mesh modelling: scans and STL files checked, mended, thinned out, smoothed, cut, given a surface texture, and turned
// into solids and back.
import axios from "axios";
import { register } from "./engine";
import { commit, getState, log, setFeatures, setState } from "./store";
import { fmt, uid } from "./geom";
import { API } from "./io";
import { addFeature } from "./commands3d";
import { choose, freeName, number, oneBody, openSketch, pick } from "./commandsSketch";
import { changeMesh, meshList, meshOf, moveMesh } from "./meshes";
import { STD_FRAMES, payload } from "./solid";

const doc = () => getState().doc;

function* oneMesh(msg) {
  const L = meshList(), at = meshOf(getState().selectedFeature || getState().selectedBody);
  if (!L.length) { log("Modelde mesh yok. STL, OBJ, 3MF veya PLY dosyası açın ya da MESHYAP ile bir gövdeyi mesh'e çevirin", "err"); return null; }
  if (at || L.length === 1) return (at || L[0]).id;
  const r = yield { kind: "body", msg };
  if (r.type !== "body") return null;
  if (!meshOf(r.id)) { log("Bu bir mesh değil, katı gövde", "err"); return null; }
  return r.id;
}
async function ask(op, body) {
  setState({ building: true });
  try {
    return (await axios.post(`${API}/cad/mesh/${op}`, body)).data;
  } catch (e) {
    const d = e.response?.data?.detail;
    log(typeof d === "string" ? d : `Mesh işlenemedi: ${e.message}`, "err");
    return null;
  } finally { setState({ building: false }); }
}
const said = (i) => `${i.triangles} üçgen, ${i.points} nokta, ${i.volume != null ? `kapalı, hacim ${fmt(i.volume)} mm³` : "kapalı değil"}`;
// Works on a mesh and puts the result in its place, unless the mesh was changed or deleted meanwhile
async function work(id, op, params, done) {
  const P = meshOf(id).params.positions, r = await ask(op, { positions: P, params });
  if (!r) return null;
  if (meshOf(id)?.params.positions !== P) { log("Mesh bu sırada değişti; sonuç kullanılmadı", "warn"); return null; }
  if (r.positions) { changeMesh(id, r.positions); log(`${done}: ${P.length / 9} üçgenden ${r.info.triangles} üçgene. Şimdi ${said(r.info)}`, "result"); }
  return r;
}

register("MESHMAKE", function* () {
  const target = yield* oneBody("Mesh'e çevrilecek gövdeyi seçin");
  if (!target || meshOf(target)) return target && log("Bu zaten bir mesh", "warn");
  const tol = yield* number("Gerçek yüzeyden en çok sapma (mm)", 0.1);
  if (!(tol > 0)) return;
  const how = yield* choose("Katı gövde", [["K", "Kalsın", "keep"], ["S", "Silinsin", "del"]]);
  if (!how) return;
  ask("make", { features: payload(doc()), target, params: { tol } }).then((r) => {
    if (!r) return;
    if (how === "del") addFeature("delbody", { bodies: [target], keep: 0 }, freeName("GövdeSilme"));
    addFeature("mesh", { positions: r.positions, format: "MESH", triangles: r.info.triangles }, freeName("Mesh"));
    log(`Mesh hazır: ${said(r.info)}`, "result");
  });
}, { alias: ["MESHYAP", "CONVERTTOMESH"], mode: "3d" });
register("MESHINFO", function* () {
  const id = yield* oneMesh("Denetlenecek mesh'i seçin");
  if (id) ask("info", { positions: meshOf(id).params.positions }).then((r) => {
    if (!r) return;
    const i = r.info, bad = i.open + i.wild + i.turned, s = [0, 1, 2].map((k) => fmt(i.bbox[k + 3] - i.bbox[k])).join(" × ");
    log(`${meshOf(id)?.name || "Mesh"}: ${said(i)}. Boyutlar ${s} mm, yüzey alanı ${fmt(i.area)} mm², ${i.shells} ayrı parça`, "result");
    log(bad ? `Sorunlar: ${[i.open && `${i.open} açık kenar (delik)`, i.wild && `${i.wild} kenarda ikiden çok üçgen`, i.turned && `${i.turned} kenarda ters dönmüş üçgen`].filter(Boolean).join(", ")}. MESHONAR ile düzeltebilirsiniz` : "Sorun yok: 3B baskıya ve katıya çevirmeye uygun", bad ? "warn" : "result");
  });
}, { alias: ["MESHDENETLE", "CHECKMESH"], mode: "3d" });
register("MESHREPAIR", function* () {
  const id = yield* oneMesh("Onarılacak mesh'i seçin");
  if (id) work(id, "repair", {}, "Mesh onarıldı (delikler kapandı, üçgenlerin yönü düzeltildi)");
}, { alias: ["MESHONAR", "MESHPREP"], mode: "3d" });
register("MESHREDUCE", function* () {
  const id = yield* oneMesh("Sadeleştirilecek mesh'i seçin");
  const keep = id && (yield* number("Üçgenlerin yüzde kaçı kalsın", 50));
  if (keep > 0 && keep < 100) work(id, "reduce", { keep }, "Mesh sadeleşti");
}, { alias: ["MESHSADELESTIR", "DECIMATE"], mode: "3d" });
register("MESHSMOOTH", function* () {
  const id = yield* oneMesh("Yumuşatılacak mesh'i seçin");
  const force = id && (yield* number("Yumuşatma gücü (1-100)", 50));
  const most = force > 0 && (yield* number("Hiçbir nokta bundan çok kaymasın (mm)", 0.5));
  if (most > 0) work(id, "smooth", { force, rounds: 5 + Math.round(force / 4), most }, "Mesh yumuşadı");
}, { alias: ["MESHYUMUSAT"], mode: "3d" });
register("MESHREFINE", function* () {
  const id = yield* oneMesh("Sıklaştırılacak mesh'i seçin");
  const size = id && (yield* number("En uzun üçgen kenarı (mm)", 2));
  if (size > 0) work(id, "refine", { size }, "Mesh sıklaştı");
}, { alias: ["MESHSIKLASTIR", "SUBDIVIDE"], mode: "3d" });
register("MESHTEXTURE", function* () {
  const id = yield* oneMesh("Doku verilecek mesh'i seçin");
  const kind = id && (yield* choose("Doku", [["N", "Noktalı", "dots"], ["D", "Dalgalı", "waves"], ["T", "Tırtıllı", "knurl"], ["K", "Kumlu", "sand"]]));
  if (!kind) return;
  const step = yield* number("Desen aralığı (mm)", 4);
  if (!(step > 0)) return;
  const h = yield* number("Yükseklik (mm; eksi: içeri oyar)", 0.5);
  if (!h) return;
  const way = yield* choose("Nereye", [["H", "Her yana", "all"], ["U", "Üste bakan yüzlere", "up"], ["Y", "Yanlara bakan yüzlere", "one"]]);
  if (!way) return;
  let dir = way === "up" ? [0, 0, 1] : null;
  if (way === "one") { const r = yield { kind: "point3d", msg: "Doku verilecek yüze tıklayın" }; if (r.type !== "point3d" || !r.n) return; dir = r.n; }
  work(id, "texture", { kind, step, h, ...(dir ? { dir } : {}) }, "Doku verildi");
}, { alias: ["MESHDOKU", "3DTEXTURE"], mode: "3d" });

function* cutPlane(msg) {
  const q = yield* pick(msg, ["plane"], { fresh: true });
  if (!q) return null;
  const d = yield* number("Düzlemden uzaklık", 0);
  const { ref } = q, F = q.frame || (ref.std ? STD_FRAMES[ref.std] : getState().frames[ref.plane]);
  if (d == null || !F) return null;
  q.frame = { ...F, o: F.o.map((v, i) => v + F.n[i] * (q.frame ? 0 : ref.d || 0)) };
  return { ref: d ? { ...ref, d: (ref.d || 0) + d } : ref, frame: { ...q.frame, o: q.frame.o.map((v, i) => v + q.frame.n[i] * d) } };
}
register("MESHCUT", function* () {
  const id = yield* oneMesh("Kesilecek mesh'i seçin");
  const q = id && (yield* cutPlane("Kesen düzlemi veya düz yüzü seçin"));
  const keep = q && (yield* choose("Kalan taraf", [["O", "Düzlemin önü (ok yönü)", 0], ["A", "Düzlemin arkası", 1], ["I", "İkisi de", 2]]));
  if (keep == null) return;
  const f = meshOf(id);
  if (keep < 2) return void work(id, "cut", { frame: q.frame, flip: keep }, "Mesh kesildi");
  ask("cut", { positions: f.params.positions, params: { frame: q.frame, flip: 1 } }).then(async (r) => {
    if (r && (await work(id, "cut", { frame: q.frame, flip: 0 }, "Mesh kesildi"))) addFeature("mesh", { positions: r.positions, format: "MESH", triangles: r.info.triangles }, freeName(f.name));
  });
}, { alias: ["MESHKES", "SPLITMESH"], mode: "3d" });
register("MESHSECTION", function* () {
  const id = yield* oneMesh("Kesiti alınacak mesh'i seçin");
  const q = id && (yield* cutPlane("Kesit düzlemini seçin"));
  const tol = q && (yield* number("Çizgilerin en çok sapması (mm)", 0.05));
  if (!(tol > 0)) return;
  ask("section", { positions: meshOf(id).params.positions, params: { frame: q.frame, tol } }).then((r) => {
    if (!r) return;
    const f = addFeature("sketch", { plane: q.ref, ents: r.lines.map((l) => ({ id: uid(), type: "polyline", layer: "0", color: "BYLAYER", pts: l.pts, closed: l.closed })) }, freeName("MeshKesiti"));
    log(`Kesit taslak oldu: ${r.lines.length} çizgi. Üzerine ölçülü çizip katı yapabilirsiniz`, "result");
    openSketch(f.id);
  });
}, { alias: ["MESHKESIT"], mode: "3d" });
register("MESHSOLID", function* () {
  const id = yield* oneMesh("Katıya çevrilecek mesh'i seçin");
  if (!id) return;
  const angle = yield* number("Aralarındaki açı bundan küçük olan üçgenler tek düz yüz olsun°", 0.5);
  if (!(angle > 0)) return;
  const f = meshOf(id), P = f.params.positions;
  if (P.length / 9 > 3000) log("Büyük mesh; bu işlem bir dakikayı bulabilir...");
  ask("solid", { positions: P, params: { angle } }).then((r) => {
    if (!r) return;
    commit((d) => ({ ...d, features: d.features.map((q) => (q.id === id ? { ...q, id: uid("f"), type: "imported", name: freeName(f.name), params: { brep: r.brep, format: "MESH" } } : q)) }));
    log(r.closed ? `Mesh katı gövde oldu: ${r.faces} yüz. Artık bütün katı araçları çalışır` : `Mesh yüzey oldu (${r.faces} yüz), çünkü kapalı değil. Geri alıp önce MESHONAR kullanın`, r.closed ? "result" : "warn");
  });
}, { alias: ["MESHKATI", "MESHTOSOLID", "KATIYACEVIR"], mode: "3d" });
register("MESHSCALE", function* () {
  const id = yield* oneMesh("Ölçeklenecek mesh'i seçin");
  const k = id && (yield* number("Katsayı (inç dosyası için 25,4; metre için 1000)", 25.4));
  if (k > 0) { moveMesh(id, (p) => p.map((v) => v * k)); log(`Mesh ${fmt(k)} katına ölçeklendi`, "result"); }
}, { alias: ["MESHOLCEK"], mode: "3d" });
register("MESHMERGE", () => {
  const L = meshList();
  if (L.length < 2) return log("Birleştirmek için en az iki mesh gerekli", "err");
  const own = new Set(L.map((f) => f.id)), positions = L.flatMap((f) => f.params.positions);
  setFeatures((F) => F.filter((f) => f.id === L[0].id || !own.has(f.id)).map((f) => (f.id === L[0].id ? { ...f, params: { ...f.params, positions, triangles: positions.length / 9 } } : f)));
  log(`${L.length} mesh tek mesh oldu`, "result");
}, { alias: ["MESHBIRLESTIR"], mode: "3d" });
register("MESHPARTS", function* () {
  const id = yield* oneMesh("Parçalarına ayrılacak mesh'i seçin");
  if (id) ask("parts", { positions: meshOf(id).params.positions }).then((r) => {
    if (!r) return;
    if (r.parts.length < 2) return log("Bu mesh tek parça", "warn");
    const f = meshOf(id);
    commit((d) => ({ ...d, features: d.features.flatMap((q) => (q.id === id ? r.parts.map((positions, i) => ({ ...f, id: i ? uid("f") : id, name: i ? `${f.name}_${i + 1}` : f.name, params: { ...f.params, positions, triangles: positions.length / 9 } })) : [q])) }));
    log(`Mesh ${r.parts.length} parçaya ayrıldı`, "result");
  });
}, { alias: ["MESHAYIR"], mode: "3d" });
