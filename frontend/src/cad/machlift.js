// Ropes, drums and sheaves of cranes, lifts and winches, with the steel parts that carry them. Same form as in machcalc.js.
// `out` holds what the project models are built from (machasm.js).
import { PI, deg, line, need, num, rad, roundUp, same, say, sel, upTo } from "./machfields";
import { measuresOf, sizesOf } from "./profiles";

const G = 9.81;
// ISO 4308-1 by group of the mechanism M1 … M8: [rope safety Zp, drum h1, sheave h2]
export const GROUPS_M = [[3.15, 11.2, 12.5], [3.35, 12.5, 14], [3.55, 14, 16], [4, 16, 18], [4.5, 18, 20], [5.6, 20, 22.4], [7.1, 22.4, 25], [9, 25, 28]];
const ROPES = [6, 8, 10, 12, 13, 14, 16, 18, 20, 22, 24, 26, 28, 32, 36, 40], SIZES = [60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160, 180, 200, 220, 240, 260, 280, 300], WHEELS = [80, 100, 125, 160, 200, 250, 315, 400, 500, 630, 800];
const BUILD = [["0.33", "6×19, 6×36 lif özlü"], ["0.356", "6×19, 6×36, 8×19, 8×36 çelik özlü"], ["0.328", "18×7 dönmeye dayanıklı"], ["0.36", "35(W)×7 dönmeye dayanıklı"], ["0.293", "8×19, 8×36 lif özlü"], ["0.424", "Sıkıştırılmış 6×K36"]];
const rope = (d, R = 1770) => [sel("dh", "Halat çapı", String(d), ROPES.map((x) => [String(x), `Ø${x} mm`])), sel("R", "Tel dayanımı", String(R), same([1570, 1770, 1960, 2160])), sel("K", "Halat yapısı", "0.356", BUILD), num("Fk", "Katalog kopma kuvveti (0: hesapla)", "kN", 0)];
const group = (g) => sel("gr", "Mekanizma grubu", String(g), GROUPS_M.map((r, i) => [String(i + 1), `M${i + 1} (Zp = ${say(r[0])})`]));
const EM = sel("em", "Makara yatağı", "0.98", [["0.98", "Rulmanlı (0,98)"], ["0.96", "Kaymalı (0,96)"]]), ETA = num("ed", "Tahrik verimi", "", 0.9);
const LOAD = (m, mh, phi) => [num("m", "Kaldırılan yük", "kg", m), num("mh", "Kanca bloğu", "kg", mh), num("phi", "Dinamik katsayı", "", phi)];
const DRUM = (Dt, Dm, H, vh) => [num("Dt", "Tambur çapı (halat ekseni)", "mm", Dt), num("Dm", "Makara çapı (halat ekseni)", "mm", Dm), num("H", "Kaldırma yüksekliği", "m", H), num("vh", "Kaldırma hızı", "m/dk", vh)];
const WALL = (s) => [num("sw", "Tambur et kalınlığı", "mm", s), num("sd", "Tambur basma sınırı", "MPa", 100)];
const STEEL = num("ss", "Çelik yapı gerilme sınırı", "MPa", 157);

