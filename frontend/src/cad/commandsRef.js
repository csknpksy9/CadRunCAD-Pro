// Reference points, coordinate systems and curves in space, holes in steps, studs, regions, boundary solids and copies from tables.
import { register } from "./engine";
import { getState, setState, log } from "./store";
import { addFeature } from "./commands3d";
import { SCREWS } from "./featuredefs";
import { STD_FRAMES, toFrame } from "./solid";
import { firstCols } from "./varpat";
import { choose, chooseSketch, closeSketch, curvesIn, freeName, holePlace, number, pick, seeds, shutGaps } from "./commandsSketch";

const doc = () => getState().doc;
const ANY = ["pt", "corner", "edge", "face"];
const r2 = (v) => +v.toFixed(2);
// A new feature whose table is filled in first; it is made when the table is accepted
const byTable = (type, params, name, keys) => setState({ table3d: { type, params, name, keys }, dialog: "grid", pick3d: [] });
const frameOf = (q) => q.frame || STD_FRAMES[q.ref.std] || getState().frames[q.ref.plane];

// ---------- reference geometry ----------
register("REFPOINT", function* () {
  const q = yield* pick("Köşe, daire kenarı veya yüz seçin (yuvarlakta merkez alınır)", ANY, { options: [{ key: "K", label: "Koordinatla" }, { key: "E", label: "Kenar üzerinde" }, { key: "Y", label: "Yüz üzerinde" }, { key: "C", label: "Eksen ile düzlemin kesişimi" }] }), name = () => freeName("Nokta");
  if (!q) return;
  if (q === "K") {
    const p = [];
    for (const k of ["X", "Y", "Z"]) { const v = yield* number(k, 0); if (v == null) return; p.push(v); }
    addFeature("point", { kind: "xyz", x: p[0], y: p[1], z: p[2] }, name());
  } else if (q === "E") {
    const e = yield* pick("Kenarı seçin", ["edge"], { fresh: true }), t = e && (yield* number("Kenar boyunca yeri (yüzde)", 50));
    if (t != null) addFeature("point", { kind: "edge", ref: e.ref, t }, name());
  } else if (q === "Y") {
    const f = yield* pick("Düz yüzde noktanın yerine tıklayın", ["plane"], { fresh: true });
    if (!f) return;
    const [u, v] = f.p ? toFrame(frameOf(f), f.p).map(r2) : [0, 0];
    addFeature("point", { kind: "face", ref: f.ref, u, v }, name());
  } else if (q === "C") {
    const a = yield* pick("Ekseni, kenarı veya silindirik yüzü seçin", ["axis"], { fresh: true }), b = a && (yield* pick("Kestiği düzlemi veya düz yüzü seçin", ["plane"], { fresh: true }));
    if (b) addFeature("point", { kind: "cross", axis: a.ref, plane: b.ref }, name());
  } else addFeature("point", { kind: "ref", ref: q.ref }, name());
}, { alias: ["REFERANSNOKTASI", "NOKTA3B"], mode: "3d" });
register("CSYS", function* () {
  const at = yield { kind: "pick", msg: "Başlangıç noktası: köşe, nokta, daire kenarı veya yüz <modelin sıfır noktası>", accept: ANY };
  if (at.type === "cancel") return;
  const p = at.picks?.[0] ? { at: at.picks[0].ref } : {};
  for (const k of ["x", "y"]) {
    const r = yield { kind: "pick", msg: `${k.toUpperCase()} yönü: kenar, düz yüz veya eksen <kendiliğinden>`, accept: ["axis"], fresh: true };
    if (r.type === "cancel") return;
    if (r.picks?.[0]) p[k] = r.picks[0].ref;
  }
  addFeature("csys", p, freeName("KoordinatSistemi"));
  log("Bu koordinat sistemine düzlem gibi çizebilir, tablo ile çoğaltmada ve sınırlandırıcı kutuda kullanabilirsiniz. Yönleri sağdaki panelden çevirebilirsiniz.");
}, { alias: ["KOORDINATSISTEMI"], mode: "3d" });
const needBody = () => (getState().bodies.length ? true : void log("Önce bir gövde oluşturun", "warn"));
register("CENTEROFMASS", () => {
  if (!needBody()) return;
  const had = doc().features.find((f) => f.type === "com");
  if (had) return void setState({ selectedFeature: had.id });
  addFeature("com", {}, freeName("KütleMerkezi"));
  log("Kütle merkezi işareti model değiştikçe yer değiştirir. Malzemesi seçilmemiş gövde 1 g/cm³ sayılır.");
}, { alias: ["KUTLEMERKEZI", "COM"], mode: "3d" });
register("BOUNDINGBOX", function* () {
  if (!needBody()) return;
  const kind = yield* choose("Kutunun yönü", [["E", "Eksenlere göre", "axes"], ["K", "En küçük kutu", "best"], ["D", "Düzleme göre", "plane"]]), b = kind === "plane" ? yield* pick("Düzlemi, düz yüzü veya koordinat sistemini seçin", ["plane"], { fresh: true }) : 1;
  if (kind && b) addFeature("bbox", { kind, ...(kind === "plane" ? { base: b.ref } : {}) }, freeName("Kutu"));
}, { alias: ["SINIRLANDIRICIKUTU"], mode: "3d" });
register("MATEREFERENCE", function* () {
  const L = yield* pick("Montajda oturacak en çok üç yüz, kenar veya köşe seçin, sonra Enter", ["corner", "face", "edge", "plane"], { multi: true });
  if (!L) return;
  if (L.length > 3) return log("En çok üç referans seçilebilir", "err");
  const r = yield { kind: "text", msg: "Referansın adı (iki parçada aynı ad olunca birbirine oturur) <Yuva>" };
  if (r.type === "cancel") return;
  addFeature("materef", Object.fromEntries(L.flatMap((q, i) => [["abc"[i], q.ref], [`k${"abc"[i]}`, q.round || (q.shape && q.ax) ? "concentric" : "coincident"]])), r.s?.trim() || "Yuva");
  log("Bu parça montaja eklenince, aynı adlı referansı olan parçaya kendiliğinden bağlanır.");
}, { alias: ["MONTAJREFERANSI"], mode: "3d" });

