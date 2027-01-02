// Screw threads by their standard names: metric, pipe (G, Rp, Rc, R, NPT), inch (UNC, UNF, UNEF, BSW, BSF), trapezoidal and Pg.
// Sizes: ISO 261 / ISO 2306, ISO 228-1, EN 10226, ASME B1.20.1, ASME B1.1, BS 84, ISO 2904, DIN 40430; drills as tool makers give them. Pure data.
//   { n: name, f: family, d: outer diameter, P: pitch, drill, a: angle of the profile, t: taper (1/16 or 0), hi / ho: depth of the inner / outer thread }
export const FAMILIES = {
  M: { l: "M (metrik, kaba)", a: 60 }, MF: { l: "M (metrik, ince)", a: 60 }, G: { l: "G (boru, silindirik)", a: 55 }, Rp: { l: "Rp (boru, silindirik iç)", a: 55, only: "in" }, Rc: { l: "Rc (boru, konik iç)", a: 55, t: 1 / 16, only: "in" }, R: { l: "R (boru, konik dış)", a: 55, t: 1 / 16, only: "out" }, NPT: { l: "NPT (boru, konik)", a: 60, t: 1 / 16 },
  UNC: { l: "UNC (inç, kaba)", a: 60 }, UNF: { l: "UNF (inç, ince)", a: 60 }, UNEF: { l: "UNEF (inç, çok ince)", a: 60 }, BSW: { l: "BSW (Whitworth)", a: 55 }, BSF: { l: "BSF (Whitworth, ince)", a: 55 }, Tr: { l: "Tr (trapez)", a: 30 }, Pg: { l: "Pg (kablo rakoru)", a: 80 },
};
// size, pitch, drill (metric) · size, outer diameter, threads per inch, drill · size, threads per inch, drill
const T = {
  M: "1.6 0.35 1.25|2 0.4 1.6|2.5 0.45 2.05|3 0.5 2.5|4 0.7 3.3|5 0.8 4.2|6 1 5|8 1.25 6.8|10 1.5 8.5|12 1.75 10.2|14 2 12|16 2 14|18 2.5 15.5|20 2.5 17.5|22 2.5 19.5|24 3 21|27 3 24|30 3.5 26.5|33 3.5 29.5|36 4 32|39 4 35|42 4.5 37.5|45 4.5 40.5|48 5 43|52 5 47|56 5.5 50.5|60 5.5 54.5|64 6 58",
  MF: "3 0.35|4 0.5|5 0.5|6 0.75|8 0.75|8 1|10 0.75|10 1|10 1.25|12 1|12 1.25|12 1.5|14 1.5|16 1|16 1.5|18 1.5|20 1|20 1.5|22 1.5|24 1.5|24 2|26 1.5|27 2|30 1.5|30 2|32 1.5|33 2|36 1.5|36 3|38 1.5|39 3|40 1.5|42 1.5|42 3|45 1.5|48 1.5|48 3|50 1.5|52 1.5|52 3|56 2|60 2|64 2|72 2|80 2|90 2|100 2",
  G: "1/16 7.723 28 6.8|1/8 9.728 28 8.8|1/4 13.157 19 11.8|3/8 16.662 19 15.25|1/2 20.955 14 19|5/8 22.911 14 21|3/4 26.441 14 24.5|7/8 30.201 14 28.25|1 33.249 11 30.75|1-1/8 37.897 11 35.5|1-1/4 41.91 11 39.5|1-3/8 44.323 11 41.7|1-1/2 47.803 11 45.25|1-3/4 53.746 11 51|2 59.614 11 57|2-1/4 65.71 11 63|2-1/2 75.184 11 72.5|2-3/4 81.534 11 79|3 87.884 11 85.3|3-1/2 100.33 11 97.7|4 113.03 11 110.5|5 138.43 11|6 163.83 11",
  Rp: "1/8 9.728 28 8.6|1/4 13.157 19 11.5|3/8 16.662 19 15|1/2 20.955 14 18.5|3/4 26.441 14 24|1 33.249 11 30.25|1-1/4 41.91 11 39|1-1/2 47.803 11 44.85|2 59.614 11 56.5",
  Rc: "1/8 9.728 28 8.3|1/4 13.157 19 11.1|3/8 16.662 19 14.5|1/2 20.955 14 18|3/4 26.441 14 23.5|1 33.249 11 29.75|1-1/4 41.91 11 38.25|1-1/2 47.803 11 44|2 59.614 11 55.5",
  R: "1/8 9.728 28|1/4 13.157 19|3/8 16.662 19|1/2 20.955 14|3/4 26.441 14|1 33.249 11|1-1/4 41.91 11|1-1/2 47.803 11|2 59.614 11",
  NPT: "1/16 7.938 27 6.15|1/8 10.287 27 8.4|1/4 13.716 18 11.1|3/8 17.145 18 14.3|1/2 21.336 14 17.9|3/4 26.67 14 23.2|1 33.401 11.5 29|1-1/4 42.164 11.5 37.7|1-1/2 48.26 11.5 44|2 60.325 11.5 56|2-1/2 73.025 8 66.7|3 88.9 8 82.55|4 114.3 8 107.95",
  UNC: "#1 64 1.55|#2 56 1.85|#3 48 2.1|#4 40 2.35|#5 40 2.65|#6 32 2.85|#8 32 3.5|#10 24 3.9|#12 24 4.5|1/4 20 5.1|5/16 18 6.6|3/8 16 8|7/16 14 9.4|1/2 13 10.8|9/16 12 12.2|5/8 11 13.5|3/4 10 16.5|7/8 9 19.5|1 8 22.25|1-1/8 7 25|1-1/4 7 28|1-3/8 6 30.75|1-1/2 6 34|1-3/4 5 39.5|2 4.5 45",
  UNF: "#0 80 1.2|#1 72 1.55|#2 64 1.85|#3 56 2.1|#4 48 2.4|#5 44 2.7|#6 40 2.95|#8 36 3.5|#10 32 4.1|#12 28 4.7|1/4 28 5.5|5/16 24 6.9|3/8 24 8.5|7/16 20 9.9|1/2 20 11.5|9/16 18 12.9|5/8 18 14.5|3/4 16 17.5|7/8 14 20.4|1 12 23.25|1-1/8 12 26.5|1-1/4 12 29.5|1-3/8 12 32.75|1-1/2 12 36",
  UNEF: "#12 32 4.8|1/4 32 5.7|5/16 32 7.25|3/8 32 8.85|7/16 28 10.35|1/2 28 11.8|9/16 24 13.4|5/8 24 15|11/16 24 16.6|3/4 20 18|13/16 20 19.6|7/8 20 21.15|15/16 20 22.7|1 20 24.3|1-1/16 18 25.8|1-1/8 18 27.35|1-1/4 18 30.55|1-5/16 18 32.1|1-3/8 18 33.7|1-7/16 18 35.3|1-1/2 18 36.9|1-9/16 18 38.55|1-5/8 18 40.1|1-11/16 18 41.6",
  BSW: "1/8 40 2.55|3/16 24 3.7|1/4 20 5.1|5/16 18 6.5|3/8 16 7.9|7/16 14 9.3|1/2 12 10.5|9/16 12 12.1|5/8 11 13.5|11/16 11 15|3/4 10 16.25|7/8 9 19.25|1 8 22|1-1/8 7 24.75|1-1/4 7 28|1-1/2 6 33.5|1-3/4 5 39|2 4.5 44.5",
  BSF: "3/16 32 4|7/32 28 4.6|1/4 26 5.3|9/32 26 6.1|5/16 22 6.8|3/8 20 8.3|7/16 18 9.7|1/2 16 11.1|9/16 16 12.7|5/8 14 14|11/16 14 15.5|3/4 12 16.75|7/8 11 19.75|1 10 22.75|1-1/8 9 25.5|1-1/4 9 28.5|1-3/8 8 31.5|1-1/2 8 34.5",
  Tr: "8 1.5|10 2|12 3|14 3|16 4|18 4|20 4|22 5|24 5|26 5|28 5|30 6|32 6|34 6|36 6|38 7|40 7|42 7|44 7|46 8|48 8|50 8|52 8|55 9|60 9|65 10|70 10|75 10|80 10|85 12|90 12|95 12|100 12",
  Pg: "7 12.5 20 11.3|9 15.2 18 13.9|11 18.6 18 17.3|13.5 20.4 18 19.1|16 22.5 18 21.2|21 28.3 16 26.8|29 37 16 35.5|36 47 16 45.5|42 54 16 52.5|48 59.3 16 57.8",
};
// Clearance holes: ISO 273 medium series, ASME B18.2.8 normal
const CLEAR = { M: { 1.6: 1.8, 2: 2.4, 2.5: 2.9, 3: 3.4, 4: 4.5, 5: 5.5, 6: 6.6, 8: 9, 10: 11, 12: 13.5, 14: 15.5, 16: 17.5, 18: 20, 20: 22, 22: 24, 24: 26, 27: 30, 30: 33, 33: 36, 36: 39, 39: 42, 42: 45, 45: 48, 48: 52, 52: 56, 56: 62, 60: 66, 64: 70 }, UN: { "#4": 3.3, "#5": 4, "#6": 4.3, "#8": 5, "#10": 5.6, "1/4": 7.1, "5/16": 8.7, "3/8": 10.3, "7/16": 11.9, "1/2": 14.3, "5/8": 17.5, "3/4": 20.6, "7/8": 23.8, 1: 27.8, "1 1/8": 31, "1 1/4": 34.1, "1 3/8": 38.1, "1 1/2": 41.3 } };
export const clearanceOf = (t) => (["M", "MF"].includes(t.f) ? CLEAR.M[t.d] : UN[t.f] ? CLEAR.UN[t.n.split("-")[0]] : 0) || 0;
const r4 = (x) => +x.toFixed(4), inch = (s) => (s[0] === "#" ? 0.06 + 0.013 * s.slice(1) : s.split("-").reduce((a, q) => { const [n, m = 1] = q.split("/"); return a + n / m; }, 0)) * 25.4;
// From the end of a tapered thread to its gauge plane, where it has its nominal diameter: EN 10226, ASME B1.20.1
const GAUGE = { R: { "1/8": 4, "1/4": 6, "3/8": 6.4, "1/2": 8.2, "3/4": 9.5, 1: 10.4, "1-1/4": 12.7, "1-1/2": 12.7, 2: 15.9 }, NPT: { "1/16": 4.064, "1/8": 4.102, "1/4": 5.786, "3/8": 6.096, "1/2": 8.128, "3/4": 8.611, 1: 10.16, "1-1/4": 10.668, "1-1/2": 10.668, 2: 11.074, "2-1/2": 17.323, 3: 19.456, 4: 21.438 } };
const play = (P) => (P < 2 ? 0.15 : P < 6 ? 0.25 : P < 14 ? 0.5 : 1); // crest clearance of trapezoidal threads, ISO 2904
const deep = (f, P) => (f === "Tr" ? [0.5 * P, 0.5 * P + play(P)] : f === "Pg" ? [0.48 * P, 0.48 * P] : f === "NPT" ? [0.8 * P, 0.8 * P] : FAMILIES[f].a === 55 ? [0.640327 * P, 0.640327 * P] : [0.541266 * P, 0.613434 * P]).map(r4);
const UN = { UNC: 1, UNF: 1, UNEF: 1 };
function one(f, n, d, P, drill, z) {
  const [hi, ho] = deep(f, P);
  return { n, f, d: r4(d), P: r4(P), drill: drill || +(["M", "MF", "Tr"].includes(f) ? d - P : d - 2 * hi + 0.15 * P).toFixed(2), a: FAMILIES[f].a, t: FAMILIES[f].t || 0, hi, ho, ...(GAUGE[f]?.[z] ? { g: GAUGE[f][z] } : {}) };
}
export const THREADS = Object.entries(T).flatMap(([f, s]) => s.split("|").map((row) => {
  const q = row.split(" "), z = q[0].replace("-", " ");
  if (["M", "MF", "Tr"].includes(f)) return one(f, `${f === "Tr" ? "Tr " : "M"}${q[0]}${f === "M" ? "" : `×${q[1]}`}`, +q[0], +q[1], +q[2]);
  if (UN[f]) return one(f, `${z}-${q[1]} ${f}`, inch(q[0]), 25.4 / q[1], +q[2]);
  if (["BSW", "BSF"].includes(f)) return one(f, `${f} ${z}`, inch(q[0]), 25.4 / q[1], +q[2]);
  return one(f, `${f} ${z}`, +q[1], 25.4 / q[2], +q[3], q[0]);
}));
const BY = new Map(THREADS.map((t) => [t.n, t]));
export const sizesOf = (f, inner = null) => THREADS.filter((t) => t.f === f && fits(t, inner));
const fits = (t, inner) => inner == null || !FAMILIES[t.f].only || FAMILIES[t.f].only === (inner ? "in" : "out");
export const familiesFor = (inner = null) => Object.keys(FAMILIES).filter((f) => fits({ f }, inner));

