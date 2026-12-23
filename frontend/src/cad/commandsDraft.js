// Drafting commands beyond the basics: more ways to draw, edit, select and manage layers, styles, blocks and attributes.
import { idSet } from "./lookup";
import { register, run, submitText, api } from "./engine";
import { getState, setState, setEntities, commit, log, runtime, selectable, goSpace, layerOf, layerShown } from "./store";
import {
  uid, add, sub, mul, dist, mid, ang, polar, rad, deg, norm, perp, dot, cross, fmt, TAU, normA, arcFrom3, circleFrom3, transform, mTranslate, mRotate,
  entArea, entLength, isClosed, samplePts, pointInPoly, boxOf, bbox, segs, segInter, polySegs, polyArea, bulgeOf, expandInsert, gctx, eff, dimGeom, HATCH_NAMES, hitDist,
} from "./geom";
import { explodeEnt, joinEnts, offsetEnt, boundaryAt } from "./modify";
import { pieceAt, pointsAlong } from "./paths";
import { clampedKnots, curveOf, fitToNurbs, reverseNurbs, splineNurbs } from "./nurbs";
import { reversePts } from "./commands2dx";
import { textWidth } from "./font";
import { ltypesOf } from "./render2d";
import { calc } from "./calc";
import { escapeRich } from "./richtext";
import { pack, everyEnt } from "./spaces";
import { doc, byId, mk, addEnts, replace, setDoc, setSettings, opts, pt, ptOr, sel, ent, num, gap, angle, txt, pick, yes } from "./ask";

const poly = (pts, closed = false, more = {}) => ({ type: "polyline", pts, closed, ...more });
const done = () => setState({ selection: [] });
const swap = (ids, fn) => setEntities((l) => l.flatMap((e) => (idSet(ids).has(e.id) ? fn(e) : [e])));

// ---------- drawing ----------
// Straight sides or ends of any picked objects, as { p, u } leaving the end
const endOf = (r) => {
  const e = r.e, near = (a, b, ua, ub) => (dist(r.p, a) < dist(r.p, b) ? { p: a, u: ua, atEnd: false } : { p: b, u: ub, atEnd: true });
  if (["ellipse", "spline"].includes(e.type) && !isClosed(e)) { const C = curveOf(e), h = (C.b - C.a) * 1e-4, a = C.at(C.a), b = C.at(C.b); return near(a, b, norm(sub(a, C.at(C.a + h))), norm(sub(b, C.at(C.b - h)))); }
  const S = e.type === "polyline" && !e.closed ? polySegs(e) : ["line", "arc"].includes(e.type) ? polySegs(e.type === "line" ? { pts: [e.p1, e.p2] } : { pts: [polar(e.c, e.r, e.a0), polar(e.c, e.r, e.a1)], bulges: [bulgeOf({ ...e, t: "arc" })] }) : null;
  if (!S) return null;
  const s = S[0], t = S[S.length - 1], dir = (q, p, out) => (q.t === "line" ? mul(norm(sub(q.p2, q.p1)), out) : mul(perp(norm(sub(p, q.c))), q.cw ? -out : out));
  return near(s.p1, t.p2, dir(s, s.p1, -1), dir(t, t.p2, 1));
};
register("BLEND", function* () {
  const a = yield* ent("İlk nesneyi birleşecek ucuna yakın seçin"), b = a && (yield* ent("İkinci nesneyi ucuna yakın seçin"));
  const s = a && endOf(a), t = b && endOf(b);
  if (!s || !t) return log("Açık uçlu iki nesne seçin", "err");
  const k = dist(s.p, t.p) / 3;
  addEnts({ type: "spline", deg: 3, cv: [s.p, add(s.p, mul(s.u, k)), add(t.p, mul(t.u, k)), t.p], kn: clampedKnots(4, 3) });
}, { alias: ["YUMUSAKBAG"] });

register("MLINE", function* () {
  const S = doc().settings;
  let w = S.mlW || 10, just = S.mlJ || "Z", first;
  for (;;) {
    first = yield* ptOr(`Başlangıç noktası (aralık ${fmt(w)}, hiza ${{ T: "üst", Z: "orta", B: "alt" }[just]})`, { options: "S:Aralık J:Hiza" });
    if (first === "S") w = Math.abs((yield* num("Çizgiler arası uzaklık", w)) || w);
    else if (first === "J") just = yield* pick("Hiza", "T:Üst Z:Orta B:Alt", just);
    else break;
  }
  if (!first) return;
  setSettings({ mlW: w, mlJ: just });
  const pts = [first], offs = { T: [0, -w], Z: [w / 2, -w / 2], B: [w, 0] }[just];
  const build = (P, closed) => offs.map((d) => {
    const n = P.length, side = (i) => perp(norm(sub(P[(i + 1) % n], P[i])));
    return poly(P.map((p, i) => { const a = i || closed ? side((i - 1 + n) % n) : side(i), b = i < n - 1 || closed ? side(i) : a, m = add(a, b), L = dot(m, m); return add(p, mul(m, (2 * d) / (L < 1e-9 ? 2 : L))); }), closed);
  });
  for (;;) {
    const r = yield* ptOr("Sonraki nokta", { base: pts[pts.length - 1], options: pts.length > 2 ? "C:Kapat U:Geri" : "U:Geri", preview: (c) => build([...pts, c], false) });
    if (Array.isArray(r)) { if (dist(r, pts[pts.length - 1]) > 1e-9) pts.push(r); continue; }
    if (r === "U" && pts.length > 1) { pts.pop(); continue; }
    if (pts.length > 1) { const group = uid("g"); addEnts(...build(pts, r === "C").map((e) => ({ ...e, group }))); }
    return;
  }
}, { alias: ["ML", "COKLUCIZGI"] });

register("SOLID", function* () {
  const a = yield* pt("İlk nokta"), b = a && (yield* pt("İkinci nokta", { base: a })), c = b && (yield* pt("Üçüncü nokta (ilkinin karşısı)", { base: a, preview: (q) => [poly([a, b, q], true)] }));
  if (!c) return;
  const d = yield* pt("Dördüncü nokta (Enter: üçgen)", { base: b, preview: (q) => [poly([a, b, q, c], true)] });
  addEnts({ type: "hatch", pattern: "SOLID", loops: [d ? [a, b, d, c] : [a, b, c]] });
}, { alias: ["SO", "DOLUDORTGEN"] });

register("SKETCH", function* () {
  const step = (yield* gap("Kayıt aralığı", null, doc().settings.sketchInc || 1)) || 1, p = yield* pt("Başlangıç noktası (tıklayın, imleci gezdirin, bitirmek için yine tıklayın)");
  if (!p) return;
  setSettings({ sketchInc: step });
  const pts = [p], end = yield* pt("Çiziliyor. Bitirmek için tıklayın", { free: true, preview: (c) => { if (dist(c, pts[pts.length - 1]) >= step) pts.push(c); return [poly([...pts, c])]; } });
  if (end && dist(end, pts[pts.length - 1]) > 1e-9) pts.push(end);
  if (pts.length > 1) addEnts(poly(pts));
}, { alias: ["SERBESTCIZIM"] });

