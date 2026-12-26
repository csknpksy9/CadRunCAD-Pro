// Constraints: what is tied together stays so after an edit, a new value or a copy
import { syncCons, makeCon, addCons, detect, valuesOf, driveTied, pointOf } from "./constrain";
import { syncDims } from "./assoc";
import { filletPoly } from "./modify";
import { transform, mTranslate, dist, sub, cross, dot, polar, polySegs, uid } from "./geom";

const L = (id, p1, p2) => ({ id, type: "line", layer: "0", p1, p2 }), PL = (id, pts, closed = true) => ({ id, type: "polyline", layer: "0", pts, closed }), C = (id, c, r) => ({ id, type: "circle", layer: "0", c, r });
const D = (entities, cons = [], o = {}) => ({ entities, cons, settings: {}, ...o });
const get = (d, id) => d.entities.find((e) => e.id === id);
const tie = (d, k, a, o) => { const c = makeCon(k, a, d.entities, o); if (typeof c === "string") throw new Error(c); const r = addCons(d, [c], undefined, new Set([a[0][0]])); if (r.error) throw new Error(r.error); return r.doc; };
const edit = (d, id, patch, cmd) => { const r = syncCons(d, { ...d, entities: d.entities.map((e) => (e.id === id ? { ...e, ...patch } : e)) }, cmd); if (r.error) throw new Error(r.error); return r.doc; };
const near = (a, b, p = 6) => { if (Array.isArray(b)) b.forEach((x, i) => near(a[i], x, p)); else expect(a).toBeCloseTo(b, p); };
const v = (e) => sub(e.p2, e.p1);

