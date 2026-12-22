import { readFileSync } from "fs";
import { PdfContext } from "./pdfctx";
import { parseRich, plainRich, layoutRich, escapeRich } from "./richtext";
import { samplePts, bbox, hitDist } from "./geom";

test("codes of a formatted paragraph", () => {
  const p = parseRich("a {\\fArial|b1|i0;kalın}\\C1;k\\H2x;b\\P\\Lalt\\l \\\\ \\{x\\}");
  expect(p.map((x) => x.s ?? x.t)).toEqual(["a", " ", "kalın", "k", "b", "break", "alt", " ", "\\", " ", "{x}"]);
  expect(p[2].f).toMatchObject({ bold: true, font: "Liberation Sans" });
  expect(p[3].f).toMatchObject({ color: "#ff0000", h: 1 });
  expect(p[3].f.bold).toBeUndefined(); // the braces end the font
  expect(p[4].f.h).toBe(2);
  expect([p[6].f.under, p[8].f.under]).toEqual([true, false]);
  expect(plainRich("\\A1;Ø20 \\S+0,1^-0,2; x \\S1/2;\\Pson")).toBe("Ø20 +0,1 -0,2 x 1/2\nson");
  expect(plainRich(escapeRich("C:\\Pafta {1}"))).toBe("C:\\Pafta {1}");
  expect(plainRich("C:\\deneme\\")).toBe("C:\\deneme\\");
});
test("layout", () => {
  const a = layoutRich("ab cd ef", 5, 0), b = layoutRich("ab cd ef", 5, a.w * 0.7);
  expect(a.rows).toBe(1);
  expect(b.rows).toBe(2);
  expect(b.runs.at(-1).y).toBeCloseTo(7, 9); // 1.4 times the height, as for plain text
  const s = layoutRich("\\S1/2;", 10);
  expect(s.runs.map((r) => r.h)).toEqual([7, 7]);
  expect(s.strokes).toHaveLength(1);
  expect(layoutRich("a\\H2x;b\\H3;c", 10, 0, "left", {}, 2).runs.map((r) => r.h)).toEqual([10, 20, 6]); // a fixed height follows the drawing scale
  const e = { type: "text", rich: true, p: [100, 50], h: 5, rot: 0, align: "center", text: "{\\Labc}\nd" }, box = bbox(samplePts(e));
  expect((box[0] + box[2]) / 2).toBeCloseTo(100, 6);
  expect(box[1]).toBeLessThan(44);
  expect(hitDist(e, [100, 52])).toBe(0);
});

test("slanted and narrow lettering stands at its place in the PDF", async () => {
  const { jsPDF } = await import("jspdf"), pdf = new jsPDF({ unit: "mm", format: "a4", compress: false }), ctx = new PdfContext(pdf);
  pdf.addFileToVFS("o.ttf", readFileSync("src/fonts/osifont.ttf").toString("base64")); pdf.addFont("o.ttf", "osifont", "normal");
  ctx.save(); ctx.translate(100, 80); ctx.transform(0.8, 0, -0.3, 1, 0, 0); ctx.fillText("abc", 0, 0); ctx.restore();
  const m = pdf.output().match(/([-\d.]+ ){6}Tm/)[0].split(" ").map(Number);
  expect(m[4]).toBeCloseTo((100 * 72) / 25.4, 1);
  expect(m[5]).toBeCloseTo(((297 - 80) * 72) / 25.4, 0);
});