// Regions are closed polylines whose arcs stay arcs; the three operations cut the outlines at their crossings and keep the right pieces.
export function regionOp(op, A, B) {
  const inside = (L, p) => L.reduce((n, l) => n ^ (pointInPoly(p, samplePts(l)) ? 1 : 0), 0) === 1;
  const bits = (L, M) => L.flatMap((l) => polySegs(l).flatMap((s) => {
    const at = (p) => (s.t === "line" ? dot(sub(p, s.p1), sub(s.p2, s.p1)) / dot(sub(s.p2, s.p1), sub(s.p2, s.p1)) : normA(ang(s.c, p) - s.a0) / normA(s.a1 - s.a0 - 1e-12));
    const T = [0, 1, ...M.flatMap((m) => polySegs(m).flatMap((q) => segInter(s, q))).map(at)].filter((t) => t >= 0 && t <= 1).sort((x, y) => x - y), P = (t) => (s.t === "line" ? add(s.p1, mul(sub(s.p2, s.p1), t)) : polar(s.c, s.r, s.a0 + normA(s.a1 - s.a0) * t));
    return T.slice(1).flatMap((t, i) => (t - T[i] < 1e-7 ? [] : [{ m: P((t + T[i]) / 2), e: s.t === "line" ? { id: uid(), type: "line", p1: P(T[i]), p2: P(t) } : { id: uid(), type: "arc", c: s.c, r: s.r, a0: s.a0 + normA(s.a1 - s.a0) * T[i], a1: s.a0 + normA(s.a1 - s.a0) * t } }]));
  }));
  const on = (L, p) => L.some((l) => segs(l).some((s) => hitDist(s.t === "line" ? { type: "line", p1: s.a, p2: s.b } : { type: "arc", ...s }, p) < 1e-7));
  const a = bits(A, B), b = bits(B, A), shared = a.filter((x) => on(B, x.m)).filter((x) => {
    // an edge both outlines share stays when only one side of it belongs to the result
    const t = x.e.type === "line" ? norm(sub(x.e.p2, x.e.p1)) : perp(norm(sub(x.m, x.e.c))), n = mul(perp(t), 1e-5), is = (p) => { const u = inside(A, p), v = inside(B, p); return op === "union" ? u || v : op === "intersect" ? u && v : u && !v; };
    return is(add(x.m, n)) !== is(sub(x.m, n));
  });
  const keepA = (x) => !on(B, x.m) && (op === "intersect" ? inside(B, x.m) : !inside(B, x.m)), keepB = (x) => !on(A, x.m) && (op === "union" ? !inside(A, x.m) : inside(A, x.m));
  const parts = [...a.filter(keepA), ...b.filter(keepB), ...shared].map((x) => x.e);
  return parts.length ? joinEnts(parts).filter((e) => e.closed) : [];
}
// Closed objects as polylines with arcs
const outline = (e) => (e.type === "circle" ? { ...mk(poly([polar(e.c, e.r, 0), polar(e.c, e.r, Math.PI)], true, { bulges: [1, 1] })), layer: e.layer, color: e.color } : e.type === "polyline" ? e : { ...mk(poly(samplePts(e).slice(0, -1), true)), layer: e.layer, color: e.color });
function* outlines(msg) {
  const ids = yield* sel(msg, { fresh: true });
  if (!ids) return null;
  const E = ids.map(byId), closed = E.filter(isClosed), rest = E.filter((e) => !isClosed(e) && ["line", "arc", "polyline"].includes(e.type)), joined = rest.length ? joinEnts(rest).filter((e) => e.closed) : [];
  const list = [...closed, ...joined].map(outline);
  if (!list.length) { log("Kapalı alan oluşturan nesne seçilmedi", "err"); return null; }
  return { ids: joined.length ? ids : closed.map((e) => e.id), list };
}
register("REGION", function* () {
  const r = yield* outlines("Kapalı alan oluşturan nesneleri seçin");
  if (!r) return;
  setEntities((l) => [...l.filter((e) => !idSet(r.ids).has(e.id)), ...r.list.map((e) => ({ ...e, id: uid() }))]);
  log(`${r.list.length} bölge oluşturuldu (kapalı çoklu çizgi olarak)`, "result");
}, { alias: ["REG", "BOLGE"] });
const boolean2d = (op, m1, m2) => function* () {
  const a = yield* outlines(m1), b = a && (yield* outlines(m2));
  if (!b) return;
  const res = regionOp(op, a.list, b.list), used = [...a.ids, ...b.ids];
  if (!res.length) return log("Sonuçta alan kalmıyor, çizim değiştirilmedi", "warn");
  setEntities((l) => [...l.filter((e) => !idSet(used).has(e.id)), ...res.map((e) => ({ ...e, id: uid(), layer: a.list[0].layer, color: a.list[0].color }))]);
  done();
  log(`Sonuç: ${res.length} kapalı çizgi`, "result");
};
register("REGIONUNION", boolean2d("union", "Birleştirilecek ilk alan", "Eklenecek alanlar"), { alias: ["ALANBIRLESTIR"] });
register("REGIONSUBTRACT", boolean2d("subtract", "Kendisinden çıkarılacak alan", "Çıkarılacak alanlar"), { alias: ["ALANCIKAR"] });
register("REGIONINTERSECT", boolean2d("intersect", "İlk alan", "Kesişecek alanlar"), { alias: ["ALANKESISTIR"] });
register("REGIONPROPS", function* () {
  const r = yield* outlines("Kapalı alan seçin (içteki sınırlar boşluk sayılır)");
  if (!r) return;
  const L = r.list.map((e) => samplePts(e).slice(0, -1)).map((p, i, all) => ({ p, s: all.filter((q, j) => j !== i && pointInPoly(p[0], q)).length % 2 ? -1 : 1 }));
  let A = 0, X = 0, Y = 0, ix = 0, iy = 0, xy = 0;
  for (const { p, s } of L) { const k = s * Math.sign(polyArea(p)); p.forEach((a, i) => { const b = p[(i + 1) % p.length], c = cross(a, b) * k; A += c / 2; X += ((a[0] + b[0]) * c) / 6; Y += ((a[1] + b[1]) * c) / 6; ix += ((a[1] ** 2 + a[1] * b[1] + b[1] ** 2) * c) / 12; iy += ((a[0] ** 2 + a[0] * b[0] + b[0] ** 2) * c) / 12; xy += ((a[0] * b[1] + 2 * a[0] * a[1] + 2 * b[0] * b[1] + b[0] * a[1]) * c) / 24; }); }
  const cx = X / A, cy = Y / A, Ix = ix - A * cy * cy, Iy = iy - A * cx * cx, Ixy = xy - A * cx * cy, m = (Ix + Iy) / 2, R = Math.hypot((Ix - Iy) / 2, Ixy);
  log(`Alan ${fmt(A, 4)} mm²  Çevre ${fmt(r.list.reduce((s, e) => s + entLength(e), 0), 4)} mm`, "result");
  log(`Ağırlık merkezi ${fmt(cx, 4)}, ${fmt(cy, 4)}`, "result");
  log(`Merkezden geçen eksenlerde Ix ${fmt(Ix, 3)}  Iy ${fmt(Iy, 3)}  Ixy ${fmt(Ixy, 3)} mm⁴`, "result");
  log(`Asal atalet momentleri ${fmt(m + R, 3)} / ${fmt(m - R, 3)} mm⁴, eksen ${fmt(deg(0.5 * Math.atan2(-2 * Ixy, Ix - Iy)), 3)}°`, "result");
}, { alias: ["KESITOZELLIKLERI"] });

