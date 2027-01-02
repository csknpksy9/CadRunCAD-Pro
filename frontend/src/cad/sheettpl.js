// Sheet formats of the person's own: frame, title block and the places of its values, taken from a SolidWorks sheet format.
// They stay on this computer (localStorage); a drawing that uses one carries it along, so that it opens elsewhere too.
// { id, name, W, H, frame, tb: { x, y, w, h }, lines: [[width, dashed, x, y, x, y, ...]], rings: [[width, x, y, r]], fills, texts, slots, fields }, paper mm, y down
import { FONT, CAP, textWidth } from "./font";
import { STANDARD_SHEETS } from "./stdsheets";
import { tr } from "@/i18n";

const KEY = "ocad.sheets";
// What the line thicknesses of SolidWorks measure when nobody changed them
const WIDTHS = [0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2];
const r2 = (v) => Math.round(v * 100) / 100;

// ---------- the list on this computer ----------
export const sheetTemplates = () => { try { const L = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(L) ? L : []; } catch { return []; } };
// by its id, one that comes with the program or one of the person's own
export const sheetById = (id) => [...STANDARD_SHEETS, ...sheetTemplates()].find((t) => t.id === id);
export function keepSheets(L) { try { localStorage.setItem(KEY, JSON.stringify(L)); return true; } catch { return false; } }
// Adds templates; one of the same name gives way to the new one
export function addSheets(more) {
  const names = new Set(more.map((t) => t.name));
  return keepSheets([...sheetTemplates().filter((t) => !names.has(t.name)), ...more].sort((a, b) => a.name.localeCompare(b.name, "tr", { numeric: true })));
}
export const dropSheet = (id) => keepSheets(sheetTemplates().filter((t) => t.id !== id));
export const renameSheet = (id, name) => keepSheets(sheetTemplates().map((t) => (t.id === id ? { ...t, name } : t)));

// ---------- linked values ----------
const plain = (s) => s.toLocaleLowerCase("tr").replace(/[çğıöşü]/g, (c) => "cgiosu"["çğıöşü".indexOf(c)]).replace(/i̇/g, "i").replace(/[^a-z0-9]+/g, "");
// Property names as they are met in sheet formats, Turkish, English and German → the value of the title block here
const KNOWN = {
  title: ["tanim", "parcaadi", "baslik", "ad", "description", "title", "swtitle", "benennung", "bezeichnung"],
  number: ["parcano", "parcanumarasi", "resimno", "cizimno", "belgeno", "number", "partno", "partnumber", "drawingno", "dwgno", "swfilename", "zeichnungsnummer", "teilenummer"],
  material: ["malzeme", "material", "swmaterial", "werkstoff"], mass: ["agirlik", "kutle", "weight", "mass", "swmass", "gewicht"],
  rev: ["rev", "revizyon", "revision", "revno"], creator: ["tasarim", "tasarlayan", "cizen", "hazirlayan", "drawnby", "designedby", "swauthor", "gezeichnet"],
  approver: ["onay", "onaylayan", "engineeringapproval", "approvedby", "freigabe"], date: ["tarih", "cizimtarihi", "drawndate", "date", "engappdate", "checkeddate", "qaappdate", "mfgappdate", "swshortdate", "swlongdate", "datum"],
  owner: ["companyname", "firma", "firmaadi", "sirket", "company"], dept: ["bolum", "department", "abteilung"], tol: ["geneltolerans", "tolerance", "allgemeintoleranzen"], status: ["durum", "status"], docType: ["belgeturu", "documenttype"],
  scale: ["swsheetscale", "olcek", "scale"], page: ["swcurrentsheet"], pages: ["swtotalsheets"], format: ["swsheetformatsize"],
};
const KEYOF = Object.fromEntries(Object.entries(KNOWN).flatMap(([k, L]) => L.map((n) => [n, k])));
const TOKEN = /\$PRP[A-Z]*:"([^"]*)"/g;
// SolidWorks writes its own names in the language of the program, with the English one behind: SW-Kısa Tarih(Short Date)
const nameOf = (s) => { const own = /^SW-.*\((.+)\)$/.exec(s); return own ? `SW-${own[1]}` : s; };

