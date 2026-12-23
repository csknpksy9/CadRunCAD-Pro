import { syncCons, driveTied, freedom, valuesOf } from "./constrain";
import { sizesOf, measured, drive } from "./drive";
import { regular, regularized, alikeCorners } from "./regular";
import { pairDim } from "./pairdim";
import { syncDims } from "./assoc";
import { gripsOf } from "./grips";
import { filletPoly } from "./modify";
import { polar, dist, sub, dot, cross, norm, polySegs } from "./geom";

const poly = (n, r = 50, c = [30, 20], a0 = 0.2, o = {}) => ({ id: "p", type: "polyline", layer: "0", closed: true, reg: n, pts: Array.from({ length: n }, (_, i) => polar(c, r, a0 + (i * 2 * Math.PI) / n)), ...o });
const sketch = (...entities) => { const d = { entities: [], cons: [], params: [], features: [], settings: {}, space: { kind: "sketch", id: "s" } }; return syncCons(d, { ...d, entities }).doc; };
const edit = (doc, f) => { const r = syncCons(doc, { ...doc, entities: f(doc.entities) }); if (r.error) throw new Error(r.error); return { ...r.doc, entities: syncDims(doc.entities, r.doc.entities) }; };
const put = (doc, d, v) => { const r = driveTied(d, v, doc.entities, doc, () => false); if (r.error) throw new Error(r.error); return edit(doc, (l) => l.map((e) => r.map.get(e.id) || e)); };
const S = (e) => e.pts.map((p, i) => dist(p, e.pts[(i + 1) % e.pts.length]));
const one = (d, id = "p") => d.entities.find((e) => e.id === id);

