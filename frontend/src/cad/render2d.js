import { boxOf, gctx, samplePts, arcPts, TAU, expandInsert, tableLines, tableTexts, hatchLines, polySegs, eff } from "./geom";
import { annoGeom, arrowPoly } from "./symbols";
import { gripsOf } from "./grips";
import { entColor, layerOf, layerShown } from "./store";
import { modelEnts, vpToPaper, vpToModel, vpOutline } from "./spaces";
import { FONT, CAP } from "./font";

// paper: the context is in paper millimetres (sheets and plots) instead of screen pixels.
// sheet: a layout on screen, white paper drawn in pixels.
export const renderOpts = { lw: false, paper: false, mono: false, sheet: false };

const DASH = { Continuous: [], Dashed: [10, 6], Hidden: [5, 4], Center: [18, 4, 4, 4], Phantom: [18, 4, 4, 4, 4, 4], Dot: [2, 4], DashedSpaced: [10, 14], LongShort: [18, 4, 7, 4], DashDot: [10, 4, 2, 4], DashDotDot: [10, 4, 2, 4, 2, 4], DashDashDot: [10, 4, 10, 4, 2, 4] };
// ISO 128-2 line types as multiples of the line width: dash 12d, long dash 24d, dot 0.5d, gap 3d
const ISO_DASH = { Dashed: [12, 3], Hidden: [12, 3], Center: [24, 3, 0.5, 3], Phantom: [24, 3, 0.5, 3, 0.5, 3], Dot: [0.5, 3], DashedSpaced: [12, 18], LongShort: [24, 3, 6, 3], DashDot: [12, 3, 0.5, 3], DashDotDot: [12, 3, 0.5, 3, 0.5, 3], DashDashDot: [12, 3, 12, 3, 0.5, 3] };
export const LTYPES = Object.keys(DASH);
export const ltypesOf = (doc) => [...LTYPES, ...Object.keys(doc.ltypes || {}).filter((n) => !DASH[n])];
// Dashes in context units. Line types loaded from a file are lengths in mm (times LTSCALE), the built-in ones follow the line width.
function dashOf(doc, name, lw, v, k) {
  const own = !DASH[name] && doc.ltypes?.[name];
  if (own) { const d = own.map((x) => Math.max(Math.abs(x) * k * v.scale * gctx.anno, renderOpts.paper ? 0.1 : 1)); return d.reduce((a, b) => a + b, 0) < (renderOpts.paper ? 0.3 : 4) ? [] : d; }
  return renderOpts.paper ? (ISO_DASH[name] || []).map((x) => x * lw * k) : (DASH[name] || []).map((x) => x * k);
}
export const DEFAULT_LW = 0.25;
const px = () => (renderOpts.paper ? 0.25 : 1); // one "screen pixel" of symbol size in context units

// Printed line width in mm. Annotation on a wide layer uses the narrow line of that group (ISO 128: ratio 2:1).
export function widthOf(doc, e) {
  if (e.lw) return e.lw;
  const w = layerOf(doc, e.layer).lw || DEFAULT_LW;
  return w > DEFAULT_LW && ["dim", "leader", "hatch", "sym"].includes(e.type) ? w / 2 : w;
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
  ctx.setLineDash([]);
  ctx.beginPath();
  // when zoomed out, rows closer than 3 pixels are thinned so that dense hatches stay legible and cheap
  hatchLines(e, undefined, renderOpts.paper ? 0 : 3 / v.scale).forEach((l) => path(ctx, v, l));
  ctx.stroke();
}

// The view of paper v as seen in the model through a viewport
export const viewThrough = (v, vp) => ({ scale: v.scale * vp.scale, cx: vp.vc[0], cy: vp.vc[1], w: v.w, h: v.h, toS: (p) => v.toS(vpToPaper(vp, p)), toW: (x, y) => vpToModel(vp, v.toW(x, y)) });
function viewport(ctx, v, doc, e, color, opt) {
  const outline = () => { ctx.beginPath(); path(ctx, v, vpOutline(e)); ctx.closePath(); }, keep = gctx.anno, hidden = new Set(e.frozen || []), vv = viewThrough(v, e);
  if (e.on !== false && !opt.outline) {
    ctx.save(); outline(); ctx.clip();
    gctx.anno = 1 / e.scale;
    const B = vpOutline(e).map((p) => vpToModel(e, p)), X = B.map((p) => p[0]), Y = B.map((p) => p[1]), win = [Math.min(...X), Math.min(...Y), Math.max(...X), Math.max(...Y)];
    try { for (const m of modelEnts(doc)) { const l = layerOf(doc, m.layer); if (layerShown(l) && !hidden.has(l.name) && !(renderOpts.paper && l.plot === false) && inWindow(m, win)) drawEntity(ctx, vv, doc, m); } } finally { gctx.anno = keep; ctx.restore(); }
  }
  if (renderOpts.paper) return;
  ctx.strokeStyle = opt.color || (opt.active ? "#0A84FF" : color === "#000000" ? "#8C97A7" : color); ctx.lineWidth = opt.active ? 3 : opt.width || 1; ctx.setLineDash(opt.dash || []);
  outline(); ctx.stroke();
}
// False only for objects that lie wholly outside the shown area
export function inWindow(e, [x0, y0, x1, y1]) {
  if (e.type === "xline" || e.type === "ray") return true;
  const b = boxOf(e);
  return b[2] >= x0 && b[0] <= x1 && b[3] >= y0 && b[1] <= y1;
}

