import { useEffect, useRef } from "react";
import { useStore, setState, runtime } from "@/cad/store";
import { fmt } from "@/cad/geom";
import { run, toUcs } from "@/cad/engine";
import { log } from "@/cad/store";

const UNIT_LABEL = { 0: "birimsiz", 1: "inç", 2: "ft", 4: "mm", 5: "cm", 6: "m" };
const Toggle = ({ k, label, fkey }) => {
  const on = useStore((s) => s[k]);
  return (
    <button data-testid={`status-${k}-toggle`} onContextMenu={(e) => { e.preventDefault(); run("DSETTINGS"); }} data-active={on} title={`${label} (${fkey})`}
      onClick={() => { setState({ [k]: !on }); log(`<${label} ${!on ? "açık" : "kapalı"}>`); }}
      className="cursor-pointer rounded border border-transparent px-2 py-0.5 font-mono text-[11px] transition-colors hover:bg-[#2A313E] data-[active=true]:border-[#00E5FF]/40 data-[active=true]:bg-[#00E5FF]/20 data-[active=true]:font-bold data-[active=true]:text-[#00E5FF]">
      {label}
    </button>
  );
};

export const StatusBar = () => {
  const coord = useRef(null);
  const mode = useStore((s) => s.mode);
  const building = useStore((s) => s.building);
  const nEnt = useStore((s) => s.doc.entities.length);
  const nBody = useStore((s) => s.bodies.length);
  const layer = useStore((s) => s.doc.currentLayer);
  const nSel = useStore((s) => s.selection.length);
  const space = useStore((s) => { const k = s.doc.space?.kind; return k === "layout" ? "KÂĞIT" : k === "vp" ? "PAFTA İÇİ MODEL" : k === "block" ? "BLOK" : k === "sketch" ? "TASLAK" : "MODEL"; });
  const unit = useStore((s) => UNIT_LABEL[s.doc.settings.insunits ?? 4]);
  useEffect(() => {
    const f = (w) => { const p = toUcs(w); if (coord.current) coord.current.textContent = `${fmt(p[0], 3)}, ${fmt(p[1], 3)}, 0.000`; };
    runtime.cursorSubs.add(f);
    return () => runtime.cursorSubs.delete(f);
  }, []);
  return (
    <div className="z-30 flex h-[26px] select-none items-center justify-between border-t border-[#2A313E] bg-[#181B22] px-3 text-[11px] text-[#8C97A7]" data-testid="status-bar">
      <div className="flex items-center gap-3">
        <span ref={coord} className="w-[190px] font-mono text-[#C9D1D9]" data-testid="status-coords">0.000, 0.000, 0.000</span>
        <div className="flex rounded border border-[#2A313E]">
          {["2d", "3d"].map((m) => (
            <button key={m} data-testid={`status-mode-${m}`} onClick={() => setState({ mode: m, ...(m === "3d" ? { ribbon: "3b" } : { ribbon: "giris", area: "2d" }) })}
              className={`px-2 font-mono transition-colors ${mode === m ? "bg-[#00E5FF]/20 text-[#00E5FF]" : "hover:text-white"}`}>
              {m === "2d" ? "MODEL 2B" : "MODEL 3B"}
            </button>
          ))}
        </div>
      </div>
      <div className="flex items-center gap-0.5">
        <Toggle k="grid" label="GRID" fkey="F7" />
        <Toggle k="snap" label="SNAP" fkey="F9" />
        <Toggle k="ortho" label="ORTHO" fkey="F8" />
        <Toggle k="polar" label="POLAR" fkey="F10" />
        <Toggle k="osnap" label="OSNAP" fkey="F3" />
        <Toggle k="otrack" label="OTRACK" fkey="F11" />
        <Toggle k="dyn" label="DYN" fkey="F12" />
        <Toggle k="lwDisplay" label="LWT" fkey="LWDISPLAY" />
      </div>
      <div className="flex items-center gap-3 font-mono">
        {building && <span className="animate-pulse text-[#FFB300]" data-testid="status-building">OCC modeli oluşturuyor…</span>}
        <span data-testid="status-layer">Katman: <span className="text-[#C9D1D9]">{layer}</span></span>
        <span data-testid="status-counts">{nEnt} nesne · {nBody} gövde</span>
        {nSel > 0 && <span className="text-[#5AB0FF]" data-testid="status-selection">{nSel} seçili</span>}
        <span className="text-[#C9D1D9]" data-testid="status-space">{space}</span>
        <button data-testid="status-units" onClick={() => run("UNITS")} className="hover:text-white">{unit}</button>
      </div>
    </div>
  );
};
