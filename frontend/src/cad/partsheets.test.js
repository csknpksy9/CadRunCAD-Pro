import { bought, papersFor, partRows, putSheets, thirdAngle, withModel } from "./partsheets";
import { newDoc } from "./store";

const comp = (id, part, more) => ({ id, type: "component", name: id, params: { part, ...more } }), solid = (id) => ({ id, type: "extrude", name: id, params: {} }), body = (src, volume) => ({ id: `x/${src}`, src, volume, area: 10, faces: [1, 2] });
const doc = () => ({ ...newDoc(), features: [comp("c1", "p1"), comp("c2", "p1"), comp("c3", "g"), comp("c4", "g"), comp("c5", "b"), comp("c6", "r1"), comp("c7", "r2"), comp("c8", "p1", { m: [-1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] })], parts: { p1: { name: "Plaka", features: [solid("f1")] }, g: { name: "Grup", features: [comp("i1", "k")] }, k: { name: "Kol", features: [solid("f2")] }, b: { name: "ISO 4017 M8x20", features: [solid("f3")] }, r1: { name: "Burç", features: [solid("f4")] }, r2: { name: "Burç_2", features: [solid("f5")] } } });
const bodies = [body("f1", 100), body("f2", 50), body("f3", 5), body("f4", 20), body("f5", 20)];

test("names of bought parts, in the languages files come in", () => {
  for (const n of ["ISO 4762 M6x20", "DIN 912", "Cıvata M8", "VİDA 3", "Altıköşe somunu", "Hex Bolt", "WASHER_8", "Rulman 6205", "O-Ring 20x3", "din_en_iso_4014", "M10×40"]) expect([n, bought(n)]).toEqual([n, true]);
  for (const n of ["Alt Plaka", "Dişi lokma", "Merkezleme pimi", "Pulley", "Mil", "Takım 12", "Vidalama tablası"]) expect([n, bought(n)]).toEqual([n, false]);
  expect(bought("Yay", { std: "x" })).toBe(true);
});
test("each part once with its number, also inside groups, mirrored and under several names", () => {
  const L = partRows(doc(), bodies);
  expect(L.map((r) => [r.name, r.n, r.flip, r.std])).toEqual([["Plaka", 3, 1, false], ["Kol", 2, 0, false], ["ISO 4017 M8x20", 1, 0, true], ["Burç", 2, 0, false]]);
  expect(L[3].same).toEqual(["r2"]);
  expect(partRows(doc(), bodies.map((b) => (b.src === "f5" ? { ...b, volume: 21 } : b))).length).toBe(5);
});
test("a sheet made anew keeps what was typed and added, and its place", () => {
  let n = 0; const id = (p) => `${p}${++n}`, view = { id: "v", type: "sym", kind: "view", view: "v", part: "p1" }, R = (title) => [{ id: "p1", name: "Plaka", r: { sheet: { title, material: "C45" }, entities: [view, { id: "d", type: "dim" }] }, from: { material: "C45" }, seen: [], model: "1" }];
  const a = putSheets(doc(), R("Plaka"), id), one = a.doc.layouts.find((l) => l.id === a.ids[0]); expect(partRows(a.doc, bodies)[0].sheet).toBe("own");
  const mine = { ...a.doc, layouts: a.doc.layouts.map((l) => (l === one ? { ...l, name: "Benim", sheet: { ...l.sheet, title: "Özel" }, entities: [...l.entities, { id: "note", type: "text" }] } : l)) };
  const b = putSheets(mine, R("Plaka 2"), id), two = b.doc.layouts.find((l) => l.id === b.ids[0]);
  expect(b.ids).toEqual(a.ids); expect(b.doc.layouts.length).toBe(a.doc.layouts.length); expect([two.name, two.sheet.title, two.sheet.material]).toEqual(["Benim", "Özel", "C45"]); expect(two.entities.map((e) => e.id)).toEqual(["v", "d", "note"]);
  const hand = { ...doc(), layouts: [{ id: "h", name: "El", part: "p1", sheet: {}, entities: [view] }] }; expect(partRows(hand, bodies)[0].sheet).toBe("hand"); expect(putSheets(hand, R("Plaka"), id).doc.layouts.length).toBe(2);
});
test("sizes of the model take the place of those read from the shape", () => {
  const s = withModel({ notes: [], dims: [{ v: "front", k: "dia", c: [0, 0], r: 4, pre: "4× " }, { v: "front", k: "h", a: [0, 0], b: [20, 0] }, { v: "front", k: "h", a: [0, 0], b: [30, 0] }] }, [{ kind: "dims", v: "front", k: "dia", c: [9, 9], r: 4, tol: "H7", tag: {} }, { kind: "dims", v: "front", k: "h", a: [20, 5], b: [0, 5], tag: {} }, { kind: "tols", v: "front", rows: [] }], "Not 1\nNot 2");
  expect(s.dims.map((d) => [d.k, d.pre || "", !!d.tag])).toEqual([["h", "", false], ["dia", "4× ", true], ["h", "", true]]); expect(s.tols.length).toBe(1); expect(s.notes).toEqual(["Not 1", "Not 2"]);
});
test("third angle puts the views on the side they are seen from; templates give their papers", () => {
  expect(thirdAngle({ views: [{ id: "a" }, { id: "b", at: "right" }, { id: "c", at: "below" }, { id: "d", at: "right", cut: [0, 0, 0] }] }).views.map((v) => v.at)).toEqual([undefined, "left", "above", "right"]);
  expect(papersFor(null)).toBeUndefined(); const A = { W: 279.4, H: 215.9, std: 1 }, B = { W: 431.8, H: 279.4, std: 1 };
  expect(papersFor(B, [B, A]).map((p) => [p.paper, p.tpl])).toEqual([["A4", A], ["A3", B]]); expect(papersFor({ W: 210, H: 297 }, [A])[0].orient).toBe("portrait");
});