// ---------- curves in space ----------
register("PROJECTCURVE", function* () {
  const s = yield* chooseSketch("Yansıtılacak çizginin taslağını seçin");
  if (!s) return;
  if (!curvesIn(s).length) return log("Bu taslakta çizgi yok", "err");
  const L = yield* pick("Üzerine yansıtılacak yüzleri seçin, sonra Enter", ["face"], { multi: true, fresh: true, options: [{ key: "T", label: "Başka bir taslağa" }] });
  if (!L) return;
  if (L !== "T") return void addFeature("projcurve", { kind: "face", sketch: s, refs: L.map((q) => q.ref), ...(L[0].p ? { near: L[0].p.map(r2) } : {}) }, freeName("YansıtılanEğri"));
  const o = yield* pick("Öbür düzlemdeki taslağı seçin", ["sketch"], { fresh: true });
  if (o) addFeature("projcurve", { kind: "sketch", sketch: s, other: o.ref.sketch }, freeName("YansıtılanEğri"));
}, { alias: ["EGRIYANSIT"], mode: "3d" });
register("COMPOSITECURVE", function* () {
  closeSketch();
  const L = yield* pick("Birleşecek kenarları, taslakları ve eğrileri seçin, sonra Enter", ["edge", "path"], { multi: true });
  if (L) addFeature("compcurve", { refs: L.filter((q) => q.ref.e).map((q) => q.ref), paths: L.filter((q) => q.ref.sketch).map((q) => q.ref.sketch) }, freeName("KompozitEğri"));
}, { alias: ["KOMPOZITEGRI"], mode: "3d" });
register("CURVEXYZ", () => { closeSketch(); byTable("path3d", { pts: [[0, 0, 0], [20, 10, 0], [40, 0, 0]], kind: "spline", r: 0, closed: 0 }, freeName("XYZEğrisi"), ["pts"]); }, { alias: ["XYZEGRI"], mode: "3d" });
register("CURVEREFPOINTS", function* () {
  const L = yield* pick("Eğrinin geçeceği noktaları ve köşeleri sırayla seçin, sonra Enter", ["pt", "corner"], { multi: true });
  if (!L) return;
  if (L.length < 2) return log("En az iki nokta seçin", "err");
  addFeature("refcurve", { pts: L.map((q) => q.ref), closed: 0 }, freeName("NoktaEğrisi"));
}, { alias: ["NOKTAEGRI"], mode: "3d" });
register("SPIRAL", function* () {
  const b = yield* pick("Spiralin çizileceği düzlemi veya düz yüzde merkezini seçin", ["plane"]);
  if (!b) return;
  const [u, v] = b.ref.f && b.p ? toFrame(b.frame, b.p).map(r2) : [0, 0], r = yield* number("İlk yarıçap", 5);
  if (r == null || r < 0) return;
  const pitch = yield* number("Her turda büyüme", 5);
  if (!pitch) return;
  const turns = yield* number("Tur sayısı", 4);
  if (turns > 0) addFeature("helix", { kind: "flat", base: b.ref, u, v, r, pitch, turns }, freeName("Spiral"));
}, { alias: ["DUZSPIRAL"], mode: "3d" });

