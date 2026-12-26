// Surfaces, sheet metal and variants of a part.
import axios from "axios";
import { register } from "./engine";
import { getState, setState, commit, setEntities, log } from "./store";
import { fmt, uid, sub, add, gctx } from "./geom";
import { addFeature } from "./commands3d";
import { API } from "./io";
import { addRow, confOf, applyRow } from "./configs";
import { areasOf, extEntity, payload, toFrame } from "./solid";
import { sketchOf } from "./spaces";
import { choose, chooseSketch, closeSketch, curvesIn, freeName, number, oneBody, pick, pickAxis, shutGaps } from "./commandsSketch";

const doc = () => getState().doc;
const isSheet = (id) => { const b = getState().bodies.find((q) => q.id === id); return !!b && !b.solid; };
const bodiesOf = (L) => [...new Set(L.map((q) => q.body))];

// ---------- surfaces ----------
register("SURFEXTRUDE", function* () {
  const s = yield* chooseSketch("Yüzey olarak uzatılacak taslağı seçin (açık çizgi de olur)");
  if (!s) return;
  if (!curvesIn(s).length) return log("Bu taslakta çizgi yok", "err");
  const h = yield* number("Boy", 20);
  if (h) addFeature("extrude", { sketch: s, op: "surf", end: "blind", h: Math.abs(h), flip: h < 0 ? 1 : 0 }, freeName("Yüzey"));
}, { alias: ["YUZEYUZAT", "EXTRUDEDSURFACE"] });
register("SURFREVOLVE", function* () {
  const s = yield* chooseSketch("Yüzey olarak döndürülecek taslağı seçin");
  if (!s) return;
  if (!curvesIn(s).length) return log("Bu taslakta çizgi yok", "err");
  const axis = yield* pickAxis(s);
  if (axis === null) return;
  const a = yield* number("Dönme açısı°", 360);
  if (a) addFeature("revolve", { sketch: s, op: "surf", angle: Math.abs(a), flip: a < 0 ? 1 : 0, ...(axis ? { axis } : {}) }, freeName("DönelYüzey"));
}, { alias: ["YUZEYDONDUR", "REVOLVEDSURFACE"] });
register("SURFPATCH", function* () {
  closeSketch();
  const L = yield* pick("Kapalı bir halka yapan kenarları veya kapalı bir taslağı seçin, sonra Enter", ["edge", "sketch"], { multi: true });
  if (!L) return;
  const s = L.find((q) => q.ref.sketch);
  if (s) return void addFeature("patch", { sketch: s.ref.sketch }, freeName("Yama"));
  const r = yield { kind: "text", msg: "Komşu yüzeylere yumuşak geçsin mi? [Evet/Hayır] <Hayır>" };
  if (r.type !== "cancel") addFeature("patch", { refs: L.map((q) => q.ref), smooth: /^e/i.test(r.s || "") ? 1 : 0 }, freeName("Yama"));
}, { alias: ["YAMA", "FILLSURFACE"], mode: "3d" });
register("SURFPLANAR", function* () {
  closeSketch();
  const L = yield* pick("Kapalı bir taslağı veya aynı düzlemdeki kapalı kenarları seçin, sonra Enter", ["edge", "sketch"], { multi: true });
  if (!L) return;
  const s = L.find((q) => q.ref.sketch);
  addFeature("patch", s ? { sketch: s.ref.sketch, flat: 1 } : { refs: L.map((q) => q.ref), flat: 1 }, freeName("DüzlemselYüzey"));
}, { alias: ["DUZLEMSELYUZEY", "PLANARSURFACE"], mode: "3d" });
register("SURFOFFSET", function* () {
  const L = yield* pick("Ötelenecek yüzleri seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  const d = yield* number("Mesafe (0: yüzün kopyası, eksi: ters yön)", 5);
  if (d != null) addFeature("offsurf", { refs: L.map((q) => q.ref), d: Math.abs(d), flip: d < 0 ? 1 : 0 }, freeName("Öteleme"));
}, { alias: ["YUZEYOTELE", "OFFSETSURFACE"], mode: "3d" });
register("SURFTRIM", function* () {
  const t = yield* pick("Kesen yüzeyi, düzlemi veya düz yüzü seçin", ["plane", "face"], { fresh: true });
  if (!t) return;
  if (t.ref.f && !t.flat && !isSheet(t.body)) return log("Katının eğri yüzüyle kırpılamaz; önce YUZEYOTELE ile 0 mesafede kopyasını alın", "err");
  const k = yield* pick("Kırpılacak gövdenin KALACAK tarafına tıklayın", ["face"], { fresh: true, options: [] });
  if (!k) return;
  if (k.body === t.body && isSheet(t.body)) return log("Bir yüzey kendisiyle kırpılamaz", "err");
  addFeature("trim", { target: k.body, tool: t.ref, keep: k.p.map((v) => +v.toFixed(5)) }, freeName("Kırpma"));
}, { alias: ["YUZEYKIRP", "TRIMSURFACE", "PROFILKIRP", "TRIMMEMBER"], mode: "3d" });
register("SURFKNIT", function* () {
  const L = yield* pick("Dikilecek yüzeyleri seçin, sonra Enter", ["face"], { multi: true, fresh: true });
  if (!L) return;
  const ids = bodiesOf(L);
  if (ids.some((b) => !isSheet(b))) return log("Yalnızca yüzey gövdeleri dikilir; katılar için UNION kullanın", "err");
  addFeature("knit", { targets: ids, tol: 0.01, solid: 1 }, freeName("Dikiş"));
}, { alias: ["DIK3B", "KNITSURFACE", "SURFSCULPT"], mode: "3d" });
register("THICKEN", function* () {
  const q = yield* pick("Kalınlaştırılacak yüzeyi seçin", ["face"], { fresh: true });
  if (!q) return;
  if (!isSheet(q.body)) return log("Bu bir yüzey gövdesi değil", "err");
  const t = yield* number("Kalınlık (eksi: öbür yön)", 2);
  if (t) addFeature("thicken", { target: q.body, t: Math.abs(t), side: t < 0 ? "in" : "out", op: "new" }, freeName("Kalınlaştırma"));
}, { alias: ["KALINLASTIR"], mode: "3d" });

const ruled = (join) => function* () {
  const L = yield* pick(join ? "Uzatılacak yüzeyin kenarlarını seçin, sonra Enter" : "Yüzeyin başlayacağı kenarları seçin, sonra Enter", ["edge"], { multi: true });
  if (!L) return;
  if (join && L.some((q) => !isSheet(q.body))) return log("Uzatma yalnızca yüzey gövdelerinin kenarlarında çalışır", "err");
  const kind = join ? "on" : yield* choose("Yön", [["D", "Yüzün devamı", "on"], ["K", "Yüze dik", "up"], ["Y", "Bir yönde", "dir"]]);
  if (!kind) return;
  const way = kind === "dir" ? yield* pick("Yönü seçin: kenar, düz yüz veya eksen", ["axis"], { fresh: true }) : null;
  if (kind === "dir" && !way) return;
  const d = yield* number("Mesafe", 10);
  if (d) addFeature("ruled", { refs: L.map((q) => q.ref), kind, d, angle: 0, ...(way ? { dir: way.ref } : {}), ...(join ? { join: 1 } : {}) }, freeName(join ? "Uzatma" : "CetvelYüzey"));
};
register("SURFRULED", ruled(false), { alias: ["CETVELYUZEY", "RULEDSURFACE"], mode: "3d" });
register("SURFEXTEND", ruled(true), { alias: ["YUZEYBUYUT", "EXTENDSURFACE"], mode: "3d" });
register("MIDSURFACE", function* () {
  const L = yield* pick("İnce parçanın bir yanındaki yüzleri seçin, sonra Enter", ["face"], { multi: true });
  if (L) addFeature("midsurf", { refs: L.map((q) => q.ref), t: 0, hide: 1 }, freeName("OrtaYüzey"));
}, { alias: ["ORTAYUZEY"], mode: "3d" });
register("REPLACEFACE", function* () {
  const f = yield* pick("Katının değişecek düz yüzünü seçin", ["face"], { fresh: true });
  if (!f) return;
  if (!f.flat) return log("Yalnızca düz yüzler değiştirilebilir", "err");
  const to = yield* pick("Yerine geçecek yüzeyi, düz yüzü veya düzlemi seçin", ["plane", "face"], { fresh: true });
  if (to) addFeature("replace", { face: f.ref, to: to.ref, hide: 1 }, freeName("YüzDeğiştirme"));
}, { alias: ["YUZDEGISTIR"], mode: "3d" });

// ---------- moulds ----------
register("MOLDSPLIT", function* () {
  const target = yield* oneBody("Kalıbı yapılacak parçayı seçin");
  if (!target) return;
  const w = yield* pick("Kalıbın açılma yönü: kenar, düz yüz veya eksen seçin", ["axis"], { fresh: true, options: [{ key: "Z", label: "Yukarı (Z)" }] });
  if (!w) return;
  const shrink = yield* number("Çekme payı % (ABS için yaklaşık 0,5; yoksa 0)", 0);
  if (shrink == null) return;
  const m = yield* number("Parçanın çevresinde bırakılacak pay", 25);
  if (!(m > 0)) return;
  addFeature("mold", { target, dir: w === "Z" ? { axis: "Z" } : w.ref, shrink, m, over: m, under: m, hide: 0 }, freeName("Kalıp"));
  log("Üst ve alt kalıp ayrı gövdeler oldu. Aralarını açmak için MOVE3D kullanın", "result");
}, { alias: ["KALIP", "TOOLINGSPLIT", "KALIPBOL"], mode: "3d" });
register("MOLDCORE", function* () {
  const s = yield* chooseSketch("Maçanın taslağını seçin");
  if (!s || !curvesIn(s).length) return s && log("Bu taslakta kapalı şekil yok", "err");
  const target = yield* oneBody("Maçanın çıkarılacağı kalıp gövdesini seçin");
  const h = target && (yield* number("Boy (0: boydan boya, eksi: ters yön)", 0));
  if (target && h != null) addFeature("core", { target, sketch: s, a: Math.max(0, h), b: Math.max(0, -h) }, freeName("Maça"));
}, { alias: ["MACA", "SIDECORE"], mode: "3d" });

// ---------- sheet metal ----------
export const lastBase = () => [...doc().features].reverse().find((f) => f.type === "smbase")?.params;
register("SHEETBASE", function* () {
  const s = yield* chooseSketch("Sacın taslağını seçin: kapalı şekil düz sac, açık çizgi bükümlü sac olur");
  if (!s) return;
  if (!curvesIn(s).length) return log("Bu taslakta çizgi yok", "err");
  const open = !areasOf(sketchOf(doc(), s).params.ents).length, t = yield* number("Sac kalınlığı", 2);
  if (!(t > 0)) return t != null && log("Kalınlık sıfırdan büyük olmalı", "err");
  const r = yield* number("Büküm iç yarıçapı", t);
  if (!(r > 0)) return r != null && log("Yarıçap sıfırdan büyük olmalı", "err");
  const w = open ? yield* number("Genişlik", 50) : 0;
  if (open && !(w > 0)) return;
  addFeature("smbase", { sketch: s, t, r, op: "new", ...(open ? { w } : {}) }, freeName("Sac"));
}, { alias: ["SAC", "SACTABAN", "BASEFLANGE"] });
register("SHEETFLANGE", function* () {
  const L = yield* pick("Bükülecek kenarları seçin (sacın düz yüzünün kenarları), sonra Enter", ["edge"], { multi: true });
  if (!L) return;
  const h = yield* number("Bükülen kenarın dıştan boyu (eksi: öbür yöne)", 20);
  if (!h) return;
  const angle = yield* number("Büküm açısı°", 90);
  if (!(angle > 0 && angle <= 180)) return angle != null && log("Açı 0 ile 180 arasında olmalı", "err");
  addFeature("smflange", { refs: L.map((q) => q.ref), h: Math.abs(h), angle, r: lastBase()?.r ?? 2, flip: h < 0 ? 1 : 0 }, freeName("Büküm"));
}, { alias: ["SACBUK", "KENARBUK", "EDGEFLANGE"], mode: "3d" });
register("SHEETHEM", function* () {
  const L = yield* pick("Kıvrılacak kenarları seçin (sacın düz yüzünün kenarları), sonra Enter", ["edge"], { multi: true });
  if (!L) return;
  const kind = yield* choose("Kıvırma türü", [["K", "Kapalı", "closed"], ["A", "Açık", "open"], ["D", "Damla", "drop"], ["Y", "Yuvarlak", "rolled"]]);
  if (!kind) return;
  const own = {};
  if (kind === "rolled") { own.r = yield* number("İç yarıçap", 3); own.angle = own.r && (yield* number("Açı° (180 ile 340 arası)", 270)); } else own.h = yield* number("Boy", 8);
  if (kind === "open") own.gap = yield* number("Boşluk", 1);
  if (kind === "drop") own.r = yield* number("İç yarıçap", 1);
  if (Object.values(own).every((v) => v > 0)) addFeature("smhem", { refs: L.map((q) => q.ref), kind, ...own, flip: 0 }, freeName("Kıvırma"));
}, { alias: ["KIVIRMA", "HEM"], mode: "3d" });
// The sketch with the bend line and the side of the sheet that stays
function* bendLine(msg) {
  const s = yield* chooseSketch(msg);
  if (!s) return null;
  if (!curvesIn(s).length) return void log("Taslakta çizgi yok; sacın yüzüne bir taslak açıp büküm çizgisini çizin", "err");
  const f = yield* pick("Sacın düz yüzünde, YERİNDE KALACAK tarafa tıklayın", ["face"], { fresh: true });
  if (f && !f.flat) return void log("Sacın düz yüzünü seçin", "err");
  return f && { sketch: s, face: f.ref, fix: f.p.map((v) => +v.toFixed(4)), r: lastBase()?.r ?? 2, k: last.k };
}
register("SHEETBEND", function* () {
  const p = yield* bendLine("Büküm çizgisinin taslağını seçin");
  const angle = p && (yield* number("Büküm açısı° (eksi: öbür yöne)", 90));
  if (angle) addFeature("smbend", { ...p, angle: Math.abs(angle), pos: "mid", flip: angle < 0 ? 1 : 0 }, freeName("Büküm"));
}, { alias: ["TASLAKTANBUK", "SKETCHEDBEND"], mode: "3d" });
register("SHEETJOG", function* () {
  const p = yield* bendLine("Basamak çizgisinin taslağını seçin");
  const h = p && (yield* number("Yükseklik farkı (eksi: öbür yöne)", 10));
  if (h) addFeature("smjog", { ...p, h: Math.abs(h), angle: 90, flip: h < 0 ? 1 : 0 }, freeName("Basamak"));
}, { alias: ["BASAMAK", "JOG"], mode: "3d" });
register("SHEETCORNER", function* () {
  const L = yield* pick("Köşede karşılaşan iki bükülmüş kenarın dar uç yüzlerini seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  if (L.length !== 2) return log("Tam iki uç yüzü seçin", "err");
  const gap = yield* number("Aradaki boşluk", 0.1);
  if (gap > 0) addFeature("smcorner", { refs: L.map((q) => q.ref), kind: "over", gap }, freeName("Köşe"));
}, { alias: ["KOSEKAPAT", "CLOSEDCORNER"], mode: "3d" });
register("SHEETCONVERT", function* () {
  const f = yield* pick("Katının yerinde kalacak düz yüzünü seçin", ["face"], { fresh: true });
  if (!f) return;
  if (!f.flat) return log("Düz bir yüz seçin", "err");
  const L = yield* pick("Büküm olacak kenarları seçin, sonra Enter (öteki köşeler açılır)", ["edge"], { fresh: true, multi: true });
  if (!L) return;
  const t = yield* number("Sac kalınlığı", 2), r = t > 0 ? yield* number("Büküm iç yarıçapı", t) : 0;
  if (r > 0) addFeature("smconvert", { face: f.ref, refs: L.map((q) => q.ref), t, r, gap: 0.5, out: 0 }, freeName("Sac"));
}, { alias: ["SACACEVIR", "CONVERTTOSHEETMETAL"], mode: "3d" });
// Shapes pressed into the sheet
register("SHEETFORM", function* () {
  const kind = yield* choose("Şekillendirme takımı", [["Y", "Yuvarlak kabartma", "round"], ["D", "Dikdörtgen kabartma", "rect"], ["P", "Panjur", "louver"], ["K", "Köprü", "bridge"], ["B", "Boyunlu delik", "collar"], ["T", "Taslaktaki biçim", "own"]]);
  if (!kind) return;
  let shape = null;
  if (kind === "own") {
    shape = yield* chooseSketch("Kabartılacak kapalı şeklin taslağını seçin");
    if (!shape) return;
    shutGaps(shape);
    if (!areasOf(sketchOf(doc(), shape).params.ents).length) return log("Bu taslakta kapalı şekil yok", "err");
  }
  const f = yield* pick(kind === "own" ? "Sacın, biçimin çıkacağı taraftaki düz yüzünü seçin" : "Takımın yerini sacın düz yüzünde tıklayın (o yana çıkar)", ["face"], { fresh: true });
  if (!f) return;
  if (!f.flat) return log("Sacın düz yüzünü seçin", "err");
  const [u, v] = toFrame(f.frame, f.p).map((q) => +q.toFixed(2)), p = { face: f.ref, kind, ...(shape ? { shape } : { u, v, angle: 0 }) };
  if (kind === "round" || kind === "collar") p.d = yield* number("Çap", kind === "collar" ? 12 : 20);
  else if (kind !== "own") { p.l = yield* number("Boy", 40); p.w = p.l > 0 ? yield* number("En", { louver: 12, bridge: 8 }[kind] || 20) : 0; }
  if ([p.d, p.l, p.w].some((q) => q !== undefined && !(q > 0))) return;
  p.h = yield* number("Yükseklik", kind === "collar" ? 5 : 6);
  if (!(p.h > 0)) return;
  addFeature("smform", { ...p, r: kind === "collar" ? 0.5 : 1, ...(kind === "collar" ? {} : { taper: 20 }), flip: 0 }, freeName({ louver: "Panjur", bridge: "Köprü", collar: "BoyunluDelik" }[kind] || "Kabartma"));
}, { alias: ["SEKILLENDIR", "FORMINGTOOL", "PANJUR"], mode: "3d" });
register("SHEETRELIEF", function* () {
  const f = yield* pick("Bükümlerin çevrelediği düz yüzü seçin; bütün köşeleri boşaltılır", ["face"]);
  if (!f) return;
  if (!f.flat) return log("Sacın düz yüzünü seçin", "err");
  const kind = yield* choose("Boşaltmanın biçimi", [["Y", "Yuvarlak", "round"], ["K", "Kare", "square"], ["U", "Uzun yuvarlak (merkeze doğru)", "obround"]]), d = kind && (yield* number("Çap veya kenar", 4));
  if (d > 0) addFeature("smrelief", { face: f.ref, kind, d }, freeName("KöşeBoşaltma"));
}, { alias: ["KOSEBOSALT", "CORNERRELIEF"], mode: "3d" });
register("SHEETLOFT", function* () {
  closeSketch();
  const L = yield* pick("Sacın iki ucundaki taslakları seçin, sonra Enter", ["sketch"], { multi: true });
  if (!L) return;
  if (L.length !== 2) return log("Tam iki taslak seçin", "err");
  const ids = L.map((q) => q.ref.sketch), closed = areasOf(sketchOf(doc(), ids[0]).params.ents).length > 0, t = yield* number("Sac kalınlığı", 2);
  if (!(t > 0)) return;
  const gap = closed ? yield* number("Ek yerindeki boşluk", 1) : 0;
  if (closed && !(gap > 0)) return;
  addFeature("smloft", { sketches: ids, t, ...(closed ? { gap } : {}), op: "new", flip: 0 }, freeName("LoftBüküm"));
}, { alias: ["LOFTBUKUM", "LOFTEDBEND"], mode: "3d" });
export const last = { k: 0.44 };
// Pieces of one bend, as a hole in it leaves them, count as one
function bendNo(rows, b) {
  const [ux, uy] = sub(b.p2, b.p1), L = Math.hypot(ux, uy), off = (p, r) => Math.abs((r.p2[0] - r.p1[0]) * (p[1] - r.p1[1]) - (r.p2[1] - r.p1[1]) * (p[0] - r.p1[0])) / Math.hypot(...sub(r.p2, r.p1));
  const i = rows.findIndex((r) => r.up === b.up && Math.abs(r.angle - b.angle) < 0.01 && Math.abs(r.r - b.r) < 1e-3 && off(b.p1, r) < 0.01 && off(b.p2, r) < 0.01);
  if (i < 0) return rows.push({ ...b, l: L });
  rows[i].l += L;
  return i + 1;
}
// Puts the flat pattern into the 2D drawing: the outline on layer 0, bend lines on a layer of their own
// table: a list of the bends under it, numbered as in the drawing
export async function drawFlat(params, features, table = false) {
  const { data: q } = await axios.post(`${API}/cad/flat`, { features, params });
  const L = "Büküm", M = "Şekillendirme", o = [0, 0], all = [...q.curves].flatMap((c) => (c.t === "line" ? [c.p1, c.p2] : c.t === "poly" ? c.pts : [sub(c.c, [c.r, c.r]), add(c.c, [c.r, c.r])])), right = Math.max(0, ...(doc().model || doc().entities).flatMap((e) => (e.p1 && e.p2 ? [e.p1[0], e.p2[0]] : e.pts ? e.pts.map((p) => p[0]) : e.c ? [e.c[0] + (e.r || e.rx || 0)] : [])));
  o[0] = (right ? right + 20 * gctx.anno : 0) - Math.min(...all.map((p) => p[0])); o[1] = -Math.min(...all.map((p) => p[1]));
  const at = (p) => add(p, o), move = (c) => ({ ...c, ...(c.p1 ? { p1: at(c.p1), p2: at(c.p2) } : {}), ...(c.c ? { c: at(c.c) } : {}), ...(c.pts ? { pts: c.pts.map(at) } : {}) }), g = uid("g");
  const out = q.curves.map((c) => extEntity(move(c), { id: uid(), layer: "0", color: "BYLAYER", group: g }));
  const rows = [];
  for (const b of q.bends) {
    const p1 = at(b.p1), p2 = at(b.p2), a = Math.atan2(p2[1] - p1[1], p2[0] - p1[0]), rot = a > Math.PI / 2 + 1e-6 ? a - Math.PI : a <= -Math.PI / 2 + 1e-6 ? a + Math.PI : a, h = doc().settings.dimtxt;
    out.push({ id: uid(), type: "line", layer: L, color: "BYLAYER", group: g, p1, p2 });
    out.push({ id: uid(), type: "text", anno: true, layer: L, color: "BYLAYER", group: g, h: h * 0.8, rot, align: "center", p: add([(p1[0] + p2[0]) / 2, (p1[1] + p2[1]) / 2], [-Math.sin(rot) * h * 0.4 * gctx.anno, Math.cos(rot) * h * 0.4 * gctx.anno]), text: `${table ? `${bendNo(rows, b)}: ` : ""}${b.up ? "YUKARI" : "AŞAĞI"} ${fmt(b.angle, 1)}° R${fmt(b.r, 2)}` });
  }
  if (table && rows.length) {
    const h = doc().settings.textH, cells = [["No", "Yön", "Açı", "İç yarıçap", "Boy (mm)"], ...rows.map((b, i) => [String(i + 1), `${b.up ? "Yukarı" : "Aşağı"}${b.cross ? " (çapraz kırma)" : ""}`, `${fmt(b.angle, 1)}°`, fmt(b.r, 2), fmt(b.l, 1)])];
    out.push({ id: uid(), type: "table", anno: true, p: [Math.min(...all.map((p) => p[0])) + o[0], -12 * gctx.anno], rows: cells.length, cols: 5, cw: 24, cws: [12, 48, 18, 26, 24], rh: h * 2.8, h, cells, layer: "0", color: "BYLAYER" });
  }
  out.push(...(q.forms || []).map((c) => extEntity(move(c), { id: uid(), layer: M, color: "BYLAYER", group: g })));
  if (q.forms?.length && !doc().layers.some((l) => l.name === M)) commit((d) => ({ ...d, layers: [...d.layers, { name: M, color: "#5ac8fa", ltype: "Dashed", on: true, locked: false, lw: 0.25 }] }));
  if (!doc().layers.some((l) => l.name === L)) commit((d) => ({ ...d, layers: [...d.layers, { name: L, color: "#ff9f0a", ltype: "Center", on: true, locked: false, lw: 0.25 }] }));
  setEntities((l) => [...l, ...out]);
  setState({ mode: "2d", ribbon: "giris", area: "2d", zoomFit2d: Date.now() });
  log(`Açınım çizildi: ${fmt(q.w, 2)} × ${fmt(q.h, 2)} mm, kalınlık ${fmt(q.t, 2)}, ${q.bends.length} büküm. Büküm çizgileri "${L}" katmanında; lazer kesim için DXF alırken bu katmanı kapatabilirsiniz`, "result");
}
register("SHEETFLAT", function* () {
  const F = doc().features, old = F.find((f) => f.type === "smflat" && !f.suppressed);
  const q = old ? { ref: old.params.face } : yield* pick("Açınımda yerinde kalacak düz yüzü seçin", ["face"]);
  if (!q) return;
  const k = old ? old.params.k ?? 0.44 : yield* number("K katsayısı (nötr eksenin yeri, çoğu sac için 0.4 ile 0.5 arası)", last.k);
  if (!(k > 0 && k < 1)) return k != null && log("K katsayısı 0 ile 1 arasında olmalı", "err");
  last.k = k;
  const r = yield { kind: "text", msg: `Açınım nereye? [Çizim (2B)/Model (3B)${old ? "/Geri katla" : ""}] <Çizim>` };
  if (r.type === "cancel") return;
  const a = (r.s || "").trim().toLocaleLowerCase("tr");
  if (old && a[0] === "g") { commit((d) => ({ ...d, features: d.features.map((f) => (f.id === old.id ? { ...f, suppressed: true } : f)) })); return log("Parça yeniden bükülü", "result"); }
  if (a[0] === "m") {
    if (old) return log("Parça zaten açık gösteriliyor", "warn");
    addFeature("smflat", { face: q.ref, k }, freeName("Açınım"));
    return log("Parça açık gösteriliyor. Geri katlamak için ACINIM komutunu yeniden verin ya da listede Açınım'ı bastırın");
  }
  drawFlat({ face: q.ref, k }, payload(doc(), old ? { upTo: old.id } : {})).catch((e) => log(`Açınım yapılamadı: ${e.response?.data?.detail || e.message}`, "err"));
}, { alias: ["ACINIM", "FLATPATTERN", "UNFOLD"], mode: "3d" });

// ---------- variants of a part ----------
register("CONFIGS", () => setState({ dialog: "configs" }), { alias: ["CESITLER", "KONFIGURASYON", "CONFIGURATIONS", "DESIGNTABLE"] });
export function switchTo(id, part = doc().part) {
  const row = confOf(doc(), part)?.rows.find((r) => r.id === id), err = row && commit((d) => applyRow(d, part, id));
  if (row && !err) log(`${row.name} çeşidi kullanılıyor`, "result");
  return err;
}
export const newRow = (part = doc().part) => commit((d) => addRow(d, part));