// Efficiency of n parts of rope with k guide sheaves before them
export const tackleEff = (e, n, k = 0) => (e ** k * (1 - e ** n)) / (n * (1 - e));
function ropeCheck(v, S, gr) {
  const d = +v.dh, [Zp, h1, h2] = GROUPS_M[gr - 1], Fm = v.Fk > 0 ? 1000 * v.Fk : v.K * d * d * v.R, Z = Fm / S, want = d * Math.sqrt(Zp / Z);
  return { d, Z, rows: [["Halatta en büyük kuvvet", S, "N"], ["Halat emniyeti", Z, `(en az ${say(Zp)})`, Z >= Zp], ["Gereken halat çapı", want, `mm (Ø${upTo(want, ROPES)})`], ["Tambur / halat çapı", v.Dt / d, `(en az ${say(h1)})`, v.Dt / d >= h1], ...(v.Dm ? [["Makara / halat çapı", v.Dm / d, `(en az ${say(h2)})`, v.Dm / d >= h2]] : [])], steps: [["Kopma kuvveti", v.Fk > 0 ? "katalogdan" : "Fmin = K·d²·Rr", `${say(Fm / 1000)} kN`], ["Halat emniyeti", "Z = Fmin/S", say(Z)]] };
}
// Diameter of a round part under bending and torque (N·mm), rounded up to 5 mm
export const shaftFor = (M, T, s = 80) => roundUp(Math.cbrt((32 * Math.sqrt(M * M + 0.75 * T * T)) / (PI * s)), 5);
// The drum with its shaft: a rope ends (1 or 2), each with zt turns
function drumOf({ d, Dt, S, a, len, gap = 0, wall }) {
  const p = Math.round(2.2 * d) / 2, zt = Math.ceil((len * 1000) / (PI * Dt) - 1e-9) + 5, L = a * zt * p + (a === 2 ? gap : 0), T = (a * S * Dt) / 2, span = L + 200, dS = shaftFor((a * S * span) / (a === 2 ? 8 : 4), T);
  return { d, Dt, p, zt, a, gap: a === 2 ? gap : 0, L, wall, T, shaft: Math.max(dS, 40), rows: [["Tambur sarımı", zt, a === 2 ? "sarım (her yanda)" : "sarım"], ["Tambur boyu", L, "mm"], ["Tambur torku", T / 1000, "N·m"], ["Tambur mili", Math.max(dS, 40), "mm (80 MPa ile)"]], sd: wall ? S / (wall * p) : 0 };
}
const drumWall = (D, lim) => [["Tambur cidarında basma", D.sd, `MPa (en çok ${say(lim)})`, D.sd <= lim]];
// Hook block and the pin its sheaves turn on
function blockOf({ d, Dm, n, F }) { const w = roundUp(3 * d, 2), span = n * (w + 6) + 30, pin = shaftFor((F * span) / 8, 0, 120), t = Math.max(8, roundUp(F / (2 * (pin * 90)), 2)); return { d, Dm, n, w, F, pin: Math.max(pin, 30), span, t }; }
const motor = (F, vh, eta) => (F * vh) / 60000 / eta;

// ---------- rolled sections ----------
export function rolled(k, s) { const [h, b, tw, tf, r] = measuresOf(k, s), hi = h - 2 * tf, c = 0.2146 * r * r, y = h / 2 - tf - 0.2234 * r; return { k, s, h, b, tw, tf, r, A: 2 * b * tf + hi * tw + 4 * c, I: (b * h ** 3 - (b - tw) * hi ** 3) / 12 + 4 * c * y * y, get W() { return (2 * this.I) / h; }, get q() { return this.A * 7.85e-6 * G; } }; }
// The first size that meets test(section)
export function choose(k, test) { const s = sizesOf(k).map((q) => rolled(k, q)).find(test); need(s, `Bu yük ve açıklık için ${k} profillerinin en büyüğü de yetmiyor; açıklığı küçültün veya kutu kiriş kullanın`); return s; }
export function girder(k, P, stat, L, ss, lim) {
  const M = (s) => (P * L) / 4 + (s.q * L * L) / 8, y = (s) => (stat * L ** 3) / (48 * 210000 * s.I) + (5 * s.q * L ** 4) / (384 * 210000 * s.I), s = choose(k, (q) => M(q) / q.W <= ss && y(q) <= L / lim);
  return { s, L, sg: M(s) / s.W, y: y(s), rows: [["Seçilen kiriş", `${k} ${s.s}`, ""], ["Kiriş gerilmesi", M(s) / s.W, `MPa (en çok ${say(ss)})`, true], ["Kiriş sehimi", y(s), `mm (en çok ${say(L / lim)})`, true]] };
}

