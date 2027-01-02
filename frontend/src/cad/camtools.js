// The tools of CAM: their kinds, sizes, shape as a turned outline, cutting values, and the library. Pure functions.
// A tool: { id, n, k, name?, mat: carb|hss|coated|cer|cbn|pcd, the sizes of its kind, vc?, fz?, fn?, ap?, ae? }. Everything in mm and degrees.
import { threadOf as namedThread } from "./threads";
import { uid } from "./geom";

const R2 = (v, n = 2) => +v.toFixed(n), rad = (a) => (a * Math.PI) / 180, tan = (a) => Math.tan(rad(a));
export const mm = (v) => String(R2(+v || 0, 3)).replace(".", ",");
export const MAKES = [["carb", "Karbür"], ["coated", "Kaplamalı karbür"], ["hss", "HSS"], ["cer", "Seramik"], ["cbn", "CBN"], ["pcd", "Elmas (PCD)"]];

// ---------- sizes ----------
export const TOOL_FIELDS = {
  d: "Çap", rc: "Köşe radyüsü", z: "Ağız sayısı", l: "Kesme boyu", ang: "Uç açısı°", tip: "Uç düzlüğü", pitch: "Hatve", rows: "Diş sırası", lead: "Boşluk açısı°", w: "Genişlik",
  kr: "Yanaşma açısı°", taper: "Yan açı° (tek taraf)", dn: "Boyun çapı", ln: "Boyun sonu (uçtan)", ds: "Sap çapı", out: "Tutucudan çıkma", hd: "Tutucu çapı", hl: "Tutucu boyu", helix: "Helis açısı°", d1: "Ön uç çapı", l1: "Ön uç boyu",
  le: "Uç kenar boyu", kw: "Kater kesiti", dep: "En çok kanal derinliği", left: "Sol", b: "B açısı°",
};
const END = ["d", "z", "l", "helix"], HOLD = ["ln", "dn", "ds", "out", "hd", "hl"];
// l: name, g: group, as: what the paths take it for, f: sizes of the cutting part, on: more operations it does
export const GROUPS = [["mill", "Frezeler"], ["form", "Kanal, form ve alttan kesme frezeleri"], ["hole", "Delik takımları"], ["turn", "Torna takımları"]];
export const TOOL_KINDS = {
  flat: { l: "Parmak freze", g: "mill", f: END }, hog: { l: "Kaba parmak freze", g: "mill", as: "flat", f: END }, face: { l: "Alın freze", g: "mill", f: ["d", "z", "kr", "l"] },
  ball: { l: "Küresel freze", g: "mill", f: END }, bull: { l: "Köşe radyüslü freze", g: "mill", f: ["d", "rc", "z", "l", "helix"] }, hfeed: { l: "Yüksek ilerleme frezesi", g: "mill", as: "bull", f: ["d", "rc", "z", "l"] },
  taper: { l: "Konik freze", g: "mill", as: "form", on: ["rough", "pocket", "contour", "engrave"], f: ["d", "taper", "z", "l"] }, tball: { l: "Konik küresel freze", g: "mill", as: "form", on: ["rough", "contour", "engrave", "parallel", "waterline"], f: ["d", "taper", "z", "l"] },
  chamfer: { l: "Pah frezesi", g: "form", f: ["d", "ang", "tip", "z", "l"] }, vee: { l: "V kazıma ucu", g: "form", as: "chamfer", f: ["d", "ang", "tip", "z", "l"] }, round: { l: "Kenar yuvarlatma frezesi", g: "form", as: "round", on: ["chamfer"], f: ["d1", "rc", "z", "l"] },
  tslot: { l: "T-kanal frezesi", g: "form", as: "form", under: 1, on: ["under"], f: ["d", "w", "dn", "z", "l"] }, saw: { l: "Testere / disk freze", g: "form", as: "form", under: 1, on: ["under"], f: ["d", "w", "dn", "z", "l"] },
  dove: { l: "Kırlangıç kuyruğu frezesi", g: "form", as: "form", under: 1, on: ["under"], f: ["d", "ang", "w", "dn", "z", "l"] }, lolli: { l: "Lolipop (alttan kesme) freze", g: "form", as: "form", under: 1, on: ["under"], f: ["d", "dn", "z", "l"] },
  form: { l: "Özel form freze (kendi çiziminiz)", g: "form", as: "form", on: ["rough", "pocket", "contour", "engrave", "under"], f: ["z"], own: 1 }, tmill: { l: "Diş frezesi", g: "form", f: ["d", "pitch", "rows", "ang", "z", "l"] },
  drill: { l: "Matkap", g: "hole", f: ["d", "ang", "l"] }, idrill: { l: "Takma uçlu matkap (U-drill)", g: "hole", as: "drill", f: ["d", "z", "l"] }, sdrill: { l: "Kademeli matkap", g: "hole", as: "drill", f: ["d", "ang", "l1", "ds", "l"] }, center: { l: "Punta matkabı (A tipi)", g: "hole", as: "spot", f: ["d", "d1", "l1", "ang", "l"] },
  probe: { l: "Ölçme probu (tastır)", g: "hole", f: ["d", "l"] }, spot: { l: "NC punta matkabı", g: "hole", f: ["d", "ang", "l"] }, csink: { l: "Konik havşa", g: "hole", as: "spot", f: ["d", "ang", "tip", "z", "l"] }, cbore: { l: "Silindirik havşa", g: "hole", as: "drill", f: ["d", "z", "l"] },
  tap: { l: "Kılavuz", g: "hole", f: ["d", "pitch", "l", "left"] }, ftap: { l: "Ovalama kılavuzu", g: "hole", as: "tap", f: ["d", "pitch", "l", "left"] }, ream: { l: "Rayba", g: "hole", f: ["d", "z", "l"] }, bore: { l: "Delik işleme barası", g: "hole", f: ["d", "rc", "l"] },
  tod: { l: "Dış kater", g: "turn", turn: 1, f: ["ang", "rc", "lead", "le", "kw", "b"], ins: 1 }, tid: { l: "İç kater (delik barası)", g: "turn", turn: 1, f: ["ang", "rc", "lead", "d", "out", "b"], ins: 1 }, groove: { l: "Kanal / kesme kateri", g: "turn", turn: 1, f: ["w", "rc", "dep", "b"] },
  cutoff: { l: "Kesme kalemi (kopartma)", g: "turn", turn: 1, as: "groove", f: ["w", "rc", "dep", "kw", "b"] }, gin: { l: "İç kanal kateri", g: "turn", turn: 1, as: "groove", f: ["w", "rc", "dep", "d", "b"] }, gface: { l: "Alın kanal kateri", g: "turn", turn: 1, f: ["w", "rc", "dep", "b"] }, thread: { l: "Diş kateri", g: "turn", turn: 1, f: ["pitch", "ang", "b"] },
};
export const holdFields = (t) => (TOOL_KINDS[t.k]?.turn ? [] : HOLD.filter((f) => !TOOL_KINDS[t.k]?.f.includes(f)));
export const kindOf = (t) => TOOL_KINDS[t?.k]?.as || t?.k;
// ISO letters of turning inserts: [name, point angle, usual clearance beside the cutting edge]
export const INSERTS = { C: ["C  80° eşkenar", 80, 5], W: ["W  80° üçgen (6 kenar)", 80, 5], D: ["D  55° eşkenar", 55, 3], V: ["V  35° eşkenar", 35, 3], T: ["T  60° üçgen", 60, 1], S: ["S  90° kare", 90, -15], K: ["K  55° paralelkenar", 55, 3], R: ["R  yuvarlak", 0, 0], X: ["Başka", null, null] };
export const RAKES = [35, 55, 60, 80, 90];

