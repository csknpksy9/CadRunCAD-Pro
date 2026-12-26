// What a file of another program says beside its shape (backend embedded.py). doc.info, and the same for every part:
// { props: [{ n, v }], notes: [{ g, n, v }], tols: [{ k, t }], draw: [{ n, l, f, at, s }] }
// draw stands on the model as the file drew it: lines l, filled triangles f, or a text s at a point.
export const GROUPS = { std: "Standart notlar", part: "Parça notları", flag: "Bayrak notları", rev: "Revizyon bilgisi", note: "Notlar" };
export const has = (i) => !!i && ["props", "notes", "tols", "draw"].some((k) => i[k]?.length);
// The one to show: that of the chosen component, or else of what is open
export function infoFor(doc, id) {
  const f = id && doc.features.find((x) => x.id === id), p = f?.type === "component" ? doc.parts?.[f.params.part] : null;
  return p ? { info: p.info, name: p.name } : { info: doc.info, name: null };
}
export function merged(a, b) {
  if (!a || !b) return a || b;
  const out = {};
  for (const k of ["props", "notes", "tols", "draw"]) if (a[k] || b[k]) out[k] = [...(a[k] || []), ...(b[k] || [])];
  return out;
}
export const groups = (info) => Object.entries(GROUPS).map(([g, title]) => [title, (info?.notes || []).filter((q) => q.g === g)]).filter(([, L]) => L.length);
export function countOf(info) {
  const say = [[info?.props, "özellik"], [info?.notes, "not"], [info?.tols, "yeri bilinmeyen tolerans"], [info?.draw, "model üzerinde yazı ve sembol"]];
  return say.filter(([L]) => L?.length).map(([L, w]) => `${L.length} ${w}`).join(", ");
}
export function drawInfo(ctx, s, { at, behind, h }) {
  (s.doc.info?.draw || []).forEach((q) => {
    const on = s.selInfo === q, down = (p) => { const r = at(p); return [r[0], h - r[1]]; }, first = q.at || q.l?.[0]?.[0] || q.f?.[0]?.[0];
    if (!first || behind(first)) return;
    ctx.save();
    ctx.strokeStyle = ctx.fillStyle = on ? "#00e5ff" : "#ffd479"; ctx.lineWidth = on ? 1.8 : 1.2;
    if (q.l) { ctx.beginPath(); for (const l of q.l) l.forEach((p, k) => ctx[k ? "lineTo" : "moveTo"](...down(p))); ctx.stroke(); }
    if (q.f) { ctx.beginPath(); for (const t of q.f) { t.forEach((p, k) => ctx[k ? "lineTo" : "moveTo"](...down(p))); ctx.closePath(); } ctx.fill("nonzero"); }
    if (q.s) {
      const [x, y] = down(q.at), rows = q.s.split("\n");
      ctx.font = "13px Arial, sans-serif"; ctx.textBaseline = "top";
      const w = Math.max(...rows.map((r) => ctx.measureText(r).width)), c = ctx.fillStyle;
      ctx.fillStyle = "rgba(18,22,31,0.72)"; ctx.fillRect(x - 4, y - 3, w + 8, rows.length * 16 + 4); ctx.fillStyle = c;
      rows.forEach((r, k) => ctx.fillText(r, x, y + k * 16));
    }
    ctx.restore();
  });
}
