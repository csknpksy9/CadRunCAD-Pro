// AutoCAD-style 2D drawing, modify, dimension and inquiry commands.
import { register } from "./engine";
import { getState, setState, setEntities, log, runtime, layerOf, layerShown } from "./store";
import {
  uid, add, sub, mul, dist, mid, ang, polar, rad, deg, norm, perp, dot, fmt, TAU,
  arcFrom3, circleFrom3, transform, mTranslate, mRotate, mScale, mMirror, entArea, entLength,
  isClosed, samplePts, pointInPoly, entBox, segs, segInter,
} from "./geom";
import { trimEnt, extendEnt, offsetEnt, filletLines, filletAny, filletPoly, sharedCorner, boundaryAt, breakEnt, explodeEnt, joinEnts, ttrCircle } from "./modify";
import { pieceAt } from "./paths";
import { gctx, polySegs, bulgeOf, hitDist, HATCH_NAMES } from "./geom";

const doc = () => getState().doc;
const mk = (e) => {
  const d = doc(), o = { id: uid(), layer: d.currentLayer, color: d.curColor || "BYLAYER", ...e };
  if (d.curLtype && d.curLtype !== "BYLAYER" && !o.ltype) o.ltype = d.curLtype;
  if (d.curLw && o.lw == null) o.lw = d.curLw;
  return o;
};
const addEnts = (...es) => setEntities((list) => [...list, ...es.map(mk)]);
// what a trim or extend may stop at: visible geometry, not dimensions, symbols or text
const cutters = () => doc().entities.filter((e) => !["dim", "sym", "leader", "text", "hatch", "table", "viewport", "image"].includes(e.type) && layerShown(layerOf(doc(), e.layer)));
const byId = (id) => doc().entities.find((e) => e.id === id);
const P = (msg, o = {}) => ({ kind: "point", msg, ...o });
const opts = (s) => s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label }; });

function* pickPoint(msg, o) {
  const r = yield P(msg, o);
  return r.type === "point" ? r.p : r;
}
function* selectIds(msg = "Nesneleri seçin", o = {}) {
  const r = yield { kind: "select", msg, ...o };
  if (r.type !== "select" || !r.ids.length) return null;
  return r;
}
function* pickEnt(msg, o = {}) {
  const r = yield { kind: "entity", msg, ...o };
  return r.type === "entity" ? r : r;
}
function* getDist(msg, base, def) {
  const r = yield { kind: "dist", msg: def != null ? `${msg} <${fmt(def)}>` : msg, base, def };
  if (r.type === "number") return r.v;
  if (r.type === "point" && base) return dist(base, r.p);
  if (r.type === "enter" && def != null) return def;
  return null;
}

// ---------- DRAW ----------
register("LINE", function* () {
  let first = yield* pickPoint("İlk noktayı belirtin");
  if (!Array.isArray(first)) return;
  const start = first, made = [];
  for (;;) {
    const r = yield P("Sonraki noktayı belirtin", { base: first, options: opts(made.length >= 2 ? "C:Kapat U:Geri" : "U:Geri"), preview: (c) => [{ type: "line", p1: first, p2: c }] });
    if (r.type === "point") { const e = mk({ type: "line", p1: first, p2: r.p }); made.push(e); setEntities((l) => [...l, e]); first = r.p; }
    else if (r.type === "keyword" && r.key === "C") { setEntities((l) => [...l, mk({ type: "line", p1: first, p2: start })]); return; }
    else if (r.type === "keyword" && r.key === "U" && made.length) { const e = made.pop(); setEntities((l) => l.filter((x) => x.id !== e.id)); first = e.p1; }
    else return;
  }
}, { alias: ["L", "CIZGI"] });

