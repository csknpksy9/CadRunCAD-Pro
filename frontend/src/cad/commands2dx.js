// Extended 2D command set: blocks, groups, clipboard, layer tools, advanced draw/modify/dims, output.
import { idSet, entById } from "./lookup";
import { register, run } from "./engine";
import { getState, setState, setEntities, commit, log, runtime, expandGroups, layerOf, selectable, goSpace } from "./store";
import { layoutsOf, pack } from "./spaces";
import {
  uid, add, sub, mul, dist, ang, polar, rad, deg, norm, perp, dot, fmt, TAU, span, normA,
  transform, mTranslate, mRotate, mScale, mMul, samplePts, entLength, entBox, bbox, isClosed, dimGeom, hitDist, segInter, catmull, gctx, eff, colX, polySegs, bulgeOf, distToSeg, distToArc,
} from "./geom";
import { num as numText } from "./dims";
import { explodeEnt, joinEnts } from "./modify";
import { pointsAlong, setPathLength, setCurveLength, breakPath, pieceAt, widthsOf } from "./paths";
import { settle } from "./constrain";
import { curveOf, reverseNurbs, splineNurbs } from "./nurbs";
import { findBoundary, dimStyle } from "./commands2d";
import { askAttrs, mergeDefs } from "./commandsDraft";
import { plot, exportSVG } from "./plot";

const num2 = (v) => numText(v, gctx.prec);
const doc = () => getState().doc;
const byId = (id) => entById(doc().entities, id);
const mk = (e) => { const d = doc(); return { id: uid(), layer: d.currentLayer, color: d.curColor || "BYLAYER", ...(d.curLw ? { lw: d.curLw } : {}), ...e }; };
const addEnts = (...es) => setEntities((l) => [...l, ...es.map(mk)]);
const replace = (map) => setEntities((l) => l.map((e) => map[e.id] || e));
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; });
const setDoc = (patch) => commit((d) => ({ ...d, ...(typeof patch === "function" ? patch(d) : patch) }));

function* pt(msg, o = {}) { const r = yield { kind: "point", msg, ...o }; return r.type === "point" ? r.p : null; }
function* sel(msg = "Nesneleri seçin", o = {}) { const r = yield { kind: "select", msg, ...o }; return r.type === "select" && r.ids.length ? r.ids : null; }
function* ent(msg, o = {}) { const r = yield { kind: "entity", msg, ...o }; return r.type === "entity" ? r : null; }
function* num(msg, def) {
  const r = yield { kind: "number", msg: def != null ? `${msg} <${fmt(def)}>` : msg };
  return r.type === "number" ? r.v : r.type === "enter" ? def ?? null : null;
}
function* txt(msg, def) { const r = yield { kind: "text", msg: def ? `${msg} <${def}>` : msg }; return r.type === "text" ? (r.s.trim() ? r.s : def ?? "") : null; }

// ---------- DRAW ----------
register("RAY", function* () {
  const p = yield* pt("Başlangıç noktası");
  if (!p) return;
  for (;;) {
    const q = yield* pt("Geçiş noktası", { base: p, preview: (c) => [{ type: "ray", p, dir: norm(sub(c, p)) }] });
    if (!q) return;
    addEnts({ type: "ray", p, dir: norm(sub(q, p)) });
  }
}, { alias: ["IŞIN", "ISIN"] });

register("DONUT", function* () {
  const di = yield* num("Halka iç çapı", 10);
  const dd = di == null ? null : yield* num("Halka dış çapı", 20);
  if (dd == null || dd <= di) return;
  for (;;) {
    const c = yield* pt("Halka merkezi (Enter ile bitir)", { preview: (q) => [{ type: "circle", c: q, r: dd / 2 }, { type: "circle", c: q, r: di / 2 }] });
    if (!c) return;
    const ring = (r) => Array.from({ length: 72 }, (_, i) => polar(c, r, (i * TAU) / 72));
    addEnts({ type: "hatch", pattern: "SOLID", loops: di > 0 ? [ring(dd / 2), ring(di / 2)] : [ring(dd / 2)] });
  }
}, { alias: ["DO", "HALKA"] });

function cloud(poly, arc) {
  const out = [];
  for (let i = 0; i < poly.length; i++) {
    const a = poly[i], b = poly[(i + 1) % poly.length], L = dist(a, b), n = Math.max(1, Math.round(L / arc));
    for (let k = 0; k < n; k++) {
      const p0 = add(a, mul(sub(b, a), k / n)), p1 = add(a, mul(sub(b, a), (k + 1) / n)), c = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], r = dist(p0, p1) / 2, a0 = ang(c, p0);
      for (let j = 0; j < 8; j++) out.push(polar(c, r, a0 - (j * Math.PI) / 8));
    }
  }
  return out;
}
register("REVCLOUD", function* () {
  let arc = doc().settings.cloudArc || 10;
  const R = (a, c) => [a, [c[0], a[1]], c, [a[0], c[1]]], put = (pts) => addEnts({ type: "polyline", closed: true, pts: cloud(pts, arc) });
  for (;;) {
    const r = yield { kind: "point", msg: `İlk köşe (yay uzunluğu ${fmt(arc)})`, options: opts("A:Yay_uzunluğu P:Çokgen O:Nesne") };
    if (r.type === "keyword" && r.key === "A") { arc = (yield* num("Yay uzunluğu", arc)) || arc; const v = arc; setDoc((d) => ({ settings: { ...d.settings, cloudArc: v } })); continue; }
    if (r.type === "keyword" && r.key === "O") {
      const q = yield* ent("Buluta çevrilecek kapalı nesneyi seçin"), e = q && byId(q.id);
      if (!e || !isClosed(e)) return log("Kapalı bir nesne seçin", "err");
      const P = samplePts(e).slice(0, -1), n = Math.max(3, Math.round(entLength(e) / arc)), pts = e.type === "polyline" && !e.bulges ? e.pts : Array.from({ length: n }, (_, i) => P[Math.floor((i * P.length) / n)]);
      return setEntities((l) => l.map((x) => (x.id === e.id ? { ...mk({ type: "polyline", closed: true, pts: cloud(pts, arc) }), id: e.id, layer: e.layer, color: e.color } : x)));
    }
    if (r.type === "keyword") {
      const pts = [];
      for (;;) { const p = yield* pt("Köşe (Enter ile bitir)", { base: pts[pts.length - 1], preview: (c) => (pts.length > 1 ? [{ type: "polyline", closed: true, pts: cloud([...pts, c], arc) }] : []) }); if (!p) break; pts.push(p); }
      return pts.length > 2 ? put(pts) : undefined;
    }
    if (r.type !== "point") return;
    const b = yield* pt("Karşı köşe", { base: r.p, corner: true, preview: (c) => [{ type: "polyline", closed: true, pts: cloud(R(r.p, c), arc) }] });
    return b ? put(R(r.p, b)) : undefined;
  }
}, { alias: ["REVBULUT", "BULUT"] });

