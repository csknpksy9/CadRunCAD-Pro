import { PALETTE_2D, PALETTE_3D } from "@/cad/menus";
import { run } from "@/cad/engine";
import { useStore } from "@/cad/store";
import { Icon } from "./Icon";

export const ToolPalette = () => {
  const mode = useStore((s) => s.mode);
  const active = useStore((s) => s.activeCmd);
  const list = mode === "3d" ? PALETTE_3D : PALETTE_2D;
  return (
    <div className="z-10 flex w-[44px] select-none flex-col items-center gap-1 overflow-y-auto border-r border-[#2C3342] bg-[#1A1E27] py-2" data-testid="tool-palette">
      {list.map((t, i) =>
        t === "-" ? <div key={i} className="my-1 h-px w-6 bg-[#2C3342]" /> : (
          <button key={t[0]} data-testid={`tool-${t[0].toLowerCase()}`} title={t[1]} onClick={() => run(t[0])} data-active={active === t[0]}
            className="flex h-8 w-8 items-center justify-center rounded border border-transparent text-[#94A1B2] transition-colors hover:bg-[#2E3646] hover:text-white data-[active=true]:border-[#00E5FF]/50 data-[active=true]:bg-[#00E5FF]/20 data-[active=true]:text-[#00E5FF]">
            <Icon name={t[2]} size={17} />
          </button>
        ),
      )}
    </div>
  );
};
