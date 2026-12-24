// A shaft made by the machine elements, changed on its model: one length or diameter at a time, with what sits on it.
// entry.len = { fix: the whole length stays, give: number of the step that takes up the difference (none: the longest) }
import { samplePts } from "./geom";
import { isGuide, needs } from "./solid";
import { sketchOf } from "./spaces";
import { isPar } from "./constrain";
import { keyFor } from "./machtables";
import { fresh } from "./machcalc";
import { modelOf } from "./machmodel";
import { num } from "./dims";
import { measured } from "./drive";

const T = 1e-6, c6 = (v) => +v.toFixed(6);
export const entsOf = (doc, id) => (doc.space?.kind === "sketch" && doc.space.id === id ? doc.entities : sketchOf(doc, id)?.params.ents);
// The shaft whose outline or body this is
export const shaftOf = (doc, id) => (doc.mech || []).find((e) => e.kind === "shaft" && id && (e.roles?.prof === id || e.roles?.body === id)) || null;
const valuesOf = (entry) => ({ ...fresh("shaft"), ...entry.v });

// The steps as they are drawn now: { y, x0, x1, S: [{ x0, x1, a, b, r }] } (a, b: ends of the flat part), or null when the outline is no longer ours
export function readShaft(entry, ents) {
  const pre = `${entry.roles?.prof}p`, by = new Map((ents || []).filter((e) => e.id.startsWith(pre)).map((e) => [e.id.slice(pre.length), e])), n = valuesOf(entry).seg.length;
  const first = by.get("e0"), last = by.get("e1"), low = by.get("e2");
  if (!first || !last || !low || Math.abs(low.p1[1] - low.p2[1]) > T) return null;
  const y = low.p1[1], S = [];
  for (let i = 0; i < n; i++) {
    const d = by.get(`d${i}`), h = by.get(`h${i}`);
    if (d?.type !== "line" || Math.abs(d.p1[1] - d.p2[1]) > T || !(d.p2[0] > d.p1[0]) || !(d.p1[1] > y)) return null;
    S.push({ x0: i ? S[i - 1].x1 : first.p1[0], x1: i === n - 1 ? last.p1[0] : h ? h.p1[0] : d.p2[0], a: d.p1[0], b: d.p2[0], r: d.p1[1] - y });
    if (!(S[i].x0 <= S[i].a + T && S[i].b <= S[i].x1 + T)) return null;
  }
  return { y, x0: S[0].x0, x1: S[n - 1].x1, S };
}
// Which step takes up a difference: the chosen one, unless its own length is being changed
export function giverOf(entry, sh, not = []) {
  const ok = (i) => sh.S[i] && !not.includes(i), g = entry.len?.give;
  if (g != null && ok(g)) return g;
  return sh.S.map((s, i) => [s.x1 - s.x0, i]).filter(([, i]) => ok(i)).sort((p, q) => q[0] - p[0] || q[1] - p[1])[0]?.[1] ?? null;
}
// What a measured stretch along the shaft is: { total } | { steps: [i…] } | null
export function stretchOf(sh, d) {
  if (!d.p1 || !d.p2 || d.c || d.r != null || d.kind === "angular" || d.rotated === "v" || (d.rotated !== "h" && Math.abs(d.p1[1] - d.p2[1]) > T)) return null;
  const lo = Math.min(d.p1[0], d.p2[0]), hi = Math.max(d.p1[0], d.p2[0]), steps = sh.S.flatMap((s, i) => (s.a >= lo - T && s.b <= hi + T ? [i] : []));
  return !steps.length ? null : steps.length === sh.S.length ? { total: true } : { steps };
}

// The step whose surface a point lies on, or -1 on the axis, or null
function levelOf(sh, p, ref, pre) {
  if (Math.abs(p[1] - sh.y) < 1e-5) return -1;
  const k = String(ref?.[0] || "").startsWith(pre) ? +(ref[0].slice(pre.length).match(/^d(\d+)$/) || [])[1] : NaN;
  if (sh.S[k]) return k;
  const i = sh.S.findIndex((s) => Math.abs(p[1] - sh.y - s.r) < 1e-5 && p[0] >= s.x0 - T && p[0] <= s.x1 + T);
  return i < 0 ? null : i;
}
// A measured height: { step, from } (from: -1 the axis, or the step it is counted from), or null
function heightOf(sh, d, pre) {
  if (!d.p1 || !d.p2 || d.r != null || d.kind === "angular" || d.rotated === "h" || (d.rotated !== "v" && Math.abs(d.p1[0] - d.p2[0]) > T)) return null;
  const a = levelOf(sh, d.p1, d.ref?.p1, pre), b = levelOf(sh, d.p2, d.ref?.p2, pre);
  if (a == null || b == null || a === b) return null;
  return b < 0 ? { step: a, from: -1 } : { step: b, from: a };
}