register("DIVIDE", function* () {
  const r = yield* ent("Bölünecek nesneyi seçin");
  if (!r) return;
  const n = Math.round((yield* num("Parça sayısı", 5)) || 0);
  if (n < 2) return;
  const pts = pointsAlong(byId(r.id), 0, n);
  addEnts(...pts.map((p) => ({ type: "point", p })));
  log(`${pts.length} nokta yerleştirildi`, "result");
}, { alias: ["DIV", "BOL"] });
register("MEASURE", function* () {
  const r = yield* ent("Ölçülecek nesneyi seçin");
  if (!r) return;
  const d = yield* num("Parça uzunluğu", 10);
  if (!d) return;
  const pts = pointsAlong(byId(r.id), d, 0);
  addEnts(...pts.map((p) => ({ type: "point", p })));
  log(`${pts.length} nokta yerleştirildi`, "result");
}, { alias: ["ME", "OLC"] });

register("BOUNDARY", function* () {
  for (;;) {
    const p = yield* pt("İç noktayı seçin (Enter ile bitir)");
    if (!p) return;
    const loops = findBoundary(p);
    if (!loops) { log("Kapalı sınır bulunamadı", "err"); continue; }
    addEnts(...loops.map((l) => ({ type: "polyline", pts: l.slice(0, -1), closed: true })));
    log(`${loops.length} sınır çoklu çizgisi oluşturuldu`, "result");
  }
}, { alias: ["BO", "BPOLY", "SINIR"] });

register("TABLE", function* () {
  const cols = Math.round((yield* num("Sütun sayısı", 4)) || 0), rows = Math.round((yield* num("Satır sayısı", 3)) || 0);
  if (cols < 1 || rows < 1) return;
  const cw = (yield* num("Sütun genişliği", 30)) || 30, rh = (yield* num("Satır yüksekliği", 8)) || 8;
  const h = Math.min(doc().settings.textH, rh * 0.6);
  const p = yield* pt("Tablo sol üst köşesi", { preview: (c) => [{ type: "table", anno: true, p: c, rows, cols, cw, rh, h, cells: [] }] });
  if (!p) return;
  const cells = Array.from({ length: rows }, (_, i) => Array.from({ length: cols }, (_, j) => (i === 0 ? `Başlık ${j + 1}` : "")));
  addEnts({ type: "table", anno: true, p, rows, cols, cw, rh, h, cells });
  log("Tablo eklendi. Hücre düzenlemek için tabloya çift tıklayın veya TABLEDIT kullanın.", "result");
}, { alias: ["TB", "TABLO"] });

register("TABLEDIT", function* () {
  const r = yield* ent("Tablo hücresine tıklayın");
  const e = r && byId(r.id);
  if (!e || e.type !== "table") return log("Bir tablo seçin", "err");
  const t0 = eff(e), rh = t0.rh, j = Array.from({ length: e.cols }, (_, k) => k).findIndex((k) => r.p[0] - e.p[0] < colX(t0, k + 1)), i = Math.floor((e.p[1] - r.p[1]) / rh);
  if (i < 0 || j < 0 || i >= e.rows || j >= e.cols) return;
  const t = yield* txt(`Hücre (${i + 1},${j + 1}) metni`, e.cells?.[i]?.[j]);
  if (t == null) return;
  const cells = Array.from({ length: e.rows }, (_, a) => Array.from({ length: e.cols }, (_, b) => (a === i && b === j ? t : e.cells?.[a]?.[b] || "")));
  replace({ [e.id]: { ...e, cells } });
}, {});

