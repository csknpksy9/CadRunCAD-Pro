// The frame and title block of a sheet: that of the program, or a template of the person's own that stays on this computer.
import { useState } from "react";
import { log } from "@/cad/store";
import { pickFiles, readSheets } from "@/cad/io";
import { dropSheet, renameSheet, sheetById, sheetTemplates, sizeText } from "@/cad/sheettpl";
import { STANDARD_SHEETS } from "@/cad/stdsheets";
import { inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const BTN = "flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF] disabled:opacity-40";
// onPick gets the template, or null for the frame of the program
export const SheetPick = ({ id, tpl, projection, onPick }) => {
  const [list, setList] = useState(sheetTemplates), [busy, setBusy] = useState(false), [bad, setBad] = useState(null), [name, setName] = useState(null), mine = tpl && list.some((t) => t.id === tpl.id);
  const add = async () => {
    const files = await pickFiles(".slddrt");
    if (!files.length) return;
    setBusy(true); setBad(null);
    const { got, errors } = await readSheets(files);
    setBusy(false); setList(sheetTemplates());
    if (errors.length) { errors.forEach((e) => log(e, "err")); setBad(errors.join("\n")); }
    if (got.length) onPick(got[0]);
  };
  const named = () => { const v = name?.trim(); setName(null); if (v && v !== tpl.name && renameSheet(tpl.id, v)) { setList(sheetTemplates()); onPick({ ...tpl, name: v }); } };
  return (
    <div>
      <div className="flex items-end gap-2">
        <label className="flex min-w-0 flex-1 flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">Pafta şablonu
          {name === null ? <select data-testid={id} value={tpl?.id || ""} onChange={(e) => onPick(sheetById(e.target.value) || null)} className={inputCls}>
            <option value="">CADRUN çerçevesi ve anteti (ISO)</option>
            {tpl && !mine && !tpl.std && <option value={tpl.id} translate="no">{tpl.name}</option>}
            <optgroup label="Hazır şablonlar">{STANDARD_SHEETS.map((t) => <option key={t.id} value={t.id} translate="no">{`ANSI ${sizeText(t)}`}</option>)}</optgroup>
            {list.length > 0 && <optgroup label="Kendi şablonlarım">{list.map((t) => <option key={t.id} value={t.id} translate="no">{t.name}</option>)}</optgroup>}
          </select> : <input autoFocus data-testid={`${id}-name`} value={name} onChange={(e) => setName(e.target.value)} onBlur={named} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); named(); } if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); setName(null); } }} className={inputCls} />}
        </label>
        {mine && <><button type="button" data-testid={`${id}-rename`} title="Şablonun adını değiştir" aria-label="Şablonun adını değiştir" className={BTN} onClick={() => setName(tpl.name)}><Icon name="Pencil" size={13} /></button>
          <button type="button" data-testid={`${id}-drop`} title="Şablonu bu bilgisayardaki listeden sil" aria-label="Şablonu bu bilgisayardaki listeden sil" className={BTN} onClick={() => { dropSheet(tpl.id); setList(sheetTemplates()); onPick(null); }}><Icon name="Trash2" size={13} /></button></>}
        <button type="button" data-testid={`${id}-add`} disabled={busy} title="SolidWorks pafta şablonu (.slddrt) ekle. Şablon yalnızca bu bilgisayarda kalır" className={BTN} onClick={add}><Icon name="Plus" size={13} />{busy ? "Okunuyor..." : "Şablon ekle"}</button>
      </div>
      {tpl?.projection && +projection !== tpl.projection && <p className="mt-1 text-[11px] text-[#FFB300]" data-testid={`${id}-angle`}>{tpl.projection === 3 ? "Şablondaki simge üçüncü açı izdüşümünü gösterir, görünüşler ise birinci açıya göre." : "Şablondaki simge birinci açı izdüşümünü gösterir, görünüşler ise üçüncü açıya göre."}</p>}
      {bad && <p className="mt-1 whitespace-pre-line text-[11px] text-[#FFB4B4]" data-testid={`${id}-bad`}>{bad}</p>}
    </div>
  );
};
