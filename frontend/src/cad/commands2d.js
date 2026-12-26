// AutoCAD-style 2D drawing, modify, dimension and inquiry commands.
import { idSet, entById } from "./lookup";
import { register, ucs, ucsDir, toUcs } from "./engine";
import { getState, setState, setEntities, log, runtime, layerOf, layerShown, undo } from "./store";
import { clampedKnots } from "./nurbs";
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
const byId = (id) => entById(doc().entities, id);
const P = (msg, o = {}) => ({ kind: "point", msg, ...o });
const opts = (s) => (s ? s.split(" ").map((x) => { const [key, label] = x.split(":"); return { key, label: label.replace(/_/g, " ") }; }) : []);
// AutoCAD character codes: %%c diameter, %%d degree, %%p plus/minus, \\U+XXXX
export const codes = (s) => String(s).replace(/%%c/gi, "Ø").replace(/%%d/gi, "°").replace(/%%p/gi, "±").replace(/\\U\+([0-9a-f]{4})/gi, (_, h) => String.fromCharCode(parseInt(h, 16)));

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
  const pts = [p0], bulges = [], wd = [];
  let arc = false, w = doc().plineW || [0, 0];
  // a new arc leaves tangent to the previous piece; the first one starts along +X
  const bulgeTo = (c) => {
    if (!arc) return 0;
    let t = 0;
    if (bulges.length) { const s = polySegs({ pts, bulges }).pop(); t = s.t === "line" ? ang(s.p1, s.p2) : ang(s.c, s.p2) + (s.cw ? -Math.PI / 2 : Math.PI / 2); }
    const d = ang(pts[pts.length - 1], c) - t, half = Math.atan2(Math.sin(d), Math.cos(d));
    return Math.abs(half) > Math.PI - 1e-3 ? 0 : Math.tan(half / 2);
  };
  const ent = (closed) => ({ type: "polyline", pts: [...pts], closed, ...(bulges.some((b) => b) ? { bulges: [...bulges] } : {}), ...(wd.some((q) => q[0] || q[1]) ? { wd: [...wd] } : {}) });
  for (;;) {
    const r = yield P(arc ? "Yayın bitiş noktası" : "Sonraki nokta", { base: pts[pts.length - 1], options: opts(`${arc ? "L:Çizgi" : "A:Yay"} ${pts.length > 1 ? "C:Kapat " : ""}U:Geri W:Genişlik`), preview: (c) => [{ type: "polyline", pts: [...pts, c], bulges: [...bulges, bulgeTo(c)] }] });
    if (r.type === "point") { if (dist(r.p, pts[pts.length - 1]) > 1e-9) { bulges.push(bulgeTo(r.p)); pts.push(r.p); wd.push(w); w = [w[1], w[1]]; } }
    else if (r.type !== "keyword") break;
    else if (r.key === "A" || r.key === "L") arc = r.key === "A";
    else if (r.key === "U" && pts.length > 1) { pts.pop(); bulges.pop(); w = wd.pop(); }
    else if (r.key === "W") { const a = yield* getDist("Başlangıç genişliği", null, w[0]), b = yield* getDist("Bitiş genişliği", null, a ?? w[1]); w = [a ?? w[0], b ?? w[1]]; setState((q) => ({ doc: { ...q.doc, plineW: [w[1], w[1]] } })); }
    else if (r.key === "C") { bulges.push(bulgeTo(p0)); wd.push(w); addEnts(ent(true)); return; }
  }
  if (pts.length > 1) addEnts(ent(false));
}, { alias: ["PL", "POLYLINE"] });

// Circle touching three lines or circles, found by Newton's method from the picked sides
export function tangentCircle(picks) {
  if (!picks.every(({ e }) => ["line", "circle", "arc"].includes(e.type))) return null;
  let c = mul(picks.reduce((a, q) => add(a, q.p), [0, 0]), 1 / 3), R = picks.reduce((a, q) => a + dist(c, q.p), 0) / 3;
  const F = picks.map(({ e }) => {
    if (e.type === "line") { const n = perp(norm(sub(e.p2, e.p1))), k = Math.sign(dot(sub(c, e.p1), n)) || 1; return (x, y, r) => k * dot(sub([x, y], e.p1), n) - r; }
    const k = dist(c, e.c) > e.r ? 1 : -1;
    return (x, y, r) => dist([x, y], e.c) - e.r - k * r;
  });
  for (let i = 0; i < 60; i++) {
    const v = F.map((f) => f(c[0], c[1], R)), h = 1e-6 * (1 + R);
    if (Math.max(...v.map(Math.abs)) < 1e-10 * (1 + R)) return R > 1e-9 ? { c, r: R } : null;
    const J = F.map((f, j) => [(f(c[0] + h, c[1], R) - v[j]) / h, (f(c[0], c[1] + h, R) - v[j]) / h, (f(c[0], c[1], R + h) - v[j]) / h]);
    const det = (m) => m[0][0] * (m[1][1] * m[2][2] - m[1][2] * m[2][1]) - m[0][1] * (m[1][0] * m[2][2] - m[1][2] * m[2][0]) + m[0][2] * (m[1][0] * m[2][1] - m[1][1] * m[2][0]), D = det(J);
    if (Math.abs(D) < 1e-12) return null;
    const d = [0, 1, 2].map((k) => det(J.map((row, j) => row.map((x, q) => (q === k ? v[j] : x)))) / D);
    c = [c[0] - d[0], c[1] - d[1]]; R = Math.abs(R - d[2]);
  }
  return F.every((f) => Math.abs(f(c[0], c[1], R)) < 1e-6 * (1 + R)) ? { c, r: R } : null;
}