// ---------- editing ----------
register("SPLINEDIT", function* () {
  const r = yield* ent("Spline seçin");
  let e = r?.e;
  if (e?.type !== "spline") return log("Bir spline seçin", "err");
  for (;;) {
    const o = yield* pick("Seçenek", `${e.pts ? `${e.closed ? "O:Aç" : "C:Kapat"} A:Nokta_ekle D:Nokta_sil V:Kontrol_noktalarına_çevir ` : ""}P:Çoklu_çizgiye_çevir R:Ters_çevir`);
    if (!o) return;
    if (o === "R") return replace({ [e.id]: e.pts ? reversePts(e) : { ...e, ...reverseNurbs(splineNurbs(e)) } });
    if (o === "P") { const q = samplePts(e); replace({ [e.id]: { ...mk(poly(isClosed(e) ? q.slice(0, -1) : q, isClosed(e))), id: e.id, layer: e.layer, color: e.color } }); return; }
    if (o === "V") { const { cv, kn, deg: d } = fitToNurbs(e.pts, e.closed); const { pts, closed, ...rest } = e; replace({ [e.id]: { ...rest, deg: d, cv, kn } }); return; }
    if (o === "C" || o === "O") e = { ...e, closed: o === "C" };
    if (o === "A") { const p = yield* pt("Yeni nokta"); if (!p) continue; const P = e.pts, n = P.length, i = P.reduce((b, a, k) => { if (!e.closed && k === n - 1) return b; const q = P[(k + 1) % n], c = dist(a, p) + dist(p, q) - dist(a, q); return c < b.c ? { c, k } : b; }, { c: Infinity, k: 0 }).k; e = { ...e, pts: [...P.slice(0, i + 1), p, ...P.slice(i + 1)] }; }
    if (o === "D") { const p = yield* pt("Silinecek noktaya yakın tıklayın"); if (!p || e.pts.length < 4) continue; const i = e.pts.reduce((b, a, k) => (dist(a, p) < dist(e.pts[b], p) ? k : b), 0); e = { ...e, pts: e.pts.filter((_, k) => k !== i) }; }
    replace({ [e.id]: e });
  }
}, { alias: ["SPE"] });

register("HATCHEDIT", function* () {
  const r = yield* ent("Tarama seçin");
  if (r?.e?.type !== "hatch") return log("Bir tarama seçin", "err");
  setState({ dialog: "hatch", editId: r.id });
}, { alias: ["HE", "TARAMADUZENLE"] });
register("HATCHSEPARATE", function* () {
  const r = yield* ent("Ayrılacak taramayı seçin"), h = r?.e;
  if (h?.type !== "hatch") return log("Bir tarama seçin", "err");
  const depth = (l) => h.loops.filter((q) => q !== l && pointInPoly(l[0], q)).length, outer = h.loops.filter((l) => depth(l) % 2 === 0);
  swap([h.id], () => outer.map((l) => ({ ...h, id: uid(), bnd: undefined, loops: [l, ...h.loops.filter((q) => depth(q) === depth(l) + 1 && pointInPoly(q[0], l))] })));
  log(`${outer.length} ayrı tarama`, "result");
}, {});
register("HATCHBOUNDARY", function* () {
  const ids = yield* sel("Sınırı yeniden çizilecek taramaları seçin");
  if (ids) { addEnts(...ids.map(byId).filter((e) => e.type === "hatch").flatMap((e) => e.loops.map((l) => poly(dist(l[0], l[l.length - 1]) < 1e-9 ? l.slice(0, -1) : l, true)))); done(); }
}, {});
register("GRADIENT", function* () {
  const p = yield* pt("Geçişli doldurulacak alanın içini seçin");
  const b = p && boundaryAt(p, doc().entities.filter((e) => !e.hid && layerShown(layerOf(doc(), e.layer))));
  if (!b) return p && log("Kapalı sınır bulunamadı", "err");
  const e = mk({ type: "hatch", pattern: "SOLID", grad: { c1: "#1f6feb", c2: "#ffffff", a: 0 }, loops: b.loops, bnd: b.ids, seed: p });
  setEntities((l) => [e, ...l]);
  setState({ dialog: "hatch", editId: e.id });
}, { alias: ["GD", "GECIS"] });

