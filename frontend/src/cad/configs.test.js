import { addColumn, addRow, applyRow, cell, confOf, liveCols, patchRow, renameInConfs, variant } from "./configs";
import { asPart, billOf } from "./commandsAsm";
import { payload, evalFormula } from "./solid";
import { freshIds, openPart } from "./parts";

let n = 0;
const id = (p) => `${p || "x"}n${n++}`;
const F = (i, type, params, o) => ({ id: i, type, name: i, params, suppressed: false, ...o });
const part = () => ({ entities: [], layers: [{ name: "0", on: true }], settings: {}, params: [{ name: "boy", expr: "20" }], features: [F("s1", "sketch", { plane: { std: "XY" }, ents: [{ id: "ci", type: "circle", layer: "0", c: [0, 0], r: 5 }, { id: "dd", type: "dim", kind: "diameter", layer: "0", c: [0, 0], r: 5, off: [2, 2], par: { name: "çap", expr: "10" } }] }), F("e1", "extrude", { sketch: "s1", h: "=boy" }), F("f1", "fillet", { refs: [], r: 1 })] });
const table = (d) => {
  for (const c of [{ n: "boy" }, { n: "Çap" }, { f: "f1" }]) d = addColumn(d, null, c);
  d = addRow(d, null, "Uzun");
  return patchRow(d, null, "k2", { v: { boy: "50", "çap": "24", f1: 0 } });
};
const radius = (list) => list.find((f) => f.type === "sketch").params.curves[0].r;

test("a row brings its values and features, and the row before keeps its own", () => {
  const a = table(part()), b = applyRow(a, null, "k2");
  expect(b.params[0].expr).toBe("50"); expect(b.features[0].params.ents[1].par.expr).toBe("24"); expect(b.features[2].suppressed).toBe(true);
  expect(b.conf.rows[0].v).toEqual({ boy: "20", "çap": "10", f1: 1 });
  const edited = { ...b, params: [{ name: "boy", expr: "55" }] };
  expect(cell(edited, null, edited.conf.rows[1], { n: "boy" })).toBe("55");
  const back = applyRow(edited, null, "k1");
  expect(back.params[0].expr).toBe("20"); expect(back.features[2].suppressed).toBe(false); expect(back.conf.rows[1].v.boy).toBe("55");
  expect(applyRow(back, null, "k1")).toBe(back);
  expect(applyRow(a, null, "none")).toBe(a);
});
test("columns go with what they name", () => {
  const a = table(part());
  expect(liveCols({ ...a, features: a.features.slice(0, 2) })).toHaveLength(2);
  const r = renameInConfs({ ...a, params: [{ name: "L", expr: "20" }] }, "boy", "L");
  expect(liveCols(r)).toHaveLength(3); expect(r.conf.rows[1].v.l).toBe("50");
});
test("placed copies use rows of their own", () => {
  const a = table(part()), d = { ...a, features: [], params: [], conf: undefined }, got = asPart(d, a, "Mil"), p = got.doc.parts[got.id];
  expect(p.conf.cols[2].f).toBe(p.features[2].id); expect(p.conf.rows[1].v[p.features[2].id]).toBe(0);
  const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], C = (i, cfg) => F(i, "component", { part: got.id, m: M, ...(cfg ? { cfg } : {}) });
  const asm = { ...got.doc, features: [C("a"), C("b", "k2"), C("c", "k2"), C("d", "k1")] }, out = payload(asm), sent = out.filter((f) => f.type === "part");
  expect(sent).toHaveLength(2);
  expect(out.filter((f) => f.type === "component").map((f) => f.params.part)).toEqual([got.id, `${got.id}@k2`, `${got.id}@k2`, got.id]);
  const [x, y] = sent.map((q) => q.params.features);
  expect(radius(x)).toBeCloseTo(5); expect(radius(y)).toBeCloseTo(12);
  expect(x.find((f) => f.type === "extrude").params.h).toBe(20); expect(y.find((f) => f.type === "extrude").params.h).toBe(50);
  expect(y.some((f) => f.type === "fillet")).toBe(false);
  expect(variant(asm, got.id, "k2")).toBe(variant(asm, got.id, "k2"));
  expect(billOf(asm, []).map((r) => [r.name, r.n])).toEqual([["Mil (Standart)", 2], ["Mil (Uzun)", 2]]);
  expect(confOf(openPart(asm, got.id)).rows).toHaveLength(2);
  expect(freshIds({ features: [], conf: a.conf }, id).conf.rows).toHaveLength(2);
  expect(evalFormula("=2", {})).toBe(2);
});