register("CIRCLE", function* () {
  const r = yield P("Merkez noktası", { options: opts("3P:3Nokta 2P:2Nokta T:TTR TT:3Teğet") });
  if (r.type === "point") {
    const c = r.p;
    const q = yield { kind: "dist", msg: "Yarıçap", base: c, drag: true, options: opts("D:Çap"), preview: (p) => [{ type: "circle", c, r: dist(c, p) }] };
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
  } else if (r.type === "keyword" && r.key === "TT") {
    const picks = [];
    for (const n of ["ilk", "ikinci", "üçüncü"]) { const q = yield* pickEnt(`Teğet olacak ${n} nesne`), e = q.id && pieceAt(byId(q.id), q.p); if (!e) return; picks.push({ e, p: q.p }); }
    const k = tangentCircle(picks);
    k ? addEnts({ type: "circle", ...k }) : log("Üç nesneye teğet daire bulunamadı (çizgi, yay ve daire seçin)", "err");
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

// Arc from a to b (counterclockwise) with a given radius, included angle or start direction
export const arcBy = (a, b, how, v) => {
  let t = how === "A" ? v : 0;
  if (how === "R") { const h = dist(a, b) / 2 / Math.abs(v); if (h > 1) return null; t = 2 * Math.asin(h); if (v < 0) t = TAU - t; } // a negative radius takes the long way round
  if (how === "D") { t = 2 * (ang(a, b) - v); t = Math.atan2(Math.sin(t / 2), Math.cos(t / 2)) * 2; }
  const [s] = polySegs({ pts: [a, b], bulges: [Math.tan(t / 4)] });
  return Math.abs(t) < 1e-9 || s.t !== "arc" ? null : { type: "arc", c: s.c, r: s.r, a0: s.a0, a1: s.a1 };
};
register("ARC", function* () {
  const r = yield P("Yay başlangıç noktası (Enter: son çizilenin ucundan teğet)", { options: opts("M:Merkez") });
  const draw = (k) => (k ? addEnts(k) : log("Bu değerlerle yay çizilemiyor", "err"));
  if (r.type === "enter") {
    const last = [...doc().entities].reverse().find((e) => e.type === "line" || e.type === "arc" || (e.type === "polyline" && !e.closed));
    if (!last) return log("Devam edilecek çizgi veya yay yok", "warn");
    const s = last.type === "line" ? { t: "line", p1: last.p1, p2: last.p2 } : last.type === "arc" ? { t: "arc", c: last.c, p2: polar(last.c, last.r, last.a1) } : polySegs(last).pop();
    const a = s.p2, d = s.t === "line" ? ang(s.p1, s.p2) : ang(s.c, s.p2) + (s.cw ? -1 : 1) * Math.PI / 2, b = yield* pickPoint("Bitiş noktası", { base: a, preview: (p) => [arcBy(a, p, "D", d)].filter(Boolean) });
    return Array.isArray(b) && draw(arcBy(a, b, "D", d));
  }
  if (r.type === "point") {
    const a = r.p, q = yield P("İkinci nokta", { base: a, options: opts("M:Merkez E:Bitiş") });
    if (q.type === "keyword" && q.key === "M") { const c = yield* pickPoint("Yay merkezi", { base: a }); return Array.isArray(c) ? yield* fromCentre(c, a) : undefined; }
    if (q.type === "keyword") {
      const b = yield* pickPoint("Bitiş noktası", { base: a });
      if (!Array.isArray(b)) return;
      const o = yield P("Yarıçap", { options: opts("A:Açı D:Teğet_yönü M:Merkez"), acceptNumber: true });
      if (o.type === "number") return draw(arcBy(a, b, "R", o.v));
      if (o.type === "point") return draw(arcBy(a, b, "R", dist(b, o.p)));
      if (o.type !== "keyword") return;
      if (o.key === "M") { const c = yield* pickPoint("Yay merkezi"); return Array.isArray(c) && addEnts({ type: "arc", c, r: dist(c, a), a0: ang(c, a), a1: ang(c, b) }); }
      const v = yield P(o.key === "A" ? "İç açı (derece)" : "Başlangıçtaki teğet yönü", { base: a, acceptNumber: true, preview: (p) => [arcBy(a, b, "D", ang(a, p))].filter(() => o.key === "D").filter(Boolean) });
      return (v.type === "number" || v.type === "point") && draw(arcBy(a, b, o.key, v.type === "number" ? rad(v.v) : ang(a, v.p)));
    }
    if (q.type !== "point") return;
    const b = q.p, c = yield* pickPoint("Bitiş noktası", { base: b, preview: (p) => { const k = arcFrom3(a, b, p); return k ? [k] : []; } });
    if (Array.isArray(c)) draw(arcFrom3(a, b, c));
  } else if (r.type === "keyword") {
    const c = yield* pickPoint("Yay merkezi");
    const s = yield* pickPoint("Başlangıç noktası", { base: c });
    if (Array.isArray(s)) yield* fromCentre(c, s);
  }
}, { alias: ["A", "YAY"] });
function* fromCentre(c, s) {
  const R = dist(c, s), a0 = ang(c, s);
  const e = yield P("Bitiş noktası (veya açı)", { base: c, options: opts("L:Kiriş"), acceptNumber: true, preview: (p) => [{ type: "arc", c, r: R, a0, a1: ang(c, p) }] });
  if (e.type === "point") addEnts({ type: "arc", c, r: R, a0, a1: ang(c, e.p) });
  if (e.type === "number") addEnts(e.v < 0 ? { type: "arc", c, r: R, a0: a0 + rad(e.v), a1: a0 } : { type: "arc", c, r: R, a0, a1: a0 + rad(e.v) });
  if (e.type === "keyword") { const L = yield* getDist("Kiriş uzunluğu", null, null); L > 0 && L <= 2 * R ? addEnts({ type: "arc", c, r: R, a0, a1: a0 + 2 * Math.asin(L / 2 / R) }) : log("Kiriş çaptan uzun olamaz", "err"); }
}

const rectPts = (a, b) => [a, [b[0], a[1]], b, [a[0], b[1]]];
register("RECTANG", function* () {
  const S = doc().rectOpts || {}, set = (p) => setState((s) => ({ doc: { ...s.doc, rectOpts: { ...s.doc.rectOpts, ...p } } }));
  let o = { ...S }, a;
  for (;;) {
    const r = yield P(`İlk köşe noktası${o.f ? ` (kavis ${fmt(o.f)})` : ""}${o.ch ? ` (pah ${fmt(o.ch)})` : ""}${o.w ? ` (genişlik ${fmt(o.w)})` : ""}`, { options: opts("C:Pah F:Kavis W:Genişlik") });
    if (r.type === "point") { a = r.p; break; }
    if (r.type !== "keyword") return;
    const v = yield* getDist({ C: "Pah mesafesi", F: "Kavis yarıçapı", W: "Çizgi genişliği" }[r.key], null, { C: o.ch, F: o.f, W: o.w }[r.key] || 0);
    o = { ...o, ...(r.key === "C" ? { ch: v, f: 0 } : r.key === "F" ? { f: v, ch: 0 } : { w: v }) }; set(o);
  }
  let rot = 0;
  const build = (w, h) => {
    const e = { id: uid(), type: "polyline", closed: true, pts: rectPts([0, 0], [w, h]).map((p) => add(a, [p[0] * Math.cos(rot) - p[1] * Math.sin(rot), p[0] * Math.sin(rot) + p[1] * Math.cos(rot)])) };
    const k = o.f || o.ch ? filletPoly(e, new Set([0, 1, 2, 3]), o.f || 0, o.ch || 0).ent : e;
    return { ...k, id: undefined, ...(k !== e ? { reg: "c" } : {}), ...(o.w ? { wd: [[o.w, o.w]] } : {}) };
  };
  const box = (c) => { const d = sub(c, a); return build(d[0] * Math.cos(rot) + d[1] * Math.sin(rot), -d[0] * Math.sin(rot) + d[1] * Math.cos(rot)); };
  const put = (e) => { const { id, ...x } = e; addEnts(x); };
  for (;;) {
    const r = yield P("Diğer köşe noktası (veya uzunluk yazın)", { base: a, corner: true, acceptNumber: true, options: opts("D:Boyutlar A:Alan R:Döndür"), preview: (c) => [box(c)] });
    if (r.type === "point") {
      const e = box(r.p), S = polySegs(e).map((s) => dist(s.p1, s.p2));
      if (S.length < 4 || Math.min(S[0], S[1]) < 1e-6) { log("Bu nokta ilk köşeyle aynı hizada, dikdörtgen çizgiye dönüşürdü. Çapraz bir nokta gösterin ya da uzunluk yazın; ilk köşeye göre ölçü için @100,50 yazılır.", "warn"); continue; }
      return put(e);
    }
    if (r.type === "number") { // typed sizes go to the side of the first corner where the cursor is
      const c = sub(runtime.cursor || a, a), x = c[0] * Math.cos(rot) + c[1] * Math.sin(rot), y = -c[0] * Math.sin(rot) + c[1] * Math.cos(rot), h = yield* getDist("Dikdörtgen genişliği", null, doc().rectH || null);
      if (!r.v || !h) return log("Dikdörtgen için iki ölçü gerekir", "warn");
      return put(build(Math.abs(r.v) * (x < 0 ? -1 : 1), Math.abs(h) * (y < 0 ? -1 : 1)));
    }
    if (r.type !== "keyword") return;
    if (r.key === "R") { const q = yield P("Döndürme açısı", { base: a, acceptNumber: true }); rot = q.type === "number" ? rad(q.v) : q.type === "point" ? ang(a, q.p) : 0; continue; }
    if (r.key === "A") { const A = yield* getDist("Alan", null, 100), w = yield* getDist("Uzunluk", null, 10); return A > 0 && w > 0 && put(build(w, A / w)); }
    const w = yield* getDist("Dikdörtgen uzunluğu", null, 100);
    const h = yield* getDist("Dikdörtgen genişliği", null, 50);
    return w && h && put(build(w, h));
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
    return { type: "polyline", closed: true, reg: n, pts: Array.from({ length: n }, (_, i) => polar(c, k, a0 + off + (i * TAU) / n)) };
  };
  const r = yield { kind: "point", msg: "Çember yarıçapı", base: c, acceptNumber: true, preview: (p) => [build(p)] };
  if (r.type === "point") addEnts(build(r.p));
  if (r.type === "number") addEnts(build([c[0], c[1] + r.v]));
}, { alias: ["POL", "COKGEN"] });

register("ELLIPSE", function* () {
  let r = yield P("Elips merkezi", { options: opts("E:Eksen_uçları A:Elips_yayı") }), arc = false, c, a;
  if (r.type === "keyword" && r.key === "A") { arc = true; r = yield P("Elips yayının merkezi", { options: opts("E:Eksen_uçları") }); }
  if (r.type === "keyword") {
    const p = yield* pickPoint("Eksenin ilk ucu"); if (!Array.isArray(p)) return;
    a = yield* pickPoint("Eksenin diğer ucu", { base: p }); if (!Array.isArray(a)) return;
    c = mid(p, a);
  } else if (r.type === "point") {
    c = r.p; a = yield* pickPoint("Eksen bitiş noktası", { base: c }); if (!Array.isArray(a)) return;
  } else return;
  const rx = dist(c, a), rot = ang(c, a);
  const ryOf = (p) => Math.abs(dot(sub(p, c), perp([Math.cos(rot), Math.sin(rot)]))) || 1e-3;
  const q = yield { kind: "dist", msg: "Diğer eksen uzaklığı", base: c, options: opts("R:Dönme"), preview: (p) => [{ type: "ellipse", c, rx, ry: ryOf(p), rot }] };
  let ry = q.type === "number" ? q.v : q.type === "point" ? ryOf(q.p) : null;
  if (q.type === "keyword") { const v = yield* getDist("Ana eksen çevresinde dönme (0-89,4°)", null, 45); ry = v >= 0 && v < 89.5 ? rx * Math.cos(rad(v)) : null; }
  if (!ry) return;
  const e = { type: "ellipse", c, rx, ry, rot };
  if (!arc) return addEnts(e);
  const T = (p) => { const d = sub(p, c), u = d[0] * Math.cos(rot) + d[1] * Math.sin(rot), v = -d[0] * Math.sin(rot) + d[1] * Math.cos(rot); return Math.atan2(v / ry, u / rx); }, at = (v) => (v.type === "number" ? T(polar(c, 1, rot + rad(v.v))) : v.type === "point" ? T(v.p) : null);
  const t0 = at(yield P("Başlangıç açısı", { base: c, acceptNumber: true, preview: () => [e] })); if (t0 == null) return;
  const t1 = at(yield P("Bitiş açısı", { base: c, acceptNumber: true, preview: (p) => [{ ...e, t0, t1: T(p) }] })); if (t1 != null) addEnts({ ...e, t0, t1 });
}, { alias: ["EL", "ELIPS"] });

register("SPLINE", function* () {
  const pts = [];
  let cv = doc().settings.splCV || false;
  const ent = (P, closed) => {
    if (!cv) return { type: "spline", pts: P, closed };
    const Q = closed ? [...P, P[0]] : P, d = Math.min(3, Q.length - 1);
    return d < 1 ? null : d < 2 ? { type: "polyline", pts: Q, closed: false } : { type: "spline", deg: d, cv: Q, kn: clampedKnots(Q.length, d) };
  };
  for (;;) {
    const what = cv ? "kontrol" : "uydurma", options = opts(`${pts.length ? "" : cv ? "F:Uydurma_noktaları " : "CV:Kontrol_noktaları "}${pts.length > 2 ? "C:Kapat " : ""}${pts.length ? "U:Geri" : ""}`.trim());
    const r = yield P(pts.length ? `Sonraki ${what} noktası` : `İlk ${what} noktası`, { base: pts[pts.length - 1], options, preview: (c) => (pts.length ? [ent([...pts, c], false), ...(cv ? [{ type: "polyline", pts: [...pts, c], ltype: "Dashed" }] : [])].filter(Boolean) : []) });
    if (r.type === "point") pts.push(r.p);
    else if (r.type === "keyword" && (r.key === "CV" || r.key === "F")) { cv = r.key === "CV"; const on = cv; setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, splCV: on } } })); }
    else if (r.type === "keyword" && r.key === "U") pts.pop();
    else { const e = pts.length > 1 && ent(pts, r.type === "keyword"); if (e) addEnts(e); return; }
  }
}, { alias: ["SPL"] });

