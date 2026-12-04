import { RIBBON } from "@/cad/menus";
import { run } from "@/cad/engine";
import { useStore, setState, getState } from "@/cad/store";
import { Icon } from "./Icon";

const LayerSelect = () => {
  const doc = useStore((s) => s.doc);
  return (
    <select
      data-testid="ribbon-layer-select"
      value={doc.currentLayer}
      onChange={(e) => setState((s) => ({ doc: { ...s.doc, currentLayer: e.target.value } }))}
      className="h-6 w-[150px] rounded border border-[#3E485C] bg-[#1A1E27] px-1 text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]"
    >
      {doc.layers.map((l) => <option key={l.name} value={l.name}>{l.name}</option>)}
    </select>
  );
};

const Tool = ({ t }) => {
  const [cmd, label, icon, big] = t;
  const active = useStore((s) => s.activeCmd === cmd);
  return big ? (
    <button data-testid={`ribbon-${cmd.toLowerCase()}`} onClick={() => run(cmd)} title={cmd}
      className={`flex min-w-[52px] flex-col items-center justify-center gap-1 rounded px-1.5 py-1 text-[10.5px] leading-tight transition-colors hover:bg-[#343D4E] ${active ? "bg-[#00E5FF]/20 text-[#00E5FF]" : "text-[#E0E6ED]"}`}>
      <Icon name={icon} size={22} />
      <span className="max-w-[70px] text-center">{label}</span>
    </button>
  ) : (
    <button data-testid={`ribbon-${cmd.toLowerCase()}`} onClick={() => run(cmd)} title={cmd}
      className={`flex h-[22px] items-center gap-1.5 rounded px-1.5 text-[10.5px] transition-colors hover:bg-[#343D4E] ${active ? "bg-[#00E5FF]/20 text-[#00E5FF]" : "text-[#D0D7DE]"}`}>
      <Icon name={icon} size={14} />
      <span>{label}</span>
    </button>
  );
};

export const Ribbon = () => {
  const tab = useStore((s) => s.ribbon);
  const panels = RIBBON[tab].panels;
  const pick = (k) => setState({ ribbon: k, mode: k === "3b" ? "3d" : getState().mode === "3d" && k === "giris" ? "2d" : getState().mode });
  return (
    <div className="z-20 flex select-none flex-col border-b border-[#1A1D24] bg-[#252B37] shadow-md" data-testid="ribbon">
      <div className="flex h-[28px] items-end gap-0.5 bg-[#1E222B] px-2">
        {Object.entries(RIBBON).map(([k, r]) => (
          <button key={k} data-testid={`ribbon-tab-${k}`} onClick={() => pick(k)}
            className={`h-[24px] rounded-t px-3 text-[11.5px] font-semibold tracking-wide transition-colors ${tab === k ? "bg-[#252B37] text-[#00E5FF]" : "text-[#9DA7B3] hover:text-white"}`}>
            {r.label}
          </button>
        ))}
      </div>
      <div className="flex h-[92px] items-stretch overflow-x-auto px-1">
        {panels.map((p) => {
          const big = p.tools.filter((t) => t[3]), small = p.tools.filter((t) => !t[3]);
          return (
            <div key={p.title} className="flex flex-col border-r border-[#323A4A] px-1.5 pt-1" data-testid={`ribbon-panel-${p.title.toLowerCase().replace(/\s+/g, "-")}`}>
              <div className="flex flex-1 items-start gap-0.5">
                {big.map((t) => <Tool key={t[0] + t[1]} t={t} />)}
                {small.length > 0 && (
                  <div className="grid grid-flow-col grid-rows-3 gap-x-0.5">
                    {small.map((t) => <Tool key={t[0] + t[1]} t={t} />)}
                  </div>
                )}
                {p.layers && <div className="flex flex-col gap-1 pt-1"><LayerSelect /></div>}
              </div>
              <div className="pb-0.5 text-center text-[10px] font-medium uppercase tracking-wider text-[#6B7585]">{p.title}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