register("PLINE", function* () {
  const p0 = yield* pickPoint("Başlangıç noktası");
  if (!Array.isArray(p0)) return;
  const pts = [p0], bulges = [];
  let arc = false;
  // a new arc leaves tangent to the previous piece; the first one starts along +X
  const bulgeTo = (c) => {
    if (!arc) return 0;
    let t = 0;
    if (bulges.length) { const s = polySegs({ pts, bulges }).pop(); t = s.t === "line" ? ang(s.p1, s.p2) : ang(s.c, s.p2) + (s.cw ? -Math.PI / 2 : Math.PI / 2); }
    const d = ang(pts[pts.length - 1], c) - t, half = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(half) > Math.PI - 1e-3 ? 0 : Math.tan(half / 2);
  };
  const ent = (closed) => ({ type: "polyline", pts: [...pts], closed, ...(bulges.some((b) => b) ? { bulges: [...bulges] } : {}) });
  for (;;) {
    const r = yield P(arc ? "Yayın bitiş noktası" : "Sonraki nokta", { base: pts[pts.length - 1], options: opts(`${arc ? "L:Çizgi" : "A:Yay"} ${pts.length > 1 ? "C:Kapat " : ""}U:Geri`), preview: (c) => [{ type: "polyline", pts: [...pts, c], bulges: [...bulges, bulgeTo(c)] }] });
    if (r.type === "point") { if (dist(r.p, pts[pts.length - 1]) > 1e-9) { bulges.push(bulgeTo(r.p)); pts.push(r.p); } }
    else if (r.type !== "keyword") break;
    else if (r.key === "A" || r.key === "L") arc = r.key === "A";
    else if (r.key === "U" && pts.length > 1) { pts.pop(); bulges.pop(); }
    else if (r.key === "C") { bulges.push(bulgeTo(p0)); addEnts(ent(true)); return; }
  }
  if (pts.length > 1) addEnts(ent(false));
}, { alias: ["PL", "POLYLINE"] });

register("CIRCLE", function* () {
  const r = yield P("Merkez noktası", { options: opts("3P:3Nokta 2P:2Nokta T:TTR") });
  if (r.type === "point") {
    const c = r.p;
    const q = yield { kind: "dist", msg: "Yarıçap", base: c, options: opts("D:Çap"), preview: (p) => [{ type: "circle", c, r: dist(c, p) }] };
    if (q.type === "keyword") {
      const d = yield { kind: "dist", msg: "Çap", base: c, preview: (p) => [{ type: "circle", c, r: dist(c, p) / 2 }] };
      const v = d.type === "number" ? d.v : d.type === "point" ? dist(c, d.p) * 2 : null;
      if (v) addEnts({ type: "circle", c, r: v / 2 });
      return;
    }
    const rad_ = q.type === "number" ? q.v : q.type === "point" ? dist(c, q.p) : null;
    if (rad_ > 0) addEnts({ type: "circle", c, r: rad_ });
  } else if (r.type === "keyword" && r.key === "2P") {
    const a = yield* pickPoint("Çapın ilk ucu");
    const b = yield* pickPoint("Çapın ikinci ucu", { base: a, preview: (p) => [{ type: "circle", c: mid(a, p), r: dist(a, p) / 2 }] });
    if (Array.isArray(b)) addEnts({ type: "circle", c: mid(a, b), r: dist(a, b) / 2 });
  } else if (r.type === "keyword" && r.key === "3P") {
    const a = yield* pickPoint("İlk nokta");
    const b = yield* pickPoint("İkinci nokta", { base: a });
    const c = yield* pickPoint("Üçüncü nokta", { base: b, preview: (p) => { const k = circleFrom3(a, b, p); return k ? [{ type: "circle", ...k }] : []; } });
    const k = Array.isArray(c) && circleFrom3(a, b, c);
    if (k) addEnts({ type: "circle", ...k });
  } else if (r.type === "keyword" && r.key === "T") {
    const e1 = yield* pickEnt("Teğet olacak ilk nesne");
    const e2 = yield* pickEnt("Teğet olacak ikinci nesne");
    const R = yield* getDist("Yarıçap", null, 10);
    if (e1.id && e2.id && R) {
      const k = ttrCircle(byId(e1.id), e1.p, byId(e2.id), e2.p, R);
      k ? addEnts({ type: "circle", ...k }) : log("Teğet daire bulunamadı", "err");
    }
  }
}, { alias: ["C", "DAIRE"] });

register("ARC", function* () {
  const r = yield P("Yay başlangıç noktası", { options: opts("M:Merkez") });
  if (r.type === "point") {
    const a = r.p;
    const b = yield* pickPoint("İkinci nokta", { base: a });
    if (!Array.isArray(b)) return;
    const c = yield* pickPoint("Bitiş noktası", { base: b, preview: (p) => { const k = arcFrom3(a, b, p); return k ? [k] : []; } });
    const k = Array.isArray(c) && arcFrom3(a, b, c);
    if (k) addEnts(k);
  } else if (r.type === "keyword") {
    const c = yield* pickPoint("Yay merkezi");
    const s = yield* pickPoint("Başlangıç noktası", { base: c });
    if (!Array.isArray(s)) return;
    const R = dist(c, s), a0 = ang(c, s);
    const e = yield P("Bitiş noktası (veya açı)", { base: c, acceptNumber: true, preview: (p) => [{ type: "arc", c, r: R, a0, a1: ang(c, p) }] });
    if (e.type === "point") addEnts({ type: "arc", c, r: R, a0, a1: ang(c, e.p) });
    if (e.type === "number") addEnts({ type: "arc", c, r: R, a0, a1: a0 + rad(e.v) });
  }
}, { alias: ["A", "YAY"] });