// The notes of the format → [texts with {key} in them, own fields]
function slotsOf(fields) {
  const names = fields.flatMap((f) => [...f.s.matchAll(TOKEN)].map((m) => nameOf(m[1]))), win = {}, own = new Map();
  // several names for one value: that of the program itself, else the one that was added last
  for (const n of names) { const k = KEYOF[plain(n)]; if (k && !/^SW-/.test(win[k] || "")) win[k] = n; }
  const slots = fields.map((f) => ({ ...f, s: f.s.replace(TOKEN, (_, raw) => {
    const n = nameOf(raw), k = KEYOF[plain(n)];
    if (k) return win[k] === n ? `{${k}}` : "";
    if (/^SW-/.test(n) || !plain(n)) return "";
    const id = `f_${plain(n)}`;
    own.set(id, n);
    return `{${id}}`;
  }) })).filter((f) => f.s.trim());
  return [slots, [...own]];
}

// ---------- reading ----------
const LETTERS = [["A", 279.4, 215.9], ["B", 431.8, 279.4], ["C", 558.8, 431.8], ["D", 863.6, 558.8], ["E", 1117.6, 863.6], ["A4", 297, 210], ["A3", 420, 297], ["A2", 594, 420], ["A1", 841, 594], ["A0", 1189, 841]];
export const formatOf = (W, H) => LETTERS.find(([, a, b]) => Math.abs(Math.max(W, H) - a) < 1 && Math.abs(Math.min(W, H) - b) < 1)?.[0] || `${Math.round(W)}×${Math.round(H)}`;
const mm = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
export const paperName = (sheet) => (sheet.tpl ? formatOf(sheet.tpl.W, sheet.tpl.H) : sheet.paper);
export const sizeText = (t) => `${formatOf(t.W, t.H)} (${mm(t.W)} × ${mm(t.H)} mm)`;

// Where the drawing may stand: inside the largest rectangle whose four sides are drawn
function frameOf(segs, W, H) {
  const near = (a, b) => Math.abs(a - b) < 0.5, hor = segs.filter((s) => near(s[1], s[3]) && Math.abs(s[0] - s[2]) > W * 0.6), ver = segs.filter((s) => near(s[0], s[2]) && Math.abs(s[1] - s[3]) > H * 0.6);
  let best = null;
  for (const a of hor) for (const b of hor) if (b[1] > a[1] + H * 0.5) {
    const x0 = Math.min(a[0], a[2]), x1 = Math.max(a[0], a[2]);
    if (!near(Math.min(b[0], b[2]), x0) || !near(Math.max(b[0], b[2]), x1) || ![x0, x1].every((x) => ver.some((v) => near(v[0], x)))) continue;
    // the innermost one: outer lines hold the zone letters
    if (!best || (x1 - x0) * (b[1] - a[1]) < best.w * best.h) best = { x: x0, y: a[1], w: x1 - x0, h: b[1] - a[1] };
  }
  return best || { x: 10, y: 10, w: W - 20, h: H - 20 };
}
// The title block: what stands in the lower part inside the frame, out to the corner of the frame that it touches
function blockOf(boxes, f) {
  const inside = boxes.filter((b) => b[0] > f.x - 0.5 && b[2] < f.x + f.w + 0.5 && b[1] > f.y + f.h / 2 && b[3] < f.y + f.h + 0.5 && !(b[2] - b[0] > f.w - 1 && b[3] - b[1] < 1) && !(b[0] < f.x + 6 && b[2] - b[0] < 6) && !(b[3] - b[1] > f.h * 0.49));
  if (!inside.length) return { x: f.x + f.w, y: f.y + f.h, w: 0, h: 0 };
  const x = Math.max(f.x, Math.min(...inside.map((b) => b[0]))), y = Math.min(...inside.map((b) => b[1]));
  return { x, y, w: f.x + f.w - x, h: f.y + f.h - y };
}
// The projection that the symbol of the format stands for: rings before the cone mean the third angle
function projectionOf(rings, segs) {
  for (const [, x, y, r] of rings) {
    if (!rings.some(([, a, b, q]) => Math.hypot(a - x, b - y) < 0.1 && q < r * 0.95)) continue;
    const cone = segs.filter((s) => { const h = Math.abs(s[1] - s[3]); return Math.abs(s[0] - s[2]) < 0.05 && h > r * 0.7 && h < r * 2.2 && Math.abs((s[1] + s[3]) / 2 - y) < 0.1 * r && Math.abs(s[0] - x) > r && Math.abs(s[0] - x) < 6 * r; });
    if (cone.length > 1) return cone[0][0] > x ? 3 : 1;
  }
  return undefined;
}

