import { ISO, addRow, borderAt, borderOf, fieldsOf, moveBorder, removed, resized, setCell, setSide, split, tbOf } from "./titleblock";
import { facts, followed, given } from "./modeldata";
import { withMaterials } from "./machmats";
import { withModel } from "./commandsMach";
import { fresh } from "./machcalc";
import { exportDoc } from "./exportdoc";
import { toDoc } from "./importdoc";
import { freeAreas, titleBlock } from "./sheet";
import { newDoc } from "./store";

// The cells cover the whole block and never each other
const sound = (tb) => {
  const area = tb.cells.reduce((s, c) => s + c.w * c.h, 0), cut = (a, b, p, s) => Math.min(a[p] + a[s], b[p] + b[s]) - Math.max(a[p], b[p]) > 0.03;
  expect(Math.abs(area - tb.w * tb.h)).toBeLessThan(0.5);
  tb.cells.forEach((a, i) => { expect(a.x).toBeGreaterThan(-0.02); expect(a.x + a.w).toBeLessThan(tb.w + 0.03); expect(a.y + a.h).toBeLessThan(tb.h + 0.03); tb.cells.slice(i + 1).forEach((b) => expect(cut(a, b, "x", "w") && cut(a, b, "y", "h")).toBe(false)); });
};
const of = (tb, id) => tb.cells.find((c) => c.id === id);

test("borders move together and the cells keep covering the block", () => {
  sound(ISO);
  const b = borderAt(ISO, [60.3, 30], 1);
  expect(b).toMatchObject({ axis: "x", at: 60, before: expect.arrayContaining(["owner"]), after: expect.arrayContaining(["docType", "title"]) });
  const a = moveBorder(ISO, b, 12); sound(a);
  expect(of(a, "owner").w).toBe(72); expect(of(a, "title")).toMatchObject({ x: 72, w: 48 });
  const far = moveBorder(ISO, b, 500); sound(far); expect(of(far, "title").w).toBe(4);
  for (const c of ISO.cells) for (const [axis, at, along] of [["x", c.x, c.y + 1], ["x", c.x + c.w, c.y + 1], ["y", c.y, c.x + 1], ["y", c.y + c.h, c.x + 1]]) for (const d of [-3, 5, 40]) sound(moveBorder(ISO, borderOf(ISO, axis, at, along), d));
});
test("the left and upper sides change the size of the block", () => {
  const a = moveBorder(ISO, borderOf(ISO, "x", 0, 20), -20); sound(a); expect([a.w, of(a, "owner").w, of(a, "scale").w]).toEqual([200, 80, 23]);
  const h = moveBorder(ISO, borderOf(ISO, "y", 0, 20), -6); sound(h); expect([h.h, of(h, "tol").h, of(h, "owner").y]).toEqual([46, 14, 22]);
});
test("typed sizes, splitting, removing, a new row, another size", () => {
  const a = setSide(ISO, "owner", "w", 75); sound(a); expect(of(a, "owner").w).toBe(75);
  const n = setSide(ISO, "sheetNo", "w", 20); sound(n); expect(of(n, "sheetNo").w).toBe(20);
  const s = split(ISO, "owner", "w"); sound(s.tb); expect(s.tb.cells.length).toBe(ISO.cells.length + 1); expect(of(s.tb, s.id).w).toBe(30);
  const r = removed(s.tb, s.id); sound(r); expect(of(r, "owner").w).toBe(60);
  for (const c of ISO.cells) sound(removed(ISO, c.id));
  const row = addRow(ISO); sound(row.tb); expect(row.tb.h).toBe(48);
  sound(resized(ISO, 171, 33)); expect(resized(ISO, 20, 40)).toBe(ISO);
  sound(tbOf({}, { w: 118, h: 190 })); expect(tbOf({}, { w: 118, h: 190 }).w).toBe(118);
});
test("the room for views follows the block, and own fields are asked for", () => {
  const sheet = { paper: "A3", orient: "landscape", tb: resized(ISO, 200, 60) };
  expect(titleBlock(sheet)).toMatchObject({ x: 210, y: 227, w: 200, h: 60 });
  expect(freeAreas(sheet)[0].h).toBe(277 - 60 - 10);
  expect(fieldsOf({ tb: setCell(setCell(ISO, "status", { key: "f_1", label: "Sertlik" }), "lang", { key: "dims" }) }).slice(-2)).toEqual([["dims", "Dış ölçüler"], ["f_1", "Sertlik"]]);
});

