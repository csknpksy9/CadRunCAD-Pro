import { ONE, dot3, errorOf, freedoms, inverse, kindsFor, matesOf, motion, moveBy, mirrored, mul, placesOf, proposal, pullTo, reflection, solveMates, turnBy, withPlaces } from "./mates";
import { countParts } from "./parts";

const comp = (id, m = ONE, more = {}) => ({ id, type: "component", name: id, params: { part: "p", m, ...more } });
const mate = (id, k, more = {}) => ({ id, type: "mate", name: id, params: { k, ...more } });
const plane = (c, p, n) => ({ c, t: "plane", p, n }), axis = (c, p, d, r = 5) => ({ c, t: "axis", p, d, r }), point = (c, p, r) => ({ c, t: "point", p, r });
const doc = (...features) => ({ entities: [], features, params: [] });
const at = (x, y, z) => motion([0, 0, 0], [0, 0, 0], [x, y, z]);
const put = (d, geo) => { const r = solveMates(d, geo); return { ...r, doc: withPlaces(d, r.moved) }; };
const good = (d, geo) => matesOf(d, geo).every((q) => errorOf(q, placesOf(d)) < 1e-5);
const mOf = (d, id) => d.features.find((f) => f.id === id).params.m;
const rigid = (m) => { const x = [m[0], m[4], m[8]], y = [m[1], m[5], m[9]]; return Math.abs(dot3(x, x) - 1) < 1e-9 && Math.abs(dot3(x, y)) < 1e-9; };

const TOP = [0, 0, 1], DOWN = [0, 0, -1];
const pinInHole = (m, flip = 0) => [doc(comp("plate", ONE, { fixed: 1 }), comp("pin", m), mate("c", "concentric", { flip }), mate("f", "coincident", { flip: 1 })), { c: [axis("pin", [0, 0, 0], TOP), axis("plate", [10, 20, 0], TOP)], f: [plane("pin", [0, 0, 0], DOWN), plane("plate", [0, 0, 8], TOP)] }];

test("matrices", () => {
  const m = mul(motion([0.3, -0.5, 0.9], [1, 2, 3], [4, 5, 6]), at(7, 8, 9)), p = [3, -2, 5];
  moveBy(inverse(m), moveBy(m, p)).forEach((v, i) => expect(v).toBeCloseTo(p[i], 10));
  moveBy(motion([0, 0, Math.PI / 2]), [1, 0, 0]).forEach((v, i) => expect(v).toBeCloseTo([0, 1, 0][i], 12));
});

test("a pin goes into its hole from anywhere, also from upside down", () => {
  for (const start of [at(50, 0, 40), mul(at(-30, 5, 9), motion([1, 2, 0.5])), motion([Math.PI, 0, 0]), motion([Math.PI / 2, 0, 0])]) {
    const [d, geo] = pinInHole(start), r = put(d, geo);
    expect(r.bad).toEqual([]);
    expect(good(r.doc, geo)).toBe(true);
    const m = mOf(r.doc, "pin");
    expect(rigid(m)).toBe(true);
    [10, 20, 8].forEach((v, i) => expect(moveBy(m, [0, 0, 0])[i]).toBeCloseTo(v, 5));
    expect(turnBy(m, TOP)[2]).toBeCloseTo(1, 6);
    expect(mOf(r.doc, "plate")).toBe(ONE);
    expect(freedoms(r.doc, geo).get("pin")).toBe(1); // it can still turn
    expect(solveMates(r.doc, geo).moved.size).toBe(0);
  }
});

