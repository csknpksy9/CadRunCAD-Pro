// A part that one clamping does not finish: the plan adds the next one, tells where the program stops, and knows when to end
import axios from "axios";
import { run } from "./engine";
import { setCam } from "./commandsCam";
import { setHold } from "./commandsFix";
import { followers, nearChuck, turnText } from "./camleft";
import { newSetup, newTilt } from "./cam";
import { getState, setState } from "./store";

const ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] }), frame = { o: [0, 0, 0], n: [0, 0, 1], x: [1, 0, 0] }, face = { ref: ref("e/start"), area: 10 };
const PIE = { k: "pie", name: "Ayna, biçimli geniş ayak", special: true, ok: true, h: 10, grip: 10, w: 40, H: 40, area: 900, cover: [] };
const way = { setup: { kind: "turn", dir: { std: "XY" }, flip: 1, stock: { k: "cyl", side: 0, top: 0.5, low: 0 }, org: { z: "part" }, clear: 10 }, flip: true, need: 1, faces: [face], holds: [{ ...PIE, k: "chuck", cover: [0] }, PIE] };
const said = () => getState().log.map((q) => q.msg ?? q.t ?? q.text).join("\n"), L = () => getState().doc.cam.setups, mains = () => L().filter((q) => !q.on);
let post, rest;
const start = (more) => {
  setState({ log: [], doc: { ...getState().doc, cam: undefined, features: [{ id: "e", type: "extrude", name: "e", params: {} }] }, bodies: [{ id: "e", solid: true, faces: [{ f: "e/end" }, { f: "e/start" }] }], ribbon: "cam", mode: "3d" });
  setCam((c) => ({ ...c, mach: { kind: "mt" }, setups: [newSetup(c, "turn")], ...more }));
};
beforeEach(() => {
  rest = (n) => (n > 1 ? { left: [], ways: [], same: [], hidden: 0 } : { left: [face], ways: [way], same: [], hidden: 0 });
  post = vi.spyOn(axios, "post").mockImplementation(async (url, b) => (url.endsWith("/remain") ? { data: b.options === false ? { left: [face] } : rest(b.groups.length) } : { data: { features: [{ k: "front", l: 1 }, { k: "outside", d: 40, l: 40 }], sides: [], frame } }));
});
afterEach(() => post.mockRestore());
const done = async (t) => { run("CAMPLAN"); await vi.waitFor(() => expect(said()).toMatch(t), { timeout: 4000 }); await new Promise((r) => setTimeout(r, 20)); };

