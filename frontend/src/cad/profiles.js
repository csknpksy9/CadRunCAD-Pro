// Ready sections (steel and aluminium profiles) and sections of the user's own.
//   prof = { k: family, s: size } | { k: "own", id } (doc.profs[id] = { name, curves }) | { k: "sketch", id: sketch }
// A section is a list of curves around (0, 0), the middle of its outer size, with y up. Sizes in mm.
import { add, ang, dist, polar, TAU } from "./geom";
import { nurbsPoint } from "./nurbs";
import { sketchData } from "./solid";
import { sketchOf } from "./spaces";

// size: h, b, web, flange, root radius [, toe radius]; for angles only root and toe radius
const TABLE = {
  IPE: "80:80,46,3.8,5.2,5 100:100,55,4.1,5.7,7 120:120,64,4.4,6.3,7 140:140,73,4.7,6.9,7 160:160,82,5,7.4,9 180:180,91,5.3,8,9 200:200,100,5.6,8.5,12 220:220,110,5.9,9.2,12 240:240,120,6.2,9.8,15 270:270,135,6.6,10.2,15 300:300,150,7.1,10.7,15 330:330,160,7.5,11.5,18 360:360,170,8,12.7,18 400:400,180,8.6,13.5,21 450:450,190,9.4,14.6,21 500:500,200,10.2,16,21 550:550,210,11.1,17.2,24 600:600,220,12,19,24",
  HEA: "100:96,100,5,8,12 120:114,120,5,8,12 140:133,140,5.5,8.5,12 160:152,160,6,9,15 180:171,180,6,9.5,15 200:190,200,6.5,10,18 220:210,220,7,11,18 240:230,240,7.5,12,21 260:250,260,7.5,12.5,24 280:270,280,8,13,24 300:290,300,8.5,14,27 320:310,300,9,15.5,27 340:330,300,9.5,16.5,27 360:350,300,10,17.5,27 400:390,300,11,19,27 450:440,300,11.5,21,27 500:490,300,12,23,27 550:540,300,12.5,24,27 600:590,300,13,25,27 650:640,300,13.5,26,27 700:690,300,14.5,27,27 800:790,300,15,28,30 900:890,300,16,30,30 1000:990,300,16.5,31,30",
  HEB: "100:100,100,6,10,12 120:120,120,6.5,11,12 140:140,140,7,12,12 160:160,160,8,13,15 180:180,180,8.5,14,15 200:200,200,9,15,18 220:220,220,9.5,16,18 240:240,240,10,17,21 260:260,260,10,17.5,24 280:280,280,10.5,18,24 300:300,300,11,19,27 320:320,300,11.5,20.5,27 340:340,300,12,21.5,27 360:360,300,12.5,22.5,27 400:400,300,13.5,24,27 450:450,300,14,26,27 500:500,300,14.5,28,27 550:550,300,15,29,27 600:600,300,15.5,30,27 650:650,300,16,31,27 700:700,300,17,32,27 800:800,300,17.5,33,30 900:900,300,18.5,35,30 1000:1000,300,19,36,30",
  HEM: "100:120,106,12,20,12 120:140,126,12.5,21,12 140:160,146,13,22,12 160:180,166,14,23,15 180:200,186,14.5,24,15 200:220,206,15,25,18 220:240,226,15.5,26,18 240:270,248,18,32,21 260:290,268,18,32.5,24 280:310,288,18.5,33,24 300:340,310,21,39,27 320:359,309,21,40,27 340:377,309,21,40,27 360:395,308,21,40,27 400:432,307,21,40,27 450:478,307,21,40,27 500:524,306,21,40,27 550:572,306,21,40,27 600:620,305,21,40,27 650:668,305,21,40,27 700:716,304,21,40,27 800:814,303,21,40,30 900:910,302,21,40,30 1000:1008,302,21,40,30",
  UPN: "50:50,38,5,7,7,4 65:65,42,5.5,7.5,8,4 80:80,45,6,8,8,4 100:100,50,6,8.5,9,5 120:120,55,7,9,9,5 140:140,60,7,10,10,5 160:160,65,7.5,10.5,11,6 180:180,70,8,11,11,6 200:200,75,8.5,11.5,12,6 220:220,80,9,12.5,13,7 240:240,85,9.5,13,13,7 260:260,90,10,14,14,7 280:280,95,10,15,15,8 300:300,100,10,16,16,8 320:320,100,14,17.5,18,9 350:350,100,14,16,16,8 380:380,102,13.5,16,16,8 400:400,110,14,18,18,9",
  UPE: "80:80,50,4,7,10 100:100,55,4.5,7.5,10 120:120,60,5,8,12 140:140,65,5,9,12 160:160,70,5.5,9.5,12 180:180,75,5.5,10.5,12 200:200,80,6,11,13 220:220,85,6.5,12,13 240:240,90,7,12.5,15 270:270,95,7.5,13.5,15 300:300,100,9.5,15,15 330:330,105,11,16,18 360:360,110,12,17,18 400:400,115,13.5,18,18",
  L: "20x20x3:3.5,2 25x25x3:3.5,2 25x25x4:3.5,2 30x30x3:5,2.5 30x30x4:5,2.5 35x35x4:5,2.5 40x40x4:6,3 40x40x5:6,3 45x45x4.5:7,3.5 50x50x4:7,3.5 50x50x5:7,3.5 50x50x6:7,3.5 60x60x5:8,4 60x60x6:8,4 60x60x8:8,4 65x65x7:9,4.5 70x70x6:9,4.5 70x70x7:9,4.5 75x75x6:10,5 75x75x8:10,5 80x80x8:10,5 80x80x10:10,5 90x90x7:11,5.5 90x90x8:11,5.5 90x90x9:11,5.5 90x90x10:11,5.5 100x100x8:12,6 100x100x10:12,6 100x100x12:12,6 110x110x10:13,6.5 110x110x12:13,6.5 120x120x10:13,6.5 120x120x11:13,6.5 120x120x12:13,6.5 120x120x13:13,6.5 120x120x15:13,6.5 130x130x12:14,7 150x150x10:16,8 150x150x12:16,8 150x150x14:16,8 150x150x15:16,8 150x150x18:16,8 160x160x14:17,8.5 160x160x15:17,8.5 160x160x16:17,8.5 160x160x17:17,8.5 180x180x13:18,9 180x180x14:18,9 180x180x15:18,9 180x180x16:18,9 180x180x17:18,9 180x180x18:18,9 180x180x19:18,9 180x180x20:18,9 200x200x15:18,9 200x200x16:18,9 200x200x17:18,9 200x200x18:18,9 200x200x19:18,9 200x200x20:18,9 200x200x21:18,9 200x200x22:18,9 200x200x23:18,9 200x200x24:18,9 200x200x25:18,9 200x200x26:18,9 250x250x20:18,9 250x250x21:18,9 250x250x22:18,9 250x250x23:18,9 250x250x24:18,9 250x250x25:18,9 250x250x26:18,9 250x250x27:18,9 250x250x28:18,9 250x250x35:18,9 120x80x8:11,5.5 120x80x10:11,5.5 120x80x12:11,5.5 150x75x9:12,6 150x75x10:12,6 150x75x11:12,6 150x75x12:12,6 150x90x10:12,6 150x90x11:12,6 150x100x10:12,6 150x100x12:12,6 150x100x14:12,6 200x100x10:15,7.5 200x100x12:15,7.5 200x100x14:15,7.5",
};
const box = (list) => list.split(" ").flatMap((q) => { const [a, t] = q.split(":"); return t.split(",").map((x) => `${a}x${x}`); });
export const FAMILIES = [
  { k: "SHS", l: "Kutu profil (kare)", std: "EN 10219", form: "Kenar x et", sizes: box("20x20:1.5,2 25x25:1.5,2,2.5 30x30:1.5,2,2.5,3 40x40:2,2.5,3,4 50x50:2,2.5,3,4,5 60x60:2,2.5,3,4,5,6 70x70:3,4,5 80x80:3,4,5,6 90x90:3,4,5,6 100x100:3,4,5,6,8 120x120:4,5,6,8,10 140x140:4,5,6,8,10 150x150:4,5,6,8,10 160x160:5,6,8,10 180x180:5,6,8,10 200x200:5,6,8,10,12 250x250:6,8,10,12 300x300:6,8,10,12") },
  { k: "RHS", l: "Kutu profil (dikdörtgen)", std: "EN 10219", form: "Yükseklik x genişlik x et", sizes: box("30x20:1.5,2 40x20:1.5,2,2.5 50x30:2,2.5,3 60x40:2,2.5,3,4 80x40:2,3,4,5 90x50:3,4,5 100x50:3,4,5,6 100x60:3,4,5,6 120x60:3,4,5,6,8 120x80:3,4,5,6,8 140x80:4,5,6,8 150x100:4,5,6,8,10 160x80:4,5,6,8,10 180x100:4,5,6,8,10 200x100:4,5,6,8,10 200x120:5,6,8,10 250x150:5,6,8,10,12 300x150:6,8,10,12 300x200:6,8,10,12") },
  { k: "CHS", l: "Boru", std: "EN 10220", form: "Dış çap x et", sizes: box("21.3:2,2.6 26.9:2,2.6 33.7:2.6,3.2 42.4:2.6,3.2 48.3:2.6,3.2,4 60.3:2.9,3.2,4,5 76.1:2.9,3.2,4,5 88.9:3.2,4,5,6.3 101.6:3.6,4,5,6.3 114.3:3.6,4,5,6.3 139.7:4,5,6.3,8 168.3:4.5,5,6.3,8 219.1:5,6.3,8,10 273:5,6.3,8,10 323.9:5.6,6.3,8,10") },
  { k: "L", l: "Köşebent", std: "EN 10056-1", form: "Kol x kol x et" }, { k: "IPE", l: "IPE", std: "EN 10365" }, { k: "HEA", l: "HEA", std: "EN 10365" }, { k: "HEB", l: "HEB", std: "EN 10365" }, { k: "HEM", l: "HEM", std: "EN 10365" },
  { k: "UPN", l: "U profil (UPN)", std: "EN 10365" }, { k: "UPE", l: "U profil (UPE)", std: "EN 10365" },
  { k: "FLAT", l: "Lama", std: "EN 10058", form: "Genişlik x kalınlık", sizes: box("20:3,4,5 25:3,4,5 30:3,4,5,6,8 40:4,5,6,8,10 50:5,6,8,10,12 60:5,6,8,10,12 80:6,8,10,12,15 100:6,8,10,12,15,20 120:8,10,12,15,20 150:10,12,15,20") },
  { k: "SQ", l: "Kare dolu", std: "EN 10059", form: "Kenar", sizes: "8 10 12 14 16 18 20 25 30 35 40 50 60 80 100".split(" ") },
  { k: "RD", l: "Yuvarlak dolu", std: "EN 10060", form: "Çap", sizes: "8 10 12 14 16 18 20 22 25 28 30 35 40 50 60 80 100".split(" ") },
  { k: "SIGMA", l: "Sigma profil (yaklaşık)", std: "Üreticiye göre değişir", sizes: ["20x20 kanal 6", "30x30 kanal 8", "40x40 kanal 8", "45x45 kanal 10"] },
];
const known = Object.fromEntries(Object.entries(TABLE).map(([k, t]) => [k, new Map(t.split(" ").map((q) => { const [s, v] = q.split(":"); return [s, v.split(",").map(Number)]; }))]));
export const familyOf = (k) => FAMILIES.find((f) => f.k === k);
export const sizesOf = (k) => familyOf(k)?.sizes || (known[k] ? [...known[k].keys()] : []);
// The measures of a rolled section: [height, width, web, flange, root radius]
export const measuresOf = (k, s) => known[k]?.get(s);
// Families whose size can be typed in: every measure is in the size itself
export const anySize = (k) => !!familyOf(k)?.form;
const nums = (s) => String(s).replace(/,/g, ".").split(/[x×*\s]+/i).filter(Boolean).map(Number);
const COUNT = { SHS: [2, 3], RHS: [3], CHS: [2], L: [3], FLAT: [2], SQ: [1], RD: [1] };
// A typed size in the way the tables write it, or null
export function readSize(k, raw) {
  const s = String(raw).trim();
  if (sizesOf(k).includes(s)) return s;
  if (!anySize(k)) return null;
  const v = nums(s), n = v.length;
  if (!COUNT[k].includes(n) || v.some((x) => !(x > 0))) return null;
  const q = k === "SHS" ? (n === 2 ? [v[0], v[0], v[1]] : v) : v, t = q[q.length - 1];
  if ((["SHS", "RHS"].includes(k) && 2 * t >= Math.min(q[0], q[1])) || (k === "CHS" && 2 * t >= q[0]) || (k === "L" && t >= Math.min(q[0], q[1])) || (k === "SHS" && q[0] !== q[1])) return null;
  return q.join("x");
}

