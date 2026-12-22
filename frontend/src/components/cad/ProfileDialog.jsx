// Choosing a section: ready families and sizes, or one of the user's own, with how it lies on the line.
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { getState, setState, useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { applyProfile } from "@/cad/commandsProf";
import { FAMILIES, anySize, areaOf, curvesOfProf, extent, familyOf, forgetProfile, library, linesOf, mirrored, profName, readSize, sizesOf } from "@/cad/profiles";
import { fmt } from "@/cad/geom";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";

const SPOTS = ["tl", "t", "tr", "l", "c", "r", "bl", "b", "br"];
const Preview = ({ curves, at, angle, onSpot }) => {
  if (!curves.length) return <div className="flex h-[230px] items-center justify-center rounded border border-[#2F3746] text-[11px] text-[#8C97A7]">Profil seçin</div>;
  const [x0, y0, x1, y1] = extent(curves), w = x1 - x0, h = y1 - y0, s = Math.max(w, h) * 1.45, m = [(x0 + x1) / 2, (y0 + y1) / 2], k = s / 230;
  const spot = (q) => [q.includes("l") ? x0 : q.includes("r") ? x1 : m[0], q.includes("b") ? y0 : q.includes("t") ? y1 : m[1]];
  return (
    <svg data-testid="prof-preview" viewBox={`${m[0] - s / 2} ${-m[1] - s / 2} ${s} ${s}`} className="h-[230px] w-full rounded border border-[#2F3746] bg-[#0B0E13]">
      <g transform={`rotate(${-angle} ${m[0]} ${-m[1]})`}>
        {linesOf(curves).map((L, i) => <polyline key={i} points={L.map((p) => `${p[0]},${-p[1]}`).join(" ")} fill="none" stroke="#9CCBFF" strokeWidth={1.4 * k} />)}
        {SPOTS.map((q) => { const p = spot(q); return <circle key={q} data-testid={`prof-spot-${q}`} cx={p[0]} cy={-p[1]} r={(at === q ? 5 : 3.5) * k} fill={at === q ? "#00E5FF" : "#3E485C"} className="cursor-pointer hover:fill-[#FF9F0A]" onClick={() => onSpot(q)}><title>İskelet çizgisi buradan geçer</title></circle>; })}
      </g>
    </svg>
  );
};
export const ProfileDialog = () => {
  const doc = useStore((s) => s.doc), forId = getState().profFor, feature = forId && doc.features.find((f) => f.id === forId), start = feature ? feature.params : getState().profSet;
  const [set, setSet] = useState({ prof: start.prof, angle: start.angle || 0, at: start.at || "c", corner: start.corner || "miter", mirror: start.mirror || 0 }), [typed, setTyped] = useState(""), [error, setError] = useState(null), [own, setOwn] = useState(library);
  const { prof } = set, up = (p) => setSet((s) => ({ ...s, ...p })), fam = prof.k === "own" ? "own" : prof.k, mine = [...new Map([...own.map((p) => [p.id, p]), ...Object.entries(doc.profs || {}).map(([id, p]) => [id, { id, ...p }])]).values()];
  const seen = { ...doc, profs: Object.fromEntries(mine.map((p) => [p.id, p])) }, raw = curvesOfProf(prof, seen), curves = set.mirror ? mirrored(raw) : raw, box = curves.length ? extent(curves) : null, area = curves.length ? areaOf(curves) : 0;
  const family = (k) => { setError(null); setTyped(""); up({ prof: k === "own" ? { k, id: mine[0]?.id } : { k, s: sizesOf(k)[Math.min(3, sizesOf(k).length - 1)] } }); };
  const own_ = () => { const s = readSize(prof.k, typed); if (!s) return setError(`"${typed}" bu profil için uygun bir ölçü değil. Yazım: ${familyOf(prof.k).form}`); setError(null); up({ prof: { k: prof.k, s } }); };
  const go = (way) => (curves.length ? applyProfile({ ...set, angle: +String(set.angle).replace(",", ".") || 0, way }, forId) : setError("Önce bir profil seçin"));
  const Item = ({ k, l }) => <button data-testid={`prof-fam-${k}`} onClick={() => family(k)} className={`block w-full truncate rounded px-2 py-[3px] text-left text-[11.5px] ${fam === k ? "bg-[#00E5FF]/15 text-[#00E5FF]" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>{l}</button>;
  return (
    <DialogContent className={`${DLG} max-w-[780px]`} data-testid="profiles-modal">
      <Head title={feature ? `Profili değiştir: ${feature.name}` : "Profil"}>Profili seçin, sonra iskelet taslağını veya model kenarlarını gösterin. Mavi nokta, iskelet çizgisinin kesitin neresinden geçeceğini belirler.</Head>
      <div className="grid grid-cols-[190px_150px_1fr] gap-3">
        <div className="max-h-[340px] overflow-y-auto"><Item k="own" l={`Kendi profillerim (${mine.length})`} />{FAMILIES.map((f) => <Item key={f.k} k={f.k} l={f.l} />)}</div>
        <div className="flex max-h-[340px] flex-col gap-1">
          <div className="flex-1 overflow-y-auto rounded border border-[#2F3746]" data-testid="prof-sizes">
            {fam === "own" ? mine.map((p) => (
              <div key={p.id} className={`flex items-center justify-between px-2 text-[11.5px] ${prof.id === p.id ? "bg-[#00E5FF]/15 text-[#00E5FF]" : "text-[#C9D1D9]"}`}>
                <button data-testid={`prof-own-${p.name}`} onClick={() => up({ prof: { k: "own", id: p.id } })} className="flex-1 truncate py-[3px] text-left">{p.name}</button>
                {own.some((q) => q.id === p.id) && !doc.profs?.[p.id] && <button title="Kitaplıktan çıkar" onClick={() => { forgetProfile(p.id); setOwn(library()); if (prof.id === p.id) up({ prof: { k: "own" } }); }} className="pl-1 text-[#5E6877] hover:text-[#FF6B6B]">×</button>}
              </div>
            )) : sizesOf(prof.k).map((s) => <button key={s} data-testid={`prof-size-${s}`} onClick={() => up({ prof: { k: prof.k, s } })} className={`block w-full px-2 py-[3px] text-left font-mono text-[11.5px] ${prof.s === s ? "bg-[#00E5FF]/15 text-[#00E5FF]" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>{s}</button>)}
            {fam === "own" && !mine.length && <p className="p-2 text-[11px] text-[#8C97A7]">Henüz kendi profiliniz yok.</p>}
          </div>
          {fam === "own" ? <button data-testid="prof-new" onClick={() => { setState({ dialog: null }); run("PROFILENEW"); }} className="rounded border border-[#5AB0FF]/50 px-2 py-1 text-[11px] text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Profil oluştur</button>
            : anySize(prof.k) && <input data-testid="prof-typed" value={typed} placeholder={familyOf(prof.k).form} title="Listede olmayan ölçü: yazıp Enter'a basın" onChange={(e) => setTyped(e.target.value)} onKeyDown={(e) => e.key === "Enter" && own_()} onBlur={() => typed && own_()} className={`${inputCls} font-mono`} />}
        </div>
        <div className="space-y-2">
          <Preview curves={curves} at={set.at} angle={+set.angle || 0} onSpot={(at) => up({ at })} />
          <p className="text-[11px] text-[#8C97A7]" data-testid="prof-info">{box ? `${profName(prof, seen)}: ${fmt(box[2] - box[0], 2)} × ${fmt(box[3] - box[1], 2)} mm, alan ${fmt(area / 100, 2)} cm², ${prof.k === "SIGMA" ? "alüminyumda" : "çelikte"} ${fmt(area * (prof.k === "SIGMA" ? 0.0027 : 0.00785), 2)} kg/m${familyOf(prof.k) ? ` · ${familyOf(prof.k).std}` : ""}` : ""}</p>
          <div className="grid grid-cols-2 gap-2 text-[11px] text-[#8C97A7]">
            <label>Döndürme°<input data-testid="prof-angle" value={set.angle} onChange={(e) => up({ angle: e.target.value })} className={`${inputCls} font-mono`} /></label>
            <label>Köşeler<select data-testid="prof-corner" value={set.corner} onChange={(e) => up({ corner: e.target.value })} className={inputCls}><option value="miter">Gönye (açılı kesim)</option><option value="butt1">Düz, ilki boydan</option><option value="butt2">Düz, ikincisi boydan</option><option value="none">Kesme</option></select></label>
            <label className="flex items-center gap-1"><input type="checkbox" checked={!!set.mirror} onChange={(e) => up({ mirror: e.target.checked ? 1 : 0 })} />Kesiti aynala</label>
            <label className="flex items-center gap-1"><input type="checkbox" data-testid="prof-centroid" checked={set.at === "g"} onChange={(e) => up({ at: e.target.checked ? "g" : "c" })} />Ağırlık merkezinden</label>
          </div>
        </div>
      </div>
      {prof.k === "SIGMA" && <p className="text-[11px] text-[#FFD27A]">Sigma profillerin iç kesiti üreticiye göre değişir. Bu kesit yaklaşıktır; kendi üreticinizin çizimini "Profil oluştur" ile ekleyebilirsiniz.</p>}
      {error && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="prof-error">{error}</p>}
      <div className="flex gap-2">
        <button data-testid="prof-ok" onClick={() => go()} className={MAIN}>{feature ? "Değiştir" : "Modele yerleştir"}</button>
        {!feature && <button data-testid="prof-subs" title="Seçtiğiniz profili, modeldeki profillerin arasına koyar" onClick={() => go("subs")} className="h-8 rounded border border-[#3E485C] px-3 text-[12px] text-[#C9D1D9] hover:bg-[#232936]">Ara eleman olarak koy</button>}
        {!feature && <button data-testid="prof-section" onClick={() => go("section")} className="h-8 rounded border border-[#3E485C] px-3 text-[12px] text-[#C9D1D9] hover:bg-[#232936]">Kesiti çizime koy</button>}
      </div>
    </DialogContent>
  );
};
