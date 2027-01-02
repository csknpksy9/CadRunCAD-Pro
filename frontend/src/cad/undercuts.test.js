import P from "./testdata/thread-grooves.json"; // own parts: two pins with an undercut before the head and a thread behind a run-out groove, a sleeve with a groove inside
import G from "./testdata/standard-shapes.json";
import { propose } from "./standards";
import { threadsFor } from "./threadfind";
import { reliefOf, runGrooves, runouts } from "./undercuts";
import { drawnSizes, readSaid, withSaid } from "./drawnsizes";

const L = (b, doc = {}) => propose([b], { features: [], ...doc }), of = (b, what) => L(b).find((q) => q.what === what), labels = (q) => q.choices.map((c) => c.label);

test("the run-out groove says the pitch of the thread beside it, and its floor is no thread", () => {
  const q = of(P.fine, "Diş"), floors = new Set(runGrooves(P.fine).map((g) => g.c.f.f)); expect(labels(q)[0]).toBe("M16×1"); expect(labels(q)).toContain("M16"); expect(q.sure).toBe(true); expect(q.pitch).toBeFalsy();
  expect(labels(of(P.fine, "Diş çıkış kanalı"))).toEqual(["DIN 76"]); expect(L(P.fine).filter((x) => x.what === "Diş").flatMap((x) => x.faces).some((f) => floors.has(f.f))).toBe(false);
  // the thread is on the end of the pin, not on the seat of the same size before the groove
  expect(q.faces.map((f) => f.f)).toEqual([runouts(P.fine)[0].wall.f.f]); expect(runouts(P.fine)[0].wall.z[1]).toBeCloseTo(52);
});
test("a groove that fits no pitch: all threads of that size, and the list says that the pitch is open", () => {
  const q = of(P.vague, "Diş"); expect(q.pitch).toBe(true); expect(q.sure).toBe(false); expect(labels(q)).toEqual(expect.arrayContaining(["M16", "M16×1"])); expect(labels(q)[0]).toMatch(/^M16/); // inch threads close to that size stand behind
});
test("a groove in a bore", () => { expect(labels(of(P.sleeve, "Diş"))[0]).toBe("M20×1.5"); });
test("the undercut before a shoulder has its name, a ring groove is neither", () => {
  expect(labels(of(P.fine, "Omuz dibi kanalı"))).toEqual(["DIN 509 – E0,6×0,3"]); expect(runouts(G.shaft)).toEqual([]); expect(runGrooves(G.shaft).some(reliefOf)).toBe(false);
});
test("a face on a groove floor is reported as such", () => { const g = runGrooves(P.fine)[1]; expect(threadsFor(P.fine, g.c.f).floor).toBeTruthy(); });

test("sizes from the drawing: nothing is there before, what is typed goes to the model and can be changed and taken back", () => {
  const b = P.fine, doc = { features: [{ id: "fine", type: "imported", params: {} }] }, rows = (d = doc) => drawnSizes(b, d), seat = (d) => rows(d).find((q) => q.v === 16 && q.long < 20), tip = (d) => rows(d).find((q) => q.v === 16 && q.long > 20), long = (d) => rows(d).find((q) => q.k === "dist");
  expect(rows().every((q) => !q.said)).toBe(true); expect(long().v).toBeCloseTo(53);
  const put = (d, q, t) => { const got = readSaid(q, t); expect(got.error).toBeUndefined(); return withSaid(d, q, got); };
  const a = put(doc, seat(doc), "+0,015/-0,02"); expect(a.pmi[0]).toMatchObject({ k: "dia", v: 16, tol: { up: 0.015, lo: -0.02 } }); expect(seat(a).said).toBe("+0,015/-0,02"); expect(tip(a).said).toBe(""); expect(doc.pmi).toBeUndefined();
  const c = put(a, seat(a), "h6"); expect(c.pmi).toHaveLength(1); expect(seat(c).said).toBe("h6");
  const t = put(c, tip(c), "M16x1"); expect(t.features[1]).toMatchObject({ type: "thread", params: { size: "M16×1" } }); expect(tip(t).said).toBe("M16×1");
  expect(tip(put(t, tip(t), "M16")).said).toBe("M16"); const gone = put(t, tip(t), ""); expect(gone.features).toHaveLength(1); expect(seat(put(gone, seat(gone), "")).said).toBe("");
  expect(long(put(doc, long(doc), "±0,1")).said).toBe("±0,1");
  expect(readSaid(tip(doc), "M12").error).toContain("12"); expect(readSaid(tip(doc), "abc").error).toContain("abc"); expect(readSaid(seat(doc), "H7").error).toContain("h7"); expect(readSaid(seat(doc), "Ø16 h6").tol.code).toBe("h6");
});
test("equal holes are one row and their threads go to all of them; M6 is a fit where no M6 thread fits", () => {
  const q = drawnSizes(G.plate, { features: [] }).find((x) => x.inner && x.n > 1), d = withSaid({ features: [] }, q, readSaid(q, "H7")); expect(d.pmi).toHaveLength(1); expect(d.pmi[0]).toMatchObject({ pre: `${q.n}× `, tol: { code: "H7" } }); expect(d.pmi[0].refs).toHaveLength(q.n);
  expect(readSaid({ ...q, v: 30, inner: true }, "M6").tol?.code).toBe("M6"); expect(readSaid({ ...q, v: 5, inner: true }, "M6").thread).toBe("M6");
});
