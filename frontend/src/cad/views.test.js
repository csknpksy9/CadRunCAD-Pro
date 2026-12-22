import { arrange, sectionFrame, cropToCircle, detailEntities, viewEntities, DIRS } from "./views";
import { entArea, dist } from "./geom";
import { commit, getState, resetDoc, newDoc } from "./store";
import { dimGeom } from "./dims";

const boxes = { front: [0, 0, 60, 20], top: [0, 0, 60, 40], left: [-40, 0, 0, 20], right: [0, 0, 40, 20], iso: [-10, -10, 50, 50] };
test("first and third angle projection place the views on opposite sides", () => {
  const a = arrange(boxes, [30, 10], 25, false), b = arrange(boxes, [30, 10], 25, true);
  expect(a).toEqual({ front: [0, 0], top: [0, -65], left: [125, 0], iso: [95, -75] });
  expect(b.top).toEqual([0, 45]); expect(b.right).toEqual([85, 0]);
});
test("a cutting line on the top view gives the matching section plane", () => {
  const top = { p: [100, 50], n: [0, 0, 1], x: [1, 0, 0], y: [0, 1, 0] };
  const h = sectionFrame(top, [90, 65], [170, 65], [0, 1]); // looking towards +Y, i.e. the front view direction
  expect(h).toMatchObject({ n: DIRS.front.n, x: DIRS.front.x, cut: [-10, 15, 0], upright: false });
  const v = sectionFrame(top, [120, 40], [120, 100], [1, 0]);
  expect(v.n).toEqual([-1, 0, 0]); expect(v.cut[0]).toBe(20);
  expect(v.x[1] * v.n[2] - v.x[2] * v.n[1]).toBeCloseTo(0);
});
test("a detail crops, enlarges and still dimensions the true size", () => {
  const line = { id: "l", type: "line", layer: "0", p1: [-50, 0], p2: [50, 0] }, c = { id: "c", type: "circle", layer: "0", c: [0, 0], r: 3 }, far = { id: "f", type: "circle", layer: "0", c: [40, 0], r: 3 };
  const h = { id: "h", type: "hatch", layer: "0", loops: [[[-50, 0], [50, 0], [50, 50], [-50, 50]]] };
  expect(cropToCircle(far, [0, 0], 10)).toEqual([]);
  expect(entArea({ type: "polyline", closed: true, pts: cropToCircle(h, [0, 0], 10)[0].loops[0] })).toBeCloseTo(50 * Math.PI, -0.5);
  const d = detailEntities([line, c, far, h], [0, 0], 10, 5, [200, 0]), L = d.find((e) => e.type === "line");
  expect(dist(L.p1, L.p2)).toBeCloseTo(100); expect(d.find((e) => e.type === "circle")).toMatchObject({ r: 15, c: [200, 0], vs: 5 });
  resetDoc(newDoc()); commit((x) => ({ ...x, entities: d }));
  commit((x) => ({ ...x, entities: [...x.entities, { id: "d", type: "dim", kind: "diameter", th: 2.5, c: [200, 0], r: 15, off: [230, 20] }, { id: "e", type: "dim", kind: "linear", th: 2.5, p1: L.p1, p2: L.p2, off: [200, 40] }] }));
  const text = (id) => dimGeom(getState().doc.entities.find((e) => e.id === id)).texts[0].s;
  expect(text("d")).toBe("Ø6"); expect(text("e")).toBe("20");
});
test("updating a view keeps its dimensions attached", () => {
  const V = (w) => ({ visible: [{ t: "line", p1: [0, 0], p2: [w, 0] }], hidden: [], axes: [{ t: "mark", c: [5, 5], r: 2 }], hatches: [] }), layers = newDoc().layers;
  resetDoc(newDoc()); commit((x) => ({ ...x, entities: viewEntities("v1", V(60), [10, 10], layers, 1) }));
  commit((x) => ({ ...x, entities: [...x.entities, { id: "d", type: "dim", kind: "linear", th: 2.5, p1: [10, 10], p2: [70, 10], off: [40, 0] }] }));
  commit((x) => ({ ...x, entities: [...x.entities.filter((e) => e.view !== "v1"), ...viewEntities("v1", V(80), [10, 10], layers, 1)] }));
  expect(dimGeom(getState().doc.entities.find((e) => e.id === "d")).texts[0].s).toBe("80");
});
