// Layouts, viewports, views, zoom, user coordinate systems and object visibility.
import { idSet } from "./lookup";
import { register, ucs } from "./engine";
import { getState, setState, log, runtime, goSpace, commit } from "./store";
import { layoutsOf, layoutSheet, activeLayout, activeVp, modelEnts, patchVp, vpToPaper, vpToModel, autoViewport } from "./spaces";
import { uid, dist, ang, mid, bbox, boxOf, samplePts, transform, isClosed, fmt, deg, segs } from "./geom";
import { SCALES, scaleLabel, placement, sheetGeom } from "./sheet";
import { layerShown, layerOf } from "./store";
import { plot } from "./plot";
import { listCells } from "./sheetset";
import { doc, byId, setDoc, opts, pt, ptOr, sel, ent, txt, pick, yes, angle } from "./ask";

const rect = (a, b) => [a, [b[0], a[1]], b, [a[0], b[1]]];
const frame = (a) => ({ base: undefined, corner: true, preview: (c) => [{ type: "polyline", closed: true, pts: rect(a, c), ltype: "Dashed" }] });

// ---------- layouts ----------
const curLayout = () => activeLayout(doc()) || layoutsOf(doc())[0];
const nextName = () => { const used = new Set(layoutsOf(doc()).map((l) => l.name)); let i = 1; while (used.has(`Layout${i}`)) i++; return `Layout${i}`; };
const inLayouts = (fn) => { goSpace(null); setDoc((d) => ({ layouts: fn(layoutsOf(d)) })); };
register("LAYOUTNEW", function* () {
  const name = (yield* txt("Yeni paftanın adı", nextName()))?.trim();
  if (!name) return;
  if (layoutsOf(doc()).some((l) => l.name === name)) return log("Bu adda bir pafta var", "err");
  const id = uid("L"), scale = layoutSheet(doc()).scale;
  inLayouts((L) => [...L, { id, name, sheet: { scale } }]);
  goSpace({ kind: "layout", id });
  log(`"${name}" oluşturuldu. Kâğıt ve antet için PLOT, yeni görünüm penceresi için MVIEW yazın.`, "result");
}, { alias: ["YENIPAFTA"] });
register("LAYOUTCOPY", () => {
  const l = curLayout(), id = uid("L"), name = nextName();
  inLayouts((L) => { const src = L.find((x) => x.id === l.id); return [...L, { ...src, id, name, sheet: { ...src.sheet }, entities: src.entities?.map((e) => ({ ...e, id: uid() })) }]; });
  goSpace({ kind: "layout", id });
  log(`"${l.name}" paftası "${name}" olarak kopyalandı`, "result");
}, {});
register("LAYOUTRENAME", function* () {
  const l = curLayout(), name = (yield* txt("Paftanın yeni adı", l.name))?.trim();
  if (!name || name === l.name) return;
  if (layoutsOf(doc()).some((x) => x.name === name)) return log("Bu adda bir pafta var", "err");
  commit((d) => ({ ...d, layouts: layoutsOf(d).map((x) => (x.id === l.id ? { ...x, name } : x)) }));
}, {});
register("LAYOUTDELETE", function* () {
  const l = curLayout();
  if (layoutsOf(doc()).length < 2) return log("Son pafta silinemez", "err");
  if (yield* yes(`"${l.name}" paftası silinsin mi?`)) inLayouts((L) => { const rest = L.filter((x) => x.id !== l.id); return L[0].id === l.id ? [{ ...rest[0], sheet: undefined }, ...rest.slice(1)] : rest; });
}, {});
register("SHEETSET", () => setState({ dialog: "sheetset" }), { alias: ["SSM", "PAFTASETI", "NEWSHEETSET", "OPENSHEETSET"] });
register("SHEETLIST", function* () {
  const set = getState().sheetset;
  if (!set?.sheets.length) return log("Önce SHEETSET ile sete pafta ekleyin", "err");
  const cells = listCells(set), h = doc().settings.textH, make = (p) => ({ id: uid(), layer: doc().currentLayer, color: "BYLAYER", type: "table", anno: true, p, rows: cells.length, cols: 4, cw: 40, cws: [22, 80, 46, 32], rh: h * 2.8, h, cells });
  const p = yield* pt("Pafta listesinin sol üst köşesi", { preview: (c) => [make(c)] });
  if (p) commit((d) => ({ ...d, entities: [...d.entities, make(p)] }));
}, { alias: ["PAFTALISTESI"] });
register("PUBLISH", () => plot("PDF", true), { alias: ["YAYINLA", "BATCHPLOT"] });

