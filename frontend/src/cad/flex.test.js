import { asked, early, lighter, limitOf, mm, stiffOf } from "./flex";
import { push } from "./fixture";

const tools = [{ id: "e", k: "flat", d: 10, l: 30, z: 3 }, { id: "t", k: "turn", ins: "V", rc: 0.4 }, { id: "d", k: "drill", d: 8 }];
const cam = { mat: "Alüminyum 7075-T6", mach: { kind: "mt" }, tools, setups: [] };
test("a cut that bends the part too far loses depth until it is within the limit, and more than two thirds of it only where that stays short", () => {
  const op = { k: "pocket", ap: 4, ae: 5, s: 5000, f: 900 }, w = lighter(op, tools[0], cam, 0.15);
  expect(w.p.ap).toBeLessThan(4); expect(w.u).toBeLessThanOrEqual(limitOf("pocket"));
  expect(push({ ...op, ...w.p }, tools[0], cam) / push(op, tools[0], cam)).toBeCloseTo(w.u / 0.15, 6);
  expect(lighter(op, tools[0], cam, 5).p.ap).toBeCloseTo(0.2, 2); expect(lighter(op, tools[0], cam, 5, 5).p.ap).toBeCloseTo(1.33, 2); expect(lighter(op, tools[0], cam, 5, 60).p.ap).toBeCloseTo(1.33, 2);
  expect(lighter(op, tools[0], cam, 0.05)).toBe(null);
  expect(lighter({ ...op, k: "contour", skin: 0.3 }, tools[0], cam, 0.15).u).toBeLessThanOrEqual(limitOf("contour")); // the finishing of a wall may take more passes
});
test("a direction is finished at once where the walls still stand firm then, and only there", () => {
  const leg = (id, on, k = "contour") => ({ id, on, ops: [{ id: `${id}1`, k }] }), r = { ops: { a1: { u: 0.2, soon: 0.05 }, b1: { u: 0.2, soon: 0.05 }, c1: { u: 0.2 }, d1: { u: 0.015, soon: 0.005 } } };
  expect(early([leg("a"), leg("b", "a"), leg("c", "a"), leg("d", "a")], r)).toEqual(["b"]);
});
test("where the shape gives the depth the feed goes down; a tap keeps its feed", () => {
  const op = { k: "tfinish", f: 0.1, vc: 200 }, w = lighter(op, tools[1], cam, 0.03);
  expect(w.p.f).toBeLessThan(0.1); expect(w.p.ap).toBe(undefined); expect(w.u).toBeLessThanOrEqual(limitOf("tfinish"));
  expect(lighter({ k: "drill", cycle: "tap", s: 300, f: 375 }, tools[2], cam, 1)).toBe(null);
});
test("the question carries the push of every operation and the force of the jaws, none for a bar held behind the part", () => {
  const main = { id: "a", kind: "turn", hold: { k: "chuck", h: 15, w: 40, area: 400 }, ops: [{ id: "1", k: "tfinish", tool: "t" }] }, side = { id: "b", on: "a", ops: [{ id: "2", k: "pocket", tool: "e", refs: [] }] };
  const sent = (s) => s, ask = (m) => asked({}, { ...cam, setups: [side, m] }, m, sent, { part: [0, 0, -80, 0, 0, 0] }), q = ask(main);
  expect(q.legs.map((g) => g.setup.id)).toEqual(["a", "b"]); expect(q.legs.every((g) => g.ops[0].F > 0)).toBe(true); expect(q.N).toBeGreaterThan(0);
  expect(ask({ ...main, hold: { ...main.hold, raw: 1 } }).N).toBe(0);
  expect(stiffOf({}, "Alüminyum 7075-T6").E).toBeGreaterThan(60000); expect(stiffOf({}, "bilinmeyen").E).toBe(210000);
  expect([mm(0.0004), mm(0.0126)]).toEqual(["0,001 mm'den az", "0,013 mm"]);
});
