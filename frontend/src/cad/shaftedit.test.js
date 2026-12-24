import { withModel } from "./commandsMach";
import { getState, newDoc, setState } from "./store";
import { applyValue } from "./commandsValue";
import { readShaft, resize, shaftProblems, withLen } from "./shaftedit";
import { drive, measured, sizesOf } from "./drive";
import { areasOf } from "./solid";
import { enter, sketchOf } from "./spaces";
import { samplePts } from "./geom";

const build = (more = []) => {
  let n = 0; const id = () => `x${n++}q`;
  let d = { ...newDoc(), mech: [{ id: "h1", kind: "shaft", name: "Mil", v: {}, at: [0, 0, 0] }, ...more] };
  for (const e of d.mech) d = withModel(d, e, id).doc;
  return d;
};
const mill = (d) => d.mech[0], prof = (d) => mill(d).roles.prof, ents = (d, id = prof(d)) => sketchOf(d, id).params.ents, steps = (d) => readShaft(mill(d), ents(d)).S.map((s) => +(s.x1 - s.x0).toFixed(4));
const slot = (d) => { const X = ents(d, mill(d).roles.keysk2).flatMap(samplePts).map((p) => p[0]); return [Math.min(...X), Math.max(...X)].map((v) => +v.toFixed(3)); };
const ok = (r) => { if (!r || r.error) throw new Error(r?.error || "null"); return r.doc; }, closed = (d) => areasOf(ents(d)).length === 1;

