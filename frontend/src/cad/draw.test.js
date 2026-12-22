import fs from "fs";
import path from "path";
import { sheetPDF } from "./plot";
import { sheetOf } from "./sheet";
import { newDoc, setState, getState, goSpace, commit } from "./store";
import { layoutsOf, layoutSheet, pack, vpToPaper } from "./spaces";
import { samplePts, expandInsert, transform, mMirror, mMul, mScale, entBox, eff } from "./geom";
import { trimEnt } from "./modify";

const font = (n) => fs.readFileSync(path.join(__dirname, "../fonts", n)).toString("base64");
const near = (a, b) => a.forEach((x, i) => expect(x).toBeCloseTo(b[i], 6));

test("text styles, widths, gradients, transparency and clipped blocks reach the PDF", async () => {
  const d = {
    ...newDoc(), styles: { Dar: { font: "Liberation Sans", wf: 0.7, ob: 0.26 } },
    blocks: { K: { base: [0, 0], entities: [{ id: "a", type: "circle", layer: "0", c: [0, 0], r: 8 }, { id: "b", type: "attdef", layer: "0", tag: "NO", def: "-", p: [0, 0], h: 3, rot: 0 }] } },
    entities: [
      { id: "1", type: "text", layer: "0", p: [0, 0], h: 5, rot: 0.3, text: "Şase ğüış", st: "Dar" },
      { id: "2", type: "polyline", layer: "0", pts: [[0, 20], [40, 20], [40, 40]], wd: [[2, 2], [2, 0]] },
      { id: "3", type: "hatch", layer: "0", pattern: "SOLID", grad: { c1: "#ff0000", c2: "#0000ff", a: 0 }, loops: [[[60, 0], [90, 0], [90, 30], [60, 30]]] },
      { id: "4", type: "line", layer: "0", p1: [0, 60], p2: [90, 60], tr: 50 },
      { id: "5", type: "insert", layer: "0", name: "K", p: [20, 80], sx: 1, sy: 1, rot: 0, attrs: { NO: "42" }, clip: [[10, 70], [22, 70], [22, 90], [10, 90]] },
    ],
  };
  setState({ doc: d });
  const pdf = await sheetPDF(d, sheetOf(d), font("osifont.ttf"), undefined, { "Liberation Sans": font("LiberationSans-Regular.ttf") });
  if (process.env.PDF_OUT) fs.writeFileSync(process.env.PDF_OUT, Buffer.from(pdf.output("arraybuffer")));
  expect(pdf.output("arraybuffer").byteLength).toBeGreaterThan(5000);
});

test("inserts show their own attribute values and mirror correctly when rotated", () => {
  const b = { base: [0, 0], entities: [{ id: "a", type: "line", layer: "0", p1: [0, 0], p2: [10, 2] }, { id: "t", type: "attdef", layer: "0", tag: "NO", def: "1", p: [0, 0], h: 2 }] };
  setState({ doc: { ...newDoc(), blocks: { K: b, N: { base: [1, 1], entities: [{ id: "i", type: "insert", layer: "0", name: "K", p: [5, 3], rot: 0.7, sx: 2, sy: 2 }] } } } });
  const ins = { id: "x", type: "insert", layer: "0", name: "K", p: [3, 4], sx: 1, sy: 1, rot: 0.5, attrs: { NO: "7" } }, m = mMirror([0, 0], [1, 0.3]);
  expect(expandInsert(ins)[1].text).toBe("7");
  near(expandInsert(transform(ins, m))[0].p2, transform(expandInsert(ins)[0], m).p2);
  const outer = { id: "y", type: "insert", layer: "0", name: "N", p: [0, 0], sx: 1, sy: -1, rot: 0.2 }, wide = { ...outer, sx: 3, sy: 1 }, flat = expandInsert(getState().doc.blocks.N.entities[0])[0];
  for (const o of [outer, wide]) {
    const c = Math.cos(o.rot), s = Math.sin(o.rot), M = mMul([c * o.sx, s * o.sx, -s * o.sy, c * o.sy, 0, 0], [1, 0, 0, 1, -1, -1]), got = expandInsert(o)[0];
    near((got.type === "insert" ? expandInsert(got)[0] : got).p2, transform(flat, M).p2);
  }
});

test("a tapered polyline keeps its widths when trimmed", () => {
  const p = { id: "p", type: "polyline", layer: "0", pts: [[0, 0], [10, 0], [20, 0]], wd: [[1, 1], [2, 0]] }, cut = { id: "c", type: "line", layer: "0", p1: [15, -5], p2: [15, 5] };
  const [r] = trimEnt(p, [18, 0], [p, cut]);
  expect(r.wd).toEqual([[1, 1], [2, 1]]);
});

test("each layout has its own viewports and model edits stay in the model", () => {
  setState({ doc: { ...newDoc(), entities: [{ id: "1", type: "line", layer: "0", p1: [0, 0], p2: [100, 50] }] } });
  goSpace({ kind: "layout", id: layoutsOf(getState().doc)[0].id });
  const vp = getState().doc.entities[0];
  expect(vp.type).toBe("viewport");
  near(vpToPaper(vp, [50, 25]), vp.p);
  commit((d) => ({ ...d, entities: [...d.entities, { id: "t", type: "text", layer: "0", p: [30, 30], h: 5, text: "not" }] }));
  goSpace({ kind: "vp", id: getState().doc.space.id, vp: vp.id });
  commit((d) => ({ ...d, entities: [...d.entities, { id: "2", type: "circle", layer: "0", c: [50, 25], r: 5 }] }));
  const d = pack(getState().doc);
  expect(d.entities.map((e) => e.id)).toEqual(["1", "2"]);
  expect(d.layouts[0].entities.map((e) => e.type)).toEqual(["viewport", "text"]);
  expect(layoutSheet(d, d.layouts[0]).scale).toBe(vp.scale);
});

test("fields and paragraph width are resolved when shown", () => {
  setState({ doc: { ...newDoc(), name: "Braket" } });
  expect(eff({ type: "text", text: "%<ad>%", h: 3, p: [0, 0] }).text).toBe("Braket");
  const w = eff({ type: "text", text: "bir iki üç dört beş", h: 2, wrap: 10, p: [0, 0] });
  expect(w.text.split("\n").length).toBeGreaterThan(2);
  expect(entBox(w)[2]).toBeLessThan(11);
  expect(samplePts({ type: "image", p: [0, 0], w: 4, h: 2, rot: 0 }).length).toBe(5);
  expect(transform({ type: "image", p: [0, 0], w: 4, h: 2, rot: 0 }, mScale([0, 0], 2)).w).toBe(8);
});
