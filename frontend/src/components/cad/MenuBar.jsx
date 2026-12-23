import { useEffect, useRef, useState } from "react";
import { MENUS } from "@/cad/menus";
import { run } from "@/cad/engine";

const slug = (s) => s.toLowerCase().normalize("NFD").replace(/[^\w]+/g, "-").replace(/(^-|-$)/g, "");

export const MenuBar = ({ right }) => {
  const [open, setOpen] = useState(null);
  const ref = useRef(null);
  useEffect(() => {
    const close = (e) => { if (!ref.current?.contains(e.target)) setOpen(null); };
    window.addEventListener("mousedown", close);
    return () => window.removeEventListener("mousedown", close);
  }, []);
  const exec = (c) => { setOpen(null); run(c); };
  return (
    <div ref={ref} className="relative z-40 flex h-[28px] select-none items-center gap-0.5 border-b border-[#2B3240] bg-[#1E222B] px-2 text-[12px] text-[#D1D7E0]" data-testid="menubar">
      <div className="mr-3 flex items-center gap-1.5 font-semibold tracking-wide text-[#E6EDF3]" data-testid="app-logo">
        <span className="grid h-[18px] w-[18px] place-items-center rounded-sm bg-[#00E5FF] font-mono text-[10px] font-bold text-[#0B0D10]">K</span>
        <span>Kadran<span className="text-[#00E5FF]">CAD</span></span>
      </div>
      {MENUS.map((m) => (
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
            <div className="absolute left-0 top-[24px] min-w-[260px] rounded-md border border-[#2F3746] bg-[#1E222B] py-1 shadow-2xl shadow-black/60" data-testid={`menu-${m.id}-dropdown`}>
              {m.items.map((it, i) =>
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
      <div className="ml-auto flex items-center gap-2">{right}</div>
    </div>
  );
};
