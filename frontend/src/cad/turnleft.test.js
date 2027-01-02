// What turning leaves standing on the outside, and the edge that only the next clamping gets to
import { expect, test } from "vitest";
import { newSetup, plan } from "./cam";
import { ridges, standingAfter } from "./turnleft";

const TOOL = { id: "v", k: "tod", ins: "V", ang: 35, lead: 3, rc: 0.4 }, GR = { id: "g", k: "groove", w: 2, rc: 0 };
// Ø24, 50 long, in front a shoulder down to Ø16 over 20; the finishing op stops early where the test wants a rest
const shape = [[0, 0, 0, 8, -20, 8, -20, 12, -50, 12, -50, 0, 0, 0]], box = [-13, -13, -50, 13, 13, 0];
const way = (...P) => P.map(([r, z], i) => (i ? [1, r, 0, z, 0.1] : [0, r, 0, z]));
const made = (moves, more = {}) => {
  const a = { ...newSetup({ setups: [] }, "turn"), id: "a", ops: [{ id: "1", k: "groove", tool: "g" }, { id: "0", k: "tfinish", tool: "none" }] };
  return { cam: { setups: [a], tools: [TOOL, GR], ...more }, res: { a: { box, shape, ops: { 1: { moves } } } }, a };
};
const passes = (from, to, r) => { const L = []; for (let z = from; z > to - 1e-9; z -= 1.5) L.push([14, z], [r, z], [14, z]); return L; };

test("a step that is left is found with its place and height, a finished outside has none", () => {
  const all = way(...passes(-2, -20, 8), [14, -20], [8, -20], [14, -20], ...passes(-22, -50, 12), [12, -50]);
  const A = made(all);
  expect(standingAfter(A.cam, [A.a], A.res)).toEqual([]);
  const B = made(way(...passes(-2, -18.4, 8), [14, -18.5], [14, -20], [8.5, -20], [8.5, -18], [14, -18], ...passes(-22, -50, 12), [12, -50]));
  const L = standingAfter(B.cam, [B.a], B.res);
  expect(L).toHaveLength(1);
  expect(L[0][2]).toBeCloseTo(0.5, 1); expect(L[0][1]).toBeCloseTo(20, 0);
});
test("what the next clamping takes is not told", () => {
  const rest = way(...passes(-2, -20, 8), [14, -20], [8, -20], [14, -20], ...passes(-22, -46, 12)), A = made(rest), b = { ...A.a, id: "b", flip: 1, from: "a", ops: [{ id: "2", k: "tfinish", tool: "g" }] };
  expect(ridges(A.cam, A.a, A.res).L).toHaveLength(1);
  const turned = [[0, 0, 0, 12, -30, 12, -30, 8, -50, 8, -50, 0, 0, 0]], res = { ...A.res, b: { box, shape: turned, ops: { 2: { moves: way(...passes(-2, -6, 12)) } } } };
  expect(standingAfter({ ...A.cam, setups: [A.a, b] }, [A.a, b], res)).toEqual([]);
});
test("turned over, the edge that looked towards the chuck is finished", () => {
  const cam = { setups: [], tools: [TOOL] }, s = newSetup(cam, "turn"), rows = (h) => [{ k: "front", z: 0, h: 0.5, edge: { l: h, h } }];
  const ops = (h) => plan(rows(h), s, cam, {}).ops.filter((q) => ["trough", "tfinish"].includes(q.k));
  expect(ops(0.6).map((q) => [q.k, q.bot])).toEqual([["tfinish", -0.8]]);
  expect(ops(2.5).map((q) => [q.k, q.bot])).toEqual([["trough", -2.7], ["tfinish", -2.7]]);
});