test("the plan adds the clamping that is needed, and planning again adds no third", async () => {
  start();
  await done(/2 bağlamada bitiyor/);
  expect(mains().map((q) => q.name)).toEqual(["Bağlama 1", "Bağlama 2"]);
  const [a, b] = mains();
  expect(b).toMatchObject({ from: a.id, flip: 1, wcs: 55, hold: { k: "pie" } }); // the jaws that cover nothing
  expect(b.ops.length).toBeGreaterThan(0);
  expect(said()).toMatch(/DİKKAT: parça tek bağlamada bitmiyor.*M00/);
  expect(getState().camSel?.setup ?? a.id).toBe(a.id);
  setState({ log: [] });
  await done(/2 bağlamada bitiyor/);
  expect(mains()).toHaveLength(2);
});
test("a clamping that brings nothing does not stay, and the same side is not turned up twice", async () => {
  start();
  rest = () => ({ left: [face], ways: [way], same: [], hidden: 0 });
  await done(/kaldırıldı/);
  expect(mains()).toHaveLength(1);
});
test("it is left out when the person wants one clamping, and when nothing is left", async () => {
  start({ single: 1 });
  await done(/işlem oluşturuldu/);
  expect(mains()).toHaveLength(1);
  start();
  rest = () => ({ left: [], ways: [], same: [], hidden: 0 });
  await done(/tek bağlamada bitiyor/);
  expect(mains()).toHaveLength(1);
});
test("clampings are counted without their milling directions", () => {
  let c = { setups: [] };
  const a = newSetup(c, "turn"); c = { setups: [a] };
  for (let i = 0; i < 23; i++) c = { setups: [...c.setups, newTilt(c, a, ref(`f${i}`))] };
  const b = { ...newSetup(c, "turn"), from: a.id };
  expect([b.name, b.wcs]).toEqual(["Bağlama 2", 55]);
  expect(followers({ setups: [...c.setups, b] }, a.id)).toEqual([b]);
  expect(turnText({ post: "fanuc", setups: [a, b] }, b)).toMatch(/M00.*G55/);
  expect(turnText({ post: "pbq", setups: [a, b] }, b)).toMatch(/Bağlama 1 programı bitince/);
});
test("milling near the chuck is found with what stands beside it, in the half that the chuck holds", () => {
  const at = [[5, 24], [20, 70], [30, 90], [80, 95], null, [60, 64], [0, 110]], rows = at.map((_, i) => ({ r: i }));
  expect(nearChuck(rows, at, 110).map((q) => q.r).sort()).toEqual([0, 1]); // 2: its middle lies in the other half; 5 and 6 as well
  expect(nearChuck(rows.slice(3, 4), [[80, 95]], 110)).toEqual([]);
});
test("the milling near the chuck goes to the second clamping", async () => {
  const P = (f) => ref(`${f}/x`), pocket = (f) => ({ k: "pocket", z: 4, h: 5, room: 14, corner: 4, refs: [P(f)] }), side = { ref: ref("e/side"), refs: [ref("e/side"), P("a"), P("b")], n: [1, 0, 0] }, asked = [];
  const named = (f) => ({ ref: P(f), area: 5 }), near = ["a", "b", "c"];
  post.mockImplementation(async (url, b) => {
    if (url.endsWith("/spans")) return { data: { length: 100, at: b.sets.map(([q]) => (q.f[0] === "z" ? [80, 90] : [5, 20])) } };
    if (url.endsWith("/remain")) {
      const off = b.groups[0].setup.later || [], first = b.groups.length === 1, left = first ? off.map((q) => ({ ref: q, area: 5 })) : [];
      asked.push(off.length);
      return { data: b.options === false ? { left: off.map((q) => ({ ref: q })) } : { left, same: [], hidden: 0, ways: left.length ? [{ ...way, need: left.length, faces: left, holds: [{ ...PIE, cover: [2] }] }] : [] } };
    }
    const tilt = !!b.setup.base;
    return { data: { features: tilt ? [...near, "z"].map(pocket) : [{ k: "front", l: 1 }, { k: "outside", d: 40, l: 100 }], sides: tilt ? [] : [side], frame: tilt ? { ...frame, n: [1, 0, 0] } : frame } };
  });
  start();
  setState({ bodies: [{ id: "e", solid: true, faces: [{ f: "e/end" }, { f: "e/side" }, ...near.map((f) => ({ f: `${f}/x` })), { f: "z/x" }] }] });
  await done(/bağlamada bitiyor/);
  const [a, b] = mains(), made = (id) => L().filter((q) => q.on === id).flatMap((q) => q.ops.flatMap((o) => (o.refs || []).map((r) => r.f[0])));
  expect(a.later.map((q) => q.f[0])).toEqual(["a", "b"]); // the jaws of the second clamping cover c
  expect([...new Set(made(a.id))].sort()).toEqual(["c", "z"]);
  expect([...new Set(made(b.id))].sort()).toEqual(["a", "b"]);
  expect(said()).toMatch(/Aynaya yakın 2 yüzeyin/);
});
test("holes that only the other end is near to are drilled in the second clamping", async () => {
  const H = (f, drill) => ({ k: "hole", off: true, d: 3.2, depth: 46, top: 0, bot: -46, through: true, x: 30, y: 0, refs: [ref(f)], fit: { drill, spot: null } }), far = { d: 3.2, l: 51, out: 200, hd: 12, hl: 150, ld: 46.9 }, near = { d: 3.2, l: 51, out: 54, hd: 28, hl: 40, ld: 17 };
  post.mockImplementation(async (url, b) => {
    const open = (b.groups?.[0].setup.later || []).map((q) => ({ ref: q, area: 5 }));
    if (url.endsWith("/remain")) return { data: b.options === false ? { left: open } : { left: b.groups.length > 1 ? [] : open, same: [], hidden: 0, ways: b.groups.length > 1 || !open.length ? [] : [{ ...way, need: open.length, faces: open, holds: [{ ...PIE, cover: [] }] }] } };
    const back = !!b.setup.flip;
    return { data: { features: [{ k: "front", l: 1 }, { k: "outside", d: 90, l: 150 }, back ? H("h/x", near) : { ...H("h/x", far), fit: { why: "derin", d: 3.2, h: 46, ld: 46.9 } }, H("k/x", back ? near : { ...far, ld: 15 })], sides: [], frame: { ...frame, n: [0, 0, back ? -1 : 1] } } };
  });
  start();
  setState({ bodies: [{ id: "e", solid: true, faces: [{ f: "e/end" }, { f: "h/x" }, { f: "k/x" }] }] });
  await done(/2 bağlamada bitiyor/);
  const [a, b] = mains(), made = (s) => [...new Set(s.ops.filter((o) => o.k === "drill" && o.cycle !== "spot").flatMap((o) => o.refs.map((r) => r.f)))].sort();
  expect([made(a), made(b)]).toEqual([[], ["h/x", "k/x"]]);
  expect(a.left).toEqual([]); // no warning stays for what the second one makes
  expect(said()).toMatch(/2 derin yer ikinci bağlamaya bırakıldı/);
});
test("a way of holding that a tool runs into is changed for the next one that is free", async () => {
  const chuck = { ...PIE, k: "chuck", name: "Ayna, yumuşak ayak" };
  let turned = 0;
  post.mockImplementation(async (url, b) => {
    if (url.endsWith("/paths")) return { data: { ops: Object.fromEntries(b.ops.map((o) => [o.id, { moves: [], ...(b.setup.hold?.k === "pie" ? { clash: { name: "Ayak", deep: 1 } } : {}) }])) } };
    if (url.endsWith("/remain")) { const left = b.groups.length === 1 ? [{ ref: ref("e/start"), area: 5 }] : []; return { data: b.options === false ? { left } : { left, same: [], hidden: 0, ways: left.length ? [{ ...way, need: 1, faces: left, holds: [PIE, chuck] }] : [] } }; }
    turned++;
    return { data: { features: [{ k: "front", l: 1 }, { k: "outside", d: 40, l: 100 }], sides: [], frame } };
  });
  start();
  await done(/bağlamada bitiyor/);
  expect(turned).toBeGreaterThan(2);
  expect(mains().map((s) => s.hold?.k)).toEqual([undefined, "chuck"]);
  expect(said()).toMatch(/takıma çarpıyordu, Ayna, yumuşak ayak seçildi/);
});
test("the plan picks what holds a block: no vise where it is too wide, and a choice taken back is not made again", async () => {
  const raw = { raw: 1, h: 7, grip: 7, w: 320, area: 2100, a: 90, low: 8, H: 50, ok: true }, holds = [{ ...raw, k: "side", name: "Tablaya yandan sıkma", at: [-150, 0, 150] }, { ...raw, k: "vise", name: "Mengene", ok: false }];
  post.mockImplementation(async (url, b) => (url.endsWith("/holds") ? { data: { holds } } : url.endsWith("/remain") ? { data: { left: [], ways: [], same: [], hidden: 0 } } : { data: { features: [{ k: "top", z: 0, refs: [ref("e/end")] }], sides: [], frame } }));
  start(); setCam((c) => ({ ...c, mach: { kind: "m3" }, setups: [newSetup(c, "mill")] }));
  await done(/tek bağlamada bitiyor/);
  expect(mains()[0]).toMatchObject({ hold: { k: "side", raw: 1, at: [-150, 0, 150] }, stock: { low: 8 } });
  expect(said()).toMatch(/yandan sıkma seçildi, mengene 320 mm açılmaz/);
  setHold(mains()[0].id, null); setState({ log: [] });
  await done(/tek bağlamada bitiyor/);
  expect(mains()[0].hold).toBeUndefined();
});