// A thread from what somebody writes: g3/8, G 3/8", 1/4-20 UNC, UNC 1/4, M10x1, tr20x4, Pg 13,5 … → a row as above, or null
export function threadOf(text) {
  const s = String(text || "").trim(); if (BY.has(s)) return BY.get(s);
  const u = s.toUpperCase().replace(/["”″'’]|INCH|INÇ/g, "").replace(/,/g, ".").replace(/[×*]/g, "X").replace(/\s+/g, " ").trim(); let m;
  if ((m = /^(M|TR) ?(\d+(?:\.\d+)?)(?: ?X ?(\d+(?:\.\d+)?))?$/.exec(u))) {
    const tr = m[1] === "TR", d = +m[2], own = THREADS.find((t) => t.f === (tr ? "Tr" : "M") && t.d === d), P = m[3] ? +m[3] : own?.P;
    if (!P || !(d > 0) || P >= d / 2) return null;
    return own && own.P === P ? own : BY.get(`${tr ? "Tr " : "M"}${d}×${P}`) || one(tr ? "Tr" : "MF", `${tr ? "Tr " : "M"}${d}×${P}`, d, P);
  }
  if ((m = /^PG ?(\d+(?:\.\d+)?)$/.exec(u))) return BY.get(`Pg ${+m[1]}`) || null;
  const SIZE = "(#?\\d+(?:[ -]\\d+\\/\\d+|\\/\\d+)?)", find = (f, z) => THREADS.find((t) => t.f === f && t.n.replace(/-[\d.]+ UN\w+$/, "").replace(/^[A-Z]\w* /i, "") === z.replace("-", " ")) || null;
  if ((m = new RegExp(`^(BSPT|BSPP|BSP|G|RP|RC|R|NPT|BSW|BSF|W) ?${SIZE}(?:-[\\d.]+)?$`).exec(u))) return find({ BSPP: "G", BSP: "G", RP: "Rp", RC: "Rc", BSPT: "Rc", W: "BSW" }[m[1]] || m[1], m[2]);
  if ((m = new RegExp(`^${SIZE}(?:[- ]?[\\d.]+)? ?(BSPT|BSPP|BSP|NPT|BSW|BSF)$`).exec(u))) return threadOf(`${m[2]} ${m[1]}`);
  if ((m = new RegExp(`^(UNC|UNF|UNEF) ?${SIZE}(?:-\\d+)?$`).exec(u))) return find(m[1], m[2]);
  if ((m = new RegExp(`^${SIZE}(?:-([\\d.]+))? ?(UNC|UNF|UNEF)$`).exec(u))) { const t = find(m[3], m[1]); return t && (!m[2] || t.n.includes(`-${+m[2]} `)) ? t : null; }
  return null;
}
// What a feature carries of its thread, so that the server needs no table
export const threadData = (name) => { const t = threadOf(name); return t ? { n: t.n, d: t.d, P: t.P, drill: t.drill, a: t.a, t: t.t, hi: t.hi, ho: t.ho, ...(t.g ? { g: t.g } : {}) } : null; };
// Whether a feature makes a thread
export const hasThread = (f) => !f.suppressed && (f.type === "thread" ? !f.params.prof : f.type === "stud" || (f.type === "hole" && f.params.kind === "tap" && !!threadOf(f.params.size)) || (f.type === "advhole" && [...(f.params.near || []), ...(f.params.far || [])].some((r) => r.k === "tap")));
export const coreOf = (t) => r4(t.d - 2 * t.hi);
// What a threading operation on a lathe takes from a named thread
export const threadOp = (t, inside) => ({ std: t.n, a: t.a, d: t.d, pitch: t.P, h: inside ? t.hi : t.ho, t: t.t || undefined, g: t.g });
// Points of line pieces that show a thread in space (t: a row of the server): its line along the wall, and rings of the outer diameter
export function threadLines(t) {
  const { o, dir: d, r, len } = t, a = Math.abs(d[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0], cross = (u, v) => [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], n = (v) => v.map((c) => c / Math.hypot(...v));
  const x = n(cross(d, a)), y = cross(d, x), at = (R, w, h) => o.map((c, i) => c + R * (Math.cos(w) * x[i] + Math.sin(w) * y[i]) + h * d[i]), out = [], turns = Math.max(1, Math.min(60, len / t.P)), N = Math.round(turns * 24), wall = r + (t.inner ? -1 : 1) * Math.max(0.01, 0.01 * r), way = t.left ? 1 : -1;
  for (let i = 0; i < N; i++) out.push(...at(wall, (way * i * Math.PI) / 12, (len * i) / N), ...at(wall, (way * (i + 1) * Math.PI) / 12, (len * (i + 1)) / N));
  const ring = (R, h) => { for (let i = 0; i < 48; i++) out.push(...at(R, (i * Math.PI) / 24, h), ...at(R, ((i + 1) * Math.PI) / 24, h)); };
  if (t.inner) ring(t.major / 2, -0.02); else ring(wall, len);
  return out;
}
// Whether a thread can be cut on a round face of this size
export const suits = (t, dia, inner) => familiesFor(inner).includes(t.f) && (inner ? dia < t.d && dia >= t.d - 3.2 * t.hi : dia <= t.d + 0.1 && dia >= t.d - t.ho);
// Threads that a round face can be made for, the likeliest first: a hole has the size of the drill or of the core, a shaft the outer size
export function matching(dia, inner) {
  const order = Object.keys(FAMILIES), off = (t) => (inner ? Math.min(Math.abs(dia - t.drill), Math.abs(dia - coreOf(t)) + 0.02) : Math.min(Math.abs(dia - t.d), dia < t.d ? Math.max(0, t.d - dia - 0.08 * t.P) + 0.02 : 99));
  return THREADS.filter((t) => fits(t, inner)).map((t) => ({ t, w: off(t) })).filter((q) => q.w <= Math.min(0.15, 0.03 * dia)).sort((p, q) => p.w - q.w > 0.011 ? 1 : q.w - p.w > 0.011 ? -1 : order.indexOf(p.t.f) - order.indexOf(q.t.f)).map((q) => q.t);
}
