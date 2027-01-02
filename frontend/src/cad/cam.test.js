import { Crib, autoValues, dropSetup, fitsOp, newCam, newSetup, newSub, newTilt, handedOver, leftFor, plan, putTilt, ready, suits, threadOf, toolName } from "./cam";
import { MillStock, TurnStock, arcPoints, insertOf, pieces, profileOf } from "./camsim";
import { demands, facing, feedForRa, lensOn, onFaces, sizesOn, turnedTo, zone } from "./tbm";

const ref = (f) => ({ f, i: 0, n: 1, p: [0, 0, 0] });
const hole = (d, depth, id, o = {}) => ({ k: "hole", d, depth, through: true, x: 0, y: 0, refs: [ref(`${id}/s/0.1`)], sink: null, bore: null, ...o });
const TOP = { k: "top", z: 0, h: 1 }, POCKET = { k: "pocket", z: -8, h: 8, room: 28, corner: 5, refs: [ref("e2/end")] };
const cam = newCam("Çelik"), mill = newSetup(cam, "mill"), kinds = (r) => r.ops.map((o) => (o.k === "drill" ? o.cycle : o.k));
const toolOf = (r, o) => r.tools.find((t) => t.id === o.tool);

test("a part is planned in a sensible order with fitting tools", () => {
  const r = plan([TOP, POCKET, hole(8, 20, "h1"), hole(6.8, 20, "h2"), { k: "outline", z: -20, h: 20 }], mill, cam, { features: [{ id: "h2", type: "hole", params: { size: "M8", kind: "tap" } }] });
  expect(kinds(r)).toEqual(["face", "pocket", "spot", "drill", "drill", "tap", "contour", "contour"]);
  expect(toolOf(r, r.ops[1]).d).toBeLessThanOrEqual(28 * 0.7);
  expect(toolOf(r, r.ops[6]).d).toBe(10); // goes into corners of radius 5
  expect(r.ops.filter((o) => o.cycle === "drill").map((o) => toolOf(r, o).d)).toEqual([6.8, 8]);
  expect(new Set(r.tools.map((t) => t.n)).size).toBe(r.tools.length);
  expect(threadOf(hole(5, 9, "zz"), [])).toBeNull();
});
test("deep holes are pecked, large ones milled, counterbores made after the drill", () => {
  const r = plan([hole(6, 40, "a"), hole(30, 20, "b"), hole(9, 20, "c", { bore: { d: 15, depth: 9, refs: [ref("c/cb")] } })], mill, cam);
  expect(r.ops.find((o) => o.name === "Delme Ø6").cycle).toBe("peck");
  const big = r.ops.find((o) => o.k === "helix" && o.solid && o.depth === undefined), cb = r.ops.find((o) => o.depth === 9);
  expect(toolOf(r, big).d).toBeLessThanOrEqual(16);
  expect([cb.d, r.ops.indexOf(cb) > r.ops.findIndex((o) => o.name === "Delme Ø9")]).toEqual([15, true]);
});
test("open steps are roughed as a whole and what is left in narrow pockets again", () => {
  const r = plan([{ k: "step", z: -5, h: 5, room: 60, corner: null, refs: [ref("s/end")] }, { ...POCKET, room: 9, corner: null }, { ...POCKET, room: 40 }], mill, cam);
  expect(r.ops.slice(0, 2).map((o) => [o.k, o.rest, o.bot])).toEqual([["rough", undefined, -8], ["rough", 1, -8]]);
  expect(toolOf(r, r.ops[1]).d).toBeLessThan(9);
});
test("turning", () => {
  const r = plan([{ k: "front", z: 0, h: 1 }, { k: "outside", d: 50, l: 80 }, { k: "groove", z0: -40, z1: -35, d: 34, h: 3, w: 5 }, { k: "inside", d: 24, big: 30, z: -30, l: 30, through: false }], newSetup(cam, "turn"), cam);
  expect(kinds(r)).toEqual(["tface", "trough", "tdrill", "bore", "borefin", "tfinish", "groove", "partoff"]);
  expect(r.ops[3].pilot).toBe(toolOf(r, r.ops[2]).d);
});
test("cutting values follow tool and material, and typed ones stay", () => {
  const c = { ...cam, tools: [{ id: "t", k: "flat", d: 10, z: 3, mat: "carb" }] }, q = ready({ id: "o", k: "rough", tool: "t" }, c);
  expect(q.s).toBe(Math.round((1000 * 140) / (Math.PI * 10)));
  expect(q.f).toBeCloseTo(q.s * 3 * 0.06, -1);
  expect(ready({ id: "o", k: "rough", tool: "t", s: 1000 }, c)).toMatchObject({ s: 1000, f: 180 });
  expect(autoValues({ k: "rough" }, { k: "flat", d: 1, z: 2 }, c).s).toBe(8000); // the limit of the machine
  expect(ready({ k: "tfinish", tool: "t", s: 900 }, c).vc).toBeUndefined();
  const tap = autoValues({ k: "drill", cycle: "tap" }, { k: "tap", d: 6, pitch: 1, mat: "hss" }, c);
  expect(tap.f).toBe(tap.s);
  const crib = new Crib([]); crib.drill(8); crib.drill(8);
  expect([crib.tools.length, toolName(crib.tools[0])]).toEqual([1, "Matkap Ø8"]);
});