const REEV = [["21", "2/1: 2 kol, tek halat"], ["41", "4/1: 4 kol, tek halat"], ["42", "4/2: 4 kol, ikiz halat"], ["61", "6/1: 6 kol, tek halat"], ["62", "6/2: 6 kol, ikiz halat"], ["82", "8/2: 8 kol, ikiz halat"], ["122", "12/2: 12 kol, ikiz halat"]];
const hoist = (mono) => ({
  label: mono ? "Monoray Vinç" : "Köprülü Vinç", group: "vinc", icon: "Construction", src: "ISO 4308-1, Rudenko; EN 13001 ile ayrıca doğrulanmalı",
  note: "Halat, tambur, makara, kanca bloğu ve kiriş. Kaldırma makinesi yetkili kuruluş onayı ister; bu ön tasarımdır.",
  inputs: [...(mono ? LOAD(3200, 40, 1.15) : LOAD(10000, 250, 1.2)), sel("rv", "Halat düzeni", mono ? "41" : "42", REEV), EM, ...rope(mono ? 14 : 16), group(mono ? 4 : 5), ...(mono ? DRUM(240, 260, 6, 5) : DRUM(400, 450, 10, 6)), ...WALL(mono ? 10 : 20), num("bm", "İkiz halatta iki sarım arası", "mm", mono ? 80 : 150), ETA, num("mt", "Araba kütlesi", "kg", mono ? 260 : 1800), sel("nw", "Araba tekerleği", "4", same([2, 4, 8])), num("kw", "Ray (başlık) temas genişliği", "mm", mono ? 30 : 45), num("Ls", "Kiriş açıklığı", "mm", mono ? 4000 : 12000), STEEL, num("lim", "Sehim sınırı L /", "", mono ? 500 : 750)],
  run(v) {
    const a = +v.rv % 10, n = Math.floor(v.rv / 10), ns = n / a, e = +v.em, es = tackleEff(e, ns), F = (v.m + v.mh) * G * v.phi, S = F / (n * es), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a, len: v.H * ns, gap: v.bm, wall: v.sw }), vr = (v.vh * ns) / 60, nt = (vr * 60000) / (PI * v.Dt), Rw = (F + v.mt * G) / v.nw, Dw = upTo(Rw / (5.6 * v.kw), WHEELS);
    const k = mono ? 1 : 2, g = girder(mono ? "IPE" : "HEB", (F + v.mt * G) / k, ((v.m + v.mh + v.mt) * G) / k, v.Ls, v.ss, v.lim);
    return {
      out: { kind: mono ? "mono" : "bridge", drum: D, block: blockOf({ d: C.d, Dm: v.Dm, n: n / 2, F }), wheel: { D: Dw, k: v.kw, axle: shaftFor(Rw * 35, 0, 100), n: +v.nw }, girder: g, S, m: v.m },
      warn: mono ? ["Alt başlığın tekerlek altında yerel eğilmesi bu hesapta yoktur"] : [],
      rows: [["Halat düzeni", `${n}/${a} (kancada ${n / 2}, arabada ${n / 2 - 1} makara)`, ""], ["Palanga verimi", es, ""], ...C.rows, ...D.rows, ...drumWall(D, v.sd), ["Tambur devri", nt, "dev/dk"], ["Kaldırma motoru", motor(F, v.vh, es * v.ed), "kW"], ["Tekerlek yükü", Rw, "N"], ["Tekerlek çapı", Dw, "mm (5,6 MPa ile)"], ...g.rows],
      steps: [["Kaldırılan kuvvet", "F = (m + mh)·g·φ", `${say(F)} N`], ["Palanga verimi", "ηs = (1 − η^n)/(n·(1 − η))", say(es)], ["Halat kuvveti", "S = F/(n·ηs)", `${say(S)} N`], ...C.steps, ["Tambur boyu", "Lt = a·z·p + aralık, z = H·n/(π·Dt) + 5", `${say(D.L)} mm`], ["Tambur cidarı", "σ = S/(s·p)", `${say(D.sd)} MPa`], ["Kiriş", "M = P·L/4 + q·L²/8", `${say(g.sg)} MPa`]],
    };
  },
});

