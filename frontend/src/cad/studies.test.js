// Studies of the model: what goes to the solver, when a result is out of date, and how values become colours and words
import { material, readSn, setMaterial, snText, MECH } from "./materials";
import { MATERIALS } from "./featuredefs";
import { FIXES, LOADS, OPTS, TYPES, freshStudy, itemName, loadFits, missing, patchItem, sameStamp, stampOf, studiesOf, toSolver } from "./studies";
import { at, autoScale, fieldsOf, part, ramp, read, scaleOf, show, shown, valuesOfField } from "./results";
import { RIBBON, MENUS } from "./menus";
import { newDoc } from "./store";
import { resolveName } from "./engine";
import "./commandsApp";

const BODIES = [{ id: "e1", src: "e1", name: "Gövde", solid: true, volume: 1000 }, { id: "e2", src: "e2", name: "Pim", solid: true, volume: 10 }, { id: "y", src: "y", name: "Yüzey", solid: false }];
const FACE = { f: "e1/end", i: 0, n: 1 };
const start = (type = "static", more = {}) => { const doc = { ...newDoc(), params: [{ name: "P", expr: "250" }], mats: { e1: "Çelik", e2: "Çelik" } }; return { ...doc, studies: [{ ...freshStudy(doc, type, "s1"), ...more }] }; };
const send = (d, only) => toSolver(d, BODIES, d.studies[0], only);

