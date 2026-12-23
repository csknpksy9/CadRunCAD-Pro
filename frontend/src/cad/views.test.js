import { arrange, sectionFrame, cropToCircle, detailEntities, viewEntities, DIRS, drawingSheet, offSheet, refit, renewViews, viewDirs, viewNear } from "./views";
import { layoutsOf } from "./spaces";
import { drive } from "./drive";
import { entArea, dist } from "./geom";
import { commit, getState, resetDoc, newDoc } from "./store";
import { dimGeom } from "./dims";

const boxes = { front: [0, 0, 60, 20], top: [0, 0, 60, 40], left: [-40, 0, 0, 20], right: [0, 0, 40, 20], iso: [-10, -10, 50, 50] };
test("first and third angle projection place the views on opposite sides", () => {
  const a = arrange(boxes, [30, 10], 25, false), b = arrange(boxes, [30, 10], 25, true);
  expect(a).toMatchObject({ front: [0, 0], top: [0, -65], left: [125, 0], iso: [95, -75] });
  expect(b.top).toEqual([0, 45]); expect(b.right).toEqual([85, 0]);
  expect(a.right[0] + 40).toBe(-25); // the view from the right stands on the left in first angle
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

test("any side of the model can be the front", () => {
  expect(viewDirs("front")).toMatchObject({ top: { n: [0, 0, 1], x: [1, 0, 0] }, left: { n: [-1, 0, 0], x: [0, -1, 0] }, right: { n: [1, 0, 0], x: [0, 1, 0] }, iso: { n: [1, -1, 1], x: [1, 1, 0] } });
  expect(viewDirs("top").top).toEqual({ n: [0, 1, 0], x: [1, 0, 0] });
  expect(viewDirs("front", 1).front).toEqual({ n: [0, -1, 0], x: [0, 0, 1] });
  expect(viewDirs("front", 4)).toEqual(viewDirs("front"));
});
const L = (p1, p2) => ({ t: "line", p1, p2 }), box = (id, w, h) => ({ id, visible: [L([0, 0], [w, 0]), L([w, 0], [w, h]), L([w, h], [0, h]), L([0, h], [0, 0])], hidden: [], axes: [], hatches: [], bbox: [0, 0, w, h], n: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1] });
const made = (sheet = {}, scale = null, w = 190) => drawingSheet({ id: "R", name: "Resim1", scale, hidden: true, smooth: true, centers: true, sheet: { paper: "A3", orient: "landscape", projection: 1, ...sheet } }, [box("front", w, 35), box("top", w, 15), box("left", 15, 35)], newDoc());
test("a drawing gets its own sheet, a standard scale and dimensions of the true size", () => {
  const big = made({}, null, 600);
  expect(made().scale).toBe(1); expect(big.scale).toBe(0.5); expect(big.fits).toBe(true); expect(offSheet(big.layout.entities, big.layout.sheet)).toBe(false);
  expect(made({}, 2).fits).toBe(false);
  // a long isometric view gets smaller before the others do, and says so
  const iso = { ...box("iso", 160, 100), n: [1, -1, 1] }, mixed = drawingSheet({ id: "R", name: "R", scale: null, centers: true, sheet: { paper: "A3", orient: "landscape", projection: 1 } }, [box("front", 190, 35), box("top", 190, 15), box("left", 15, 35), iso], newDoc());
  expect(mixed.scale).toBe(1); expect(mixed.layout.entities.find((e) => e.role === "iso")).toMatchObject({ k: 0.5, vs: 0.5, label: "İzometrik" });
  const sketch = { id: "k", type: "line", layer: "0", p1: [0, 0], p2: [190, 0] };
  resetDoc({ ...newDoc(), entities: [sketch], layouts: [...layoutsOf(newDoc()), big.layout] });
  commit((d) => ({ ...d, model: d.entities, entities: d.layouts[1].entities, space: { kind: "layout", id: "R" } }));
  const bottom = getState().doc.entities.find((e) => e.role === "front").view, e = getState().doc.entities.find((x) => x.id === `${bottom}:v0`);
  commit((d) => ({ ...d, entities: [...d.entities, { id: "d", type: "dim", kind: "linear", th: 2.5, p1: e.p1, p2: e.p2, off: [e.p1[0] + 50, e.p1[1] - 12] }, { id: "f", type: "dim", kind: "linear", th: 2.5, p1: [e.p1[0] + 1, e.p1[1] + 1], p2: [e.p1[0] + 11, e.p1[1] + 1], off: [e.p1[0] + 5, e.p1[1] - 6] }] }));
  const dim = (id) => getState().doc.entities.find((x) => x.id === id), text = (id) => dimGeom(dim(id)).texts[0].s;
  expect(text("d")).toBe("600"); expect(text("f")).toBe("20");
  expect(getState().doc.model).toEqual([sketch]); // the sketch in the model stays where it was
  expect(drive(dim("d"), 500, getState().doc.entities).error).toMatch("modelde");
  // another scale moves the views and their dimensions together
  const now = { ...big.layout.sheet, scale: 0.2 }, after = refit(getState().doc.entities, big.layout.sheet, now);
  expect(dimGeom(after.find((x) => x.id === "d")).texts[0].s).toBe("600");
  expect(viewNear(after, after.find((x) => x.id === `${bottom}:v0`).p1).k).toBeCloseTo(0.2);
  expect(offSheet(after, now)).toBe(false);
  // and a longer model lengthens them
  const again = renewViews(after, new Map([[bottom, { ...box("front", 800, 35) }]]), newDoc().layers, 1), v = again.find((x) => x.id === `${bottom}:v0`);
  expect(dist(v.p1, v.p2)).toBeCloseTo(160);
});