register("TEXTEDIT", function* () {
  const r = yield* ent("Düzenlenecek metni veya ölçüyü seçin");
  const e = r && byId(r.id);
  if (!e) return;
  if (e.type === "table") return log("Tablo hücreleri için TABLEDIT kullanın veya hücreye çift tıklayın", "warn");
  if (!["text", "dim", "leader", "attdef"].includes(e.type)) return log("Metin, ölçü veya kılavuz seçin", "err");
  setState({ dialog: "text", editId: e.id, textDraft: null });
}, { alias: ["ED", "DDEDIT", "METINDUZENLE"] });
register("TABLEMODIFY", function* () {
  const r = yield* ent("Tabloda bir hücreye tıklayın"), e = r && byId(r.id);
  if (e?.type !== "table") return log("Bir tablo seçin", "err");
  const t = eff(e), j = Math.max(0, Array.from({ length: e.cols }, (_, k) => k).findIndex((k) => r.p[0] - e.p[0] < colX(t, k + 1))), i = Math.max(0, Math.min(e.rows - 1, Math.floor((e.p[1] - r.p[1]) / t.rh)));
  const o = yield { kind: "point", msg: `Satır ${i + 1}, sütun ${j + 1}`, options: opts("RA:Alta_satır RD:Satırı_sil CA:Sağa_sütun CD:Sütunu_sil CW:Sütun_genişliği RH:Satır_yüksekliği") };
  if (o.type !== "keyword") return;
  const cells = Array.from({ length: e.rows }, (_, a) => Array.from({ length: e.cols }, (_, b) => e.cells?.[a]?.[b] || "")), cws = e.cws || Array(e.cols).fill(e.cw), n = { ...e, cws };
  if (o.key === "RA") { cells.splice(i + 1, 0, Array(e.cols).fill("")); n.rows++; }
  if (o.key === "RD" && e.rows > 1) { cells.splice(i, 1); n.rows--; }
  if (o.key === "CA") { cells.forEach((c) => c.splice(j + 1, 0, "")); n.cws = [...cws.slice(0, j + 1), cws[j], ...cws.slice(j + 1)]; n.cols++; }
  if (o.key === "CD" && e.cols > 1) { cells.forEach((c) => c.splice(j, 1)); n.cws = cws.filter((_, k) => k !== j); n.cols--; }
  if (o.key === "CW") { const w = yield* num("Genişlik (mm)", cws[j]); if (w > 0) n.cws = cws.map((x, k) => (k === j ? w : x)); }
  if (o.key === "RH") { const h = yield* num("Satır yüksekliği (mm)", e.rh); if (h > 0) n.rh = h; }
  replace({ [e.id]: { ...n, cells } });
}, { alias: ["TABLODUZENLE"] });

// ---------- DIMENSIONS ----------
const lastDim = () => [...doc().entities].reverse().find((e) => e.type === "dim" && (e.kind === "linear" || e.kind === "aligned"));
function* dimChain(baseline) {
  let d = lastDim();
  if (!d) return log("Önce doğrusal bir ölçü oluşturun", "err");
  const step = doc().settings.dimtxt * 3 * gctx.anno;
  for (;;) {
    const q = yield* pt("Sonraki uzatma çizgisi başlangıcı (Enter ile bitir)", { preview: (c) => [nextDim(d, c)] });
    if (!q) return;
    const n = { ...nextDim(d, q), id: uid() };
    setEntities((l) => [...l, n]);
    if (!baseline) d = n; else d = { ...d, off: n.off };
  }
  function nextDim(prev, c) {
    const g = dimGeom(prev), u = norm(sub(g.dl[1], g.dl[0])), nn = perp(u);
    const off = baseline ? add(prev.off, mul(nn, Math.sign(dot(sub(prev.off, prev.p1), nn)) * step)) : prev.off;
    return { ...prev, p1: baseline ? prev.p1 : prev.p2, p2: c, off, text: undefined, tol: undefined, pre: undefined, suf: undefined, tOff: undefined, ref: undefined, rotated: prev.kind === "linear" ? (prev.rotated ?? (Math.abs(u[0]) > 0.5 ? "h" : "v")) : undefined };
  }
}
register("DIMCONTINUE", () => dimChain(false), { alias: ["DCO", "DIMCONT"] });
register("DIMBASELINE", () => dimChain(true), { alias: ["DBA", "DIMBASE"] });

register("DIMORDINATE", function* () {
  const p = yield* pt("Detay noktasını belirtin");
  if (!p) return;
  const q = yield* pt("Kılavuz bitiş noktası", { base: p, preview: (c) => [{ type: "leader", anno: true, pts: [p, c], text: Math.abs(c[0] - p[0]) > Math.abs(c[1] - p[1]) ? num2(p[1]) : num2(p[0]), ...dimStyle() }] });
  if (!q) return;
  addEnts({ type: "leader", anno: true, pts: [p, q], text: Math.abs(q[0] - p[0]) > Math.abs(q[1] - p[1]) ? num2(p[1]) : num2(p[0]), ...dimStyle() });
}, { alias: ["DOR", "DIMORD"] });

register("DIMCENTER", function* () {
  const r = yield* ent("Daire veya yay seçin");
  const e = r && pieceAt(byId(r.id), r.p);
  if (!e || !e.c || !e.r) return log("Daire veya yay seçin", "err");
  const s = e.r * 0.15, L = e.r * 1.15;
  addEnts(...[[[-s, 0], [s, 0]], [[0, -s], [0, s]], [[-L, 0], [-2 * s, 0]], [[2 * s, 0], [L, 0]], [[0, -L], [0, -2 * s]], [[0, 2 * s], [0, L]]].map(([a, b]) => ({ type: "line", p1: add(e.c, a), p2: add(e.c, b), ltype: "Center" })));
}, { alias: ["DCE", "CENTERMARK"] });
register("DIMSTYLE", () => setState({ dialog: "dimstyle" }), { alias: ["D", "DST", "OLCUSTILI"] });