register("POINT", function* () {
  for (;;) { const p = yield* pickPoint("Nokta belirtin"); if (!Array.isArray(p)) return; addEnts({ type: "point", p }); }
}, { alias: ["PO", "NOKTA"] });

register("XLINE", function* () {
  const X = (p, d) => ({ type: "xline", p, dir: norm(d) }), U = (a) => [Math.cos(a), Math.sin(a)];
  const r = yield P("Bir nokta belirtin", { options: opts("H:Yatay V:Dikey A:Açı B:Açıortay O:Ötele") });
  if (r.type === "keyword") {
    if (r.key === "B") {
      const v = yield* pickPoint("Açının köşesi"), a = Array.isArray(v) && (yield* pickPoint("Açının ilk kenarında nokta", { base: v }));
      while (Array.isArray(a)) { const dir = (c) => { const m = add(norm(sub(a, v)), norm(sub(c, v))); return dot(m, m) < 1e-12 ? perp(sub(a, v)) : m; }, b = yield* pickPoint("Diğer kenarda nokta", { base: v, preview: (c) => [X(v, dir(c))] }); if (!Array.isArray(b)) return; addEnts(X(v, dir(b))); }
      return;
    }
    if (r.key === "O") {
      const d = yield* getDist("Öteleme mesafesi", null, getState().lastOffset || 10);
      for (;;) {
        const q = yield* pickEnt("Paralel olacağı çizgi"); if (!q.id) return;
        const e = pieceAt(byId(q.id), q.p), dir = e.dir || (e.type === "line" && norm(sub(e.p2, e.p1))), o = e.p || e.p1; if (!dir) { log("Düz bir çizgi seçin", "err"); continue; }
        const at = (c) => X(add(o, mul(perp(dir), d * (Math.sign(dot(sub(c, o), perp(dir))) || 1))), dir), s = yield* pickPoint("Taraf", { preview: (c) => [at(c)] }); if (Array.isArray(s)) addEnts(at(s));
      }
    }
    const a = r.key === "H" ? 0 : r.key === "V" ? Math.PI / 2 : rad((yield* getDist("Açı", null, 45)) ?? 45), d = ucsDir(U(a));
    for (;;) { const p = yield* pickPoint("Geçeceği nokta", { preview: (c) => [X(c, d)] }); if (!Array.isArray(p)) return; addEnts(X(p, d)); }
  }
  if (r.type !== "point") return;
  const p = r.p;
  for (;;) {
    const q = yield* pickPoint("Geçiş noktası", { base: p, preview: (c) => [X(p, sub(c, p))] });
    if (!Array.isArray(q)) return;
    addEnts(X(p, sub(q, p)));
  }
}, { alias: ["XL"] });

