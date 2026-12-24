// Annotate-tab commands: smart DIM, arc length, jogged, QDIM, DIMSPACE, DIMTEDIT, inspection, centerline,
// text find/replace/scale/justify, multileader align, wipeout, data extraction.
import { entById } from "./lookup";
import { register } from "./engine";
import { pieceAt } from "./paths";
import { getState, setState, setEntities, log } from "./store";
import { uid, add, sub, mul, dist, ang, polar, norm, perp, dot, fmt, deg, rad, segInter, dimGeom, entBox, span, gctx } from "./geom";
import { openValue } from "./commandsValue";
import { pairDim } from "./pairdim";
import { chamferDim, chamferNear, quickDims } from "./quickdim";

const doc = () => getState().doc;
const byId = (id) => entById(doc().entities, id);
const th = () => doc().settings.dimtxt;
const dimLayer = () => (doc().layers.find((l) => l.name === "Ölçü") ? "Ölçü" : doc().currentLayer);
// The value of the dimension just placed can be changed at once
const askValue = () => { if (doc().settings.dimAsk !== false) openValue(doc().entities[doc().entities.length - 1]); };
const mkDim = (e) => ({ id: uid(), layer: dimLayer(), color: "BYLAYER", type: "dim", anno: true, th: th(), ...e });
const mk = (e) => ({ id: uid(), layer: doc().currentLayer, color: doc().curColor || "BYLAYER", ...e });
const addEnts = (...es) => setEntities((l) => [...l, ...es]);
const replace = (map) => setEntities((l) => l.map((e) => map[e.id] || e));
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label }; });
function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
function* sel(msg = "Nesneleri seçin", o = {}) { const r = yield { kind: "select", msg, ...o }; return r.type === "select" && r.ids.length ? r.ids : null; }
function* num(msg, def) { const r = yield { kind: "number", msg: def != null ? `${msg} <${fmt(def)}>` : msg }; return r.type === "number" ? r.v : r.type === "enter" ? def ?? null : null; }
function* txt(msg, def) { const r = yield { kind: "text", msg: def != null && def !== "" ? `${msg} <${def}>` : msg }; return r.type === "text" ? (r.s.trim() ? r.s : def ?? "") : null; }

register("DIM", function* () {
  for (;;) {
    const r = yield { kind: "entity", msg: "Ölçülecek kenarı veya nesneyi seçin (Enter = bitir)", options: opts("P:Noktalar") };
    if (r.type === "keyword") {
      const p1 = yield* pt("İlk uzatma çizgisi başlangıcı"); if (!p1) return;
      const p2 = yield* pt("İkinci uzatma çizgisi başlangıcı", { base: p1 }); if (!p2) return;
      const off = yield* pt("Ölçü çizgisi konumu", { preview: (c) => [mkDim({ kind: "linear", p1, p2, off: c })] }); if (!off) return;
      addEnts(mkDim({ kind: "linear", p1, p2, off })); askValue();
      continue;
    }
    if (r.type !== "entity") return;
    const e = pieceAt(byId(r.id), r.p);
    let make = null;
    if (e.type === "line") make = (c) => mkDim({ kind: "aligned", p1: e.p1, p2: e.p2, off: c });
    else if (e.type === "circle") make = (c) => mkDim({ kind: "diameter", c: e.c, r: e.r, off: c });
    else if (e.type === "arc") make = (c) => mkDim({ kind: "radius", c: e.c, r: e.r, off: c });
    if (!make) { log("Bu nesne için ölçü desteklenmiyor", "err"); continue; }
    // a second side or circle turns the size of the first into the distance or angle between the two
    const pair = (hit) => { const q = hit && pairDim({ e: byId(r.id), p: r.p }, { e: byId(hit.id), p: hit.p }); return q ? (c) => mkDim({ ...q, off: c }) : null; };
    const q = yield { kind: "point", msg: "Ölçü konumu ya da arası ölçülecek ikinci kenar", hits: true, preview: (c, hit) => [(pair(hit) || make)(c)] };
    if (q.type !== "point") continue;
    const two = pair(q.hit), off = two ? yield* pt("Ölçü konumu", { preview: (c) => [two(c)] }) : q.p;
    if (off) { addEnts((two || make)(off)); askValue(); }
  }
}, { alias: ["SMARTDIM", "OLCU"] });

register("DIMARC", function* () {
  const r = yield { kind: "entity", msg: "Yay seçin" };
  const e = r.type === "entity" && pieceAt(byId(r.id), r.p);
  if (!e || e.type !== "arc") return log("Bir yay seçin", "err");
  const make = (c) => mkDim({ kind: "arclen", c: e.c, r: e.r, a0: e.a0, a1: e.a1, off: c });
  const off = yield* pt("Yay uzunluğu ölçü konumu", { preview: (c) => [make(c)] });
  if (off) addEnts(make(off));
}, { alias: ["DAR", "YAYUZUNLUGU"] });

