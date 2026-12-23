// What the model costs and its carbon footprint, with every rate open to change.
import { useEffect, useState } from "react";
import axios from "axios";
import { DialogContent } from "@/components/ui/dialog";
import { commit, useStore } from "@/cad/store";
import { API, download } from "@/cad/io";
import { payload } from "@/cad/solid";
import { METHODS, RATES, compared, estimate, ratesOf, toCsv, valuesOf } from "@/cad/costing";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Cell } from "./ParamDialog";

const f = (v, d = 2) => v.toLocaleString("tr-TR", { minimumFractionDigits: d, maximumFractionDigits: d });
const time = (m) => (m >= 60 ? `${Math.floor(m / 60)} sa ${Math.round(m % 60)} dk` : `${f(m, 1)} dk`);
const put = (patch) => commit((d) => ({ ...d, cost: { ...d.cost, ...patch } }));
const num = (s) => { const v = +String(s).replace(",", "."); return s !== "" && Number.isFinite(v) && v >= 0 ? v : null; };
const Num = ({ id, value, onSet }) => <Cell id={id} value={String(value).replace(".", ",")} onChange={(s) => { const v = num(s); if (v == null) return "olmaz"; onSet(v); return null; }} />;
const Bar = ({ parts }) => { const T = parts.reduce((s, [, v]) => s + v, 0) || 1; return <div className="mt-1 flex h-2.5 overflow-hidden rounded bg-[#0F1217]">{parts.map(([l, v, c]) => <div key={l} title={`${l}: %${f((100 * v) / T, 0)}`} style={{ width: `${(100 * v) / T}%`, background: c }} />)}</div>; };
const Key = ({ parts, unit }) => <div className="mt-1 space-y-0.5">{parts.map(([l, v, c]) => <div key={l} className="flex items-center gap-1.5"><span className="h-2 w-2 rounded-sm" style={{ background: c }} />{l}<span className="ml-auto font-mono">{f(v)} {unit}</span></div>)}</div>;