// Sizes that the user has put on the outline go along; those that hold a number hold the new one. par: what the changed one is to hold
function withDims(entry, ents, next, sh, now, id, par) {
  const pre = `${entry.roles.prof}p`, out = [];
  for (const e of next) {
    if (e.type !== "dim" || !e.p1 || !e.p2 || e.r != null || e.kind === "angular") { out.push(e); continue; }
    const go = (p, ref) => { const i = levelOf(sh, p, ref, pre), x = sh.S.reduce((v, s, k) => v + (p[0] >= s.b - T ? now.S[k].b - now.S[k].a - (s.b - s.a) : 0), 0); return [c6(p[0] + x), i == null || i < 0 ? p[1] : c6(p[1] + now.S[i].r - sh.S[i].r)]; };
    const q = { ...e, p1: go(e.p1, e.ref?.p1), p2: go(e.p2, e.ref?.p2) }, v = measured(q), moved = Math.abs(v - measured(e)) > 1e-6, own = e.id === id;
    if (moved && isPar(e) && !own && !/^\s*[\d.,]+\s*$/.test(e.par.expr)) return { error: `${e.par.name} ölçüsü bir formülle tutuluyor (${e.par.expr}); önce onu değiştirin` };
    out.push({ ...e, ...(e.ref?.p1 ? {} : { p1: q.p1 }), ...(e.ref?.p2 ? {} : { p2: q.p2 }), ...(own && par ? { par } : moved && isPar(e) ? { par: { ...e.par, expr: String(c6(v)) } } : {}) });
  }
  return { ents: out };
}

// change: { steps: [i…], by } a length grows by that much | { total: true, by } | { step: i, dr } the radius grows
// → { ents, sh, now } or { error }
function redraw(entry, ents, sh, change) {
  const n = sh.S.length, dl = Array(n).fill(0), pre = `${entry.roles.prof}p`;
  if (change.dr == null) {
    const mine = change.total ? null : change.steps[change.steps.length - 1];
    if (mine != null) dl[mine] += change.by;
    if (change.total || entry.len?.fix) {
      const g = giverOf(entry, sh, change.total ? [] : change.steps);
      if (g == null) return { error: "Toplam boy sabitken farkı alacak başka kademe yok" };
      dl[g] += change.total ? change.by : -change.by;
    }
    const short = dl.findIndex((v, i) => sh.S[i].b - sh.S[i].a + v < 0.1);
    if (short >= 0) return { error: `${short + 1}. kademe bu kadar kısalamaz (boyu ${num(sh.S[short].x1 - sh.S[short].x0, 3)} mm)` };
    const mv = ([x, y]) => [c6(x + sh.S.reduce((s, q, i) => s + (x >= q.b - T ? dl[i] : 0), 0)), y];
    const go = (e) => ({ ...e, ...(e.p1 ? { p1: mv(e.p1), p2: mv(e.p2) } : {}), ...(e.c ? { c: mv(e.c) } : {}), ...(e.p ? { p: mv(e.p) } : {}), ...(e.pts ? { pts: e.pts.map(mv) } : {}) });
    return { ents: ents.map((e) => (e.type === "dim" || e.xr ? e : go(e))) };
  }
  const own = ents.filter((e) => e.id.startsWith(pre)), stepAt = (e) => { const k = e.id.slice(pre.length); return k === "c0" ? 0 : k === "c1" || k === "e1" ? n - 1 : /^[dfgh]\d+$/.test(k) ? +k.slice(1) : -1; };
  const up = (p, e) => (stepAt(e) === change.step ? [p[0], c6(p[1] + change.dr)] : p), next = new Map(own.map((e, i) => [e.id, own[(i + 1) % own.length]])), done = new Map();
  for (const e of own) {
    if (e.type === "arc") { done.set(e.id, { ...e, c: up(e.c, e) }); continue; }
    const p1 = up(e.p1, e), p2 = up(e.p2, next.get(e.id)), was = e.p2[1] - e.p1[1], is = p2[1] - p1[1];
    if (Math.abs(was) > T && !(is * was > 0 && Math.abs(is) > 1e-3)) return { error: "Bu çap yandaki kademenin çapını veya köşe yuvarlatmasını geçiyor. Taslağa elle çizgi eklendiği için kesit yeniden çizilemiyor; çapı taslakta değiştirin" };
    if (Math.abs(was) <= T && Math.abs(is) > T) return { error: "Yandaki kademe aynı çapta olduğundan aralarında omuz yok. Taslağa elle çizgi eklendiği için kesit yeniden çizilemiyor; çapı taslakta değiştirin" };
    done.set(e.id, { ...e, p1, p2 });
  }
  return { ents: ents.map((e) => done.get(e.id) || e) };
}

