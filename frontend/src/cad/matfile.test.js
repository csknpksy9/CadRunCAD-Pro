import { materialRows, massText, partMaterials, valuesOf, weightText, withFileMaterials } from "./matfile";
import { countOf, has, merged } from "./partinfo";
import { densityOf } from "./materials";

const card = { name: "1.0038 (S235JR)", E: 210000, nu: 0.28, sy: 235, su: 360, rho: 7.8 }, { name, ...values } = card;
test("the material of a file goes to the body with its own values", () => {
  const { d, said } = withFileMaterials({}, [{ mat: card, ids: ["f"] }]);
  expect(d).toEqual({ mats: { f: name }, matprops: { [name]: values } });
  expect(said).toEqual(["Malzeme: 1.0038 (S235JR), yoğunluk 7,8 g/cm³"]);
  const v = 250000 * densityOf(d, d.mats.f);
  expect([massText(v), weightText(v)]).toEqual(["1.95 kg", "19.12 N"]);
  expect(withFileMaterials(d, [{ mat: card, ids: ["g"] }]).d.matprops).toEqual(d.matprops);
});
test("a name that is taken by other values gets one of its own", () => {
  const had = { matprops: { [name]: { rho: 7 } }, mats: { a: name } }, { d } = withFileMaterials(had, [{ mat: card, ids: ["f"] }, { mat: { name: "Çelik", rho: 7.8 }, ids: ["g"] }]);
  expect(d.mats).toEqual({ a: name, f: `${name} (dosyadan)`, g: "Çelik (dosyadan)" });
  expect([densityOf(d, name), densityOf(d, "Çelik"), densityOf(d, d.mats.g)]).toEqual([7, 7.85, 7.8]);
});
test("a file that only names its material", () => {
  expect(valuesOf({ name: "Pirinç" })).toMatchObject({ exact: "Pirinç" });
  expect(withFileMaterials({}, [{ mat: { name: "Pirinç" }, ids: ["f"] }]).d).toEqual({ mats: { f: "Pirinç" } });
  const { d, said } = withFileMaterials({}, [{ mat: { name: "AlMg3" }, ids: ["f"] }]);
  expect(d.matprops).toEqual({ AlMg3: { rho: 2.7 } });
  expect(said[0]).toMatch(/dosyada yoğunluk yok, Alüminyum/);
  expect(withFileMaterials({}, [{ mat: { name: "Unobtainium" }, ids: ["f"] }])).toEqual({ d: {}, said: [] });
});
test("parts of an assembly get theirs, those that were there stay", () => {
  const part = (id, mat) => ({ features: [{ id, type: "imported", params: {} }, { id: `${id}c`, type: "component", params: { part: "x" } }], info: { mat } });
  const before = { parts: { a: part("fa", card) } }, d = { parts: { ...before.parts, b: part("fb", card) } };
  expect(partMaterials(d, before).d.mats).toEqual({ fb: name });
});
test("the list shows material and mass", () => {
  expect(materialRows({ name: "Aluminium", about: "x1", rho: 2.65 })).toEqual([{ n: "Malzeme", v: "Aluminium (x1)" }, { n: "Yoğunluk", v: "2,65 g/cm³" }]);
  expect([has({ mat: card }), has({ mass: 1 }), countOf({ mat: card })]).toEqual([true, true, "1 malzeme"]);
  expect(merged({ mat: card, mass: 1 }, { props: [] })).toMatchObject({ mat: card, mass: 1 });
});