register("DIMJOGGED", function* () {
  const r = yield { kind: "entity", msg: "Yay veya daire seçin" };
  const e = r.type === "entity" && pieceAt(byId(r.id), r.p);
  if (!e || !e.c || !e.r) return log("Daire veya yay seçin", "err");
  const jog = yield* pt("Merkez konumu geçersiz kılma noktası");
  if (!jog) return;
  const make = (c) => mkDim({ kind: "jogged", c: e.c, r: e.r, jog, off: c });
  const off = yield* pt("Ölçü çizgisi konumu", { preview: (c) => [make(c)] });
  if (off) addEnts(make(off));
}, { alias: ["DJO", "JOG"] });

register("QDIM", function* () {
  const ids = yield* sel("Ölçülendirilecek geometriyi seçin");
  if (!ids) return;
  const E = ids.map(byId).filter(Boolean);
  const o = yield { kind: "point", msg: "Ölçü yönü [Yatay (H) / Dikey (V)] <H>", options: opts("H:Yatay V:Dikey") };
  const vert = o.type === "keyword" && o.key === "V";
  // round faces of the model make the sizes across an axis diameters
  const faces = getState().bodies.flatMap((x) => x.faces || []).filter((f) => f.t === "cylinder").map((f) => 2 * f.r), round = (v) => faces.some((d) => Math.abs(d - v) < 1e-2);
  const there = doc().entities.filter((e) => e.type === "dim"), make = (c) => quickDims(E, vert, c, { mk: mkDim, gap: th() * 3 * gctx.anno, there, round });
  if (!make([0, 0]).length) return log("Yeterli nokta yok", "err");
  const off = yield* pt("Ölçü çizgisi konumu", { preview: make });
  if (!off) return;
  const D = make(off);
  addEnts(...D);
  log(`${D.length} ${D[0].pre ? "çap ölçüsü" : "sürekli ölçü"} oluşturuldu. Pah ve kavisler atlandı; pah için DIMCHAMFER`, "result");
}, { alias: ["HIZLIOLCU"] });

register("DIMCHAMFER", function* () {
  for (;;) {
    const r = yield { kind: "entity", msg: "Pahın eğik kenarını seçin (Enter = bitir)" };
    if (r.type !== "entity") return;
    const src = byId(r.id), at = r.p && chamferNear(r.p, src.view ? doc().entities.filter((x) => x.view === src.view) : doc().entities, 4 * gctx.anno);
    if (!at) { log("Burada pah yok: iki kenarın arasındaki kısa eğik çizgiye tıklayın", "err"); continue; }
    const make = (c) => mkDim(chamferDim(at, c)), off = yield* pt("Ölçü konumu", { preview: (c) => [make(c)] });
    if (off) { addEnts(make(off)); if (!src.view) askValue(); }
  }
}, { alias: ["PAHOLCU", "CHAMFERDIM"] });

register("DIMSPACE", function* () {
  const r = yield { kind: "entity", msg: "Taban ölçüyü seçin" };
  const base = r.type === "entity" && byId(r.id);
  if (!base || base.type !== "dim" || !base.p1) return log("Doğrusal bir ölçü seçin", "err");
  const ids = yield* sel("Hizalanacak ölçüleri seçin", { fresh: true });
  if (!ids) return;
  const gap = yield* num("Aralık değeri (model birimi)", th() * 3 * gctx.anno);
  if (gap == null) return;
  const g = dimGeom(base), u = norm(sub(g.dl[1], g.dl[0])), n = perp(u);
  const s0 = dot(base.off, n), sgn = Math.sign(s0 - dot(base.p1, n)) || 1;
  const dims = ids.map(byId).filter((e) => e?.type === "dim" && e.p1 && e.id !== base.id).sort((a, b) => sgn * (dot(a.off, n) - dot(b.off, n)));
  const map = {};
  dims.forEach((e, i) => (map[e.id] = { ...e, off: add(e.off, mul(n, s0 + sgn * gap * (i + 1) - dot(e.off, n))) }));
  replace(map);
  log(`${dims.length} ölçü aralığı ayarlandı`, "result");
}, { alias: ["OLCUARALIK"] });

