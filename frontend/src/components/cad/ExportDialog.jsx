// "Save as another format": every format the program writes, and for DWG and DXF the version to write.
import { useState } from "react";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { SAVES, VERSIONS } from "@/cad/formats";
import { getState, setState, useStore } from "@/cad/store";
import { saveAs } from "@/cad/commandsApp";

export const ExportDialog = () => {
  const solid = useStore((s) => s.doc.features.length > 0), start = getState().mode === "3d" && solid ? "step" : "dwg";
  const [fmt, setFmt] = useState(start), [version, setVersion] = useState("2010");
  const cad = ["dwg", "dwt", "dxf"].includes(fmt), versions = VERSIONS.filter(([v]) => fmt === "dxf" || v !== "12"), v = versions.some(([x]) => x === version) ? version : "2010";
  const save = () => { setState({ dialog: null }); saveAs(fmt, cad ? v : undefined); };
  return (
    <DialogContent className="max-h-[92vh] max-w-[680px] overflow-y-auto border-[#2F3746] bg-[#1A1E27] text-[#E6EDF3]" data-testid="export-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Farklı biçimde kaydet</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">{SAVES.flatMap((g) => g.list).find((f) => f[0] === fmt)[2]}</DialogDescription></DialogHeader>
      <div className="grid gap-4 sm:grid-cols-2">
        {SAVES.map((g, i) => (
          <fieldset key={g.g} disabled={i === 1 && !solid} className="disabled:opacity-40">
            <legend className="mb-1.5 text-[12px] font-semibold text-[#C9D1D9]">{g.g}{i === 1 && !solid ? " (modelde gövde yok)" : ""}</legend>
            {g.list.map(([k, l, what]) => (
              <label key={k} className={`flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-[12px] ${fmt === k ? "bg-[#00E5FF]/15" : "hover:bg-[#202632]"}`}>
                <input type="radio" name="fmt" value={k} checked={fmt === k} onChange={() => setFmt(k)} data-testid={`export-${k}`} className="accent-[#00E5FF]" />
                <span className="w-[86px] shrink-0">{l}</span><span className="text-[11px] text-[#8C97A7]">{what}</span>
              </label>
            ))}
          </fieldset>
        ))}
      </div>
      <div className="flex min-h-[28px] items-center justify-between gap-3">
        {cad ? (
          <label className="flex items-center gap-2 text-[12px]">Sürüm
            <select value={v} onChange={(e) => setVersion(e.target.value)} data-testid="export-version" className="h-7 rounded border border-[#2F3746] bg-[#0F1217] px-1 text-[12px]">{versions.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
          </label>
        ) : <span />}
        <button onClick={save} data-testid="export-save" className="h-7 rounded bg-[#00E5FF] px-4 text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">Kaydet</button>
      </div>
    </DialogContent>
  );
};