// ---------- tolerances ----------
const F = (f, p, n) => ({ f, i: 0, p, fr: { n } });
test("a tolerance chooses how a hole is finished", () => {
  const rows = [hole(10, 20, "a"), hole(12, 20, "b"), hole(30, 20, "c"), hole(9, 20, "d")], pmi = [
    { id: 1, k: "dia", refs: [ref("a/s/0.1")], v: 10, tol: { t: "fit", code: "H7/g6" } }, { id: 2, k: "dia", refs: [ref("b/s/0.1")], v: 12, tol: { t: "dev", up: 0.2, lo: 0.1 } },
    { id: 3, k: "dia", refs: [ref("c/s/0.1")], v: 30, tol: { t: "dev", up: 0.03, lo: 0 } }, { id: 4, k: "rough", refs: [ref("d/s/0.1")], ra: 0.8 }];
  const D = demands(rows, pmi, cam), W = rows.map((h) => D.ways.get(h));
  expect(W.map((w) => w.way)).toEqual(["ream", "helix", "bore", "ream"]);
  expect([W[0].code, W[1].d, W[2].d]).toEqual(["H7", 12.15, 30.015]);
  const r = plan(rows, mill, cam, D);
  expect(r.ops.find((o) => o.cycle === "ream" && toolOf(r, o).d === 10).refs).toHaveLength(1);
  expect(r.ops.find((o) => o.d === 12.15).k).toBe("helix");
  expect(r.ops.some((o) => o.name === "Delme Ø9,8")).toBe(true);
  expect(zone(pmi[0], 10, false)).toEqual([-0.005, -0.014]);
});
test("a wide hole that must be bored gets a boring bar", () => {
  const h = hole(30, 20, "c"), D = demands([h], [{ id: 3, k: "dia", refs: h.refs, v: 30, tol: { t: "dev", up: 0.03, lo: 0 } }], cam), r = plan([h], mill, cam, D), b = r.ops.find((o) => o.cycle === "bore");
  expect(toolOf(r, b).d).toBeCloseTo(30.015, 6);
  expect(r.ops.find((o) => o.k === "helix").d).toBeCloseTo(29.5, 6);
});
test("walls are machined to the middle of the tolerance", () => {
  const faces = [F("e2/s/a", [0, 0, 0], [0, 1, 0]), F("e2/s/b", [0, 20, 0], [0, -1, 0]), F("e1/s/a", [0, 0, 0], [0, -1, 0]), F("e1/s/b", [0, 80, 0], [0, 1, 0])];
  expect([facing(faces[0], faces[1]), facing(faces[2], faces[3])]).toEqual([-1, 1]);
  const D = demands([POCKET], [{ id: 1, k: "dist", refs: [ref("e2/s/a"), ref("e2/s/b")], v: 20, tol: { t: "dev", up: 0.1, lo: 0 } }, { id: 2, k: "dist", refs: [ref("e1/s/a"), ref("e1/s/b")], v: 80, tol: { t: "dev", up: 0, lo: -0.2 } }], cam, faces);
  expect(D.walls([POCKET])).toEqual({ allow: -0.025 }); // the pocket wider, so each wall further out
  expect(D.outside()).toEqual({ allow: -0.05 }); // the block narrower
  expect(feedForRa(1.6, 0.4)).toBeGreaterThan(0.1);
});
test("turning takes every diameter to the middle of its own tolerance", () => {
  const dia = (id, f, v, code, k = "dia") => ({ id, k, refs: [ref(f)], v, tol: { t: "fit", code } }), r = (f) => ({ f, i: 0 });
  const rows = [{ k: "outside", d: 40, l: 80, rounds: [r("r/s/1"), r("r/s/2"), r("r/s/3")] }, { k: "groove", z0: -40, z1: -36, d: 28, h: 3, w: 4 }, { k: "inside", d: 16, big: 16, z: -20, l: 20, rounds: [r("r/s/8")] }];
  const pmi = [dia(1, "r/s/1", 30, "k6"), dia(2, "r/s/2", 35, "h6"), dia(3, "r/s/8", 16, "H7"), dia(4, "x/s/9", 5, "H7"), dia(5, "r/s/3", 28, "h11")], { out, table } = turnedTo(pmi, cam, [], rows);
  expect(out.sizes.map((s) => [s.refs[0].f, s.a])).toEqual([["r/s/1", 0.00425], ["r/s/2", -0.004], ["r/s/3", -0.0325]]);
  expect(out.bore.map((s) => [s.refs[0].f, s.a])).toEqual([["r/s/8", 0.0045]]);
  expect(table.map((t) => t.id)).toEqual([1, 2, 3, 5]); // not the hole across the shaft
  expect(table[0].way).toBe("Toleransın ortasına tornalanır (Ø30,0085)");
  const p = plan(rows, newSetup(cam, "turn"), cam, { turned: sizesOn(out.sizes), bore: sizesOn(out.bore), grooves: out.sizes, tight: true }), op = (k) => p.ops.find((o) => o.k === k);
  expect([op("tfinish").sizes.length, op("borefin").sizes.length, op("groove").sizes[0].a, op("trough").sizes]).toEqual([3, 1, -0.0325, undefined]);
  expect(op("borefin").note).toContain("16,009");
  expect(turnedTo(pmi, { ...cam, tbm: { mid: 0 } }, [], rows).out).toEqual({});
});
test("turned lengths go to the middle of their tolerances, chained from the front end", () => {
  const F = (f, z, n) => ({ f, i: 0, p: [3, 0, z], fr: { n: [0, 0, n] } }), faces = [F("r/s/f", 100, 1), F("r/s/a", 60, 1), F("r/s/b", 40, -1), F("r/s/e", 0, -1)], frame = { o: [0, 0, 100], n: [0, 0, 1] };
  const len = (id, a, b, v, up, lo) => ({ id, k: "dist", refs: [ref(a), ref(b)], v, tol: { t: "dev", up, lo } }), pmi = [len(1, "r/s/f", "r/s/a", 40, 0.1, 0), len(2, "r/s/a", "r/s/b", 20, 0, -0.2), len(3, "r/s/f", "r/s/e", 100, 0.05, -0.05)];
  const rows = [{ k: "front" }, { k: "outside", d: 40, l: 100, rounds: [] }, { k: "groove", z0: -60, z1: -50, d: 28, h: 3, w: 10 }], { out, table } = turnedTo(pmi, cam, faces, rows, frame), at = (f) => out.lens.find((q) => q.refs[0].f === f)?.a;
  expect(at("r/s/a")).toBeCloseTo(-0.05, 6); expect(at("r/s/b")).toBeCloseTo(-0.05 + 0.1, 6); expect(at("r/s/f")).toBeUndefined(); expect(at("r/s/e")).toBeUndefined();
  expect(table.map((t) => t.way)).toEqual(["Toleransın ortasına tornalanır (40,05)", "Toleransın ortasına tornalanır (19,9)", "Toleransın ortasına tornalanır (100)"]);
  const p = plan(rows, newSetup(cam, "turn"), cam, { turned: lensOn(out), bore: lensOn(out), lens: out, tight: true }), op = (k) => p.ops.find((o) => o.k === k);
  expect([op("tfinish").lens.length, op("groove").z0, op("groove").z1, op("partoff").lens.length]).toEqual([2, -59.95, -50, 2]);
  const more = turnedTo([...pmi, len(4, "r/s/f", "r/s/b", 60, 0.2, 0.1)], cam, faces, rows, frame).table.map((t) => t.way); // three sizes that can not all be in the middle
  expect(more.filter((w) => w.includes("çelişiyor"))).toHaveLength(1);
  expect(turnedTo(pmi, { ...cam, tbm: { mid: 0 } }, faces, rows, frame).out).toEqual({});
});