// ---------- dimensions ----------
function* dims(msg) { const ids = yield* sel(msg); return ids?.map(byId).filter((e) => e.type === "dim"); }
register("DIMEDIT", function* () {
  const o = yield* pick("Ölçü düzenleme", "H:Yerine_al N:Yeni_metin R:Metni_döndür O:Eğik", "H"), v = o === "N" ? yield* txt("Metin (<> = ölçü)", "<>") : o === "R" || o === "O" ? yield* angle(o === "R" ? "Metin açısı" : "Uzatma çizgilerinin açısı (Enter: dik)", null, null) : null;
  const D = yield* dims("Ölçüleri seçin");
  if (!D) return;
  const p = o === "H" ? { tOff: undefined, tRot: undefined } : o === "N" ? { text: v === "<>" ? undefined : v } : o === "R" ? { tRot: v ?? undefined } : { obl: v ?? undefined };
  replace(Object.fromEntries(D.map((e) => [e.id, { ...e, ...p }]))); done();
}, { alias: ["DED", "OLCUDUZENLE"] });
register("DIMBREAK", function* () {
  const D = yield* dims("Kesilecek ölçüleri seçin (Enter: kaldırmak için boş seçim yapmayın)");
  if (!D?.length) return;
  const o = yield* pick("Kesme", "A:Kesişen_nesnelerde R:Kaldır", "A"), map = {};
  D.forEach((d) => {
    if (o === "R") return (map[d.id] = { ...d, brk: undefined });
    const L = dimGeom({ ...eff(d), brk: undefined }).lines.flatMap((l) => l.slice(1).map((q, i) => ({ t: "line", a: l[i], b: q }))), box = boxOf(d), own = new Set([d.ref?.src, ...Object.values(d.ref || {}).map((x) => x?.[0])]);
    const others = doc().entities.filter((e) => e.id !== d.id && !own.has(e.id) && !["hatch", "text", "viewport", "table"].includes(e.type) && !e.hid).filter((e) => { const b = boxOf(e); return b[0] <= box[2] && b[2] >= box[0] && b[1] <= box[3] && b[3] >= box[1]; });
    const X = others.flatMap((e) => segs(e).flatMap((s) => L.flatMap((l) => segInter(l, s)))).filter((p) => ![d.p1, d.p2].some((q) => q && dist(p, q) < 1e-6));
    map[d.id] = { ...d, brk: X.length ? X : undefined };
  });
  replace(map); done();
  log(o === "R" ? "Kesmeler kaldırıldı" : `${Object.values(map).reduce((n, e) => n + (e.brk?.length || 0), 0)} yerde kesildi`, "result");
}, {});
register("DIMREASSOCIATE", function* () { const D = yield* dims("Nesnelere yeniden bağlanacak ölçüleri seçin"); if (D) { swap(D.map((e) => e.id), (e) => [{ ...e, id: uid(), ref: undefined }]); done(); log("Ölçüler, uçlarının değdiği nesnelere bağlandı", "result"); } }, { alias: ["DRE"] });
register("DIMDISASSOCIATE", function* () { const D = yield* dims("Bağı çözülecek ölçüleri seçin"); if (D) { replace(Object.fromEntries(D.map((e) => [e.id, { ...e, ref: {} }]))); done(); } }, { alias: ["DDA"] });

// ---------- selecting and properties ----------
register("QSELECT", () => setState({ dialog: "qselect" }), { alias: ["FILTER", "FI", "HIZLISEC"] });
const COLORS = { KIRMIZI: "#ff0000", SARI: "#ffff00", YESIL: "#00ff00", CAMGOBEGI: "#00ffff", MAVI: "#0000ff", EFLATUN: "#ff00ff", BEYAZ: "#ffffff", 1: "#ff0000", 2: "#ffff00", 3: "#00ff00", 4: "#00ffff", 5: "#0000ff", 6: "#ff00ff", 7: "#ffffff", BYLAYER: "BYLAYER", KATMAN: "BYLAYER" };
register("CHPROP", function* () {
  const ids = yield* sel();
  if (!ids) return;
  for (;;) {
    const o = yield* pick("Değişecek özellik", "C:Renk LA:Katman LT:Çizgi_tipi S:Çizgi_tipi_ölçeği LW:Kalınlık TR:Saydamlık");
    if (!o) break;
    const v = ((yield* txt({ C: "Renk (kırmızı, 1..7, #rrggbb veya katman)", LA: "Katman", LT: `Çizgi tipi (${ltypesOf(doc()).join(", ")})`, S: "Çizgi tipi ölçeği", LW: "Kalınlık mm (0 = katman)", TR: "Saydamlık % (0-90)" }[o])) || "").trim();
    if (!v) continue;
    let p = null;
    const n = +v.replace(",", "."), key = v.toLocaleUpperCase("tr-TR").replace(/İ/g, "I").replace(/Ş/g, "S").replace(/Ğ/g, "G").replace(/Ö/g, "O");
    if (o === "C") p = /^#[0-9a-f]{6}$/i.test(v) ? { color: v.toLowerCase() } : COLORS[key] ? { color: COLORS[key] } : null;
    if (o === "LA") { const l = doc().layers.find((x) => x.name.toLowerCase() === v.toLowerCase()); p = l && { layer: l.name }; }
    if (o === "LT") { const t = ["BYLAYER", ...ltypesOf(doc())].find((x) => x.toLowerCase() === v.toLowerCase()); p = t && { ltype: t === "BYLAYER" ? undefined : t }; }
    if (o === "S" && n > 0) p = { lts: n };
    if (o === "LW" && n >= 0) p = { lw: n || undefined };
    if (o === "TR" && n >= 0 && n <= 90) p = { tr: n || undefined };
    if (!p) { log(`"${v}" anlaşılamadı`, "err"); continue; }
    setEntities((l) => l.map((e) => (idSet(ids).has(e.id) ? { ...e, ...p } : e)));
  }
  done();
}, { alias: ["CHANGE", "CH", "OZELLIKDEGISTIR"] });
register("SETBYLAYER", function* () { const ids = yield* sel(); if (ids) { setEntities((l) => l.map((e) => { if (!idSet(ids).has(e.id)) return e; const { ltype, lw, tr, ...r } = e; return { ...r, color: "BYLAYER" }; })); done(); } }, { alias: ["KATMANAGORE"] });
register("LTSCALE", function* () { const v = yield* num("Genel çizgi tipi ölçeği", doc().settings.ltscale || 1); if (v > 0) setSettings({ ltscale: v }); }, { alias: ["LTS", "CIZGITIPIOLCEGI"], transparent: true });
// Reads the simple definitions of an AutoCAD .lin file; shapes and texts inside line types are left out.
export function parseLin(text) {
  const out = {}, bad = [];
  let name = null;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (l[0] === "*") name = l.slice(1).split(",")[0].trim();
    else if (name && /^A\s*,/i.test(l)) { const nums = l.replace(/\[[^\]]*\]\s*,?/g, () => { bad.push(name); return ""; }).split(",").slice(1).map(Number).filter((n) => !isNaN(n)); if (nums.length) out[name] = nums; name = null; }
  }
  return { out, bad: [...new Set(bad)] };
}
register("LINETYPE", async () => {
  const { pickFile } = await import("./io"), f = await pickFile(".lin,.txt");
  if (!f) return;
  const buf = new Uint8Array(await f.arrayBuffer()), { out, bad } = parseLin(new TextDecoder(buf[0] === 0xff ? "utf-16le" : "utf-8").decode(buf)), names = Object.keys(out);
  if (!names.length) return log("Dosyada çizgi tipi bulunamadı", "err");
  setDoc((d) => ({ ltypes: { ...d.ltypes, ...out } }));
  log(`${names.length} çizgi tipi yüklendi: ${names.slice(0, 12).join(", ")}${names.length > 12 ? " …" : ""}`, "result");
  if (bad.length) log(`Yazı veya şekil içeren tipler yalnızca çizgileriyle alındı: ${bad.join(", ")}`, "warn");
}, { alias: ["LT", "CIZGITIPI"] });
register("PTYPE", function* () {
  const m = yield* num("Nokta biçimi (PDMODE: 0, 2, 3, 4, +32 daire, +64 kare)", doc().settings.pdmode ?? 34), s = yield* num("Nokta boyutu (0: ekrana göre sabit)", doc().settings.pdsize || 0);
  setSettings({ pdmode: Math.round(m), pdsize: s });
}, { alias: ["DDPTYPE", "PDMODE", "NOKTABICIMI"] });
register("STYLE", () => setState({ dialog: "style" }), { alias: ["ST", "YAZISTILI"] });
register("DSETTINGS", () => setState({ dialog: "dsettings" }), { alias: ["DS", "SE", "OSNAPSETTINGS", "KENETAYAR"], transparent: true });

