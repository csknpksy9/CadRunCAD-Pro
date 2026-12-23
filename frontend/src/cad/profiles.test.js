import { anySize, areaOf, asShapes, centred, extent, FAMILIES, mirrored, outline, ready, readSize, sizesOf } from "./profiles";
import { payload, removeFeature, sketchData } from "./solid";
import { cutRows, openEnds } from "./commandsProf";

// Published cross-section areas in cm²
const AREA = { "IPE 80": 7.64, "IPE 200": 28.5, "IPE 600": 156, "HEA 100": 21.2, "HEA 300": 112.5, "HEB 200": 78.1, "HEB 600": 270, "HEM 100": 53.2,
  "UPN 80": 11, "UPN 100": 13.5, "UPN 140": 20.4, "UPN 200": 32.2, "UPN 240": 42.3, "UPN 300": 58.8, "UPE 100": 12.5, "UPE 200": 29, "L 30x30x3": 1.74, "L 50x50x5": 4.8, "L 100x100x10": 19.2, "L 150x100x10": 24.2,
  "SHS 40x40x3": 4.21, "SHS 100x100x5": 18.4, "RHS 100x50x4": 10.9, "CHS 48.3x3.2": 4.53, "CHS 114.3x5": 17.2, "FLAT 50x5": 2.5, "RD 20": 3.14, "SQ 20": 4 };
test.each(Object.entries(AREA))("%s has its published area", (name, a) => { const [k, s] = name.split(" "); expect(areaOf(ready(k, s)) / 100 / a).toBeCloseTo(1, 1.8); });
test("every ready section is closed, centred and as large as its name says", () => {
  for (const f of FAMILIES) for (const s of sizesOf(f.k)) {
    const c = ready(f.k, s), [x0, y0, x1, y1] = extent(c), ends = new Map();
    for (const q of c) if (q.t !== "circle") for (const p of q.t === "line" ? [q.p1, q.p2] : [q.a0, q.a1].map((a) => [q.c[0] + q.r * Math.cos(a), q.c[1] + q.r * Math.sin(a)])) { const k = p.map((v) => (v + 1e-9).toFixed(4)).join(); ends.set(k, (ends.get(k) || 0) + 1); }
    if (![...ends.values()].every((n) => n === 2)) throw new Error(`${f.k} ${s} is open`);
    expect(x0 + x1).toBeCloseTo(0, 6); expect(y0 + y1).toBeCloseTo(0, 6); expect(areaOf(c)).toBeGreaterThan(0);
  }
  expect(extent(ready("RHS", "60x40x3")).map((v) => +v.toFixed(6))).toEqual([-20, -30, 20, 30]);
});
test("typed sizes", () => {
  expect(readSize("RHS", "75 x 35 x 2,5")).toBe("75x35x2.5"); expect(readSize("SHS", "35x2")).toBe("35x35x2"); expect(readSize("CHS", "50x30")).toBeNull();
  expect(readSize("IPE", "205")).toBeNull(); expect(readSize("IPE", "200")).toBe("200"); expect(readSize("L", "50x5")).toBeNull(); expect(anySize("UPN")).toBe(false);
  expect(extent(centred(outline([[10, 10], [30, 10], [30, 50], [10, 50]])))).toEqual([-10, -20, 10, 20]);
});
test("members are sent with their section, and the cut list counts what is alike", () => {
  const F = (id, type, params) => ({ id, type, name: id, params }), L = (id, p1, p2) => ({ id, type: "line", layer: "0", p1, p2 });
  const d = { entities: [], params: [], profs: { q: { name: "Benim", curves: centred(outline([[0, 0], [10, 0], [0, 30]])) } }, features: [F("s", "sketch", { plane: { std: "XY" }, ents: [L("a", [0, 0], [9, 0])] }), F("m", "member", { prof: { k: "own", id: "q" }, paths: ["s"], mirror: 1, angle: "=45*2" })] };
  const m = payload(d)[1].params;
  expect(m.sec.name).toBe("Benim"); expect(m.angle).toBe(90); expect(areaOf(m.sec.curves)).toBeCloseTo(150); expect(m.sec.curves[0].p1[0]).toBeCloseTo(5);
  expect(removeFeature(d, "s").gone.map((f) => f.id)).toEqual(["s", "m"]);
  const b = (id, l, a0, a1) => ({ id, src: id, volume: 1000, cut: { name: "K", l, a0, a1 } });
  expect(cutRows([b("m", 500, 45, 0), b("m.1", 500.01, 0, 45), b("m.2", 300, 0, 0)], { m: "Çelik" })).toMatchObject([{ n: 2, l: 500, a0: 45, a1: 0 }, { n: 1, l: 300 }]);
  expect(cutRows([b("m", 500, 0, 0)], { m: "Çelik" })[0].mass).toBeCloseTo(7.85);
  expect(openEnds(ready("L", "50x50x5"))).toBeNull(); expect(openEnds([{ t: "line", p1: [0, 0], p2: [1, 0] }])).toEqual([0, 0]);
});
test("own sections may hold ellipses and splines", () => {
  const e = { t: "ellipse", c: [5, 5], rx: 20, ry: 10, rot: 0.3 }, half = { ...e, t0: 0, t1: Math.PI };
  expect(areaOf([e]) / (Math.PI * 200)).toBeCloseTo(1, 2); expect(openEnds([e])).toBeNull(); expect(openEnds([half])).not.toBeNull();
  const a = extent([half]), b = extent(mirrored([half])); expect(b[0]).toBeCloseTo(-a[2], 6); expect(b[2]).toBeCloseTo(-a[0], 6); expect(b[3]).toBeCloseTo(a[3], 6);
  const s = asShapes(sketchData([{ id: "s", type: "spline", layer: "0", pts: [[0, 0], [10, 8], [20, 0]] }]).curves, [100, 0], () => ({ id: "n", layer: "0" }));
  const box = extent(sketchData(s).curves); expect((box[0] + box[2]) / 2).toBeCloseTo(100, 4);
});
