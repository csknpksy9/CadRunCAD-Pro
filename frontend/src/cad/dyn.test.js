import { dynParts, dynGrips, setDyn, bakeDyn, partsOf } from "./dyn";
import { gctx, insertMatrix, expandInsert } from "./geom";

const L = (id, p1, p2) => ({ id, type: "line", layer: "0", p1, p2 }), near = (a, b) => b.forEach((v, i) => expect(a[i]).toBeCloseTo(v, 6));
const B = { base: [0, 0], entities: [L("a", [0, 0], [100, 0]), L("b", [100, 0], [100, 20]), { id: "c", type: "circle", layer: "0", c: [90, 10], r: 3 }],
  dyn: [{ k: "stretch", name: "Boy", p1: [0, 0], p2: [100, 0], box: [80, -5, 110, 30] }, { k: "array", name: "Adet", p1: [0, 0], p2: [0, 40], ids: ["a"] }, { k: "rotate", name: "Açı", c: [90, 10], p: [99, 10], ids: ["b"] }, { k: "flip", name: "Ayna", p1: [0, 0], p2: [1, 0], ids: ["c"] }, { k: "vis", name: "Tür", p: [0, 30], states: [{ n: "Dolu", hide: [] }, { n: "Sade", hide: ["c"] }] }] };

test("each parameter changes its parts", () => {
  const at = (v) => dynParts(B, v).entities, by = (v, id) => at(v).find((e) => e.id === id);
  near(by({ Boy: 150 }, "a").p2, [150, 0]); near(by({ Boy: 150 }, "a").p1, [0, 0]); near(by({ Boy: 150 }, "c").c, [140, 10]); near(dynParts(B, { Boy: 150 }).dyn[2].c, [140, 10]);
  expect(at({ Adet: 3 }).length).toBe(5); near(by({ Adet: 3 }, "a#2").p1, [0, 80]);
  near(by({ Açı: 90 }, "b").p1, [100, 20]); near(by({ Ayna: true }, "c").c, [90, -10]);
  expect(by({ Tür: "Sade" }, "c")).toBeUndefined(); expect(at({})).toBe(B.entities);
});
test("grips on a turned and scaled insert, and files without dynamic blocks", () => {
  const blocks = { K: B }, e = { id: "i", type: "insert", layer: "0", name: "K", p: [10, 20], sx: 2, sy: 2, rot: Math.PI / 2 }; gctx.blocks = blocks;
  const G = dynGrips(e, insertMatrix(e, B)); near(G[0].p, [10, 220]);
  const n = G[0].to([13, 260]); expect(n.dyn.Boy).toBeCloseTo(120); near(expandInsert(n)[0].p2, [10, 260]);
  expect(G[1].to([-70 * 3 + 10, 20]).dyn.Adet).toBe(3); expect(G[4].act().dyn.Tür).toBe("Sade"); expect(setDyn(n, B.dyn[0], 100).dyn).toBeUndefined();
  const d = bakeDyn({ entities: [n, e, { ...n, id: "j" }], blocks }); expect(Object.keys(d.blocks)).toEqual(["K", "K_1"]); expect(d.entities.map((x) => x.name)).toEqual(["K_1", "K", "K_1"]); near(d.blocks.K_1.entities[0].p2, [120, 0]);
  expect(partsOf({ ...B, dyn: [{ k: "vis", name: "T", p: [0, 0], states: [{ n: "1", hide: ["a"] }, { n: "2", hide: [] }] }] }, {}).length).toBe(2);
});
