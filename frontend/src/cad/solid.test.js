// The feature list of a 3D model: sketches as a space, values in formulas, dependencies, sketches that follow
import { CONSTRUCTION, areasOf, dependents, followModel, moveFeature, payload, pointIn, readValue, removeFeature, sketchData } from "./solid";
import { findRefs } from "./assoc";
import { enter, pack } from "./spaces";
import { freshName } from "./constrain";
import { commit, getState, goSpace, resetDoc, undo } from "./store";
import { setPar } from "./commandsValue";
import { setParam } from "./commandsCon";
import { isSolid, screwed } from "./featuredefs";
import { fits } from "./engine";

const L = (id, p1, p2, o) => ({ id, type: "line", layer: "0", p1, p2, ...o });
const rect = (p, w, h) => [[0, 0], [w, 0], [w, h], [0, h]].map((a, i, P) => L(`${p}${i}`, a, P[(i + 1) % 4]));
const tied = (p) => [0, 1, 2, 3].flatMap((i) => [{ id: `${p}k${i}`, k: "coin", a: [[`${p}${i}`, "p2"], [`${p}${(i + 1) % 4}`, "p1"]] }, { id: `${p}h${i}`, k: i % 2 ? "ver" : "hor", a: [[`${p}${i}`, "e"]] }]);
const dim = (id, name, value, up) => ({ id, type: "dim", layer: "0", kind: "linear", rotated: up ? "v" : "h", p1: up ? [80, 0] : [0, 0], p2: up ? [80, 50] : [80, 0], off: [90, -10], par: { name, expr: String(value) } });
const sketch = (id, ents, plane = { std: "XY" }) => ({ id, type: "sketch", name: id, params: { plane, ents } });
const F = (id, type, params) => ({ id, type, name: id, params });
const dims = () => [dim("dw", "d1", 80), dim("dh", "d2", 50, true)];
const part = () => ({ entities: [], cons: tied("a"), features: [sketch("s1", [...rect("a", 80, 50), ...dims().map((d) => ({ ...d, ref: findRefs(d, rect("a", 80, 50)) }))]), F("e1", "extrude", { sketch: "s1", h: 20 }), F("f1", "fillet", { refs: [{ e: ["e1/end", "e1/s/a0"], i: 0, n: 1 }], r: 2 }), sketch("s2", [{ id: "c", type: "circle", layer: "0", c: [20, 20], r: 5 }], { f: "e1/end" }), F("e2", "extrude", { sketch: "s2", op: "cut", end: "all" })] });
const feat = (id) => getState().doc.features.find((f) => f.id === id);
const width = () => Math.max(...feat("s1").params.ents.filter((e) => e.type === "line").map((e) => Math.max(e.p1[0], e.p2[0]))) - Math.min(...feat("s1").params.ents.filter((e) => e.type === "line").map((e) => Math.min(e.p1[0], e.p2[0])));

