// Every kind of object on its way to DXF and back. The two halves of the exchange run in different programs, so the
// drawing goes through files: EXCHANGE_OUT writes what the server gets, and the reader is tried on what it answered.
import fs from "fs";
import path from "path";
import { exportDoc } from "./exportdoc";
import { toDoc } from "./importdoc";
import { gctx } from "./geom";
import { newDoc, setState } from "./store";

const DATA = path.join(__dirname, "../../../backend/tests/data");
let n = 0;
const E = (type, o) => ({ id: `e${++n}`, type, layer: "0", color: "BYLAYER", ...o });

export function sample() {
  const d = newDoc();
  return {
    ...d, name: "Örnek", sheet: { paper: "A3", orient: "landscape", scale: 0.5, title: "Şaft" }, ltypes: { "BAHÇE": [5, -2, 1, -2] },
    layers: [...d.layers, { name: "Eksen/1", color: "#ff0000", ltype: "Center", on: true, locked: true, lw: 0.18 }, { name: "Perde", color: "#12ab34", ltype: "BAHÇE", on: false, frozen: true, plot: false, tr: 40, locked: false }],
    styles: { DAR: { font: "Liberation Sans", wf: 0.8, ob: 0.2 } }, dimstyles: { KABA: { th: 5, arrow: "tick", prec: 1 } },
    blocks: { "Vida M8": { base: [1, 1], entities: [E("circle", { c: [1, 1], r: 4 }), E("line", { p1: [0, 0], p2: [5, 5], color: "BYBLOCK" }), E("attdef", { p: [1, 6], h: 2.5, rot: 0, tag: "KOD", prompt: "Kod?", def: "X" })] } },
    entities: [
      E("line", { p1: [0, 0], p2: [100, 0], lw: 0.5, ltype: "Hidden", lts: 2, color: "#ff0000" }), E("circle", { c: [50, 50], r: 20, group: "g1" }), E("arc", { c: [50, 50], r: 30, a0: 0.5, a1: 2, group: "g1" }),
      E("polyline", { pts: [[0, 0], [50, 0], [50, 30]], closed: true, bulges: [0, 0.5, 0], wd: [[1, 2], [0, 0], [3, 3]] }),
      E("ellipse", { c: [200, 50], rx: 40, ry: 20, rot: 0.3 }), E("ellipse", { c: [200, 50], rx: 20, ry: 40, rot: 0.3, t0: 0.4, t1: 3 }),
      E("spline", { pts: [[0, 100], [30, 130], [60, 90], [90, 120]], closed: false }), E("spline", { cv: [[0, 0], [10, 20], [30, 20], [40, 0]], deg: 3, kn: [0, 0, 0, 0, 1, 1, 1, 1], w: [1, 0.5, 0.5, 1] }),
      E("point", { p: [5, 5] }), E("xline", { p: [0, 0], dir: [1, 0] }), E("ray", { p: [0, 0], dir: [0, 1] }),
      E("text", { p: [10, 10], h: 3.5, rot: 0.2, text: "Ğüç %Ø20", anno: true }), E("text", { p: [10, 30], h: 5, rot: 0, text: "iki\nsatır {a}\\b", align: "center", st: "DAR" }), E("text", { p: [10, 60], h: 5, rot: 0, text: "uzun bir yazı burada satırlara bölünür", wrap: 40 }),
      E("text", { p: [10, 80], h: 5, rot: 0, text: "Ad: %<ad>%" }),
      { id: "rich1", type: "text", rich: true, layer: "0", color: "BYLAYER", p: [10, 90], h: 5, rot: 0, wrap: 60, text: "{\\fArial|b1|i0;Not:} \\C1;yüzey\\C7; \\S1/2; \\Lkaynak\\l\nM8 \\{A\\}" },
      { id: "rich2", type: "text", rich: true, layer: "0", color: "BYLAYER", p: [10, 99], h: 3.5, rot: 0, anno: true, text: "Ø20\\S+0,1^-0,2;" },
      E("hatch", { loops: [[[0, 0], [40, 0], [40, 40], [0, 40]], [[10, 10], [20, 10], [20, 20], [10, 20]]], pattern: "ANSI31", scale: 2, angle: 0.1, anno: true }), E("hatch", { loops: [[[0, 0], [9, 0], [9, 9]]], pattern: "SOLID", tr: 50 }),
      E("hatch", { loops: [[[0, 0], [9, 0], [9, 9]]], pattern: "SOLID", grad: { c1: "#ff0000", c2: "#0000ff", a: 0.5 } }), E("hatch", { loops: [[[0, 0], [90, 0], [90, 90]]], pattern: "AR-CONC", scale: 1, angle: 0 }),
      E("image", { p: [500, 20], w: 80, h: 40, rot: 0.5, file: "Şekil 1.png", px: [200, 100] }), E("image", { p: [500, 90], w: 30, h: 60, rot: -0.3, fl: true, file: "b.jpg", px: [300, 600], clip: [[505, 85], [520, 80], [515, 60]] }),
      E("wipeout", { pts: [[0, 0], [10, 0], [10, 10]] }),
      E("insert", { name: "Vida M8", p: [300, 100], sx: 2, sy: -1, rot: 0.7, attrs: { KOD: "ŞÇ-1" }, clip: [[290, 90], [320, 90], [320, 120]] }),
      E("dim", { kind: "linear", p1: [0, 0], p2: [100, 40], off: [50, -20], anno: true, th: 2.5, tol: { t: "dev", up: 0.2, lo: -0.1 } }), E("dim", { kind: "aligned", p1: [0, 0], p2: [100, 40], off: [40, 60], anno: true, ds: "KABA" }),
      E("dim", { kind: "linear", p1: [0, 0], p2: [100, 40], off: [120, 60], rotated: 0.5, anno: true, th: 3.5, text: "2x <>", tOff: [5, 5] }),
      E("dim", { kind: "radius", c: [50, 50], r: 20, off: [90, 80], anno: true, th: 2.5, tol: { t: "fit", code: "H7" } }), E("dim", { kind: "diameter", c: [50, 50], r: 20, off: [55, 52], anno: true, th: 2.5 }),
      E("dim", { kind: "angular", c: [0, 0], p1: [50, 0], p2: [0, 50], off: [30, 30], anno: true, th: 2.5 }), E("dim", { kind: "angular", c: [0, 0], p1: [50, 0], p2: [0, 50], off: [-30, -30], anno: true, th: 2.5 }),
      E("dim", { kind: "arclen", c: [50, 50], r: 30, a0: 0.5, a1: 2, off: [50, 95], anno: true, th: 2.5 }), E("dim", { kind: "jogged", c: [50, 50], r: 30, off: [90, 95], anno: true, th: 2.5 }),
      E("leader", { pts: [[0, 0], [20, 20]], text: "pah 2x45°", anno: true, th: 2.5 }), E("table", { p: [400, 100], rows: 2, cols: 2, cw: 30, rh: 8, h: 3, cells: [["a", "b"], ["1", "2"]], anno: true }),
    ],
    layouts: [
      { id: "L1", name: "Layout1", entities: [E("viewport", { p: [150, 150], w: 200, h: 150, vc: [50, 50], scale: 0.5, locked: true, frozen: ["Perde"] }), E("viewport", { p: [330, 200], w: 80, h: 80, vc: [50, 50], scale: 2, clip: [[290, 160], [370, 160], [330, 240]] }), E("text", { p: [50, 50], h: 5, rot: 0, text: "pafta" })] },
      { id: "L2", name: "Kesit", sheet: { paper: "A4", orient: "portrait", scale: 1 }, entities: [E("viewport", { p: [100, 150], w: 100, h: 100, vc: [0, 0], scale: 1, on: false })] },
    ],
  };
}

