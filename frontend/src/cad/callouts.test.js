import { dist, gctx } from "./geom";
import { annoGeom, formOf, fromForm } from "./symbols";
import { frameAt, hostAt, hung, ofAxis, unhung } from "./callouts";
import { annotate } from "./autodraw";
import { tidy } from "./tidy";
import { carried } from "./carry";
import { exportDoc } from "./exportdoc";

beforeEach(() => { gctx.anno = 1; });
const ROW = [{ c: "⌖", v: "Ø0,1", d: ["A", "B", "C"] }], dim = (id, c, r, off, more) => ({ id, type: "dim", kind: "diameter", layer: "0", th: 2.5, anno: true, c, r, off, ...more }), circle = (id, c, r) => ({ id, type: "circle", layer: "0", c, r }), frame = (id, p, q, more) => ({ id, type: "sym", kind: "fcf", layer: "0", th: 2.5, anno: true, p, q, rows: ROW, ...more });
const texts = (e) => annoGeom(e).texts.map((t) => t.s);

test("a frame under a size has no pointer of its own, stands below the text and goes along with it", () => {
  for (const off of [[30, 20], [-30, 20], [30, -20]]) {
    const d = hung(dim("d", [0, 0], 5, off, { tol: { t: "sym", up: 0.1 } }), { rows: ROW, note: "2×" }), g = annoGeom(d), [a, b, c] = g.gt[0];
    expect(texts(d)).toEqual(["2× Ø10 ±0,1", "⌖", "Ø0,1", "A", "B", "C"]); expect(g.arrows.length).toBe(2);
    expect(a[1]).toBeLessThan(off[1]); expect(c[1]).toBeCloseTo(a[1] - 5, 6); expect(off[0] > 0 ? a[0] : b[0]).toBeCloseTo(off[0], 6);
    const m = annoGeom(carried(d, [7, 3])); expect(m.gt[0][0][0] - a[0]).toBeCloseTo(7, 6); expect(m.gt[0][0][1] - a[1]).toBeCloseTo(3, 6);
    expect(frameAt(d, [(a[0] + b[0]) / 2, (a[1] + c[1]) / 2])).toBe(0); expect(frameAt(d, [0, 0])).toBe(-1);
  }
  // another number of the holes than the size says is kept above the frame
  expect(texts(hung(dim("d", [0, 0], 5, [30, 20], { pre: "4× " }), { rows: ROW, note: "2×" }))).toContain("2×"); expect(texts(hung(dim("d", [0, 0], 5, [30, 20]), { rows: ROW, note: "2×" }, false))[0]).toBe("Ø10");
});

test("a datum hangs on the lower side of a frame, in the dialog too", () => {
  const f = fromForm("fcf", { ...formOf({ rows: [{ c: "⌓", v: "0,3", d: [] }] }), datum: "a" }); expect(f.datum).toBe("A"); expect(formOf(f).datum).toBe("A");
  const e = frame("f", [60, -40], [0, 0], { rows: f.rows, datum: "A" }), g = annoGeom(e); expect(g.texts.map((t) => t.s)).toEqual(["⌓", "0,3", "A"]); expect(g.fills.length).toBe(1); expect(Math.max(...g.fills[0].map((p) => p[1]))).toBeCloseTo(-5, 6);
  expect(annoGeom({ ...e, datum: undefined }).fills.length).toBe(0); expect(fromForm("fcf", { c1: "⌓", v1: "1" }).datum).toBeUndefined();
});

test("a frame taken off gets its pointer back", () => {
  const d = hung(dim("d", [0, 0], 5, [30, 20]), { rows: ROW }), [host, f] = unhung(d, 0); expect(host.gt).toBeUndefined(); expect(f).toMatchObject({ type: "sym", kind: "fcf", rows: ROW }); expect(dist(f.p, [0, 0])).toBeCloseTo(5, 6);
});

test("which size a frame belongs to", () => {
  const E = [circle("a", [0, 0], 5), circle("b", [0, 0], 8), dim("da", [0, 0], 5, [30, 20]), dim("db", [0, 0], 8, [-30, 20]), circle("m", [50, 0], 3), { id: "n", type: "leader", th: 2.5, layer: "0", pts: [[53, 0], [80, 20]], text: "M8" }];
  expect(hostAt(E, [0, 8]).id).toBe("db"); expect(hostAt(E, [5, 0]).id).toBe("da"); expect(hostAt(E, [50, 3]).id).toBe("n"); expect(hostAt(E, [200, 0])).toBe(null);
  expect(ofAxis(ROW)).toBe(true); expect(ofAxis([{ c: "○", v: "0,1" }])).toBe(false); expect(ofAxis([{ c: "⊥", v: "Ø0,1" }])).toBe(true);
});

