import { recognise } from "./ink";

// A hand that shakes by about one per cent of the size, the same on every run
const shaky = (f, n = 80, size = 100) => { let k = 7; const r = () => ((k = (k * 16807) % 2147483647) / 2147483647 - 0.5) * 0.02 * size; return Array.from({ length: n + 1 }, (_, i) => { const [x, y] = f(i / n); return [x + r(), y + r()]; }); };
const path = (...Q) => (t) => { const s = Math.min(t * (Q.length - 1), Q.length - 1 - 1e-9), i = Math.floor(s), u = s - i; return [Q[i][0] + (Q[i + 1][0] - Q[i][0]) * u, Q[i][1] + (Q[i + 1][1] - Q[i][1]) * u]; };
const see = (f, n) => recognise(shaky(f, n), 0.5);

test("lines, nearly level ones exactly level", () => {
  const e = see(path([0, 0], [100, 4]));
  expect(e.type).toBe("line");
  expect(e.p2[1]).toBe(e.p1[1]);
  expect(see(path([0, 0], [80, 60])).p2[1]).toBeGreaterThan(55);
});
test("circles, arcs and ellipses", () => {
  const c = see((t) => [50 * Math.cos(6.4 * t), 50 * Math.sin(6.4 * t)]);
  expect(c.type).toBe("circle"); expect(c.r).toBeCloseTo(50, 0);
  const a = see((t) => [50 * Math.cos(2 * t), -50 * Math.sin(2 * t)]); // drawn clockwise
  expect(a.type).toBe("arc"); expect(a.a1).toBeCloseTo(0, 1); expect(a.a0).toBeCloseTo(-2, 1);
  const e = see((t) => [80 * Math.cos(6.3 * t), 40 * Math.sin(6.3 * t)]);
  expect(e.type).toBe("ellipse"); expect(Math.max(e.rx, e.ry)).toBeCloseTo(80, -1);
});
test("rectangles, triangles and bent lines", () => {
  const r = see(path([0, 0], [120, 3], [118, 60], [-2, 58], [1, 1]), 120);
  expect([r.type, r.closed, r.pts.length]).toEqual(["polyline", true, 4]);
  expect(r.pts[0][1]).toBe(r.pts[1][1]);
  const t = see(path([0, 0], [100, 0], [50, 90], [0, 2]), 120);
  expect([t.closed, t.pts.length]).toEqual([true, 3]);
  const l = see(path([0, 0], [0, 80], [90, 80]), 120);
  expect([l.type, l.closed, l.pts.length]).toEqual(["polyline", false, 3]);
});
test("waves, crossing out and dots", () => {
  expect(see((t) => [200 * t, 30 * Math.sin(9 * t)]).type).toBe("spline");
  expect(see(path([0, 0], [60, 8], [2, 14], [62, 22], [1, 30], [60, 36], [0, 42]), 160).scratch).toBeTruthy();
  expect(recognise([[0, 0], [0.5, 0]], 1)).toBeNull();
});
