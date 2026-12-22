// The table of named values: dimensions that hold a value, and values of the user's own for use in formulas.
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { useStore } from "@/cad/store";
import { isPar, nameOk, valuesOf } from "@/cad/constrain";
import { setPar } from "@/cad/commandsValue";
import { dropParam, newParamName, release, setParam } from "@/cad/commandsCon";
import { num } from "@/cad/dims";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

export const Cell = ({ id, value, onChange }) => (
  <input data-testid={id} key={value} defaultValue={value} className={`${inputCls} font-mono`}
    onBlur={(e) => { const v = e.target.value.trim(); if (v !== value && (!v || onChange(v))) e.target.value = value; }}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} />
);

export const ParamDialog = () => {
  const doc = useStore((s) => s.doc), [error, setError] = useState(null), dims = doc.entities.filter(isPar), others = doc.features.filter((f) => f.type === "sketch" && f.id !== doc.space?.id && f.params.ents?.some(isPar)), own = doc.params || [], vals = valuesOf(doc);
  const say = (e) => { setError(e); return e; };
  const rename = (n, run) => (nameOk(n) ? run() : say(`"${n}" ad olamaz: harfle başlayın, boşluk kullanmayın`));
  const row = (key, name, expr, setName, setExpr, drop, tip) => (
    <tr key={key} className="border-b border-[#232936]">
      <td className="py-1 pr-2"><Cell id={`par-name-${name}`} value={name} onChange={setName} /></td>
      <td className="py-1 pr-2"><Cell id={`par-expr-${name}`} value={expr} onChange={setExpr} /></td>
      <td className="py-1 pr-2 text-right font-mono" data-testid={`par-value-${name}`}>{vals[name.toLowerCase()] == null ? "?" : num(vals[name.toLowerCase()], 4)}</td>
      <td className="py-1 text-right"><button data-testid={`par-drop-${name}`} title={tip} onClick={drop} className="text-[#8C97A7] hover:text-[#FF6B6B]"><Icon name="Trash2" size={13} /></button></td>
    </tr>
  );
  const dim = (d) => row(d.id, d.par.name, d.par.expr, (n) => rename(n, () => say(setPar(d, `${n}=${d.par.expr}`))), (x) => say(setPar(d, `=${x}`)), () => release(d), "Ölçü değerini tutmayı bıraksın");
  return (
    <DialogContent className={`${DLG} max-h-[80vh] max-w-[560px] overflow-y-auto`} data-testid="params-modal">
      <Head title="Parametreler ve formüller">Bir ad başka bir değerin formülünde kullanılabilir: genişlik/2 + 5. Değer değişince çizim ve 3B model de değişir. 3B özelliklerin ölçülerinde de kullanılabilir.</Head>
      <table className="w-full text-[11.5px]">
        <thead><tr className="text-left text-[#8C97A7]"><th className="font-normal">Ad</th><th className="font-normal">Değer veya formül</th><th className="pr-2 text-right font-normal">Sonuç</th><th /></tr></thead>
        <tbody>
          {dims.map(dim)}
          {others.map((f) => [<tr key={f.id}><td colSpan={4} className="pt-2 text-[10.5px] text-[#5AB0FF]">{f.name}</td></tr>, ...f.params.ents.filter(isPar).map(dim)])}
          {(dims.length > 0 || others.length > 0) && own.length > 0 && <tr><td colSpan={4} className="pt-2 text-[10.5px] text-[#5AB0FF]">Kendi değerleriniz</td></tr>}
          {own.map((p, i) => row(p.name, p.name, p.expr, (n) => rename(n, () => say(setParam(i, n, p.expr))), (x) => say(setParam(i, p.name, x)), () => dropParam(i), "Sil"))}
        </tbody>
      </table>
      {!dims.length && !others.length && !own.length && <p className="text-[11.5px] text-[#8C97A7]">Henüz parametre yok. Bir ölçüye çift tıklayıp kilit düğmesine basın ya da buradan ekleyin.</p>}
      {error && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="params-error">{error}</p>}
      <button data-testid="par-add" onClick={() => say(setParam(null, newParamName(), "10"))} className={`${MAIN} justify-self-start`}>Parametre ekle</button>
    </DialogContent>
  );
};
