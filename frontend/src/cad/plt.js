// Plotter files (HPGL and HPGL/2: .plt, .hpgl, .hpg): read into drawing objects, and written from the drawing at full size.
import { uid } from "./geom";
import { strokeOf } from "./curvepath";

const UNIT = 0.025; // mm, one plotter unit
const PENS = ["#ffffff", "#ff0000", "#00ff00", "#ffff00", "#0000ff", "#ff00ff", "#00ffff", "#ff8000"];

// The packed numbers of PE (polyline encoded): digits from 63 up, the last digit of a number from 191 (or 95 with "7")
function unpackPE(s, st) {
  let i = 0, seven = false, frac = 0, abs = false, up = false;
  const code = () => s.charCodeAt(i) & (seven ? 127 : 255);
  const whole = () => {
    const base = seven ? 32 : 64, last = seven ? 95 : 191;
    let v = 0, k = 1;
    for (; i < s.length; i++) {
      const c = code();
      if (c < 63) continue;
      if (c >= last) { v += (c - last) * k; i++; break; }
      v += (c - 63) * k; k *= base;
    }
    return v % 2 ? -(v - 1) / 2 : v / 2;
  };
  while (i < s.length) {
    const c = s[i];
    if (code() >= 63) { const x = whole() / 2 ** frac, y = whole() / 2 ** frac; st.move(abs ? [x, y] : [st.at[0] + x, st.at[1] + y], !up); up = abs = false; continue; }
    i++;
    if (c === "7") seven = true; else if (c === ":") st.pen(whole()); else if (c === ">") frac = whole(); else if (c === "<") up = true; else if (c === "=") abs = true;
  }
}

