// Drawing views of the 3D model: base views, sections, details and their update.
import axios from "axios";
import { register } from "./engine";
import { getState, setState, setEntities, log, commit, goSpace, setSheet, subscribe } from "./store";
import { uid, add, sub, mul, dist, dot, norm, perp, gctx } from "./geom";
import { API } from "./io";
import { scaleLabel } from "./sheet";
import { enter, layoutSheet, layoutsOf, outOfSpace } from "./spaces";
import { fieldsOf } from "./titleblock";
import { closeParts, openPart } from "./parts";
import { payload } from "./solid";
import { facts, followed } from "./modeldata";
import { VIEW_NAMES, detailEntities, hasViews, renewViews, sectionFrame, viewDirs, viewEntities, viewNear, viewSym } from "./views";

const doc = () => getState().doc;
const annoLayer = () => (doc().layers.find((l) => l.name === "Ölçü") ? "Ölçü" : "0");
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; });
function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
const sym = (e) => ({ id: uid(), type: "sym", anno: true, th: doc().settings.dimtxt, layer: annoLayer(), color: "BYLAYER", ...e });
const nextLetter = () => { const used = new Set(doc().entities.filter((e) => e.type === "sym" && ["cut", "detail"].includes(e.kind)).map((e) => e.letter)); return [..."ABCDEFGHJKLMNPRSTUVWXYZ"].find((c) => !used.has(c)) || "A"; };

// What a view shows: everything, or only a part (part) or some features (feats) of the model
export const sourceOf = (v) => ({ ...(v.part ? { part: v.part } : {}), ...(v.feats ? { feats: v.feats } : {}) });
export function shownBy(d, { part, feats }) {
  if (part) return d.parts?.[part] ? payload(openPart(closeParts(outOfSpace(d)), part)) : [];
  const L = payload(closeParts(outOfSpace(d))); if (!feats) return L;
  const ids = new Set(feats), own = L.filter((f) => ids.has(f.id)), used = new Set(own.map((f) => f.params.part).filter(Boolean));
  return L.filter((f) => ids.has(f.id) || (f.type === "part" && used.has(f.id)));
}
export async function projectOne(features, views) {
  try {
    const { data } = await axios.post(`${API}/cad/drawing`, { features, views });
    data.errors.filter((e) => !e.warn).forEach((e) => log(`Model özelliği atlandı: ${e.message}`, "warn"));
    return data.views.map((v) => ({ ...v, bodies: data.bodies }));
  } catch (e) { throw new Error(e.response?.data?.detail || e.message); }
}
async function project(views) {
  const by = new Map(); views.forEach(({ part, feats, ...v }) => { const s = { part, feats }, k = JSON.stringify(s); if (!by.has(k)) by.set(k, { s, L: [] }); by.get(k).L.push(v); });
  const jobs = [...by.values()].map(({ s, L }) => ({ features: shownBy(doc(), s), L })).filter((j) => j.features.length);
  if (!jobs.length) throw new Error("Önce 3B sekmesinde katı bir model oluşturun");
  return (await Promise.all(jobs.map((j) => projectOne(j.features, j.L)))).flat();
}

// ---------- drawing sheets ----------
export const drawingsOf = (d) => layoutsOf(d).filter((l) => hasViews(d.space?.kind === "layout" && d.space.id === l.id ? d.entities : l.entities));
export const stampOf = (d, part) => { const s = JSON.stringify(shownBy(d, { part })); let h = 7; for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0; return `${s.length}:${h}`; };
export const newName = (d) => { const used = new Set(layoutsOf(d).map((l) => l.name)); let i = 1; while (used.has(`Resim${i}`)) i++; return `Resim${i}`; };
export const projectViews = (names, o) => { const D = viewDirs(o.front, o.turns); return project(names.map((n) => ({ id: n, ...(o.part ? { part: o.part } : {}), ...D[n], hidden: o.hidden && n !== "iso", smooth: o.smooth }))); };
// Puts a finished sheet into the drawing and opens it
export function openDrawing(layout) {
  setState({ mode: "2d", dialog: null });
  commit((d) => { const q = outOfSpace(d); return enter({ ...q, layouts: [...layoutsOf(q), { ...layout, model: stampOf(d, layout.part) }] }, { kind: "layout", id: layout.id }); });
  setState({ ribbon: "teknik", selection: [], zoomFit2d: Date.now() });
  log(`"${layout.name}" paftası hazır (ölçek ${scaleLabel(layout.sheet.scale)}). Ölçü, tolerans ve semboller Teknik Resim sekmesinde, antet için antete çift tıklayın.`, "result");
}
register("VIEWBASE", () => {
  if (!payload(doc()).length) { // a flat drawing has a sheet and a title block too
    log("3B model olmadığı için 2B çizimin sayfası ve anteti açıldı. Modelden görünüş çıkarmak için önce katı bir model oluşturun.", "warn");
    return setState({ dialog: "plot", mode: "2d" });
  }
  setState({ dialog: "drawing" });
}, { alias: ["GORUNUS", "SOLVIEW", "FLATSHOT", "TEKNIKRESIM", "DRAWING"] });
// The Teknik Resim tab: the last drawing of the model, or a new one
register("DRAWINGTAB", () => {
  const L = drawingsOf(doc()).filter((l) => l.part === doc().part);
  if (doc().space?.kind === "layout") return;
  if (L.length) goSpace({ kind: "layout", id: L[L.length - 1].id });
  else if (payload(doc()).length) setState({ dialog: "drawing" });
  else { const drawn = layoutsOf(doc()).filter((l) => l.entities?.length || doc().startAs === "sheet"); if (drawn.length) goSpace({ kind: "layout", id: drawn[drawn.length - 1].id }); }
}, {});

