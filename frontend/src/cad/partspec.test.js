import shapes from "./testdata/part-shapes.json"; // own made-up parts: a shaft with a keyway, a flange, a block with a slope, a block with holes from both ends, a tapered bush
import { partSpec } from "./partspec";
import { compose } from "./autodraw";
import { sheetGeom } from "./sheet";

const spec = (k, o) => partSpec([shapes[k]], o).spec, size = (d) => +Math.abs(d.k === "v" ? d.b[1] - d.a[1] : d.b[0] - d.a[0]).toFixed(2), linear = (s, v, k) => s.dims.filter((d) => d.v === v && d.k === k && !d.pre).map(size).sort((a, b) => a - b), round = (s) => s.dims.filter((d) => d.pre === "Ø").map(size).sort((a, b) => a - b), ids = (s) => s.views.map((v) => v.id), said = (s) => s.words.map((w) => w.text).sort();

test("a shaft: each diameter once, lengths with an open step, the keyway in a section of its own", () => {
  const s = spec("mil");
  expect(ids(s)).toEqual(["front", "top", "iso", "kC"]);
  expect(round(s)).toEqual([34, 35, 44, 56]);
  expect(linear(s, "front", "h")).toEqual([14, 26, 32, 120]); // 48 follows from the others
  expect([linear(s, "kC", "h"), linear(s, "kC", "v"), linear(s, "top", "h")]).toEqual([[10], [29], [5, 22]]);
  expect(said(s)).toEqual(["2× 1,5×45°"]);
  // in third angle the view below is seen from below, so the keyway points down
  const t = spec("mil", { third: true }), below = t.views.find((v) => v.at === "below"); expect(below.id).toBe("bottom"); expect(linear(t, "bottom", "h")).toContain(22);
});
test("a flange is cut, its equal holes stand on their circle", () => {
  const s = spec("flans"), dia = s.dims.filter((d) => d.k === "dia");
  expect(s.views[0].cut).toBeTruthy(); expect(round(s)).toEqual([50, 84, 150]);
  expect(dia.map((d) => d.pre || "circle").sort()).toEqual(["6× ", "circle"]);
  expect(dia.find((d) => !d.pre).r).toBeCloseTo(59, 3);
  expect(linear(s, "front", "h")).toEqual([16, 46]);
});
test("a block: the side with its steps in front, thickness from the nearer face, holes with their places", () => {
  const { spec: s, free } = partSpec([shapes.takoz]);
  expect(free).toBe(false); expect(ids(s)).toEqual(["front", "top", "left", "iso"]);
  expect(linear(s, "front", "h")).toEqual([40, 60, 85, 110]); expect(linear(s, "front", "v")).toEqual([15, 45, 60]);
  expect(linear(s, "top", "v")).toEqual([22, 55]); expect(said(s)).toEqual(["Ø14 × 25"]);
});
test("holes that widen at both ends, and two blind holes on one axis", () => {
  const s = spec("ikiuc");
  expect(said(s).join("; ")).toMatch(/Ø8 \/ Ø14 × 2 \(iki uçta\)/);
  expect(said(s).filter((t) => t.startsWith("Ø10 × 9")).length).toBe(2);
});
test("a taper is measured at its ends", () => {
  const s = spec("konik"), at = Object.fromEntries(s.dims.filter((d) => d.pre === "Ø").map((d) => [size(d), d.side]));
  expect(s.views[0].cut).toBeTruthy(); expect(Object.keys(at)).toEqual(["10", "22", "40"]); expect(at[10]).toBe(-at[22]);
});
test("nothing solid is told", () => { expect(() => partSpec([{ ...shapes.takoz, solid: false }])).toThrow("katı gövde yok"); });
test("a table of holes, letters beside them and the papers of a template", () => {
  const view = { id: "front", n: [0, 0, 1], x: [1, 0, 0] }, got = { front: { visible: [], hidden: [], hatches: [], axes: [], bbox: [0, 0, 200, 100] } }, rows = Array.from({ length: 60 }, (_, i) => [`A${i + 1}`, "10", "20", "Ø6"]), tpl = { W: 420, H: 297, frame: { x: 10, y: 10, w: 400, h: 277 }, tb: { x: 250, y: 230, w: 160, h: 57 } };
  const r = compose({ spec: { views: [view], dims: [], notes: [], grids: [{ head: ["Delik", "X", "Y", "Ölçü"], rows }], tags: [{ v: "front", p: [50, 50], r: 3, text: "A1" }] }, got, sheet: {}, fields: {}, layers: [], src: {}, papers: [{ paper: "A3", orient: "landscape", tpl }] });
  const T = r.entities.filter((e) => e.type === "table"); expect(r.sheet.tpl).toBe(tpl); expect(sheetGeom(r.sheet).W).toBe(420);
  expect(T.length).toBeGreaterThan(1); expect(T.reduce((n, t) => n + t.cells.length - 1, 0)).toBe(60); expect(T.every((t) => t.cells[0][0] === "Delik")).toBe(true);
  expect(r.entities.some((e) => e.type === "text" && e.text === "A1")).toBe(true);
});