// ---------- MODIFY ----------
register("LENGTHEN", function* () {
  const o = yield { kind: "point", msg: "Seçenek [Delta (DE) / Toplam (T) / Yüzde (P)] <DE>", options: opts("DE:Delta T:Toplam P:Yüzde") };
  const mode = o.type === "keyword" ? o.key : "DE";
  const v = yield* num(mode === "DE" ? "Uzama miktarı (negatif = kısalt)" : mode === "T" ? "Toplam uzunluk" : "Yüzde", mode === "P" ? 100 : 10);
  if (v == null) return;
  for (;;) {
    const r = yield* ent("Değiştirilecek nesneyi uca yakın seçin (Enter ile bitir)");
    if (!r) return;
    const e = byId(r.id);
    const L = entLength(e), newL = mode === "DE" ? L + v : mode === "T" ? v : (L * v) / 100;
    if (newL <= 0) { log("Geçersiz uzunluk", "err"); continue; }
    if (e.type === "line") {
      const atEnd = dist(r.p, e.p2) < dist(r.p, e.p1), u = norm(sub(e.p2, e.p1));
      replace({ [e.id]: atEnd ? { ...e, p2: add(e.p1, mul(u, newL)) } : { ...e, p1: sub(e.p2, mul(u, newL)) } });
    } else if (e.type === "arc") {
      const atEnd = dist(r.p, polar(e.c, e.r, e.a1)) < dist(r.p, polar(e.c, e.r, e.a0)), sp = Math.min(newL / e.r, TAU - 1e-6);
      replace({ [e.id]: atEnd ? { ...e, a1: e.a0 + sp } : { ...e, a0: e.a1 - sp } });
    } else if (e.type === "polyline" && !e.closed) {
      replace({ [e.id]: setPathLength(e, dist(r.p, e.pts[e.pts.length - 1]) < dist(r.p, e.pts[0]), newL) });
    } else if (["ellipse", "spline"].includes(e.type) && !isClosed(e)) {
      const C = curveOf(e), n = setCurveLength(e, dist(r.p, C.at(C.b)) < dist(r.p, C.at(C.a)), newL);
      n ? replace({ [e.id]: n }) : log("Spline yalnızca kısaltılabilir", "err");
    } else log("Çizgi, yay veya açık bir eğri seçin", "err");
  }
}, { alias: ["LEN", "UZUNLUK"] });

register("ALIGN", function* () {
  const ids = yield* sel();
  if (!ids) return;
  const s1 = yield* pt("İlk kaynak noktası"); if (!s1) return;
  const d1 = yield* pt("İlk hedef noktası", { base: s1 }); if (!d1) return;
  const s2 = yield* pt("İkinci kaynak noktası (Enter = yalnızca taşı)");
  let m = mTranslate(d1[0] - s1[0], d1[1] - s1[1]);
  if (s2) {
    const d2 = yield* pt("İkinci hedef noktası", { base: d1 }); if (!d2) return;
    const k = yield { kind: "point", msg: "Hizalama noktalarına göre ölçeklensin mi? [Evet/Hayır] <H>", options: opts("E:Evet H:Hayır") };
    m = mMul(mRotate(d1, ang(d1, d2) - ang(s1, s2)), m);
    if (k.type === "keyword" && k.key === "E") m = mMul(mScale(d1, dist(d1, d2) / (dist(s1, s2) || 1)), m);
  }
  const map = {};
  ids.map(byId).forEach((e) => (map[e.id] = transform(e, m)));
  replace(map);
  setState({ selection: [] });
}, { alias: ["AL", "HIZALA"] });

// Reversed polylines keep their arcs: piece i becomes piece n-2-i (or wraps for closed ones) with the opposite bulge.
export function reversePts(e) {
  const n = e.pts.length, b = e.bulges;
  return { ...e, pts: [...e.pts].reverse(), ...(e.wd ? { wd: polySegs(e).map((_, i) => widthsOf(e, i)).reverse().map(([a, c]) => [c, a]) } : {}), ...(b ? { bulges: e.pts.map((_, i) => -(b[(2 * n - 2 - i) % n] || 0)) } : {}) };
}
register("REVERSE", function* () {
  const ids = yield* sel();
  if (!ids) return;
  const map = {};
  ids.map(byId).forEach((e) => {
    if (e.type === "line") map[e.id] = { ...e, p1: e.p2, p2: e.p1 };
    if (e.pts) map[e.id] = reversePts(e);
    if (e.cv) map[e.id] = { ...e, ...reverseNurbs(splineNurbs(e)) };
  });
  replace(map);
  log(`${Object.keys(map).length} nesnenin yönü ters çevrildi`);
}, {});

const segGap = (s, p) => (s.t === "line" ? distToSeg(p, s.a, s.b) : distToArc(p, s));
register("PEDIT", function* () {
  const r = yield* ent("Çoklu çizgi seçin");
  let e = r && byId(r.id);
  if (!e) return;
  if (e.type === "line") { e = { ...e, type: "polyline", pts: [e.p1, e.p2], closed: false }; delete e.p1; delete e.p2; replace({ [e.id]: e }); log("Çizgi çoklu çizgiye dönüştürüldü"); }
  if (e.type !== "polyline" && e.type !== "spline") return log("Çoklu çizgi seçin", "err");
  for (;;) {
    const cur0 = byId(e.id);
    const o = yield { kind: "point", msg: "Seçenek", options: opts(`${e.closed ? "O:Aç" : "C:Kapat"} J:Birleştir S:Spline D:Düzleştir R:TersÇevir W:Genişlik${cur0.pts.length > 2 ? " A:Köşe_ekle X:Köşe_sil" : ""}`) };
    if (o.type !== "keyword") return;
    const cur = byId(e.id);
    if (o.key === "C" || o.key === "O") e = { ...cur, closed: o.key === "C" };
    else if (o.key === "S") e = { ...cur, type: "spline" };
    else if (o.key === "D") e = { ...cur, type: "polyline" };
    else if (o.key === "R") e = reversePts(cur);
    else if (o.key === "W") { const w = yield* num("Bütün parçaların genişliği", cur.wd?.[0]?.[0] || 0); e = { ...cur, wd: w > 0 ? [[w, w]] : undefined }; }
    else if (o.key === "A" || o.key === "X") {
      const p = yield* pt(o.key === "A" ? "Yeni köşenin yeri" : "Silinecek köşeye yakın tıklayın");
      if (!p) continue;
      const P = cur.pts, B = cur.bulges || P.map(() => 0), S = polySegs(cur), i = o.key === "X" ? P.reduce((b, q, k) => (dist(q, p) < dist(P[b], p) ? k : b), 0) : S.reduce((b, q, k) => (segGap(q, p) < segGap(S[b], p) ? k : b), 0);
      e = o.key === "X" ? { ...cur, pts: P.filter((_, k) => k !== i), bulges: cur.bulges && B.filter((_, k) => k !== i) } : { ...cur, pts: [...P.slice(0, i + 1), p, ...P.slice(i + 1)], bulges: cur.bulges && [...B.slice(0, i), 0, 0, ...B.slice(i + 1)] };
    }
    else if (o.key === "J") {
      const ids = yield* sel("Birleştirilecek çizgileri seçin", { fresh: true });
      if (!ids) continue;
      const parts = [cur, ...ids.filter((i) => i !== cur.id).map(byId).filter((x) => ["line", "polyline", "arc"].includes(x.type))];
      const [res] = joinEnts(parts.map((x) => ({ ...x, type: x.type === "spline" ? "polyline" : x.type })));
      setEntities((l) => [...l.filter((x) => !parts.find((p) => p.id === x.id)), { ...res, id: cur.id, layer: cur.layer, color: cur.color }]);
      log(`${parts.length - 1} nesne birleştirildi`);
      e = byId(cur.id);
      continue;
    }
    replace({ [e.id]: e });
  }
}, { alias: ["PE"] });