test("every material has values and every command of the tabs exists", () => {
  for (const n of Object.keys(MATERIALS)) { expect(MECH[n]?.E).toBeGreaterThan(0); expect(material(null, n).rho).toBe(MATERIALS[n]); }
  for (const t of ["sim", "hazirlik"]) for (const p of RIBBON[t].panels) for (const [c] of p.tools) expect([c, resolveName(c)]).toEqual([c, c]);
  for (const i of MENUS.find((m) => m.id === "analiz").items) if (i !== "-") expect(resolveName(i.c)).toBe(i.c);
  for (const D of [...Object.values(FIXES), ...Object.values(LOADS)]) expect(resolveName(D.cmd)).toBe(D.cmd);
  expect(Object.keys(OPTS).sort()).toEqual(Object.keys(TYPES).sort());
});
test("what is sent: formulas worked out, defaults filled in, surfaces and skipped items left out", () => {
  const d = start("static", { fixtures: [{ id: "f", name: "Ankastre 1", kind: "fixed", refs: [FACE] }], loads: [{ id: "l", name: "Kuvvet 1", kind: "force", refs: [FACE], v: "=P*2", how: "dir", dir: { axis: "Z" }, flip: 1 }, { id: "m", name: "Basınç 1", kind: "pressure", refs: [FACE], v: 3, skip: 1 }, { id: "h", name: "Isı", kind: "tfix", refs: [FACE], v: 90 }] });
  const { study, error } = send(d);
  expect(error).toBeUndefined();
  expect(study.loads).toEqual([{ id: "l", name: "Kuvvet 1", kind: "force", refs: [FACE], v: 500, how: "dir", dir: { axis: "Z" }, flip: 1 }]);
  expect(Object.keys(study.bodies)).toEqual(["e1", "e2"]);
  expect(study.bodies.e1).toMatchObject({ E: 210000, rho: 7.85, sy: 235 });
  expect(study.mesh).toEqual({ level: "medium", curved: true, refine: [] });
  expect(study.opts).toMatchObject({ adapt: 0, t0: 20 });
});
test("what is missing is said before anything is sent", () => {
  const d = start();
  expect(missing(d, BODIES, d.studies[0])).toEqual(["Mesnet ekleyin", "Yük ekleyin"]);
  expect(send({ ...d, mats: { e1: "Çelik" } }).error).toMatch("Pim");
  expect(send({ ...d, mats: {} }, "mesh").study.only).toBe("mesh");
  expect(toSolver({ ...d, mats: { e1: "Çelik" } }, BODIES, { ...d.studies[0], off: ["e2"] }).error).toBeUndefined();
  expect(send(start("static", { loads: [{ id: "l", name: "Yük", kind: "pressure", refs: [FACE], v: "=yok" }] })).error).toMatch("hesaplanamıyor");
  expect(send(start("static", { loads: [{ id: "l", name: "Yük", kind: "pressure", refs: [] }] })).error).toMatch("yüz seçilmemiş");
});
test("temperatures from a heat study come along", () => {
  let d = start("static", { opts: { heat: "h1" } });
  expect(send(d).error).toMatch("silinmiş");
  d = { ...d, studies: [...d.studies, { ...freshStudy(d, "thermal", "h1"), loads: [{ id: "t", name: "Sıcak", kind: "tfix", refs: [FACE], v: 90 }] }] };
  expect(send(d).study.thermal).toMatchObject({ type: "thermal", loads: [{ kind: "tfix", v: 90 }] });
});
test("a result is out of date when something it stands on changes, and only then", () => {
  const d = start("static", { loads: [{ id: "l", name: "a", kind: "pressure", refs: [FACE], v: 1 }] }), was = stampOf(d, d.studies[0]);
  const other = { ...d, layers: [], studies: d.studies.map((s) => ({ ...s, name: "Başka" }))};
  expect(sameStamp(was, stampOf(other, other.studies[0]))).toBe(true);
  const n = patchItem(d, "s1", "loads", "l", { v: 2 });
  expect(sameStamp(was, stampOf(n, n.studies[0]))).toBe(false);
  const m = setMaterial(d, "Çelik", { sy: 300 });
  expect(sameStamp(was, stampOf(m, m.studies[0]))).toBe(false);
  expect(material(m, "Çelik")).toMatchObject({ sy: 300, E: 210000 });
});
test("studies belong to the part they were made in, and names stay apart", () => {
  const d = start(), p = { ...d, part: "p1" };
  expect(studiesOf(p)).toEqual([]);
  expect(freshStudy(p, "static", "x")).toMatchObject({ part: "p1", name: "Statik dayanım 2" });
  expect(itemName({ loads: [{ name: "Kuvvet 1" }] }, "loads", "Kuvvet")).toBe("Kuvvet 2");
  expect([loadFits("static", "force"), loadFits("thermal", "force"), loadFits("thermal", "conv")]).toEqual([true, false, true]);
});
test("fatigue curves are read and written", () => {
  expect(readSn("1000 324; 1e6 180")).toEqual([[1000, 324], [1e6, 180]]);
  expect(readSn("1000 100; 1e6 180")).toBeNull();
  expect(readSn("abc")).toBeNull();
  expect(readSn(snText(MECH["Çelik"].sn))).toEqual(MECH["Çelik"].sn);
});
test("results: fields, colours and enlargement", () => {
  const b = (T, a) => btoa(String.fromCharCode(...new Uint8Array(new T(a).buffer)));
  const r = read({ type: "static", nodes: 3, pos: b(Float32Array, [0, 0, 0, 100, 0, 0, 0, 0, 0]), tri: b(Uint32Array, [0, 1, 2]), rim: b(Uint32Array, [0, 1]), lines: b(Uint32Array, [0, 1]), body: b(Uint8Array, [0, 0, 0]), disp: b(Float32Array, [0, 0, 0, 0, 0.3, 0.4, 0, 0, 0]), fields: { vm: b(Float32Array, [0, 50, 100]), fos: b(Float32Array, [1e6, 5, 2.5]), press: b(Float32Array, [NaN, NaN, NaN]) } });
  expect(fieldsOf(r)).toEqual(["vm", "fos", "disp", "ux", "uy", "uz"]);
  expect([...valuesOfField(r, "disp")].map((v) => +v.toFixed(4))).toEqual([0, 0.5, 0]);
  expect(scaleOf(r, "vm", 0)).toEqual({ lo: 0, hi: 100, log: false });
  expect(scaleOf(r, "fos", 0)).toEqual({ lo: 2.5, hi: 10, log: false });
  expect(scaleOf(r, "vm", 0, { hi: 60 }).hi).toBe(60);
  expect(autoScale(r, 0)).toBe(10);
  const s = { lo: 1, hi: 1e6, log: true };
  expect(part(1e3, s)).toBeCloseTo(0.5); expect(at(0.5, s)).toBeCloseTo(1e3);
  expect(ramp("classic", 12)[0]).toEqual([36, 56, 184]); expect(ramp("classic", 12, true)[11]).toEqual([36, 56, 184]);
  expect([show(1234.567), show(0.00001234), shown("life", 1e12), shown("fos", 1e6)]).toEqual(["1235", "1,23e-5", "sonsuz", "∞"]);
});
