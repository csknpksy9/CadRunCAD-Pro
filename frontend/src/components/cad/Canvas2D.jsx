import { useEffect, useRef } from "react";
import { getState, setState, subscribe, setCursor, layerOf, runtime, expandGroups } from "@/cad/store";
import { gripsOf } from "@/cad/grips";
import { startGrip } from "@/cad/commands2dx";
import { previewDim } from "@/cad/assoc";
import { renderSheet } from "@/cad/plot";
import { respond, isActive, submitText, run } from "@/cad/engine";
import { makeView, drawEntity, drawGrips, drawSnapMarker, renderOpts } from "@/cad/render2d";
import { entBox, snapPoints, entInter, perpFoot, tangentPts, hitDist, dist, ang, polar, rad, segs, segInter, samplePts, bbox, gctx } from "@/cad/geom";

const boxCache = new WeakMap();
const boxOf = (e) => { let b = boxCache.get(e); if (!b || b.anno !== gctx.anno) { b = entBox(e); b.anno = gctx.anno; boxCache.set(e, b); } return b; };
const visible = (doc) => doc.entities.filter((e) => layerOf(doc, e.layer).on !== false);

function gridStep(scale) {
  const raw = 14 / scale, p = Math.pow(10, Math.floor(Math.log10(raw)));
  return [1, 2, 5, 10].map((k) => k * p).find((s) => s >= raw);
}

function computeSnap(doc, w, v, pr, S) {
  const tol = 12 / v.scale;
  if (S.osnap && pr) {
    const near = visible(doc).filter((e) => { const b = boxOf(e); return w[0] >= b[0] - tol && w[0] <= b[2] + tol && w[1] >= b[1] - tol && w[1] <= b[3] + tol; }).slice(0, 60);
    let best = null;
    const consider = (p, k, bias = 0) => { const d = dist(p, w) - bias; if (d < tol && (!best || d < best.d)) best = { p, k, d }; };
    for (const e of near) for (const s of snapPoints(e)) consider(s.p, s.k, s.k === "end" || s.k === "cen" ? tol * 0.25 : 0);
    for (let i = 0; i < near.length && i < 25; i++) for (let j = i + 1; j < near.length && j < 25; j++) for (const p of entInter(near[i], near[j])) consider(p, "int", tol * 0.3);
    if (pr.base) for (const e of near) {
      if (hitDist(e, w) > tol) continue;
      const f = perpFoot(e, pr.base, w); if (f) consider(f, "perp");
      for (const t of tangentPts(e, pr.base)) consider(t, "tan");
    }
    if (best) return { p: best.p, snap: best };
  }
  let p = w;
  if (S.snap) { const g = gridStep(v.scale) * 1; p = [Math.round(w[0] / g) * g, Math.round(w[1] / g) * g]; }
  if (pr?.base && S.ortho) {
    const dx = p[0] - pr.base[0], dy = p[1] - pr.base[1];
    p = Math.abs(dx) > Math.abs(dy) ? [p[0], pr.base[1]] : [pr.base[0], p[1]];
  } else if (pr?.base && S.polar) {
    const a = ang(pr.base, p), k = Math.round(a / rad(15)) * rad(15);
    if (Math.abs(a - k) < rad(4)) return { p: polar(pr.base, dist(pr.base, p), k), track: k };
  }
  return { p };
}

function inRect(e, r, crossing) {
  const b = boxOf(e), endless = e.type === "xline" || e.type === "ray";
  if (!endless && b[0] >= r[0] && b[2] <= r[2] && b[1] >= r[1] && b[3] <= r[3]) return true;
  if (!crossing || (!endless && (b[2] < r[0] || b[0] > r[2] || b[3] < r[1] || b[1] > r[3]))) return false;
  if (samplePts(e).some((p) => p[0] >= r[0] && p[0] <= r[2] && p[1] >= r[1] && p[1] <= r[3])) return true;
  const edges = [[[r[0], r[1]], [r[2], r[1]]], [[r[2], r[1]], [r[2], r[3]]], [[r[2], r[3]], [r[0], r[3]]], [[r[0], r[3]], [r[0], r[1]]]];
  return segs(e).some((s) => edges.some(([a, bb]) => segInter(s, { t: "line", a, b: bb }).length));
}

