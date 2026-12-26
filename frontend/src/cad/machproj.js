// A project in the document: its parts, their places and materials. doc.mech keeps the entry with
//   asm: { key: id of the part }, comps: { key: [ids of its placed copies] }
// Ids follow from the names of the parts, so making the project anew keeps what was drawn of it.
import { solve } from "./machcalc";
import { maker } from "./machmodel";
import { material } from "./materials";
import { ready } from "./machcalc";
import { projectOf } from "./machasm";

const ONE = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0];
export const resultOf = (d, e) => ({ v: ready(e.kind, e.v, (n) => material(d, n)), r: solve(e.kind, e.v, (n) => material(d, n)) });
export function projectFor(d, e) { const { v, r } = resultOf(d, e), q = projectOf(e.kind, v, r); if (!q) throw new Error("Bu değerlerle proje kurulamıyor"); return q; }
const moved = (m, at) => m.map((v, i) => +(i % 4 === 3 ? v + (at[(i - 3) / 4] || 0) : v).toFixed(6));
export const partFeatures = (p, pid) => { const ref = (role) => `${pid}_${role}`, m = maker(ref); p.build(m, ref); return m.L.map((f) => ({ id: ref(f.role), type: f.type, name: f.name, params: f.params, suppressed: false })); };

// The document with the project made or renewed: { doc, entry, isNew }. d is an assembly or empty
export function withProject(d, e, q, uid) {
  const asm = { ...e.asm }, comps = {}, parts = { ...d.parts }, mats = { ...d.mats }, had = new Set(Object.values(e.comps || {}).flat()), first = d.features.findIndex((f) => had.has(f.id)), taken = new Set(Object.entries(parts).filter(([id]) => !Object.values(asm).includes(id)).map(([, p]) => p.name));
  const free = (name) => { let n = name; for (let i = 2; taken.has(n); i++) n = `${name}_${i}`; taken.add(n); return n; };
  for (const p of q.parts) {
    const pid = (asm[p.key] ||= uid("p")), features = partFeatures(p, pid), old = parts[pid];
    parts[pid] = { ...old, name: free(p.name), features, ...(p.std ? { std: p.std } : {}) };
    for (const f of features) if (["new", undefined].includes(f.params.op) && ["extrude", "revolve", "sweep", "circular"].includes(f.type)) if (!mats[f.id] || !old) mats[f.id] = p.mat;
  }
  const at = e.at || [0, 0, 0], fresh = q.places.map(({ key, m }, i) => { const L = (comps[key] ||= []), id = e.comps?.[key]?.[L.length] || uid("f"); L.push(id); const base = parts[asm[key]].name; return { id, type: "component", name: L.length > 1 ? `${base}_${L.length}` : base, params: { part: asm[key], m: moved(m || ONE, at), fixed: 1 }, suppressed: false }; });
  for (const key of Object.keys(asm)) if (!q.parts.some((p) => p.key === key)) { delete parts[asm[key]]; delete asm[key]; }
  const rest = d.features.filter((f) => !had.has(f.id)), k = first < 0 ? rest.length : first, entry = { ...e, asm, comps };
  return { doc: { ...d, parts, mats, features: [...rest.slice(0, k), ...fresh, ...rest.slice(k)], mech: (d.mech || []).map((x) => (x.id === e.id ? entry : x)) }, entry, isNew: first < 0 };
}
// The parts that are drawn one by one, in the order of the parts list, and the ones that are bought
export const drawnParts = (q) => q.parts.filter((p) => !p.std && p.spec);
export const madeOf = (d, e) => !!e?.asm && Object.values(e.asm).some((id) => d.parts?.[id]);