const rectPts = (a, b) => [a, [b[0], a[1]], b, [a[0], b[1]]];
register("RECTANG", function* () {
  const a = yield* pickPoint("İlk köşe noktası");
  if (!Array.isArray(a)) return;
  const r = yield P("Diğer köşe noktası", { base: a, options: opts("D:Boyutlar"), preview: (c) => [{ type: "polyline", pts: rectPts(a, c), closed: true }] });
  if (r.type === "point") addEnts({ type: "polyline", pts: rectPts(a, r.p), closed: true });
  if (r.type === "keyword") {
    const w = yield* getDist("Dikdörtgen uzunluğu", null, 100);
    const h = yield* getDist("Dikdörtgen genişliği", null, 50);
    if (w && h) addEnts({ type: "polyline", pts: rectPts(a, [a[0] + w, a[1] + h]), closed: true });
  }
}, { alias: ["REC", "RECTANGLE", "DIKDORTGEN"] });

register("POLYGON", function* () {
  const n = Math.round((yield* getDist("Kenar sayısı", null, 6)) || 0);
  if (n < 3) return;
  const c = yield* pickPoint("Çokgen merkezi");
  if (!Array.isArray(c)) return;
  const o = yield P("Seçenek", { options: opts("I:İçine C:Dışına"), msg: "[Çember içine (I) / dışına (C)] <I>" });
  const circ = o.type === "keyword" && o.key === "C";
  const build = (p) => {
    const R = dist(c, p), a0 = ang(c, p), k = circ ? R / Math.cos(Math.PI / n) : R, off = circ ? Math.PI / n : 0;
    return { type: "polyline", closed: true, pts: Array.from({ length: n }, (_, i) => polar(c, k, a0 + off + (i * TAU) / n)) };
  };
  const r = yield { kind: "point", msg: "Çember yarıçapı", base: c, acceptNumber: true, preview: (p) => [build(p)] };
  if (r.type === "point") addEnts(build(r.p));
  if (r.type === "number") addEnts(build([c[0], c[1] + r.v]));
}, { alias: ["POL", "COKGEN"] });

register("ELLIPSE", function* () {
  const c = yield* pickPoint("Elips merkezi");
  if (!Array.isArray(c)) return;
  const a = yield* pickPoint("Eksen bitiş noktası", { base: c });
  if (!Array.isArray(a)) return;
  const rx = dist(c, a), rot = ang(c, a);
  const ryOf = (p) => Math.abs(dot(sub(p, c), perp([Math.cos(rot), Math.sin(rot)]))) || 1e-3;
  const r = yield { kind: "dist", msg: "Diğer eksen uzaklığı", base: c, preview: (p) => [{ type: "ellipse", c, rx, ry: ryOf(p), rot }] };
  const ry = r.type === "number" ? r.v : r.type === "point" ? ryOf(r.p) : null;
  if (ry) addEnts({ type: "ellipse", c, rx, ry, rot });
}, { alias: ["EL", "ELIPS"] });

register("SPLINE", function* () {
  const pts = [];
  for (;;) {
    const r = yield P(pts.length ? "Sonraki uydurma noktası" : "İlk uydurma noktası", { base: pts[pts.length - 1], options: pts.length > 2 ? opts("C:Kapat") : [], preview: (c) => (pts.length ? [{ type: "spline", pts: [...pts, c] }] : []) });
    if (r.type === "point") pts.push(r.p);
    else { if (pts.length > 1) addEnts({ type: "spline", pts, closed: r.type === "keyword" }); return; }
  }
}, { alias: ["SPL"] });

register("POINT", function* () {
  for (;;) { const p = yield* pickPoint("Nokta belirtin"); if (!Array.isArray(p)) return; addEnts({ type: "point", p }); }
}, { alias: ["PO", "NOKTA"] });

register("XLINE", function* () {
  const p = yield* pickPoint("Bir nokta belirtin");
  if (!Array.isArray(p)) return;
  for (;;) {
    const q = yield* pickPoint("Geçiş noktası", { base: p, preview: (c) => [{ type: "xline", p, dir: norm(sub(c, p)) }] });
    if (!Array.isArray(q)) return;
    addEnts({ type: "xline", p, dir: norm(sub(q, p)) });
  }
}, { alias: ["XL"] });

