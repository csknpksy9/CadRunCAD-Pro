// Changing a dimension's value changes the shape it measures
import { drive, measured, sizesOf } from "./drive";
import { polySegs, dist, polar, entArea } from "./geom";

const L = (id, p1, p2) => ({ id, type: "line", layer: "0", p1, p2 }), PL = (id, pts, closed, bulges) => ({ id, type: "polyline", layer: "0", pts, closed, ...(bulges ? { bulges } : {}) }), C = (id, c, r) => ({ id, type: "circle", layer: "0", c, r });
const lin = (p1, p2, o) => ({ id: "d", type: "dim", kind: "linear", p1, p2, off: [(p1[0] + p2[0]) / 2, Math.min(p1[1], p2[1]) - 20], ...o });
const run = (d, v, ents) => { const r = drive(d, v, ents); if (r.error) throw new Error(r.error); return (id) => r.map.get(id) || ents.find((e) => e.id === id); };
const near = (a, b, p = 6) => { if (Array.isArray(b)) b.forEach((x, i) => near(a[i], x, p)); else expect(a).toBeCloseTo(b, p); };
const R = [[0, 0], [100, 0], [100, 50], [0, 50]];

test("line and rectangle", () => {
  near(run(lin([0, 0], [100, 0]), 140, [L("a", [0, 0], [100, 0])])("a").p2, [140, 0]);
  near(run(lin([0, 0], [100, 0]), 140, [PL("a", R, true)])("a").pts, [[0, 0], [140, 0], [140, 50], [0, 50]]);
  near(run(lin([100, 0], [100, 50], { rotated: "v" }), 80, [PL("a", R, true)])("a").pts, [[0, 0], [100, 0], [100, 80], [0, 80]]);
  const four = [L("a", R[0], R[1]), L("b", R[1], R[2]), L("c", R[2], R[3]), L("d2", R[3], R[0])], g = run(lin([0, 0], [100, 0]), 30, four);
  near(g("b").p1, [30, 0]); near(g("c").p1, [30, 50]); near(g("d2").p1, [0, 50]);
});
test("turned rectangle stays a rectangle", () => {
  const t = (p) => polar([5, 5], Math.hypot(...p), Math.atan2(p[1], p[0]) + 0.6), e = PL("a", R.map(t), true), g = run({ ...lin(e.pts[0], e.pts[1]), kind: "aligned" }, 130, [e])("a");
  near(entArea(g), 130 * 50, 4); near(dist(g.pts[1], g.pts[2]), 50); near(dist(g.pts[0], g.pts[2]), Math.hypot(130, 50));
});
test("stepped outline changes only where it must", () => {
  const e = PL("a", [[0, 0], [100, 0], [100, 30], [40, 30], [40, 60], [0, 60]], true);
  near(run(lin([0, 0], [100, 0]), 150, [e])("a").pts, [[0, 0], [150, 0], [150, 30], [40, 30], [40, 60], [0, 60]]);
  near(run(lin([0, 60], [40, 60], { off: [20, 80] }), 55, [e])("a").pts, [[0, 0], [100, 0], [100, 30], [55, 30], [55, 60], [0, 60]]);
});
test("circle, arc, ellipse, regular polygon", () => {
  near(run({ id: "d", type: "dim", kind: "diameter", c: [50, 50], r: 20, off: [90, 90] }, 60, [C("a", [50, 50], 20)])("a").r, 30);
  const arc = { id: "a", type: "arc", c: [0, 0], r: 20, a0: 0, a1: 2 };
  near(run({ id: "d", type: "dim", kind: "radius", c: [0, 0], r: 20, off: [30, 30] }, 25, [arc])("a").r, 25);
  const s = run({ id: "d", type: "dim", kind: "arclen", c: [0, 0], r: 20, a0: 0, a1: 2, off: [30, 30] }, 20, [arc])("a"); near(s.a1 - s.a0, 1); near(s.r, 20);
  const el = { id: "a", type: "ellipse", c: [0, 0], rx: 40, ry: 20, rot: 0.3 }, q = sizesOf(el);
  const x = run({ ...q[0], id: "d" }, 100, [el])("a"); near([x.rx, x.ry, ...x.c], [50, 20, 0, 0]);
  const y = run({ ...q[1], id: "d" }, 30, [el])("a"); near([y.rx, y.ry], [40, 15]);
  const hex = PL("a", Array.from({ length: 6 }, (_, i) => polar([0, 0], 20, (i * Math.PI) / 3)), true), h = run({ ...sizesOf(hex)[0], id: "d" }, 35, [hex])("a").pts;
  h.forEach((p, i) => near(dist(p, h[(i + 1) % 6]), 35));
});
test("rounded rectangle keeps its corners, and a corner can get another radius", () => {
  const b = Math.tan(Math.PI / 8), e = PL("a", [[10, 0], [90, 0], [100, 10], [100, 40], [90, 50], [10, 50], [0, 40], [0, 10]], true, [0, b, 0, b, 0, b, 0, b]);
  const w = run({ ...lin([0, 10], [100, 10]), off: [50, -20] }, 150, [e])("a");
  near(Math.max(...w.pts.map((p) => p[0])) - Math.min(...w.pts.map((p) => p[0])), 150); polySegs(w).filter((s) => s.t === "arc").forEach((s) => near(s.r, 10));
  const s = polySegs(e)[1], r = polySegs(run({ id: "d", type: "dim", kind: "radius", c: s.c, r: 10, off: [120, -20] }, 20, [e])("a"));
  near(r.filter((q) => q.t === "arc").map((q) => q.r), [20, 10, 10, 10]); near(r[1].p1, [80, 0]); near(r[1].p2, [100, 20]);
});
test("slot follows its radius and its centre distance", () => {
  const e = PL("a", [[0, -10], [60, -10], [60, 10], [0, 10]], true, [0, 1, 0, 1]), S = polySegs(e);
  const g = polySegs(run({ id: "d", type: "dim", kind: "radius", c: S[1].c, r: 10, off: [90, 0] }, 15, [e])("a")); near([g[1].r, g[3].r], [15, 15]);
  const h = polySegs(run(lin([0, 0], [60, 0]), 90, [e])("a")); near(dist(h[1].c, h[3].c), 90); near([h[1].r, h[3].r], [10, 10]);
});
test("separate shapes move, holes keep their size", () => {
  const e = [PL("a", R, true), C("h", [30, 25], 8)], g = run(lin([0, 0], [30, 25]), 45, e); near(g("h").c, [45, 25]); near(g("h").r, 8); expect(g("a")).toBe(e[0]);
  const k = [PL("a", R, true), PL("b", R.map((p) => [p[0] + 200, p[1]]), true)]; near(run(lin([100, 0], [200, 0]), 50, k)("b").pts[0], [150, 0]);
  // the distance of a hole to the right edge holds when the plate grows
  const more = { id: "o", type: "dim", kind: "linear", p1: [70, 25], p2: [100, 50], off: [80, 80], ref: { p1: ["h", 0], p2: ["a", 2] } };
  const plate = run(lin([0, 0], [100, 0]), 140, [PL("a", R, true), C("h", [70, 25], 8), more]); near(plate("a").pts[1], [140, 0]); near(plate("h").c, [70 + 40, 25]);
});
test("angles", () => {
  const e = [L("a", [0, 0], [50, 0]), L("b", [0, 0], [50, 50])], g = run({ id: "d", type: "dim", kind: "angular", c: [0, 0], p1: [50, 0], p2: [50, 50], off: [30, 12] }, 60, e);
  near(g("a").p2, [50, 0]); near(Math.atan2(g("b").p2[1], g("b").p2[0]), Math.PI / 3); near(dist(...[g("b").p1, g("b").p2]), Math.SQRT2 * 50, 3);
  const t = run({ id: "d", type: "dim", kind: "angular", c: [0, 0], p1: [100, 0], p2: [0, 50], off: [20, 20] }, 80, [PL("a", R, true)])("a"); near(Math.atan2(t.pts[3][1], t.pts[3][0]), (80 * Math.PI) / 180);
});
test("spline, block, tangent circle and impossible values", () => {
  const s = { id: "a", type: "spline", pts: [[0, 0], [30, 40], [60, 0]] }, g = run(lin([0, 0], [60, 0]), 90, [s])("a"); near(g.pts[2], [90, 0]); near(g.pts[1][0], 45);
  const tri = PL("a", [[0, 0], [80, 0], [30, 50]], true), t = run(lin([0, 0], [80, 0]), 100, [tri])("a"); near(t.pts, [[0, 0], [100, 0], [30, 50]], 2);
  const two = [L("a", [0, 0], [100, 0]), C("c", [50, 10], 10)], k = run({ id: "d", type: "dim", kind: "radius", c: [50, 10], r: 10, off: [90, 40] }, 20, two); near(k("c").r, 20); near(k("a").p1[1], k("c").c[1] - 20);
  expect(drive(lin([0, 0], [100, 0]), 0, [PL("a", R, true)]).error).toBeTruthy();
  expect(drive(lin([500, 0], [600, 0]), 50, [PL("a", R, true)]).error).toBeTruthy();
  for (const e of [tri, PL("a", R, true)]) sizesOf(e).forEach((d) => near(measured(drive({ ...d, id: "d" }, 33, [e]).dim), 33, 4));
});
test("a dimension to the middle of a side, and to a point anywhere on it", () => {
  const e = PL("a", R, true), d = lin([0, 20], [100, 33]); near(run(d, 70, [e, d])("a").pts[1], [70, 0]); near(run(d, 70, [e, d])("d").p2[0], 70);
});
test("curves, blocks and pictures take an overall size", () => {
  const sp = { id: "a", type: "spline", pts: [[0, 0], [30, 40], [60, 0]] }, g = run({ ...sizesOf(sp)[0], id: undefined }, 120, [sp])("a"); near(g.pts[1], [60, 40], 3);
  const im = { id: "a", type: "image", src: "", p: [10, 10], w: 40, h: 20, rot: 0 }, k = run(sizesOf(im)[0], 80, [im])("a"); near([k.w, k.h], [80, 40]);
});
test("a chain of 100 sides is quick", () => {
  const pts = []; for (let i = 0; i < 50; i++) pts.push([i * 10, i % 2 ? 5 : 0], [i * 10 + 10, i % 2 ? 5 : 0]);
  const e = PL("a", [...pts, [500, 80], [0, 80]], true), t = Date.now(), g = run(lin([0, 80], [500, 80], { off: [200, 100] }), 520, [e])("a"); near(g.pts[100], [520, 80]); expect(Date.now() - t).toBeLessThan(4000);
});
