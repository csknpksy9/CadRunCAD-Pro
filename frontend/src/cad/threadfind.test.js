import { threadFinder } from "./threadfind";
import { threadOf } from "./threads";

// Round walls along Z as the server would send them: [name, radius, place, hole or shaft]
function body(walls) {
  const positions = [], normals = [], indices = [], faces = [], N = 24;
  for (const [f, r, [x, y], inner] of walls) {
    const s = indices.length, at = positions.length / 3, w = inner ? -1 : 1;
    for (const z of [0, 20]) for (let i = 0; i < N; i++) { const a = (i * 2 * Math.PI) / N; positions.push(x + r * Math.cos(a), y + r * Math.sin(a), z); normals.push(w * Math.cos(a), w * Math.sin(a), 0); }
    for (let i = 0; i < N; i++) { const j = (i + 1) % N; indices.push(at + i, at + j, at + N + j, at + i, at + N + j, at + N + i); }
    faces.push({ f, i: 0, n: 1, t: "cylinder", r, p: [x + r, y, 10], ax: { o: [x, y, 0], n: [0, 0, 1] }, s, c: indices.length - s });
  }
  return { id: "b", positions, normals, indices, faces, edges: [], edgeGroups: [] };
}
const doc = { features: [{ id: "b", type: "imported", name: "Parça", params: {} }] };

test("a bare hole of 15.25 is proposed as G 3/8, and nothing is written before somebody picks it", () => {
  const b = body([["b/1", 7.625, [0, 0], true], ["b/2", 7.625, [40, 0], true], ["b/3", 3.4, [80, 0], true]]), R = threadFinder(b, doc, []), g = R.find((q) => q.d === 15.25);
  expect(R).toHaveLength(2); expect(g).toMatchObject({ what: "Diş", inner: true, sure: true }); expect(g.faces.map((f) => f.f)).toEqual(["b/1", "b/2"]);
  expect(g.choices[0]).toMatchObject({ label: "G 3/8", why: expect.stringContaining("matkap") }); expect(R.find((q) => q.d === 6.8).choices[0].label).toBe("M8");
  expect(doc.features).toHaveLength(1); const next = g.choices[0].apply(doc); expect(next.features.slice(1).map((f) => [f.type, f.name, f.params.size, f.params.face.f, f.params.real])).toEqual([["thread", "Diş1", "G 3/8", "b/1", 0], ["thread", "Diş2", "G 3/8", "b/2", 0]]);
});
test("a size that fits several threads offers them all, a whole one is marked as less sure", () => {
  const [q] = threadFinder(body([["b/1", 4.25, [0, 0], true]]), doc, []); expect(q.choices.map((c) => c.label)).toEqual(expect.arrayContaining(["M10", "3/8-24 UNF"])); expect(q.choices[0].label).toBe("M10");
  const [w] = threadFinder(body([["b/1", 5, [0, 0], true]]), doc, []); expect(w.sure).toBe(false);
});
test("threads outside are found by the outer diameter", () => {
  const [q] = threadFinder(body([["b/1", 16.662 / 2, [0, 0], false]]), doc, []); expect(q).toMatchObject({ inner: false, sure: true }); expect(q.choices.map((c) => c.label).slice(0, 2)).toEqual(["G 3/8", "R 3/8"]);
});
test("a shaft of a plain size is offered but not ticked", () => {
  for (const r of [12.7, 10.2]) expect(threadFinder(body([["b/1", r, [0, 0], false]]), doc, [])[0]).toMatchObject({ sure: false, maybe: true });
});
test("every standard thread is among the proposals for its own drill and its own outer diameter", async () => {
  const { THREADS, sizesOf, matching } = await import("./threads"); const inner = new Set(THREADS.filter((t) => sizesOf(t.f, true).includes(t))), miss = [];
  for (const t of THREADS) { if (inner.has(t) && !matching(t.drill, true).includes(t)) miss.push(`${t.n} in`); if (sizesOf(t.f, false).includes(t) && !matching(t.d, false).includes(t)) miss.push(`${t.n} out`); }
  expect(miss).toEqual([]);
});
test("holes with a thread, a fit or a component of an assembly are left alone", () => {
  const b = body([["b/1", 7.625, [0, 0], true]]), t = threadOf("G 3/8"); expect(threadFinder(b, doc, [{ body: "b", r: t.drill / 2, o: [0, 0, 20], dir: [0, 0, -1] }])).toEqual([]);
  expect(threadFinder(b, { ...doc, pmi: [{ k: "dia", tol: { t: "fit", code: "H7" }, refs: [{ f: "b/1" }] }] }, [])).toEqual([]);
  expect(threadFinder(b, { features: [{ id: "b", type: "component", params: {} }] }, [])).toEqual([]);
});
test("the floor of a groove shorter than one and a half pitches is not proposed as a thread", () => {
  const b = (h) => { const q = body([["b/1", 16.662 / 2, [0, 0], false]]); q.positions = q.positions.map((v, i) => (i % 3 === 2 && v > 0 ? h : v)); return q; };
  expect(threadFinder(b(20), doc, [])[0].choices.map((c) => c.label)).toContain("G 3/8");
  expect(threadFinder(b(0.8), doc, []).flatMap((q) => q.choices.map((c) => c.label))).not.toContain("G 3/8");
});
test("two sections of a shaft with the same diameter are two proposals, so that a thread goes on one of them alone", () => {
  const b = body([["b/1", 16.662 / 2, [0, 0], false], ["b/2", 16.662 / 2, [0, 0], false]]); b.faces[1].p[2] = 50;
  const L = threadFinder(b, doc, []);
  expect(L.map((r) => r.faces.length)).toEqual([1, 1]);
  expect(L[0].id).not.toBe(L[1].id);
});
