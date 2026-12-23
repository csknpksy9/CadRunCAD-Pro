// The tools for drawing over a view of the model.
import { runtime, setState, useStore } from "@/cad/store";
import { COLORS, TOOLS, markOf, pickTool, writeMark } from "@/cad/marks";
import { Icon } from "./Icon";

export const MarkupBar = () => {
  const M = useStore((s) => s.markup), m = useStore(markOf);
  if (!M || !m) return null;
  const btn = (on) => `rounded border px-1.5 py-1 ${on ? "border-[#00E5FF] bg-[#00E5FF]/20 text-white" : "border-transparent text-[#C9D1D9] hover:border-[#3E485C]"}`;
  const done = (v) => { const { id } = M.edit; setState((s) => ({ markup: { ...s.markup, edit: null } })); writeMark(id, v.trim()); };
  return (
    <>
      <div className="absolute left-1/2 top-2 flex -translate-x-1/2 items-center gap-1 rounded border border-[#2B3240] bg-[#171B23]/95 px-2 py-1 text-[11px]" data-testid="markup-bar">
        <span className="pr-1 text-[#FF9F0A]">{m.name}</span>
        {TOOLS.map(([k, l, icon]) => <button key={k} title={l} data-testid={`mark-${k}`} className={btn(M.tool === k)} onClick={() => pickTool(k)}><Icon name={icon} size={14} /></button>)}
        {COLORS.map((c) => <button key={c} title="Renk" data-testid={`mark-color-${c.slice(1)}`} onClick={() => setState({ markup: { ...M, color: c } })} className={`h-4 w-4 rounded-full border-2 ${M.color === c ? "border-[#00E5FF]" : "border-transparent"}`} style={{ background: c }} />)}
        <button className={btn(false)} data-testid="mark-view" onClick={() => runtime.view3d.goto(m.cam)}>Bakışa dön</button>
        <button className={btn(false)} data-testid="mark-close" onClick={() => setState({ markup: null })}>Kapat</button>
      </div>
      {M.edit && <input autoFocus data-testid="mark-text" placeholder="Not yazıp Enter'a basın" className="absolute w-52 rounded border border-[#00E5FF] bg-[#171B23] px-2 py-1 text-[12px] text-white outline-none" style={{ left: M.edit.x, top: M.edit.y - 14 }} onBlur={(e) => done(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") e.currentTarget.blur(); if (e.key === "Escape") { e.stopPropagation(); e.currentTarget.value = ""; e.currentTarget.blur(); } }} />}
    </>
  );
};
