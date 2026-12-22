import { tangentCircle, arcBy } from "./commands2d";
import { regionOp, parseLin, audit, mergeDefs } from "./commandsDraft";
import { boundaryAt, joinEnts, chainSegments } from "./modify";
import { calc } from "./calc";
import { entArea, dist } from "./geom";
import { newDoc } from "./store";

const box = (x, y, w, h) => ({ type: "polyline", closed: true, pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]] });
const circle = (x, y, r) => ({ type: "polyline", closed: true, pts: [[x + r, y], [x - r, y]], bulges: [1, 1] });
const area = (l) => l.reduce((s, e) => s + entArea(e), 0);
const L = (p1, p2, id) => ({ id, type: "line", p1, p2, layer: "0" });

test("region operations keep exact arcs", () => {
  const A = [box(0, 0, 50, 50)], B = [circle(50, 50, 20)], q = Math.PI * 100;
  expect(area(regionOp("subtract", A, B))).toBeCloseTo(2500 - q, 6);
  expect(area(regionOp("intersect", A, B))).toBeCloseTo(q, 6);
  expect(area(regionOp("union", A, B))).toBeCloseTo(2500 + 3 * q, 6);
  expect(regionOp("subtract", A, B)[0].bulges.some((b) => Math.abs(b) > 0.1)).toBe(true);
  expect(regionOp("union", [box(0, 0, 10, 10)], [box(10, 0, 10, 10)])).toHaveLength(1); // a shared side disappears
  expect(regionOp("intersect", [box(0, 0, 10, 10)], [box(50, 0, 10, 10)])).toEqual([]);
});

test("an area in a large drawing is found from the lines around it, also when they cross", () => {
  const far = Array.from({ length: 9000 }, (_, i) => L([1000 + (i % 100) * 10, Math.floor(i / 100) * 10], [1006 + (i % 100) * 10, Math.floor(i / 100) * 10 + 5], `f${i}`));
  const near = [L([-10, 0], [70, 0], "a"), L([60, -10], [60, 50], "b"), L([70, 40], [-10, 40], "c"), L([0, 50], [0, -10], "d")];
  const b = boundaryAt([20, 20], [...far, ...near]);
  expect(area(b.loops.map((pts) => ({ type: "polyline", closed: true, pts: pts.slice(0, -1) })))).toBeCloseTo(2400, 6);
  expect(b.ids.sort()).toEqual(["a", "b", "c", "d"]);
  expect(boundaryAt([500, 500], [...far, ...near])).toBeNull();
});

test("joining leaves alone what touches nothing", () => {
  const a = L([0, 0], [10, 0], "a"), b = L([20, 5], [10, 0], "b"), c = L([100, 0], [110, 0], "c"), r = joinEnts([a, c, b], true);
  expect(r).toHaveLength(2);
  expect(r[1]).toBe(c);
  expect(r[0].pts).toEqual([[0, 0], [10, 0], [20, 5]]);
  const n = 20000, chain = chainSegments(Array.from({ length: n }, (_, i) => ({ t: "line", p1: [i, i % 7], p2: [i + 1, (i + 1) % 7] })).sort((p, q) => (p.p1[0] * 7919) % n - (q.p1[0] * 7919) % n));
  expect(chain).toHaveLength(1);
  expect(chain[0].every((s, i) => !i || dist(s.p1, chain[0][i - 1].p2) < 1e-9)).toBe(true);
});

test("line type files", () => {
  const { out, bad } = parseLin("; note\n*BIR,x\nA,12.7,-6.35,0,-6.35\r\n*GAZ,y\nA,12.7,-5.08,[\"GAS\",STANDARD,S=2.54],-6.35\n");
  expect(out).toEqual({ BIR: [12.7, -6.35, 0, -6.35], GAZ: [12.7, -5.08, -6.35] });
  expect(bad).toEqual(["GAZ"]);
});

test("damaged drawings are repaired", () => {
  const d = { ...newDoc(), entities: [L([0, 0], [1, 1], "a"), L([0, 0], [NaN, 1], "b"), { ...L([0, 0], [2, 2], "a"), layer: "yok" }, { id: "i", type: "insert", name: "yok", p: [0, 0], layer: "0" }, { id: "c", type: "circle", c: [0, 0], r: 0, layer: "0" }] };
  const { doc, found } = audit(d);
  expect(doc.entities).toHaveLength(2);
  expect(new Set(doc.entities.map((e) => e.id)).size).toBe(2);
  expect(doc.entities[1].layer).toBe("0");
  expect(found).toHaveLength(5);
  expect(audit(doc).found).toEqual([]);
});

test("definitions of an inserted file do not overwrite those of the drawing", () => {
  const d = { ...newDoc(), blocks: { K: { base: [0, 0], entities: [L([0, 0], [1, 0], "x")] } } };
  const src = { blocks: { K: { base: [0, 0], entities: [L([0, 0], [9, 0], "y")] }, M: { base: [0, 0], entities: [{ id: "i", type: "insert", name: "K", p: [0, 0] }] } }, layers: [{ name: "Yeni" }, { name: "0", color: "#123456" }] };
  const m = mergeDefs(d, src, "dosya");
  expect(m.doc.blocks.K).toBe(d.blocks.K);
  expect(m.doc.blocks.dosya$K.entities[0].p2).toEqual([9, 0]);
  expect(m.doc.blocks.M.entities[0].name).toBe("dosya$K");
  expect(m.doc.layers.filter((l) => l.name === "0")).toHaveLength(1);
  expect(m.doc.layers.at(-1).name).toBe("Yeni");
});

test("calculator", () => {
  expect(calc("(12+3)*4")).toBe(60);
  expect(calc("sqrt(16)+sin(30)")).toBeCloseTo(4.5, 9);
  expect(calc("2^3-1,5")).toBeCloseTo(6.5, 9);
  expect(calc("2+")).toBeNull();
  expect(calc("alert(1)")).toBeNull();
});

test("circle tangent to three objects, arc from two points and a value", () => {
  const e = [L([0, 0], [30, 0]), L([0, 0], [0, 40]), L([30, 0], [0, 40])], k = tangentCircle([{ e: e[0], p: [10, 0] }, { e: e[1], p: [0, 10] }, { e: e[2], p: [15, 20] }]);
  expect(k.r).toBeCloseTo(10, 5); // the circle inside a 30-40-50 triangle
  expect(k.c[0]).toBeCloseTo(10, 5);
  const r = arcBy([0, 0], [20, 0], "R", 10), a = arcBy([0, 0], [20, 0], "A", Math.PI / 2);
  expect(r.r).toBeCloseTo(10, 6);
  expect(a.r).toBeCloseTo(10 * Math.SQRT2, 6);
});
