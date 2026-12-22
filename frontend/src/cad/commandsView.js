// Drawing views of the 3D model: base views, sections, details and their update.
import axios from "axios";
import { register } from "./engine";
import { getState, setState, setEntities, log } from "./store";
import { uid, add, sub, mul, dist, dot, norm, perp, gctx } from "./geom";
import { API } from "./io";
import { sheetOf } from "./sheet";
import { payload } from "./solid";
import { DIRS, arrange, viewEntities, sectionFrame, detailEntities } from "./views";

const doc = () => getState().doc;
const annoLayer = () => (doc().layers.find((l) => l.name === "Ölçü") ? "Ölçü" : "0");
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; });
function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
const sym = (e) => ({ id: uid(), type: "sym", anno: true, th: doc().settings.dimtxt, layer: annoLayer(), color: "BYLAYER", ...e });
const nextLetter = () => { const used = new Set(doc().entities.filter((e) => e.type === "sym" && ["cut", "detail"].includes(e.kind)).map((e) => e.letter)); return [..."ABCDEFGHJKLMNPRSTUVWXYZ"].find((c) => !used.has(c)) || "A"; };

async function project(views) {
  const features = payload(doc());
  if (!features.length) throw new Error("Önce 3B sekmesinde katı bir model oluşturun");
  try {
    const { data } = await axios.post(`${API}/cad/drawing`, { features, views });
    data.errors.filter((e) => !e.warn).forEach((e) => log(`Model özelliği atlandı: ${e.message}`, "warn"));
    return data.views;
  } catch (e) { throw new Error(e.response?.data?.detail || e.message); }
}
const label = (id, v, o, extra) => sym({ id, kind: "view", view: id, group: id, p: o, n: v.n, x: v.x, y: v.y, q: add(o, [(v.bbox[0] + v.bbox[2]) / 2, v.bbox[3] + 6 * gctx.anno]), ...extra });

register("VIEWBASE", function* () {
  const third = sheetOf(doc()).projection === 3;
  const o = yield { kind: "point", msg: `Ön görünüşün merkezi (${third ? "üçüncü" : "birinci"} açı izdüşümü)`, options: opts("T:Yalnız_ön") };
  const only = o.type === "keyword", at = only ? yield* pt("Ön görünüşün merkezi") : o.type === "point" ? o.p : null;
  if (!at) return;
  const names = only ? ["front"] : ["front", "top", third ? "right" : "left", "iso"];
  log("Görünüşler hesaplanıyor...");
  project(names.map((n) => ({ id: n, ...DIRS[n] }))).then((vs) => {
    const org = arrange(Object.fromEntries(vs.map((v) => [v.id, v.bbox])), at, 25 * gctx.anno, third), layers = doc().layers;
    const ents = vs.flatMap((v) => { const id = uid("v"); return [...viewEntities(id, v, org[v.id], layers, gctx.anno), label(id, v, org[v.id], { hidden: DIRS[v.id].hidden !== false })]; });
    setEntities((l) => [...l, ...ents]);
    setState({ zoomFit2d: Date.now(), mode: "2d" });
    log(`${vs.length} görünüş eklendi (${ents.length} nesne). Model değişince VIEWUPDATE çalıştırın.`, "result");
  }).catch((e) => log(`Görünüş alınamadı: ${e.message}`, "err"));
}, { alias: ["VIEW", "GORUNUS", "SOLVIEW", "FLATSHOT"] });

const viewAt = (p) => {
  const L = doc().entities.filter((e) => e.type === "sym" && e.kind === "view" && e.n);
  const near = (v) => Math.min(Infinity, ...doc().entities.filter((e) => e.view === v.id && e.type === "line").map((e) => dist(p, mul(add(e.p1, e.p2), 0.5))));
  return L.reduce((b, v) => (!b || near(v) < near(b) ? v : b), null);
};

