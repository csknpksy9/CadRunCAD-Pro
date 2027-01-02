// Holding a part: the force it takes, the fixture made for it, and what a further clamping has to make
import PARTS from "./testdata/fixture-parts.json"; // own parts as backend/cam/remain.py gives them, without their solid
import { fresh, solve } from "./machcalc";
import { projectFor, withProject } from "./machproj";
import { material } from "./materials";
import { newDoc } from "./store";
import { holding, lever, pickOf, push } from "./fixture";
import { holders, workpieces } from "./cam";
import { chain, onlyLeft, told, windowed } from "./camleft";

const doc = newDoc(), made = (part, more) => { const v = { ...fresh("fixture"), part, F: 800, ...more }; return { v, r: solve("fixture", v, (q) => material(doc, q)) }; };

test("cutting force: steel pushes harder than aluminium, deeper cuts harder than light ones", () => {
  const cam = (mat) => ({ mat, mach: { kind: "m3", smax: 8000, fmax: 5000 }, tools: [] }), tool = { k: "flat", d: 12, z: 4, l: 26 }, op = (ap) => ({ k: "pocket", s: 2000, f: 640, ap, ae: 6 });
  const F = push(op(5), tool, cam("Çelik"));
  // fz 0.08 at half the diameter, 1 tooth in the cut: 1500 · 0.08^-0.22 · 0.08 · 5
  expect(F).toBeCloseTo(1500 * 0.08 ** -0.22 * 0.08 * 5, 3);
  expect(push(op(5), tool, cam("Alüminyum"))).toBeLessThan(0.6 * F);
  expect(push(op(10), tool, cam("Çelik"))).toBeCloseTo(2 * F, 3);
  const spot = { k: "drill", cycle: "spot", s: 900, f: 80 }, point = { k: "spot", d: 10, z: 2 };
  expect(push({ ...spot, wide: 2.5 }, point, cam("Çelik"))).toBeCloseTo(push(spot, point, cam("Çelik")) / 4, 6);
  expect(push({ ...op(5), off: 1 }, tool, cam("Çelik"))).toBe(0);
});
test("clamping force: slipping, tipping and clamps", () => {
  const low = holding({ k: "vise", h: 20, H: 20, w: 50 }, 1000), high = holding({ k: "vise", h: 5, H: 80, w: 20 }, 1000);
  expect(low.N).toBeCloseTo((2.5 * 1000) / (2 * 0.19), 6);
  expect(high.N).toBe(high.tip); expect(high.N).toBeGreaterThan(low.N);
  const c = holding({ k: "clamp", H: 20, h: 0, C: [{ r: 8 }, { r: 8 }] }, 1000);
  expect(c.have).toBeGreaterThanOrEqual(c.N); expect(c.pull * lever(8) * 2).toBeCloseTo(c.N, 6);
  expect(holding({ k: "vac", h: 0, H: 10, area: 3000 }, 1000).have).toBe(240);
});
test.each([["soft", ["Sabit yumuşak çene", "Hareketli yumuşak çene"]], ["nest", ["Yuvalı plaka"]], ["frame", ["Sabit yarım", "Hareketli yarım", "Yandan sıkma elemanı 60×40"]], ["pie", ["Geniş ayak 1", "Geniş ayak 2", "Geniş ayak 3", "Ayna ayağı (tezgahın)", "Torna aynası Ø200 (tezgahın)"]]])("the fixture %s is built with its part and its sheets", (k, names) => {
  const { v, r } = made(PARTS[k]);
  expect(r.error).toBeFalsy();
  const e = { id: "h1", kind: "fixture", name: "Aparat", v, at: [0, 0, 0] }, q = projectFor(doc, e); let n = 0;
  expect(q.parts.map((p) => p.name)).toEqual(expect.arrayContaining(names));
  expect(q.parts.some((p) => p.name === PARTS[k].name)).toBe(true);
  const w = withProject({ ...doc, mech: [e] }, e, q, (p) => `${p}${++n}`);
  expect(w.doc.features.length).toBeGreaterThan(names.length);
});
test("clamps at the side of a large part: each adds its force, and the way of holding that is strong enough comes first", () => {
  const at = [-150, 0, 150], side = { k: "side", h: 7, H: 40, w: 320, area: 2000, at, ok: true }, vac = { k: "vac", h: 0, H: 40, area: 30000, ok: true };
  expect(holding(side, 1000).have).toBe(36000); expect(holding({ ...side, at: at.slice(1) }, 1000).have).toBe(24000);
  expect(pickOf([vac, { ...side, ok: false }, side], 1000)).toBe(2);
});
test("a weak vise is reported", () => {
  const { r } = made(PARTS.soft, { have: 1 });
  expect(r.rows.some((q) => q.includes(false)) || r.warn.length > 0).toBe(true);
});
test("a further clamping makes only what is left", () => {
  const op = (k) => ({ id: k, k }), cam = { setups: [{ id: "a", kind: "mill", stock: { k: "box", top: 1 }, ops: [op("face")] }, { id: "b", kind: "mill", from: "a", stock: { k: "box", top: 8 }, ops: [op("face"), op("rough")] }, { id: "c", kind: "mill", on: "a", ops: [op("pocket")] }, { id: "z", kind: "mill", bodies: ["other"], stock: {}, ops: [] }] };
  const rows = [{ k: "top", refs: [{ f: "f", i: 1 }] }, { k: "outline" }, { k: "pocket", refs: [{ f: "f", i: 4 }] }, { k: "pocket", refs: [{ f: "f", i: 5 }] }, { k: "surface", refs: [{ f: "f", i: 5 }, { f: "f", i: 6 }] }];
  const got = onlyLeft(cam, cam.setups[1], rows, new Set(["f/5"]));
  expect(got).toEqual([rows[0], rows[3], { k: "surface", refs: [{ f: "f", i: 5 }] }]);
  expect(windowed([{ k: "rough" }], got, cam.setups[1])[0].refs).toHaveLength(2);
  expect(chain(cam, "b").map((s) => s.id)).toEqual(["a", "b"]);
  expect(chain(cam, "b", true).map((s) => s.id)).toEqual(["a"]);
  expect(told(cam, "b").map((q) => q.s.id)).toEqual(["a", "c", "b"]);
  expect(told(cam, "a").map((q) => q.s.id)).toEqual(["a", "c"]);
});
test("the jaws of a fixture are no workpiece", () => {
  const box = (id) => ({ id, type: "extrude", params: { op: "new" } }), b = (id) => ({ id, solid: true }), mech = [{ kind: "fixture", comps: { jaw: ["j1", "j2"], part: ["p"] } }], ids = (d, B, s) => workpieces(d, B, s).map((q) => q.id);
  const alone = { mech, features: ["j1", "j2", "p"].map(box) }, beside = { mech, features: ["w", "j1", "j2", "p"].map(box) };
  expect(ids(alone, [b("j1/0"), b("j2/0"), b("p/0")])).toEqual(["p/0"]);
  expect([...holders(alone)]).toEqual(["j1", "j2"]);
  expect(ids(beside, [b("w"), b("j1/0"), b("j2/0"), b("p/0")])).toEqual(["w"]);
  expect(holders(beside, [{ bodies: ["j1/0"] }]).size).toBe(0); // a jaw that was chosen can be machined
  expect(ids({ features: [box("w")] }, [b("w"), b("v")])).toEqual(["w", "v"]);
});