// ---------- holes and studs ----------
register("ADVANCEDHOLE", function* () {
  const where = yield* holePlace("Gelişmiş deliğin");
  if (where) byTable("advhole", { ...where, near: [{ k: "cbore", d: 18, h: 6 }, { k: "straight", d: 10, h: 0 }], far: [] }, freeName("GelişmişDelik"), ["near", "far"]);
}, { alias: ["GELISMISDELIK"], mode: "3d" });
register("STUD", function* () {
  const where = yield* holePlace("Saplamanın");
  if (!where) return;
  const r = yield { kind: "text", msg: "Vida veya çap (örn. M8) <M10>" }, t = (r.s || "").trim().toUpperCase().replace(",", "."), d = !t ? 10 : +t.replace(/^M/, "");
  if (r.type === "cancel") return;
  if (!(d > 0)) return log(`"${t}" anlaşılamadı`, "err");
  const h = yield* number("Saplamanın boyu", d * 3);
  if (!(h > 0)) return;
  const tl = yield* number("Diş boyu (0: bütün boy)", 0);
  if (tl == null) return;
  if (tl > h) return log("Diş boyu saplamanın boyundan uzun olamaz", "err");
  const real = yield* choose("Diş", [["S", "Sade (hızlı)", 0], ["G", "Gerçek diş yüzeyi", 1]]);
  if (real != null) addFeature("stud", { ...where, d, h, tl: Math.max(0, tl), real, pitch: 0, c: r2(Math.min(d * 0.1, h / 4)), relief: 0 }, freeName(SCREWS[`M${d}`] ? `SaplamaM${d}_` : "Saplama"));
}, { alias: ["SAPLAMA"], mode: "3d" });