export const Canvas2D = () => {
  const cv = useRef(null);
  const st = useRef({ cx: 0, cy: 0, scale: 3, mouse: null, world: [0, 0], snap: null, track: null, pan: null, win: null, hover: null, raf: 0 });

  useEffect(() => {
    const canvas = cv.current, S = st.current;
    const ctx = canvas.getContext("2d");
    const view = () => makeView(S.cx, S.cy, S.scale, canvas.clientWidth, canvas.clientHeight);

    const draw = () => {
      S.raf = 0;
      const W = canvas.clientWidth, H = canvas.clientHeight, dpr = window.devicePixelRatio || 1;
      if (canvas.width !== W * dpr || canvas.height !== H * dpr) { canvas.width = W * dpr; canvas.height = H * dpr; }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const s = getState(), { doc } = s, v = view();
      renderOpts.lw = s.lwDisplay;
      if (s.space === "layout") {
        renderSheet(ctx, W, H, doc);
        ctx.fillStyle = "#C9D1D9"; ctx.font = '11px "IBM Plex Sans", sans-serif';
        ctx.fillText("Pafta görünümü (salt okunur). Düzenlemek için Model sekmesine geçin · PLOT ile PDF/PNG alın", 14, H - 14);
        return;
      }
      ctx.fillStyle = "#0B0D10"; ctx.fillRect(0, 0, W, H);
      if (s.grid) {
        const g = gridStep(S.scale), a = v.toW(0, H), b = v.toW(W, 0);
        ctx.lineWidth = 1;
        for (const [k, col] of [[1, "#14181F"], [5, "#1C222C"]]) {
          ctx.strokeStyle = col; ctx.beginPath();
          const st_ = g * k;
          for (let x = Math.floor(a[0] / st_) * st_; x <= b[0]; x += st_) { const X = Math.round(v.toS([x, 0])[0]) + 0.5; ctx.moveTo(X, 0); ctx.lineTo(X, H); }
          for (let y = Math.floor(a[1] / st_) * st_; y <= b[1]; y += st_) { const Y = Math.round(v.toS([0, y])[1]) + 0.5; ctx.moveTo(0, Y); ctx.lineTo(W, Y); }
          ctx.stroke();
        }
        const o = v.toS([0, 0]);
        ctx.strokeStyle = "#3a2226"; ctx.beginPath(); ctx.moveTo(0, o[1] + 0.5); ctx.lineTo(W, o[1] + 0.5); ctx.stroke();
        ctx.strokeStyle = "#1f3a26"; ctx.beginPath(); ctx.moveTo(o[0] + 0.5, 0); ctx.lineTo(o[0] + 0.5, H); ctx.stroke();
      }
      const sel = new Set(s.selection);
      for (const e of visible(doc)) {
        if (sel.has(e.id)) continue;
        drawEntity(ctx, v, doc, e, e.id === S.hover ? { width: 2.5 } : {});
      }
      for (const e of doc.entities) if (sel.has(e.id)) { drawEntity(ctx, v, doc, e, { color: "#5AB0FF", dash: [6, 4], width: 1.5 }); if (!s.prompt) drawGrips(ctx, v, e); }
      const pr = s.prompt;
      if (pr?.preview && S.mouse) {
        try { const scaled = doc.entities.some((e) => e.vs); for (const q of pr.preview(S.world) || []) { const e = scaled && q.type === "dim" ? previewDim(q, doc.entities) : q; drawEntity(ctx, v, doc, { layer: doc.currentLayer, ...e }, { color: "#E6EDF3", dash: e.ltype ? [6, 4] : [] }); } } catch (err) { /* preview of incomplete geometry */ }
      }
      if (pr?.base && S.mouse && (pr.kind === "point" || pr.kind === "dist")) {
        const a = v.toS(pr.base), b = v.toS(S.world);
        ctx.strokeStyle = "#5E6877"; ctx.setLineDash([4, 4]); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
      }
      if (S.track != null && pr?.base) {
        const a = v.toS(pr.base), b = v.toS(polar(pr.base, 1e5, S.track));
        ctx.strokeStyle = "#00E676"; ctx.setLineDash([2, 5]); ctx.beginPath(); ctx.moveTo(...a); ctx.lineTo(...b); ctx.stroke(); ctx.setLineDash([]);
      }
      if (S.win && S.mouse) {
        const [x0, y0] = v.toS(S.win), [x1, y1] = S.mouse, crossing = x1 < x0;
        ctx.fillStyle = crossing ? "rgba(48,209,88,0.12)" : "rgba(10,132,255,0.14)";
        ctx.strokeStyle = crossing ? "#30D158" : "#0A84FF";
        ctx.setLineDash(crossing ? [6, 4] : []);
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.strokeRect(x0, y0, x1 - x0, y1 - y0); ctx.setLineDash([]);
      }
      if (S.snap) drawSnapMarker(ctx, v, S.snap);
      // UCS icon
      ctx.lineWidth = 2; ctx.font = '11px "IBM Plex Mono", monospace';
      ctx.strokeStyle = "#FF453A"; ctx.beginPath(); ctx.moveTo(24, H - 24); ctx.lineTo(70, H - 24); ctx.stroke(); ctx.fillStyle = "#FF453A"; ctx.fillText("X", 74, H - 20);
      ctx.strokeStyle = "#30D158"; ctx.beginPath(); ctx.moveTo(24, H - 24); ctx.lineTo(24, H - 70); ctx.stroke(); ctx.fillStyle = "#30D158"; ctx.fillText("Y", 20, H - 76);
      // crosshair
      if (S.mouse) {
        const [x, y] = v.toS(S.world), pickMode = !pr || pr.kind === "select" || pr.kind === "entity";
        ctx.lineWidth = 1; ctx.strokeStyle = "rgba(230,237,243,0.85)"; ctx.beginPath();
        ctx.moveTo(0, y + 0.5); ctx.lineTo(W, y + 0.5); ctx.moveTo(x + 0.5, 0); ctx.lineTo(x + 0.5, H); ctx.stroke();
        if (pickMode) { ctx.strokeStyle = "#E6EDF3"; ctx.strokeRect(x - 5, y - 5, 10, 10); }
        if (pr?.msg) {
          ctx.font = '11px "IBM Plex Sans", sans-serif';
          const t = pr.msg.length > 60 ? pr.msg.slice(0, 60) + "…" : pr.msg, w = ctx.measureText(t).width + 12;
          ctx.fillStyle = "rgba(30,34,43,0.95)"; ctx.fillRect(x + 18, y + 18, w, 20);
          ctx.strokeStyle = "#3E485C"; ctx.strokeRect(x + 18, y + 18, w, 20);
          ctx.fillStyle = "#C9D1D9"; ctx.fillText(t, x + 24, y + 32);
        }
      }
    };
    const redraw = () => { if (!S.raf) S.raf = requestAnimationFrame(draw); };

    const fit = () => {
      const ents = visible(getState().doc);
      if (!ents.length) { S.cx = 100; S.cy = 60; S.scale = Math.max(0.5, canvas.clientWidth / 300); return redraw(); }
      const b = bbox(ents.flatMap((e) => { const q = boxOf(e); return [[q[0], q[1]], [q[2], q[3]]]; }).filter((p) => isFinite(p[0]) && Math.abs(p[0]) < 1e7));
      S.cx = (b[0] + b[2]) / 2; S.cy = (b[1] + b[3]) / 2;
      S.scale = Math.min(canvas.clientWidth / Math.max(b[2] - b[0], 1e-3), canvas.clientHeight / Math.max(b[3] - b[1], 1e-3)) * 0.85;
      redraw();
    };
    S.cx = 100; S.cy = 60; S.scale = Math.max(1, canvas.clientWidth / 320);
    const zoom = (k) => { S.scale *= k; redraw(); };
    const pan = (d) => { S.cx -= d[0]; S.cy -= d[1]; redraw(); };
    const self = { fit, redraw, zoom, pan };
    runtime.view2d = self;
    canvas.addEventListener("mouseenter", () => { runtime.view2d = self; });

    const pickEnt = (w, locked) => {
      const s = getState(), tol = 7 / S.scale;
      let best = null, bd = tol;
      for (const e of visible(s.doc)) {
        if (!locked && layerOf(s.doc, e.layer).locked) continue;
        const b = boxOf(e);
        if (e.type !== "xline" && e.type !== "ray" && (w[0] < b[0] - tol || w[0] > b[2] + tol || w[1] < b[1] - tol || w[1] > b[3] + tol)) continue;
        // a hatch gives way to anything else within reach, such as its own boundary
        const h = hitDist(e, w), d = e.type === "hatch" && h <= tol ? tol : h;
        if (d < bd || (d === bd && (!best || e.type !== "hatch"))) { bd = d; best = e; }
      }
      return best;
    };

    const local = (ev) => { const r = canvas.getBoundingClientRect(); return [ev.clientX - r.left, ev.clientY - r.top]; };

    const onMove = (ev) => {
      const m = local(ev);
      if (S.pan) { S.cx -= (m[0] - S.pan[0]) / S.scale; S.cy += (m[1] - S.pan[1]) / S.scale; S.pan = m; }
      S.mouse = m;
      const s = getState(), raw = view().toW(...m), pr = s.prompt;
      const wantsPoint = pr && ["point", "dist", "point3d"].includes(pr.kind);
      const r = wantsPoint ? computeSnap(s.doc, raw, view(), pr, s) : { p: raw };
      S.world = r.p; S.snap = r.snap || null; S.track = r.track ?? null;
      S.hover = !wantsPoint && !S.win ? pickEnt(raw)?.id || null : null;
      setCursor(S.world);
      redraw();
    };

    const finishWindow = (m) => {
      const a = S.win, b = view().toW(...m), crossing = m[0] < view().toS(a)[0];
      const r = [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[0], b[0]), Math.max(a[1], b[1])];
      S.win = null;
      const s = getState();
      const ids = visible(s.doc).filter((e) => !layerOf(s.doc, e.layer).locked && inRect(e, r, crossing)).map((e) => e.id);
      setState({ selection: expandGroups([...new Set([...s.selection, ...ids])]), selWin: r });
    };

    const onDown = (ev) => {
      canvas.focus();
      const m = local(ev);
      if (ev.button === 1) { S.pan = S.midAt = m; ev.preventDefault(); return; }
      if (ev.button !== 0) return;
      const s = getState(), pr = s.prompt, w = view().toW(...m);
      if (pr && ["point", "dist", "point3d"].includes(pr.kind)) {
        onMove(ev);
        return respond(pr.kind === "point3d" ? { type: "point3d", p: [...S.world, 0] } : { type: "point", p: S.world });
      }
      if (pr?.kind === "entity") { const e = pickEnt(w, pr.locked); if (e) respond({ type: "entity", id: e.id, p: w }); return; }
      if (pr && pr.kind !== "select") return;
      if (s.space === "layout") return;
      if (S.win) return finishWindow(m);
      if (!pr && s.selection.length && !ev.shiftKey) {
        const tol = 6 / S.scale;
        for (const id of s.selection) {
          const ent = s.doc.entities.find((x) => x.id === id);
          const g = ent && gripsOf(ent).find((q) => Math.abs(q.p[0] - w[0]) < tol && Math.abs(q.p[1] - w[1]) < tol);
          if (g) { startGrip(id, g); return; }
        }
      }
      const e = pickEnt(w);
      if (e) {
        const sel = s.selection, grp = expandGroups([e.id]);
        setState({ selection: ev.shiftKey ? sel.filter((i) => !grp.includes(i)) : [...new Set([...sel, ...grp])], selWin: null });
      } else { S.win = w; S.downAt = m; }
      redraw();
    };
    const onUp = (ev) => {
      if (ev.button === 1) S.pan = null;
      if (ev.button === 0 && S.win && S.downAt) {
        const m = local(ev);
        if (Math.hypot(m[0] - S.downAt[0], m[1] - S.downAt[1]) > 6) finishWindow(m);
        S.downAt = null;
      }
    };
    const onWheel = (ev) => {
      ev.preventDefault();
      const m = local(ev), before = view().toW(...m);
      S.scale *= ev.deltaY < 0 ? 1.18 : 1 / 1.18;
      S.scale = Math.min(Math.max(S.scale, 1e-4), 1e5);
      const after = view().toW(...m);
      S.cx += before[0] - after[0]; S.cy += before[1] - after[1];
      onMove(ev);
    };
    const onCtx = (ev) => { ev.preventDefault(); if (isActive() || !getState().selection.length) submitText(""); };
    const onLeave = () => { S.mouse = null; S.snap = null; redraw(); };
    // double middle click fits the view; the click that ends a pan does not count
    const onDbl = (ev) => {
      if (ev.button !== 1) return;
      const m = local(ev), still = S.midAt && Math.hypot(m[0] - S.midAt[0], m[1] - S.midAt[1]) < 4, t = Date.now();
      if (still && t - (S.midT || 0) < 450) { S.midT = 0; fit(); } else S.midT = still ? t : 0;
    };
    const onDblClick = (ev) => {
      if (isActive()) return;
      const w = view().toW(...local(ev)), e = pickEnt(w);
      if (!e) return;
      const cmd = e.type === "sym" ? "SYMEDIT" : e.type === "table" ? "TABLEDIT" : ["text", "dim", "leader"].includes(e.type) ? "TEXTEDIT" : null;
      if (cmd) { setState({ selection: [] }); run(cmd); respond({ type: "entity", id: e.id, p: w }); }
    };
    canvas.addEventListener("dblclick", onDblClick);

    canvas.addEventListener("mousemove", onMove);
    canvas.addEventListener("mousedown", onDown);
    window.addEventListener("mouseup", onUp);
    canvas.addEventListener("wheel", onWheel, { passive: false });
    canvas.addEventListener("contextmenu", onCtx);
    canvas.addEventListener("mouseleave", onLeave);
    canvas.addEventListener("auxclick", onDbl);
    const ro = new ResizeObserver(redraw); ro.observe(canvas);
    let last = {};
    const unsub = subscribe(() => {
      const s = getState();
      if (s.zoomFit2d !== last.zf) { last.zf = s.zoomFit2d; if (s.zoomFit2d) setTimeout(fit, 0); }
      if (s.zoomWindow !== last.zw && s.zoomWindow) {
        last.zw = s.zoomWindow;
        const [a, b] = s.zoomWindow;
        S.cx = (a[0] + b[0]) / 2; S.cy = (a[1] + b[1]) / 2;
        S.scale = Math.min(canvas.clientWidth / Math.abs(b[0] - a[0] || 1), canvas.clientHeight / Math.abs(b[1] - a[1] || 1));
      }
      if (!s.prompt || s.prompt.kind !== "select") S.win = s.prompt ? null : S.win;
      redraw();
    });
    redraw();
    return () => {
      unsub(); ro.disconnect();
      canvas.removeEventListener("mousemove", onMove); canvas.removeEventListener("mousedown", onDown);
      window.removeEventListener("mouseup", onUp); canvas.removeEventListener("wheel", onWheel);
      canvas.removeEventListener("contextmenu", onCtx); canvas.removeEventListener("mouseleave", onLeave);
      canvas.removeEventListener("auxclick", onDbl);
    };
  }, []);

  return <canvas ref={cv} tabIndex={0} data-testid="cad-canvas-2d" className="block h-full w-full outline-none" style={{ cursor: "none" }} />;
};
