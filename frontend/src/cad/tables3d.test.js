// Tables of the model (points, steps of holes, copies that differ), the arrow of Anında3B and parts that find their place
import { cellsOf, checkRows, csvOf } from "./grids";
import { columnsFor, colName, firstCols, instances } from "./varpat";
import { pullOf } from "./editmodel";
import { seated, seats } from "./commandsAsm";
import { treeRef } from "./featuredefs";
import { ONE } from "./mates";
import { newDoc } from "./store";
import "./commandsApp";

const F = (id, type, params, name = id) => ({ id, type, name, params, suppressed: false });
const face = (f, n = 1) => ({ f, i: 0, n });

test("cells come from a spreadsheet and go back", () => {
  const cols = [{ k: "x", l: "X" }, { k: "y", l: "Y" }];
  expect(cellsOf("X;Y\r\n1,5;2\r\n3;=a*2\r\n", cols)).toEqual([["1,5", "2"], ["3", "=a*2"]]);
  expect(cellsOf("1\t2\n3\t4 mm", cols)).toEqual([["1", "2"], ["3", "4"]]);
  expect(cellsOf("1 2\n3 4", cols)).toEqual([["1", "2"], ["3", "4"]]);
  expect(csvOf(["X", "Y"], [[1, 'a;"b']])).toBe('X;Y\r\n1;"a;""b"');
});
test("a table is checked cell by cell", () => {
  const cols = [{ k: "x", l: "X" }, { k: "d", l: "Çap", pos: 1 }], read = (s) => (s[0] === "=" ? s : isNaN(+s) ? null : +s), worth = (v) => (typeof v === "number" ? v : v === "=a" ? 7 : null);
  expect(checkRows([["1", "=a"]], cols, { min: 1 }, read, worth)).toEqual({ rows: [[1, "=a"]] });
  expect(checkRows([["1", "2"], ["1", "0"]], cols, {}, read, worth)).toMatchObject({ row: 1, col: 1, error: "2. satır, Çap: sıfırdan büyük olmalı" });
  expect(checkRows([["bir", "2"]], cols, {}, read, worth)).toMatchObject({ row: 0, col: 0 });
  expect(checkRows([], cols, { min: 1 }, read, worth).error).toMatch("En az 1");
});
test("copies that differ take their own sizes, an empty cell keeps the size of the first", () => {
  const list = [F("k", "box", { l: 80, w: 50, h: 30 }), F("h", "hole", { face: face("k/x6"), u: 10, v: 10, kind: "plain", d: 6, depth: 0 }, "Delik")], cols = firstCols(["h"], list), p = { feats: ["h"], cols, rows: [[30, "", "=a*2"], ["", 20, "=yok"]] };
  expect(cols.map((c) => c.k)).toEqual(["u", "v", "d"]);
  expect(columnsFor(["h"], list).length).toBeGreaterThan(3);
  expect(colName(cols[2], list)).toMatch(/^Delik: /);
  const [a, b] = instances({ ...newDoc(), features: list }, list, p, { a: 4 });
  expect(a[0].params).toMatchObject({ u: 30, v: 10, d: 8 });
  expect(b.error).toMatch("=yok");
});
test("the end of an extrusion can be pulled, its sides can not", () => {
  const f = F("e", "extrude", { sketch: "s", h: 20, op: "cut", end: "blind" }), q = { ref: face("e/end"), flat: true, nrm: [0, 0, 1], p: [0, 0, 20] };
  expect(pullOf({}, f, q).to(5)).toBe(15);
  expect(pullOf({}, { ...f, params: { ...f.params, op: "new", end: "sym" } }, q).to(5)).toBe(30);
  expect(pullOf({}, f, { ...q, ref: face("e/r1") })).toBeNull();
  expect(pullOf({}, { ...f, params: { ...f.params, h: "=a" } }, q)).toBeNull();
});
test("points, axes and curves of the tree are picked as what they are", () => {
  expect(treeRef(F("p", "point", {}), ["pt"])).toEqual({ pt: "p" });
  expect(treeRef(F("c", "csys", {}), ["plane"])).toEqual({ plane: "c" });
  expect(treeRef(F("q", "projcurve", {}), ["path"])).toEqual({ sketch: "q", path: 1 });
});
test("a part finds the other one that has a mate reference of the same name", () => {
  const ref = (name) => F("m", "materef", { a: face("k/top"), ka: "coincident", b: face("k/side"), kb: "concentric" }, name), place = (id, part) => F(id, "component", { part, m: ONE }, id);
  const doc = { ...newDoc(), parts: { A: { name: "A", features: [ref("Yuva")] }, B: { name: "B", features: [ref("yuva_2")] }, C: { name: "C", features: [ref("Öbür")] } }, features: [place("a", "A"), place("b", "B"), place("c", "C")] };
  expect(seats(doc, "c")).toEqual([]);
  const L = seats(doc, "b");
  expect(L.map((m) => [m.params.k, m.params.a.f, m.params.b.f])).toEqual([["coincident", "b/k/top", "a/k/top"], ["concentric", "b/k/side", "a/k/side"]]);
  const flat = (c, n) => ({ t: "plane", c, p: [0, 0, 0], n }), round = (c, d) => ({ t: "cylinder", c, p: [0, 0, 0], d, r: 5 }), geo = { [L[0].id]: [flat("b", [0, 0, -1]), flat("a", [0, 0, 1])], [L[1].id]: [round("b", [0, 0, 1]), round("a", [0, 0, 1])] };
  const out = seated({ ...doc, features: [...doc.features, ...L] }, geo).features.slice(3).map((m) => m.params);
  expect(out.map((p) => p.flip)).toEqual([1, 0]);
  expect(out.every((p) => !("seat" in p))).toBe(true);
});