// ---------- layers ----------
const setLayers = (fn) => setDoc((d) => ({ layers: d.layers.map(fn) }));
register("LAYFRZ", function* () {
  for (;;) {
    const r = yield* ent("Dondurulacak katmandaki nesneyi seçin (Enter ile bitir)");
    if (!r) return;
    if (r.e.layer === doc().currentLayer) { log("Geçerli katman dondurulamaz", "err"); continue; }
    setLayers((l) => (l.name === r.e.layer ? { ...l, frozen: true } : l)); log(`"${r.e.layer}" donduruldu`);
  }
}, {});
register("LAYTHW", () => { setLayers((l) => ({ ...l, frozen: false })); log("Tüm katmanlar çözüldü", "result"); }, {});
register("LAYERSTATE", function* () {
  const S = doc().layerStates || {}, o = yield* pick(`Katman durumları: ${Object.keys(S).join(", ") || "yok"}`, "S:Kaydet R:Çağır D:Sil", "S"), n = o && (yield* txt("Durum adı"))?.trim();
  if (!n) return;
  if (o === "S") setDoc((d) => ({ layerStates: { ...d.layerStates, [n]: d.layers } }));
  else if (!S[n]) return log("Bu adda bir durum yok", "err");
  else if (o === "D") setDoc((d) => { const { [n]: _, ...rest } = d.layerStates; return { layerStates: rest }; });
  else setLayers((l) => S[n].find((x) => x.name === l.name) || l);
  log(`"${n}" ${{ S: "kaydedildi", D: "silindi", R: "çağrıldı" }[o]}`, "result");
}, { alias: ["LAS", "LMAN", "KATMANDURUMU"] });
register("LAYWALK", function* () {
  const keep = doc().layers, used = keep.filter((l) => doc().entities.some((e) => e.layer === l.name));
  try {
    for (let i = 0; used.length; i = (i + 1) % used.length) {
      setState((s) => ({ doc: { ...s.doc, layers: keep.map((l) => ({ ...l, on: l.name === used[i].name, frozen: false })) } }));
      const r = yield { kind: "point", msg: `"${used[i].name}" gösteriliyor. Enter: sonraki, B: bitir`, options: opts("B:Bitir") };
      if (r.type !== "enter") return;
    }
  } finally { setState((s) => ({ doc: { ...s.doc, layers: keep } })); }
}, { alias: ["KATMANGEZ"] });
register("COPYTOLAYER", function* () {
  const ids = yield* sel("Kopyalanacak nesneleri seçin"), r = ids && (yield* ent("Hedef katmandaki bir nesneyi seçin"));
  if (!r) return;
  setEntities((l) => [...l, ...ids.map(byId).map((e) => ({ ...e, id: uid(), layer: r.e.layer }))]); done();
  log(`${ids.length} nesne "${r.e.layer}" katmanına kopyalandı`, "result");
}, {});