register("TEXT", function* () {
  const p = yield* pickPoint("Metin başlangıç noktası");
  if (!Array.isArray(p)) return;
  const h = yield* getDist("Yükseklik", p, doc().settings.textH);
  if (!h) return;
  const rr = yield { kind: "number", msg: "Döndürme açısı <0>" };
  const rot = rr.type === "number" ? rad(rr.v) : 0;
  const t = yield { kind: "text", msg: "Metni girin" };
  if (t.s?.trim()) addEnts({ type: "text", anno: true, p, h, rot, text: t.s });
}, { alias: ["DT", "DTEXT", "METIN"] });

register("MTEXT", function* () {
  const p = yield* pickPoint("Metin kutusunun ilk köşesi");
  if (!Array.isArray(p)) return;
  const q = yield* pickPoint("Karşı köşe", { base: p, preview: (c) => [{ type: "polyline", pts: rectPts(p, c), closed: true, ltype: "Dashed" }] });
  if (!Array.isArray(q)) return;
  const t = yield { kind: "text", msg: "Metni girin (satır sonu için | kullanın)" };
  const h = doc().settings.textH;
  if (t.s?.trim()) addEnts({ type: "text", anno: true, p: [Math.min(p[0], q[0]), Math.max(p[1], q[1]) - h * gctx.anno], h, rot: 0, text: t.s.split("|").join("\n") });
}, { alias: ["MT", "T"] });

register("HATCH", function* () {
  const S = doc().settings;
  let pattern = S.hatchPat || "ANSI31", scale = S.hatchScale, angle = 0, r;
  for (;;) {
    r = yield { kind: "point", msg: `İç noktayı seçin (Desen=${pattern}, Aralık=${fmt(scale)} mm, Açı=${fmt(deg(angle))}°)`, options: opts("P:Desen S:Aralık A:Açı") };
    if (r.type === "point") break;
    if (r.type !== "keyword") return;
    if (r.key === "P") { const k = yield { kind: "point", msg: "Desen", options: HATCH_NAMES.map((n) => ({ key: n, label: n })) }; if (k.type === "keyword") pattern = k.key; }
    if (r.key === "S") scale = (yield* getDist("Kâğıt üzerindeki çizgi aralığı (mm)", null, scale)) || scale;
    if (r.key === "A") angle = rad((yield* getDist("Ek açı (bitişik parçalar için örn. 90)", null, 90)) ?? 0);
  }
  const res = findBoundary(r.p, true);
  if (!res) return log("Kapalı sınır bulunamadı", "err");
  setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, hatchPat: pattern, hatchScale: scale } } }));
  addEnts({ type: "hatch", anno: true, pattern, scale, angle, loops: res.loops, bnd: res.ids, seed: r.p });
}, { alias: ["H", "BH", "TARAMA"] });

export function findBoundary(pt, withIds) {
  const res = boundaryAt(pt, doc().entities.filter((e) => layerShown(layerOf(doc(), e.layer))));
  return res && (withIds ? res : res.loops);
}

// ---------- MODIFY ----------
function* transformCmd(kind, copy) {
  const sel = yield* selectIds();
  if (!sel) return;
  const ents = sel.ids.map(byId).filter(Boolean);
  const b = yield* pickPoint("Taban noktası");
  if (!Array.isArray(b)) return;
  const apply = (m) => ents.map((e) => transform(e, m));
  const commitM = (m, keep) => {
    const moved = apply(m).map((e) => (keep ? { ...e, id: uid() } : e));
    setEntities((l) => (keep ? [...l, ...moved] : l.map((e) => moved.find((x) => x.id === e.id) || e)));
  };
  if (kind === "move") {
    for (;;) {
      const r = yield P("İkinci nokta", { base: b, preview: (c) => apply(mTranslate(c[0] - b[0], c[1] - b[1])) });
      if (r.type !== "point") return;
      commitM(mTranslate(r.p[0] - b[0], r.p[1] - b[1]), copy);
      if (!copy) return setState({ selection: [] });
    }
  }
  if (kind === "rotate") {
    const r = yield { kind: "point", msg: "Döndürme açısı", base: b, acceptNumber: true, preview: (c) => apply(mRotate(b, ang(b, c))) };
    const a = r.type === "number" ? rad(r.v) : r.type === "point" ? ang(b, r.p) : null;
    if (a != null) commitM(mRotate(b, a), copy);
  }
  if (kind === "scale") {
    const r = yield { kind: "dist", msg: "Ölçek faktörü", base: b, preview: (c) => apply(mScale(b, Math.max(1e-3, dist(b, c) / 10))) };
    const s = r.type === "number" ? r.v : r.type === "point" ? dist(b, r.p) / 10 : null;
    if (s > 0) commitM(mScale(b, s), copy);
  }
  if (kind === "mirror") {
    const r = yield P("Ayna çizgisinin ikinci noktası", { base: b, preview: (c) => (dist(b, c) > 1e-9 ? apply(mMirror(b, c)) : []) });
    if (r.type !== "point") return;
    const k = yield { kind: "point", msg: "Kaynak nesneler silinsin mi? [Evet/Hayır] <H>", options: opts("E:Evet H:Hayır") };
    commitM(mMirror(b, r.p), !(k.type === "keyword" && k.key === "E"));
  }
  setState({ selection: [] });
}
register("MOVE", () => transformCmd("move", false), { alias: ["M", "TASI"] });
register("COPY", () => transformCmd("move", true), { alias: ["CO", "CP", "KOPYALA"] });
register("ROTATE", () => transformCmd("rotate", false), { alias: ["RO", "DONDUR"] });
register("SCALE", () => transformCmd("scale", false), { alias: ["SC", "OLCEK"] });
register("MIRROR", () => transformCmd("mirror", false), { alias: ["MI", "AYNA"] });

