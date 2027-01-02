// The drawings of all parts of an assembly: the list to choose from, the sheet, progress, and what to do with the result.
import { named } from "@/cad/madeby";
import { useMemo, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState, useStore } from "@/cad/store";
import { drawParts, openSheets, partsPDF, partsZIP, rowsNow, sheetsReady, stopParts } from "@/cad/commandsParts";
import { keepTemplate, template } from "@/cad/titleblock";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";
import { LogoPick, useLogo } from "./LogoPick";
import { SheetPick } from "./SheetPick";

const PLAIN = "flex h-8 items-center gap-1.5 rounded border border-[#3E485C] px-3 text-[12px] hover:border-[#00E5FF] disabled:opacity-40", SMALL = "h-7 rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF] disabled:opacity-40";
const Lab = ({ label, children }) => <label className="flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">{label}{children}</label>;
const STATE = { wait: ["Sırada", "text-[#8C97A7]"], busy: ["Çiziliyor...", "text-[#00E5FF]"], done: ["Hazır", "text-[#7BE0A3]"], bad: ["Yapılamadı", "text-[#FFB4B4]"] };

export const PartDrawingsDialog = () => {
  const doc = useStore((s) => s.doc), bodies = useStore((s) => s.bodies), building = useStore((s) => s.building), run = useStore((s) => s.partRun), tab = useStore((s) => s.activeTab);
  const rows = useMemo(() => rowsNow(), [doc, bodies]); // eslint-disable-line react-hooks/exhaustive-deps
  const [pick, setPick] = useState({}), [find, setFind] = useState(""), [sheet, setSheet] = useState(() => ({ projection: 1, ...template() })), [out, setOut] = useState(false), upd = (p) => setSheet((x) => ({ ...x, ...p })), [ask, bad] = useLogo((logo) => upd({ logo }));
  const on = (r) => pick[r.id] ?? (!r.std && r.sheet !== "hand"), chosen = rows.filter(on), busy = !!run?.on, mine = run?.tab === tab ? run : null, ready = busy ? [] : sheetsReady(), shown = rows.filter((r) => r.name.toLocaleLowerCase("tr").includes(find.toLocaleLowerCase("tr"))), all = (v, L = shown) => setPick((p) => ({ ...p, ...Object.fromEntries(L.map((r) => [r.id, v])) }));
  const start = () => { keepTemplate(sheet); drawParts(chosen, sheet); }, give = async (f) => { setOut(true); try { await f(); } finally { setOut(false); } };
  const old = chosen.filter((r) => r.sheet === "own").length, stds = rows.filter((r) => r.std && !r.product).length;
  return (
    <DialogContent className={`${DLG} max-w-[920px]`} data-testid="partdraw-modal">
      <Head title="Bütün parçaların teknik resmi">Seçilen her parça için ölçülü ve anteti dolu ayrı bir pafta hazırlanır. Aynı parça bir kez çizilir, adedi paftaya yazılır.</Head>
      <div className="grid gap-4 md:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <div className="mb-1.5 flex flex-wrap items-center gap-1.5">
            <input data-testid="partdraw-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Parça ara" className={`${inputCls} !w-40`} />
            <button data-testid="partdraw-all" disabled={busy} onClick={() => all(true)} className={SMALL}>Hepsini seç</button>
            <button data-testid="partdraw-none" disabled={busy} onClick={() => all(false)} className={SMALL}>Seçimi kaldır</button>
            {stds > 0 && <button data-testid="partdraw-std" disabled={busy} onClick={() => { const L = rows.filter((r) => r.std && !r.product); all(!L.every(on), L); }} className={SMALL}>{`Standart parçalar (${stds})`}</button>}
          </div>
          <div className="max-h-[52vh] overflow-y-auto rounded border border-[#2F3746]" data-testid="partdraw-rows">
            <table className="w-full text-[11.5px]">
              <thead className="sticky top-0 bg-[#1A1E27] text-left text-[10.5px] text-[#8C97A7]"><tr><th className="w-8 py-1" /><th className="py-1 font-normal">Parça</th><th className="w-14 py-1 text-right font-normal">Adet</th><th className="py-1 pl-4 font-normal">Durum</th></tr></thead>
              <tbody>{shown.map((r) => {
                const now = mine?.rows[r.id], st = now === "wait" && !mine.on ? null : now, why = mine?.why[r.id];
                return <tr key={r.id} data-testid={`partdraw-row-${r.id}`} className="border-t border-[#2F3746]/60">
                  <td className="text-center"><input type="checkbox" aria-label={r.name} data-testid={`partdraw-on-${r.id}`} disabled={busy} checked={on(r)} onChange={(e) => setPick({ ...pick, [r.id]: e.target.checked })} /></td>
                  <td className="py-1" translate={named(doc, r.id)}>{r.name}</td><td className="text-right tabular-nums">{r.n}</td>
                  <td className="pl-4">{st ? <span className={STATE[st][1]}>{STATE[st][0]}{why && <span className="text-[#FFB300]">{" · "}<span>{why}</span></span>}</span> : <span className="text-[#8C97A7]">{r.product ? "Ürün" : r.std ? "Standart parça" : r.sheet === "own" ? "Paftası var, yenilenir" : r.sheet === "hand" ? "Elle yapılmış paftası var" : ""}</span>}</td>
                </tr>;
              })}</tbody>
            </table>
          </div>
        </div>
        <div className="flex flex-col gap-3">
          <SheetPick id="partdraw-tpl" tpl={sheet.tpl} projection={sheet.projection} onPick={(tpl) => upd({ tpl, ...(tpl?.projection ? { projection: tpl.projection } : {}) })} />
          <Lab label="İzdüşüm"><select data-testid="partdraw-projection" value={sheet.projection} onChange={(e) => upd({ projection: +e.target.value })} className={inputCls}><option value={1}>Birinci açı</option><option value={3}>Üçüncü açı</option></select></Lab>
          <Lab label="Hazırlayan"><input data-testid="partdraw-creator" value={sheet.creator || ""} onChange={(e) => upd({ creator: e.target.value })} className={inputCls} /></Lab>
          {(!sheet.tpl || sheet.tpl.logo) && <LogoPick id="partdraw-logo" logo={sheet.logo} ask={ask} bad={bad} onRemove={() => upd({ logo: undefined })} />}
          <p className="text-[11px] text-[#8C97A7]">Kâğıt boyu ve ölçek her parçaya göre seçilir. Otomatik ölçüleri imalattan önce kontrol edin.</p>
          {old > 0 && !busy && !ready.length && <p className="text-[11px] text-[#FFB300]" data-testid="partdraw-old">{`${old} pafta yenilenecek. Elle eklediğiniz nesneler ve antete yazdıklarınız kalır, otomatik ölçüler yeniden yapılır.`}</p>}
          {busy && <div data-testid="partdraw-progress"><div className="h-2 overflow-hidden rounded bg-[#0F1217]"><div className="h-full bg-[#00E5FF]" style={{ width: `${(100 * run.done) / run.all}%` }} /></div><p className="mt-1 text-[11.5px]">{`${run.done} / ${run.all} parça`}</p></div>}
          {ready.length > 0 && <div className="flex flex-col gap-1.5 rounded border border-[#2F3746] p-2" data-testid="partdraw-ready">
            <p className="text-[12px] text-[#7BE0A3]">{`${ready.length} pafta hazır`}</p>
            <button data-testid="partdraw-pdf" disabled={out} onClick={() => give(partsPDF)} className={PLAIN}><Icon name="FileDown" size={14} />Hepsini tek PDF yap</button>
            <button data-testid="partdraw-zip" disabled={out} onClick={() => give(partsZIP)} className={PLAIN}><Icon name="FolderDown" size={14} />Ayrı PDF dosyaları (ZIP)</button>
            <button data-testid="partdraw-open" onClick={openSheets} className={PLAIN}><Icon name="Layers" size={14} />Paftaları aç</button>
          </div>}
          <div className="mt-auto flex justify-end gap-2">
            {busy ? <button data-testid="partdraw-stop" disabled={run.stop} onClick={stopParts} className={PLAIN}>{run.stop ? "Durduruluyor..." : "Durdur"}</button> : <><button onClick={() => setState({ dialog: null })} className={PLAIN}>Kapat</button><button data-testid="partdraw-start" disabled={!chosen.length || building} onClick={start} className={MAIN}>{`${chosen.length} parçayı çiz`}</button></>}
          </div>
        </div>
      </div>
    </DialogContent>
  );
};
