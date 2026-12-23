// Technical drawing commands: tolerances, datums, surface texture, welds, edges, threads, item numbers, section marks.
import { idSet, entById } from "./lookup";
import { register, run } from "./engine";
import { getState, setState, setEntities, log, runtime } from "./store";
import { uid, add, sub, mul, dot, dist, norm, perp, polar, segs, distToSeg, distToArc, gctx } from "./geom";
import { FORMS } from "./symbols";
import { billOf } from "./commandsAsm";
import { parseTol } from "./dims";
import { fit } from "./iso286";

const doc = () => getState().doc;
const byId = (id) => entById(doc().entities, id);
const annoLayer = () => (doc().layers.find((l) => l.name === "Ölçü") ? "Ölçü" : doc().currentLayer);
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; });
const mk = (e) => ({ id: uid(), layer: doc().currentLayer, color: "BYLAYER", ...e });
const sym = (e) => mk({ type: "sym", anno: true, th: doc().settings.dimtxt, layer: annoLayer(), ...e });
const addEnts = (...es) => setEntities((l) => [...l, ...es]);
function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
function* txt(msg, def) { const r = yield { kind: "text", msg: def ? `${msg} <${def}>` : msg }; return r.type === "text" ? r.s.trim() || def || "" : null; }

// Direction of the drawn edge under a point, or null when the point is not on one.
function edgeDir(p) {
  let best = null, bd = 1e-3 + 0.5 * gctx.anno;
  for (const e of doc().entities) {
    if (["dim", "sym", "leader", "text", "hatch", "table"].includes(e.type)) continue;
    for (const s of segs(e)) {
      const d = s.t === "line" ? distToSeg(p, s.a, s.b) : distToArc(p, s);
      if (d < bd) { bd = d; best = s.t === "line" ? norm(sub(s.b, s.a)) : perp(norm(sub(p, s.c))); }
    }
  }
  return best;
}

const open = (kind) => () => setState({ mode: "2d", dialog: "symbol", symKind: kind, symId: null, sym3d: null });
register("TOLERANCE", open("fcf"), { alias: ["TOL", "FCF", "GDT", "GEOTOL"] });
register("DATUM", open("datum"), { alias: ["REFERANS"] });
register("ROUGHNESS", open("surface"), { alias: ["SURFACE", "PURUZLULUK", "YUZEY"] });
register("WELD", open("weld"), { alias: ["KAYNAK"] });
register("EDGE", open("edge"), { alias: ["KENAR"] });
register("BALLOON", open("balloon"), { alias: ["BALON", "POZ"] });
register("SECTIONMARK", open("cut"), { alias: ["SECTION", "KESIT", "CUTTINGPLANE"] });
register("SYMEDIT", function* () {
  let ids = getState().selection;
  if (ids.length !== 1 || byId(ids[0])?.type !== "sym") { const r = yield { kind: "entity", msg: "Düzenlenecek sembolü seçin" }; ids = r.type === "entity" ? [r.id] : []; }
  const e = byId(ids[0]);
  if (e?.type === "sym" && !FORMS[e.kind]) return log("Bu görünüş etiketi komutuyla birlikte oluşturulur", "warn");
  if (e?.type === "sym") setState({ dialog: "symbol", symKind: e.kind, symId: e.id, sym3d: null });
}, { alias: ["SEMBOLDUZENLE"] });

// Started by the symbol dialog with the filled fields in runtime.symDraft.
register("SYMPLACE", function* () {
  const d = runtime.symDraft;
  if (!d) return;
  if (d.kind === "cut") {
    const p = yield* pt("Kesit çizgisi başlangıcı"); if (!p) return;
    const q = yield* pt("Kesit çizgisi bitişi", { base: p, preview: (c) => [sym({ ...d, p, q: c })] }); if (!q) return;
    const flip = (c) => dot(sub(c, p), perp(sub(q, p))) < 0;
    const s = yield* pt("Bakış yönü tarafı", { preview: (c) => [sym({ ...d, p, q, flip: flip(c) })] });
    if (s) addEnts(sym({ ...d, p, q, flip: flip(s) }));
    return;
  }
  const optional = d.kind === "fcf";
  const p = yield* pt(optional ? "Okun değeceği nokta (Enter = oksuz)" : d.kind === "surface" || d.kind === "datum" ? "Yüzey üzerindeki nokta" : "Okun değeceği nokta");
  if (!p && !optional) return;
  const dir = p && edgeDir(p), up = dir && Math.abs(dir[0]) > 1e-9 ? (dir[0] < 0 ? mul(dir, -1) : dir) : [0, 1];
  // a datum triangle stands square to its surface
  const place = (c) => (d.kind === "datum" && dir ? add(p, mul(perp(dir), dot(sub(c, p), perp(dir)))) : c);
  const q = yield* pt(d.kind === "surface" ? "Sembolün yeri (Enter = doğrudan yüzeye)" : "Sembolün yeri", { base: p || undefined, preview: (c) => [sym({ ...d, ...(p ? { p } : {}), q: place(c) })] });
  if (q) addEnts(sym({ ...d, ...(p ? { p } : {}), q: place(q) }));
  else if (d.kind === "surface") addEnts(sym({ ...d, p, rot: dir ? Math.atan2(up[1], up[0]) : 0 }));
});

