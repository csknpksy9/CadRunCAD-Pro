import { drawEntity, renderOpts, widthOf } from "./render2d";
import { sheetGeom, fitScale, placement, scaleLabel, sheetOf } from "./sheet";
import { sheetPDF } from "./plot";
import { hatchLines, gctx, dimGeom, eff } from "./geom";
import { newDoc } from "./store";
import { readFileSync } from "fs";
import { inflateSync } from "zlib";

const doc = (entities, sheet) => ({ ...newDoc(), entities: entities.map((e, i) => ({ id: `e${i}`, layer: "0", ...e })), sheet });
const font = readFileSync("src/fonts/osifont.ttf").toString("base64");

async function content(d) {
  const buf = Buffer.from((await sheetPDF(d, sheetOf(d), font)).output("arraybuffer")), raw = buf.toString("latin1");
  const m = /stream\r?\n/.exec(raw), start = m.index + m[0].length;
  return { raw, ops: inflateSync(buf.subarray(start, raw.indexOf("endstream", start))).toString("latin1") };
}
const PT = 72 / 25.4;
const widths = (ops) => new Set([...ops.matchAll(/^([\d.]+) w$/gm)].map((m) => (m[1] / PT).toFixed(2)));

test("sheets have the ISO 5457 sizes and margins", () => {
  expect(sheetGeom({ paper: "A0", orient: "landscape" })).toEqual({ W: 1189, H: 841, frame: { x: 20, y: 10, w: 1159, h: 821 } });
  expect(sheetGeom({ paper: "A4", orient: "portrait" }).W).toBe(210);
});

test("the proposed scale is the largest standard one that fits", () => {
  const box = (w, h) => doc([{ type: "polyline", closed: true, pts: [[0, 0], [w, 0], [w, h], [0, h]] }]);
  const a3 = { paper: "A3", orient: "landscape" };
  expect(scaleLabel(fitScale(box(300, 200), a3))).toBe("1:1");
  expect(scaleLabel(fitScale(box(2000, 900), a3))).toBe("1:10");
  expect(scaleLabel(fitScale(box(12, 8), a3))).toBe("20:1");
  expect(placement(box(2000, 900), { ...a3, scale: 1 }).fits).toBe(false);
});

test("the PDF is vector, true to scale and keeps the assigned line widths", async () => {
  const d = doc([{ type: "line", p1: [0, 0], p2: [100, 0] }, { type: "line", p1: [0, 20], p2: [100, 20], lw: 1 }, { type: "line", p1: [0, 40], p2: [100, 40], layer: "Eksen" }], { paper: "A4", scale: 0.5 });
  const { raw, ops } = await content(d);
  expect(raw).not.toContain("/Subtype /Image");
  expect(widths(ops)).toContain("0.50"); expect(widths(ops)).toContain("1.00"); expect(widths(ops)).toContain("0.25");
  const w1 = ops.slice(ops.indexOf(`${(1 * PT).toString().slice(0, 5)}`)).match(/([\d.]+) [\d.]+ m\n([\d.]+) [\d.]+ l/);
  expect((w1[2] - w1[1]) / PT).toBeCloseTo(50, 3);
});

test("annotation sizes are paper millimetres at any scale", () => {
  const e = { type: "dim", kind: "aligned", anno: true, th: 2.5, p1: [0, 0], p2: [100, 0], off: [50, -50] };
  const gap = () => { const g = dimGeom(e); return g.text.p[1] + 50; };
  const at1 = gap();
  gctx.anno = 10;
  try { expect(gap()).toBeCloseTo(at1 * 10); expect(eff(e).th).toBe(25); } finally { gctx.anno = 1; }
});

test("annotation on a wide layer is drawn with the narrow line", () => {
  const d = doc([]);
  expect(widthOf(d, { type: "line", layer: "0" })).toBe(0.5);
  expect(widthOf(d, { type: "hatch", layer: "0" })).toBe(0.25);
  expect(renderOpts.paper).toBe(false);
  expect(typeof drawEntity).toBe("function");
});

test("hatch lines stay inside the area and skip holes", () => {
  const sq = (a, b) => [[a, a], [b, a], [b, b], [a, b]];
  const l = hatchLines({ type: "hatch", pattern: "NET", loops: [sq(0, 10), sq(4, 6)] }, 5);
  expect(l).toContainEqual([[0, 5], [4, 5]].map((p) => p.map((c) => expect.closeTo(c))));
  expect(l).toContainEqual([[6, 5], [10, 5]].map((p) => p.map((c) => expect.closeTo(c))));
});
