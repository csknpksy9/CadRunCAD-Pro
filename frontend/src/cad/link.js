// What goes to the server and comes back when a model is built. The geometry of files is sent once and named by a number
// after that; a shape comes back once, however often it is placed, and only when it is not here yet.
import axios from "axios";
import { inverse } from "./mates";
import { API } from "./io";

// ---------- out ----------
const LONG = 2000, MANY = 20000, RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
let ids = new Map(), sent = new Set(); // text → its name; names that the server has
const nameOf = (t) => { let k = ids.get(t); if (!k) { if (ids.size > MANY) { ids = new Map(); sent = new Set(); } ids.set(t, (k = `${RUN}-${ids.size}-${Math.random().toString(36).slice(2, 6)}`)); } return k; };
function lighter(features, texts, all) {
  const walk = (l) => l.map((f) => {
    if (Array.isArray(f)) return walk(f);
    const p = f?.params;
    if (!p) return f;
    if (typeof p.brep === "string" && p.brep.length > LONG) { const k = nameOf(p.brep); if (all || !sent.has(k)) texts[k] = p.brep; return { ...f, params: { ...p, brep: { text: k } } }; }
    if (Array.isArray(p.features)) return { ...f, params: { ...p, features: walk(p.features) } };
    if (Array.isArray(p.inst)) return { ...f, params: { ...p, inst: walk(p.inst) } };
    return f;
  });
  return walk(features);
}
export function light(data, all = false) {
  const texts = {}, features = lighter(data.features, texts, all), keys = Object.keys(texts);
  keys.forEach((k) => sent.add(k));
  return keys.length ? { ...data, features, texts } : { ...data, features };
}
axios.interceptors?.request.use((c) => (Array.isArray(c.data?.features) && c.url?.startsWith(API) ? { ...c, whole: c.data, data: light(c.data, c.again) } : c));
// 428: the server was started anew or let go of them
axios.interceptors?.response.use((r) => r, (e) => { const c = e.config; if (e.response?.status === 428 && c?.whole && !c.again) return axios({ ...c, data: c.whole, again: true }); throw e; });

// ---------- back ----------
const ROOM = 2.5e8; // bytes of shapes that stay here although nothing shows them now
const shapes = new Map(); // key → shape, the longest unused first
const bytes = (g) => g.positions.byteLength + g.normals.byteLength + g.indices.byteLength + g.edges.byteLength;
function keepShapes(used) {
  let sum = 0;
  for (const k of used) { const g = shapes.get(k); if (g) { shapes.delete(k); shapes.set(k, g); } }
  for (const [k, g] of shapes) if (!used.has(k)) sum += bytes(g);
  for (const [k, g] of shapes) { if (sum <= ROOM || used.has(k)) break; shapes.delete(k); sum -= bytes(g); g.free?.(); }
}

const near = (k) => (v) => Math.round(v * k) / k + 0;
const FINE = near(1e4), ROUGH = near(1e3), SHARP = near(1e9);
function turned(P, m, move, round) {
  const out = new Array(P.length);
  if (!m) { for (let i = 0; i < P.length; i++) out[i] = round(P[i]); return out; }
  const [a, b, c, x, d, e, f, y, g, h, k, z] = m, s = move ? 1 : 0;
  for (let i = 0; i < P.length; i += 3) { const u = P[i], v = P[i + 1], w = P[i + 2]; out[i] = round(a * u + b * v + c * w + s * x); out[i + 1] = round(d * u + e * v + f * w + s * y); out[i + 2] = round(g * u + h * v + k * w + s * z); }
  return out;
}
const frame = (F, m) => (m ? Object.fromEntries(Object.entries(F).map(([k, v]) => [k, turned(v, m, k === "o", SHARP)])) : F);
// Lists of a body as they always were, at its place and under its own names. They are only made when something asks.
const LISTS = {
  positions: (g, m) => turned(g.positions, m, true, FINE), normals: (g, m) => turned(g.normals, m, false, ROUGH), indices: (g) => Array.from(g.indices), edges: (g, m) => turned(g.edges, m, true, FINE),
  faces: (g, m, name) => g.faces.map((f) => ({ ...f, f: name(f.f), ...(f.fr ? { fr: frame(f.fr, m) } : {}), ...(f.ax ? { ax: frame(f.ax, m) } : {}) })),
  edgeGroups: (g, m, name) => g.edgeGroups.map((q) => ({ ...q, e: q.e.map(name), ...(q.ax ? { ax: frame(q.ax, m) } : {}) })),
};
// `shape` holds typed arrays in the space of the part, `m` its place (none: as it is), `pre` the start of its names
export function bodyOf({ geo, m = null, pre = "", ...row }, shape) {
  const b = { ...row }, name = (n) => (n && pre ? `${pre}/${n}` : n);
  Object.defineProperties(b, { shape: { value: shape }, m: { value: m }, pre: { value: pre }, back: { value: m && inverse(m) } });
  for (const [k, make] of Object.entries(LISTS)) Object.defineProperty(b, k, { enumerable: true, configurable: true, get() { const value = make(shape, m, name); Object.defineProperty(b, k, { value, enumerable: true }); return value; } });
  return b;
}
const TYPES = { positions: Float32Array, normals: Float32Array, indices: Uint32Array, edges: Float64Array };
let before = new Map(); // id → [what the server said, body]: what did not change stays the same object
export function readPicture(buffer, had = shapes) {
  const n = Number(new DataView(buffer).getBigUint64(0, true)), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))), at = 8 + n, known = new Map(had);
  for (const [key, g] of Object.entries(head.geos)) {
    const shape = { key, faces: g.faces, edgeGroups: g.edgeGroups };
    for (const [k, T] of Object.entries(TYPES)) shape[k] = new T(buffer.slice(at + g[k][0], at + g[k][0] + g[k][1] * T.BYTES_PER_ELEMENT));
    known.set(key, shape); shapes.set(key, shape);
  }
  const now = new Map(), { geos, ...rest } = head;
  const bodies = head.bodies.map((row) => { const said = JSON.stringify(row), old = before.get(row.id), b = old?.[0] === said ? old[1] : bodyOf(row, known.get(row.geo)); now.set(row.id, [said, b]); return b; });
  keepShapes(new Set(head.bodies.map((q) => q.geo)));
  for (const [k, v] of before) if (!now.has(k) && shapes.has(v[1].shape.key)) now.set(k, v); // an assembly comes back as it was when one of its parts is closed
  before = now;
  return { ...rest, bodies };
}
// Builds a model for the screen. A big one comes in rounds: `part` gets what is ready, the result is the whole.
export async function build(features, part) {
  for (;;) {
    const had = new Map(shapes), { data } = await axios.post(`${API}/cad/picture`, { features, have: [...had.keys()], ...(part ? { wait: 1.5 } : {}) }, { responseType: "arraybuffer" }), got = readPicture(data, had);
    if (!got.rest) return got;
    if (part(got) === false) return null;
  }
}
