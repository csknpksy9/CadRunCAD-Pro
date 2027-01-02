// Standard parts told from their file names: sections, tubes, round bars and ball bearings whose files did not come along with an assembly.
// What stands in the name is sure; where the part lies in its own axes is not in it, so that is a choice with a usual start value.
import { FAMILIES, familyOf, readSize, ready, sizesOf } from "./profiles";
import { BEARINGS } from "./machtables";
import { MODELS, arc, circle, line, maker } from "./machmodel";
import { under } from "./machparts";

// Standards that say what a part is
const STD = { BOX: [10219, 10210, 10305, 10799, 657, 59410, 59411], CHS: [10220, 10216, 10217, 10255, 2448, 2458, 2440, 2391, 1127, 4200], RD: [10060, 1013, 1035, 668, 671, 10278], FLAT: [10058, 1017, 174], SQ: [10059, 1014, 178], L: [10056, 1028, 1029] };
const WORDS = {
  CHS: /(^|[^\p{L}])(boru|pipe|rohr|tube|tubo|tuyau|round tube|chs)(?![\p{L}])/iu, BOX: /(^|[^\p{L}])(kutu( profil)?|shs|rhs|hss|(square|rectangular|rect|box) (tube|pipe|section|profile)|vierkantrohr|rechteckrohr|kare profil|dikdörtgen profil)(?![\p{L}])/iu,
  RD: /(^|[^\p{L}])(mil|shaft|rod|round( bar)?|rundstahl|rundstange|welle|stange|yuvarlak|çubuk|cubuk|transmisyon)(?![\p{L}])/iu, FLAT: /(^|[^\p{L}])(lama|flat( bar)?|flachstahl)(?![\p{L}])/iu, SQ: /(^|[^\p{L}])(kare (dolu|çubuk)|square bar|vierkantstahl)(?![\p{L}])/iu,
  L: /(^|[^\p{L}])(köşebent|kosebent|angle|winkel(stahl)?)(?![\p{L}])/iu, ROLLER: /(^|[^\p{L}])(skf|fag|nsk|ntn|nachi|koyo|ina|snr|timken|bearing|rulman|kugellager|lager|roulement|rodamiento|cuscinetto|bs ?290|din ?62[58]|iso ?15)(?![\p{L}])/iu,
};
const num = (s) => +s.replace(",", ".");
const N = "\\d+(?:[.,]\\d+)?", GROUP = new RegExp(`${N}(?:\\s*[x×*]\\s*${N})+`, "i");
const PIPES = new Set(sizesOf("CHS").map((s) => +s.split("x")[0]));

// Angular contact bearings of a series have the sizes of the deep groove ones: 72 as 62
export function bearingNamed(code) {
  const m = /^(6|7)([0-3]\d\d)$/.exec(code), b = m && BEARINGS.find((q) => q.name === `6${m[2]}`);
  return b ? { ...b, name: code } : null;
}
// A name → { k, s, L }, { k: "BRG", s } or null where it does not say enough. L: null where the name has no length
export function readName(raw) {
  const name = String(raw).normalize("NFC").replace(/\b((?:ISO|DIN|EN|BS) ?\d{2,5})_(\d{1,2})(?!\d)/gi, "$1-$2").replace(/_/g, " ").replace(/\s+/g, " ").trim();
  const code = /(?:^|[^\d.,])((?:6|7)[0-3]\d\d)(?=$|[^\d.,x×]|[.,]\D)/i.exec(name.replace(/\b(?:BS|DIN|ISO|EN|TS)(?: (?:EN|ISO))* ?\d+(?:-\d+)*(?::\d{4})?/gi, "#"))?.[1];
  if (code && (WORDS.ROLLER.test(name) || new RegExp(`^${code}(?:$|[ -]?(?:2?RS|ZZ?|2Z|DDU|LLU|BEP|B\\b|C3))`, "i").test(name))) return bearingNamed(code) && { k: "BRG", s: code };
  const rolled = /(?:^|[^\p{L}])(IPE|HEA|HEB|HEM|UPN|UPE) ?(\d{2,4})(?!\d|[.,]\d)/iu.exec(name);
  const stds = []; let rest = name.replace(/\b(?:BS|DIN|ISO|EN|TS|AS|JIS|NF|UNI|GOST)(?:[ /-](?:EN|ISO))* ?(\d{2,5})(?:-\d{1,2}(?![\d.,x×]))?(?::\d{4})?/gi, (_, n) => { stds.push(+n); return " # "; });
  // the length: said as such, or the last number that stands by itself
  const lengthIn = (text) => { const said = new RegExp(`(?:^|[^\\p{L}])(?:L|boy|length|länge) ?[=:] ?(${N})`, "iu").exec(text); if (said) return num(said[1]); const all = [...text.matchAll(new RegExp(`(?<![\\d.,\\p{L}])(${N})(?= ?(?:mm)?(?:$|[^\\d.,\\p{L}]))`, "giu"))]; return all.length ? num(all[all.length - 1][1]) : null; };
  const done = (k, s, L) => { const size = readSize(k, s); return size ? { k, s: size, L: L > 0 ? L : null } : null; };
  if (rolled) return done(rolled[1].toUpperCase(), rolled[2], lengthIn(name.slice(rolled.index + rolled[0].length)));
  const by = (k) => WORDS[k].test(rest) || stds.some((n) => STD[k].includes(n)), g = GROUP.exec(rest), v = g ? g[0].split(/[x×*]/i).map((q) => num(q.trim())) : [], after = g ? rest.slice(g.index + g[0].length) : "";
  const cut = (n) => (v.length > n ? v[n] : lengthIn(after));
  const isL = by("L") || (g && /(?:^|[^\p{L}])L ?$/iu.test(rest.slice(0, g.index)));
  if (isL) return v.length < 3 ? null : done("L", v.slice(0, 3).join("x"), cut(3));
  const box = by("BOX"), pipe = by("CHS"), tube = box || pipe;
  if (v.length >= 2 && !by("FLAT") && !by("RD") && !by("SQ")) {
    const thin = (t, ...o) => 4 * t <= Math.min(...o);
    // three numbers and a length: a box where the third is a wall
    if (v.length >= 3 && thin(v[2], v[0], v[1]) && (tube ? !(pipe && !box && v[2] > 20) : cut(3))) return done(v[0] === v[1] ? "SHS" : "RHS", v.slice(0, 3).join("x"), cut(3));
    if (tube && thin(v[1], v[0])) return PIPES.has(v[0]) || (pipe && !box) ? done("CHS", v.slice(0, 2).join("x"), cut(2)) : done("SHS", v.slice(0, 2).join("x"), cut(2));
    if (v.length === 2 && PIPES.has(v[0]) && thin(v[1], v[0]) && cut(2)) return done("CHS", v.join("x"), cut(2));
    return null;
  }
  if (by("FLAT")) return v.length < 2 ? null : done("FLAT", v.slice(0, 2).join("x"), cut(2));
  for (const k of ["SQ", "RD"]) if (by(k)) {
    if (v.length) return done(k, `${v[0]}`, v.length > 1 ? v[1] : lengthIn(after));
    const all = [...rest.matchAll(new RegExp(`(?<![\\d.,])(?:[ØøΦφ⌀]|\\bd ?=? ?)?(${N})`, "giu"))].map((m) => num(m[1]));
    return all.length === 1 || all.length === 2 ? done(k, `${all[0]}`, all[1]) : null;
  }
  return null;
}

