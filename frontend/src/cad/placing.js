// Moving a component of the open assembly.
import { commit, getState, log } from "./store";
import { isComponent } from "./parts";
import { ONE, mul } from "./mates";

// The component that a body, face or feature id belongs to
export const isComp = (id) => { const f = getState().doc.features.find((x) => x.id === String(id || "").split("/")[0]); return f && isComponent(f) ? f : null; };
export const patchComp = (id, f) => commit((d) => ({ ...d, features: d.features.map((x) => (x.id === id ? { ...x, params: f(x.params) } : x)) }));
export function moveComp(id, m) {
  const f = isComp(id);
  if (f.params.fixed) return void log(`${f.name} sabit. Önce SABITLE ile serbest bırakın`, "warn");
  patchComp(f.id, (p) => ({ ...p, m: mul(m, p.m || ONE) }));
}
