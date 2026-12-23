// Machine element calculations. Pure functions: MACH[key] says what to ask, run(v) answers { rows, steps, warn, charts, send, fits }.
// rows: [label, value, unit, true | false | undefined (no check)]; steps: [title, formula, result]. An impossible input throws a text for the user.
// Written from the published formulas; the source of each is in `src`. They are for design estimates, not a proof by the full standard.
import { fit } from "./iso286";
import { A1, BEARINGS, BOLTS, CHAINS, CLASSES, EY, GEARMATS, KEY_LENGTHS, RINGS, WELDSTEEL, WIRES, between, classOf, keyFor, wireRm } from "./machtables";
import { shaft, wantedD } from "./machshaft";
import { flatOf, keySeat } from "./machmodel";

const PI = Math.PI, rad = (a) => (a * PI) / 180, deg = (a) => (a * 180) / PI, sq = (x) => x * x;
export const say = (v, n = 4) => { if (typeof v === "string") return v; if (!Number.isFinite(v)) return v > 0 ? "∞" : "-"; const s = Math.abs(v) >= 10 ** n ? String(Math.round(v)) : String(+v.toPrecision(n)); return s.replace(".", ","); };
const need = (ok, text) => { if (!ok) throw new Error(text); };
const line = (a, b, n, f) => Array.from({ length: n + 1 }, (_, i) => { const x = a + ((b - a) * i) / n; return [x, f(x)]; });
const torqueOf = (v) => (v.by === "T" ? v.T : (9549.3 * v.P) / v.n);

// ---------- fields that several calculations ask for ----------
const num = (k, l, u, d, more) => ({ k, l, u, d, t: "num", ...more });
const sel = (k, l, d, o, more) => ({ k, l, d, o, t: "sel", ...more });
const POWER = [sel("by", "Yük", "P", [["P", "Güç ve devir"], ["T", "Tork"]]), num("P", "Güç", "kW", 5, { when: (v) => v.by !== "T" }), num("n", "Devir", "dev/dk", 1450, { when: (v) => v.by !== "T" }), num("T", "Tork", "N·m", 100, { when: (v) => v.by === "T" })];
const MAT = (d = "C45 çelik") => [{ k: "mat", l: "Malzeme", t: "mat", d }, num("Re", "Akma dayanımı", "MPa", 340, { when: (v) => !v.mat }), num("Rm", "Çekme dayanımı", "MPa", 620, { when: (v) => !v.mat }), num("E", "Elastisite modülü", "MPa", 210000, { when: (v) => !v.mat })];
const S = (d = 1.5) => num("S", "İstenen emniyet", "", d);
const HOLES = ["F8", "G7", "H6", "H7", "H8", "H9", "H11", "JS7", "K7", "M7", "N7", "P7", "R7", "S7"], SHAFTS = ["d9", "e8", "f7", "g6", "h6", "h7", "h9", "js6", "j6", "k5", "k6", "m6", "n6", "p6", "r6", "s6", "t6", "u6"];
const same = (L) => L.map((x) => [x, x]);

// ---------- bearings ----------
export function bearingLoad(Fr, Fa, C0, f0) {
  const [e, Y] = between(EY, (f0 * Fa) / (C0 * 1000)), on = Fa > 0 && Fa / Math.max(Fr, 1e-9) > e;
  return { e, Y, on, P: on ? 0.56 * Fr + Y * Fa : Fr, P0: Math.max(Fr, 0.6 * Fr + 0.5 * Fa) };
}
export const lifeOf = (C, P, n, a1 = 1, p = 3) => (a1 * ((C * 1000) / P) ** p * 1e6) / (60 * n);

// ---------- gears ----------
const inv = (a) => Math.tan(a) - a;
export function uninv(x) { let a = Math.cbrt(3 * x) || 1e-6; for (let i = 0; i < 40; i++) a -= (inv(a) - x) / Math.tan(a) ** 2; return a; }
// Form and stress factor for a load at the tip (DIN 3990 / ISO 6336-3), basic rack 1.25 · 0.38
export function toothForm(zn, x, an = rad(20), hf = 1.25, rho = 0.38) {
  const E = PI / 4 - hf * Math.tan(an) - ((1 - Math.sin(an)) * rho) / Math.cos(an), G = rho - hf + x, H = (2 / zn) * (PI / 2 - E) - PI / 3;
  let th = PI / 6; for (let i = 0; i < 60; i++) th = ((2 * G) / zn) * Math.tan(th) - H;
  const s = zn * Math.sin(PI / 3 - th) + Math.sqrt(3) * (G / Math.cos(th) - rho), r = rho + (2 * G * G) / (Math.cos(th) * (zn * Math.cos(th) ** 2 - 2 * G));
  const da = zn + 2 * (1 + x), aa = Math.acos((zn * Math.cos(an)) / da), g = (PI / 2 + 2 * x * Math.tan(an)) / zn + inv(an) - inv(aa), aF = aa - g;
  const h = ((Math.cos(g) - Math.sin(g) * Math.tan(aF)) * da - zn * Math.cos(PI / 3 - th) - G / Math.cos(th) + rho) / 2;
  const L = s / h, q = s / (2 * r);
  return { YF: (6 * h * Math.cos(aF)) / (s * s * Math.cos(an)), YS: (1.2 + 0.13 * L) * q ** (1 / (1.21 + 2.3 / L)) };
}
export function gearGeometry({ m, z1, z2, be = 0, x1 = 0, x2 = 0, b }) {
  const B = rad(be), an = rad(20), at = Math.atan(Math.tan(an) / Math.cos(B)), mt = m / Math.cos(B), z = [z1, z2], x = [x1, x2], d = z.map((q) => q * mt), db = d.map((q) => q * Math.cos(at));
  const aw = uninv(inv(at) + (2 * (x1 + x2) * Math.tan(an)) / (z1 + z2)), a0 = (d[0] + d[1]) / 2, a = (a0 * Math.cos(at)) / Math.cos(aw), k = a0 + (x1 + x2) * m - a; // the tips are shortened to keep their clearance
  const da = d.map((q, i) => q + 2 * m * (1 + x[i]) - 2 * k), df = d.map((q, i) => q - 2 * m * (1.25 - x[i])), pet = PI * mt * Math.cos(at);
  const ea = (Math.sqrt(sq(da[0]) - sq(db[0])) / 2 + Math.sqrt(sq(da[1]) - sq(db[1])) / 2 - a * Math.sin(aw)) / pet, eb = (b * Math.sin(B)) / (PI * m), bb = Math.asin(Math.sin(B) * Math.cos(an));
  return { B, an, at, aw, mt, d, db, da, df, a, a0, ea, eb, bb, zn: z.map((q) => q / (Math.cos(bb) ** 2 * Math.cos(B))), low: 2 / Math.sin(at) ** 2 };
}
const K1 = { 5: [7.5, 6.7], 6: [14.9, 13.3], 7: [26.8, 23.9], 8: [39.1, 34.8], 9: [52.8, 47] };

// ---------- springs ----------
const ENDS = [["ground", "Kapalı ve taşlanmış"], ["closed", "Kapalı, taşlanmamış"]];
const WIRE = [sel("wire", "Tel (EN 10270-1)", "SH", Object.keys(WIRES).map((k) => [k, k])), num("d", "Tel çapı d", "mm", 3), num("D", "Ortalama sarım çapı D", "mm", 24)];
const G = 81500, E_WIRE = 206000, index = (v) => { const w = v.D / v.d; need(w > 1.5, "Sarım çapı tel çapından belirgin biçimde büyük olmalı"); return w; };
const curve = (w) => (w + 0.5) / (w - 0.75);

// ---------- press fits ----------
// Joint pressure for an interference U (mm), thick rings of elastic material
export function pressure(U, d, Q, q, hub, shf) { return U / (d * ((1 / hub.E) * ((1 + Q * Q) / (1 - Q * Q) + hub.nu) + (1 / shf.E) * ((1 + q * q) / (1 - q * q) - shf.nu))); }
const hubStress = (p, Q) => (p * Math.sqrt(3 + Q ** 4)) / (1 - Q * Q), shaftStress = (p, q) => (q > 0 ? (2 * p) / (1 - q * q) : p);

// ---------- bolts ----------
export function boltPreload(b, Rp, mu, muK, nu = 0.9) {
  const d0 = (b.d2 + b.d3) / 2, Dk = (b.dw + b.dh) / 2, F = (b.As * nu * Rp) / Math.sqrt(1 + 3 * sq(1.5 * (b.d2 / d0) * (b.P / (PI * b.d2) + 1.155 * mu))), thread = 0.16 * b.P + 0.58 * b.d2 * mu;
  return { F, MA: (F * (thread + (Dk / 2) * muK)) / 1000, MG: F * thread, d0 };
}
// Stiffness of the pressed cones of the clamped parts (30°), both ends alike; dw: bearing diameter, dh: hole
export const clampStiffness = (E, dw, dh, l) => { const t = Math.tan(rad(30)); return (PI * E * dh * t) / (2 * Math.log(((dw + dh) * (dw + l * t - dh)) / ((dw - dh) * (dw + l * t + dh)))); };
function joint(v, b, Rp) {
  const { F: FM, MA, MG, d0 } = boltPreload(b, Rp, v.mu, v.mu, v.nu), A = (PI * b.d ** 2) / 4, A3 = (PI * b.d3 ** 2) / 4, ls = Math.min(v.ls || 0, v.lk);
  const dS = ((0.4 * b.d + 0.4 * b.d + ls) / A + (v.lk - ls + 0.5 * b.d) / A3) / 210000, dP = 1 / clampStiffness(v.Ep, b.dw, b.dh, v.lk), phi = (v.ni * dP) / (dS + dP), Fz = (v.fz * 1e-3) / (dS + dP);
  const FSA = phi * v.FA, low = FM / v.aA - Fz - (1 - phi) * v.FA, grip = v.FQ > 0 ? (v.muT * low) / v.FQ : Infinity, s = (FM + FSA) / b.As, t = (MG * 16) / (PI * d0 ** 3), red = Math.hypot(s, Math.sqrt(3) * 0.5 * t);
  const sa = (phi * Math.abs(v.FA - v.FA0)) / (2 * b.As), sA = 0.85 * (150 / b.d + 45), p = (FM + FSA) / ((PI / 4) * (b.dw ** 2 - b.dh ** 2));
  return { FM, MA, dS, dP, phi, Fz, FSA, low, grip, red, SF: Rp / red, sa, sA, SD: sa > 0 ? sA / sa : Infinity, p, ok: Rp / red >= 1 && low > 0 && grip >= v.SG && (sa === 0 || sA / sa >= 1.2) && p <= v.pG };
}

