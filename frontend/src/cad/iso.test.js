import { fit } from "./iso286";
import { dimGeom, parseTol, tolText } from "./dims";
import { annoGeom, fromForm, FORMS, WELDS } from "./symbols";
import { transform, mRotate, mScale, mTranslate, segs } from "./geom";
import { commit, getState, resetDoc, newDoc, undo } from "./store";
import { explodeEnt } from "./modify";

// Published ISO 286-2 values in micrometres
test.each([[20, "H7", 21, 0], [20, "g6", -7, -20], [50, "f7", -25, -50], [25, "k6", 15, 2], [40, "p6", 42, 26], [100, "r6", 73, 51], [25, "K7", 6, -15], [25, "M7", 0, -21], [25, "N7", -7, -28], [25, "P7", -14, -35], [25, "K8", 10, -23], [80, "JS7", 15, -15], [30, "h6", 0, -13], [60, "s6", 72, 53], [3, "N9", -4, -29], [50, "N9", 0, -62], [100, "J7", 22, -13], [300, "M6", -9, -41], [50, "E9", 112, 50], [10, "H11", 90, 0]])("Ø%s %s", (d, c, up, lo) => {
  expect(fit(d, c).map((v) => Math.round(v * 1000))).toEqual([up, lo].map((v) => v + 0));
});
test("sizes and classes outside the tables are refused", () => { expect(fit(600, "H7")).toBeNull(); expect(fit(20, "Q7")).toBeNull(); expect(fit(20, "t6")).toBeNull(); });

const lin = (o) => ({ type: "dim", kind: "linear", th: 2.5, p1: [0, 0], p2: [50, 0], off: [10, -10], ...o });
const texts = (e) => dimGeom(e).texts.map((t) => t.s);
test("a horizontal edge is measured wherever the dimension line is picked", () => {
  for (const off of [[10, -10], [25, -10], [80, -5], [-20, 3]]) expect(texts(lin({ off }))).toEqual(["50"]);
  expect(texts(lin({ p2: [50, 20], off: [60, 10] }))).toEqual(["20"]);
  expect(texts(lin({ p2: [50, 20], off: [10, -10] }))).toEqual(["50"]);
});
test("tolerances are written with a decimal comma", () => {
  const t = (tol, o) => texts(lin({ tol: parseTol(tol), ...o }));
  expect(t("±0.1")).toEqual(["50 ±0,1"]);
  expect(t("+0,2/-0,15")).toEqual(["50", "+0,20", "-0,15"]);
  expect(t("H7!")).toEqual(["50 H7", "+0,025", "0"]);
  expect(t("lim +0,2/-0,1")).toEqual(["50,2", "49,9"]);
  expect(t("()")).toEqual(["(50)"]);
  expect(t("H7", { pre: "4× ", text: "<> derin" })).toEqual(["4× 50 derin H7"]);
  expect(parseTol("abc")).toBeUndefined();
  for (const s of ["H7/g6", "±0,1", "+0,2/-0,1", "lim +0,2/-0,1", "[]"]) expect(tolText(parseTol(s))).toBe(s);
});
test("a short dimension puts its arrows and text outside", () => {
  const g = dimGeom(lin({ p2: [2, 0], off: [1, -10] }));
  expect(g.arrows[0].dir[0]).toBeGreaterThan(0);
  expect(g.texts[0].p[0]).toBeGreaterThan(2);
});
test("rotating a drawing keeps the measured value", () => {
  for (const a of [Math.PI / 2, 0.5]) expect(texts(transform(lin({ rotated: "h" }), mRotate([3, 4], a)))).toEqual(["50"]);
});

const setup = (...entities) => { resetDoc({ ...newDoc(), entities: [] }); commit((d) => ({ ...d, entities })); };
const edit = (id, f) => commit((d) => ({ ...d, entities: d.entities.map((e) => (e.id === id ? f(e) : e)) }));
const get = (id) => getState().doc.entities.find((e) => e.id === id);
test("dimensions follow the geometry they measure", () => {
  setup({ id: "l", type: "line", layer: "0", p1: [0, 0], p2: [50, 0] }, { id: "c", type: "circle", layer: "0", c: [0, 40], r: 10 }, { id: "d", ...lin() }, { id: "r", type: "dim", kind: "diameter", c: [0, 40], r: 10, off: [20, 60] });
  edit("l", (e) => ({ ...e, p2: [70, 0] })); edit("c", (e) => ({ ...e, r: 20 }));
  expect(texts(get("d"))).toEqual(["70"]); expect(texts(get("r"))).toEqual(["Ø40"]);
  edit("l", (e) => transform(e, mTranslate(0, 5)));
  expect(get("d").off[1]).toBe(-5);
  undo(); expect(get("d").off[1]).toBe(-10);
});
test("a scaled drawing and a copied dimension keep correct links", () => {
  setup({ id: "l", type: "line", layer: "0", p1: [0, 0], p2: [50, 0] }, { id: "d", ...lin() });
  commit((d) => ({ ...d, entities: d.entities.map((e) => transform(e, mScale([0, 0], 2))) }));
  expect(texts(get("d"))).toEqual(["100"]); expect(get("d").off).toEqual([20, -20]);
  commit((d) => ({ ...d, entities: [...d.entities, { ...transform(get("d"), mTranslate(0, 100)), id: "d2" }] }));
  edit("l", (e) => ({ ...e, p2: [30, 0] }));
  expect(texts(get("d"))).toEqual(["30"]); expect(texts(get("d2"))).toEqual(["100"]);
  commit((d) => ({ ...d, entities: d.entities.filter((e) => e.id !== "l") }));
  expect(texts(get("d"))).toEqual(["30"]);
});

test("geometrical tolerances are checked against ISO 1101 rules", () => {
  expect(fromForm("fcf", { c1: "⏥", v1: "0,1", d1: "A" }).error).toMatch(/referans almaz/);
  expect(fromForm("fcf", { c1: "⊥", v1: "0,1" }).error).toMatch(/referans gerekir/);
  expect(fromForm("fcf", { c1: "⌖", v1: "x" }).error).toMatch(/sayı/);
  const s = fromForm("fcf", { c1: "⌖", v1: "0.1", z1: "Ø", m1: "Ⓜ", d1: "A BⓂ C", c2: "⊥", v2: "0,05", d2: "A" });
  expect(s.rows).toEqual([{ c: "⌖", v: "Ø0,1 Ⓜ", d: ["A", "B Ⓜ", "C"] }, { c: "⊥", v: "0,05", d: ["A"] }]);
  const g = annoGeom({ type: "sym", kind: "fcf", th: 2.5, p: [0, 0], q: [20, 20], ...s });
  expect(g.texts).toHaveLength(8); expect(g.arrows).toHaveLength(1);
});
test("every symbol draws, can be picked and explodes to plain entities", () => {
  for (const [kind, F] of Object.entries(FORMS)) {
    const variants = kind === "weld" ? WELDS.flatMap(([weld]) => ["arrow", "other", "both"].map((side) => ({ weld, side }))) : [{}];
    for (const v of variants) {
      const e = { id: "s", type: "sym", kind, th: 2.5, layer: "0", p: [0, 0], q: [20, 12], ...fromForm(kind, { ...F.init, ...v }) };
      const parts = explodeEnt(e);
      expect(segs(e).length).toBeGreaterThan(1);
      expect(parts.length).toBeGreaterThan(2);
      expect(JSON.stringify(parts)).not.toMatch(/null|NaN/);
    }
  }
});
