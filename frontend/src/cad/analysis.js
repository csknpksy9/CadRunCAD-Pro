// How the results of looking at a model are coloured. An analysis is
//   { kind, o: what was set, data: from the server, rows: [{ text, p?, refs?, pts?, bad? }], note?, mark: place shown }
// Pure functions; the commands are in commandsEval.js and the legend in AnalysisBar.jsx.
const RAMP = [[0, [214, 39, 40]], [0.25, [255, 152, 0]], [0.5, [240, 225, 60]], [0.75, [60, 180, 90]], [1, [40, 110, 220]]];
const SIGNED = [[0, [40, 110, 230]], [0.5, [205, 210, 218]], [1, [220, 50, 47]]];
const hex = (c) => `#${c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
const along = (ramp, t) => {
  const i = Math.max(1, ramp.findIndex(([x]) => x >= t)), [a, p] = ramp[i - 1], [b, q] = ramp[i], k = Math.max(0, Math.min(1, (t - a) / (b - a)));
  return hex(p.map((v, j) => v + (q[j] - v) * k));
};
export const GOOD = "#2fb36a", NEEDS = "#f2c230", BAD = "#e0433c", LOW = "#e040fb";

const nice = (v) => (v === 0 ? 0 : +v.toPrecision(3));
const all = (a) => a.data.bodies.flatMap((b) => b.values);
// Least and greatest value, leaving out the two hundredths at the end that a sharp tip would use up
export function spread(L, cut = 0) {
  const s = [...L].sort((p, q) => p - q), k = Math.floor(s.length * cut);
  return s.length ? [s[k], s[s.length - 1 - k]] : [0, 1];
}

export const LOOKS = {
  thickness: {
    title: "Et kalınlığı", unit: "mm", set: [["min", "En az"], ["hi", "Skala sonu"]],
    init: (d) => ({ min: 0, hi: nice(spread(d.bodies.flatMap((b) => b.values), 0.1)[1]) }),
    range: (a) => [0, a.o.hi || 1], color: (a, v) => (v < a.o.min ? LOW : along(RAMP, v / (a.o.hi || 1))),
    legend: (a) => [...(a.o.min ? [[LOW, `${a.o.min} mm altı`]] : []), ...[0, 0.25, 0.5, 0.75, 1].map((t) => [along(RAMP, t), `${nice(t * a.o.hi)} mm${t === 1 ? " ve üstü" : ""}`])],
  },
  draft: {
    title: "Eğim (kalıptan çıkma)", unit: "°", set: [["limit", "En az eğim°"]], init: () => ({ limit: 1 }),
    range: (a) => [-4 * a.o.limit, 4 * a.o.limit], color: (a, v) => (v >= a.o.limit - 1e-6 ? GOOD : v <= -a.o.limit + 1e-6 ? BAD : NEEDS),
    legend: (a) => [[GOOD, `Çekme yönüne açık, en az ${a.o.limit}°`], [NEEDS, "Eğim gerekiyor"], [BAD, `Ters yöne açık, en az ${a.o.limit}°`]],
  },
  undercut: {
    title: "Ters açı ve ayırma çizgisi", set: [], init: () => ({}), range: () => [0, 2], color: (a, v) => (v < 0.5 ? GOOD : v < 1.5 ? "#3f8fe0" : BAD),
    legend: () => [[GOOD, "Çekme yönünde çıkar"], ["#3f8fe0", "Ters yönde çıkar"], [BAD, "Ters açı: iki yönde de takılır"], ["#ffffff", "Ayırma çizgisi"]],
  },
  curvature: {
    title: "Eğrilik", set: [["r", "En koyu renk yarıçapı"]], init: (d) => { const [a, b] = spread(d.bodies.flatMap((q) => q.values), 0.02), k = Math.max(Math.abs(a), Math.abs(b)); return { r: k > 1e-9 ? nice(1 / k) : 10 }; },
    range: (a) => [-1 / a.o.r, 1 / a.o.r], color: (a, v) => along(SIGNED, (v * a.o.r + 1) / 2),
    legend: (a) => [[along(SIGNED, 1), `Dışa kavisli, R${a.o.r}`], [along(SIGNED, 0.75), `R${nice(2 * a.o.r)}`], [along(SIGNED, 0.5), "Düz"], [along(SIGNED, 0.25), `İçe R${nice(2 * a.o.r)}`], [along(SIGNED, 0), `İçe kavisli, R${a.o.r}`]],
  },
  compare: {
    title: "Karşılaştırma", set: [], init: () => ({}), range: () => [0, 1], color: (a, v) => (v < 0.5 ? "#e0433c" : "#2fb36a"), ghost: true,
    legend: () => [["#e0433c", "Yalnız birincide"], ["#2fb36a", "Yalnız ikincide"], ["#7d8796", "Ortak"]],
  },
  deviation: {
    title: "Yüzler arası sapma", unit: "°", set: [["max", "Yumuşak sayılan°"]], init: () => ({ max: 0.5 }), range: () => [0, 1], color: () => "#9aa9bd",
    line: (a, q) => (q.v <= a.o.max ? GOOD : q.v <= Math.max(5, a.o.max) ? NEEDS : null),
    legend: (a) => [[GOOD, `Teğet, en çok ${a.o.max}°`], [NEEDS, `Neredeyse teğet, ${Math.max(5, a.o.max)}° altı`]],
  },
  zebra: { title: "Zebra çizgileri", set: [["n", "Çizgi sayısı"]], init: () => ({ n: 16 }), legend: () => [], note: "Çizgiler bir kenarda kırılıyorsa yüzler teğet değil; kırılmadan köşe yapıyorsa eğrilik farklı." },
  list: { title: "Sonuç", set: [], init: () => ({}), legend: () => [] },
};
export const lookOf = (a) => LOOKS[a.kind] || LOOKS.list;
// The colours from the least to the greatest value, as pixels for a strip
export function strip(a, n = 1024) {
  const L = lookOf(a), [lo, hi] = L.range(a), out = new Uint8Array(n * 4);
  for (let i = 0; i < n; i++) { const c = L.color(a, lo + ((hi - lo) * i) / (n - 1)); out.set([1, 3, 5].map((k) => parseInt(c.slice(k, k + 2), 16)), i * 4); out[i * 4 + 3] = 255; }
  return out;
}
// Where a value lies on the strip, 0 to 1
export function placeOn(a) { const [lo, hi] = lookOf(a).range(a), w = hi - lo || 1; return (v) => Math.max(0.0005, Math.min(0.9995, (v - lo) / w)); }
// How much of the surface is of a colour, for numbers beside the legend
export function share(a, test) {
  let of = 0, sum = 0;
  for (const b of a.data.bodies) for (let i = 0; i < b.indices.length; i += 3) {
    const [p, q, r] = [0, 1, 2].map((k) => { const j = b.indices[i + k] * 3; return b.positions.slice(j, j + 3); }), u = q.map((v, k) => v - p[k]), w = r.map((v, k) => v - p[k]);
    const s = Math.hypot(u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]), m = (b.values[b.indices[i]] + b.values[b.indices[i + 1]] + b.values[b.indices[i + 2]]) / 3;
    sum += s; if (test(m)) of += s;
  }
  return sum ? of / sum : 0;
}
export const least = (a) => spread(all(a));
