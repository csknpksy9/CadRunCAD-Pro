import { toDXF } from "./dxf";

const LAYERS = [{ name: "0", color: "#ffffff", ltype: "Continuous", on: true }, { name: "Ölçü", color: "#ff0000", ltype: "Center", on: true }];
const doc = (entities, blocks = {}) => ({ layers: LAYERS, entities: entities.map((e) => ({ layer: "0", ...e })), blocks });

// [[code, value], ...] of one section, split into records starting at group 0
function records(dxf, section) {
  const l = dxf.trimEnd().split("\n"), pairs = [];
  expect(l.length % 2).toBe(0);
  for (let i = 0; i < l.length; i += 2) pairs.push([+l[i], l[i + 1]]);
  const a = pairs.findIndex((p) => p[0] === 2 && p[1] === section);
  const b = pairs.findIndex((p, i) => i > a && p[1] === "ENDSEC");
  const out = [];
  for (const [c, v] of pairs.slice(a + 1, b)) c === 0 ? out.push({ type: v }) : (out[out.length - 1][c] = v);
  return out;
}

test("a block is written once and referenced by its inserts", () => {
  const blocks = { Vida: { base: [1, 2], entities: [{ id: "a", type: "circle", layer: "0", color: "BYLAYER", c: [1, 2], r: 3 }] } };
  const ins = { type: "insert", name: "Vida", p: [10, 20], rot: Math.PI / 2, sx: 2, sy: -2 };
  const { dxf, notes } = toDXF(doc([ins, { ...ins, p: [50, 60] }], blocks));
  const b = records(dxf, "BLOCKS");
  expect(b.map((r) => r.type)).toEqual(["BLOCK", "CIRCLE", "ENDBLK"]);
  expect(b[0]).toMatchObject({ 2: "Vida", 10: "1", 20: "2" });
  expect(b[1][62]).toBe("0");
  const e = records(dxf, "ENTITIES");
  expect(e).toHaveLength(2);
  expect(e[0]).toMatchObject({ type: "INSERT", 2: "Vida", 10: "10", 20: "20", 41: "2", 42: "-2", 50: "90" });
  expect(notes).toEqual([]);
});

test("a table keeps its grid and cell texts", () => {
  const { dxf } = toDXF(doc([{ type: "table", p: [0, 0], rows: 2, cols: 2, cw: 30, rh: 8, h: 2.5, cells: [["Ad", "Adet"], ["Vida", ""]] }]));
  const e = records(dxf, "ENTITIES");
  expect(e.filter((r) => r.type === "LINE")).toHaveLength(6);
  expect(e.filter((r) => r.type === "TEXT").map((r) => r[1])).toEqual(["Ad", "Adet", "Vida"]);
});

test("rays, wipeouts and unknown entities are written or reported", () => {
  const { dxf, notes } = toDXF(doc([{ type: "ray", p: [0, 0], dir: [1, 0] }, { type: "wipeout", pts: [[0, 0], [5, 0], [5, 5]] }, { type: "insert", name: "yok", p: [0, 0] }, { type: "uzayli" }]));
  expect(records(dxf, "ENTITIES").map((r) => r.type).filter((t) => t !== "VERTEX" && t !== "SEQEND")).toEqual(["LINE", "POLYLINE"]);
  expect(notes).toHaveLength(4);
});

test("closed curves stay closed", () => {
  const { dxf } = toDXF(doc([{ type: "ellipse", c: [0, 0], rx: 10, ry: 5, rot: 0 }]));
  expect(records(dxf, "ENTITIES")[0]).toMatchObject({ type: "POLYLINE", 70: "1" });
});

test("Turkish names are escaped and layer linetypes kept", () => {
  const { dxf } = toDXF(doc([{ type: "line", p1: [0, 0], p2: [1, 0], layer: "Ölçü" }]));
  expect(dxf).toMatch(/^[\x20-\x7e\n]*$/);
  const l = records(dxf, "TABLES").filter((r) => r.type === "LAYER" && r[2]);
  expect(l[1]).toMatchObject({ 2: "\\U+00D6l\\U+00E7\\U+00FC", 6: "CENTER" });
});