register("ERASE", function* () {
  const sel = yield* selectIds();
  if (!sel) return;
  runtime.lastErased = sel.ids.map(byId).filter(Boolean);
  setEntities((l) => l.filter((e) => !sel.ids.includes(e.id)));
  setState({ selection: [] });
  log(`${sel.ids.length} nesne silindi (OOPS ile geri getirilebilir)`);
}, { alias: ["E", "DEL", "SIL"] });

register("OFFSET", function* () {
  const d = yield* getDist("Ötele mesafesi", null, getState().lastOffset || 10);
  if (!d) return;
  setState({ lastOffset: d });
  for (;;) {
    const r = yield* pickEnt("Ötelenecek nesneyi seçin (çıkmak için Enter)");
    if (!r.id) return;
    const e = byId(r.id);
    const s = yield P("Ötelenecek tarafı belirtin", { preview: (c) => { const o = offsetEnt(e, d, c); return o ? [o] : []; } });
    if (s.type !== "point") return;
    const o = offsetEnt(e, d, s.p);
    o ? setEntities((l) => [...l, o]) : log("Bu nesne ötelenemez", "err");
  }
}, { alias: ["O", "OTELE"] });

function* trimExtend(isTrim) {
  log(`Hızlı mod: tüm nesneler ${isTrim ? "kesme" : "sınır"} kenarı olarak kullanılır.`);
  for (;;) {
    const r = yield* pickEnt(`${isTrim ? "Budanacak" : "Uzatılacak"} nesneyi seçin (Enter ile bitir)`);
    if (!r.id) return;
    const e = byId(r.id);
    const all = cutters();
    if (isTrim) {
      const res = trimEnt(e, r.p, all);
      if (!res) { log("Bu nesne budanamaz", "err"); continue; }
      setEntities((l) => [...l.filter((x) => x.id !== e.id), ...res]);
    } else {
      const res = extendEnt(e, r.p, all);
      if (!res) { log("Uzatılacak sınır bulunamadı", "err"); continue; }
      setEntities((l) => l.map((x) => (x.id === e.id ? res : x)));
    }
  }
}
register("TRIM", () => trimExtend(true), { alias: ["TR", "BUDA"] });
register("EXTEND", () => trimExtend(false), { alias: ["EX", "UZAT"] });

