// Files of other programs as drawing objects
import { fromPDF, fromPoints, fromSVG } from "./readers";
import { readPLT, writePLT } from "./plt";
import { parseOFF } from "./meshfiles";
import { strokeOf } from "./curvepath";
import { samplePts } from "./geom";
import { kindOf, refusal, IMPORT_ACCEPT } from "./formats";

const K = 0.5522847498, circle = (x, y, r) => ({ s: [x + r, y], z: true, segs: [[x + r, y + K * r, x + K * r, y + r, x, y + r], [x - K * r, y + r, x - r, y + K * r, x - r, y], [x - r, y - K * r, x - K * r, y - r, x, y - r], [x + K * r, y - r, x + r, y - K * r, x + r, y]] });

test("curves of a path are lines, arcs and circles again", () => {
  const [c] = strokeOf(circle(10, 20, 5), {});
  expect(c.type).toBe("circle"); expect(c.r).toBeCloseTo(5, 2); expect(c.c[0]).toBeCloseTo(10, 2);
  const [a] = strokeOf({ s: [5, 0], segs: [[5, K * 5, K * 5, 5, 0, 5]] }, {});
  expect(a.type).toBe("arc"); expect(a.r).toBeCloseTo(5, 2); expect(a.a0).toBeCloseTo(0, 3); expect(a.a1).toBeCloseTo(Math.PI / 2, 3);
  const [b] = strokeOf({ s: [0, 5], segs: [[K * 5, 5, 5, K * 5, 5, 0]] }, {}); // the same the other way round
  expect(b.a0).toBeCloseTo(0, 3); expect(b.a1).toBeCloseTo(Math.PI / 2, 3);
  // a slot: two straight sides, two half circles
  const [s] = strokeOf({ s: [0, 0], segs: [[20, 0], [20 + 5 * K, 0, 25, 5 - 5 * K, 25, 5], [25, 5 + 5 * K, 20 + 5 * K, 10, 20, 10], [0, 10], [-5 * K, 10, -5, 5 + 5 * K, -5, 5], [-5, 5 - 5 * K, -5 * K, 0, 0, 0]], z: true }, {});
  expect(s.type).toBe("polyline"); expect(s.closed).toBe(true); expect(s.pts).toHaveLength(4); expect(s.bulges.filter((x) => x).map((x) => +x.toFixed(2))).toEqual([1, 1]);
  const xs = samplePts(s).map((p) => p[0]); expect(Math.max(...xs)).toBeCloseTo(25, 1); expect(Math.min(...xs)).toBeCloseTo(-5, 1);
  expect(strokeOf({ s: [0, 0], segs: [[3, 9, 12, -4, 20, 1]] }, {})[0].pts.length).toBeGreaterThan(5);
});

test("PDF pages stand side by side, white paper is left out", () => {
  const page = { w: 210, h: 297, pictures: 0, items: [{ p: [{ s: [0, 0], segs: [[210, 0], [210, 297], [0, 297]], z: true }], f: "#ffffff" }, { p: [{ s: [10, 10], segs: [[60, 10]], z: false }], c: "#ff0000", w: 0.5, d: true }], texts: [{ t: "Ölçü", x: 5, y: 6, size: 5, len: 10, rot: 0, c: "#000000" }] };
  const r = fromPDF({ pages: [page, { ...page, pictures: 2 }], more: false }, () => 10);
  expect(r.entities.map((e) => e.type)).toEqual(["line", "text", "line", "text"]);
  expect(r.entities[0]).toMatchObject({ p1: [10, 10], p2: [60, 10], lw: 0.5, ltype: "Dashed", layer: "PDF_KIRMIZI" });
  expect(r.entities[2].p1).toEqual([240, 10]); expect(r.entities[1].text).toBe("Ölçü"); expect(r.layers).toHaveLength(2); expect(r.notes[0]).toMatch("2 resim");
});

