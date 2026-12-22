import { samplePts, dimGeom, arcPts, TAU, expandInsert, tableLines, hatchLines, eff } from "./geom";
import { gripsOf } from "./grips";
import { entColor, layerOf } from "./store";
import { FONT, CAP, textWidth } from "./font";

// paper: the context is in paper millimetres (sheets and plots) instead of screen pixels.
export const renderOpts = { lw: false, paper: false, mono: false };

const DASH = { Continuous: [], Dashed: [10, 6], Hidden: [5, 4], Center: [18, 4, 4, 4], Phantom: [18, 4, 4, 4, 4, 4], Dot: [2, 4] };
// ISO 128-2 line types as multiples of the line width: dash 12d, long dash 24d, dot 0.5d, gap 3d
const ISO_DASH = { Dashed: [12, 3], Hidden: [12, 3], Center: [24, 3, 0.5, 3], Phantom: [24, 3, 0.5, 3, 0.5, 3], Dot: [0.5, 3] };
export const LTYPES = Object.keys(DASH);
export const DEFAULT_LW = 0.25;
const px = () => (renderOpts.paper ? 0.25 : 1); // one "screen pixel" of symbol size in context units

// Printed line width in mm. Annotation on a wide layer uses the narrow line of that group (ISO 128: ratio 2:1).
export function widthOf(doc, e) {
  if (e.lw) return e.lw;
  const w = layerOf(doc, e.layer).lw || DEFAULT_LW;
  return w > DEFAULT_LW && ["dim", "leader", "hatch"].includes(e.type) ? w / 2 : w;
}

export function makeView(cx, cy, scale, w, h) {
  return {
    cx, cy, scale, w, h,
    toS: (p) => [(p[0] - cx) * scale + w / 2, h / 2 - (p[1] - cy) * scale],
    toW: (x, y) => [(x - w / 2) / scale + cx, (h / 2 - y) / scale + cy],
  };
}

function path(ctx, v, pts) {
  pts.forEach((p, i) => { const [x, y] = v.toS(p); i ? ctx.lineTo(x, y) : ctx.moveTo(x, y); });
}

function arrow(ctx, v, p, dir, size) {
  const [x, y] = v.toS(p), s = size * v.scale, dx = dir[0], dy = -dir[1];
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x - dx * s - dy * s * 0.3, y - dy * s + dx * s * 0.3);
  ctx.lineTo(x - dx * s + dy * s * 0.3, y - dy * s - dx * s * 0.3);
  ctx.closePath();
  ctx.fill();
}

function text(ctx, v, p, s, h, rot, align = "left") {
  const px = h * v.scale;
  if (px < 2 && !renderOpts.paper) return;
  const [x, y] = v.toS(p);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(-(rot || 0));
  ctx.font = `${px / CAP}px ${FONT}, sans-serif`;
  ctx.textAlign = align;
  ctx.textBaseline = "alphabetic";
  String(s).split("\n").forEach((l, i) => ctx.fillText(l, 0, i * px * 1.4));
  ctx.restore();
}

const blend = (hex, k) => `#${[1, 3, 5].map((i) => Math.round(255 - (255 - parseInt(hex.slice(i, i + 2), 16)) * k).toString(16).padStart(2, "0")).join("")}`;

function hatch(ctx, v, e, color) {
  if (e.pattern === "SOLID") {
    ctx.save();
    ctx.beginPath();
    e.loops.forEach((l) => { path(ctx, v, l); ctx.closePath(); });
    if (renderOpts.paper) ctx.fillStyle = blend(color, 0.45);
    else { ctx.globalAlpha = 0.45; ctx.fillStyle = color; }
    ctx.fill("evenodd");
    ctx.restore();
    return;
  }
  let gap = e.scale || 2;
  if (!renderOpts.paper) while (gap * v.scale < 3) gap *= 2; // keep dense hatches legible and cheap when zoomed out
  ctx.setLineDash([]);
  ctx.beginPath();
  hatchLines(e, gap).forEach((l) => path(ctx, v, l));
  ctx.stroke();
}