export function drawEntity(ctx, v, doc, ent, opt = {}) {
  const e = eff(ent), u = px();
  const layer = layerOf(doc, e.layer);
  let color = opt.color || entColor(doc, e);
  if ((renderOpts.paper && renderOpts.mono) || ((renderOpts.paper || renderOpts.sheet) && /^#f{3,6}$/i.test(color))) color = "#000000";
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  const ltype = e.ltype && e.ltype !== "BYLAYER" ? e.ltype : layer.ltype, lw = widthOf(doc, e), lts = (e.lts || 1) * (doc.settings.ltscale || 1);
  if (renderOpts.paper) {
    const dash = dashOf(doc, ltype, lw, v, lts);
    ctx.lineWidth = lw; ctx.setLineDash(dash); ctx.lineCap = dash.length ? "butt" : "round"; ctx.lineJoin = "round";
  } else {
    ctx.lineWidth = opt.width || (renderOpts.lw ? Math.max(1, lw * 4) : 1);
    ctx.setLineDash(opt.dash || dashOf(doc, ltype, lw, v, lts));
  }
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
      ctx.fillStyle = renderOpts.paper || renderOpts.sheet ? "#ffffff" : "#0B0D10"; ctx.fill();
      if (e.frame !== false && !renderOpts.paper) { ctx.strokeStyle = "#3E485C"; ctx.stroke(); }
      break;
    }
    case "hatch": hatch(ctx, v, e, color); break;
    case "viewport": viewport(ctx, v, doc, e, color, opt); break;
    case "dim": case "leader": case "sym": {
      const g = annoGeom(e.th ? e : { ...e, th: doc.settings.dimtxt }), w = ctx.lineWidth;
      ctx.beginPath(); g.lines.forEach((l) => path(ctx, v, l)); ctx.stroke();
      g.arcs.forEach((a) => { ctx.beginPath(); path(ctx, v, arcPts(a.c, a.r, a.a0, a.a1)); ctx.stroke(); });
      if (g.center.length) {
        const d = opt.dash || (renderOpts.paper ? ISO_DASH.Center.map((k) => k * w) : DASH.Center);
        ctx.setLineDash(d); ctx.beginPath(); g.center.forEach((l) => path(ctx, v, l)); ctx.stroke();
      }
      ctx.setLineDash([]);
      if (g.wide.length) { ctx.lineWidth = w * 2; ctx.beginPath(); g.wide.forEach((l) => path(ctx, v, l)); ctx.stroke(); ctx.lineWidth = w; }
      [...g.fills, ...g.arrows.map((a) => arrowPoly(a, g.T))].forEach((l) => { ctx.beginPath(); path(ctx, v, l); ctx.closePath(); ctx.fill(); });
      g.texts.forEach((t) => text(ctx, v, t.p, t.s, t.h, t.rot));
      break;
    }
    case "insert": expandInsert(e).forEach((c) => drawEntity(ctx, v, doc, c, opt)); break;
    case "table": {
      ctx.beginPath(); tableLines(e).forEach((l) => path(ctx, v, l)); ctx.stroke();
      tableTexts(e).forEach((t) => text(ctx, v, t.p, t.s, e.h, 0, "center"));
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
    case "polyline": {
      ctx.beginPath();
      polySegs(e).forEach((s, i) => {
        if (!i) ctx.moveTo(...v.toS(s.p1));
        if (s.t === "line") ctx.lineTo(...v.toS(s.p2));
        else ctx.arc(...v.toS(s.c), s.r * v.scale, s.cw ? -s.a1 : -s.a0, s.cw ? -s.a0 : -s.a1, !s.cw);
      });
      if (e.closed) ctx.closePath();
      ctx.stroke();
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
