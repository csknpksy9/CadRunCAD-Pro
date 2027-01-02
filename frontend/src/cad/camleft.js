// Clampings that follow one another: which ones came before, what they leave, and which of the recognised features that is.
import { handedOver, machining } from "./cam";

const key = (r) => `${r.f}/${r.i || 0}`;
export const isMain = (s) => !s.on;
const same = (a, b) => (a.bodies || []).join() === (b.bodies || []).join();
// The clampings of the same part up to and with a setup, or before it, in their order
export function chain(cam, id, before = false) {
  const me = cam.setups.find((s) => s.id === id), s = cam.setups.find((q) => q.id === me?.on) || me, L = cam.setups.filter((q) => isMain(q) && s && same(q, s)), k = L.indexOf(s);
  return L.slice(0, k + (before ? 0 : 1));
}
// The clampings that come after one, in their order
export function followers(cam, id) {
  const L = [id], out = [];
  for (const q of cam.setups) if (isMain(q) && q.from && L.includes(q.from)) { L.push(q.id); out.push(q); }
  return out;
}
// What the operator is told between two clampings. Mazatrol programs end there; the others stop with M00 and go on afterwards
export function turnText(cam, s) {
  const a = cam.setups.find((q) => q.id === s.from), own = ["pbq", "mazatrol"].includes(cam.post) || (a && a.kind !== s.kind);
  return own ? `${a?.name || "Önceki bağlama"} programı bitince tezgah durur: parçayı çevirip bağlayın, sıfırını ölçün, sonra ${s.name} programını çalıştırın` : `Program burada durur (M00): parçayı çevirip bağlayın, G${s.wcs || 54} sıfırını ölçün, sonra çevrimi başlatın`;
}
// As the server asks for them; sent: the setup as it goes to the server
// What no tool gets to (left) is as little made as what was left to the next clamping on purpose (later)
const open = (cam, s) => { const L = [...(s.later || []), ...cam.setups.filter((t) => t === s || t.id === s.id || t.on === s.id).flatMap((t) => (t.left || []).flatMap((q) => q.refs || []))].filter((q) => q.f); return L.length ? { later: L } : {}; };
export const groupsOf = (cam, L, sent) => L.map((s) => ({ setup: { ...sent(s, cam), ...open(cam, s) }, ops: kinds(s), on: cam.setups.filter((t) => t.on === s.id).map((t) => ({ setup: sent(t, cam), ops: kinds(t) })) })).map((g) => ({ ...g, setup: bare(g.setup), on: g.on.map((t) => ({ ...t, setup: bare(t.setup) })) }));
const kinds = (s) => s.ops.filter((o) => !o.off && o.k !== "probe").map((o) => o.k), bare = ({ ops, ...s }) => s;
// What lies near the chuck in a turned part: milling nearer to it than the half of a milling head, in the half of the part that the chuck
// holds, and what stands beside it there. rows: [{r, t}], at: [[from, to]] above the end at the chuck
export const HEAD = 50;
export function nearChuck(rows, at, length) {
  const L = rows.map((q, i) => ({ ...q, at: at[i] })).filter((q) => q.at && q.at[0] + q.at[1] < length), near = L.filter((q) => q.at[0] < HEAD), out = new Set(near);
  for (let n = -1; n !== out.size;) { n = out.size; for (const q of L) if (!out.has(q) && [...out].some((w) => q.at[0] < w.at[1] && w.at[0] < q.at[1])) out.add(q); }
  return [...out];
}
export const leftSet = (rows) => new Set(rows.filter((q) => !q.hid).map((q) => key(q.ref)));
// What of the recognised features a further clamping has to make. left: the faces that are not made yet
export function onlyLeft(cam, s, rows, left) {
  const main = cam.setups.find((q) => q.id === s.on) || s, st = main.stock || {}, there = (r) => (r.refs || []).filter((q) => left.has(key(q)));
  if (s.kind === "turn") {
    const done = handedOver(cam, s);
    return rows.filter((r) => (r.k === "front" ? true : ["outside", "groove", "behind"].includes(r.k) ? !done : r.k === "thread" ? !done || !r.rear : r.k === "inside" ? done !== 2 : there(r).length > 0));
  }
  return rows.flatMap((r) => {
    if (r.k === "outline") return main.walls ? [r] : [];
    if (r.k === "top" && !s.on) return there(r).length || (st.k !== "body" && +st.top > 0) ? [r] : [];
    const refs = there(r);
    return !refs.length ? [] : r.k === "surface" ? [{ ...r, refs }] : [r];
  });
}
// Clearing goes no further than what is left: the finished walls and the jaws stand beside it
export function windowed(ops, rows, s) {
  if (s.kind !== "mill" || s.walls) return ops;
  const refs = rows.filter((r) => ["pocket", "step", "surface"].includes(r.k)).flatMap((r) => r.refs || []);
  return ops.map((o) => (o.k === "rough" && !o.refs && refs.length ? { ...o, refs } : o));
}
// What the simulation goes through for a setup: milled parts begin with the clampings before, a turned one comes with its shape
export function told(cam, id) {
  const me = cam.setups.find((s) => s.id === id), s = cam.setups.find((q) => q.id === me?.on) || me;
  if (!s?.from) return machining(cam, id);
  const L = chain(cam, id), k = L.findLastIndex((q, i) => i < L.length - 1 && q.kind !== "mill"), M = s.kind === "mill" ? L.slice(k + 1) : [s];
  return M.flatMap((q) => machining(cam, q.id));
}
// What a finished plan leaves undone without having said so. sets: the clampings with their directions, found: {id: rows}, res: {id: {ops}}
// → [{ id: the setup it was found in, refs, r: the feature or null, op, error }]: features no operation takes up, and operations without a path
const EMPTY = /kalmıyor|kaldırılacak malzeme/i; // nothing left to cut is no fault
export function unfinished(sets, found, res) {
  const made = new Set(), said = new Set(), out = [], seen = new Set(), all = sets.filter((s) => s.ops.some((o) => !o.off && !o.refs?.length && ["rough", "parallel", "waterline", "five"].includes(o.k)));
  for (const s of sets) {
    (s.left || []).forEach((q) => (q.refs || []).forEach((r) => said.add(key(r))));
    for (const o of s.ops) {
      const e = res[s.id]?.ops?.[o.id]?.error;
      if (o.off || o.cycle === "spot") continue;
      if (e && !EMPTY.test(e)) out.push({ id: s.id, refs: o.refs || [], r: null, op: o, error: e });
      if (!e || EMPTY.test(e)) (o.refs || []).forEach((r) => made.add(key(r)));
      else (o.refs || []).forEach((r) => said.add(key(r)));
    }
  }
  for (const s of sets) if (s.ops.some((o) => !o.off && ["tdrill", "bore", "borefin"].includes(o.k) && !res[s.id]?.ops?.[o.id]?.error)) (found[s.id] || []).filter((r) => r.k === "inside").forEach((r) => (r.rounds || []).forEach((q) => made.add(key(q)))); // what is turned carries no faces
  for (const s of sets) for (const r of found[s.id] || []) {
    if (!["hole", "pocket", "step", "window"].includes(r.k) || !r.refs?.length || r.fit?.done || (["pocket", "step"].includes(r.k) && all.some((q) => q.id === s.id))) continue;
    const K = r.refs.map(key), id = [...K].sort().join();
    if (seen.has(id) || K.some((q) => made.has(q) || said.has(q))) continue;
    K.forEach((q) => seen.add(q)); seen.add(id);
    if (!out.some((q) => q.r && q.refs.some((w) => K.includes(key(w))))) out.push({ id: s.id, refs: r.refs, r });
  }
  return out;
}