// ---------- simulation ----------
const box = { box: [0, 0, -10, 40, 30, 0], outline: [[0, 0, 40, 0, 40, 30, 0, 30, 0, 0]] };
test("a slot of the tool's width is cut, and a rapid move through material is seen", () => {
  const S = new MillStock(box, 160), P = pieces([[0, -10, 15, 5], [0, -10, 15, -3], [1, 50, 15, -3, 500], [0, 50, 15, 5]], { k: "contour" }, false);
  expect(P.map((p) => p.rapid)).toEqual([true, false, true]);
  expect(Math.max(...P.map((p) => S.cut(p, profileOf({ k: "flat", d: 10 }))))).toBe(0);
  const at = (x, y) => S.H[Math.round((x - S.x0) / S.c) * S.ny + Math.round((y - S.y0) / S.c)];
  expect([at(20, 15), at(20, 19), at(20, 21), at(20, 11), at(20, 9)]).toEqual([-3, -3, 0, -3, 0]);
  expect(S.cut({ a: [5, 5, 5], b: [5, 5, -2], rapid: true }, profileOf({ k: "flat", d: 6 }))).toBeCloseTo(2, 5);
  const part = S.part([0, 0, 0, 40, 0, 0, 40, 30, 0, 0, 0, 0, 40, 30, 0, 0, 30, 0]);
  expect(S.compare(part).gouge).toBeCloseTo(3, 5);
});
test("a sloping move with a ball leaves the shape of the ball", () => {
  const S = new MillStock(box, 200);
  S.cut({ a: [20, 15, -2], b: [20, 15, -4], rapid: false }, profileOf({ k: "ball", d: 8 }));
  const k = Math.round((22 - S.x0) / S.c), x = S.x0 + k * S.c - 20, j = Math.round((15 - S.y0) / S.c), y = S.y0 + j * S.c - 15;
  expect(S.H[k * S.ny + j]).toBeCloseTo(-4 + 4 - Math.sqrt(16 - x * x - y * y), 4);
});
test("arcs, in the plane and turning", () => {
  const q = arcPoints([3, 0, 10, 0, 0, 0, 100], [10, 0, 0], false);
  q.forEach((p) => expect(Math.hypot(p[0], p[1])).toBeCloseTo(10, 6));
  const t = arcPoints([2, 10, 0, -5, 5, -5, 0.1], [5, 0, 0], true); // x is a radius: around z -5, x 5
  t.forEach((p) => expect(Math.hypot(p[0] - 5, p[2] + 5)).toBeCloseTo(5, 6));
});
test("turning takes the outside down and a drill opens the middle", () => {
  const S = new TurnStock({ box: [-20, -20, -50, 20, 20, 1] }), tool = { k: "tod", rc: 0.4, ang: 80, lead: 5 }, op = { k: "trough" }, at = (A, z) => A[Math.round((z - S.z0) / S.dz)];
  expect(insertOf(tool, op).reduce((m, p) => Math.min(m, p[1]), 9)).toBeCloseTo(0, 2);
  expect(S.cut({ a: [15, 0, 3], b: [15, 0, -30], rapid: false }, tool, op)).toBe(0);
  expect(at(S.out, -10)).toBeCloseTo(15, 2); expect(at(S.out, -40)).toBeCloseTo(20, 6);
  S.cut({ a: [0, 0, 3], b: [0, 0, -20], rapid: false }, { k: "drill", d: 10, ang: 118 }, { k: "tdrill" });
  expect(at(S.in, -10)).toBeCloseTo(5, 6); expect(at(S.in, -25)).toBe(0);
  expect(S.cut({ a: [10, 0, 3], b: [10, 0, -5], rapid: true }, tool, op)).toBeCloseTo(5, 1);
});