const near = (a, b, at = "") => {
  if (typeof b === "number") { if (!(Math.abs(a - b) < 1e-5)) throw new Error(`${at}: ${a} yerine ${b} olmalıydı`); }
  else if (b && typeof b === "object") for (const k of Object.keys(b)) { if (b[k] !== undefined) near(a?.[k], b[k], `${at}.${k}`); }
  else if (a !== b && !(b === false && a === undefined)) throw new Error(`${at}: ${JSON.stringify(a)} yerine ${JSON.stringify(b)} olmalıydı`);
};

test("the drawing for the server is up to date", () => {
  const doc = sample();
  setState({ doc });
  const out = JSON.parse(JSON.stringify(exportDoc(doc)));
  if (process.env.EXCHANGE_OUT) fs.writeFileSync(path.join(DATA, "drawing.json"), JSON.stringify(out));
  near(out, JSON.parse(fs.readFileSync(path.join(DATA, "drawing.json"), "utf8")));
  expect(gctx.anno).toBe(2);
});

test("a drawing comes back from DXF as it was", () => {
  const doc = sample(), { doc: got } = toDoc(JSON.parse(fs.readFileSync(process.env.EXCHANGE_IN || path.join(DATA, "answer.json"), "utf8")));
  const skip = ({ id, group, bulges, ...e }) => e, norm = (e) => (e.type === "ellipse" && e.ry > e.rx ? null : e);
  const pair = (A, B) => { expect(B.map((e) => e.type)).toEqual(A.map((e) => e.type)); A.forEach((a, i) => norm(a) && near(skip(B[i]), skip(a), `${i}:${a.type}`)); };
  pair(doc.entities, got.entities);
  pair(doc.blocks["Vida M8"].entities, got.blocks["Vida M8"].entities);
  doc.layouts.forEach((l, i) => { pair(l.entities, got.layouts[i].entities); expect(got.layouts[i].name).toBe(l.name); expect(got.layouts[i].sheet).toEqual(l.sheet); });
  expect(got.sheet).toEqual(doc.sheet);
  near(got.dimstyles, doc.dimstyles); near(got.styles, doc.styles); near(got.ltypes, doc.ltypes);
  for (const l of doc.layers) near(got.layers.find((x) => x.name === l.name.replace("/", "_")), { ...l, name: undefined }, l.name);
});
