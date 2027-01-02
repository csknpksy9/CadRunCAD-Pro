// Progressive dies that bend: the strip, its stations and the die that is made from the calculation
import { fresh, passes, solve } from "./machcalc";
import { PROGSAMPLE, onStrip, waysHere } from "./dieprog";
import { boxOfPts, circleLoop, gap, inside, moved, plateLoop, points, sheetOf } from "./dieshape";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";

const mat = (n) => material(newDoc(), n);
const run = (v) => solve("dieprog", { ...fresh("dieprog"), ...v }, mat);
const fold = (w, y, r = 2, angle = 90) => ({ p1: [-w / 2, y], p2: [w / 2, y], angle, r, up: true });
const part = (w, h, R, F, ...H) => ({
  name: "Parça",
  bends: F.length,
  loops: [plateLoop(w, h, R), ...H.map(([x, y, d]) => circleLoop([x, y], d))],
  folds: F,
});
const CASES = {
  sample: { S: 1, part: PROGSAMPLE },
  bare: { S: 1, part: part(30, 80, 2, [fold(30, -20), fold(30, 20)]) },
  one: { S: 1.5, part: part(40, 70, 4, [fold(40, 10)], [-10, -20, 6], [10, -20, 6], [0, 24, 8]) },
  big: {
    S: 2,
    part: part(90, 160, 6, [fold(90, -45, 3), fold(90, 45, 3)], [-25, 0, 10], [25, 0, 10], [0, 65, 12], [0, -65, 12]),
  },
};

