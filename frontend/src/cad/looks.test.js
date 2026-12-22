import { lookOfBody } from "./looks";

const F = (id, type, params = {}) => ({ id, type, name: id, params, suppressed: false });
const doc = {
  features: [F("c0", "component", { part: "p" }), F("c1", "component", { part: "p" }), F("c2", "component", { part: "two" })],
  looks: { c1: { k: "wood" } }, mats: { y: "Bakır" },
  parts: { p: { features: [F("b", "box"), F("r", "fillet")], looks: { b: { k: "gloss", color: "#00ff00" } } }, two: { features: [F("x", "box"), F("y", "box")], looks: { x: { k: "glass" } } } },
};
test("a body in a component takes the look of its part, unless the component has its own", () => {
  expect(lookOfBody(doc, "c0")).toMatchObject({ k: "gloss", color: "#00ff00" });
  expect(lookOfBody(doc, "c1").k).toBe("wood");
  expect(lookOfBody(doc, "c2/x").k).toBe("glass");
});
test("without a look the material decides, only when asked", () => {
  expect(lookOfBody(doc, "c2/y")).toBe(null);
  expect(lookOfBody(doc, "c2/y", true).k).toBe("copper");
});