const sig = (e) => JSON.stringify([e.type, e.layer, samplePts(e).map((p) => p.map((v) => Math.round(v * 1e4)))].concat(e.text || ""));
register("OVERKILL", function* () {
  const ids = yield* sel("Yinelenen nesneleri temizlemek için seçin");
  if (!ids) return;
  const seen = new Set(), drop = new Set();
  ids.map(byId).forEach((e) => { const k = sig(e); const k2 = e.type === "line" ? sig({ ...e, p1: e.p2, p2: e.p1 }) : k; if (seen.has(k) || seen.has(k2)) drop.add(e.id); else seen.add(k); });
  setEntities((l) => l.filter((e) => !drop.has(e.id)));
  setState({ selection: [] });
  log(`${drop.size} yinelenen nesne silindi`, "result");
}, { alias: ["OV"] });

register("BREAKATPOINT", function* () {
  const r = yield* ent("Kırılacak nesneyi seçin");
  if (!r) return;
  const p = yield* pt("Kırma noktası");
  if (!p) return;
  const e = byId(r.id);
  let res = null;
  if (e.type === "line") res = [{ ...e, id: uid(), p2: p }, { ...e, id: uid(), p1: p }];
  if (e.type === "arc") { const a = ang(e.c, p); res = [{ ...e, id: uid(), a1: a }, { ...e, id: uid(), a0: a }]; }
  if (["polyline", "spline", "ellipse"].includes(e.type)) res = breakPath(e, p, p);
  if (!res) return log("Bu nesne noktada kırılamaz", "err");
  setEntities((l) => [...l.filter((x) => x.id !== e.id), ...res]);
}, { alias: ["BREAKAT"] });

register("DRAWORDER", function* () {
  const ids = yield* sel();
  if (!ids) return;
  const o = yield { kind: "point", msg: "Seçenek [En öne (F) / En arkaya (B)] <B>", options: opts("F:Öne B:Arkaya") };
  const front = o.type === "keyword" && o.key === "F";
  setEntities((l) => { const s = l.filter((e) => idSet(ids).has(e.id)), r = l.filter((e) => !idSet(ids).has(e.id)); return front ? [...r, ...s] : [...s, ...r]; });
  setState({ selection: [] });
}, { alias: ["DR", "SIRALA"] });

register("OOPS", () => {
  const l = runtime.lastErased;
  if (!l?.length) return log("Geri getirilecek silinmiş nesne yok", "warn");
  setEntities((x) => [...x, ...l]);
  runtime.lastErased = null;
  log(`${l.length} nesne geri getirildi`, "result");
}, {});

register("SELECTSIMILAR", function* () {
  const ids = yield* sel("Örnek nesneleri seçin");
  if (!ids) return;
  const keys = new Set(ids.map(byId).map((e) => `${e.type}|${e.layer}`));
  const out = selectable().filter((e) => keys.has(`${e.type}|${e.layer}`)).map((e) => e.id);
  setState({ selection: out });
  log(`${out.length} benzer nesne seçildi`, "result");
}, { alias: ["BENZERSEC"] });

register("MATCHPROP", function* () {
  const r = yield* ent("Kaynak nesneyi seçin");
  const src = r && byId(r.id);
  if (!src) return;
  const P = { layer: src.layer, color: src.color, ltype: src.ltype, lw: src.lw, lts: src.lts, tr: src.tr, ...(src.h ? { h: src.h } : {}), ...(src.th ? { th: src.th } : {}) };
  const same = { text: ["h", "st", "wrap"], dim: ["th", "ds", "prec", "arrow"], leader: ["th", "ds", "arrow"], hatch: ["pattern", "scale", "angle", "pat", "grad"], polyline: ["wd"], viewport: ["scale"] };
  for (;;) {
    const t = yield { kind: "entity", msg: "Hedef nesneyi seçin (Enter ile bitir)", options: opts("S:Topluca_seç") };
    let ids = t.type === "entity" ? [t.id] : null;
    if (t.type === "keyword") { ids = yield* sel(undefined, { fresh: true }); setState({ selection: [] }); }
    if (!ids) return;
    setEntities((l) => l.map((e) => (!idSet(ids).has(e.id) ? e : { ...e, layer: P.layer, color: P.color, ltype: P.ltype, lw: P.lw, lts: P.lts, tr: P.tr, ...(e.type === src.type ? Object.fromEntries((same[e.type] || []).map((k) => [k, src[k]])) : {}) })));
  }
}, { alias: ["MA", "PAINTER", "OZELLIKESLE"] });

