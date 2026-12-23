// Hesapla (Evaluate): looking at the model without changing it.
import axios from "axios";
import { register } from "./engine";
import { getState, setState, commit, log, subscribe } from "./store";
import { fmt, uid } from "./geom";
import { API } from "./io";
import { LOOKS, share } from "./analysis";
import { densityOf } from "./materials";
import { payload } from "./solid";
import { choices, nowOf, withValue } from "./configs";
import { number, pick } from "./commandsSketch";

const doc = () => getState().doc;
const f3 = (v) => fmt(v, 3), at = (p) => p.map((v) => fmt(v, 2)).join(", ");
const nameOf = (id) => getState().bodies.find((b) => b.id === id)?.name || id;
const many = () => getState().bodies.length > 1;
const of = (id) => (many() ? `${nameOf(id)}: ` : "");

async function ask(kind, params) {
  const features = payload(doc());
  if (!features.length || !getState().bodies.length) { log("Modelde incelenecek gövde yok", "err"); return null; }
  try {
    log("İnceleniyor...");
    return (await axios.post(`${API}/cad/evaluate/${kind}`, { features, params })).data;
  } catch (e) { log(e.response?.data?.detail || `İncelenemedi: ${e.message}`, "err"); return null; }
}
// Asks the server and shows the picture; the same is asked again when the model changes.
export async function analyse(kind, params, rowsOf, keep) {
  const data = await ask(kind, params);
  if (!data) return;
  const o = { ...LOOKS[kind].init(data), ...keep }, a = { kind, o, data, params, rowsOf, bodies: getState().bodies };
  a.rows = rowsOf ? rowsOf(a) : [];
  setState({ analysis: a, section: getState().section, pick3d: [], selectedBody: null, selectedFeature: null });
  a.rows.slice(0, 6).forEach((r) => log(r.text, r.bad ? "warn" : "result"));
}
export function report(title, rows, note) {
  setState({ analysis: { kind: "list", title, rows, note, o: {}, bodies: getState().bodies }, pick3d: [] });
  rows.slice(0, 8).forEach((r) => log(r.text, r.bad ? "warn" : "result"));
}
export const setLook = (o) => setState((s) => { const a = { ...s.analysis, o: { ...s.analysis.o, ...o } }; return { analysis: { ...a, rows: a.rowsOf ? a.rowsOf(a) : a.rows } }; });
export const again = () => { const a = getState().analysis; if (a?.params) analyse(a.kind, a.params, a.rowsOf, a.o); else if (a && a.kind !== "zebra") setState({ analysis: { ...a, old: true } }); };

// ---------- coloured pictures ----------
register("THICKNESSANALYSIS", () => {
  analyse("thickness", {}, (a) => {
    const L = a.data.low, under = a.o.min ? share(a, (v) => v < a.o.min) : 0;
    return [{ text: `${of(L.body)}En ince yer: ${f3(L.v)} mm`, p: L.p, bad: a.o.min > L.v }, ...(a.o.min ? [{ text: `Yüzeyin %${fmt(under * 100, 1)} kadarı ${a.o.min} mm'den ince`, bad: under > 0 }] : [])];
  });
}, { alias: ["KALINLIKANALIZI", "ETKALINLIGI"], mode: "3d" });

