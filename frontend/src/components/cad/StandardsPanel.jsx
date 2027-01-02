// Places of the model whose sizes fit a standard: the person looks at them, takes them over or puts them aside.
import { useState } from "react";
import { setState, useStore } from "@/cad/store";
import { proposals, refuseStandards, showOn, takeStandards } from "@/cad/commandsStandards";
import { MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";
import { SizesPanel } from "./SizesPanel";

const Panel = () => {
  const L = useStore((s) => proposals(s)), busy = useStore((s) => s.building), [ticks, setTicks] = useState({}), [pick, setPick] = useState({}), [seen, setSeen] = useState(null), [more, setMore] = useState(false);
  const on = (q) => ticks[q.id] ?? q.sure, at = (q) => Math.min(pick[q.id] || 0, q.choices.length - 1), sure = L.filter((q) => q.sure), rest = L.filter((q) => !q.sure), open = more || !sure.length;
  const show = (q) => { const v = seen === q.id ? null : q.id; setSeen(v); showOn(v && q); };
  const chosen = L.filter(on), row = (q) => (
    <div key={q.id} data-testid="std-row" className={`rounded border p-1.5 ${seen === q.id ? "border-[#00E5FF]" : "border-[#2B3240]"}`}>
      <div className="flex items-center gap-1.5">
        <input type="checkbox" data-testid="std-tick" aria-label={q.what} checked={on(q)} onChange={(e) => setTicks((x) => ({ ...x, [q.id]: e.target.checked }))} />
        <button data-testid="std-show" title="Modelde göster" onClick={() => show(q)} className="flex-1 text-left font-semibold text-white hover:text-[#00E5FF]">{q.what}</button>
        <button data-testid="std-no" title="Bu öneriyi bir daha gösterme" onClick={() => { refuseStandards([q]); setSeen(null); }} className="text-[#8C97A7] hover:text-white"><Icon name="X" size={12} /></button>
      </div>
      {q.choices.length > 1
        ? <select data-testid="std-choice" value={at(q)} onChange={(e) => { const v = +e.target.value; setPick((x) => ({ ...x, [q.id]: v })); setTicks((x) => ({ ...x, [q.id]: true })); }} className={`${inputCls} mt-1`}>{q.choices.map((c, i) => <option key={i} value={i}>{c.label}</option>)}</select>
        : <div className="mt-0.5 text-[#D1D7E0]" data-testid="std-label">{q.choices[0].label}</div>}
      <div className="mt-0.5 text-[10.5px] text-[#8C97A7]">{q.choices[at(q)].why}</div>
      {q.pitch && <div className="mt-0.5 text-[10.5px] text-[#FFB300]" data-testid="std-pitch">Hatve ölçülerden kesin çıkmıyor; resimdekini listeden seçin.</div>}
    </div>
  );
  return (
    <div className="absolute left-3 top-9 z-10 flex max-h-[calc(100%-60px)] w-[290px] flex-col rounded border border-[#2B3240] bg-[#171B23]/95 p-2 text-[11.5px] text-[#D1D7E0] shadow-xl" data-testid="std-panel">
      <div className="mb-1 flex items-center gap-2"><b className="text-white">Olası standart özellikler</b><button className="ml-auto text-[#8C97A7] hover:text-white" data-testid="std-close" onClick={() => setState({ stdPanel: false, pick3d: [] })}><Icon name="X" size={13} /></button></div>
      {!L.length && <p className="text-[#8C97A7]" data-testid="std-none">{busy ? "Model hazırlanıyor..." : "Standart bir ölçüye uyan başka yer bulunamadı."}</p>}
      {!!L.length && <p className="mb-1.5 text-[10.5px] text-[#8C97A7]">Yalnız ölçülerden çıkarılan önerilerdir. Adına tıklayınca yeri modelde görünür. İşaretli olanlar siz ekleyince toleransı ve notuyla modele, oradan teknik resme yazılır.</p>}
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {sure.map(row)}
        {!!rest.length && !!sure.length && <button data-testid="std-more" onClick={() => setMore(!more)} className="flex w-full items-center gap-1 py-0.5 text-left text-[#8C97A7] hover:text-white"><Icon name={open ? "ChevronDown" : "ChevronRight"} size={12} />{`Daha az kesin olanlar (${rest.length})`}</button>}
        {open && rest.map(row)}
      </div>
      {!!L.length && <button data-testid="std-take" disabled={!chosen.length} onClick={() => { takeStandards(chosen.map((q) => [q, at(q)])); setSeen(null); }} className={`${MAIN} mt-2 w-full`}>{`Seçilenleri ekle (${chosen.length})`}</button>}
      <button data-testid="std-sizes" onClick={() => setState({ stdPanel: "sizes", pick3d: [] })} className="mt-1.5 text-left text-[#00E5FF] hover:underline">Toleransları ve dişi resimden gir</button>
    </div>
  );
};
export const StandardsPanel = () => { const v = useStore((s) => s.stdPanel); return v === "sizes" ? <SizesPanel /> : v ? <Panel /> : null; };