// ---------- BLOCKS & GROUPS ----------
register("BLOCK", function* () {
  const name = (yield* txt("Blok adı"))?.trim();
  if (!name) return;
  if (doc().blocks?.[name]) {
    const o = yield { kind: "point", msg: `"${name}" mevcut. Yeniden tanımlansın mı? [Evet/Hayır] <H>`, options: opts("E:Evet H:Hayır") };
    if (!(o.type === "keyword" && o.key === "E")) return;
  }
  const base = yield* pt("Taban noktası");
  if (!base) return;
  const ids = yield* sel("Bloğa eklenecek nesneleri seçin", { fresh: true });
  if (!ids) return;
  const ents = ids.map(byId).filter(Boolean);
  const ins = { id: uid(), type: "insert", name, p: base, sx: 1, sy: 1, rot: 0, layer: doc().currentLayer, color: "BYLAYER" };
  setDoc((d) => ({ blocks: { ...(d.blocks || {}), [name]: { base, entities: ents } }, entities: [...d.entities.filter((e) => !idSet(ids).has(e.id)), ins] }));
  setState({ selection: [] });
  log(`"${name}" bloğu ${ents.length} nesneyle tanımlandı`, "result");
}, { alias: ["B", "BMAKE", "BLOK"] });

register("INSERT", function* () {
  const names = Object.keys(doc().blocks || {}).filter((n) => n[0] !== "*");
  if (!names.length) return log("Tanımlı blok yok. Önce BLOCK ile blok oluşturun.", "err");
  log(`Bloklar: ${names.join(", ")}`);
  const given = runtime.insertName; runtime.insertName = null;
  const name = given && names.includes(given) ? given : (yield* txt("Eklenecek blok adı", names[names.length - 1]))?.trim();
  if (!name || !doc().blocks[name]) return name && log(`"${name}" bulunamadı`, "err");
  const mkI = (p, s = 1, r = 0) => ({ type: "insert", name, p, sx: s, sy: s, rot: r });
  const p = yield* pt("Ekleme noktası", { preview: (c) => [mkI(c)] });
  if (!p) return;
  const q = yield { kind: "number", msg: "Ölçek <1>", options: opts("XY:Ayrı_X_ve_Y") };
  let sx = q.type === "number" ? q.v || 1 : 1, sy = sx;
  if (q.type === "keyword") { sx = (yield* num("X ölçeği (eksi: ayna)", 1)) || 1; sy = (yield* num("Y ölçeği", sx)) || 1; }
  const a = yield { kind: "point", msg: "Döndürme açısı <0>", base: p, acceptNumber: true, preview: (c) => [{ ...mkI(p, sx, ang(p, c)), sy }] };
  const attrs = yield* askAttrs(name);
  addEnts({ ...mkI(p, sx, a.type === "number" ? rad(a.v) : a.type === "point" ? ang(p, a.p) : 0), sy, ...(Object.keys(attrs).length ? { attrs } : {}) });
}, { alias: ["I", "DDINSERT", "EKLE"] });

register("BURST", function* () {
  const ids = yield* sel("Patlatılacak blokları seçin");
  if (!ids) return;
  setEntities((l) => l.flatMap((e) => (idSet(ids).has(e.id) && e.type === "insert" ? explodeEnt(e, true) : [e])));
  setState({ selection: [] });
}, {});

register("PURGE", () => {
  const d = doc(), all = pack(d), lists = [all.entities, ...(all.layouts || []).map((l) => l.entities || [])], usedB = new Set(), seen = [];
  const walk = (l) => l.forEach((e) => { seen.push(e); if (e.type === "insert" && !usedB.has(e.name) && all.blocks[e.name]) { usedB.add(e.name); walk(all.blocks[e.name].entities); } });
  lists.forEach(walk);
  const has = (k) => new Set(seen.map((e) => e[k]).filter(Boolean)), L = has("layer"), T = new Set([...has("ltype"), ...d.layers.map((l) => l.ltype)]), St = has("st"), Ds = has("ds");
  if (d.space?.kind === "block") usedB.add(d.space.name);
  const keep = (o, f) => Object.fromEntries(Object.entries(o || {}).filter(([n]) => f(n))), n = (o) => Object.keys(o || {}).length;
  const layers = d.layers.filter((l) => l.name === "0" || l.name === d.currentLayer || L.has(l.name));
  const blocks = keep(d.blocks, (k) => usedB.has(k)), ltypes = keep(d.ltypes, (k) => T.has(k)), styles = keep(d.styles, (k) => St.has(k) || k === d.curStyle), dimstyles = keep(d.dimstyles, (k) => Ds.has(k) || k === d.curDim);
  setDoc({ layers, blocks, ltypes, styles, dimstyles });
  log(`Temizlendi: ${d.layers.length - layers.length} katman, ${n(d.blocks) - n(blocks)} blok, ${n(d.ltypes) - n(ltypes)} çizgi tipi, ${n(d.styles) + n(d.dimstyles) - n(styles) - n(dimstyles)} stil`, "result");
}, { alias: ["PU", "TEMIZLE"] });