// ---------- bodies ----------
register("INTERSECTREGIONS", function* () {
  const L = yield* pick("Kesişecek gövdelere, yüzeylere ve düzlemlere tıklayın, sonra Enter", ["face", "plane"], { multi: true });
  if (!L) return;
  const bodies = [...new Set(L.filter((q) => q.ref.f).map((q) => q.body))], planes = L.filter((q) => !q.ref.f).map((q) => q.ref);
  if (!bodies.length || bodies.length + planes.length < 2) return log("En az bir gövde ile ikinci bir gövde, yüzey veya düzlem seçin", "err");
  addFeature("intersect", { bodies, planes, drop: [], merge: 0 }, freeName("Kesişme"));
  log("Kalmasını istemediğiniz bölgelerin işaretini sağdaki panelden kaldırın.", "result");
}, { alias: ["KESISME"], mode: "3d" });
const boundary = (op) => function* () {
  closeSketch();
  const L = yield* pick("Birinci yöndeki kesit taslaklarını sırayla seçin, sonra Enter", ["sketch"], { multi: true });
  if (!L) return;
  if (L.length < 2) return log("En az iki kesit seçin", "err");
  L.forEach((q) => shutGaps(q.ref.sketch));
  const ids = L.map((q) => q.ref.sketch), g = yield { kind: "pick", msg: "İkinci yöndeki eğrileri seçin, sonra Enter <yok>", accept: ["path"], multi: true, fresh: true };
  if (g.type === "cancel") return;
  const guides = (g.picks || []).map((q) => q.ref.sketch).filter((x) => !ids.includes(x)), how = yield* choose("Uçlarda", [["S", "Serbest", "none"], ["D", "Kesitlere dik başlasın ve bitsin", "both"], ["B", "Yalnız başta dik", "start"], ["U", "Yalnız sonda dik", "end"]]);
  if (how) addFeature("boundary", { sketches: ids, ...(guides.length ? { guides } : {}), op, start: ["both", "start"].includes(how) ? "normal" : "none", end: ["both", "end"].includes(how) ? "normal" : "none" }, freeName({ cut: "SınırKesme", surf: "SınırYüzey" }[op] || "Sınır"));
};
register("BOUNDARYBOSS", boundary("add"), { alias: ["SINIRKATI"], mode: "3d" });
register("BOUNDARYCUT", boundary("cut"), { alias: ["SINIRKES"], mode: "3d" });
register("BOUNDARYSURF", boundary("surf"), { alias: ["SINIRYUZEY"], mode: "3d" });

// ---------- copies from tables ----------
register("TABLEPATTERN", function* () {
  const s = yield* seeds();
  if (!s) return;
  const b = yield* pick("Yerlerin ölçüleceği düzlemi, düz yüzü veya koordinat sistemini seçin", ["plane"], { fresh: true });
  if (!b) return;
  const F = frameOf(b), trail = [];
  for (;;) {
    const r = yield { kind: "point3d", trail: [...trail], msg: trail.length ? `${trail.length} yer. Sonraki yere tıklayın (tabloya geçmek için Enter)` : "Kopyaların yerlerine tıklayın veya doğrudan tabloyu doldurmak için Enter" };
    if (r.type === "cancel") return;
    if (r.type !== "point3d") break;
    trail.push(r.p);
  }
  byTable("tablepat", { ...s, base: b.ref, pts: trail.length ? trail.map((p) => [...toFrame(F, p).slice(0, 2).map(r2), 0]) : [["", "", 0]] }, freeName("TabloDeseni"), ["pts"]);
}, { alias: ["TABLOCOGALT"], mode: "3d" });
register("VARIABLEPATTERN", function* () {
  const s = yield* seeds();
  if (!s) return;
  if (!s.feats) return log("Değişken çoğaltma için bir özellik seçin", "err");
  const cols = firstCols(s.feats, doc().features);
  byTable("varpat", { ...s, cols, rows: [cols.map(() => "")] }, freeName("DeğişkenDesen"), ["rows"]);
}, { alias: ["DEGISKENCOGALT"], mode: "3d" });

// ---------- sizes at a click ----------
const KEY = "ocad.instant";
try { setState({ instant: localStorage.getItem(KEY) !== "0" }); } catch (e) { setState({ instant: true }); }
register("INSTANT3D", () => {
  const instant = !getState().instant;
  setState({ instant, mode: "3d" });
  try { localStorage.setItem(KEY, instant ? "1" : "0"); } catch (e) { /* only for this visit */ }
  log(instant ? "Anında3B açık: bir yüze tıklayınca ölçüleri görünür, uç yüzdeki oku çekince boy değişir" : "Anında3B kapalı", "result");
}, { alias: ["ANINDA3B"], transparent: true });