// ---------- viewports ----------
const onPaper = () => {
  const s = doc().space;
  if (s?.kind !== "layout") goSpace({ kind: "layout", id: s?.kind === "vp" ? s.id : layoutsOf(doc())[0].id });
};
// A viewport that shows the whole model at the largest standard scale that fits it
const fitted = (p, w, h, scale) => {
  const d = doc(), P = modelEnts(d).filter((e) => !e.hid && layerShown(layerOf(d, e.layer)) && !["xline", "ray"].includes(e.type)).map(boxOf).flatMap((b) => [[b[0], b[1]], [b[2], b[3]]]), b = P.length ? bbox(P) : [0, 0, 100, 100];
  const need = Math.min(w / (b[2] - b[0] || 1), h / (b[3] - b[1] || 1));
  return { id: uid(), type: "viewport", layer: d.currentLayer, color: "BYLAYER", p, w, h, vc: [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], scale: scale || SCALES.find((s) => s <= need * 1.0001) || need };
};
// The first own viewport replaces the automatic one
const putVps = (...vps) => commit((d) => ({ ...d, entities: [...d.entities.filter((e) => !e.auto), ...vps] }));
const asVp = (id) => { const e = byId(id); if (e?.type === "viewport") return e; log("Bir görünüm penceresinin çerçevesini seçin", "err"); return null; };
function* pickVp(msg) {
  const a = activeVp(doc());
  if (a) return a;
  onPaper();
  const only = doc().entities.filter((e) => e.type === "viewport");
  if (only.length === 1) return only[0];
  const r = yield* ent(msg);
  return r ? asVp(r.id) : null;
}
const changeVp = (vp, patch) => commit((d) => (d.space?.kind === "vp" ? patchVp(d, patch) : { ...d, entities: d.entities.map((e) => (e.id === vp.id ? { ...e, auto: false, ...patch } : e)) }));
register("MVIEW", function* () {
  onPaper();
  const a = yield* ptOr("Pencerenin ilk köşesi", { options: "2:2_pencere 3:3_pencere 4:4_pencere P:Çokgen O:Nesne F:Sığdır" });
  if (a == null) return;
  if (Array.isArray(a)) {
    const b = yield* pt("Karşı köşe", frame(a));
    if (b && Math.abs(a[0] - b[0]) > 1 && Math.abs(a[1] - b[1]) > 1) { putVps(fitted(mid(a, b), Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]))); log("Ölçek için pencereye çift tıklayın ve alttan seçin veya VPSCALE yazın", "info"); }
    return;
  }
  if (a === "P" || a === "O") {
    let clip;
    if (a === "O") { const r = yield* ent("Kapalı bir çoklu çizgi, daire veya elips seçin"); if (!r?.e || !isClosed(r.e)) return log("Nesne kapalı olmalı", "err"); clip = samplePts(r.e).slice(0, -1); }
    else { clip = []; for (;;) { const p = yield* pt("Köşe (Enter ile bitir)", { base: clip[clip.length - 1], preview: (c) => (clip.length ? [{ type: "polyline", closed: true, pts: [...clip, c] }] : []) }); if (!p) break; clip.push(p); } if (clip.length < 3) return; }
    const b = bbox(clip);
    return putVps({ ...fitted([(b[0] + b[2]) / 2, (b[1] + b[3]) / 2], b[2] - b[0], b[3] - b[1]), clip });
  }
  const { area: r } = placement(doc(), layoutSheet(doc())), H = sheetGeom(layoutSheet(doc())).H, g = 4, n = a === "F" ? 1 : +a;
  const cells = n === 1 ? [[0, 0, 1, 1]] : n === 2 ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 1]] : n === 3 ? [[0, 0, 0.5, 1], [0.5, 0, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]] : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
  putVps(...cells.map(([x, y, w, h]) => fitted([r.x + (x + w / 2) * r.w, H - r.y - (y + h / 2) * r.h], w * r.w - g, h * r.h - g)));
}, { alias: ["MV", "GORUNUMPENCERESI"] });
register("VPSCALE", function* () {
  const vp = yield* pickVp("Pencerenin çerçevesini seçin");
  if (!vp) return;
  if (vp.locked) return log("Pencere kilitli (VPLOCK ile açın)", "warn");
  const t = (yield* txt("Ölçek (örn. 1:5 veya 2:1)", vp.scale >= 1 ? scaleLabel(vp.scale) : `1:${fmt(1 / vp.scale, 3)}`)) || "", m = t.replace(/,/g, ".").match(/^\s*([\d.]+)\s*(?:[:/]\s*([\d.]+))?\s*$/), s = m && +m[1] / (m[2] ? +m[2] : 1);
  s > 0 ? changeVp(vp, { scale: s }) : log("Ölçek anlaşılamadı", "err");
}, { alias: ["PENCEREOLCEGI"] });
register("VPLOCK", function* () { const vp = yield* pickVp("Kilitlenecek veya açılacak pencereyi seçin"); if (vp) { changeVp(vp, { locked: !vp.locked }); log(vp.locked ? "Pencerenin kilidi açıldı" : "Pencerenin ölçeği ve görünümü kilitlendi", "result"); } }, {});
register("VPONOFF", function* () { const vp = yield* pickVp("Açılacak veya kapatılacak pencereyi seçin"); if (vp) changeVp(vp, { on: vp.on === false }); }, {});
register("VPCLIP", function* () {
  onPaper();
  const r = yield* ent("Kırpılacak pencereyi seçin"), vp = r && asVp(r.id);
  if (!vp) return;
  const c = yield* ent("Kırpma sınırı olacak kapalı nesne (Enter: dikdörtgene dön)");
  if (!c) return changeVp(vp, { clip: undefined });
  if (!isClosed(c.e)) return log("Kırpma sınırı kapalı olmalı", "err");
  const clip = samplePts(c.e).slice(0, -1), b = bbox(clip), p = [(b[0] + b[2]) / 2, (b[1] + b[3]) / 2];
  commit((d) => ({ ...d, entities: d.entities.filter((e) => e.id !== c.id).map((e) => (e.id === vp.id ? { ...e, auto: false, clip, p, w: b[2] - b[0], h: b[3] - b[1], vc: vpToModel(vp, p) } : e)) }));
}, {});
register("MSPACE", function* () {
  if (doc().space?.kind === "vp") return;
  const vp = yield* pickVp("Açılacak pencereyi seçin");
  if (vp) goSpace({ kind: "vp", id: doc().space.id, vp: vp.id });
}, { alias: ["MS"] });
register("PSPACE", () => { if (doc().space?.kind === "vp") goSpace({ kind: "layout", id: doc().space.id }); else onPaper(); }, { alias: ["PS"] });
// Freezing layers in one viewport only
register("VPLAYER", function* () {
  const o = yield* pick("Bu pencerede", "F:Dondur T:Çöz L:Listele", "F"), vp = yield* pickVp("Pencereyi seçin");
  if (!vp) return;
  if (o === "L") return log(`Bu pencerede dondurulan katmanlar: ${(vp.frozen || []).join(", ") || "yok"}`, "result");
  const t = (yield* txt("Katman adları (virgülle)", o === "T" ? (vp.frozen || []).join(",") : undefined)) || "", names = t.split(",").map((x) => x.trim()).filter(Boolean), miss = names.filter((n) => !doc().layers.some((l) => l.name === n));
  if (miss.length) return log(`Katman bulunamadı: ${miss.join(", ")}`, "err");
  changeVp(vp, { frozen: o === "T" ? (vp.frozen || []).filter((n) => !names.includes(n)) : [...new Set([...(vp.frozen || []), ...names])] });
}, { alias: ["LAYVPI"] });
// Moves objects between the paper and the model so that they stay where they appear
register("CHSPACE", function* () {
  const s = doc().space;
  if (s?.kind !== "layout" && s?.kind !== "vp") return log("CHSPACE bir paftada çalışır", "err");
  const ids = yield* sel("Uzayı değiştirilecek nesneleri seçin");
  if (!ids) return;
  const vp = activeVp(doc()) || (yield* pickVp("Aktarılacağı pencereyi seçin"));
  if (!vp) return;
  const k = vp.scale, toPaper = s.kind === "vp", o = toPaper ? vpToPaper(vp, [0, 0]) : vpToModel(vp, [0, 0]), m = toPaper ? [k, 0, 0, k, ...o] : [1 / k, 0, 0, 1 / k, ...o];
  const moved = ids.map(byId).filter((e) => e.type !== "viewport").map((e) => { const n = transform(e, m); return e.anno ? { ...n, h: e.h, th: e.th, cw: e.cw, rh: e.rh, cws: e.cws, scale: e.scale } : n; }), gone = new Set(moved.map((e) => e.id)), rest = (l) => l.filter((e) => !gone.has(e.id));
  commit((d) => (toPaper
    ? { ...d, entities: rest(d.entities), layouts: d.layouts.map((l) => (l.id === s.id ? { ...l, entities: [...l.entities, ...moved] } : l)) }
    : { ...d, entities: rest(d.entities), model: [...d.model, ...moved] }));
  setState({ selection: [] });
  log(`${moved.length} nesne ${toPaper ? "kâğıda" : "modele"} aktarıldı`, "result");
}, {});
register("VPAUTO", () => { onPaper(); commit((d) => ({ ...d, entities: [...d.entities.filter((e) => e.type !== "viewport"), autoViewport(d, layoutSheet(d))] })); }, {});