test("a regular polygon stays regular around its centre, in drawings and in sketches", () => {
  for (const n of [3, 4, 5, 6, 8, 12]) for (const a of [0, 0.2, Math.PI / n, Math.PI / 2]) for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) {
    let d = make(poly(n, 50, [30, 20], a));
    for (const v of [16, 160, 33.3]) {
      d = put(d, sizesOf(one(d))[0], v);
      S(one(d)).forEach((s) => expect(s).toBeCloseTo(v, 6));
      const R = regular(one(d)); expect(R.n).toBe(n); expect(dist(R.c, [30, 20])).toBeLessThan(1e-6);
    }
  }
});
test("one side gives the direction, and size, place and direction are all that is free", () => {
  const d = sketch(poly(8, 50, [30, 20], Math.PI / 8));
  expect(d.cons.map((o) => o.k)).toEqual(["hor"]);
  expect(freedom(d)).toBe(3);
  expect(freedom(sketch(poly(8, 50, [30, 20], 0.1)))).toBe(4);
  const o = { id: "o", type: "point", layer: "0", p: [30, 20] }, z = sketch(o, poly(8, 50, [30, 20], 0.1)); // centred on a point
  expect(z.cons.map((c) => c.k)).toEqual(["coin"]); expect(freedom(z)).toBe(4);
});
test("a held size drives the polygon, tied lines follow", () => {
  let d = sketch(poly(6), { id: "l", type: "line", layer: "0", p1: poly(6).pts[0], p2: [200, 40] });
  const e = one(d), dim = { id: "d", type: "dim", kind: "aligned", layer: "0", p1: e.pts[0], p2: e.pts[1], off: [0, 0], par: { name: "d1", expr: "50" } };
  d = edit(d, (l) => [...l, dim]);
  d = edit(d, (l) => l.map((x) => (x.id === "d" ? { ...x, par: { name: "d1", expr: "16" } } : x)));
  S(one(d)).forEach((s) => expect(s).toBeCloseTo(16, 6));
  expect(dist(one(d, "l").p1, one(d).pts[0])).toBeLessThan(1e-6);
  expect(valuesOf(d).d1).toBe(16);
});
test("joined lines and touching circles follow in a plain drawing", () => {
  const e = poly(6, 50, [0, 0], 0), c = { id: "c", type: "circle", layer: "0", c: [0, 0], r: 50 * Math.cos(Math.PI / 6) }, l = { id: "l", type: "line", layer: "0", p1: e.pts[0], p2: [150, 0] };
  const r = drive(sizesOf(e)[0], 20, [e, c, l]);
  expect(regular(r.map.get("p"))).toBeTruthy(); S(r.map.get("p")).forEach((s) => expect(s).toBeCloseTo(20, 6));
  expect(r.map.get("c").r).toBeCloseTo(20 * Math.cos(Math.PI / 6), 5);
  expect(dist(r.map.get("l").p1, r.map.get("p").pts[0])).toBeLessThan(1e-6);
});
test("released, the sides change one by one; made regular again they are alike", () => {
  const e = poly(8, 50, [0, 0], 0.2, { reg: false }), r = drive(sizesOf(e)[2], 20, [e]).map.get("p");
  expect(sizesOf(e)).toHaveLength(8);
  expect(Math.max(...S(r)) - Math.min(...S(r))).toBeGreaterThan(5);
  const g = regularized(r); expect(regular(g).n).toBe(8);
  expect(dist(regularized(poly(5)).pts[3], poly(5).pts[3])).toBeLessThan(1e-9);
});
test("a dragged corner turns and sizes the polygon, the centre moves it", () => {
  const e = poly(6), G = gripsOf(e), r = G[2].to([90, 90]);
  expect(dist(r.pts[2], [90, 90])).toBeLessThan(1e-9); expect(regular(r).n).toBe(6); expect(dist(regular(r).c, [30, 20])).toBeLessThan(1e-9);
  expect(dist(regular(G[6].to([0, 0])).c, [0, 0])).toBeLessThan(1e-9);
  const d = edit(sketch(poly(6, 50, [30, 20], 0)), (l) => l.map((x) => gripsOf(x)[2].to([10, 90])));
  expect(regular(one(d)).n).toBe(6);
});
test("rounded corners of a polygon stay alike and keep their radius", () => {
  const e = filletPoly(poly(6), new Set([0, 1, 2, 3, 4, 5]), 8).ent;
  expect(regular(e)).toMatchObject({ n: 6, m: 2 });
  expect(sizesOf(e)).toHaveLength(2);
  for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) for (const [i, v] of [[1, 20], [0, 5]]) {
    const d = put(make(e), sizesOf(e)[i], v), L = polySegs(one(d));
    expect(regular(one(d)).n).toBe(6);
    L.forEach((s) => (s.t === "arc" ? expect(s.r).toBeCloseTo(i ? 8 : v, 5) : i && expect(dist(s.p1, s.p2)).toBeCloseTo(v, 5)));
  }
});
const rect = (w, h, a = 0) => ({ id: "p", type: "polyline", layer: "0", closed: true, pts: [[0, 0], [w, 0], [w, h], [0, h]].map((p) => polar([0, 0], Math.hypot(...p), Math.atan2(p[1], p[0]) + a)) });
test("rectangles keep right angles, their rounded or cut corners stay alike", () => {
  for (const a of [0, 0.3]) for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) {
    const q = one(put(make(rect(100, 40, a)), sizesOf(rect(100, 40, a))[0], 60)), s = S(q);
    [60, 40, 60, 40].forEach((v, i) => expect(s[i]).toBeCloseTo(v, 5));
    expect(dot(sub(q.pts[1], q.pts[0]), sub(q.pts[2], q.pts[1]))).toBeCloseTo(0, 4);
    for (const [r, ch] of [[5, 0], [0, 5]]) {
      const e = { ...filletPoly(rect(100, 40, a), new Set([0, 1, 2, 3]), r, ch).ent, reg: "c" };
      expect(alikeCorners(e)).toBeTruthy();
      for (const [i, v] of [[0, 9], [1, 50], [3, 20]]) {
        const z = one(put(make(e), sizesOf(e)[i], v)); expect(alikeCorners(z)).toBeTruthy();
        expect(measured(sizesOf(z)[i])).toBeCloseTo(v, 5);
        if (i) expect(measured(sizesOf(z)[4 - i])).toBeCloseTo(measured(sizesOf(e)[4 - i]), 4); // the other side stays
        if (i) expect(measured(sizesOf(z)[0])).toBeCloseTo(measured(sizesOf(e)[0]), 4);
      }
    }
  }
});
test("slots stay slots", () => {
  const c = [0, 0], k = Math.tan(1.2 / 4);
  const straight = { id: "p", type: "polyline", layer: "0", closed: true, pts: [[0, -5], [40, -5], [40, 5], [0, 5]].map((p) => polar(c, Math.hypot(...p), Math.atan2(p[1], p[0]) + 0.3)), bulges: [0, 1, 0, 1] };
  const arc = { id: "p", type: "polyline", layer: "0", closed: true, pts: [polar(c, 55, 0), polar(c, 55, 1.2), polar(c, 45, 1.2), polar(c, 45, 0)], bulges: [k, 1, -k, 1] };
  for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) for (const e of [straight, arc]) for (const [i, f] of [[0, 1.2], [1, 1.4], [2, 0.9]]) {
    const d = sizesOf(e)[i], v = measured(d) * f, z = one(put(make(e), d, v)), L = polySegs(z);
    expect(measured(sizesOf(z)[i])).toBeCloseTo(v, 5);
    expect(L[1].r).toBeCloseTo(L[3].r, 4);
    if (e === arc) expect(dist(L[0].c, L[2].c)).toBeLessThan(1e-3); else expect(cross(norm(sub(L[0].p2, L[0].p1)), norm(sub(L[2].p2, L[2].p1)))).toBeCloseTo(0, 6);
  }
});
test("ring and ellipse", () => {
  const ring = { id: "p", type: "polyline", layer: "0", closed: true, pts: [[-10, 0], [10, 0]], bulges: [1, 1], wd: [[2, 2]] };
  for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) {
    const L = polySegs(one(put(make(ring), sizesOf(ring)[0], 15))); expect(L[0].r).toBeCloseTo(15, 5); expect(L[1].r).toBeCloseTo(15, 5);
    const e = { id: "p", type: "ellipse", layer: "0", c: [5, 5], rx: 30, ry: 10, rot: 0.4 }, z = one(put(make(e), sizesOf(e)[0], 40)); expect([z.rx, z.ry]).toEqual([20, 10]);
  }
});