function* direction(msg) {
  const q = yield* pick(msg, ["plane", "axis"], { fresh: true, options: [{ key: "Z", label: "Yukarı (Z)" }] });
  return q === "Z" ? { axis: "Z" } : q?.ref || null;
}
const FACES = { need: "eğim gerekiyor", both: "iki yöne de açık, bölünmeli" };
register("DRAFTANALYSIS", function* () {
  const dir = yield* direction("Çekme yönü: düz yüz, düzlem veya kenar seçin");
  if (!dir) return;
  analyse("draft", { dir, limit: 0 }, (a) => {
    const lim = a.o.limit, F = a.data.faces.map((q) => ({ ...q, k: q.lo >= lim - 1e-6 ? "pos" : q.hi <= -lim + 1e-6 ? "neg" : q.lo <= -lim && q.hi >= lim ? "both" : "need" })), n = (k) => F.filter((q) => q.k === k).length;
    return [{ text: `${n("pos")} yüz çekme yönüne, ${n("neg")} yüz ters yöne açık; ${n("need") + n("both")} yüzde eğim yetersiz`, bad: n("need") + n("both") > 0 },
      ...F.filter((q) => FACES[q.k] && q.ref).map((q) => ({ text: `${of(q.ref.body)}${q.lo === q.hi ? `${f3(q.lo)}°` : `${f3(q.lo)}° ile ${f3(q.hi)}° arası`}: ${FACES[q.k]}`, refs: [q.ref], p: q.ref.p, bad: true }))];
  });
}, { alias: ["EGIMANALIZI"], mode: "3d" });
const undercut = function* () {
  const dir = yield* direction("Kalıbın açılma yönü: düz yüz, düzlem veya kenar seçin");
  if (dir) analyse("undercut", { dir }, (a) => { const s = share(a, (v) => v > 1.5); return [{ text: s > 1e-4 ? `Yüzeyin %${fmt(s * 100, 1)} kadarı ters açılı: kalıptan çıkmaz` : "Ters açı yok, parça kalıptan çıkar", bad: s > 1e-4 }, { text: `Ayırma çizgisi ${a.data.lines.length} kenardan oluşuyor` }]; });
};
register("UNDERCUTANALYSIS", undercut, { alias: ["TERSACI", "PARTINGLINEANALYSIS", "AYIRMACIZGISIANALIZI"], mode: "3d" });
register("CURVATUREANALYSIS", () => {
  analyse("curvature", {}, (a) => [["out", "En küçük dış yarıçap"], ["in", "En küçük iç yarıçap"]].filter(([k]) => a.data.small[k]).map(([k, t]) => ({ text: `${of(a.data.small[k].body)}${t}: ${f3(a.data.small[k].r)} mm`, p: a.data.small[k].p })));
}, { alias: ["EGRILIKANALIZI"], mode: "3d" });
register("DEVIATIONANALYSIS", () => {
  analyse("deviation", {}, (a) => {
    const near = a.data.lines.filter((q) => q.v > a.o.max && q.v <= Math.max(5, a.o.max)), soft = a.data.lines.filter((q) => q.v <= a.o.max).length;
    return [{ text: `${soft} kenarda yüzler teğet, ${near.length} kenarda neredeyse teğet` }, ...near.sort((p, q) => q.v - p.v).map((q) => ({ text: `${of(q.body)}En çok ${f3(q.v)}°, ortalama ${f3(q.avg)}°`, pts: q.pts, p: q.pts[Math.floor(q.pts.length / 2)], bad: true }))];
  });
}, { alias: ["SAPMAANALIZI"], mode: "3d" });
register("ZEBRA", () => {
  if (getState().analysis?.kind === "zebra") return setState({ analysis: null });
  if (!getState().bodies.length) return log("Modelde gövde yok", "err");
  return setState({ analysis: { kind: "zebra", o: LOOKS.zebra.init(), rows: [], bodies: getState().bodies } });
}, { alias: ["ZEBRASTRIPES"], mode: "3d" });
register("COMPAREBODIES", function* () {
  const a = yield* pick("Birinci gövdeyi seçin", ["face"], { fresh: true });
  if (!a) return;
  const b = yield* pick("İkinci gövdeyi seçin", ["face"], { fresh: true });
  if (!b) return;
  if (a.body === b.body) return log("İki ayrı gövde seçin", "err");
  analyse("compare", { a: a.body, b: b.body }, (q) => { const d = q.data; return [...(d.only[0] + d.only[1] < 1e-3 ? [{ text: "İki gövde aynı" }] : []), { text: `Yalnız ${nameOf(a.body)}: ${f3(d.only[0])} mm³` }, { text: `Yalnız ${nameOf(b.body)}: ${f3(d.only[1])} mm³` }, { text: `Ortak: ${f3(d.common)} mm³` }]; });
}, { alias: ["GOVDEKARSILASTIR", "GEOMETRYCOMPARE"], mode: "3d" });