register("DIMTEDIT", function* () {
  const r = yield { kind: "entity", msg: "Ölçü seçin" };
  const e = r.type === "entity" && byId(r.id);
  if (!e || e.type !== "dim") return;
  const g0 = dimGeom({ ...e, tOff: [0, 0] });
  const o = yield { kind: "point", msg: "Metnin yeni konumu veya [Sol (L) / Sağ (R) / Ana (H) / Açı (A)]", options: opts("L:Sol R:Sağ H:Ana A:Açı"), preview: (c) => [{ ...e, tOff: sub(c, g0.text.p) }] };
  if (o.type === "point") return replace({ [e.id]: { ...e, tOff: sub(o.p, g0.text.p) } });
  if (o.type !== "keyword") return;
  const L = e.p1 ? dist(e.p1, e.p2) : 0;
  if (o.key === "H") replace({ [e.id]: { ...e, tOff: [0, 0], tRot: undefined } });
  if (o.key === "L" || o.key === "R") { if (!e.p1 || !dimGeom(e).dl) return; const d = dimGeom(e).dl, u = norm(sub(d[1], d[0])); replace({ [e.id]: { ...e, tOff: mul(u, (o.key === "L" ? -1 : 1) * L * 0.3) } }); }
  if (o.key === "A") { const a = yield* num("Metin açısı", 0); if (a != null) replace({ [e.id]: { ...e, tRot: rad(a) } }); }
}, { alias: ["DIMTED"] });

register("DIMINSPECT", function* () {
  const ids = yield* sel("Kontrol ölçüsü yapılacak ölçüleri seçin");
  if (!ids) return;
  const map = {};
  ids.map(byId).forEach((e) => e.type === "dim" && (map[e.id] = { ...e, inspect: !e.inspect }));
  replace(map);
}, { alias: ["INSPECT"] });

register("DIMOVERRIDE", function* () {
  const ids = yield* sel("Ölçüleri seçin");
  if (!ids) return;
  const p = yield* num("Ondalık hassasiyet (0-6)", 2);
  if (p == null) return;
  const map = {};
  ids.map(byId).forEach((e) => e.type === "dim" && (map[e.id] = { ...e, prec: Math.max(0, Math.min(6, Math.round(p))) }));
  replace(map);
}, { alias: ["DOV", "DIMPREC"] });

register("DIMUPDATE", function* () {
  const ids = yield* sel("Güncellenecek ölçüleri seçin");
  if (!ids) return;
  const map = {};
  ids.map(byId).forEach((e) => (e.type === "dim" || e.type === "leader") && (map[e.id] = { ...e, th: th() }));
  replace(map);
  log(`${Object.keys(map).length} ölçü geçerli stile güncellendi`, "result");
}, { alias: ["-DIMSTYLE"] });

register("CENTERLINE", function* () {
  const a = yield { kind: "entity", msg: "İlk çizgiyi seçin" };
  const b = a.type === "entity" && (yield { kind: "entity", msg: "İkinci çizgiyi seçin" });
  const e1 = a.type === "entity" && pieceAt(byId(a.id), a.p), e2 = b?.type === "entity" && pieceAt(byId(b.id), b.p);
  if (!e1 || !e2 || e1.type !== "line" || e2.type !== "line") return log("İki çizgi seçin", "err");
  const flip = dot(sub(e1.p2, e1.p1), sub(e2.p2, e2.p1)) < 0;
  const q1 = flip ? e2.p2 : e2.p1, q2 = flip ? e2.p1 : e2.p2;
  const m1 = mul(add(e1.p1, q1), 0.5), m2 = mul(add(e1.p2, q2), 0.5), u = norm(sub(m2, m1)), ext = th();
  addEnts(mk({ type: "line", p1: sub(m1, mul(u, ext)), p2: add(m2, mul(u, ext)), ltype: "Center", layer: doc().layers.find((l) => l.name === "Eksen") ? "Eksen" : doc().currentLayer }));
}, { alias: ["CL", "EKSENCIZGISI"] });

register("FIND", function* () {
  const f = yield* txt("Aranacak metin");
  if (!f) return;
  const hits = doc().entities.filter((e) => (e.type === "text" || e.type === "leader") && String(e.text).includes(f));
  const cells = doc().entities.filter((e) => e.type === "table" && (e.cells || []).flat().some((c) => String(c).includes(f)));
  log(`${hits.length + cells.length} nesnede "${f}" bulundu`, "result");
  if (!hits.length && !cells.length) return;
  const r = yield* txt("Değiştirilecek metin (Enter = yalnızca seç)", "");
  if (r == null || r === "") return setState({ selection: [...hits, ...cells].map((e) => e.id) });
  const map = {};
  hits.forEach((e) => (map[e.id] = { ...e, text: String(e.text).split(f).join(r) }));
  cells.forEach((e) => (map[e.id] = { ...e, cells: e.cells.map((row) => row.map((c) => String(c).split(f).join(r))) }));
  replace(map);
  log(`${Object.keys(map).length} nesnede değiştirildi`, "result");
}, { alias: ["BUL", "FINDREPLACE"] });

