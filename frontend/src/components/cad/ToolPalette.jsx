import { PALETTE_2D, PALETTE_3D } from "@/cad/menus";
import { run } from "@/cad/engine";
import { areaBy } from "@/cad/areas";
import { useStore } from "@/cad/store";
import { Icon } from "./Icon";

export const ToolPalette = ({ list: given, side = "left" }) => {
  const mode = useStore((s) => s.mode);
  const active = useStore((s) => s.activeCmd);
  const own = useStore((s) => areaBy(s.area).tools);
  const list = given || (mode === "3d" && own) || (mode === "3d" ? PALETTE_3D : PALETTE_2D);
  return (
    <div className={`z-10 flex w-[40px] select-none flex-col items-center gap-0.5 overflow-y-auto bg-[#1A1E27] py-1.5 ${side === "left" ? "border-r" : "border-l"} border-[#2C3342]`} data-testid={side === "left" ? "tool-palette" : "tool-palette-right"}>
      {list.map((t, i) =>
        t === "-" ? <div key={i} className="my-1 h-px w-6 bg-[#2C3342]" /> : (
          <button key={t[0]} data-testid={`${side === "left" ? "tool" : "rtool"}-${t[0].toLowerCase()}`} title={t[1]} onClick={() => run(t[0])} data-active={active === t[0]}
            className="flex h-7 w-7 items-center justify-center rounded border border-transparent text-[#94A1B2] transition-colors hover:bg-[#2E3646] hover:text-white data-[active=true]:border-[#00E5FF]/50 data-[active=true]:bg-[#00E5FF]/20 data-[active=true]:text-[#00E5FF]">
            <Icon name={t[2]} size={17} />
          </button>
        ),
      )}
    </div>
  );
};
