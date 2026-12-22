// Lettering metrics of osifont (ISO 3098 style). Text height everywhere means capital height, as ISO 3098 defines it.
export const FONT = "osifont";
export const CAP = 1510 / 2048; // capital height / font size
const W = { " ": 0.59, "!": 0.3, '"': 0.53, "#": 0.83, $: 0.63, "%": 1.04, "&": 0.83, "'": 0.28, "(": 0.35, ")": 0.35, ",": 0.32, ".": 0.27, "/": 0.67, 1: 0.46, 3: 0.65, 4: 0.7, 5: 0.67, 6: 0.67, 7: 0.65, 8: 0.7, 9: 0.68, ":": 0.3, ";": 0.35, "@": 1.1, A: 0.83, B: 0.79, C: 0.66, D: 0.8, E: 0.66, F: 0.66, G: 0.79, H: 0.8, I: 0.3, J: 0.56, K: 0.76, L: 0.67, M: 0.9, N: 0.8, O: 0.8, P: 0.76, Q: 0.81, R: 0.76, S: 0.73, T: 0.73, U: 0.8, V: 0.83, W: 1.03, X: 0.84, Y: 0.83, Z: 0.73, "[": 0.36, "]": 0.36, a: 0.65, b: 0.68, c: 0.55, d: 0.68, e: 0.67, f: 0.6, g: 0.68, h: 0.68, i: 0.3, j: 0.3, k: 0.67, l: 0.36, m: 0.87, n: 0.67, o: 0.67, p: 0.69, q: 0.69, r: 0.55, t: 0.47, u: 0.67, w: 0.83, "|": 0.3, İ: 0.3, ı: 0.3, Ç: 0.66, ç: 0.55, Ğ: 0.79, ğ: 0.68, Ö: 0.8, ö: 0.67, Ş: 0.73, Ü: 0.8, ü: 0.67, Ø: 0.80, "°": 0.53, "Ⓔ": 1.56, "Ⓜ": 1.55, "Ⓛ": 1.55, "Ⓟ": 1.55, "Ⓕ": 1.55, "Ⓤ": 1.55, "Ⓣ": 1.55, "⌭": 1.22, "⌖": 1.13, "◎": 1.22, "⌰": 1.38, "↗": 0.61, "⏤": 1.1, "⏥": 1.35, "○": 1.13, "∥": 0.43, "⊥": 1.2, "∠": 1.26, "⌯": 1.22, "⌓": 1.36, "⌒": 1.14, "±": 0.63, "×": 0.63, "·": 0.3, "²": 0.44, "³": 0.45, "µ": 0.74, "–": 0.68, "⌀": 0.91 };
// Lettering fonts a text style can use; the caps ratio makes the text height the capital height for each of them.
export const FONTS = { osifont: { label: "osifont (ISO 3098)", cap: CAP }, "Liberation Sans": { label: "Liberation Sans (Arial ile aynı ölçüler)", cap: 1409 / 2048 }, "Liberation Serif": { label: "Liberation Serif (Times ile aynı ölçüler)", cap: 1341 / 2048 } };
let ruler = null;
export function styledWidth(s, h, { font = FONT, wf = 1 } = {}) {
  if (font === FONT || typeof document === "undefined") return textWidth(s, h) * wf;
  ruler = ruler || document.createElement("canvas").getContext("2d");
  if (!ruler) return textWidth(s, h) * wf;
  ruler.font = `100px "${font}"`;
  return ((Math.max(...String(s).split("\n").map((l) => ruler.measureText(l).width)) / 100) * h * wf) / (FONTS[font]?.cap || CAP);
}
export const textWidth = (s, h) => Math.max(...String(s).split("\n").map((l) => [...l].reduce((n, c) => n + (W[c] ?? 0.63), 0))) * h;
