// What the bodies of a machine element are made of: { role: { name: material of the model, text: as written in a title block } }
import { GEARMATS } from "./machtables";

const GEAR = { c45: ["C45 çelik", "C45 ıslah"], cr: ["42CrMo4 (ıslah)", "42CrMo4 ıslah"], ind: ["42CrMo4 (ıslah)", "42CrMo4, dişler indüksiyonla sertleştirilmiş"], case: ["Çelik", "16MnCr5, sementasyon 60 HRC"], gjl: ["Dökme demir", "EN-GJL-250"] };
const m = (name, text = name) => ({ name, text }), gear = (k) => m(...GEAR[k in GEARMATS ? k : "case"]);
export function materialsOf({ kind, v = {} }) {
  switch (kind) {
    case "shaft": return v.mat ? { body: m(v.mat) } : {};
    case "key": return { body: m("C45 çelik") };
    case "bearing": { const s = m("Çelik", "Rulman çeliği"); return { inner: s, outer: s, ball: s, balls: s }; }
    case "bolt": { const c = v.cls || "8.8"; return { head: m("Çelik", `Çelik ${c}`), nut: m("Çelik", `Çelik ${c.split(".")[0]}`) }; }
    case "gear": return { g0: gear(v.m1), g1: gear(v.m2) };
    case "spring": case "tension": case "torsion": return { body: m("Çelik", `Yay teli EN 10270-1 ${v.wire || "SH"}`) };
    default: return {};
  }
}
export function mechMaterial(doc, src) {
  for (const e of doc.mech || []) { const role = Object.keys(e.roles || {}).find((r) => e.roles[r] === src); if (role) return materialsOf(e)[role] || null; }
  return null;
}
// The materials of a drawing once an element was made or renewed: one that was chosen by hand stays
export function withMaterials(mats, entry) {
  const out = { ...mats }, had = entry.mats || {}, now = {};
  for (const [role, { name }] of Object.entries(materialsOf(entry))) {
    const id = entry.roles[role];
    if (!id) continue;
    now[role] = name;
    if (!out[id] || out[id] === had[role]) out[id] = name;
  }
  return { mats: out, entry: { ...entry, mats: now } };
}
