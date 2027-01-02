// What the turning of a plan leaves standing on the outside of the part, measured on the simulated bar after the last operation.
import { machining } from "./cam";
import { TurnStock, pieces } from "./camsim";

const LEAST = 0.1, STEP = 0.05; // ridges lower or narrower than this are not worth a word
// [[from, to, height, sharp: it lies in a sharp inner corner]] along the axis, from the front of the finished part, for one clamping
export function ridges(cam, s, res) {
  const r = res[s.id];
  if (!r?.shape?.length || !r.box) return null;
  const T = new TurnStock(r, 0, Math.min(10000, Math.max(700, Math.ceil((r.box[5] - r.box[2]) / STEP)))), Z = r.shape.flatMap((c) => c.filter((_, i) => i % 2 === 0)), front = Math.max(...Z), back = Math.min(...Z);
  let nose = 0.4;
  for (const op of machining(cam, s.id).flatMap((g) => (g.s.id === s.id ? g.ops.map(([o]) => o) : []))) {
    const m = r.ops?.[op.id]?.moves, tool = cam.tools.find((q) => q.id === op.tool);
    if (op.off || !m?.length || !tool) continue;
    if (op.k === "tfinish") nose = +tool.rc || nose;
    for (const q of pieces(m, op, true)) T.cut(q, tool, op);
  }
  const out = [], want = T.want.out, n = T.n;
  for (let k = 0, a = -1, top = 0; k <= n + 1; k++) {
    const z = T.z0 + k * T.dz, d = k <= n && z > back + T.dz && z < front - T.dz && want[k] > 0.05 ? T.out[k] - want[k] : 0;
    if (d > LEAST / 2) { if (a < 0) a = k; top = Math.max(top, d); continue; }
    if (a >= 0 && top >= LEAST && (k - a) * T.dz >= LEAST) {
      const wall = [a, k].some((i) => Math.abs((want[Math.min(n, i + 1)] ?? 0) - (want[Math.max(0, i - 2)] ?? 0)) > 2 * top);
      out.push([front - (T.z0 + k * T.dz), front - (T.z0 + a * T.dz), top, wall && top <= nose * 1.1 && (k - a) * T.dz <= nose * 1.1]);
    }
    a = -1; top = 0;
  }
  return { L: out, long: front - back };
}
// Of all clampings together: what one leaves the others may have taken. chain: the turned clampings of a part in their order
export function standingAfter(cam, chain, res) {
  const first = chain[0], R = chain.filter((s) => JSON.stringify(s.dir) === JSON.stringify(first.dir)).map((s) => [s, ridges(cam, s, res)]);
  if (!first || R.some(([, r]) => !r)) return [];
  const side = (s) => (s.flip ? 1 : 0), turn = (s, r, [a, b, h, c]) => (side(s) === side(first) ? [a, b, h, c] : [r.long - b, r.long - a, h, c]);
  let left = null;
  for (const [s, r] of R) {
    const outside = s.ops.some((o) => !o.off && ["trough", "tfinish"].includes(o.k)), L = r.L.map((q) => turn(s, r, q));
    if (!outside) continue;
    left = !left ? L : left.flatMap((q) => { const w = L.filter((v) => v[0] < q[1] - 0.02 && v[1] > q[0] + 0.02); return w.length ? [[q[0], q[1], Math.min(q[2], Math.max(...w.map((v) => v[2]))), q[3]]] : []; });
  }
  return (left || []).filter((q) => !q[3]);
}
