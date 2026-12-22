// The legend of an analysis and the list of what was found, over the 3D view.
import { useEffect } from "react";
import { commit, runtime, setState, useStore } from "@/cad/store";
import { lookOf } from "@/cad/analysis";
import { again, applyValue, setLook } from "@/cad/commandsEval";
import { NumIn } from "./PanelBits";
import { Icon } from "./Icon";

const btn = "rounded border border-[#2B3240] px-1.5 py-0.5 hover:border-[#00E5FF] hover:text-white";
const show = (a, r) => {
  setState({ analysis: { ...a, mark: r.p || null, line: r.pts || null }, pick3d: (r.refs || []).map(({ body, ...ref }) => ({ ref })), ...(r.feature ? { selectedFeature: r.feature } : {}) });
  if (r.p) runtime.view3d?.look(r.p);
};

export const AnalysisBar = () => {
  const a = useStore((s) => s.analysis), bodies = useStore((s) => s.bodies);
  const stale = a && a.bodies !== bodies;
  useEffect(() => { if (!stale) return undefined; const t = setTimeout(again, 300); return () => clearTimeout(t); }, [stale, bodies]);
  if (!a) return null;
  const L = lookOf(a), legend = L.legend(a), note = a.note || L.note;
  return (
    <div className="absolute left-3 top-3 flex max-h-[calc(100%-60px)] w-[290px] flex-col rounded border border-[#2B3240] bg-[#171B23]/95 text-[11px] text-[#C9D1D9]" data-testid="analysis-bar">
      <div className="flex items-center gap-2 border-b border-[#2B3240] px-2 py-1.5">
        <span className="flex-1 font-semibold text-[#E6EDF3]" data-testid="analysis-title">{a.title || L.title}</span>
        {stale && <span className="text-[#FFB300]">yenileniyor</span>}
        {a.old && !stale && <span className="text-[#FFB300]" title="Komutu yeniden çalıştırın">eski</span>}
        <button data-testid="analysis-close" title="Kapat" onClick={() => setState({ analysis: null, pick3d: [] })} className="text-[#8C97A7] hover:text-white"><Icon name="X" size={14} /></button>
      </div>
      {(legend.length > 0 || L.set.length > 0) && (
        <div className="space-y-1 border-b border-[#2B3240] px-2 py-1.5">
          {legend.map(([c, t]) => <div key={t} className="flex items-center gap-2"><span className="h-3 w-5 shrink-0 rounded-sm" style={{ background: c }} />{t}</div>)}
          {L.set.map(([k, l]) => (
            <label key={k} className="flex items-center gap-2"><span className="flex-1 text-[#8C97A7]">{l}</span><span className="w-20"><NumIn testid={`analysis-${k}`} value={a.o[k]} onChange={(v) => { const x = +String(v).replace(",", "."); if (!(x >= 0) || (x === 0 && k !== "min")) return false; setLook({ [k]: x }); return undefined; }} /></span></label>
          ))}
        </div>
      )}
      {a.rows?.length > 0 && (
        <div className="min-h-0 overflow-y-auto py-1" data-testid="analysis-rows">
          {a.rows.slice(0, 300).map((r, i) => {
            const can = r.p || r.refs?.length || r.pts || r.feature;
            return (
              <div key={i} className="flex items-start gap-1 px-2 py-[3px] hover:bg-[#222938]">
                <button disabled={!can} onClick={() => show(a, r)} className={`flex-1 text-left ${r.bad ? "text-[#FFC46B]" : ""} ${can ? "hover:text-white" : "cursor-default"}`}>{r.text}</button>
                {r.value && <button className={btn} onClick={() => applyValue(r.value)}>Uygula</button>}
                {r.sensor && <button title="Sil" className="text-[#8C97A7] hover:text-[#FF6B6B]" onClick={() => { commit((d) => ({ ...d, sensors: d.sensors.filter((q) => q.id !== r.sensor) })); setState({ analysis: { ...a, rows: a.rows.filter((q) => q !== r) } }); }}><Icon name="Trash2" size={12} /></button>}
              </div>
            );
          })}
          {a.rows.length > 300 && <div className="px-2 text-[#8C97A7]">ve {a.rows.length - 300} satır daha</div>}
        </div>
      )}
      {note && <div className="border-t border-[#2B3240] px-2 py-1.5 text-[10.5px] text-[#8C97A7]">{note}</div>}
    </div>
  );
};