// ---------- lists ----------
const FAULT = { face: "Bozuk yüz", edge: "Bozuk kenar", solid: "Gövde kendi içinde tutarsız", inside: "Gövde ters yüz olmuş", open: "Açık kenar", short: "Çok kısa kenar", smallface: "Çok küçük yüz" };
register("CHECK3D", async () => {
  const d = await ask("check", {});
  if (!d) return;
  const bad = d.rows.map((r) => ({ text: `${of(r.body)}${FAULT[r.k]}${r.v != null ? ` (${fmt(r.v, 5)} ${r.k === "smallface" ? "mm²" : "mm"})` : ""}, yeri ${at(r.p)}`, p: r.p, refs: r.ref ? [r.ref] : [], bad: true }));
  report("Katı denetimi", [...d.bodies.map((b) => ({ text: `${nameOf(b.id)}: ${b.solid ? "katı" : "yüzey"}, ${b.faces} yüz, ${b.edges} kenar` })), ...(bad.length ? bad : [{ text: "Hata bulunmadı" }])]);
}, { alias: ["KATIDENETLE", "GEOMETRYANALYSIS", "IMPORTDIAGNOSTICS"], mode: "3d" });
const PLANE = { YZ: "Sağ Düzleme paralel", XZ: "Ön Düzleme paralel", XY: "Üst Düzleme paralel", own: "Eğik düzlem" };
register("SYMMETRYCHECK", function* () {
  const q = yield* pick("Simetri düzlemini seçin", ["plane"], { fresh: true, options: [{ key: "K", label: "Kendiliğinden bul" }] });
  if (!q) return;
  ask("symmetry", q === "K" ? {} : { about: q.ref }).then((d) => {
    if (!d) return;
    report("Simetri denetimi", d.rows.flatMap((b) => b.planes.filter((p) => q !== "K" || p.k !== "own" || !p.count).map((p) => ({ text: `${of(b.id)}${q === "K" ? PLANE[p.k] : "Seçilen düzlem"}, ${at(p.o)} noktasından: ${p.count ? `simetrik değil, ${p.count} yüzün karşılığı yok` : "simetrik"}`, refs: p.odd.filter(Boolean), p: p.o, bad: p.count > 0 }))));
  });
}, { alias: ["SIMETRIDENETLE"], mode: "3d" });
const g = (v) => (v >= 1000 ? `${fmt(v / 1000, 4)} kg` : `${fmt(v, 3)} g`);
register("MASSPROP", async () => {
  const B = getState().bodies.filter((b) => b.solid), mats = doc().mats || {}, own = [...new Set(B.map((b) => densityOf(doc(), mats[b.src])))], one = own.length === 1 && own[0];
  if (!B.length) return log("Modelde dolu gövde yok", "err");
  const sel = getState().selectedBody && B.find((b) => b.id === getState().selectedBody), L = sel ? [sel] : B, rho = (sel ? densityOf(doc(), mats[sel.src]) : one) || 1;
  const d = await ask("inertia", { density: rho, bodies: L.map((b) => b.id) });
  if (!d) return;
  const V = L.reduce((s, b) => s + b.volume, 0), A = L.reduce((s, b) => s + b.area, 0), box = [0, 1, 2].map((i) => Math.max(...L.map((b) => b.bbox[i + 3])) - Math.min(...L.map((b) => b.bbox[i])));
  report(`Kütle özellikleri: ${sel ? sel.name : L.length === 1 ? L[0].name : `${L.length} gövde`}`, [
    { text: `Hacim: ${f3(V)} mm³` }, { text: `Yüzey alanı: ${f3(A)} mm²` }, { text: `Kütle: ${g(d.mass)} (yoğunluk ${rho} g/cm³)` }, { text: `Dıştan ölçüler: ${box.map((v) => fmt(v, 3)).join(" × ")} mm` },
    { text: `Ağırlık merkezi: ${at(d.cog)}`, p: d.cog },
    { text: `Atalet momentleri (g·mm², merkezde): Lxx ${f3(d.I[0][0])}, Lyy ${f3(d.I[1][1])}, Lzz ${f3(d.I[2][2])}` },
    { text: `Lxy ${f3(-d.I[0][1])}, Lxz ${f3(-d.I[0][2])}, Lyz ${f3(-d.I[1][2])}` },
    ...d.principal.map((v, i) => ({ text: `Asal moment ${i + 1}: ${f3(v)}, eksen (${d.axes[i].map((q) => fmt(q, 4)).join(", ")})` })),
  ], own.length === 1 && own[0] ? "" : "Malzeme seçilmemiş veya gövdelerde farklı: yoğunluk 1 g/cm³ alındı. Bir gövdeyi seçip komutu yeniden çalıştırırsanız yalnız o hesaplanır.");
}, { alias: ["MP", "OZELLIK3B", "KUTLE"], mode: "3d" });
register("SECTIONPROP", function* () {
  const L = yield* pick("Düz yüzleri veya bir taslağı seçin, sonra Enter", ["face", "sketch"], { multi: true });
  if (!L) return;
  const s = L.find((q) => q.ref.sketch);
  ask("section", s ? { sketch: s.ref.sketch } : { refs: L.map((q) => q.ref) }).then((d) => d && report("Kesit özellikleri", [
    { text: `Alan: ${f3(d.area)} mm²` }, { text: `Çevre: ${f3(d.around)} mm` }, { text: `Ağırlık merkezi: ${at(d.c)}`, p: d.c },
    { text: `Ix: ${f3(d.Ix)} mm⁴, Iy: ${f3(d.Iy)} mm⁴, Ixy: ${f3(d.Ixy)} mm⁴` }, { text: `Kutupsal moment: ${f3(d.J)} mm⁴` }, { text: `Mukavemet momentleri: Wx ${f3(d.Wx)} mm³, Wy ${f3(d.Wy)} mm³` },
    { text: `Atalet yarıçapları: ix ${f3(d.ix)} mm, iy ${f3(d.iy)} mm` }, { text: `Asal momentler: ${f3(d.I1)} ve ${f3(d.I2)} mm⁴, asal eksen ${fmt(d.angle, 2)}° dönük` },
  ], `x ekseni (${d.x.map((v) => fmt(v, 3)).join(", ")}), y ekseni (${d.y.map((v) => fmt(v, 3)).join(", ")}) yönünde; ağırlık merkezinden geçer.`));
}, { alias: ["KESITOZELLIKLERI"], mode: "3d" });
const HARD = { deep: (r) => `Derin delik: çap ${fmt(r.d, 2)}, boy çapın ${fmt(r.v, 1)} katı`, small: (r) => `Küçük delik: çap ${fmt(r.d, 2)}`, corner: (r) => `Dar iç köşe: yarıçap ${fmt(r.d / 2, 2)}`, sharp: () => "Keskin iç köşe: freze bu köşeyi yuvarlak bırakır" };
register("DFMCHECK", function* () {
  const deep = yield* number("Delik boyu en çok çapın kaç katı olsun", 5);
  if (deep == null) return;
  const small = yield* number("En küçük delik veya köşe çapı", 2);
  if (small == null) return;
  ask("makeable", { deep, small }).then((d) => d && report("Üretilebilirlik (delme ve frezeleme)", d.rows.length ? d.rows.map((r) => ({ text: of(r.body) + HARD[r.k](r), p: r.p, refs: r.ref ? [r.ref] : [], pts: r.pts, bad: true })) : [{ text: "Sorun bulunmadı" }], "Delikler, dar köşeler ve keskin iç kenarlar denetlenir. Bağlama ve takım boyu denetlenmez."));
}, { alias: ["URETILEBILIRLIK", "DFM"], mode: "3d" });
register("FEATURETIMES", async () => {
  const d = await ask("speed", {});
  if (!d) return;
  const sum = d.rows.reduce((s, r) => s + r.t, 0);
  report(`Hesaplama süreleri: toplam ${fmt(sum, 2)} s`, [...d.rows].sort((a, b) => b.t - a.t).map((r) => ({ text: `${r.name}: ${fmt(r.t, 3)} s (%${fmt(sum ? (r.t / sum) * 100 : 0, 0)})`, feature: r.id })));
}, { alias: ["SURELER", "PERFORMANCEEVALUATION"], mode: "3d" });