// ---------- blocks and attributes ----------
register("ATTDEF", function* () {
  const tag = (yield* txt("Öznitelik etiketi (örn. PARCA_NO)"))?.trim().replace(/\s+/g, "_").toUpperCase();
  if (!tag) return;
  const prompt = yield* txt("Eklerken sorulacak soru", tag), def = yield* txt("Varsayılan değer (Enter: boş)"), inv = yield* yes("Değer görünmez olsun mu?");
  const h = (yield* gap("Yükseklik", null, doc().settings.textH)) || 2.5, base = { type: "attdef", tag, prompt, def: def || "", h, rot: 0, ...(inv ? { inv } : {}) }, p = yield* pt("Yeri", { preview: (c) => [{ ...base, p: c }] });
  if (p) { addEnts({ ...base, p }); log("Özniteliği bloğun nesneleriyle birlikte BLOCK komutunda seçin", "result"); }
}, { alias: ["ATT", "OZNITELIK"] });
export const attdefs = (name) => (gctx.blocks[name]?.entities || []).filter((e) => e.type === "attdef");
export function* askAttrs(name, now = {}) {
  const attrs = {};
  for (const a of attdefs(name)) attrs[a.tag] = (yield* txt(a.prompt || a.tag, now[a.tag] ?? a.def)) ?? a.def;
  return attrs;
}
register("EATTEDIT", function* () {
  const r = yield* ent("Bloğu seçin");
  if (r?.e?.type !== "insert") return log("Bir blok seçin", "err");
  if (!attdefs(r.e.name).length) return log(`"${r.e.name}" bloğunda öznitelik yok. Bloğun kendisini BEDIT ile düzenleyin.`, "warn");
  setState({ dialog: "attrs", editId: r.id });
}, { alias: ["ATE", "ATTEDIT", "DDATTE"] });
register("BATTMAN", function* () { const r = yield* ent("Öznitelikleri düzenlenecek bloğu seçin"); if (r?.e?.type === "insert") goSpace({ kind: "block", name: r.e.name }); }, {});
register("BEDIT", function* () {
  let ids = getState().selection, name = ids.length === 1 && byId(ids[0])?.type === "insert" ? byId(ids[0]).name : null;
  if (!name) name = (yield* txt(`Blok adı (${Object.keys(doc().blocks).join(", ") || "tanımlı blok yok"})`))?.trim();
  if (!name) return;
  if (!doc().blocks[name]) return log(`"${name}" bulunamadı`, "err");
  if (doc().blocks[name].xref) return log("Dış referans burada düzenlenmez, kendi dosyasını açın", "err");
  goSpace({ kind: "block", name });
  setState({ zoomFit2d: Date.now() });
  log(`"${name}" düzenleniyor. Bitince BCLOSE. Değişiklik bütün kopyalara yansır.`, "result");
}, { alias: ["BE", "REFEDIT", "BLOKDUZENLE"] });
register("BCLOSE", () => (doc().space?.kind === "block" ? goSpace(null) : log("Açık bir blok yok", "warn")), { alias: ["REFCLOSE", "BSAVE"] });
register("BASE", function* () { const s = doc().space, p = yield* pt("Yeni taban noktası"); if (!p) return; s?.kind === "block" ? setDoc((d) => ({ blocks: { ...d.blocks, [s.name]: { ...d.blocks[s.name], base: p } } })) : setDoc({ base: p }); }, { alias: ["TABANNOKTASI"] });
// A drawing as one block: its own blocks come along under their names
export function asBlock(d) {
  const p = pack(d);
  return { blocks: p.blocks || {}, layers: p.layers || [], block: { base: p.base || [0, 0], entities: p.entities }, styles: p.styles, dimstyles: p.dimstyles, ltypes: p.ltypes };
}
export function mergeDefs(d, src, prefix) {
  // a name that already means something else gets a prefix
  const ren = {}, blocks = { ...d.blocks };
  for (const n of Object.keys(src.blocks || {})) ren[n] = blocks[n] && JSON.stringify(blocks[n]) !== JSON.stringify(src.blocks[n]) ? `${prefix}$${n}` : n;
  const fix = (l) => l.map((e) => (e.type === "insert" && ren[e.name] && ren[e.name] !== e.name ? { ...e, name: ren[e.name] } : e));
  for (const [n, b] of Object.entries(src.blocks || {})) blocks[ren[n]] = { ...b, entities: fix(b.entities) };
  const known = new Set(d.layers.map((l) => l.name));
  return { fix, doc: { ...d, blocks, layers: [...d.layers, ...(src.layers || []).filter((l) => !known.has(l.name))], styles: { ...src.styles, ...d.styles }, dimstyles: { ...src.dimstyles, ...d.dimstyles }, ltypes: { ...src.ltypes, ...d.ltypes } } };
}
// The drawing with `b` as its block `name`; a block of the same name inside the file is kept apart
export function putFile(d, b, name, more) {
  const m = mergeDefs({ ...d, blocks: { ...d.blocks, [name]: d.blocks[name] || {} } }, b, name);
  return { ...m.doc, blocks: { ...m.doc.blocks, [name]: { ...b.block, entities: m.fix(b.block.entities), ...more } } };
}
export async function blockFromFile(accept = ".cadrun,.kadran,.ocad,.dxf,.dwg") {
  const { readDrawing } = await import("./io"), { pickLinked } = await import("./files"), { file: f, link } = await pickLinked(accept);
  return f ? { link, stamp: f.lastModified, name: f.name.replace(/\.[^.]+$/, ""), file: f.name, ...asBlock((await readDrawing(f)).doc) } : null;
}
const attach = (xref) => async () => {
  try {
    const b = await blockFromFile();
    if (!b) return;
    const name = b.name;
    if (doc().blocks[name] && !doc().blocks[name].xref && xref) return log(`"${name}" adında bir blok zaten var`, "err");
    commit((d) => putFile(d, b, name, xref ? { xref: b.file, ...(b.link ? { link: b.link, stamp: b.stamp } : {}) } : {}));
    if (doc().entities.some((e) => e.type === "insert" && e.name === name)) return log(`"${name}" yenilendi`, "result");
    runtime.insertName = name;
    run("INSERT");
  } catch (e) { log(`Dosya okunamadı: ${e.response?.data?.detail || e.message}`, "err"); }
};
register("INSERTFILE", attach(false), { alias: ["DOSYADANBLOK"] });
register("XATTACH", attach(true), { alias: ["XA", "DWGATTACH", "DISREFERANS"] });
register("XREF", function* () {
  const X = Object.entries(doc().blocks).filter(([, b]) => b.xref);
  log(X.length ? X.map(([n, b]) => `${n} (${b.xref})`).join(", ") : "Dış referans yok", "result");
  const o = yield* pick("Dış referans", "A:Ekle R:Yenile D:Ayır B:Bağla", "A");
  if (o === "R" && X.some(([, b]) => b.link)) {
    import("./xrefs").then((m) => m.checkXrefs({ ask: true, force: true })).then((n) => log(n ? `${n} dış referans güncel` : "Yenilenen referans yok"));
    const rest = X.filter(([, b]) => !b.link);
    if (rest.length) log(`Elle yenilenecekler: ${rest.map(([n]) => n).join(", ")} (XATTACH ile aynı adlı dosyayı seçin)`);
    return;
  }
  if (o === "A" || o === "R") { if (o === "R") log("Güncel dosyayı seçin. Bu tarayıcı dosyaları kendiliğinden yeniden okuyamıyor."); return run("XATTACH"); }
  const n = (yield* txt("Referans adı", X[0]?.[0]))?.trim();
  if (!doc().blocks[n]?.xref) return log("Bulunamadı", "err");
  if (o === "D") setDoc((d) => { const { [n]: _, ...blocks } = d.blocks; return { blocks, entities: d.entities.filter((e) => !(e.type === "insert" && e.name === n)) }; });
  else setDoc((d) => ({ blocks: { ...d.blocks, [n]: { ...d.blocks[n], xref: undefined } } }));
}, { alias: ["XR"] });
register("WBLOCK", function* () {
  const o = yield* pick("Dosyaya yazılacak", "B:Blok E:Seçilen_nesneler", "E"), d = pack(doc());
  let entities, base, name;
  if (o === "B") { name = (yield* txt("Blok adı", Object.keys(d.blocks)[0]))?.trim(); const b = d.blocks[name]; if (!b) return log("Blok bulunamadı", "err"); ({ entities, base } = b); }
  else { base = yield* pt("Taban noktası"); const ids = base && (yield* sel(undefined, { fresh: true })); if (!ids) return; entities = ids.map(byId); name = (yield* txt("Dosya adı", "blok"))?.trim(); }
  const f = yield* pick("Biçim", "D:DWG X:DXF C:cadrun", "D"), out = { ...d, name, base: [0, 0], features: [], cloudId: null, layouts: undefined, entities: entities.map((e) => transform(e, mTranslate(-base[0], -base[1]))) };
  import("./io").then((io) => io.saveDrawing(out, { D: "dwg", X: "dxf", C: "cadrun" }[f]));
}, { alias: ["W", "BLOKYAZ"] });
register("XCLIP", function* () {
  const r = yield* ent("Kırpılacak bloğu, referansı veya resmi seçin"), e = r?.e;
  if (!["insert", "image"].includes(e?.type)) return log("Blok, dış referans veya resim seçin", "err");
  const a = yield* ptOr("Kırpma dikdörtgeninin ilk köşesi", { options: "P:Çokgen D:Kırpmayı_kaldır" });
  if (a === "D") return replace({ [e.id]: { ...e, clip: undefined } });
  let clip = null;
  if (a === "P") { clip = []; for (;;) { const p = yield* pt("Köşe (Enter ile bitir)", { base: clip[clip.length - 1], preview: (c) => (clip.length ? [poly([...clip, c], true)] : []) }); if (!p) break; clip.push(p); } if (clip.length < 3) return; }
  else if (a) { const b = yield* pt("Karşı köşe", { preview: (c) => [poly([a, [c[0], a[1]], c, [a[0], c[1]]], true)] }); if (!b) return; clip = [a, [b[0], a[1]], b, [a[0], b[1]]]; }
  if (clip) replace({ [e.id]: { ...e, clip } });
}, { alias: ["XC", "CLIP", "IMAGECLIP", "KIRP"] });
register("NCOPY", function* () {
  const out = [];
  for (;;) {
    const r = yield* ent("Bloğun içinden kopyalanacak parçayı seçin (Enter ile bitir)");
    if (!r) break;
    if (r.e.type !== "insert") { out.push(r.e); continue; }
    const L = (e) => expandInsert(e).flatMap((c) => (c.type === "insert" ? L(c) : [c])), all = L(r.e);
    out.push(all.reduce((b, c) => (hitDist(c, r.p) < hitDist(b, r.p) ? c : b)));
  }
  if (!out.length) return;
  const b = yield* pt("Taban noktası (Enter: aynı yere kopyala)"), q = b && (yield* pt("İkinci nokta", { base: b, preview: (c) => out.map((e) => transform(e, mTranslate(c[0] - b[0], c[1] - b[1]))) })), d = q ? sub(q, b) : [0, 0];
  setEntities((l) => [...l, ...out.map((e) => ({ ...transform(e, mTranslate(...d)), id: uid() }))]);
}, {});
register("IMAGEATTACH", () => {
  import("./io").then(async ({ pickFile, readImage }) => {
    const f = await pickFile("image/*");
    if (!f) return;
    try { runtime.imageDraft = await readImage(f); run("IMAGEPLACE"); } catch (e) { log(`Resim okunamadı: ${e.message}`, "err"); }
  });
}, { alias: ["IAT", "IMAGE", "RESIM"] });
register("IMAGERELINK", () => {
  import("./io").then(async ({ pickFiles, linkImages }) => {
    const d = pack(doc()), F = await pickFiles("image/*,.zip");
    if (!F.length) return;
    const r = await linkImages(d, F);
    if (!r.found) return log(`Seçilen dosyalar çizimdeki resimlerle eşleşmedi. Beklenen: ${r.missing.join(", ") || "yok"}`, "err");
    const map = r.sources;
    commit((c) => everyEnt(c, (e) => (e.type === "image" && !e.src && map.has((e.file || "").toLowerCase()) ? { ...e, src: map.get(e.file.toLowerCase()) } : e)));
    log(`${r.found} resim bağlandı${r.missing.length ? `. Eksik: ${r.missing.join(", ")}` : ""}`, "result");
  });
}, { alias: ["RESIMBAGLA"] });
register("IMAGEPLACE", function* () {
  const { src, w, h, name } = runtime.imageDraft || {};
  if (!src) return;
  const at = (p, W) => ({ type: "image", src, file: name, px: [Math.round(w), Math.round(h)], p, w: W, h: (W * h) / w, rot: 0 }), v = 100 * gctx.anno, p = yield* pt("Resmin sol alt köşesi", { preview: (c) => [at(c, v)] });
  if (!p) return;
  const r = yield { kind: "dist", msg: `Genişlik <${fmt(v)}>`, base: p, def: v, preview: (c) => [at(p, Math.max(1e-3, Math.abs(c[0] - p[0])))] }, W = r.type === "number" ? r.v : r.type === "point" ? Math.abs(r.p[0] - p[0]) : v;
  if (W > 0) { const e = mk(at(p, W)); setEntities((l) => [e, ...l]); }
}, {});