export function readPLT(text) {
  const items = [], notes = new Set(), src = text.replace(/\x1b(%-?\d*[AB]|\.[^;:]*[:;]?|E|&[^A-Z]*[A-Z]|\*[^A-Z]*[A-Z])/g, "");
  let path = null, pen = 1, down = false, rel = false, term = "\x03", h = 3.75, dir = 0, scale = null, p1 = [0, 0], p2 = [10000, 7200], poly = null;
  const map = (p) => (scale ? [p1[0] + ((p[0] - scale[0]) * (p2[0] - p1[0])) / (scale[1] - scale[0]), p1[1] + ((p[1] - scale[2]) * (p2[1] - p1[1])) / (scale[3] - scale[2])] : p);
  const mm = (p) => map(p).map((v) => v * UNIT), flush = () => { if (path?.segs.length) items.push({ path, pen }); path = null; };
  const st = { at: [0, 0], pen: (n) => { flush(); pen = n; }, move: (p, draw) => {
    if (poly) { if (draw) poly[poly.length - 1].segs.push(mm(p)); else poly.push({ s: mm(p), segs: [], z: true }); } else if (draw && pen) { path = path || { s: mm(st.at), segs: [], z: false }; path.segs.push(mm(p)); } else flush();
    st.at = p;
  } };
  const go = (n, draw) => { for (let k = 0; k + 1 < n.length; k += 2) st.move(rel ? [st.at[0] + n[k], st.at[1] + n[k + 1]] : [n[k], n[k + 1]], draw); };
  const arc = (c, sweep) => {
    const r = Math.hypot(st.at[0] - c[0], st.at[1] - c[1]), a = Math.atan2(st.at[1] - c[1], st.at[0] - c[0]), n = Math.max(1, Math.ceil(Math.abs(sweep) / (Math.PI / 4))), d = sweep / n, k = (4 / 3) * Math.tan(d / 4);
    const P = (t) => [c[0] + r * Math.cos(t), c[1] + r * Math.sin(t)], end = P(a + sweep);
    if (!down || !pen) { flush(); st.at = end; return; }
    path = path || { s: mm(st.at), segs: [], z: false };
    for (let j = 0; j < n; j++) { const t0 = a + d * j, t1 = t0 + d, u = P(t0), v = P(t1); path.segs.push([...mm([u[0] - k * r * Math.sin(t0), u[1] + k * r * Math.cos(t0)]), ...mm([v[0] + k * r * Math.sin(t1), v[1] - k * r * Math.cos(t1)]), ...mm(v)]); }
    st.at = end;
  };
  for (let i = 0; i < src.length;) {
    const m = /[A-Za-z]{2}/y; m.lastIndex = i;
    if (!m.test(src)) { i++; continue; }
    const op = src.substr(i, 2).toUpperCase(); i += 2;
    if (op === "LB") { // text up to its end mark
      const e = src.indexOf(term, i), s = src.slice(i, e < 0 ? src.length : e); i = e < 0 ? src.length : e + 1;
      flush();
      const clean = s.replace(/[\x00-\x1f]+$/, "");
      if (clean.trim()) items.push({ text: clean, p: mm(st.at), h, rot: dir, pen });
      continue;
    }
    if (op === "DT") { if (src[i] && src[i] !== ";") { term = src[i]; i++; } else term = "\x03"; continue; }
    if (op === "PE") { const e = src.indexOf(";", i), s = src.slice(i, e < 0 ? src.length : e); i = e < 0 ? src.length : e + 1; unpackPE(s, st); continue; }
    let e = i; while (e < src.length && !/[A-Za-z;]/.test(src[e])) e++;
    const n = (src.slice(i, e).match(/[-+]?(\d+\.?\d*|\.\d+)/g) || []).map(Number); i = e;
    switch (op) {
      case "IN": case "DF": flush(); rel = false; down = false; scale = null; dir = 0; break;
      case "SP": flush(); pen = n[0] ?? 0; break;
      case "PU": down = false; flush(); go(n, false); break;
      case "PD": down = true; go(n, true); break;
      case "PA": rel = false; go(n, down); break;
      case "PR": rel = true; go(n, down); break;
      case "SC": scale = n.length >= 4 && n[1] !== n[0] && n[3] !== n[2] ? n.slice(0, 4) : null; break;
      case "IP": if (n.length >= 4) { p1 = [n[0], n[1]]; p2 = [n[2], n[3]]; } break;
      case "CI": { flush(); const c = mm(st.at), r = Math.abs(mm([st.at[0] + n[0], st.at[1]])[0] - c[0]); if (r > 0) items.push({ circle: { c, r }, pen }); break; }
      case "AA": case "AR": if (n.length > 2) arc(op === "AA" ? [n[0], n[1]] : [st.at[0] + n[0], st.at[1] + n[1]], (n[2] * Math.PI) / 180); break;
      case "AT": case "RT": notes.add("üç noktalı yaylar"); break;
      case "SI": if (n[1]) h = Math.abs(n[1]) * 10; break;
      case "DI": case "DR": dir = n.length > 1 ? Math.atan2(n[1], n[0]) : 0; break;
      case "PM": if ((n[0] || 0) === 0) { flush(); poly = [{ s: mm(st.at), segs: [], z: true }]; } else if (n[0] === 2 && poly) { items.push({ fill: poly.filter((l) => l.segs.length > 1), pen }); poly = null; } break;
      case "BZ": case "BR": case "RA": case "EA": case "RR": case "ER": case "WG": case "EW": notes.add(`${op} komutu`); break;
      default:
    }
  }
  flush();
  const used = [...new Set(items.map((x) => x.pen))].sort((a, b) => a - b), layer = (p) => `KALEM_${p}`;
  const layers = used.map((p) => ({ name: layer(p), color: PENS[(((p - 1) % 8) + 8) % 8], ltype: "Continuous", on: true, locked: false }));
  const entities = items.flatMap((x) => {
    const props = { layer: layer(x.pen) };
    if (x.text) return x.text.split(/\r?\n/).filter((s) => s.trim()).map((s, k) => ({ id: uid(), type: "text", color: "BYLAYER", ...props, p: [x.p[0] + Math.sin(x.rot) * k * x.h * 1.6, x.p[1] - Math.cos(x.rot) * k * x.h * 1.6], h: x.h, rot: x.rot, text: s }));
    if (x.circle) return [{ id: uid(), type: "circle", color: "BYLAYER", ...props, ...x.circle }];
    if (x.fill) return x.fill.flatMap((p) => strokeOf(p, props));
    return strokeOf(x.path, props);
  });
  return { entities, layers, notes: [...notes] };
}

// lines: [{ pts, color }] in mm → HPGL. Every colour gets a pen; the drawing starts at the origin.
export function writePLT(lines) {
  const pens = new Map(), out = ["IN;PA;"];
  let x0 = Infinity, y0 = Infinity;
  for (const { pts } of lines) for (const p of pts) { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); }
  const U = (p) => `${Math.round((p[0] - x0) / UNIT)},${Math.round((p[1] - y0) / UNIT)}`;
  for (const { color } of lines) if (!pens.has(color)) pens.set(color, (pens.size % 8) + 1);
  for (const [color, pen] of pens) {
    out.push(`SP${pen};`);
    for (const l of lines) if (l.color === color) { const P = l.pts.map(U).filter((p, i, a) => i === 0 || p !== a[i - 1]); if (P.length > 1) out.push(`PU${P[0]};PD${P.slice(1).join(",")};`); }
  }
  out.push("PU;SP0;");
  return { text: out.join("\n"), pens: pens.size };
}
