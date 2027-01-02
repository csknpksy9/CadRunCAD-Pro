// The table of general tolerances on a sheet: rows of { g: group, n: what it is for, v: value }, all of them free for the person to change.
// A value that begins with a sign of geometry ("⌓ 0,4 A B C") is shown as a tolerance frame, one with Ra or Rz as the surface sign.
// The start values come from the classes of ISO 2768-1; those for geometry and surfaces are a proposal. Pure functions.
const SIZES = ["0,5 – 3", "3 – 6", "6 – 30", "30 – 120", "120 – 400", "400 – 1000", "1000 – 2000", "2000 – 4000"];
const LINEAR = { f: [0.05, 0.05, 0.1, 0.15, 0.2, 0.3, 0.5, null], m: [0.1, 0.1, 0.2, 0.3, 0.5, 0.8, 1.2, 2], c: [0.2, 0.3, 0.5, 0.8, 1.2, 2, 3, 4], v: [null, 0.5, 1, 1.5, 2.5, 4, 6, 8] };
const EDGES = { f: [0.2, 0.5, 1], m: [0.2, 0.5, 1], c: [0.4, 1, 2], v: [0.4, 1, 2] };
const ANGLES = { f: ["1°", "0°30'", "0°20'", "0°10'", "0°5'"], m: ["1°", "0°30'", "0°20'", "0°10'", "0°5'"], c: ["1°30'", "1°", "0°30'", "0°15'", "0°10'"], v: ["3°", "2°", "1°", "0°30'", "0°20'"] };
const FORM = { f: ["0,2", "0,1", "Ra 1,6"], m: ["0,5", "0,2", "Ra 3,2"], c: ["1", "0,5", "Ra 6,3"], v: ["2", "1", "Ra 12,5"] };
export const CLASSES = [["f", "f (hassas)"], ["m", "m (orta)"], ["c", "c (kaba)"], ["v", "v (çok kaba)"]];
const pm = (v) => `±${String(v).replace(".", ",")}`;

// The rows a new table starts with. cls: class of ISO 2768-1, top: the longest size of the part, letters: datums of the sheet
export function startRows(cls = "m", top = 400, letters = ["A", "B", "C"], say = (s) => s) {
  const L = LINEAR[cls], ends = [3, 6, 30, 120, 400, 1000, 2000, 4000], upTo = Math.max(3, ends.findIndex((e) => e >= top) < 0 ? 7 : ends.findIndex((e) => e >= top)), [wide, close, ra] = FORM[cls], d = letters.length ? ` ${letters.join(" ")}` : "";
  const [lin, rad, angle, rough, form] = ["Doğrusal ölçüler", "Radyus ve pah", "Açısal ölçüler (kısa kenar)", "Yüzey pürüzlülüğü", "Geometrik toleranslar"].map(say);
  return [
    ...SIZES.slice(0, upTo + 1).flatMap((n, i) => (L[i] == null ? [] : [{ g: lin, n, v: pm(L[i]) }])),
    ...["0,5 – 3", "3 – 6", "> 6"].map((n, i) => ({ g: rad, n, v: pm(EDGES[cls][i]) })),
    ...["≤ 10", "10 – 50", "50 – 120", "120 – 400", "> 400"].slice(0, upTo < 4 ? 3 : upTo < 5 ? 4 : 5).map((n, i) => ({ g: angle, n, v: `±${ANGLES[cls][i]}` })),
    { g: rough, n: "", v: ra },
    ...[["Dış ve oturma yüzeyleri", `⌓ ${close}${d}`], ["Flanş ve kaburga yüzeyleri", `⌓ ${wide}${d}`], ["Kenar kesimi", `⌓ ${wide}${d}`], ["Delik konumu", `⌖ Ø${close}${d}`], ["Diğer bütün yüzeyler", `⌓ ${wide}${d}`]].map(([n, v]) => ({ g: form, n: say(n), v })),
  ];
}
const SIGNS = "⏤⏥○⌭⌒⌓∥⊥∠⌖◎⌯↗⌰";
// What a value says: { frame: [{ c, v, d }] }, { rough } or { text }
export function valueOf(v) {
  const s = String(v ?? "").trim();
  if (s && SIGNS.includes(s[0])) { const [t, ...d] = s.slice(1).trim().replace(/^(S?Ø)\s+/, "$1").split(/[\s|]+/).filter(Boolean); if (t) return { frame: [{ c: s[0], v: t, d }] }; }
  return /^R[a-z]{1,2}\s*[\d.,]+/.test(s) ? { rough: s } : { text: s };
}

// ---------- what the next table begins with ----------
const KEY = "ocad.gentol";
export const keptTable = () => { try { const t = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(t?.rows) ? t : null; } catch { return null; } };
export const keepTable = (t) => { try { localStorage.setItem(KEY, JSON.stringify(t)); return true; } catch { return false; } };