function* filletCmd(isChamfer) {
  for (;;) {
    const s = doc().settings, ch = isChamfer ? s.chamferD : 0;
    const r = yield { kind: "entity", msg: `İlk nesneyi seçin (${isChamfer ? `Mesafe=${fmt(s.chamferD)}` : `Yarıçap=${fmt(s.filletR)}`})`, options: opts(`${isChamfer ? "D:Mesafe" : "R:Yarıçap"} P:ÇokluÇizgi`) };
    if (r.type === "keyword" && r.key !== "P") {
      const v = yield* getDist(isChamfer ? "Pah mesafesi" : "Kavis yarıçapı", null, isChamfer ? s.chamferD : s.filletR);
      if (v != null) setState((st) => ({ doc: { ...st.doc, settings: { ...st.doc.settings, [isChamfer ? "chamferD" : "filletR"]: v } } }));
      continue;
    }
    if (r.type === "keyword") {
      const q = yield* pickEnt("Tüm köşeleri işlenecek çoklu çizgiyi seçin"), e = q.id && byId(q.id);
      if (!e) return;
      if (e.type !== "polyline") { log("Çoklu çizgi seçin", "err"); continue; }
      const { ent, done } = filletPoly(e, new Set(e.pts.keys()), s.filletR, ch);
      if (done) setEntities((l) => l.map((x) => (x.id === e.id ? ent : x)));
      return log(`${done} köşe işlendi${done < e.pts.length ? `, ${e.pts.length - done} köşe olduğu gibi kaldı` : ""}`, done ? "result" : "warn");
    }
    if (!r.id) return;
    const r2 = yield* pickEnt("İkinci nesneyi seçin");
    if (!r2.id) return;
    let e1 = byId(r.id), e2 = byId(r2.id), k1 = r.p, k2 = r2.p;
    if (e1.id === e2.id && e1.type === "polyline") {
      const i = sharedCorner(e1, k1, k2);
      if (i != null) {
        const { ent, done } = filletPoly(e1, new Set([i]), s.filletR, ch);
        if (!done) { log("Bu köşeye sığmıyor veya köşe bir yaya komşu", "err"); continue; }
        return setEntities((l) => l.map((x) => (x.id === e1.id ? ent : x)));
      }
    }
    // polylines are split so that the picked piece can be trimmed on its own
    const parts = new Map([e1, e2].filter((e) => e.type === "polyline").map((e) => [e.id, explodeEnt(e)]));
    const piece = (e, k) => (parts.has(e.id) ? parts.get(e.id).reduce((a, b) => (hitDist(b, k) < hitDist(a, k) ? b : a)) : e);
    const old = [e1.id, e2.id], rest = (used) => [...parts.values()].flat().filter((p) => !used.includes(p.id));
    e1 = piece(e1, k1); e2 = piece(e2, k2);
    if (e1.id === e2.id) { log("İki ayrı nesne veya kenar seçin", "err"); continue; }
    if (![e1, e2].every((e) => ["line", "arc", "circle"].includes(e.type)) || (isChamfer && (e1.type !== "line" || e2.type !== "line"))) { log(isChamfer ? "Pah yalnızca düz kenarlar arasında verilir" : "Çizgi, yay, daire veya çoklu çizgi seçin", "err"); continue; }
    const res = isChamfer ? filletLines(e1, k1, e2, k2, 0, [ch, ch]) : filletAny(e1, k1, e2, k2, s.filletR);
    if (!res) { log("Bu yarıçapla teğet bir kavis bulunamadı", "err"); continue; }
    return setEntities((l) => [...l.filter((x) => !old.includes(x.id)), ...rest([e1.id, e2.id]), ...res]);
  }
}
register("FILLET", () => filletCmd(false), { alias: ["F", "KAVIS"] });
register("CHAMFER", () => filletCmd(true), { alias: ["CHA", "PAH"] });

register("ARRAY", function* () {
  const sel = yield* selectIds();
  if (!sel) return;
  const ents = sel.ids.map(byId);
  const t = yield { kind: "point", msg: "Dizi türü [Dikdörtgen (R) / Polar (PO)] <R>", options: opts("R:Dikdörtgen PO:Polar") };
  const out = [];
  if (t.type === "keyword" && t.key === "PO") {
    const c = yield* pickPoint("Dizi merkez noktası");
    if (!Array.isArray(c)) return;
    const n = Math.round((yield* getDist("Öğe sayısı", null, 6)) || 0);
    const fill = (yield* getDist("Doldurma açısı", null, 360)) || 360;
    const step = fill >= 360 ? TAU / n : rad(fill) / (n - 1);
    for (let i = 1; i < n; i++) ents.forEach((e) => out.push({ ...transform(e, mRotate(c, step * i)), id: uid() }));
  } else {
    const rows = Math.round((yield* getDist("Satır sayısı", null, 3)) || 1);
    const cols = Math.round((yield* getDist("Sütun sayısı", null, 4)) || 1);
    const dy = (yield* getDist("Satır aralığı", null, 50)) ?? 50;
    const dx = (yield* getDist("Sütun aralığı", null, 50)) ?? 50;
    for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) if (i || j) ents.forEach((e) => out.push({ ...transform(e, mTranslate(j * dx, i * dy)), id: uid() }));
  }
  setEntities((l) => [...l, ...out]);
  log(`${out.length} kopya oluşturuldu`);
}, { alias: ["AR", "ARRAYRECT", "ARRAYPOLAR", "DIZI"] });

register("EXPLODE", function* () {
  const sel = yield* selectIds();
  if (!sel) return;
  let n = 0;
  setEntities((l) => l.flatMap((e) => { if (!sel.ids.includes(e.id)) return [e]; const x = explodeEnt(e); if (x) { n++; return x; } return [e]; }));
  setState({ selection: [] });
  log(`${n} nesne parçalandı`);
}, { alias: ["X", "PATLAT"] });