const onSheet = () => { if (doc().space?.kind === "layout" && hasViews(doc().entities)) return true; log("Bu komut 3B modelden yapılmış bir teknik resim paftasında çalışır. Önce VIEWBASE ile pafta oluşturun.", "err"); return false; };
register("VIEWADD", function* () {
  if (!onSheet()) return;
  const base = doc().entities.find((e) => e.kind === "view" && e.role === "front") || doc().entities.find((e) => e.kind === "view" && e.n);
  const r = yield { kind: "keyword", msg: "Eklenecek görünüş", options: opts("O:Ön U:Üst S:Sol G:Sağ A:Alt R:Arka I:İzometrik") };
  const role = { O: "front", U: "top", S: "left", G: "right", A: "bottom", R: "back", I: "iso" }[r.key];
  if (!role) return;
  const D = viewDirs([base.n, base.x])[role], flags = { hidden: role !== "iso" && base.hidden !== false, smooth: !!base.smooth, centers: base.centers !== false };
  const at = yield* pt(`${VIEW_NAMES[role]} görünüşün merkezi (ön görünüşle hizaya yaklaşınca hizalanır)`);
  if (!at) return;
  const space = doc().space.id;
  project([{ id: "v", ...D, hidden: flags.hidden, smooth: flags.smooth, ...sourceOf(base) }]).then(([v]) => {
    if (doc().space?.id !== space) return log("Görünüş eklenmedi: pafta kapatıldı", "warn");
    const k = base.k || 1, id = uid("v"), o = sub(at, mul([(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], k));
    if (role !== "iso") for (const i of [0, 1]) if (Math.abs(o[i] - base.p[i]) < 10 && Math.abs(o[1 - i] - base.p[1 - i]) > 10) o[i] = base.p[i];
    setEntities((l) => [...l, ...viewEntities(id, v, o, doc().layers, 1, k, flags.centers), sym(viewSym(id, v, o, 1, { k, role, ...flags, ...sourceOf(base) }))]);
    log(`${VIEW_NAMES[role]} görünüş eklendi`, "result");
  }).catch((e) => log(`Görünüş alınamadı: ${e.message}`, "err"));
}, { alias: ["GORUNUSEKLE"] });

const viewAt = (p) => viewNear(doc().entities.filter((e) => e.view), p, false)?.sym;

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
  project([{ id: "s", n: f.n, x: f.x, cut: f.cut, hidden: false, smooth: !!parent.smooth, ...sourceOf(parent) }]).then(([v]) => {
    // aligned with the parent across the viewing direction, centred on the picked point along it
    const k = parent.k || null, c = mul([(v.bbox[0] + v.bbox[2]) / 2, (v.bbox[1] + v.bbox[3]) / 2], k || 1), free = sub(at, c), o = f.upright ? [free[0], parent.p[1]] : [parent.p[0], free[1]], id = uid("v");
    setEntities((l) => [...l, sym({ kind: "cut", letter, p, q, flip: flip(at) }), ...viewEntities(id, v, o, doc().layers, gctx.anno, k, parent.centers !== false), sym(viewSym(id, v, o, gctx.anno, { label: `${letter}-${letter}`, cut: f.cut, hidden: false, ...sourceOf(parent), ...(k ? { k, smooth: !!parent.smooth, centers: parent.centers !== false } : {}) }))]);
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
  const ring = sym({ kind: "detail", letter, p: c, r: R }), base = viewAt(c)?.k || 1, ents = detailEntities(doc().entities, c, R, k, to), id = ents[0]?.group;
  if (!ents.length) return log("Bu dairenin içinde çizim yok", "warn");
  setEntities((l) => [...l, ring, ...ents, { id: uid(), type: "circle", layer: annoLayer(), color: "BYLAYER", lw: 0.25, ltype: "Continuous", c: to, r: R * k, group: id, vs: k * base, edge: true },
    sym({ kind: "view", label: letter, vs: k * base, times: k, of: ring.id, p: to, q: add(to, [0, R * k + 3 * gctx.anno]), group: id })]);
  log(`${letter} detayı ${k} kat büyütüldü; üzerindeki ölçüler gerçek değeri yazar`, "result");
}, { alias: ["VIEWDETAIL", "DETAY"] });

// The mass on a sheet that shows one part follows that part
function weighed(d, l, got) {
  const v = (l.mech || l.part) && l.entities.find((e) => e.kind === "view" && got.has(e.view)), mass = v && facts(d, got.get(v.view).bodies).mass;
  return mass ? { ...l.sheet, ...followed(l.sheet, { mass }) } : l.sheet;
}
// Takes every view of the model anew, on all sheets
async function renew() {
  const d = outOfSpace(doc()), places = [d.entities, ...layoutsOf(d).map((l) => l.entities || [])];
  const vs = places.flat().filter((e) => e.type === "sym" && e.kind === "view" && e.n);
  if (!vs.length) return 0;
  const got = new Map((await project(vs.map((v) => ({ id: v.view, n: v.n, x: v.x, cut: v.cut, hidden: v.hidden, smooth: !!v.smooth, ...(v.slice ? { slice: true } : {}), ...(v.whole ? { whole: v.whole } : {}), ...sourceOf(v) })))).map((v) => [v.id, v]));
  const stamps = new Map(); // one for each part that has sheets
  layoutsOf(d).forEach(({ part }) => stamps.has(part) || stamps.set(part, stampOf(d, part)));
  commit((now) => {
    const q = outOfSpace(now), anno = 1 / (q.sheet?.scale || 1);
    return enter({ ...q, entities: renewViews(q.entities, got, q.layers, anno), ...(q.layouts ? { layouts: q.layouts.map((l) => (hasViews(l.entities) ? { ...l, model: stamps.get(l.part), sheet: weighed(now, l, got), entities: renewViews(l.entities, got, q.layers, 1) } : l)) } : {}) }, now.space);
  });
  return got.size;
}
register("VIEWUPDATE", () => {
  renew().then((n) => (n ? log(`${n} görünüş güncellendi`, "result") : log("Güncellenecek görünüş yok", "warn"))).catch((e) => log(`Görünüşler güncellenemedi: ${e.message}`, "err"));
}, { alias: ["GORUNUSGUNCELLE"] });

// What the title block took from the model (material, mass, size) follows it
function follow(id, tell) {
  const { doc: d, bodies, building } = getState(), l = layoutsOf(d).find((x) => x.id === id);
  if (building || !l || l.mech || l.part !== d.part || d.space?.id !== id || !hasViews(d.entities) || !bodies.some((b) => b.solid)) return;
  const patch = followed({ ...d.sheet, ...l.sheet }, facts(d, bodies));
  if (!patch) return;
  setSheet(patch);
  const L = fieldsOf(layoutSheet(getState().doc)).filter(([k]) => patch[k]).map(([k, n]) => `${n}: ${patch[k]}`);
  if (tell && L.length) log(`Antete modelden yazıldı: ${L.join(", ")}`, "result");
}
// A sheet that is opened after the model changed takes its views anew by itself
let seen = null, built = null;
subscribe(() => {
  const d = doc(), id = d.space?.kind === "layout" ? d.space.id : null, { bodies } = getState();
  if (id && (id !== seen || bodies !== built)) { built = bodies; setTimeout(() => follow(id, true), 400); }
  if (id === seen) return;
  seen = id;
  if (!id || !hasViews(d.entities)) return;
  const l = layoutsOf(d).find((x) => x.id === id);
  setTimeout(() => {
    if (getState().doc.space?.id !== id) return;
    if (getState().ribbon !== "teknik") setState({ ribbon: "teknik" });
    if (l.model && l.model !== stampOf(doc(), l.part)) renew().then((n) => n && log("Model değişmiş, görünüşler yenilendi", "result")).catch((e) => log(`Görünüşler güncellenemedi: ${e.message}`, "err"));
  }, 0);
});
