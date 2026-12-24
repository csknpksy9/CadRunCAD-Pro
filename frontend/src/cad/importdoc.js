// Turns the answer of the DXF reader on the server into a drawing document.
import { uid, add, sub, mul, dist, gctx, transform, mMul, wrapText, richOf, eff } from "./geom";
import { dimGeom } from "./dims";
import { textWidth } from "./font";
import { FIRST } from "./spaces";
import { newDoc } from "./store";

const PAPER = { "210x297": ["A4", "portrait"], "297x210": ["A4"], "297x420": ["A3", "portrait"], "420x297": ["A3"], "420x594": ["A2", "portrait"], "594x420": ["A2"], "594x841": ["A1", "portrait"], "841x594": ["A1"], "841x1189": ["A0", "portrait"], "1189x841": ["A0"] };

function sheetOf([W, H]) {
  const [paper, orient = "landscape"] = PAPER[`${Math.round(W)}x${Math.round(H)}`] || ["Özel"];
  return { paper, orient, frame: false, ...(paper === "Özel" ? { size: [W, H] } : {}) };
}

function entity(raw, anno, styles, st) {
  let { thm, tmid, tf, vat, fitw, bnd, seed, ref, ...e } = raw;
  e.id = uid();
  e.color = e.color || "BYLAYER";
  if (thm) e.th = thm / anno;
  if (vat) { // the attachment point of the text lies at its middle or bottom row
    const g = e.rich && richOf(eff(e)), n = g ? 0 : wrapText(e).split("\n").length, H = g ? g.low + e.h : e.h * (1 + (n - 1) * 1.4), k = vat === 1 ? H / 2 : H;
    e.p = add(e.p, [-Math.sin(e.rot) * k, Math.cos(e.rot) * k]);
  }
  if (fitw) { const w = textWidth(e.text, e.h); if (w > 0) e.wf = fitw / w; }
  if (e.type === "dim" && thm && (e.kind === "radius" || e.kind === "diameter") && dist(e.off, e.c) > e.r) {
    const T = thm, w = dimGeom(e).text.w; // the pick point is where the text line starts, not its middle
    e.off = add(e.off, [(e.off[0] >= e.c[0] ? -1 : 1) * (w / 2 + T * 0.3), -T * 0.9]);
  }
  if (tmid) {
    const t = dimGeom(e).text, d = sub(tmid, add(t.p, mul([-Math.sin(t.rot), Math.cos(t.rot)], t.h / 2)));
    if (Math.hypot(...d) > thm * 0.2) e.tOff = d;
  }
  if (tf) {
    const [p, r, sx, sy] = tf, c = Math.cos(r), s = Math.sin(r);
    e = transform(e, mMul([1, 0, 0, 1, ...p], [c * sx, s * sx, -s * sy, c * sy, 0, 0]));
  }
  if (e.st && !styles[e.st]) delete e.st;
  st[e.type] = (st[e.type] || 0) + 1;
  return e;
}

export function toDoc(r, name) {
  const { sheet: kept, settings: ownSet, logos, ...own } = r.extra || {}, mine = !!r.extra?.settings, base = newDoc();
  const whole = (s) => (s?.logo ? { ...s, logo: logos?.[s.logo.src] ? { ...s.logo, src: logos[s.logo.src] } : undefined } : s), ownSheet = whole(kept);
  const anno = r.extra?.anno || r.dimscale || 1, keep = { ...gctx }, count = {};
  const styles = { ...r.styles, ...(own.styles || {}) }, fix = (l, k) => { gctx.anno = k; return l.map((e) => entity(e, k, styles, count)); };
  try {
    gctx.styles = styles; gctx.dimstyles = own.dimstyles || {}; gctx.stamp++;
    const blocks = {};
    for (const [n, b] of Object.entries(r.blocks)) blocks[n] = { base: b.base, entities: fix(b.entities, anno) };
    gctx.blocks = blocks;
    const entities = fix(r.entities, anno);
    const layouts = r.layouts.map((l, i) => ({ id: l.id || (i ? uid() : FIRST.id), name: l.name, ...(l.id ? { sheet: whole(l.sheet) || undefined } : i ? { sheet: sheetOf(l.size) } : {}), entities: fix(l.entities, 1) }));
    const first = r.layouts[0];
    const sheet = mine ? ownSheet : { ...(first?.size ? sheetOf(first.size) : {}), ...(anno !== 1 ? { scale: 1 / anno } : {}) };
    const layers = r.layers.some((l) => l.name === "0") ? r.layers : [base.layers[0], ...r.layers];
    const { anno: _a, name: ownName, ...rest } = own;
    return {
      doc: {
        ...base, ...Object.fromEntries(Object.entries(rest).filter(([, v]) => v != null)), name: name || ownName || base.name, entities, blocks, layers, ltypes: r.ltypes, styles,
        currentLayer: layers.some((l) => l.name === r.currentLayer) ? r.currentLayer : layers[0].name, ...(sheet && Object.keys(sheet).length ? { sheet } : {}),
        // a paper space nobody has drawn on keeps our own first layout
        ...(layouts.some((l) => l.entities.length) ? { layouts } : {}),
        settings: { ...base.settings, ...(ownSet || {}), ...r.settings, pdsize: r.settings.pdsize || undefined, insunits: r.settings.insunits },
      },
      notes: r.notes,
    };
  } finally { Object.assign(gctx, keep, { stamp: gctx.stamp + 1 }); }
}
