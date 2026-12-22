// The commands that usually come next, one click away.
import { useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { likely, setPredict } from "@/cad/predict";
import { Icon } from "./Icon";

export const PredictBar = () => {
  const on = useStore((s) => s.predict), last = useStore((s) => s.predicted), busy = useStore((s) => !!s.activeCmd);
  useStore((s) => s.mode); useStore((s) => s.doc.space?.kind);
  if (!on) return null;
  return (
    <div className="flex h-[28px] items-center gap-1 overflow-hidden border-t border-[#262C38] bg-[#181C25] px-3 text-[11.5px]" data-testid="predict-bar">
      <span className="pr-1 text-[#6B7585]">Sıradaki:</span>
      {likely(last || undefined).map(([c, l, icon]) => (
        <button key={c} title={c} disabled={busy} data-testid={`next-${c}`} onClick={() => run(c)} className="flex shrink-0 items-center gap-1 rounded border border-[#2F3746] px-2 py-[2px] text-[#D1D7E0] hover:border-[#00E5FF] hover:text-white disabled:opacity-40"><Icon name={icon} size={13} />{l}</button>
      ))}
      <button title="Komut tahminini kapat" data-testid="predict-off" onClick={() => setPredict(false)} className="ml-auto text-[#5E6877] hover:text-white"><Icon name="X" size={13} /></button>
    </div>
  );
};