test("a longer step lengthens the shaft and carries the keyway along", () => {
  const d0 = build(), s0 = slot(d0), d = ok(resize(d0, prof(d0), ["L", 1], 105));
  expect(steps(d0)).toEqual([40, 100, 60, 40]); expect(steps(d)).toEqual([40, 105, 60, 40]); expect(closed(d)).toBe(true);
  expect(slot(d)).toEqual(s0.map((v) => v + 5)); expect(shaftProblems(d, mill(d))).toEqual([]);
  expect(mill(d).v.seg.map((s) => s.L)).toEqual([40, 105, 60, 40]); expect([mill(d).v.xA, mill(d).v.xB, ...mill(d).v.loads.map((q) => q.x)]).toEqual([20, 225, 92.5, 175]);
  // the same through the length that is written on the line, and the model that the calculation would make is the same one
  const line = sizesOf(ents(d0).find((e) => e.id === `${prof(d0)}pd1`))[0], e = ok(resize(d0, prof(d0), line, 105));
  expect(steps(e)).toEqual([40, 105, 60, 40]);
  const again = withModel(d, mill(d), () => "n").doc;
  ents(again).forEach((q, i) => (q.p1 ? [q.p1, q.p2] : [q.c]).forEach((p, j) => p.forEach((v, k) => expect(v).toBeCloseTo((ents(d)[i].p1 ? [ents(d)[i].p1, ents(d)[i].p2] : [ents(d)[i].c])[j][k], 5))));
});
test("the whole length can stay, and the chosen step takes up the difference", () => {
  const d0 = build(), fix = withLen(d0, "h1", { fix: 1 }), at = (d, w, v) => steps(ok(resize(d, prof(d), w, v)));
  expect(at(fix, ["L", 2], 70)).toEqual([40, 90, 70, 40]); // the longest gives
  expect(at(withLen(fix, "h1", { give: 0 }), ["L", 2], 70)).toEqual([30, 100, 70, 40]);
  expect(at(withLen(fix, "h1", { give: 2 }), ["L", 2], 70)).toEqual([40, 90, 70, 40]); // not the one that is being changed
  expect(at(d0, "total", 250)).toEqual([40, 110, 60, 40]); expect(at(withLen(d0, "h1", { give: 3 }), "total", 230)).toEqual([40, 100, 60, 30]);
  expect(at(d0, sizesOf(ents(d0).find((e) => e.id === `${prof(d0)}pe2`))[0], 250)).toEqual([40, 110, 60, 40]);
  expect(resize(d0, prof(d0), "total", 100).error).toContain("2. kademe");
});
test("a diameter takes the depth of its keyway and its fit along", () => {
  const d0 = { ...build(), pmi: [{ id: "m", k: "dia", v: 35, mech: ["h1", "q pd2".replace(" ", "")], on: [170, 17.5, 0], at: [170, 30, 0], refs: [{ f: "a", p: [170, 17.5, 0] }] }] }, z = (d) => sketchOf(d, mill(d).roles.keysk2).params.plane.d;
  const d = ok(resize(d0, prof(d0), ["d", 2], 38));
  expect(z(d) - z(d0)).toBeCloseTo(1.5); expect(mill(d).v.seg[2].d).toBe(38); expect(d.pmi[0].v).toBe(38); expect(closed(d)).toBe(true); expect(shaftProblems(d, mill(d))).toEqual([]);
  expect(shaftProblems(ok(resize(d0, prof(d0), ["d", 2], 39)), mill(d0))[0]).toContain("DIN 6885");
  for (const v of [40, 60]) { const e = ok(resize(d0, prof(d0), ["d", 2], v)); expect(closed(e)).toBe(true); expect(mill(e).v.seg.map((s) => s.d)).toEqual([30, 40, v, 30]); expect(steps(e)).toEqual([40, 100, 60, 40]); expect(ents(ok(resize(e, prof(e), ["d", 2], 35))).length).toBe(ents(d0).length); }
});
test("a keyway that no longer fits, or an outline that crosses itself, is told", () => {
  const d0 = build(), d = ok(resize(d0, prof(d0), ["L", 2], 45));
  expect(shaftProblems(d0, mill(d0))).toEqual([]); expect(shaftProblems(d, mill(d))[0]).toContain("3. kademe: kama yuvası 50 mm");
  const bad = { ...d0, features: d0.features.map((f) => (f.id === prof(d0) ? { ...f, params: { ...f.params, ents: ents(d0).map((e) => (e.id === `${f.id}pd1` ? { ...e, p1: [30, -30] } : e)) } } : f)) };
  expect(shaftProblems(bad, mill(bad))[0]).toContain("üst üste");
});
test("a bearing on a later step goes along", () => {
  const d0 = build([{ id: "b", kind: "bearing", name: "Rulman", v: {}, at: [201, 0, 0] }, { id: "far", kind: "bearing", name: "Rulman 2", v: {}, at: [201, 80, 0] }]), d = ok(resize(d0, prof(d0), ["L", 1], 105));
  expect(d.mech.map((e) => e.at[0])).toEqual([0, 206, 201]);
  const x = (q, e) => ents(q, q.mech[e].roles.innersk)[0].p1[0];
  expect(x(d, 1) - x(d0, 1)).toBeCloseTo(5); expect(x(d, 2)).toBe(x(d0, 2));
});
test("a size drawn from a step to the axis changes that step only, in whichever order it was picked and whether it holds or not", () => {
  const d0 = build(), sk = prof(d0), r = (d) => readShaft(mill(d), ents(d)).S.map((s) => s.r), dim = (p1, p2, more) => ({ id: "dm", type: "dim", layer: "0", kind: "linear", rotated: "v", p1, p2, off: [85, 10], ...more });
  const top = [90, 20], axis = [90, 0], put = (q) => ({ ...d0, features: d0.features.map((f) => (f.id === sk ? { ...f, params: { ...f.params, ents: [...f.params.ents, ...q] } } : f)) });
  for (const q of [dim(top, axis), dim(axis, top), dim(top, axis, { par: { name: "d1", expr: "20" } })]) {
    setState({ doc: enter(put([q]), { kind: "sketch", id: sk }) });
    expect(applyValue(getState().doc.entities.find((e) => e.id === "dm"), "25")).toBeNull();
    const d = enter(getState().doc, null), now = ents(d).find((e) => e.id === "dm");
    expect(r(d)).toEqual([15, 25, 17.5, 15]); expect(readShaft(mill(d), ents(d)).y).toBe(0); expect(ents(d).find((e) => e.id === `${sk}ax`).p1[1]).toBe(0);
    expect(measured(now)).toBeCloseTo(25); if (q.par) expect(now.par.expr).toBe("25"); expect(mill(d).v.seg[1].d).toBe(50);
  }
  // a held size of another step stays held at its value, one on the changed step takes the new one, a formula is not broken
  const held = put([dim(top, axis, { par: { name: "d1", expr: "20" } }), dim([170, 17.5], [170, 0], { id: "d3", par: { name: "d3", expr: "17.5" } })]), d = ok(resize(held, sk, ["d", 1], 50));
  expect(ents(d).filter((e) => e.par).map((e) => e.par.expr)).toEqual(["25", "17.5"]);
  expect(resize(put([dim(top, axis, { par: { name: "d1", expr: "d0*2" } })]), sk, ["d", 1], 50).error).toContain("formül");
});
test("the axis of any sketch stays when a distance to it changes", () => {
  const line = (id, p1, p2, layer = "0") => ({ id, type: "line", layer, p1, p2 }), P = [[0, 0], [0, 15], [40, 15], [40, 20], [100, 20], [100, 0]];
  const E = [...P.map((p, i) => line(`l${i}`, p, P[(i + 1) % 6])), line("ax", [-5, 0], [105, 0], "Konstrüksiyon")], q = { id: "q", type: "dim", kind: "linear", rotated: "v", p1: [70, 20], p2: [50, 0], off: [60, 10] };
  const m = drive(q, 25, E).map, at = (id) => m.get(id) || E.find((e) => e.id === id);
  expect(at("ax").p1).toEqual([-5, 0]); expect(at("l1").p1[1]).toBeCloseTo(15); expect(at("l3").p1[1]).toBeCloseTo(25); expect(at("l5").p1[1]).toBeCloseTo(0);
});
test("so it does when the distance is a held size", () => {
  const line = (id, p1, p2, layer = "0") => ({ id, type: "line", layer, p1, p2 }), P = [[0, 0], [0, 15], [40, 15], [40, 20], [100, 20], [100, 0]];
  const E = [...P.map((p, i) => line(`l${i}`, p, P[(i + 1) % 6])), line("ax", [-5, 0], [105, 0], "Konstrüksiyon"), { id: "q", type: "dim", layer: "0", kind: "linear", rotated: "v", p1: [70, 20], p2: [50, 0], off: [60, 10], par: { name: "d1", expr: "20" } }];
  setState({ doc: enter({ ...newDoc(), features: [{ id: "s", type: "sketch", name: "T", params: { plane: { std: "XY" }, ents: E } }] }, { kind: "sketch", id: "s" }) });
  expect(applyValue(E.at(-1), "25")).toBeNull();
  const at = (id) => getState().doc.entities.find((e) => e.id === id);
  expect(at("ax").p1[1]).toBeCloseTo(0); expect(at("l1").p1[1]).toBeCloseTo(15); expect(at("l3").p1[1]).toBeCloseTo(25); expect(at("l5").p1[1]).toBeCloseTo(0);
});
