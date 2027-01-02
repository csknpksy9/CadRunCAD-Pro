// Every size of the part with a box for what its drawing says: tolerance, fit or thread.
import { useState } from "react";
import { commit, getState, log, setState, useStore } from "@/cad/store";
import { ownBodies, showOn } from "@/cad/commandsStandards";
import { drawnSizes, readSaid, withSaid } from "@/cad/drawnsizes";
import { run } from "@/cad/engine";
import { inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const n = (v) => String(+v.toFixed(3)).replace(".", ",");
const Row = ({ q, seen, show }) => {
  const [text, setText] = useState(null), [bad, setBad] = useState(""), value = text ?? q.said;
  const take = () => {
    if (text == null || text.trim() === q.said) return setText(null);
    const got = readSaid(q, text); if (got.error) return setBad(got.error);
    setBad(""); setText(null); commit((d) => withSaid(d, q, got)); setState({ showPmi: true });
    if (got.thread) log(`${got.thread} dişi eklendi`, "result");
  };
  return (
    <div data-testid="size-row" className={`rounded border px-1.5 py-1 ${seen ? "border-[#00E5FF]" : "border-[#2B3240]"}`}>
      <div className="flex items-center gap-1.5">
        <button data-testid="size-show" title="Modelde göster" onClick={() => show(q)} className="flex-1 text-left hover:text-[#00E5FF]">
          <b className="text-white">{`${q.n > 1 ? `${q.n}× ` : ""}${q.k === "dia" ? "Ø" : ""}${n(q.v)}`}</b>
          <span className="ml-1.5 text-[10.5px] text-[#8C97A7]">{q.k === "dist" ? q.whole ? "toplam uzunluk" : "uzunluk" : q.floor ? "kanal dibi" : q.inner ? `delik, boy ${n(q.long)}` : `dış çap, boy ${n(q.long)}`}</span>
        </button>
        <input data-testid="size-said" aria-label="Resimdeki değer" value={value} placeholder="dosyada yok" onFocus={() => show(q, true)} onChange={(e) => { setText(e.target.value); setBad(""); }} onBlur={take}
          onKeyDown={(e) => { e.stopPropagation(); if (e.key === "Enter") take(); if (e.key === "Escape") { setText(null); setBad(""); } }} className={inputCls.replace("w-full", "w-[104px]")} />
      </div>
      {bad && <div className="mt-0.5 text-[10.5px] text-[#FF6B6B]" data-testid="size-bad">{bad}</div>}
    </div>
  );
};
export const SizesPanel = () => {
  const bodies = useStore((s) => s.bodies), doc = useStore((s) => s.doc), [seen, setSeen] = useState(null), L = ownBodies(getState()).filter((b) => b.faces?.length && b.edgeGroups).flatMap((b) => drawnSizes(b, doc));
  const show = (q, stay) => { const v = seen === q.id && !stay ? null : q.id; setSeen(v); showOn(v && { faces: q.refs }); };
  return (
    <div className="absolute left-3 top-9 z-10 flex max-h-[calc(100%-60px)] w-[320px] flex-col rounded border border-[#2B3240] bg-[#171B23]/95 p-2 text-[11.5px] text-[#D1D7E0] shadow-xl" data-testid="size-panel" data-n={bodies.length}>
      <div className="mb-1 flex items-center gap-2"><b className="text-white">Resimdeki ölçüler</b><button className="ml-auto text-[#8C97A7] hover:text-white" data-testid="size-close" onClick={() => setState({ stdPanel: false, pick3d: [] })}><Icon name="X" size={13} /></button></div>
      <p className="mb-1.5 text-[10.5px] text-[#8C97A7]">Teknik resimde yazanı ölçünün karşısına yazıp Enter'a basın: H7, ±0,1, +0,02/-0,01 veya diş için M8×1. Boş kalan ölçüde dosyada tolerans yoktur, program tahmin etmez.</p>
      <div className="min-h-0 flex-1 space-y-1 overflow-y-auto">{L.map((q) => <Row key={q.id} q={q} seen={seen === q.id} show={show} />)}</div>
      <div className="mt-2 flex gap-3">
        <button data-testid="size-other" className="text-[#00E5FF] hover:underline" onClick={() => { setState({ stdPanel: false, pick3d: [] }); run("PMIDIM"); }}>Başka bir uzunluk</button>
        <button data-testid="size-geo" className="text-[#00E5FF] hover:underline" onClick={() => { setState({ stdPanel: false, pick3d: [] }); run("PMIGTOL"); }}>Geometrik tolerans</button>
      </div>
    </div>
  );
};
