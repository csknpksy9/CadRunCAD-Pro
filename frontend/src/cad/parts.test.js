import { closePart, closeParts, countParts, everyFeature, freshIds, mapFeatures, openPart, usedParts, wouldLoop } from "./parts";
import { enter, pack } from "./spaces";
import { payload, solveSketches } from "./solid";
import { usedNames, valuesOf } from "./constrain";
import { asPart } from "./commandsAsm";

const dim = (id, name, expr) => ({ id, type: "dim", kind: "linear", p1: [0, 0], p2: [10, 0], off: [5, 5], par: { name, expr } });
const sketch = (id, ents) => ({ id, type: "sketch", name: id, params: { plane: { std: "XY" }, ents } });
const comp = (id, part) => ({ id, type: "component", name: id, params: { part, m: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0] } });
const base = () => ({ entities: [], blocks: {}, layers: [{ name: "0" }], settings: {}, features: [comp("c1", "A"), comp("c2", "B"), comp("c3", "A")], params: [], cons: [], parts: {
  A: { name: "A", features: [sketch("s1", [dim("d1", "en", "20")]), { id: "x1", type: "extrude", name: "x", params: { sketch: "s1", h: "=en/2" } }] },
  B: { name: "B", features: [comp("k1", "A"), comp("k2", "A")] },
} });

test("a part is opened and closed without losing anything", () => {
  const d = base(), a = openPart(d, "A");
  expect(a.features).toBe(d.parts.A.features);
  const changed = { ...a, features: [...a.features, { id: "n", type: "box", name: "n", params: {} }] }, back = closePart(changed);
  expect(back.features).toBe(d.features);
  expect(back.part).toBeUndefined(); expect(back.up).toBeUndefined();
  expect(back.parts.A.features.map((f) => f.id)).toEqual(["s1", "x1", "n"]);
  // a part inside an assembly inside the assembly, with a sketch open in it
  const deep = enter(openPart(openPart(d, "B"), "A"), { kind: "sketch", id: "s1" });
  expect(deep.up).toMatchObject({ part: "B", up: { features: d.features } });
  const drawn = { ...deep, entities: [...deep.entities, { id: "l", type: "line", p1: [0, 0], p2: [1, 1] }] }, whole = pack(drawn);
  expect([whole.part, whole.up, whole.space]).toEqual([undefined, undefined, undefined]);
  expect(whole.features).toEqual(d.features);
  expect(whole.parts.A.features[0].params.ents).toHaveLength(2);
  expect(closeParts(d)).toBe(d);
});

test("names and values are shared by the whole document, wherever one stands", () => {
  const d = base();
  for (const q of [d, openPart(d, "A"), openPart(d, "B"), openPart(openPart(d, "B"), "A")]) {
    expect(everyFeature(q).map((f) => f.id).sort()).toEqual(["c1", "c2", "c3", "k1", "k2", "s1", "x1"]);
    expect(valuesOf(q).en).toBe(20);
    expect(usedNames(q).has("en")).toBe(true);
    const n = closeParts(mapFeatures(q, (F) => F.map((f) => ({ ...f, seen: 1 }))));
    expect(everyFeature(n).every((f) => f.seen)).toBe(true);
    expect(mapFeatures(q, (F) => F)).toBe(q);
  }
});

test("each part is sent once, before what places it", () => {
  const L = payload(base());
  expect(L.map((f) => [f.type, f.id])).toEqual([["part", "A"], ["part", "B"], ["component", "c1"], ["component", "c2"], ["component", "c3"]]);
  expect(L[0].params.features[1].params.h).toBe(10);
  expect(L[1].params.features.map((f) => f.type)).toEqual(["part", "component", "component"]);
});

test("counting, loops and use", () => {
  const d = base();
  expect(countParts(d)).toEqual([{ id: "A", n: 4 }]);
  expect(countParts(openPart(d, "B"))).toEqual([{ id: "A", n: 4 }]);
  expect([...usedParts(d.features, d.parts)]).toEqual(["A", "B"]);
  expect(wouldLoop(d, "B")).toBe(false);
  expect(wouldLoop(openPart(d, "A"), "B")).toBe(true);
  expect(wouldLoop(openPart(d, "B"), "B")).toBe(true);
});

test("a named value moves the sketches of closed parts", () => {
  const d = base(), line = { id: "l1", type: "line", layer: "0", p1: [0, 0], p2: [10, 0] };
  d.params = [{ name: "boy", expr: "35" }];
  d.parts.A.features[0] = sketch("s1", [line, { ...dim("d1", "en", "boy*2"), layer: "0", kind: "aligned" }]);
  const r = solveSketches(d);
  expect(r.error).toBeUndefined();
  const l = r.doc.parts.A.features[0].params.ents[0];
  expect(Math.hypot(l.p2[0] - l.p1[0], l.p2[1] - l.p1[1])).toBeCloseTo(70, 5);
});

test("a document comes in as a part under names of its own", () => {
  let k = 0;
  const f = freshIds({ features: [{ id: "f1", name: "f1", params: { refs: [{ e: ["f1/s/e1.0", "f1/end"] }], ents: [{ id: "e1", text: "e1" }] } }], cons: [{ id: "q", a: [["e1", "p"]] }, { id: "r", a: [["zz", "p"]] }], mats: { f1: "POM" } }, (p = "e") => `${p}#${k++}`);
  expect(f.features[0]).toEqual({ id: "f#0", name: "f1", params: { refs: [{ e: ["f#0/s/e#1.0", "f#0/end"] }], ents: [{ id: "e#1", text: "e1" }] } });
  expect(f.cons).toHaveLength(1); expect(f.mats).toEqual({ "f#0": "POM" });

  const d = { ...base(), params: [{ name: "p1", expr: "5" }] }, src = { name: "Dış", entities: [dim("q1", "boy", "7")], params: [{ name: "p1", expr: "en*3" }], features: [sketch("s1", [dim("d1", "en", "4")]), { id: "x1", type: "extrude", name: "x", params: { sketch: "s1", h: "=p1+boy" } }] };
  const r = asPart(d, src, "Dış"), twice = asPart(r.doc, src, "Dış"), v = valuesOf(twice.doc);
  expect(r.doc.parts[r.id].name).toBe("Dış"); expect(twice.doc.parts[twice.id].name).toBe("Dış 2");
  expect([v.p1, v.p1_2, v.p1_3, v.en, v.en_2]).toEqual([5, 12, 12, 20, 4]);
  expect(r.doc.parts[r.id].features[1].params.h).toBe("=p1_2+7");
  const ids = everyFeature(twice.doc).map((x) => x.id);
  expect(new Set(ids).size).toBe(ids.length);
  expect(r.doc.parts[r.id].features[1].params.sketch).toBe(r.doc.parts[r.id].features[0].id);
});
