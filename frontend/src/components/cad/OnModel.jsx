// What floats over the 3D view: the sizes of the feature that is being edited, and the buttons beside a clicked face.
import { useEffect, useMemo, useRef, useState } from "react";
import { useStore, getState, runtime } from "@/cad/store";
import { fits, run } from "@/cad/engine";
import { editFeature, editItems, editLines, endEdit, sketchesOf } from "@/cad/editmodel";
import { openSketch } from "@/cad/commandsSketch";
import { isComponent } from "@/cad/parts";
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

const Edit3D = ({ id }) => {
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
  const sk = sketchesOf(f, doc.features)[0];
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden" data-testid="edit3d">
      <svg ref={svg} className="absolute inset-0 h-full w-full"><path fill="none" stroke="#00E5FF" strokeWidth="2" /><path fill="none" stroke="#FFB300" strokeWidth="1" /></svg>
      {items.map((q) => <Size key={q.key} q={q} open={open === q.key} onOpen={setOpen} set={(el) => (el ? boxes.current.set(q.key, el) : boxes.current.delete(q.key))} />)}
      <div className="pointer-events-auto absolute left-1/2 top-3 z-20 flex -translate-x-1/2 items-center gap-2 rounded border border-[#2F3746] bg-[#1B1F28]/95 px-3 py-1.5 text-[12px] text-[#C9D1D9] shadow-lg">
        <span><b className="text-white">{f.name}</b> düzenleniyor. Bir ölçüye tıklayın.</span>
        {sk && <button data-testid="edit3d-sketch" onClick={() => openSketch(sk)} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Taslağı aç</button>}
        <button data-testid="edit3d-done" onClick={endEdit} className="rounded bg-[#0A84FF] px-2 py-0.5 text-white hover:bg-[#2B95FF]">Bitti</button>
      </div>
    </div>
  );
};

const FaceBar = ({ q }) => {
  const box = useRef(null), feats = useStore((s) => s.doc.features), f = feats.find((x) => x.id === q.ref.f?.split("/")[0]);
  useEachFrame((at) => { const [x, y] = at(q.p), w = box.current?.offsetWidth || 0, [W] = runtime.view3d.overlay.size(); if (box.current) box.current.style.transform = `translate(${Math.max(4, Math.min(x + 16, W - w - 4)).toFixed(0)}px, ${Math.max(4, y - 54).toFixed(0)}px)`; });
  const B = ({ id, icon, children, ...o }) => <button data-testid={`face-${id}`} className="flex items-center gap-1 rounded px-1.5 py-1 hover:bg-[#2B3240] hover:text-white" {...o}><Icon name={icon} size={13} />{children}</button>;
  return (
    <div ref={box} className="absolute left-0 top-0 z-10 flex items-center rounded border border-[#2F3746] bg-[#1B1F28]/95 p-0.5 text-[11.5px] text-[#C9D1D9] shadow-lg" data-testid="face-bar">
      <B id="sketch" icon="PencilRuler" onClick={() => run("SKETCH3D")} title="Bu yüzeyde yeni bir taslak açar">{q.ref.f ? "Bu yüze çiz" : "Bu düzleme çiz"}</B>
      {f && !isComponent(f) && <B id="edit" icon="Ruler" onClick={() => editFeature(f.id)} title="Çift tıklamak da açar">Ölçüleri düzenle</B>}
    </div>
  );
};

export const OnModel = () => {
  const edit = useStore((s) => s.edit3d), picks = useStore((s) => s.pick3d), free = useStore((s) => s.mode === "3d" && !s.prompt && !s.markup && !s.lookPanel && !s.sim.view && !["cam", "sim", "hazirlik"].includes(s.ribbon));
  if (!free) return null;
  if (edit) return <Edit3D id={edit} />;
  return picks.length === 1 && picks[0].p && fits(picks[0], ["plane"]) ? <FaceBar q={picks[0]} /> : null;
};
