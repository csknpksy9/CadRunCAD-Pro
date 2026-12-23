// The machine element calculations against published examples and tables, and against formulas worked out another way
import { MACH, bearingLoad, boltPreload, clampStiffness, fresh, gearGeometry, lifeOf, passes, pressure, solve, toothForm } from "./machcalc";
import { BEARINGS, BOLTS, KEYS, classOf, keyFor, wireRm } from "./machtables";
import { endurance, goodman, notch, shaft, shoulder } from "./machshaft";
import { material } from "./materials";

const mat = (n) => material({}, n);
const val = (r, label) => { const q = r.rows.find(([l]) => l.startsWith(label)); if (!q) throw new Error(label); return typeof q[1] === "number" ? q[1] : +String(q[1]).split(" /")[0].replace(",", "."); };
const near = (a, b, pct) => { if (!(Math.abs(a - b) <= (Math.abs(b) * pct) / 100)) throw new Error(`${a} is not within ${pct}% of ${b}`); };

test("every calculation answers with its starting values", () => {
  for (const key of Object.keys(MACH)) {
    const r = solve(key, {}, mat);
    expect(r.rows.length).toBeGreaterThan(2);
    expect(JSON.stringify([r.rows, r.steps, r.charts || []])).not.toMatch(/NaN|null|undefined/);
  }
  for (const key of ["shaft", "key", "bearing", "bolt", "gear", "spring", "press", "weld"]) expect([key, passes(solve(key, {}, mat))]).toEqual([key, true]);
});

// Shigley, example 7-1: d 1.100 in, D 1.65 in, r 0.11 in, Ma 1260 lbf·in, Tm 1100 lbf·in, Sut 105, Sy 82, Se 29.3 kpsi → 1.62 and 4.5
test("fatigue of a shaft shoulder (Shigley 7-1)", () => {
  const q = goodman({ d: 1.1, M: 1260, T: 1100, Kf: 1.58, Kfs: 1.39, Se: 29300, Rm: 105000, Re: 82000 });
  near(q.n, 1.62, 1); near(q.ny, 4.48, 1);
  near(endurance(105 * 6.895, 1.1 * 25.4, "machined", 99) / 6.895, 29.3, 1.5);
  const [Kt] = shoulder(1.1, 1.65, 0.11), [k] = notch(105 * 6.895, 0.11 * 25.4);
  near(Kt, 1.68, 2); near(k, 0.85, 1);
});
test("deflection, reactions and critical speed against closed formulas", () => {
  const base = { seg: [{ L: 1000, d: 30, r: 0 }], xA: 0, xB: 1000, E: 210000, G: 80770, Re: 340, Rm: 620, rho: 7.85, surface: "machined", rel: 99 }, I = (Math.PI * 30 ** 4) / 64, EI = 210000 * I;
  const a = shaft({ ...base, loads: [{ x: 500, Fy: -1000 }] });
  near(a.ymax, (1000 * 1000 ** 3) / (48 * EI), 0.01); near(a.Mmax, 250000, 0.001); near(a.slopeA, (1000 * 1000 ** 2) / (16 * EI), 0.01);
  const w = (Math.PI / 1000) ** 2 * Math.sqrt((EI * 1000) / (7.85e-6 * Math.PI * 225)); // the bare shaft vibrates as a half sine
  near(a.ncr, (30 * w) / Math.PI, 0.05);
  const c = shaft({ ...base, xB: 700, loads: [{ x: 1000, Fy: 0, Fz: -600 }] }); // overhung: y = F·c²·(l + c)/(3EI)
  near(c.y[c.y.length - 1], (600 * 300 ** 2 * 1000) / (3 * EI), 0.01); near(c.RB, (600 * 1000) / 700, 0.01);
  const t = shaft({ ...base, loads: [{ x: 200, T: 100 }, { x: 800, T: -100 }] });
  near(t.turn, (100000 * 600) / (80770 * 2 * I), 0.01); expect(Math.abs(t.left)).toBeLessThan(1e-6);
  // two steps: the energy method gives the same deflection under the load
  const s = shaft({ ...base, seg: [{ L: 500, d: 30, r: 1 }, { L: 500, d: 40, r: 0 }], loads: [{ x: 500, Fy: -1000 }] }), I2 = (Math.PI * 40 ** 4) / 64;
  near(s.y[s.X.indexOf(500)], ((500 ** 2 * 500 ** 3) / 3 / 210000 / 500 ** 2 / 4) * 1000 * (1 / I + 1 / I2) , 0.01);
});