const styled = (e) => (doc().curStyle && doc().styles?.[doc().curStyle] ? { ...e, st: doc().curStyle } : e);
const ALIGN = { L: "left", C: "center", R: "right" };
register("TEXT", function* () {
  let align = "left", p;
  for (;;) {
    const r = yield P("Metin başlangıç noktası", { options: opts("L:Sola C:Ortaya R:Sağa") });
    if (r.type === "point") { p = r.p; break; }
    if (r.type !== "keyword") return;
    align = ALIGN[r.key];
  }
  const own = doc().styles?.[doc().curStyle]?.h, h = own || (yield* getDist("Yükseklik", p, doc().settings.textH));
  if (!h) return;
  const rr = yield { kind: "point", msg: "Döndürme açısı <0>", base: p, acceptNumber: true };
  const rot = rr.type === "number" ? rad(rr.v) + ucs().a : rr.type === "point" ? ang(p, rr.p) : ucs().a, step = h * gctx.anno * 1.6;
  // every further line goes under the last one, until an empty line
  for (let i = 0; ; i++) {
    const at = add(p, mul([Math.sin(rot), -Math.cos(rot)], i * step)), t = yield { kind: "text", msg: i ? "Sonraki satır (Enter ile bitir)" : "Metni girin" };
    if (!t.s?.trim()) return;
    addEnts(styled({ type: "text", anno: true, p: at, h, rot, text: codes(t.s), ...(align === "left" ? {} : { align }) }));
  }
}, { alias: ["DT", "DTEXT", "METIN"] });

register("MTEXT", function* () {
  const p = yield* pickPoint("Metin kutusunun ilk köşesi");
  if (!Array.isArray(p)) return;
  const q = yield* pickPoint("Karşı köşe", { base: p, corner: true, preview: (c) => [{ type: "polyline", pts: rectPts(p, c), closed: true, ltype: "Dashed" }] });
  if (!Array.isArray(q)) return;
  const h = doc().styles?.[doc().curStyle]?.h || doc().settings.textH;
  setState({ dialog: "text", editId: null, textDraft: styled({ type: "text", anno: true, p: [Math.min(p[0], q[0]), Math.max(p[1], q[1]) - h * gctx.anno], h, rot: 0, text: "", wrap: Math.abs(p[0] - q[0]) / gctx.anno }) });
}, { alias: ["MT", "T"] });

