import { closeTab, commit, getState, goSpace, newDoc, newTab, resetDoc, saved, setState, switchTab, tabDirty, undo, untouched } from "./store";

const line = { id: "a", type: "line", p1: [0, 0], p2: [10, 0], layer: "0", color: "BYLAYER" };
const draw = (id) => commit((d) => ({ ...d, entities: [...d.entities, { ...line, id }] }));

test("every tab remembers its own unsaved changes and its own file", () => {
  resetDoc(newDoc(), { file: "C:\\a.cadrun" });
  const a = getState().activeTab;
  expect(tabDirty(a)).toBe(false);
  draw("a"); newTab();
  const b = getState().activeTab;
  expect([tabDirty(a), tabDirty(b), untouched(), getState().file]).toEqual([true, false, true, null]);
  switchTab(a);
  expect([getState().dirty, getState().file]).toEqual([true, "C:\\a.cadrun"]);
  saved(a, getState().doc, { file: "C:\\b.cadrun", name: "b" });
  expect([getState().dirty, getState().file, getState().doc.name]).toEqual([false, "C:\\b.cadrun", "b"]);
  undo();
  expect(getState().dirty).toBe(true);
  closeTab(b);
});

test("what is drawn while the file is written stays unsaved", () => {
  resetDoc(newDoc()); draw("a");
  const { doc, activeTab } = getState();
  draw("b"); saved(activeTab, doc, { file: "x.cadrun", name: "x" });
  expect([getState().dirty, getState().doc.entities.length, getState().doc.name]).toEqual([true, 2, "x"]);
});

test("any change of the drawing counts as unsaved, looking at a sheet does not", () => {
  resetDoc(newDoc());
  goSpace({ kind: "layout", id: "L1" }); goSpace(null); setState({ grid: false });
  expect(getState().dirty).toBe(false);
  setState((s) => ({ doc: { ...s.doc, layers: s.doc.layers.slice(1) } })); // as the layer window does
  expect(getState().dirty).toBe(true);
});