// The unit that the format itself writes beside the mass, as in "WEIGHT (gr):": in the note, or in the words before or above it in its cell
const UNIT = /[([]\s*(kg|gr?)\.?\s*[)\]]/i, unitIn = (s) => { const u = UNIT.exec(s)?.[1]; return u && (/k/i.test(u) ? "kg" : "g"); };
function massUnit(slot, texts) {
  if (!slot.s.includes("{mass}")) return undefined;
  const near = texts.filter((t) => KEYOF[plain(t.s.replace(UNIT, ""))] === "mass" && unitIn(t.s) && t.y < slot.y + 3 && t.y > slot.y - 15 && Math.abs(t.x - slot.x) < 60);
  return unitIn(slot.s) || near.map((t) => [Math.hypot(t.x - slot.x, t.y - slot.y), unitIn(t.s)]).sort((a, b) => a[0] - b[0])[0]?.[1];
}
// "1,2 kg" under a heading that says gram is "1200"; what is not a mass stays as it was typed
export function massIn(text, unit) {
  const m = /^\s*(\d+(?:[.,]\d+)?)\s*(kg|gr?)\.?\s*$/i.exec(text ?? "");
  if (!unit || !m) return text;
  const from = /k/i.test(m[2]) ? 1000 : 1, v = (+m[1].replace(",", ".") * from) / (unit === "kg" ? 1000 : 1);
  return String(+v.toPrecision(6)).replace(".", m[1].includes(".") ? "." : ",");
}