register("HATCH", function* () {
  const S = doc().settings;
  let pattern = S.hatchPat || "ANSI31", scale = S.hatchScale, angle = 0, r;
  for (;;) {
    r = yield { kind: "point", msg: `İç noktayı seçin (Desen=${pattern}, Aralık=${fmt(scale)} mm, Açı=${fmt(deg(angle))}°)`, options: opts("P:Desen S:Aralık A:Açı O:Nesne_seç") };
    if (r.type === "point") break;
    if (r.type !== "keyword") return;
    if (r.key === "O") {
      const s = yield* selectIds("Kapalı nesneleri seçin", { fresh: true }), E = s?.ids.map(byId).filter(isClosed);
      if (!E?.length) { log("Kapalı nesne seçilmedi", "err"); continue; }
      addEnts({ type: "hatch", anno: true, pattern, scale, angle, loops: E.map((e) => samplePts(e).slice(0, -1)) });
      return setState({ selection: [] });
    }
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
  const res = boundaryAt(pt, doc().entities.filter((e) => !e.hid && layerShown(layerOf(doc(), e.layer))));
  return res && (withIds ? res : res.loops);
}

// Reference angle: typed, or shown with two points
function* refAngle(b) {
  const r = yield P("Referans açısı veya ilk nokta", { acceptNumber: true, base: b });
  if (r.type === "number") return rad(r.v) + ucs().a;
  if (r.type !== "point") return null;
  const q = yield* pickPoint("İkinci nokta", { base: r.p });
  return Array.isArray(q) ? ang(r.p, q) : null;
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
    const G = {}, moved = apply(m).map((e) => (keep && e.group ? { ...e, group: (G[e.group] = G[e.group] || uid("g")) } : e)).map((e) => (keep ? { ...e, id: uid() } : e));
    const by = new Map(moved.map((e) => [e.id, e]));
    setEntities((l) => (keep ? [...l, ...moved] : l.map((e) => by.get(e.id) || e)));
  };
  if (kind === "move") {
    const go = (d, n = 1) => { const all = Array.from({ length: n }, (_, i) => mTranslate(d[0] * (i + 1), d[1] * (i + 1))); all.forEach((m) => commitM(m, copy)); };
    for (;;) {
      const r = yield P("İkinci nokta (Enter: ilk nokta kaydırma miktarıdır)", { base: b, options: copy ? opts("A:Dizi") : [], preview: (c) => apply(mTranslate(c[0] - b[0], c[1] - b[1])) });
      if (r.type === "enter" && !copy) { go(toUcs(b)); return setState({ selection: [] }); }
      if (r.type === "keyword") {
        const n = Math.round((yield* getDist("Kopya sayısı (özgün hariç)", null, 3)) || 0), q = yield* pickPoint("İlk kopyanın yeri", { base: b, preview: (c) => apply(mTranslate(c[0] - b[0], c[1] - b[1])) });
        if (n > 0 && Array.isArray(q)) go(sub(q, b), n);
        continue;
      }
      if (r.type !== "point") return;
      go(sub(r.p, b));
      if (!copy) return setState({ selection: [] });
    }
  }
  if (kind === "rotate") {
    let ref = 0;
    for (;;) {
      const r = yield { kind: "point", msg: ref ? "Yeni açı" : "Döndürme açısı", base: b, acceptNumber: true, options: opts(`${copy ? "" : "C:Kopya "}R:Referans`), preview: (c) => apply(mRotate(b, ang(b, c) - ref)) };
      if (r.type === "keyword" && r.key === "C") { copy = true; continue; }
      if (r.type === "keyword") { ref = yield* refAngle(b); if (ref == null) return; continue; }
      const a = r.type === "number" ? rad(r.v) - ref + (ref ? ucs().a : 0) : r.type === "point" ? ang(b, r.p) - ref : null;
      if (a != null) commitM(mRotate(b, a), copy);
      break;
    }
  }
  if (kind === "scale") {
    let ref = null;
    for (;;) {
      const k = (d) => (ref ? d / ref : d / 10), r = yield { kind: "dist", msg: ref ? `Yeni uzunluk (referans ${fmt(ref)})` : "Ölçek faktörü", base: b, options: opts(`${copy ? "" : "C:Kopya "}R:Referans`), preview: (c) => apply(mScale(b, Math.max(1e-3, k(dist(b, c))))) };
      if (r.type === "keyword" && r.key === "C") { copy = true; continue; }
      if (r.type === "keyword") {
        const q = yield { kind: "dist", msg: "Referans uzunluk veya ilk nokta" };
        if (q.type === "number") ref = q.v; else if (q.type === "point") { const z = yield* pickPoint("İkinci nokta", { base: q.p }); ref = Array.isArray(z) ? dist(q.p, z) : null; }
        if (!(ref > 0)) return log("Geçersiz referans", "err");
        continue;
      }
      const f = r.type === "number" ? (ref ? r.v / ref : r.v) : r.type === "point" ? k(dist(b, r.p)) : null;
      if (f > 0) commitM(mScale(b, f), copy);
      break;
    }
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
  const gone = new Set(sel.ids);
  setEntities((l) => l.filter((e) => !gone.has(e.id)));
  setState({ selection: [] });
  log(`${sel.ids.length} nesne silindi (OOPS ile geri getirilebilir)`);
}, { alias: ["E", "DEL", "SIL"] });

register("OFFSET", function* () {
  let d = getState().lastOffset || 10, through = false, erase = false, cur = false;
  for (;;) {
    const r = yield { kind: "dist", msg: `Öteleme mesafesi <${fmt(d)}>${erase ? " (özgün silinir)" : ""}${cur ? " (geçerli katmana)" : ""}`, options: opts("T:Noktadan E:Özgünü_sil L:Geçerli_katmana"), def: d };
    if (r.type === "keyword") { if (r.key === "T") { through = true; break; } if (r.key === "E") erase = !erase; else cur = !cur; continue; }
    if (r.type === "point") { const q = yield* pickPoint("İkinci nokta", { base: r.p }); if (!Array.isArray(q)) return; d = dist(r.p, q); }
    if (r.type === "number") d = r.v;
    break;
  }
  if (!(d > 0)) return;
  if (!through) setState({ lastOffset: d });
  for (;;) {
    const r = yield* pickEnt("Ötelenecek nesneyi seçin (çıkmak için Enter)");
    if (!r.id) return;
    const e = byId(r.id), near = (c) => Math.min(...segs(e).map((s) => hitDist(s.t === "line" ? { type: "xline", p: s.a, dir: norm(sub(s.b, s.a)) } : { type: "circle", c: s.c, r: s.r }, c)));
    const make = (c) => { const o = offsetEnt(e, through ? Math.max(near(c), 1e-9) : d, c); return o && cur ? { ...o, layer: doc().currentLayer } : o; };
    const s = yield P(through ? "Geçeceği nokta" : "Ötelenecek tarafı belirtin", { preview: (c) => { const o = make(c); return o ? [o] : []; } });
    if (s.type !== "point") return;
    const o = make(s.p);
    o ? setEntities((l) => [...l.filter((x) => !erase || x.id !== e.id), o]) : log("Bu nesne ötelenemez", "err");
  }
}, { alias: ["O", "OTELE"] });

function* trimExtend(isTrim) {
  log(`Hızlı mod: tüm nesneler ${isTrim ? "kesme" : "sınır"} kenarı olarak kullanılır. Shift ile tıklamak ${isTrim ? "uzatır" : "budar"}.`);
  let edges = null, steps = 0;
  const act = (id, p, trim, quiet) => {
    const e = byId(id), all = edges ? cutters().filter((x) => edges.has(x.id)) : cutters();
    if (!e) return;
    if (trim) {
      const res = trimEnt(e, p, all);
      if (!res) return quiet || log("Bu nesne budanamaz", "err");
      setEntities((l) => [...l.filter((x) => x.id !== e.id), ...res]);
    } else {
      const res = extendEnt(e, p, all);
      if (!res) return quiet || log("Uzatılacak sınır bulunamadı", "err");
      setEntities((l) => l.map((x) => (x.id === e.id ? res : x)));
    }
    steps++;
  };
  for (;;) {
    const r = yield { kind: "entity", msg: `${isTrim ? "Budanacak" : "Uzatılacak"} nesneyi seçin (Enter ile bitir)`, options: opts(`T:Sınır_seç F:Çit C:Çapraz_pencere${isTrim ? " R:Sil" : ""} U:Geri`) };
    if (r.type === "entity") { act(r.id, r.p, r.shift ? !isTrim : isTrim); continue; }
    if (r.type !== "keyword") return;
    if (r.key === "U") { if (steps) { undo(); steps--; } else log("Geri alınacak adım yok", "warn"); }
    if (r.key === "T") { const s = yield* selectIds("Sınır olacak nesneleri seçin (Enter: tümü)", { fresh: true }); edges = s ? new Set(s.ids) : null; setState({ selection: [] }); }
    if (r.key === "R") { const s = yield* selectIds("Silinecek nesneler", { fresh: true }); if (s) { const g = new Set(s.ids); setEntities((l) => l.filter((e) => !g.has(e.id))); steps++; } setState({ selection: [] }); }
    if (r.key === "F" || r.key === "C") {
      const a = yield* pickPoint("İlk nokta"); if (!Array.isArray(a)) continue;
      const ring = (c) => (r.key === "F" ? [a, c] : rectPts(a, c)), b = yield* pickPoint(r.key === "F" ? "Çitin sonu" : "Karşı köşe", { base: r.key === "F" ? a : undefined, preview: (c) => [{ type: "polyline", pts: ring(c), closed: r.key === "C", ltype: "Dashed" }] });
      if (!Array.isArray(b)) continue;
      const E = polySegs({ pts: ring(b), closed: r.key === "C" });
      // each object is cut where the fence crosses it
      for (const e of cutters().filter((x) => !layerOf(doc(), x.layer).locked)) { const p = segs(e).flatMap((x) => E.flatMap((q) => segInter(x, q)))[0]; if (p) act(e.id, p, isTrim, true); }
    }
  }
}
register("TRIM", () => trimExtend(true), { alias: ["TR", "BUDA"] });
register("EXTEND", () => trimExtend(false), { alias: ["EX", "UZAT"] });

function* filletCmd(isChamfer) {
  let multi = false, first = true;
  for (;;) {
    if (!first && !multi) return;
    const s = doc().settings, ch = isChamfer ? s.chamferD : 0, ch2 = s.chamferA != null ? ch * Math.tan(rad(s.chamferA)) : s.chamferD2 ?? ch, keep = s.noTrim;
    const r = yield { kind: "entity", msg: `İlk nesneyi seçin (${isChamfer ? `Mesafe=${fmt(ch)} x ${fmt(ch2)}` : `Yarıçap=${fmt(s.filletR)}`})`, options: opts(`${isChamfer ? "D:Mesafe A:Açı" : "R:Yarıçap"} P:ÇokluÇizgi T:${keep ? "Budayarak" : "Budamadan"} M:Çoğul`) };
    if (r.type === "keyword" && r.key === "M") { multi = true; continue; }
    if (r.type === "keyword" && r.key === "T") { setState((st) => ({ doc: { ...st.doc, settings: { ...st.doc.settings, noTrim: !keep } } })); continue; }
    if (r.type === "keyword" && isChamfer && r.key !== "P") {
      const d1 = yield* getDist("İlk pah mesafesi", null, s.chamferD), p = r.key === "A" ? { chamferA: yield* getDist("İlk çizgiye göre açı", null, s.chamferA ?? 45) } : { chamferD2: yield* getDist("İkinci pah mesafesi", null, d1), chamferA: undefined };
      setState((st) => ({ doc: { ...st.doc, settings: { ...st.doc.settings, chamferD: d1, ...p } } }));
      continue;
    }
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
      if (e.closed && !e.reg && done === 4 && e.pts.length === 4) ent.reg = "c"; // as from RECTANG: the four corners stay alike
      if (done) setEntities((l) => l.map((x) => (x.id === e.id ? ent : x)));
      return log(`${done} köşe işlendi${done < e.pts.length ? `, ${e.pts.length - done} köşe olduğu gibi kaldı` : ""}`, done ? "result" : "warn");
    }
    if (!r.id) return;
    const r2 = yield* pickEnt("İkinci nesneyi seçin (Shift: sivri köşe)");
    if (!r2.id) return;
    const R = r2.shift ? 0 : s.filletR, c1 = r2.shift ? 0 : ch, c2 = r2.shift ? 0 : ch2;
    let e1 = byId(r.id), e2 = byId(r2.id), k1 = r.p, k2 = r2.p;
    if (e1.id === e2.id && e1.type === "polyline" && !keep && c1 === c2) {
      const i = sharedCorner(e1, k1, k2);
      if (i != null) {
        const { ent, done } = filletPoly(e1, new Set([i]), R, c1);
        if (!done) { log("Bu köşeye sığmıyor veya köşe bir yaya komşu", "err"); continue; }
        setEntities((l) => l.map((x) => (x.id === e1.id ? ent : x))); first = false;
        continue;
      }
    }
    // polylines are split so that the picked piece can be trimmed on its own
    const parts = new Map([e1, e2].filter((e) => e.type === "polyline").map((e) => [e.id, explodeEnt(e)]));
    const piece = (e, k) => (parts.has(e.id) ? parts.get(e.id).reduce((a, b) => (hitDist(b, k) < hitDist(a, k) ? b : a)) : e);
    const old = [e1.id, e2.id], rest = (used) => [...parts.values()].flat().filter((p) => !used.includes(p.id));
    e1 = piece(e1, k1); e2 = piece(e2, k2);
    if (e1.id === e2.id) { log("İki ayrı nesne veya kenar seçin", "err"); continue; }
    if (![e1, e2].every((e) => ["line", "arc", "circle"].includes(e.type)) || (isChamfer && (e1.type !== "line" || e2.type !== "line"))) { log(isChamfer ? "Pah yalnızca düz kenarlar arasında verilir" : "Çizgi, yay, daire veya çoklu çizgi seçin", "err"); continue; }
    const res = isChamfer ? filletLines(e1, k1, e2, k2, 0, [c1, c2]) : filletAny(e1, k1, e2, k2, R);
    if (!res) { log("Bu yarıçapla teğet bir kavis bulunamadı", "err"); continue; }
    first = false;
    // without trimming only the new piece is added
    if (keep) setEntities((l) => [...l, ...res.filter((x) => x.id !== e1.id && x.id !== e2.id)]);
    else setEntities((l) => [...l.filter((x) => !idSet(old).has(x.id)), ...rest([e1.id, e2.id]), ...res]);
  }
}
register("FILLET", () => filletCmd(false), { alias: ["F", "KAVIS"] });
register("CHAMFER", () => filletCmd(true), { alias: ["CHA", "PAH"] });