// ---------- outlines ----------
// A closed outline from corners [x, y, radius?]: lines, and an arc where a corner is round
export function outline(P, id = "s") {
  const n = P.length, cut = P.map((p, i) => {
    const a = P[(i + n - 1) % n], b = P[(i + 1) % n], r = p[2] || 0;
    if (!r) return { a: p, b: p };
    const u = [(a[0] - p[0]) / dist(a, p), (a[1] - p[1]) / dist(a, p)], v = [(b[0] - p[0]) / dist(b, p), (b[1] - p[1]) / dist(b, p)], half = Math.acos(Math.max(-1, Math.min(1, u[0] * v[0] + u[1] * v[1]))) / 2, t = r / Math.tan(half), m = [u[0] + v[0], u[1] + v[1]], L = Math.hypot(...m), k = r / Math.sin(half);
    const c = [p[0] + (m[0] / L) * k, p[1] + (m[1] / L) * k], from = [p[0] + u[0] * t, p[1] + u[1] * t], to = [p[0] + v[0] * t, p[1] + v[1] * t], left = u[0] * v[1] - u[1] * v[0] < 0, [q, w] = left ? [from, to] : [to, from];
    return { a: from, b: to, arc: { id: `${id}r${i}`, t: "arc", c, r, a0: ang(c, q), a1: ang(c, w) } };
  });
  return cut.flatMap((c, i) => { const next = cut[(i + 1) % n]; return [...(c.arc ? [c.arc] : []), ...(dist(c.b, next.a) > 1e-6 ? [{ id: `${id}${i}`, t: "line", p1: [c.b[0], c.b[1]], p2: [next.a[0], next.a[1]] }] : [])]; });
}
const rect = (h, b, r, id) => { const x = b / 2, y = h / 2; return outline([[-x, -y, r], [x, -y, r], [x, y, r], [-x, y, r]], id); };
const circle = (r, id) => ({ id, t: "circle", c: [0, 0], r });
// Cold formed box: outside radius by thickness, as EN 10219-2 gives it for calculation
const bend = (t) => (t <= 6 ? 2 : t <= 10 ? 2.5 : 3) * t;
const hollow = (h, b, t) => { const r = Math.min(bend(t), Math.min(h, b) / 2 - 1e-3); return [...rect(h, b, r, "o"), ...rect(h - 2 * t, b - 2 * t, Math.max(0, r - t), "i")]; };
const beam = ([h, b, tw, tf, r]) => { const x = b / 2, y = h / 2, w = tw / 2; return outline([[-x, -y], [x, -y], [x, tf - y], [w, tf - y, r], [w, y - tf, r], [x, y - tf], [x, y], [-x, y], [-x, y - tf], [-w, y - tf, r], [-w, tf - y, r], [-x, tf - y]]); };
// A channel; the flanges of UPN get thinner outward: 8% up to 300, 5% above, with the flange thickness given in between
const channel = ([h, b, tw, tf, r1, r2], taper) => {
  const slope = !taper ? 0 : h <= 300 ? 0.08 : 0.05, at = h <= 300 ? b / 2 : (b - tw) / 2, y = h / 2, x0 = -b / 2, toe = tf - slope * (b - at), root = tf + slope * (b - at - tw);
  const end = taper ? toe : tf, web = taper ? root : tf, out = [b / 2, end - y, taper ? r2 : 0], up = [b / 2, y - end, taper ? r2 : 0];
  return outline([[x0, -y], [b / 2, -y], out, [x0 + tw, web - y, r1], [x0 + tw, y - web, r1], up, [b / 2, y], [x0, y]]);
};
const angle = (h, b, t, r1, r2) => { const x = -b / 2, y = -h / 2; return outline([[x, y], [-x, y], [-x, y + t, r2], [x + t, y + t, r1], [x + t, -y, r2], [x, -y]]); };
// Slotted aluminium: makers differ in the inside, so this is close but no maker's drawing
const SLOT = { 20: [6, 1.8, 11, 6, 2.5, 1.5], 30: [8, 2.2, 16.5, 9, 3.4, 2], 40: [8, 4.5, 20, 12.2, 3.4, 2.5], 45: [10, 4.5, 20, 14.3, 4.25, 3] }; // opening, lip, width inside, depth, bore radius, corner radius
const sigma = (s) => {
  const a = nums(s)[0], [w, lip, wide, deep, bore, r] = SLOT[a], h = a / 2, side = [[-h, -h, r], [-w / 2, -h], [-w / 2, lip - h], [-wide / 2, lip - h], [-wide / 2, lip - h + (deep - lip) * 0.35], [-w / 2, deep - h], [w / 2, deep - h], [wide / 2, lip - h + (deep - lip) * 0.35], [wide / 2, lip - h], [w / 2, lip - h], [w / 2, -h]];
  return [...outline([0, 1, 2, 3].flatMap((k) => side.map(([x, y, q]) => { const c = [1, 0, -1, 0][k], d = [0, 1, 0, -1][k]; return [x * c - y * d, x * d + y * c, q]; }))), circle(bore, "bore")];
};
const made = new Map();
export function ready(k, s) {
  const key = `${k} ${s}`;
  if (!made.has(key)) made.set(key, (() => {
    const v = nums(s), q = known[k]?.get(s);
    switch (k) {
      case "SHS": case "RHS": return hollow(...v);
      case "CHS": return [circle(v[0] / 2, "o"), circle(v[0] / 2 - v[1], "i")];
      case "L": { const near = q || (known.L.get([...known.L.keys()].find((x) => { const [a, b] = nums(x); return a === v[0] && b === v[1]; }) || "")) || [Math.min(v[2], 18), Math.min(v[2], 18) / 2]; return angle(v[0], v[1], v[2], near[0], Math.min(near[1], v[2] - 1e-3)); }
      case "FLAT": return rect(v[0], v[1], 0, "s");
      case "SQ": return rect(v[0], v[0], 0, "s");
      case "RD": return [circle(v[0] / 2, "o")];
      case "UPN": return channel(q, true);
      case "UPE": return channel(q, false);
      case "SIGMA": return sigma(s);
      default: return q ? beam(q) : [];
    }
  })());
  return made.get(key);
}

