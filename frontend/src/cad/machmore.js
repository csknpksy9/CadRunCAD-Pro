// More machine element calculations: joints, springs, plain bearings, welds and strength. Same form as in machcalc.js.
import { BOLTS, CLASSES, WELDSTEEL, between, classOf } from "./machtables";
import { RELIABLE, SURFACE, notch, shoulder } from "./machshaft";
import { MAT, PI, S, deg, line, need, num, same, say, sel } from "./machfields";

const BOLT = (k = "M12", c = "8.8") => [sel("bolt", "Cıvata", k, same(Object.keys(BOLTS))), sel("cls", "Cıvata sınıfı", c, same(CLASSES))];
const FRICTION = (d = 0.15) => num("mu", "Sürtünme katsayısı", "", d);

// ISO 14, medium series: [teeth, d, D, width of a tooth]
export const SPLINES = [[6, 11, 14, 3], [6, 13, 16, 3.5], [6, 16, 20, 4], [6, 18, 22, 5], [6, 21, 25, 5], [6, 23, 28, 6], [6, 26, 32, 6], [6, 28, 34, 7], [8, 32, 38, 6], [8, 36, 42, 7], [8, 42, 48, 8], [8, 46, 54, 9], [8, 52, 60, 10], [8, 56, 65, 10], [8, 62, 72, 12], [10, 72, 82, 12], [10, 82, 92, 12], [10, 92, 102, 14], [10, 102, 112, 16], [10, 112, 125, 18]];
const splineName = ([z, d, D]) => `${z}×${d}×${D}`;

// ---------- hydrodynamic bearing: Raimondi and Boyd's charts for width / diameter = ∞, 1, 1/2, 1/4 ----------
const ECC = [0.1, 0.2, 0.4, 0.6, 0.8, 0.9, 0.97];
const SOM = [[0.24, 0.123, 0.0626, 0.0389, 0.021, 0.0115, 0.0045], [1.33, 0.631, 0.264, 0.121, 0.0446, 0.0188, 0.00474], [4.31, 2.03, 0.779, 0.319, 0.0923, 0.0313, 0.00609], [16.2, 7.57, 2.83, 1.07, 0.261, 0.0736, 0.0101]];
const FRI = [[4.8, 2.57, 1.52, 1.2, 0.961, 0.756, 0.5], [26.4, 12.8, 5.79, 3.22, 1.7, 1.05, 0.514], [85.6, 40.9, 17, 8.1, 3.26, 1.6, 0.61], [322, 153, 61.1, 26.7, 8.8, 3.5, 0.922]];
const across = (T, x) => ECC.map((_, i) => { const y = T.map((r) => r[i]); return Math.max(1e-6, (-((1 - x) * (1 - 2 * x) * (1 - 4 * x)) / 8 * y[0] + ((1 - 2 * x) * (1 - 4 * x)) / 3 * y[1] - ((1 - x) * (1 - 4 * x)) / 4 * y[2] + ((1 - x) * (1 - 2 * x)) / 24 * y[3]) / x ** 3); });
export function plainBearing(So, ratio) {
  const x = Math.min(1, Math.max(0.25, ratio)), T = across(SOM, x).map((s, i) => [Math.log(s), ECC[i], Math.log(across(FRI, x)[i])]).reverse(), [e, f] = between(T, Math.log(So));
  return { e, f: Math.exp(f) };
}

// ---------- disc springs, EN 16984 ----------
export function discSpring({ De, Di, t, h0, E, nu = 0.3 }) {
  const q = De / Di, l = Math.log(q), K1 = (1 / PI) * (((q - 1) / q) ** 2 / ((q + 1) / (q - 1) - 2 / l)), K2 = ((6 / PI) * ((q - 1) / l - 1)) / l, K3 = ((3 / PI) * (q - 1)) / l, C = (4 * E) / (1 - nu * nu), k = (C * t * t) / (K1 * De * De);
  const F = (s) => k * t * s * ((h0 - s) * (h0 - s / 2) / (t * t) + 1), r = (s) => s / t, m = (s) => h0 / t - s / (2 * t);
  return { K1, K3, F, om: (s) => -k * r(s) * K3, s2: (s) => -k * r(s) * (K2 * m(s) - K3), s3: (s) => (-k / q) * r(s) * ((K2 - 2 * K3) * m(s) - K3) };
}

// ---------- groups of fillet welds, each a straight line [x0, y0, x1, y1] ----------
export const PATTERNS = {
  one: ["Tek düşey dikiş", (b, d) => [[0, 0, 0, d]]], two: ["İki düşey dikiş", (b, d) => [[0, 0, 0, d], [b, 0, b, d]]], flat: ["İki yatay dikiş", (b, d) => [[0, 0, b, 0], [0, d, b, d]]],
  ell: ["L dikişi", (b, d) => [[0, 0, b, 0], [0, 0, 0, d]]], cee: ["C dikişi", (b, d) => [[b, 0, 0, 0], [0, 0, 0, d], [0, d, b, d]]], box: ["Çepeçevre dikdörtgen", (b, d) => [[0, 0, b, 0], [b, 0, b, d], [b, d, 0, d], [0, d, 0, 0]]],
  round: ["Çepeçevre daire", (b, d) => Array.from({ length: 72 }, (_, i) => [0, 1].flatMap((j) => { const w = ((i + j) * PI) / 36; return [(d / 2) * (1 + Math.cos(w)), (d / 2) * (1 + Math.sin(w))]; }))],
};
export function weldLines(L) {
  const len = L.map(([a, b, c, d]) => Math.hypot(c - a, d - b)), A = len.reduce((s, q) => s + q, 0), c = [0, 1].map((k) => L.reduce((s, q, i) => s + (len[i] * (q[k] + q[k + 2])) / 2, 0) / A);
  const I = [0, 1].map((k) => L.reduce((s, q, i) => { const p = q[k] - c[k], r = q[k + 2] - c[k]; return s + (len[i] * (p * p + p * r + r * r)) / 3; }, 0));
  return { A, c, Iy: I[0], Ix: I[1], Ip: I[0] + I[1], pts: L.flatMap(([p, q, r, s]) => [[p - c[0], q - c[1]], [r - c[0], s - c[1]]]) };
}
const PROCESS = { 111: ["111 örtülü elektrot", 0.8], 121: ["121 tozaltı", 1], 135: ["135 MAG", 0.8], 136: ["136 özlü tel", 0.8], 141: ["141 TIG", 0.6] };
const FAT = [[160, "Haddelenmiş sac, kaynaksız"], [125, "Boyuna sürekli otomatik dikiş"], [112, "Enine alın dikişi, taşlanmış"], [90, "Enine alın dikişi, taşlanmamış"], [80, "Enine ek levha (berkitme) ucu"], [71, "Tek taraflı alın dikişi, tam nüfuziyet"], [63, "Haç birleşim, dikiş ucu"], [50, "Uzun boyuna ek levhanın ucu"], [36, "Köşe dikişi kökü, yük taşıyan"]];

