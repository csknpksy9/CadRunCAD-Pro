import { readFileSync } from "fs";
import { addDrawing, emptySet, listCells, pageOf, renumber } from "./sheetset";
import { sheetPDF } from "./plot";
import { getState, newDoc } from "./store";
import { gctx } from "./geom";

const draw = (name, layouts) => ({ ...newDoc(), name, layouts, entities: [{ id: "a", type: "line", layer: "0", p1: [0, 0], p2: [50, 20] }] });
const L = (id, name, title) => ({ id, name, sheet: title ? { title } : {} });

test("a set collects, numbers and prints the sheets of several drawings", async () => {
  let s = addDrawing({ ...emptySet(), prefix: "M-" }, draw("Gövde", [L("1", "Ön"), L("2", "Kesit", "Kesit A-A")]));
  s = addDrawing(s, draw("Kapak"));
  expect(s.sheets.map((p) => [p.no, p.title])).toEqual([["M-01", "Gövde Ön"], ["M-02", "Kesit A-A"], ["M-03", "Kapak"]]);
  // the same drawing again brings only its new layouts
  const g = s.sources[s.sheets[0].src].doc;
  s = addDrawing(s, { ...g, layouts: [...g.layouts, L("3", "Detay")] });
  expect(Object.keys(s.sources)).toHaveLength(2);
  expect(s.sheets.map((p) => p.layout)).toEqual(["1", "2", "L1", "3"]);
  // a copy under another name is another drawing
  expect(Object.keys(addDrawing(s, { ...g, name: "Gövde 2" }).sources)).toHaveLength(3);
  s = renumber({ ...s, sheets: [...s.sheets].reverse(), fields: { owner: "ACME", rev: "" } });
  const pages = s.sheets.map((p, i) => pageOf(s, p, i));
  expect(pages[0][0]).toMatchObject({ number: "M-01", sheetNo: "1/4", owner: "ACME", rev: "A", title: "Gövde Detay" });
  expect(listCells(s)[2]).toEqual(["M-02", "Kapak", "Kapak", ""]);
  const pdf = await sheetPDF(pages[0][2], pages[0][0], readFileSync("src/fonts/osifont.ttf").toString("base64"), pages);
  expect(pdf.getNumberOfPages()).toBe(4);
  expect(gctx.stamp).toBe(getState().doc);
});