test("the strip loses exactly what the part is not", () => {
  for (const [k, v] of Object.entries(CASES)) {
    // a pitch of the strip = the part, its holes and the pieces that the notches and the last cut take out, with a little overlap
    const o = run(v).out;
    const A = (L) => inside(L).A;
    const over = 0.5 * 2 * (o.step - o.w) + 2 * 2 * (o.step - o.w);
    const cut = o.notch.reduce((s, L) => s + A(L), 0) + A(o.last);
    const waste = o.step * o.B - A(o.loops[0]);
    expect([k, cut > waste, cut - waste < over + 60]).toEqual([k, true, true]);
  }
});
test("holes come first, the bend after the notches and the last cut at the end, with enough die between the openings", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const o = run(v).out;
    const P = [
      ...o.punches.map((p) => points(moved(p.loop, 0, [p.st * o.step, 0]), 12)),
      ...o.notch.map((L, i) => points(moved(L, 0, [(o.gn + i * o.late) * o.step, 0]), 12)),
    ];
    P.forEach((p, i) => P.slice(i + 1).forEach((q) => expect([k, gap(p, q) >= 5 - 1e-6]).toEqual([k, true])));
    expect(Math.max(0, ...o.punches.map((p) => p.st))).toBeLessThanOrEqual(o.gn);
    expect(o.gn).toBeLessThan(o.Nb);
    expect(o.Nb).toBeLessThan(o.Nc);
    for (const p of o.pilots) expect(p.d).toBeLessThan(p.hole);
  }
});
test("the two notches stand a step apart, or side by side when asked", () => {
  const [a, b] = [run(CASES.sample).out, run({ ...CASES.sample, notch: "same" }).out];
  expect([a.late, b.late]).toEqual([1, 0]);
  expect([a.gn, a.Nb]).toEqual([b.gn, b.Nb]); // the idle station takes the second one: the die gets no longer
  expect(a.gn + a.late).toBeLessThan(a.Nb - 1);
});
test("as a side cutter the notch is as long as a step, and the strip is stopped a step behind its shoulder", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const pin = run(v).out;
    const o = run({ ...v, stopby: "side" }).out;
    const b = boxOfPts(points(o.notch[0], 6));
    const ex = o.pilots.length ? 0.05 : 0;
    expect([k, b[2] - b[0]]).toEqual([k, expect.closeTo(o.step + ex, 6)]);
    expect([k, o.block.x - (b[0] + o.gn * o.step)]).toEqual([k, expect.closeTo(o.step + ex, 2)]);
    expect([k, !!o.stop, !!pin.stop, pin.block]).toEqual([k, false, true, null]);
    expect(o.use).toBeLessThan(pin.use); // the side cutter makes waste
    expect(o.block.y0).toBeGreaterThan(o.edge[0]);
    for (const p of o.pad.spots)
      expect([k, gap(points(circleLoop(p, 2 * o.pad.D * 0.5)), o.block.P) > 0]).toEqual([k, true]);
  }
  const tipped = { ...PROGSAMPLE, loops: [plateLoop(44, 84, 22), ...PROGSAMPLE.loops.slice(1)] };
  expect(() => run({ part: tipped, stopby: "side" })).toThrow(/ucu düz/);
});
test("every bend that this die can make shows its use of the sheet", () => {
  const r = run(CASES.sample);
  const on = r.options.filter((q) => q.on);
  expect(on).toHaveLength(1);
  expect(on[0].use).toBeCloseTo(r.out.use * 100, 6);
  expect(r.options.filter((q) => !q.bad).every((q) => q.set.way)).toBe(true);
  expect(r.options.map((q) => q.key)).toEqual(expect.arrayContaining(["cross", "best"]));
});
test("the punch, the island and the plates leave room for the bent legs", () => {
  for (const [k, v] of Object.entries(CASES)) {
    const o = run(v).out;
    for (const w of o.wall) {
      const f = o.legs.find((q) => q.s === w.s);
      expect([k, Math.abs(w.in - f.face)]).toEqual([k, expect.closeTo(o.gapW, 6)]);
      expect(o.gapW).toBeGreaterThan(o.S);
      expect(w.x0).toBeLessThan(o.Nb * o.step + f.x0);
      expect(f.H).toBeLessThan(o.h + o.S);
    }
    expect(o.T).toBeGreaterThan(o.S + o.Db);
    expect(o.l).toBeGreaterThan(o.a1 + o.Op + o.ts + o.S);
    expect(o.pad.F).toBeGreaterThan(0);
    expect(o.t2).toBeGreaterThan(o.lift + o.T);
    expect(o.y1 - o.y0).toBeGreaterThanOrEqual(6);
  }
});
test("a single bend lies on the upper side of the strip, the longer arm stays flat", () => {
  const o = run(CASES.one).out;
  const q = onStrip(CASES.one.part, [0]);
  const b = boxOfPts(points(q.loops[0], 4));
  expect(q.F).toHaveLength(1);
  expect(q.F[0].s).toBe(1);
  expect(b[3] - q.F[0].y).toBeLessThan(q.F[0].y - b[1]);
  expect(o.wall).toHaveLength(1);
});
test("parts that this die cannot make are refused with the reason", () => {
  expect(waysHere(part(40, 60, 2, [fold(40, 10, 2, 45)]), 1)).toEqual([]);
  expect(() => run({ part: part(40, 60, 2, [fold(40, 10, 2, 45)]) })).toThrow(/90° büküm yok/);
  expect(() => run({ part: part(40, 60, 2, []) })).toThrow(/KESMEKALIBI/);
  expect(() => run({ S: 4 })).toThrow(/0,3 ile 3 mm/);
  expect(() => run({ part: part(16, 50, 0, [fold(16, -14, 1), fold(16, 14, 1)], [0, 0, 4]), S: 0.5 })).toThrow(
    /sığmıyor/,
  );
});
test("each die is complete and passes its checks", () => {
  const both = Object.entries(CASES).flatMap(([k, v]) => [
    [k, v],
    [`${k}, side cutter`, { ...v, stopby: "side" }],
  ]);
  for (const [k, v] of both) {
    let n = 0;
    const e = { id: "h1", kind: "dieprog", name: "K", v: { ...fresh("dieprog"), ...v }, at: [0, 0, 0] };
    const d = { ...newDoc(), mech: [e] };
    const r = run(v);
    const q = projectFor(d, e);
    const K = q.parts.map((p) => p.key);
    const w = withProject(d, e, q, (x) => `${x}${++n}`);
    expect([k, passes(r)]).toEqual([k, true]);
    for (const p of [
      "bottom",
      "die",
      ...(v.stopby ? ["stopblock", "stopscr", "stoppin"] : ["stop"]),
      "guide",
      "heel",
      "strip",
      "stripb",
      "part",
      "stripper",
      "rubber",
      "shoulder",
      "notch1",
      "notch2",
      "cutoff",
      "bend1",
      "holder",
      "backing",
      "top",
      "shank",
      "post1",
      ...(r.out.punches.length ? ["pierce1", "pilot1"] : []),
      ...(r.out.wall.length > 1 ? ["heel2", "bend2"] : []),
    ])
      expect([k, p, K.includes(p)]).toEqual([k, p, true]);
    expect(JSON.stringify(w.doc.parts)).not.toMatch(/null|NaN/);
    expect(JSON.stringify(r.figure)).not.toMatch(/null|NaN/);
    for (const p of q.parts)
      if (p.spec) expect([k, p.key, /null|NaN/.test(JSON.stringify(p.spec))]).toEqual([k, p.key, false]);
  }
});