// ---------- zoom and views ----------
const V = () => runtime.view2d;
register("ZOOM", function* () {
  const three = getState().mode === "3d", fit = () => (three ? setState({ zoomFit3d: Date.now() }) : V()?.fit());
  const r = yield { kind: "point", msg: "Pencere köşesi veya ölçek (nX, nXP)", options: opts("E:Kapsam A:Tümü P:Önceki O:Nesne C:Merkez S:Ölçek"), acceptNumber: true };
  if (r.type === "enter" || (r.type === "keyword" && "EA".includes(r.key))) {
    const L = doc().limits;
    return r.key === "A" && L && !three && !doc().space ? V().window(...L) : fit();
  }
  if (r.type === "number") return V()?.scaleTo(r.v);
  if (r.type === "keyword") {
    if (r.key === "P") return V()?.back() || log("Önceki görünüm yok", "warn");
    if (r.key === "O") { const ids = yield* sel(); if (!ids) return; const b = bbox(ids.map(byId).flatMap((e) => { const q = boxOf(e); return [[q[0], q[1]], [q[2], q[3]]]; })), g = Math.max(b[2] - b[0], b[3] - b[1], 1e-3) * 0.05; setState({ selection: [] }); return V().window([b[0] - g, b[1] - g], [b[2] + g, b[3] + g]); }
    if (r.key === "C") { const c = yield* pt("Merkez nokta"); if (!c) return; const h = yield { kind: "dist", msg: "Görünüm yüksekliği", base: c }, H = h.type === "number" ? h.v : h.type === "point" ? 2 * dist(c, h.p) : null; return H && V().window([c[0], c[1] - H / 2], [c[0], c[1] + H / 2]); }
    const t = ((yield* txt("Ölçek (2, 0.5X veya 1/5XP)")) || "").trim().toUpperCase().replace(",", "."), m = t.match(/^([\d.]+)(?:\/([\d.]+))?(XP|X)?$/), k = m && +m[1] / (m[2] ? +m[2] : 1);
    if (!(k > 0)) return log("Ölçek anlaşılamadı", "err");
    if (m[3] === "XP") return activeVp(doc()) ? commit((d) => patchVp(d, { scale: k })) : log("XP yalnızca bir görünüm penceresinin içinde kullanılır", "err");
    return m[3] === "X" ? V().zoom(k) : V().scaleTo(k);
  }
  if (r.type !== "point") return;
  const q = yield* pt("Karşı köşe", frame(r.p));
  if (q) V()?.window(r.p, q);
}, { alias: ["Z"], transparent: true });
register("ZOOMPREVIOUS", () => { V()?.back() || log("Önceki görünüm yok", "warn"); }, { alias: ["ZP"], transparent: true });
register("VIEW", function* () {
  const views = doc().views || {}, o = yield* pick(`Kayıtlı görünümler: ${Object.keys(views).join(", ") || "yok"}`, "S:Kaydet R:Çağır D:Sil", "S");
  const name = (yield* txt("Görünüm adı"))?.trim();
  if (!name) return;
  if (o === "S") { setDoc((d) => ({ views: { ...d.views, [name]: { ...V().place(), space: d.space || null } } })); return log(`"${name}" görünümü kaydedildi`, "result"); }
  if (!views[name]) return log("Bu adda bir görünüm yok", "err");
  if (o === "D") return setDoc((d) => { const { [name]: _, ...rest } = d.views; return { views: rest }; });
  const { space, ...p } = views[name];
  if (JSON.stringify(space) !== JSON.stringify(doc().space || null)) goSpace(space);
  setTimeout(() => V().restore(p), 60);
}, { alias: ["GORUNUMKAYDET"] });