// ---------- shape ----------
const arc = (cx, cz, r, a0, a1, n = 14) => Array.from({ length: n + 1 }, (_, i) => { const u = rad(a0 + ((a1 - a0) * i) / n); return [cx + r * Math.cos(u), cz + r * Math.sin(u)]; });
// Corners of an outline [{ d, z, r }] rounded with their radius → [[radius, height]]
export function outline(pts) {
  const P = (pts || []).map((p) => [Math.max(0, +p.d || 0) / 2, +p.z || 0, Math.max(0, +p.r || 0)]), out = [];
  P.forEach((p, i) => {
    const a = P[i - 1], b = P[i + 1];
    if (!a || !b || !p[2]) return out.push([p[0], p[1]]);
    const u = [a[0] - p[0], a[1] - p[1]], v = [b[0] - p[0], b[1] - p[1]], lu = Math.hypot(...u), lv = Math.hypot(...v);
    const cos = (u[0] * v[0] + u[1] * v[1]) / (lu * lv || 1), half = Math.acos(Math.max(-1, Math.min(1, cos))) / 2;
    if (!lu || !lv || half < 0.02 || half > Math.PI / 2 - 0.01) return out.push([p[0], p[1]]);
    const cut = Math.min(p[2] / Math.tan(half), lu, lv), r = cut * Math.tan(half), s = [p[0] + (u[0] / lu) * cut, p[1] + (u[1] / lu) * cut], e = [p[0] + (v[0] / lv) * cut, p[1] + (v[1] / lv) * cut];
    const m = [u[0] / lu + v[0] / lv, u[1] / lu + v[1] / lv], k = Math.hypot(r, cut) / Math.hypot(...m), c = [p[0] + m[0] * k, p[1] + m[1] * k];
    const a0 = Math.atan2(s[1] - c[1], s[0] - c[0]); let da = Math.atan2(e[1] - c[1], e[0] - c[0]) - a0; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    for (let q = 0; q <= 12; q++) out.push([Math.max(0, c[0] + r * Math.cos(a0 + (da * q) / 12)), c[1] + r * Math.sin(a0 + (da * q) / 12)]);
  });
  return out;
}
export const NEW_FORM = [{ d: 0, z: 0 }, { d: 8, z: 0, r: 1 }, { d: 8, z: 6 }, { d: 14, z: 9 }, { d: 14, z: 20 }];
// The cutting part turned around its axis, from the middle of the tip upwards: [[radius, height]]
export function cutting(t) {
  const R = Math.max(0.01, +t.d || 1) / 2, L = Math.max(+t.l || 0, 0.1), rc = Math.min(R, Math.max(0, +t.rc || 0)), tip = Math.min(R, Math.max(0, +t.tip || 0) / 2), cone = (a, r0 = 0, r1 = R) => (r1 - r0) / tan(Math.min(179.9, Math.max(1, +a || 118)) / 2), rn = Math.min(R, Math.max(0.05, (+t.dn || +t.d * 0.4 || 1) / 2)), up = (z) => Math.max(L, z);
  switch (t.k) {
    case "face": { const a = +t.kr || 90, h = Math.min(L, 6); return a < 89.5 ? [[0, 0], [R, 0], [R + h / tan(a), h], [R + h / tan(a), up(h)]] : [[0, 0], [R, 0], [R, L]]; }
    case "ball": return [...arc(0, R, R, -90, 0), [R, up(R)]];
    case "bull": case "hfeed": return [[0, 0], ...arc(R - rc, rc, rc, -90, 0), [R, up(rc)]];
    case "taper": return [[0, 0], [R, 0], [R + L * tan(+t.taper || 0), L]];
    case "tball": { const a = Math.max(0, +t.taper || 0), P = arc(0, R, R, -90, -a), [r, z] = P[P.length - 1]; return [...P, [r + Math.max(0, L - z) * tan(a), up(z)]]; }
    case "chamfer": case "vee": case "csink": { const h = cone(t.ang || 90, tip); return [[0, 0], [tip, 0], [R, h], [R, up(h)]]; }
    case "round": { const r1 = Math.max(0, +t.d1 || 0) / 2, r = Math.max(0.05, +t.rc || 1); return [[0, 0], ...arc(r1 + r, 0, r, 180, 90), [r1 + r, up(r)]]; }
    case "tslot": case "saw": { const w = Math.max(0.1, +t.w || 3); return [[0, 0], [R, 0], [R, w], [rn, w], [rn, up(w)]]; }
    case "dove": { const w = Math.max(0.1, +t.w || 3), r = Math.max(0.05, R - w / tan(+t.ang || 60)), n = Math.min(rn, r); return [[0, 0], [R, 0], [r, w], [n, w], [n, up(w)]]; }
    case "lolli": { const a = 90 - (Math.asin(Math.min(1, rn / R)) * 180) / Math.PI; return [...arc(0, R, R, -90, a, 24), [rn, up(2 * R)]]; }
    case "probe": return [...arc(0, R, R, -90, 60, 20), [R / 2, up(2 * R)]];
    case "form": return outline(t.pts || NEW_FORM);
    case "drill": case "spot": { const h = cone(t.ang || (t.k === "spot" ? 90 : 118)); return [[0, 0], [R, h], [R, up(h)]]; }
    case "sdrill": { const h = cone(t.ang), l1 = Math.max(h, +t.l1 || L / 2), r2 = Math.max(R, (+t.ds || +t.d * 1.4) / 2); return [[0, 0], [R, h], [R, l1], [r2, l1 + (r2 - R)], [r2, up(l1 + r2 - R)]]; }
    case "center": { const r1 = Math.min(R, Math.max(0.1, +t.d1 || R / 1.25) / 2), h = cone(118, 0, r1), l1 = Math.max(h, +t.l1 || 2.5 * r1), k = l1 + cone(t.ang || 60, r1); return [[0, 0], [r1, h], [r1, l1], [R, k], [R, up(k)]]; }
    case "tap": case "ftap": { const r = Math.max(0.05, (t.d - 1.0825 * (t.pitch || 1)) / 2 - 0.05); return [[0, 0], [r, 0], [r, L]]; } // a thread is not in the model: as slim as its core
    case "tmill": { const r = Math.max(0.1, R - 0.6 * (t.pitch || 1)); return [[0, 0], [r, 0], [r, L]]; }
    default: return [[0, 0], [R, 0], [R, L]];
  }
}
export const widest = (t) => Math.max(...cutting(t).map((p) => p[0]));
// What follows above the cutting part, as cylinders [radius, from, to]; sizes that were left empty are guessed for the picture
export function holding(t) {
  const P = cutting(t), top = P[P.length - 1], L = top[1], r = widest(t), arbor = ["face", "saw"].includes(t.k), ds = Math.max(0.1, +t.ds && t.k !== "sdrill" ? +t.ds : arbor ? Math.max(16, r) : TOOL_KINDS[t.k]?.under ? Math.max(6, 2 * top[0]) : Math.max(2 * top[0], t.k === "center" ? 0 : 3)) / 2;
  const ln = Math.max(L, +t.ln || 0), out = Math.max(ln, +t.out || (arbor ? L + 5 : L * 1.4 + 6)), hd = (+t.hd || Math.max(25, ds * 5)) / 2, hl = +t.hl || Math.max(35, hd * 1.6), S = [];
  if (ln > L + 1e-6) S.push([(+t.dn || 2 * top[0] - 0.2) / 2, L, ln]);
  if (out > ln + 1e-6) S.push([ds, ln, out]);
  S.push([hd, out, out + hl]);
  return S;
}
// How the tool goes to the server: the kind of path it makes, and its shape where that is not plain
export function sentTool(t) {
  const D = TOOL_KINDS[t.k] || {}, k = kindOf(t), q = { ...t, k }, P = () => cutting(t).map((p) => p.map((v) => R2(v, 5)));
  delete q.pts;
  if (k === "form" || k === "round" || (t.k === "face" && (+t.kr || 90) < 89.5)) Object.assign(q, { k: k === "round" ? k : "form", shape: P(), tipd: t.k === "form" ? undefined : t.d, d: R2(2 * widest(t), 5), ...(D.under ? { under: 1 } : {}) });
  if (["idrill", "cbore"].includes(t.k)) q.ang = 179.9;
  if (t.k === "center") { const c = cutting(t); q.ang = +t.ang || 60; q.pil = R2(c[2][1] - c[2][0] / tan(q.ang / 2), 4); }
  if (t.k === "csink") q.pil = R2(-(+t.tip || 0) / 2 / tan((+t.ang || 90) / 2), 4);
  if (!D.turn && t.k !== "probe") q[+t.out > 0 ? "rest" : "near"] = holding(t).map((p) => p.map((v) => R2(v, 4)));
  return q;
}
// What is wrong with the sizes of a tool, in words, or null
export function faulty(t) {
  const D = TOOL_KINDS[t.k], v = (f) => +t[f];
  if (!D) return "Takım türü bilinmiyor";
  for (const f of D.f) if (["d", "w", "l", "pitch", "rc", "d1", "dn"].includes(f) && t[f] !== undefined && !(v(f) >= 0)) return `${TOOL_FIELDS[f]} eksi olamaz`;
  if (D.f.includes("d") && t.k !== "tid" && t.k !== "gin" && !(v("d") > 0)) return "Çap sıfırdan büyük olmalı";
  if (["w"].some((f) => D.f.includes(f) && !(v(f) > 0))) return "Genişlik sıfırdan büyük olmalı";
  if (D.f.includes("rc") && D.f.includes("d") && !["tid", "gin", "bore"].includes(t.k) && v("rc") > v("d") / 2 + 1e-9) return "Köşe radyüsü yarıçaptan büyük olamaz";
  if (D.under && v("dn") >= v("d")) return "Boyun çapı takım çapından küçük olmalı";
  if (t.k === "dove" && v("d") / 2 - v("w") / tan(v("ang") || 60) < 0.2) return "Bu açı ve yükseklikte kırlangıcın üstü kapanıyor; çapı büyütün veya yüksekliği azaltın";
  if (+t.out > 0 && +t.l > 0 && +t.out < +t.l) return "Tutucudan çıkma, kesme boyundan kısa olamaz";
  if (t.k === "form") {
    const P = t.pts || NEW_FORM;
    if (P.length < 3) return "Form için en az üç nokta gerekli";
    if (+P[0].d !== 0 || +P[0].z !== 0) return "İlk nokta takımın ucunda, çap 0 ve yükseklik 0 olmalı";
    for (let i = 1; i < P.length; i++) if (+P[i].z < +P[i - 1].z - 1e-9) return `${i + 1}. nokta bir öncekinden aşağıda; noktalar uçtan yukarı doğru gitmeli`;
    if (!(Math.max(...P.map((p) => +p.d)) > 0)) return "Çap sıfırdan büyük olmalı";
  }
  return null;
}