register("GROUP", function* () {
  const ids = yield* sel("Gruplanacak nesneleri seçin");
  if (!ids || ids.length < 2) return log("En az iki nesne seçin", "err");
  const g = uid("g");
  setEntities((l) => l.map((e) => (idSet(ids).has(e.id) ? { ...e, group: g } : e)));
  setState({ selection: [] });
  log(`${ids.length} nesne gruplandı`, "result");
}, { alias: ["G", "GRUP"] });
register("UNGROUP", function* () {
  const ids = yield* sel("Grubu seçin");
  if (!ids) return;
  setEntities((l) => l.map((e) => (idSet(ids).has(e.id) ? { ...e, group: undefined } : e)));
  setState({ selection: [] });
  log("Grup çözüldü", "result");
}, { alias: ["UG", "GRUPCOZ"] });

// ---------- CLIPBOARD ----------
function copyToClip(ids, base) {
  const ents = ids.map(byId).filter(Boolean);
  const b = bbox(ents.flatMap((e) => { const q = entBox(e); return [[q[0], q[1]], [q[2], q[3]]]; }));
  const d = doc();
  runtime.clip = { ents, base: base || [b[0], b[1]], blocks: d.blocks, layers: d.layers, styles: d.styles, dimstyles: d.dimstyles, ltypes: d.ltypes };
  log(`${ents.length} nesne panoya kopyalandı`);
}
register("COPYCLIP", function* () { const ids = yield* sel(); if (ids) { copyToClip(ids); setState({ selection: [] }); } }, { alias: ["KOPYALA2"] });
register("COPYBASE", function* () { const b = yield* pt("Taban noktası"); if (!b) return; const ids = yield* sel(undefined, { fresh: true }); if (ids) copyToClip(ids, b); }, {});
register("CUTCLIP", function* () {
  const ids = yield* sel();
  if (!ids) return;
  copyToClip(ids);
  setEntities((l) => l.filter((e) => !idSet(ids).has(e.id)));
  setState({ selection: [] });
}, { alias: ["KES"] });
register("PASTEBLOCK", function* () {
  const c = runtime.clip;
  if (!c) return log("Pano boş", "warn");
  const p = yield* pt("Ekleme noktası", { preview: (q) => c.ents.map((e) => transform(e, mTranslate(q[0] - c.base[0], q[1] - c.base[1]))) });
  if (!p) return;
  let i = 1; while (doc().blocks[`Blok${i}`]) i++;
  setDoc((d) => ({ blocks: { ...d.blocks, [`Blok${i}`]: { base: c.base, entities: c.ents } } }));
  addEnts({ type: "insert", name: `Blok${i}`, p, sx: 1, sy: 1, rot: 0 });
}, { alias: ["BLOKYAPISTIR"] });
register("PASTECLIP", function* () {
  const c = runtime.clip;
  if (!c) return log("Pano boş", "warn");
  const at = (p) => c.ents.map((e) => ({ ...transform(e, mTranslate(p[0] - c.base[0], p[1] - c.base[1])), id: uid() }));
  const p = yield* pt("Ekleme noktası", { preview: at });
  if (p) paste(c, at(p));
}, { alias: ["YAPISTIR"] });
register("PASTEORIG", () => {
  const c = runtime.clip;
  if (!c) return log("Pano boş", "warn");
  paste(c, c.ents.map((e) => ({ ...e, id: uid() })));
}, {});
// Block definitions, layers and styles come along when the copy was made in another drawing.
function paste(c, ents) {
  const used = new Set(), walk = (l) => l.forEach((e) => { if (e.type === "insert" && !used.has(e.name) && c.blocks[e.name]) { used.add(e.name); walk(c.blocks[e.name].entities); } });
  walk(ents);
  const parts = [...ents, ...[...used].flatMap((n) => c.blocks[n].entities)], names = new Set(parts.map((e) => e.layer));
  commit((d) => { const m = mergeDefs(d, { ...c, blocks: Object.fromEntries([...used].map((n) => [n, c.blocks[n]])), layers: c.layers.filter((l) => names.has(l.name)) }, "kopya"); return { ...m.doc, entities: [...d.entities, ...m.fix(ents)] }; });
}