// ---------- user coordinate system ----------
register("UCS", function* () {
  const cur = ucs(), set = (u) => { runtime.ucsPrev = doc().ucs || null; setDoc({ ucs: u }); log(u ? `Koordinat sistemi: başlangıç ${fmt(u.o[0])}, ${fmt(u.o[1])}, dönme ${fmt(deg(u.a), 3)}°` : "Dünya koordinat sistemi", "result"); };
  const r = yield* ptOr("Yeni başlangıç noktası", { options: "W:Dünya Z:Döndür OB:Nesne P:Önceki N:Adlandırılmış" });
  if (r === "W" || r == null) return set(null);
  if (r === "P") return set(runtime.ucsPrev || null);
  if (r === "Z") { const a = yield* angle("Z çevresinde dönme açısı", null, 0); return a == null ? null : set({ o: cur.o, a: cur.a + a }); }
  if (r === "OB") {
    const q = yield* ent("Nesne seçin");
    const s = q?.e && segs(q.e).filter((x) => x.t === "line").sort((a, b) => dist(mid(a.a, a.b), q.p) - dist(mid(b.a, b.b), q.p))[0];
    return s ? set({ o: s.a, a: ang(s.a, s.b) }) : q?.e?.c ? set({ o: q.e.c, a: q.e.rot || 0 }) : log("Çizgisi veya merkezi olan bir nesne seçin", "err");
  }
  if (r === "N") {
    const list = doc().ucsNames || {}, k = yield* pick(`Adlandırılmış: ${Object.keys(list).join(", ") || "yok"}`, "S:Kaydet R:Çağır", "S"), n = (yield* txt("Ad"))?.trim();
    if (!n) return;
    return k === "S" ? setDoc((d) => ({ ucsNames: { ...d.ucsNames, [n]: cur } })) : list[n] ? set(list[n]) : log("Bulunamadı", "err");
  }
  const x = yield* pt("X ekseni üzerinde nokta (Enter: yön aynı kalsın)", { base: r });
  set({ o: r, a: x ? ang(r, x) : cur.a });
}, {});
register("LIMITS", function* () {
  const a = yield* pt("Sınırların sol alt köşesi"), b = a && (yield* pt("Sağ üst köşesi", frame(a)));
  if (b) { setDoc({ limits: [a, b] }); log("ZOOM A bu sınırları gösterir", "result"); }
}, { alias: ["SINIRLAR"] });
register("UNITS", function* () {
  const S = doc().settings, u = yield* pick("Çizim birimi", "4:mm 5:cm 6:m 1:inç 2:ft 0:Birimsiz", String(S.insunits ?? 4));
  const p = (yield* pick("Uzunluk hassasiyeti (ondalık)", "0:0 1:1 2:2 3:3 4:4", String(S.dimprec ?? 2)));
  setDoc((d) => ({ settings: { ...d.settings, insunits: +u, dimprec: +p } }));
}, { alias: ["UN", "BIRIM"] });

// ---------- hiding objects ----------
const hide = (test) => setDoc((d) => ({ entities: d.entities.map((e) => (test(e) ? { ...e, hid: true } : e)) }));
register("HIDEOBJECTS", function* () { const ids = yield* sel(); if (ids) { hide((e) => idSet(ids).has(e.id)); setState({ selection: [] }); } }, { alias: ["GIZLE"] });
register("ISOLATEOBJECTS", function* () { const ids = yield* sel(); if (ids) { hide((e) => !idSet(ids).has(e.id)); setState({ selection: [] }); log("UNISOLATEOBJECTS ile geri alınır"); } }, { alias: ["ISOLATE", "YALIT"] });
register("UNISOLATEOBJECTS", () => setDoc((d) => ({ entities: d.entities.map(({ hid, ...e }) => e) })), { alias: ["UNHIDE", "UNISOLATE", "GOSTER"] });