test("a tool for an operation added by hand suits the hole and the work", () => {
  const face = { k: "face", d: 50, id: "f", n: 1 }, big = { k: "flat", d: 10, id: "b", n: 2 };
  expect(suits("rough", new Crib([face])).k).toBe("flat");
  expect(suits("face", new Crib([face])).id).toBe("f");
  expect(suits("helix", new Crib([big]), { dia: 11 }).d).toBe(6);
  expect(suits("helix", new Crib([big]), { dia: 30 }).id).toBe("b");
});

test("sizes given on edges reach the faces beside them", () => {
  const F = [{ f: "p/end", i: 0, n: 1, p: [0, 0, 25], fr: { n: [0, 0, 1] } }, { f: "h/s/a", i: 0, n: 1, p: [9, 0, 12], r: 5 }, { f: "p/s/a", i: 0, n: 1, p: [0, 0, 12], fr: { n: [-1, 0, 0] } }, { f: "p/s/b", i: 0, n: 1, p: [80, 0, 12], fr: { n: [1, 0, 0] } }];
  const [d, w, r] = onFaces([{ k: "dia", v: 10, refs: [{ e: ["h/s/a", "p/end"], i: 0, p: [9, 5, 25] }] }, { k: "dist", v: 80, refs: [{ e: ["p/end", "p/s/a"], i: 0 }, { e: ["p/end", "p/s/b"], i: 0 }] }, { k: "rough", ra: 1.6, refs: [{ f: "p/end", i: 0 }] }], F);
  expect(d.refs.map((q) => q.f)).toEqual(["h/s/a"]);
  expect(w.refs.map((q) => q.f)).toEqual(["p/s/a", "p/s/b"]);
  expect(r.refs[0].f).toBe("p/end");
});