export const LIFTS = {
  jib: {
    label: "Kollu Döner Vinç", group: "vinc", icon: "Construction", src: "ISO 4308-1; kolda eğilme ve basma",
    note: "Halat tamburdan direk başındaki makaraya, oradan kol ucundaki makaraya gider. Kaldırma makinesi yetkili kuruluş onayı ister; bu ön tasarımdır.",
    inputs: [num("m", "Yük (kanca bloğuyla)", "kg", 5000), num("phi", "Dinamik katsayı", "", 1.15), num("hd", "Tamburun yerden yüksekliği", "mm", 600), num("hm", "Direk makarasının tamburdan yüksekliği", "mm", 6000), num("dx", "Direk makarasının tamburdan uzaklığı", "mm", 1500), num("Lb", "Kol boyu", "mm", 5000), num("al", "Kol açısı", "°", 40), sel("nf", "Kancadaki makara", "1", same([0, 1, 2, 3])), sel("dead", "Halatın sabit ucu", "tip", [["tip", "Kol ucunda"], ["block", "Kanca bloğunda"]], { when: (v) => v.nf !== "0" }), EM, ...rope(16), group(5), ...DRUM(320, 320, 8, 8), ...WALL(20), ETA, STEEL],
    run(v) {
      const nf = +v.nf, n = nf === 0 ? 1 : v.dead === "tip" ? 2 * nf : 2 * nf + 1, e = +v.em, F = v.m * G * v.phi, ep = tackleEff(e, n, 2), S = F / (n * ep), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a: 1, len: v.H * n, wall: v.sw });
      const a = rad(v.al), P1 = [v.dx, v.hm], u = [Math.cos(a), Math.sin(a)], L1 = Math.hypot(...P1), back = P1.map((q) => -q / L1), S1 = S * e, R1 = [0, 1].map((i) => S * back[i] + S1 * u[i]), R2 = [-S1 * u[0], -S1 * u[1] - F], N = -(R2[0] * u[0] + R2[1] * u[1]), Q = -(R2[0] * -u[1] + R2[1] * u[0]), wrap = (p, q) => 180 - deg(Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1]))));
      const Mb = Q * v.Lb, boom = choose("HEB", (s) => N / s.A + Mb / s.W <= v.ss), Mm = F * v.Lb * u[0] + Math.abs(R1[0] + R2[0]) * v.hm, mast = choose("HEB", (s) => (F + S) / s.A + Mm / s.W <= v.ss && s.h >= boom.h), fleet = deg(Math.atan(D.L / 2 / L1)), y = (Q * v.Lb ** 3) / (3 * 210000 * boom.I);
      const plate = roundUp(1.5 * mast.h + 260, 20), Fa = Mm / (2 * (plate - 120)), bolt = [[16, 157], [20, 245], [24, 353], [30, 561], [36, 817], [42, 1121], [48, 1473]].find((b) => Fa / b[1] <= 150) || [48, 1473];
      return {
        out: { kind: "jib", drum: D, block: nf ? blockOf({ d: C.d, Dm: v.Dm, n: nf, F }) : null, top: blockOf({ d: C.d, Dm: v.Dm, n: 1, F: Math.hypot(...R2) }), boom, mast, plate, bolt: bolt[0], hd: v.hd, hm: v.hm, dx: v.dx, Lb: v.Lb, al: v.al, S, m: v.m },
        warn: y > v.Lb / 200 ? [`Kol ucu ${say(y)} mm çöküyor; kolu askı halatıyla destekleyin veya büyük profil seçin`] : [],
        rows: [["Taşıyan kol sayısı", n, ""], ["Palanga verimi", ep, ""], ...C.rows, ["Direk makarasına gelen kuvvet", Math.hypot(...R1), `N (sarım ${say(wrap(back, u))}°)`], ["Kol ucu makarasına gelen kuvvet", Math.hypot(...R2), `N (sarım ${say(wrap(u.map((q) => -q), [0, -1]))}°)`], ["Kolda basma / dik kuvvet", `${say(N)} / ${say(Q)}`, "N"], ["Kol profili", `HEB ${boom.s}`, `${say(N / boom.A + Mb / boom.W)} MPa`, true], ["Direk profili", `HEB ${mast.s}`, `${say((F + S) / mast.A + Mm / mast.W)} MPa`, true], ["Kol ucu çökmesi", y, "mm"], ["Ankraj cıvatası", `4 × M${bolt[0]}`, `${say(Fa / bolt[1])} MPa (en çok 150)`, Fa / bolt[1] <= 150], ["Halatın tamburdaki sapma açısı", fleet, "° (en çok 4)", fleet <= 4], ...D.rows, ...drumWall(D, v.sd), ["Tambur devri", (v.vh * n * 1000) / (PI * v.Dt), "dev/dk"], ["Kaldırma motoru", motor(F, v.vh, ep * v.ed), "kW"]],
        steps: [["Kaldırılan kuvvet", "F = m·g·φ", `${say(F)} N`], ["Palanga verimi", "ηp = η²·(1 − η^n)/(n·(1 − η))", say(ep)], ["Halat kuvveti", "S = F/(n·ηp)", `${say(S)} N`], ...C.steps, ["Kolda eğilme", "M = Q·Lb", `${say(Mb / 1e6)} kN·m`], ["Direk dibinde moment", "M = F·Lb·cos α + H·h", `${say(Mm / 1e6)} kN·m`]],
      };
    },
  },
  bridge: hoist(false),
  mono: hoist(true),
  tackle: {
    label: "Palanga", group: "vinc", icon: "Link2", src: "ISO 4308-1, makara verimleri",
    inputs: [num("m", "Yük (kanca bloğuyla)", "kg", 5000), num("phi", "Dinamik katsayı", "", 1.15), sel("nf", "Kancadaki makara", "2", same([1, 2, 3, 4, 5, 6])), sel("dead", "Halatın sabit ucu", "top", [["top", "Üst blokta"], ["block", "Kanca bloğunda"]]), num("ng", "Tambur yönünde ek makara", "", 1), EM, ...rope(14), group(5), ...DRUM(320, 320, 8, 8), ...WALL(14), ETA],
    run(v) {
      const nf = +v.nf, n = v.dead === "top" ? 2 * nf : 2 * nf + 1, e = +v.em, F = v.m * G * v.phi, ep = tackleEff(e, n, v.ng), S = F / (n * ep), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a: 1, len: v.H * n, wall: v.sw });
      return { out: { kind: "tackle", drum: D, block: blockOf({ d: C.d, Dm: v.Dm, n: nf, F }), top: blockOf({ d: C.d, Dm: v.Dm, n: Math.max(1, n - 1 - nf + Math.round(v.ng)), F: F + S }), S, m: v.m }, warn: [], rows: [["Taşıyan kol sayısı", n, ""], ["Üst / alt makara", `${n - 1 - nf + Math.round(v.ng)} / ${nf}`, ""], ["Palanga verimi", ep, ""], ...C.rows, ...D.rows, ...drumWall(D, v.sd), ["Tambur devri", (v.vh * n * 1000) / (PI * v.Dt), "dev/dk"], ["Kaldırma motoru", motor(F, v.vh, ep * v.ed), "kW"]],
        steps: [["Kaldırılan kuvvet", "F = m·g·φ", `${say(F)} N`], ["Palanga verimi", "ηp = η^k·(1 − η^n)/(n·(1 − η))", say(ep)], ["Halat kuvveti", "S = F/(n·ηp)", `${say(S)} N`], ...C.steps], charts: [{ title: "Kol sayısına göre halat kuvveti", unit: "N", xl: "kol", pts: line(1, 12, 11, (x) => F / (x * tackleEff(e, x, v.ng))) }] };
    },
  },
  tower: {
    label: "Kule Vinç Kaldırma Halatı", group: "vinc", icon: "TowerControl", src: "ISO 4308-1, yük momenti sınırı",
    inputs: [...LOAD(4000, 150, 1.2), num("R0", "Yükün kule ekseninden uzaklığı", "m", 30), num("Rk", "Kol boyu", "m", 50), num("Mz", "İzin verilen yük momenti", "kN·m", 1600), num("mz", "En büyük yük", "kg", 8000), sel("rv", "Kanca düzeni", "4", [["2", "2 kol"], ["4", "4 kol"]]), sel("ng", "Sapma makarası", "3", same([1, 2, 3, 4, 5, 6])), EM, ...rope(14), group(5), ...DRUM(400, 400, 40, 30), ...WALL(16), ETA],
    run(v) {
      need(v.R0 > 0 && v.R0 <= v.Rk, "Yükün uzaklığı kol boyunu aşamaz"); const n = +v.rv, e = +v.em, F = (v.m + v.mh) * G * v.phi, ep = tackleEff(e, n, +v.ng), S = F / (n * ep), C = ropeCheck(v, S, +v.gr), D = drumOf({ d: C.d, Dt: v.Dt, S, a: 1, len: v.H * n, wall: v.sw }), allow = (r) => Math.min(v.mz, (v.Mz * 1000) / (G * r) - v.mh), M = ((v.m + v.mh) * G * v.R0) / 1000;
      return { out: { kind: "tower", drum: D, block: blockOf({ d: C.d, Dm: v.Dm, n: n / 2, F }), S, m: v.m }, warn: ["Kule, kol, karşı ağırlık ve devrilme bu hesapta yoktur"], rows: [["Yük momenti", M, "kN·m"], ["Bu uzaklıkta izin verilen yük", allow(v.R0), "kg", v.m <= allow(v.R0)], ["Palanga verimi", ep, ""], ...C.rows, ...D.rows, ...drumWall(D, v.sd), ["Kaldırma motoru", motor(F, v.vh, ep * v.ed), "kW"], ["Yaklaşık halat boyu", 2 * v.Rk + v.H * n + 20, "m"]],
        steps: [["Kaldırılan kuvvet", "F = (m + mh)·g·φ", `${say(F)} N`], ["Halat kuvveti", "S = F/(n·ηp)", `${say(S)} N`], ...C.steps], charts: [{ title: "Uzaklığa göre izin verilen yük", unit: "kg", xl: "uzaklık m", min: 0, pts: line(Math.max(2, v.Rk / 20), v.Rk, 60, allow) }] };
    },
  },
  elevator: {
    label: "Asansör Tahrik Kasnağı", group: "vinc", icon: "ArrowUpDown", src: "EN 81-20 ve EN 81-50 (sadeleştirilmiş)",
    note: "Sürtünmeli tahrik, alttan kesik yarım daire kanal. Asansör onaylanmış kuruluş denetimi ister; bu ön tasarımdır.",
    inputs: [num("Pk", "Kabin kütlesi", "kg", 800), num("Q", "Beyan yükü", "kg", 630), num("psi", "Denge oranı", "", 0.5), sel("r", "Askı", "1", [["1", "1:1"], ["2", "2:1"]]), num("nr", "Halat sayısı", "", 4), num("dh", "Halat çapı", "mm", 10), num("Fb", "Bir halatın kopma kuvveti", "kN", 44.1), num("mr", "Halat kütlesi", "kg/m", 0.345), num("Dt", "Kasnak çapı", "mm", 400), num("al", "Sarım açısı", "°", 180), num("mu", "Halat sürtünmesi", "", 0.1), num("be", "Alt kesik açısı", "°", 95), num("v", "Beyan hızı", "m/s", 1), num("ab", "Acil fren ivmesi", "m/s²", 0.5), num("H", "Seyir yüksekliği", "m", 30), num("ed", "Tahrik verimi", "", 0.8), num("B", "Mil çapı", "mm", 80)],
    run(v) {
      need(v.nr >= 2 && v.dh > 0 && v.be < 160, "En az iki halat, uygun halat çapı ve kanal açısı yazın"); const r = +v.r, cw = v.Pk + v.psi * v.Q, mrc = v.nr * v.mr * v.H, T = (((v.Pk + v.Q) / r + mrc) * G) / v.nr, Sf = (1000 * v.Fb) / T, lim = v.nr >= 3 ? 12 : 16, b = rad(v.be), k = (4 * (1 - Math.sin(b / 2))) / (PI - b - Math.sin(b)), f = k * v.mu, wrap = rad(v.al), e1 = Math.exp(f * wrap), r1 = ((v.Pk + 1.25 * v.Q) / r + mrc) / (cw / r), e2 = Math.exp((f / (1 + v.v / 10)) * wrap), q = (((v.Pk + v.Q) / r + mrc) * (G + v.ab)) / ((cw / r) * (G - v.ab)), r2 = Math.max(q, 1 / q);
      const Fs = ((v.Pk + v.Q + cw) / r + mrc) * G, wd = Math.max(roundUp(1.6 * v.dh, 1), v.dh + 5);
      return { out: { kind: "elevator", d: v.dh, n: Math.round(v.nr), Dt: v.Dt, be: v.be, p: wd, B: v.B, F: Fs }, warn: [], rows: [["Karşı ağırlık", cw, "kg"], ["Halat emniyeti", Sf, `(en az ${lim})`, Sf >= lim], ["Kasnak / halat çapı", v.Dt / v.dh, "(en az 40)", v.Dt / v.dh >= 40], ["Yüklemede T1/T2", r1, `(en çok ${say(e1)})`, r1 <= e1], ["Acil frende T1/T2", r2, `(en çok ${say(e2)})`, r2 <= e2], ["Kasnak miline gelen kuvvet", Fs, "N"], ["Kasnak devri", (v.v * r * 60000) / (PI * v.Dt), "dev/dk"], ["Motor gücü", ((1 - v.psi) * v.Q * G * v.v) / 1000 / v.ed, "kW"]],
        steps: [["Kanal katsayısı", "f = µ·4(1 − sin(β/2))/(π − β − sin β)", say(f)], ["Tutunma sınırı", "T1/T2 ≤ e^(f·α)", say(e1)], ["Bir halattaki kuvvet", "T = ((P + Q)/r + mh)·g/n", `${say(T)} N`]] };
    },
  },
  winch: {
    label: "Çekme Vinci", group: "vinc", icon: "Anchor", src: "Çok katlı sarım, EN 14492-1'e göre pay",
    inputs: [num("Fc", "Birinci katta çekme", "kN", 50), ...rope(20, 1960), num("Zp", "İstenen halat emniyeti", "", 5), num("Dt", "Tambur gövde çapı", "mm", 400), num("Lt", "Flanşlar arası", "mm", 500), num("Df", "Flanş çapı", "mm", 720), num("Lg", "Gereken halat boyu", "m", 150), num("Ls", "İlk makaraya uzaklık", "mm", 12000), num("v1", "Birinci katta hız", "m/dk", 20), num("kc", "Kat yükselme katsayısı", "", 0.866), num("sw", "Tambur et kalınlığı", "mm", 25)],
    run(v) {
      const d = +v.dh, D1 = v.Dt + d, M = (v.Fc * D1) / 2000, z = Math.floor(v.Lt / d), Fm = v.Fk > 0 ? v.Fk : (v.K * d * d * v.R) / 1000, Z = Fm / v.Fc, at = (i) => D1 + 2 * i * v.kc * d, one = (i) => (PI * at(i) * (z - (i % 2))) / 1000; need(z >= 3 && v.Fc > 0, "Tambur bu halat için çok kısa");
      const L = []; let sum = 0; while (sum < v.Lg && L.length < 30) { sum += one(L.length); L.push(sum); } let cap = 0, j = 0; while (at(j) + d <= v.Df - 3 * d && j < 60) cap += one(j++);
      const last = at(L.length - 1), free = (v.Df - last - d) / 2, fl = deg(Math.atan(v.Lt / 2 / v.Ls)), sh = shaftFor((v.Fc * 1000 * (v.Lt + 200)) / 4, M * 1e6);
      return { out: { kind: "winch", drum: { d, Dt: v.Dt, p: d, zt: z, a: 1, gap: 0, L: v.Lt, wall: v.sw, T: M * 1e6, shaft: sh, Df: v.Df, plain: 1 }, S: v.Fc * 1000 }, warn: [], table: { head: ["Kat", "Çap mm", "Toplam boy m", "Çekme kN", "Hız m/dk"], rows: L.map((q, i) => [String(i + 1), say(at(i)), say(q), say((v.Fc * D1) / at(i)), say((v.v1 * at(i)) / D1)]) },
        rows: [["Halat emniyeti", Z, `(en az ${say(v.Zp)})`, Z >= v.Zp], ["Kat sayısı", L.length, ""], ["Son katta çekme / hız", `${say((v.Fc * D1) / last)} kN / ${say((v.v1 * last) / D1)} m/dk`, ""], ["Flanş payı", free, `mm (en az ${say(1.5 * d)})`, free >= 1.5 * d], ["Tamburun aldığı halat", cap, "m", cap >= v.Lg], ["Halatın sapma açısı", fl, "° (en çok 1,25)", fl <= 1.25], ["Tambur torku", M * 1000, "N·m"], ["Tambur mili", sh, "mm (80 MPa ile)"]],
        steps: [["Tambur torku", "M = F·(Dt + d)/2", `${say(M)} kN·m`], ["Kat çapı", "Di = Dt + d + 2(i − 1)·kc·d", `${say(last)} mm (son kat)`]] };
    },
  },
};
