// Which drawing a calculation is made in: a new one of its own, unless it is already there or was given a place
import { commit, getState, newDoc, resetDoc, setState, tabDoc } from "./store";
import { MACH, fresh } from "./machcalc";
import { build3d } from "./commandsProj";
import { settle } from "./commandsMach";
import { uid } from "./geom";

const calc = (kind, more) => ({ id: null, kind, name: "", v: fresh(kind), at: [0, 0, 0], ...more }), tabs = () => getState().tabs.length, doc = () => getState().doc;
const pause = () => new Promise((r) => setTimeout(r, 3)); // the id of a tab comes from the clock
beforeEach(async () => { await pause(); setState({ file: null }); resetDoc({ ...newDoc(), name: "Çizim1" }); });

test("each project gets a drawing of its own, and is renewed where it is", async () => {
  const n = tabs(), first = getState().activeTab, vise = build3d(calc("vise"));
  expect([tabs(), doc().name]).toEqual([n, MACH.vise.label]);
  const before = doc(); await pause();
  build3d(calc("bridge")); expect(tabs()).toBe(n + 1); expect(doc().mech.map((e) => e.kind)).toEqual(["bridge"]); expect(tabDoc(first)).toBe(before);
  await pause(); build3d(calc("bridge")); expect([tabs(), doc().name]).toEqual([n + 2, `${MACH.bridge.label} 2`]);
  const e = doc().mech[0], c = doc().features.length; build3d({ ...e, at: [10, 0, 0] });
  expect([tabs(), doc().mech.length, doc().features.length]).toEqual([n + 2, 1, c]); expect(vise.asm).toBeTruthy();
  build3d(calc("vise"), "here"); expect([tabs(), doc().mech.length]).toEqual([n + 2, 2]); // asked for in the dialog
});
test("a single part opens a drawing too, but takes the place it was given on an open model", async () => {
  const n = tabs(); build3d(calc("shaft")); expect(tabs()).toBe(n);
  build3d(calc("key", { at: [20, 0, 0] })); expect([tabs(), doc().mech.length]).toEqual([n, 2]);
  await pause(); build3d(calc("gear")); expect([tabs(), doc().mech.length]).toEqual([n + 1, 1]);
});
test("a drawing with only lines is left alone, and a project never goes into a single part", async () => {
  commit((d) => ({ ...d, entities: [{ id: uid(), type: "line", layer: "0", p1: [0, 0], p2: [9, 0] }] }));
  const n = tabs(); build3d(calc("vise")); expect(tabs()).toBe(n + 1);
  await pause(); resetDoc(newDoc()); build3d(calc("gear")); const t = getState().activeTab; await pause(); settle(calc("vise"), "here"); expect(getState().activeTab).not.toBe(t);
});