// The outline drawn anew where shoulders come, go or lose their roundings; only when nothing was added to it by hand
function anew(entry, ents, sh, { step, dr }) {
  const seg = valuesOf(entry).seg.map((s, i) => ({ ...s, L: sh.S[i].x1 - sh.S[i].x0, d: c6(2 * (sh.S[i].r + (i === step ? dr : 0))), r: +s.r || 0, key: 0 })), prof = entry.roles.prof;
  if (!ents.every((e) => e.org || e.type === "dim" || /^(p[defgh]\d+|pc[01]|ax)$/.test(e.id.startsWith(prof) ? e.id.slice(prof.length) : ""))) return null;
  const L = modelOf("shaft", { seg }, null, [sh.x0, sh.y, 0], (role) => (role === "prof" ? prof : role)).L[0].params.ents;
  return { ents: [...L, ...ents.filter((e) => e.org || e.type === "dim")] };
}

// How far something that reaches from lo to hi along the shaft goes: with the middle of its step when it sits there, else with
// the shoulder that it touches on its right, else with the start of the step
function carried(old, now, lo, hi = lo) {
  const m = (lo + hi) / 2, n = old.S.length;
  if (m < old.x0 - T) return 0;
  const i = old.S.findIndex((s, k) => m < s.x1 - T || k === n - 1), s = old.S[i], q = now.S[i];
  if (m > s.x1 + T) return now.x1 - old.x1;
  const mids = [[(s.a + s.b) / 2, (q.a + q.b) / 2], [(s.x0 + s.x1) / 2, (q.x0 + q.x1) / 2]].find(([a]) => Math.abs(a - m) < 1e-3);
  return mids ? mids[1] - mids[0] : Math.abs(hi - s.x1) < 0.01 ? q.x1 - s.x1 : q.x0 - s.x0;
}
const stepOf = (sh, x) => sh.S.findIndex((s, i) => x < s.x1 - T || i === sh.S.length - 1);
const isKey = (entry, f) => Object.entries(entry.roles || {}).some(([k, id]) => /^key\d/.test(k) && id === f.id) || /^KamaYuvası(_|\d|$)/.test(f.name);
const reach = (ents) => { const P = ents.filter((e) => e.type !== "dim" && !isGuide(e) && !e.org).flatMap(samplePts); return P.length ? { x: [Math.min(...P.map((p) => p[0])), Math.max(...P.map((p) => p[0]))], y: [Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[1]))] } : null; };
const slide = (ents, dx) => { const m = ([x, y]) => [c6(x + dx), y]; return ents.map((e) => ({ ...e, ...(e.p1 ? { p1: m(e.p1), p2: m(e.p2) } : {}), ...(e.c ? { c: m(e.c) } : {}), ...(e.p ? { p: m(e.p) } : {}), ...(e.off ? { off: m(e.off) } : {}), ...(e.pts ? { pts: e.pts.map(m) } : {}) })); };
const COAX = new Set(["bearing", "key", "gear"]);

