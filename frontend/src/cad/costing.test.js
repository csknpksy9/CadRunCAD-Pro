import { compared, estimate, methodsFor, piece, ratesOf, toCsv } from "./costing";

const block = { ids: ["b"], src: "b", n: 1, V: 100 * 60 * 40, A: 24800, box: [100, 60, 40], holes: [], ways: 3 };
const plate = { ...block, src: "p", V: 100 * 60 * 2, box: [100, 60, 2], sheet: { t: 2, w: 100, h: 60, area: 6000, cut: 320, starts: 1, bends: 2, forms: 0 } };
const doc = (o) => ({ features: [], mats: { b: "Çelik", p: "Çelik" }, cost: o });

test("the likeliest way of making comes first", () => {
  expect(methodsFor(block)[0]).toBe("mill");
  expect(methodsFor(plate)[0]).toBe("sheet");
  expect(methodsFor({ ...block, turned: { d: 40, l: 80 } })[0]).toBe("turn");
  expect(methodsFor({ ...block, bar: { name: "SHS", l: 100 } })[0]).toBe("bar");
});
test("what is bought, and what a batch saves", () => {
  const one = estimate(doc({ rates: { over: 0 } }), [block]), many = estimate(doc({ qty: 100, rates: { over: 0 } }), [block]);
  expect(one.rows[0].stock).toBeCloseTo((104 * 64 * 44 * 7.85) / 1e6, 6);
  expect(one.sum.mass).toBeCloseTo(1.884, 6);
  expect(one.one - many.one).toBeCloseTo(one.sum.prep * 0.99, 6); // only setting up is shared
  expect(many.total).toBeCloseTo(100 * many.one, 6);
  expect(one.one).toBeCloseTo(one.sum.material + one.sum.work + one.sum.prep, 9);
});
test("sheet by cutting length and bends", () => {
  const p = piece(plate, "sheet", 7.85, { fin: 1 }, ratesOf(doc()));
  expect(p.min).toBeCloseTo(0.32 / 6 + 1.1 / 60 + 0.5, 6);
  expect(p.stock).toBeCloseTo(0.0942 * 1.2, 6);
});
test("rates and materials of one's own, and what is not known is said", () => {
  const e = estimate({ features: [], mats: {}, cost: { mats: { "Çelik": { price: 0, co2: 0 } } } }, [block]);
  expect(e.sum.material).toBe(0);
  expect(e.warn[0]).toMatch(/çelik sayıldı/);
  const L = compared(doc(), [block]);
  expect(L.find((r) => r.name === "Alüminyum").mass).toBeCloseTo(0.648, 6);
  expect(toCsv(doc(), estimate(doc(), [block]), () => 'a;"b"').split("\r\n")[1]).toMatch(/^"a;""b""";1;Çelik;Frezeleme;1,884/);
});
