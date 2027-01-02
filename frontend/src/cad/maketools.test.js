// A place that no tool of the library gets to: the plan makes the tool
import { expect, test } from "vitest";
import { newSetup, plan } from "./cam";
import { TurnStock } from "./camsim";
import { holding } from "./camtools";
import { caution, isMade, longer, slender, stouter } from "./toolfit";

test("a curved cavity gets a boring bar of its own, which goes into the library", () => {
  const cam = { setups: [], tools: [] }, s = newSetup(cam, "turn"), hole = { k: "inside", d: 1.2, big: 24, z: -16, l: 16, slim: 0.1, through: false, bowl: { drill: [12, -15.7], bar: [5, 17.5], l: 16 } };
  const { ops, tools, notes } = plan([hole], s, cam, {}), t = (o) => tools.find((q) => q.id === o.tool);
  expect(ops.map((q) => q.k)).toEqual(["tdrill", "bore", "borefin"]);
  expect(t(ops[1])).toMatchObject({ k: "tid", d: 5, lead: 17.5, out: 19 }); expect(isMade(t(ops[1]))).toBe(true); expect(caution(t(ops[1]))).toMatch(/107,5°/);
  expect(ops[2]).toMatchObject({ pilot: 12, tip: -15.7, bot: -16 }); expect(notes.join()).not.toMatch(/tanımlayın/);
});
test("a blade deep enough for the shoulder is made, and none that would bend", () => {
  const cam = { setups: [], tools: [] }, s = newSetup(cam, "turn"), ask = (l, d) => { const r = plan([{ k: "outside", d: 110, l: 60 }, { k: "behind", z: -20, d, h: 10, l }], s, cam, {}); return [r.tools.find((q) => q.id === r.ops.find((o) => o.k === "tback").tool), r.notes.join()]; };
  const [t, n] = ask(30, 20); expect(t.dep).toBeGreaterThan(47); expect(t.made).toBe(1); expect(n).not.toMatch(/Omuz arkası için/);
  expect(ask(2, 20)[1]).toMatch(/ikinci bağlamada/);
});
test("a cutter that touches with its shank or holder is made longer, a needle is exchanged for a stouter ball", () => {
  const t = { k: "flat", d: 10, l: 22 }, a = longer(t, { holder: 12.3 }, holding(t)), b = longer({ ...t, ds: 16 }, { shank: 8 }, holding({ ...t, ds: 16 }));
  expect(a.out).toBeGreaterThanOrEqual(holding(t).at(-1)[1] + 12.3); expect(a.made).toBe(1); expect(b.ln).toBeGreaterThanOrEqual(30); expect(b.dn).toBeLessThan(10);
  const s = { k: "ball", d: 1, l: 4 }; expect(longer(s, { holder: 30 }, holding(s))).toBeNull();
  const q = stouter(s, { holder: 30 }, holding(s)); expect(q.d).toBeGreaterThan(1); expect(slender(q)).toBeLessThanOrEqual(10);
});
test("the body of a slim boring bar is no wider than the bar: no false collision in its hole", () => {
  const box = { box: [-10, -10, -20, 10, 10, 0] }, T = new TurnStock(box), bar = { id: "b", k: "tid", ins: "D", ang: 55, lead: 3, rc: 0.1, d: 2.2, out: 9 }, dr = { id: "d", k: "drill", d: 4.1, ang: 118 };
  T.cut({ a: [0, 0, 2], b: [0, 0, -7], rapid: false }, dr, { k: "tdrill" });
  const deep = [[2.15, 2], [2.15, -5], [1.8, -4.8], [1.8, 2]].map(([x, z]) => [x, 0, z]).reduce(([was, m], b) => { if (was) { const q = { a: was, b, rapid: false }; m = Math.max(m, T.body(q, bar, { k: "borefin" }).part); T.cut(q, bar, { k: "borefin" }); } return [b, m]; }, [null, 0])[1];
  expect(deep).toBe(0);
});
test("a pocket or hole narrower than every cutter of the library gets one ground for it, as long as it can be made", () => {
  const cam = { setups: [], tools: [] }, s = newSetup(cam, "mill"), ref = (i) => [{ f: `a/${i}`, i: 0 }], pocket = (h) => plan([{ k: "pocket", room: 0.9, h, z: -h, corner: 0.45, refs: ref(1) }], s, cam, {});
  const a = pocket(3), made = a.tools.filter((t) => t.made);
  expect(a.ops.map((q) => q.k)).toContain("pocket"); expect(made.length).toBeGreaterThan(0); made.forEach((t) => { expect(t.d).toBeLessThan(0.9); expect(t.l).toBeGreaterThan(3); expect(isMade(t)).toBe(true); });
  const b = pocket(40); expect(b.ops).toEqual([]); expect(b.notes.join()).toMatch(/yapılamaz/);
});
test("a counterbore deep inside of the part is plunged with a tool of its own size, a shallow one is milled", () => {
  const cam = { setups: [], tools: [] }, s = newSetup(cam, "mill"), ref = (i) => [{ f: `a/${i}`, i: 0 }], ask = (out) => plan([{ k: "hole", d: 13, depth: 12, top: -44, bot: -56, through: true, refs: ref(1), bore: { d: 19, depth: 7, refs: ref(2), floors: ref(3) }, fit: { drill: { d: 13, l: 44, ds: 20, out, hd: 34, hl: 42, ld: 12 } } }], s, cam, {});
  const a = ask(210), o = a.ops.find((q) => /havşa/.test(q.name)), t = a.tools.find((q) => q.id === o.tool);
  expect(o).toMatchObject({ k: "drill", depth: 7 }); expect(t).toMatchObject({ k: "cbore", d: 19, out: 210, made: 1 }); expect(caution(t)).toMatch(/katı/);
  expect(ask(50).ops.find((q) => /havşa/.test(q.name)).k).toBe("helix");
});