// The document with a changed shaft: its outline, the keyways and other features on it, elements that sit on the same axis,
// the positions in its calculation and the notes on its faces. ents: the outline as it is to be
export function withShaft(doc, entry, ents) {
  const prof = entry.roles.prof, old = readShaft(entry, entsOf(doc, prof)), now = readShaft(entry, ents), inside = doc.space?.kind === "sketch" && doc.space.id === prof;
  const base = { ...doc, ...(inside ? { entities: ents } : { features: doc.features.map((f) => (f.id === prof ? { ...f, params: { ...f.params, ents } } : f)) }) };
  if (!old || !now) return base;
  const v = valuesOf(entry), z = +(entry.at?.[2] || 0), F = doc.features, on = F.filter((f) => f.params.target === entry.roles.body && f.id !== entry.roles.body);
  const mates = (doc.mech || []).filter((e) => e.id !== entry.id && COAX.has(e.kind) && e.roles && Math.abs((e.at?.[1] || 0) - (entry.at?.[1] || 0)) < 1e-3 && Math.abs((e.at?.[2] || 0) - z) < 1e-3);
  const move = new Map(), sketches = (L) => [...new Set(L.flatMap((f) => (f.type === "sketch" ? [f.id] : needs(f, F))))].map((id) => F.find((f) => f.id === id)).filter((f) => f?.type === "sketch" && f.id !== prof && f.params.ents && f.params.plane?.std);
  const put = (f, dx, dr = 0) => {
    const p = f.params, w = p.plane, d = +w.d || 0;
    if (typeof w.d === "string" && isNaN(+w.d)) return; // a formula of the user
    if (w.std === "YZ") { if (Math.abs(dx) > T) move.set(f.id, { ...f, params: { ...p, plane: { ...w, d: c6(d + dx) } } }); return; }
    const mid = w.std === "XY" ? z : -(+(entry.at?.[1] || 0)), dd = dr * (d >= mid ? 1 : -1);
    if (Math.abs(dx) > T || Math.abs(dr) > T) move.set(f.id, { ...f, params: { ...p, ents: Math.abs(dx) > T ? slide(p.ents, dx) : p.ents, plane: { ...w, d: Math.abs(dr) > T ? c6(d + dd) : w.d } } });
  };
  for (const f of on) for (const s of sketches([f])) {
    if (s.params.plane.std === "YZ") { put(s, carried(old, now, +s.params.plane.d || 0)); continue; }
    const q = reach(s.params.ents);
    if (!q) continue;
    const i = stepOf(old, (q.x[0] + q.x[1]) / 2);
    put(s, carried(old, now, ...q.x), isKey(entry, f) ? now.S[i].r - old.S[i].r : 0);
  }
  const at = new Map();
  for (const e of mates) {
    const L = sketches(F.filter((f) => Object.values(e.roles).includes(f.id))), R = L.map((s) => (s.params.plane.std === "YZ" ? [+s.params.plane.d || 0, (+s.params.plane.d || 0) + (Math.max(0, ...F.filter((f) => f.type === "extrude" && f.params.sketch === s.id && f.params.op !== "cut").map((f) => +f.params.h || 0)))] : reach(s.params.ents)?.x)).filter(Boolean);
    if (!R.length) continue;
    const lo = Math.min(...R.map((r) => r[0])), hi = Math.max(...R.map((r) => r[1])), dx = carried(old, now, lo, hi);
    if (Math.abs(dx) < T || hi < old.x0 || lo > old.x1 + T) continue;
    L.forEach((s) => put(s, dx));
    at.set(e.id, [c6(+(e.at?.[0] || 0) + dx), +(e.at?.[1] || 0), +(e.at?.[2] || 0)]);
  }
  // the calculation goes on from the shaft as it is now
  const go = (x) => c6(+x + carried({ ...old }, now, +x + old.x0)), len = (s) => s.x1 - s.x0, same = (a, b) => Math.abs(a - b) < T;
  const seg = v.seg.map((s, i) => ({ ...s, ...(same(+s.L, len(now.S[i])) ? {} : { L: c6(len(now.S[i])) }), ...(same(+s.d, 2 * now.S[i].r) ? {} : { d: c6(2 * now.S[i].r) }) }));
  const next = { ...entry, v: { ...entry.v, seg, xA: go(v.xA), xB: go(v.xB), loads: v.loads.map((q) => ({ ...q, x: go(q.x) })) } };
  const pmi = doc.pmi?.map((p) => {
    if (p.mech?.[0] !== entry.id) return p;
    const i = +(String(p.mech[1]).match(/pd(\d+)$/) || [])[1], s = old.S[i];
    if (!s) return p;
    const dx = carried(old, now, p.on?.[0] ?? (s.x0 + s.x1) / 2), sh = (q) => (q ? [c6(q[0] + dx), ...q.slice(1)] : q);
    return { ...p, ...(p.on ? { on: sh(p.on) } : {}), ...(p.at ? { at: sh(p.at) } : {}), v: same(now.S[i].r, s.r) ? p.v : c6(2 * now.S[i].r), refs: p.refs.map((r) => (r.p ? { ...r, p: sh(r.p) } : r)) };
  });
  return { ...base, features: base.features.map((f) => move.get(f.id) || f), mech: doc.mech.map((e) => (e.id === entry.id ? next : at.has(e.id) ? { ...e, at: at.get(e.id) } : e)), ...(pmi ? { pmi } : {}) };
}