// ---------- trying many values ----------
register("DESIGNSTUDY", function* () {
  const L = choices({ ...doc(), conf: null }, null).filter((c) => c.n);
  if (!L.length) return log("Önce bir ada bağlı ölçü gerekli: taslakta ölçü verin veya PARAMETRELER ile değer ekleyin", "err");
  const r = yield { kind: "text", msg: `Değişecek değerin adı (${L.slice(0, 12).map((c) => c.n).join(", ")}) <${L[0].n}>` };
  if (r.type === "cancel") return;
  const c = r.s?.trim() ? L.find((q) => q.n.toLowerCase() === r.s.trim().toLowerCase()) : L[0];
  if (!c) return log("Bu adda bir değer yok", "err");
  const a = yield* number(`${c.n} ilk değer (şimdi ${nowOf(doc(), null, c)})`, 10);
  if (a == null) return;
  const b = yield* number("Son değer", a * 2);
  if (b == null) return;
  const n = Math.round(yield* number("Kaç deneme", 5));
  if (!(n >= 2 && n <= 50)) return log("Deneme sayısı 2 ile 50 arasında olmalı", "err");
  study(c.n, Array.from({ length: n }, (_, i) => +(a + ((b - a) * i) / (n - 1)).toFixed(6)));
}, { alias: ["TASARIMCALISMASI"], mode: "3d" });
async function study(name, values) {
  const d0 = doc(), rows = [];
  for (const v of values) {
    const { doc: d, error } = withValue(d0, name, String(v));
    if (error) { rows.push({ text: `${name} = ${v}: ${error}`, bad: true }); continue; }
    try {
      const { data } = await axios.post(`${API}/cad/build`, { features: payload(d) }), B = data.bodies.filter((b) => b.solid), V = B.reduce((s, b) => s + b.volume, 0), known = B.length && B.every((b) => densityOf(d, d.mats?.[b.src]));
      const m = known && B.reduce((s, b) => s + (b.volume * densityOf(d, d.mats[b.src])) / 1000, 0), box = B.length ? [0, 1, 2].map((i) => fmt(Math.max(...B.map((b) => b.bbox[i + 3])) - Math.min(...B.map((b) => b.bbox[i])), 1)).join(" × ") : "";
      rows.push({ V, value: [name, v], bad: data.errors.length > 0, text: `${name} = ${v}: hacim ${fmt(V, 1)} mm³${known ? `, kütle ${g(m)}` : ""}, ölçü ${box}${data.errors.length ? `, ${data.errors.length} özellik oluşmadı` : ""}` });
    } catch (e) { return log(`Tasarım çalışması durdu: ${e.message}`, "err"); }
  }
  const ok = rows.filter((r) => !r.bad), best = ok.length && ok.reduce((p, q) => (q.V < p.V ? q : p));
  return report(`Tasarım çalışması: ${name}`, rows.map((r) => (r === best ? { ...r, text: `${r.text} (en hafifi)` } : r)), "Bir satırdaki Uygula düğmesi o değeri modele verir.");
}
export function applyValue([name, v]) { const r = withValue(doc(), name, String(v)); if (r.error) return log(r.error, "err"); commit(() => r.doc); return log(`${name} = ${v}`, "result"); }