register("SECTIONVIEW", function* () {
  const p = yield* pt("Kesit çizgisi başlangıcı (bir görünüşün üzerinde)");
  if (!p) return;
  const parent = viewAt(p);
  if (!parent) return log("Önce VIEWBASE ile 3B modelden görünüş oluşturun", "err");
  const letter = nextLetter();
  const q0 = yield* pt("Kesit çizgisi bitişi", { base: p, preview: (c) => [sym({ kind: "cut", letter, p, q: square(p, c) })] });
  if (!q0 || dist(p, q0) < 1e-6) return;
  const q = square(p, q0), n = perp(norm(sub(q, p))), flip = (c) => dot(sub(c, p), n) < 0;
  const at = yield* pt("Kesit görünüşün yeri (bakış yönü bu tarafa olur)", { preview: (c) => [sym({ kind: "cut", letter, p, q, flip: flip(c) })] });
  if (!at) return;
  const look = mul(n, flip(at) ? -1 : 1), f = sectionFrame(parent, p, q, look);
  log("Kesit hesaplanıyor...");
  project([{ id: "s", n: f.n, x: f.x, cut: f.cut, hidden: false }]).then(([v]) => {
    // aligned with the parent across the viewing direction, centred on the picked point along it
    const c = [(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], free = sub(at, c), o = f.upright ? [free[0], parent.p[1]] : [parent.p[0], free[1]], id = uid("v");
    setEntities((l) => [...l, sym({ kind: "cut", letter, p, q, flip: flip(at) }), ...viewEntities(id, v, o, doc().layers, gctx.anno), label(id, v, o, { label: `${letter}-${letter}`, cut: f.cut, hidden: false })]);
    log(`${letter}-${letter} kesiti eklendi`, "result");
  }).catch((e) => log(`Kesit alınamadı: ${e.message}`, "err"));
}, { alias: ["VIEWSECTION", "KESITGORUNUS"] });
// Cutting lines are horizontal or vertical unless clearly oblique.
function square(p, c) {
  const d = sub(c, p), k = 0.12;
  return Math.abs(d[1]) < k * Math.abs(d[0]) ? [c[0], p[1]] : Math.abs(d[0]) < k * Math.abs(d[1]) ? [p[0], c[1]] : c;
}

register("DETAILVIEW", function* () {
  const c = yield* pt("Detay dairesinin merkezi");
  if (!c) return;
  const letter = nextLetter();
  const r = yield { kind: "dist", msg: "Yarıçap", base: c, preview: (q) => [{ type: "circle", c, r: dist(c, q) }] };
  const R = r.type === "number" ? r.v : r.type === "point" ? dist(c, r.p) : 0;
  if (!(R > 0)) return;
  const s = yield { kind: "number", msg: "Büyütme <2>" }, k = s.type === "number" && s.v > 0 ? s.v : 2;
  const to = yield* pt("Detay görünüşün merkezi", { preview: (q) => [{ type: "circle", c: q, r: R * k }] });
  if (!to) return;
  const ents = detailEntities(doc().entities, c, R, k, to), id = ents[0]?.group;
  if (!ents.length) return log("Bu dairenin içinde çizim yok", "warn");
  setEntities((l) => [...l, sym({ kind: "detail", letter, p: c, r: R }), ...ents, { id: uid(), type: "circle", layer: annoLayer(), color: "BYLAYER", lw: 0.25, ltype: "Continuous", c: to, r: R * k, group: id, vs: k },
    sym({ kind: "view", label: letter, vs: k, p: to, q: add(to, [0, R * k + 3 * gctx.anno]), group: id })]);
  log(`${letter} detayı ${k} kat büyütüldü; üzerindeki ölçüler gerçek değeri yazar`, "result");
}, { alias: ["VIEWDETAIL", "DETAY"] });

register("VIEWUPDATE", () => {
  const vs = doc().entities.filter((e) => e.type === "sym" && e.kind === "view" && e.n);
  if (!vs.length) return log("Güncellenecek görünüş yok", "warn");
  project(vs.map((v) => ({ id: v.id, n: v.n, x: v.x, cut: v.cut, hidden: v.hidden }))).then((res) => {
    const map = new Map(res.map((v) => [v.id, v])), org = new Map(vs.map((v) => [v.id, v.p])), layers = doc().layers;
    const fresh = [...map].flatMap(([id, v]) => viewEntities(id, v, org.get(id), layers, gctx.anno));
    setEntities((l) => [...l.filter((e) => !(map.has(e.view) && e.type !== "sym")), ...fresh]);
    log(`${res.length} görünüş güncellendi`, "result");
  }).catch((e) => log(`Görünüşler güncellenemedi: ${e.message}`, "err"));
}, { alias: ["GORUNUSGUNCELLE"] });