// Point and direction at a distance along a line, arc or curve
export function alongAt(e, L) {
  const P = samplePts(e), S = [0];
  for (let i = 1; i < P.length; i++) S.push(S[i - 1] + dist(P[i - 1], P[i]));
  const k = S[S.length - 1] / L; // the drawn chords are a little shorter than the curve
  return (d) => { const x = Math.min(S[S.length - 1], d * k); let i = S.findIndex((s) => s >= x - 1e-9); i = Math.max(1, i); const f = (x - S[i - 1]) / (S[i] - S[i - 1] || 1), p = add(P[i - 1], mul(sub(P[i], P[i - 1]), f)); return { p: e.type === "arc" || e.type === "circle" ? polar(e.c, e.r, ang(e.c, p)) : p, a: e.type === "arc" || e.type === "circle" ? ang(e.c, p) + Math.PI / 2 : ang(P[i - 1], P[i]) }; };
}
register("ARRAY", function* () {
  const sel = yield* selectIds();
  if (!sel) return;
  const ents = sel.ids.map(byId);
  const t = yield { kind: "point", msg: "Dizi türü [Dikdörtgen (R) / Polar (PO)] <R>", options: opts("R:Dikdörtgen PO:Polar PA:Yol_boyunca") };
  const out = [];
  if (t.type === "keyword" && t.key === "PA") {
    const r = yield* pickEnt("Yol olacak eğriyi seçin"), path = r.id && byId(r.id);
    if (!path || !["line", "polyline", "arc", "circle", "ellipse", "spline"].includes(path.type)) return log("Çizgi, yay veya eğri seçin", "err");
    const n = Math.round((yield* getDist("Öğe sayısı", null, 6)) || 0), o = yield P("Öğeler yola göre dönsün mü? <E>", { options: opts("E:Evet H:Hayır") }), turn = !(o.type === "keyword" && o.key === "H");
    if (n < 2) return;
    const closed = isClosed(path), L = entLength(path), at = alongAt(path, L), b = at(0);
    for (let i = 1; i < n; i++) { const q = at((L * i) / (closed ? n : n - 1)); ents.forEach((e) => out.push({ ...transform(transform(e, mTranslate(q.p[0] - b.p[0], q.p[1] - b.p[1])), turn ? mRotate(q.p, q.a - b.a) : mTranslate(0, 0)), id: uid() })); }
  } else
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
  setEntities((l) => l.flatMap((e) => { if (!idSet(sel.ids).has(e.id)) return [e]; const x = explodeEnt(e); if (x) { n++; return x; } return [e]; }));
  setState({ selection: [] });
  log(`${n} nesne parçalandı`);
}, { alias: ["X", "PATLAT"] });