const SECTIONS = [["round", "Daire"], ["tube", "Boru"], ["rect", "Dikdörtgen"], ["box", "Kutu"], ["hex", "Altıgen"]];
const SEC = [sel("sec", "Kesit", "round", SECTIONS), num("D", "Çap", "mm", 40, { when: (v) => ["round", "tube"].includes(v.sec) }), num("di", "İç çap", "mm", 30, { when: (v) => v.sec === "tube" }), num("b", "Genişlik", "mm", 40, { when: (v) => ["rect", "box"].includes(v.sec) }), num("h", "Yükseklik", "mm", 60, { when: (v) => ["rect", "box"].includes(v.sec) }), num("tw", "Et kalınlığı", "mm", 5, { when: (v) => v.sec === "box" }), num("sw", "Anahtar ağzı", "mm", 40, { when: (v) => v.sec === "hex" })];
// Area, second moment, section modulus, torsion modulus
export function section(v) {
  const { D, b, h } = v, I = (B, H) => (B * H ** 3) / 12;
  if (v.sec === "round" || v.sec === "tube") { const q = v.sec === "tube" ? v.di : 0; need(q < D, "İç çap dış çaptan küçük olmalı"); const J = (PI * (D ** 4 - q ** 4)) / 64; return { A: (PI * (D * D - q * q)) / 4, I: J, W: (2 * J) / D, Wt: (4 * J) / D, c: D / 2 }; }
  if (v.sec === "hex") { const a = v.sw / Math.sqrt(3), J = ((5 * Math.sqrt(3)) / 16) * a ** 4; return { A: (3 * Math.sqrt(3) * a * a) / 2, I: J, W: J / a, Wt: 0.188 * v.sw ** 3, c: a }; }
  if (v.sec === "box") { const p = b - 2 * v.tw, q = h - 2 * v.tw; need(p > 0 && q > 0, "Et kalınlığı kesit için çok büyük"); const J = I(b, h) - I(p, q); return { A: b * h - p * q, I: J, W: (2 * J) / h, Wt: 2 * v.tw * (b - v.tw) * (h - v.tw), c: h / 2 }; }
  const l = Math.max(b, h), s = Math.min(b, h); return { A: b * h, I: I(b, h), W: (b * h * h) / 6, Wt: (l * s * s) / (3 + (1.8 * s) / l), c: h / 2 };
}