// ---------- heights, places, tilted planes, driven tools ----------
const UP = { o: [0, 0, 20], n: [0, 0, 1] }, top = F("e1/end", [0, 0, 20], [0, 0, 1]), low = F("e1/start", [0, 0, 0], [0, 0, -1]), flr = F("e2/end", [0, 0, 12], [0, 0, 1]);
const dist = (id, a, b, v, up, lo) => ({ id, k: "dist", refs: [ref(a), ref(b)], v, tol: { t: "dev", up, lo } });
test("tolerances of height and depth move the faces", () => {
  const D = demands([TOP, POCKET], [dist(1, "e1/end", "e2/end", 8, 0.1, 0), dist(2, "e1/start", "e1/end", 20, 0, -0.06)], cam, [top, low, flr], UP);
  expect(D.top.shift).toBeCloseTo(-0.03, 6); // the block 0.03 lower
  expect(D.floor(POCKET).shift).toBeCloseTo(-0.08, 6); // and the pocket 0.05 deeper, counted from there
  expect(D.table.map((q) => q.what)).toEqual(["Yükseklik 20", "Derinlik 8"]);
  const r = plan([TOP, POCKET], mill, cam, D);
  expect(r.ops.map((o) => [o.k, o.allowz])).toEqual([["face", -0.03], ["pocket", -0.08], ["contour", -0.08]]);
  const E = demands([TOP, POCKET], [dist(1, "e1/end", "e2/end", 8, 0.1, 0), dist(3, "e1/start", "e2/end", 12, 0.2, 0)], cam, [top, low, flr], UP);
  expect(E.table[1].way).toMatch(/çelişiyor/);
  expect(demands([TOP, POCKET], [dist(1, "e1/end", "e2/end", 8, 0.1, -0.1)], cam, [top, low, flr], UP).floor(POCKET)).toEqual({ fine: 1, note: expect.any(String) });
});
test("with open steps the floors get a cut of their own", () => {
  const step = { k: "step", z: -5, h: 5, room: 60, corner: null, refs: [ref("s/end")] }, s = F("s/end", [0, 0, 15], [0, 0, 1]);
  const D = demands([TOP, step, POCKET], [dist(1, "e1/end", "s/end", 5, 0.1, 0)], cam, [top, low, flr, s], UP), r = plan([TOP, step, POCKET], mill, cam, D), fin = r.ops.filter((o) => o.name === "Taban finişi");
  expect(r.ops.filter((o) => o.k === "rough").every((o) => o.allowz === 0.2)).toBe(true);
  expect(fin.map((o) => [o.top, o.allowz])).toEqual([[-4.75, -0.05], [-7.75, undefined]]);
});
test("a narrow tolerance of place asks for boring", () => {
  const geo = (id, h, v, c = "⌖") => ({ id, k: "gtol", refs: h.refs, rows: [{ c, v, d: ["A"] }] }), H = [hole(10, 20, "a"), hole(12, 20, "b"), hole(5, 20, "c"), hole(16, 20, "d")];
  const D = demands(H, [geo(1, H[0], "Ø0,03"), geo(2, H[1], "Ø0,2 Ⓜ"), geo(3, H[2], "0,02"), geo(4, H[3], "Ø0,02"), { id: 5, k: "dia", refs: H[3].refs, v: 16, tol: { t: "fit", code: "H7" } }], cam);
  expect(H.map((h) => D.ways.get(h).way)).toEqual(["bore", "drill", "drill", "ream"]);
  const r = plan([H[3]], mill, cam, D);
  expect(r.ops.map((o) => [o.cycle, toolOf(r, o).d])).toEqual([["spot", 10], ["drill", 15], ["bore", 15.8], ["ream", 16]]);
  const S = demands([], [{ id: 9, k: "gtol", refs: [ref("w/s")], rows: [{ c: "⌓", v: "0,05" }] }], cam).surface({ refs: [ref("w/s")] }, { d: 6 });
  expect(S).toMatchObject({ tol: 0.005, ae: 0.35 });
});
test("a tilted plane only takes what is square to it, and stays with its setup", () => {
  const c = { ...cam, setups: [{ ...mill, ops: [] }] }, t = newTilt(c, mill, { f: "e1/s/q2", i: 0 }), all = putTilt({ ...c, setups: [...c.setups, { id: "x", ops: [] }] }, t);
  expect(all.setups.map((s) => s.id)).toEqual([mill.id, t.id, "x"]);
  expect(dropSetup(all, mill.id).setups.map((s) => s.id)).toEqual(["x"]);
  const r = plan([{ ...TOP, refs: [ref("e1/s/q2")] }, hole(8, 10, "h"), { k: "outline", z: -20, h: 20 }, { k: "surface", refs: [ref("z")], small: null }], t, all);
  expect(kinds(r)).toEqual(["rough", "spot", "drill"]);
  const b = plan([TOP, { k: "surface", refs: [ref("e1/s/q2")], small: null }], mill, cam, { square: [{ f: "e1/s/q2", i: 0 }] });
  expect(kinds(b)).toEqual(["face", "rough"]); // the slope is left to the tilted plane
});
test("holes beside the axis of a turned part", () => {
  const r = plan([{ k: "outside", d: 60, l: 20 }, hole(6, 20, "a", { off: true })], newSetup(cam, "turn"), cam);
  expect(r.ops.slice(-3, -1).map((o) => [o.k, o.cycle])).toEqual([["drill", "spot"], ["drill", "peck"]]);
});
test("a tilted view of a stock that was cut from above", () => {
  const S = new MillStock(box, 160);
  S.cut({ a: [20, -20, -4], b: [20, 60, -4], rapid: false }, profileOf({ k: "flat", d: 60 })); // all of it 4 lower
  const T = new MillStock({ box: [0, -10, -30, 40, 0, 0], outline: [[0, -10, 40, -10, 40, 0, 0, 0, 0, -10]] }, 80);
  T.seen(S, (x, y, z) => [x, -z, y]); // looking along Y: this height is minus the Y of the other
  const at = (x, y) => T.H[Math.round((x - T.x0) / T.c) * T.ny + Math.round((y - T.y0) / T.c)];
  expect(at(20, -7)).toBeCloseTo(0, 0);
  expect(at(20, -2)).toBe(-30); // cut away over its whole length
});
test("a part turned from the bar is cut off last, with a tool that reaches the axis", () => {
  const rows = [{ k: "front", z: 0, h: 1 }, { k: "outside", d: 40, l: 240 }], s = newSetup(cam, "turn"), r = plan(rows, s, cam), o = r.ops[r.ops.length - 1];
  expect([o.k, toolOf(r, o).k, toolOf(r, o).dep >= 22]).toEqual(["partoff", "cutoff", true]);
  expect(kinds(plan(rows, { ...s, stock: { ...s.stock, low: 0 } }, cam))).not.toContain("partoff");
  expect(kinds(plan(rows, { ...s, stock: { k: "body" } }, cam))).not.toContain("partoff");
  const big = plan([{ k: "outside", d: 200, l: 40 }], s, cam);
  expect(big.notes.some((n) => n.includes("daha kalın bir kalem"))).toBe(true);
});

