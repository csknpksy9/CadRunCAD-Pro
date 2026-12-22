// DXF R12 (AC1009) writer. Anything R12 cannot hold exactly is reported in `notes`, never dropped silently.
import { plainRich } from "./richtext";
import { eff, hatchLines, samplePts, deg, normA, isClosed, tableLines, tableTexts } from "./geom";
import { explodeEnt } from "./modify";

const ACI = [[1, 255, 0, 0], [2, 255, 255, 0], [3, 0, 255, 0], [4, 0, 255, 255], [5, 0, 0, 255], [6, 255, 0, 255], [7, 255, 255, 255], [8, 128, 128, 128], [30, 255, 127, 0]];
function aci(hex) {
  if (hex === "BYBLOCK") return 0;
  if (!hex || hex === "BYLAYER") return 256;
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  let best = 7, bd = Infinity;
  for (const [k, R, G, B] of ACI) { const d = (R - r) ** 2 + (G - g) ** 2 + (B - b) ** 2; if (d < bd) { bd = d; best = k; } }
  return best;
}

// Dash patterns in drawing units (mm): positive = pen down, negative = gap, 0 = dot.
const LTYPES = { Dashed: [12, -6], Hidden: [6, -3], Center: [32, -6, 6, -6], Phantom: [32, -6, 6, -6, 6, -6], Dot: [0, -6] };
const ltypeName = (l) => (LTYPES[l] ? l.toUpperCase() : l === "Continuous" ? "CONTINUOUS" : null);

const FAR = 1e4; // length of the finite line standing in for rays and construction lines

// R12 files carry no reliable encoding, so non-ASCII text uses the \U+XXXX escape.
const esc = (s) => String(s).replace(/[\r\n]+/g, " ").replace(/[^\x20-\x7e]/g, (c) => `\\U+${c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")}`);

