// Tools worked out from the part: the server (backend/cam/reach.py) says how long, how slender and in which holder a cutter has to
// be to get somewhere. Here that becomes a tool of the document or of the library. Pure functions.
import { TOOL_KINDS, mm, toolName } from "./camtools";

export const LONG = 5, SPECIAL = 10, LIMIT = 16, DEEP = 8; // DEEP: a tool longer than this many diameters is only used where neither end of the part offers a shorter one
const has = (v) => +v > 0, near = (a, b) => Math.abs(a - b) < 1e-3;
// How slender a tool is: its neck or cutting length to its diameter, what stands out of the holder to its shank
export const slender = (t) => Math.max(has(t.ln) ? t.ln / t.d : t.k === "drill" ? (t.l || 0) / t.d : 0, has(t.out) ? t.out / (+t.ds || t.d) : 0);
// Whether a tool with known sizes gets where f asks
export const covers = (t, f) => (t.l || 0) >= f.l - 1e-6 && has(t.out) && t.out >= f.out && (+t.hd || 99) <= f.hd + 1e-6 && (t.hl || 0) >= f.hl - 1e-6 && (+t.ds || t.d) <= (f.ds || f.d) + 1e-6 && (!has(f.ln) || (t.ln >= f.ln && t.dn <= f.dn + 1e-6));
// One tool for two places: longer, thinner; the holder goes further away
export const both = (a, b) => ({ ...a, l: Math.max(a.l, b.l), ...(has(a.ln) || has(b.ln) ? { ln: Math.max(a.ln || 0, b.ln || 0), dn: Math.min(a.dn || 1e9, b.dn || 1e9) } : {}), ...(a.ds || b.ds ? { ds: Math.min(a.ds || a.d, b.ds || b.d) } : {}), out: Math.max(a.out, b.out), hd: Math.min(a.hd, b.hd), hl: Math.max(a.hl, b.hl) });
export const allOf = (L) => { const M = L.reduce((a, b) => (a ? both(a, b) : b), null); return M && has(M.ln) && M.ln <= M.l ? { ...M, ln: Math.ceil(M.l) + 1 } : M; };
// Whether it is a common tool, only with its length out of the holder set
export const plain = (k, f) => !has(f.ln) && slender({ k, ...f }) <= (k === "drill" ? 2 * LONG : LONG) + 1e-6 && (!f.ds || near(f.ds, f.d) || f.d < 6);
// 0: a common tool, 1: a long one, 2: one longer than anybody likes. Places of different classes do not share a tool, or the easy ones get the weak one
export const reachOf = (k, f) => (plain(k, f) ? 0 : slender({ k, ...f }) <= (k === "drill" ? 2 : 1) * DEEP ? 1 : 2);
export const made = (k, { left, ld, ...f }) => ({ k, ...f, ...(k === "drill" ? { ang: 118 } : { z: f.d < 3 ? 2 : f.d < 12 ? 3 : 4 }), mat: "carb", made: 1 });
// The same cutter long enough for where it goes: a neck where its shank touches the part, further out of the holder where that does.
// short: {shank, holder} in mm from the server, t with its sizes filled in (camtools.js, holding()). null: it would be too long to hold
export function longer(t, short, rest) {
  const l = +t.l || rest[0][1], hold = rest[rest.length - 1], round = t.k in { flat: 1, ball: 1, bull: 1, taper: 1 }, now = { l: round ? l : Math.ceil(l + (+short.shank || 0)), out: hold[1], hd: 2 * hold[0], hl: hold[2] - hold[1] }, neck = has(short.shank) && round ? Math.ceil(Math.max(l, +t.ln || 0) + short.shank + 1) : +t.ln || 0;
  const q = { ...t, ...now, ...(neck ? { ln: neck, dn: +t.dn || Math.round(t.d * 95) / 100 } : {}), out: Math.ceil(Math.max(now.out + (+short.holder || 0) + (has(short.holder) ? 1 : 0), neck + (has(short.shank) ? 2 : 0))), made: 1 };
  return slender(q) <= LIMIT ? q : null;
}
// Where a small ball end mill would have to be too long: the next one that is stiff enough at that length, or null
export function stouter(t, short, rest) {
  const out = Math.ceil(rest[rest.length - 1][1] + (+short.holder || 0) + 1), d = t.k === "ball" && [3, 4, 5, 6, 8, 10, 12].find((v) => v > t.d && out <= SPECIAL * v);
  return d ? { k: "ball", d, z: t.z || 2, mat: t.mat || "carb", l: 2 * d, out, hd: 2 * rest[rest.length - 1][0], hl: rest[rest.length - 1][2] - rest[rest.length - 1][1], made: 1 } : null;
}
// What to know about a tool the program has worked out, or null
export function caution(t) {
  if (!t?.made) return null;
  if (["groove", "cutoff"].includes(t.k)) return `Özel kalem: ${mm(t.w)} mm genişlikte, ${mm(t.dep)} mm derine iner. Bu derinlikte hazır ya da taşlanmış olarak ısmarlayın`;
  if (t.k === "tid" && t.lead > 10) return `Özel delik barası: Ø${mm(t.d)}, ${mm(t.out)} mm dışarıda, 55° uç ${mm(90 + t.lead)}° yaklaşma açısıyla. Kavisli dibi eksene kadar tornalar; hazır bulunur ya da yaptırılır`;
  if (t.k === "tid") return `Özel ince delik barası: Ø${mm(t.d)}, ${mm(t.out)} mm dışarıda. Karbür mini bara olarak bulunur ya da yaptırılır`;
  const q = Math.round(slender(t) * 10) / 10, drill = t.k === "drill", L = drill ? 2 * LONG : LONG, S = drill ? 2 * SPECIAL : SPECIAL;
  return q > S ? `Özel takım: boyu çapının ${mm(q)} katı, kırılma riski yüksek. Üreticiye sorun; kesme değerleri düşürüldü` : q > L ? `Uzun takım: boyu çapının ${mm(q)} katı. Katalogda uzun boyunlu olarak arayın; kesme değerleri düşürüldü` : null;
}
// Less depth and feed for a slender tool: it bends with the cube of its length
export const softer = (t) => { const q = t?.made ? slender(t) : 0, L = t?.k === "drill" ? 2 * LONG : LONG; return q > L ? { ap: Math.max(0.15, (L / q) ** 1.5), f: Math.max(0.4, (L / q) ** 0.5) } : null; };
// Why nothing gets to a place
export function unreached(r) {
  const f = r.fit, what = r.k === "hole" ? `Ø${mm(r.d)} delik` : r.k === "window" ? `${mm(r.room)} mm genişlikte boydan boya açıklık` : `Z ${mm(r.z)} tabanlı ${r.k === "pocket" ? "cep" : "basamak"}`;
  if (f.why === "dar") return r.k === "hole" ? `${what}: üstünde yer yok, bu yönden matkap girmiyor. Karşı yönden delin ya da deliğin yerini değiştirin` : `${what}: boşluk yalnızca ${mm(f.room)} mm, buraya freze girmiyor. Dalma erozyonla işleyin veya tasarımda boşluğu genişletin`;
  return `${what}: ${mm(f.h)} mm derinlikte takım Ø${mm(f.d)} olabiliyor ve boyu çapının ${mm(f.ld)} katı çıkıyor; böyle bir takım yapılamaz. ${r.k === "hole" ? "Namlu matkabıyla ya da erozyonla delin; karşı uç daha yakınsa oradan delin" : "Parçayı başka yönden bağlayın, erozyonla işleyin veya tasarımda burayı açın"}`;
}
export const farText = (r) => `Ø${mm(r.d)} delik: karşı duvardaki devamına bu yönden uzanılamıyor. İkinci bağlamada karşı yönden delin`;
export const isMade = (t) => !!t.made && (!TOOL_KINDS[t.k]?.turn || ["tid", "groove", "cutoff"].includes(t.k));
export const sameMade = (a, b) => a.k === b.k && toolName(a) === toolName(b) && ["d", "w", "dep", "lead", "l", "dn", "ln", "ds", "out", "hd", "hl"].every((f) => (a[f] ?? null) === (b[f] ?? null));
