// The bench vice as one calculation: screw, nut, press fit of the nut, welds and handle. Same form as in machcalc.js.
import { fit } from "./iso286";
import { PI, deg, need, num, rad, roundUp, say, sel } from "./machfields";

// Screw steels [yield, E], trapezoidal threads [d, core diameter for strength, pitch], nut materials [yield, E, nu, allowed thread pressure, material of the model]
export const SCREWS = { S235: ["S235 (St37)", 225, "Çelik"], S355: ["S355 (St52)", 330, "S355 çelik"], C15: ["C15E", 450, "C45 çelik"], C45: ["C45", 340, "C45 çelik"] };
export const TR = [[10, 2], [12, 3], [16, 4], [20, 4], [24, 5], [28, 5], [32, 6], [36, 6], [40, 7], [44, 7], [50, 8], [60, 9]].flatMap(([d, P]) => (d === 16 ? [[16, 2], [16, 4]] : [[d, P]])).map(([d, P]) => ({ name: `Tr ${d}×${P}`, d, P, d3: d - P - (P <= 2 ? 0.5 : P <= 5 ? 0.5 : 1) }));
export const NUTS = { brass: ["CuZn39Pb3 pirinç", 130, 97000, 0.31, 10, "Pirinç"], steel: ["11SMn30 çelik", 330, 190000, 0.29, 20, "Çelik"], bronze: ["CuSn12 bronz", 140, 100000, 0.34, 12, "Pirinç"] };
const BODIES = { gjl: ["EN-GJL-250", 260, 100000, 0.25, "Dökme demir"], gjs: ["EN-GJS-400", 250, 169000, 0.28, "Dökme demir"], steel: ["GS-45 çelik döküm", 230, 210000, 0.3, "Çelik"] };
const names = (T) => Object.entries(T).map(([k, r]) => [k, r[0]]);
const ring = (D, d) => (PI * (D ** 4 - d ** 4)) / (32 * D); // bending modulus of a ring