// ---------- sections in use ----------
const sweep = (a, b) => ((((b - a) % TAU) + TAU) % TAU) || TAU;
const freePoints = (c) => {
  const n = 73, along = (f) => Array.from({ length: n }, (_, i) => f(i / (n - 1)));
  if (c.t === "nurbs") { const a = c.kn[c.deg], b = c.kn[c.cv.length]; return along((s) => nurbsPoint(c, a + (b - a) * s)); }
  const t0 = c.t0 ?? 0, w = c.t0 == null ? TAU : sweep(c.t0, c.t1), co = Math.cos(c.rot), si = Math.sin(c.rot);
  return along((s) => { const x = c.rx * Math.cos(t0 + w * s), y = c.ry * Math.sin(t0 + w * s); return [c.c[0] + x * co - y * si, c.c[1] + x * si + y * co]; });
};
const pointsOf = (c) => (c.t === "line" ? [c.p1, c.p2] : c.pts ? c.pts : ["nurbs", "ellipse"].includes(c.t) ? freePoints(c) : Array.from({ length: 73 }, (_, i) => polar(c.c, c.r, c.t === "circle" ? (i / 72) * TAU : c.a0 + sweep(c.a0, c.a1) * (i / 72))));
export const extent = (curves) => { const P = curves.flatMap(pointsOf), of = (k, f) => f(...P.map((p) => p[k])); return [of(0, Math.min), of(1, Math.min), of(0, Math.max), of(1, Math.max)]; };
export const linesOf = (curves) => curves.map(pointsOf);
// Area inside, holes taken off: every curve runs along the edge of its outline, so sum ring by ring
export function areaOf(curves) {
  const left = curves.map(pointsOf), rings = [];
  while (left.length) { let ring = left.shift(); for (let i; dist(ring[0], ring[ring.length - 1]) > 1e-6 && (i = left.findIndex((l) => [l[0], l[l.length - 1]].some((p) => dist(p, ring[ring.length - 1]) < 1e-5))) >= 0;) { const l = left.splice(i, 1)[0]; ring = [...ring, ...(dist(l[0], ring[ring.length - 1]) < 1e-5 ? l : [...l].reverse()).slice(1)]; } rings.push(ring); }
  const A = rings.map((R) => Math.abs(R.reduce((s, p, i) => { const q = R[(i + 1) % R.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0)) / 2).sort((a, b) => b - a);
  return A.length ? A[0] - A.slice(1).reduce((s, a) => s + a, 0) : 0;
}
const SHORT = { SHS: "Kutu ", RHS: "Kutu ", CHS: "Boru Ø", FLAT: "Lama ", SQ: "Kare ", RD: "Mil Ø", SIGMA: "Sigma " };
export function profName(prof, doc) {
  if (!prof) return "Seçilmedi";
  if (prof.k === "own") return doc.profs?.[prof.id]?.name || "?";
  if (prof.k === "sketch") return doc.features.find((f) => f.id === prof.id)?.name || "?";
  return SHORT[prof.k] ? SHORT[prof.k] + prof.s : `${prof.k} ${prof.s}`;
}
export const curvesOfProf = (prof, doc) => (!prof ? [] : prof.k === "own" ? doc.profs?.[prof.id]?.curves || [] : prof.k === "sketch" ? sketchData(sketchOf(doc, prof.id)?.params.ents || []).curves : ready(prof.k, prof.s));
// Curves moved so that the middle of their outer size is at (0, 0)
export function centred(curves) {
  const [a, b, c, d] = extent(curves), m = [-(a + c) / 2, -(b + d) / 2], go = (p) => [p[0] + m[0], p[1] + m[1]];
  return curves.map(({ id, ...q }, i) => ({ id: `s${i}`, ...q, ...(q.p1 ? { p1: go(q.p1), p2: go(q.p2) } : {}), ...(q.c ? { c: go(q.c) } : {}), ...(q.pts ? { pts: q.pts.map(go) } : {}), ...(q.cv ? { cv: q.cv.map(go) } : {}) }));
}

// ---------- the user's own library, kept in this browser as well as in the drawings that use it ----------
const KEY = "ocad.profiles";
export function library() { try { const l = JSON.parse(localStorage.getItem(KEY) || "[]"); return Array.isArray(l) ? l.filter((p) => p?.id && p.name && Array.isArray(p.curves)) : []; } catch (e) { return []; } }
const save = (l) => { try { localStorage.setItem(KEY, JSON.stringify(l)); return true; } catch (e) { return false; } };
export const keepProfile = (p) => save([...library().filter((q) => q.id !== p.id && q.name !== p.name), p]);
export const forgetProfile = (id) => save(library().filter((q) => q.id !== id));
const turned = (a) => Math.PI - a;
export const mirrored = (curves) => curves.map((q) => { const m = (p) => [-p[0], p[1]]; return { ...q, ...(q.p1 ? { p1: m(q.p1), p2: m(q.p2) } : {}), ...(q.c ? { c: m(q.c) } : {}), ...(q.t === "arc" ? { a0: turned(q.a1), a1: turned(q.a0) } : {}), ...(q.t === "ellipse" ? { rot: Math.PI - q.rot, ...(q.t0 == null ? {} : { t0: -q.t1, t1: -q.t0 }) } : {}), ...(q.pts ? { pts: q.pts.map(m) } : {}), ...(q.cv ? { cv: q.cv.map(m) } : {}) }; });
// The section as shapes of a drawing, with its middle at a point
export const asShapes = (curves, at, base) => centred(curves).map((c) => {
  const go = (p) => add(p, at), e = { ...base(), type: c.t };
  if (c.t === "line") return { ...e, p1: go(c.p1), p2: go(c.p2) };
  if (c.t === "nurbs") return { ...e, type: "spline", deg: c.deg, cv: c.cv.map(go), kn: c.kn, ...(c.w ? { w: c.w } : {}) };
  if (c.t === "ellipse") return { ...e, c: go(c.c), rx: c.rx, ry: c.ry, rot: c.rot, ...(c.t0 == null ? {} : { t0: c.t0, t1: c.t1 }) };
  return { ...e, c: go(c.c), r: c.r, ...(c.t === "arc" ? { a0: c.a0, a1: c.a1 } : {}) };
});
// What the server needs to know of the section of a member
export const sectionFor = (p, doc) => { const c = curvesOfProf(p.prof, doc); return { name: profName(p.prof, doc), curves: p.mirror ? mirrored(c) : c }; };