// ---------- text ----------
register("TXT2MTXT", function* () {
  const ids = yield* sel("Tek satırlık metinleri seçin"), T = ids?.map(byId).filter((e) => e.type === "text").sort((a, b) => b.p[1] - a.p[1] || a.p[0] - b.p[0]);
  if (!T?.length) return;
  setEntities((l) => [...l.filter((e) => !T.includes(e)), { ...T[0], id: uid(), ...(T.some((t) => t.rich) ? { rich: true } : {}), text: T.map((t) => (T.some((x) => x.rich) && !t.rich ? escapeRich(t.text) : t.text)).join("\n") }]); done();
}, {});
register("TCOUNT", function* () {
  const ids = yield* sel("Numaralandırılacak metinleri seçin"); if (!ids) return;
  const start = (yield* num("Başlangıç sayısı", 1)) ?? 1, step = (yield* num("Artış", 1)) ?? 1, o = yield* pick("Yerleşim", "O:Üzerine_yaz P:Öne_ekle S:Sona_ekle", "P");
  const T = ids.map(byId).filter((e) => e.type === "text").sort((a, b) => b.p[1] - a.p[1] || a.p[0] - b.p[0]);
  replace(Object.fromEntries(T.map((e, i) => { const n = fmt(start + i * step); return [e.id, { ...e, text: o === "O" ? n : o === "P" ? `${n} ${e.text}` : `${e.text} ${n}` }]; }))); done();
}, {});
register("TCASE", function* () {
  const ids = yield* sel("Metinleri seçin"), o = ids && (yield* pick("Harfler", "U:BÜYÜK L:küçük T:Baş_Harfler S:Cümle_düzeni", "U"));
  if (!o) return;
  const up = (s) => s.toLocaleUpperCase("tr-TR"), lo = (s) => s.toLocaleLowerCase("tr-TR"), f = { U: up, L: lo, T: (s) => lo(s).replace(/(^|\s)(\S)/g, (_, a, b) => a + up(b)), S: (s) => lo(s).replace(/(^\s*|[.!?]\s+)(\S)/g, (_, a, b) => a + up(b)) }[o];
  replace(Object.fromEntries(ids.map(byId).filter((e) => e.type === "text" || e.type === "leader").map((e) => [e.id, { ...e, text: e.rich ? String(e.text).split(/(\\[HWQTACcfFSp][^;]*;|\\.)/).map((x, i) => (i % 2 ? x : f(x))).join("") : f(String(e.text)) }]))); done();
}, {});
register("ARCTEXT", function* () {
  const r = yield* ent("Yay veya daire seçin"), e = r?.e && pieceAt(r.e, r.p);
  if (!e?.r) return log("Yay veya daire seçin", "err");
  const s = yield* txt("Metin"), h = s && (yield* gap("Yükseklik", null, doc().settings.textH)), inner = h && (yield* pick("Yer", "O:Yayın_dışı I:Yayın_içi", "O")) === "I";
  if (!h) return;
  const H = h * gctx.anno, R = inner ? e.r - H * 0.4 - H : e.r + H * 0.4, W = [...s].map((c) => textWidth(c, H) + H * 0.1), total = W.reduce((a, b) => a + b, 0) / R, am = e.type === "arc" ? e.a0 + normA(e.a1 - e.a0) / 2 : Math.PI / 2, group = uid("g");
  let a = am + total / 2;
  addEnts(...[...s].map((c, i) => { const m = a - W[i] / R / 2; a -= W[i] / R; return { type: "text", anno: true, p: polar(e.c, R, m), h, rot: m - Math.PI / 2, align: "center", text: c, group }; }).filter((t) => t.text !== " "));
}, { alias: ["YAYMETIN"] });
register("FIELD", function* () {
  const k = yield* pick("Alan", "tarih:Tarih saat:Saat ad:Çizim_adı title:Antet_başlığı number:Çizim_no creator:Çizen alan:Nesne_alanı uzunluk:Nesne_uzunluğu", "tarih");
  let id = "";
  if (k === "alan" || k === "uzunluk") { const r = yield* ent("Nesneyi seçin"); if (!r) return; id = `:${r.id}`; }
  const e = { type: "text", anno: true, h: doc().settings.textH, rot: 0, text: `%<${k}${id}>%`, ...(doc().curStyle ? { st: doc().curStyle } : {}) }, p = yield* pt("Yeri", { preview: (c) => [{ ...e, p: c }] });
  if (p) addEnts({ ...e, p });
}, { alias: ["ALANMETNI"] });