// ---------- names ----------
export function toolName(t) {
  if (!t) return "Takım seçilmedi";
  if (t.name) return t.name;
  const k = TOOL_KINDS[t.k]?.l || t.k;
  if (t.th && (t.k === "tap" || t.k === "ftap")) { const q = namedThread(t.th); if (q && Math.abs(q.d - t.d) < 0.01 && Math.abs(q.P - t.pitch) < 2e-3) return `${k} ${t.th}${t.left ? " sol" : ""}`; }
  if (t.k === "tap" || t.k === "ftap") return `${k} M${mm(t.d)}×${mm(t.pitch || 1)}${t.left ? " sol" : ""}`;
  if (t.k === "tod" || t.k === "tid") return t.ins === "R" ? `${k} yuvarlak uç Ø${mm(2 * (t.rc || 0))}` : `${k} ${t.ins && t.ins !== "X" ? `${t.ins} ` : ""}${t.ang}° R${mm(t.rc || 0)}`;
  if (["groove", "cutoff", "gin", "gface"].includes(t.k)) return `${k} ${mm(t.w || 3)} mm`;
  if (t.k === "thread") return `${k} ${t.ang || 60}° P${mm(t.pitch || 1.5)}`;
  if (t.k === "form") return `${k} Ø${mm(2 * widest(t))}`;
  if (t.k === "round") return `${k} R${mm(t.rc || 1)}`;
  const more = { bull: ` R${mm(t.rc || 0)}`, hfeed: ` R${mm(t.rc || 0)}`, chamfer: ` ${t.ang}°`, vee: ` ${t.ang}°`, spot: ` ${t.ang}°`, csink: ` ${t.ang}°`, dove: ` ${t.ang || 60}°`, taper: ` ${mm(t.taper)}°`, tball: ` ${mm(t.taper)}°`, tslot: `×${mm(t.w)}`, saw: `×${mm(t.w)}`, tmill: ` P${mm(t.pitch)}${t.ang && +t.ang !== 60 ? ` ${t.ang}°` : ""}` }[t.k] || (t.k === "face" && +t.kr && +t.kr < 90 ? ` ${t.kr}°` : "");
  return `${k} Ø${mm(t.d)}${more}${t.made ? (+t.ln > 0 ? ` boyunlu ${mm(t.ln)} mm` : ` uzun ${mm(t.out)} mm`) : ""}`;
}