export const VISE = {
  vise: {
    label: "Mengene", group: "proje", icon: "Hammer", src: "Trapez vida, sıkı geçme ve kaynak bağıntıları; toleranslar ISO 286",
    note: "Vida, somun, somunun gövdeye sıkı geçmesi, vida başı ve kol kaynakları birlikte hesaplanır; model ve teknik resim bu sonuçlardan kurulur.",
    inputs: [num("F", "Sıkıştırma kuvveti", "N", 20000), sel("ms", "Vida malzemesi", "S355", names(SCREWS)), sel("tr", "Trapez vida", "", [["", "En küçük uygun"], ...TR.map((t) => [t.name, t.name])]), num("Sv", "Vida emniyeti", "", 2), num("bt", "Burulma için büyütme", "", 1.4), num("mu", "Dişte sürtünme", "", 0.1), sel("mn", "Somun malzemesi", "brass", names(NUTS)), num("kD", "Somun dış çapı / vida çapı", "", 3.75), sel("mg", "Gövde malzemesi", "gjl", names(BODIES)), num("Dg", "Gövde göbek çapı", "mm", 120), num("mg0", "Somun ile gövde sürtünmesi", "", 0.1), num("Rz", "İki yüzeyin pürüz toplamı", "µm", 12), num("Sg", "Sıkı geçme emniyeti", "", 2), num("k", "Kaymaya karşı tork emniyeti", "", 1.5), num("aw", "Vida başı dikişi a", "mm", 4), num("tw", "Kaynak gerilme sınırı", "MPa", 15), num("Fh", "Kola uygulanan kuvvet", "N", 150), num("hk", "Vida başı (kare) kenarı", "mm", 60), num("sh", "Kol eğilme sınırı", "MPa", 30), num("ah", "Kol dikişi a", "mm", 3), num("wj", "Çene genişliği", "mm", 150), num("op", "Çene açıklığı", "mm", 120)],
    run(v) {
      const [, Re, matV] = SCREWS[v.ms], [, , En, nn, pz, matN] = NUTS[v.mn], [, Rg, Eg, ng, matG] = BODIES[v.mg]; need(v.F > 0 && v.Sv > 0 && v.bt > 0 && v.mu > 0 && v.Fh > 0 && v.sh > 0, "Kuvvetler, emniyetler ve sınırlar sıfırdan büyük olmalı");
      const lim = Re / (v.Sv * v.bt), want = Math.sqrt((4 * v.F) / (PI * lim)), t = TR.find((q) => (v.tr ? q.name === v.tr : q.d3 >= want)); need(t, "Bu kuvvet için listedeki en büyük vida da küçük kalıyor");
      const d2 = t.d - t.P / 2, a = Math.atan(t.P / (PI * d2)), rho = Math.atan(v.mu / Math.cos(rad(15))), Ms = ((v.F * d2) / 2) * Math.tan(a + rho), s = (4 * v.F) / (PI * t.d3 ** 2), tb = (16 * Ms) / (PI * t.d3 ** 3), eq = Math.hypot(s, Math.sqrt(3) * tb), Sv = Re / eq;
      const z = v.F / (PI * d2 * (t.P / 2) * pz), m = roundUp(z * t.P, 5), Ds = Math.round(v.kD * t.d); need(Ds > t.d + 6 && v.Dg > Ds + 10, "Somun dış çapı vidadan büyük, gövde göbeğinden küçük olmalı");
      const Cg = Ds / v.Dg, Cn = t.d / Ds, pmin = (2 * v.k * Ms) / (v.mg0 * PI * Ds * Ds * m), pmax = (Rg * (1 - Cg * Cg)) / (2 * v.Sg), K = Ds * 1000 * (((1 + Cg * Cg) / (1 - Cg * Cg) + ng) / Eg + ((1 + Cn * Cn) / (1 - Cn * Cn) - nn) / En), dl = 1.2 * v.Rz, Umin = pmin * K + dl, Umax = pmax * K + dl;
      const H = fit(Ds, "H6"), tried = ["n6", "p6", "r6", "s6", "t6", "u6"].map((c) => { const q = fit(Ds, c); return { c, lo: 1000 * (q[1] - H[0]), hi: 1000 * (q[0] - H[1]) }; }).map((q) => ({ ...q, ok: q.lo >= Umin && q.hi <= Umax })), best = tried.find((q) => q.ok);
      const Dw = t.d + 2 * v.aw, tk = Ms / (2 * ring(Dw, t.d)), Lh = Ms / v.Fh, arm = Math.max(0, Lh - v.hk / 2), Mh = v.Fh * arm, dh0 = Math.cbrt((32 * Mh) / (PI * v.sh)); let dh = Math.ceil(dh0); while (dh < 120 && Mh / ring(dh + 2 * v.ah, dh) > v.tw) dh += 1;
      return {
        out: { kind: "vise", F: v.F, t, d2, m, Ds, Dg: v.Dg, code: best?.c || "r6", dh, arm: roundUp(arm, 5), hk: v.hk, aw: v.aw, ah: v.ah, wj: v.wj, op: v.op, matV, matN, matG, nameV: SCREWS[v.ms][0], nameN: NUTS[v.mn][0], nameG: BODIES[v.mg][0] },
        warn: [...(best ? [] : ["Bu sıkılık aralığına uyan geçme yok; gövde çapını, malzemeyi veya pürüzlülüğü değiştirin. Model r6 ile kurulur."]), ...(rho <= a ? ["Vida kendini tutmaz; sürtünmesi yetersiz"] : [])],
        rows: [["Gereken diş dibi çapı", want, "mm"], ["Seçilen vida", t.name, `diş dibi ${say(t.d3)} mm`, t.d3 >= want], ["Vidadaki eşdeğer gerilme", eq, "MPa"], ["Vida emniyeti", Sv, `(en az ${say(v.Sv)})`, Sv >= v.Sv], ["Kendini tutma", rho > a ? "Tutar" : "Tutmaz", "", rho > a], ["Sıkma torku", Ms / 1000, "N·m"], ["Somun yüksekliği", m, `mm (gereken ${say(z * t.P)})`], ["Somun dış çapı", Ds, "mm"], ["Geçme basıncı en az / en çok", `${say(pmin)} / ${say(pmax)}`, "MPa"], ["Gereken sıkılık en az / en çok", `${say(Umin)} / ${say(Umax)}`, "µm"], ["Geçme", best ? `H6/${best.c}` : "Uygun yok", best ? `sıkılık ${say(best.lo)} – ${say(best.hi)} µm` : "", !!best], ["Vida başı dikişinde kayma", tk, `MPa (en çok ${say(v.tw)})`, tk <= v.tw], ["Kol boyu, başın dışında", arm, "mm"], ["Kol çapı", dh, `mm (eğilme için ${say(dh0)})`], ["Kol dikişinde gerilme", Mh / ring(dh + 2 * v.ah, dh), `MPa (en çok ${say(v.tw)})`, Mh / ring(dh + 2 * v.ah, dh) <= v.tw]],
        steps: [["Diş dibi çapı", "d3 = √(4·F·S·β/(π·Re))", `${say(want)} mm`], ["Helis ve sürtünme açısı", "tan α = P/(π·d2), tan ρ' = µ/cos 15°", `${say(deg(a))}° ; ${say(deg(rho))}°`], ["Sıkma torku", "M = F·d2/2·tan(α + ρ')", `${say(Ms / 1000)} N·m`], ["Somun yüksekliği", "m = F·P/(π·d2·H1·p)", `${say(z * t.P)} → ${m} mm`], ["En küçük geçme basıncı", "p = 2·k·M/(µ·π·Ds²·m)", `${say(pmin)} MPa`], ["En büyük geçme basıncı", "p = Re·(1 − Cg²)/(2·S)", `${say(pmax)} MPa`], ["Sıkılık", "U = p·K + 1,2·ΣRz", `${say(Umin)} ; ${say(Umax)} µm`], ["Kol", "L = M/F, d = ³√(32·F·L/(π·σ))", `${say(Lh)} ; ${say(dh0)} mm`]],
        table: { head: ["Geçme", "En az µm", "En çok µm", "Durum"], rows: tried.map((q) => [`H6/${q.c}`, say(q.lo), say(q.hi), q.ok ? "uygun" : "uygun değil"]) },
      };
    },
  },
};
