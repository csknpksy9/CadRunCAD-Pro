// Sketches on planes and faces, and the features made from them.
import axios from "axios";
import { register, fits } from "./engine";
import { getState, setState, commit, goSpace, log, runtime } from "./store";
import { faceOf } from "./pmi";
import { uid } from "./geom";
import { addFeature, extrudeDrawing, revolveDrawing } from "./commands3d";
import { makeCon } from "./constrain";
import { CURVES, SOLID, screwed } from "./featuredefs";
import { CONSTRUCTION, areasOf, mended, extEntity, fromFrame, sketchLines, pointIn, isGuide, needs, payload, sameRef, sketchData, STD_FRAMES, toFrame } from "./solid";
import { sketchOf } from "./spaces";
import { API } from "./io";

const doc = () => getState().doc;
const inSketch = () => (doc().space?.kind === "sketch" ? doc().space.id : null);

export function* number(msg, def) {
  const r = yield { kind: "number", msg: `${msg} <${def}>` };
  return r.type === "number" ? r.v : r.type === "enter" ? def : null;
}
// A menu by letter; the first one is what Enter gives
export function* choose(msg, opts) {
  const r = yield { kind: "text", msg: `${msg} [${opts.map(([k, l]) => `${k}: ${l}`).join(" / ")}] <${opts[0][0]}>` };
  if (r.type === "cancel") return null;
  const t = (r.s || "").trim().toLocaleUpperCase("tr"), o = t ? opts.find(([k, l]) => k === t || l.toLocaleUpperCase("tr").startsWith(t)) : opts[0];
  if (!o) log(`"${t}" seçeneklerde yok`, "err");
  return o ? o[2] : null;
}
// One or several things of the model
export function* pick(msg, accept, o = {}) {
  const r = yield { kind: "pick", msg, accept, ...o };
  if (r.type === "keyword") return r.key;
  if (r.type !== "pick" || !r.picks.length) return null;
  return o.multi ? r.picks : r.picks[0];
}

// ---------- sketches ----------
function setLayers(d) {
  return d.layers.some((l) => l.name === CONSTRUCTION) ? d.layers : [...d.layers, { name: CONSTRUCTION, color: "#64d2ff", ltype: "Dashed", on: true, locked: false, lw: 0.25 }];
}
const ORIGIN = (id) => ({ id, type: "point", layer: CONSTRUCTION, color: "#ff9f0a", p: [0, 0], org: true });

// Where a plane or a flat face lies, as far as it is known here
const planeFrame = (r) => (r?.std ? { ...STD_FRAMES[r.std], o: fromFrame(STD_FRAMES[r.std], 0, 0, +r.d || 0) } : r?.plane ? getState().frames[r.plane] : r?.f ? getState().bodies.map((b) => faceOf(b, r)?.fr).find(Boolean) : null);
export function openSketch(id) {
  const s = sketchOf(doc(), id);
  if (!s) return log("Taslak bulunamadı", "err");
  const F = getState().mode === "3d" && (getState().frames[id] || planeFrame(s.params.plane)), turn = F && runtime.view3d?.square;
  setState({ selectedFeature: id, pick3d: [], edit3d: null, ribbon: "taslak", ghost: null });
  goSpace({ kind: "sketch", id });
  if (turn) turn(F);
  if (!doc().entities.some((e) => !e.org)) setState({ zoomFit2d: Date.now() });
  log(`${s.name} düzenleniyor. Bitince "Taslağı bitir".`);
  loadGhost(id);
}
// The model as it is before the sketch, seen straight onto its plane
async function loadGhost(id) {
  const s = sketchOf(doc(), id), before = payload(doc(), { upTo: id });
  try {
    const { data } = await axios.post(`${API}/cad/build`, { features: [...before, { id, type: "sketch", params: { plane: payload({ ...doc(), rollback: null }).find((f) => f.id === id)?.params.plane || s.params.plane } }] });
    const F = data.frames[id];
    if (inSketch() !== id) return;
    if (!F) return log(data.errors.find((e) => e.id === id)?.message || "Taslak düzlemi bulunamadı", "err");
    const edges = data.bodies.flatMap((b) => b.edgeGroups.map((g) => {
      const pts = [];
      for (let i = g.s; i < g.s + g.c; i++) { if (i === g.s) pts.push(toFrame(F, b.edges.slice(i * 6, i * 6 + 3))); pts.push(toFrame(F, b.edges.slice(i * 6 + 3, i * 6 + 6))); }
      return { ref: { e: g.e, i: g.i, n: g.n, p: g.p }, on: pts.every((p) => Math.abs(p[2]) < 1e-4), pts: pts.map((p) => [p[0], p[1]]) };
    }));
    setState({ ghost: { id, frame: F, edges, bodies: data.bodies } });
    if (doc().entities.length < 2 && edges.length) setState({ zoomFit2d: Date.now() });
  } catch (e) { log(`Model kenarları alınamadı: ${e.message}`, "warn"); }
}
export function closeSketch() {
  const id = inSketch();
  if (!id) return null;
  goSpace(null);
  setState({ mode: "3d", ribbon: "3b", selectedFeature: id, ghost: null, prompt: null });
  return id;
}

