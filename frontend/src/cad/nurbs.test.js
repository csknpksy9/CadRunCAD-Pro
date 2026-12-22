import { curveOf, nurbsPoint, splineNurbs, curveParam } from "./nurbs";
import { transform, mMirror, samplePts, dist, entLength, hatchLines, isClosed } from "./geom";
import { trimEnt, extendEnt, breakEnt } from "./modify";

const line = (id, p1, p2) => ({ id, type: "line", p1, p2 });
const onOf = (e) => { const C = curveOf(e); return (p) => dist(p, C.at(curveParam(C, p, 800))); };
const el = { id: "e", type: "ellipse", c: [0, 0], rx: 40, ry: 20, rot: 0.3 };
const sp = { id: "s", type: "spline", pts: [[0, 0], [20, 30], [50, -10], [80, 20]] };

test("a trimmed ellipse stays an ellipse on the same curve", () => {
  const cut = [line("a", [0, -50], [0, 50])], res = trimEnt(el, [38, 11], cut);
  expect(res).toHaveLength(1);
  expect(res[0].type).toBe("ellipse");
  const on = onOf(el), P = samplePts(res[0]);
  P.forEach((p) => expect(on(p)).toBeLessThan(1e-6));
  P.forEach((p) => expect(p[0]).toBeLessThan(1e-6));
  expect(P[0][0]).toBeCloseTo(0, 6); expect(P[P.length - 1][0]).toBeCloseTo(0, 6);
  const back = extendEnt(res[0], P[0], [line("b", [20, -50], [20, 50])]);
  expect(back.type).toBe("ellipse");
  expect(entLength(back)).toBeGreaterThan(entLength(res[0]));
});

test("a trimmed spline stays a spline on the same curve, open and closed", () => {
  const res = trimEnt(sp, [35, 10], [line("a", [20.5, -50], [20.5, 50]), line("b", [50.5, -50], [50.5, 50])]);
  expect(res.map((r) => r.type)).toEqual(["spline", "spline"]);
  const on = onOf(sp);
  res.flatMap((r) => samplePts(r)).forEach((p) => expect(on(p)).toBeLessThan(1e-5));
  expect(samplePts(res[0]).pop()[0]).toBeCloseTo(20.5, 6);
  const ring = { ...sp, pts: [[0, 0], [40, -10], [50, 30], [10, 40]], closed: true };
  const [half] = trimEnt(ring, [48, 10], [line("c", [25, -90], [25, 90])]);
  expect(half.type).toBe("spline");
  samplePts(half).forEach((p) => { expect(onOf(ring)(p)).toBeLessThan(1e-5); expect(p[0]).toBeLessThan(25 + 1e-6); });
  expect(breakEnt(sp, [20, 30], [50, -10])).toHaveLength(2);
});

test("fit points and the exact spline agree, cut pieces can be cut again", () => {
  const c = splineNurbs(sp);
  sp.pts.forEach((p, i) => expect(dist(nurbsPoint(c, i), p)).toBeLessThan(1e-9));
  const [a] = breakEnt(sp, [50, -10], [80, 20]), [b] = breakEnt(a, [20, 30], [50, -10]);
  expect(dist(samplePts(b).pop(), [20, 30])).toBeLessThan(1e-4);
});

test("unequal scaling and mirroring keep arcs right", () => {
  const arc = { type: "arc", c: [5, 5], r: 10, a0: 0.2, a1: 2 }, m = [2, 0.3, -0.4, 1, 7, 3], n = transform(arc, m);
  expect(n.type).toBe("ellipse");
  const P = samplePts(arc).map(([x, y]) => [2 * x - 0.4 * y + 7, 0.3 * x + y + 3]), on = onOf(n);
  P.forEach((p) => expect(on(p)).toBeLessThan(1e-6));
  const half = { ...el, t0: 0.2, t1: 1.9 }, k = transform(half, mMirror([0, 0], [1, 2])), Q = samplePts(half).map((p) => transform({ type: "point", p }, mMirror([0, 0], [1, 2])).p);
  expect(dist(samplePts(k)[0], Q[Q.length - 1])).toBeLessThan(1e-9);
  expect(isClosed(k)).toBe(false);
});

test("dashed library patterns stay inside the boundary", () => {
  const h = { type: "hatch", pattern: "AR-CONC", scale: 0.1, loops: [[[0, 0], [60, 0], [60, 40], [0, 40]]] }, L = hatchLines(h);
  expect(L.length).toBeGreaterThan(50);
  L.flat().forEach(([x, y]) => { expect(x).toBeGreaterThan(-0.01); expect(x).toBeLessThan(60.01); expect(y).toBeGreaterThan(-0.01); expect(y).toBeLessThan(40.01); });
});
