import axios from "axios";
import { dropped, openFiles } from "./io";
import { getState, resetDoc, setState, switchTab } from "./store";

vi.mock("axios", () => ({ default: { post: vi.fn() } }));
const M = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], sent = [];
// the server: an assembly takes the files named in `takes`, everything else is one body
let takes = {};
axios.post.mockImplementation(async (url, fd) => {
  if (!url.endsWith("/cad/assembly")) return { data: { bodies: [], errors: [] } };
  const main = fd.get("file").name, beside = fd.getAll("beside").map((f) => f.name);
  sent.push([main, ...beside]);
  if (main.startsWith("bozuk")) throw new Error("okunamadı");
  if (main.startsWith("yalniz")) return { data: { name: "yalniz", notes: ["2 parçanın dosyası verilmedi"], used: [main], components: [], parts: {}, gaps: [{ file: main.includes("lama") ? "Lama 30x4 - 90" : "Kol", m: M }] } };
  const used = [main, ...(takes[main] || []).filter((n) => beside.includes(n))];
  return { data: { name: main.split(".")[0], notes: [], used, components: [{ id: "c1", type: "component", name: main, params: { part: "p1", m: M } }],
    parts: { p1: { name: main, features: [{ id: "f1", type: "imported", name: main, params: { brep: main }, suppressed: false }] } } } };
});
const F = (...names) => names.map((n) => new File(["x"], n));
const open = () => getState().tabs.map((t) => { switchTab(t.id); return getState().doc.features.map((f) => f.params.brep); });
beforeEach(() => { sent.length = 0; takes = {}; setState({ tabs: getState().tabs.slice(0, 1) }); switchTab(getState().tabs[0].id); resetDoc(); });

test("models opened together each get a tab of their own", async () => {
  await openFiles(F("a.step", "b.stp", "c.igs", "d.sldprt"), true);
  expect(open()).toEqual([["a.step"], ["b.stp"], ["c.igs"], ["d.sldprt"]]);
  expect(new Set(getState().tabs.map((t) => t.id)).size).toBe(4);
});

test("imported into the open work they come onto one page", async () => {
  await openFiles(F("a.step", "b.stp"), false);
  expect(open()).toEqual([["a.step", "b.stp"]]);
});

test("an assembly keeps its parts, a second one gets its own", async () => {
  takes = { "m1.sldasm": ["p.sldprt"], "m2.sldasm": ["q.sldprt"] };
  await openFiles(F("p.sldprt", "m1.sldasm", "q.sldprt", "m2.sldasm", "z.sldprt", "s.step"), true);
  expect(open()).toEqual([["m1.sldasm"], ["m2.sldasm"], ["z.sldprt"], ["s.step"]]);
  expect(sent[1]).toEqual(["m2.sldasm", "p.sldprt", "q.sldprt", "z.sldprt"]);
});

test("what NX calculated goes along with the part, and is not opened itself", async () => {
  await openFiles(F("kol.prt", "kol_fem1.fem"), true);
  expect(sent).toEqual([["kol.prt", "kol_fem1.fem"]]);
  expect(open()).toEqual([["kol.prt"]]);
  sent.length = 0;
  await openFiles(F("a.sldprt", "b.fem"), true);
  expect(sent).toEqual([["a.sldprt"]]);
  expect(getState().opening.error).toMatch("fem");
});

test("one that cannot be read does not stop the others, and is named", async () => {
  await openFiles(F("a.step", "bozuk.step", "c.step"), true);
  expect(open()).toEqual([["a.step"], ["c.step"]]);
  expect(getState().opening.error).toMatch("bozuk.step");
});

test("a dropped folder gives its models and drawings", async () => {
  const file = (name) => ({ name, isDirectory: false, file: (ok) => ok(new File(["x"], name)) });
  const dir = (name, kids) => ({ name, isDirectory: true, createReader: () => { const parts = [kids.slice(0, 1), kids.slice(1), []]; return { readEntries: (ok) => ok(parts.shift()) }; } });
  const entry = dir("kalip", [file("a.step"), file("not.txt"), dir("alt", [file("b.dwg"), file(".gizli.step")]), file("c.prt.2")]);
  const got = await dropped({ items: [{ webkitGetAsEntry: () => entry }], files: [new File([], "kalip")] });
  expect(got.map((f) => f.name)).toEqual(["a.step", "b.dwg", "c.prt.2"]);
  expect((await dropped({ items: [], files: F("x.step") })).map((f) => f.name)).toEqual(["x.step"]);
});

test("an assembly alone opens only where its standard parts can be drawn from their names", async () => {
  await openFiles(F("yalniz-lama.iam"), true);
  expect(getState().dialog).toBe("guess"); expect(getState().doc.gaps).toHaveLength(1); expect(getState().doc.features).toEqual([]);
  setState({ dialog: null }); await openFiles(F("yalniz.iam"), true);
  expect(getState().dialog).toBeFalsy(); expect(getState().opening.error).toMatch("2 parçanın dosyası verilmedi"); setState({ opening: null });
});
