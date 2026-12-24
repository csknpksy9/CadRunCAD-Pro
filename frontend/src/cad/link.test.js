import { TextDecoder } from "util";
import axios from "axios";
import { build, light, readPicture } from "./link";

global.TextDecoder = global.TextDecoder || TextDecoder;
const shape = (key, dx = 0) => ({ key, positions: [dx, 0, 0, dx + 10, 0, 0, dx, 5, 0], normals: [0, 0, 1, 0, 0, 1, 0, 0, 1], indices: [0, 1, 2], edges: [dx, 0, 0, dx + 10, 0, 0], faces: [{ f: "x1", i: 0, n: 1, p: [3, 2, 0], s: 0, c: 3, t: "plane", fr: { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], n: [0, 0, 1] } }], edgeGroups: [{ e: ["", "x1"], i: 0, n: 1, s: 0, c: 1, t: "line", ax: { o: [0, 0, 0], n: [1, 0, 0] } }] });
// The answer of the server as bytes
function packed(bodies, shapes, more = {}) {
  const raw = [], geos = {};
  let at = 0;
  for (const s of shapes) {
    geos[s.key] = { faces: s.faces, edgeGroups: s.edgeGroups };
    for (const [k, T] of [["positions", Float32Array], ["normals", Float32Array], ["indices", Uint32Array], ["edges", Float64Array]]) { const b = new Uint8Array(new T(s[k]).buffer), l = Math.ceil(b.length / 8) * 8; geos[s.key][k] = [at, s[k].length]; raw.push([at, b]); at += l; }
  }
  let head = JSON.stringify({ bodies, geos, errors: [], rest: 0, ...more });
  head += " ".repeat((8 - ((head.length + 8) % 8)) % 8);
  const out = new Uint8Array(8 + head.length + at);
  new DataView(out.buffer).setBigUint64(0, BigInt(head.length), true); out.set(Buffer.from(head), 8);
  raw.forEach(([o, b]) => out.set(b, 8 + head.length + o));
  return out.buffer;
}
const TURN = [0, -1, 0, 100, 1, 0, 0, 0, 0, 0, 1, 7], row = (id, geo, more = {}) => ({ id, src: id, name: id, geo, pre: id, bbox: [0, 0, 0, 1, 1, 1], cog: [0, 0, 0], volume: 0, area: 25, solid: false, ...more });

test("a placed copy has its lists at its place and under its names", () => {
  const { bodies: [a] } = readPicture(packed([row("c1", "k1", { m: TURN, pre: "c1/i5" })], [shape("k1")]));
  expect(a.positions).toEqual([100, 0, 7, 100, 10, 7, 95, 0, 7]); expect(a.indices).toEqual([0, 1, 2]); expect(a.edges).toEqual([100, 0, 7, 100, 10, 7]);
  expect(a.faces[0].f).toBe("c1/i5/x1"); expect(a.faces[0].fr).toEqual({ o: [100, 0, 7], x: [0, 1, 0], y: [-1, 0, 0], n: [0, 0, 1] });
  expect(a.edgeGroups[0].e).toEqual(["", "c1/i5/x1"]); expect(a.edgeGroups[0].ax).toEqual({ o: [100, 0, 7], n: [0, 1, 0] });
});
test("what did not change stays the same object, and shapes come once", () => {
  const one = readPicture(packed([row("a", "k2"), row("b", "k2", { m: TURN })], [shape("k2")])).bodies;
  const two = readPicture(packed([row("a", "k2"), row("b", "k2", { m: [...TURN.slice(0, 11), 8] })], [])).bodies;
  expect(two[0]).toBe(one[0]); expect(two[1]).not.toBe(one[1]); expect(two[1].shape).toBe(one[1].shape); expect(two[1].positions[2]).toBe(8);
  readPicture(packed([row("z", "k3")], [shape("k3")])); // a part is opened and closed again
  expect(readPicture(packed([row("a", "k2")], [])).bodies[0]).toBe(one[0]);
});
test("long geometry is sent once", () => {
  const brep = "x".repeat(5000), F = [{ id: "p", type: "part", params: { features: [{ id: "i", type: "imported", params: { brep } }] } }, { id: "c", type: "component", params: { part: "p" } }];
  const a = light({ features: F, have: [] }), b = light({ features: F }), k = a.features[0].params.features[0].params.brep.text;
  expect(a.texts).toEqual({ [k]: brep }); expect(b.texts).toBeUndefined(); expect(b.features[0].params.features[0].params.brep).toEqual({ text: k });
  expect(light({ features: F }, true).texts).toEqual({ [k]: brep }); expect(F[0].params.features[0].params.brep).toBe(brep); expect(a.features[1]).toBe(F[1]);
});
test("a server that has forgotten gets everything again, and a big model comes in rounds", async () => {
  const brep = "y".repeat(5000), asked = [], was = axios.defaults.adapter, features = [{ id: "i", type: "imported", params: { brep } }];
  light({ features });
  axios.defaults.adapter = async (c) => {
    const d = typeof c.data === "string" ? JSON.parse(c.data) : c.data; asked.push(d);
    if (asked.length === 1) { const e = new Error("428"); e.config = c; e.response = { status: 428, data: {} }; throw e; }
    return { status: 200, config: c, headers: {}, data: asked.length === 2 ? packed([row("i", "k9")], [shape("k9")], { rest: 1 }) : packed([row("i", "k9"), row("j", "k10")], [shape("k10")]) };
  };
  const rounds = [], got = await build(features, (r) => { rounds.push(r.bodies.length); });
  axios.defaults.adapter = was;
  expect(asked[0].texts).toBeUndefined(); expect(Object.values(asked[1].texts)).toEqual([brep]); expect(asked[2].have).toContain("k9");
  expect(rounds).toEqual([1]); expect(got.bodies.map((b) => b.id)).toEqual(["i", "j"]);
});
