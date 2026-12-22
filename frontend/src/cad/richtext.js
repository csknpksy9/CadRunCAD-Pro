// Paragraph text with formatting inside it. The text holds the same codes as an AutoCAD MTEXT, so nothing is lost in DXF and DWG:
// \L \l underline, \O \o overline, \K \k strike, \H2x; height, \W0.8; width, \Q15; slant, \C1; or \c255; colour,
// \fArial|b1|i1; font, \S1/2; stacked, {…} limits a change, \\ \{ \} the characters themselves.
import { styledWidth, FONT } from "./font";

const ACI = { 1: "#ff0000", 2: "#ffff00", 3: "#00ff00", 4: "#00ffff", 5: "#0000ff", 6: "#ff00ff", 7: "#ffffff", 8: "#808080", 9: "#c0c0c0", 30: "#ff7f00" };
export const RICH_COLORS = [[1, "Kırmızı"], [30, "Turuncu"], [2, "Sarı"], [3, "Yeşil"], [4, "Camgöbeği"], [5, "Mavi"], [6, "Eflatun"], [8, "Gri"]];
const FAMILY = [[/iso|osifont/i, FONT], [/arial|helvet|calibri|verdana|tahoma|segoe|liberation sans/i, "Liberation Sans"], [/times|serif|georgia|cambria|garamond/i, "Liberation Serif"]];
const hex = (n) => `#${[n & 255, (n >> 8) & 255, (n >> 16) & 255].map((x) => x.toString(16).padStart(2, "0")).join("")}`; // \c holds blue, green, red
export const escapeRich = (s) => String(s).replace(/[\\{}]/g, (c) => `\\${c}`);

