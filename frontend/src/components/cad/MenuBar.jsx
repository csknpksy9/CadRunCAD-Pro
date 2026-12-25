import { useEffect, useRef, useState } from "react";
import { MENUS } from "@/cad/menus";
import { AREAS, itemsOf, menusOf } from "@/cad/areas";
import { goArea } from "@/cad/tabs";
import { useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/(^-|-$)/g, "");

// One large button for each kind of work
const AreaBar = () => {
  const area = useStore((s) => s.area);
  return (
    <nav aria-label="Çalışma alanı" className="flex items-center gap-1" data-testid="area-bar">
      {AREAS.map((a) => {
        const on = a.id === area;
        return (
          <button key={a.id} data-testid={`area-${a.id}`} title={a.tip} aria-pressed={on} onClick={() => goArea(a.id)} style={on ? { color: a.color, borderColor: a.color, background: `${a.color}22` } : undefined}
            className={`flex h-[25px] items-center gap-1.5 whitespace-nowrap rounded border px-2.5 text-[12px] font-semibold transition-colors ${on ? "" : "border-transparent text-[#9DA7B3] hover:bg-[#2A313E] hover:text-white"}`}>
            <Icon name={a.icon} size={15} />{a.label}
          </button>
        );
      })}
    </nav>
  );
};

export const MenuBar = ({ right }) => {
  const [open, setOpen] = useState(null);
  const ref = useRef(null), area = useStore((s) => s.area), allTabs = useStore((s) => s.allTabs), sketch = useStore((s) => s.doc.space?.kind === "sketch"), mode = useStore((s) => s.mode);
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(null); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);
  const exec = (c) => { setOpen(null); run(c); };
  return (
    <div className="relative z-40 select-none bg-[#1E222B] text-[12px] text-[#D1D7E0]">
      <div className="flex h-[32px] items-center gap-3 border-b border-[#2B3240] px-2">
        <div className="flex items-center text-[#F4F6F8]" data-testid="app-logo"><Logo size={18} /></div>
        <AreaBar />
        <div className="ml-auto flex items-center gap-2">{right}</div>
      </div>
      <div ref={ref} className="flex h-[25px] items-center gap-0.5 px-2" data-testid="menubar">
      {menusOf(MENUS, { area, allTabs, sketch }).map((m) => (
        <div key={m.id} className="relative">
          <button
            data-testid={`menu-${m.id}`}
            onMouseDown={(e) => { e.preventDefault(); setOpen(open === m.id ? null : m.id); }}
            onMouseEnter={() => open && setOpen(m.id)}
            className={`whitespace-nowrap rounded px-1.5 py-0.5 transition-colors ${open === m.id ? "bg-[#2E3646] text-white" : "hover:bg-[#2A313E]"}`}
          >
            {m.label}
          </button>
          {open === m.id && (
            <div className="absolute left-0 top-[24px] max-h-[calc(100vh-70px)] min-w-[260px] overflow-y-auto rounded-md border border-[#2F3746] bg-[#1E222B] py-1 shadow-2xl shadow-black/60" data-testid={`menu-${m.id}-dropdown`}>
              {itemsOf(m, mode, allTabs).map((it, i) =>
                it === "-" ? <div key={i} className="my-1 h-px bg-[#2F3746]" /> : (
                  <button
                    key={i}
                    data-testid={`menu-item-${slug(it.l)}`}
                    onClick={() => exec(it.c)}
                    className={`flex w-full items-center justify-between gap-6 px-3 py-[5px] text-left transition-colors hover:bg-[#00E5FF]/15 hover:text-white ${it.strong ? "font-semibold text-[#00E5FF]" : ""}`}
                  >
                    <span>{it.l}</span>
                    {it.k && <span className="font-mono text-[10px] text-[#5E6877]">{it.k}</span>}
                  </button>
                ),
              )}
            </div>
          )}
        </div>
      ))}
      </div>
    </div>
  );
};