// One size of a shaft: where "total" | ["L", i] | ["d", i] | a dimension of its outline. → { doc } | { error } | null (not ours to change)
// par: the name and expression that the changed dimension is to hold
export function resize(doc, id, where, value, par = null) {
  const entry = shaftOf(doc, id), ents = entry && entsOf(doc, entry.roles.prof), sh = ents && readShaft(entry, ents);
  if (!sh) return null;
  if (!(value > 0)) return { error: "Ölçü değeri sıfırdan büyük olmalı" };
  let change;
  if (where === "total") change = { total: true, by: value - (sh.x1 - sh.x0) };
  else if (where[0] === "L") change = { steps: [where[1]], by: value - (sh.S[where[1]].x1 - sh.S[where[1]].x0) };
  else if (where[0] === "d") change = { step: where[1], dr: value / 2 - sh.S[where[1]].r };
  else if (where.vs || where.lfac) return null;
  else if (heightOf(sh, where, `${entry.roles.prof}p`)) {
    const { step, from } = heightOf(sh, where, `${entry.roles.prof}p`), r = sh.S[step].r, r0 = from < 0 ? 0 : sh.S[from].r;
    change = { step, dr: r0 + (r < r0 ? -value : value) - r };
    if (!(r + change.dr > 0)) return { error: "Bu ölçüyle çap sıfırın altına iner" };
  } else { const s = stretchOf(sh, where); if (!s) return null; change = { ...s, by: value - Math.abs(where.p2[0] - where.p1[0]) }; }
  if (change.steps && sh.S.length === 1) change = { total: true, by: change.by };
  let r = redraw(entry, ents, sh, change);
  if (r.error && change.dr != null) r = anew(entry, ents, sh, change) || r;
  if (r.error) return r;
  const now = readShaft(entry, r.ents), q = now ? withDims(entry, ents, r.ents, sh, now, where.id, par) : r;
  return q.error ? q : { doc: withShaft(doc, entry, q.ents) };
}
export const withLen = (doc, id, patch) => ({ ...doc, mech: doc.mech.map((e) => (e.id === id ? { ...e, len: { ...e.len, ...patch } } : e)) });

// ---------- what does not fit any more ----------
const turn = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
function crosses(ents) {
  const S = ents.filter((e) => e.type !== "dim" && !isGuide(e) && !e.org).flatMap((e) => { const P = samplePts(e); return P.slice(1).map((p, i) => [P[i], p]); });
  const cut = ([a, b], [c, d]) => { const t = 1e-7; return turn(a, b, c) * turn(a, b, d) < -t && turn(c, d, a) * turn(c, d, b) < -t; };
  return S.some((s, i) => S.slice(i + 1).some((q) => cut(s, q)));
}
export function shaftProblems(doc, entry) {
  const ents = entsOf(doc, entry.roles?.prof), out = [];
  if (!ents || !sketchOf(doc, entry.roles.prof)) return out;
  if (crosses(ents)) out.push(`${entry.name}: mil kesitinde çizgiler üst üste biniyor. Son değişikliği Ctrl+Z ile geri alın veya taslağı düzeltin`);
  const sh = readShaft(entry, ents);
  if (!sh) return out;
  for (const f of doc.features) {
    if (f.type !== "extrude" || f.suppressed || f.params.target !== entry.roles.body || !isKey(entry, f)) continue;
    const sk = sketchOf(doc, f.params.sketch), q = sk?.params.plane?.std && sk.params.plane.std !== "YZ" && reach(entsOf(doc, sk.id) || []);
    if (!q) continue;
    const i = stepOf(sh, (q.x[0] + q.x[1]) / 2), s = sh.S[i], over = Math.max(s.a - q.x[0], q.x[1] - s.b), k = keyFor(+(2 * s.r).toFixed(3)), b = q.y[1] - q.y[0];
    if (over > 1e-3) out.push(`${entry.name}, ${i + 1}. kademe: kama yuvası ${num(q.x[1] - q.x[0], 2)} mm, kademenin düz kısmı ${num(s.b - s.a, 2)} mm; yuva ${num(over, 2)} mm taşıyor. Kademeyi uzatın veya yuvayı kısaltın`);
    if (k && Math.abs(k.b - b) > 1e-3) out.push(`${entry.name}, ${i + 1}. kademe: Ø${num(2 * s.r, 3)} için DIN 6885 ${num(k.b, 2)} mm enli kama ister, yuva ${num(b, 2)} mm. Mil hesabından modeli yenileyin`);
  }
  return out;
}
