// Belts, bevel and worm gears, couplings, clutches, brakes and flywheels. Same form as in machcalc.js.
import { BOLTS, CLASSES, classOf, keyFor } from "./machtables";
import { toothForm } from "./machform";
import { DRIVE, PI, S, deg, driven, line, need, num, rad, roundUp, same, say, sel, sq } from "./machfields";

const mu = (d) => num("mu", "Sürtünme katsayısı", "", d), press = (d, l = "Yüzey basıncı sınırı") => num("p", l, "MPa", d);
const T0 = ["Hesap torku", "T = 9549·P/n·KA"], tq = (T) => [...T0, `${say(T)} N·m`], open = (d1, d2, a) => { const w = Math.asin((d2 - d1) / (2 * a)); return { al: PI - 2 * w, L: 2 * a * Math.cos(w) + (PI / 2) * (d1 + d2) + w * (d2 - d1) }; };
const crossed = (d1, d2, a) => { const w = Math.asin((d1 + d2) / (2 * a)); return { al: PI + 2 * w, L: 2 * a * Math.cos(w) + (PI / 2 + w) * (d1 + d2) }; };
// Narrow V belts: [datum width, height, kg/m, reference length, groove distance, groove edge, depth below the datum line, above it]
export const VBELTS = { SPZ: [8.5, 8, 0.07, 1600, 12, 8, 9, 2], SPA: [11, 10, 0.12, 2500, 15, 10, 11, 2.75], SPB: [14, 13, 0.2, 3550, 19, 12.5, 14, 3.5], SPC: [19, 18, 0.37, 5600, 25.5, 17, 19, 4.8] };
const R40 = [630, 710, 800, 900, 1000, 1120, 1250, 1400, 1600, 1800, 2000, 2240, 2500, 2800, 3150, 3550, 4000, 4500, 5000, 5600, 6300, 7100, 8000, 9000, 10000, 11200, 12500];
const wormFriction = (vs) => 0.103 * Math.exp(-0.11 * (vs * 196.85) ** 0.45) + 0.012;