function blockNames(blocks) {
  const names = {}, used = new Set();
  for (const k of Object.keys(blocks)) {
    const base = k.replace(/[<>/\\":;?*|=,`]/g, "_") || "BLOK";
    let n = base;
    for (let i = 2; used.has(n.toUpperCase()); i++) n = `${base}_${i}`;
    used.add(n.toUpperCase());
    names[k] = n;
  }
  return names;
}

export function toDXF(doc) {
  const o = [], lost = {};
  const g = (c, v) => o.push(String(c), typeof v === "number" ? (+v.toFixed(8)).toString() : esc(v));
  const note = (k) => { lost[k] = (lost[k] || 0) + 1; };
  const blocks = doc.blocks || {}, names = blockNames(blocks);
  let inBlock = false;

  const head = (t, e) => {
    g(0, t); g(8, e.layer || "0");
    const lt = ltypeName(e.ltype);
    if (lt) g(6, lt);
    // Inside a block, a layer-0 BYLAYER entity follows the insert's own colour, which DXF calls BYBLOCK.
    const byInsert = inBlock && (!e.layer || e.layer === "0") && (!e.color || e.color === "BYLAYER");
    g(62, byInsert ? 0 : aci(e.color));
  };
  const xy = (p, i = 0) => { g(10 + i, p[0]); g(20 + i, p[1]); g(30 + i, 0); };
  const line = (e, a, b) => { head("LINE", e); xy(a); xy(b, 1); };
  const poly = (e, pts, closed, bulges) => {
    head("POLYLINE", e); g(66, 1); xy([0, 0]); g(70, closed ? 1 : 0);
    pts.forEach((p, i) => { g(0, "VERTEX"); g(8, e.layer || "0"); xy(p); if (bulges?.[i]) g(42, bulges[i]); });
    g(0, "SEQEND");
  };
  const curve = (e) => { const p = samplePts(e), c = isClosed(e); poly(e, c ? p.slice(0, -1) : p, c); };
  const text = (e, p, s, h, rot = 0, align = "left") => String(s).split("\n").forEach((t, i) => {
    if (!t) return;
    const d = i * h * 1.4, q = [p[0] + Math.sin(rot) * d, p[1] - Math.cos(rot) * d];
    const just = { center: 1, right: 2 }[align];
    head("TEXT", e); xy(q); g(40, h); g(1, t); g(50, deg(rot));
    if (just) { g(72, just); xy(q, 1); }
  });

  // filled polygons as a fan of SOLIDs (R12 has no filled hatch)
  const solid = (e, l) => { for (let i = 1; i < l.length - 1; i += 2) { const q = [l[0], l[i], l[Math.min(i + 2, l.length - 1)], l[i + 1]]; head("SOLID", e); q.forEach((p, k) => xy(p, k)); } };

  const write = (ent) => {
    const e = eff(ent);
    switch (e.type) {
      case "line": line(e, e.p1, e.p2); break;
      case "circle": head("CIRCLE", e); xy(e.c); g(40, e.r); break;
      case "arc": head("ARC", e); xy(e.c); g(40, e.r); g(50, deg(normA(e.a0))); g(51, deg(normA(e.a1))); break;
      case "polyline": poly(e, e.pts, e.closed, e.bulges); break;
      case "spline": case "ellipse": curve(e); note(e.type); break;
      case "point": head("POINT", e); xy(e.p); break;
      case "text": text(e, e.p, e.rich ? plainRich(e.text) : e.text, e.h, e.rot, e.align); break;
      case "hatch": 
        // the boundary is drawn by its own entities; the hatch itself becomes its strokes
        if (e.pattern === "SOLID") { e.loops.forEach((l) => poly(e, l, true)); note("hatch"); } else { hatchLines(e).forEach(([a, b]) => line(e, a, b)); note("hatchLines"); }
        break;
      case "wipeout": poly(e, e.pts, true); note("wipeout"); break;
      case "xline": line(e, [e.p[0] - e.dir[0] * FAR, e.p[1] - e.dir[1] * FAR], [e.p[0] + e.dir[0] * FAR, e.p[1] + e.dir[1] * FAR]); note("xline"); break;
      case "ray": line(e, e.p, [e.p[0] + e.dir[0] * FAR, e.p[1] + e.dir[1] * FAR]); note("ray"); break;
      case "table":
        tableLines(e).forEach(([a, b]) => line(e, a, b));
        tableTexts(e).forEach((t) => text(e, t.p, t.s, e.h, 0, "center"));
        break;
      case "insert":
        if (!blocks[e.name]) { note("missingBlock"); break; }
        head("INSERT", e); g(2, names[e.name]); xy(e.p);
        g(41, e.sx ?? 1); g(42, e.sy ?? 1); g(43, 1); g(50, deg(e.rot || 0));
        break;
      case "dim": case "leader": case "sym": {
        explodeEnt(e).forEach((x) => (x.type === "hatch" ? solid(e, x.loops[0]) : write(x)));
        break;
      }
      default: note("unknown");
    }
  };

  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1009"); g(9, "$INSUNITS"); g(70, 4); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LTYPE"); g(70, 1 + Object.keys(LTYPES).length);
  for (const [n, pat] of [["CONTINUOUS", []], ...Object.entries(LTYPES)]) {
    g(0, "LTYPE"); g(2, n.toUpperCase()); g(70, 0); g(3, n); g(72, 65); g(73, pat.length); g(40, pat.reduce((s, v) => s + Math.abs(v), 0));
    pat.forEach((v) => g(49, v));
  }
  g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "LAYER"); g(70, doc.layers.length);
  doc.layers.forEach((l) => { g(0, "LAYER"); g(2, l.name); g(70, l.locked ? 4 : 0); g(62, (l.on === false ? -1 : 1) * Math.min(255, aci(l.color))); g(6, ltypeName(l.ltype) || "CONTINUOUS"); });
  g(0, "ENDTAB"); g(0, "ENDSEC");

  g(0, "SECTION"); g(2, "BLOCKS");
  inBlock = true;
  for (const [k, b] of Object.entries(blocks)) {
    g(0, "BLOCK"); g(8, "0"); g(2, names[k]); g(70, 0); xy(b.base); g(3, names[k]); g(1, "");
    b.entities.forEach(write);
    g(0, "ENDBLK"); g(8, "0");
  }
  inBlock = false;
  g(0, "ENDSEC");

  g(0, "SECTION"); g(2, "ENTITIES");
  doc.entities.forEach(write);
  g(0, "ENDSEC"); g(0, "EOF");

  const TEXT = {
    spline: "spline kırık çizgi olarak yazıldı", ellipse: "elips kırık çizgi olarak yazıldı",
    hatch: "dolu taramanın yalnızca sınırı yazıldı", hatchLines: "tarama tek tek çizgiler olarak yazıldı", wipeout: "maskenin yalnızca çerçevesi yazıldı",
    xline: "yapı çizgisi sonlu çizgi olarak yazıldı", ray: "ışın sonlu çizgi olarak yazıldı",
    missingBlock: "tanımı bulunamayan blok yazılamadı", unknown: "bilinmeyen nesne yazılamadı",
  };
  return { dxf: o.join("\n") + "\n", notes: Object.entries(lost).map(([k, n]) => `${n} ${TEXT[k]}`) };
}