// JTEKT worked examples 2 and 6 for ISO 281 (6308: f0 13.2, C0 24.0, Fr 3500, Fa 1000 → Y 1.82, P 3780; 6309: Y 1.54, e 0.283)
test("bearing load and life (JTEKT examples, ISO 281)", () => {
  const a = bearingLoad(3500, 1000, 24, 13.2); near(a.Y, 1.82, 0.5); near(a.P, 3780, 0.3);
  const b = bearingLoad(4000, 2400, 29.5, 13.3); near(b.e, 0.283, 0.5); near(b.Y, 1.54, 0.5); expect(b.on).toBe(true);
  expect(bearingLoad(2000, 300, 9.3, 12.8).P).toBe(2000);
  near(lifeOf(50.9, 3780, 800, 0.55), 0.55 * 50900, 1); // the page: 0.55 · 7.7 · 50 900 h
  expect(BEARINGS.find((q) => q.name === "6206")).toEqual({ name: "6206", d: 30, D: 62, B: 16, C: 20.3, C0: 11.2 }); // SKF data sheet
});
// VDI 2230, friction 0.12, 90 % of yield: preload kN and torque N·m
test("bolt preload and torque (VDI 2230 table)", () => {
  const T = { M6: [10.2, 10.1], M8: [18.6, 24.6], M10: [29.6, 48], M12: [43, 84], M16: [80.9, 206], M20: [130, 415], M24: [188, 714] };
  for (const [n, [F, M]] of Object.entries(T)) { const b = BOLTS[n], r = boltPreload(b, classOf("8.8", b.d)[0], 0.12, 0.12); near(r.F / 1000, F, 1.5); near(r.MA, M, 2.5); }
  // Shigley 8-22, the same 30° cones: km = 0.5774πEd / (2 ln(5(0.5774l + 0.5d)/(0.5774l + 2.5d)))
  const E = 207000, d = 12, l = 40; near(clampStiffness(E, 1.5 * d, d, l), (0.5774 * Math.PI * E * d) / (2 * Math.log((5 * (0.5774 * l + 0.5 * d)) / (0.5774 * l + 2.5 * d))), 0.1);
});
// Shigley, example 8-7: 16 kN at 425 mm on four M16 → 21.0 kN in the worst bolt
test("bolt group in shear (Shigley 8-7)", () => near(val(solve("boltgroup", {}, mat), "En çok"), 21, 0.5));

