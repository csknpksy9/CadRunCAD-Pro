// More features on a body, letters and slots in a sketch, and lines in space.
import { register } from "./engine";
import { getState, setEntities, log } from "./store";
import { add, ang, dist, fmt, norm, sub, uid } from "./geom";
import { FONT, FONTS } from "./font";
import { addFeature } from "./commands3d";
import { toFrame } from "./solid";
import { hollow, outerEnd } from "./bodyfaces";
import { find } from "./pmi";
import { familiesFor, suits, threadOf } from "./threads";
import { threadsFor } from "./threadfind";
import { choose, chooseSketch, closeSketch, curvesIn, freeName, number, oneBody, pick, seeds } from "./commandsSketch";

const doc = () => getState().doc;
const sketchOn = function* (msg) {
  const s = yield* chooseSketch(msg);
  if (s && !curvesIn(s).length) { log("Bu taslakta çizgi veya yazı yok", "err"); return null; }
  return s;
};

// ---------- features on the body ----------
register("DOME", function* () {
  const L = yield* pick("Kubbe olacak düz yüzü veya yüzleri seçin, sonra Enter", ["face"], { multi: true });
  if (!L) return;
  const h = yield* number("Kubbe yüksekliği (eksi: içe çukur)", 5);
  if (h) addFeature("dome", { refs: L.map((q) => q.ref), h: Math.abs(h), flip: h < 0 ? 1 : 0 }, freeName("Kubbe"));
}, { alias: ["KUBBE"], mode: "3d" });
register("WRAP", function* () {
  const s = yield* sketchOn("Yüze sarılacak şekil veya yazının taslağını seçin");
  if (!s) return;
  const f = yield* pick("Üzerine sarılacak silindirik veya düz yüzü seçin", ["face"], { fresh: true });
  if (!f) return;
  if (!f.flat && f.kind !== "cylinder") return log("Sarma için silindirik veya düz bir yüz seçin", "err");
  const d = yield* number("Yükseklik (eksi: yüze oy)", 1);
  if (d) addFeature("wrap", { sketch: s, face: f.ref, kind: d < 0 ? "cut" : "add", d: Math.abs(d) }, freeName("Sarma"));
}, { alias: ["SARMA", "EMBOSS", "KABARTMA"], mode: "3d" });
register("THREAD3D", function* () {
  const f = yield* pick("Diş açılacak silindirik yüzü seçin (mil veya delik)", ["face"]);
  if (!f) return;
  if (f.kind !== "cylinder") return log("Diş için silindirik bir yüz seçin", "err");
  const q = find(getState().bodies, f.ref); if (!q?.f) return;
  const inner = hollow(q.b, q.f), dia = 2 * q.r;
  const s = threadsFor(q.b, q.f), { L } = s, first = L[0]?.n || "";
  if (s.floor) log("Bu yüz bir kanalın dibi; diş çoğunlukla kanalın yanındaki bölüme açılır", "warn");
  else if (s.n) log(`Yanındaki kanal diş çıkış kanalına benziyor (DIN 76, Ø${fmt(2 * s.groove.c.r, 2)}): ${s.L.slice(0, s.n).map((t) => t.n).join(", ")}`, "result");
  if (L.length > 1) log(`Ø${+dia.toFixed(3)} ${inner ? "delik" : "mil"} için uyan dişler: ${L.slice(0, 6).map((t) => t.n).join(", ")}`);
  const r = yield { kind: "text", msg: `${inner ? "İç" : "Dış"} diş, Ø${+dia.toFixed(3)} (örn. G 3/8, M16×1,5, NPT 1/2, 1/4-20 UNC)${first ? ` <${first}>` : ""}` }, t = (r.s || "").trim() || first;
  if (r.type === "cancel" || !t) return;
  const th = threadOf(t); if (!th || !familiesFor(inner).includes(th.f)) return log(`"${t}" anlaşılamadı`, "err");
  const want = inner ? th.drill : th.d; if (!suits(th, dia, inner)) return log(`${th.n} dişi bu yüze uymuyor: çap Ø${+dia.toFixed(3)}, olması gereken Ø${want}`, "err");
  const len = yield* number("Diş boyu (0: bütün yüz)", 0);
  if (len == null) return;
  let from; // the end it starts at, where it does not take the whole face
  if (len) {
    const e = yield* pick("Dişin başladığı uçtaki kenarı seçin (Enter: kendiliğinden, parçanın dışına bakan uç)", ["edge"]);
    from = e?.ref.p || outerEnd(q.b, q.f);
  }
  const real = yield* choose("Görünüş", [["S", "Sade (hızlı; teknik resimde diş olarak çizilir)", 0], ["G", "Gerçek diş yüzeyi", 1]]);
  if (real != null) addFeature("thread", { face: f.ref, size: th.n, pitch: 0, len: Math.abs(len), flip: len < 0 ? 1 : 0, ...(from ? { from } : {}), left: 0, real }, freeName("Diş"));
}, { alias: ["DISAC", "VIDADISI"], mode: "3d" });
register("SPLITLINE", function* () {
  closeSketch();
  const t = yield* pick("Yüzü bölecek taslağı veya düzlemi seçin", ["sketch", "plane"]);
  if (!t) return;
  const L = yield* pick("Bölünecek yüzleri seçin, sonra Enter", ["face"], { multi: true, fresh: true, options: [{ key: "T", label: "Bütün gövde" }] });
  if (!L) return;
  const target = L === "T" ? yield* oneBody("Gövdeyi seçin") : null;
  if (L === "T" && !target) return;
  addFeature("splitline", { ...(t.ref.sketch ? { sketch: t.ref.sketch } : { tool: t.ref }), ...(target ? { target } : { refs: L.map((q) => q.ref) }) }, freeName("AyırmaÇizgisi"));
}, { alias: ["AYIRMACIZGISI", "YUZBOL"], mode: "3d" });
register("FLEX", function* () {
  const target = yield* oneBody("Esnetilecek gövdeyi seçin");
  if (!target) return;
  const kind = yield* choose("Esnetme türü", [["B", "Bük", "bend"], ["K", "Burk", "twist"], ["S", "Sivrilt", "taper"], ["U", "Boyunu Uzat", "stretch"]]);
  if (!kind) return;
  const b = yield* pick("Boyun dik olduğu düzlemi veya yüzü seçin", ["plane"], { fresh: true });
  if (!b) return;
  const v = yield* number({ bend: "Bükme açısı°", twist: "Burkma açısı°", taper: "Uçtaki yüzde değişim (eksi: incelt)", stretch: "Uzama (mm)" }[kind], { bend: 45, twist: 90, taper: -30, stretch: 10 }[kind]);
  if (v) addFeature("flex", { target, kind, base: b.ref, v, a: 0, b: 0, turn: 0 }, freeName("Esnetme"));
}, { alias: ["ESNETME", "BURK", "BUK3B"], mode: "3d" });
register("FILLPATTERN", function* () {
  const s = yield* seeds();
  if (!s) return;
  if (!s.feats) return log("Doldurma deseni için delik gibi bir özellik seçin", "err");
  const a = yield* pick("Doldurulacak düz yüzü veya sınır taslağını seçin", ["plane", "sketch"], { fresh: true });
  if (!a) return;
  if (!a.ref.sketch && !a.ref.f) return log("Modelin bir yüzünü veya bir taslağı seçin", "err");
  const kind = yield* choose("Dizilim", [["A", "Altıgen (petek)", "hex"], ["K", "Kare", "square"], ["D", "Daire halkaları", "ring"]]), step = kind && (yield* number("Aralık", 10));
  if (!(step > 0)) return;
  const margin = yield* number("Kenardan boşluk", 5);
  if (margin != null) addFeature("fillpat", { ...s, ...(a.ref.sketch ? { sketch: a.ref.sketch } : { face: a.ref }), kind, step, margin, angle: 0 }, freeName("Doldurma"));
}, { alias: ["DOLDURMADESENI"], mode: "3d" });
register("DELETEBODY", function* () {
  const L = yield* pick("Silinecek gövdelere tıklayın, sonra Enter", ["face"], { multi: true, fresh: true, options: [] });
  if (!L) return;
  const how = yield* choose("Seçilen gövdeler", [["S", "Silinsin", "del"], ["K", "Kalsın, ötekiler silinsin", "keep"]]);
  if (how) addFeature("delbody", { bodies: [...new Set(L.map((q) => q.body))], keep: how === "keep" ? 1 : 0 }, freeName("GövdeSilme"));
}, { alias: ["GOVDESIL", "KEEPBODY"], mode: "3d" });
register("MOUNTBOSS", function* () {
  const f = yield* pick("Vida göbeğinin yerini düz yüzde tıklayın", ["face"], { fresh: true });
  if (!f) return;
  if (!f.flat) return log("Düz bir yüz seçin", "err");
  const [u, v] = toFrame(f.frame, f.p).map((q) => +q.toFixed(2)), h = yield* number("Yükseklik", 15);
  if (!(h > 0)) return;
  const d = yield* number("Dış çap", 8);
  if (!(d > 0)) return;
  const bore = yield* number("Delik çapı (0: deliksiz)", 3);
  if (bore == null) return;
  if (bore >= d) return log("Delik çapı dış çaptan küçük olmalı", "err");
  const ribs = yield* number("Kanat sayısı", 4);
  if (ribs != null) addFeature("boss", { face: f.ref, u, v, d, h, bore, deep: 0, taper: 1, ribs: Math.max(0, Math.round(ribs)), rt: 1.5, rl: 5, rh: +(h * 0.7).toFixed(2), angle: 0 }, freeName("Göbek"));
}, { alias: ["VIDAGOBEGI", "MOUNTINGBOSS"], mode: "3d" });
register("LIP", function* () {
  const f = yield* pick("Kabuğun ağzındaki halka biçimli düz yüzü seçin", ["face"]);
  if (!f) return;
  const kind = yield* choose("Ne eklensin", [["D", "Dudak", "lip"], ["O", "Oluk (karşı parça için)", "groove"]]), w = kind && (yield* number("Genişlik", 1));
  if (!(w > 0)) return;
  const h = yield* number("Yükseklik", 1.5);
  if (h > 0) addFeature("lip", { face: f.ref, kind, w, h, side: "in", ...(kind === "groove" ? { gap: 0.1 } : {}) }, freeName(kind === "groove" ? "Oluk" : "Dudak"));
}, { alias: ["DUDAK", "LIPGROOVE", "OLUK"], mode: "3d" });
register("REFAXIS", function* () {
  const a = yield* pick("Kenar, silindirik yüz veya taslak çizgisi seçin", ["axis"], { options: [{ key: "D", label: "İki düzlemin kesişimi" }, { key: "N", label: "Yüzdeki noktadan dik" }] });
  if (!a) return;
  if (a === "D") {
    const p = yield* pick("Birinci düzlemi veya düz yüzü seçin", ["plane"], { fresh: true }), q = p && (yield* pick("İkinci düzlemi veya düz yüzü seçin", ["plane"], { fresh: true }));
    if (q) addFeature("axis", { kind: "planes", a: p.ref, b: q.ref }, freeName("Eksen"));
    return;
  }
  if (a === "N") {
    const p = yield* pick("Düz yüzde eksenin geçeceği yere tıklayın", ["plane"], { fresh: true });
    if (!p) return;
    const [u, v] = p.frame && p.p ? toFrame(p.frame, p.p) : [0, 0];
    return void addFeature("axis", { kind: "point", a: p.ref, u: +u.toFixed(2), v: +v.toFixed(2) }, freeName("Eksen"));
  }
  addFeature("axis", { kind: "one", a: a.ref }, freeName("Eksen"));
}, { alias: ["REFERANSEKSEN", "EKSENEKLE"], mode: "3d" });

