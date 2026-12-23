// What a model costs to make and what it does to the climate: an estimate from its shape and from rates the person sets.
// Facts about the bodies come from backend/costing.py. doc.cost = { qty, unit, rates: { key: value }, mats: { name: { price, co2 } }, how: { src: method } }.
import { densityOf } from "./materials";

export const METHODS = { mill: "Frezeleme", turn: "Tornalama", sheet: "Lazer kesim ve büküm", bar: "Profil kesme ve kaynak", print: "3B baskı" };
// price per kg (EUR, a rough start), kg CO2e per kg from cradle to gate, cutting: roughing cm³/min, share of the finishing speed of steel
// CO2 of aluminium: European Aluminium EPR 2024 (primary); Ti-6Al-4V and brass: makeitfrom.com; ABS, PLA, PA: Fabbaloo survey. The others are common round values.
const M = (price, co2, mrr, fin) => ({ price, co2, mrr, fin });
export const MATS = {
  "Çelik": M(1.2, 2.3, 40, 1), "S355 çelik": M(1.3, 2.3, 40, 1), "C45 çelik": M(1.5, 2.3, 35, 0.9), "42CrMo4 (ıslah)": M(2.2, 2.6, 25, 0.7), "Paslanmaz çelik": M(4, 5, 20, 0.6), "Dökme demir": M(1.8, 2, 45, 1.1),
  "Alüminyum": M(4.5, 10.1, 150, 3), "Alüminyum 7075-T6": M(8, 10.5, 150, 3), "Pirinç": M(8, 2.8, 90, 2.5), "Bakır": M(11, 4, 60, 1.8), "Titanyum": M(30, 36, 15, 0.4), "Ti-6Al-4V": M(45, 38, 8, 0.3),
  "POM": M(5, 3.2, 200, 4), "Naylon (PA)": M(6, 7.5, 180, 3.5), "ABS": M(4, 3.8, 200, 4), "PLA": M(18, 4.5, 200, 4), "Beton": M(0.1, 0.13, 40, 1),
};
// [key, label, start value, unit, methods it matters to]
export const RATES = [
  ["mill", "CNC freze", 50, "/saat", ["mill"]], ["turn", "CNC torna", 45, "/saat", ["turn"]], ["laser", "Lazer kesim", 90, "/saat", ["sheet"]], ["press", "Abkant pres", 50, "/saat", ["sheet"]], ["weld", "Kaynak ve montaj işçiliği", 35, "/saat", ["bar"]], ["printer", "3B yazıcı", 4, "/saat", ["print"]],
  ["setup", "Hazırlık, bağlama başına", 20, "dk", ["mill", "turn"]], ["setupSheet", "Hazırlık, sac", 15, "dk", ["sheet"]], ["stock", "Ham parça payı, yüz başına", 2, "mm", ["mill", "turn"]], ["waste", "Sac ve profil firesi", 20, "%", ["sheet", "bar"]],
  ["bend", "Büküm süresi", 15, "sn", ["sheet"]], ["cutBar", "Profil başına kesme ve kaynak", 8, "dk", ["bar"]], ["printRate", "Baskı hızı", 20, "cm³/saat", ["print"]],
  ["over", "Genel gider ve kâr", 20, "%", null], ["fixed", "Bir defalık masraf (kalıp, aparat)", 0, "", null], ["km", "Taşıma yolu", 500, "km", null], ["grid", "Elektrik", 0.478, "kg CO₂e/kWh", null],
];
const KW = { mill: 8, turn: 8, sheet: 15, bar: 5, print: 0.2 }, TRUCK = 0.1 / 1000; // kW while working; kg CO2e per kg and km
const PI = Math.PI;

export const ratesOf = (doc) => ({ ...Object.fromEntries(RATES.map(([k, , v]) => [k, v])), ...doc.cost?.rates });
export const valuesOf = (doc, name) => ({ ...(MATS[name] || { ...MATS["Çelik"], unknown: true }), ...doc.cost?.mats?.[name] });
// The ways a body can be made, the likeliest first
export const methodsFor = (r) => [...(r.bar ? ["bar"] : []), ...(r.sheet && r.sheet.t <= 6 ? ["sheet"] : []), ...(r.turned ? ["turn"] : []), "mill", ...(r.sheet && r.sheet.t > 6 ? ["sheet"] : []), "print"];