export const CostDialog = () => {
  const doc = useStore((s) => s.doc), bodies = useStore((s) => s.bodies), names = new Map(bodies.map((b) => [b.id, b.name]));
  const [facts, setFacts] = useState(null), [error, setError] = useState(null), [tab, setTab] = useState("cost");
  const features = doc.features, parts = doc.parts;
  useEffect(() => {
    let on = true;
    axios.post(`${API}/cad/evaluate/cost`, { features: payload(doc), params: {} }).then(({ data }) => on && setFacts(data.rows)).catch((e) => on && setError(e.response?.data?.detail || e.message));
    return () => { on = false; };
  }, [features, parts]); // eslint-disable-line react-hooks/exhaustive-deps
  const q = ratesOf(doc), unit = doc.cost?.unit || "EUR", e = facts && estimate(doc, facts), nameOf = (r) => names.get(r.ids[0]) || r.ids[0], used = e ? new Set(e.rows.map((r) => r.how)) : new Set(), mats = e ? [...new Set(e.rows.map((r) => r.mat))] : [];
  const money = e && [["Malzeme", e.sum.material, "#4fa3ff"], ["İşleme", e.sum.work, "#ffb300"], ["Hazırlık", e.sum.prep, "#b08cb8"], ["Bir defalık masraf payı", e.fixed, "#7fb0a0"], ["Genel gider ve kâr", e.over, "#8c97a7"]].filter(([, v]) => v > 0);
  const co2 = e && [["Malzeme üretimi", e.sum.cm, "#4fa3ff"], ["Tezgâh elektriği", e.sum.ce, "#ffb300"], ["Taşıma", e.sum.ct, "#7fb0a0"]];
  return (
    <DialogContent className={`${DLG} max-h-[86vh] max-w-[860px] overflow-auto`} data-testid="cost-modal">
      <Head title="Maliyet ve Çevre Etkisi">Şekilden hesaplanan bir ön tahmindir, teklif yerine geçmez. Başlangıç fiyatları kaba değerlerdir; kendi fiyatlarınızı yazın, çizimle birlikte saklanır.</Head>
      {error && <div className="text-[12px] text-[#FF6B6B]" data-testid="cost-error">{error}</div>}
      {!e && !error && <div className="text-[12px] text-[#8C97A7]">Hesaplanıyor...</div>}
      {e && <>
        <div className="flex flex-wrap items-end gap-3 text-[11.5px]">
          <label className="w-24 text-[#8C97A7]">Adet<Num id="cost-qty" value={e.qty} onSet={(v) => put({ qty: Math.max(1, Math.round(v)) })} /></label>
          <label className="w-24 text-[#8C97A7]">Para birimi<input data-testid="cost-unit" value={unit} maxLength={5} onChange={(x) => put({ unit: x.target.value })} className={inputCls} /></label>
          <div className="ml-auto flex gap-1">{[["cost", "Maliyet"], ["co2", "Çevre etkisi"], ["rates", "Fiyatlar"], ["other", "Başka malzemeler"]].map(([k, l]) => <button key={k} data-testid={`cost-tab-${k}`} onClick={() => setTab(k)} className={`h-7 rounded border px-2.5 ${tab === k ? "border-[#00E5FF] text-white" : "border-[#2F3746] text-[#8C97A7]"}`}>{l}</button>)}</div>
        </div>
        {e.warn.map((w) => <div key={w} className="text-[11.5px] text-[#FFB300]" data-testid="cost-warn">{w}</div>)}
        <div className="grid grid-cols-2 gap-3 text-[11.5px]">
          <div className="rounded border border-[#2F3746] p-2"><div className="text-[#8C97A7]">Bir adet</div><div className="font-mono text-[19px] text-white" data-testid="cost-one">{f(e.one)} {unit}</div>{e.qty > 1 && <div className="text-[#8C97A7]">{e.qty} adet: {f(e.total)} {unit}</div>}<Bar parts={money} />{tab === "cost" && <Key parts={money} unit={unit} />}</div>
          <div className="rounded border border-[#2F3746] p-2"><div className="text-[#8C97A7]">Bir adedin karbon ayak izi</div><div className="font-mono text-[19px] text-white" data-testid="cost-co2">{f(e.co2)} kg CO₂e</div>{e.qty > 1 && <div className="text-[#8C97A7]">{e.qty} adet: {f(e.co2 * e.qty)} kg CO₂e</div>}<Bar parts={co2} />{tab === "co2" && <Key parts={co2} unit="kg" />}</div>
        </div>
        {(tab === "cost" || tab === "co2") && (
          <table className="w-full text-[11.5px]"><thead><tr className="text-left text-[#8C97A7]">{["Parça", "Adet", "Malzeme", "Yöntem", "Kütle", "Ham malzeme", "Süre", tab === "cost" ? `Birim (${unit})` : "kg CO₂e"].map((h, i) => <th key={h} className={`font-normal ${i > 3 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
            <tbody>{e.rows.map((r, i) => (
              <tr key={r.ids[0]} className="border-t border-[#232936]" data-testid={`cost-row-${i}`}><td className="max-w-[180px] truncate py-1">{nameOf(r)}</td><td>{r.n}</td><td className={r.given ? "" : "text-[#FFB300]"}>{r.mat}</td>
                <td><select data-testid={`cost-how-${i}`} value={r.how} onChange={(x) => put({ how: { ...doc.cost?.how, [r.src]: x.target.value } })} className={`${inputCls} w-44`}>{r.methods.map((m) => <option key={m} value={m}>{METHODS[m]}</option>)}</select></td>
                <td className="text-right font-mono">{f(r.mass, 3)} kg</td><td className="text-right font-mono">{f(r.stock, 3)} kg</td><td className="text-right font-mono">{time(r.min)}</td><td className="text-right font-mono text-white">{f(tab === "cost" ? r.cost : r.co2)}</td></tr>))}</tbody></table>)}
        {tab === "rates" && <div className="grid grid-cols-2 gap-x-6 gap-y-1 text-[11.5px]">
          {RATES.filter(([, , , , m]) => !m || m.some((x) => used.has(x))).map(([k, l, , u]) => <label key={k} className="flex items-center gap-2"><span className="flex-1 text-[#8C97A7]">{l}</span><span className="w-20"><Num id={`rate-${k}`} value={q[k]} onSet={(v) => put({ rates: { ...doc.cost?.rates, [k]: v } })} /></span><span className="w-24 text-[#5E6877]">{u[0] === "/" ? unit + u : u || unit}</span></label>)}
          {mats.flatMap((m) => [["price", "fiyatı", `${unit}/kg`], ["co2", "karbon yükü", "kg CO₂e/kg"]].map(([k, l, u]) => <label key={m + k} className="flex items-center gap-2"><span className="flex-1 text-[#8C97A7]">{m} {l}</span><span className="w-20"><Num id={`mat-${k}-${m}`} value={valuesOf(doc, m)[k]} onSet={(v) => put({ mats: { ...doc.cost?.mats, [m]: { ...doc.cost?.mats?.[m], [k]: v } } })} /></span><span className="w-24 text-[#5E6877]">{u}</span></label>))}
        </div>}
        {tab === "other" && <table className="w-full text-[11.5px]" data-testid="cost-other"><thead><tr className="text-left text-[#8C97A7]"><th className="font-normal">Bütün gövdeler bu malzemeden olsaydı</th>{["Kütle (kg)", `Birim (${unit})`, "kg CO₂e"].map((h) => <th key={h} className="text-right font-normal">{h}</th>)}</tr></thead>
          <tbody>{compared(doc, facts).sort((a, b) => a.co2 - b.co2).map((r) => <tr key={r.name} className={`border-t border-[#232936] ${mats.length === 1 && mats[0] === r.name ? "bg-[#00E5FF]/5 text-white" : ""}`}><td className="py-0.5">{r.name}</td><td className="text-right font-mono">{f(r.mass, 3)}</td><td className="text-right font-mono">{f(r.cost)}</td><td className="text-right font-mono">{f(r.co2)}</td></tr>)}</tbody></table>}
        <div className="flex items-center gap-3"><span className="flex-1 text-[11px] text-[#8C97A7]">Karbon değerleri malzemenin ilk üretimi içindir (geri dönüştürülmüş malzeme daha düşüktür). Dayanım farkı hesaba katılmaz.</span><button data-testid="cost-csv" className={MAIN} onClick={() => download(new Blob([toCsv(doc, e, nameOf)], { type: "text/csv" }), `${doc.name}-maliyet.csv`, "text/csv")}>Tablo olarak kaydet</button></div>
      </>}
    </DialogContent>
  );
};