export const MACH = {
  shaft: {
    label: "Mil", group: "mil", icon: "Cylinder", src: "Goodman, şekil değiştirme enerjisi; yüzey ve çentik katsayıları Shigley, Peterson",
    note: "Mil x ekseni boyunca, soldan 0'dan başlar. Kuvvet aşağı doğru, tork bir yönde artı yazılır; verilen ve alınan torkların toplamı sıfır olmalıdır.",
    inputs: [
      { k: "seg", l: "Kademeler (soldan sağa)", t: "rows", cols: [["L", "Boy", 40], ["d", "Çap", 30], ["r", "Sağ köşe R", 1], ["key", "Kama", 0, "bool"], ["fit", "Geçme", "", "text"]], d: [{ L: 40, d: 30, r: 1, key: 0, fit: "k6" }, { L: 100, d: 40, r: 1, key: 0, fit: "" }, { L: 60, d: 35, r: 1, key: 1, fit: "h6" }, { L: 40, d: 30, r: 0, key: 0, fit: "k6" }] },
      num("xA", "A yatağının yeri", "mm", 20), num("xB", "B yatağının yeri", "mm", 220),
      { k: "loads", l: "Yükler", t: "rows", cols: [["x", "Yeri", 100], ["Fy", "Düşey N", 1000], ["Fz", "Yatay N", 0], ["T", "Tork N·m", 0], ["m", "Kütle kg", 0]], d: [{ x: 90, Fy: 1500, Fz: 0, T: -50, m: 3 }, { x: 170, Fy: 600, Fz: 1650, T: 50, m: 2 }] },
      ...MAT(), num("n", "Devir", "dev/dk", 1450), S(1.5),
      sel("surface", "Yüzey", "machined", [["ground", "Taşlanmış"], ["machined", "Tornalanmış"], ["rolled", "Sıcak haddelenmiş"], ["forged", "Dövme"]]), sel("rel", "Güvenilirlik", "99", [["50", "%50"], ["90", "%90"], ["95", "%95"], ["99", "%99"], ["99.9", "%99,9"]]), { k: "weight", l: "Ağırlıkları da say", t: "bool", d: 1 },
    ],
    run(v) {
      need(v.seg.length && v.seg.every((s) => s.L > 0 && s.d > 0), "Her kademenin boyu ve çapı sıfırdan büyük olmalı");
      const L = v.seg.reduce((s, q) => s + q.L, 0);
      need(v.xA >= 0 && v.xB <= L && v.xB > v.xA, `Yataklar milin üzerinde ve A solda olmalı (mil boyu ${say(L)} mm)`);
      need(v.loads.every((q) => q.x >= 0 && q.x <= L), `Yüklerin yeri 0 ile ${say(L)} mm arasında olmalı`);
      need(v.Rm > 0 && v.Re > 0, "Bu malzemenin akma dayanımı yok; malzemeyi değiştirin ya da değerleri elle yazın");
      const r = shaft({ ...v, loads: v.loads.map((q) => ({ ...q, Fy: -q.Fy })), G: v.E / 2 / (1 + v.nu), rho: v.rho }), w = r.worst, y = r.yields, ratio = v.n / r.ncr, warn = [];
      if (Math.abs(r.left) > 1) warn.push(`Torkların toplamı sıfır değil (${say(r.left / 1000)} N·m artıyor); torkun alındığı yeri de yazın`);
      r.sharp.forEach((x) => warn.push(`x = ${say(x)} mm kademesinde köşe yarıçapı yok; çentik için 0,02·d alındı`));
      const bad = Math.max(r.slopeA, r.slopeB);
      return {
        rows: [["Yatak tepkisi A / B", `${say(r.RA)} / ${say(r.RB)}`, "N"], ["En büyük eğilme momenti", r.Mmax / 1000, `N·m (x = ${say(r.xM)})`], ...(w ? [["Yorulma emniyeti (en zayıf yer)", w.n, `x = ${say(w.x)} mm, ${w.what.toLowerCase()}`, w.n >= v.S], ["Akma emniyeti", y.ny, `x = ${say(y.x)} mm`, y.ny >= v.S], ["Bu yerde gereken çap", wantedD(w, v.S, v.Rm, v.Re), "mm"]] : []),
          ["En büyük eşdeğer gerilme (çentiksiz)", r.vm, "MPa"], ["En büyük sehim", r.ymax, `mm (x = ${say(r.xy)})`], ["Yataktaki eğim A / B", `${say(r.slopeA * 1000)} / ${say(r.slopeB * 1000)}`, "mrad (bilyalı yatakta en çok 3)", bad <= 0.003], ["Burulma açısı", Math.abs(deg(r.turn)), "°"], ["Kritik devir", r.ncr, "dev/dk", ratio <= 0.75 || ratio >= 1.3], ["Milin kütlesi", r.own, "kg"]],
        steps: [["Yatak tepkileri", "ΣM = 0, ΣF = 0 (düşey ve yatay düzlemde ayrı)", `RA = ${say(r.RAv[0])} ; ${say(r.RAv[1])} N, RB = ${say(r.RBv[0])} ; ${say(r.RBv[1])} N`], ["Eğilme momenti", "M = √(My² + Mz²)", `${say(r.Mmax / 1000)} N·m`],
          ...(w ? [["Yorulma sınırı", "Se = 0,5·Rm·ka·kb·ke", `${say(w.Se)} MPa (d = ${say(w.d)} mm)`], ["Çentik katsayıları", "Kf = 1 + q·(Kt − 1)", `eğilme ${say(w.Kf)}, burulma ${say(w.Kfs)}`], ["Yorulma emniyeti", "1/n = 16/(π·d³)·(2·Kf·M/Se + √3·Kfs·T/Rm)", `M = ${say(w.M / 1000)} N·m, T = ${say(w.T / 1000)} N·m, n = ${say(w.n)}`], ["Akma emniyeti", "ny = Re / √(σ² + 3τ²)", `${say(y.ny)}`]] : []),
          ["Sehim", "E·I(x)·y″ = M(x), yataklarda y = 0", `${say(r.ymax)} mm`], ["Kritik devir", "ilk eğilme biçimi, milin ve bağlı kütlelerin ataletiyle", `${say(r.ncr)} dev/dk, çalışma oranı ${say(ratio)}`]],
        warn, facts: { stress: r.vm, disp: r.ymax },
        charts: [{ title: "Eğilme momenti", unit: "N·m", pts: r.X.map((x, i) => [x, r.M[i] / 1000]) }, { title: "Tork", unit: "N·m", pts: r.X.slice(1).flatMap((x, i) => [[r.X[i], r.T[i] / 1000], [x, r.T[i] / 1000]]) }, { title: "Sehim", unit: "mm", pts: r.X.map((x, i) => [x, r.y[i]]) }],
        send: [...["A", "B"].map((q) => ({ to: "bearing", l: `${q} yatağını seç`, mid: v[`x${q}`], v: { Fr: +r[`R${q}`].toFixed(0), n: v.n, d: String(segAt(v.seg, v[`x${q}`]).d) } })), ...v.seg.flatMap((s, i) => (s.key ? [{ to: "key", l: v.seg.filter((q) => q.key).length > 1 ? `${i + 1}. kademenin kaması` : "Kamayı hesapla", mid: v.seg.slice(0, i).reduce((m, q) => m + q.L, flatOf(v.seg, i)[2]), v: { by: "T", T: +(Math.max(...r.T.map(Math.abs)) / 1000).toFixed(2), d: s.d, L: keySeat(s)?.L || 0 } }] : []))],
      };
    },
  },
  key: {
    label: "Kama", group: "mil", icon: "RectangleHorizontal", src: "DIN 6885-1 ölçüleri, DIN 6892 C yöntemi",
    inputs: [...POWER, num("d", "Mil çapı", "mm", 40), num("KA", "İşletme katsayısı", "", 1.25), num("L", "Kama boyu (0: hesapla)", "mm", 0), sel("form", "Biçim", "A", [["A", "A, uçları yuvarlak"], ["B", "B, uçları düz"]]), sel("i", "Kama sayısı", "1", [["1", "1"], ["2", "2 (180° karşılıklı)"]]), num("ReS", "Mil akma dayanımı", "MPa", 340), num("ReH", "Göbek akma dayanımı", "MPa", 235), num("ReK", "Kama akma dayanımı", "MPa", 340), S(1.5)],
    run(v) {
      const k = keyFor(v.d); need(k, "Kama tablosu 6-230 mm arası miller içindir");
      const T = torqueOf(v) * 1000 * v.KA, n = v.i === "2" ? 1.5 : 1, F = (2 * T) / v.d, tip = v.form === "A" ? k.b : 0, pS = (0.9 * v.ReS) / v.S, pH = (0.9 * Math.min(v.ReH, v.ReK)) / v.S, tz = (0.577 * v.ReK) / v.S;
      const hub = k.h - k.t1, least = Math.max(F / (k.t1 * pS * n), F / (hub * pH * n), F / (k.b * tz * n)) + tip, std = KEY_LENGTHS.find((x) => x >= least - 1e-9 && x >= 2 * k.b), L = v.L > 0 ? v.L : std;
      need(L, "Bu tork tek kamayla taşınamıyor; mil çapını büyütün ya da iki kama kullanın"); need(L > tip, "Kama boyu eninden büyük olmalı");
      const l = L - tip, a = F / (k.t1 * l * n), b = F / (hub * l * n), t = F / (k.b * l * n);
      return {
        out: { ...k, L }, warn: L > 1.3 * v.d ? ["Kama boyu 1,3·d'den uzun; yük boyunca düzgün dağılmaz. Mil çapını büyütmek ya da kamalı mil kullanmak daha iyidir"] : [],
        rows: [["Kama", `${k.b}×${k.h}×${say(L)}`, `DIN 6885 ${v.form}`], ["Mil yuvası derinliği t1", k.t1, "mm"], ["Göbek yuvası derinliği t2", k.t2, "mm"], ["Mildeki basınç", a, `MPa (en çok ${say(pS)})`, a <= pS * 1.0001], ["Göbekteki basınç", b, `MPa (en çok ${say(pH)})`, b <= pH * 1.0001], ["Kamadaki kesme", t, `MPa (en çok ${say(tz)})`, t <= tz * 1.0001], ["Gereken en kısa boy", least, "mm"]],
        steps: [["Hesap torku", "T = KA·T", `${say(T / 1000)} N·m`], ["Çevre kuvveti", "F = 2·T/d", `${say(F)} N`], ["Taşıyan boy", v.form === "A" ? "l = L − b" : "l = L", `${say(l)} mm`], ["Yüzey basıncı", "p = F/(h'·l·i·φ), h' = t1 ya da h − t1", `mil ${say(a)}, göbek ${say(b)} MPa`], ["Kesme", "τ = F/(b·l·i·φ)", `${say(t)} MPa`]],
      };
    },
  },
  bearing: {
    label: "Rulman", group: "mil", icon: "CircleDot", src: "ISO 281, ISO 76; sabit bilyalı rulman. Yük sayıları tipik katalog değerleridir",
    inputs: [num("Fr", "Radyal yük", "N", 2000), num("Fa", "Eksenel yük", "N", 0), num("n", "Devir", "dev/dk", 1450), num("Lh", "İstenen ömür", "saat", 20000), sel("rel", "Güvenilirlik", "90", Object.keys(A1).map((k) => [k, `%${k}`])), sel("d", "Mil çapı", "30", [["0", "Farketmez"], ...[...new Set(BEARINGS.map((b) => b.d))].map((d) => [String(d), String(d)])]),
      sel("name", "Rulman", "", (v) => [["", "En küçük uygun olan"], ...BEARINGS.filter((b) => v.d === "0" || b.d === +v.d).map((b) => [b.name, b.name]), ["own", "Elle (C, C0)"]]), num("C", "Dinamik yük sayısı C", "kN", 20.3, { when: (v) => v.name === "own" }), num("C0", "Statik yük sayısı C0", "kN", 11.2, { when: (v) => v.name === "own" }), num("f0", "f0 katsayısı", "", 14), num("S0", "İstenen statik emniyet", "", 1)],
    run(v) {
      need(v.Fr > 0 || v.Fa > 0, "En az bir yük yazın"); need(v.n > 0, "Devir sıfırdan büyük olmalı");
      const see = (b) => { const q = bearingLoad(v.Fr, v.Fa, b.C0, v.f0), h = lifeOf(b.C, q.P, v.n, A1[v.rel]); return { b, ...q, h, s0: (b.C0 * 1000) / q.P0, ok: h >= v.Lh && (b.C0 * 1000) / q.P0 >= v.S0 }; };
      const L = BEARINGS.filter((b) => v.d === "0" || b.d === +v.d).map(see), warn = [];
      let r = v.name === "own" ? see({ name: "Elle", C: v.C, C0: v.C0 }) : v.name ? L.find((q) => q.b.name === v.name) || see(BEARINGS.find((b) => b.name === v.name)) : [...L].sort((a, b) => a.b.C - b.b.C).find((q) => q.ok);
      if (!r) { r = L.reduce((m, q) => (q.b.C > m.b.C ? q : m)); warn.push("Bu çapta istenen ömrü veren sabit bilyalı rulman tabloda yok; en güçlüsü gösteriliyor"); }
      const b = r.b, C = (r.P * ((60 * v.n * v.Lh) / (1e6 * A1[v.rel])) ** (1 / 3)) / 1000;
      return {
        out: b.d ? b : null, warn,
        rows: [["Rulman", b.name, b.d ? `${b.d}×${b.D}×${b.B} mm` : ""], ["Eşdeğer yük P", r.P, "N"], [`Ömür (%${v.rel})`, r.h, "saat", r.h >= v.Lh], ["Gereken C", C, `kN (seçilen ${say(b.C)})`, b.C >= C * 0.9999], ["Statik emniyet C0/P0", r.s0, "", r.s0 >= v.S0]],
        steps: [["Eksenel yük payı", "f0·Fa/C0 → e, Y (ISO 281 tablosu)", `e = ${say(r.e)}, Y = ${say(r.Y)}`], ["Eşdeğer yük", r.on ? "Fa/Fr > e : P = 0,56·Fr + Y·Fa" : "Fa/Fr ≤ e : P = Fr", `${say(r.P)} N`], ["Ömür", "Lh = a1·(C/P)³·10⁶/(60·n)", `${say(r.h)} saat`], ["Statik eşdeğer yük", "P0 = max(Fr ; 0,6·Fr + 0,5·Fa)", `${say(r.P0)} N`]],
        table: { head: ["Rulman", "Ölçü", "C kN", "P N", "Ömür saat", ""], rows: L.map((q) => [q.b.name, `${q.b.d}×${q.b.D}×${q.b.B}`, say(q.b.C), say(q.P), say(q.h), q.ok ? "uygun" : ""]) },
        fits: b.d ? [{ l: `Mil Ø${b.d}`, d: b.d, code: r.P / (b.C * 1000) > 0.06 ? "k6" : "j6" }, { l: `Yuva Ø${b.D}`, d: b.D, code: "H7", hole: 1 }] : [],
      };
    },
  },
  press: {
    label: "Sıkı Geçme", group: "gecme", icon: "Combine", src: "DIN 7190 (elastik), kalın cidarlı halka bağıntıları",
    inputs: [num("d", "Geçme çapı", "mm", 50), num("di", "Mil iç çapı (0: dolu)", "mm", 0), num("Dg", "Göbek dış çapı", "mm", 90), num("L", "Geçme boyu", "mm", 60), ...POWER.map((f) => (f.k === "by" ? { ...f, d: "T" } : f.k === "T" ? { ...f, d: 400 } : f)), num("Fa", "Eksenel kuvvet", "N", 0), num("mu", "Sürtünme katsayısı", "", 0.12), S(1.5), sel("hole", "Delik", "H7", same(["H6", "H7", "H8"])), sel("shaft", "Mil", "", [["", "En gevşek uygun olan"], ...same(["p6", "r6", "s6", "t6", "u6"])]),
      { k: "matH", l: "Göbek malzemesi", t: "mat", d: "S355 çelik", none: 0 }, { k: "matS", l: "Mil malzemesi", t: "mat", d: "C45 çelik", none: 0 }, num("Rz", "Yüzey pürüzlülüğü Rz (mil + göbek)", "µm", 12), num("t0", "Ortam sıcaklığı", "°C", 20)],
    run(v) {
      need(v.Dg > v.d, "Göbek dış çapı geçme çapından büyük olmalı"); need(v.di < v.d, "Mil iç çapı geçme çapından küçük olmalı"); need(v.hub?.sy > 0 && v.shf?.sy > 0, "Gevrek malzemede bu hesap geçerli değil; akma dayanımı olan bir malzeme seçin");
      const Q = v.d / v.Dg, q = v.di / v.d, H = fit(v.d, v.hole); need(H, "Bu çap ISO 286 tablosunda yok (en çok 500 mm)");
      const F = Math.hypot((2000 * torqueOf(v)) / v.d, v.Fa), pn = (F * v.S) / (PI * v.d * v.L * v.mu), loss = 0.8 * v.Rz * 1e-3, unit = pressure(1, v.d, Q, q, v.hub, v.shf);
      const see = (code) => { const s = fit(v.d, code); if (!s) return null; const lo = s[1] - H[0], hi = s[0] - H[1], p0 = Math.max(0, lo - loss) * unit, p1 = Math.max(0, hi - loss) * unit, sH = hubStress(p1, Q), sS = shaftStress(p1, q); return { code, lo, hi, p0, p1, sH, sS, hold: (p0 / pn) * v.S, ok: p0 >= pn && sH <= v.hub.sy && sS <= v.shf.sy }; };
      const L = ["p6", "r6", "s6", "t6", "u6"].map(see).filter(Boolean), warn = [];
      let r = v.shaft ? see(v.shaft) : L.find((x) => x.ok);
      if (!r) { warn.push(v.shaft ? "Bu tolerans bu çapta tabloda yok" : "Bu yükü elastik sınırda taşıyan hazır geçme yok; boyu ya da göbek çapını büyütün, daha dayanıklı malzeme seçin"); r = L[L.length - 1]; }
      const heat = v.t0 + (r.hi + v.d / 1000) / (v.hub.alpha * 1e-6 * v.d);
      return {
        out: { code: r.code, d: v.d }, warn,
        rows: [["Geçme", `Ø${say(v.d)} ${v.hole}/${r.code}`, "", r.ok], ["Sıkılık en az / en çok", `${say(r.lo * 1000)} / ${say(r.hi * 1000)}`, "µm"], ["Gereken temas basıncı", pn, "MPa"], ["Temas basıncı en az / en çok", `${say(r.p0)} / ${say(r.p1)}`, "MPa"], ["Kaymaya karşı emniyet", r.hold, "", r.hold >= v.S], ["Göbekteki en büyük gerilme", r.sH, `MPa (akma ${say(v.hub.sy)})`, r.sH <= v.hub.sy], ["Mildeki en büyük gerilme", r.sS, `MPa (akma ${say(v.shf.sy)})`, r.sS <= v.shf.sy], ["Presleme kuvveti (en çok)", (PI * v.d * v.L * v.mu * r.p1) / 1000, "kN"], ["Göbeği ısıtarak takma sıcaklığı", heat, "°C"]],
        steps: [["Çevredeki kuvvet", "F = √((2T/d)² + Fa²)", `${say(F)} N`], ["Gereken basınç", "p = S·F/(π·d·L·µ)", `${say(pn)} MPa`], ["Ezilen pürüz", "G = 0,8·Rz", `${say(loss * 1000)} µm`], ["Basınç", "p = (U − G)/(d·[ (1+Q²)/(1−Q²)+ν ]/Eg + [ (1+q²)/(1−q²)−ν ]/Em)", `U başına ${say(unit / 1000)} MPa/µm`], ["Göbek", "σv = p·√(3+Q⁴)/(1−Q²)", `${say(r.sH)} MPa`]],
        table: { head: ["Mil", "Sıkılık µm", "Basınç MPa", "Emniyet", ""], rows: L.map((x) => [x.code, `${say(x.lo * 1000)} … ${say(x.hi * 1000)}`, `${say(x.p0)} … ${say(x.p1)}`, say(x.hold), x.ok ? "uygun" : ""]) },
        fits: [{ l: `Mil Ø${say(v.d)}`, d: v.d, code: r.code }, { l: `Delik Ø${say(v.d)}`, d: v.d, code: v.hole, hole: 1 }],
      };
    },
  },
  fit: {
    label: "ISO Geçme", group: "gecme", icon: "Diff", src: "ISO 286-1, ISO 286-2",
    inputs: [num("d", "Anma çapı", "mm", 40), sel("ready", "Sık kullanılan", "H7/k6", [["", "Kendim seçeceğim"], ["H8/f7", "H8/f7, serbest dönen yatak"], ["H7/g6", "H7/g6, boşluksuza yakın kayan"], ["H7/h6", "H7/h6, elle geçen, merkezleyen"], ["H7/js6", "H7/js6, hafif ara geçme"], ["H7/k6", "H7/k6, rulman ve kamalı göbek"], ["H7/n6", "H7/n6, sıkıca oturan ara geçme"], ["H7/p6", "H7/p6, hafif sıkı"], ["H7/r6", "H7/r6, orta sıkı"], ["H7/s6", "H7/s6, sıkı"], ["H7/u6", "H7/u6, ısıtılarak takılan"], ["H11/d9", "H11/d9, bol boşluk"]]), sel("hole", "Delik", "H7", same(HOLES), { when: (v) => !v.ready }), sel("shaft", "Mil", "k6", same(SHAFTS), { when: (v) => !v.ready })],
    run(v) {
      const [h, s] = v.ready ? v.ready.split("/") : [v.hole, v.shaft], H = fit(v.d, h), W = fit(v.d, s);
      need(H && W, "Bu çap veya tolerans ISO 286 tablosunda yok (0-500 mm)");
      const hi = H[0] - W[1], lo = H[1] - W[0], um = (x) => `${x > 0 ? "+" : ""}${say(+(x * 1000).toFixed(1))}`, kind = lo >= 0 ? "Boşluklu" : hi <= 0 ? "Sıkı" : "Ara";
      return {
        warn: [], rows: [["Geçme", `Ø${say(v.d)} ${h}/${s}`, kind], ["Delik sapmaları", `${um(H[0])} / ${um(H[1])}`, "µm"], ["Mil sapmaları", `${um(W[0])} / ${um(W[1])}`, "µm"], ["Delik en az / en çok", `${say(v.d + H[1], 7)} / ${say(v.d + H[0], 7)}`, "mm"], ["Mil en az / en çok", `${say(v.d + W[1], 7)} / ${say(v.d + W[0], 7)}`, "mm"], [hi >= 0 ? "En büyük boşluk" : "En küçük sıkılık", Math.abs(hi * 1000), "µm"], [lo >= 0 ? "En küçük boşluk" : "En büyük sıkılık", Math.abs(lo * 1000), "µm"]],
        steps: [["En büyük boşluk", "ES − ei", `${um(hi)} µm`], ["En küçük boşluk", "EI − es", `${um(lo)} µm (eksi: sıkılık)`]], fits: [{ l: "Mil", d: v.d, code: s }, { l: "Delik", d: v.d, code: h, hole: 1 }],
      };
    },
  },
  bolt: {
    label: "Cıvata Bağlantısı", group: "baglanti", icon: "Bolt", src: "VDI 2230 (sadeleştirilmiş), ISO 898-1",
    note: "Kuvvetler bir cıvataya düşen paydır. Sıkılan parçalar iki yanı altıgen başlı/somunlu bir cıvatayla tutulmuş sayılır.",
    inputs: [sel("size", "Cıvata", "", [["", "En küçük uygun olan"], ...Object.keys(BOLTS).map((k) => [k, k])]), sel("cls", "Kalite", "8.8", same(CLASSES)), num("FA", "Eksenel çekme (en çok)", "N", 8000), num("FA0", "Eksenel çekme (en az)", "N", 0), num("FQ", "Enine kuvvet", "N", 0), num("SG", "Kaymaya karşı emniyet", "", 1.2), num("muT", "Parçalar arası sürtünme", "", 0.12), num("lk", "Sıkılan boy", "mm", 40), num("ls", "Dişsiz gövde boyu", "mm", 0), num("mu", "Diş ve baş sürtünmesi", "", 0.12), num("nu", "Akmaya göre sıkma", "", 0.9), num("aA", "Sıkma dağılımı αA (tork anahtarı 1,6)", "", 1.6), num("fz", "Oturma payı", "µm", 8), num("ni", "Yük giriş katsayısı n", "", 1), num("Ep", "Parçaların elastisite modülü", "MPa", 210000), num("pG", "Parçaların ezilme sınırı", "MPa", 490)],
    run(v) {
      need(v.lk > 0, "Sıkılan boy sıfırdan büyük olmalı"); need(v.aA >= 1, "αA en az 1 olmalı");
      const see = (b) => ({ b, ...joint(v, b, classOf(v.cls, b.d)[0]) }), L = Object.values(BOLTS).map(see), warn = [];
      let r = v.size ? L.find((q) => q.b.name === v.size) : L.find((q) => q.ok);
      if (!r) { warn.push("Bu yükleri taşıyan boy tabloda yok; kaliteyi yükseltin ya da cıvata sayısını artırın"); r = L[L.length - 1]; }
      const top = r.FM * 1.15;
      return {
        out: { ...r.b, lk: v.lk, cls: v.cls }, warn,
        rows: [["Cıvata", `${r.b.name} ${v.cls}`, "", r.ok], ["Sıkma momenti", r.MA, "N·m"], ["Ön yük en çok / en az", `${say(r.FM / 1000)} / ${say((r.FM / v.aA - r.Fz) / 1000)}`, "kN"], ["Cıvataya binen yük payı Φ", r.phi, ""], ["Yük altında kalan sıkma kuvveti", r.low / 1000, "kN", r.low > 0], ...(v.FQ > 0 ? [["Kaymaya karşı emniyet", r.grip, "", r.grip >= v.SG]] : []), ["Akma emniyeti", r.SF, "", r.SF >= 1], ...(r.sa > 0 ? [["Yorulma emniyeti", r.SD, `genlik ${say(r.sa)} / ${say(r.sA)} MPa`, r.SD >= 1.2]] : []), ["Baş altı basıncı", r.p, `MPa (en çok ${say(v.pG)})`, r.p <= v.pG]],
        steps: [["Sıkma ön yükü", "FM = As·ν·Re/√(1 + 3·[1,5·d2/d0·(P/(π·d2) + 1,155·µ)]²)", `${say(r.FM)} N`], ["Sıkma momenti", "MA = FM·(0,16·P + 0,58·d2·µ + DKm/2·µ)", `${say(r.MA)} N·m`], ["Esneklikler", "δS cıvata, δP parçalar (30° basınç konisi)", `${say(r.dS * 1e6)} ; ${say(r.dP * 1e6)} ·10⁻⁶ mm/N`], ["Yük payı", "Φ = n·δP/(δS + δP)", say(r.phi)], ["Oturma kaybı", "Fz = fz/(δS + δP)", `${say(r.Fz)} N`], ["Gerilme genliği", "σa = Φ·(FA,max − FA,min)/(2·As)", `${say(r.sa)} MPa`]],
        charts: [{ title: "Dış yüke göre cıvata kuvveti", unit: "kN", pts: line(0, Math.max(v.FA * 1.5, 1), 20, (x) => (r.FM + r.phi * x) / 1000), min: 0, max: top / 1000, xl: "dış yük N" }, { title: "Dış yüke göre sıkma kuvveti (en az)", unit: "kN", pts: line(0, Math.max(v.FA * 1.5, 1), 20, (x) => Math.max(0, r.FM / v.aA - r.Fz - (1 - r.phi) * x) / 1000), min: 0, max: top / 1000, xl: "dış yük N" }],
        table: { head: ["Cıvata", "MA N·m", "Ön yük kN", "Akma", "Kalan kN", ""], rows: L.map((q) => [q.b.name, say(q.MA), say(q.FM / 1000), say(q.SF), say(q.low / 1000), q.ok ? "uygun" : ""]) },
      };
    },
  },
  boltgroup: {
    label: "Cıvata Grubu (kesme)", group: "baglanti", icon: "Grip", src: "Elastik yöntem (Shigley 8-12)",
    inputs: [num("F", "Düşey kuvvet", "N", 16000), num("e", "Kuvvetin grup merkezine uzaklığı", "mm", 425), num("nx", "Yatayda cıvata", "adet", 2), num("ny", "Düşeyde cıvata", "adet", 2), num("sx", "Yatay aralık", "mm", 150), num("sy", "Düşey aralık", "mm", 120), sel("size", "Cıvata", "M16", same(Object.keys(BOLTS))), sel("cls", "Kalite", "8.8", same(CLASSES)), num("planes", "Kesme düzlemi", "adet", 1), sel("where", "Kesilen yer", "thread", [["thread", "Dişli bölüm"], ["body", "Gövde"]]), num("t", "En ince levha", "mm", 10), num("Re", "Levha akma dayanımı", "MPa", 235), S(1.5)],
    run(v) {
      const n = Math.round(v.nx) * Math.round(v.ny); need(n >= 1 && v.nx >= 1 && v.ny >= 1, "En az bir cıvata olmalı"); need(n > 1 || v.e === 0, "Tek cıvata moment taşıyamaz; uzaklığı 0 yapın");
      const P = []; for (let i = 0; i < Math.round(v.nx); i++) for (let j = 0; j < Math.round(v.ny); j++) P.push([(i - (Math.round(v.nx) - 1) / 2) * v.sx, (j - (Math.round(v.ny) - 1) / 2) * v.sy]);
      const J = P.reduce((s, p) => s + sq(p[0]) + sq(p[1]), 0), M = v.F * v.e, on = P.map(([x, y]) => Math.hypot((J ? (M * y) / J : 0), v.F / n + (J ? (M * x) / J : 0))), top = Math.max(...on), b = BOLTS[v.size];
      const A = v.where === "body" ? (PI * b.d ** 2) / 4 : b.As, tau = top / (A * v.planes), nT = (0.577 * classOf(v.cls, b.d)[0]) / tau, p = top / (b.d * v.t), nP = v.Re / p;
      return {
        warn: [], rows: [["En çok yüklenen cıvata", top / 1000, "kN"], ["Kesme gerilmesi", tau, "MPa"], ["Kesme emniyeti", nT, "", nT >= v.S], ["Delikteki basınç", p, "MPa"], ["Ezilme emniyeti", nP, "", nP >= v.S]],
        steps: [["Doğrudan kesme", "F' = F/n", `${say(v.F / n)} N`], ["Momentten gelen", "F″ = M·r/Σr²", `M = ${say(M / 1000)} N·m, Σr² = ${say(J)} mm²`], ["Bileşke", "her cıvatada vektör toplamı", on.map((x) => say(x / 1000)).join(" ; ") + " kN"]],
      };
    },
  },
  weld: {
    label: "Köşe Kaynağı", group: "baglanti", icon: "Flame", src: "EN 1993-1-8, yöne bağlı yöntem", note: "Birbirine paralel, aynı boyda iki köşe dikişi. Kuvvetler iki dikişin toplamıdır; dik kuvvet levha düzlemi içinde, dikişe diktir.",
    inputs: [num("a", "Dikiş kalınlığı a", "mm", 4), num("L", "Bir dikişin boyu", "mm", 100), num("N", "Dikişe dik kuvvet", "N", 40000), num("V", "Dikiş boyunca kuvvet", "N", 30000), num("M", "Eğilme momenti (dikiş boyunca)", "N·m", 0), sel("st", "Çelik", "S235", same(Object.keys(WELDSTEEL))), num("g", "Kısmi emniyet γM2", "", 1.25)],
    run(v) {
      const [fu, bw] = WELDSTEEL[v.st], l = v.L - 2 * v.a; need(l > 0, "Dikiş boyu kalınlığına göre çok kısa");
      const w = v.N / (2 * v.a * l) + (v.M * 1000 * 6) / (2 * v.a * l * l), s = w / Math.SQRT2, t = v.V / (2 * v.a * l), eq = Math.sqrt(s * s + 3 * (s * s + t * t)), lim = fu / (bw * v.g), l2 = (0.9 * fu) / v.g;
      return { warn: l < Math.max(30, 6 * v.a) ? ["Etkili boy 30 mm'den veya 6·a'dan kısa; yük taşıyan dikiş sayılmaz"] : v.a < 3 ? ["Dikiş kalınlığı en az 3 mm olmalı"] : [], rows: [["Eşdeğer gerilme", eq, `MPa (en çok ${say(lim)})`, eq <= lim], ["Dik gerilme", s, `MPa (en çok ${say(l2)})`, s <= l2], ["Kullanım oranı", (100 * Math.max(eq / lim, s / l2)), "%", Math.max(eq / lim, s / l2) <= 1]],
        steps: [["Etkili boy", "l = L − 2·a", `${say(l)} mm`], ["Dik ve yatay bileşen", "σ⊥ = τ⊥ = w/√2", `${say(s)} MPa`], ["Boyuna kesme", "τ∥ = V/(2·a·l)", `${say(t)} MPa`], ["Eşdeğer", "√(σ⊥² + 3·(τ⊥² + τ∥²)) ≤ fu/(βw·γM2)", `${say(eq)} ≤ ${say(lim)} MPa`]] };
    },
  },
  gear: {
    label: "Dişli Çifti", group: "aktarma", icon: "Cog", src: "ISO 21771 geometri; ISO 6336 (B ve C yöntemleri, sadeleştirilmiş). Dayanım değerleri tipik",
    inputs: [num("m", "Modül mn", "mm", 3), num("z1", "Pinyon diş sayısı", "", 20), num("z2", "Çark diş sayısı", "", 60), num("b", "Diş genişliği", "mm", 30), num("be", "Helis açısı", "°", 0), num("x1", "Pinyon profil kaydırması", "", 0), num("x2", "Çark profil kaydırması", "", 0), ...POWER, num("KA", "İşletme katsayısı", "", 1.25), num("KH", "Yük dağılımı KHβ", "", 1.3), sel("q", "ISO kalitesi", "7", same(Object.keys(K1))),
      sel("m1", "Pinyon malzemesi", "case", Object.entries(GEARMATS).map(([k, r]) => [k, r[0]])), sel("m2", "Çark malzemesi", "case", Object.entries(GEARMATS).map(([k, r]) => [k, r[0]])), num("SH", "Yüzey emniyeti (istenen)", "", 1.1), num("SF", "Diş dibi emniyeti (istenen)", "", 1.4), num("B1", "Pinyon mil deliği (0: yok)", "mm", 25), num("B2", "Çark mil deliği (0: yok)", "mm", 35)],
    run(v) {
      for (const k of ["z1", "z2"]) need(Number.isInteger(v[k]) && v[k] >= 6, "Diş sayıları en az 6 ve tam sayı olmalı");
      need(v.m > 0 && v.b > 0, "Modül ve genişlik sıfırdan büyük olmalı"); need(Math.abs(v.be) <= 45, "Helis açısı en çok 45° olabilir");
      const g = gearGeometry(v); need([g.a, g.ea, ...g.da].every((x) => x > 0), "Bu profil kaydırmalarıyla dişli çifti kurulamıyor");
      const T1 = torqueOf(v) * 1000, n = v.by === "T" ? 0 : v.n, u = v.z2 / v.z1, Ft = (2 * T1) / g.d[0], speed = (PI * g.d[0] * n) / 60000, hel = g.eb >= 1 ? 1 : 0, w = Math.max(100, (v.KA * Ft) / v.b), run = ((speed * v.z1) / 100) * Math.sqrt((u * u) / (1 + u * u));
      const K3 = run <= 0.2 ? 2 : Math.max(0.5, 2.071 - 0.357 * run), kv = (i) => 1 + (K1[v.q][i] / w + (i ? 0.0087 : 0.0193)) * run * K3, Kv = v.be ? kv(0) - Math.min(1, g.eb) * (kv(0) - kv(1)) : kv(0), K = v.KA * Kv, KF = v.KH ** 0.9;
      const ZH = Math.sqrt((2 * Math.cos(g.bb) * Math.cos(g.aw)) / (Math.cos(g.at) ** 2 * Math.sin(g.aw))), Eof = (k) => (k === "gjl" ? 110000 : 206000), ZE = Math.sqrt(1 / (PI * (0.91 / Eof(v.m1) + 0.91 / Eof(v.m2)))), Ze = Math.sqrt(hel ? 1 / g.ea : ((4 - g.ea) / 3) * (1 - g.eb) + g.eb / g.ea), Zb = 1 / Math.sqrt(Math.cos(g.B));
      const sH = ZH * ZE * Ze * Zb * Math.sqrt(((Ft / (g.d[0] * v.b)) * (u + 1) / u) * K * v.KH), lim = [v.m1, v.m2].map((k) => GEARMATS[k]), sF0 = (i) => { const f = toothForm(g.zn[i], [v.x1, v.x2][i]); return { ...f, s: ((Ft / (v.b * v.m)) * f.YF * f.YS * (0.25 + (0.75 * Math.cos(g.bb) ** 2) / g.ea) * (1 - Math.min(1, g.eb) * Math.min(30, Math.abs(v.be)) / 120)) * K * KF }; }, F = [sF0(0), sF0(1)];
      const SH = lim.map((q) => (0.92 * q[1]) / sH), SF = lim.map((q, i) => q[2] / F[i].s), Fr = Ft * Math.tan(g.aw), Fx = Ft * Math.tan(g.B), warn = [];
      [v.z1, v.z2].forEach((z, i) => { const x = [v.x1, v.x2][i], xm = 1 - (z * Math.sin(g.at) ** 2) / (2 * Math.cos(g.B)); if (x < xm - 0.1) warn.push(`${i ? "Çarkta" : "Pinyonda"} diş dibi kesilir; profil kaydırmasını en az ${say(Math.ceil(xm * 100) / 100)} yapın ya da diş sayısını artırın`); });
      if (g.ea < 1.2) warn.push("Kavrama oranı 1,2'den küçük; sessiz ve sürekli kavrama için artırın");
      [v.B1, v.B2].forEach((q, i) => { if (q > 0 && q > g.df[i] - 2.5 * v.m) warn.push(`${i ? "Çarkın" : "Pinyonun"} deliği diş dibine çok yakın`); });
      const two = (L, k = 4) => L.map((x) => say(x, k)).join(" / ");
      return {
        out: { ...g, m: v.m, b: v.b, z: [v.z1, v.z2], x: [v.x1, v.x2], be: v.be, bores: [v.B1, v.B2] }, warn,
        rows: [["Eksen aralığı", g.a, "mm"], ["Bölüm dairesi d1 / d2", two(g.d, 6), "mm"], ["Diş üstü da1 / da2", two(g.da, 6), "mm"], ["Diş dibi df1 / df2", two(g.df, 6), "mm"], ["Çevrim oranı", u, ""], ["Kavrama oranı εα + εβ", `${say(g.ea)} + ${say(g.eb)}`, ""], ["Çevre / radyal / eksenel kuvvet", `${say(Ft)} / ${say(Fr)} / ${say(Fx)}`, "N"], ["Yüzey emniyeti 1 / 2", two(SH), `basınç ${say(sH)} MPa`, Math.min(...SH) >= v.SH], ["Diş dibi emniyeti 1 / 2", two(SF), `gerilme ${two(F.map((q) => q.s))} MPa`, Math.min(...SF) >= v.SF]],
        steps: [["Pinyon torku", v.by === "T" ? "verildi" : "T1 = 9549·P/n1", `${say(T1 / 1000)} N·m`], ["Çevre kuvveti, hız", "Ft = 2·T1/d1, v = π·d1·n1/60000", `${say(Ft)} N, ${say(speed)} m/s`], ["Yük katsayıları", "KA, Kv (C yöntemi), KHβ, KFβ = KHβ^0,9", `${say(v.KA)}, ${say(Kv)}, ${say(v.KH)}, ${say(KF)}`], ["Yüzey basıncı", "σH = ZH·ZE·Zε·Zβ·√(Ft/(d1·b)·(u+1)/u·KA·Kv·KHβ)", `ZH ${say(ZH)}, ZE ${say(ZE)}, Zε ${say(Ze)} → ${say(sH)} MPa`], ["Diş dibi", "σF = Ft/(b·mn)·YFa·YSa·Yε·Yβ·KA·Kv·KFβ", `YFa ${two(F.map((q) => q.YF))}, YSa ${two(F.map((q) => q.YS))}`], ["Emniyetler", "SH = 0,92·σHlim/σH, SF = σFE/σF (sonsuz ömür)", `σHlim ${two(lim.map((q) => q[1]))}, σFE ${two(lim.map((q) => q[2]))} MPa`]],
        send: [{ to: "shaft", l: "Pinyon milini hesapla", rows: { Ft, Fr, T: T1 / 1000 } }, ...[0, 1].filter((i) => [v.B1, v.B2][i] > 6).map((i) => ({ to: "key", l: `${i ? "Çark" : "Pinyon"} kamasını hesapla`, v: { by: "T", T: +((T1 / 1000) * (i ? u : 1)).toFixed(2), d: [v.B1, v.B2][i], KA: v.KA } }))],
      };
    },
  },
  belt: {
    label: "Kayış", group: "aktarma", icon: "Infinity", src: "Eytelwein bağıntısı", note: "Sürtünmeyle ileten düz veya V kayışın kuvvetleri. V kayışta profil ve adet, üreticinin güç tablosundan seçilir.",
    inputs: [...POWER.slice(1, 3).map(({ when, ...f }) => f), num("d1", "Küçük kasnak çapı", "mm", 100), num("d2", "Büyük kasnak çapı", "mm", 250), num("a", "Eksen aralığı", "mm", 500), num("mu", "Sürtünme katsayısı", "", 0.3), sel("kind", "Kayış", "v", [["v", "V kayış"], ["flat", "Düz kayış"]]), num("phi", "Kanal açısı", "°", 38, { when: (v) => v.kind === "v" }), num("q", "Kayış kütlesi (toplam)", "kg/m", 0.2), num("KA", "İşletme katsayısı", "", 1.2)],
    run(v) {
      const D = Math.max(v.d1, v.d2), d = Math.min(v.d1, v.d2); need(v.a > (D + d) / 2, "Eksen aralığı kasnaklar için çok küçük");
      const speed = (PI * v.d1 * v.n) / 60000, al = PI - 2 * Math.asin((D - d) / (2 * v.a)), L = 2 * v.a * Math.cos((PI - al) / 2) + (PI / 2) * (D + d) + ((PI - al) / 2) * (D - d), mu = v.kind === "v" ? v.mu / Math.sin(rad(v.phi / 2)) : v.mu, F = (1000 * v.P * v.KA) / speed, m = Math.exp(mu * al), Fc = v.q * speed ** 2, F2 = F / (m - 1) + Fc, F1 = F2 + F, FW = Math.sqrt(sq(F1 - Fc) + sq(F2 - Fc) - 2 * (F1 - Fc) * (F2 - Fc) * Math.cos(al));
      return { warn: speed > (v.kind === "v" ? 30 : 50) ? ["Kayış hızı yüksek; üreticinin sınırına bakın"] : [], rows: [["Kayış hızı", speed, "m/s"], ["Çıkış devri", (v.n * v.d1) / v.d2, "dev/dk"], ["Sarım açısı (küçük kasnak)", deg(al), "°", deg(al) >= 120], ["Kayış boyu", L, "mm"], ["Çevre kuvveti", F, "N"], ["Sıkı / gevşek kol", `${say(F1)} / ${say(F2)}`, "N"], ["Dururken gergi", (F1 + F2) / 2, "N (kol başına)"], ["Mile gelen kuvvet", FW, "N"]],
        steps: [["Sarım açısı", "α = π − 2·asin((D−d)/(2a))", `${say(al)} rad`], ["Sürtünme", v.kind === "v" ? "µ' = µ/sin(φ/2)" : "µ' = µ", say(mu)], ["Gergi oranı", "(F1 − Fc)/(F2 − Fc) = e^(µ'·α)", say(m)], ["Merkezkaç", "Fc = q·v²", `${say(Fc)} N`]] };
    },
  },
  chain: {
    label: "Zincir", group: "aktarma", icon: "Link", src: "ISO 606 ölçüleri",
    inputs: [...POWER.slice(1, 3).map(({ when, ...f }) => (f.k === "n" ? { ...f, d: 200 } : f)), num("z1", "Küçük dişli diş sayısı", "", 19), num("z2", "Büyük dişli diş sayısı", "", 38), sel("type", "Zincir", "10B", same(Object.keys(CHAINS))), num("rows", "Sıra sayısı", "", 1), num("a", "Eksen aralığı", "mm", 600), num("KA", "İşletme katsayısı", "", 1.3), S(7)],
    run(v) {
      const [p, FB, q, A] = CHAINS[v.type]; need(v.z1 >= 9 && v.z2 >= 9, "Diş sayıları en az 9 olmalı");
      const speed = (v.z1 * p * v.n) / 60000, F = (1000 * v.P) / speed, k = sq((v.z2 - v.z1) / (2 * PI)), X0 = (2 * v.a) / p + (v.z1 + v.z2) / 2 + (k * p) / v.a, X = 2 * Math.ceil(X0 / 2 - 1e-9), w = X - (v.z1 + v.z2) / 2; need(w * w > 8 * k, "Eksen aralığı çok küçük");
      const a = (p / 4) * (w + Math.sqrt(w * w - 8 * k)), Fc = q * v.rows * speed ** 2, s = (FB * 1000 * v.rows) / (F * v.KA + Fc);
      return { warn: v.z1 < 17 ? ["17'den az diş zinciri titretir ve çabuk aşındırır"] : [], rows: [["Zincir hızı", speed, "m/s"], ["Çekme kuvveti", F, "N"], ["Bakla sayısı", X, `(${say(X * p)} mm)`], ["Gerçek eksen aralığı", a, "mm"], ["Bölüm dairesi d1 / d2", `${say(p / Math.sin(PI / v.z1), 5)} / ${say(p / Math.sin(PI / v.z2), 5)}`, "mm"], ["Kopmaya karşı emniyet", s, "", s >= v.S], ["Mafsal basıncı", (F * v.KA + Fc) / (A * v.rows), "MPa"]],
        steps: [["Hız", "v = z1·p·n/60000", `${say(speed)} m/s`], ["Bakla sayısı", "X = 2a/p + (z1+z2)/2 + ((z2−z1)/2π)²·p/a", `${say(X0)} → ${X}`], ["Emniyet", "S = FB/(KA·F + q·v²)", say(s)]] };
    },
  },
  screw: {
    label: "Hareket Vidası", group: "aktarma", icon: "Tornado", src: "Sürtünmeli eğik düzlem bağıntıları (trapez, kare diş)",
    inputs: [num("d", "Anma çapı", "mm", 32), num("P", "Hatve", "mm", 6), num("i", "Ağız sayısı", "", 1), num("F", "Eksenel yük", "N", 10000), num("fl", "Diş yanak açısı (trapez 15, kare 0)", "°", 15), num("mu", "Dişte sürtünme", "", 0.12), num("muC", "Bilezikte sürtünme", "", 0.12), num("dc", "Bilezik ortalama çapı (0: yok)", "mm", 40), num("Ln", "Somun boyu", "mm", 48), num("pz", "Somun basınç sınırı", "MPa", 12), num("L", "Basılan serbest boy (0: yok)", "mm", 500), sel("ends", "Uçlar", "1", [["0.5", "İki ucu ankastre"], ["0.7", "Bir ucu ankastre, öbürü mafsallı"], ["1", "İki ucu mafsallı"], ["2", "Bir ucu serbest"]]), num("n", "Vida devri", "dev/dk", 60), ...MAT(), S(2)],
    run(v) {
      const d2 = v.d - v.P / 2, d3 = v.d - v.P - (v.fl > 0 ? (v.P <= 1.5 ? 0.3 : v.P <= 5 ? 0.5 : v.P <= 12 ? 1 : 2) : 0); need(d3 > 0, "Hatve bu çap için çok büyük");
      const l = v.i * v.P, m = v.mu / Math.cos(rad(v.fl)), up = ((v.F * d2) / 2) * ((l + PI * m * d2) / (PI * d2 - m * l)), down = ((v.F * d2) / 2) * ((PI * m * d2 - l) / (PI * d2 + m * l)), C = (v.F * v.muC * v.dc) / 2, eta = (v.F * l) / (2 * PI * (up + C)), A3 = (PI * d3 ** 2) / 4, s = v.F / A3, t = (16 * up) / (PI * d3 ** 3), vm = Math.hypot(s, Math.sqrt(3) * t), p = (v.F * v.P) / (PI * d2 * (v.P / 2) * v.Ln);
      const lam = v.L > 0 ? (4 * v.L * v.ends) / d3 : 0, l0 = PI * Math.sqrt((2 * v.E) / v.Re), cr = lam > l0 ? (PI ** 2 * v.E) / lam ** 2 : v.Re * (1 - sq(lam / l0) / 2), sb = cr / s;
      return { warn: [], rows: [["Kaldırma momenti (bilezikle)", (up + C) / 1000, "N·m"], ["İndirme momenti (bilezikle)", (down + C) / 1000, "N·m"], ["Verim", eta * 100, "%"], ["Kendini tutma", down > 0 ? "Tutar" : "Tutmaz, fren gerekir", ""], ["Eşdeğer gerilme", vm, `MPa (akma ${say(v.Re)})`, vm * v.S <= v.Re], ["Somundaki basınç", p, `MPa (en çok ${say(v.pz)})`, p <= v.pz], ...(v.L > 0 ? [["Burkulma emniyeti", sb, "", sb >= v.S]] : []), ["İlerleme hızı", (v.n * l) / 1000, "m/dk"], ["Gereken güç", ((up + C) * v.n) / 9549300, "kW"]],
        steps: [["Çaplar", "d2 = d − P/2, d3 = çekirdek", `${say(d2)} ; ${say(d3)} mm`], ["Dişteki moment", "T = F·d2/2·(l + π·µ'·d2)/(π·d2 − µ'·l), µ' = µ/cos β", `${say(up / 1000)} N·m`], ["Bilezik", "Tb = F·µb·dm/2", `${say(C / 1000)} N·m`], ["Verim", "η = F·l/(2π·T)", say(eta)]] };
    },
  },
  spring: {
    label: "Basma Yayı", group: "yay", icon: "Tally4", src: "EN 13906-1, tel EN 10270-1",
    inputs: [...WIRE, num("n", "Etkin sarım", "", 8), sel("ends", "Uçlar", "ground", ENDS), num("L0", "Serbest boy (0: hesapla)", "mm", 0), num("F1", "Ön yük", "N", 50), num("F2", "En büyük yük", "N", 200), sel("seat", "Oturuş", "0.5", [["0.5", "İki ucu düz ve paralel tutulu"], ["0.7", "Bir ucu mafsallı"], ["1", "İki ucu mafsallı"], ["2", "Bir ucu serbest"]])],
    run(v) {
      const w = index(v), R = (G * v.d ** 4) / (8 * v.D ** 3 * v.n), k = curve(w), tau = (F) => (8 * F * v.D) / (PI * v.d ** 3), nt = v.n + 2, Lc = v.ends === "ground" ? nt * v.d : (nt + 1.5) * v.d, Sa = v.n * (0.0015 * (v.D ** 2 / v.d) + 0.1 * v.d), s2 = v.F2 / R, L0 = v.L0 > 0 ? v.L0 : Math.ceil(Lc + Sa + s2), L2 = L0 - s2; need(L0 > Lc, "Serbest boy, sarımların üst üste geldiği boydan kısa");
      need(v.F2 >= v.F1, "En büyük yük ön yükten küçük olamaz");
      const Fc = R * (L0 - Lc), Rm = wireRm(v.wire, v.d), z = 0.5 * Rm, zc = 0.56 * Rm, q = 1 - G / E_WIRE, root = 1 - (q / (0.5 + G / E_WIRE)) * sq((PI * v.D) / (v.seat * L0)), sk = root < 0 ? Infinity : ((L0 * 0.5) / q) * (1 - Math.sqrt(root)), fe = ((3560 * v.d) / (v.n * v.D ** 2)) * Math.sqrt(G / 7.85);
      return {
        out: { d: v.d, D: v.D, n: v.n, nt, L0 }, warn: [...(w < 4 || w > 20 ? [`Sarım oranı ${say(w)}; 4 ile 20 arası üretime uygundur`] : []), ...(v.d > 20 ? ["Bu tel standardı 20 mm'ye kadardır"] : [])],
        rows: [["Yay katsayısı", R, "N/mm"], ["Serbest boy L0", L0, "mm"], ["Yükteki boy L1 / L2", `${say(L0 - v.F1 / R)} / ${say(L2)}`, "mm"], ["En kısa izinli boy", Lc + Sa, `mm (bitişik ${say(Lc)})`, L2 >= Lc + Sa - 1e-6], ["Gerilme (F2, düzeltmesiz)", tau(v.F2), `MPa (en çok ${say(z)})`, tau(v.F2) <= z], ["Gerilme (bitişik)", tau(Fc), `MPa (en çok ${say(zc)})`, tau(Fc) <= zc], ["Düzeltilmiş gerilme τk1 / τk2", `${say(k * tau(v.F1))} / ${say(k * tau(v.F2))}`, "MPa, yorulma için"], ["Burkulma", sk === Infinity ? "Burkulmaz" : `${say(sk)} mm çökmede`, "", sk > s2], ["Öz frekans", fe, "Hz"], ["Tel boyu", nt * Math.hypot(PI * v.D, (L0 - v.d) / nt), "mm"]],
        steps: [["Yay katsayısı", "R = G·d⁴/(8·D³·n)", `${say(R)} N/mm`], ["Eğrilik düzeltmesi", "k = (w + 0,5)/(w − 0,75), w = D/d", `w = ${say(w)}, k = ${say(k)}`], ["Gerilme", "τ = 8·F·D/(π·d³)", `${say(tau(v.F2))} MPa`], ["Tel dayanımı", "Rm = a − b·lg d, τzul = 0,5·Rm", `${say(Rm)} ; ${say(z)} MPa`], ["En küçük aralık", "Sa = n·(0,0015·D²/d + 0,1·d)", `${say(Sa)} mm`]],
        charts: [{ title: "Boya göre kuvvet", unit: "N", pts: line(0, L0 - Lc, 10, (s) => R * s), xl: "çökme mm" }],
      };
    },
  },
  tension: {
    label: "Çekme Yayı", group: "yay", icon: "MoveHorizontal", src: "EN 13906-2",
    inputs: [...WIRE, num("n", "Etkin sarım", "", 20), num("F0", "Ön gerilim kuvveti", "N", 20), num("F", "En büyük yük", "N", 120), num("LH", "Kanca boyu (her biri)", "mm", 20)],
    run(v) {
      const w = index(v), R = (G * v.d ** 4) / (8 * v.D ** 3 * v.n), Rm = wireRm(v.wire, v.d), z = 0.45 * Rm, t = (8 * v.F * v.D) / (PI * v.d ** 3), t0 = (8 * v.F0 * v.D) / (PI * v.d ** 3), LK = (v.n + 1) * v.d, L0 = LK + 2 * v.LH; need(v.F >= v.F0, "Yük ön gerilimden küçükse yay açılmaz");
      const c = (4 * w * w - w - 1) / (4 * w * (w - 1)), hook = v.F * ((c * 16 * v.D) / (PI * v.d ** 3) + 4 / (PI * v.d ** 2));
      return { out: { d: v.d, D: v.D, n: v.n }, warn: [], rows: [["Yay katsayısı", R, "N/mm"], ["Uzama", (v.F - v.F0) / R, "mm"], ["Serbest boy", L0, "mm"], ["Yükteki boy", L0 + (v.F - v.F0) / R, "mm"], ["Gerilme", t, `MPa (en çok ${say(z)})`, t <= z], ["Ön gerilim gerilmesi", t0, `MPa (en çok ${say(0.1 * Rm)})`, t0 <= 0.1 * Rm], ["Kancadaki eğilme", hook, `MPa (en çok ${say(0.7 * Rm)})`, hook <= 0.7 * Rm]],
        steps: [["Yay katsayısı", "R = G·d⁴/(8·D³·n)", `${say(R)} N/mm`], ["Uzama", "s = (F − F0)/R", `${say((v.F - v.F0) / R)} mm`], ["Gerilme", "τ = 8·F·D/(π·d³), τzul = 0,45·Rm", `${say(t)} ≤ ${say(z)} MPa`], ["Kanca", "σ = F·(K·16·D/(π·d³) + 4/(π·d²))", `${say(hook)} MPa`]] };
    },
  },
  torsion: {
    label: "Burulma Yayı", group: "yay", icon: "RotateCw", src: "EN 13906-3",
    inputs: [...WIRE, num("n", "Etkin sarım", "", 6), num("M", "Moment", "N·mm", 1500)],
    run(v) {
      const w = index(v), al = (3667 * v.M * v.D * v.n) / (E_WIRE * v.d ** 4), q = (w + 0.07) / (w - 0.75), s = (32 * v.M) / (PI * v.d ** 3), Rm = wireRm(v.wire, v.d), z = 0.7 * Rm, De = (v.D * v.n) / (v.n + al / 360);
      return { out: { d: v.d, D: v.D, n: v.n }, warn: [], rows: [["Dönme açısı", al, "°"], ["Yay katsayısı", v.M / al, "N·mm/°"], ["Eğilme gerilmesi", s, `MPa (en çok ${say(z)})`, s <= z], ["Düzeltilmiş gerilme", q * s, "MPa, yorulma için"], ["Yükte iç çap", De - v.d, "mm (kılavuz mil bundan küçük olmalı)"], ["Gövde boyu", (v.n + 1.5) * v.d, "mm"]],
        steps: [["Dönme", "α = 3667·M·D·n/(E·d⁴)", `${say(al)}°`], ["Gerilme", "σ = 32·M/(π·d³), σzul = 0,7·Rm", `${say(s)} ≤ ${say(z)} MPa`], ["Eğrilik düzeltmesi", "q = (w + 0,07)/(w − 0,75)", say(q)]] };
    },
  },
  buckling: {
    label: "Burkulma", group: "mukavemet", icon: "Spline", src: "Euler ve Johnson",
    inputs: [num("F", "Basma kuvveti", "N", 40000), num("L", "Boy", "mm", 1500), sel("ends", "Uçlar", "1", [["2", "Bir ucu serbest"], ["1", "İki ucu mafsallı"], ["0.7", "Bir ucu ankastre, öbürü mafsallı"], ["0.5", "İki ucu ankastre"]]), sel("sec", "Kesit", "tube", [["round", "Dolu daire"], ["tube", "Boru"], ["rect", "Dikdörtgen"]]), num("D", "Dış çap", "mm", 60, { when: (v) => v.sec !== "rect" }), num("t", "Et kalınlığı", "mm", 4, { when: (v) => v.sec === "tube" }), num("b", "En", "mm", 50, { when: (v) => v.sec === "rect" }), num("h", "Yükseklik", "mm", 30, { when: (v) => v.sec === "rect" }), ...MAT("S355 çelik"), S(3)],
    run(v) {
      const di = v.sec === "tube" ? v.D - 2 * v.t : 0; need(v.sec !== "tube" || (v.t > 0 && di >= 0), "Et kalınlığı yarıçaptan büyük olamaz");
      const [A, I] = v.sec === "rect" ? [v.b * v.h, (Math.max(v.b, v.h) * Math.min(v.b, v.h) ** 3) / 12] : [(PI * (v.D ** 2 - di ** 2)) / 4, (PI * (v.D ** 4 - di ** 4)) / 64];
      const lam = (v.L * v.ends) / Math.sqrt(I / A), l0 = PI * Math.sqrt((2 * v.E) / v.Re), eu = lam > l0, cr = eu ? (PI ** 2 * v.E) / lam ** 2 : v.Re * (1 - sq(lam / l0) / 2), n = (cr * A) / v.F;
      return { warn: [], rows: [["Narinlik", lam, `(sınır ${say(l0)})`], ["Bölge", eu ? "Euler (elastik)" : "Johnson (akmaya yakın)", ""], ["Kritik kuvvet", (cr * A) / 1000, "kN"], ["Basma gerilmesi", v.F / A, "MPa"], ["Emniyet", n, "", n >= v.S]], steps: [["Kesit", "A, I (en küçük)", `${say(A)} mm² ; ${say(I)} mm⁴`], ["Narinlik", "λ = β·L/√(I/A)", say(lam)], ["Kritik gerilme", eu ? "σk = π²·E/λ²" : "σk = Re·(1 − (λ/λ0)²/2)", `${say(cr)} MPa`]] };
    },
  },
  stress: {
    label: "Bileşik Gerilme", group: "mukavemet", icon: "CircleDashed", src: "Mohr dairesi, von Mises, Tresca",
    inputs: [num("sx", "σx", "MPa", 80), num("sy", "σy", "MPa", -20), num("t", "τxy", "MPa", 40), ...MAT("S355 çelik"), S(1.5)],
    run(v) {
      const c = (v.sx + v.sy) / 2, R = Math.hypot((v.sx - v.sy) / 2, v.t), a = c + R, b = c - R, vm = Math.sqrt(a * a - a * b + b * b), tr = Math.max(Math.abs(a - b), Math.abs(a), Math.abs(b));
      return { warn: [], rows: [["Asal gerilmeler σ1 / σ2", `${say(a)} / ${say(b)}`, "MPa"], ["En büyük kayma (uzayda)", tr / 2, "MPa"], ["Asal yön", deg(Math.atan2(2 * v.t, v.sx - v.sy) / 2), "°"], ["von Mises", vm, "MPa"], ["Emniyet (von Mises)", v.Re / vm, "", v.Re / vm >= v.S], ["Emniyet (Tresca)", v.Re / tr, "", v.Re / tr >= v.S]], steps: [["Mohr dairesi", "C = (σx+σy)/2, R = √(((σx−σy)/2)² + τ²)", `${say(c)} ; ${say(R)} MPa`], ["von Mises", "√(σ1² − σ1·σ2 + σ2²)", `${say(vm)} MPa`]], facts: { stress: vm } };
    },
  },
  ring: {
    label: "Segman", group: "baglanti", icon: "CircleOff", src: "DIN 471 ölçüleri; kanal ezilmesi ve omuz kesmesi",
    inputs: [sel("d", "Mil çapı", "40", RINGS.map(([d]) => [String(d), String(d)])), num("F", "Eksenel kuvvet", "N", 5000), num("e", "Kanaldan mil ucuna kalan boy", "mm", 5), num("Re", "Mil akma dayanımı", "MPa", 340), S(2)],
    run(v) {
      const [d, d2, s] = RINGS.find(([x]) => x === +v.d), A = (PI * (d * d - d2 * d2)) / 4, p = v.F / A, h = (d - d2) / 2, t = v.F / (PI * d2 * v.e), n1 = v.Re / p, n2 = (0.577 * v.Re) / t;
      return { out: { d, d2, s }, warn: v.e < 3 * h ? ["Uçta kalan boy kanal derinliğinin 3 katından az; omuz kırılabilir"] : [], rows: [["Segman", `DIN 471 ${d}×${say(s)}`, ""], ["Kanal çapı", d2, "mm"], ["Kanal eni", s + 0.1, "mm (en az)"], ["Kanaldaki basınç", p, "MPa"], ["Kanal emniyeti", n1, "", n1 >= v.S], ["Omuz kesme emniyeti", n2, "", n2 >= v.S]], steps: [["Taşıyan alan", "A = π/4·(d² − d2²)", `${say(A)} mm²`], ["Omuz", "τ = F/(π·d2·e)", `${say(t)} MPa`]] };
    },
  },
};
const segAt = (seg, x) => { let s = 0; for (const q of seg) { s += q.L; if (x < s - 1e-9) return q; } return seg[seg.length - 1]; };
export const GROUPS = { mil: "Mil ve Yatak", gecme: "Geçme", baglanti: "Bağlantı", aktarma: "Güç Aktarma", yay: "Yay", mukavemet: "Mukavemet" };

