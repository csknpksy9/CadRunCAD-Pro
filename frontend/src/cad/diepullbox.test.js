// Progressive dies for square cups: the blank, the limit of the draw, the strip and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { cupArea } from "./diedraw";
import { bandsOf, boxPlan, deepest, grow, loopOf } from "./diepullbox";
import { gap, inside, points, within } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v) => solve("diebox", { ...fresh("diebox"), ...v }, mat);
const holes = (...bores) => ({ name: "K", cup: true, box: true, holes: bores.length, bores });
const B = (x, y, d, rim = false) => ({ x, y, d, rim });
const CUP = { a: 40, b: 30, rc: 6, h: 12, S: 0.8, r: 3, fa: 56, fb: 46, frc: 10, rf: 2.5 };
const CASES = {
  sample: {},
  across: { lie: "y", part: holes() },
  "small radii": { a: 30, b: 30, rc: 4, h: 9, S: 1, r: 1, fa: 46, fb: 46, frc: 6, rf: 1, part: holes(B(0, 0, 10)) },
  "holes in the rim": {
    ...{ a: 36, b: 24, rc: 5, h: 8, S: 0.5, r: 2, fa: 50, fb: 44, frc: 0, rf: 2 },
    part: holes(B(8, 0, 4), B(-8, 0, 4), B(0, 18.5, 3, true), B(0, -18.5, 3, true)),
  },
};
const area = (q) => inside(loopOf(q)).A;

test("the blank has the area of the cup; a small cup, whose corners can not be rounder, gets more but never less", () => {
  const ratio = (C) => {
    const q = boxPlan(C);
    // the middle sheet of four quarters of a cup, the straight pieces between them, and the rim
    const c = { d: 2 * C.rc, h: C.h, S: C.S, r: q.rp, dfl: 2 * (C.rc + C.S + q.rd), rf: q.rd };
    const less = cupArea({ ...c, d: c.d - 1e-3, dfl: c.dfl - 1e-3 });
    const line = (cupArea(c) - less) / 1e-3 / Math.PI;
    const [x, y] = [C.a - 2 * C.rc, C.b - 2 * C.rc];
    const body = cupArea(c) + 2 * (x + y) * line + x * y;
    const rim = area(q.F) - area(grow([C.a, C.b, C.rc], C.S + q.rd));
    return area(q.D) / (body + rim);
  };
  const big = ratio({ ...CUP, a: 120, b: 100, rc: 10, fa: 140, fb: 120, frc: 20 });
  expect(Math.abs(big - 1)).toBeLessThan(0.01);
  expect(ratio(CUP)).toBeGreaterThan(1);
  expect(ratio(CUP)).toBeLessThan(1.2);
});
test("the corner limits the depth, and a corner that is nearly round follows the round cups", () => {
  const q = { b: 60, wide: 30, pct: 1, ratio: "least" };
  expect(deepest({ ...q, rc: 6 })).toBeCloseTo(42, 6);
  expect(deepest({ ...q, rc: 3 })).toBeCloseTo(24, 6);
  expect(deepest({ ...q, b: 24, rc: 4 })).toBeCloseTo(Math.min(0.8 * 24, 8 * 4 * (16 / 24)), 6);
  expect(deepest({ ...q, rc: 3, ratio: "safe" })).toBeCloseTo(21.6, 6);
  expect(deepest({ ...q, b: 42, rc: 20, wide: 26 })).toBeGreaterThan(5);
  expect(passes(run({ b: 32, rc: 2, h: 20, r: 2, fb: 48 }))).toBe(false);
});
test("the bands are the ring between two outlines without the bridges, along or across", () => {
  const [q0, q1] = [
    [40, 30, 8],
    [44, 34, 10],
  ];
  for (const across of [false, true]) {
    const L = bandsOf(q0, q1, 4, across);
    expect(L.reduce((s, l) => s + inside(l).A, 0)).toBeCloseTo(area(q1) - area(q0) - 2 * 2 * 4, 3);
  }
});
test("the cup lies so that it takes the least sheet, and the pilot holes stand clear of the slots", () => {
  const [o, x, y] = ["auto", "x", "y"].map((lie) => run({ lie }).out);
  expect(o.p * o.B).toBeCloseTo(Math.min(x.p * x.B, y.p * y.B), 6);
  for (const q of [x, y]) {
    const slots = q.outer.map((l) => points(l, 4));
    for (const s of slots) expect(gap([[q.p / 2, q.yp]], s)).toBeGreaterThan(q.dp / 2 + 1.9);
    expect(q.half).toBeGreaterThanOrEqual(q.yp + q.dp / 2 + 2 - 1e-9);
  }
  // typed with the short side first it is the same cup
  const t = run({ a: 30, b: 40, fa: 46, fb: 56 }).out;
  expect([t.D, t.p, t.B]).toEqual([o.D, o.p, o.B]);
});
test("what the die can not do is said", () => {
  expect(() => run({ S: 3 })).toThrow(/0,3 ile 2 mm/);
  expect(() => run({ fa: 41, fb: 31 })).toThrow(/flanşlı kare kap/);
  expect(() => run({ rc: 1 })).toThrow(/Köşe yarıçapı en az/);
  expect(() => run({ rc: 14.5 })).toThrow(/Çekmeli Adımlı Kalıp/);
  expect(() => run({ r: 7 })).toThrow(/Taban yarıçapı köşe/);
  expect(() => run({ part: holes(B(17, 0, 6)) })).toThrow(/duvarına çok yakın/);
  expect(() => run({ part: holes(B(0, 18, 4, true)) })).toThrow(/Flanştaki delik/);
});
test.each(Object.entries(CASES))("the die of a square cup: %s", (_, v) => {
  let n = 0;
  const e = { id: "h1", kind: "diebox", name: "K", v: { ...fresh("diebox"), ...v }, at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  const r = run(v);
  const o = r.out;
  expect(passes(r)).toBe(true);
  expect(o.rise).toBeGreaterThanOrEqual(o.h + 2);
  const ring = points(loopOf(o.C, o.wall + 3), 6);
  expect(
    ring.every((p) =>
      within(p, [
        [-o.p / 2, -o.half * 2],
        [o.p / 2, -o.half * 2],
        [o.p / 2, o.half * 2],
        [-o.p / 2, o.half * 2],
      ]),
    ),
  ).toBe(true);
  const q = projectFor(d, e);
  const K = q.parts.map((p) => p.key);
  for (const k of [
    "die",
    "stripper",
    "holder",
    "strip",
    "strip2",
    "ring1",
    "eject1",
    "draw1",
    "ringe",
    "blank",
    "cup1",
    "part",
  ])
    expect(K.filter((x) => x === k)).toHaveLength(1);
  expect([K.includes("ringk"), K.includes("drawk")]).toEqual([!!o.sizing, !!o.sizing]);
  expect(K.includes("ringp")).toBe(!!o.piercing);
  const w = withProject(d, e, q, (x) => `${x}${++n}`);
  for (const x of [w.doc.parts, w.doc.features, r.figure, ...q.parts.map((c) => c.spec || 0)])
    expect(JSON.stringify(x)).not.toMatch(/null|NaN/);
});
