// What the analyses know about each material. Typical values at room temperature, for a first estimate; a drawing can hold
// its own values (doc.matprops), which win.
import { MATERIALS } from "./featuredefs";

// E, sy, su, sc MPa · el: elongation at break % · alpha 1e-6/K · k W/mK · cp J/kgK · sn: [cycles, stress amplitude MPa] for a load that turns around fully
const M = (E, nu, sy, su, alpha, k, cp, sn, more) => ({ E, nu, sy, su, alpha, k, cp, ...(sn ? { sn } : {}), ...more });
export const MECH = {
  "Çelik": M(210000, 0.3, 235, 360, 12, 50, 460, [[1e3, 324], [1e6, 180]], { el: 26 }),
  "S355 çelik": M(210000, 0.3, 355, 490, 12, 50, 460, [[1e3, 441], [1e6, 245]], { el: 22 }),
  "C45 çelik": M(210000, 0.3, 340, 620, 11.5, 48, 470, [[1e3, 558], [1e6, 310]], { el: 16 }),
  "42CrMo4 (ıslah)": M(210000, 0.3, 750, 1000, 11.5, 43, 470, [[1e3, 900], [1e6, 500]], { el: 11 }),
  "Paslanmaz çelik": M(193000, 0.29, 205, 515, 17.3, 16, 500, [[1e3, 463], [1e6, 240]], { el: 45 }),
  "Dökme demir": M(110000, 0.26, 0, 250, 11, 48, 500, [[1e3, 225], [1e6, 100]], { sc: 840, brittle: 1 }),
  "Alüminyum": M(69000, 0.33, 276, 310, 23.6, 167, 896, [[1e3, 279], [5e8, 97]], { el: 12 }),
  "Alüminyum 7075-T6": M(71700, 0.33, 503, 572, 23.4, 130, 960, [[1e3, 515], [5e8, 159]], { el: 11 }),
  "Pirinç": M(97000, 0.34, 200, 380, 20.5, 115, 380, [[1e3, 342], [1e8, 130]], { el: 25 }),
  "Bakır": M(117000, 0.34, 200, 250, 17, 390, 385, [[1e3, 225], [1e8, 90]], { el: 30 }),
  "Titanyum": M(103000, 0.37, 275, 345, 8.6, 16.4, 523, [[1e3, 310], [1e7, 170]], { el: 20 }),
  "Ti-6Al-4V": M(113800, 0.34, 880, 950, 8.6, 6.7, 526, [[1e3, 855], [1e7, 500]], { el: 10 }),
  "POM": M(2800, 0.37, 65, 65, 110, 0.31, 1470),
  "Naylon (PA)": M(2700, 0.39, 70, 75, 85, 0.25, 1700, null, { el: 50 }),
  "ABS": M(2200, 0.37, 42, 43, 90, 0.18, 1400, null, { el: 20 }),
  "PLA": M(3400, 0.36, 55, 58, 68, 0.13, 1800, null, { el: 4 }),
  "Beton": M(30000, 0.2, 0, 2.6, 10, 1.7, 900, null, { sc: 30, brittle: 1 }),
};
export const PROPS = [
  ["rho", "Yoğunluk", "g/cm³"], ["E", "Elastisite modülü", "MPa"], ["nu", "Poisson oranı", ""], ["sy", "Akma dayanımı", "MPa"], ["su", "Çekme dayanımı", "MPa"], ["el", "Kopma uzaması", "%"], ["sc", "Basma dayanımı (gevrek)", "MPa"],
  ["alpha", "Isıl genleşme", "1e-6/K"], ["k", "Isı iletkenliği", "W/mK"], ["cp", "Özgül ısı", "J/kgK"],
];
export const materialNames = (doc) => [...Object.keys(MATERIALS), ...Object.keys(doc?.matprops || {}).filter((n) => !(n in MATERIALS))];
// Everything known about a material, or null
export function material(doc, name) {
  const own = doc?.matprops?.[name];
  if (!own && !(name in MATERIALS)) return null;
  return { rho: MATERIALS[name], ...MECH[name], ...own };
}
export const densityOf = (doc, name) => material(doc, name)?.rho;
// "1000 324; 1e6 180" ↔ the points of the fatigue curve; null when they can not be read
export const snText = (sn) => (sn || []).map(([n, s]) => `${n >= 1e5 ? n.toExponential().replace("e+", "e") : n} ${s}`).join("; ");
export function readSn(t) {
  if (!t.trim()) return [];
  const L = t.split(/[;\n]/).filter((q) => q.trim()).map((q) => q.trim().split(/\s+/).map((v) => +v.replace(",", ".")));
  if (L.length < 2 || L.some((q) => q.length !== 2 || !(q[0] >= 1) || !(q[1] > 0))) return null;
  L.sort((a, b) => a[0] - b[0]);
  return L.every((q, i) => !i || (q[0] > L[i - 1][0] && q[1] < L[i - 1][1])) ? L : null;
}
// "0 235; 2 300; 15 360" ↔ lasting strain in % and the stress that belongs to it; kept as fractions. [] when empty, null when unreadable
export const curveText = (c) => (c || []).map(([p, s]) => `${+(p * 100).toPrecision(6)} ${s}`).join("; ");
export function readCurve(t) {
  if (!t.trim()) return [];
  const L = t.split(/[;\n]/).filter((q) => q.trim()).map((q) => q.trim().split(/\s+/).map((v) => +v.replace(",", ".")));
  if (L.length < 2 || L.some((q) => q.length !== 2 || !(q[0] >= 0) || !(q[1] > 0)) || L[0][0] !== 0) return null;
  return L.every((q, i) => !i || (q[0] > L[i - 1][0] && q[1] >= L[i - 1][1])) ? L.map(([p, s]) => [p / 100, s]) : null;
}
export function setMaterial(doc, name, patch) {
  return { ...doc, matprops: { ...doc.matprops, [name]: { ...(doc.matprops?.[name] || {}), ...patch } } };
}
