// The table of variants: a row for each variant, a column for each value or feature that differs.
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { commit, useStore } from "@/cad/store";
import { isPar } from "@/cad/constrain";
import { newRow, switchTo } from "@/cad/commandsSurf";
import { addColumn, cell, choices, confOf, dropColumn, dropRow, keyOf, liveCols, patchRow, usesRow } from "@/cad/configs";
import { setParam } from "@/cad/commandsCon";
import { setPar } from "@/cad/commandsValue";
import { evalFormula, isFormula, namesOf, readValue } from "@/cad/solid";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Cell } from "./ParamDialog";
import { Icon } from "./Icon";

export const ConfigDialog = () => {
  const doc = useStore((s) => s.doc), [error, setError] = useState(null), part = doc.part || null, conf = confOf(doc), cols = liveCols(doc), free = choices(doc);
  const say = (e) => { setError(e || null); return e; };
  const title = (c) => (c.f ? doc.features.find((f) => f.id === c.f)?.name : c.n);
  // the row in use is the model itself, so its cells change the model
  const change = (row, c, raw) => {
    if (row.id !== conf.on) {
      if (c.f) return commit((d) => patchRow(d, part, row.id, { v: { [c.f]: raw } }));
      const v = readValue(raw, doc);
      if (v == null || evalFormula(isFormula(v) ? v : `=${v}`, namesOf(doc)) == null) return say(`"${raw}" hesaplanamıyor`);
      setError(null);
      return commit((d) => patchRow(d, part, row.id, { v: { [keyOf(c)]: isFormula(v) ? v.slice(1) : String(v) } }));
    }
    if (c.f) return commit((d) => ({ ...d, features: d.features.map((f) => (f.id === c.f ? { ...f, suppressed: !raw } : f)) }));
    const i = (doc.params || []).findIndex((p) => p.name.toLowerCase() === keyOf(c));
    if (i >= 0) return say(setParam(i, doc.params[i].name, raw));
    const dim = [...doc.entities, ...doc.features.flatMap((f) => f.params.ents || [])].find((e) => isPar(e) && e.par.name.toLowerCase() === keyOf(c));
    return say(setPar(dim, `=${raw}`));
  };
  return (
    <DialogContent className={`${DLG} max-h-[80vh] max-w-[760px] overflow-auto`} data-testid="configs-modal">
      <Head title={`Çeşitler${part ? `: ${doc.parts[part].name}` : ""}`}>Aynı parçanın farklı ölçülerini tek dosyada tutun. Her satır bir çeşittir; sütunlar çeşitten çeşide değişen ölçüler ve özelliklerdir. Montajda her bileşen için ayrı çeşit seçilebilir.</Head>
      {conf && (
        <table className="w-full text-[11.5px]">
          <thead><tr className="text-left text-[#8C97A7]"><th className="w-8 font-normal">Açık</th><th className="font-normal">Ad</th>
            {cols.map((c) => <th key={keyOf(c)} className="px-1 font-normal"><span className="flex items-center gap-1">{title(c)}<button title="Sütunu kaldır" data-testid={`cfg-col-drop-${title(c)}`} onClick={() => commit((d) => dropColumn(d, part, c))} className="text-[#5E6877] hover:text-[#FF6B6B]">×</button></span></th>)}<th /></tr></thead>
          <tbody>
            {conf.rows.map((r) => (
              <tr key={r.id} className={`border-b border-[#232936] ${r.id === conf.on ? "bg-[#00E5FF]/5" : ""}`} data-testid={`cfg-${r.name}`}>
                <td><input type="radio" data-testid={`cfg-use-${r.name}`} checked={r.id === conf.on} onChange={() => say(switchTo(r.id))} /></td>
                <td className="py-1 pr-2"><Cell id={`cfg-name-${r.name}`} value={r.name} onChange={(n) => (conf.rows.some((x) => x.name === n) ? say(`"${n}" adında bir çeşit var`) : commit((d) => patchRow(d, part, r.id, { name: n })))} /></td>
                {cols.map((c) => { const v = cell(doc, part, r, c); return <td key={keyOf(c)} className="px-1">{c.f ? <input type="checkbox" title="İşaretsiz: bu çeşitte bastırılır" data-testid={`cfg-${r.name}-${title(c)}`} checked={!!v} onChange={(e) => change(r, c, e.target.checked ? 1 : 0)} /> : <Cell id={`cfg-${r.name}-${title(c)}`} value={String(v)} onChange={(x) => change(r, c, x)} />}</td>; })}
                <td className="text-right">{r.id !== conf.on && !usesRow(doc, part, r.id) && <button title="Çeşidi sil" data-testid={`cfg-drop-${r.name}`} onClick={() => commit((d) => dropRow(d, part, r.id))} className="text-[#8C97A7] hover:text-[#FF6B6B]"><Icon name="Trash2" size={13} /></button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {error && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="configs-error">{error}</p>}
      <div className="flex items-center gap-2">
        <select data-testid="cfg-add-col" value="" onChange={(e) => { const c = free[+e.target.value]; if (c) commit((d) => addColumn(d, part, c)); }} className={`${inputCls} max-w-[260px]`}>
          <option value="">Değişecek ölçü veya özellik ekle…</option>
          {free.map((c, i) => <option key={keyOf(c)} value={i}>{c.f ? `Özellik: ${c.l}` : `Ölçü: ${c.l}`}</option>)}
        </select>
        <button data-testid="cfg-add-row" onClick={() => newRow()} className={MAIN}>Çeşit ekle</button>
      </div>
      {!free.some((c) => c.n) && !cols.some((c) => c.n) && <p className="text-[11px] text-[#8C97A7]">Ölçülerin burada görünmesi için taslaktaki ölçüye bir ad verin ya da Parametreler tablosundan bir değer ekleyin.</p>}
    </DialogContent>
  );
};