// { W, H, items, fields } from the server, y up → a template
export function fromSLDDRT({ W, H, items, fields }, name) {
  const lines = [], rings = [], fills = [], texts = [], segs = [], boxes = [], Y = (v) => r2(H - v), boxed = (P) => boxes.push([Math.min(...P.map((p) => p[0])), Math.min(...P.map((p) => p[1])), Math.max(...P.map((p) => p[0])), Math.max(...P.map((p) => p[1]))]);
  const line = (e, P) => {
    const w = WIDTHS[e.w] ?? 0.18, dash = e.lt && !/^(continuous|solid)/i.test(e.lt) ? 1 : 0, last = lines[lines.length - 1], n = last?.length;
    boxed(P);
    // lines that go on where the one before ended are one
    if (last && last[0] === w && last[1] === dash && last[n - 2] === P[0][0] && last[n - 1] === P[0][1]) last.push(...P.slice(1).flat());
    else lines.push([w, dash, ...P.flat()]);
  };
  for (const e of items) {
    if (e.t === "line") { const P = e.p.map(([x, y]) => [r2(x), Y(y)]); if (P[0][0] === P[1][0] && P[0][1] === P[1][1]) continue; segs.push(P.flat()); line(e, P); }
    else if (e.t === "circle") { rings.push([WIDTHS[e.w] ?? 0.18, r2(e.c[0]), Y(e.c[1]), r2(e.r)]); boxed([[e.c[0] - e.r, H - e.c[1] - e.r], [e.c[0] + e.r, H - e.c[1] + e.r]]); }
    else if (e.t === "arc") {
      const [a, b] = e.a, way = ((b - a) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI) || 2 * Math.PI, n = Math.max(4, Math.ceil((way * 24) / Math.PI));
      line(e, Array.from({ length: n + 1 }, (_, i) => [r2(e.c[0] + e.r * Math.cos(a + (way * i) / n)), Y(e.c[1] + e.r * Math.sin(a + (way * i) / n))]));
    } else if (e.t === "fill") { const P = e.p.map(([x, y]) => [r2(x), Y(y)]); fills.push(P.flat()); boxed(P); }
    else if (e.t === "text") texts.push({ x: r2(e.p[0]), y: Y(e.p[1]), h: r2(e.h), s: e.s, ...(e.w ? { w: r2(e.w) } : {}), ...(e.turn ? { turn: e.turn } : {}) });
  }
  const upright = segs.filter((s) => Math.abs(s[0] - s[2]) < 0.05 && Math.abs(s[1] - s[3]) >= 4);
  const [found, own] = slotsOf(fields), slots = found.map(({ s, p: [x, top], h, size, at }) => {
    const y = H - top + size, cross = upright.filter((l) => Math.min(l[1], l[3]) < y - 0.2 && Math.max(l[1], l[3]) > y - h + 0.2).map((l) => l[0]);
    const right = Math.min(W, ...cross.filter((q) => q > x + 0.2)) - x, left = x - Math.max(0, ...cross.filter((q) => q < x - 0.2)), room = at === 1 ? 2 * Math.min(left, right) : at === 2 ? left : right;
    return { x: r2(x), y: r2(y), h: r2(h), step: r2(size), at, w: r2(Math.max(2, room - 1)), s };
  });
  for (const q of slots) { const unit = massUnit(q, [...texts, ...slots.filter((o) => !/\{/.test(o.s))]); if (unit) q.unit = unit; }
  const frame = frameOf(segs, W, H), projection = projectionOf(rings, segs);
  return { id: `s${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`, name, W: r2(W), H: r2(H), frame, tb: blockOf(boxes, frame), lines, rings, fills, texts, slots, fields: own, ...(projection ? { projection } : {}) };
}

// ---------- drawing ----------
const held = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
// The values that the template shows, besides those that come by themselves: [key, name of an own field]
export const valuesOf = (tpl) => { const own = new Map(tpl.fields || []); return [...new Set((tpl.std ? ["title", "number"] : []).concat(tpl.slots.flatMap((s) => held(s.s))))].filter((k) => !["scale", "page", "pages", "format"].includes(k)).map((k) => [k, own.get(k)]); };

// What a field shows: the value of the sheet, also an emptied one, else the one its template starts with
export const valueOf = (sheet, k) => sheet[k] ?? (sheet.tpl?.start?.[k] ? tr(sheet.tpl.start[k]) : undefined);

export function drawTemplate(ctx, sheet, scale) {
  const t = sheet.tpl, [page, pages] = String(sheet.sheetNo || "1/1").split("/"), auto = { scale, page: page?.trim(), pages: (pages ?? page)?.trim(), format: formatOf(t.W, t.H) };
  ctx.strokeStyle = "#000000"; ctx.fillStyle = "#000000"; ctx.lineCap = "butt"; ctx.setLineDash([]);
  for (const [w, dash, ...p] of t.lines) { ctx.lineWidth = w; ctx.setLineDash(dash ? [3, 0.6, 0.4, 0.6] : []); ctx.beginPath(); for (let i = 0; i < p.length; i += 2) ctx[i ? "lineTo" : "moveTo"](p[i], p[i + 1]); ctx.stroke(); }
  ctx.setLineDash([]);
  for (const [w, x, y, r] of t.rings) { ctx.lineWidth = w; ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.stroke(); }
  for (const p of t.fills) { ctx.beginPath(); for (let i = 0; i < p.length; i += 2) ctx[i ? "lineTo" : "moveTo"](p[i], p[i + 1]); ctx.closePath(); ctx.fill(); }
  const text = (s, x, y, h, at, max, turn) => {
    if (!s.trim()) return;
    const k = Math.min(h, (h * max) / textWidth(s, h));
    ctx.font = `${k / CAP}px ${FONT}`; ctx.textAlign = ["left", "center", "right"][at]; ctx.textBaseline = "alphabetic";
    if (turn) { ctx.save(); ctx.translate(x, y); ctx.rotate(-turn); ctx.fillText(s, 0, 0); ctx.restore(); } else ctx.fillText(s, x, y);
  };
  for (const q of t.texts) text(t.std ? tr(q.s) : q.s, q.x, q.y, q.h, 0, q.w || Infinity, q.turn);
  for (const q of t.slots) if (q.logo == null || !!q.logo === !!sheet.logo) q.s.split("\n").flatMap((l) => l.replace(/\{(\w+)\}/g, (_, k) => auto[k] ?? (k === "mass" ? massIn(sheet.mass, q.unit) : valueOf(sheet, k)) ?? "").split("\n")).forEach((l, i) => text(l, q.x, q.y + i * q.step * 1.1, q.h, q.at, q.w));
}