export function drawEntity(ctx, v, doc, ent, opt = {}) {
  const e = eff(ent), u = px();
  const layer = layerOf(doc, e.layer);
  let color = opt.color || entColor(doc, e);
  if (renderOpts.paper && (renderOpts.mono || /^#f{3,6}$/i.test(color))) color = "#000000";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const ltype = e.ltype || layer.ltype, lw = widthOf(doc, e);
  if (renderOpts.paper) {
    const dash = (ISO_DASH[ltype] || []).map((k) => k * lw);
    ctx.lineWidth = lw; ctx.setLineDash(dash); ctx.lineCap = dash.length ? "butt" : "round"; ctx.lineJoin = "round";
  } else {
    ctx.lineWidth = opt.width || (renderOpts.lw ? Math.max(1, lw * 4) : 1);
    ctx.setLineDash(opt.dash || DASH[ltype] || []);
  }
  const th = e.th || doc.settings.dimtxt;
  switch (e.type) {
    case "point": {
      const [x, y] = v.toS(e.p);
      ctx.beginPath(); ctx.arc(x, y, 2 * u, 0, TAU); ctx.fill();
      ctx.beginPath(); ctx.moveTo(x - 4 * u, y); ctx.lineTo(x + 4 * u, y); ctx.moveTo(x, y - 4 * u); ctx.lineTo(x, y + 4 * u); ctx.stroke();
      break;
    }
    case "text": text(ctx, v, e.p, e.text, e.h, e.rot, e.align || "left"); break;
    case "wipeout": {
      ctx.beginPath(); path(ctx, v, e.pts); ctx.closePath();
      ctx.fillStyle = renderOpts.paper ? "#ffffff" : "#0B0D10"; ctx.fill();
      if (e.frame !== false && !renderOpts.paper) { ctx.strokeStyle = "#3E485C"; ctx.stroke(); }
      break;
    }
    case "hatch": hatch(ctx, v, e, color); break;
    case "dim": {
      const g = dimGeom({ ...e, th });
      ctx.beginPath(); g.lines.forEach((l) => path(ctx, v, l)); g.arcs.forEach((a) => path(ctx, v, arcPts(a.c, a.r, a.a0, a.a1))); ctx.stroke();
      ctx.setLineDash([]);
      g.arrows.forEach((a) => arrow(ctx, v, a.p, a.dir, th * 0.9));
      const al = e.kind === "linear" || e.kind === "aligned" ? "center" : "left";
      text(ctx, v, g.text.p, g.text.s, th, g.text.rot, al);
      if (e.inspect) {
        const [x, y] = v.toS(g.text.p), w = textWidth(g.text.s, th) * v.scale + 8 * u, hh = th * v.scale + 6 * u;
        ctx.save(); ctx.translate(x, y); ctx.rotate(-(g.text.rot || 0)); ctx.strokeRect(al === "center" ? -w / 2 : -4 * u, -hh + 3 * u, w, hh); ctx.restore();
      }
      break;
    }
    case "leader": {
      ctx.beginPath(); path(ctx, v, e.pts); ctx.stroke();
      ctx.setLineDash([]);
      if (e.pts.length > 1) {
        const [a, b] = [e.pts[0], e.pts[1]], d = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        arrow(ctx, v, a, [(a[0] - b[0]) / d, (a[1] - b[1]) / d], th);
      }
      const last = e.pts[e.pts.length - 1];
      if (e.text) text(ctx, v, [last[0] + th * 0.4, last[1] - th * 0.4], e.text, th, 0);
      break;
    }
    case "insert": expandInsert(e).forEach((c) => drawEntity(ctx, v, doc, c, opt)); break;
    case "table": {
      ctx.beginPath(); tableLines(e).forEach((l) => path(ctx, v, l)); ctx.stroke();
      (e.cells || []).forEach((row, i) => row.forEach((t, j) => t && text(ctx, v, [e.p[0] + (j + 0.5) * e.cw, e.p[1] - (i + 0.5) * e.rh - e.h / 2], t, e.h, 0, "center")));
      break;
    }
    case "ray": {
      const a = v.toW(0, 0), b = v.toW(v.w, v.h), R = Math.hypot(b[0] - a[0], b[1] - a[1]) * 2 + Math.hypot(e.p[0] - a[0], e.p[1] - a[1]);
      ctx.beginPath(); path(ctx, v, [e.p, [e.p[0] + e.dir[0] * R, e.p[1] + e.dir[1] * R]]); ctx.stroke();
      break;
    }
    case "xline": {
      const a = v.toW(0, 0), b = v.toW(v.w, v.h), R = Math.hypot(b[0] - a[0], b[1] - a[1]) * 2;
      ctx.beginPath(); path(ctx, v, [[e.p[0] - e.dir[0] * R, e.p[1] - e.dir[1] * R], [e.p[0] + e.dir[0] * R, e.p[1] + e.dir[1] * R]]); ctx.stroke();
      break;
    }
    case "circle": {
      const [x, y] = v.toS(e.c);
      ctx.beginPath(); ctx.arc(x, y, e.r * v.scale, 0, TAU); ctx.stroke();
      break;
    }
    case "arc": {
      const [x, y] = v.toS(e.c);
      ctx.beginPath(); ctx.arc(x, y, e.r * v.scale, -e.a0, -e.a1, true); ctx.stroke();
      break;
    }
    default: {
      const pts = samplePts(e);
      ctx.beginPath(); path(ctx, v, pts); ctx.stroke();
    }
  }
  ctx.setLineDash([]);
}

export function drawGrips(ctx, v, e) {
  const pts = gripsOf(e).map((g) => g.p);
  ctx.fillStyle = "#0A84FF";
  ctx.strokeStyle = "#E6EDF3";
  ctx.lineWidth = 1;
  pts.slice(0, 200).forEach((p) => { const [x, y] = v.toS(p); ctx.fillRect(x - 3.5, y - 3.5, 7, 7); ctx.strokeRect(x - 3.5, y - 3.5, 7, 7); });
}

export function drawSnapMarker(ctx, v, s) {
  const [x, y] = v.toS(s.p), r = 7;
  ctx.strokeStyle = "#FFB300";
  ctx.lineWidth = 2;
  ctx.setLineDash([]);
  ctx.beginPath();
  if (s.k === "end") ctx.rect(x - r, y - r, 2 * r, 2 * r);
  else if (s.k === "mid") { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y + r); ctx.lineTo(x - r, y + r); ctx.closePath(); }
  else if (s.k === "cen") ctx.arc(x, y, r, 0, TAU);
  else if (s.k === "quad") { ctx.moveTo(x, y - r); ctx.lineTo(x + r, y); ctx.lineTo(x, y + r); ctx.lineTo(x - r, y); ctx.closePath(); }
  else if (s.k === "int") { ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y + r); ctx.moveTo(x + r, y - r); ctx.lineTo(x - r, y + r); }
  else if (s.k === "perp") { ctx.moveTo(x - r, y - r); ctx.lineTo(x - r, y + r); ctx.lineTo(x + r, y + r); ctx.moveTo(x - r, y); ctx.lineTo(x, y); ctx.lineTo(x, y + r); }
  else if (s.k === "tan") { ctx.arc(x, y, r * 0.7, 0, TAU); ctx.moveTo(x - r, y - r); ctx.lineTo(x + r, y - r); }
  else { ctx.arc(x, y, r * 0.6, 0, TAU); ctx.moveTo(x - r, y); ctx.lineTo(x + r, y); }
  ctx.stroke();
  const labels = { end: "Uç nokta", mid: "Orta nokta", cen: "Merkez", quad: "Çeyrek", int: "Kesişim", perp: "Dik", tan: "Teğet", node: "Düğüm", ins: "Ekleme" };
  ctx.font = '11px "IBM Plex Sans", sans-serif';
  ctx.fillStyle = "#1E222B";
  const t = labels[s.k] || s.k, w = ctx.measureText(t).width + 10;
  ctx.fillRect(x + 12, y + 10, w, 18);
  ctx.fillStyle = "#FFB300";
  ctx.fillText(t, x + 17, y + 23);
}
