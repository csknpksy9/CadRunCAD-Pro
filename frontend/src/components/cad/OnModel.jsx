// What floats over the 3D view: the sizes of the feature that is being edited, and the buttons beside a clicked face.
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore, getState, setState, runtime } from "@/cad/store";
import { fits, run } from "@/cad/engine";
import { editFeature, editItems, editLines, endEdit, pullOf, sketchesOf } from "@/cad/editmodel";
import { openSketch } from "@/cad/commandsSketch";
import { isComponent } from "@/cad/parts";
import { entsOf, readShaft, shaftOf, shaftProblems } from "@/cad/shaftedit";
import { setLen } from "@/cad/commandsMach";
import { Icon } from "./Icon";

// Calls f before every picture, with the way from a point of the model to pixels from above left
const useEachFrame = (f) => {
  const last = useRef(f); last.current = f;
  useEffect(() => {
    let raf;
    const go = () => { raf = requestAnimationFrame(go); const o = runtime.view3d?.overlay; if (o) { const h = o.size()[1]; last.current((p) => { const [x, y] = o.at(p); return [x, h - y]; }); } };
    go();
    return () => cancelAnimationFrame(raf);
  }, []);
};

const Size = ({ q, set, open, onOpen }) => {
  const [error, setError] = useState(null), left = useRef(false);
  const done = (t) => { const v = t.trim(); if (!v || v === q.start) return onOpen(null); const e = q.set(v); if (e) setError(typeof e === "string" ? e : "Bu değer uygulanamadı"); else onOpen(null); };
  useEffect(() => { if (!open) { setError(null); left.current = false; } }, [open]);
  return (
    <div ref={set} className={`absolute left-0 top-0 ${open ? "z-30" : "z-10"}`} style={{ visibility: "hidden" }}>
      {open ? (
        <div className="flex -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1">
          <input autoFocus defaultValue={q.start} data-testid="edit3d-input" aria-label={q.name || "Ölçü değeri"} onFocus={(e) => e.target.select()} className={`h-[28px] w-[110px] rounded border border-[#0A84FF] bg-[#0F1217] px-2 text-center font-mono text-[13px] shadow-lg outline-none ${error ? "text-[#FF8A8A]" : "text-white"}`}
            onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") done(e.currentTarget.value); if (e.key === "Escape") { left.current = true; onOpen(null); } }} onBlur={(e) => { if (left.current) return; if (error) onOpen(null); else done(e.currentTarget.value); }} />
          {error && <span className="max-w-[260px] rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="edit3d-error">{error}</span>}
        </div>
      ) : (
        <button data-testid="edit3d-size" onClick={() => onOpen(q.key)} title="Değiştirmek için tıklayın" className={`pointer-events-auto -translate-x-1/2 -translate-y-1/2 whitespace-nowrap rounded border px-1.5 py-[1px] font-mono text-[12px] shadow transition-colors hover:border-[#00E5FF] hover:text-white ${q.own ? "border-[#5AB0FF]/70 bg-[#10263F]/95 text-[#A9D4FF]" : "border-[#FFB300]/60 bg-[#2A2210]/95 text-[#FFD27A]"}`}>
          {q.name && <span className="mr-1 font-sans text-[11px] opacity-80">{q.name}</span>}{q.text}
        </button>
      )}
    </div>
  );
};

// What the other steps of a shaft do when one length changes
const ShaftLength = ({ doc, e }) => {
  const sh = readShaft(e, entsOf(doc, e.roles.prof)), warn = shaftProblems(doc, e), fix = !!e.len?.fix, box = "rounded border border-[#2F3746] bg-[#0F1217] px-1.5 py-0.5 text-[12px] text-white outline-none focus:border-[#0A84FF]";
  if (!sh) return null;
  return (
    <div className="flex flex-col gap-1.5">
      {sh.S.length > 1 && <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
        <label className="flex items-center gap-1.5">Kademe boyu değişince
          <select data-testid="shaft-fix" value={fix ? 1 : 0} onChange={(q) => setLen(e.id, { fix: +q.target.value })} className={box}>
            <option value={0}>toplam boy değişsin</option><option value={1}>toplam boy sabit kalsın</option>
          </select></label>
        <label className="flex items-center gap-1.5" title="Toplam boy sabitken veya toplam boyu değiştirdiğinizde uzayıp kısalacak kademe">Farkı alan kademe
          <select data-testid="shaft-give" value={sh.S[e.len?.give] ? e.len.give : ""} onChange={(q) => setLen(e.id, { give: q.target.value === "" ? null : +q.target.value })} className={box}>
            <option value="">en uzun olan</option>{sh.S.map((s, i) => <option key={i} value={i}>{`${i + 1}. kademe (Ø${+(2 * s.r).toFixed(3)} × ${+(s.x1 - s.x0).toFixed(3)})`.replaceAll(".", ",").replace(",", ".")}</option>)}
          </select></label>
      </div>}
      {warn.map((t) => <p key={t} data-testid="shaft-warn" className="max-w-[640px] rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]">{t}</p>)}
    </div>
  );
};

const Edit3D = ({ id, light }) => {
  const doc = useStore((s) => s.doc), frames = useStore((s) => s.frames), bodies = useStore((s) => s.bodies), [open, setOpen] = useState(null), boxes = useRef(new Map()), svg = useRef(null);
  const f = doc.features.find((x) => x.id === id), { items, lines } = useMemo(() => ({ items: editItems(getState(), id), lines: editLines(getState(), id) }), [doc, frames, bodies, id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { if (!f) endEdit(); }, [f]);
  useEffect(() => { setOpen(null); }, [id]);
  useEachFrame((at) => {
    const d = (L) => L.map((l) => l.map((p, i) => `${i ? "L" : "M"}${at(p).map((v) => v.toFixed(1)).join(" ")}`).join("")).join("");
    if (svg.current) { svg.current.children[0].setAttribute("d", d(lines)); svg.current.children[1].setAttribute("d", d(items.flatMap((q) => q.lines))); }
    for (const q of items) { const el = boxes.current.get(q.key); if (!el) continue; const [x, y] = at(q.at); el.style.transform = `translate(${x.toFixed(1)}px, ${(y + q.row * 24).toFixed(1)}px)`; el.style.visibility = "visible"; }
  });
  if (!f) return null;
  const sk = sketchesOf(f, doc.features)[0], mill = shaftOf(doc, f.id);
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="edit3d">
      <svg ref={svg} className="absolute inset-0 h-full w-full"><path fill="none" stroke="#00E5FF" strokeWidth="2" /><path fill="none" stroke="#FFB300" strokeWidth="1" /></svg>
      {items.map((q) => <Size key={q.key} q={q} open={open === q.key} onOpen={setOpen} set={(el) => (el ? boxes.current.set(q.key, el) : boxes.current.delete(q.key))} />)}
      {!light && <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex w-max max-w-[92%] -translate-x-1/2 flex-col gap-2 rounded border border-[#2F3746] bg-[#1B1F28]/95 px-3 py-1.5 text-[12px] text-[#C9D1D9] shadow-lg">
        <div className="flex items-center gap-2"><span><b className="text-white">{f.name}</b> düzenleniyor. Bir ölçüye tıklayın.</span>
        {sk && <button data-testid="edit3d-sketch" onClick={() => openSketch(sk)} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Taslağı aç</button>}
        <button data-testid="edit3d-done" onClick={endEdit} className="rounded bg-[#0A84FF] px-2 py-0.5 text-white hover:bg-[#2B95FF]">Bitti</button></div>
        {mill && <ShaftLength doc={doc} e={mill} />}
      </div>}
    </div>
  );
};

// An arrow on the end of an extrusion: pulling it changes the height
const Pull = ({ q, pull }) => {
  const box = useRef(null), axis = useRef([0, -1]), hold = useRef(null), [now, setNow] = useState(null);
  useEachFrame((at) => {
    const t = getState().drag3d && getState().pull3d ? getState().drag3d : 0, p = q.p.map((v, i) => v + q.nrm[i] * t), a = at(p), k = 1e-2 * Math.max(1, Math.abs(pull.h)), b = at(p.map((v, i) => v + q.nrm[i] * k)), d = [(b[0] - a[0]) / k, (b[1] - a[1]) / k];
    if (!hold.current) axis.current = d;
    if (box.current) { box.current.style.transform = `translate(${a[0].toFixed(1)}px, ${a[1].toFixed(1)}px) rotate(${((Math.atan2(d[1], d[0]) * 180) / Math.PI + 90).toFixed(1)}deg)`; box.current.style.visibility = Math.hypot(...d) > 1e-6 ? "visible" : "hidden"; }
  });
  const down = (e) => { e.stopPropagation(); e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); hold.current = [e.clientX, e.clientY]; setState({ pull3d: { p: q.p, n: q.nrm, faces: [q.ref] }, drag3d: 0 }); };
  const move = (e) => {
    if (!hold.current) return;
    const d = axis.current, l2 = d[0] ** 2 + d[1] ** 2;
    if (l2 < 1e-9) return;
    const raw = 4 / Math.sqrt(l2), m = 10 ** Math.floor(Math.log10(raw)), step = [1, 2, 5, 10].find((k) => k * m >= raw) * m, t = +(Math.round((((e.clientX - hold.current[0]) * d[0] + (e.clientY - hold.current[1]) * d[1]) / l2) / step) * step).toFixed(6);
    if (pull.to(t) > 0) { setState({ drag3d: t }); setNow(pull.to(t)); }
  };
  const up = () => {
    if (!hold.current) return;
    const t = getState().drag3d;
    hold.current = null; setNow(null); setState({ pull3d: null, drag3d: null });
    if (t && !pull.set(pull.to(t))) setState((s) => ({ pick3d: s.pick3d.map((x) => (x.ref.f === q.ref.f ? { ...x, p: q.p.map((v, i) => v + q.nrm[i] * t) } : x)) }));
  };
  return (
    <div ref={box} className="absolute left-0 top-0 z-20 h-0 w-0" style={{ visibility: "hidden" }}>
      <button data-testid="pull-arrow" title="Boyu değiştirmek için çekin" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="absolute -left-[13px] -top-[58px] h-[58px] w-[26px] cursor-grab touch-none active:cursor-grabbing">
        <svg viewBox="0 0 26 58" className="h-full w-full"><path d="M13 58 L13 22" stroke="#FFB300" strokeWidth="4" /><path d="M13 2 L24 25 L2 25 Z" fill="#FFB300" stroke="#12161F" strokeWidth="1.5" /></svg>
      </button>
      {now != null && <span className="absolute left-4 top-[-74px] whitespace-nowrap rounded bg-[#FFB300] px-1.5 font-mono text-[12px] font-semibold text-black" data-testid="pull-value">{now}</span>}
    </div>
  );
};

// The sizes of the feature of a clicked face, a moment later so that a double click still reaches the model
const Instant = ({ q, f }) => {
  const [on, setOn] = useState(false), key = `${q.ref.f}/${f.id}`, pull = pullOf(getState(), f, q);
  useEffect(() => { setOn(false); const t = setTimeout(() => setOn(true), 350); return () => clearTimeout(t); }, [key]);
  return on ? <><Edit3D id={f.id} light />{pull && <Pull q={q} pull={pull} />}</> : null;
};

const FaceBar = ({ q }) => {
  const box = useRef(null), feats = useStore((s) => s.doc.features), f = feats.find((x) => x.id === (q.ref.plane || q.ref.f?.split("/")[0]));
  useEachFrame((at) => { const [x, y] = at(q.p), w = box.current?.offsetWidth || 0, [W] = runtime.view3d.overlay.size(); if (box.current) box.current.style.transform = `translate(${Math.max(4, Math.min(x + 16, W - w - 4)).toFixed(0)}px, ${Math.max(4, y - 54).toFixed(0)}px)`; });
  const B = ({ id, icon, children, ...o }) => <button data-testid={`face-${id}`} className="flex items-center gap-1 rounded px-1.5 py-1 hover:bg-[#2B3240] hover:text-white" {...o}><Icon name={icon} size={13} />{children}</button>;
  return (
    <div ref={box} className="absolute left-0 top-0 z-10 flex items-center rounded border border-[#2F3746] bg-[#1B1F28]/95 p-0.5 text-[11.5px] text-[#C9D1D9] shadow-lg" data-testid="face-bar">
      <B id="sketch" icon="PencilRuler" onClick={() => run("SKETCH3D")} title="Bu yüzeyde yeni bir taslak açar">{q.ref.f ? "Bu yüze çiz" : "Bu düzleme çiz"}</B>
      <B id="tilt" icon="TriangleRight" onClick={() => run("SKETCHANGLE")} title="Seçeceğiniz kenar etrafında açılı bir düzlem kurar ve üzerinde taslak açar">Açılı çiz</B>
      {f && !isComponent(f) && <B id="edit" icon="Ruler" onClick={() => editFeature(f.id)} title="Çift tıklamak da açar">Ölçüleri düzenle</B>}
    </div>
  );
};

export const OnModel = () => {
  const edit = useStore((s) => s.edit3d), picks = useStore((s) => s.pick3d), free = useStore((s) => s.mode === "3d" && !s.prompt && !s.markup && !s.lookPanel && !s.sim.view && !["cam", "sim", "hazirlik"].includes(s.ribbon));
  const instant = useStore((s) => s.instant), feats = useStore((s) => s.doc.features);
  if (!free) return null;
  if (edit) return <Edit3D id={edit} />;
  const q = picks.length === 1 && picks[0].p ? picks[0] : null, f = instant && q?.ref.f && feats.find((x) => x.id === q.ref.f.split("/")[0]);
  return q && <>{f && !isComponent(f) && <Instant q={q} f={f} />}{fits(q, ["plane"]) && <FaceBar q={q} />}</>;
};
