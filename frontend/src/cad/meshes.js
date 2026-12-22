// Triangle meshes of the model: a feature "mesh" holds its corners one after the other in params.positions.
import { getState, setFeatures } from "./store";

export const meshList = () => getState().doc.features.filter((f) => f.type === "mesh" && !f.suppressed);
export const meshOf = (id) => meshList().find((f) => f.id === id) || null;
export const isMesh = (id) => !!meshOf(id);
export const changeMesh = (id, positions) => setFeatures((L) => L.map((f) => (f.id === id ? { ...f, params: { ...f.params, positions, triangles: positions.length / 9 } } : f)));
// Every corner through fn([x, y, z])
export function moveMesh(id, fn) {
  const P = meshOf(id).params.positions, out = new Array(P.length);
  for (let i = 0; i < P.length; i += 3) { const q = fn([P[i], P[i + 1], P[i + 2]]); for (let k = 0; k < 3; k++) out[i + k] = +q[k].toFixed(5); }
  changeMesh(id, out);
}