// ---------- lines in space ----------
register("PATH3D", function* () {
  closeSketch();
  const pts = [];
  let closed = 0;
  for (;;) {
    const r = yield { kind: "point3d", trail: [...pts], base3: pts[pts.length - 1], msg: pts.length ? `Sonraki nokta: tıklayın, X50 gibi eksen boyunca veya @dx,dy,dz yazın${pts.length > 1 ? " (bitirmek için Enter)" : ""}` : "İlk nokta: modelde tıklayın veya x,y,z yazın <0,0,0>", options: [...(pts.length > 2 ? [{ key: "K", label: "Kapat" }] : []), ...(pts.length > 1 ? [{ key: "G", label: "Geri al" }] : [])] };
    if (r.type === "cancel") return;
    if (r.type === "keyword") { if (r.key === "G") { pts.pop(); continue; } closed = 1; break; }
    if (r.type === "enter" && !pts.length) { pts.push([0, 0, 0]); continue; }
    if (r.type !== "point3d") break;
    const last = pts[pts.length - 1];
    if (last && Math.hypot(...r.p.map((v, i) => v - last[i])) < 1e-6) log("Bu nokta öncekiyle aynı", "warn"); else pts.push(r.p.map((v) => +v.toFixed(4)));
  }
  if (pts.length < 2) return log("3B çizgi için en az iki nokta gerekli", "warn");
  const kind = pts.length > 2 ? yield* choose("Çizginin biçimi", [["D", "Düz parçalar", "line"], ["Y", "Yumuşak eğri", "spline"]]) : "line";
  if (!kind) return;
  const r = kind === "line" && pts.length > 2 ? yield* number("Köşe yarıçapı (0: keskin)", 0) : 0;
  if (r != null) addFeature("path3d", { pts, kind, r, closed }, freeName("3BÇizgi"));
}, { alias: ["TASLAK3B", "CIZGI3B", "3DSKETCH", "3BTASLAK"], mode: "3d" });