register("JOIN", function* () {
  const sel = yield* selectIds("Birleştirilecek çizgi/çoklu çizgileri seçin");
  if (!sel) return;
  const ents = sel.ids.map(byId).filter((e) => ["line", "polyline", "arc"].includes(e.type) && !e.closed);
  if (ents.length < 2) return log("En az iki bağlı çizgi, yay veya açık çoklu çizgi seçin", "err");
  const own = new Set(ents), all = joinEnts(ents, true), res = all.filter((e) => !own.has(e)), alone = new Set(all), gone = new Set(ents.filter((e) => !alone.has(e)).map((e) => e.id));
  if (!res.length) return log("Seçilen nesnelerin uçları birbirine değmiyor", "warn");
  setEntities((l) => [...l.filter((e) => !gone.has(e.id)), ...res]);
  setState({ selection: [] });
  log(`${gone.size} nesne ${res.length} çoklu çizgiye birleştirildi${gone.size < ents.length ? `, ${ents.length - gone.size} nesnenin ucu hiçbirine değmiyor` : ""}`);
}, { alias: ["J", "BIRLESTIR"] });

register("BREAK", function* () {
  const r = yield* pickEnt("Kırılacak nesneyi seçin (seçim noktası ilk kırma noktasıdır)");
  if (!r.id) return;
  let p1 = r.p, p2 = yield* pickPoint("İkinci kırma noktası", { base: r.p, options: opts("F:İlk_noktayı_seç") });
  if (p2?.key === "F") { p1 = yield* pickPoint("İlk kırma noktası"); if (!Array.isArray(p1)) return; p2 = yield* pickPoint("İkinci kırma noktası", { base: p1 }); }
  if (!Array.isArray(p2)) return;
  const res = breakEnt(byId(r.id), p1, p2);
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
    if (["insert", "text", "attdef", "circle", "image", "table", "point"].includes(e.type)) return inW(e.p || e.c) ? transform(e, mTranslate(d[0], d[1])) : e;
    if (e.pts) n.pts = e.pts.map((p) => (inW(p) ? add(p, d) : p));
    if (e.cv) n.cv = e.cv.map((p) => (inW(p) ? add(p, d) : p));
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
  const by = new Map(res.map((e) => [e.id, e]));
  setEntities((l) => l.map((e) => by.get(e.id) || e));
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
  let more = {};
  for (;;) {
    const r = yield P("Ölçü çizgisi konumu", { options: opts(`T:Metin A:Metin_açısı${kind === "linear" ? " H:Yatay V:Dikey R:Döndürülmüş" : ""}`), preview: (c) => [{ type: "dim", anno: true, kind, p1, p2, off: c, ...dimStyle(), ...more }] });
    if (r.type === "point") return addEnts({ type: "dim", anno: true, kind, p1, p2, off: r.p, ...dimStyle(), ...more, layer: dimLayer() });
    if (r.type !== "keyword") return;
    if (r.key === "T") { const t = yield { kind: "text", msg: "Ölçü metni (<> = ölçülen değer)" }; more = { ...more, text: t.s?.trim() || undefined }; }
    if (r.key === "H" || r.key === "V") more = { ...more, rotated: r.key.toLowerCase() };
    if (r.key === "A" || r.key === "R") { const a = yield* getDist("Açı", null, 0); if (a != null) more = r.key === "A" ? { ...more, tRot: rad(a) } : { ...more, rotated: rad(a) }; }
  }
}
// New dimensions follow the current dimension style, or the plain settings of the drawing.
export const dimStyle = () => (doc().curDim && doc().dimstyles?.[doc().curDim] ? { ds: doc().curDim } : { th: doc().settings.dimtxt });
register("DIMLINEAR", () => dimLinear("linear"), { alias: ["DLI", "DIM"] });
register("DIMALIGNED", () => dimLinear("aligned"), { alias: ["DAL"] });

function* dimRad(kind) {
  const r = yield* pickEnt("Yay veya daire seçin");
  const e = r.id && pieceAt(byId(r.id), r.p);
  if (!e || (e.type !== "circle" && e.type !== "arc")) return log("Daire veya yay seçin", "err");
  const th = dimStyle();
  const q = yield P("Ölçü çizgisi konumu", { preview: (c) => [{ type: "dim", anno: true, kind, c: e.c, r: e.r, off: c, ...th }] });
  if (q.type === "point") addEnts({ type: "dim", anno: true, kind, c: e.c, r: e.r, off: q.p, ...th, layer: dimLayer() });
}
register("DIMRADIUS", () => dimRad("radius"), { alias: ["DRA"] });
register("DIMDIAMETER", () => dimRad("diameter"), { alias: ["DDI"] });

register("DIMANGULAR", function* () {
  const a = yield* pickEnt("İlk çizgiyi seçin");
  const b = a.id && (yield* pickEnt("İkinci çizgiyi seçin"));
  const e1 = a.id && pieceAt(byId(a.id), a.p), e2 = b?.id && pieceAt(byId(b.id), b.p);
  if (!e1 || !e2 || e1.type !== "line" || e2.type !== "line") return log("İki çizgi seçin", "err");
  const X = segInter({ t: "line", a: e1.p1, b: e1.p2 }, { t: "line", a: e2.p1, b: e2.p2 }, true, true)[0];
  if (!X) return log("Bu iki çizgi paralel. Aralarındaki uzaklık için Akıllı Ölçü (DIM) ile ikisini de seçin", "err");
  // measure to the end point on the picked side, so the angle can follow the lines
  const leg = (e, p) => [e.p1, e.p2].sort((s, t) => dist(t, X) - dist(s, X)).find((q) => dot(sub(q, X), sub(p, X)) > 1e-9) || p;
  const p1 = leg(e1, a.p), p2 = leg(e2, b.p);
  const th = dimStyle();
  const q = yield P("Ölçü yayı konumu", { preview: (c) => [{ type: "dim", anno: true, kind: "angular", c: X, p1, p2, off: c, ...th }] });
  if (q.type === "point") addEnts({ type: "dim", anno: true, kind: "angular", c: X, p1, p2, off: q.p, ...th, layer: dimLayer() });
}, { alias: ["DAN"] });

register("LEADER", function* () {
  const pts = [];
  for (;;) {
    const r = yield P(pts.length ? "Sonraki nokta (Enter ile metne geç)" : "Ok başı noktası", { base: pts[pts.length - 1], preview: (c) => (pts.length ? [{ type: "leader", anno: true, pts: [...pts, c] }] : []) });
    if (r.type === "point") pts.push(r.p); else break;
  }
  if (pts.length < 2) return;
  const t = yield { kind: "text", msg: "Açıklama metni" };
  addEnts({ type: "leader", anno: true, pts, text: codes((t.s || "").split("|").join("\n")), ...dimStyle() });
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
  const show = (A, L) => log(`Alan = ${fmt(A)} mm², Çevre/Uzunluk = ${fmt(L)} mm`, "result");
  let sum = 0, mode = 0;
  for (;;) {
    const r = yield { kind: "entity", msg: mode ? `${mode > 0 ? "Eklenecek" : "Çıkarılacak"} kapalı nesne (toplam ${fmt(sum)} mm²)` : "Kapalı nesne seçin", options: opts("P:Noktalarla A:Ekle S:Çıkar") };
    if (r.type === "keyword" && r.key !== "P") { mode = r.key === "A" ? 1 : -1; continue; }
    let A, L;
    if (r.type === "keyword") {
      const pts = [];
      for (;;) { const p = yield* pickPoint("Köşe noktası (Enter ile bitir)", { base: pts[pts.length - 1], preview: (c) => (pts.length ? [{ type: "polyline", closed: true, pts: [...pts, c], ltype: "Dashed" }] : []) }); if (!Array.isArray(p)) break; pts.push(p); }
      if (pts.length < 3) return;
      const e = { type: "polyline", pts, closed: true }; [A, L] = [entArea(e), entLength(e)];
    } else if (r.type === "entity") { const e = byId(r.id); [A, L] = [entArea(e), entLength(e)]; } else return mode ? log(`Toplam alan = ${fmt(sum)} mm²`, "result") : undefined;
    show(A, L);
    if (!mode) return;
    sum += mode * A;
  }
}, { alias: ["AA", "ALAN"] });

register("ID", function* () {
  const p = yield* pickPoint("Nokta belirtin");
  if (Array.isArray(p)) log(`X = ${fmt(p[0])}  Y = ${fmt(p[1])}  Z = 0`, "result");
}, {});

register("LIST", function* () {
  const sel = yield* selectIds();
  if (!sel) return;
  const P = (p) => `(${fmt(p[0])}, ${fmt(p[1])})`;
  sel.ids.map(byId).forEach((e) => {
    const L = ["line", "polyline", "arc", "circle", "ellipse", "spline"].includes(e.type) ? `uzunluk=${fmt(entLength(e))}${isClosed(e) ? ` alan=${fmt(entArea(e))}` : ""}` : "";
    const x = { line: () => `${P(e.p1)} → ${P(e.p2)} açı=${fmt(deg(ang(e.p1, e.p2)), 3)}°`, circle: () => `merkez=${P(e.c)} r=${fmt(e.r)}`, arc: () => `merkez=${P(e.c)} r=${fmt(e.r)} ${fmt(deg(e.a0), 3)}°..${fmt(deg(e.a1), 3)}°`, ellipse: () => `merkez=${P(e.c)} yarı eksenler=${fmt(e.rx)}, ${fmt(e.ry)}`, polyline: () => `${e.pts.length} köşe${e.closed ? ", kapalı" : ""}`, spline: () => `${(e.pts || e.cv).length} ${e.cv ? "kontrol" : "uydurma"} noktası`, insert: () => `blok="${e.name}" yer=${P(e.p)} ölçek=${fmt(e.sx ?? 1)}, ${fmt(e.sy ?? 1)}`, text: () => `"${String(e.text).slice(0, 60)}" yükseklik=${fmt(e.h)}`, hatch: () => `desen=${e.pattern}`, viewport: () => `ölçek=1:${fmt(1 / e.scale, 3)}` }[e.type]?.() || "";
    log(`${e.type.toUpperCase()}  Katman: ${e.layer}  ${x}  ${L}`, "result");
  });
}, { alias: ["LI", "LISTE"] });

export const SKETCH_TYPES = ["line", "arc", "circle", "polyline", "ellipse", "spline"];