register("JOIN", function* () {
  const sel = yield* selectIds("Birleştirilecek çizgi/çoklu çizgileri seçin");
  if (!sel) return;
  const ents = sel.ids.map(byId).filter((e) => ["line", "polyline", "arc"].includes(e.type) && !e.closed);
  if (ents.length < 2) return log("En az iki bağlı çizgi, yay veya açık çoklu çizgi seçin", "err");
  const res = joinEnts(ents);
  setEntities((l) => [...l.filter((e) => !ents.find((x) => x.id === e.id)), ...res]);
  setState({ selection: [] });
  log(`${ents.length} nesne ${res.length} çoklu çizgiye birleştirildi`);
}, { alias: ["J", "BIRLESTIR"] });

register("BREAK", function* () {
  const r = yield* pickEnt("Kırılacak nesneyi seçin (seçim noktası ilk kırma noktasıdır)");
  if (!r.id) return;
  const p2 = yield* pickPoint("İkinci kırma noktası", { base: r.p });
  if (!Array.isArray(p2)) return;
  const res = breakEnt(byId(r.id), r.p, p2);
  if (!res) return log("Bu nesne kırılamaz", "err");
  setEntities((l) => [...l.filter((x) => x.id !== r.id), ...res]);
}, { alias: ["BR", "KIR"] });

register("STRETCH", function* () {
  const sel = yield* selectIds("Çapraz pencere ile nesneleri seçin", { fresh: true });
  if (!sel || !sel.win) return log("STRETCH için pencere seçimi gerekir", "err");
  const [x0, y0, x1, y1] = sel.win;
  const inW = (p) => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1;
  const b = yield* pickPoint("Taban noktası");
  if (!Array.isArray(b)) return;
  const stretch = (d) => sel.ids.map(byId).map((e) => {
    const all = samplePts(e);
    if (all.every(inW)) return transform(e, mTranslate(d[0], d[1]));
    const n = { ...e };
    if (e.type === "line") { if (inW(e.p1)) n.p1 = add(e.p1, d); if (inW(e.p2)) n.p2 = add(e.p2, d); }
    if (e.pts) n.pts = e.pts.map((p) => (inW(p) ? add(p, d) : p));
    if (e.type === "arc") {
      const ends = [polar(e.c, e.r, e.a0), polar(e.c, e.r, e.a1)].map((p) => (inW(p) ? add(p, d) : p)), [s] = polySegs({ pts: ends, bulges: [bulgeOf({ ...e, t: "arc" })] });
      if (s.t === "arc") Object.assign(n, { c: s.c, r: s.r, a0: s.a0, a1: s.a1 });
    }
    if (e.type === "dim") for (const k of ["p1", "p2", "off"]) if (e[k] && inW(e[k])) n[k] = add(e[k], d);
    return n;
  });
  const r = yield P("İkinci nokta", { base: b, preview: (c) => stretch(sub(c, b)) });
  if (r.type !== "point") return;
  const res = stretch(sub(r.p, b));
  setEntities((l) => l.map((e) => res.find((x) => x.id === e.id) || e));
  setState({ selection: [] });
}, { alias: ["S", "UZAT2", "ESNET"] });

// ---------- DIMENSIONS ----------
const dimLayer = () => (doc().layers.find((l) => l.name === "Ölçü") ? "Ölçü" : doc().currentLayer);
function* dimLinear(kind) {
  const a = yield P("İlk uzatma çizgisi başlangıcı (veya Enter ile nesne seç)");
  let p1, p2;
  if (a.type === "enter") {
    const r = yield* pickEnt("Ölçülendirilecek çizgiyi seçin");
    const e = r.id && pieceAt(byId(r.id), r.p);
    if (!e || e.type !== "line") return log("Çizgi veya düz kenar seçin", "err");
    [p1, p2] = [e.p1, e.p2];
  } else if (a.type === "point") {
    p1 = a.p;
    p2 = yield* pickPoint("İkinci uzatma çizgisi başlangıcı", { base: p1 });
    if (!Array.isArray(p2)) return;
  } else return;
  const th = doc().settings.dimtxt;
  const r = yield P("Ölçü çizgisi konumu", { preview: (c) => [{ type: "dim", anno: true, kind, p1, p2, off: c, th }] });
  if (r.type === "point") addEnts({ type: "dim", anno: true, kind, p1, p2, off: r.p, th, layer: dimLayer() });
}
register("DIMLINEAR", () => dimLinear("linear"), { alias: ["DLI", "DIM"] });
register("DIMALIGNED", () => dimLinear("aligned"), { alias: ["DAL"] });