register("SCALETEXT", function* () {
  const ids = yield* sel("Metinleri seçin");
  if (!ids) return;
  const o = yield { kind: "number", msg: "Yeni yükseklik veya [Ölçek faktörü (S)]", options: opts("S:Ölçek") };
  let fn;
  if (o.type === "keyword") { const k = yield* num("Ölçek faktörü", 2); if (!k) return; fn = (h) => h * k; }
  else if (o.type === "number") fn = () => o.v;
  else return;
  const map = {};
  ids.map(byId).forEach((e) => { if (e.type === "text" || e.type === "table") map[e.id] = { ...e, h: fn(e.h) }; if (e.type === "dim" || e.type === "leader") map[e.id] = { ...e, th: fn(e.th || th()) }; });
  replace(map);
}, { alias: ["METINOLCEK"] });

register("JUSTIFYTEXT", function* () {
  const ids = yield* sel("Metinleri seçin");
  if (!ids) return;
  const o = yield { kind: "point", msg: "Hizalama [Sol (L) / Orta (C) / Sağ (R)]", options: opts("L:Sol C:Orta R:Sağ") };
  if (o.type !== "keyword") return;
  const align = { L: "left", C: "center", R: "right" }[o.key], map = {};
  ids.map(byId).forEach((e) => e.type === "text" && (map[e.id] = { ...e, align }));
  replace(map);
}, { alias: ["HIZALAMETIN"] });

register("TEXTSTYLE", function* () {
  const h = yield* num("Varsayılan metin yüksekliği", doc().settings.textH);
  if (!h) return;
  setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, textH: h } } }));
  log(`Metin yüksekliği ${h} olarak ayarlandı`, "result");
}, { alias: ["STYLE", "ST"] });

register("MLEADERALIGN", function* () {
  const ids = yield* sel("Hizalanacak kılavuzları seçin");
  if (!ids) return;
  const ls = ids.map(byId).filter((e) => e.type === "leader");
  if (ls.length < 2) return log("En az iki kılavuz seçin", "err");
  const x = Math.max(...ls.map((e) => e.pts[e.pts.length - 1][0]));
  const map = {};
  ls.forEach((e) => { const last = e.pts[e.pts.length - 1]; map[e.id] = { ...e, pts: [...e.pts.slice(0, -1), [x, last[1]]] }; });
  replace(map);
  log(`${ls.length} kılavuz hizalandı`, "result");
}, { alias: ["MLA"] });

register("MLEADERCOLLECT", function* () {
  const ids = yield* sel("Toplanacak kılavuzları seçin");
  if (!ids) return;
  const ls = ids.map(byId).filter((e) => e.type === "leader");
  if (ls.length < 2) return;
  const keep = ls[0], text = ls.map((e) => e.text).filter(Boolean).join(", ");
  setEntities((l) => l.filter((e) => !ls.slice(1).find((x) => x.id === e.id)).map((e) => (e.id === keep.id ? { ...e, text } : e)));
}, { alias: ["MLC"] });

register("WIPEOUT", function* () {
  const pts = [];
  for (;;) {
    const p = yield* pt(pts.length ? "Sonraki nokta (Enter ile kapat)" : "İlk nokta", { base: pts[pts.length - 1], preview: (c) => (pts.length ? [{ type: "polyline", pts: [...pts, c], closed: true }] : []) });
    if (!p) break;
    pts.push(p);
  }
  if (pts.length > 2) addEnts(mk({ type: "wipeout", pts }));
}, { alias: ["MASKELE"] });

register("DATAEXTRACTION", function* () {
  const counts = {};
  doc().entities.forEach((e) => { const k = e.type === "insert" ? `Blok: ${e.name}` : e.type; counts[k] = (counts[k] || 0) + 1; });
  const rows = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return log("Çizimde nesne yok", "warn");
  const p = yield* pt("Tablo ekleme noktası");
  if (!p) return;
  const h = doc().settings.textH;
  addEnts(mk({ type: "table", anno: true, p, cols: 2, rows: rows.length + 1, cw: 40, rh: h * 2.4, h, cells: [["Nesne", "Adet"], ...rows.map(([k, v]) => [k, String(v)])] }));
}, { alias: ["DX", "VERICIKAR"] });

register("MEASUREANGLE", function* () {
  const c = yield* pt("Açı köşe noktası"); if (!c) return;
  const a = yield* pt("Birinci kol noktası", { base: c }); if (!a) return;
  const b = yield* pt("İkinci kol noktası", { base: c }); if (!b) return;
  const v = deg(span(ang(c, a), ang(c, b)));
  log(`Açı = ${fmt(Math.min(v, 360 - v), 3)}°`, "result");
}, { alias: ["ANGLE", "ACI"] });

export { polar };