const mid = (p, q) => [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2];
const between = (e, i, j, o = {}) => { const m = (k) => mid(e.pts[k], e.pts[(k + 1) % e.pts.length]); return { id: "d", type: "dim", layer: "0", th: 3, off: [0, 0], ...pairDim({ e, p: m(i) }, { e, p: m(j) }), ...o }; };
test("two sides of a polygon: distance across flats, or the angle", () => {
  const e = poly(8), d = between(e, 1, 5);
  expect(d.kind).toBe("linear"); expect(measured(d)).toBeCloseTo(100 * Math.cos(Math.PI / 8), 6);
  expect(measured(between(e, 0, 1))).toBeCloseTo(135, 6); expect([45, 90, 135]).toContain(Math.round(measured(between(e, 0, 2))));
  expect(pairDim({ e, p: mid(e.pts[0], e.pts[1]) }, { e, p: mid(e.pts[0], e.pts[1]) })).toBeNull();
  for (const plain of [false, true]) {
    let q = plain ? { entities: syncDims([e], [e, d]), settings: {}, features: [] } : edit(sketch(e), (l) => [...l, { ...d, par: { name: "d1", expr: String(measured(d)) } }]);
    if (plain) q = put(q, q.entities[1], 60); else q = edit(q, (l) => l.map((x) => (x.id === "d" ? { ...x, par: { name: "d1", expr: "60" } } : x)));
    expect(regular(one(q)).n).toBe(8); expect(measured(one(q, "d"))).toBeCloseTo(60, 5);
    expect(measured(between(one(q), 1, 5))).toBeCloseTo(60, 5); expect(dist(regular(one(q)).c, [30, 20])).toBeLessThan(1e-5);
  }
});
test("two sides of a turned rectangle, two lines, a side and a circle", () => {
  const e = rect(100, 40, 0.3);
  for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) {
    let q = make(e); q = { ...q, entities: syncDims([e], [e, between(e, 0, 2)]) };
    q = put(q, one(q, "d"), 25); expect(S(one(q))[1]).toBeCloseTo(25, 5); expect(S(one(q))[0]).toBeCloseTo(100, 5);
    const a = { id: "a", type: "line", layer: "0", p1: [0, 0], p2: [80, 30] }, u = norm([80, 30]), b = { id: "b", type: "line", layer: "0", p1: [-u[1] * 20 + 5 * u[0], u[0] * 20 + 5 * u[1]], p2: [-u[1] * 20 + 60 * u[0], u[0] * 20 + 60 * u[1]] };
    const D = { id: "d", type: "dim", layer: "0", th: 3, off: [0, 0], ...pairDim({ e: a, p: [40, 15] }, { e: b, p: b.p1 }) };
    expect(measured(D)).toBeCloseTo(20, 6);
    let z = make(a, b); z = { ...z, entities: syncDims([a, b], [a, b, D]) }; z = put(z, one(z, "d"), 35);
    expect(measured(one(z, "d"))).toBeCloseTo(35, 5); expect(cross(norm(sub(one(z, "a").p2, one(z, "a").p1)), norm(sub(one(z, "b").p2, one(z, "b").p1)))).toBeCloseTo(0, 6);
    const c = { id: "c", type: "circle", layer: "0", c: [30, 90], r: 5 }, F = { id: "d", type: "dim", layer: "0", th: 3, off: [0, 0], ...pairDim({ e: c, p: [35, 90] }, { e: a, p: [40, 15] }) };
    let y = make(a, c); y = { ...y, entities: syncDims([a, c], [a, c, F]) }; y = put(y, one(y, "d"), 40);
    const l = one(y, "a"); expect(Math.abs(cross(norm(sub(l.p2, l.p1)), sub(one(y, "c").c, l.p1)))).toBeCloseTo(40, 5);
  }
});
test("the angle of lines without a common corner can be changed and follows them", () => {
  const a = { id: "a", type: "line", layer: "0", p1: [10, 0], p2: [80, 0] }, b = { id: "b", type: "line", layer: "0", p1: [10, 10], p2: [50, 50] };
  for (const make of [sketch, (...entities) => ({ entities, settings: {}, features: [] })]) {
    let q = make(a, b); q = { ...q, entities: syncDims([a, b], [a, b, { id: "d", type: "dim", layer: "0", th: 3, off: [40, 10], ...pairDim({ e: a, p: [50, 0] }, { e: b, p: [30, 30] }) }]) };
    expect(measured(one(q, "d"))).toBeCloseTo(45, 6);
    q = put(q, one(q, "d"), 30); expect(measured(one(q, "d"))).toBeCloseTo(30, 5);
    const v = (l) => norm(sub(l.p2, l.p1)); expect(Math.abs(Math.asin(cross(v(one(q, "a")), v(one(q, "b")))))).toBeCloseTo(Math.PI / 6, 5);
  }
});