test("curves, axes and areas of a sketch", () => {
  const E = [...rect("a", 100, 100), { id: "c", type: "circle", layer: "0", c: [50, 50], r: 30 }, { id: "i", type: "circle", layer: "0", c: [50, 50], r: 10 }, L("x", [0, 0], [0, 50], { layer: CONSTRUCTION }), { id: "p", type: "point", layer: "0", p: [5, 5] }, { id: "o", type: "point", layer: CONSTRUCTION, p: [0, 0], org: true }], d = sketchData(E);
  expect(d.curves).toHaveLength(6); expect(d.axes.map((a) => a.id)).toEqual(["x"]); expect(d.points.map((p) => p.id)).toEqual(["p"]);
  expect(areasOf(E).map((a) => a.holes.length)).toEqual([1, 0]);
});
test("a sketch is a space of its own and goes back into its feature", () => {
  resetDoc({ ...part(), entities: [L("z", [0, 0], [1, 1])] });
  goSpace({ kind: "sketch", id: "s2" });
  expect(getState().doc.entities.map((e) => e.id)).toEqual(["c"]);
  commit((d) => ({ ...d, entities: d.entities.map((e) => (e.id === "c" ? { ...e, r: 9 } : e)) }));
  expect(payload(getState().doc).find((f) => f.id === "s2").params.curves[0].r).toBe(9);
  goSpace(null);
  expect(getState().doc.entities.map((e) => e.id)).toEqual(["z"]); expect(feat("s2").params.ents[0].r).toBe(9);
  const d = enter(part(), { kind: "sketch", id: "s1" }); expect(pack(d).features[0].params.ents).toHaveLength(6);
});
test("a new value of a sketch size, given from the table, resizes the sketch; features use it in formulas", () => {
  resetDoc(part());
  const d1 = feat("s1").params.ents.find((e) => e.id === "dw");
  commit((d) => ({ ...d, features: d.features.map((f) => (f.id === "e1" ? { ...f, params: { ...f.params, h: readValue("d1/4", d) } } : f)) }));
  expect(feat("e1").params.h).toBe("=d1/4"); expect(payload(getState().doc)[1].params.h).toBe(20);
  expect(setPar(d1, "=120")).toBeFalsy(); expect(width()).toBeCloseTo(120, 5); expect(payload(getState().doc)[1].params.h).toBeCloseTo(30);
  expect(setPar(d1, "width=120")).toBeFalsy(); expect(feat("e1").params.h).toBe("=width/4");
  expect(setPar(d1, "=0")).toBeTruthy(); expect(width()).toBeCloseTo(120, 5);
  expect(freshName(getState().doc, "d")).toBe("d1"); // free again after the new name
  undo(); undo(); expect(width()).toBeCloseTo(80, 5);
});
test("an own value drives a sketch that is not open", () => {
  resetDoc(part());
  expect(setParam(null, "en", "200")).toBeFalsy(); expect(setPar(feat("s1").params.ents.find((e) => e.id === "dw"), "=en/2")).toBeFalsy(); expect(width()).toBeCloseTo(100, 5);
  setParam(0, "en", "300"); expect(width()).toBeCloseTo(150, 5);
  expect(setParam(null, "d2", "5")).toBeTruthy(); // the name of a size
});
test("a formula keeps the last value of a size that is erased", () => {
  resetDoc(part());
  commit((d) => ({ ...d, features: d.features.map((f) => (f.id === "e1" ? { ...f, params: { ...f.params, h: "=d2/2" } } : f)) }));
  goSpace({ kind: "sketch", id: "s1" });
  commit((d) => ({ ...d, entities: d.entities.filter((e) => e.id !== "dh") }));
  expect(feat("e1").params.h).toBe("=50/2");
});
test("what depends on what: deleting, moving, rolling back", () => {
  const d = part(), ids = (l) => l.map((f) => f.id);
  expect(ids(dependents("e1", d.features))).toEqual(["f1", "s2", "e2"]);
  expect(typeof moveFeature(d.features, "e1", 0)).toBe("string");
  expect(ids(moveFeature(d.features, "f1", 5))).toEqual(["s1", "e1", "s2", "e2", "f1"]);
  const r = removeFeature(d, "e2"); expect(ids(r.doc.features)).toEqual(["s1", "e1", "f1"]); // with the sketch only it used
  expect(removeFeature(d, "e1").doc.cons).toHaveLength(0);
  expect(ids(payload({ ...d, rollback: "f1" }))).toEqual(["s1", "e1", "f1"]); expect(ids(payload(d, { upTo: "e1" }))).toEqual(["s1"]);
  expect(ids(payload({ ...d, features: d.features.map((f) => (f.id === "f1" ? { ...f, suppressed: true } : f)) }))).not.toContain("f1");
});
test("model edges copied into a sketch follow the model, and what is tied to them comes along", () => {
  const ents = [L("m", [0, 0], [80, 0], { xr: { e: ["a", "b"] } }), L("u", [80, 0], [80, 30])], cons = [{ id: "k1", k: "fix", a: [["m", "e"]], v: [0, 0, 80, 0] }, { id: "k2", k: "coin", a: [["m", "p2"], ["u", "p1"]] }, { id: "k3", k: "ver", a: [["u", "e"]] }];
  const d = { entities: [], cons, settings: {}, layers: [], features: [sketch("s", ents)] };
  expect(followModel(d, { s: { m: { t: "line", p1: [0, 0], p2: [80, 0] } } })).toBeNull();
  const E = followModel(d, { s: { m: { t: "line", p1: [0, 0], p2: [120, 0] } } }).features[0].params.ents;
  expect(E[0].p2).toEqual([120, 0]); expect(E[1].p1[0]).toBeCloseTo(120, 5); expect(E[1].p2[0]).toBeCloseTo(120, 5);
});
test("features of files from before sketches stay what they were", () => {
  expect(isSolid(F("a", "extrude", { profiles: [], h: 5 }))).toBe(false); expect(isSolid(F("a", "extrude", { sketch: "s" }))).toBe(true); expect(isSolid(F("a", "box", {}))).toBe(false);
  expect(screwed({ size: "M8", kind: "cbore" })).toMatchObject({ d: 9, cd: 15, ch: 8.6 });
});
test("what a prompt of the 3D view accepts: paths and areas", () => {
  const helix = { ref: { sketch: "h", path: 1 } }, sk = { ref: { sketch: "s" } }, area = { ref: { area: [1, 2] } };
  expect([fits(helix, ["sketch"]), fits(helix, ["path"]), fits(sk, ["path"]), fits(sk, ["sketch"]), fits(area, ["area"]), fits(area, ["sketch", "face"])]).toEqual([false, true, true, true, true, false]);
  const c = { outer: [[0, 0], [10, 0], [10, 10], [0, 10]], holes: [[[4, 4], [6, 4], [6, 6], [4, 6]]] };
  expect([pointIn(c, [1, 1]), pointIn(c, [5, 5]), pointIn(c, [20, 1])]).toEqual([true, false, false]);
});
