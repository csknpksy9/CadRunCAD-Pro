// Notes and lines drawn by hand over a view of the model. doc.marks = [{ id, name, cam: { p, t, u }, items }]; an item is
// { id, k: pen | line | arrow | box | circle | cloud | note, pts, color, text }, its points lie in space at the depth of the model.
import { commit, getState, setState } from "./store";
import { uid } from "./geom";

export const TOOLS = [["pen", "Serbest çizgi", "Pencil"], ["line", "Çizgi", "Slash"], ["arrow", "Ok", "MoveUpRight"], ["box", "Dikdörtgen", "Square"], ["circle", "Daire", "Circle"], ["cloud", "Bulut", "Cloud"], ["note", "Oklu not", "MessageSquareText"], ["erase", "Sil", "Eraser"]];
export const COLORS = ["#ff453a", "#ffd60a", "#30d158", "#64d2ff", "#ffffff"];
export const markOf = (s = getState()) => (s.markup && (s.doc.marks || []).find((m) => m.id === s.markup.id)) || null;
const change = (id, fn) => commit((d) => ({ ...d, marks: d.marks.map((m) => (m.id === id ? { ...m, items: fn(m.items) } : m)) }));
export const addMark = (item) => { const it = { id: uid("i"), ...item }; change(getState().markup.id, (L) => [...L, it]); return it.id; };
export const dropMark = (id) => change(getState().markup.id, (L) => L.filter((i) => i.id !== id));
export const writeMark = (id, text) => change(getState().markup.id, (L) => (text ? L.map((i) => (i.id === id ? { ...i, text } : i)) : L.filter((i) => i.id !== id)));
export const pickTool = (tool) => setState((s) => ({ markup: { ...s.markup, tool: s.markup.tool === tool ? null : tool, edit: null } }));
// Drawn from the side it was made on? A small turn is allowed for.
export function sameView(cam, camera) {
  const d = cam.p.map((v, i) => v - cam.t[i]), l = Math.hypot(...d), z = camera.matrixWorld.elements.slice(8, 11);
  return (d[0] * z[0] + d[1] * z[1] + d[2] * z[2]) / l > 0.9998;
}
const outline = (k, [a, b]) => {
  const [x0, x1] = [Math.min(a[0], b[0]), Math.max(a[0], b[0])], [y0, y1] = [Math.min(a[1], b[1]), Math.max(a[1], b[1])];
  if (k === "circle") return Array.from({ length: 49 }, (_, i) => [(x0 + x1) / 2 + ((x1 - x0) / 2) * Math.cos((i * Math.PI) / 24), (y0 + y1) / 2 + ((y1 - y0) / 2) * Math.sin((i * Math.PI) / 24)]);
  return [[x0, y0], [x1, y0], [x1, y1], [x0, y1], [x0, y0]];
};
function cloud(ctx, P) {
  ctx.beginPath();
  for (let i = 1; i < P.length; i++) {
    const [a, b] = [P[i - 1], P[i]], l = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(l / 18)), t = Math.atan2(b[1] - a[1], b[0] - a[0]);
    for (let j = 0; j < n; j++) { const k = (j + 0.5) / n; ctx.arc(a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, l / n / 2, t + Math.PI, t); }
  }
  ctx.stroke();
}
// The lines of an item in pixels, y downwards
export function shape(i, at, h) {
  const P = i.pts.map((p) => { const q = at(p); return [q[0], h - q[1]]; });
  return ["box", "circle", "cloud"].includes(i.k) && P.length > 1 ? outline(i.k, P) : P;
}
export function drawMarks(ctx, s, { at, behind, camera, h }) {
  const m = markOf(s);
  if (!m || !sameView(m.cam, camera)) return;
  for (const i of [...m.items, ...(s.markup.now ? [s.markup.now] : [])]) {
    if (i.pts.some(behind)) continue;
    const P = shape(i, at, h);
    ctx.save(); ctx.strokeStyle = i.color; ctx.fillStyle = i.color; ctx.lineWidth = 2.5; ctx.lineCap = "round"; ctx.lineJoin = "round"; ctx.setLineDash([]);
    if (i.k === "cloud") cloud(ctx, P);
    else { ctx.beginPath(); P.forEach((p, j) => (j ? ctx.lineTo(...p) : ctx.moveTo(...p))); ctx.stroke(); }
    if ((i.k === "arrow" || i.k === "note") && P.length > 1) {
      const [tip, from] = i.k === "arrow" ? [P[1], P[0]] : P, t = Math.atan2(tip[1] - from[1], tip[0] - from[0]), w = (a) => [tip[0] - 14 * Math.cos(t + a), tip[1] - 14 * Math.sin(t + a)];
      ctx.beginPath(); ctx.moveTo(...tip); ctx.lineTo(...w(0.35)); ctx.lineTo(...w(-0.35)); ctx.closePath(); ctx.fill();
    }
    if (i.text) {
      const L = i.text.split("\n"), p = P[P.length - 1];
      ctx.font = '600 15px "IBM Plex Sans", sans-serif'; ctx.textBaseline = "middle";
      const w = Math.max(...L.map((t) => ctx.measureText(t).width)) + 14, x = P.length > 1 && P[0][0] > p[0] ? p[0] - w : p[0], y = p[1] - 11 * L.length;
      ctx.fillStyle = "rgba(18,22,31,0.88)"; ctx.fillRect(x, y, w, 22 * L.length); ctx.lineWidth = 1.5; ctx.strokeRect(x, y, w, 22 * L.length);
      ctx.fillStyle = i.color; L.forEach((t, j) => ctx.fillText(t, x + 7, y + 11 + 22 * j));
    }
    ctx.restore();
  }
}
// The item under the cursor
export function markAt(x, y, at, h) {
  const gap = (a, b) => { const d = [b[0] - a[0], b[1] - a[1]], l = d[0] * d[0] + d[1] * d[1], t = l ? Math.min(1, Math.max(0, ((x - a[0]) * d[0] + (y - a[1]) * d[1]) / l)) : 0; return Math.hypot(x - a[0] - t * d[0], y - a[1] - t * d[1]); };
  return [...(markOf()?.items || [])].reverse().find((i) => { const P = shape(i, at, h), e = P[P.length - 1]; return P.some((p, j) => j && gap(P[j - 1], p) < 8) || (i.text && Math.abs(y - e[1]) < 14 && Math.abs(x - e[0]) < 60); })?.id || null;
}