register("DIMTOL", function* () {
  const r = yield { kind: "select", msg: "Tolerans verilecek ölçüleri seçin" };
  const ids = r.type === "select" ? r.ids.filter((id) => byId(id)?.type === "dim") : [];
  if (!ids.length) return log("Ölçü seçilmedi", "warn");
  const o = yield { kind: "point", msg: "Tolerans türü [Geçme (G) / Simetrik (S) / Sapma (P) / Sınır (L) / Teorik kesin (K) / Yardımcı (Y) / Kaldır (X)] <G>", options: opts("G:Geçme S:Simetrik P:Sapma L:Sınır K:Teorik_kesin Y:Yardımcı X:Kaldır") };
  const k = o.type === "keyword" ? o.key : "G";
  let tol = { X: null, K: { t: "ted" }, Y: { t: "ref" } }[k];
  if (tol === undefined) {
    const s = yield* txt({ G: "Geçme sınıfı (H7, g6; sapmaları da yazmak için H7!)", S: "± değer", P: "Üst / alt sapma (örn. +0,2/-0,1)", L: "Üst / alt sapma, sınır ölçü olarak yazılır" }[k], { G: "H7", S: "0,1", P: "+0,1/-0,1", L: "+0,1/-0,1" }[k]);
    if (s == null) return;
    tol = parseTol(k === "S" ? `±${s.replace(/^±/, "")}` : k === "L" ? `lim ${s}` : s);
    if (!tol || (k === "G" && tol.t !== "fit")) return log(`Tolerans anlaşılamadı: "${s}"`, "err");
  }
  setEntities((l) => l.map((e) => (idSet(ids).has(e.id) ? { ...e, tol: tol || undefined } : e)));
  setState({ selection: [] });
  log(`${ids.length} ölçüye tolerans ${tol ? "verildi" : "kaldırıldı"}`, "result");
}, { alias: ["DTOL", "TOLERANS"] });

register("FITS", function* () {
  const d = yield { kind: "number", msg: "Anma ölçüsü (mm)" };
  if (d.type !== "number") return;
  const s = yield* txt("Geçme (örn. H7/g6)", "H7/g6");
  const cl = (s || "").split("/"), v = cl.map((c) => fit(d.v, c.trim()));
  if (v.some((x) => !x)) return log("Bu ölçü veya sınıf ISO 286 tablosunda yok (0-500 mm).", "err");
  const f = (x) => `${x > 0 ? "+" : ""}${String(x).replace(".", gctx.dec)}`;
  cl.forEach((c, i) => log(`Ø${d.v} ${c}: üst ${f(v[i][0])}, alt ${f(v[i][1])} mm`, "result"));
  if (v.length === 2) {
    const max = +(v[0][0] - v[1][1]).toFixed(5), min = +(v[0][1] - v[1][0]).toFixed(5);
    log(`En büyük boşluk ${f(max)}, en küçük boşluk ${f(min)} mm: ${min >= 0 ? "boşluklu" : max <= 0 ? "sıkı" : "ara"} geçme`, "result");
  }
}, { alias: ["GECME", "ISO286"] });