// ---------- limits that are watched ----------
export const WATCH = { mass: ["Kütle", "g"], volume: ["Hacim", "mm³"], x: ["X boyu", "mm"], y: ["Y boyu", "mm"], z: ["Z boyu", "mm"] };
export function sensed(k, bodies, mats = {}) {
  const B = bodies.filter((b) => b.solid), i = "xyz".indexOf(k);
  if (!B.length) return null;
  if (k === "volume") return B.reduce((s, b) => s + b.volume, 0);
  if (k === "mass") return B.every((b) => densityOf(doc(), mats[b.src])) ? B.reduce((s, b) => s + (b.volume * densityOf(doc(), mats[b.src])) / 1000, 0) : null;
  return Math.max(...B.map((b) => b.bbox[i + 3])) - Math.min(...B.map((b) => b.bbox[i]));
}
const over = (q, v) => v != null && (q.op === ">" ? v > q.v : v < q.v);
const says = (q, v) => `${WATCH[q.k][0]} ${v == null ? "bilinmiyor (malzeme seçin)" : `${fmt(v, 2)} ${WATCH[q.k][1]}`}, uyarı sınırı ${q.op === ">" ? "üstü" : "altı"} ${q.v}`;
register("COSTING", () => (getState().bodies.some((b) => b.solid) ? setState({ dialog: "cost" }) : log("Maliyeti hesaplanacak katı gövde yok", "err")), { alias: ["MALIYET", "COST", "SUSTAINABILITY", "KARBON", "CEVREETKISI"], mode: "3d" });
register("SENSOR", function* () {
  const L = doc().sensors || [], list = () => report("Algılayıcılar", (doc().sensors || []).map((q) => { const v = sensed(q.k, getState().bodies, doc().mats); return { text: says(q, v), bad: over(q, v), sensor: q.id }; }), "Sınır aşılınca komut satırında uyarı çıkar.");
  const r = yield { kind: "text", msg: `İzlenecek değer [Kütle/Hacim/X/Y/Z]${L.length ? " veya Liste" : ""} <${L.length ? "Liste" : "Kütle"}>` };
  if (r.type === "cancel") return;
  const s = (r.s || "").trim().toLowerCase(), k = { k: "mass", h: "volume", x: "x", y: "y", z: "z" }[s[0] || (L.length ? "l" : "k")];
  if (!k) return void (L.length ? list() : log("Kütle, Hacim, X, Y veya Z yazın", "err"));
  const t = yield { kind: "text", msg: `Uyarı sınırı (${WATCH[k][1]}), örneğin >500 veya <200` }, m = /^\s*([<>])?\s*(\d+(?:[.,]\d+)?)\s*$/.exec(t.s || "");
  if (!m) return log("Sınır anlaşılamadı", "err");
  commit((d) => ({ ...d, sensors: [...(d.sensors || []), { id: uid("s"), k, op: m[1] || ">", v: +m[2].replace(",", ".") }] }));
  list();
}, { alias: ["ALGILAYICI"], mode: "3d" });
let seen = null, rang = "";
subscribe(() => {
  const s = getState();
  if (s.bodies === seen || !s.doc.sensors?.length) return;
  seen = s.bodies;
  const L = s.doc.sensors.filter((q) => over(q, sensed(q.k, s.bodies, s.doc.mats))), now = L.map((q) => q.id).join();
  if (now !== rang) { rang = now; L.forEach((q) => log(`Algılayıcı: ${says(q, sensed(q.k, s.bodies, s.doc.mats))}`, "warn")); }
});
