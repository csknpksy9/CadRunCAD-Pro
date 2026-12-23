// What bodies look like, and the scene they stand in. doc.looks = { body or component id: { k, color } }, doc.scene = { bg, floor, light, az, el, shadow }.
import { commit, getState } from "./store";

// name, colour, metalness, roughness and what else the surface does
export const LOOKS = {
  steel: ["Çelik, parlak", "#c4c9cf", 1, 0.22], brushed: ["Çelik, fırçalı", "#b4b9bf", 1, 0.45, { grain: "brushed" }], cast: ["Dökme demir", "#4d5054", 0.75, 0.75], chrome: ["Krom", "#e8ebee", 1, 0.04],
  alu: ["Alüminyum", "#d9dcdf", 1, 0.38], anodic: ["Eloksal, siyah", "#1c1e22", 0.85, 0.42], brass: ["Pirinç", "#d2aa4c", 1, 0.25], copper: ["Bakır", "#d0805a", 1, 0.25], gold: ["Altın", "#f0c04a", 1, 0.16], titan: ["Titanyum", "#9b948c", 1, 0.4],
  gloss: ["Boya, parlak", "#c8102e", 0, 0.25, { coat: 1, free: 1 }], paint: ["Boya, mat", "#3d6db5", 0, 0.7, { free: 1 }], plastic: ["Plastik, parlak", "#e8e8e8", 0, 0.3, { free: 1 }], matte: ["Plastik, mat", "#2b2d31", 0, 0.6, { free: 1 }], rubber: ["Lastik", "#17181a", 0, 0.92], wood: ["Ahşap", "#b07a45", 0, 0.6, { grain: "wood" }], ceramic: ["Seramik", "#f4f2ec", 0, 0.12, { coat: 1, free: 1 }], glass: ["Cam", "#e6f4f1", 0, 0.03, { clear: 0.92, free: 1 }], acrylic: ["Akrilik, renkli", "#ff7a1a", 0, 0.08, { clear: 0.7, free: 1 }],
};
// The look that suits a material when none was chosen
const OF = { "Çelik": "steel", "Paslanmaz çelik": "brushed", "Dökme demir": "cast", "Alüminyum": "alu", "Pirinç": "brass", "Bakır": "copper", "Titanyum": "titan", "POM": "plastic", "Naylon (PA)": "plastic", "ABS": "matte", "PLA": "matte" };
export const SCENES = { studio: ["Stüdyo, açık", "#f4f5f7", "#c9ced6"], white: ["Beyaz", "#ffffff", "#ffffff"], warm: ["Sıcak", "#f6ede1", "#d8c4ab"], sky: ["Gökyüzü", "#dbe9f7", "#8fb4d9"], dark: ["Koyu", "#2a2f3a", "#0d1017"] };
export const SCENE = { bg: "studio", floor: 1, shadow: 1, light: 1, az: -50, el: 45 };
export const sceneOf = (doc) => ({ ...SCENE, ...doc.scene });

const fill = (q) => { const L = LOOKS[q?.k]; return L && { k: q.k, name: L[0], color: (L[4]?.free && q.color) || L[1], metal: L[2], rough: L[3], ...L[4] }; };
// The look of a computed body, also inside a component; `guess` takes that of its material when none was chosen
export function lookOfBody(doc, id, guess) {
  const at = (d, rest) => {
    const head = rest.split("/")[0], got = fill(d.looks?.[rest]) || fill(d.looks?.[head]);
    if (got) return got;
    const f = (d.features || []).find((x) => x.id === head), part = f?.type === "component" && doc.parts?.[f.params.part];
    if (!part) return guess ? fill({ k: OF[doc.mats?.[rest]] }) : null;
    if (rest.includes("/")) return at(part, rest.slice(head.length + 1));
    // A part of one body goes by the name of its component alone
    for (let i = part.features.length - 1; i >= 0; i--) { const q = !part.features[i].suppressed && at(part, part.features[i].id); if (q) return q; }
    return null;
  };
  return at(doc, id) || null;
}
export const setLook = (ids, q) => commit((d) => { const looks = { ...d.looks }; for (const id of ids) { if (q) looks[id] = q; else delete looks[id]; } return { ...d, looks }; });
export const setScene = (q) => commit((d) => ({ ...d, scene: { ...d.scene, ...q } }));
// The bodies that a click on a look goes to: what is chosen in the model, or the only body
export function lookTargets(s = getState()) {
  const own = s.owners || {}, whole = (id) => id && (s.doc.features.some((f) => f.id === id.split("/")[0] && f.type === "component") ? id.split("/")[0] : id), ids = [...new Set([...s.pick3d.map((q) => q.body), s.selectedBody, own[s.selectedFeature] || s.selectedFeature].filter(Boolean).map(whole))];
  const known = ids.filter((id) => s.bodies.some((b) => b.id === id || b.id.startsWith(`${id}/`)) || s.doc.features.some((f) => f.id === id && f.type === "mesh"));
  return known.length ? known : s.bodies.length === 1 ? [s.bodies[0].id] : [];
}
