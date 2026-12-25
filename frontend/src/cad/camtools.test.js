import { GROUPS, LIBRARY, TOOL_KINDS, cutting, faulty, freshTool, holding, newTool, sentTool, toolName, widest } from "./camtools";
import { MACHINES, OPS, autoValues, fitsOp, newCam } from "./cam";

test("every kind has a group, a tool to start from and an outline that can be drawn", () => {
  const G = new Set(GROUPS.map((g) => g[0]));
  for (const [k, D] of Object.entries(TOOL_KINDS)) {
    const t = freshTool(k);
    expect([k, G.has(D.g), faulty(t)]).toEqual([k, true, null]);
    if (D.turn) continue;
    const P = cutting(t);
    expect(P.flat().every(Number.isFinite)).toBe(true);
    expect(widest(t)).toBeGreaterThan(0);
    expect(holding(t).length).toBeGreaterThan(0);
  }
});
test("the library holds only tools that can be made", () => { for (const t of LIBRARY) expect([toolName(t), faulty(t)]).toEqual([toolName(t), null]); });
test("a changed size reaches what is sent for the paths", () => {
  const t = { ...freshTool("flat"), d: 14.5 };
  expect(sentTool(t).d).toBe(14.5);
  expect(widest(t)).toBeCloseTo(7.25);
  expect(faulty({ ...t, d: 0 })).toBeTruthy();
});
test("numbers are not given twice", () => { const a = newTool([], freshTool("flat")), b = newTool([a], freshTool("drill")); expect([a.n, b.n]).toEqual([1, 2]); });
test("own cutting values of a tool are used by its operations", () => {
  const cam = newCam(), t = { ...freshTool("flat"), id: "x", n: 1, d: 10, vc: 100 }, a = autoValues({ k: "pocket" }, t, cam);
  expect(a.s).toBe(Math.round((100 * 1000) / (Math.PI * 10)));
});
test("every operation finds a tool in the library, every machine has a text", () => {
  for (const k of Object.keys(OPS)) expect([k, LIBRARY.some((t) => fitsOp(k, t))]).toEqual([k, true]);
  for (const m of Object.values(MACHINES)) expect(m.l && m.t).toBeTruthy();
});