function* dimRad(kind) {
  const r = yield* pickEnt("Yay veya daire seçin");
  const e = r.id && pieceAt(byId(r.id), r.p);
  if (!e || (e.type !== "circle" && e.type !== "arc")) return log("Daire veya yay seçin", "err");
  const th = doc().settings.dimtxt;
  const q = yield P("Ölçü çizgisi konumu", { preview: (c) => [{ type: "dim", anno: true, kind, c: e.c, r: e.r, off: c, th }] });
  if (q.type === "point") addEnts({ type: "dim", anno: true, kind, c: e.c, r: e.r, off: q.p, th, layer: dimLayer() });
}
register("DIMRADIUS", () => dimRad("radius"), { alias: ["DRA"] });
register("DIMDIAMETER", () => dimRad("diameter"), { alias: ["DDI"] });

register("DIMANGULAR", function* () {
  const a = yield* pickEnt("İlk çizgiyi seçin");
  const b = a.id && (yield* pickEnt("İkinci çizgiyi seçin"));
  const e1 = a.id && pieceAt(byId(a.id), a.p), e2 = b?.id && pieceAt(byId(b.id), b.p);
  if (!e1 || !e2 || e1.type !== "line" || e2.type !== "line") return log("İki çizgi seçin", "err");
  const X = segInter({ t: "line", a: e1.p1, b: e1.p2 }, { t: "line", a: e2.p1, b: e2.p2 }, true, true)[0];
  if (!X) return log("Çizgiler paralel", "err");
  // measure to the end point on the picked side, so the angle can follow the lines
  const leg = (e, p) => [e.p1, e.p2].sort((s, t) => dist(t, X) - dist(s, X)).find((q) => dot(sub(q, X), sub(p, X)) > 1e-9) || p;
  const p1 = leg(e1, a.p), p2 = leg(e2, b.p);
  const th = doc().settings.dimtxt;
  const q = yield P("Ölçü yayı konumu", { preview: (c) => [{ type: "dim", anno: true, kind: "angular", c: X, p1, p2, off: c, th }] });
  if (q.type === "point") addEnts({ type: "dim", anno: true, kind: "angular", c: X, p1, p2, off: q.p, th, layer: dimLayer() });
}, { alias: ["DAN"] });

register("LEADER", function* () {
  const pts = [];
  for (;;) {
    const r = yield P(pts.length ? "Sonraki nokta (Enter ile metne geç)" : "Ok başı noktası", { base: pts[pts.length - 1], preview: (c) => (pts.length ? [{ type: "leader", anno: true, pts: [...pts, c] }] : []) });
    if (r.type === "point") pts.push(r.p); else break;
  }
  if (pts.length < 2) return;
  const t = yield { kind: "text", msg: "Açıklama metni" };
  addEnts({ type: "leader", anno: true, pts, text: t.s || "", th: doc().settings.dimtxt });
}, { alias: ["LE", "QLEADER", "MLEADER"] });

// ---------- INQUIRY ----------
register("DIST", function* () {
  const a = yield* pickPoint("İlk nokta");
  if (!Array.isArray(a)) return;
  const b = yield* pickPoint("İkinci nokta", { base: a, preview: (c) => [{ type: "line", p1: a, p2: c, ltype: "Dashed" }] });
  if (!Array.isArray(b)) return;
  log(`Mesafe = ${fmt(dist(a, b))}, XY açısı = ${fmt(deg(ang(a, b)), 2)}°, ΔX = ${fmt(b[0] - a[0])}, ΔY = ${fmt(b[1] - a[1])}`, "result");
}, { alias: ["DI", "MESAFE"] });

register("AREA", function* () {
  const r = yield* pickEnt("Kapalı nesne seçin");
  const e = r.id && byId(r.id);
  if (!e) return;
  log(`Alan = ${fmt(entArea(e))} mm², Çevre/Uzunluk = ${fmt(entLength(e))} mm`, "result");
}, { alias: ["AA", "ALAN"] });

register("ID", function* () {
  const p = yield* pickPoint("Nokta belirtin");
  if (Array.isArray(p)) log(`X = ${fmt(p[0])}  Y = ${fmt(p[1])}  Z = 0`, "result");
}, {});

register("LIST", function* () {
  const sel = yield* selectIds();
  if (!sel) return;
  sel.ids.map(byId).forEach((e) => {
    const extra = e.type === "circle" ? `merkez=(${fmt(e.c[0])},${fmt(e.c[1])}) r=${fmt(e.r)}` : e.type === "line" ? `uzunluk=${fmt(entLength(e))}` : `${segs(e).length} parça`;
    log(`${e.type.toUpperCase()}  Katman: ${e.layer}  ${extra}`, "result");
  });
}, { alias: ["LI", "LISTE"] });

export const SKETCH_TYPES = ["line", "arc", "circle", "polyline", "ellipse", "spline"];
