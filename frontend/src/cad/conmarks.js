// The small marks beside constrained objects, and the names of dimensions that hold their value. Drawn on the screen only.
import { KINDS, isPar, marksOf } from "./constrain";
import { dimGeom } from "./dims";
import { idMap } from "./lookup";
import { regular } from "./regular";

const TAU = Math.PI * 2;
// Strokes inside a box of 14 pixels, as [x, y, x, y, ...] lines or { c, r, a0, a1 } arcs
const SHAPE = {
  coin: [{ c: [7, 7], r: 2.2, fill: 1 }], conc: [{ c: [7, 7], r: 4.5 }, { c: [7, 7], r: 1.8 }], coll: [[2.5, 11.5, 6, 8], [8, 6, 11.5, 2.5]], fix: [[7, 2.5, 7, 9], [3, 9, 11, 9], [4, 9, 3, 11.5], [7, 9, 6, 11.5], [10, 9, 9, 11.5]],
  par: [[3, 11, 7, 3], [7, 11, 11, 3]], perp: [[7, 3, 7, 11], [3, 11, 11, 11]], hor: [[2.5, 7, 11.5, 7]], ver: [[7, 2.5, 7, 11.5]], tan: [{ c: [7, 8], r: 3.5 }, [2.5, 4.2, 11.5, 4.2]],
  smooth: [{ c: [4.6, 7], r: 2.4, a0: Math.PI, a1: TAU }, { c: [9.4, 7], r: 2.4, a0: 0, a1: Math.PI }], sym: [[7, 2.5, 7, 11.5], [5, 4.5, 2.5, 7, 5, 9.5], [9, 4.5, 11.5, 7, 9, 9.5]], eq: [[3.5, 5.3, 10.5, 5.3], [3.5, 8.7, 10.5, 8.7]], reg: [[2, 7, 4.5, 2.7, 9.5, 2.7, 12, 7, 9.5, 11.3, 4.5, 11.3, 2, 7]],
};
function mark(ctx, k, x, y, ink) {
  ctx.strokeStyle = ctx.fillStyle = ink; ctx.lineWidth = 1.4;
  for (const s of SHAPE[k] || []) {
    ctx.beginPath();
    if (Array.isArray(s)) for (let i = 0; i < s.length; i += 2) (i ? ctx.lineTo : ctx.moveTo).call(ctx, x + s[i], y + s[i + 1]);
    else ctx.arc(x + s.c[0], y + s.c[1], s.r, s.a0 ?? 0, s.a1 ?? TAU);
    if (s.fill === 1) ctx.fill(); else ctx.stroke();
  }
}

// Draws them and returns the places that can be clicked: { x, y, w, h, id }
export function drawCons(ctx, v, doc, { W, H, paper, sel, mouse, shown }) {
  const out = [], by = idMap(doc.entities), used = new Map(), B = 14;
  if (doc.settings.conShow === false) return out;
  let hot = null;
  const forms = doc.space?.kind === "sketch" ? doc.entities.filter((e) => regular(e)).map((e) => ({ id: `reg:${e.id}`, k: "reg", a: [[e.id, "c"]] })) : [];
  for (const o of [...forms, ...(doc.cons || [])]) {
    if (!o.a.every((r) => by.has(r[0]) && shown(by.get(r[0])))) continue;
    const k = o.conc ? "conc" : o.k, P = marksOf(o, by), L = o.k === "coin" || (o.k === "sym" && P.length > 2) ? P.slice(0, o.k === "sym" ? 2 : 1) : P;
    for (const p of L) {
      if (!p) continue;
      const [sx, sy] = v.toS(p);
      if (sx < -20 || sy < -20 || sx > W + 20 || sy > H + 20) continue;
      // marks of one place stand side by side
      const key = `${Math.round(sx / 6)},${Math.round(sy / 6)}`, n = used.get(key) || 0;
      if (out.length > 600) return out;
      used.set(key, n + 1);
      out.push({ x: sx + 7 + n * (B + 2), y: sy + 7, w: B, h: B, id: o.id, k });
    }
  }
  for (const q of out) if (mouse && mouse[0] >= q.x && mouse[0] <= q.x + B && mouse[1] >= q.y && mouse[1] <= q.y + B) hot = q;
  for (const q of out) {
    const on = q.id === sel || q.id === hot?.id;
    ctx.fillStyle = on ? "#0A84FF" : paper ? "rgba(255,255,255,0.9)" : "rgba(24,30,40,0.9)"; ctx.fillRect(q.x, q.y, B, B);
    ctx.strokeStyle = on ? "#0A84FF" : "#5E6877"; ctx.lineWidth = 1; ctx.strokeRect(q.x + 0.5, q.y + 0.5, B - 1, B - 1);
    mark(ctx, q.k, q.x, q.y, on ? "#ffffff" : paper ? "#0A5BB5" : "#64D2FF");
  }
  if (hot) { ctx.font = '11px "IBM Plex Sans", sans-serif'; const t = `${KINDS[hot.k].l} (tıklayıp Delete ile silinir)`, w = ctx.measureText(t).width + 10; ctx.fillStyle = "rgba(30,34,43,0.95)"; ctx.fillRect(hot.x, hot.y + 18, w, 18); ctx.fillStyle = "#E6EDF3"; ctx.fillText(t, hot.x + 5, hot.y + 31); }
  ctx.font = '10.5px "IBM Plex Mono", monospace';
  let n = 0;
  for (const d of doc.entities) if (isPar(d) && shown(d) && n++ < 300) {
    const g = dimGeom(d).text, [x, y] = v.toS(g.p), t = /^[\d.,]+$/.test(d.par.expr) ? d.par.name : `${d.par.name}=${d.par.expr}`, w = ctx.measureText(t).width;
    if (x < 0 || y < 0 || x > W || y > H) continue;
    const up = Math.abs(Math.sin(g.rot)) > 0.7, X = up ? x + 24 : x - w / 2 + 5, Y = up ? y + 4 : y + 13; // beside upright texts, below the others
    ctx.fillStyle = paper ? "rgba(255,255,255,0.85)" : "rgba(11,13,16,0.8)"; ctx.fillRect(X - 13, Y - 9, w + 16, 12);
    ctx.fillStyle = ctx.strokeStyle = paper ? "#A86500" : "#FFB300"; ctx.lineWidth = 1.2; ctx.fillRect(X - 11, Y - 5, 7, 5); ctx.beginPath(); ctx.arc(X - 7.5, Y - 5, 2.3, Math.PI, TAU); ctx.stroke();
    ctx.fillText(t, X, Y);
  }
  return out;
}