export const DRIVES = {
  flat: {
    label: "Düz Kayış Tasarımı", group: "aktarma", icon: "Infinity", src: "Eytelwein bağıntısı, eğilme ve merkezkaç gerilmesiyle",
    inputs: [...DRIVE(7.5, 1450, 1.2), num("d1", "Döndüren kasnak çapı", "mm", 160), num("d2", "Döndürülen kasnak çapı", "mm", 400), num("a", "Eksen aralığı", "mm", 1000), sel("way", "Düzen", "open", [["open", "Açık"], ["cross", "Çapraz (ters yön)"]]), mu(0.3), num("slip", "Kayma", "%", 1.5), num("t", "Kayış kalınlığı", "mm", 5), num("b", "Kayış genişliği (0: hesapla)", "mm", 0), num("rho", "Kayış yoğunluğu", "kg/dm³", 1.1), num("Eb", "Eğilme modülü", "MPa", 80), num("s", "Kayış gerilme sınırı", "MPa", 4), num("fz", "Eğilme sıklığı sınırı", "1/s", 20), num("B1", "Döndüren mil çapı", "mm", 38), num("B2", "Döndürülen mil çapı", "mm", 45)],
    run(v) {
      need(v.a > (v.d1 + v.d2) / 2, "Eksen aralığı kasnaklar için çok küçük"); need(v.t > 0, "Kayış kalınlığı sıfırdan büyük olmalı");
      const g = (v.way === "open" ? open : crossed)(Math.min(v.d1, v.d2), Math.max(v.d1, v.d2), v.a), u = (PI * v.d1 * v.n) / 60000, F = (1000 * v.P * v.KA) / u, m = Math.exp(v.mu * g.al), E1 = (F * m) / (m - 1), sc = (v.rho * u * u) / 1000, sb = (v.Eb * v.t) / Math.min(v.d1, v.d2), room = v.s - sc - sb; need(room > 0, "Eğilme ve merkezkaç gerilmesi tek başına sınırı aşıyor; kalınlığı veya hızı küçültün");
      const wish = E1 / (room * v.t), b = v.b || roundUp(wish, 5), Fc = sc * b * v.t, F1 = E1 + Fc, F2 = E1 - F + Fc, top = F1 / (b * v.t) + sb, fb = (2000 * u) / g.L, Fs = Math.sqrt(sq(E1) + sq(E1 - F) - 2 * E1 * (E1 - F) * Math.cos(g.al)), B = roundUp(b * 1.1 + 5, 5);
      return { out: { kind: "flat", d: [v.d1, v.d2], a: v.a, B, b, bore: [v.B1, v.B2] }, warn: deg(g.al) < 120 ? ["Küçük kasnaktaki sarım açısı 120°'den küçük"] : [],
        rows: [["Çıkış devri", ((v.n * v.d1) / v.d2) * (1 - v.slip / 100), "dev/dk"], ["Kayış hızı", u, "m/s"], ["Sarım açısı", deg(g.al), "°"], ["Kayış boyu", say(g.L, 5), "mm"], ["Çevre kuvveti", F, "N"], ["Sıkı / gevşek kol", `${say(F1)} / ${say(F2)}`, "N"], ["Kayış genişliği", b, `mm (gereken ${say(wish)})`, b >= wish - 1e-9], ["En büyük gerilme", top, `MPa (en çok ${say(v.s)})`, top <= v.s + 1e-9], ["Ön gerilme kuvveti", (F1 + F2) / 2, "N"], ["Mile gelen kuvvet", Fs, "N"], ["Eğilme sıklığı", fb, `1/s (en çok ${say(v.fz)})`, fb <= v.fz]],
        steps: [["Gergi oranı", "m = e^(µ·α)", say(m)], ["Sıkı kol", "F1 = F·m/(m − 1) + Fc", `${say(F1)} N`], ["Eğilme gerilmesi", "σb = Eb·t/d1", `${say(sb)} MPa`], ["Merkezkaç gerilmesi", "σc = ρ·v²", `${say(sc)} MPa`]] };
    },
  },
  vbelt: {
    label: "V Kayış Tasarımı", group: "aktarma", icon: "Infinity", src: "DIN 7753 dar V kayış, ISO 4183 kasnak", note: "Bir kayışın gücünü üreticinin tablosundan küçük kasnak çapı ve devrine göre yazın.",
    inputs: [...DRIVE(11, 1460, 1.3), sel("pr", "Profil", "SPA", same(Object.keys(VBELTS))), num("d1", "Küçük kasnak datum çapı", "mm", 125), num("i", "Çevrim oranı", "", 2.5), num("a", "Yaklaşık eksen aralığı", "mm", 600), num("PN", "Bir kayışın gücü (katalog)", "kW", 3.6), mu(0.25), num("be", "Kanal açısı", "°", 38), num("fz", "Eğilme sıklığı sınırı", "1/s", 100), num("B1", "Küçük kasnak mil çapı", "mm", 38), num("B2", "Büyük kasnak mil çapı", "mm", 45)],
    run(v) {
      const [w, , q, Lr, e, f, hd, ha] = VBELTS[v.pr], d2 = v.d1 * v.i, u = (PI * v.d1 * v.n) / 60000; need(v.PN > 0 && v.i >= 1, "Kayış gücü sıfırdan, çevrim oranı 1'den küçük olamaz"); need(v.a > (v.d1 + d2) / 2, "Eksen aralığı kasnaklar için çok küçük");
      const L = R40.reduce((m, x) => (Math.abs(x - open(v.d1, d2, v.a).L) < Math.abs(m - open(v.d1, d2, v.a).L) ? x : m)); let lo = (d2 + v.d1) / 2 + 1, hi = 20000; for (let k = 0; k < 80; k++) { const m = (lo + hi) / 2; if (open(v.d1, d2, m).L < L) lo = m; else hi = m; }
      const a = lo, al = open(v.d1, d2, a).al, ca = 1.25 * (1 - 5 ** (-deg(al) / 180)), cl = (L / Lr) ** 0.19, need1 = (v.KA * v.P) / (v.PN * ca * cl), z = Math.ceil(need1 - 1e-9), F = (1000 * v.KA * v.P) / u, m = Math.exp((v.mu / Math.sin(rad(v.be / 2))) * al), F1 = ((F / z) * m) / (m - 1), F2 = F1 - F / z, Fc = q * u * u, fb = (2000 * u) / L;
      return { out: { kind: "v", d: [v.d1, d2], a, B: (z - 1) * e + 2 * f, z, e, f, w, hd, ha, be: v.be, bore: [v.B1, v.B2], pr: v.pr }, warn: u > 40 ? ["Kayış hızı 40 m/s'yi aşıyor"] : [],
        rows: [["Büyük kasnak datum çapı", d2, "mm"], ["Kayış hızı", u, "m/s"], ["Standart kayış boyu", L, "mm"], ["Gerçek eksen aralığı", a, "mm"], ["Sarım açısı", deg(al), "°", deg(al) >= 120], ["Kayış sayısı", z, `adet (gereken ${say(need1)})`], ["Bir kayışta sıkı / gevşek kol", `${say(F1 + Fc)} / ${say(F2 + Fc)}`, "N"], ["Bir kayışın ön gerilmesi", (F1 + F2) / 2 + Fc, "N"], ["Mile gelen kuvvet", z * Math.sqrt(F1 * F1 + F2 * F2 - 2 * F1 * F2 * Math.cos(al)), "N"], ["Eğilme sıklığı", fb, `1/s (en çok ${say(v.fz)})`, fb <= v.fz], ["Kasnak genişliği", (z - 1) * e + 2 * f, "mm"]],
        steps: [["Sarım katsayısı", "cα = 1,25·(1 − 5^(−α/180°))", say(ca)], ["Boy katsayısı", "cL = (Ld/Lref)^0,19", say(cl)], ["Kayış sayısı", "z = KA·P/(PN·cα·cL)", `${say(need1)} → ${z}`]] };
    },
  },
  steppulley: {
    label: "Kademeli Kasnak", group: "aktarma", icon: "ChartBarDecreasing", src: "Geometrik dizi, her kademede aynı kayış boyu",
    inputs: [...DRIVE(3, 1000, 1), num("n1", "En küçük çıkış devri", "dev/dk", 250), num("n2", "En büyük çıkış devri", "dev/dk", 1000), num("k", "Kademe sayısı", "", 4), num("d1", "Döndüren kasnak, en yavaş kademe", "mm", 120), num("a", "Eksen aralığı", "mm", 800), sel("way", "Düzen", "open", [["open", "Açık"], ["cross", "Çapraz"]]), mu(0.3), num("b", "Kademe genişliği", "mm", 50), num("B1", "Döndüren mil çapı", "mm", 35), num("B2", "Döndürülen mil çapı", "mm", 40)],
    run(v) {
      const k = Math.round(v.k); need(k >= 2 && k <= 8 && v.n2 > v.n1 && v.n1 > 0, "2 ile 8 arası kademe ve artan devirler yazın");
      const q = (v.n2 / v.n1) ** (1 / (k - 1)), N = Array.from({ length: k }, (_, i) => v.n1 * q ** i), belt = v.way === "open" ? open : crossed, D0 = (v.d1 * v.n) / v.n1; need((v.d1 + D0) / 2 < v.a, "Eksen aralığı kasnaklar için çok küçük");
      const L = belt(v.d1, D0, v.a).L, pair = N.map((n) => { const i = v.n / n; let lo = 1, hi = 4000; for (let j = 0; j < 80; j++) { const m = (lo + hi) / 2; if ((m * (1 + i)) / 2 >= v.a || belt(m, m * i, v.a).L > L) hi = m; else lo = m; } return [lo, lo * i]; });
      const u = (PI * v.d1 * v.n) / 60000, F = (1000 * v.P * v.KA) / u, al = v.way === "open" ? PI - 2 * Math.asin(Math.abs(D0 - v.d1) / (2 * v.a)) : belt(v.d1, D0, v.a).al, m = Math.exp(v.mu * al);
      return { out: { kind: "step", pairs: pair, b: v.b, a: v.a, bore: [v.B1, v.B2] }, warn: [], table: { head: ["Kademe", "Devir", "Döndüren Ø", "Döndürülen Ø"], rows: pair.map((p, i) => [String(i + 1), say(N[i]), say(p[0]), say(p[1])]) }, rows: [["Kademe oranı", q, ""], ["Çıkış devirleri", N.map((n) => say(n)).join(" · "), "dev/dk"], ["Kayış boyu", say(L, 5), "mm"], ["Sıkı kol (en yavaş)", (F * m) / (m - 1), "N"], ["Çıkış torku en yavaş / en hızlı", `${say((9549.3 * v.P * v.KA) / v.n1)} / ${say((9549.3 * v.P * v.KA) / v.n2)}`, "N·m"]], steps: [["Kademe oranı", "φ = (nmax/nmin)^(1/(k−1))", say(q)], ["Çaplar", "Her kademede L aynı, D/d = n1/n", ""]] };
    },
  },
  cvt: {
    label: "Variatör", group: "aktarma", icon: "Settings2", src: "Ayarlı konik kasnak geometrisi",
    inputs: [...DRIVE(4, 1450, 1), sel("kind", "Düzen", "two", [["two", "İki ayarlı kasnak"], ["one", "Bir ayarlı, bir sabit kasnak"]]), num("dmin", "En küçük etkin çap", "mm", 90), num("dmax", "En büyük etkin çap", "mm", 250), num("d2", "Sabit kasnak çapı", "mm", 200, { when: (v) => v.kind === "one" }), num("a", "Eksen aralığı", "mm", 400), num("be", "Kanal açısı", "°", 30), mu(0.25), num("S", "Kaymaya karşı emniyet", "", 1.5)],
    run(v) {
      need(v.dmax > v.dmin && v.dmin > 0, "En büyük çap en küçükten büyük olmalı"); const two = v.kind === "two", hi = (v.n * v.dmax) / (two ? v.dmin : v.d2), lo = (v.n * v.dmin) / (two ? v.dmax : v.d2), D = two ? v.dmax : v.d2; need(v.a > (D + v.dmin) / 2, "Eksen aralığı kasnaklar için çok küçük");
      const g = open(Math.min(v.dmin, D), Math.max(v.dmin, D), v.a), u = (PI * v.dmin * v.n) / 60000, F = (1000 * v.P * v.KA) / u, m = Math.exp((v.mu / Math.sin(rad(v.be / 2))) * g.al), dx = (v.dmax - v.dmin) * Math.tan(rad(v.be / 2));
      return { warn: [], rows: [["Çıkış devri", `${say(lo)} – ${say(hi)}`, "dev/dk"], ["Ayar oranı", hi / lo, ""], ["Kayış boyu", say(g.L, 5), "mm"], ["Yarım kasnağın eksenel yolu", dx, "mm"], ["Çıkış torku", `${say((9549.3 * v.P * v.KA) / hi)} – ${say((9549.3 * v.P * v.KA) / lo)}`, "N·m"], ["En büyük kol kuvveti", (F * m) / (m - 1), "N"], ["Gereken eksenel baskı", (v.S * F * Math.cos(rad(v.be / 2))) / (2 * v.mu), "N"]], steps: [["Eksenel yol", "Δx = (dmax − dmin)·tan(β/2)", `${say(dx)} mm`], ["Eksenel baskı", "Fa = S·F·cos(β/2)/(2·µ)", ""]] };
    },
  },
  bevel: {
    label: "Konik Dişli", group: "aktarma", icon: "Cog", src: "Tredgold eşdeğer dişlisi, ISO 10300 (sadeleştirilmiş)",
    inputs: [num("m", "Dış modül", "mm", 4), num("z1", "Pinyon diş sayısı", "", 20), num("z2", "Çark diş sayısı", "", 40), num("b", "Diş genişliği", "mm", 28), ...DRIVE(5, 1450, 1.25), num("sF", "Diş dibi sınırı", "MPa", 200), num("sH", "Yüzey sınırı", "MPa", 700), num("B1", "Pinyon mil çapı", "mm", 25), num("B2", "Çark mil çapı", "mm", 35)],
    run(v) {
      need(v.m > 0 && v.z1 >= 10 && v.z2 >= v.z1, "Pinyon en az 10 dişli, çark pinyondan küçük olmamalı"); const z = [v.z1, v.z2], dl = [Math.atan(v.z1 / v.z2), Math.atan(v.z2 / v.z1)], R = (v.m / 2) * Math.hypot(...z), d = z.map((q) => q * v.m), dm = d.map((q, i) => q - v.b * Math.sin(dl[i])), T = driven(v), Ft = (2000 * T) / dm[0], t20 = Math.tan(rad(20)), mm = dm[0] / v.z1; need(v.b < R, "Diş genişliği koni boyundan küçük olmalı");
      const sF = z.map((q, i) => { const f = toothForm(q / Math.cos(dl[i]), 0); return (Ft / (v.b * mm)) * f.YF * f.YS; }), dv = dm.map((q, i) => q / Math.cos(dl[i])), sH = 189.8 * 2.495 * Math.sqrt((Ft / (v.b * dv[0])) * (1 + dv[0] / dv[1]));
      return { out: { m: v.m, z, dl, R, b: v.b, d, bore: [v.B1, v.B2] }, warn: [], rows: [["Koni açıları", `${say(deg(dl[0]))} / ${say(deg(dl[1]))}`, "°"], ["Dış bölüm çapları", d.map((q) => say(q)).join(" / "), "mm"], ["Orta çaplar", dm.map((q) => say(q)).join(" / "), "mm"], ["Çevre / radyal / eksenel kuvvet", [Ft, Ft * t20 * Math.cos(dl[0]), Ft * t20 * Math.sin(dl[0])].map((q) => say(q)).join(" / "), "N (pinyon)"], ["Pinyon diş dibi", sF[0], `MPa (en çok ${say(v.sF)})`, sF[0] <= v.sF], ["Çark diş dibi", sF[1], `MPa (en çok ${say(v.sF)})`, sF[1] <= v.sF], ["Yüzey gerilmesi", sH, `MPa (en çok ${say(v.sH)})`, sH <= v.sH], ["Genişlik / koni boyu", v.b / R, "(en çok 1/3)", v.b / R <= 1 / 3 + 1e-9]],
        steps: [["Koni boyu", "Re = m/2·√(z1² + z2²)", `${say(R)} mm`], tq(T), ["Çevre kuvveti", "Ft = 2·T/dm1", `${say(Ft)} N`], ["Eşdeğer diş sayısı", "zv = z/cos δ", z.map((q, i) => say(q / Math.cos(dl[i]))).join(" / ")]] };
    },
  },
  worm: {
    label: "Sonsuz Vida", group: "aktarma", icon: "Tornado", src: "DIN 3975 geometri; Shigley ve AGMA sürtünme, ısınma bağıntıları",
    inputs: [...DRIVE(4, 1450, 1.25), sel("z1", "Vida ağız sayısı", "2", same([1, 2, 3, 4])), num("z2", "Çark diş sayısı", "", 40), num("m", "Eksenel modül", "mm", 5), num("q", "Çap katsayısı q", "", 12), num("mu", "Sürtünme (0: hızdan hesapla)", "", 0), num("b2", "Çark genişliği", "mm", 40), num("sF", "Çark diş dibi sınırı", "MPa", 80), num("L", "Vida yatak açıklığı", "mm", 250), sel("fan", "Vida milinde fan", "1", [["1", "Var"], ["0", "Yok"]]), num("A", "Gövde soğutma yüzeyi (0: önerilen)", "m²", 0), num("t0", "Ortam sıcaklığı", "°C", 20), num("tz", "Yağ sıcaklığı sınırı", "°C", 93), num("B2", "Çark mil çapı", "mm", 45)],
    run(v) {
      need(v.m > 0 && v.q > 3 && v.z2 >= 20, "Modülü, q katsayısını ve çark diş sayısını denetleyin (z2 en az 20)");
      const z1 = +v.z1, i = v.z2 / z1, d1 = v.q * v.m, d2 = v.z2 * v.m, a = (d1 + d2) / 2, g = Math.atan(z1 / v.q), vs = (PI * d1 * v.n) / 60000 / Math.cos(g), mu = v.mu || wormFriction(vs), c = Math.cos(rad(20)), tg = Math.tan(g), eta = (c - mu * tg) / (c + mu / tg), rho = Math.atan(mu / c), T1 = (9549.3 * v.P) / v.n, T2 = T1 * i * eta, Ft2 = ((2000 * T2) / d2) * v.KA, W = Ft2 / (c * Math.cos(g) - mu * Math.sin(g)), Ft1 = W * (c * Math.sin(g) + mu * Math.cos(g)), Fr = W * Math.sin(rad(20));
      const sF = Ft2 / (PI * v.m * Math.cos(g) * v.b2 * 0.125), df1 = d1 - 2.4 * v.m, y = (Math.hypot(Ft1, Fr) * v.L ** 3) / (48 * 210000 * ((PI * df1 ** 4) / 64)), Ain = v.A ? v.A / 0.00064516 : 43.2 * (a / 25.4) ** 1.7, H = 33000 * (1 - eta) * (v.P / 0.7457), h = +v.fan ? v.n / 3940 + 0.13 : v.n / 6494 + 0.13, heat = v.t0 + H / (h * Ain) / 1.8;
      return { out: { m: v.m, z1, z2: v.z2, d1, d2, a, b2: v.b2, g, L: v.L, bore: v.B2 }, warn: g <= rho ? ["Çark vidayı geri döndüremez; ters yönde tahrik edilemez"] : [],
        rows: [["Çevrim oranı", i, ""], ["Çark devri", v.n / i, "dev/dk"], ["Bölüm çapları d1 / d2", `${say(d1)} / ${say(d2)}`, "mm"], ["Eksen aralığı", a, "mm"], ["Helis açısı", deg(g), "°"], ["Kayma hızı", vs, "m/s"], ["Verim", eta * 100, "%"], ["Kendini tutma", g <= rho ? "Tutar" : "Tutmaz", ""], ["Çıkış torku", T2, "N·m"], ["Çarkta çevre / vidada çevre / radyal", [Ft2, Ft1, Fr].map((q) => say(q)).join(" / "), "N"], ["Çark diş dibi", sF, `MPa (en çok ${say(v.sF)})`, sF <= v.sF], ["Yağ sıcaklığı", heat, `°C (en çok ${say(v.tz)})`, heat <= v.tz], ["Vida sehimi", y, `mm (en çok ${say(0.01 * v.m)})`, y <= 0.01 * v.m], ["Çark genişliği", v.b2, `mm (en çok ${say(0.67 * d1)})`, v.b2 <= 0.67 * d1 + 1e-9]],
        steps: [["Helis açısı", "tan γ = z1/q", `${say(deg(g))}°`], ["Sürtünme", "µ = 0,103·exp(−0,11·v^0,45) + 0,012", say(mu)], ["Verim", "η = (cos α − µ·tan γ)/(cos α + µ/tan γ)", say(eta)], ["Diş dibi", "σ = F/(pn·b·y), y = 0,125", `${say(sF)} MPa`]] };
    },
  },
  // ---------- couplings ----------
  flange: {
    label: "Flanşlı Kaplin", group: "kaplin", icon: "CircleDot", src: "Geçme cıvatalarında kesme ve ezilme, ön gerilmede sürtünme",
    inputs: [...DRIVE(15, 750, 1.5), num("d", "Mil çapı", "mm", 50), num("Db", "Cıvata dairesi", "mm", 130), num("z", "Cıvata sayısı", "", 4), sel("bolt", "Cıvata", "M12", same(Object.keys(BOLTS))), sel("cls", "Cıvata sınıfı", "8.8", same(CLASSES)), sel("kind", "Bağlantı", "fit", [["fit", "Alıştırma cıvatası"], ["pre", "Ön gerilmeli, sürtünmeyle"]]), num("t", "Flanş kalınlığı", "mm", 16), num("dh", "Göbek dış çapı", "mm", 90), num("L", "Göbek boyu", "mm", 70), mu(0.2), num("Sr", "Kaymaya karşı emniyet", "", 1.3), S(2), press(120, "Delik basıncı sınırı")],
    run(v) {
      const T = driven(v), F = (2000 * T) / (v.Db * v.z), b = BOLTS[v.bolt], [Re] = classOf(v.cls, b.d), fitted = v.kind === "fit"; need(v.Db - b.s * 1.2 > v.dh, "Cıvatalar göbeğe değiyor; cıvata dairesini büyütün"); need(v.dh > v.d * 1.3, "Göbek dış çapı mil için çok küçük");
      const t = (4 * F) / (PI * b.d ** 2), p = F / (b.d * v.t), Fv = (v.Sr * F) / v.mu, s = Fv / b.As, th = (2000 * T) / (PI * v.dh ** 2 * v.t), k = keyFor(v.d), pk = (4000 * T) / (v.d * k.h * (v.L - 4 - k.b));
      return { out: { kind: "flange", d: v.d, Db: v.Db, z: v.z, bolt: b, cls: v.cls, t: v.t, dh: v.dh, L: v.L, D: Math.ceil((v.Db + 3 * b.d) / 5) * 5, fitted }, warn: [], rows: [["Hesap torku", T, "N·m"], ["Bir cıvataya düşen kuvvet", F, "N"], ...(fitted ? [["Cıvatada kesme", t, `MPa (en çok ${say((0.577 * Re) / v.S)})`, t <= (0.577 * Re) / v.S], ["Delikte ezilme", p, `MPa (en çok ${say(v.p)})`, p <= v.p]] : [["Gereken ön gerilme", Fv, "N"], ["Cıvatada çekme", s, `MPa (en çok ${say(Re / v.S)})`, s <= Re / v.S]]), ["Göbek flanş kökünde kesme", th, "MPa (dökme demirde en çok 30)", th <= 30], ["Kamada basınç", pk, `MPa (en çok ${say(v.p)})`, pk <= v.p]],
        steps: [tq(T), ["Cıvata kuvveti", "F = 2·T/(Db·z)", `${say(F)} N`], ["Göbek kökü", "τ = 2·T/(π·dh²·t)", `${say(th)} MPa`]] };
    },
  },
  sleeve: {
    label: "Kovanlı Kaplin", group: "kaplin", icon: "Cylinder", src: "Kovan D = 2d + 13, L = 3,5d; kama DIN 6885",
    inputs: [...DRIVE(15, 1000, 1.5), num("d", "Mil çapı", "mm", 40), num("ts", "Kovan kayma sınırı", "MPa", 15), num("tk", "Kama kayma sınırı", "MPa", 60), press(100, "Kama basınç sınırı")],
    run(v) {
      const T = driven(v), D = Math.ceil(2 * v.d + 13), L = roundUp(3.5 * v.d, 5), k = keyFor(v.d); need(k, "Mil çapı 6 ile 230 mm arasında olmalı"); const l = L / 2, t = (16000 * T * D) / (PI * (D ** 4 - v.d ** 4)), tk = (2000 * T) / (v.d * k.b * l), p = (4000 * T) / (v.d * k.h * l);
      return { out: { kind: "sleeve", d: v.d, D, L, key: k }, warn: [], rows: [["Hesap torku", T, "N·m"], ["Kovan ölçüsü D × L", `${D} × ${L}`, "mm"], ["Kovanda kayma", t, `MPa (en çok ${say(v.ts)})`, t <= v.ts], ["Kamada kesme", tk, `MPa (en çok ${say(v.tk)})`, tk <= v.tk], ["Kamada basınç", p, `MPa (en çok ${say(v.p)})`, p <= v.p]], steps: [tq(T), ["Kovan", "τ = 16·T·D/(π·(D⁴ − d⁴))", `${say(t)} MPa`], ["Kama", "p = 4·T/(d·h·L/2)", `${say(p)} MPa`]] };
    },
  },
  muff: {
    label: "Zarflı Kaplin", group: "kaplin", icon: "Cylinder", src: "Zarf D = 2,5d, L = 3,5d; sürtünmeyle ileten",
    inputs: [...DRIVE(15, 1000, 1.5), num("d", "Mil çapı", "mm", 50), sel("z", "Cıvata sayısı", "6", same([4, 6, 8, 10])), sel("bolt", "Cıvata", "M12", same(Object.keys(BOLTS))), sel("cls", "Cıvata sınıfı", "8.8", same(CLASSES)), S(2), mu(0.3), press(60)],
    run(v) {
      const T = driven(v), b = BOLTS[v.bolt], [Re] = classOf(v.cls, b.d), F = ((PI * b.d3 ** 2) / 4) * (Re / v.S), one = v.z / 2, cap = (v.mu * PI * one * F * v.d) / 2000, D = 2.5 * v.d, L = 3.5 * v.d, p = (one * F) / (v.d * (L / 2));
      return { warn: [], rows: [["Hesap torku", T, "N·m"], ["Zarf ölçüsü D × L", `${say(D)} × ${say(L)}`, "mm"], ["İletilebilen tork", cap, "N·m", cap >= T], ["Yüzey basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Bir cıvatanın sıkma kuvveti", F, "N"]], steps: [tq(T), ["İletilebilen", "T = µ·π·(z/2)·F·d/2", `${say(cap)} N·m`]] };
    },
  },
  pinbush: {
    label: "Pimli Burçlu Kaplin", group: "kaplin", icon: "CircleDot", src: "Kauçuk burçta basınç, pimde eğilme",
    inputs: [...DRIVE(15, 1000, 1.5), num("d", "Mil çapı", "mm", 40), sel("z", "Pim sayısı", "6", same([4, 6, 8])), num("dp", "Pim çapı", "mm", 16), num("Do", "Burç dış çapı", "mm", 32), num("lb", "Burç boyu", "mm", 32), num("Db", "Pim dairesi", "mm", 160), num("c", "Flanş aralığı", "mm", 5), press(1, "Burç basınç sınırı"), num("sb", "Pim eğilme sınırı", "MPa", 150), num("ts", "Pim kesme sınırı", "MPa", 80)],
    run(v) {
      const T = driven(v), F = (2000 * T) / (+v.z * v.Db), p = F / (v.Do * v.lb), sb = (F * (v.lb / 2 + v.c) * 32) / (PI * v.dp ** 3), t = (4 * F) / (PI * v.dp ** 2), u = (PI * v.Db * v.n) / 60000, dh = roundUp(1.8 * v.d, 5); need(v.Do > v.dp && v.Db - v.Do > dh + 4, "Burçlar göbeğe değiyor; pim dairesini büyütün"); need(PI * v.Db > +v.z * v.Do * 1.3, "Burçlar pim dairesine sığmıyor");
      return { out: { kind: "pinbush", d: v.d, z: +v.z, dp: v.dp, Do: v.Do, lb: v.lb, Db: v.Db, c: v.c, dh, D: roundUp(v.Db + v.Do + 16, 5), L: roundUp(1.6 * v.d, 5) }, warn: [], rows: [["Hesap torku", T, "N·m"], ["Bir pime düşen kuvvet", F, "N"], ["Burçta basınç", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Pimde eğilme", sb, `MPa (en çok ${say(v.sb)})`, sb <= v.sb], ["Pimde kesme", t, `MPa (en çok ${say(v.ts)})`, t <= v.ts], ["Pim dairesinde hız", u, "m/s (en çok 30)", u <= 30]], steps: [tq(T), ["Pim kuvveti", "F = 2·T/(z·D1)", `${say(F)} N`], ["Eğilme", "σ = 32·F·(l/2 + c)/(π·d³)", `${say(sb)} MPa`]] };
    },
  },
  elastic: {
    label: "Elastik Kaplin Seçimi", group: "kaplin", icon: "Waves", src: "DIN 740-2 çalışma katsayıları",
    inputs: [num("P", "Motor gücü", "kW", 15), num("n", "Devir", "dev/dk", 1460), num("ks", "Kalkış torku / anma torku", "", 2.5), num("JA", "Tahrik tarafı ataleti", "kg·m²", 0.05), num("JL", "Yük tarafı ataleti", "kg·m²", 0.2), sel("SA", "Darbe", "1.8", [["1.5", "Hafif"], ["1.8", "Orta"], ["2.5", "Ağır"]]), sel("Sz", "Saatte kalkış", "1", [["1", "100'e kadar"], ["1.2", "200'e kadar"], ["1.4", "400'e kadar"], ["1.6", "800'e kadar"]]), sel("St", "Çevre sıcaklığı", "1", [["1", "30 °C'ye kadar"], ["1.2", "40 °C"], ["1.4", "60 °C"], ["1.8", "80 °C"]]), num("TN", "Katalog anma torku", "N·m", 160), num("TX", "Katalog en büyük torku", "N·m", 400), num("nx", "Katalog en yüksek devri", "dev/dk", 6000)],
    run(v) {
      const T = (9549.3 * v.P) / v.n, a = T * v.St, M = v.JL / (v.JA + v.JL || 1), b = T * v.ks * M * v.SA * v.Sz * v.St;
      return { warn: [], rows: [["Motorun anma torku", T, "N·m"], ["Gereken anma torku", a, `N·m (seçilen ${say(v.TN)})`, v.TN >= a], ["Gereken en büyük tork", b, `N·m (seçilen ${say(v.TX)})`, v.TX >= b], ["Devir", v.n, `dev/dk (en çok ${say(v.nx)})`, v.n <= v.nx]], steps: [["Atalet payı", "M = JL/(JA + JL)", say(M)], ["En büyük tork", "TAS·M·SA·Sz·St", `${say(b)} N·m`]] };
    },
  },
  gearcoup: {
    label: "Dişli Kaplin", group: "kaplin", icon: "Cog", src: "Diş yan yüzey basıncı ve kesmesi",
    inputs: [...DRIVE(15, 1000, 1.5), num("m", "Modül", "mm", 2.5), num("z", "Diş sayısı", "", 40), num("b", "Diş genişliği", "mm", 20), num("psi", "Yük taşıyan diş payı", "", 0.5), press(20), num("ts", "Diş kesme sınırı", "MPa", 80), num("al", "Açısal kaçıklık", "°", 0.5), num("alz", "Kaçıklık sınırı", "°", 1.5)],
    run(v) {
      const T = driven(v), D = v.m * v.z, p = (2000 * T) / (v.psi * v.z * v.b * 0.9 * v.m * D), t = (2000 * T) / (D * v.psi * v.z * v.b * ((PI * v.m) / 2));
      return { warn: [], rows: [["Hesap torku", T, "N·m"], ["Bölüm çapı", D, "mm"], ["Yan yüzey basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Dişte kesme", t, `MPa (en çok ${say(v.ts)})`, t <= v.ts], ["Açısal kaçıklık", v.al, `° (en çok ${say(v.alz)})`, v.al <= v.alz], ["Çevre hızı", (PI * D * v.n) / 60000, "m/s"]], steps: [tq(T), ["Basınç", "p = 2·T/(ψ·z·b·0,9m·D)", `${say(p)} MPa`]] };
    },
  },
  oldham: {
    label: "Oldham Kaplini", group: "kaplin", icon: "Plus", src: "Dilde üçgen basınç dağılımı",
    inputs: [...DRIVE(15, 1000, 1.5), num("D", "Ara disk çapı", "mm", 100), num("h", "Dil yüksekliği", "mm", 12), num("e", "Eksen kaçıklığı", "mm", 2), mu(0.1), press(15)],
    run(v) {
      const T = driven(v), p = (6000 * T) / (v.h * v.D ** 2), N = (p * v.h * v.D) / 2, W = 2 * v.mu * N * ((4 * v.e * v.n) / 60000);
      return { warn: [], rows: [["Hesap torku", T, "N·m"], ["En büyük basınç", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Sürtünme kaybı", W, "W"]], steps: [tq(T), ["Basınç", "p = 6·T/(h·D²)", `${say(p)} MPa`], ["Kayma hızı", "v = 4·e·n", `${say((4 * v.e * v.n) / 60000)} m/s`]] };
    },
  },
  cardan: {
    label: "Kardan Mafsalı", group: "kaplin", icon: "X", src: "Hooke mafsalı kinematiği",
    inputs: [num("P", "Güç", "kW", 15), num("n", "Giriş devri", "dev/dk", 1000), num("be", "Kırılma açısı", "°", 15), num("R", "Haç kolu yarıçapı", "mm", 30), sel("kind", "Düzen", "one", [["one", "Tek mafsal"], ["two", "Çift mafsal, eşit açılı"]]), num("dz", "Dalgalanma sınırı", "%", 10)],
    run(v) {
      need(v.be >= 0 && v.be < 45, "Kırılma açısı 45°'den küçük olmalı"); const c = Math.cos(rad(v.be)), T = (9549.3 * v.P) / v.n, w = (2 * PI * v.n) / 60, sw = v.kind === "two" ? 0 : 100 * (1 / c - c), s2 = 1 - c * c, acc = Math.max(...line(0, 180, 720, (x) => { const q = rad(x); return (w * w * c * s2 * Math.abs(Math.sin(2 * q))) / (1 - s2 * Math.cos(q) ** 2) ** 2; }).map((q) => q[1]));
      return { warn: [], rows: [["Hız oranı", v.kind === "two" ? "1 (sabit)" : `${say(c)} – ${say(1 / c)}`, ""], ["Hız dalgalanması", sw, `% (en çok ${say(v.dz)})`, sw <= v.dz], ["En büyük çıkış torku", T / c, "N·m"], ["Haç pimindeki kuvvet", (500 * T) / (c * v.R), "N"], ["En büyük açısal ivme", v.kind === "two" ? 0 : acc, "rad/s²"]], steps: [["Hız oranı", "cos β ≤ ω2/ω1 ≤ 1/cos β", ""], ["Pim kuvveti", "F = T/(2·R·cos β)", ""]], charts: [{ title: "Hız oranı ω2/ω1", unit: "", xl: "açı °", min: 0.9 * c, pts: line(0, 360, 120, (x) => c / (1 - s2 * Math.cos(rad(x)) ** 2)) }] };
    },
  },
  jaw: {
    label: "Çeneli Kavrama", group: "kaplin", icon: "Columns3", src: "Çenede basınç, kesme ve eğilme",
    inputs: [...DRIVE(15, 1000, 1.5), num("z", "Çene sayısı", "", 3), num("Di", "Çene iç çapı", "mm", 60), num("Do", "Çene dış çapı", "mm", 110), num("h", "Çene yüksekliği", "mm", 15), num("psi", "Yük taşıyan çene payı", "", 0.5), press(60), num("ts", "Kesme sınırı", "MPa", 50), num("sb", "Eğilme sınırı", "MPa", 80)],
    run(v) {
      need(v.Do > v.Di, "Dış çap iç çaptan büyük olmalı"); const T = driven(v), dm = (v.Di + v.Do) / 2, F = (2000 * T) / (v.psi * v.z * dm), b = (v.Do - v.Di) / 2, w = (PI * dm) / (2 * v.z), p = F / (b * v.h), t = F / (b * w), s = (6 * F * v.h) / (b * w * w);
      return { warn: [], rows: [["Hesap torku", T, "N·m"], ["Bir çeneye düşen kuvvet", F, "N"], ["Basınç", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Kesme", t, `MPa (en çok ${say(v.ts)})`, t <= v.ts], ["Eğilme", s, `MPa (en çok ${say(v.sb)})`, s <= v.sb]], steps: [tq(T), ["Çene kuvveti", "F = 2·T/(ψ·z·dm)", `${say(F)} N`], ["Çene eni", "w = π·dm/(2·z)", `${say(w)} mm`]] };
    },
  },
  disccl: {
    label: "Diskli Kavrama", group: "kaplin", icon: "Disc", src: "Düzgün aşınma ve düzgün basınç kabulleri",
    inputs: [num("T", "Tork", "N·m", 100), num("S", "Tork emniyeti", "", 1.5), num("Ri", "İç yarıçap", "mm", 40), num("Ro", "Dış yarıçap", "mm", 70), num("z", "Sürtünme yüzeyi sayısı", "", 2), mu(0.3), press(0.8, "Balata basınç sınırı"), num("J", "Hızlanan atalet", "kg·m²", 0.5), num("n", "Devir", "dev/dk", 1500)],
    run(v) {
      need(v.Ro > v.Ri && v.Ri > 0, "Dış yarıçap iç yarıçaptan büyük olmalı"); const T = v.T * v.S * 1000, F = (2 * T) / (v.mu * v.z * (v.Ri + v.Ro)), p = F / (2 * PI * v.Ri * (v.Ro - v.Ri)), rm = ((2 / 3) * (v.Ro ** 3 - v.Ri ** 3)) / (v.Ro ** 2 - v.Ri ** 2), Fp = T / (v.mu * v.z * rm), pp = Fp / (PI * (v.Ro ** 2 - v.Ri ** 2));
      return { warn: [], rows: [["Baskı kuvveti (düzgün aşınma)", F, "N"], ["En büyük basınç", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Baskı kuvveti (düzgün basınç)", Fp, "N"], ["Basınç (düzgün basınç)", pp, "MPa"], ["Kavramada ısı", 0.5 * v.J * sq((2 * PI * v.n) / 60), "J"]], steps: [["Düzgün aşınma", "F = 2·S·T/(µ·z·(Ri + Ro))", `${say(F)} N`], ["Düzgün basınç", "rm = 2/3·(Ro³ − Ri³)/(Ro² − Ri²)", `${say(rm)} mm`]] };
    },
  },
  conecl: {
    label: "Konik Kavrama", group: "kaplin", icon: "Triangle", src: "Düzgün aşınma kabulü",
    inputs: [...DRIVE(15, 1000, 1.5), num("D", "Büyük çap", "mm", 250), num("d", "Küçük çap", "mm", 200), num("al", "Yarım koni açısı", "°", 12), mu(0.3), press(0.35, "Balata basınç sınırı")],
    run(v) {
      need(v.D > v.d && v.al > 0, "Büyük çap küçük çaptan, açı sıfırdan büyük olmalı"); const T = driven(v), a = rad(v.al), dm = (v.D + v.d) / 2, F = (2000 * T * Math.sin(a)) / (v.mu * dm), Fe = (2000 * T * (Math.sin(a) + v.mu * Math.cos(a))) / (v.mu * dm), p = (2 * F) / (PI * v.d * (v.D - v.d));
      return { warn: Math.tan(a) < v.mu ? ["Açı küçük: kavrama kendini kilitler, ayırmak için kuvvet gerekir"] : [], rows: [["Hesap torku", T, "N·m"], ["Eksenel kuvvet", F, "N"], ["Devreye alma kuvveti", Fe, "N"], ["Balata basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Yüzey genişliği", (v.D - v.d) / (2 * Math.sin(a)), "mm"]], steps: [tq(T), ["Eksenel kuvvet", "F = 2·T·sin α/(µ·dm)", `${say(F)} N`]] };
    },
  },
  centrif: {
    label: "Merkezkaç Kavrama", group: "kaplin", icon: "RotateCw", src: "Yayla geri çekilen pabuçlar",
    inputs: [...DRIVE(4, 1000, 1.25), num("ks", "Kavramaya başlama devri / devir", "", 0.75), num("z", "Pabuç sayısı", "", 4), num("m", "Bir pabucun kütlesi", "kg", 1.1), num("rg", "Pabuç ağırlık merkezi yarıçapı", "mm", 90), num("Rd", "Kampana iç yarıçapı", "mm", 110), mu(0.25), num("th", "Pabuç temas açısı", "°", 60), num("b", "Pabuç genişliği", "mm", 40), press(0.2, "Balata basınç sınırı")],
    run(v) {
      need(v.ks > 0 && v.ks < 1, "Başlama devri oranı 0 ile 1 arasında olmalı"); const T = driven(v), w = (2 * PI * v.n) / 60, N = (v.m * v.rg * w * w * (1 - v.ks ** 2)) / 1000, cap = (v.z * v.mu * N * v.Rd) / 1000, p = N / (v.Rd * rad(v.th) * v.b);
      return { warn: [], rows: [["Hesap torku", T, "N·m"], ["Başlama devri", v.ks * v.n, "dev/dk"], ["İletilebilen tork", cap, "N·m", cap >= T], ["Gereken pabuç kütlesi", (v.m * T) / cap, "kg"], ["Balata basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p]], steps: [["Pabuç kuvveti", "N = m·rg·(ω² − ω0²)", `${say(N)} N`], ["Tork", "T = z·µ·N·Rd", `${say(cap)} N·m`]], charts: [{ title: "İletilebilen tork", unit: "N·m", xl: "dev/dk", pts: line(0, v.n * 1.2, 60, (n) => Math.max(0, (cap * ((n / v.n) ** 2 - v.ks ** 2)) / (1 - v.ks ** 2))) }] };
    },
  },
  safety: {
    label: "Emniyet Kavraması", group: "kaplin", icon: "ShieldCheck", src: "Yay baskılı sürtünmeli kavrama",
    inputs: [...DRIVE(15, 1000, 1.5), num("ks", "Kayma torku / hesap torku", "", 1.3), sel("z", "Sürtünme yüzeyi", "2", same([2, 4, 6])), mu(0.3), num("Ri", "İç yarıçap", "mm", 50), num("Ro", "Dış yarıçap", "mm", 80), press(1, "Balata basınç sınırı"), num("ts", "Bir kaymanın süresi", "s", 2)],
    run(v) {
      need(v.Ro > v.Ri && v.Ri > 0, "Dış yarıçap iç yarıçaptan büyük olmalı"); const T = driven(v), Ts = v.ks * T, F = (2000 * Ts) / (v.mu * v.z * (v.Ri + v.Ro)), p = F / (2 * PI * v.Ri * (v.Ro - v.Ri));
      return { warn: [], rows: [["Hesap torku", T, "N·m"], ["Kayma torku", Ts, "N·m"], ["Yay kuvveti", F, "N"], ["Balata basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Bir kaymada ısı", (Ts * ((2 * PI * v.n) / 60) * v.ts) / 1000, "kJ"]], steps: [tq(T), ["Yay kuvveti", "F = 2·Ts/(µ·z·(Ri + Ro))", `${say(F)} N`]] };
    },
  },
  hydro: {
    label: "Hidrodinamik Kavrama", group: "kaplin", icon: "Waves", src: "Türbomakine benzerlik bağıntısı",
    inputs: [num("P", "Motor gücü", "kW", 30), num("n", "Giriş devri", "dev/dk", 1500), num("s", "Anma kayması", "%", 3), num("rho", "Yağ yoğunluğu", "kg/m³", 860), num("lam", "Güç katsayısı λ (katalog)", "", 0.0013), num("Dc", "Seçilen profil çapı (0: hesapla)", "mm", 0)],
    run(v) {
      need(v.lam > 0 && v.rho > 0, "Güç katsayısı ve yoğunluk sıfırdan büyük olmalı"); const w = (2 * PI * v.n) / 60, T = (9549.3 * v.P) / v.n, D = 1000 * (T / (v.lam * v.rho * w * w)) ** 0.2;
      return { warn: [], rows: [["Giriş torku", T, "N·m"], ["Gereken profil çapı", D, "mm", !v.Dc || v.Dc >= D], ["Çıkış devri", v.n * (1 - v.s / 100), "dev/dk"], ["Verim", 100 - v.s, "%"], ["Isıya dönen güç", (v.P * v.s) / 100, "kW"]], steps: [["Profil çapı", "D = (T/(λ·ρ·ω²))^(1/5)", `${say(D)} mm`]] };
    },
  },
  // ---------- brakes and flywheel ----------
  bandbrake: {
    label: "Bantlı Fren", group: "fren", icon: "Infinity", src: "Eytelwein bağıntısı",
    inputs: [num("T", "Fren torku", "N·m", 400), num("D", "Kasnak çapı", "mm", 400), num("th", "Sarım açısı", "°", 270), mu(0.3), num("b", "Bant genişliği", "mm", 60), num("t", "Bant kalınlığı", "mm", 3), sel("end", "Kola bağlı uç", "loose", [["loose", "Gevşek uç"], ["tight", "Gergin uç"]]), num("c", "Bant ucu ile mafsal arası", "mm", 50), num("l", "Kol boyu", "mm", 600), press(0.5, "Balata basınç sınırı"), num("s", "Bant gerilme sınırı", "MPa", 80), num("n", "Devir", "dev/dk", 500)],
    run(v) {
      const m = Math.exp(v.mu * rad(v.th)), F = (2000 * v.T) / v.D, F2 = F / (m - 1), F1 = F2 + F, p = (2 * F1) / (v.b * v.D), s = F1 / (v.b * v.t), H = ((v.end === "loose" ? F2 : F1) * v.c) / v.l;
      return { warn: [], rows: [["Gergin / gevşek kol", `${say(F1)} / ${say(F2)}`, "N"], ["Balata basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Bant gerilmesi", s, `MPa (en çok ${say(v.s)})`, s <= v.s], ["Kol kuvveti", H, "N"], ["Fren gücü", (v.T * v.n) / 9549.3, "kW"]], steps: [["Gergi oranı", "e^(µ·θ)", say(m)], ["Çevre kuvveti", "F = 2·T/D", `${say(F)} N`]] };
    },
  },
  shoebrake: {
    label: "Pabuçlu Fren", group: "fren", icon: "PanelLeft", src: "Kısa pabuç kabulü",
    inputs: [num("T", "Fren torku", "N·m", 200), num("D", "Kasnak çapı", "mm", 320), mu(0.35), num("l", "Kol boyu", "mm", 700), num("x", "Mafsal ile pabuç arası", "mm", 250), num("c", "Sürtünme hattının mafsala uzaklığı", "mm", 60), sel("way", "Sürtünme kuvveti kola", "help", [["help", "Yardım eder"], ["hinder", "Karşı koyar"]]), num("b", "Pabuç genişliği", "mm", 60), num("Ls", "Pabuç boyu", "mm", 110), press(0.6, "Balata basınç sınırı"), num("n", "Devir", "dev/dk", 600)],
    run(v) {
      const N = (2000 * v.T) / (v.mu * v.D), k = (v.way === "help" ? -1 : 1) * v.mu * v.c, lock = v.x + k <= 0, F = Math.max(0, (N * (v.x + k)) / v.l), p = N / (v.b * v.Ls);
      return { warn: lock ? ["Fren kendini kilitler; mafsalın yerini değiştirin"] : [], rows: [["Normal kuvvet", N, "N"], ["Kol kuvveti", F, "N"], ["Balata basıncı", p, `MPa (en çok ${say(v.p)})`, p <= v.p], ["Kendini kilitleme", lock ? "Var" : "Yok", "", !lock], ["Fren gücü", (v.T * v.n) / 9549.3, "kW"]], steps: [["Normal kuvvet", "N = 2·T/(µ·D)", `${say(N)} N`], ["Kol dengesi", "P = N·(x ∓ µ·c)/l", `${say(F)} N`]] };
    },
  },
  flywheel: {
    label: "Volan", group: "fren", icon: "CircleDashed", src: "Enerji dalgalanması ve jant gerilmesi",
    inputs: [num("dE", "Enerji dalgalanması", "J", 3000), num("n", "Ortalama devir", "dev/dk", 600), num("Cs", "Hız dalgalanma katsayısı", "", 0.03), num("D", "Jantın ortalama çapı", "mm", 800), num("b", "Jant genişliği", "mm", 120), num("k", "Jantın ataletteki payı", "", 0.9), num("rho", "Yoğunluk", "kg/dm³", 7.2), num("s", "Jant gerilme sınırı", "MPa", 8), num("d", "Mil çapı", "mm", 70)],
    run(v) {
      need(v.Cs > 0 && v.dE > 0 && v.rho > 0 && v.b > 0, "Bütün değerler sıfırdan büyük olmalı"); const w = (2 * PI * v.n) / 60, J = v.dE / (v.Cs * w * w), m = (v.k * J) / sq(v.D / 2000), h = (m / (v.rho * PI * v.D * v.b)) * 1e6, u = (w * v.D) / 2000, s = (v.rho * u * u) / 1000; need(h < v.D / 3, "Jant bu çap için çok kalın; çapı veya genişliği büyütün");
      return { out: { kind: "flywheel", D: v.D, b: v.b, h: roundUp(h, 1), d: v.d }, warn: [], rows: [["Gereken atalet", J, "kg·m²"], ["Jant kütlesi", m, "kg"], ["Jant kalınlığı", h, "mm"], ["Çevre hızı", u, "m/s"], ["Jant gerilmesi", s, `MPa (en çok ${say(v.s)})`, s <= v.s]], steps: [["Atalet", "J = ΔE/(Cs·ω²)", `${say(J)} kg·m²`], ["Jant kütlesi", "m = k·J/R²", `${say(m)} kg`], ["Gerilme", "σ = ρ·v²", `${say(s)} MPa`]] };
    },
  },
  power: {
    label: "Güç, Tork, Dönme", group: "aktarma", icon: "Gauge", src: "Dönme hareketi bağıntıları",
    inputs: [num("P", "Güç", "kW", 7.5), num("n", "Devir", "dev/dk", 1450), num("d", "Kasnak / dişli çapı", "mm", 200), num("m", "Dönen kütle", "kg", 5), num("r", "Kütle merkezi yarıçapı", "mm", 10), num("R", "Diskin yarıçapı", "mm", 100)],
    run(v) { const w = (2 * PI * v.n) / 60, T = (9549.3 * v.P) / v.n; return { warn: [], rows: [["Açısal hız", w, "rad/s"], ["Tork", T, "N·m"], ["Çevre kuvveti", (2000 * T) / v.d, "N"], ["Çevre hızı", (w * v.d) / 2000, "m/s"], ["Merkezkaç kuvvet", (v.m * v.r * w * w) / 1000, "N"], ["Hareket enerjisi", 0.25 * v.m * sq((v.R / 1000) * w), "J"]], steps: [["Tork", "T = 9549·P/n", `${say(T)} N·m`], ["Merkezkaç", "F = m·r·ω²", ""], ["Enerji", "E = ½·J·ω², J = ½·m·R²", ""]] }; },
  },
};