// ISO metric coarse pitches (ISO 261, first choice)
const PITCH = { 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 16: 2, 20: 2.5, 24: 3, 30: 3.5, 36: 4, 42: 4.5, 48: 5, 56: 5.5, 64: 6 };
register("THREAD", function* () {
  const o = yield { kind: "point", msg: "Diş [İç (I) / Dış (D)] <I>", options: opts("I:İç D:Dış") };
  const inner = !(o.type === "keyword" && o.key === "D");
  const s = yield* txt("Ölçü (örn. M10 veya M10×1)", "M10"), m = /^M?\s*(\d+(?:[.,]\d+)?)(?:\s*[x×*]\s*(\d+(?:[.,]\d+)?))?$/i.exec(s || "");
  if (!m) return log("Diş ölçüsü anlaşılamadı", "err");
  const n = (x) => +x.replace(",", "."), d = n(m[1]), P = m[2] ? n(m[2]) : PITCH[d];
  if (!P) return log(`M${m[1]} için hatveyi de yazın, örn. M${m[1]}×1`, "err");
  const d1 = d - 1.0825 * P, name = `M${m[1]}${m[2] ? `×${m[2]}` : ""}`;
  // ISO 6410-1: the thread line is a narrow arc of about three quarters, open in one quadrant
  const make = (c) => [mk({ type: "circle", c, r: (inner ? d1 : d) / 2 }), mk({ type: "arc", c, r: (inner ? d : d1) / 2, a0: Math.PI / 2 + 0.12, a1: Math.PI * 2 - 0.12, lw: 0.25, ltype: "Continuous" })];
  const c = yield* pt("Diş merkezi", { preview: make });
  if (!c) return;
  addEnts(...make(c));
  const tip = polar(c, d / 2, Math.PI / 4), q = yield* pt("Ölçü yazısının yeri (Enter = yazısız)", { base: tip, preview: (x) => [mk({ type: "leader", anno: true, th: doc().settings.dimtxt, pts: [polar(c, d / 2, Math.atan2(x[1] - c[1], x[0] - c[0])), x], text: name })] });
  if (q) addEnts(mk({ type: "leader", anno: true, th: doc().settings.dimtxt, layer: annoLayer(), pts: [polar(c, d / 2, Math.atan2(q[1] - c[1], q[0] - c[0])), q], text: name }));
}, { alias: ["DIS", "VIDA"] });

register("BREAKLINE", function* () {
  const o = yield { kind: "point", msg: "Kırılma çizgisi [Zikzak (Z) / Serbest el (S)] <Z>", options: opts("Z:Zikzak S:Serbest_el") };
  const free = o.type === "keyword" && o.key === "S";
  const a = yield* pt("Başlangıç"); if (!a) return;
  const make = (b) => {
    const L = dist(a, b), u = norm(sub(b, a)), n = perp(u), h = 2.5 * gctx.anno, P = (x, y) => add(a, add(mul(u, x), mul(n, y)));
    if (L < 1e-6) return [];
    if (!free) return [mk({ type: "polyline", lw: 0.25, ltype: "Continuous", pts: [a, P(L / 2 - h / 2, 0), P(L / 2 - h / 4, h), P(L / 2 + h / 4, -h), P(L / 2 + h / 2, 0), b] })];
    const k = Math.max(4, Math.round(L / (4 * h))), W = [0.35, -0.3, 0.2, -0.4, 0.3, -0.15];
    return [mk({ type: "spline", lw: 0.25, ltype: "Continuous", pts: Array.from({ length: k + 1 }, (_, i) => P((L * i) / k, i && i < k ? W[i % 6] * h : 0)) })];
  };
  const b = yield* pt("Bitiş", { base: a, preview: make });
  if (b) addEnts(...make(b));
}, { alias: ["KIRILMA"] });

register("PARTSLIST", function* () {
  const items = new Map();
  doc().entities.filter((e) => e.type === "sym" && e.kind === "balloon").forEach((e) => { if (!items.has(e.text) || e.name) items.set(e.text, e); });
  const asm = !items.size && doc().parts ? billOf(doc(), getState().bodies) : [];
  if (!items.size && !asm.length) return log("Önce BALLOON ile parça numaraları ekleyin", "warn");
  const list = [...items.values()].sort((a, b) => String(a.text).localeCompare(String(b.text), "tr", { numeric: true }));
  const cells = [["Poz", "Adet", "Tanım", "Parça / standart no", "Malzeme"], ...asm.map((r, i) => [String(i + 1), String(r.n), r.name, "", r.material]), ...list.map((e) => [e.text, e.qty || "1", e.name || "", e.ref || "", e.material || ""])];
  const h = doc().settings.textH, make = (p) => mk({ type: "table", anno: true, p, rows: cells.length, cols: 5, cw: 36, cws: [12, 14, 64, 50, 40], rh: h * 2.8, h, cells, layer: annoLayer() });
  const p = yield* pt("Parça listesinin sol üst köşesi", { preview: (c) => [make(c)] });
  if (p) addEnts(make(p));
}, { alias: ["PARCALISTESI", "BOM"] });

export const placeSymbol = (draft) => { runtime.symDraft = draft; setState({ dialog: null }); run("SYMPLACE"); };
