// Reading and showing what the solver sent. Pure functions.
const bytes = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0)).buffer;
export const f32 = (s) => new Float32Array(bytes(s));
export const u32 = (s) => new Uint32Array(bytes(s));

export const FIELDS = {
  vm: ["Gerilme (von Mises)", "MPa"], fos: ["Emniyet katsayısı", ""], disp: ["Yer değiştirme", "mm"], ux: ["Yer değiştirme X", "mm"], uy: ["Yer değiştirme Y", "mm"], uz: ["Yer değiştirme Z", "mm"],
  s1: ["1. asal gerilme", "MPa"], s2: ["2. asal gerilme", "MPa"], s3: ["3. asal gerilme", "MPa"], sx: ["Normal gerilme X", "MPa"], sy: ["Normal gerilme Y", "MPa"], sz: ["Normal gerilme Z", "MPa"], sxy: ["Kayma gerilmesi XY", "MPa"], syz: ["Kayma gerilmesi YZ", "MPa"], sxz: ["Kayma gerilmesi XZ", "MPa"],
  strain: ["Eşdeğer uzama", ""], peeq: ["Kalıcı uzama", "mm/mm"], vmax: ["Süre boyunca en yüksek gerilme", "MPa"], press: ["Temas basıncı", "MPa"], rub: ["Sürtünme gerilmesi", "MPa"], temp: ["Sıcaklık", "°C"], flux: ["Isı akısı", "W/m²"], life: ["Ömür", "çevrim"], damage: ["Hasar oranı", ""], fsafe: ["Yorulma emniyeti", ""],
};
export const LOW_IS_BAD = new Set(["fos", "fsafe", "life"]);
const ORDER = Object.keys(FIELDS);

// The answer of the server as arrays; frames keep what changes from one to the next
export function read(raw) {
  const fields = Object.fromEntries(Object.entries(raw.fields || {}).map(([k, v]) => [k, f32(v)]));
  const r = { ...raw, pos: f32(raw.pos), tri: u32(raw.tri), rim: u32(raw.rim), lines: u32(raw.lines), body: raw.body ? new Uint8Array(bytes(raw.body)) : null, disp: raw.disp ? f32(raw.disp) : null, fields };
  for (const k of Object.keys(fields)) if (fields[k].every(Number.isNaN)) delete fields[k];
  r.frames = (raw.frames || []).map((f) => ({ ...f, disp: f.disp ? f32(f.disp) : null, fields: Object.fromEntries(Object.entries(f.fields || {}).map(([k, v]) => [k, f32(v)])) }));
  let a = [Infinity, Infinity, Infinity], b = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < r.pos.length; i++) { const k = i % 3; if (r.pos[i] < a[k]) a[k] = r.pos[i]; if (r.pos[i] > b[k]) b[k] = r.pos[i]; }
  r.size = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 1;
  return r;
}
// The frames follow each other (time, or growing load) instead of being shapes of their own
export const follows = (r) => r.frames.length > 1 && ["thermal", "drop", "static"].includes(r.type);
export const firstFrame = (r) => (r.type === "thermal" ? Math.max(0, r.frames.length - 1) : r.summary.full ?? 0);
export const dispOf = (r, frame) => r.frames[frame]?.disp || r.disp;
export function fieldsOf(r) {
  const has = new Set([...Object.keys(r.fields), ...(r.frames[0] ? Object.keys(r.frames[0].fields) : [])]);
  if (dispOf(r, 0)) ["disp", "ux", "uy", "uz"].forEach((k) => has.add(k));
  return ORDER.filter((k) => has.has(k));
}
export function valuesOfField(r, key, frame = 0) {
  if (["disp", "ux", "uy", "uz"].includes(key)) {
    const u = dispOf(r, frame), i = "xyz".indexOf(key[1]);
    if (!u) return null;
    const out = new Float32Array(u.length / 3);
    for (let n = 0; n < out.length; n++) out[n] = i >= 0 && key !== "disp" ? u[3 * n + i] : Math.hypot(u[3 * n], u[3 * n + 1], u[3 * n + 2]);
    return out;
  }
  return r.frames[frame]?.fields[key] || r.fields[key] || null;
}
export function reach(v) {
  let lo = Infinity, hi = -Infinity, i0 = 0, i1 = 0;
  for (let i = 0; i < v.length; i++) { if (v[i] < lo) { lo = v[i]; i0 = i; } if (v[i] > hi) { hi = v[i]; i1 = i; } }
  return lo > hi ? { lo: 0, hi: 0, i0: 0, i1: 0 } : { lo, hi, i0, i1 };
}
// The scale of the colours: { lo, hi, log } from the values, or what the user typed
export function scaleOf(r, key, frame, set = {}) {
  let { lo, hi } = reach(valuesOfField(r, key, frame) || [0]);
  if (r.frames[0]?.fields[key] || (follows(r) && r.frames[0].disp)) for (let k = 0; k < r.frames.length; k++) { const q = reach(valuesOfField(r, key, k) || [lo]); lo = Math.min(lo, q.lo); hi = Math.max(hi, q.hi); } // one scale for the whole time
  const log = key === "life" || key === "damage";
  if (LOW_IS_BAD.has(key) && key !== "life") hi = Math.min(hi, Math.max(lo * 1.001, 10));
  if (log) { lo = Math.max(lo, 1e-9); hi = Math.max(hi, lo * 1.001); }
  if (Number.isFinite(set.lo)) lo = set.lo;
  if (Number.isFinite(set.hi)) hi = set.hi;
  if (log) lo = Math.max(lo, 1e-9);
  if (!(hi > lo)) hi = lo + (Math.abs(lo) * 1e-3 || 1e-9);
  return { lo, hi, log };
}
export const part = (v, { lo, hi, log }) => (log ? (Math.log10(Math.max(v, 1e-30)) - Math.log10(lo)) / (Math.log10(hi) - Math.log10(lo)) : (v - lo) / (hi - lo));
export const at = (t, { lo, hi, log }) => (log ? 10 ** (Math.log10(lo) + t * (Math.log10(hi) - Math.log10(lo))) : lo + t * (hi - lo));

