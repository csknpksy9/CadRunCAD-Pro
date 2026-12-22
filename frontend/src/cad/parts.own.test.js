import { closePart, freshIds, openPart } from "./parts";

test("sizes, marks and looks go with the part they belong to", () => {
  const d = { features: [{ id: "c", type: "component", params: { part: "A" } }], pmi: [{ id: "top" }], parts: { A: { name: "A", features: [], pmi: [{ id: "a" }] }, B: { name: "B", features: [] } } };
  const a = openPart(d, "A"), b = openPart(a, "B");
  expect(a.pmi).toEqual([{ id: "a" }]);
  expect(b.pmi).toBeUndefined();
  const back = closePart(closePart({ ...b, looks: { x: 1 } }));
  expect(back.pmi).toEqual([{ id: "top" }]);
  expect([back.parts.A.pmi, back.parts.B.looks, back.looks]).toEqual([[{ id: "a" }], { x: 1 }, undefined]);
  let n = 0;
  const f = freshIds({ features: [{ id: "k", params: {} }], pmi: [{ id: "m", k: "dist", refs: [{ f: "k/end" }] }] }, () => `new${n++}`);
  expect(f.pmi[0].refs[0].f).toBe(`${f.features[0].id}/end`);
});
