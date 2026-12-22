// Lists beside the model: its 3D sizes and tolerances, and the views that were written on.
import { setState, useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { KINDS, said, solve } from "@/cad/pmi";
import { dropPmi } from "@/cad/commandsPmi";
import { dropMarkView, openMark } from "@/cad/commandsMark";
import { Icon } from "./Icon";

const NONE = [];
const head = "border-b border-[#2B3240] bg-[#151820] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#6B7585]";
export const PmiList = () => {
  const L = useStore((s) => s.doc.pmi) || NONE, bodies = useStore((s) => s.bodies), on = useStore((s) => s.selPmi), shown = useStore((s) => s.showPmi !== false);
  if (!L.length) return null;
  return (
    <>
      <div className={`${head} flex items-center justify-between`}><span>3B Ölçüler ({L.length})</span><button data-testid="pmi-eye" title="Göster / gizle" onClick={() => setState({ showPmi: !shown })} className="hover:text-white"><Icon name={shown ? "Eye" : "EyeOff"} size={12} /></button></div>
      <div className="max-h-64 overflow-y-auto py-1" data-testid="pmi-list">
        {L.map((e) => {
          const r = solve(e, bodies);
          return (
            <div key={e.id} data-testid="pmi-row" title={r.error || KINDS[e.k]} onClick={() => setState({ selPmi: e.id, selectedFeature: null, pick3d: e.refs.map((ref) => ({ ref })) })} onDoubleClick={() => run("PMIEDIT")}
              className={`group flex cursor-pointer items-center gap-2 px-3 py-[2px] text-[11.5px] ${on === e.id ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>
              <span className="w-24 truncate text-[10.5px] text-[#8C97A7]">{KINDS[e.k]}</span><span className={`flex-1 truncate font-mono ${r.error ? "text-[#FF6B6B]" : ""}`}>{said(e, r)}</span>
              <button title="Sil" onClick={(ev) => { ev.stopPropagation(); dropPmi(e.id); }} className="opacity-0 hover:text-[#FF6B6B] group-hover:opacity-100"><Icon name="Trash2" size={12} /></button>
            </div>
          );
        })}
      </div>
    </>
  );
};
export const MarkList = () => {
  const L = useStore((s) => s.doc.marks) || NONE, on = useStore((s) => s.markup?.id);
  if (!L.length) return null;
  return (
    <>
      <div className={head}>İşaretlemeler ({L.length})</div>
      <div className="py-1" data-testid="mark-list">
        {L.map((m) => (
          <div key={m.id} data-testid="mark-row" onClick={() => openMark(m.id)} className={`group flex cursor-pointer items-center gap-2 px-3 py-[2px] text-[11.5px] ${on === m.id ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>
            <Icon name="Highlighter" size={12} /><span className="flex-1 truncate">{m.name}</span><span className="text-[10px] text-[#5E6877]">{m.items.length}</span>
            <button title="Sil" onClick={(ev) => { ev.stopPropagation(); dropMarkView(m.id); }} className="opacity-0 hover:text-[#FF6B6B] group-hover:opacity-100"><Icon name="Trash2" size={12} /></button>
          </div>
        ))}
      </div>
    </>
  );
};
