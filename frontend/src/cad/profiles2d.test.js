// Profiles drawn with separate lines: corners that nearly meet, run past each other or lie on one another
import { closeGaps, faceAt, rimsOf } from "./paths";
import { closedLoops, profilesFrom } from "./modify";
import { areasOf, mended } from "./solid";
import { polyArea } from "./geom";

const L = (...S) => S.map(([a, b, c, d], i) => ({ id: `l${i}`, type: "line", layer: "0", p1: [a, b], p2: [c, d] }));
const box = [[0, 0, 100, 0], [100, 0, 100, 50], [100, 50, 0, 50], [0, 50, 0, 0]], size = (E) => areasOf(E).map((a) => Math.round(Math.abs(polyArea(a.outer)))).sort((a, b) => a - b);
const CASES = {
  neat: L(...box), over: L([-10, 0, 110, 0], [100, -10, 100, 60], [110, 50, -10, 50], [0, 60, 0, -10]), twice: L(...box, box[0]), tail: L(...box, [100, 50, 130, 50]),
  tailFirst: L([130, 50, 100, 50], ...box), half: L([0, 0, 60, 0], [40, 0, 100, 0], ...box.slice(1)), tee: L(...box, [50, 0, 50, 50]),
};
test.each(Object.keys(CASES))("%s: one area, in a sketch and in the 2D drawing", (k) => {
  expect(size(CASES[k])).toEqual([5000]);
  const { profiles, open } = profilesFrom(CASES[k]);
  expect(profiles).toHaveLength(1);
  expect(Math.abs(polyArea(profiles[0].segs.map((s) => s.p1)))).toBeCloseTo(5000, 3);
  if (k !== "tee" && k !== "tail" && k !== "twice") expect(open).toBe(0);
});
test("a circle beside crossing lines does not hide them, and lines that enclose nothing stay nothing", () => {
  expect(size([...CASES.over, { id: "c", type: "circle", layer: "0", c: [50, 25], r: 10 }])).toEqual([5000]);
  expect(areasOf([...CASES.over, { id: "c", type: "circle", layer: "0", c: [50, 25], r: 10 }])[0].holes).toHaveLength(1);
  const two = areasOf([{ id: "a", type: "circle", layer: "0", c: [0, 0], r: 10 }, { id: "b", type: "circle", layer: "0", c: [10, 0], r: 10 }]);
  expect(two.map((a) => a.holes.length)).toEqual([0]);
  expect(areasOf(L([0, 0, 100, 0], [100, 0, 100, 50]))).toEqual([]);
  expect(rimsOf(L([0, 0, 100, 0], [50, -10, 50, 50]))).toEqual([]);
  expect(faceAt([50, 25], CASES.half).ids).toHaveLength(5);
});
test("corners that nearly meet are closed where the lines point to", () => {
  const E = L([0, 0, 99.7, 0], [100, 0.3, 100, 50], [100, 50, 0, 50], [0, 50, 0, 0.2]), r = mended(E);
  expect(areasOf(E)).toEqual([]);
  expect(r.ents[0]).toMatchObject({ p2: [100, 0] });
  expect(r.ents[1]).toMatchObject({ p1: [100, 0], p2: [100, 50] });
  expect(r.gap).toBeCloseTo(Math.hypot(0.3, 0.3), 6);
  expect(r.cons.map((c) => c.k)).toEqual(["coin", "coin"]);
  expect(size(r.ents)).toEqual([5000]);
  expect(profilesFrom(E).profiles).toHaveLength(1);
  expect(mended(L([0, 0, 90, 0], ...box.slice(1)))).toBeNull(); // a real opening
  expect(closeGaps(L(...box)).pairs).toEqual([]);
});
test("a line meets the end of an arc, which stays", () => {
  const arc = { id: "a", type: "arc", layer: "0", c: [0, 0], r: 50, a0: 0, a1: Math.PI }, r = closeGaps([arc, ...L([-50.2, 0, 49.9, 0])]);
  expect(r.ents[0]).toBe(arc);
  expect(r.ents[1].p1[0]).toBeCloseTo(-50, 6);
  expect(r.ents[1].p2[0]).toBeCloseTo(50, 6);
  expect(closedLoops(r.ents)).toHaveLength(1);
});
