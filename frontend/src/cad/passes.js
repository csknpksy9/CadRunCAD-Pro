// Depths of the passes that the user sets by hand: one by one, and kept when the plan is made again.
import { OPS, mapSetup } from "./cam";

export const STEP = 0.01; // mm, one step of the buttons
const HAND = ["ap", "aps", "ae", "last", "q", "allow", "allowz"]; // what counts as the depth of a pass
const r3 = (v) => Math.round(v * 1000) / 1000;
// One step more or less, on whole hundredths, never below one of them
export const stepped = (v, n) => Math.max(STEP, r3((Math.round((+v || 0) / STEP) + n) * STEP));
// Where passes can be given one by one: layers in depth, the last passes along the shape, and threads
export const FINE = ["tfinish", "borefin"];
export const byPass = (k) => k !== "helix" && (FINE.includes(k) || k === "thread" || !!OPS[k]?.p.some((d) => d.k === "ap"));
export const deepest = (L) => Math.max(...L);
// The list with one more pass: about half of the last one
export const added = (L) => [...L, stepped(L[L.length - 1] / 2, 0)];
export const total = (L) => r3(L.reduce((a, v) => a + v, 0));

// What a change by the user does to an operation; its passes are marked as given by hand. undefined: left to the program again
export function byHand(op, p) {
  const q = { ...op, ...p }, mine = new Set(op.mine || []);
  for (const k of Object.keys(p)) { if (p[k] === undefined) delete q[k]; if (HAND.includes(k)) mine[p[k] === undefined ? "delete" : "add"](k); }
  if (mine.size) q.mine = [...mine]; else delete q.mine;
  return q;
}
export const given = (op) => !!op.mine?.some((k) => k === "ap" || k === "aps");

const key = (q) => `${q.f || (q.e || []).join("&")}|${q.i ?? 0}`, sizeOf = (cam, o) => cam.tools.find((t) => t.id === o.tool)?.d || 0;
// Threads that the user has put on a face: a model seldom says where one belongs, so a new plan takes them over
const threadsOf = (cam) => { const L = cam.setups.flatMap((s) => s.ops.filter((o) => o.k === "thread" && o.hand && o.refs?.length).map((op) => ({ su: s.name, op }))); return L.length ? L : undefined; };
// The operations with one more thread: after the finishing and the grooves, before the part is cut off. Where the section is thicker
// than the thread, finishing turns it to the size of the thread
export function withThread(ops, op) {
  const on = new Set(op.refs.map(key)), L = ops.filter((o) => !(o.k === "thread" && o.refs?.some((r) => on.has(key(r))))).map((o) => (op.sizes && o.k === "tfinish" ? { ...o, sizes: [...(o.sizes || []).filter((s) => !s.refs.some((r) => on.has(key(r)))), ...op.sizes] } : o));
  const at = L.reduce((a, o, i) => (OPS[o.k]?.turn && o.k !== "partoff" ? i + 1 : a), 0);
  return [...L.slice(0, at), op, ...L.slice(at)];
}
// Before a new plan: what was given by hand is put aside, with what tells its operation again. Old ones that found no place wait on
export function putAside(cam0) {
  const cam = cam0.setups.some((s) => s.ops.length) ? { ...cam0, threads: threadsOf(cam0) } : cam0;
  const mine = cam.setups.flatMap((s) => s.ops.flatMap((o, i) => (o.mine?.length ? [{ su: s.name, k: o.k, d: sizeOf(cam, o), nth: s.ops.slice(0, i).filter((q) => q.k === o.k).length, refs: (o.refs || []).map(key), set: Object.fromEntries(o.mine.map((k) => [k, o[k]])) }] : [])));
  const same = (a, b) => a.su === b.su && a.k === b.k && a.nth === b.nth && a.refs.join() === b.refs.join(), all = [...(cam.mine || []).filter((a) => !mine.some((b) => same(a, b))), ...mine];
  return all.length ? { ...cam, mine: all } : cam;
}
// After it: each goes to the operation of the same kind on the same faces, or at the same place of the same clamping where there are none
export function putBack(cam) {
  if (!cam.mine?.length) return { cam, lost: [], n: 0 };
  const ops = cam.setups.flatMap((s) => s.ops.map((o, i) => ({ s, o, nth: s.ops.slice(0, i).filter((q) => q.k === o.k).length, refs: new Set((o.refs || []).map(key)) }))), taken = new Map(), lost = [];
  for (const m of cam.mine) {
    const like = (q) => {
      if (q.o.k !== m.k || taken.has(q.o)) return 0;
      const on = m.refs.filter((f) => q.refs.has(f)).length, near = (Math.abs(sizeOf(cam, q.o) - m.d) < 1e-6 ? 4 : 0) + (q.nth === m.nth ? 2 : 0);
      if (m.refs.length) return on ? 10 + (20 * on) / Math.max(m.refs.length, q.refs.size) + near : 0;
      return !q.refs.size && q.s.name === m.su ? 10 + near : 0;
    };
    const best = ops.reduce((a, q) => (like(q) > (a ? like(a) : 0) ? q : a), null);
    if (best) taken.set(best.o, m); else lost.push(m);
  }
  let c = cam;
  for (const s of cam.setups) if (s.ops.some((o) => taken.has(o))) c = mapSetup(c, s.id, (q) => ({ ...q, ops: q.ops.map((o) => { const m = taken.get(o); return m ? { ...o, ...m.set, mine: Object.keys(m.set) } : o; }) }));
  return { cam: { ...c, mine: lost.length ? lost : undefined }, lost, n: taken.size };
}
