import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState } from "@/cad/store";
import { sizesOf } from "@/cad/profiles";
import { drawMissing, offers } from "@/cad/commandsGuess";
import { KINDS, formOf, needsLength, sizeOf } from "@/cad/guessparts";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";

const num = (s) => +String(s).replace(",", "."), show = (v) => (v == null ? "" : String(v).replace(".", ","));
const ROW = "grid grid-cols-[18px_minmax(0,1.5fr)_minmax(0,1.1fr)_minmax(0,1fr)_76px_64px_74px] items-center gap-2";

// Standard parts whose files are missing: what was read from the name, to be put right and confirmed
export const GuessDialog = () => {
  const [rows, setRows] = useState(() => offers().map((q) => ({ ...q, k: q.got?.k || "", s: q.got?.s || "", L: show(q.got?.L), axis: "z", mid: false, on: !!q.got && (!!q.got.L || !needsLength(q.got.k)) })).sort((a, b) => !!b.got - !!a.got));
  const put = (i, x) => setRows((R) => R.map((r, j) => (j === i ? { ...r, ...x } : r)));
  const good = (r) => !!r.k && !!sizeOf(r.k, r.s) && (!needsLength(r.k) || num(r.L) > 0), chosen = rows.filter((r) => r.on), ready = chosen.length > 0 && chosen.every(good);
  const ok = () => drawMissing(chosen.map((r) => ({ key: r.key, file: r.file, k: r.k, s: sizeOf(r.k, r.s), L: needsLength(r.k) ? num(r.L) : null, axis: r.axis, mid: r.mid })));
  return (
    <DialogContent className={`${DLG} max-w-[900px]`} data-testid="guess-modal">
      <Head title="Dosyası verilmeyen standart parçalar">Bu parçaların dosyası gelmedi, ama adları ne olduklarını söylüyor. Onayladıklarınız adındaki ölçüyle çizilir ve adında "tahmini" yazar. Delik ve kesimler adda yazmadığı için çizilmez.</Head>
      <div className="overflow-x-auto"><div className="min-w-[760px]">
        <div className={`${ROW} px-1 pb-1 text-[11px] text-[#8C97A7]`}><span /><span>Dosya adı</span><span>Ne çizilecek</span><span>Kesit ya da kod</span><span>Boy (mm)</span><span>Boy yönü</span><span>Yeri</span></div>
        <div className="flex max-h-[50vh] flex-col gap-1 overflow-y-auto" data-testid="guess-rows">
          {rows.map((r, i) => (
            <div key={r.key} className={`${ROW} rounded px-1 py-0.5 text-[11.5px] ${r.on && !good(r) ? "bg-[#3A2A12]" : ""}`}>
              <input type="checkbox" aria-label="Çiz" data-testid={`guess-on-${i}`} checked={r.on} onChange={(e) => put(i, { on: e.target.checked })} />
              <span className="min-w-0"><span className="block truncate text-white" translate="no" title={r.file}>{r.file}</span><span className="block text-[10.5px] text-[#8C97A7]">{`${r.n} yerde`}</span></span>
              <select aria-label="Ne çizilecek" data-testid={`guess-k-${i}`} value={r.k} onChange={(e) => put(i, { k: e.target.value, s: "", on: !!e.target.value })} className={inputCls}><option value="">Seçin</option>{KINDS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>
              <span><input aria-label="Kesit ya da kod" data-testid={`guess-s-${i}`} list={r.k && r.k !== "BRG" ? `guess-sizes-${r.k}` : undefined} disabled={!r.k} placeholder={r.k ? formOf(r.k) : ""} value={r.s} onChange={(e) => put(i, { s: e.target.value })} className={inputCls} /></span>
              <input aria-label="Boy (mm)" data-testid={`guess-l-${i}`} disabled={!r.k || !needsLength(r.k)} value={needsLength(r.k) ? r.L : ""} onChange={(e) => put(i, { L: e.target.value })} className={inputCls} />
              <select aria-label="Boy yönü" data-testid={`guess-a-${i}`} disabled={!r.k} value={r.axis} onChange={(e) => put(i, { axis: e.target.value })} className={inputCls}>{["x", "y", "z"].map((a) => <option key={a} value={a}>{a.toUpperCase()}</option>)}</select>
              <select aria-label="Yeri" data-testid={`guess-m-${i}`} disabled={!r.k} value={r.mid ? "mid" : "end"} onChange={(e) => put(i, { mid: e.target.value === "mid" })} className={inputCls}><option value="end">Uçtan</option><option value="mid">Ortadan</option></select>
            </div>
          ))}
        </div>
        {[...new Set(rows.map((r) => r.k))].filter((k) => k && k !== "BRG").map((k) => <datalist key={k} id={`guess-sizes-${k}`}>{sizesOf(k).map((s) => <option key={s} value={s} />)}</datalist>)}
      </div></div>
      <p className="text-[11px] text-[#8C97A7]">Boy yönü, parçanın kendi dosyasındaki eksendir ve adda yazmaz; çoğu programda Z olur. Parça ters durursa geri alıp öbür yönü seçin.</p>
      <div className="flex items-center justify-end gap-2">
        <button data-testid="guess-skip" onClick={() => setState({ dialog: null })} className="h-8 rounded border border-[#3E485C] px-3 text-[12px] hover:border-[#00E5FF]">Çizmeden devam et</button>
        <button data-testid="guess-ok" disabled={!ready} onClick={ok} className={MAIN}>{`Seçilen ${chosen.length} parçayı çiz`}</button>
      </div>
    </DialogContent>
  );
};
