// Progressive drawing dies: the draws, the strip, and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { cupArea } from "./diedraw";
import { pullPlan, slotLoop } from "./diepull";
import { inside } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v) => solve("diepull", { ...fresh("diepull"), ...v }, mat);
const plain = { name: "K", cup: true, holes: 0, bores: [] };
const CASES = {
  sample: {},
  "two rows": { rows: "2" },
  deep: { d: 20, h: 24, S: 0.6, r: 2, dfl: 30, rf: 2, part: plain },
  "no flange": { d: 24, h: 12, dfl: 0, part: plain },
  "small radii": { d: 12, h: 10, S: 0.5, r: 1, dfl: 20, rf: 1 },
  "one draw": { d: 40, h: 12, S: 1, r: 4, dfl: 60, rf: 4, part: plain },
  "holes in the rim": {
    ...{ d: 30, h: 12, S: 1, r: 3, dfl: 56, rf: 3, idle: "1" },
    part: {
      ...plain,
      holes: 4,
      bores: [
        { d: 5, x: 22, y: 0, rim: true },
        { d: 5, x: -22, y: 0, rim: true },
        { d: 4, x: 0, y: 6, rim: false },
        { d: 4, x: 0, y: -6, rim: false },
      ],
    },
  },
};

test("every draw keeps the sheet and the flange of the first one, and the sleeve finds room", () => {
  const q = pullPlan({ d: 20, h: 24, S: 0.6, r: 2, dfl: 30, rf: 2, ratio: "safe" });
  expect(q.L.length).toBe(3);
  for (const c of q.L) {
    const A = cupArea({ d: c.d, h: c.h, S: 0.6, r: c.r, dfl: q.Df, rf: c.rd });
    expect(Math.abs(A / ((Math.PI / 4) * q.D ** 2) - 1)).toBeLessThan(0.005);
    expect(c.m).toBeGreaterThanOrEqual(c.least * 0.99);
  }
  q.L.slice(1).forEach((c, i) => {
    expect(c.h).toBeGreaterThan(q.L[i].h);
    expect((q.L[i].d - c.d) / 2).toBeGreaterThan(1.8);
  });
  expect(q.L.at(-1)).toMatchObject({ d: 20, h: 24, r: 2, rd: 2 });
});
test("a slot is half a ring without the bridges at its ends", () => {
  const A = inside(slotLoop(20, 22, 4, 90)).A;
  expect(A).toBeCloseTo((Math.PI / 2) * (22 ** 2 - 20 ** 2) - 2 * 4, 0);
});
test("stations: slots, draws, sizing, holes, last cut", () => {
  const o = (v) => run(v).out;
  expect(o({})).toMatchObject({ N: 7, piercing: 6, sizing: 0, hollow: [5, 5] });
  expect(o(CASES["small radii"])).toMatchObject({ sizing: 6, piercing: 7, N: 8 });
  expect(o(CASES["one draw"])).toMatchObject({ hollow: null, piercing: 0, N: 5 });
  expect(o(CASES["holes in the rim"]).L[1].st - o(CASES["holes in the rim"]).L[0].st).toBe(2);
  const [a, b] = [o({}), o({ rows: "2" })];
  expect(b.p).toBe(a.p);
  expect(b.B).toBeLessThan(2 * a.B);
  expect(b.use).toBeGreaterThan(a.use);
  expect(a.rise).toBeGreaterThanOrEqual(a.h + 2); // the cups leave their rings before the strip moves on
  expect(a.T).toBeGreaterThan(a.h + a.S + 1); // the plate is on the strip before the first punch and after the last
});
test("what the die can not do is said", () => {
  expect(() => run({ S: 3 })).toThrow(/0,3 ile 2 mm/);
  expect(() => run({ dfl: 28 })).toThrow(/düz yüzey/);
  expect(() => run({ d: 20, h: 90, dfl: 30 })).toThrow(/çok|çekilemiyor/);
  expect(() => run({ part: { ...plain, bores: [{ d: 8, x: 9, y: 0, rim: false }] } })).toThrow(/duvarına çok yakın/);
  expect(run({ part: { ...plain, holes: 2 } }).warn.join()).toMatch(/2 delik okunamadı/);
});
test.each(Object.entries(CASES))("the die of %s", (_, v) => {
  let n = 0;
  const e = { id: "h1", kind: "diepull", name: "K", v: { ...fresh("diepull"), ...v }, at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  const r = run(v);
  expect(passes(r)).toBe(true);
  const q = projectFor(d, e);
  const K = q.parts.map((p) => p.key);
  for (const k of [
    "die",
    "stripper",
    "holder",
    "backing",
    "bottom",
    "top",
    "strip",
    "strip2",
    "part",
    "grip",
    "pilot",
    "slotin",
    "slotout",
  ])
    expect(K).toContain(k);
  expect(K.filter((k) => /^draw\d/.test(k)).length).toBe(r.out.L.length);
  expect(K.filter((k) => /^sleeve/.test(k)).length).toBe(r.out.L.length - 1);
  expect(K.includes("ringp")).toBe(!!r.out.piercing);
  expect(K.includes("scrap")).toBe(!!r.out.pinch);
  const w = withProject(d, e, q, (x) => `${x}${++n}`);
  for (const x of [w.doc.parts, w.doc.features, r.figure, ...q.parts.map((c) => c.spec || 0)])
    expect(JSON.stringify(x)).not.toMatch(/null|NaN/);
});