const body = (src, volume, bbox = [0, 0, 0, 100, 40, 40]) => ({ src, solid: true, volume, area: 20000, bbox });
test("a calculated element brings its material and mass, and a choice by hand stays", () => {
  let n = 0; const id = () => `n${n++}`;
  const e = { id: "h1", kind: "shaft", name: "Mil", v: fresh("shaft") }, { doc, entry } = withModel({ ...newDoc(), mech: [e] }, e, id), src = entry.roles.body;
  expect(doc.mats[src]).toBe("C45 çelik");
  expect(facts(doc, [body(src, 1e6)])).toEqual({ material: "C45 çelik", mass: "7,85 kg", dims: "100 × 40 × 40", volume: "1000 cm³", surface: "200 cm²" });
  // models from before the materials were written
  expect(facts({ ...doc, mats: undefined }, [body(src, 1e4)])).toMatchObject({ material: "C45 çelik", mass: "78,5 g" });
  expect(withMaterials(doc.mats, { ...entry, v: { ...entry.v, mat: "S355 çelik" } }).mats[src]).toBe("S355 çelik");
  expect(withMaterials({ [src]: "Pirinç" }, { ...entry, v: { ...entry.v, mat: "S355 çelik" } }).mats[src]).toBe("Pirinç");
  const g = { id: "h2", kind: "gear", name: "Dişli Çifti", v: { ...fresh("gear"), m2: "gjl" } }, G = withModel({ ...newDoc(), mech: [g] }, g, id);
  expect(facts(G.doc, [body(G.entry.roles.g0, 1e5), body(G.entry.roles.g1, 1e5)])).toMatchObject({ material: "16MnCr5, sementasyon 60 HRC / EN-GJL-250", mass: "1,5 kg" });
});
test("values from the model follow it, typed ones stay", () => {
  const p = followed({ material: "", mass: "1 kg" }, { material: "Pirinç", mass: "2 kg" });
  expect(p).toEqual({ material: "Pirinç", from: { material: "Pirinç" } });
  expect(followed({ ...p, mass: "1 kg" }, { material: "Bakır", mass: "3 kg" })).toEqual({ material: "Bakır", from: { material: "Bakır" } });
  expect(followed({ ...p }, { material: "Pirinç" })).toBe(null);
  expect(given({ mats: { a: "Bakır" } }, [body("a", 1), body("b", 1)], "Pirinç")).toEqual({ a: "Bakır", b: "Pirinç" });
  expect(given({}, [body("a", 1)], "yok böyle")).toBe(null);
});
test("the logo travels beside the sheet data in DXF and DWG", () => {
  const logo = { src: "data:image/png;base64,AAAA", w: 200, h: 100 }, doc = { ...newDoc(), sheet: { paper: "A3", scale: 1, logo, tb: resized(ISO, 200, 60) } };
  const out = exportDoc(doc, new Map([[logo.src, { name: "logo.png", px: [200, 100] }]])), pic = out.layouts[0].furniture.filter((e) => e.type === "image");
  expect(pic).toHaveLength(1); expect(pic[0]).toMatchObject({ file: "logo.png", px: [200, 100] }); expect(pic[0].w / pic[0].h).toBeCloseTo(2, 6);
  expect(JSON.stringify(out.extra.sheet)).not.toContain("base64"); expect(out.extra.logos).toEqual([logo.src]);
  const back = toDoc({ entities: [], blocks: {}, layouts: [], layers: out.layers, settings: {}, styles: {}, ltypes: {}, extra: out.extra, notes: [] }, "a").doc;
  expect(back.sheet.logo).toEqual(logo); expect(back.sheet.tb).toEqual(doc.sheet.tb); expect(back.logos).toBeUndefined();
});