// ---------- tools ----------
register("CAL", function* () { const s = yield* txt("Hesap (örn. (12+3)*4, sqrt(2), sin(30))"), v = s && calc(s); if (s) log(v == null ? "Hesap anlaşılamadı" : `${s} = ${fmt(v, 10)}`, v == null ? "err" : "result"); }, { alias: ["QUICKCALC", "HESAP"], transparent: true });
// Plays the lines of a script file as if they were typed; ; starts a comment, an empty line is Enter.
export function playScript(text) {
  const L = text.replace(/\r/g, "").split("\n");
  if (L[L.length - 1] === "") L.pop();
  for (const l of L) { if (l.trim()[0] === ";") continue; if (!l.trim()) submitText(""); else if (getState().prompt?.kind === "text") submitText(l); else l.trim().split(/\s+/).forEach((w) => submitText(w)); }
  return L.length;
}
register("SCRIPT", async () => { const { pickFile } = await import("./io"), f = await pickFile(".scr,.txt"); if (f) log(`${f.name}: ${playScript(await f.text())} satır çalıştırıldı`, "result"); }, { alias: ["SCR", "BETIK"] });
// Finds and repairs damaged objects
export function audit(d) {
  const ok = (v) => (typeof v === "number" ? isFinite(v) : Array.isArray(v) ? v.every(ok) : true), seen = new Set(), names = new Set(d.layers.map((l) => l.name)), found = [];
  const clean = (l) => l.flatMap((e) => {
    let n = e;
    if (!e?.type || !Object.values(e).every(ok) || (e.type === "polyline" && !(e.pts?.length > 1)) || (e.type === "circle" && !(e.r > 0)) || (e.type === "hatch" && !e.loops?.length)) { found.push(`geçersiz ${e?.type || "nesne"} silindi`); return []; }
    if (!e.id || seen.has(e.id)) { n = { ...n, id: uid() }; found.push("yinelenen kimlik yenilendi"); }
    if (!names.has(e.layer || "0")) { n = { ...n, layer: "0" }; found.push(`bilinmeyen "${e.layer}" katmanı 0 yapıldı`); }
    if (e.type === "insert" && !d.blocks[e.name]) { found.push(`tanımı olmayan "${e.name}" bloğu silindi`); return []; }
    seen.add(n.id);
    return [n];
  });
  const entities = clean(d.entities), blocks = Object.fromEntries(Object.entries(d.blocks).map(([k, b]) => [k, { ...b, entities: clean(b.entities) }]));
  return { doc: { ...d, entities, blocks }, found };
}
register("AUDIT", () => { const r = audit(doc()); if (r.found.length) commit(() => r.doc); log(r.found.length ? `${r.found.length} hata onarıldı: ${[...new Set(r.found)].join(", ")}` : "Hata bulunmadı", "result"); }, { alias: ["RECOVER", "DENETLE"] });
register("TABLEIMPORT", async () => {
  const { pickFile } = await import("./io"), f = await pickFile(".csv,.txt,.tsv");
  if (!f) return;
  const s = await f.text(), head = s.split("\n")[0], sep = ["\t", ";", ","].sort((a, b) => head.split(b).length - head.split(a).length)[0], rows = [[""]];
  let q = false;
  for (let i = 0; i < s.length; i++) { const c = s[i], r = rows[rows.length - 1]; if (c === '"') { if (q && s[i + 1] === '"') { r[r.length - 1] += '"'; i++; } else q = !q; } else if (!q && c === sep) r.push(""); else if (!q && c === "\n") rows.push([""]); else if (c !== "\r") r[r.length - 1] += c; }
  const cells = rows.filter((r) => r.some((x) => x.trim())), cols = Math.max(...cells.map((r) => r.length)), h = doc().settings.textH;
  if (!cells.length) return log("Dosyada satır yok", "err");
  runtime.tableDraft = { type: "table", anno: true, rows: cells.length, cols, cw: 30, cws: Array.from({ length: cols }, (_, j) => Math.max(10, ...cells.map((r) => textWidth(r[j] || "", h) + 4))), rh: h * 2, h, cells: cells.map((r) => Array.from({ length: cols }, (_, j) => r[j] || "")) };
  run("TABLEPLACE");
}, { alias: ["TABLOAL"] });
register("TABLEPLACE", function* () { const t = runtime.tableDraft, p = t && (yield* pt("Tablo sol üst köşesi", { preview: (c) => [{ ...t, p: c }] })); if (p) addEnts({ ...t, p }); }, {});
register("MOCORO", function* () {
  // Move, copy, rotate and scale in one command
  const ids = yield* sel(); if (!ids) return;
  const b = yield* pt("Taban noktası"); if (!b) return;
  let E = ids.map(byId), at = b;
  for (;;) {
    const o = yield* pick("Seçenek", "M:Taşı C:Kopyala R:Döndür S:Ölçekle"); if (!o) break;
    let m = null;
    if (o === "M" || o === "C") { const p = yield* pt("İkinci nokta", { base: at, preview: (c) => E.map((e) => transform(e, mTranslate(c[0] - at[0], c[1] - at[1]))) }); if (!p) continue; m = mTranslate(p[0] - at[0], p[1] - at[1]); if (o === "C") { setEntities((l) => [...l, ...E.map((e) => ({ ...transform(e, m), id: uid() }))]); continue; } at = p; }
    if (o === "R") { const a = yield* angle("Açı", at, 0); if (!a) continue; m = mRotate(at, a); }
    if (o === "S") { const k = yield* num("Ölçek", 1); if (!(k > 0)) continue; m = [k, 0, 0, k, at[0] * (1 - k), at[1] * (1 - k)]; }
    E = E.map((e) => transform(e, m)); replace(Object.fromEntries(E.map((e) => [e.id, e])));
  }
  done();
}, {});