test("distance, angle, tangent, parallel, lock", () => {
  const base = comp("a", ONE, { fixed: 1 }), b = comp("b", mul(at(30, 10, 5), motion([0.2, 0.1, 0.4])));
  const one = (k, more, geo) => { const d = doc(base, b, mate("m", k, more)), r = put(d, { m: geo }); expect(r.bad).toEqual([]); expect(good(r.doc, { m: geo })).toBe(true); return mOf(r.doc, "b"); };
  expect(moveBy(one("distance", { d: 12.5, flip: 1 }, [plane("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], DOWN)]), [0, 0, 0])[2]).toBeCloseTo(12.5, 6);
  expect(turnBy(one("angle", { angle: 30 }, [plane("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], TOP)]), TOP)[2]).toBeCloseTo(Math.cos(Math.PI / 6), 6);
  expect(moveBy(one("tangent", {}, [axis("b", [0, 0, 0], [1, 0, 0], 7), plane("a", [0, 0, 0], TOP)]), [0, 0, 0])[2]).toBeCloseTo(7, 6);
  const m = one("tangent", {}, [axis("b", [0, 0, 0], TOP, 7), axis("a", [0, 0, 0], TOP, 3)]);
  expect(Math.hypot(...moveBy(m, [0, 0, 0]).slice(0, 2))).toBeCloseTo(10, 5);
  expect(moveBy(one("tangent", {}, [point("b", [0, 0, 0], 4), plane("a", [0, 0, 0], TOP)]), [0, 0, 0])[2]).toBeCloseTo(4, 6);
  one("perpendicular", {}, [axis("b", [0, 0, 0], TOP), axis("a", [0, 0, 0], TOP)]);
  one("distance", { d: 9 }, [axis("b", [0, 0, 0], TOP), axis("a", [0, 0, 0], TOP)]);
});

test("a size may be a formula, and a size that can not be is told", () => {
  const geo = { m: [plane("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], DOWN)], n: [plane("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], DOWN)] };
  const d = { ...doc(comp("a", ONE, { fixed: 1 }), comp("b"), mate("m", "distance", { d: "=gap*2", flip: 1 })), params: [{ name: "gap", expr: "4" }] };
  expect(moveBy(mOf(put(d, geo).doc, "b"), [0, 0, 0])[2]).toBeCloseTo(8, 6);
  const no = { ...d, features: [...d.features, mate("n", "distance", { d: 3, flip: 1 })] }, r = solveMates(no, geo);
  expect(r.bad).toEqual(["n"]);
  expect(r.moved.size).toBe(0);
});

test("a chain of parts, each with its own freedom", () => {
  const n = 12, F = [comp("k0", ONE, { fixed: 1 })], geo = {};
  for (let i = 1; i < n; i++) {
    F.push(comp(`k${i}`, mul(at(i * 37, i * 11, -i * 5), motion([i * 0.3, 0.2, i * 0.1]))), mate(`c${i}`, "concentric"), mate(`f${i}`, "coincident", { flip: 1 }));
    geo[`c${i}`] = [axis(`k${i}`, [0, 0, 0], TOP), axis(`k${i - 1}`, [40, 0, 0], TOP)];
    geo[`f${i}`] = [plane(`k${i}`, [0, 0, 0], DOWN), plane(`k${i - 1}`, [0, 0, 5], TOP)];
  }
  const t = Date.now(), d = doc(...F), r = put(d, geo);
  expect(r.bad).toEqual([]);
  expect(good(r.doc, geo)).toBe(true);
  expect(Date.now() - t).toBeLessThan(6000);
  expect(freedoms(r.doc, geo).get("k1")).toBe(1);
});

test("pulling a hinged part turns it", () => {
  const [d0, geo] = pinInHole(at(0, 0, 0)), d = put(d0, geo).doc, p = [30, 0, 0], m0 = mOf(d, "pin"), from = moveBy(m0, p), to = [from[0] - 20, from[1] + 25, 30];
  let m = m0, d1 = d;
  for (let i = 0; i < 5; i++) { const q = pullTo(d1, geo, { c: "pin", p, to }); d1 = withPlaces(d1, q); m = mOf(d1, "pin"); }
  expect(good(d1, geo)).toBe(true);
  const now = moveBy(m, p), a = [to[0] - 10, to[1] - 20], l = Math.hypot(...a);
  expect(now[0]).toBeCloseTo(10 + (a[0] / l) * 30, 1);
  expect(now[1]).toBeCloseTo(20 + (a[1] / l) * 30, 1);
  const free = doc(comp("x")), q = pullTo(free, {}, { c: "x", p: [0, 0, 0], to: [1, 2, 3] });
  expect(moveBy(q.get("x"), [0, 0, 0])).toEqual([1, 2, 3]);
  expect(pullTo(doc(comp("x", ONE, { fixed: 1 })), {}, { c: "x", p: [0, 0, 0], to: [1, 2, 3] }).size).toBe(0);
});

test("a four bar linkage stays closed while it is pulled", () => {
  const bar = (id, len) => ({ a: (z) => axis(id, [0, 0, z], TOP, 0), b: (z) => axis(id, [len, 0, z], TOP, 0) });
  const g = bar("g", 100), c = bar("c", 30), l = bar("l", 90), r = bar("r", 60), flat = (x, y) => [plane(x, [0, 0, 0], TOP), plane(y, [0, 0, 0], TOP)];
  const geo = { a: [c.a(0), g.a(0)], b: [l.a(0), c.b(0)], e: [r.b(0), l.b(0)], h: [r.a(0), g.b(0)], p1: flat("c", "g"), p2: flat("l", "g"), p3: flat("r", "g") };
  const d = doc(comp("g", ONE, { fixed: 1 }), comp("c", motion([0, 0, 1])), comp("l", at(20, 30, 0)), comp("r", mul(at(100, 0, 0), motion([0, 0, 2]))), ...["a", "b", "e", "h"].map((k) => mate(k, "concentric")), ...["p1", "p2", "p3"].map((k) => mate(k, "coincident")));
  const s = put(d, geo);
  expect(s.bad).toEqual([]);
  expect(good(s.doc, geo)).toBe(true);
  expect(freedoms(s.doc, geo).get("c")).toBe(1);
  let e = s.doc;
  for (let i = 1; i <= 8; i++) { const a = 1 + i * 0.4; e = withPlaces(e, pullTo(e, geo, { c: "c", p: [30, 0, 0], to: [30 * Math.cos(a), 30 * Math.sin(a), 0] })); expect(good(e, geo)).toBe(true); }
  expect(Math.atan2(mOf(e, "c")[4], mOf(e, "c")[0])).toBeCloseTo(1 + 3.2 - 2 * Math.PI, 1);
});

test("what is offered for two picked things", () => {
  expect(kindsFor(plane("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], TOP))[0]).toBe("coincident");
  expect(kindsFor(axis("a", [0, 0, 0], TOP), axis("b", [0, 0, 0], TOP))[0]).toBe("concentric");
  expect(kindsFor(axis("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], TOP))[0]).toBe("tangent");
  const P = placesOf(doc(comp("a"), comp("b", at(0, 0, 14)))), g = [plane("a", [0, 0, 0], TOP), plane("b", [0, 0, 0], DOWN)];
  expect(proposal("coincident", g, P)).toEqual({ flip: 1 });
  expect(proposal("distance", g, P)).toEqual({ flip: 1, d: 14 });
  const { rel } = proposal("lock", g, P), geo = { m: g }, d = doc(comp("a", mul(at(1, 2, 3), motion([0.4, 0, 0])), { fixed: 1 }), comp("b"), mate("m", "lock", { rel })), r = put(d, geo);
  expect(r.bad).toEqual([]);
  moveBy(mOf(r.doc, "b"), [0, 0, 0]).forEach((v, i) => expect(v).toBeCloseTo(moveBy(mOf(r.doc, "a"), [0, 0, 14])[i], 5));
});

test("a mirrored component stays mirrored while mates move it", () => {
  const m = mul([1, 0, 0, 7, 0, 1, 0, 3, 0, 0, 1, 2], reflection([10, 0, 0], [1, 0, 0])), doc = { entities: [], features: [{ id: "a", type: "component", params: { part: "p", m } }, { id: "q", type: "mate", params: { k: "coincident" } }] };
  expect(mirrored(m)).toBe(true);
  const { moved, bad } = solveMates(doc, { q: [{ c: "a", t: "point", p: [1, 2, 3], r: 0 }, { c: null, t: "point", p: [50, 60, 70], r: 0 }] });
  expect(bad).toEqual([]);
  expect(mirrored(moved.get("a"))).toBe(true);
  moveBy(moved.get("a"), [1, 2, 3]).forEach((v, i) => expect(v).toBeCloseTo([50, 60, 70][i], 5));
});
test("the other hand is counted by itself", () => {
  const c = (id, m) => ({ id, type: "component", params: { part: "p", m } }), I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], doc = { features: [c("a", I), c("b", I), c("d", reflection([0, 0, 0], [0, 1, 0]))], parts: { p: { features: [{ id: "x", type: "box", params: {} }] } } };
  expect(countParts(doc)).toEqual([{ id: "p", n: 2 }, { id: "p", n: 1, flip: true }]);
});
