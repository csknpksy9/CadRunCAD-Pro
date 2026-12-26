// Projects of "Projelerim": reference results, the assemblies they become, and the drawings that are made of them by themselves
import { MACH, fresh, passes, ready, solve } from "./machcalc";
import { isProject } from "./machasm";
import { drawnParts, projectFor, withProject } from "./machproj";
import { isSolo, soloParts } from "./machsolo";
import { compose, requests, shifted, toModel, withBalloons } from "./autodraw";
import { GALLERY, jobsOf, withFlat, withSheets } from "./commandsProj";
import { COMMANDS } from "./commandsMach";
import { gctx } from "./geom";
import { countParts } from "./parts";
import { newDoc } from "./store";
import { material } from "./materials";

const KINDS = Object.keys(MACH), PROJECTS = KINDS.filter(isProject);
const made = (kind, v = {}, at) => { let n = 0; const e = { id: "h1", kind, name: MACH[kind].label, v: { ...fresh(kind), ...v }, at: at || [0, 0, 0] }, d = { ...newDoc(), mech: [e] }, q = projectFor(d, e); return { q, d, ...withProject(d, e, q, (k) => `${k}${++n}`) }; };
const mat = (n) => material(newDoc(), n);
const value = (r, label) => r.rows.find(([l]) => l.startsWith(label))?.[1];
// A projection as the server gives it, for a box from a to b in the view
const seen = (a, b) => ({ visible: [[a, [b[0], a[1]]], [[b[0], a[1]], b], [b, [a[0], b[1]]], [[a[0], b[1]], a]].map(([p1, p2]) => ({ t: "line", p1, p2 })), hidden: [], smooth: [], axes: [], hatches: [], bbox: [...a, ...b], n: [0, -1, 0], x: [1, 0, 0], y: [0, 0, 1] });
beforeEach(() => { gctx.anno = 1; gctx.prec = 2; gctx.dec = ","; });