// ---------- library ----------
export const COARSE = { 3: 0.5, 4: 0.7, 5: 0.8, 6: 1, 8: 1.25, 10: 1.5, 12: 1.75, 14: 2, 16: 2, 18: 2.5, 20: 2.5, 22: 2.5, 24: 3, 27: 3, 30: 3.5 };
const FINE = { 8: 1, 10: 1, 12: 1.5, 14: 1.5, 16: 1.5, 18: 1.5, 20: 1.5, 24: 2 }, THREADS = [...Object.entries(COARSE), ...Object.entries(FINE)];
const mill = (k, d, o = {}) => ({ k, d, z: d < 3 ? 2 : d < 12 ? 3 : 4, l: R2(Math.max(d * 2.5, 3), 1), mat: "carb", ...o });
const hole = (k, d, o = {}) => ({ k, d, l: R2(Math.max(20, d * 6), 1), mat: "hss", ...o });
export const LIBRARY = [
  ...[6, 4, 2].map((d) => ({ k: "probe", d, l: d * 6 + 14, mat: "carb" })),
  mill("face", 50, { z: 5, l: 40 }), mill("face", 80, { z: 6, l: 40 }), mill("face", 40, { z: 4, l: 40 }), mill("face", 63, { z: 6, l: 40 }), mill("face", 100, { z: 8, l: 45 }), mill("face", 125, { z: 10, l: 50 }), mill("face", 50, { z: 5, kr: 45, l: 40 }), mill("face", 80, { z: 6, kr: 45, l: 40 }),
  ...[1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 16, 20, 0.5, 2.5, 7, 9, 14, 18, 25, 32].map((d) => mill("flat", d)),
  ...[2, 3, 4, 6, 8, 10, 12, 1, 5, 16, 20].map((d) => mill("ball", d, { z: 2 })), mill("bull", 10, { rc: 1 }), mill("bull", 16, { rc: 2 }), ...[[4, 0.5], [6, 0.5], [6, 1], [8, 0.5], [8, 1], [10, 0.5], [12, 0.5], [12, 1], [12, 2], [16, 1], [20, 1], [20, 3]].map(([d, rc]) => mill("bull", d, { rc })),
  ...[6, 8, 10, 12, 16, 20, 25].map((d) => mill("hog", d, { z: 4 })), ...[[8, 1], [12, 1.5], [16, 2], [20, 2], [25, 2.5], [32, 3]].map(([d, rc]) => mill("hfeed", d, { rc, l: 1.5 * rc, z: d < 20 ? 3 : 4 })),
  ...[[1, 1], [2, 1], [3, 2], [3, 3], [4, 5], [6, 3]].map(([d, taper]) => mill("taper", d, { taper, l: R2(d * 5, 1) })), ...[[1, 1], [2, 2], [3, 3], [4, 3], [6, 3]].map(([d, taper]) => mill("tball", d, { taper, z: 2, l: R2(d * 6, 1) })),
  { k: "spot", d: 10, ang: 90, l: 20, mat: "hss" }, mill("chamfer", 10, { ang: 90, tip: 0, l: 5 }), mill("chamfer", 6, { ang: 90, tip: 0, l: 3 }), mill("chamfer", 16, { ang: 90, tip: 4, l: 8 }), mill("chamfer", 12, { ang: 60, tip: 0, l: 11 }), mill("chamfer", 12, { ang: 120, tip: 0, l: 4 }),
  mill("vee", 6, { ang: 60, tip: 0.1, z: 1, l: 6 }), mill("vee", 6, { ang: 30, tip: 0.1, z: 1, l: 12 }), mill("vee", 6, { ang: 90, tip: 0.1, z: 1, l: 4 }), ...[1, 2, 3, 4, 5, 6].map((rc) => ({ k: "round", d1: 4, rc, d: 4 + 2 * rc, z: 3, l: rc + 4, mat: "carb" })),
  ...[[12.5, 6, 5], [16, 8, 7], [18, 8, 8], [21, 9, 10], [25, 11, 12], [32, 14, 15], [40, 18, 19]].map(([d, w, dn]) => mill("tslot", d, { w, dn, z: 6, l: R2(w * 2.4, 1) })), ...[[50, 1], [50, 2], [63, 1.6], [63, 3], [80, 2], [100, 3]].map(([d, w]) => mill("saw", d, { w, dn: 22, z: 20, l: 20 })),
  ...[[16, 60, 4], [20, 60, 5], [25, 60, 6.3], [16, 45, 4], [20, 45, 5]].map(([d, ang, w]) => mill("dove", d, { ang, w, dn: R2(d * 0.4, 1), z: 6, l: R2(w * 2.5, 1) })), ...[[4, 2], [6, 3], [8, 4], [10, 5], [12, 6], [16, 8]].map(([d, dn]) => mill("lolli", d, { dn, z: 4, l: d * 3 })),
  mill("tmill", 6, { pitch: 1.25, rows: 1 }), mill("tmill", 4.8, { pitch: 1, rows: 1 }), mill("tmill", 8, { pitch: 1.5, rows: 1 }), mill("tmill", 10, { pitch: 1.5, rows: 10, l: 15 }), mill("tmill", 12, { pitch: 2, rows: 10, l: 20 }), mill("tmill", 16, { pitch: 2, rows: 12, l: 24 }),
  ...[1, 2, 2.5, 3, 3.3, 4, 4.2, 5, 6, 6.8, 7, 8, 8.5, 9, 10, 10.2, 11, 12, 13, 14, 16, 17.5, 18, 20].map((d) => hole("drill", d, { ang: 118 })), ...[5, 6, 6.8, 8, 8.5, 10, 10.2, 12, 14, 16].map((d) => hole("drill", d, { ang: 140, mat: "carb", l: R2(d * 5, 1) })),
  ...[16, 18, 20, 22, 25, 28, 30, 35, 40, 50].map((d) => hole("idrill", d, { z: 2, mat: "carb", l: d * 3 })), ...[[3.3, 4.5, 11.4], [4.2, 5.5, 13.6], [5, 6.6, 16.5], [6.8, 9, 21], [8.5, 11, 25.5], [10.2, 13.5, 30]].map(([d, ds, l1]) => hole("sdrill", d, { ds, l1, ang: 118, l: R2(l1 * 2, 1) })),
  ...[[1, 3.15], [1.6, 4], [2, 5], [2.5, 6.3], [3.15, 8], [4, 10], [5, 12.5]].map(([d1, d]) => ({ k: "center", d, d1, l1: R2(d1 * 1.25, 2), ang: 60, l: R2(d * 1.4, 1), mat: "hss" })), ...[6, 8, 12, 16].map((d) => ({ k: "spot", d, ang: 90, l: 2 * d, mat: "carb" })), { k: "spot", d: 10, ang: 120, l: 20, mat: "carb" }, { k: "spot", d: 10, ang: 142, l: 20, mat: "carb" },
  ...[[6.3, 1.5], [8.3, 2], [10.4, 2.5], [12.4, 2.8], [16.5, 3.2], [20.5, 3.5], [25, 3.8], [31, 4.2]].map(([d, tip]) => ({ k: "csink", d, tip, ang: 90, z: 3, l: R2(d * 0.7, 1), mat: "hss" })), ...[6.5, 8, 10, 11, 15, 18, 20, 26].map((d) => ({ k: "cbore", d, z: 3, l: R2(d * 1.5, 1), mat: "hss" })),
  ...THREADS.map(([d, pitch]) => hole("tap", +d, { pitch, l: R2(d * 2.5, 1) })), ...[3, 4, 5, 6, 8, 10, 12].map((d) => hole("ftap", d, { pitch: COARSE[d], l: R2(d * 2.5, 1) })), ...[3, 4, 5, 6, 8, 10, 12, 14, 16, 18, 20].map((d) => hole("ream", d, { z: 6, l: d * 4 })), ...[20, 25, 32, 40, 50].map((d) => ({ k: "bore", d, rc: 0.4, l: d * 3, mat: "carb" })),
  ...["G 1/8", "G 1/4", "G 3/8", "G 1/2", "G 3/4", "Rc 1/8", "Rc 1/4", "Rc 3/8", "Rc 1/2", "NPT 1/8", "NPT 1/4", "NPT 3/8", "NPT 1/2", "1/4-20 UNC", "5/16-18 UNC", "3/8-16 UNC", "1/2-13 UNC", "1/4-28 UNF", "3/8-24 UNF", "1/2-20 UNF"].map(namedThread).map((t) => ({ k: "tap", d: R2(t.d, 3), pitch: t.P, th: t.n, a: t.a, ...(t.t ? { t: t.t } : {}), l: R2(Math.max(20, t.d * 2.5), 1), mat: "hss" })),
  { k: "tod", rc: 0.8, ang: 80, lead: 5, ins: "C", le: 12, kw: "25x25", mat: "carb" }, { k: "tod", rc: 0.4, ang: 35, lead: 3, ins: "V", le: 16, kw: "25x25", mat: "carb" },
  ...[["C", 80, 5, 1.2, 12], ["C", 80, 5, 0.4, 12], ["W", 80, 5, 0.8, 8], ["D", 55, 3, 0.4, 15], ["D", 55, 3, 0.8, 15], ["V", 35, 3, 0.8, 16], ["T", 60, 1, 0.8, 16], ["S", 90, -15, 0.8, 12], ["R", 0, 0, 4, 8], ["R", 0, 0, 6, 12]].map(([ins, ang, lead, rc, le]) => ({ k: "tod", ins, ang, lead, rc, le, kw: "25x25", mat: "carb" })),
  { k: "tid", rc: 0.4, ang: 55, lead: 3, ins: "D", d: 8, mat: "carb" }, ...[["C", 80, 5, 0.4, 12], ["C", 80, 5, 0.8, 20], ["D", 55, 3, 0.4, 16], ["T", 60, 1, 0.4, 10], ["W", 80, 5, 0.8, 25], ["V", 35, 3, 0.4, 20]].map(([ins, ang, lead, rc, d]) => ({ k: "tid", ins, ang, lead, rc, d, out: d * 4, mat: "carb" })),
  { k: "groove", w: 3, rc: 0.2, dep: 15, mat: "carb" }, ...[[2, 17], [3, 26], [4, 40], [5, 60]].map(([w, dep]) => ({ k: "cutoff", w, rc: 0.2, dep, mat: "carb" })), ...[[1.5, 0.1, 8], [2, 0.2, 12], [2.5, 0.2, 12], [4, 0.4, 18], [5, 0.4, 20], [6, 0.4, 22]].map(([w, rc, dep]) => ({ k: "groove", w, rc, dep, mat: "carb" })), ...[[2, 12], [3, 16], [4, 25]].map(([w, d]) => ({ k: "gin", w, rc: 0.2, dep: w * 1.5, d, mat: "carb" })), ...[3, 4, 6].map((w) => ({ k: "gface", w, rc: 0.2, dep: 12, mat: "carb" })),
  { k: "thread", pitch: 1.5, ang: 60, mat: "carb" }, { k: "thread", pitch: 1, ang: 60, mat: "carb" }, { k: "thread", pitch: 2, ang: 60, mat: "carb" }, { k: "thread", pitch: 3, ang: 60, mat: "carb" }, { k: "thread", pitch: 1.3368, ang: 55, mat: "carb" }, { k: "thread", pitch: 1.8143, ang: 55, mat: "carb" }, { k: "thread", pitch: 2.3091, ang: 55, mat: "carb" }, { k: "thread", pitch: 4, ang: 30, mat: "carb" }, { k: "form", z: 3, mat: "carb", pts: NEW_FORM },
];
// A new tool of a kind to start designing from
export const freshTool = (k) => { const L = LIBRARY.filter((q) => q.k === k), t = L.find((q) => +q.d === 10) || L[Math.floor(L.length / 2)] || { k, d: 10, l: 25, mat: "carb" }, { name, ...q } = t; return { ...q, ...(q.pts ? { pts: q.pts.map((p) => ({ ...p })) } : {}) }; };
export const nextNo = (tools) => { const used = new Set(tools.map((q) => q.n)); let n = 1; while (used.has(n)) n++; return n; };
export const newTool = (tools, t) => ({ ...t, id: uid("tl"), n: nextNo(tools) });
