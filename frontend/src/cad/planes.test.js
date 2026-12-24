import { besideFrame, frameThrough, kindFor, lineOf, planeParams, roleOf, tangentFrame, tiltedFrame } from "./planes";
import { fits } from "./engine";
import { STD_FRAMES } from "./solid";

const face = { ref: { f: "e1/end", i: 0 }, flat: true, frame: STD_FRAMES.XY }, edge = { ref: { e: ["e1/end", "e1/s/l0"], i: 0 }, shape: "line", ax: { o: [0, 10, 20], n: [1, 0, 0] } };
const arc = { ref: { e: ["a", "b"] }, shape: "circle", ax: { o: [0, 0, 0], n: [0, 0, 1] } }, wall = { ref: { f: "e1/s/c" }, round: true, kind: "cylinder", r: 5, ax: { o: [0, 0, 0], n: [0, 0, 1] }, p: [0, 5, 3] };
const point = (k) => ({ ref: { pt: k } }), corner = { ref: { e: ["a", "b"], x: "c" }, corner: true };
const off = (F, p) => F.n.reduce((s, v, i) => s + v * (p[i] - F.o[i]), 0);

test("the kind of plane follows from what is picked, in any order", () => {
  expect([face, edge, arc, wall, corner, { ref: { axis: "X" } }, { ref: { sketch: "s" } }, { ref: { plane: "p" } }].map(roleOf)).toEqual(["flat", "line", "curve", "round", "point", "line", "curve", "flat"]);
  const kinds = [[[face], "offset"], [[face, edge], "angle"], [[edge, face], "angle"], [[corner, face], "parallel"], [[face, face], "mid"], [[face, wall], "tangent"], [[wall], "tangent"], [[edge, corner], "linept"], [[edge, edge], "lines"], [[arc, corner], "normal"], [[point("a"), corner, point("b")], "points"], [[arc, wall], null], [[point("a"), corner], null]];
  for (const [L, k] of kinds) expect(kindFor(L)).toBe(k);
  expect(planeParams("angle", [edge, face])).toEqual({ kind: "angle", base: face.ref, axis: edge.ref });
  expect(planeParams("points", [point("a"), corner, point("b")])).toEqual({ kind: "points", a: { pt: "a" }, b: corner.ref, c: { pt: "b" } });
  expect(planeParams("normal", [arc])).toEqual({ kind: "normal", curve: arc.ref });
  expect(planeParams("tangent", [wall])).toEqual({ kind: "tangent", face: wall.ref, near: [0, 5, 3] });
});

test("a face beside the edge is not taken for the line of an angled plane", () => {
  expect(fits(face, ["line"])).toBe(false);
  expect(fits({ ref: { plane: "p" } }, ["line"])).toBe(false);
  expect(fits(arc, ["line"])).toBe(false);
  expect(fits(edge, ["line"])).toBe(true);
  expect(fits({ ref: { sketch: "s", line: "l" } }, ["line"])).toBe(true);
});

test("the plane shown while the value is typed", () => {
  expect(besideFrame(STD_FRAMES.XY, 12).o).toEqual([0, 0, 12]);
  const F = tiltedFrame(STD_FRAMES.XY, edge.ax, 30);
  for (const p of [[0, 10, 20], [50, 10, 20]]) expect(off(F, p)).toBeCloseTo(0);
  expect(F.n[2]).toBeCloseTo(Math.cos(Math.PI / 6));
  expect(tiltedFrame(STD_FRAMES.XY, { o: [0, 0, 0], n: [0, 0, 1] }, 0).n[2]).toBeCloseTo(0);
  const T = tangentFrame(wall, null, 0);
  expect(off(T, [0, 0, 0])).toBeCloseTo(-5);
  expect(T.n[1]).toBeCloseTo(1);
  expect(tangentFrame(wall, STD_FRAMES.XY, 0)).toBeNull();
  expect(frameThrough([0, 0, 7], [0, 0, 2]).o).toEqual([0, 0, 7]);
});

test("the line of a sketch or an axis is known where it lies", () => {
  const s = { axes: { a: { o: [1, 2, 3], n: [0, 1, 0] } }, bodies: [], frames: { k: STD_FRAMES.XZ }, doc: { features: [{ id: "k", params: { ents: [{ id: "l", type: "line", p1: [0, 5], p2: [0, 9] }] } }] } };
  expect(lineOf({ ref: { ax: "a" } }, s).o).toEqual([1, 2, 3]);
  expect(lineOf({ ref: { axis: "Y" } }, s).n).toEqual([0, 1, 0]);
  expect(lineOf({ ref: { sketch: "k", line: "l" } }, s).n).toEqual([0, 0, 1]);
});
