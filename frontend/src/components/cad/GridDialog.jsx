// Fills in the tables of a feature: places, steps of a hole, sizes of copies. Cells can be pasted from a spreadsheet or read from a CSV file.
import { useRef, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { getState, setFeatures, setState, useStore } from "@/cad/store";
import { addFeature } from "@/cad/commands3d";
import { SOLID } from "@/cad/featuredefs";
import { evalFormula, isFormula, namesOf, readValue } from "@/cad/solid";
import { colName, colNow, columnsFor, sameCol } from "@/cad/varpat";
import { cellsOf, checkRows, csvOf } from "@/cad/grids";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const SOFT = "flex items-center gap-1 rounded border border-[#3E485C] px-2 py-1 text-[11.5px] text-[#C9D1D9] hover:bg-[#2B3240] hover:text-white";
const nice = (v) => (typeof v === "number" ? String(+v.toFixed(6)).replace(".", ",") : String(v ?? ""));

const Table = ({ id, def, cols, rows, put, onDrop, bad }) => {
  const file = useRef(null), make = (cells = []) => (cols[0]?.k && def.cols !== "varpat" ? Object.fromEntries(cols.map((c, i) => [c.k, cells[i] ?? c.d ?? ""])) : cols.map((c, i) => cells[i] ?? (c.d ?? "")));
  const get = (r, c, i) => (Array.isArray(r) ? r[i] : r[c.k] ?? c.d), set = (n, i, v) => put(rows.map((r, j) => (j !== n ? r : Array.isArray(r) ? Object.assign([...r], { [i]: v }) : { ...r, [cols[i].k]: v })));
  // Cells that come together go in from the cell where they are put; rows are added as needed
  const fill = (n, at, block) => {
    const next = [...rows];
    block.forEach((cells, j) => { let r = next[n + j] ?? make(); r = Array.isArray(r) ? [...r] : { ...r }; cells.forEach((v, i) => { const c = cols[at + i]; if (!c) return; const own = c.o ? c.o.find(([k, l]) => k === v || l.toLocaleLowerCase("tr") === v.toLocaleLowerCase("tr"))?.[0] ?? c.d : v; if (Array.isArray(r)) r[at + i] = own; else r[c.k] = own; }); next[n + j] = r; });
    put(next);
  };
  const paste = (e, n, i) => { const t = e.clipboardData.getData("text"); if (!/[\t\n]/.test(t.trim())) return; e.preventDefault(); fill(n, i, cellsOf(t)); };
  const load = async (e) => { const f = e.target.files[0]; e.target.value = ""; if (!f) return; const L = cellsOf(await f.text(), cols); put(L.map((cells) => { const row = make(); cells.forEach((v, i) => { const c = cols[i]; if (!c) return; const own = c.o ? c.o.find(([k, l]) => k === v || l.toLocaleLowerCase("tr") === v.toLocaleLowerCase("tr"))?.[0] ?? c.d : v; if (Array.isArray(row)) row[i] = own; else row[c.k] = own; }); return row; })); };
  const save = () => { const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\ufeff", csvOf(cols.map((c) => c.l), rows.map((r) => cols.map((c, i) => nice(get(r, c, i)))))], { type: "text/csv" })); a.download = `${def.l}.csv`; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); };
  return (
    <div className="space-y-1.5" data-testid={`grid-${id}`}>
      <div className="flex items-center gap-2"><b className="text-[12px] text-white">{def.l}</b><span className="flex-1" />
        <button data-testid={`grid-${id}-load`} className={SOFT} onClick={() => file.current.click()}><Icon name="FileInput" size={13} />CSV dosyasından</button><button data-testid={`grid-${id}-save`} className={SOFT} onClick={save}><Icon name="Download" size={13} />CSV olarak indir</button>
        <input ref={file} type="file" accept=".csv,.txt,.xyz,.sldcrv,.sldptab" className="hidden" onChange={load} /></div>
      <div className="max-h-[38vh] overflow-auto rounded border border-[#2F3746]">
        <table className="w-full text-[11.5px]">
          <thead className="sticky top-0 z-10 bg-[#232936] text-left text-[#9DA7B3]"><tr><th className="w-8 px-2 py-1 font-normal">#</th>{cols.map((c, i) => <th key={i} className="px-1 py-1 font-normal"><span className="flex items-center gap-1">{c.l}{onDrop && <button title="Sütunu kaldır" onClick={() => onDrop(i)} className="text-[#5E6877] hover:text-[#FF6B6B]">×</button>}</span></th>)}<th className="w-7" /></tr></thead>
          <tbody>
            {rows.map((r, n) => (
              <tr key={n} className="border-t border-[#2B3240]">
                <td className="px-2 font-mono text-[10.5px] text-[#6B7585]">{n + 1}</td>
                {cols.map((c, i) => {
                  const v = get(r, c, i), off = c.when && !c.when(Array.isArray(r) ? {} : r), wrong = bad && bad.row === n && bad.col === i;
                  if (c.o) return <td key={i} className="px-1 py-0.5"><select data-testid={`grid-${id}-${n}-${i}`} value={v} onChange={(e) => set(n, i, e.target.value)} className={inputCls}>{c.o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td>;
                  return <td key={i} className="px-1 py-0.5"><input data-testid={`grid-${id}-${n}-${i}`} aria-label={`${c.l}, satır ${n + 1}`} disabled={off} value={off ? "" : typeof v === "number" ? nice(v) : v ?? ""} placeholder={off ? "" : c.now != null ? nice(c.now) : ""} onChange={(e) => set(n, i, e.target.value)} onPaste={(e) => paste(e, n, i)} onKeyDown={(e) => e.stopPropagation()} className={`${inputCls} font-mono disabled:opacity-30 ${wrong ? "!border-[#FF6B6B]" : ""}`} /></td>;
                })}
                <td className="text-center">{rows.length > (def.min || 0) && <button title="Satırı sil" data-testid={`grid-${id}-drop-${n}`} onClick={() => put(rows.filter((_, j) => j !== n))} className="text-[#6B7585] hover:text-[#FF6B6B]"><Icon name="Trash2" size={13} /></button>}</td>
              </tr>
            ))}
            {!rows.length && <tr><td colSpan={cols.length + 2} className="px-2 py-2 text-[#6B7585]">Boş</td></tr>}
          </tbody>
        </table>
      </div>
      <button data-testid={`grid-${id}-add`} className={SOFT} onClick={() => put([...rows, make()])}><Icon name="Plus" size={13} />Satır ekle</button>
    </div>
  );
};

export const GridDialog = () => {
  const g = useStore((s) => s.table3d), doc = useStore((s) => s.doc), [params, setParams] = useState(g.params), [bad, setBad] = useState(null), def = SOLID[g.type], F = doc.features, vary = g.type === "varpat";
  const colsOf = (d) => (d.cols === "varpat" ? params.cols.map((c) => ({ l: colName(c, F), now: colNow(c, F), blank: 1 })) : d.cols), tables = g.keys.map((k) => def.params.find((d) => d.k === k));
  const free = vary ? columnsFor(params.feats, F).filter((c) => !params.cols.some((x) => sameCol(x, c))) : [];
  const ok = () => {
    const next = { ...params };
    for (const d of tables) {
      const r = checkRows(params[d.k] || [], colsOf(d), d, (t) => readValue(t, getState().doc), (v) => (isFormula(v) ? evalFormula(v, namesOf(getState().doc)) : v));
      if (r.error) return setBad({ ...r, k: d.k });
      next[d.k] = r.rows;
    }
    setState({ dialog: null, table3d: null });
    if (g.id) setFeatures((l) => l.map((f) => (f.id === g.id ? { ...f, params: { ...f.params, ...next } } : f)));
    else addFeature(g.type, next, g.name);
    return undefined;
  };
  return (
    <DialogContent className={`${DLG} max-h-[88vh] max-w-[760px] overflow-auto`} data-testid="grid-modal">
      <Head title={g.name || def.label}>{vary ? "Her satır bir kopyadır. Boş bırakılan hücrede asıl ölçü kullanılır. " : ""}Hücrelere sayı veya =en/2 gibi bir formül yazın. Excel'den kopyaladığınız hücreleri de yapıştırabilirsiniz.</Head>
      {tables.map((d) => <Table key={d.k} id={d.k} def={d} cols={colsOf(d)} rows={params[d.k] || []} put={(rows) => { setBad(null); setParams((p) => ({ ...p, [d.k]: rows })); }} bad={bad?.k === d.k ? bad : null}
        onDrop={vary && params.cols.length > 1 ? (i) => setParams((p) => ({ ...p, cols: p.cols.filter((_, j) => j !== i), rows: p.rows.map((r) => r.filter((_, j) => j !== i)) })) : null} />)}
      {vary && <select data-testid="grid-add-col" value="" onChange={(e) => { const c = free[+e.target.value]; if (c) setParams((p) => ({ ...p, cols: [...p.cols, c], rows: p.rows.map((r) => [...r, ""]) })); }} className={`${inputCls} max-w-[320px]`}><option value="">Değişecek ölçü ekle…</option>{free.map((c, i) => <option key={i} value={i}>{colName(c, F)}</option>)}</select>}
      {bad && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11.5px] text-[#FFB4B4]" data-testid="grid-error">{bad.error}</p>}
      <div className="flex justify-end gap-2"><button className={SOFT} data-testid="grid-cancel" onClick={() => setState({ dialog: null, table3d: null })}>Vazgeç</button><button className={MAIN} data-testid="grid-ok" onClick={ok}>{g.id ? "Uygula" : "Oluştur"}</button></div>
    </DialogContent>
  );
};