// → list of { t: "word" | "space" | "break" | "stack", ... } each with its formatting
export function parseRich(src) {
  const s = String(src), out = [];
  let f = { h: 1, wf: 1, ob: 0 }, stack = [], word = "";
  const flush = () => { if (word) out.push({ t: "word", s: word, f }); word = ""; }, set = (p) => { flush(); f = { ...f, ...p }; };
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (c === "{") { flush(); stack.push(f); continue; }
    if (c === "}") { flush(); f = stack.pop() || f; continue; }
    if (c === "\n") { flush(); out.push({ t: "break", f }); continue; }
    if (c === " " || c === "\t") { flush(); out.push({ t: "space", s: c === " " ? " " : "    ", f }); continue; }
    if (c !== "\\") { word += c; continue; }
    const k = s[++i];
    if (k === undefined) { word += "\\"; break; }
    if ("\\{}".includes(k)) { word += k; continue; }
    if (k === "~") { word += "\u00a0"; continue; }
    if (k === "P" || k === "X" || k === "N") { flush(); out.push({ t: "break", f }); continue; }
    if ("LlOoKk".includes(k)) { set({ [{ L: "under", O: "over", K: "strike" }[k.toUpperCase()]]: k !== k.toLowerCase() }); continue; }
    if (k === "U" && s[i + 1] === "+") { const m = s.slice(i + 2, i + 6); if (/^[0-9a-f]{4}$/i.test(m)) { word += String.fromCharCode(parseInt(m, 16)); i += 5; continue; } }
    if ("HWQTACcfFSp".includes(k)) {
      let e = i + 1, arg = "";
      for (; e < s.length && s[e] !== ";"; e++) { if (k === "S" && s[e] === "\\" && e + 1 < s.length) e++; arg += s[e]; }
      i = e;
      const n = parseFloat(arg.replace(",", "."));
      if (k === "H" && n > 0) set(/x\s*$/i.test(arg) ? { h: f.h * n } : { abs: n, h: 1 });
      else if (k === "W" && n > 0) set({ wf: n });
      else if (k === "Q" && isFinite(n)) set({ ob: (n * Math.PI) / 180 });
      else if (k === "C") set({ color: ACI[n] });
      else if (k === "c" && isFinite(n)) set({ color: hex(n) });
      else if (k === "f" || k === "F") { const [name, ...o] = arg.split("|"), fam = FAMILY.find(([r]) => r.test(name)); set({ font: fam ? fam[1] : name ? undefined : f.font, bold: o.includes("b1"), italic: o.includes("i1") }); }
      else if (k === "S") { flush(); const m = arg.match(/^([^]*?)([/^#])([^]*)$/); m ? out.push({ t: "stack", a: m[1].trim(), kind: m[2], b: m[3].trim(), f }) : (word += arg); }
      continue;
    }
    word += c + k; // not a code we know: shown as typed
  }
  flush();
  return out;
}
export const plainRich = (s) => parseRich(s).map((x) => (x.t === "break" ? "\n" : x.t === "stack" ? `${x.a}${x.kind === "^" ? " " : "/"}${x.b}` : x.s)).join("");

export const richFonts = (s) => parseRich(s).map((x) => x.f.font).filter(Boolean);

// Places everything on lines: runs { s, x, y, h, font, wf, ob, bold, color } and strokes { x0, y0, x1, y1, w }, y downwards from the first baseline.
export function layoutRich(text, h, wrap, align = "left", st = {}, k = 1) {
  const lines = [[]], size = (f) => (f.abs ? f.abs * k : h) * f.h, look = (f) => ({ font: f.font || st.font || FONT, wf: (st.wf || 1) * f.wf });
  const SLANT = Math.tan((15 * Math.PI) / 180);
  let atoms = [];
  const width = (l) => l.reduce((w, a) => w + a.w, 0), trim = (l) => { let n = l.length; while (n && l[n - 1].t === "space") n--; return l.slice(0, n); };
  // text that is not parted by a space stays together
  const put = () => { if (!atoms.length) return; const l = lines[lines.length - 1]; if (wrap && trim(l).length && width(l) + width(atoms) > wrap + 1e-9) lines.push([]); lines[lines.length - 1].push(...atoms); atoms = []; };
  for (const x of parseRich(text)) {
    const H = size(x.f);
    if (x.t === "break") { put(); lines.push([]); lines[lines.length - 1].h = H; continue; }
    if (x.t === "stack") { const q = H * 0.7, o = look(x.f), wa = styledWidth(x.a || " ", q, o), wb = styledWidth(x.b || " ", q, o); atoms.push({ ...x, H, q, wa, wb, w: (x.kind === "#" ? wa + wb + q * 0.5 : Math.max(wa, wb)) + H * 0.15 }); continue; }
    const a = { ...x, H, w: styledWidth(x.s, H, look(x.f)) + (x.f.bold ? H * 0.04 : 0) };
    if (x.t === "space") { put(); lines[lines.length - 1].push(a); } else atoms.push(a);
  }
  put();
  const runs = [], strokes = [], W = Math.max(0, ...lines.map((l) => width(trim(l))));
  let y = 0, low = 0;
  lines.forEach((raw, i) => {
    const l = trim(raw), w = width(l), tall = Math.max(...l.map((a) => (a.t === "stack" ? a.H * 1.25 : a.H)), l.length ? 0 : raw.h || h);
    if (i) y += tall * 1.4;
    low = y;
    let x = { center: -w / 2, right: -w }[align] || 0;
    for (const a of l) {
      const f = a.f, base = { ...look(f), ob: (st.ob || 0) + f.ob + (f.italic ? Math.atan(SLANT) : 0), bold: f.bold, color: f.color };
      if (a.t === "stack") {
        const { q, wa, wb } = a, m = Math.max(wa, wb);
        if (a.kind === "#") { runs.push({ s: a.a, x, y: y - a.H * 0.45, h: q, ...base }, { s: a.b, x: x + wa + q * 0.5, y: y + a.H * 0.1, h: q, ...base }); strokes.push({ x0: x + wa - q * 0.1, y0: y + a.H * 0.1, x1: x + wa + q * 0.55, y1: y - a.H, w: a.H * 0.08, color: f.color }); }
        else {
          runs.push({ s: a.a, x: x + (a.kind === "/" ? (m - wa) / 2 : 0), y: y - a.H * 0.65, h: q, ...base }, { s: a.b, x: x + (a.kind === "/" ? (m - wb) / 2 : 0), y: y + a.H * 0.35, h: q, ...base });
          if (a.kind === "/") strokes.push({ x0: x, y0: y - a.H * 0.5, x1: x + m, y1: y - a.H * 0.5, w: a.H * 0.08, color: f.color });
        }
        low = Math.max(low, y + a.H * 0.35);
      } else if (a.t === "word") runs.push({ s: a.s, x, y, h: a.H, ...base });
      for (const [on, dy] of [[f.under, 0.25], [f.over, -1.2], [f.strike, -0.45]]) if (on) strokes.push({ x0: x, y0: y + a.H * dy, x1: x + a.w, y1: y + a.H * dy, w: a.H * 0.08, color: f.color });
      x += a.w;
    }
  });
  return { runs, strokes, w: W, low, top: Math.max(h, ...lines[0].map((a) => a.H * (a.t === "stack" ? 1.35 : a.f.over ? 1.25 : 1))), rows: lines.length };
}