test("every calculation runs with the values it starts with and has a command", () => {
  for (const k of KINDS) { const r = solve(k, fresh(k), mat); expect([k, r.rows.length > 0]).toEqual([k, true]); expect([k, r.rows.some((q) => typeof q[1] === "number" && !Number.isFinite(q[1]))]).toEqual([k, false]); }
  expect(KINDS.filter((k) => !COMMANDS[k])).toEqual([]);
  const names = Object.values(COMMANDS).flat(); expect(new Set(names).size).toBe(names.length);
});
test("vise and cranes agree with the worked reference values", () => {
  const vise = solve("vise", fresh("vise"));
  expect(value(vise, "Seçilen vida")).toBe("Tr 20×4"); expect(value(vise, "Sıkma torku")).toBeCloseTo(31.6, 1); expect(value(vise, "Vida emniyeti")).toBeCloseTo(2.543, 2); expect(value(vise, "Geçme")).toBeDefined();
  expect(passes(vise)).toBe(true);
  // rope forces of the hoists, as in the source file of the calculations
  const S = { jib: 29663, bridge: 30470, mono: 9417, tackle: 14829, tower: 13372 };
  for (const [k, v] of Object.entries(S)) expect(value(solve(k, fresh(k), mat), "Halatta en büyük kuvvet")).toBeCloseTo(v, -1);
});
test("bevel gears: the service factor explains the difference to a calculation without one", () => {
  const r = solve("bevel", { ...fresh("bevel"), KA: 1 });
  expect(value(r, "Yüzey gerilmesi")).toBeCloseTo(359.9, 0); expect(value(r, "Çevre / radyal")).toMatch(/^976/);
});
test("worm gear: a fan cools the housing", () => {
  const t = (fan) => value(solve("worm", { ...fresh("worm"), fan }), "Yağ sıcaklığı");
  expect(t("0")).toBeCloseTo(70.3, 0); expect(t("1")).toBeLessThan(t("0"));
});
test("each project of the gallery becomes an assembly whose places all have a part", () => {
  expect(GALLERY.flatMap(([, L]) => L).sort()).toEqual([...PROJECTS].sort());
  for (const k of PROJECTS) {
    const { doc, entry, q } = made(k), n = countParts(doc).reduce((s, p) => s + p.n, 0);
    expect([k, n]).toEqual([k, q.places.length]);
    expect(Object.keys(entry.asm).sort()).toEqual(q.parts.map((p) => p.key).sort());
    for (const p of Object.values(doc.parts)) for (const f of p.features) expect(JSON.stringify(f.params)).not.toMatch(/null|NaN/);
  }
});
test("a project made anew keeps its ids, its place and what else is in the assembly", () => {
  const a = made("vise"), own = { id: "x1", type: "component", name: "Benim", params: { part: "px" }, suppressed: false }, d = { ...a.doc, features: [...a.doc.features, own], parts: { ...a.doc.parts, px: { name: "Benim", features: [] } } };
  let n = 900; const e = { ...a.entry, v: { ...a.entry.v, wj: 200 } }, b = withProject(d, e, projectFor(d, e), (k) => `${k}${++n}`);
  expect(b.isNew).toBe(false); expect(b.entry.asm).toEqual(a.entry.asm); expect(b.doc.features.map((f) => f.id)).toEqual(d.features.map((f) => f.id)); expect(b.doc.parts.px).toBeDefined();
});
test("what the drawings say lies in a view that is asked for", () => {
  const check = (name, spec) => { const V = new Set(spec.views.map((v) => v.id)); expect([name, V.size]).toEqual([name, spec.views.length]); for (const k of ["dims", "datums", "tols", "rough", "cuts", "thin", "pitch", "welds"]) for (const q of spec[k] || []) { expect([name, k, V.has(q.v)]).toEqual([name, k, true]); expect(JSON.stringify(q)).not.toMatch(/null|NaN/); } };
  for (const k of PROJECTS) { const q = projectFor({ mats: {} }, { kind: k, v: fresh(k) }); for (const p of drawnParts(q)) check(`${k}/${p.key}`, p.spec); if (q.asm) check(`${k}/asm`, q.asm); }
  for (const k of KINDS.filter(isSolo)) for (const p of soloParts(k, ready(k, fresh(k), mat), solve(k, fresh(k), mat))) check(`${k}/${p.key}`, p.spec);
});
test("the two gears do not share their signs", () => {
  const [a, b] = soloParts("gear", ready("gear", fresh("gear"), mat), solve("gear", fresh("gear"), mat));
  expect(a.spec.datums.length).toBe(1); expect(b.spec.datums.length).toBe(1); expect(a.spec.tols).not.toBe(b.spec.tols);
});
test("a sheet carries size limits, geometrical tolerances, a datum and what it was drawn from", () => {
  const p = soloParts("gear", ready("gear", fresh("gear"), mat), solve("gear", fresh("gear"), mat))[0], r = p.spec.dims.find((d) => d.tol === "h9").b[1], got = Object.fromEntries(p.spec.views.map((v) => [v.id, seen(v.id === "front" ? [0, -r] : [-r, -r], v.id === "front" ? [30, r] : [r, r])]));
  const o = { spec: p.spec, got, sheet: {}, fields: { title: "Pinyon", number: "D-1" }, layers: newDoc().layers, src: { feats: ["f1"] } }, s = compose(o), of = (k) => s.entities.filter((e) => e.kind === k);
  expect(s.sheet).toMatchObject({ title: "Pinyon", number: "D-1", scale: s.scale });
  expect(of("fcf").length).toBe(p.spec.tols.length); expect(of("datum").map((e) => e.letter)).toEqual(["A"]);
  expect(of("linear").filter((e) => e.tol?.t === "fit").map((e) => e.tol.code).sort()).toEqual(["H7", "JS9", "h9"]);
  expect(of("view").every((e) => e.feats?.[0] === "f1")).toBe(true);
  // in the plain 2D drawing the lines have their true size and the letters suit another scale
  const flat = toModel(s.entities, s.scale, [0, 0], s.scale / 2), L = flat.filter((e) => e.type === "line" && e.layer === "0"), h = L.map((e) => Math.abs(e.p1[1] - e.p2[1]));
  expect(Math.max(...h)).toBeCloseTo(2 * r, 6); expect(flat.find((e) => e.type === "dim").th).toBeCloseTo(1.25, 6); expect(flat.some((e) => e.view || e.group)).toBe(false);
});
test("a drawing moves with its element", () => {
  const spec = { views: [{ id: "front", n: [0, -1, 0], x: [1, 0, 0], cut: [0, 0, 0] }, { id: "left", n: [-1, 0, 0], x: [0, -1, 0] }], dims: [{ v: "front", k: "h", a: [0, 0], b: [5, 0] }, { v: "left", k: "h", a: [1, 1], b: [2, 1] }], cuts: [], tols: [] }, s = shifted(spec, [10, 20, 30]);
  expect(s.dims[0]).toMatchObject({ a: [10, 30], b: [15, 30] }); expect(s.dims[1].a).toEqual([-19, 31]); expect(s.views[0].cut).toEqual([10, 20, 30]);
});
test("sheets made anew replace only what was drawn by itself", () => {
  const { doc, entry } = made("flange"), jobs = jobsOf(doc, entry); let n = 0;
  expect(jobs[0].key).toBe("asm"); expect(jobs[0].src.feats).toEqual(Object.values(entry.comps).flat()); expect(jobs.slice(1).every((j) => doc.parts[j.src.part])).toBe(true);
  const R = (k) => jobs.map((job) => ({ job, mass: "1 kg", r: { scale: k, sheet: { paper: "A3", orient: "landscape", scale: k, ...job.fields, mass: "1 kg" }, entities: [{ id: `e${++n}`, type: "line", p1: [0, 0], p2: [k * 10, 0] }] } })), id = () => `l${++n}`;
  const a = withSheets(doc, entry, R(1), id), first = a.made[0], mine = { id: "own", type: "text", text: "not", p: [0, 0], h: 3 };
  const edited = { ...a.doc, layouts: a.doc.layouts.map((l) => (l.id === first.id ? { ...l, sheet: { ...l.sheet, title: "Benim başlığım" }, entities: [...l.entities, mine] } : l)) };
  const b = withSheets(edited, entry, R(0.5), id);
  expect(b.made.map((l) => l.id)).toEqual(a.made.map((l) => l.id)); expect(b.doc.layouts.length).toBe(a.doc.layouts.length);
  expect(b.made[0].sheet).toMatchObject({ title: "Benim başlığım", scale: 0.5, sheetNo: `1/${jobs.length}` }); expect(b.made[0].entities.map((e) => e.id)).toContain("own"); expect(b.made[0].entities.length).toBe(2);
  const c = withFlat(withFlat({ ...doc, entities: [{ ...mine }] }, entry, R(1)), entry, R(1));
  expect(c.entities.filter((e) => e.id === "own").length).toBe(1); expect(c.entities.length).toBe(1 + 2 * jobs.length);
});
test("the parts list has every part and a balloon where it is seen", () => {
  const { q, entry } = made("vise"), ids = entry.comps, got = { front: { spots: { [`${ids.body[0]}/a`]: [1, 2] } }, left: { spots: {} } }, { spec, list } = withBalloons(q.asm, q.parts, ids, got);
  expect(list.length).toBe(q.parts.length); expect(spec.marks).toEqual([expect.objectContaining({ text: "1", p: [1, 2], v: "front" })]);
  expect(requests(q.asm).find((v) => v.id === "front").whole.length).toBeGreaterThan(0);
});