export const MORE = {
  spline: {
    label: "Kamalı Mil", group: "gecme", icon: "Cog", src: "ISO 14 (orta seri) ölçüleri, yüzey basıncı hesabı",
    inputs: [sel("size", "Kamalı mil (z×d×D)", "8×32×38", SPLINES.map((s) => same([splineName(s)])[0])), num("L", "Göbek boyu", "mm", 50), num("T", "Tork", "N·m", 400), num("psi", "Yük taşıyan diş payı", "", 0.75), num("p", "Yüzey basıncı sınırı", "MPa", 100), ...MAT(), S(2)],
    run(v) {
      const s = SPLINES.find((q) => splineName(q) === v.size), [z, d, D] = s, dm = (d + D) / 2, h = 0.4 * (D - d), k = v.psi * z * h * dm, p = (2000 * v.T) / (k * v.L), t = (16000 * v.T) / (PI * d ** 3), lim = (0.577 * v.Re) / v.S;
      return { out: { z, d, D, b: s[3], L: v.L }, warn: [], rows: [["Yüzey basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["İletilebilen tork", (k * v.L * v.p) / 2000, "N·m"], ["Gereken göbek boyu", (2000 * v.T) / (k * v.p), "mm"], ["Mil kökünde kayma gerilmesi", t, `MPa (en çok ${say(lim)})`, t <= lim]],
        steps: [["Taşıyan yükseklik", "h = 0,4·(D − d)", `${say(h)} mm`], ["Yüzey basıncı", "p = 2·T/(ψ·z·h·L·dm)", `${say(p)} MPa`], ["Burulma", "τ = 16·T/(π·d³)", `${say(t)} MPa`]] };
    },
  },
  clamp: {
    label: "Sıkma Göbek", group: "gecme", icon: "Combine", src: "Coulomb sürtünmesi, yarık göbekte kol dengesi",
    inputs: [num("T", "Tork", "N·m", 250), num("d", "Mil çapı", "mm", 40), num("b", "Göbek genişliği", "mm", 60), FRICTION(), num("S", "Kaymaya karşı emniyet", "", 1.5), sel("kind", "Göbek", "slit", [["slit", "Tek parça, yarık"], ["split", "İki parçalı"]]), num("z", "Cıvata sayısı", "", 2), num("l1", "Göbek sırtından mil eksenine", "mm", 40, { when: (v) => v.kind === "slit" }), num("l2", "Göbek sırtından cıvata eksenine", "mm", 90, { when: (v) => v.kind === "slit" }), num("p", "Yüzey basıncı sınırı", "MPa", 80), ...BOLT(), num("Sb", "Cıvata emniyeti", "", 1.5)],
    run(v) {
      const N = (1000 * v.T * v.S) / (v.mu * v.d), p = N / (v.d * v.b), F = (N * (v.kind === "slit" ? v.l1 / v.l2 : 1)) / v.z, b = BOLTS[v.bolt], [Re] = classOf(v.cls, b.d), s = F / b.As;
      return { warn: [], rows: [["Gereken normal kuvvet", N, "N"], ["Yüzey basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Bir cıvatanın sıkma kuvveti", F, "N"], ["Cıvata gerilmesi", s, `MPa (en çok ${say(Re / v.Sb)})`, s <= Re / v.Sb], ["Gereken gerilme kesiti", (F * v.Sb) / Re, "mm²"]],
        steps: [["Normal kuvvet", "N = S·T/(µ·d)", `${say(N)} N`], ["Yüzey basıncı", "p = N/(d·b)", `${say(p)} MPa`], ["Cıvata kuvveti", v.kind === "slit" ? "F = N·l1/(z·l2)" : "F = N/z", `${say(F)} N`]] };
    },
  },
  cone: {
    label: "Konik Geçme", group: "gecme", icon: "Triangle", src: "Kama etkili sürtünme bağıntıları (Niemann)",
    inputs: [num("T", "Tork", "N·m", 300), num("d", "Büyük çap", "mm", 50), num("d1", "Küçük çap", "mm", 45), num("L", "Konik boy", "mm", 50), FRICTION(0.12), num("S", "Kaymaya karşı emniyet", "", 1.5), num("p", "Yüzey basıncı sınırı", "MPa", 80), ...BOLT("M16"), num("Sb", "Cıvata emniyeti", "", 1.5)],
    run(v) {
      need(v.d > v.d1 && v.d1 > 0, "Büyük çap küçük çaptan büyük olmalı");
      const a = Math.atan((v.d - v.d1) / (2 * v.L)), dm = (v.d + v.d1) / 2, rho = Math.atan(v.mu), N = (2000 * v.S * v.T) / (v.mu * dm), p = N / (PI * dm * v.L), F = N * Math.tan(a + rho), out = N * Math.tan(rho - a), b = BOLTS[v.bolt], [Re] = classOf(v.cls, b.d), s = F / b.As;
      return { out: { d: v.d, d1: v.d1, L: v.L }, warn: [], rows: [["Koniklik", `1 : ${say(v.L / (v.d - v.d1))}`, ""], ["Yarım koni açısı", deg(a), "°"], ["Yüzey basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Eksenel sıkma kuvveti", F, "N"], ["Sökme kuvveti", out > 0 ? out : "Kendiliğinden çözülür", out > 0 ? "N (kendini tutar)" : ""], ["Cıvata gerilmesi", s, `MPa (en çok ${say(Re / v.Sb)})`, s <= Re / v.Sb]],
        steps: [["Yarım açı", "α/2 = atan((d − d1)/(2·L))", `${say(deg(a))}°`], ["Normal kuvvet", "N = 2·S·T/(µ·dm)", `${say(N)} N`], ["Sıkma kuvveti", "F = N·tan(α/2 + ρ)", `${say(F)} N`], ["Sökme kuvveti", "Fs = N·tan(ρ − α/2)", `${say(out)} N`]] };
    },
  },
  rivet: {
    label: "Perçin", group: "baglanti", icon: "Grip", src: "Kesme, ezilme ve net kesit kontrolü",
    inputs: [num("F", "Kuvvet", "N", 40000), num("z", "Perçin sayısı", "", 4), num("zr", "Net kesitteki perçin", "", 2), sel("cuts", "Kesme düzlemi", "1", same(["1", "2"])), num("d", "Delik çapı", "mm", 13), num("t", "Levha kalınlığı", "mm", 8), num("w", "Levha genişliği", "mm", 100), num("ts", "Kesme sınırı", "MPa", 100), num("sl", "Ezilme sınırı", "MPa", 240), num("se", "Levha çekme sınırı", "MPa", 140)],
    run(v) {
      need(v.w > v.zr * v.d, "Delikler levhaya sığmıyor");
      const one = [(+v.cuts * PI * v.d ** 2 * v.ts) / 4, v.d * v.t * v.sl], L = [one[0] * v.z, one[1] * v.z, (v.w - v.zr * v.d) * v.t * v.se], min = Math.min(...L);
      return { warn: [], rows: [["Kesme kapasitesi", L[0], "N", L[0] >= v.F], ["Ezilme kapasitesi", L[1], "N", L[1] >= v.F], ["Levha kapasitesi", L[2], "N", L[2] >= v.F], ["Bağlantının taşıdığı", min, "N"], ["Bağlantı verimi", (100 * min) / (v.w * v.t * v.se), "%"], ["Gereken perçin", Math.ceil(v.F / Math.min(...one) - 1e-9), "adet"]],
        steps: [["Kesme", "Fs = z·i·π·d²/4·τ", `${say(L[0])} N`], ["Ezilme", "Fe = z·d·t·σl", `${say(L[1])} N`], ["Net kesit", "Fn = (w − zr·d)·t·σ", `${say(L[2])} N`]] };
    },
  },
  pin: {
    label: "Enine Pim", group: "baglanti", icon: "Minus", src: "Mil ve göbeği enine geçen pim, ISO 2338",
    inputs: [num("T", "Tork", "N·m", 100), num("d", "Mil çapı", "mm", 30), num("D", "Göbek dış çapı", "mm", 50), num("dp", "Pim çapı", "mm", 8), ...MAT(), S(2), num("p", "Yüzey basıncı sınırı", "MPa", 100)],
    run(v) {
      need(v.D > v.d && v.dp < v.d / 2, "Göbek milden büyük, pim mil çapının yarısından küçük olmalı");
      const T = 1000 * v.T, t = (4 * T) / (v.d * PI * v.dp ** 2), lim = (0.577 * v.Re) / v.S, ps = (6 * T) / (v.d ** 2 * v.dp), ph = (4 * T) / (v.dp * (v.D ** 2 - v.d ** 2));
      return { warn: [], rows: [["Çevre kuvveti", (2 * T) / v.d, "N"], ["Pimde kesme", t, `MPa (en çok ${say(lim)})`, t <= lim], ["Mildeki basınç", ps, `MPa (en çok ${say(v.p)})`, ps <= v.p], ["Göbekteki basınç", ph, `MPa (en çok ${say(v.p)})`, ph <= v.p], ["En küçük pim çapı", Math.sqrt((4 * T) / (v.d * PI * lim)), "mm"]],
        steps: [["Kesme", "τ = 4·T/(d·π·dp²)", `${say(t)} MPa`], ["Mildeki basınç", "p = 6·T/(d²·dp)", `${say(ps)} MPa`], ["Göbekteki basınç", "p = 4·T/(dp·(D² − d²))", `${say(ph)} MPa`]] };
    },
  },
  weldgroup: {
    label: "Kaynak Grubu", group: "baglanti", icon: "Flame", src: "EN 1993-1-8, basitleştirilmiş yöntem; dikişler çizgi olarak",
    note: "Düşey yük, dikiş grubunun ağırlık merkezinden e kadar uzakta. Yük dikiş düzlemindeyse grubu burar, düzlemin dışındaysa eğer.",
    inputs: [sel("pat", "Dikiş düzeni", "two", Object.entries(PATTERNS).map(([k, r]) => [k, r[0]])), num("b", "Genişlik", "mm", 75, { when: (v) => !["one", "round"].includes(v.pat) }), num("d", "Yükseklik (dairede çap)", "mm", 100), num("a", "Dikiş kalınlığı a", "mm", 5), num("V", "Düşey yük", "N", 25000), sel("dir", "Yükün yeri", "in", [["in", "Dikiş düzleminde (burulma)"], ["off", "Düzlemin dışında (eğilme)"]]), num("e", "Ağırlık merkezine uzaklık e", "mm", 187.5), sel("st", "Çelik", "S235", same(Object.keys(WELDSTEEL))), num("g", "Kısmi emniyet γM2", "", 1.25)],
    run(v) {
      const g = weldLines(PATTERNS[v.pat][1](v.b, v.d)), M = v.V * v.e, [fu, bw] = WELDSTEEL[v.st], lim = fu / (Math.sqrt(3) * bw * v.g), t0 = v.V / (g.A * v.a);
      const at = (p) => (v.dir === "in" ? Math.hypot((M * p[1]) / (g.Ip * v.a), t0 + (M * Math.abs(p[0])) / (g.Ip * v.a)) : Math.hypot((M * p[1]) / (g.Ix * v.a), t0)), hot = g.pts.reduce((m, p) => (at(p) > at(m) ? p : m)), t = at(hot);
      return { warn: v.a < 3 ? ["Dikiş kalınlığı en az 3 mm olmalı"] : [], rows: [["Dikiş boyu", g.A, "mm"], ["Doğrudan kesme", t0, "MPa"], ["En büyük gerilme", t, `MPa (en çok ${say(lim)})`, t <= lim], ["En çok zorlanan yer", `${say(hot[0])} ; ${say(hot[1])}`, "mm (ağırlık merkezinden)"], ["Gereken dikiş kalınlığı", (v.a * t) / lim, "mm"]],
        steps: [["Ağırlık merkezi", "Σ(l·x)/Σl", `${say(g.c[0])} ; ${say(g.c[1])} mm`], ["Birim atalet", v.dir === "in" ? "Ip = Ix + Iy" : "Ix", `${say(v.dir === "in" ? g.Ip : g.Ix)} mm³`], ["Moment", "M = V·e", `${say(M / 1000)} N·m`], ["Sınır", "fu/(√3·βw·γM2)", `${say(lim)} MPa`]] };
    },
  },
  weldfat: {
    label: "Kaynak Yorulması", group: "baglanti", icon: "Activity", src: "EN 1993-1-9 (m = 3 ve 5)",
    inputs: [sel("det", "Ayrıntı", "80", FAT.map(([k, l]) => [String(k), `FAT ${k}: ${l}`])), num("ds", "Gerilme aralığı", "MPa", 60), num("N", "Tasarım çevrimi", "", 2e6), num("t", "Levha kalınlığı", "mm", 20), num("gF", "Yük katsayısı γFf", "", 1), num("gM", "Dayanım katsayısı γMf", "", 1.15)],
    run(v) {
      const k = v.t > 25 ? (25 / v.t) ** 0.2 : 1, C = (k * v.det) / v.gM, D = C * 0.4 ** (1 / 3), L = D * 0.05 ** 0.2, E = v.ds * v.gF, range = (N) => (N <= 5e6 ? C * (2e6 / N) ** (1 / 3) : N <= 1e8 ? D * (5e6 / N) ** 0.2 : L), life = E >= D ? 2e6 * (C / E) ** 3 : E >= L ? 5e6 * (D / E) ** 5 : Infinity;
      return { warn: [], rows: [["İzin verilen aralık", range(v.N), "MPa", E <= range(v.N)], ["Ömür", life, "çevrim"], ["Hasar toplamı", v.N / life, "", v.N <= life], ["Sürekli dayanım (5·10⁶)", D, "MPa"]],
        steps: [["Boyut etkisi", "ks = (25/t)^0,2", say(k)], ["Tasarım kategorisi", "ks·ΔσC/γMf", `${say(C)} MPa`], ["Ömür", "N = 2·10⁶·(ΔσC/Δσ)³", `${say(life)}`]], charts: [{ title: "İzin verilen aralık", unit: "MPa", xl: "log10 N", min: 0, pts: line(4, 8.3, 60, (x) => range(10 ** x)) }] };
    },
  },
  vessel: {
    label: "Basınçlı Kap", group: "baglanti", icon: "Cylinder", src: "ASME VIII-1 UG-27 ve UG-32, EN 13445-3",
    note: "Yalnız iç basınç. Ağızlar, ayaklar ve dış yükler ayrıca hesaplanır; yapılacak kap yetkili kuruluşça onaylanmalıdır.",
    inputs: [num("P", "Tasarım basıncı", "MPa", 1.6), num("D", "İç çap", "mm", 1200), num("f", "İzin verilen gerilme", "MPa", 138), num("El", "Boyuna dikiş verimi", "", 0.85), num("Ec", "Çevre dikişi verimi", "", 0.85), num("c", "Korozyon payı", "mm", 1.5), num("tn", "Seçilen kalınlık", "mm", 12), sel("head", "Başlık", "half", [["half", "Yarım küre"], ["ell", "2:1 elips"]])],
    run(v) {
      need(v.P < 0.385 * v.f * v.El, "Bu basınç ince cidar bağıntılarının sınırını aşıyor");
      const R = v.D / 2 + v.c, t1 = (v.P * R) / (v.f * v.El - 0.6 * v.P), t2 = (v.P * R) / (2 * v.f * v.Ec + 0.4 * v.P), th = v.head === "half" ? (v.P * R) / (2 * v.f * v.Ec - 0.2 * v.P) : (v.P * 2 * R) / (2 * v.f * v.Ec - 0.2 * v.P), t = Math.max(t1, t2) + v.c, tc = v.tn - v.c, mawp = (v.f * v.El * tc) / (R + 0.6 * tc), e = (v.P * 2 * R) / (2 * v.f * v.El - v.P);
      return { warn: [], rows: [["Gövde kalınlığı (boyuna dikiş)", t1, "mm"], ["Gövde kalınlığı (çevre dikişi)", t2, "mm"], ["Gereken kalınlık, paylı", t, "mm", v.tn >= t], ["Başlık kalınlığı, paylı", th + v.c, "mm", v.tn >= th + v.c], ["Taşıdığı en büyük basınç", mawp, "MPa"], ["EN 13445-3 ile gövde", e, "mm (paysız)"]],
        steps: [["Boyuna dikiş", "t = P·R/(f·E − 0,6·P)", `${say(t1)} mm`], ["Çevre dikişi", "t = P·R/(2·f·E + 0,4·P)", `${say(t2)} mm`], ["EN 13445-3", "e = P·Di/(2·f·z − P)", `${say(e)} mm`]] };
    },
  },
  spot: {
    label: "Nokta Kaynağı", group: "baglanti", icon: "CircleDot", src: "Çekirdek kesmesi, ezilme ve net kesit",
    inputs: [num("t", "İnce sac kalınlığı", "mm", 1.5), num("dn", "Çekirdek çapı (0: 5·√t)", "mm", 0), num("z", "Nokta sayısı", "", 6), num("zr", "Bir sıradaki nokta", "", 3), sel("cuts", "Kesme düzlemi", "1", same(["1", "2"])), num("F", "Kuvvet", "N", 9000), num("w", "Sac genişliği", "mm", 80), num("e", "Nokta aralığı", "mm", 25), num("e1", "Kenar uzaklığı", "mm", 12), num("Rs", "Sacın çekme dayanımı", "MPa", 360), S(2)],
    run(v) {
      const d = v.dn || 5 * Math.sqrt(v.t), t = (4 * v.F) / (v.z * v.cuts * PI * d * d), sl = v.F / (v.z * d * v.t), s = v.F / ((v.w - v.zr * d) * v.t), L = [(0.5 * v.Rs) / v.S, (1.5 * v.Rs) / v.S, v.Rs / v.S];
      return { warn: v.e < 3 * d ? ["Noktalar birbirine yakın; akımın bir bölümü komşu noktadan geçer"] : [], rows: [["Çekirdek çapı", d, "mm"], ["Çekirdekte kesme", t, `MPa (en çok ${say(L[0])})`, t <= L[0]], ["Ezilme", sl, `MPa (en çok ${say(L[1])})`, sl <= L[1]], ["Net kesit", s, `MPa (en çok ${say(L[2])})`, s <= L[2]], ["Aralık / kenar", `${say(v.e)} / ${say(v.e1)}`, `mm (en az ${say(3 * d)} / ${say(1.5 * d)})`, v.e >= 3 * d - 1e-9 && v.e1 >= 1.5 * d - 1e-9]],
        steps: [["Çekirdek", "d = 5·√t", `${say(d)} mm`], ["Kesme", "τ = 4·F/(z·i·π·d²)", `${say(t)} MPa`], ["Ezilme", "σl = F/(z·d·t)", `${say(sl)} MPa`]] };
    },
  },
  heat: {
    label: "Kaynak Isısı ve Ön Tavlama", group: "baglanti", icon: "Thermometer", src: "EN 1011-1, EN 1011-2 yöntem B",
    inputs: [sel("pr", "Yöntem", "135", Object.entries(PROCESS).map(([k, r]) => [k, r[0]])), num("U", "Gerilim", "V", 28), num("I", "Akım", "A", 240), num("vs", "Kaynak hızı", "mm/dk", 350), num("d", "Levha kalınlığı", "mm", 25), num("T0", "Pasolar arası sıcaklık", "°C", 20), sel("f", "Birleşim", "0.9", [["1", "Levha üstü paso"], ["0.9", "Alın dikişi"], ["0.67", "Köşe dikişi"]]), ...[["C", 0.17], ["Mn", 1.4], ["Cr", 0.05], ["Mo", 0.02], ["Vn", 0.01, "V"], ["Ni", 0.05], ["Cu", 0.05]].map(([k, d, l]) => num(k, l || k, "%", d)), num("HD", "Yayınır hidrojen", "ml/100 g", 5)],
    run(v) {
      need(v.I > 0 && v.vs > 0, "Akım ve kaynak hızı sıfırdan büyük olmalı");
      const Q = (PROCESS[v.pr][1] * v.U * v.I * 60) / v.vs / 1000, cev = v.C + v.Mn / 6 + (v.Cr + v.Mo + v.Vn) / 5 + (v.Ni + v.Cu) / 15, cet = v.C + (v.Mn + v.Mo) / 10 + (v.Cr + v.Cu) / 20 + v.Ni / 40, Tp = 697 * cet + 160 * Math.tanh(v.d / 35) + 62 * v.HD ** 0.35 + (53 * cet - 32) * Q - 328;
      const g = (T) => 1 / (T - v.T0), f = +v.f, thick = (6700 - 5 * v.T0) * Q * (g(500) - g(800)) * f, thin = (4300 - 4.3 * v.T0) * 1e5 * (Q / v.d) ** 2 * (g(500) ** 2 - g(800) ** 2) * f * f, t85 = Math.max(thick, thin);
      return { warn: Tp > v.T0 ? [`Levhayı kaynaktan önce en az ${say(Math.ceil(Tp / 5) * 5)} °C'ye ısıtın`] : [], rows: [["Isı girdisi", Q, "kJ/mm"], ["Karbon eşdeğeri CEV", cev, "%"], ["Karbon eşdeğeri CET", cet, "%"], ["Ön tavlama sıcaklığı", Tp, "°C", v.T0 >= Tp], ["Soğuma süresi t8/5", t85, `s (${thin > thick ? "ince" : "kalın"} levha)`]],
        steps: [["Isı girdisi", "Q = k·U·I/v", `${say(Q)} kJ/mm`], ["CET", "C + (Mn+Mo)/10 + (Cr+Cu)/20 + Ni/40", `% ${say(cet)}`], ["Ön tavlama", "Tp = 697·CET + 160·tanh(d/35) + 62·HD^0,35 + (53·CET − 32)·Q − 328", `${say(Tp)} °C`]] };
    },
  },
  disc: {
    label: "Disk Yayı", group: "yay", icon: "Disc", src: "EN 16984 (Almen ve László)",
    inputs: [num("De", "Dış çap", "mm", 50), num("Di", "İç çap", "mm", 25.4), num("t", "Kalınlık", "mm", 2), num("h0", "Koni yüksekliği", "mm", 1.1), num("np", "Üst üste aynı yönde", "", 1), num("ns", "Karşılıklı grup", "", 2), num("F", "Yük", "N", 2500), num("sl", "Gerilme sınırı σOM", "MPa", 1600)],
    run(v) {
      need(v.De > v.Di && v.Di > 0 && v.t > 0, "Dış çap iç çaptan büyük olmalı");
      const D = discSpring({ ...v, E: 206000 }), one = v.F / v.np, flat = D.F(v.h0); let a = 0, b = v.h0;
      for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (D.F(m) < one) a = m; else b = m; }
      const s = a, L0 = v.ns * (v.h0 + v.np * v.t), om = Math.abs(D.om(s));
      return { out: { De: v.De, Di: v.Di, t: v.t, h0: v.h0, np: v.np, ns: v.ns, L0 }, warn: v.h0 / v.t > 1.3 ? ["h0/t oranı 1,3'ten büyük; yay eğrisi düzleşir ve disk ters dönebilir"] : [],
        rows: [["Bir diskin çökmesi", s, `mm (en çok 0,75·h0 = ${say(0.75 * v.h0)})`, s <= 0.75 * v.h0 + 1e-6], ["Paketin çökmesi", s * v.ns, "mm"], ["Serbest / yüklü boy", `${say(L0)} / ${say(L0 - s * v.ns)}`, "mm"], ["Düzleşme yükü", flat * v.np, "N"], ["Gerilme σOM", om, `MPa (en çok ${say(v.sl)})`, om <= v.sl], ["En büyük çekme (alt kenarlar)", Math.max(D.s2(s), D.s3(s)), "MPa, yorulma için"]],
        steps: [["Çap oranı katsayıları", "K1, K3 (δ = De/Di)", `${say(D.K1)} ; ${say(D.K3)}`], ["Yay kuvveti", "F = 4E/(1−µ²)·t⁴/(K1·De²)·s/t·[(h0/t − s/t)·(h0/t − s/2t) + 1]", `${say(D.F(s))} N`]], charts: [{ title: "Bir diskin kuvveti", unit: "N", xl: "çökme mm", pts: line(0, v.h0, 24, D.F) }] };
    },
  },
  plain: {
    label: "Kaymalı Yatak", group: "mil", icon: "CircleDashed", src: "Raimondi ve Boyd çözümleri (tam yatak)",
    inputs: [num("F", "Radyal yük", "N", 2000), num("d", "Muylu çapı", "mm", 50), num("B", "Yatak genişliği", "mm", 50), num("n", "Devir", "dev/dk", 1000), num("psi", "Bağıl boşluk", "‰", 1.5), num("eta", "Yağ viskozitesi", "mPa·s", 40), num("Rz", "Muylu ve yatak Rz toplamı", "µm", 6), num("pz", "Basınç sınırı", "MPa", 5), num("pv", "p·v sınırı", "MPa·m/s", 3), num("Do", "Burç dış çapı (0: kendisi)", "mm", 0)],
    run(v) {
      need(v.psi > 0 && v.eta > 0 && v.B > 0, "Boşluk, viskozite ve genişlik sıfırdan büyük olmalı");
      const p = v.F / (v.d * v.B), u = (PI * v.d * v.n) / 60000, ps = v.psi / 1000, So = ((v.eta / 1000) * (v.n / 60)) / (p * 1e6 * ps * ps), { e, f } = plainBearing(So, v.B / v.d), h = ((ps * v.d) / 2) * (1 - e) * 1000, fr = f * ps, lam = h / v.Rz, Do = v.Do || Math.round(v.d * 1.2 + 2);
      return { out: { d: v.d, B: v.B, Do }, warn: v.B / v.d > 1.0001 || v.B / v.d < 0.25 ? ["Genişlik / çap oranı 0,25 ile 1 arasında hesaplanır; sınırdaki değer alındı"] : [],
        rows: [["Ortalama basınç", p, `MPa (en çok ${say(v.pz)})`, p <= v.pz], ["Çevre hızı", u, "m/s"], ["p·v", p * u, `MPa·m/s (en çok ${say(v.pv)})`, p * u <= v.pv], ["Bağıl eksantriklik", e, ""], ["En ince yağ filmi", h, "µm"], ["Film / pürüz", lam, "(en az 3)", lam >= 3], ["Sürtünme katsayısı", fr, ""], ["Sürtünme kaybı", fr * v.F * u, "W"]],
        steps: [["Sommerfeld sayısı", "S = η·N/(p·ψ²)", say(So)], ["Yağ filmi", "h0 = ψ·d/2·(1 − ε)", `${say(h)} µm`]], fits: [{ l: "Muylu", code: "e8", d: v.d }, { l: "Yatak", code: "H8", d: v.d, hole: 1 }] };
    },
  },
  section: {
    label: "Kesit Özellikleri", group: "mukavemet", icon: "Square", src: "Mukavemet bağıntıları", inputs: [...SEC, num("N", "Çekme kuvveti", "N", 20000), num("M", "Eğilme momenti", "N·m", 300), num("T", "Tork", "N·m", 200), ...MAT(), S(1.5)],
    run(v) {
      const s = section(v), sg = v.N / s.A + (1000 * v.M) / s.W, t = (1000 * v.T) / s.Wt, q = Math.hypot(sg, Math.sqrt(3) * t);
      return { warn: [], rows: [["Alan", s.A, "mm²"], ["Atalet momenti", s.I, "mm⁴"], ["Eğilme mukavemet momenti", s.W, "mm³"], ["Burulma mukavemet momenti", s.Wt, "mm³"], ["Normal gerilme", sg, "MPa"], ["Kayma gerilmesi", t, "MPa"], ["Eşdeğer gerilme", q, `MPa (en çok ${say(v.Re / v.S)})`, q <= v.Re / v.S]], steps: [["Normal gerilme", "σ = N/A + M/W", `${say(sg)} MPa`], ["Kayma", "τ = T/Wt", `${say(t)} MPa`], ["Eşdeğer", "√(σ² + 3·τ²)", `${say(q)} MPa`]] };
    },
  },
  beam: {
    label: "Kiriş", group: "mukavemet", icon: "Minus", src: "Eğilme çizgisi, sayısal integrasyon",
    inputs: [sel("sup", "Mesnet", "simple", [["simple", "İki ucu mesnetli"], ["free", "Ankastre (konsol)"]]), num("L", "Boy", "mm", 4000), { k: "loads", l: "Tekil yükler", t: "rows", cols: [["x", "Yeri mm", 2000], ["F", "Kuvvet N", 0]], d: [{ x: 2000, F: 0 }] }, num("w", "Yayılı yük", "N/mm", 2), num("xa", "Yayılı yükün başı", "mm", 0), num("xb", "Yayılı yükün sonu", "mm", 4000), ...SEC.map((f) => (f.k === "sec" ? { ...f, d: "box" } : f.k === "b" ? { ...f, d: 80 } : f.k === "h" ? { ...f, d: 120 } : f)), ...MAT("Çelik"), S(1.5), num("lim", "Sehim sınırı L /", "", 300)],
    run(v) {
      need(v.L > 0 && v.loads.every((q) => q.x >= 0 && q.x <= v.L), "Yükler kirişin üzerinde olmalı"); need(v.xb >= v.xa && v.xb <= v.L, "Yayılı yük kirişin üzerinde olmalı");
      const s = section(v), L = v.L, W = v.w * (v.xb - v.xa), xw = (v.xa + v.xb) / 2, sum = v.loads.reduce((q, p) => q + p.F, 0) + W, m0 = v.loads.reduce((q, p) => q + p.F * p.x, 0) + W * xw, simple = v.sup === "simple", RB = simple ? m0 / L : 0, RA = sum - RB, M0 = simple ? 0 : -m0, n = 800, h = L / n;
      const M = (x) => { const l = Math.max(0, x - v.xa), r = Math.max(0, x - v.xb); return M0 + RA * x - (v.w * (l * l - r * r)) / 2 - v.loads.reduce((q, p) => q + p.F * Math.max(0, x - p.x), 0); }, X = Array.from({ length: n + 1 }, (_, i) => i * h), y = [0]; let th = 0;
      const EI = v.E * s.I; for (let i = 0; i < n; i++) { const a = M(X[i]), b = M(X[i + 1]); y.push(y[i] + th * h + ((2 * a + b) * h * h) / 6 / EI); th += ((a + b) * h) / 2 / EI; }
      const Y = simple ? y.map((q, i) => q - (y[n] * i) / n) : y, best = (A) => A.reduce((m, q, i) => (Math.abs(q) > Math.abs(A[m]) ? i : m), 0), im = best(X.map(M)), iy = best(Y), Mm = Math.abs(M(X[im])), sg = Mm / s.W, d = Math.abs(Y[iy]);
      return { warn: [], facts: { stress: sg, disp: d }, rows: [["Mesnet tepkisi", simple ? `${say(RA)} / ${say(RB)}` : say(RA), "N"], ["En büyük moment", Mm / 1000, `N·m (x = ${say(X[im])})`], ["Eğilme gerilmesi", sg, `MPa (en çok ${say(v.Re / v.S)})`, sg <= v.Re / v.S], ["En büyük sehim", d, `mm (en çok ${say(L / v.lim)})`, d <= L / v.lim]],
        steps: [["Kesit", "I, W", `${say(s.I)} mm⁴ ; ${say(s.W)} mm³`], ["Gerilme", "σ = M/W", `${say(sg)} MPa`], ["Sehim", "E·I·y″ = M(x)", `${say(d)} mm`]], charts: [{ title: "Eğilme momenti", unit: "N·m", pts: line(0, L, 160, (x) => M(x) / 1000) }, { title: "Sehim", unit: "mm", pts: X.filter((_, i) => i % 5 === 0).map((x, i) => [x, Y[i * 5]]) }] };
    },
  },
  fatigue: {
    label: "Yorulma", group: "mukavemet", icon: "Activity", src: "Marin katsayıları, Goodman, Gerber, Soderberg; Miner toplamı (Shigley)",
    inputs: [num("Rm", "Çekme dayanımı", "MPa", 700), num("Re", "Akma dayanımı", "MPa", 490), num("d", "Kesit çapı", "mm", 40), sel("surface", "Yüzey", "machined", [["ground", "Taşlanmış"], ["machined", "Tornalanmış"], ["rolled", "Sıcak haddelenmiş"], ["forged", "Dövme"]]), sel("load", "Yük", "bend", [["bend", "Dönen eğilme"], ["axial", "Çekme-basma"], ["twist", "Burulma"]]), sel("rel", "Güvenilirlik", "90", Object.keys(RELIABLE).map((k) => [k, `%${k.replace(".", ",")}`])), sel("notch", "Çentik", "step", [["none", "Yok"], ["step", "Mil kademesi"], ["key", "Kama yuvası"], ["own", "Kt elle"]]), num("D", "Büyük çap", "mm", 50, { when: (v) => v.notch === "step" }), num("r", "Köşe yarıçapı", "mm", 2, { when: (v) => ["step", "own"].includes(v.notch) }), num("Kt", "Kt", "", 2, { when: (v) => v.notch === "own" }), num("sa", "Gerilme genliği", "MPa", 60), num("sm", "Ortalama gerilme", "MPa", 80), { k: "blocks", l: "Yük blokları (Miner)", t: "rows", cols: [["s", "Genlik MPa", 60], ["N", "Çevrim", 0]], d: [{ s: 60, N: 0 }] }, S(1.3)],
    run(v) {
      need(v.Rm > 0 && v.Re > 0, "Dayanım değerleri sıfırdan büyük olmalı"); need(v.notch !== "step" || (v.D > v.d && v.r > 0), "Büyük çap kesit çapından, köşe yarıçapı sıfırdan büyük olmalı");
      const [a, b] = SURFACE[v.surface], ka = Math.min(1, a * v.Rm ** b), kb = v.load === "axial" ? 1 : v.d <= 51 ? 1.24 * v.d ** -0.107 : 1.51 * v.d ** -0.157, kc = { bend: 1, axial: 0.85, twist: 0.59 }[v.load], Se = Math.min(0.5 * v.Rm, 700) * ka * kb * kc * RELIABLE[v.rel], tw = v.load === "twist" ? 1 : 0;
      const Kt = { none: 1, step: shoulder(v.d, v.D, v.r)[tw], key: tw ? 3 : 2.14, own: v.Kt }[v.notch], q = v.notch === "none" ? 0 : notch(v.Rm, v.notch === "key" ? 0.02 * v.d : v.r)[tw], Kf = 1 + q * (Kt - 1), A = Kf * v.sa, M = Kf * v.sm, Su = tw ? 0.67 * v.Rm : v.Rm, Sy = tw ? 0.577 * v.Re : v.Re;
      const good = 1 / (A / Se + M / Su), gerb = M > 0 ? 0.5 * (Su / M) ** 2 * (A / Se) * (-1 + Math.sqrt(1 + ((2 * M * Se) / (Su * A)) ** 2)) : Se / A, sod = 1 / (A / Se + M / Sy), ny = Sy / (A + M), life = (s) => { const rev = s / Math.max(1e-9, 1 - M / Su); if (rev <= Se) return Infinity; const f = 0.9 * Su, w = -Math.log10(f / Se) / 3, c = (f * f) / Se; return (rev / c) ** (1 / w); }, N = life(A), dmg = v.blocks.reduce((s, k) => s + (k.N > 0 ? k.N / life(Kf * k.s) : 0), 0);
      return { warn: N < 1e3 ? ["Ömür 1000 çevrimin altında; bu, gerilmeye dayalı yorulma hesabının dışındadır"] : [], rows: [["Sürekli dayanım", Se, "MPa"], ["Kt / q / Kf", `${say(Kt)} / ${say(q)} / ${say(Kf)}`, ""], ["Emniyet (Goodman)", good, "", good >= v.S], ["Emniyet (Gerber)", gerb, ""], ["Emniyet (Soderberg)", sod, ""], ["Akmaya karşı emniyet", ny, "", ny >= 1], ["Ömür", N === Infinity ? "Sonsuz" : say(N), N === Infinity ? "" : "çevrim"], ...(dmg > 0 || v.blocks.some((k) => k.N > 0) ? [["Miner hasar toplamı", dmg, "(en çok 1)", dmg <= 1]] : [])],
        steps: [["Katsayılar", "ka · kb · kc · ke", `${say(ka)} · ${say(kb)} · ${say(kc)} · ${say(RELIABLE[v.rel])}`], ["Sürekli dayanım", "Se = 0,5·Rm·ka·kb·kc·ke", `${say(Se)} MPa`], ["Çentik", "Kf = 1 + q·(Kt − 1)", say(Kf)], ["Goodman", "1/n = Kf·σa/Se + Kf·σm/Rm", say(good)]] };
    },
  },
  tensile: {
    label: "Çekme Deneyi", group: "mukavemet", icon: "ChartLine", src: "ISO 6892-1 tanımları",
    inputs: [num("d0", "Numune çapı", "mm", 10), num("L0", "Ölçü boyu", "mm", 50), num("Fe", "Akma kuvveti", "N", 27500), num("Fm", "En büyük kuvvet", "N", 40000), num("Fk", "Kopma kuvveti", "N", 31000), num("Lu", "Kopma sonrası boy", "mm", 61), num("du", "Kopma kesiti çapı", "mm", 6.3), num("E", "Elastisite modülü", "MPa", 210000)],
    run(v) {
      need(v.d0 > 0 && v.L0 > 0 && v.du > 0 && v.Fm >= v.Fe, "Çaplar ve boylar sıfırdan büyük, en büyük kuvvet akma kuvvetinden küçük olmamalı");
      const A = (PI * v.d0 ** 2) / 4, U = (PI * v.du ** 2) / 4, Re = v.Fe / A, Rm = v.Fm / A;
      return { warn: [], rows: [["Akma dayanımı", Re, "MPa"], ["Çekme dayanımı", Rm, "MPa"], ["Kopma uzaması", (100 * (v.Lu - v.L0)) / v.L0, "%"], ["Kesit daralması", 100 * (1 - U / A), "%"], ["Akma oranı Re/Rm", Re / Rm, ""], ["Gerçek kopma gerilmesi", v.Fk / U, "MPa"], ["Esneklik enerjisi", (Re * Re) / (2 * v.E), "MJ/m³"]], steps: [["İlk kesit", "S0 = π·d0²/4", `${say(A)} mm²`], ["Akma", "Re = Fe/S0", `${say(Re)} MPa`], ["Çekme", "Rm = Fm/S0", `${say(Rm)} MPa`]] };
    },
  },
};