// Tooth form factors for z = 17, 20, 40, 60, 100 as tabulated for 20° teeth with a 0.38 m root radius
test("tooth form and stress factors", () => {
  for (const [z, YF, YS] of [[17, 2.97, 1.52], [20, 2.8, 1.55], [40, 2.4, 1.67], [60, 2.28, 1.73], [100, 2.18, 1.79]]) { const f = toothForm(z, 0); near(f.YF, YF, 4); near(f.YS, YS, 2.5); }
});
test("gear geometry", () => {
  const g = gearGeometry({ m: 3, z1: 20, z2: 60, b: 30 }); near(g.a, 120, 1e-6); near(g.da[0], 66, 1e-6); near(g.df[1], 172.5, 1e-6); near(g.ea, 1.671, 0.3);
  const x = gearGeometry({ m: 3, z1: 12, z2: 40, x1: 0.4, x2: 0.1, b: 30 }), pb = Math.PI * 3 * Math.cos(x.at); // shifted: the base circles still roll without slip
  near(x.a * Math.cos(x.aw), 78 * Math.cos(x.at), 1e-6); near((Math.PI * x.db[0]) / 12, pb, 1e-6);
  const h = gearGeometry({ m: 3, z1: 20, z2: 60, be: 15, b: 40 }); near(h.a, 120 / Math.cos(Math.PI / 12), 1e-6); near(h.eb, (40 * Math.sin(Math.PI / 12)) / (3 * Math.PI), 1e-6);
  near(val(solve("gear", {}, mat), "Çevre /"), (2 * 9549.3 * 5000) / 1450 / 60, 0.1);
  expect(solve("gear", { z1: 10 }, mat).warn.join()).toMatch(/profil kaydırmasını/);
});
// d 4, D 40, n 10, 200 N → 4.08 N/mm and, with Wahl's factor 1.145, 364.4 MPa (mechanixcalc.com); EN 10270-1 strengths of SH wire
test("springs", () => {
  const r = solve("spring", { d: 4, D: 40, n: 10, F1: 0, F2: 200 }, mat); near(val(r, "Yay katsayısı"), 4.08, 0.2); near(val(r, "Gerilme (F2") * 1.145, 364.4, 0.1);
  for (const [d, a, b] of [[1, 2230, 1720], [2, 1980, 1520], [4, 1740, 1320], [10, 1410, 1060]]) { near(wireRm("SH", d), a, 1); near(wireRm("SL", d), b, 1); }
  near(val(solve("torsion", {}, mat), "Dönme"), ((64 * 1500 * 24 * 6) / (206000 * 81)) * (180 / Math.PI), 0.1);
});
test("press fit against thick ring theory", () => {
  // same material and a solid shaft: p = E·U/(2d)·(1 − Q²)
  const s = { E: 210000, nu: 0.3 }; near(pressure(0.05, 50, 50 / 90, 0, s, s), ((210000 * 0.05) / 100) * (1 - (50 / 90) ** 2), 0.01);
  const r = solve("press", { shaft: "r6" }, mat); expect(r.rows[1][1]).toBe("9 / 50");
  expect(() => solve("press", { matH: "Dökme demir" }, mat)).toThrow(/Gevrek/);
});
test("keys follow DIN 6885", () => {
  expect(keyFor(40)).toEqual({ b: 12, h: 8, t1: 5, t2: 3.3 }); expect(keyFor(38).b).toBe(10); expect(keyFor(5)).toBe(null); expect(KEYS).toHaveLength(20);
  const r = solve("key", { by: "T", T: 200, d: 40, KA: 1, L: 50 }, mat); near(val(r, "Mildeki"), 10000 / (5 * 38), 0.01); near(val(r, "Göbekteki"), 10000 / (3 * 38), 0.01);
});
// Shigley, example 8-1: square thread d 32, pitch 4, two starts, 6.4 kN, friction 0.08, collar 40 → 26.18 and 9.77 N·m, efficiency 0.311
test("power screw (Shigley 8-1)", () => {
  const r = solve("screw", { d: 32, P: 4, i: 2, F: 6400, fl: 0, mu: 0.08, muC: 0.08, dc: 40 }, mat);
  near(val(r, "Kaldırma"), 26.18, 0.2); near(val(r, "İndirme"), 9.77, 0.3); near(val(r, "Verim"), 31.1, 0.3);
  expect(solve("screw", { d: 40, P: 7 }, mat).steps[0][2]).toBe("36,5 ; 32 mm"); // Tr 40×7
});
test("belt, chain, weld, buckling, combined stress", () => {
  const b = solve("belt", { kind: "flat", d1: 200, d2: 200, KA: 1, q: 0 }, mat); near(val(b, "Sarım"), 180, 0.01); near(val(b, "Kayış boyu"), 1000 + 200 * Math.PI, 0.01);
  const c = solve("chain", {}, mat); near(val(c, "Bakla"), 104 + 2 * Math.ceil((75.59 + 28.5 + 0.242 - 104) / 2), 0.1);
  near(val(solve("weld", { N: 0, V: 2 * 4 * 92 * 100 }, mat), "Eşdeğer"), 100 * Math.sqrt(3), 0.01);
  near(val(solve("buckling", { sec: "round", D: 20, L: 1000 }, mat), "Kritik"), (Math.PI ** 2 * 210000 * Math.PI * 20 ** 4) / 64 / 1e9, 0.01);
  const s = solve("stress", {}, mat); near(val(s, "von Mises"), Math.sqrt(80 ** 2 + 20 ** 2 + 1600 + 3 * 1600), 0.01); near(val(s, "Asal gerilmeler"), 30 + Math.hypot(50, 40), 0.1);
});
// The same cases through the program that these calculations were first collected in ("Makine Elemanları Hesaplama 5.5")
test("agrees with an independent program", () => {
  const r = solve("shaft", { seg: [{ L: 400, d: 40, r: 0, key: 0 }], xA: 0, xB: 400, loads: [{ x: 120, Fy: 3000, m: 20 }, { x: 300, Fy: 1500 }], weight: 0 }, mat);
  near(val(r, "Yatak tepkisi"), 2475, 0.1); near(val(r, "En büyük eğilme"), 297, 0.1); near(val(r, "En büyük sehim"), 0.1724, 0.1); near(val(r, "Kritik devir"), 10600, 1.5);
  const g = solve("gear", { by: "T", T: 32.93, KA: 1, KH: 1 }, mat); near(+g.rows[7][2].match(/[\d,]+/)[0].replace(",", "."), 376.2, 0.2);
  const s = { E: 210000, nu: 0.3 }; near(pressure(0.0328, 50, 50 / 80, 0, s, s), 41.97, 0.1);
  const c = solve("chain", { n: 720 }, mat); near(val(c, "Zincir hızı"), 3.619, 0.1); near(val(c, "Bakla"), 106, 0.01); near(val(c, "Gerçek eksen"), 613.3, 0.1);
  const b = solve("belt", { P: 5.5, n: 1440, kind: "flat", q: 0.17, KA: 1 }, mat); near(val(b, "Sarım"), 162.7, 0.1); near(val(b, "Kayış boyu"), 1561, 0.1); near(val(b, "Sıkı"), 1282, 0.1); near(val(b, "Mile"), 1816, 1.5);
  const w = solve("weld", { a: 5, L: 210, N: 120000, V: 80000, st: "S355" }, mat); near(val(w, "Eşdeğer"), 109.5, 0.1);
  near(val(solve("spring", {}, mat), "Yay katsayısı") * (79300 / 81500), 7.26, 0.1);
});
test("what can not be is refused in words", () => {
  expect(() => solve("shaft", { xB: 900 }, mat)).toThrow(/mil boyu/); expect(() => solve("gear", { z1: 20.5 }, mat)).toThrow(/tam sayı/);
  expect(() => solve("bearing", { n: "x" }, mat)).toThrow(/sayı yazın/); expect(() => solve("key", { d: 5 }, mat)).toThrow(/6-230/); expect(() => solve("spring", { D: 3 }, mat)).toThrow(/Sarım çapı/);
  expect(fresh("shaft").seg[0]).not.toBe(MACH.shaft.inputs[0].d[0]);
});
