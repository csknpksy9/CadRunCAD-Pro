import { polySegs, entArea, entLength, transform, mMirror, mRotate, hitDist, hatchLines, dist, samplePts } from "./geom";
import { filletAny, filletPoly, sharedCorner, breakEnt, offsetEnt, explodeEnt, joinEnts, profilesFrom, trimEnt } from "./modify";
import { reversePts } from "./commands2dx";
import { commit, getState, resetDoc, newDoc } from "./store";
import { boundaryAt } from "./modify";
import { toDXF } from "./dxf";

const L = (p1, p2, o) => ({ id: "l" + p1 + p2, type: "line", layer: "0", p1, p2, ...o });
const rect = { id: "r", type: "polyline", layer: "0", closed: true, pts: [[0, 0], [40, 0], [40, 20], [0, 20]] };
const all = new Set([0, 1, 2, 3]);
const rounded = filletPoly(rect, all, 5).ent;
const area = 800 - (4 - Math.PI) * 25, length = 80 + 10 * Math.PI;

test("filleting a rectangle gives exact arcs", () => {
  expect(polySegs(rounded).filter((s) => s.t === "arc").map((s) => s.r)).toEqual([5, 5, 5, 5].map((r) => expect.closeTo(r)));
  expect(entArea(rounded)).toBeCloseTo(area); expect(entLength(rounded)).toBeCloseTo(length);
  expect(filletPoly(rect, all, 15).done).toBe(2); // the short sides have no room for a second one
  expect(filletPoly({ ...rect, pts: [...rect.pts].reverse() }, all, 5).ent.bulges.some((b) => b < 0)).toBe(true);
  const c = filletPoly(rect, new Set([0]), 0, 3); expect(c.ent.pts).toHaveLength(5); expect(entArea(c.ent)).toBeCloseTo(795.5);
  expect(sharedCorner(rect, [39, 0], [40, 2])).toBe(1); expect(sharedCorner(rect, [1, 0], [0, 2])).toBe(0); expect(sharedCorner(rect, [20, 0], [20, 20])).toBeNull();
});
test("arc polylines survive mirror, reverse, explode, join and offset", () => {
  for (const e of [transform(rounded, mMirror([0, 0], [1, 2])), transform(rounded, mRotate([1, 1], 1)), reversePts(rounded), joinEnts(explodeEnt(rounded))[0]]) {
    expect(e.closed).toBe(true); expect(entArea(e)).toBeCloseTo(area); expect(entLength(e)).toBeCloseTo(length);
  }
  expect(entArea(offsetEnt(rounded, 2, [100, 10]))).toBeCloseTo(44 * 24 - (4 - Math.PI) * 49);
  expect(entArea(offsetEnt(reversePts(rounded), 2, [20, 10]))).toBeCloseTo(36 * 16 - (4 - Math.PI) * 9);
  const prof = profilesFrom([rounded]).profiles[0]; expect(prof.segs).toHaveLength(8);
});
test("fillets between lines, circles and arcs are tangent", () => {
  const line = L([-50, 0], [50, 0]), circ = { id: "c", type: "circle", c: [0, 30], r: 20 };
  const [a, b, f] = filletAny(line, [30, 0], circ, [20, 30], 8);
  expect(b).toBe(circ); expect(dist(f.c, circ.c)).toBeCloseTo(28); expect(f.c[1]).toBeCloseTo(8);
  expect(a.p2).toEqual([50, 0]); expect(a.p1[0]).toBeCloseTo(f.c[0]); expect(f.c[0]).toBeGreaterThan(0);
  const arc = { id: "a", type: "arc", c: [0, 0], r: 20, a0: 0, a1: Math.PI };
  const res = filletAny(L([0, -30], [0, 60]), [0, 40], arc, [15, 13], 4);
  expect(dist(res[2].c, [0, 0])).toBeCloseTo(24); expect(res[1].a0).toBe(0);
  expect(filletAny(L([0, 100], [50, 100]), [10, 100], circ, [0, 50], 3)).toBeNull();
});
test("trimming an arc polyline removes only the picked piece", () => {
  const parts = trimEnt(rounded, [40 - 5 + 5 * Math.SQRT1_2, 5 - 5 * Math.SQRT1_2], []);
  expect(parts).toHaveLength(1); expect(parts[0].closed).toBe(false);
  expect(polySegs(parts[0]).filter((s) => s.t === "arc")).toHaveLength(3); expect(entLength(parts[0])).toBeCloseTo(length - 2.5 * Math.PI);
  expect(hitDist(rounded, [0, 0])).toBeCloseTo(5 * Math.SQRT2 - 5);
});
test("DXF keeps polyline arcs as bulges", () => {
  const { dxf } = toDXF({ layers: newDoc().layers, blocks: {}, entities: [rounded] });
  expect(dxf.match(/\n42\n0\.41421356\n/g)).toHaveLength(4);
});
test("a hatch follows its boundary", () => {
  resetDoc(newDoc());
  commit((d) => ({ ...d, entities: [rect, { id: "c", type: "circle", layer: "0", c: [20, 10], r: 4 }] }));
  const b = boundaryAt([5, 5], getState().doc.entities);
  expect(b.ids).toEqual(["r", "c"]);
  commit((d) => ({ ...d, entities: [...d.entities, { id: "h", type: "hatch", layer: "0", pattern: "ANSI32", scale: 2, loops: b.loops, bnd: b.ids, seed: [5, 5] }] }));
  const h = () => getState().doc.entities.find((e) => e.id === "h"), w = () => Math.max(...h().loops[0].map((p) => p[0]));
  expect(w()).toBe(40); expect(hatchLines(h()).length).toBeGreaterThan(20);
  const edit = (f) => commit((d) => ({ ...d, entities: d.entities.map((e) => (e.type === "hatch" ? e : f(e))) }));
  edit((e) => (e.id === "r" ? { ...e, pts: [[0, 0], [60, 0], [60, 20], [0, 20]] } : e)); expect(w()).toBe(60); expect(h().loops).toHaveLength(2);
  edit((e) => transform(e, [1, 0, 0, 1, 100, 0])); expect(w()).toBe(160);
  commit((d) => ({ ...d, entities: d.entities.map((e) => transform(e, [1, 0, 0, 1, 10, 0])) })); expect(w()).toBe(170);
  commit((d) => ({ ...d, entities: d.entities.filter((e) => e.id !== "r") })); expect(h().loops).toHaveLength(2); expect(h().bnd).toBeUndefined();
});
test("lines that cross enclose an area without being trimmed first", () => {
  const cross = [L([-10, 0], [70, 0]), L([60, -10], [60, 50]), L([70, 40], [-10, 40]), L([0, 50], [0, -10])], b = boundaryAt([20, 20], cross);
  expect(b.loops).toHaveLength(1); expect(b.ids).toHaveLength(4); expect(entArea({ type: "polyline", closed: true, pts: b.loops[0].slice(0, -1) })).toBeCloseTo(2400);
  expect(boundaryAt([65, 20], cross)).toBeNull();
  const c = (id, x, r) => ({ id, type: "circle", layer: "0", c: [x, 10], r });
  expect(boundaryAt([2, 2], [rect, c("a", 15, 5), c("b", 20, 5), c("d", 32, 2), c("e", 32, 1)]).loops).toHaveLength(3);
});
test("trimming and breaking keep a polyline whole and turn curves into polylines", () => {
  const cut = [L([10, -50], [10, 50]), L([30, -50], [30, 50])], open = (e) => e.map((x) => [x.type, !!x.closed]);
  const t = trimEnt(rect, [20, 0], [...cut, rect]); expect(open(t)).toEqual([["polyline", false]]); expect(entLength(t[0])).toBeCloseTo(100);
  const e = { id: "e", type: "ellipse", layer: "0", c: [20, 0], rx: 20, ry: 5, rot: 0 }, r = trimEnt(e, [20, 5], [...cut, e]);
  expect(r).toHaveLength(1); expect(r[0].type).toBe("ellipse"); expect(samplePts(r[0]).every((p) => p[1] < 5)).toBe(true);
  expect(trimEnt({ id: "x", type: "xline", layer: "0", p: [0, 5], dir: [1, 0] }, [20, 5], cut).map((q) => Math.round(q.p[0] * 1e6) / 1e6).sort()).toEqual([10, 30]);
  const b = breakEnt(rect, [10, 0], [30, 0]); expect(b).toHaveLength(1); expect(entLength(b[0])).toBeCloseTo(100);
});