register("SKETCH3D", function* () {
  closeSketch();
  const q = yield* pick("Taslağın çizileceği düzlemi veya düz yüzü seçin", ["plane"]);
  if (!q) return;
  newSketch(q.ref);
}, { alias: ["TASLAK", "SK"] });
export function newSketch(plane) {
  const org = uid("o"), f = addFeature("sketch", { plane, ents: [ORIGIN(org)] });
  setState((s) => ({ doc: { ...s.doc, layers: setLayers(s.doc), currentLayer: s.doc.currentLayer === CONSTRUCTION ? "0" : s.doc.currentLayer, cons: [...(s.doc.cons || []), { id: uid("k"), k: "fix", a: [[org, "p"]], v: [0, 0] }] } }));
  openSketch(f.id);
  return f.id;
}
// The flat face or plane that is selected and nothing else
const chosenPlane = () => { const L = getState().pick3d; return getState().mode === "3d" && L.length === 1 && fits(L[0], ["plane"]) ? L[0].ref : null; };
const SHAPES = new Set(["LINE", "PLINE", "CIRCLE", "ARC", "RECTANG", "POLYGON", "ELLIPSE", "SPLINE", "POINT", "TEXT", "DONUT"]);
runtime.drawOn = (name) => { const plane = SHAPES.has(name) && chosenPlane(); if (plane) newSketch(plane); };
register("SKETCHEDIT", function* () {
  const f = sketchOf(doc(), getState().selectedFeature), own = !f && needsSketch(getState().selectedFeature);
  if (f || own) return openSketch(f?.id || own);
  const q = yield* pick("Düzenlenecek taslağı seçin", ["sketch"]);
  if (q) openSketch(q.ref.sketch);
}, { alias: ["TASLAKDUZENLE"] });
const needsSketch = (id) => { const f = doc().features.find((x) => x.id === id); return f && needs(f, doc().features).find((n) => sketchOf(doc(), n)); };
register("SKETCHCLOSE", () => { if (!closeSketch()) log("Açık bir taslak yok", "warn"); }, { alias: ["TASLAKBITIR", "SKETCHEXIT"] });
register("CONSTRUCTION", function* () {
  const r = yield { kind: "select", msg: "Konstrüksiyon çizgisi olacak (veya olmaktan çıkacak) nesneleri seçin" };
  if (r.type !== "select" || !r.ids.length) return;
  const own = new Set(r.ids), on = doc().entities.some((e) => own.has(e.id) && !isGuide(e));
  commit((d) => ({ ...d, layers: setLayers(d), entities: d.entities.map((e) => (own.has(e.id) && !e.org ? { ...e, layer: on ? CONSTRUCTION : "0" } : e)) }));
  setState({ selection: [] });
  log(on ? "Seçilenler konstrüksiyon çizgisi oldu: profile girmez, eksen olarak kullanılabilir" : "Seçilenler profile girecek", "result");
}, { alias: ["KONSTRUKSIYON"] });

// Model edges as sketch objects that keep following the model
register("CONVERTEDGES", function* () {
  const id = inSketch();
  if (!id) return log("Önce bir taslak açın", "err");
  if (!getState().ghost?.edges.length) return log("Bu taslaktan önce modelde kenar yok", "warn");
  const refs = [], plane = sketchOf(doc(), id).params.plane, opts = plane.f ? [{ key: "Y", label: "Yüzün bütün kenarları" }] : [];
  for (;;) {
    const r = yield { kind: "ghost", msg: refs.length ? `${refs.length} kenar. Sonraki kenar (bitirmek için Enter)` : "Taslağa alınacak model kenarını seçin", options: refs.length ? [] : opts };
    if (r.type === "keyword") { refs.push(plane); break; }
    if (r.type !== "ghost") break;
    const k = JSON.stringify(r.ref.e) + r.ref.i;
    if (!refs.some((q) => JSON.stringify(q.e) + q.i === k)) refs.push(r.ref);
    setState({ ghostSel: [...refs] });
  }
  setState({ ghostSel: null });
  if (!refs.length) return;
  axios.post(`${API}/cad/project`, { features: payload(doc(), { upTo: id }), plane: payload({ ...doc(), rollback: null }).find((f) => f.id === id).params.plane, refs }).then(({ data }) => {
    if (inSketch() !== id) return;
    commit((d) => {
      const born = data.map(({ ref, ...c }) => extEntity(c, { id: uid(), layer: "0", color: "#bf8cff", xr: ref })), entities = [...d.entities, ...born];
      return { ...d, entities, cons: [...(d.cons || []), ...born.map((e) => makeCon("fix", [[e.id, "e"]], entities)).filter((c) => typeof c !== "string")] };
    });
    log(`${data.length} kenar taslağa alındı; model değişince onlar da değişir`, "result");
  }).catch((e) => log(`Kenarlar alınamadı: ${e.response?.data?.detail || e.message}`, "err"));
}, { alias: ["KENARAL", "PROJECTEDGES"] });