// Colours from low to high: the blue to red that analysis programs use, and one that reads the same for colour-blind eyes and in grey
const RAMPS = {
  classic: ["#2438b8", "#2a6df0", "#1fa5f5", "#1fd0d8", "#2fd896", "#6fdc4a", "#b9dc2c", "#f0d020", "#fba318", "#f36a14", "#dd2f12", "#a80f14"],
  even: ["#2b0a50", "#42287a", "#3e4a89", "#31688e", "#26828e", "#1f9e89", "#35b779", "#6ece58", "#a5db36", "#d2e21b", "#f3e61e", "#fdf38a"],
};
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
// n colours as [r, g, b], low first; turned round where low values are the bad ones
export function ramp(name, n, turned) {
  const R = (RAMPS[name] || RAMPS.classic).map(rgb), out = [];
  for (let i = 0; i < n; i++) { const t = (n > 1 ? i / (n - 1) : 0) * (R.length - 1), k = Math.min(R.length - 2, Math.floor(t)), q = t - k; out.push(R[k].map((v, j) => Math.round(v + (R[k + 1][j] - v) * q))); }
  return turned ? out.reverse() : out;
}
export function show(v, digits = 4) {
  if (v == null || Number.isNaN(v)) return "-";
  if (v === 0) return "0";
  const a = Math.abs(v);
  if (a >= 1e6 || a < 1e-3) return v.toExponential(2).replace(".", ",").replace("e+", "e");
  return String(+v.toPrecision(digits)).replace(".", ",");
}
export const shown = (key, v) => (["fos", "fsafe"].includes(key) && v >= 1e5 ? "∞" : key === "life" && v >= 1e12 ? "sonsuz" : show(v));
// How much the movement is enlarged so that it can be seen: a tenth of the model
export function autoScale(r, frame) {
  const all = follows(r) ? r.frames.map((f) => f.disp).filter(Boolean) : [dispOf(r, frame)].filter(Boolean);
  if (!all.length) return 0;
  let m = 0;
  for (const u of all) for (let i = 0; i < u.length; i += 3) m = Math.max(m, Math.hypot(u[i], u[i + 1], u[i + 2]));
  if (!(m > 0)) return 0;
  const k = (0.08 * r.size) / m, e = 10 ** Math.floor(Math.log10(k));
  return k <= 1 && (!r.frames.length || follows(r)) ? 1 : +([5, 2, 1].find((q) => q * e <= k) * e).toPrecision(2);
}
export function frameName(type, f, i) {
  if (type === "modal") return `${i + 1}. biçim: ${show(f.value)} Hz`;
  if (type === "buckling") return `${i + 1}. biçim: katsayı ${show(f.value)}`;
  if (type === "static") return f.value > 0 ? `yük: %${show(f.value * 100, 3)}` : "yük kaldırıldı";
  return `${show(f.value)} ${type === "drop" ? "ms" : "s"}`;
}
