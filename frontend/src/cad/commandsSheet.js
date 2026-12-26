// Sheet metal: tabs, mitred and swept flanges, corners, unbending and bending again, cuts, ribs, tabs in slots, vents, bend table.
import { register } from "./engine";
import { getState, commit, log } from "./store";
import { fmt } from "./geom";
import { addFeature } from "./commands3d";
import { areasOf, payload } from "./solid";
import { sketchOf } from "./spaces";
import { drawFlat, last, lastBase } from "./commandsSurf";
import { choose, chooseSketch, closeSketch, curvesIn, freeName, number, pick, shutGaps } from "./commandsSketch";

const doc = () => getState().doc;
const refsOf = (L) => L.map((q) => q.ref);
const radius = () => lastBase()?.r ?? 2;
const flatFace = (f, msg = "Sacın düz bir yüzünü seçin") => (f && !f.flat ? void log(msg, "err") : f);
function* closedSketch(msg) {
  const s = yield* chooseSketch(msg);
  if (!s) return null;
  shutGaps(s);
  return areasOf(sketchOf(doc(), s).params.ents).length ? s : void log("Bu taslakta kapalı şekil yok", "err");
}

// ---------- flanges ----------
register("SHEETTAB", function* () {
  const s = yield* closedSketch("Sekmenin sac yüzüne çizilmiş kapalı taslağını seçin");
  if (s) addFeature("smtab", { sketch: s }, freeName("Sekme"));
}, { alias: ["SEKME", "SACSEKME", "TAB"], mode: "3d" });
register("SHEETMITER", function* () {
  const L = yield* pick("Flanşın izleyeceği komşu kenarları seçin (sacın aynı yüzünde), sonra Enter", ["edge"], { fresh: true, multi: true });
  if (!L) return;
  const kind = yield* choose("Profil", [["L", "L (tek büküm)", "L"], ["C", "C (içe dönen)", "C"], ["Z", "Z (dışa dönen)", "Z"], ["T", "Taslaktaki çizgi", "own"]]);
  if (!kind) return;
  const p = { refs: refsOf(L), r: radius(), gap: 0.5 };
  if (kind === "own") {
    p.sketch = yield* chooseSketch("İlk seçilen kenara dik düzlemdeki açık profil taslağını seçin");
    if (!p.sketch) return;
    if (!curvesIn(p.sketch).length) return log("Bu taslakta çizgi yok", "err");
  } else {
    const h = yield* number("Dıştan boy (eksi: öbür yöne)", 20);
    if (!h) return;
    Object.assign(p, { kind, h: Math.abs(h), angle: 90, pos: "out", flip: h < 0 ? 1 : 0 });
    if (kind !== "L") { p.w = yield* number("Dönüş boyu", 10); if (!(p.w > 0)) return; }
  }
  addFeature("smmiter", p, freeName("ÇevreselFlanş"));
}, { alias: ["CEVRESELFLANS", "MITERFLANGE"], mode: "3d" });
register("SHEETSWEPT", function* () {
  const s = yield* chooseSketch("Açık profil taslağını seçin (düz çizgiler, köşeler kendiliğinden bükülür)");
  if (!s) return;
  if (!curvesIn(s).length) return log("Bu taslakta çizgi yok", "err");
  const b = yield* pick("Yolu seçin: bir taslak veya model kenarları (kenarlardan sonra Enter)", ["path", "edge"], { fresh: true, multi: true });
  if (!b) return;
  const w = b.find((q) => q.ref.sketch), t = yield* number("Sac kalınlığı", lastBase()?.t ?? 2);
  if (t > 0) addFeature("smswept", { sketch: s, ...(w ? { path: w.ref.sketch } : { refs: refsOf(b) }), t, r: radius(), op: "new", flip: 0 }, freeName("SüpürmeFlanş"));
}, { alias: ["SUPURMEFLANS", "SWEPTFLANGE"], mode: "3d" });
register("SHEETCROSS", function* () {
  const f = flatFace(yield* pick("Çapraz kırılacak düz yüzü seçin", ["face"]));
  if (!f) return;
  const angle = yield* number("Kırma açısı° (eksi: öbür yöne)", 1);
  if (!angle) return;
  addFeature("smcross", { face: f.ref, angle: Math.abs(angle), r: radius(), flip: angle < 0 ? 1 : 0 }, freeName("ÇaprazKırma"));
  log("Çapraz kırma modelde çizgi olarak görünür, açınımda büküm çizgisi olarak çıkar; sacın biçimi değişmez", "result");
}, { alias: ["CAPRAZKIRMA", "CROSSBREAK"], mode: "3d" });

