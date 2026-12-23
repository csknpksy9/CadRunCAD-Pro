import { getState, resetDoc, setState, undo, within, commit } from "./store";
import { editItems, sketchSizes } from "./editmodel";
import { STD_FRAMES } from "./solid";

const rect = (w, h, id = "r") => ({ id, type: "polyline", layer: "0", closed: true, pts: [[0, 0], [w, 0], [w, h], [0, h]] });
const open = (ents, params = {}) => {
  resetDoc({ features: [{ id: "s1", type: "sketch", name: "Taslak1", params: { plane: { std: "XY" }, ents } }, { id: "f1", type: "extrude", name: "Extrude1", params: { sketch: "s1", op: "add", end: "blind", h: 20, ...params } }] });
  setState({ mode: "3d", frames: { s1: STD_FRAMES.XY }, bodies: [], owners: {} });
};
const items = () => editItems(getState(), "f1"), ents = () => getState().doc.features[0].params.ents;

test("a rectangle shows its two sizes once, a circle its diameter", () => {
  expect(sketchSizes([rect(100, 60), { id: "c", type: "circle", layer: "0", c: [20, 20], r: 5 }]).map((d) => d.kind)).toEqual(["aligned", "aligned", "diameter"]);
  expect(sketchSizes([rect(50, 50)])).toHaveLength(2); // a square has a width and a height
});
test("a size on the model changes the sketch in one step of the history", () => {
  open([rect(100, 60)]);
  expect(items().map((q) => q.text)).toEqual(["100", "60", "20"]);
  const top = items()[2].lines[0];
  expect([top[0][2], top[1][2]]).toEqual([0, 20]);
  expect(items()[0].set("120")).toBeNull();
  expect(getState().doc.space).toBeFalsy();
  expect(getState().mode).toBe("3d");
  expect(Math.max(...ents()[0].pts.map((p) => p[0])) - Math.min(...ents()[0].pts.map((p) => p[0]))).toBeCloseTo(120);
  undo();
  expect(ents()[0].pts[1]).toEqual([100, 0]);
  expect(getState().doc.space).toBeFalsy();
});
test("the height takes numbers and formulas and refuses what is no size", () => {
  open([rect(100, 60)]);
  const h = () => items()[2];
  expect(h().set("35,5")).toBeNull();
  expect(getState().doc.features[1].params.h).toBe(35.5);
  expect(h().set("0")).toMatch(/büyük/);
  expect(h().set("abc")).toMatch(/hesaplanamıyor/);
  expect(getState().doc.features[1].params.h).toBe(35.5);
});
test("a cut is measured into the material", () => {
  open([rect(10, 10)], { op: "cut", h: 5 });
  expect(items().find((q) => q.own).lines[0][1][2]).toBe(-5);
});
test("nothing is kept when nothing changed inside a closed space", () => {
  open([rect(10, 10)]);
  const was = getState().doc;
  within({ kind: "sketch", id: "s1" }, () => null);
  expect(getState().doc).toBe(was);
  within({ kind: "sketch", id: "s1" }, () => commit((d) => ({ ...d, entities: [] })));
  expect(ents()).toEqual([]);
});