// ---------- LAYER TOOLS ----------
const setLayers = (fn) => setDoc((d) => ({ layers: d.layers.map(fn) }));
function* layerOfPick(msg, o) { const r = yield* ent(msg, o); return r ? byId(r.id).layer : null; }
register("LAYMCH", function* () {
  const ids = yield* sel("Katmanı değiştirilecek nesneleri seçin");
  if (!ids) return;
  const L = yield* layerOfPick("Hedef katmandaki bir nesneyi seçin");
  if (!L) return;
  setEntities((l) => l.map((e) => (idSet(ids).has(e.id) ? { ...e, layer: L } : e)));
  setState({ selection: [] });
  log(`${ids.length} nesne "${L}" katmanına taşındı`, "result");
}, { alias: ["KATMANESLE"] });
register("LAYMCUR", function* () { const L = yield* layerOfPick("Katmanı geçerli yapılacak nesneyi seçin"); if (L) { setDoc({ currentLayer: L }); log(`Geçerli katman: ${L}`, "result"); } }, { alias: ["LAYCUR"] });
register("LAYOFF", function* () {
  for (;;) {
    const L = yield* layerOfPick("Kapatılacak katmandaki nesneyi seçin (Enter ile bitir)");
    if (!L) return;
    setLayers((l) => (l.name === L ? { ...l, on: false } : l));
    log(`"${L}" katmanı kapatıldı`);
  }
}, {});
register("LAYON", () => { setLayers((l) => ({ ...l, on: true })); log("Tüm katmanlar açıldı", "result"); }, {});
register("LAYLCK", function* () { const L = yield* layerOfPick("Kilitlenecek katmandaki nesneyi seçin"); if (L) { setLayers((l) => (l.name === L ? { ...l, locked: true } : l)); log(`"${L}" kilitlendi`); } }, {});
register("LAYULK", function* () { const L = yield* layerOfPick("Kilidi açılacak katmandaki nesneyi seçin", { locked: true }); if (L) { setLayers((l) => (l.name === L ? { ...l, locked: false } : l)); log(`"${L}" kilidi açıldı`); } }, {});
register("LAYISO", function* () {
  const ids = yield* sel("Yalıtılacak katmanlardaki nesneleri seçin");
  if (!ids) return;
  const keep = new Set(ids.map(byId).map((e) => e.layer));
  runtime.layIsoPrev = doc().layers;
  setDoc((d) => ({ layers: d.layers.map((l) => ({ ...l, on: keep.has(l.name) })), currentLayer: [...keep][0] }));
  setState({ selection: [] });
  log(`${keep.size} katman yalıtıldı (LAYUNISO ile geri al)`, "result");
}, {});
register("LAYUNISO", () => { if (!runtime.layIsoPrev) return log("Yalıtılmış katman yok", "warn"); setDoc({ layers: runtime.layIsoPrev }); runtime.layIsoPrev = null; log("Katman yalıtımı kaldırıldı", "result"); }, {});
register("LAYDEL", function* () {
  const L = yield* layerOfPick("Silinecek katmandaki bir nesneyi seçin");
  if (!L) return;
  if (L === "0") return log("0 katmanı silinemez", "err");
  const n = doc().entities.filter((e) => e.layer === L).length;
  const o = yield { kind: "point", msg: `"${L}" katmanı ve ${n} nesnesi silinsin mi? [Evet/Hayır] <H>`, options: opts("E:Evet H:Hayır") };
  if (!(o.type === "keyword" && o.key === "E")) return;
  setDoc((d) => ({ entities: d.entities.filter((e) => e.layer !== L), layers: d.layers.filter((l) => l.name !== L), currentLayer: d.currentLayer === L ? "0" : d.currentLayer }));
  log(`"${L}" katmanı silindi`, "result");
}, {});
register("LAYMRG", function* () {
  const A = yield* layerOfPick("Birleştirilecek katmandaki nesneyi seçin");
  const B = A && (yield* layerOfPick("Hedef katmandaki nesneyi seçin"));
  if (!B || A === B || A === "0") return;
  setDoc((d) => ({ entities: d.entities.map((e) => (e.layer === A ? { ...e, layer: B } : e)), layers: d.layers.filter((l) => l.name !== A), currentLayer: d.currentLayer === A ? B : d.currentLayer }));
  log(`"${A}" → "${B}" birleştirildi`, "result");
}, {});

// ---------- VIEW & OUTPUT ----------
register("VPORTS", function* () {
  const o = yield { kind: "point", msg: "Görünüm alanı sayısı [1 / 2 dikey] <2>", options: opts("1:Tek 2:İki") };
  if (getState().space === "layout") goSpace(null);
  setState({ vports: o.type === "keyword" && o.key === "1" ? 1 : 2, mode: "2d" });
}, { alias: ["VIEWPORTS", "GORUNUMALANI"] });
register("ZOOMIN", () => runtime.view2d?.zoom(1.5), { alias: ["ZI"] });
register("ZOOMOUT", () => runtime.view2d?.zoom(1 / 1.5), { alias: ["ZO"] });
register("PAN", function* () {
  const a = yield* pt("Taban noktası (orta fare tuşunu basılı tutarak da kaydırabilirsiniz)");
  const b = a && (yield* pt("İkinci nokta", { base: a }));
  if (b) runtime.view2d?.pan(sub(b, a));
}, { alias: ["P"] });
register("MODELSPACE", () => goSpace(null), { alias: ["MODEL2B"] });
register("LAYOUT", () => goSpace({ kind: "layout", id: layoutsOf(doc())[0].id }), { alias: ["LAYOUT1", "PAFTA"] });
register("LWDISPLAY", () => { setState({ lwDisplay: !getState().lwDisplay }); log(`<Çizgi kalınlığı gösterimi ${getState().lwDisplay ? "açık" : "kapalı"}>`); }, { alias: ["LWT", "LINEWEIGHT"] });
register("PLOT", () => setState({ dialog: "plot", mode: "2d" }), { alias: ["PRINT", "CIKTI", "PAGESETUP", "SAYFA"] });
register("TITLEBLOCK", () => setState({ dialog: "plot", titleEdit: true, mode: "2d" }), { alias: ["ANTET", "ANTETDUZENLE"] });
register("EXPORTPDF", () => plot("PDF"), {});
register("EXPORTPNG", () => plot("PNG"), { alias: ["PNGOUT", "PNG"] });
register("EXPORTSVG", () => exportSVG(), { alias: ["SVGOUT", "SVG"] });

// grip editing (started from the canvas when a grip of a selected object is clicked)
// What the constraints of the drawing move along while the point is still being dragged
function following(n) {
  const d = doc();
  if (!(d.cons || []).some((o) => o.a.some((r) => r[0] === n.id))) return [];
  const r = settle([n.id], d.entities.map((e) => (e.id === n.id ? n : e)), d.entities, d, { locked: (e) => layerOf(d, e.layer).locked });
  return r.map ? [...r.map.values()] : [];
}
export function startGrip(id, grip) {
  register("GRIPEDIT", function* () {
    const e = byId(id);
    if (!e) return;
    const r = yield { kind: "point", msg: "** UZAT ** Uzatma noktası", base: grip.p, preview: (c) => { const n = grip.to(c), l = following(n); return l.some((x) => x.id === id) ? l : [n, ...l]; } };
    if (r.type === "point") replace({ [id]: grip.to(r.p) });
  }, {});
  run("GRIPEDIT");
}

export { layerOf, catmull, deg, span, normA, isClosed, expandGroups };
