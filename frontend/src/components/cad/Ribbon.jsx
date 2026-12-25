import { idSet, entById } from "@/cad/lookup";
import { useCallback, useEffect, useRef, useState } from "react";
import { RIBBON } from "@/cad/menus";
import { setPredict } from "@/cad/predict";
import { areaBy } from "@/cad/areas";
import { openTab, setAllTabs, setTab, shownTabs, tabOn, tabsOf } from "@/cad/tabs";
import { run, submitText } from "@/cad/engine";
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

// "CIRCLE 3P" runs CIRCLE and answers its first question with 3P
const start = (cmd) => { const [name, ...more] = cmd.split(" "); run(name); if (more.length && getState().activeCmd === name) submitText(more.join(" ")); };
const slug = (t) => t.toLowerCase().replace(/\s+/g, "-");
const useLit = (cmds) => useStore((s) => cmds.some((c) => (c === "INSTANT3D" ? s.instant : c && s.activeCmd === c.split(" ")[0])));
const useAway = (inside, close) => useEffect(() => {
  const out = (e) => { if (!e.target.closest?.(inside)) close(); }, key = (e) => e.key === "Escape" && close();
  window.addEventListener("mousedown", out); window.addEventListener("keydown", key); window.addEventListener("resize", close);
  return () => { window.removeEventListener("mousedown", out); window.removeEventListener("keydown", key); window.removeEventListener("resize", close); };
}, [inside, close]);

// The related tools of one button
const Drop = ({ at, items, close }) => {
  const now = useStore((s) => s.activeCmd);
  useAway("[data-testid=ribbon-drop],[data-drop=open]", close);
  return (
    <div data-testid="ribbon-drop" role="menu" className="fixed z-50 w-max min-w-[170px] overflow-y-auto rounded-md border border-[#2F3746] bg-[#1E222B] py-1 text-[12px] text-[#D1D7E0] shadow-2xl shadow-black/60"
      style={{ left: Math.max(4, Math.min(at.left, window.innerWidth - 260)), top: at.bottom + 2, maxHeight: window.innerHeight - at.bottom - 10 }}>
      {items.map((t, i) => (t === "-" ? <div key={i} className="my-1 border-t border-[#2F3746]" /> : (
        <button key={t[0]} role="menuitem" data-testid={`ribbon-item-${slug(t[0])}`} title={t[0]} onClick={() => { close(); start(t[0]); }}
          className={`flex w-full items-center gap-2 whitespace-nowrap px-3 py-[5px] text-left hover:bg-[#00E5FF]/15 hover:text-white ${now === t[0] ? "text-[#00E5FF]" : ""}`}>
          <Icon name={t[2]} size={15} />{t[1]}
        </button>
      )))}
    </div>
  );
};

const Tool = ({ t }) => {
  const [cmd, label, icon, big, items] = t, [at, setAt] = useState(null), box = useRef(null), close = useCallback(() => setAt(null), []);
  const lit = useLit([cmd, ...(items || []).filter((x) => x !== "-").map((x) => x[0])]);
  const flip = () => setAt(at ? null : box.current.getBoundingClientRect()), id = slug(cmd || label);
  const look = at ? "bg-[#343D4E] text-white" : lit ? "bg-[#00E5FF]/20 text-[#00E5FF]" : big ? "text-[#E0E6ED]" : "text-[#D0D7DE]", hover = "transition-colors hover:bg-[#343D4E]";
  const arrow = <Icon name="ChevronDown" size={11} className="shrink-0 opacity-70" />;
  return (
    <div ref={box} data-drop={at ? "open" : undefined} className={`flex rounded ${big ? "h-[66px]" : "h-[22px]"} ${look}`}>
      <button data-testid={cmd ? `ribbon-${id}` : `ribbon-menu-${id}`} onClick={() => (cmd ? (close(), start(cmd)) : flip())} title={cmd || label} aria-haspopup={cmd ? undefined : "menu"}
        className={`flex items-center gap-1 rounded px-1.5 text-[10.5px] ${big ? "min-w-[52px] justify-center py-1 leading-tight" : "whitespace-nowrap"} ${hover}`}>
        <span className={`flex items-center ${big ? "max-w-[76px] flex-col gap-1 text-center" : "gap-1.5"}`}><Icon name={icon} size={big ? 22 : 14} className="shrink-0" />{label}</span>
        {!cmd && arrow}
      </button>
      {cmd && items && <button data-testid={`ribbon-menu-${id}`} onClick={flip} title={`${label}: diğer seçenekler`} aria-label={`${label}: diğer seçenekler`} aria-haspopup="menu" className={`grid w-[15px] place-items-center rounded ${hover}`}>{arrow}</button>}
      {at && <Drop at={at} items={items} close={close} />}
    </div>
  );
};

