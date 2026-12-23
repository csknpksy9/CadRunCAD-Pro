import { automatic, find, kindFor, measure } from "./pmi";

// A block 100 x 60 x 20 without triangles worth drawing: two per side
const box = () => {
  const [X, Y, Z] = [100, 60, 20], P = [[0, 0, 0], [X, 0, 0], [X, Y, 0], [0, Y, 0], [0, 0, Z], [X, 0, Z], [X, Y, Z], [0, Y, Z]];
  const S = [["b", [0, 3, 2, 1], [0, 0, -1]], ["t", [4, 5, 6, 7], [0, 0, 1]], ["s", [0, 1, 5, 4], [0, -1, 0]], ["e", [1, 2, 6, 5], [1, 0, 0]], ["n", [2, 3, 7, 6], [0, 1, 0]], ["w", [3, 0, 4, 7], [-1, 0, 0]]];
  const faces = [], indices = [];
  for (const [f, q, n] of S) { faces.push({ f, i: 0, n: 1, t: "plane", s: indices.length, c: 6, p: [0, 1, 2].map((i) => q.reduce((a, k) => a + P[k][i] / 4, 0)), fr: { o: P[q[0]], n } }); indices.push(q[0], q[1], q[2], q[0], q[2], q[3]); }
  const edge = (e, a, b, i) => ({ e, i: 0, n: 1, s: i, c: 1, t: "line", l: Math.hypot(...a.map((v, k) => v - b[k])), p: a.map((v, k) => (v + b[k]) / 2), ax: { o: a, n: b.map((v, k) => (v - a[k]) / Math.hypot(...a.map((x, j) => x - b[j]))) } });
  return { id: "k", bbox: [0, 0, 0, X, Y, Z], positions: P.flat(), normals: P.flat(), indices, faces, edges: [...P[4], ...P[5]], edgeGroups: [edge(["s", "t"], P[4], P[5], 0)] };
};
const ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] });

test("sizes between faces, along edges and around corners", () => {
  const B = [box()], q = (...L) => L.map((f) => find(B, ref(f)));
  expect(measure("dist", q("e", "w"), [50, -20, 20]).v).toBeCloseTo(100);
  expect(measure("dist", q("e", "n"), [50, -20, 20]).error).toMatch(/paralel değil/);
  expect(kindFor(q("e", "n")).k).toBe("angle");
  expect(measure("angle", q("e", "n"), [80, 40, 20]).v).toBeCloseTo(90);
  const e = find(B, { e: ["s", "t"], i: 0, n: 1, p: [50, 0, 20] });
  expect(measure("dist", [e], [50, -20, 20]).v).toBeCloseTo(100);
  expect(find(B, ref("gone"))).toBeNull();
  expect(measure("dist", [e, null], [0, 0, 0]).error).toBeTruthy();
});
test("a block gets three datums and its outer sizes", () => {
  const L = automatic(box());
  expect(L.filter((e) => e.k === "datum").map((e) => [e.letter, e.refs[0].f])).toEqual([["A", "t"], ["B", "s"], ["C", "w"]]);
  expect(L.filter((e) => e.k === "dist").map((e) => e.v).sort((a, b) => a - b)).toEqual([20, 60, 100]);
});
