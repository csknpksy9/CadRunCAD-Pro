import { cutName, cutOf, otherMaterial, fitsMachine, leftOut, machining, newCam, newOp, newSetup, newTilt, plan, spindleOf } from "./cam";
import { MillStock, TurnStock, between, dents, sharp } from "./camsim";
import { MATERIALS } from "./featuredefs";

// A round bar along X as the backend sends it, with flat ends; `box` gives a plate with a large hole instead
function round(R, L, o = [0, 0, 0], corner = 0) {
  const positions = [], indices = [], faces = [], N = 48, put = (...P) => P.forEach((p) => { indices.push(positions.length / 3); positions.push(p[0] + o[0], p[1] + o[1], p[2] + o[2]); });
  const at = (x, r, i) => [x, r * Math.cos((i * 2 * Math.PI) / N), r * Math.sin((i * 2 * Math.PI) / N)], face = (f, more, fn) => { const s = indices.length; fn(); faces.push({ f, i: 0, n: 1, p: o, s, c: indices.length - s, ...more }); };
  face("r/s/a", { t: "cylinder", r: R, ax: { o, n: [-1, 0, 0] } }, () => { for (let i = 0; i < N; i++) put(at(0, R, i), at(L, R, i), at(L, R, i + 1), at(0, R, i), at(L, R, i + 1), at(0, R, i + 1)); });
  for (const x of [0, L]) face(`r/s/${x}`, { t: "plane", fr: { o, n: [1, 0, 0] } }, () => { for (let i = 0; i < N; i++) put(at(x, corner || R, i), at(x, corner || R, i + 1), corner ? at(x, R, i) : [x, 0, 0]); });
  return { positions, indices, faces };
}
test("the axis of a turned part is found wherever it lies", () => {
  expect(spindleOf(round(20, 240))).toMatchObject({ dir: { f: "r/s/a" }, flip: 1, say: "X" });
  expect(spindleOf(round(20, 10, [50, 30, 0]))).toMatchObject({ say: "X" }); // a disc
  expect(spindleOf(round(20, 10, [0, 0, 0], 60))).toBeNull(); // a hole in a plate
  expect(spindleOf({ faces: [] })).toBeNull();
});
test("a clamping has to suit the machine", () => {
  const c = { ...newCam(), mach: { kind: "ty" } }, m = newSetup(c, "mill"), t = newSetup(c, "turn"), a = newTilt(c, t, {}), d = { ...c, setups: [m, t, a, newTilt(c, m, {})] };
  const fit = (kind) => d.setups.map((s) => fitsMachine({ ...d, mach: { kind } }, s));
  expect([fit("ty"), fit("mt"), fit("t2"), fit("m3"), fit("m5"), fit()]).toEqual([[false, true, true, false], [false, true, true, false], [false, true, false, false], [true, false, false, false], [true, false, false, true], [true, true, true, true]]);
});
test("a keyway is finished with a cutter that has room in it", () => {
  const c = newCam(), r = plan([{ k: "pocket", z: -5, h: 5, room: 12, corner: 6, refs: [{ f: "K/start", i: 0, n: 1, p: [0, 0, 0] }] }], newSetup(c, "mill"), c), o = r.ops.find((q) => q.k === "contour");
  expect(r.tools.find((t) => t.id === o.tool).d).toBeLessThan(12);
});
test("without a Y axis only keyways are milled from the side, with a cutter of their width", () => {
  const c = { ...newCam(), mach: { kind: "tc" } }, t = newSetup(c, "turn"), ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] }), r = plan([{ k: "top", z: 0, h: 2, refs: [ref("flat")] }, { k: "pocket", z: -5, h: 5, room: 12, corner: 6, refs: [ref("a")] }, { k: "pocket", z: -5, h: 5, room: 30, corner: 4, refs: [ref("b")] }], newTilt(c, t, {}), { ...c, setups: [t] }, { noY: true });
  expect(r.ops.map((o) => [o.k, o.refs[0].f, r.tools.find((q) => q.id === o.tool).d])).toEqual([["slot", "a", 12]]);
  expect(r.notes.some((n) => n.includes("Y ekseni"))).toBe(true);
});
test("the part is cut off after everything that is milled in the same clamping", () => {
  const c = newCam(), op = (k) => ({ ...newOp(k, { id: "t" }, {}), id: k }), t = { ...newSetup(c, "turn"), ops: ["tface", "partoff", "tfinish"].map(op) }, a = { ...newTilt({ ...c, setups: [t] }, t, {}), id: "a", ops: [op("pocket")] }, d = { ...c, setups: [t, a] };
  const order = (cam, id) => machining(cam, id).map((q) => [q.s.id, ...q.ops.map(([o, i]) => o.k + i)]);
  expect(order(d, t.id)).toEqual([[t.id, "tface0"], ["a", "pocket0"], [t.id, "tfinish2"], [t.id, "partoff1"]]);
  expect(order(d, "a")).toEqual(order(d, t.id)); // whichever of the clamping is chosen
  expect(order({ ...c, setups: [t] }, t.id)).toEqual([[t.id, "tface0", "tfinish2", "partoff1"]]);
  expect([leftOut({ ...d, post: "pbq" }), leftOut({ ...d, post: "mazak" }), leftOut({ ...d, post: "pbq", setups: [t, { ...a, ops: [{ ...op("pocket"), off: 1 }] }] })]).toEqual([[a.name], [], []]);
});
test("a direction that is finished at once has its finishing before the others open the part", () => {
  const c = newCam(), op = (k) => ({ ...newOp(k, { id: "t" }, {}), id: k }), t = { ...newSetup(c, "turn"), ops: ["trough", "tfinish"].map(op) }, side = (id, x) => ({ ...newTilt({ ...c, setups: [t] }, t, {}), id, ops: [op("pocket"), op("contour")], ...x });
  const order = (x) => machining({ ...c, setups: [t, side("a", x), side("b")] }, t.id).map((q) => [q.s.id, ...q.ops.map(([o]) => o.k)]);
  expect(order({ whole: 1 })).toEqual([[t.id, "trough"], ["a", "pocket", "contour"], ["b", "pocket"], [t.id, "tfinish"], ["b", "contour"]]);
  expect(order({})).toEqual([[t.id, "trough"], ["a", "pocket"], ["b", "pocket"], [t.id, "tfinish"], ["a", "contour"], ["b", "contour"]]);
});
test("what is milled from the side shows in the turned shape", () => {
  const F = { o: [0, 0, 0], x: [1, 0, 0], n: [0, 0, 1] }, G = { o: [0, 0, 0], x: [0, 0, 1], n: [1, 0, 0] }; // the tool comes along x, over the shaft
  const T = new TurnStock({ box: [-20, -20, -100, 20, 20, 0] }), S = new MillStock({ box: [-100, -20, -20, 0, 20, 20], outline: [[-100, -20, 0, -20, 0, 20, -100, 20, -100, -20]] }), to = between(G, F), back = between(F, G);
  expect(to(-50, 0, 20).map((v) => v + 0)).toEqual([20, 0, -50]);
  S.seen(T, to); S.cut({ a: [-60, 0, 15], b: [-40, 0, 15] }, { R: 5, h: () => 0 });
  const { D, n, m } = dents(T, (...q) => S.gone(back(...q))), at = (z, deg) => D[Math.round(((z + 100) / 100) * n) * (m + 1) + Math.round((deg / 360) * m)];
  expect(at(-50, 0)).toBeCloseTo(15, 1); expect(at(-50, 360)).toBeCloseTo(15, 1);
  expect([at(-50, 180), at(-10, 0), at(-50, 40)]).toEqual([Infinity, Infinity, Infinity]);
});
test("a wall stands upright in the drawn outline, and a slope stays a slope", () => {
  const R = Array.from({ length: 101 }, (_, k) => (k <= 40 ? 15 : k <= 60 ? 20 : k <= 70 ? 20 + (k - 60) * 0.1 : 21));
  expect(sharp(R, 0, 0.1).map((p) => p.map((v) => +v.toFixed(2)))).toEqual([[0, 15], [4.05, 15], [4.05, 20], [6, 20], [7, 21], [10, 21]]);
});
test("a shoulder towards the chuck gets its own operation before finishing", () => {
  const c = newCam(), s = newSetup(c, "turn"), r = plan([{ k: "outside", d: 40, l: 240 }, { k: "behind", z: -200, d: 30, h: 4, l: 40 }], s, c), o = r.ops.map((q) => q.k);
  expect(o.slice(0, 3)).toEqual(["trough", "tback", "tfinish"]);
  expect(r.tools.find((t) => t.id === r.ops[1].tool)).toMatchObject({ k: "groove", w: 3 });
  expect(plan([{ k: "outside", d: 40, l: 240 }], s, c).ops.map((q) => q.k)).not.toContain("tback");
});
test("every material that is offered has cutting values of its own kind", () => {
  const turn = Object.fromEntries(Object.keys(MATERIALS).map((m) => [m, cutOf(m).turn]));
  expect(turn).toMatchObject({ "Çelik": 200, "S355 çelik": 200, "C45 çelik": 200, "42CrMo4 (ıslah)": 150, "Paslanmaz çelik": 140, "Alüminyum 7075-T6": 400, "Titanyum": 50, "Ti-6Al-4V": 50, "Pirinç": 250, "Bakır": 220, "POM": 300, "Naylon (PA)": 300, "ABS": 300, "PLA": 300 });
  expect(Object.keys(MATERIALS).filter((m) => !cutName(m))).toEqual(["Beton", "NBR kauçuk (70 Shore A)", "EPDM kauçuk (70 Shore A)", "Silikon kauçuk (70 Shore A)"]); // are not machined
  expect(["AISI 316L", "EN AW-6082", "Ti6Al4V", "Titanyum alaşımı (Al, V)", "St37", "GGG40", "CuZn39Pb3", "Kumaş"].map(cutName)).toEqual(["Paslanmaz çelik", "Alüminyum", "Titanyum", "Titanyum", "Çelik", "Dökme demir", "Pirinç", null]);
  expect(newCam("Ti-6Al-4V").mat).toBe("Ti-6Al-4V");
});
test("says when the part is of another material than the cutting values", () => {
  const b = [{ id: "r", src: "r" }], doc = (mat, part) => ({ cam: { ...newCam(), mat }, mats: { r: part } });
  expect(otherMaterial(doc("Çelik", "Ti-6Al-4V"), b)).toEqual({ name: "Ti-6Al-4V", use: "Ti-6Al-4V" });
  expect([otherMaterial(doc("Ti-6Al-4V", "Ti-6Al-4V"), b), otherMaterial(doc("Çelik", "C45 çelik"), b), otherMaterial(doc("Çelik"), b)]).toEqual([null, null, null]);
  expect(otherMaterial(doc("Çelik", "Kumaş"), b)).toEqual({ name: "Kumaş", use: null });
});