// One piece: { stock kg, mass kg, min: minutes at the machine, setup: minutes for the whole batch, money: per piece without setup, rows }
export function piece(r, how, rho, v, q) {
  const kg = (mm3) => (mm3 * rho) / 1e6, mass = kg(r.V);
  if (how === "sheet") {
    const s = r.sheet, fast = Math.min(12, (v.fin >= 2 ? 14 : 12) / s.t), cut = s.cut / 1000 / fast + (s.starts * (0.5 + 0.3 * s.t)) / 60, form = ((s.bends + s.forms) * q.bend) / 60, stock = kg(s.w * s.h * s.t) * (1 + q.waste / 100);
    return { mass, stock, min: cut + form, setup: q.setupSheet * (s.bends ? 2 : 1), work: (cut * q.laser + form * q.press) / 60, prep: (q.setupSheet * (q.laser + (s.bends ? q.press : 0))) / 60 };
  }
  if (how === "bar") return { mass, stock: mass * (1 + q.waste / 100), min: q.cutBar, setup: 0, work: (q.cutBar * q.weld) / 60, prep: 0 };
  if (how === "print") { const min = (r.V / 1000 / q.printRate) * 60; return { mass, stock: mass * 1.05, min, setup: 10, work: (min * q.printer) / 60, prep: (10 * q.printer) / 60 }; }
  const p = q.stock, turn = how === "turn" && r.turned, d = turn && r.turned.d + 2 * p, raw = turn ? (PI / 4) * d * d * (r.turned.l + 2 * p) : r.box.reduce((m, x) => m * (x + 2 * p), 1);
  // roughing by volume, finishing by surface, and each hole: getting there and drilling
  const rough = (raw - r.V) / 1000 / v.mrr, fine = r.A / 100 / (25 * v.fin), drill = r.holes.reduce((t, h) => t + 0.15 + h.deep / (120 * v.fin), 0), min = 1.25 * (rough + fine + drill), ways = turn ? 2 : Math.max(1, Math.min(6, Math.ceil(r.ways / 3))), rate = q[turn ? "turn" : "mill"];
  return { mass, stock: kg(raw), min, setup: q.setup * ways, work: (min * rate) / 60, prep: (q.setup * ways * rate) / 60 };
}
// The whole estimate: { rows, total, one, co2, warn }; amounts are for one set, that is one of the whole model
export function estimate(doc, facts) {
  const q = ratesOf(doc), qty = Math.max(1, doc.cost?.qty || 1), warn = new Set(), sum = { material: 0, work: 0, prep: 0, stock: 0, mass: 0, min: 0, cm: 0, ce: 0, ct: 0 };
  const rows = facts.map((r) => {
    const name = doc.mats?.[r.src] || doc.mats?.[String(r.src).split(".")[0]] || null, mat = name || "Çelik", v = valuesOf(doc, mat), L = methodsFor(r), how = L.includes(doc.cost?.how?.[r.src]) ? doc.cost.how[r.src] : L[0], x = piece(r, how, densityOf(doc, mat) || 7.85, v, q);
    if (!name) warn.add("Malzemesi seçilmeyen gövdeler çelik sayıldı");
    if (v.unknown && doc.cost?.mats?.[mat]?.price == null) warn.add(`${mat} için fiyat bilinmiyor, çeliğinki kullanıldı; aşağıda değiştirin`);
    const material = x.stock * v.price, prep = x.prep / (qty * r.n), cm = x.stock * v.co2, ce = ((x.min + x.setup / (qty * r.n)) / 60) * KW[how] * q.grid, ct = x.mass * q.km * TRUCK;
    const add = { material, work: x.work, prep, stock: x.stock, mass: x.mass, min: x.min, cm, ce, ct };
    for (const k of Object.keys(sum)) sum[k] += add[k] * r.n;
    return { ...r, ...x, mat, given: !!name, how, methods: L, material, prep, cost: material + x.work + prep, co2: cm + ce + ct };
  });
  const base = sum.material + sum.work + sum.prep, fixed = q.fixed / qty, over = ((base + fixed) * q.over) / 100, one = base + fixed + over;
  return { rows, sum, qty, fixed, over, one, total: one * qty, co2: sum.cm + sum.ce + sum.ct, warn: [...warn] };
}
// The same shapes in other materials: [{ name, mass, cost, co2 }]
export function compared(doc, facts) {
  const srcs = facts.map((r) => r.src);
  return Object.keys(MATS).filter((n) => n !== "Beton").map((name) => { const e = estimate({ ...doc, mats: Object.fromEntries(srcs.map((s) => [s, name])) }, facts); return { name, mass: e.sum.mass, cost: e.one, co2: e.co2 }; });
}
export function toCsv(doc, e, nameOf) {
  const n = (v, d = 3) => v.toFixed(d).replace(".", ","), u = doc.cost?.unit || "EUR", L = [["Parça", "Adet", "Malzeme", "Yöntem", "Kütle (kg)", "Ham malzeme (kg)", "Süre (dk)", `Malzeme (${u})`, `İşçilik (${u})`, `Hazırlık (${u})`, `Birim (${u})`, "kg CO2e"]];
  for (const r of e.rows) L.push([nameOf(r), r.n, r.mat, METHODS[r.how], n(r.mass), n(r.stock), n(r.min, 1), n(r.material, 2), n(r.work, 2), n(r.prep, 2), n(r.cost, 2), n(r.co2, 2)]);
  L.push([], ["Bir defalık masraf payı", "", "", "", "", "", "", "", "", "", n(e.fixed, 2)], ["Genel gider ve kâr", "", "", "", "", "", "", "", "", "", n(e.over, 2)], ["Bir takımın toplamı", "", "", "", n(e.sum.mass), n(e.sum.stock), n(e.sum.min, 1), "", "", "", n(e.one, 2), n(e.co2, 2)], [`${e.qty} takım`, "", "", "", "", "", "", "", "", "", n(e.total, 2), n(e.co2 * e.qty, 2)]);
  return "\ufeff" + L.map((r) => r.map((c) => (/[;"\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(";")).join("\r\n");
}