// ---------- the list ----------
export const KINDS = [...FAMILIES.filter((f) => f.k !== "SIGMA").map((f) => [f.k, f.l]), ["BRG", "Bilyalı rulman"]];
export const sizeOf = (k, s) => (k === "BRG" ? (bearingNamed(String(s).trim()) ? String(s).trim() : null) : readSize(k, s));
export const needsLength = (k) => k !== "BRG";
export const formOf = (k) => (k === "BRG" ? "Örneğin 6205" : familyOf(k)?.form || "Listeden");
// Missing parts of a closed-up document: [{ key, file, n, ...what the name says }], first the ones that it says something about
export function missingParts(doc) {
  const M = new Map();
  for (const [at, L] of [[null, doc.gaps], ...Object.entries(doc.parts || {}).map(([id, p]) => [id, p.gaps])]) for (const g of L || []) {
    const key = `${g.file}|${g.config || ""}`; if (!M.has(key)) M.set(key, { key, file: g.file, config: g.config, at: [] }); M.get(key).at.push(at);
  }
  return [...M.values()].map(({ at, ...q }) => { const own = readName(q.file), more = own && !own.L && needsLength(own.k) && q.config ? readName(`${q.file} - ${q.config}`) : null, got = more?.L ? more : own || (q.config ? readName(q.config) : null); return { ...q, n: at.length, got }; });
}
// The axis of the length in the part's own file; most programs draw a section on the ground plane and pull it up
export const AXES = { x: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0], y: [0, 0, 1, 0, 1, 0, 0, 0, 0, 1, 0, 0], z: [0, 1, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0] };
export const seat = (m, { axis = "z", mid = false, k, s, L }) => { const long = k === "BRG" ? bearingNamed(s).B : L, R = under(m, AXES[axis]); return mid ? under(R, [1, 0, 0, -long / 2, 0, 1, 0, 0, 0, 0, 1, 0]) : R; };
// The features of one part, lying along its X
export function guessFeatures({ k, s, L }, uid) {
  const ids = {}, ref = (role) => (ids[role] ||= uid("f")), m = maker(ref);
  if (k === "BRG") m.L.push(...MODELS.bearing(null, { out: bearingNamed(s) }, [0, 0, 0], ref).L);
  else {
    const [a, b] = k === "L" ? s.split("x").map(Number) : [0, 0], go = ([x, y]) => [x + b / 2, y + a / 2]; // an angle has its corner on the axis
    const ents = ready(k, s).map((c) => (c.t === "arc" ? arc(c.id, go(c.c), c.r, c.a0, c.a1) : c.t === "circle" ? circle(c.id, go(c.c), c.r) : line(c.id, go(c.p1), go(c.p2))));
    m.add("body", "extrude", `${k} ${s}`, { sketch: m.sketch("sk", "Kesit", { std: "YZ", d: 0 }, ents), op: "new", h: L });
  }
  return m.L.map(({ role, ...f }) => ({ id: ref(role), ...f, suppressed: false }));
}
