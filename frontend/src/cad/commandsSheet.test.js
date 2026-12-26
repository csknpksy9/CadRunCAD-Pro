import "./commandsApp";
import { kFactor } from "./commandsSheet";
import { getState, newDoc, setState } from "./store";
import { run } from "./engine";
import { SOLID } from "./featuredefs";

test("the K factor comes back from a trial piece", () => {
  for (const [angle, r, t, k] of [[90, 2, 2, 0.44], [60, 3, 1.5, 0.4], [120, 1, 2, 0.35]]) {
    const q = (angle * Math.PI) / 180, back = (r + t) * Math.tan(Math.min(q, Math.PI / 2) / 2);
    expect(kFactor({ flat: 40 - back + 60 - back + q * (r + k * t), a: 40, b: 60, t, r, angle })).toBeCloseTo(k, 9);
  }
});
test("folding again closes the last sheet left open, and bends can be switched off and on", () => {
  const f = (id, type, params = {}) => ({ id, type, name: id, params });
  setState({ doc: { ...newDoc(), features: [f("a", "sminsert"), f("u", "smunfold")] } });
  run("SHEETFOLD"); run("SHEETFOLD");
  expect(getState().doc.features.filter((q) => q.type === "smfold").map((q) => q.params.of)).toEqual(["u"]);
  run("SHEETNOBENDS"); expect(getState().doc.features[0].suppressed).toBe(true);
  run("SHEETNOBENDS"); expect(getState().doc.features[0].suppressed).toBe(false);
});
test("every kind of sheet metal feature has its settings", () => {
  for (const k of ["smtab", "smmiter", "smswept", "smcross", "smweld", "smbreak", "smnotch", "smunfold", "smfold", "smrip", "sminsert", "smnormal", "smgusset", "smtabslot", "smvent"]) expect(SOLID[k]?.label).toBeTruthy();
});