// ---------- shapes for sketches and drawings ----------
const layerNow = () => (doc().space?.kind === "sketch" ? "0" : doc().currentLayer);
const point = (msg, o = {}) => ({ kind: "point", msg, ...o });
const straightSlot = (a, b, w) => { const u = norm(sub(b, a)), n = [-u[1] * w, u[0] * w]; return { pts: [sub(a, n), sub(b, n), add(b, n), add(a, n)], bulges: [0, 1, 0, 1] }; };
// Around c from a towards q, always the way the cursor went last
const arcSlot = (c, a, q, w) => {
  const R = dist(c, a), a0 = ang(c, a), turn = ((ang(c, q) - a0) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI - 1e-3, at = (r, t) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)], k = Math.tan(turn / 4);
  return { pts: [at(R + w, a0), at(R + w, a0 + turn), at(R - w, a0 + turn), at(R - w, a0)], bulges: [k, 1, -k, 1] };
};
register("SLOT", function* () {
  const a = yield point("Kanalın ilk merkezi", { options: [{ key: "Y", label: "Yay kanal" }] });
  const shape = (q) => ({ id: uid(), type: "polyline", closed: true, layer: layerNow(), color: "BYLAYER", ...q });
  const width = function* (base, make, max) {
    const r = yield { kind: "dist", msg: "Genişlik <10>", base, preview: (c) => (dist(c, base) > 1e-6 && dist(c, base) < max ? [shape(make(dist(c, base)))] : []) }, v = r.type === "enter" ? 5 : r.type === "number" ? Math.abs(r.v) / 2 : r.type === "point" ? dist(r.p, base) : 0;
    if (!v) return;
    if (v >= max) return log("Genişlik yayın yarıçapına göre çok büyük", "err");
    setEntities((l) => [...l, shape(make(v))]);
  };
  if (a.type === "keyword") {
    const c = yield point("Yayın merkezi");
    if (c.type !== "point") return;
    const s = yield point("Kanalın başladığı merkez", { base: c.p });
    if (s.type !== "point" || dist(s.p, c.p) < 1e-6) return;
    const e = yield point("Kanalın bittiği merkez (saat yönünün tersine)", { base: c.p, preview: (q) => [shape(arcSlot(c.p, s.p, q, dist(c.p, s.p) * 0.1))] });
    if (e.type === "point") yield* width(s.p, (w) => arcSlot(c.p, s.p, e.p, w), dist(c.p, s.p));
    return;
  }
  if (a.type !== "point") return;
  const b = yield point("Öteki merkez", { base: a.p, preview: (q) => [{ type: "line", p1: a.p, p2: q }] });
  if (b.type !== "point" || dist(a.p, b.p) < 1e-6) return;
  yield* width(b.p, (w) => straightSlot(a.p, b.p, w), Infinity);
}, { alias: ["KANAL", "SLOT2D"] });
register("SKETCHTEXT", function* () {
  if (doc().space?.kind !== "sketch") return log("Önce bir taslak açın; 2B çizimde METIN kullanın", "err");
  let font = FONT, align = "left", p;
  for (;;) {
    const r = yield point("Yazının başlangıç noktası", { options: [{ key: "F", label: "Yazı tipi" }, { key: "O", label: "Ortala" }] });
    if (r.type === "point") { p = r.p; break; }
    if (r.type !== "keyword") return;
    if (r.key === "O") { align = "center"; continue; }
    const f = yield* choose("Yazı tipi", Object.entries(FONTS).map(([k, q], i) => [String(i + 1), q.label, k]));
    if (f) font = f;
  }
  const h = yield* number("Harf yüksekliği (mm)", 10);
  if (!(h > 0)) return;
  const a = yield* number("Açı°", 0);
  if (a == null) return;
  const t = yield { kind: "text", msg: "Yazı" };
  if (t.type === "cancel" || !t.s?.trim()) return;
  setEntities((l) => [...l, { id: uid(), type: "text", cut: 1, p, h, rot: (a * Math.PI) / 180, text: t.s.trim(), layer: "0", color: "BYLAYER", ...(font === FONT ? {} : { font }), ...(align === "left" ? {} : { align }) }]);
  log("Yazı taslağa eklendi; EXTRUDE, EXTRUDECUT veya SARMA ile katıya dönüşür", "result");
}, { alias: ["TASLAKYAZI", "YAZI3B"] });
