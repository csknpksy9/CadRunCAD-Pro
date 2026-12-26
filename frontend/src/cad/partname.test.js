// A part or subassembly opened inside an assembly is saved, exported and drawn under its own name, and by itself
import axios from "axios";
import { exportSolid, savePart, saveOpen } from "./io";
import { save } from "./session";
import { billOf } from "./commandsAsm";
import { shownBy, stampOf } from "./commandsView";
import { closeParts, openPart } from "./parts";
import { drawnAlone, enter, modelName, partAlone, shownName } from "./spaces";
import { payload } from "./solid";
import { getState, newDoc, setState } from "./store";

jest.mock("axios", () => ({ __esModule: true, default: { post: jest.fn(), get: jest.fn(), interceptors: { request: { use() {} }, response: { use() {} } } } }));
Blob.prototype.text ||= function () { return new Promise((r) => { const f = new FileReader(); f.onload = () => r(f.result); f.readAsText(this); }); }; // not in jsdom

const box = (id, more = {}) => ({ id, type: "box", name: id, params: { l: 10, w: 10, h: 10, ...more }, suppressed: false });
const comp = (id, part) => ({ id, type: "component", name: id, params: { part, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] }, suppressed: false });
const TOP = "GE070101000000_Hoisting", SUB = "GE070101060000_Trolley", PIN = "GE070101060200_SWIVEL";
const base = () => ({ ...newDoc(), name: TOP, entities: [{ id: "e1", type: "line", layer: "0", p1: [0, 0], p2: [1, 1] }], features: [comp("c1", "S"), comp("c2", "X")], mats: { b1: "S235", x1: "S355" }, sheet: { title: "Vinç", number: "1", owner: "Firma" },
  parts: { S: { name: SUB, features: [comp("k1", "P"), comp("k2", "P")] }, P: { name: PIN, features: [box("b1")], looks: { b1: { color: "#ff0000" } } }, X: { name: "Başka", features: [box("x1")] } },
  layouts: [{ id: "L1", name: "Montaj", entities: [] }, { id: "L2", name: "Pim", part: "P", entities: [{ id: "v", type: "sym", kind: "view", view: "w", part: "P", n: [0, 0, 1], x: [1, 0, 0] }] }] });
const deep = () => openPart(openPart(base(), "S"), "P");
const said = () => getState().log.map((l) => l.t).join("\n");
const texts = (api) => api.save_file.mock.calls.map(([n, b]) => [n, JSON.parse(Buffer.from(b, "base64").toString("utf8"))]);
let api;
beforeEach(() => {
  api = { save_file: jest.fn(async (n) => ({ path: `C:\\is\\${n}` })), save_to: jest.fn(async (p) => ({ path: p })) };
  window.pywebview = { api };
  setState({ doc: deep(), log: [], file: null, dirty: true, bodies: [], activeTab: `t${Math.random()}` });
});
afterEach(() => { delete window.pywebview; });

test("the open part has its own name and becomes a document of its own", () => {
  const d = deep(), p = partAlone(d);
  expect([modelName(d), modelName(openPart(base(), "S")), modelName(base())]).toEqual([PIN, SUB, TOP]);
  expect(p).toMatchObject({ name: PIN, features: [{ id: "b1" }], looks: { b1: { color: "#ff0000" } }, mats: { b1: "S235" }, entities: [], sheet: { owner: "Firma" } });
  for (const k of ["part", "up", "parts", "space"]) expect(p[k]).toBeUndefined();
  expect(p.sheet.title).toBeUndefined();
  expect(p.layouts).toHaveLength(1);
  expect(p.layouts[0].part || p.layouts[0].entities[0].part).toBeUndefined();
  expect(payload(p)).toEqual(payload(d));
  const s = partAlone(openPart(base(), "S"));
  expect([s.name, Object.keys(s.parts), s.startAs]).toEqual([SUB, ["P"], "asm"]);
  expect(payload(s)).toEqual(payload(openPart(base(), "S")));
});

test("the drawing comes along where the part takes its shape or a size from it", () => {
  const b = base(), dim = { id: "d1", type: "dim", kind: "linear", layer: "0", p1: [0, 0], p2: [10, 0], off: [5, 5], par: { name: "boy", expr: "20" } };
  const d = openPart({ ...b, entities: [dim], parts: { ...b.parts, P: { name: PIN, features: [box("b1", { l: "=boy" })] } } }, "P");
  expect(payload(partAlone(d))).toEqual(payload(d));
  expect(partAlone(d).entities).toHaveLength(1);
});

test("Farklı Kaydet writes the open part alone, and the assembly stays unsaved in its place", async () => {
  await savePart(true);
  const [[name, file]] = texts(api);
  expect([name, file.name, file.features[0].id]).toEqual([`${PIN}.cadrun`, PIN, "b1"]);
  expect(getState()).toMatchObject({ dirty: true, file: null, doc: { name: TOP, part: "P" } });
});

test("Ctrl+S: a part goes to its own file, and the assembly to its file where it has one", async () => {
  await saveOpen();
  await saveOpen();
  expect(api.save_file).toHaveBeenCalledTimes(1);
  expect(api.save_to.mock.calls.map((c) => c[0])).toEqual([`C:\\is\\${PIN}.cadrun`]);
  expect(said()).toMatch(/montajının kendisi henüz kaydedilmedi/);
  setState({ activeTab: "other", file: "C:\\is\\montaj.cadrun", dirty: true }); api.save_to.mockClear();
  await saveOpen();
  expect(api.save_to.mock.calls.map((c) => c[0])).toEqual(["C:\\is\\montaj.cadrun"]);
  expect(api.save_file).toHaveBeenCalledTimes(1);
  expect(getState().dirty).toBe(false);
});

test("before closing the whole assembly is saved, also with a part open", async () => {
  await save(true);
  const [[name, file]] = texts(api);
  expect(name).toBe(`${TOP}.cadrun`);
  expect(file.features.map((f) => f.id)).toEqual(["c1", "c2"]);
  expect(getState().dirty).toBe(false);
});

test("an exported solid has the name of the open part, outside and inside the file", async () => {
  axios.post.mockResolvedValueOnce({ data: new Blob(["ISO"]) });
  await exportSolid("step");
  expect(axios.post.mock.calls[0][1]).toMatchObject({ name: PIN, title: PIN, features: [{ id: "b1" }] });
  expect(api.save_file.mock.calls[0][0]).toBe(`${PIN}.step`);
});

test("a sheet of a part keeps showing that part, and a sheet of the assembly the assembly", () => {
  const b = base(), d = deep();
  expect(payload(d)).toHaveLength(1);
  expect(shownBy(d, {})).toEqual(payload(b));
  expect(shownBy(b, { part: "P" })).toEqual(payload(d));
  expect(stampOf(b, "P")).toBe(stampOf(d, "P"));
  expect(stampOf(b)).toBe(stampOf(d));
  const at = (q, id) => enter(q, { kind: "layout", id });
  expect([shownName(at(b, "L2")), shownName(at(d, "L1")), shownName(d)]).toEqual([PIN, TOP, PIN]);
  expect(drawnAlone(at(b, "L2")).layouts.map((l) => l.id)).toEqual(["L2"]);
  expect(drawnAlone(at(b, "L1")).layouts).toHaveLength(2);
});

test("the parts list of an open subassembly counts what is in it", () => {
  const rows = (d) => billOf(d, []).map((r) => [r.name, r.n]);
  expect(rows(openPart(base(), "S"))).toEqual([[PIN, 2]]);
  expect(rows(closeParts(deep()))).toEqual([[PIN, 2], ["Başka", 1]]);
});