// ---------- filling in ----------
export const shown = (f, v) => !f.when || f.when(v);
export const choices = (f, v) => (typeof f.o === "function" ? f.o(v) : f.o);
export const fresh = (key) => Object.fromEntries(MACH[key].inputs.map((f) => [f.k, f.t === "rows" ? f.d.map((r) => ({ ...r })) : f.d]));
// The values as the calculation wants them; mat(name) gives { E, nu, sy, su, rho, alpha }
export function ready(key, own, mat) {
  const v = { ...fresh(key), ...own }, out = { ...v };
  for (const f of MACH[key].inputs) {
    if (f.t === "num" && shown(f, v)) { out[f.k] = +v[f.k]; need(v[f.k] !== "" && Number.isFinite(out[f.k]), `${f.l}: bir sayı yazın`); need(out[f.k] >= 0 || f.d < 0 || ["x1", "x2", "sx", "sy", "t", "be", "FA0", "Fa"].includes(f.k), `${f.l} eksi olamaz`); }
    if (f.t === "sel" && !choices(f, v).some(([k]) => k === v[f.k])) out[f.k] = choices(f, v)[0][0];
    if (f.t === "rows") out[f.k] = v[f.k].map((r) => Object.fromEntries(f.cols.map(([k, l, d, t]) => { const x = t ? r[k] : +(r[k] || 0); need(t || Number.isFinite(x), `${f.l}, ${l}: bir sayı yazın`); return [k, x]; })));
  }
  if (["ends", "seat"].some((k) => k in out)) for (const k of ["ends", "seat"]) if (+out[k]) out[k] = +out[k];
  if ("mat" in v) { const m = v.mat && mat(v.mat); need(!v.mat || m, "Malzeme bulunamadı"); Object.assign(out, m ? { Re: m.sy, Rm: m.su, E: m.E, nu: m.nu, rho: m.rho } : { nu: 0.3, rho: 7.85 }); need(!m || m.E > 0, "Bu malzemenin mekanik değerleri yok"); }
  if ("matH" in v) Object.assign(out, { hub: mat(v.matH), shf: mat(v.matS) });
  return out;
}
export const solve = (key, own, mat) => { const v = ready(key, own, mat); for (const k of ["n", "P", "T", "d", "D", "F2", "F", "S"]) if (k in v && MACH[key].inputs.some((f) => f.k === k && f.t === "num" && shown(f, v)) && !(key === "press" && k === "T") && !(v[k] > 0)) throw new Error(`${MACH[key].inputs.find((f) => f.k === k).l} sıfırdan büyük olmalı`); return MACH[key].run(v); };
// Every check of an answer is met
export const passes = (r) => r.rows.every((q) => q[3] !== false);
