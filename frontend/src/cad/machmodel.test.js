import { gearGeometry, solve, ready } from "./machcalc";
import { MODELS, gearOutline, keySeat, modelOf, springHeights } from "./machmodel";
import { material } from "./materials";
import { newDoc } from "./store";
import { areasOf } from "./solid";
import { polyArea } from "./geom";
import { carryTolerances, withModel } from "./commandsMach";
import { reportHtml } from "./machreport";

const mat = (n) => material(null, n), KINDS = Object.keys(MODELS);
const make = (kind, own = {}) => modelOf(kind, ready(kind, own, mat), solve(kind, own, mat), [0, 0, 0], (r) => r);

test("every element gives features whose sketches close", () => {
  for (const k of KINDS) {
    const M = make(k), roles = M.L.map((f) => f.role);
    expect(new Set(roles).size).toBe(roles.length);
    M.L.forEach((f, i) => {
      if (f.params.sketch) { expect(roles.slice(0, i)).toContain(f.params.sketch); expect(areasOf(M.L.find((q) => q.role === f.params.sketch).params.ents).length).toBeGreaterThan(0); }
      if (f.type === "sketch") { const ids = f.params.ents.map((e) => e.id); expect(new Set(ids).size).toBe(ids.length); }
    });
  }
});
test("involute teeth have the thickness and size of the calculation", () => {
  const g = gearGeometry({ m: 2, z1: 17, z2: 40, x1: 0.2, x2: 0, b: 20 });
  for (const i of [0, 1]) {
    const { E } = gearOutline({ z: [17, 40][i], x: [0.2, 0][i], d: g.d[i], db: g.db[i], da: g.da[i], df: g.df[i], at: g.at, m: 2 }), [a] = areasOf(E);
    expect(a.holes).toHaveLength(0);
    const R = a.outer.map((p) => Math.hypot(...p)), A = Math.abs(polyArea(a.outer));
    expect(Math.max(...R)).toBeCloseTo(g.da[i] / 2, 2); expect(Math.min(...R)).toBeCloseTo(g.df[i] / 2, 2);
    expect(A).toBeGreaterThan((Math.PI / 4) * g.df[i] ** 2); expect(A).toBeLessThan((Math.PI / 4) * g.da[i] ** 2);
    // on the pitch circle a tooth is π·m/2 + 2·x·m·tan 20° wide
    const f = E.find((e) => e.id === "fb0").pts, r = g.d[i] / 2, j = f.findIndex((p) => Math.hypot(...p) > r), t = (r - Math.hypot(...f[j - 1])) / (Math.hypot(...f[j]) - Math.hypot(...f[j - 1])), an = Math.atan2(...f[j - 1].slice().reverse()) * (1 - t) + Math.atan2(...f[j].slice().reverse()) * t;
    expect(2 * an * r).toBeCloseTo(Math.PI + 2 * [0.2, 0][i] * 2 * Math.tan(Math.PI / 9), 1);
  }
});
test("spring wire spans its free length and its ends lie flat", () => {
  const H = springHeights({ d: 3, n: 8, nt: 10, L0: 62 }), up = H.map((p) => p[1]);
  expect(up[0]).toBe(0); expect(up.at(-1)).toBeCloseTo(59, 6); expect(up.every((v, i) => !i || v > up[i - 1])).toBe(true);
  expect(up[5]).toBeCloseTo(1.515, 2);
});
test("keyways fit their step", () => { expect(keySeat({ d: 35, L: 60, r: 1 })).toMatchObject({ b: 10, t1: 5, L: 50 }); expect(keySeat({ d: 35, L: 20, r: 1 })).toBeNull(); });
test("an element renewed in the model keeps its features", () => {
  let n = 0; const id = () => `x${n++}`, e = { id: "h1", kind: "shaft", name: "Mil", v: {}, at: [0, 0, 0] }, d0 = { ...newDoc(), mech: [e] };
  const a = withModel(d0, e, id), later = { id: "u", type: "fillet", name: "Radyus1", params: {} }, two = { ...a.entry.v, seg: [{ L: 80, d: 30, r: 1, key: 0, fit: "k6" }, { L: 160, d: 40, r: 0, key: 1, fit: "" }] };
  expect(a.isNew).toBe(true); expect(a.doc.features.at(-1)).toMatchObject({ type: "extrude", name: "Kama yuvası" });
  const b = withModel({ ...a.doc, features: [...a.doc.features, later] }, { ...a.entry, v: two }, id);
  expect(b.isNew).toBe(false); expect(b.entry.roles.body).toBe(a.entry.roles.body); expect(b.doc.features.at(-1)).toBe(later);
  expect(b.doc.mech[0].roles).toEqual(b.entry.roles); expect(b.doc.features.map((f) => f.id)).not.toContain(a.entry.roles.key2);
  expect(b.M.seats).toEqual([{ curve: expect.stringContaining("pd0"), body: a.entry.roles.body, d: 30, code: "k6" }]);
  // a second one is another set of features with names of its own
  const c = withModel({ ...b.doc, mech: [...b.doc.mech, { ...e, id: "h2" }] }, { ...e, id: "h2" }, id), names = c.doc.features.map((f) => f.name);
  expect(c.doc.features.length).toBeGreaterThan(b.doc.features.length); expect(new Set(names).size).toBe(names.length);
});
test("tolerances of the model go to the matching diameters only", () => {
  const dim = (id, x, y0, y1, more) => ({ id, type: "dim", kind: "linear", p1: [x, y0], p2: [x, y1], off: [x + 10, 0], ...more }), axis = { id: "a", type: "line", layer: "Eksen", p1: [-50, 0], p2: [50, 0] }, fit = (code) => ({ t: "fit", code });
  const E = [axis, dim("d1", 0, -15, 15), dim("d2", 5, 0, 30), dim("d3", 8, -20, 20), { id: "d4", type: "dim", kind: "diameter", c: [0, 0], r: 15, off: [20, 20] }, dim("d5", 9, -15, 15, { tol: fit("h6") })];
  const r = carryTolerances(E, [{ k: "dia", v: 30, tol: fit("k6") }, { k: "dia", v: 40, tol: fit("h6") }, { k: "dia", v: 40, tol: fit("r6") }]);
  expect(r.done).toEqual(["d1", "d4"]); expect(r.ents[1]).toMatchObject({ tol: fit("k6"), pre: "Ø" }); expect(r.ents[2].tol).toBeUndefined(); expect(r.ents[5].tol).toEqual(fit("h6")); expect(r.unsure).toEqual([40]);
});
test("the report names inputs, results and sources", () => {
  const v = ready("shaft", {}, mat), h = reportHtml({ kind: "shaft", name: "A<b", v, r: solve("shaft", {}, mat), drawing: "Deneme" });
  expect(h).toContain("A&lt;b"); expect(h).toContain("Kritik devir"); expect(h).toContain("Goodman"); expect(h).not.toMatch(/undefined|NaN/);
});