test("trochoidal roughing takes the whole cutting length with a thin step sideways", () => {
  const tool = { k: "flat", d: 10, l: 22, z: 4, mat: "carb" }, v = (o) => autoValues({ k: "pocket", ...o }, tool, { mat: "steel" }), a = v({}), b = v({ pattern: "troch" });
  expect(b.ap).toBe(20); expect(b.ae).toBeCloseTo(1.2); expect(b.ae).toBeLessThan(a.ae); expect(b.f).toBeGreaterThan(a.f);
});

test("the second spindle gets only what the first has left", () => {
  const cam = newCam("steel"), main = { ...newSetup(cam, "turn"), flip: 1, wcs: 54, ops: [{ id: "a", k: "trough" }, { id: "b", k: "tdrill", through: 1 }, { id: "c", k: "drill", refs: [{ f: "h/1" }] }] }, sub = newSub({ ...cam, setups: [main] }, main), all = { ...cam, setups: [main, sub] };
  expect(sub).toMatchObject({ sub: main.id, flip: 0, wcs: 55, stock: { top: 0.5, low: 0 } });
  expect(handedOver(all, sub)).toBe(2);
  const rows = [{ k: "front" }, { k: "outside" }, { k: "behind" }, { k: "inside" }, { k: "hole", off: true, refs: [{ f: "h/1" }] }, { k: "hole", off: true, refs: [{ f: "h/2" }] }];
  expect(leftFor(all, sub, rows).map((r) => r.k)).toEqual(["front", "hole"]);
  expect(dropSetup(all, main.id).setups).toEqual([]); expect(dropSetup(all, sub.id).setups).toEqual([main]);
});

