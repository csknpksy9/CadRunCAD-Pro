// How far the part gives way while it is cut and held: backend/cam/flex.py solves it, here the forces, the limits and what a plan does about it.
import { given } from "./passes";
import { autoValues, cutClass, OPS } from "./cam";
import { material } from "./materials";
import { f2, holding, push } from "./fixture";

// What may give way, mm: a finished face and a roughing cut. Own values, stated as such in the manual
export const MAY = { fine: 0.02, rough: 0.1 };
const ROUGH = ["trough", "bore", "tface", "rough", "pocket", "drill", "tdrill", "groove", "fgroove"];
export const limitOf = (k) => (ROUGH.includes(k) ? MAY.rough : MAY.fine);
const STIFF = { "Alüminyum": [70000, 0.33], "Titanyum": [114000, 0.34], "Paslanmaz çelik": [193000, 0.29], "Dökme demir": [110000, 0.26], "Pirinç": [100000, 0.35], "Bakır": [120000, 0.34], "Plastik": [2800, 0.38] };
export function stiffOf(doc, mat) {
  const m = material(doc, mat);
  if (m?.E > 0) return { E: m.E, nu: m.nu || 0.3 };
  const [E, nu] = STIFF[cutClass(mat)] || [210000, 0.3];
  return { E, nu };
}
// The question for one clamping. sent: a setup as it goes to the server; res: its paths, for the height of the part
export function asked(doc, cam, main, sent, res) {
  const tool = (o) => cam.tools.find((t) => t.id === o.tool);
  const legs = cam.setups.filter((q) => q.id === main.id || q.on === main.id).sort((a, b) => (a.on ? 1 : 0) - (b.on ? 1 : 0)).map((s) => { const { ops, ...setup } = sent(s, cam), own = new Map(s.ops.map((o) => [o.id, o])); return { setup, ops: ops.map((o) => ({ ...o, F: Math.round(push(own.get(o.id) || o, tool(o), cam) * 10) / 10 })) }; });
  const F = Math.max(0, ...legs.flatMap((g) => g.ops.map((o) => o.F))), h = main.hold, H = res?.part ? res.part[5] - res.part[2] : h?.h;
  return { legs, N: h && !h.raw && F > 0 ? Math.round(holding({ ...h, H }, F).N) : 0, ...stiffOf(doc, cam.mat) };
}
const down = (v, n) => Math.floor(v * 10 ** n + 1e-9) / 10 ** n;
// Lighter cuts for an operation that bends the part by u: less depth, or less feed where the depth is given by the shape.
// → { p: what changes, u: what is left } or null. No cut gets lighter than a third; less depth, down to a
// twentieth, is for what stays short with it. time: of the operation as it is, minutes
const LONGER = 5;
export function lighter(op, tool, cam, u, time = 0) {
  const may = limitOf(op.k), auto = autoValues(op, tool, cam), now = push(op, tool, cam), want = (0.95 * may) / u;
  if (!(u > may) || !now || given(op)) return null; // passes the user has set stay as they are
  const drill = op.k === "drill" || op.k === "tdrill", key = !drill && !["groove", "fgroove", "tfinish", "borefin", "tback"].includes(op.k) && auto.ap !== undefined ? "ap" : "f", had = +(op[key] ?? auto[key]);
  if (!(had > 0) || op.cycle === "tap") return null;
  const k = Math.max(key === "ap" ? Math.max(0.05, Math.min(1 / 3, time / (time + LONGER))) : 1 / 3, want), v = key === "ap" ? Math.max(0.05, down(had * k, 2)) : down(had * k ** 1.25, OPS[op.k]?.turn ? 3 : 0);
  if (!(v > 0 && v < had)) return null;
  return { p: { [key]: v }, u: (u * push({ ...op, [key]: v }, tool, cam)) / now };
}
// Directions of a clamping whose walls are better finished at once, while the others have not opened the part yet: [id]. r: the answer of bend
export const early = (legs, r) => legs.filter((t) => t.on && !t.whole && t.ops.some((o) => r.ops[o.id]?.soon !== undefined && r.ops[o.id].u > limitOf(o.k) * 1.001 && !o.off)).map((t) => t.id);
// One cut along several floors of which only some give way: these get an operation of their own, the others keep their full cut.
// by: how far the part gives way at each of op.refs → { firm, soft } (two operations, the second without id) or null
export function parted(op, by) {
  const may = limitOf(op.k), soft = op.refs?.filter((_, i) => by?.[i] > may) || [];
  if (!by || by.length !== op.refs?.length || !soft.length || soft.length === by.length || given(op) || op.did?.length) return null;
  const { id, ...rest } = op;
  return { firm: { ...op, refs: op.refs.filter((r) => !soft.includes(r)) }, soft: { ...rest, refs: soft }, u: Math.max(...by.filter((u) => u <= may), 0) };
}
export const mm = (u) => (u < 0.001 ? "0,001 mm'den az" : `${String(+u.toFixed(3)).replace(".", ",")} mm`);
export const kN = (N) => `${f2(N / 1000)} kN`;