// ---------- corners ----------
register("SHEETWELD", function* () {
  const L = yield* pick("Köşede karşılaşan iki bükülmüş kenarın dar uç yüzlerini seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  if (L.length !== 2) return log("Tam iki uç yüzü seçin", "err");
  const r = yield* number("Kaynağın dış kavisi (0: keskin)", 0);
  if (r >= 0 && r != null) addFeature("smweld", { refs: refsOf(L), r }, freeName("KaynaklıKöşe"));
}, { alias: ["KAYNAKLIKOSE", "WELDEDCORNER"], mode: "3d" });
register("SHEETBREAK", function* () {
  const L = yield* pick("Köşeleri kırılacak sac yüzlerini veya köşelerin kısa kenarlarını seçin, sonra Enter", ["face", "edge"], { multi: true });
  if (!L) return;
  const kind = yield* choose("Köşe biçimi", [["P", "Pah", "chamfer"], ["Y", "Yuvarlak", "round"]]), d = kind && (yield* number(kind === "round" ? "Yarıçap" : "Pah mesafesi", 3));
  if (d > 0) addFeature("smbreak", { refs: refsOf(L), kind, d, which: "out" }, freeName("KöşeKırma"));
}, { alias: ["KOSEKIR", "KOSEBUDA", "BREAKCORNER"], mode: "3d" });
register("SHEETNOTCH", function* () {
  const L = yield* pick("Bükümlerin yuvarlak yüzlerini seçin, sonra Enter (düz bir yüz: parçanın bütün bükümleri)", ["face"], { multi: true });
  if (!L) return;
  const kind = yield* choose("Çentik biçimi", [["U", "Üçgen", "tri"], ["Y", "Yuvarlak uçlu", "round"], ["D", "Dikdörtgen", "rect"]]), d = kind && (yield* number("Derinlik", 1));
  if (d > 0) addFeature("smnotch", { refs: refsOf(L), kind, w: Math.min(2, 2 * d), d }, freeName("BükümÇentiği"));
}, { alias: ["BUKUMCENTIGI", "BENDNOTCH"], mode: "3d" });

// ---------- flat and bent again ----------
register("SHEETUNFOLD", function* () {
  const f = flatFace(yield* pick("Yerinde kalacak düz yüzü seçin", ["face"], { fresh: true }));
  if (!f) return;
  const r = yield { kind: "pick", msg: "Açılacak bükümlerin yuvarlak yüzlerini seçin, sonra Enter <hepsi>", accept: ["face"], multi: true, fresh: true };
  if (r.type === "cancel") return;
  const L = (r.picks || []).filter((q) => !q.flat);
  addFeature("smunfold", { face: f.ref, ...(L.length ? { refs: refsOf(L) } : {}), k: last.k }, freeName("KatlarıAç"));
  log("Katlar açıldı. Şimdi büküm yerlerinin üstünden de kesebilirsiniz; sonra KATLA komutuyla geri bükün", "result");
}, { alias: ["KATLARIAC", "SACAC"], mode: "3d" });
register("SHEETFOLD", function* () { // eslint-disable-line require-yield
  const F = doc().features.filter((f) => !f.suppressed), shut = new Set(F.filter((f) => f.type === "smfold").map((f) => f.params.of)), open = [...F].reverse().find((f) => f.type === "smunfold" && !shut.has(f.id));
  if (!open) return log("Katları açılmış bir sac yok; önce KATLARIAC kullanın", "warn");
  addFeature("smfold", { of: open.id }, freeName("Katla"));
}, { alias: ["KATLA", "SACKATLA", "FOLD"], mode: "3d" });
register("SHEETRIP", function* () {
  const L = yield* pick("İçi boş katının açılacak dış köşe kenarlarını seçin, sonra Enter", ["edge"], { multi: true });
  if (!L) return;
  const gap = yield* number("Aradaki boşluk", 0.5);
  if (gap > 0) addFeature("smrip", { refs: refsOf(L), way: "a", gap }, freeName("Ayrım"));
}, { alias: ["AYRIMHATTI", "KOSEAYIR", "RIP"], mode: "3d" });
register("SHEETINSERTBENDS", function* () {
  const f = flatFace(yield* pick("İçi boş, eşit kalınlıkta parçanın yerinde kalacak düz yüzünü seçin", ["face"]), "Düz bir yüz seçin");
  const r = f && (yield* number("Büküm iç yarıçapı", radius()));
  if (r > 0) addFeature("sminsert", { face: f.ref, r, gap: 0.5 }, freeName("BükümEkle"));
}, { alias: ["BUKUMEKLE", "INSERTBENDS"], mode: "3d" });
register("SHEETNOBENDS", function* () { // eslint-disable-line require-yield
  const f = [...doc().features].reverse().find((q) => q.type === "sminsert");
  if (!f) return log("Modelde Büküm Ekle özelliği yok", "warn");
  commit((d) => ({ ...d, features: d.features.map((q) => (q.id === f.id ? { ...q, suppressed: !f.suppressed } : q)) }));
  log(f.suppressed ? "Bükümler geri geldi" : "Parça büküm eklenmeden önceki keskin köşeli hâlinde. Bükümleri geri getirmek için komutu yeniden verin", "result");
}, { alias: ["BUKUMYOK", "NOBENDS"], mode: "3d" });

// ---------- cuts and shapes ----------
register("SHEETNORMALCUT", function* () {
  const s = yield* closedSketch("Kesilecek kapalı taslağı seçin");
  if (!s) return;
  const way = yield* choose("Yön", [["I", "İki yana boydan boya", "both"], ["O", "Taslağın önüne", "front"], ["A", "Taslağın arkasına", "back"]]);
  if (way) addFeature("smnormal", { sketch: s, way, h: 0 }, freeName("NormalKesme"));
}, { alias: ["NORMALKESME", "NORMALCUT"], mode: "3d" });
register("SHEETGUSSET", function* () {
  const L = yield* pick("Bayrak basılacak bükümün yuvarlak yüzünü seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  if (L.some((q) => q.flat)) return log("Bükümün yuvarlak yüzünü seçin", "err");
  const a = yield* number("Bayrağın iki duvardaki boyu", 12), t = lastBase()?.t ?? 2, w = a > 0 ? yield* number("Eni (sac kalınlığının iki katından büyük)", Math.max(8, 4 * t)) : 0, n = w > 0 ? yield* number("Adet", 1) : 0;
  if (n >= 1) addFeature("smgusset", { refs: refsOf(L), a, w, n: Math.round(n), at: 50 }, freeName("Bayrak"));
}, { alias: ["BAYRAK", "SACBAYRAK", "SHEETMETALGUSSET"], mode: "3d" });
register("SHEETTABSLOT", function* () {
  const a = flatFace(yield* pick("Sekmelerin çıkacağı sacın dar kenar yüzünü seçin", ["face"], { fresh: true }), "Dar yüz düz olmalı");
  const b = a && flatFace(yield* pick("Yuvaların açılacağı sacın, o kenara bakan düz yüzünü seçin", ["face"], { fresh: true }));
  if (!b) return;
  const n = yield* number("Sekme sayısı", 3), l = n >= 1 ? yield* number("Sekme boyu", 10) : 0, c = l > 0 ? yield* number("Yuvada her yandaki boşluk", 0.1) : null;
  if (c >= 0 && c != null) addFeature("smtabslot", { edge: a.ref, face: b.ref, n: Math.round(n), l, c, h: 0 }, freeName("SekmeYuva"));
}, { alias: ["SEKMEYUVA", "TABANDSLOT"], mode: "3d" });
register("SHEETVENT", function* () {
  const s = yield* closedSketch("Menfezin dış sınırını gösteren kapalı taslağı seçin (içindeki çizgiler kaburga, kapalı şekiller halka olur)");
  if (!s) return;
  const own = curvesIn(s).length > 1 && areasOf(sketchOf(doc(), s).params.ents).length > 1;
  const ribs = yield* number("Eşit aralıklı kaburga sayısı", own ? 0 : 3), w = ribs >= 0 && ribs != null ? yield* number("Kaburga eni", 3) : 0;
  if (w > 0) addFeature("smvent", { sketch: s, ribs: Math.round(ribs), w, angle: 0, rings: 0, rw: 3, r: 0 }, freeName("Menfez"));
}, { alias: ["MENFEZ", "VENT"], mode: "3d" });

// ---------- bend table and K factor ----------
register("SHEETBENDTABLE", function* () {
  closeSketch();
  const F = doc().features, old = F.find((f) => f.type === "smflat" && !f.suppressed), q = old ? { ref: old.params.face } : flatFace(yield* pick("Açınımda yerinde kalacak düz yüzü seçin", ["face"]));
  if (!q) return;
  const k = old ? old.params.k ?? 0.44 : yield* number("K katsayısı", last.k);
  if (!(k > 0 && k < 1)) return k != null && log("K katsayısı 0 ile 1 arasında olmalı", "err");
  last.k = k;
  drawFlat({ face: q.ref, k }, payload(doc(), old ? { upTo: old.id } : {}), true).catch((e) => log(`Açınım yapılamadı: ${e.response?.data?.detail || e.message}`, "err"));
}, { alias: ["BUKUMTABLOSU", "BENDTABLE"], mode: "3d" });
// From a trial piece: how long the bend's neutral line is, and so where it lies
export function kFactor({ flat, a, b, t, r, angle }) {
  const q = (angle * Math.PI) / 180, back = (r + t) * Math.tan(Math.min(q, Math.PI / 2) / 2), allow = flat - (a - back) - (b - back);
  return (allow / q - r) / t;
}
register("SHEETKFACTOR", function* () {
  const ask = [["t", "Deneme parçasının kalınlığı", lastBase()?.t ?? 2], ["r", "Ölçülen büküm iç yarıçapı", radius()], ["angle", "Büküm açısı°", 90], ["flat", "Bükmeden önceki toplam boy", 100], ["a", "Büküldükten sonra birinci kolun dıştan boyu", 50], ["b", "İkinci kolun dıştan boyu", 53.5]], v = {};
  for (const [key, msg, d] of ask) { v[key] = yield* number(msg, d); if (!(v[key] > 0)) return; }
  if (v.angle > 180) return log("Açı en çok 180 derece olabilir", "err");
  const k = kFactor(v);
  if (!(k > 0 && k < 1)) return log(`Bu ölçülerden K = ${fmt(k, 3)} çıkıyor; 0 ile 1 arasında olmalı. Ölçüleri denetleyin`, "err");
  last.k = +k.toFixed(4);
  log(`K katsayısı ${fmt(k, 3)}. Bundan sonraki büküm ve açınımlarda bu değer önerilir`, "result");
}, { alias: ["KKATSAYISI", "KFACTOR"] });