test("a probe is offered for measuring only", () => {
  const crib = new Crib([], []), t = suits("probe", crib);
  expect(t).toMatchObject({ k: "probe", d: 6 }); expect(autoValues({ k: "probe" }, t, { mat: "steel" })).toEqual({ s: 0, f: 100, fz: 1000 }); expect(fitsOp("pocket", t)).toBe(false); expect(fitsOp("probe", { k: "flat" })).toBe(false);
});
test("the simulation tells when a turning tool goes into the finished part", () => {
  const ring = [0, 0, 0, 10, -25, 10, -25, 15, -55, 15, -55, 25, -85, 25, -85, 0, 0, 0], res = { box: [-26, -26, -90, 26, 26, 1], shape: [ring] }, tool = { k: "thread" }, op = { k: "thread", d: 20, pitch: 1.5 };
  const far = new TurnStock(res), near = new TurnStock(res), at = (S, z) => S.cut({ a: [9.1, 0, 5], b: [9.1, 0, z], rapid: false }, tool, op);
  at(far, -85); expect(far.gouge(op)).toBeGreaterThan(5);
  at(near, -21.25); expect(near.gouge(op)).toBe(0);
  const S = new TurnStock(res), od = { k: "tod", rc: 0.4, ang: 80, lead: 5 }, rough = { k: "trough" };
  S.cut({ a: [10, 0, 3], b: [10, 0, -24.9], rapid: false }, od, rough); expect(S.gouge(rough)).toBe(0);
  S.cut({ a: [10, 0, 3], b: [10, 0, -30], rapid: false }, od, rough); expect(S.gouge(rough)).toBeGreaterThan(4);
});

test("a small turned part: the cone of a drilled hole, and a groove narrower than half a millimetre", () => {
  const cam = { setups: [], tools: [], mat: "s235", mach: { type: "t2" } }, setup = { id: "s", kind: "turn", stock: { d: 24 }, ops: [] };
  const rows = (d, big) => [{ k: "outside", d: 20, l: 40 }, { k: "groove", z0: -30, z1: -29.6, d: 17, h: 1.5, w: 0.4 }, { k: "inside", d, big, z: -14.4, l: 12, tip: 2.4, through: false }];
  const r = plan(rows(8, 8), setup, cam), by = (k) => r.ops.find((q) => q.k === k);
  expect(by("tdrill")).toMatchObject({ bot: -14.4, name: "Delme Ø8" });
  expect(by("bore")).toBeUndefined();
  expect(r.tools.find((t) => t.id === by("groove").tool).w).toBe(0.4);
  const wide = plan([{ k: "outside", d: 60, l: 50 }, { k: "inside", d: 24, big: 24, z: -37, l: 30, tip: 7, through: false }], setup, cam);
  expect(wide.ops.find((q) => q.k === "borefin").bot).toBeCloseTo(-37 + (7 * 20) / 24, 2);
});