const Check = ({ on, children, ...o }) => <button {...o} className="flex w-full items-center gap-2 px-3 py-[5px] text-left hover:bg-[#00E5FF]/15 hover:text-white"><span className={`grid h-4 w-4 shrink-0 place-items-center rounded-sm border ${on ? "border-[#00E5FF] text-[#00E5FF]" : "border-[#4A5568]"}`}>{on && <Icon name="Check" size={12} />}</span>{children}</button>;
// Which tabs of the work area are shown
const TabMenu = ({ x, own, tab, area, allTabs, close }) => {
  const predict = useStore((s) => s.predict), home = areaBy(area).tabs[0];
  useAway("[data-testid=tab-menu],[data-testid=ribbon-tabs-menu]", close);
  const flip = (k) => { const on = !tabOn(k, own); setTab(k, on); if (!on && k === tab) openTab(home); };
  return (
    <div data-testid="tab-menu" className="fixed top-[88px] z-50 max-h-[calc(100vh-100px)] w-[250px] overflow-y-auto rounded-md border border-[#2F3746] bg-[#1E222B] py-1 text-[12px] text-[#D1D7E0] shadow-2xl shadow-black/60" style={{ left: Math.max(4, Math.min(x, window.innerWidth - 260)) }}>
      <Check on={allTabs} data-testid="tab-toggle-all" onClick={() => { setAllTabs(!allTabs); close(); }}>Bütün alanları bir arada göster</Check>
      <div className="mt-1 border-t border-[#2F3746] px-3 pb-1 pt-1.5 text-[10.5px] text-[#8C97A7]">{allTabs ? "Bütün sekmeler" : `${areaBy(area).label} sekmeleri`}</div>
      {tabsOf({ area, allTabs }).filter((k) => k !== home).map((k) => <Check key={k} on={tabOn(k, own)} data-testid={`tab-toggle-${k}`} onClick={() => flip(k)}>{RIBBON[k].label}</Check>)}
      <div className="my-1 border-t border-[#2F3746]" />
      <Check on={predict} data-testid="tab-toggle-predict" onClick={() => setPredict(!predict)}>Komut Tahmini</Check>
    </div>
  );
};

export const Ribbon = () => {
  const tab = useStore((s) => s.ribbon);
  const panels = RIBBON[tab].panels;
  const sketch = useStore((s) => s.doc.space?.kind === "sketch");
  const area = useStore((s) => s.area), allTabs = useStore((s) => s.allTabs), { color } = areaBy(area);
  const own = useStore((s) => s.ribbonTabs), [menu, setMenu] = useState(null), hide = useCallback(() => setMenu(null), []);
  return (
    <div className="z-[35] flex select-none flex-col border-b border-[#1A1D24] bg-[#252B37] shadow-md" data-testid="ribbon" style={{ borderTop: `2px solid ${color}` }}>
      <div className="flex h-[28px] items-end gap-0.5 overflow-x-auto overflow-y-hidden bg-[#1E222B] px-2 [scrollbar-width:none]" onContextMenu={(e) => { e.preventDefault(); setMenu(e.clientX); }}>
        {shownTabs({ area, allTabs, sketch, ribbon: tab, ribbonTabs: own }).map((k) => (
          <button key={k} data-testid={`ribbon-tab-${k}`} onClick={() => openTab(k)} style={tab === k ? { color } : undefined}
            className={`h-[24px] shrink-0 whitespace-nowrap rounded-t px-2.5 text-[11.5px] font-semibold tracking-wide transition-colors ${tab === k ? "bg-[#252B37]" : "text-[#9DA7B3] hover:text-white"}`}>
            {RIBBON[k].label}
          </button>
        ))}
        <button data-testid="ribbon-tabs-menu" title="Sekmeleri göster veya gizle" onClick={(e) => setMenu(menu == null ? e.clientX : null)} className="mb-[3px] ml-1 flex h-[18px] shrink-0 items-center gap-1 whitespace-nowrap rounded px-1.5 text-[11px] text-[#9DA7B3] hover:bg-[#343D4E] hover:text-white"><Icon name="ListChecks" size={13} />Sekmeler</button>
      </div>
      {menu != null && <TabMenu x={menu} own={own} tab={tab} area={area} allTabs={allTabs} close={hide} />}
      <div className="flex h-[92px] items-stretch overflow-x-auto px-1">
        {panels.map((p) => {
          const big = p.tools.filter((t) => t[3]), small = p.tools.filter((t) => !t[3]);
          return (
            <div key={p.title} className="flex flex-col border-r border-[#323A4A] px-1.5 pt-1" data-testid={`ribbon-panel-${p.title.toLowerCase().replace(/\s+/g, "-")}`}>
              <div className="flex flex-1 items-start gap-0.5">
                {big.map((t) => <Tool key={tab + t[0] + t[1]} t={t} />)}
                {small.length > 0 && !p.layers && (
                  <div className="grid grid-flow-col grid-rows-3 gap-x-0.5">
                    {small.map((t) => <Tool key={tab + t[0] + t[1]} t={t} />)}
                  </div>
                )}
                {p.layers && <div className="flex flex-col gap-1 pt-1"><LayerSelect />{small.map((t) => <Tool key={t[0] + t[1]} t={t} />)}</div>}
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
