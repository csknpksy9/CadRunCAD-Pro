import { closePart, freshIds, openPart } from "./parts";
import { countOf, drawInfo, groups, has, infoFor, merged } from "./partinfo";

const info = { props: [{ n: "Revizyon", v: "p1" }], notes: [{ g: "part", n: "PN1", v: "x" }, { g: "std", n: "SN1", v: "y" }] };
test("what a file says goes with its part and keeps its words", () => {
  const d = { features: [{ id: "c", type: "component", params: { part: "p1" } }], parts: { p1: { name: "A", features: [{ id: "f", type: "imported", params: {} }], info } } };
  let n = 0;
  const g = freshIds(d, () => `new${n++}`), id = Object.keys(g.parts)[0];
  expect(id).not.toBe("p1");
  expect(g.parts[id].info).toEqual(info);
  expect(infoFor(g, g.features[0].id)).toEqual({ info, name: "A" });
  const o = openPart(g, id);
  expect(o.info).toEqual(info);
  expect(closePart(o).info).toBeUndefined();
});
test("lists and counts", () => {
  expect(groups(info).map(([t]) => t)).toEqual(["Standart notlar", "Parça notları"]);
  expect(countOf(info)).toBe("1 özellik, 2 not");
  expect([has({}), has(undefined), has({ tols: [{}] })]).toEqual([false, false, true]);
  expect(merged(info, { props: [{ n: "a", v: "b" }] }).props).toHaveLength(2);
});
test("drawn notes are put in the picture, those behind the eye are left out", () => {
  const seen = [], ctx = new Proxy({ measureText: () => ({ width: 10 }) }, { get: (o, k) => o[k] ?? ((...a) => seen.push([k, ...a])), set: (o, k, v) => { o[k] = v; return true; } });
  const at = (p) => p, run = (z) => drawInfo(ctx, { doc: { info: { draw: [{ n: "N", l: [[[1, 2, z], [3, 4, z]]] }] } } }, { at, behind: (p) => p[2] > 0, h: 100 });
  run(1); expect(seen).toEqual([]);
  run(0); expect(seen).toContainEqual(["lineTo", 3, 96]);
});