test("SVG comes in at the size it states", async () => {
  const r = await fromSVG('<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="50mm" viewBox="0 0 200 100"><rect x="20" y="20" width="100" height="40" fill="none" stroke="#ff0000"/><circle cx="50" cy="50" r="10" fill="#00ff00"/><line x1="0" y1="0" x2="200" y2="100" stroke="#0000ff"/></svg>');
  const by = (t) => r.entities.filter((e) => e.type === t);
  expect(by("circle")[0].r).toBeCloseTo(5, 2); expect(by("circle")[0].c[0]).toBeCloseTo(25, 2); expect(by("circle")[0].c[1]).toBeCloseTo(-25, 2);
  expect(by("line")[0].p2[0]).toBeCloseTo(100, 6);
  const xs = by("polyline")[0].pts.map((p) => p[0]); expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(50, 6);
});

test("plotter files, written and read, and commands of other programs", () => {
  const { text, pens } = writePLT([{ pts: [[10, 10], [60, 10], [60, 40]], color: "#ff0000" }, { pts: [[10, 10], [10, 40]], color: "#ffffff" }]);
  const r = readPLT(text);
  expect(pens).toBe(2); expect(r.entities.map((e) => e.type)).toEqual(["polyline", "line"]); expect(r.entities[0].pts).toEqual([[0, 0], [50, 0], [50, 30]]);
  const q = readPLT("\x1b%0BIN;SP2;PA1000,1000;PD;PR400,0,0,400;PU;PA2000,2000;CI200;PU0,0;PD400,0;AA400,400,90;PU;DT*;LBSelam Dünya*SP0;");
  expect(q.entities.map((e) => e.type)).toEqual(["polyline", "circle", "polyline", "text"]);
  expect(q.entities[0].pts).toEqual([[25, 25], [35, 25], [35, 35]]); expect(q.entities[1]).toMatchObject({ c: [50, 50], r: 5 }); expect(q.entities[2].pts[2][0]).toBeCloseTo(20, 6); expect(q.entities[2].bulges[1]).toBeCloseTo(0.414, 2); expect(q.entities[3].text).toBe("Selam Dünya");
  // packed numbers: 40,0 then 0,-40 (base 64, last digit from 191)
  const n = (v) => { let k = v < 0 ? -v * 2 + 1 : v * 2, s = ""; while (k >= 64) { s += String.fromCharCode(63 + (k % 64)); k = Math.floor(k / 64); } return s + String.fromCharCode(191 + k); };
  expect(readPLT(`IN;SP1;PE<=${n(400)}${n(400)}${n(40)}${n(0)}${n(0)}${n(-40)};`).entities[0].pts).toEqual([[10, 10], [11, 10], [11, 9]]);
});

test("point lists", () => {
  expect(fromPoints("1.5 2.5 3\n4 5 6\n").entities.map((e) => e.p)).toEqual([[1.5, 2.5], [4, 5]]);
  expect(fromPoints("X;Y\n1,5;2\n3;4\n5;6\n").entities.map((e) => e.p)).toEqual([[1.5, 2], [3, 4], [5, 6]]);
  expect(fromPoints("1,100.5,200,5,AG\n2,101,201,5,AG\n3,102,202,6,YOL").entities.map((e) => e.p)).toEqual([[100.5, 200], [101, 201], [102, 202]]);
  expect(fromPoints("P1,10,20\nP2,11,21").entities[1].p).toEqual([11, 21]);
  expect(() => fromPoints("Ad;Adet\nVida;4\nSomun;6")).toThrow();
});

test("OFF and names of files", () => {
  expect(parseOFF("OFF\n4 1 0\n0 0 0\n1 0 0\n1 1 0\n0 1 0\n4 0 1 2 3 255 0 0\n")).toHaveLength(18);
  expect(kindOf("a.b.DWT")).toBe("drawing"); expect(kindOf("part.SLDPRT")).toBe("brep"); expect(kindOf("a.CATProduct")).toBeUndefined();
  expect(refusal("a.CATProduct")).toMatch("STEP"); expect(refusal("x.CATDrawing")).toMatch("DWG"); expect(IMPORT_ACCEPT).toMatch(".fcstd");
});
