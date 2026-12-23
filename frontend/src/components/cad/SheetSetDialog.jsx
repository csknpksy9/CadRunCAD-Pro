// The manager of sheet sets
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { useStore, setState } from "@/cad/store";
import { addFile, addOpen, dropSheet, emptySet, moveSheet, openSet, openSheet, patchSheet, publish, putSet, renumber, saveSet } from "@/cad/sheetset";
import { run } from "@/cad/engine";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const BTN = "h-7 rounded border border-[#3E485C] px-3 text-[11.5px] hover:border-[#00E5FF] disabled:opacity-40";
const PROJECT = [["owner", "Yasal sahip"], ["dept", "Sorumlu bölüm"], ["creator", "Hazırlayan"], ["approver", "Onaylayan"], ["date", "Yayın tarihi"], ["rev", "Rev."], ["status", "Belge durumu"], ["ref", "Teknik referans"]];

export const SheetSetDialog = () => {
  const set = useStore((s) => s.sheetset) || emptySet(), [error, setError] = useState(null), [busy, setBusy] = useState(false);
  const go = (f) => async () => { setError(null); setBusy(true); try { await f(); } catch (e) { setError(e.message); } finally { setBusy(false); } };
  const cell = (p, k, w) => <input data-testid={`ss-${k}-${p.id}`} aria-label={k} value={p[k]} onChange={(e) => patchSheet(p.id, { [k]: e.target.value })} className={inputCls} style={{ width: w }} />;
  return (
    <DialogContent className={`${DLG} max-w-[860px]`} data-testid="sheetset-modal">
      <Head title="Pafta seti yöneticisi">Birden çok çizimin paftalarını sıralar, numaralar ve tek PDF olarak basar. Numara, başlık ve sayfa bilgisi antete yazılır.</Head>
      <div className="flex flex-wrap items-center gap-2">
        <input data-testid="ss-name" aria-label="Set adı" value={set.name} onChange={(e) => putSet({ ...set, name: e.target.value })} className={`${inputCls} !w-[220px]`} />
        <button data-testid="ss-open" className={BTN} disabled={busy} onClick={go(openSet)}>Set aç</button>
        <button data-testid="ss-save" className={BTN} disabled={!set.sheets.length} onClick={go(saveSet)}>Seti kaydet</button>
        <button data-testid="ss-new" className={BTN} onClick={() => (!set.sheets.length || window.confirm("Bu set kapatılsın mı? Kaydetmediyseniz kaybolur.")) && putSet(emptySet())}>Yeni set</button>
        <span className="flex-1" />
        <button data-testid="ss-add-open" className={BTN} onClick={go(addOpen)}>Açık çizimi ekle</button>
        <button data-testid="ss-add-file" className={BTN} disabled={busy} onClick={go(addFile)}>Dosyadan ekle</button>
      </div>
      <div className="max-h-[300px] overflow-y-auto rounded border border-[#2F3746]">
        <table className="w-full text-[11.5px]">
          <thead className="sticky top-0 bg-[#1E232D] text-left text-[#8C97A7]"><tr><th className="px-2 py-1 font-normal">No</th><th className="font-normal">Başlık</th><th className="font-normal">Grup</th><th className="font-normal">Çizim</th><th /></tr></thead>
          <tbody>
            {set.sheets.map((p, i) => (
              <tr key={p.id} data-testid={`ss-row-${i}`} className="border-t border-[#262C38]">
                <td className="px-2 py-1">{cell(p, "no", 90)}</td><td className="pr-2">{cell(p, "title", 270)}</td><td className="pr-2">{cell(p, "group", 120)}</td>
                <td className="max-w-[150px] truncate text-[#8C97A7]">{set.sources[p.src]?.name}</td>
                <td className="whitespace-nowrap pr-2 text-right text-[#8C97A7]">
                  {[["ChevronUp", "Yukarı", () => moveSheet(i, -1), "up"], ["ChevronDown", "Aşağı", () => moveSheet(i, 1), "down"], ["FolderOpen", "Paftayı aç", () => openSheet(p), "go"], ["Trash2", "Setten çıkar", () => dropSheet(p.id), "drop"]].map(([icon, t, f, id]) => (
                    <button key={id} title={t} data-testid={`ss-${id}-${i}`} onClick={f} className="px-1 hover:text-[#00E5FF]"><Icon name={icon} size={14} /></button>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {!set.sheets.length && <p className="px-3 py-4 text-[11.5px] text-[#8C97A7]">Sette pafta yok. Açık çizimi veya bir DWG, DXF ya da .kadran dosyasını ekleyin.</p>}
      </div>
      <div className="grid grid-cols-4 gap-2">
        {PROJECT.map(([k, l]) => <label key={k} className="flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">{l}<input data-testid={`ss-f-${k}`} value={set.fields[k] || ""} placeholder="çizimdeki gibi" onChange={(e) => putSet({ ...set, fields: { ...set.fields, [k]: e.target.value } })} className={inputCls} /></label>)}
      </div>
      {error && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="ss-error">{error}</p>}
      <div className="flex items-center gap-2">
        <label className="flex items-center gap-2 text-[11px] text-[#8C97A7]">Numara ön eki<input data-testid="ss-prefix" value={set.prefix} onChange={(e) => putSet({ ...set, prefix: e.target.value })} className={`${inputCls} !w-[80px]`} /></label>
        <button data-testid="ss-renumber" className={BTN} disabled={!set.sheets.length} onClick={() => putSet(renumber)}>Sırayla numarala</button>
        <button data-testid="ss-list" className={BTN} disabled={!set.sheets.length} onClick={() => { setState({ dialog: null }); run("SHEETLIST"); }}>Pafta listesini çizime koy</button>
        <span className="flex-1" />
        <button data-testid="ss-publish" className={MAIN} disabled={busy || !set.sheets.length} onClick={go(publish)}>{busy ? "Bekleyin..." : "Tek PDF olarak bas"}</button>
      </div>
    </DialogContent>
  );
};