test("parallel, perpendicular, equal: the first object stays, the other follows", () => {
  const d = D([L("a", [0, 0], [100, 0]), L("b", [0, 50], [80, 70])]);
  const p = tie(d, "par", [["a", "e"], ["b", "e"]]); near(cross(v(get(p, "b")), [1, 0]), 0); near(get(p, "a").p2, [100, 0]);
  const q = tie(d, "perp", [["a", "e"], ["b", "e"]]); near(dot(v(get(q, "b")), [1, 0]), 0, 5);
  const e = tie(p, "eq", [["a", "e"], ["b", "e"]]); near(dist(get(e, "b").p1, get(e, "b").p2), 100);
  const m = edit(e, "a", { p2: [100, 40] }); near(get(m, "a").p2, [100, 40]); near(cross(v(get(m, "a")), v(get(m, "b"))), 0, 4); near(dist(get(m, "b").p1, get(m, "b").p2), Math.hypot(100, 40));
});
test("four lines found by AUTOCONSTRAIN stay a rectangle", () => {
  const P = [[0, 0], [100, 0], [100, 50], [0, 50]], E = P.map((p, i) => L(`l${i}`, p, P[(i + 1) % 4])), c = detect(E, E);
  expect(c.map((o) => o.k).sort().join()).toBe("coin,coin,coin,coin,hor,hor,ver,ver");
  const m = edit(D(E, c), "l0", { p2: [130, -10] });
  near(get(m, "l0").p2, [130, -10]); near(get(m, "l0").p1[1], -10); near(get(m, "l1").p2[0], 130); near(get(m, "l3").p2, get(m, "l0").p1);
});
test("tangent, concentric, point on a line, fixed", () => {
  const d = D([L("a", [0, 0], [100, 0]), C("c", [50, 30], 20)]), t = tie(d, "tan", [["a", "e"], ["c", "e"]]); near(get(t, "c").c[1], 20); near(get(t, "c").r, 20);
  const m = edit(t, "a", { p1: [0, 10], p2: [100, 10] }); near(get(m, "c").c[1], 30); near(get(m, "c").r, 20);
  const big = edit(t, "c", { r: 35 }), c = get(big, "c"), a = get(big, "a"); near(c.r, 35); near(Math.abs(cross(v(a), sub(c.c, a.p1))) / dist(a.p1, a.p2), 35);
  const k = tie(D([C("a", [0, 0], 10), C("b", [30, 5], 20)]), "conc", [["a", "e"], ["b", "e"]]); near(get(k, "b").c, [0, 0]);
  const o = tie(D([L("a", [0, 0], [100, 0]), L("b", [50, 40], [60, 5])]), "coin", [["b", "p2"], ["a", "e"]]); near(cross(v(get(o, "a")), sub(get(o, "b").p2, get(o, "a").p1)), 0, 5);
  const f = tie(D([L("a", [0, 0], [100, 0])]), "fix", [["a", "p1"]]), g = edit(f, "a", { p1: [5, 5], p2: [105, 5] }); near(get(g, "a").p1, [0, 0]); near(get(g, "a").p2, [105, 5]);
});
test("symmetric, collinear, horizontal between points, smooth", () => {
  const s = tie(D([C("a", [-30, 5], 10), C("b", [25, 0], 8), L("x", [0, -50], [0, 50])]), "sym", [["a", "e"], ["b", "e"], ["x", "e"]]), A = get(s, "a"), B = get(s, "b"); near(A.r, B.r);
  const X = get(s, "x"), m = [(A.c[0] + B.c[0]) / 2, (A.c[1] + B.c[1]) / 2]; near(cross(v(X), sub(m, X.p1)), 0, 4); near(dot(v(X), sub(A.c, B.c)), 0, 4);
  const c = tie(D([L("a", [0, 0], [10, 0]), L("b", [20, 3], [40, 5])]), "coll", [["a", "e"], ["b", "e"]]); near([get(c, "b").p1[1], get(c, "b").p2[1]], [0, 0]);
  const h = tie(D([C("a", [0, 0], 5), C("b", [30, 4], 5)]), "hor", [["a", "c"], ["b", "c"]]); near(get(h, "b").c[1], 0);
  const sp = { id: "s", type: "spline", layer: "0", pts: [[0, 0], [20, 15], [40, -5], [60, 10]] }, z = tie(D([sp, { id: "r", type: "arc", layer: "0", c: [60, 40], r: 30, a0: -Math.PI / 2, a1: 0 }]), "smooth", [["s", "e"], ["r", "e"]]);
  near(pointOf(get(z, "s"), "b"), pointOf(get(z, "r"), "a"), 5);
  expect(get(z, "s").cv).toBeTruthy();
});
test("tangent arcs joined at their ends", () => {
  const d = D([L("a", [0, 0], [50, 0]), { id: "r", type: "arc", layer: "0", c: [50, 20], r: 20, a0: -Math.PI / 2, a1: 0 }]), c = detect(d.entities, d.entities);
  expect(c.map((o) => o.k).sort().join()).toBe("coin,hor,tan");
  const m = edit({ ...d, cons: c }, "a", { p2: [60, 0] }), r = get(m, "r"); near(pointOf(r, "a"), get(m, "a").p2); near(r.c[0], get(m, "a").p2[0]);
});
test("a dimension holds its value, formulas follow, contradictions are refused", () => {
  const dim = (id, p1, p2, par, o) => ({ id, type: "dim", layer: "0", kind: "linear", rotated: "h", p1, p2, off: [50, -20], par, ...o });
  const E = [PL("a", [[0, 0], [100, 0], [100, 50], [0, 50]]), dim("d", [0, 0], [100, 0], { name: "d1", expr: "100" }), dim("e", [100, 0], [100, 50], { name: "d2", expr: "d1/2" }, { rotated: "v", off: [130, 25] })], d = D(E);
  near(valuesOf(d).d2, 50);
  const w = edit(d, "d", { par: { name: "d1", expr: "140" } }); near(get(w, "a").pts, [[0, 0], [140, 0], [140, 70], [0, 70]]);
  const g = edit(d, "a", { pts: [[0, 0], [130, 0], [130, 50], [0, 50]] }), P = get(g, "a").pts; near(P[1][0] - P[0][0], 100);
  expect(syncCons(d, { ...d, entities: E.map((e) => (e.id === "d" ? { ...e, par: { name: "d1", expr: "d2*3" } } : e)) }).error).toBeTruthy();
  const gone = syncCons(d, { ...d, entities: E.filter((e) => e.id !== "d") }).doc; expect(get(gone, "e").par.expr).toBe("100/2");
});
test("a new value on a drawing with constraints takes the tied objects along", () => {
  const d = D([C("a", [0, 0], 10), C("b", [50, 0], 10)], [{ id: "k", k: "eq", a: [["a", "e"], ["b", "e"]] }]), r = driveTied({ type: "dim", kind: "radius", c: [0, 0], r: 10, off: [5, 5], ref: { src: "a" } }, 17, d.entities, d);
  near(r.map.get("a").r, 17); near(r.map.get("b").r, 17);
});
test("copies keep relations, erasing drops them, cutting keeps what still holds", () => {
  const d = D([L("a", [0, 0], [100, 0]), L("b", [0, 20], [100, 20])], [{ id: "k", k: "par", a: [["a", "e"], ["b", "e"]] }]);
  const c = syncCons(d, { ...d, entities: [...d.entities, ...d.entities.map((e) => ({ ...transform(e, mTranslate(0, 90)), id: `${e.id}2` }))] }).doc; expect(c.cons.length).toBe(2); expect(c.cons[1].a).toEqual([["a2", "e"], ["b2", "e"]]);
  expect(syncCons(c, { ...c, entities: c.entities.slice(1) }).doc.cons.length).toBe(1);
  const s = D([L("a", [0, 0], [100, 0]), L("b", [100, 0], [100, 50])], [{ id: "k", k: "coin", a: [["a", "p2"], ["b", "p1"]] }, { id: "q", k: "perp", a: [["a", "e"], ["b", "e"]] }]);
  const t = edit(s, "a", { p2: [70, 0] }, "TRIM"); expect(t.cons.map((o) => o.k)).toEqual(["perp"]); near(get(t, "a").p2, [70, 0]); near(get(t, "b").p1, [100, 0]);
});
test("random shapes stay consistent after random moves", () => {
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let n = 0; n < 25; n++) {
    const N = 3 + Math.floor(rnd() * 5), P = Array.from({ length: N }, (_, i) => polar([0, 0], 40 + rnd() * 40, (i * 2 * Math.PI) / N + rnd() * 0.4)), E = P.map((p, i) => L(`l${i}`, p, P[(i + 1) % N])), d = D(E, detect(E, E));
    const i = Math.floor(rnd() * N), q = [P[i][0] + rnd() * 20 - 10, P[i][1] + rnd() * 20 - 10], m = edit(d, `l${i}`, { p1: q });
    near(get(m, `l${i}`).p1, q); m.entities.forEach((e, j) => near(e.p2, m.entities[(j + 1) % N].p1));
  }
  expect(uid("k")).toBeTruthy();
});
describe("rounding corners of an outline with sizes", () => {
  const dim = (id, p1, p2, par, o) => ({ id, type: "dim", layer: "0", kind: "linear", rotated: "h", p1, p2, off: [60, -20], par, ...o });
  const E = [{ id: "o", type: "point", layer: "0", p: [0, 0], org: true }, PL("a", [[0, 0], [120, 0], [120, 80], [0, 80]]), dim("d", [0, 0], [120, 0], { name: "d1", expr: "120" }), dim("e", [120, 0], [120, 80], { name: "d2", expr: "80" }, { rotated: "v", off: [140, 40] }), dim("m", [0, 80], [120, 80], undefined, { off: [60, 100] })];
  const start = () => { const r = syncCons({ entities: [], cons: [], settings: {}, space: { kind: "sketch", id: "s" } }, { entities: E, cons: [{ id: "f", k: "fix", a: [["o", "p"]], v: [0, 0] }], settings: {}, space: { kind: "sketch", id: "s" } }).doc; return { ...r, entities: syncDims(E, r.entities) }; };
  const step = (d, f, cmd) => { const n = { ...d, entities: d.entities.map(f) }, r = syncCons(d, n, cmd); if (r.error) throw new Error(r.error); return { ...r.doc, entities: syncDims(d.entities, r.doc.entities) }; };
  const box = (e) => { const S = polySegs(e).filter((s) => s.t === "line").flatMap((s) => [s.p1, s.p2]), x = S.map((p) => p[0]), y = S.map((p) => p[1]); return [Math.min(...x), Math.min(...y), Math.max(...x), Math.max(...y)]; };
  for (const [name, corners, r, ch, reg] of [["all rounded", [0, 1, 2, 3], 10, 0, "c"], ["all cut", [0, 1, 2, 3], 0, 10, "c"], ["one rounded", [0], 10, 0], ["another cut", [2], 0, 10]]) test(name, () => {
    const d = start(), want = { ...filletPoly(get(d, "a"), new Set(corners), r, ch).ent, ...(reg ? { reg } : {}) };
    const f = step(d, (e) => (e.id === "a" ? want : e), r ? "FILLET" : "CHAMFER");
    near(get(f, "a").pts, want.pts); near(get(f, "a").bulges, want.bulges);
    near([get(f, "d").p1, get(f, "d").p2, get(f, "m").p1, get(f, "m").p2], [[0, 0], [120, 0], [0, 80], [120, 80]]);
    // the sizes still hold the outer edges, and the corners keep their form
    const g = step(f, (e) => (e.id === "d" ? { ...e, par: { name: "d1", expr: "150" } } : e.id === "e" ? { ...e, par: { name: "d2", expr: "60" } } : e)), G = get(g, "a");
    near(box(G), [0, 0, 150, 60], 4); near([get(g, "d").p2, get(g, "m").p2], [[150, 0], [150, 60]], 4);
    polySegs(G).forEach((s) => { if (s.t === "arc") expect(s.r).toBeCloseTo(10, 3); else if (ch && Math.abs(s.p1[0] - s.p2[0]) > 1e-3 && Math.abs(s.p1[1] - s.p2[1]) > 1e-3) near([Math.abs(s.p1[0] - s.p2[0]), Math.abs(s.p1[1] - s.p2[1])], [10, 10], 3); });
    // rounding one more corner afterwards leaves everything where it is
    if (corners.length === 1) { const i = G.pts.findIndex((p) => dist(p, [150, 0]) < 1e-3), h = filletPoly(G, new Set([i]), 5, 0).ent, k = step(g, (e) => (e.id === "a" ? h : e), "FILLET"); near(get(k, "a").pts, h.pts, 4); near(get(k, "d").p2, [150, 0], 4); }
  });
});
