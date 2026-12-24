import { chamferAt, chamferNear, chamferDim, chamferTo, places, quickDims } from "./quickdim";
import { dimGeom } from "./dims";
import { drive } from "./drive";
import { gctx } from "./geom";

const line = (id, p1, p2, more) => ({ id, type: "line", layer: "0", p1, p2, ...more });
// Half outline of a turned part with its mirror image, faces drawn across: short steps, a groove and end chamfers, as in a view
const shaft = () => {
  const P = [[0, 14], [1, 15], [40, 15], [40, 20], [140, 20], [140, 17.5], [142, 17.5], [142, 16.5], [143.1, 16.5], [143.1, 17.5], [200, 17.5], [200, 15], [239, 15], [240, 14]], L = [];
  P.slice(1).forEach((p, i) => { L.push(line(`a${i}`, P[i], p, { view: "V" }), line(`b${i}`, [P[i][0], -P[i][1]], [p[0], -p[1]], { view: "V" })); });
  P.forEach(([x, y], i) => L.push(line(`f${i}`, [x, -y], [x, y], { view: "V" })));
  return [...L, line("ax", [-3, 0], [243, 0], { layer: "Eksen", view: "V" })];
};
let n = 0; const mk = (e) => ({ id: `d${n++}`, type: "dim", th: 2.5, layer: "0", ...e });
const o = { mk, gap: 7.5 }, val = (d) => +dimGeom(d).text.value.toFixed(3);
// No dimension line, arrow tail or text of one dimension lies on that of another
const apart = (D, k) => {
  const B = D.map((d) => { const g = dimGeom(d), on = g.dl[0][1 - k], l = g.lines.filter((q) => q.every((p) => Math.abs(p[1 - k] - on) < 1e-6)).flat().map((p) => p[k]); return { on, a: Math.min(...l, g.text.p[k] - g.text.w / 2), b: Math.max(...l, g.text.p[k] + g.text.w / 2) }; });
  B.forEach((x, i) => B.slice(i + 1).forEach((y) => expect(Math.abs(x.on - y.on) < 6 && x.a < y.b - 1e-6 && y.a < x.b - 1e-6).toBe(false)));
};
beforeEach(() => { gctx.anno = 1; gctx.prec = 2; gctx.dec = ","; });

test("steps are measured without chamfers, and no dimension lies on another", () => {
  expect(places(shaft().slice(0, -1), 0).map((s) => s.at)).toEqual([0, 40, 140, 142, 143.1, 200, 240]);
  for (const c of [[100, -40], [100, 40]]) {
    const D = quickDims(shaft(), false, c, o);
    expect(D.map(val).sort((a, b) => a - b)).toEqual([1.1, 2, 40, 40, 56.9, 100]);
    apart(D, 0);
    D.forEach((d) => expect(Math.sign(d.off[1])).toBe(Math.sign(c[1])));
  }
});
test("dimensions already drawn there are kept clear of", () => {
  const A = quickDims(shaft(), false, [100, -40], o), B = quickDims(shaft(), false, [100, -40], { ...o, there: A });
  apart([...A, ...B], 0);
});
test("across the axis of a turned part come diameters, one outside the other", () => {
  const D = quickDims(shaft(), true, [260, 0], { ...o, round: () => true });
  expect(D.map(val)).toEqual([30, 33, 35, 40]); expect(D.every((d) => d.pre === "Ø")).toBe(true); apart(D, 1);
  apart(quickDims(shaft(), true, [260, 0], o), 1); // not known to be round
});
test("of two views the one next to the picked place is measured", () => {
  const two = [...shaft(), line("z", [0, -80], [77, -80], { view: "W" })];
  expect(quickDims(two, false, [100, -95], o).map(val)).toEqual([77]);
});
test("a rounding is left out, a large slope is not", () => {
  const L = [line("a", [0, 0], [60, 0]), line("b", [60, 0], [60, 17]), { id: "r", type: "arc", c: [57, 17], r: 3, a0: 0, a1: Math.PI / 2 }, line("c", [57, 20], [20, 20]), line("d", [20, 20], [0, 0])];
  expect(places(L, 0).map((s) => +s.at.toFixed(6))).toEqual([0, 20, 60]);
});

const corner = () => [line("a", [0, 0], [48, 0]), line("c", [48, 0], [50, 2]), line("b", [50, 2], [50, 30])];
test("the pieces of an intersection curve in a view are not measured", () => {
  const k = [line("k1", [150, 18], [190, 18], { view: "V" }), { id: "k2", type: "polyline", view: "V", layer: "0", pts: [[190, 18], [192, 18.2], [195, 19]] }, { id: "k3", type: "polyline", view: "V", layer: "0", pts: [[193.7, 18.6], [193.5, 18.5]] }, { id: "k4", type: "arc", view: "V", layer: "0", c: [190, 35], r: 17, a0: -1.57, a1: -1.5 }, line("k5", [194.3, 18.8], [194.304, 18.801], { view: "V" })];
  expect(quickDims([...shaft(), ...k], false, [100, 40], o).map(val).sort((a, b) => a - b)).toEqual([1.1, 2, 40, 40, 56.9, 100]);
});

test("a chamfer is written as size and angle", () => {
  const at = chamferAt([[48, 0], [50, 2]], corner()), d = mk(chamferDim(at, [49, -12]));
  expect(d.rotated).toBe("h"); expect(dimGeom(d).text.s).toBe("2×45°");
  expect(mk(chamferDim(at, [70, 1])).rotated).toBe("v");
  const steep = [line("a", [0, 0], [47, 0]), line("b", [50, 1.7320508], [50, 30])];
  expect(dimGeom(mk(chamferDim(chamferAt([[47, 0], [50, 1.7320508]], steep), [49, -12]))).text.s).toBe("3×30°");
  expect(chamferAt([[0, 0], [48, 0]], corner())).toBe(null);
  // a click beside a small chamfer finds it
  expect(chamferNear([46.5, 0], corner(), 4)).toMatchObject({ p1: [48, 0], p2: [50, 2] }); expect(chamferNear([20, 0], corner(), 4)).toBe(null);
});
test("another value resizes the chamfer and keeps its angle", () => {
  const E = corner(), d = mk(chamferDim(chamferAt(E[1].p1 && [E[1].p1, E[1].p2], E), [49, -12])), r = drive(d, 5, [...E, d]);
  expect(r.map.get("c")).toMatchObject({ p1: [45, 0], p2: [50, 5] }); expect(r.map.get("a").p2).toEqual([45, 0]); expect(r.map.get("b").p1).toEqual([50, 5]);
  expect(dimGeom(r.dim).text.s).toBe("5×45°");
  expect(chamferTo(d, 40, E).error).toBeTruthy();
  const p = [{ id: "p", type: "polyline", closed: true, layer: "0", pts: [[0, 0], [48, 0], [50, 2], [50, 30], [0, 30]] }];
  expect(drive(d, 4, [...p, d]).map.get("p").pts.slice(0, 4)).toEqual([[0, 0], [46, 0], [50, 4], [50, 30]]);
  expect(drive({ ...d, vs: 1 }, 5, [...E.map((e) => ({ ...e, view: "V" })), d]).error).toMatch(/modelde/);
});
