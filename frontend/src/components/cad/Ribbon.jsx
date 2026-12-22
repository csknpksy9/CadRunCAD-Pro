import { idSet, entById } from "@/cad/lookup";
import { RIBBON } from "@/cad/menus";
import { run } from "@/cad/engine";
import { useStore, setState, getState, setEntities } from "@/cad/store";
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

const COLORS = [["BYLAYER", "KatmanaGöre"], ["#ff0000", "Kırmızı"], ["#ffff00", "Sarı"], ["#00ff00", "Yeşil"], ["#00ffff", "Camgöbeği"], ["#0000ff", "Mavi"], ["#ff00ff", "Eflatun"], ["#ffffff", "Beyaz"], ["#808080", "Gri"], ["#ff7f00", "Turuncu"]];
const LTYPES = ["BYLAYER", "Continuous", "Dashed", "Hidden", "Center", "Dot"];
const LWS = [0, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1.0, 1.4, 2.0];
const SEL = "h-[22px] w-[150px] rounded border border-[#3E485C] bg-[#1A1E27] px-1 text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]";
const PropSelects = () => {
  const doc = useStore((s) => s.doc);
  const sel = useStore((s) => s.selection);
  const first = sel.length ? entById(doc.entities, sel[0]) : null;
  const val = (k, cur) => (first ? first[k] ?? "BYLAYER" : doc[cur] ?? "BYLAYER");
  const apply = (k, cur, v) => {
    const none = v === "BYLAYER" || (k === "lw" && !v);
    if (sel.length) setEntities((l) => l.map((e) => (idSet(sel).has(e.id) ? { ...e, [k]: none ? (k === "color" ? "BYLAYER" : undefined) : v } : e)));
    else setState((s) => ({ doc: { ...s.doc, [cur]: none ? (k === "lw" ? 0 : "BYLAYER") : v } }));
  };
  const c = val("color", "curColor");
  return (
    <div className="flex flex-col gap-1 pt-0.5">
      <select data-testid="ribbon-color-select" className={SEL} value={COLORS.some((x) => x[0] === c) ? c : "custom"} onChange={(e) => apply("color", "curColor", e.target.value)}>
        {COLORS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        {!COLORS.some((x) => x[0] === c) && <option value="custom">{c}</option>}
      </select>
      <select data-testid="ribbon-ltype-select" className={SEL} value={val("ltype", "curLtype")} onChange={(e) => apply("ltype", "curLtype", e.target.value)}>
        {LTYPES.map((v) => <option key={v} value={v}>{v === "BYLAYER" ? "KatmanaGöre" : v}</option>)}
      </select>
      <select data-testid="ribbon-lw-select" className={SEL} value={first ? first.lw ?? 0 : doc.curLw ?? 0} onChange={(e) => apply("lw", "curLw", +e.target.value)}>
        {LWS.map((v) => <option key={v} value={v}>{v ? `${v.toFixed(2)} mm` : "KatmanaGöre"}</option>)}
      </select>
    </div>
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
      className={`flex h-[22px] items-center gap-1.5 whitespace-nowrap rounded px-1.5 text-[10.5px] transition-colors hover:bg-[#343D4E] ${active ? "bg-[#00E5FF]/20 text-[#00E5FF]" : "text-[#D0D7DE]"}`}>
      <Icon name={icon} size={14} />
      <span>{label}</span>
    </button>
  );
};

export const Ribbon = () => {
  const tab = useStore((s) => s.ribbon);
  const panels = RIBBON[tab].panels;
  const sketch = useStore((s) => s.doc.space?.kind === "sketch");
  const pick = (k) => setState({ ribbon: k, mode: ["3b", "yuzey", "profil", "montaj", "cam"].includes(k) ? "3d" : "2d", ...(["3b", "yuzey", "profil", "montaj", "cam"].includes(k) ? { ghost: null } : {}) });
  return (
    <div className="z-20 flex select-none flex-col border-b border-[#1A1D24] bg-[#252B37] shadow-md" data-testid="ribbon">
      <div className="flex h-[28px] items-end gap-0.5 bg-[#1E222B] px-2">
        {Object.entries(RIBBON).filter(([k]) => k !== "taslak" || sketch).map(([k, r]) => (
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
                {p.props && <PropSelects />}
              </div>
              <div className="pb-0.5 text-center text-[10px] font-medium uppercase tracking-wider text-[#6B7585]">{p.title}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