// A plate with a cluster of holes, each with its size and its frame on pointers of their own, as older sheets have them
const HOLES = [[12, 40, 2], [18, 52, 3], [26, 30, 2.5], [14, 22, 4], [90, 60, 3], [90, 12, 3], [40, 12, 3.5]];
function plate(k = 1) {
  const s = (p) => p.map((x) => x * k), E = [{ id: "o", type: "polyline", layer: "0", closed: true, pts: [[0, 0], [110, 0], [110, 72], [0, 72]].map(s) }];
  HOLES.forEach(([x, y, r], i) => E.push(circle(`c${i}`, s([x, y]), r * k), dim(`d${i}`, s([x, y]), r * k, s([-40, 20 - i])), frame(`f${i}`, s([x - r, y]), s([-60 + 3 * i, 90 - 8 * i]))));
  return E;
}
const cut = (a, b, p, q) => { const s = (u, v, w) => (v[0] - u[0]) * (w[1] - u[1]) - (v[1] - u[1]) * (w[0] - u[0]); return s(a, b, p) * s(a, b, q) < 0 && s(p, q, a) * s(p, q, b) < 0; };
test.each([1, 4])("old sheets: every frame under its size, no callout on another, at drawing scale %s", (k) => {
  gctx.anno = k; const r = tidy(plate(k), 2.5), D = r.ents.filter((e) => e.type === "dim"); expect(r.joined).toBe(7); expect(r.moved).toBe(7); expect(r.ents.some((e) => e.type === "sym")).toBe(false); expect(D.map((d) => [d.id, d.gt.length, d.c, d.vs])).toEqual(HOLES.map(([x, y], i) => [`d${i}`, 1, [x * k, y * k], undefined]));
  const card = D.map((d) => { const g = annoGeom(d), P = [...g.gt.flat(), ...g.texts.map((t) => t.p)]; return [Math.min(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[0])), Math.max(...P.map((p) => p[1]))]; });
  card.forEach((a, i) => card.slice(i + 1).forEach((b) => expect(a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3]).toBe(false)));
  let n = 0; D.forEach((a, i) => D.slice(i + 1).forEach((b) => { if (cut(a.c, a.off, b.c, b.off)) n++; })); expect(n).toBe(0);
});

test("a form tolerance keeps its pointer to the surface, and only what may move is moved", () => {
  const E = plate().map((e) => (e.id === "f0" ? { ...e, rows: [{ c: "○", v: "0,01" }] } : e)), r = tidy(E, 2.5, null, (e) => e.id !== "d1"); expect(r.joined).toBe(5); expect(r.ents.filter((e) => e.type === "sym").map((e) => e.id)).toEqual(["f0", "f1"]); expect(r.ents.find((e) => e.id === "d1")).toBe(E.find((e) => e.id === "d1"));
});

test("on a new sheet the tolerance of a hole stands under its size or its thread", () => {
  const V = { bbox: [0, 0, 100, 60], visible: [], hidden: [], hatches: [] }, tag = (id) => ({ tag: { pmi: id, pv: "v", was: {} } });
  const r = annotate({ dims: [{ v: "v", k: "dia", c: [20, 20], r: 4, ang: 200, name: "a", ...tag("a") }], words: [{ v: "v", p: [83, 40], text: "4× M6", holes: [[80, 40]], ...tag("th:1") }], tols: [{ v: "v", on: "a", rows: ROW, sym: { note: "4×" }, ...tag("g1") }, { v: "v", p: [80, 43], rows: ROW, sym: { note: "4×" }, holes: [[80, 40]], r: 2.5, ...tag("g2") }, { v: "v", p: [50, 60], dir: [0, 1], rows: [{ c: "⏥", v: "0,1" }], sym: {}, ...tag("g3") }] }, { id: "v" }, V, 1, 2.5);
  expect(r.ents.map((e) => [e.type, e.pmi, (e.gt || []).map((g) => g.pmi)])).toEqual([["dim", "a", ["g1"]], ["leader", "th:1", ["g2"]], ["sym", "g3", []]]); expect(texts(r.ents[0])[0]).toBe("4× Ø8"); expect(texts(r.ents[1]).filter((t) => /4×/.test(t))).toEqual(["4× M6"]);
});

test("other programs get the frames in a block beside the size", () => {
  const d = { ...hung(dim("d", [0, 0], 5, [30, 20]), { rows: ROW }), color: "BYLAYER" }, E = exportDoc({ name: "x", entities: [d], blocks: {}, layers: [{ name: "0", color: "#fff" }], settings: {} }).entities, said = (e) => e.geo.filter((g) => g.type === "text").map((g) => g.text);
  expect(E.map((e) => e.type)).toEqual(["dim", "sym"]); expect(said(E[0])).toEqual(["Ø10"]); expect(said(E[1])).toEqual(["⌖", "Ø0,1", "A", "B", "C"]); expect(E[0].own.gt[0].rows).toEqual(ROW); expect(E[1].own.skip).toBe(1);
});