// ---------- features from sketches ----------
const sketches = () => doc().features.filter((f) => f.type === "sketch");
const unused = () => { const F = doc().features; return sketches().filter((s) => !F.some((f) => f.id !== s.id && needs(f, F).includes(s.id))); };
// The sketch to use: the open one, the selected one, the only free one, or the one picked. "2D": shapes of the drawing
export function* chooseSketch(msg, drawing) {
  if (inSketch() && !doc().entities.some((e) => !e.org && !isGuide(e))) { log("Bu taslak boş. Önce kapalı bir şekil çizin, sonra bu komutu yeniden verin.", "warn"); return null; }
  const open = closeSketch();
  if (open) return open;
  const sel = sketchOf(doc(), getState().selectedFeature), free = unused(), plane = chosenPlane();
  if (sel && !getState().selection.length) return sel.id;
  if (plane) { // a face is selected: the profile is the one drawn on it, or one to be drawn now
    const own = free.filter((f) => sameRef(f.params.plane, plane));
    return own.length ? own[own.length - 1].id : drawFirst(plane);
  }
  if (drawing && (getState().selection.length || !sketches().length)) return "2D";
  if (free.length === 1) return free[0].id;
  if (!free.length) msg += ". Yeni bölüm için düz bir yüze veya düzleme tıklayın";
  const q = yield* pick(msg, free.length ? ["sketch"] : ["sketch", "plane"], drawing ? { options: [{ key: "2", label: "2B çizimden" }] } : {});
  return q === "2" ? "2D" : q?.ref?.sketch || (q ? drawFirst(q.ref) : null);
}
function drawFirst(plane) {
  newSketch(plane);
  log("Bu yüzeyde yeni bir taslak açıldı. Şekli çizin, sonra komutu yeniden verin.", "result");
  return null;
}
const hasBodies = () => getState().bodies.length > 0;
export const curvesIn = (id) => { if (!sketchOf(doc(), id)) return getState().paths[id] || []; const d = sketchData(sketchOf(doc(), id).params.ents || []); return [...d.curves, ...d.texts]; };
// Corners of a profile that nearly meet are brought together before it is used
export function shutGaps(id) {
  const f = sketchOf(doc(), id), m = f?.params.ents && mended(f.params.ents);
  if (!m) return;
  commit((d) => ({ ...d, cons: [...(d.cons || []), ...m.cons], features: d.features.map((x) => (x.id === id ? { ...x, params: { ...x.params, ents: m.ents } } : x)) }));
  log(`${f.name}: uçlar arasındaki en çok ${m.gap < 0.01 ? "0.01" : +m.gap.toFixed(2)} mm boşluk kapatıldı. İstemiyorsanız geri alın (U).`, "warn");
}
const closed = (id) => {
  shutGaps(id);
  if (curvesIn(id).length) return true;
  log("Bu taslakta profil yok; kapalı bir şekil çizin", "err");
  return false;
};
// Which areas of a sketch to use: the server finds them, also between curves that cross
function loadCells(id) {
  setState({ cells: { id, list: [] } });
  axios.post(`${API}/cad/areas`, { features: payload({ ...doc(), rollback: null }), sketch: id }).then(({ data }) => {
    if (getState().cells?.id !== id) return;
    // areas chosen before may be given by another point of the same area
    const own = (a) => data.find((c) => pointIn(c, a))?.p || a;
    setState((st) => ({ cells: { id, list: data }, pick3d: st.pick3d.map((q) => (q.ref.area ? { ...q, ref: { area: own(q.ref.area) } } : q)) }));
    if (!data.length) log("Bu taslakta kapalı bölge yok", "err");
  }).catch((e) => log(`Bölgeler bulunamadı: ${e.response?.data?.detail || e.message}`, "err"));
}
function* pickAreas(id, now = []) {
  loadCells(id);
  const L = yield* pick("Kullanılacak bölgelere tıklayın, sonra Enter", ["area"], { fresh: true, multi: true, start: now.map((area) => ({ ref: { area } })) });
  setState({ cells: null });
  return L && L.map((q) => q.ref.area);
}
// Where a size can be pulled with the mouse: from the middle of a sketch, along its normal
function pullFrom(id) {
  const F = getState().frames[id], ents = sketchOf(doc(), id).params.ents, P = sketchLines(ents).filter((q) => !q.guide).flatMap((q) => q.pts);
  if (!F || !P.length) return null;
  const lo = [0, 1].map((k) => Math.min(...P.map((p) => p[k]))), hi = [0, 1].map((k) => Math.max(...P.map((p) => p[k])));
  return { p: fromFrame(F, (lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2), n: F.n, lines: sketchLines(ents).filter((q) => !q.guide).map((q) => q.pts.map((p) => fromFrame(F, p[0], p[1]))) };
}
const extrude = (op) => function* () {
  const s = yield* chooseSketch(op === "cut" ? "Kesilecek profilin taslağını seçin" : "Yükseltilecek taslağı seçin", op === "add");
  if (!s) return;
  if (s === "2D") { yield* extrudeDrawing(); return; }
  if (!closed(s)) return;
  const more = {};
  if (!areasOf(sketchOf(doc(), s).params.ents).length && !sketchData(sketchOf(doc(), s).params.ents).texts.length) { // an open line: a wall is raised on it
    const t = yield* number("Taslak kapalı değil; duvar kalınlığı", 2);
    if (!(t > 0)) return;
    more.thin = t;
  }
  let r;
  for (;;) {
    r = yield { kind: "number", msg: op === "cut" ? "Kesme derinliği <boydan boya>" : "Yükseklik (fareyle çekin veya yazın) <20>", drag: op === "cut" ? null : pullFrom(s), options: [...(op === "cut" ? [] : [{ key: "O", label: "Ortadan iki yana" }]), ...(more.thin ? [] : [{ key: "B", label: "Bölge seç" }])] };
    if (r.type !== "keyword" || r.key !== "B") break;
    const areas = yield* pickAreas(s, more.areas);
    if (areas) more.areas = areas;
  }
  if (r.type === "cancel") return;
  let end = "blind", h = 20;
  if (r.type === "number") h = r.v;
  else if (r.type === "keyword") { end = "sym"; h = (yield* number("Toplam boy", 20)) ?? 20; } else if (op === "cut") end = "all";
  if (!h) return log("Boy sıfır olamaz", "err");
  addFeature("extrude", { sketch: s, op, end, h: Math.abs(h), flip: h < 0 ? 1 : 0, ...more }, name(op === "cut" ? "Kesme" : "Extrude"));
};
// Name with the next free number
export const freeName = (base) => name(base);
const name = (base) => { let n = 1; while (doc().features.some((f) => f.name === `${base}${n}`)) n++; return `${base}${n}`; };
register("EXTRUDE", extrude("add"), { alias: ["EXT", "UZATMA", "PRESSPULL", "BOSS"] });
register("EXTRUDECUT", extrude("cut"), { alias: ["CUT3D", "KES3B", "POCKET"] });
// What to turn around: undefined when the sketch has one axis line of its own, null when nothing was picked
export function* pickAxis(s) {
  if (sketchData(sketchOf(doc(), s).params.ents).axes.length === 1) return undefined;
  return (yield* pick("Dönme eksenini seçin: taslak çizgisi, kenar veya eksen", ["axis"], { fresh: true }))?.ref || null;
}
const revolve = (op) => function* () {
  const s = yield* chooseSketch("Döndürülecek taslağı seçin", op === "add");
  if (!s) return;
  if (s === "2D") { yield* revolveDrawing(); return; }
  if (!closed(s)) return;
  const axis = yield* pickAxis(s);
  if (axis === null) return;
  const angle = yield* number("Dönme açısı°", 360);
  if (angle == null) return;
  addFeature("revolve", { sketch: s, op, angle: Math.abs(angle) || 360, flip: angle < 0 ? 1 : 0, ...(axis ? { axis } : {}) }, name(op === "cut" ? "DönelKesme" : "Revolve"));
};
register("REVOLVE", revolve("add"), { alias: ["REV", "DONEL"] });
register("REVOLVECUT", revolve("cut"), { alias: ["DONELKES"] });
const sweep = (op) => function* () {
  closeSketch();
  const a = yield* pick("Süpürülecek profilin taslağını seçin", ["sketch"], { options: [{ key: "D", label: "Daire profil (çubuk veya boru)" }] });
  if (!a) return;
  const round = a === "D";
  const b = yield* pick("Yolu seçin: bir taslak, helis veya model kenarları (kenarlardan sonra Enter)", ["path", "edge"], { fresh: true, multi: true });
  if (!b) return;
  const path = b.find((q) => q.ref.sketch), way = path ? { path: path.ref.sketch } : { refs: b.map((q) => q.ref) }, title = name({ cut: "SüpürerekKesme", surf: "SüpürmeYüzey" }[op] || "Süpürme");
  if (round) {
    const d = yield* number("Dış çap", 10);
    if (!(d > 0)) return;
    const wall = yield* number("Boru et kalınlığı (0: dolu)", 0);
    if (wall != null) addFeature("sweep", { round: 1, d, wall, op, ...way }, title);
    return;
  }
  shutGaps(a.ref.sketch);
  if (path?.ref.sketch === a.ref.sketch) return log("Yol, profilden ayrı bir taslak olmalı", "err");
  addFeature("sweep", { sketch: a.ref.sketch, op, ...way }, title);
};
register("SWEEP", sweep("add"), { alias: ["SUPUR"] });
register("SURFSWEEP", sweep("surf"), { alias: ["SUPURYUZEY"] });
register("SWEEPCUT", sweep("cut"), { alias: ["SUPURKES"] });
const loft = (op) => function* () {
  closeSketch();
  const L = yield* pick("Kesit taslaklarını sırayla seçin, sonra Enter", ["sketch"], { multi: true });
  if (!L) return;
  if (L.length < 2) return log("Loft için en az iki taslak seçin", "err");
  const ids = L.map((q) => q.ref.sketch);
  ids.forEach(shutGaps);
  let guides = [];
  if (doc().features.some((f) => (f.type === "sketch" || CURVES.has(f.type)) && !ids.includes(f.id))) { // another sketch may lead the sides
    const r = yield { kind: "pick", msg: "Kılavuz eğri taslaklarını seçin, sonra Enter <kılavuzsuz>", accept: ["path"], multi: true, fresh: true };
    if (r.type === "cancel") return;
    guides = (r.picks || []).map((q) => q.ref.sketch).filter((g) => !ids.includes(g));
  }
  addFeature("loft", { sketches: ids, ...(guides.length ? { guides } : {}), op }, name({ cut: "LoftKesme", surf: "LoftYüzey" }[op] || "Loft"));
};
register("LOFT", loft("add"), {});
register("SURFLOFT", loft("surf"), { alias: ["LOFTYUZEY"] });
register("LOFTCUT", loft("cut"), { alias: ["LOFTKES"] });
register("RIB", function* () {
  const s = yield* chooseSketch("Nervürün çizgisi olan taslağı seçin");
  if (!s || !curvesIn(s).length) return s && log("Taslağa nervürün üst kenarı olacak açık bir çizgi çizin", "err");
  const t = yield* number("Nervür kalınlığı", 5);
  if (t > 0) addFeature("rib", { sketch: s, t });
}, { alias: ["NERVUR"] });
const coil = function* () {
  const b = yield* pick("Helisin başlayacağı düzlemi veya düz yüzü seçin", ["plane"]);
  if (!b) return null;
  const at = b.ref.f && b.p ? toFrame(b.frame, b.p).map((v) => +v.toFixed(2)) : [0, 0];
  const r = yield* number("Yarıçap", 10);
  if (!(r > 0)) return null;
  const pitch = yield* number("Hatve (bir turda ilerleme)", 5);
  if (!(pitch > 0)) return null;
  const turns = yield* number("Tur sayısı", 5);
  return turns > 0 ? { base: b.ref, u: at[0], v: at[1], r, pitch, turns } : null;
};
register("HELIX", function* () { const p = yield* coil(); if (p) addFeature("helix", p); }, { alias: ["HELIS"], mode: "3d" });
register("SPRING", function* () {
  const p = yield* coil();
  if (!p) return;
  const d = yield* number("Tel çapı", 2);
  if (!(d > 0)) return;
  if (d >= p.pitch) return log("Tel çapı hatveden küçük olmalı; yoksa sarımlar iç içe girer", "err");
  const h = addFeature("helix", p);
  addFeature("sweep", { round: 1, d, wall: 0, op: "new", path: h.id }, name("Yay"));
}, { alias: ["SPIRALYAY"], mode: "3d" });

// ---------- features on the body ----------
const edgeFeature = (type, k, msg) => function* () {
  const L = yield* pick("Kenarları seçin (bir yüz, bütün kenarları demektir), sonra Enter", ["edge", "face"], { multi: true });
  if (!L) return;
  const v = yield* number(msg, 2);
  if (v == null) return;
  addFeature(type, { refs: L.map((q) => q.ref), [k]: v });
};
register("FILLETEDGE", edgeFeature("fillet", "r", "Kavis yarıçapı"), { alias: ["FILLET3D", "KAVIS3B"], mode: "3d" });
register("CHAMFEREDGE", edgeFeature("chamfer", "d", "Pah mesafesi"), { alias: ["CHAMFER3D", "PAH3B"], mode: "3d" });
register("SHELL", function* () {
  const L = yield* pick("Açık kalacak yüzleri seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  const t = yield* number("Et kalınlığı", 2);
  if (t != null) addFeature("shell", { refs: L.map((q) => q.ref), t });
}, { alias: ["KABUK"], mode: "3d" });
register("DRAFT", function* () {
  const n = yield* pick("Ölçüsü sabit kalacak düzlemi veya yüzü seçin", ["plane"]);
  if (!n) return;
  const L = yield* pick("Eğilecek yüzleri seçin, sonra Enter", ["face"], { multi: true, fresh: true });
  if (!L) return;
  const a = yield* number("Eğim açısı°", 3);
  if (a != null) addFeature("draft", { neutral: n.ref, refs: L.map((q) => q.ref), angle: Math.abs(a), flip: a < 0 ? 1 : 0 });
}, { alias: ["EGIM"], mode: "3d" });
// Where a hole or a stud goes: points of a sketch, or a place on a face
export function* holePlace(what) {
  const open = closeSketch(), sel = open || sketchOf(doc(), getState().selectedFeature)?.id;
  let where = null;
  if (sel && sketchData(sketchOf(doc(), sel).params.ents || []).points.length) where = { sketch: sel };
  while (!where) {
    const q = yield* pick(`${what} yerini düz bir yüzde tıklayın veya nokta çizili bir taslak seçin`, ["plane", "sketch"], { fresh: true });
    if (!q) return null;
    if (q.ref.sketch) where = { sketch: q.ref.sketch };
    else if (!q.ref.f) log("Orada modelin bir yüzü yok; bir yüze tıklayın", "warn");
    else { const [u, v] = toFrame(q.frame, q.p); where = { face: q.ref, u: +u.toFixed(2), v: +v.toFixed(2) }; }
  }
  return where;
}
register("HOLE", function* () {
  const where = yield* holePlace("Deliğin");
  if (!where) return;
  const r = yield { kind: "text", msg: "Delik çapı veya vida (örn. 10 ya da M8) <10>" };
  const t = (r.s || "").trim().toUpperCase().replace(",", "."), size = SOLID.hole.params.find((p) => p.k === "size").o.some((o) => o[0] && o[0] === t) ? t : "";
  if (r.type === "cancel" || (t && !size && !(+t > 0))) return t && log(`"${t}" anlaşılamadı`, "err");
  const kind = size ? yield* choose(`${size} için delik`, [["G", "Geçiş deliği", "simple"], ["K", "Kılavuz (diş dibi)", "tap"], ["S", "Silindirik havşa", "cbore"], ["H", "Konik havşa", "csink"]]) : "simple";
  if (kind) addFeature("hole", screwed({ ...where, kind, size, d: +t || 10, depth: 0 }));
}, { alias: ["DELIK"], mode: "3d" });

register("MOVEFACE", function* () {
  const L = yield* pick("İtilecek veya çekilecek yüzleri seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  const q = L[L.length - 1], n = q.nrm || q.frame?.n;
  const r = yield { kind: "number", msg: "Mesafe: fareyle çekip tıklayın veya yazın (eksi: içeri) <5>", drag: q.p && n ? { p: q.p, n, faces: L.map((x) => x.ref) } : null };
  const d = r.type === "number" ? r.v : r.type === "enter" ? 5 : 0;
  if (d) addFeature("moveface", { refs: L.map((x) => x.ref), d: Math.abs(d), flip: d < 0 ? 1 : 0 });
}, { alias: ["PUSHPULL", "YUZTASI", "ITCEK"], mode: "3d" });
register("DELETEFACE", function* () {
  const L = yield* pick("Silinecek yüzleri seçin (deliğin, çıkıntının veya kavisin bütün yüzleri), sonra Enter", ["face"], { multi: true });
  if (L) addFeature("delface", { refs: L.map((x) => x.ref) });
}, { alias: ["YUZSIL"], mode: "3d" });
export const oneBody = function* (msg) {
  const B = getState().bodies;
  if (B.length === 1) return B[0].id;
  const b = yield { kind: "body", msg };
  return b.type === "body" ? b.id : null;
};
register("SPLITBODY", function* () {
  const target = yield* oneBody("Bölünecek gövdeyi seçin");
  const p = target && (yield* pick("Bölen düzlemi veya düz yüzü seçin", ["plane"], { fresh: true }));
  if (p) addFeature("split", { target, about: p.ref, keep: "both" });
}, { alias: ["GOVDEBOL"], mode: "3d" });
register("SCALEBODY", function* () {
  const target = yield* oneBody("Ölçeklenecek gövdeyi seçin");
  const k = target && (yield* number("Katsayı", 2));
  if (k > 0) addFeature("scale", { target, k });
}, { alias: ["GOVDEOLCEK"], mode: "3d" });

// ---------- repeating ----------
const seedOk = ["extrude", "revolve", "sweep", "loft", "hole", "rib", "wrap", "boss", "stud", "advhole", "boundary", "box", "cylinder", "sphere", "cone", "torus", "wedge"];
export function* seeds() {
  const f = doc().features.find((x) => x.id === getState().selectedFeature);
  if (f && seedOk.includes(f.type)) { log(`Çoğaltılacak: ${f.name}`); return { feats: [f.id] }; }
  const L = yield* pick("Çoğaltılacak özellikleri modelde veya ağaçta seçin, sonra Enter", ["feature"], { multi: true, options: [{ key: "G", label: "Bütün gövde" }] });
  if (L === "G") { const b = yield { kind: "body", msg: "Gövdeyi seçin" }; return b.type === "body" ? { target: b.id } : null; }
  return L && { feats: L.map((q) => q.ref.feature) };
}
register("LINEARPATTERN", function* () {
  const s = yield* seeds();
  if (!s) return;
  const d = yield* pick("Yön: bir kenar, düz yüz veya eksen seçin", ["axis"], { fresh: true });
  if (!d) return;
  const n = yield* number("Adet (ilkiyle birlikte)", 3);
  if (n == null) return;
  const step = yield* number("Aralık", 20);
  if (step != null) addFeature("linear", { ...s, dir: d.ref, count: Math.round(n), step });
}, { alias: ["DOGRUSALDESEN"], mode: "3d" });
register("CIRCULARPATTERN", function* () {
  const s = yield* seeds();
  if (!s) return;
  const d = yield* pick("Eksen: silindirik yüz, daire kenarı, düz kenar veya eksen seçin", ["axis"], { fresh: true });
  if (!d) return;
  const n = yield* number("Adet (ilkiyle birlikte)", 6);
  if (n != null) addFeature("circular", { ...s, axis: d.ref, count: Math.round(n), angle: 360 });
}, { alias: ["DAIRESELDESEN"], mode: "3d" });
register("CURVEPATTERN", function* () {
  const s = yield* seeds();
  const b = s && (yield* pick("Kopyaların izleyeceği yolu seçin: taslak, helis veya model kenarları, sonra Enter", ["path", "edge"], { fresh: true, multi: true }));
  if (!b) return;
  const n = yield* number("Adet (ilkiyle birlikte)", 5), path = b.find((q) => q.ref.sketch);
  if (n != null) addFeature("curvepat", { ...s, ...(path ? { path: path.ref.sketch } : { refs: b.map((q) => q.ref) }), count: Math.round(n), even: 1 });
}, { alias: ["EGRIDESEN"], mode: "3d" });
register("POINTPATTERN", function* () {
  const s = yield* seeds();
  const b = s && (yield* pick("Kopyaların yerlerini noktalarla gösteren taslağı seçin", ["sketch"], { fresh: true }));
  if (b) addFeature("pointpat", { ...s, sketch: b.ref.sketch });
}, { alias: ["NOKTADESEN"], mode: "3d" });
register("MIRRORFEATURE", function* () {
  const s = yield* seeds();
  if (!s) return;
  const d = yield* pick("Ayna düzlemini veya yüzünü seçin", ["plane"], { fresh: true });
  if (d) addFeature("mirror", { ...s, about: d.ref });
}, { alias: ["AYNAOZELLIK"], mode: "3d" });

register("PLANE", function* () {
  const a = yield* pick("Dayanak düzlemi veya yüzü seçin", ["plane"], { options: [{ key: "O", label: "İki yüzün ortası" }, { key: "A", label: "Kenar etrafında açılı" }] });
  if (!a) return;
  if (a === "O" || a === "A") {
    const p = yield* pick(a === "O" ? "Birinci yüzü seçin" : "Dayanak düzlemi veya yüzü seçin", ["plane"], { fresh: true });
    const q = p && (yield* pick(a === "O" ? "İkinci yüzü seçin" : "Düzlemin döneceği kenarı seçin", [a === "O" ? "plane" : "axis"], { fresh: true }));
    if (!q) return;
    if (a === "O") return void addFeature("plane", { kind: "mid", base: p.ref, other: q.ref });
    const g = yield* number("Açı°", 45);
    if (g != null) addFeature("plane", { kind: "angle", base: p.ref, axis: q.ref, angle: g });
    return;
  }
  const d = yield* number("Uzaklık", 20);
  if (d != null) addFeature("plane", { kind: "offset", base: a.ref, d });
}, { alias: ["DUZLEM", "REFPLANE"], mode: "3d" });
register("SHOWPLANES", () => { setState((s) => ({ showPlanes: !s.showPlanes, mode: "3d" })); }, { alias: ["DUZLEMLER"] });

// Sizes of what is picked in the model
register("MEASURE3D", function* () {
  const L = yield* pick("Ölçülecek kenar veya yüzleri seçin, sonra Enter", ["edge", "face"], { multi: true });
  if (!L) return;
  const f = (v) => +v.toFixed(4);
  L.forEach((q) => log(q.ref.e ? `Kenar: uzunluk ${f(q.l)}${q.r ? `, yarıçap ${f(q.r)}` : ""}` : `Yüz: ${q.flat ? "düz" : q.round ? `silindirik${q.r ? `, çap ${f(2 * q.r)}` : ""}` : "eğri"}`, "result"));
  if (L.length === 2) {
    const [a, b] = L.map((q) => q.ref.p);
    log(`Orta noktaları arası: ${f(Math.hypot(...a.map((v, i) => v - b[i])))} (ΔX ${f(Math.abs(a[0] - b[0]))}, ΔY ${f(Math.abs(a[1] - b[1]))}, ΔZ ${f(Math.abs(a[2] - b[2]))})`, "result");
    const [m, n] = L.map((q) => q.frame?.n), k = m && n && m[0] * n[0] + m[1] * n[1] + m[2] * n[2];
    if (k != null) Math.abs(Math.abs(k) - 1) < 1e-6 ? log(`Paralel yüzler arası: ${f(Math.abs(L[0].frame.o.reduce((s, v, i) => s + (v - L[1].frame.o[i]) * m[i], 0)))}`, "result") : log(`Yüzler arası açı: ${f((Math.acos(Math.max(-1, Math.min(1, -k))) * 180) / Math.PI)}°`, "result");
  }
}, { alias: ["OLC3B"], mode: "3d" });

// Puts another pick into a parameter of an existing feature
export function* repick(f, def) {
  if (def.t === "areas") {
    const L = yield* pickAreas(f.params.sketch, f.params.areas);
    if (L) commit((d) => ({ ...d, features: d.features.map((x) => (x.id === f.id ? { ...x, params: { ...x.params, areas: L } } : x)) }));
    return setState({ selectedFeature: f.id, pick3d: [] });
  }
  const cur = f.params[def.k], wrap = (v) => ({ ref: def.id ? { sketch: v } : def.t === "feats" ? { feature: v } : v });
  const multi = def.t !== "ref";
  let L;
  setState({ before3d: f.id }); // the model as it is before this feature: an edge that it rounds can still be picked
  try { L = yield* pick(`${f.name} → ${def.l}: ${multi ? "seçin, sonra Enter" : "seçin"}`, def.acc, { fresh: true, multi, start: multi ? (cur || []).map(wrap) : [] }); } finally { setState({ before3d: null }); }
  if (!L) return;
  const plain = (q) => (def.id ? q.ref.sketch : def.t === "feats" ? q.ref.feature : q.ref), v = multi ? L.map(plain) : plain(L);
  commit((d) => ({ ...d, features: d.features.map((x) => (x.id === f.id ? { ...x, params: { ...x.params, [def.k]: v } } : x)) }));
  setState({ selectedFeature: f.id, pick3d: [] });
}
register("REPICK", function* () { const { repickFor } = getState(), f = repickFor && doc().features.find((x) => x.id === repickFor.id); if (f) yield* repick(f, repickFor.def); }, {});


// Cutting the picture open to look inside; the model itself is not changed
register("SECTION3D", function* () {
  if (getState().section) return setState({ section: null });
  const q = yield* pick("Kesit düzlemini veya düz yüzü seçin", ["plane"], { options: [{ key: "Y", label: "Ortadan, Ön Düzleme paralel" }] });
  if (!q) return;
  const B = getState().bodies, mid = [0, 1, 2].map((i) => (Math.min(...B.map((b) => b.bbox[i])) + Math.max(...B.map((b) => b.bbox[i + 3]))) / 2);
  if (!B.length) return log("Kesilecek gövde yok", "err");
  const F = q === "Y" ? { ...STD_FRAMES.XZ, o: mid } : q.frame || STD_FRAMES[q.ref.std] || getState().frames[q.ref.plane];
  setState({ section: { F, d: 0, flip: false }, pick3d: [] });
}, { alias: ["KESIT3B"], mode: "3d" });