// ---------- chains of bends ----------
const both = (w, y, up, r) => ({ ...fold(w, y, r), up });
const hat = part(
  36,
  116,
  2,
  [both(36, -19, false), both(36, 19, false), both(36, -41, true), both(36, 41, true)],
  [0, 50, 5],
);
const stair = part(44, 130, 2, [both(44, -30, false), both(44, -8, true), both(44, 16, false), both(44, 42, true)]);
test("a chain of bends is made from its ends inwards, a station for each level", () => {
  const r = run({ S: 1, part: hat });
  expect(passes(r)).toBe(true);
  const { legs, Nb, Nc, lifters, rise, wall } = r.out;
  const of = (k) => legs.filter((q) => q.k === k);
  expect([of(1).length, of(0).length]).toEqual([2, 2]);
  expect(of(1).every((q) => q.st === Nb) && of(0).every((q) => q.st > Nb && q.st < Nc)).toBe(true);
  expect(of(1).every((q) => q.dn !== of(0)[0].dn)).toBe(true);
  expect(rise).toBeGreaterThan(0); // one pair goes up: the strip is lifted over its blocks
  expect(lifters.length).toBeGreaterThan(1);
  expect(wall.every((q) => q.stress <= 600)).toBe(true);
});
test.each([
  ["hat", { S: 1, part: hat }],
  ["hat, side cutter", { S: 1, part: hat, stopby: "side" }],
  ["stair", { S: 0.8, part: stair }],
])("the die of a %s", (_, v) => {
  let n = 0;
  const e = { id: "h1", kind: "dieprog", name: "K", v: { ...fresh("dieprog"), ...v }, at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  const q = projectFor(d, e);
  const K = q.parts.map((p) => p.key);
  for (const k of ["rise1", "lifter", "liftspring", "liftplug", "bend1", "heel"]) expect(K).toContain(k);
  const w = withProject(d, e, q, (x) => `${x}${++n}`);
  for (const x of [w.doc.parts, ...q.parts.map((c) => c.spec || 0)]) expect(JSON.stringify(x)).not.toMatch(/null|NaN/);
});
// ---------- ends that turn in under the base ----------
const cee = (w, leg, lip, h) =>
  part(w, h, 0, [both(w, -leg, true), both(w, leg, true), both(w, -lip, true), both(w, lip, true)], [0, 0, 5]);
const oneLip = part(30, 100, 1, [both(30, -25, true, 1), both(30, 12, true, 1), both(30, 36, true, 1)], [0, -8, 5]);
test.each([
  ["C", { S: 1, part: cee(36, 24, 46, 114) }, 2],
  ["C, side cutter", { S: 1, part: cee(36, 24, 46, 114), stopby: "side" }, 2],
  ["one end only", { S: 0.8, part: oneLip }, 1],
])("slides turn the ends in after the legs: %s", (_, v, n) => {
  const r = run(v);
  const { slides, legs, h, S, Nb, Nc, rise, gapW } = r.out;
  expect(passes(r)).toBe(true);
  expect(slides).toHaveLength(n);
  expect(rise).toBe(0);
  for (const q of slides) {
    const leg = legs.find((f) => f.s === q.s);
    expect(q.st).toBeGreaterThan(Nb);
    expect(q.st).toBeLessThan(Nc);
    // head, sheet and slide fill the die to its foot, and the end finds its place beside the stem
    expect(q.deep + q.gap + q.high + q.wear).toBeCloseTo(h, 2);
    expect(q.gap).toBeGreaterThan(S);
    expect(q.stem).toBeGreaterThan(Math.max(q.lip, q.dive));
    // when it is back the leg, which hangs down still, passes in front of it
    expect(q.way - q.dive).toBeGreaterThan(S + 1);
    expect(leg.H).toBeLessThan(h + S - q.wear);
    expect(q.hold).toBeLessThan(q.deep - q.r + 1e-9);
    expect(q.back - q.wedge).toBeGreaterThan(gapW + q.beside);
  }
  let i = 0;
  const e = { id: "h1", kind: "dieprog", name: "K", v: { ...fresh("dieprog"), ...v }, at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  const q = projectFor(d, e);
  const K = q.parts.map((p) => p.key);
  for (const k of ["slide", "wear", "camheel", "wedge", "beside"])
    for (let j = 1; j <= n; j++) expect(K).toContain(`${k}${j}`);
  expect(K).toContain("camspring");
  const w = withProject(d, e, q, (x) => `${x}${++i}`);
  for (const x of [w.doc.parts, ...q.parts.map((c) => c.spec || 0)]) expect(JSON.stringify(x)).not.toMatch(/null|NaN/);
});
test("ends that leave no room for the die between them are refused, and so are legs that turn in and out", () => {
  expect(() => run({ S: 1, part: cee(30, 20, 45, 120) })).toThrow(/uçlar dıştan en çok/);
  const c = part(30, 160, 0, [both(30, -20, true), both(30, 20, true), both(30, 45, true), both(30, 62, false)]);
  expect(run({ S: 1, part: c }).warn.join()).toMatch(/bütünü bu kalıpta bükülemez/);
});

// ---------- shapes pressed into the base ----------
const spot = (x, y, d, h, up) => ({
  base: [{ t: "circle", c: [x, y], r: d / 2 }],
  mouth: [{ t: "circle", c: [x, y], r: d / 2 + 1.5 }],
  ...{ h, r: 1, lean: 25, up },
});
const channel = (...K) => ({ ...part(64, 104, 0, [fold(64, -31), fold(64, 31)], [-26, 0, 5], [26, 0, 5]), stamps: K });
test("shapes keep their places in the part when it is read, and one without a form is only counted", () => {
  const at = plateLoop(64, 104, 0).map((c) => moved([c], 0, [100, 40])[0]);
  const q = sheetOf(at, [], [spot(90, 60, 14, 2, true), null, spot(104, 20, 10, 1, false)]);
  expect(q.stamps.map((s) => s.base[0].c.map((x) => +x.toFixed(4)))).toEqual([
    [-10, 20],
    [4, -20],
  ]);
  expect(q.strange).toBe(1);
});
test("a punch presses what goes down and an insert what stands up, each in its place, and the strip is lifted over them", () => {
  const v = { S: 1, part: channel(spot(0, 12, 14, 2, true), spot(0, -14, 12, 1.5, false)) };
  const r = run(v);
  const o = r.out;
  expect(passes(r)).toBe(true);
  expect(o.shapes.map((q) => q.dn).sort()).toEqual([false, true]);
  const [A, B] = o.shapes.map((q) => q.base[0].c);
  expect(Math.hypot(A[0] - B[0], A[1] - B[1])).toBeCloseTo(26, 3);
  expect(o.kf).toBeGreaterThan(0);
  expect(o.kf).toBeLessThan(o.Nb);
  let i = 0;
  const e = { id: "h1", kind: "dieprog", name: "K", v: { ...fresh("dieprog"), ...v }, at: [0, 0, 0] };
  const d = { ...newDoc(), mech: [e] };
  const q = projectFor(d, e);
  const K = q.parts.map((p) => p.key);
  expect(K).toContain("emboss1");
  expect(K).toContain("embossup1");
  const w = withProject(d, e, q, (x) => `${x}${++i}`);
  for (const x of [w.doc.parts, ...q.parts.map((c) => c.spec || 0)]) expect(JSON.stringify(x)).not.toMatch(/null|NaN/);
});
test("a shape too deep for the sheet fails its check; one on a leg or in a part that needs slides is left out with a word", () => {
  expect(passes(run({ S: 1, part: channel(spot(0, 0, 16, 7, true)) }))).toBe(false);
  const leg = run({ S: 1, part: channel(spot(0, 42, 10, 1, true)) });
  expect(leg.out.shapes).toHaveLength(0);
  expect(leg.warn.join()).toMatch(/bükülen kolda/);
  const c = run({ S: 1, part: { ...cee(36, 24, 46, 114), stamps: [spot(0, 12, 8, 1, true)] } });
  expect(c.out.shapes).toHaveLength(0);
  expect(c.warn.join()).toMatch(/kabartmalar bu kalıpta yapılmaz/);
  expect(run({ S: 1, part: { ...channel(), stamps: undefined, strange: 2 } }).warn.join()).toMatch(/2 yerde/);
});
