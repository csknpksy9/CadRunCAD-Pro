import { getState, newDoc, resetDoc } from "./store";
import { run } from "./engine";
import { addAssembly } from "./commandsAsm";
import { drawMissing, offerMissing, offers } from "./commandsGuess";

const I = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], at = (x) => [1, 0, 0, x, 0, 1, 0, 0, 0, 0, 1, 0], comp = (id, part) => ({ id, type: "component", name: part, params: { part, m: I }, suppressed: false });
const DATA = () => ({ components: [comp("c1", "p1"), comp("c2", "p2")], gaps: [{ file: "Lama 40x5 - 200", m: at(10) }, { file: "Kol", m: I }],
  parts: { p1: { name: "Gövde", features: [{ id: "i1", type: "imported", params: {}, suppressed: false }] }, p2: { name: "Alt", gaps: [{ file: "Lama 40x5 - 200", m: at(20), hidden: true }], features: [comp("c3", "p1")] } } });
test("missing standard parts are only offered, and drawn once confirmed, in every place, marked as estimated", () => {
  resetDoc(newDoc()); addAssembly(DATA(), "Montaj"); const count = () => Object.keys(getState().doc.parts).length;
  expect(count()).toBe(2); offerMissing(); expect(getState().dialog).toBe("guess"); expect(count()).toBe(2); // nothing by itself
  const q = offers().find((x) => x.got); expect([q.n, q.got.L]).toEqual([2, 200]);
  drawMissing([{ key: q.key, file: q.file, ...q.got, axis: "z", mid: false }]);
  const d = getState().doc, [id, p] = Object.entries(d.parts).find(([, x]) => x.guess); expect(p.name).toBe("Lama 40x5 - 200 (tahmini)");
  const sub = Object.values(d.parts).find((x) => x.name === "Alt"); expect(d.features.filter((f) => f.params.part === id).map((f) => f.params.m[3])).toEqual([10]); expect(sub.features.filter((f) => f.params.part === id).map((f) => f.params.m[3])).toEqual([20]); expect(sub.features.find((f) => f.params.part === id).suppressed).toBe(true);
  expect(sub.gaps).toBeUndefined(); expect(d.gaps.map((g) => g.file)).toEqual(["Kol"]); expect(offers().map((x) => x.file)).toEqual(["Kol"]);
  run("U"); expect(count()).toBe(2); expect(offers()).toHaveLength(2);
});
test("nothing is offered where no name says enough", () => {
  resetDoc(newDoc()); const { parts, components } = DATA(); delete parts.p2.gaps; addAssembly({ parts, components, gaps: [{ file: "Kol", m: I }] }, "Montaj"); getState(); offerMissing(); expect(getState().dialog).toBeFalsy();
  run("MISSINGPARTS"); expect(getState().dialog).toBe("guess");
});
test("the mark is written in the language of the program", async () => {
  const { setLang } = await import("@/i18n"); await setLang("de"); resetDoc(newDoc()); addAssembly(DATA(), "Montaj"); const q = offers().find((x) => x.got); drawMissing([{ key: q.key, file: q.file, ...q.got }]);
  expect(Object.values(getState().doc.parts).some((p) => p.name === "Lama 40x5 - 200 (geschätzt)")).toBe(true); await setLang("tr");
});
