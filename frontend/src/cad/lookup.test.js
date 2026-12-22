import { around, entById, idSet, layerCounts } from "./lookup";
import { boxOf } from "./geom";

const R = (() => { let s = 5; return () => (s = (s * 16807) % 2147483647) / 2147483647; })();
const ents = Array.from({ length: 3000 }, (_, i) => {
  const x = R() * 5000 - 2500, y = R() * 5000 - 2500, b = { id: `e${i}`, layer: String(i % 3) };
  return i % 50 === 0 ? { ...b, type: "line", p1: [x, y], p2: [R() * 5000, R() * 5000] } : i % 3 ? { ...b, type: "line", p1: [x, y], p2: [x + R() * 20, y + R() * 20] } : { ...b, type: "arc", c: [x, y], r: 1 + R() * 30, a0: 1, a1: 1.5 };
});
const touches = (e, w) => { const b = boxOf(e); return b[2] >= w[0] && b[0] <= w[2] && b[3] >= w[1] && b[1] <= w[3]; };

test("the grid finds the same objects as looking at all of them, in the same order", () => {
  for (let i = 0; i < 200; i++) {
    const x = R() * 5000 - 2500, y = R() * 5000 - 2500, s = i % 4 ? R() * 60 : R() * 3000, w = [x, y, x + s, y + s];
    expect(around(ents, w).filter((e) => touches(e, w)).map((e) => e.id)).toEqual(ents.filter((e) => touches(e, w)).map((e) => e.id));
  }
  // the centre of an arc lies outside its box but is still found
  const a = ents.find((e) => e.type === "arc");
  expect(around(ents, [...a.c, ...a.c])).toContain(a);
  expect(around(ents, [0, 0, 5, 5]).length).toBeLessThan(400);
});
test("ids, sets and counts", () => {
  expect(entById(ents, "e77")).toBe(ents[77]);
  const l = ["a"]; expect(idSet(l).has("b")).toBe(false); l.push("b"); expect(idSet(l).has("b")).toBe(true);
  expect(layerCounts(ents).get("1")).toBe(1000);
});
