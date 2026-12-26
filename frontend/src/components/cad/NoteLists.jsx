// Lists beside the model: what its file says of it, its 3D sizes and tolerances, and the views that were written on.
import { setState, useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { KINDS, said, solve } from "@/cad/pmi";
import { dropPmi } from "@/cad/commandsPmi";
import { dropMarkView, openMark } from "@/cad/commandsMark";
import { groups, has, infoFor } from "@/cad/partinfo";
import { Icon } from "./Icon";

const NONE = [];
const head = "border-b border-[#2B3240] bg-[#151820] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#6B7585]";
const Pair = ({ n, v }) => <div data-testid="info-row" className="flex gap-2 px-3 py-[2px] text-[11.5px]">{n && <span className="w-24 shrink-0 break-words text-[10.5px] leading-[17px] text-[#8C97A7]">{n}</span>}<span className="min-w-0 flex-1 select-text whitespace-pre-wrap break-words text-[#C9D1D9]">{v}</span></div>;
const Sub = ({ children }) => <div className="px-3 pb-0.5 pt-1.5 text-[10.5px] font-semibold text-[#00E5FF]">{children}</div>;
// What the opened file says beside its shape: properties, notes, tolerances without a known place, texts drawn on the model
export const InfoList = () => {
  const doc = useStore((s) => s.doc), chosen = useStore((s) => s.selectedFeature), on = useStore((s) => s.selInfo), shown = useStore((s) => s.showPmi !== false), { info, name } = infoFor(doc, chosen);
  if (!has(info)) return null;
  return (
    <>
      <div className={`${head} flex items-center justify-between`}><span className="truncate">Parça Bilgileri{name ? `: ${name}` : ""}</span>{!name && info.draw && <button data-testid="info-eye" title="Göster / gizle" onClick={() => setState({ showPmi: !shown })} className="hover:text-white"><Icon name={shown ? "Eye" : "EyeOff"} size={12} /></button>}</div>
      <div className="max-h-80 overflow-y-auto pb-1.5" data-testid="info-list">
        {info.props && <><Sub>Özellikler</Sub>{info.props.map((q, i) => <Pair key={i} {...q} />)}</>}
        {groups(info).map(([title, L]) => <div key={title}><Sub>{title}</Sub>{L.map((q, i) => <Pair key={i} n={q.n} v={q.v} />)}</div>)}
        {info.tols && <div title="Dosya bunların hangi yüze ait olduğunu söylemiyor ya da yeri okunamadı"><Sub>Yüzü belirtilmemiş ölçü ve toleranslar</Sub>{info.tols.map((q, i) => <Pair key={i} n={KINDS[q.k]} v={q.t} />)}</div>}
        {info.draw && !name && <><Sub>Model üzerindeki yazı ve semboller</Sub>{info.draw.map((q, i) => (
          <div key={i} data-testid="info-draw" onClick={() => setState({ selInfo: on === q ? null : q, showPmi: true })} className={`cursor-pointer truncate px-3 py-[2px] text-[11.5px] ${on === q ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>{q.n || `Yazı ${i + 1}`}</div>))}</>}
      </div>
    </>
  );
};
export const PmiList = () => {
  const L = useStore((s) => s.doc.pmi) || NONE, bodies = useStore((s) => s.bodies), on = useStore((s) => s.selPmi), shown = useStore((s) => s.showPmi !== false);
  if (!L.length) return null;
  return (
    <>
      <div className={`${head} flex items-center justify-between`}><span>3B Ölçüler ({L.length})</span><button data-testid="pmi-eye" title="Göster / gizle" onClick={() => setState({ showPmi: !shown })} className="hover:text-white"><Icon name={shown ? "Eye" : "EyeOff"} size={12} /></button></div>
      <div className="max-h-64 overflow-y-auto py-1" data-testid="pmi-list">
        {L.map((e) => {
          const r = solve(e, bodies);
          return (
            <div key={e.id} data-testid="pmi-row" title={r.error || KINDS[e.k]} onClick={() => setState({ selPmi: e.id, selectedFeature: null, pick3d: e.refs.map((ref) => ({ ref })) })} onDoubleClick={() => run("PMIEDIT")}
              className={`group flex cursor-pointer items-center gap-2 px-3 py-[2px] text-[11.5px] ${on === e.id ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>
              <span className="w-24 truncate text-[10.5px] text-[#8C97A7]">{KINDS[e.k]}</span><span className={`flex-1 truncate font-mono ${r.error ? "text-[#FF6B6B]" : ""}`}>{said(e, r)}</span>
              <button title="Sil" onClick={(ev) => { ev.stopPropagation(); dropPmi(e.id); }} className="opacity-0 hover:text-[#FF6B6B] group-hover:opacity-100"><Icon name="Trash2" size={12} /></button>
            </div>
          );
        })}
      </div>
    </>
  );
};
export const MarkList = () => {
  const L = useStore((s) => s.doc.marks) || NONE, on = useStore((s) => s.markup?.id);
  if (!L.length) return null;
  return (
    <>
      <div className={head}>İşaretlemeler ({L.length})</div>
      <div className="py-1" data-testid="mark-list">
        {L.map((m) => (
          <div key={m.id} data-testid="mark-row" onClick={() => openMark(m.id)} className={`group flex cursor-pointer items-center gap-2 px-3 py-[2px] text-[11.5px] ${on === m.id ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>
            <Icon name="Highlighter" size={12} /><span className="flex-1 truncate">{m.name}</span><span className="text-[10px] text-[#5E6877]">{m.items.length}</span>
            <button title="Sil" onClick={(ev) => { ev.stopPropagation(); dropMarkView(m.id); }} className="opacity-0 hover:text-[#FF6B6B] group-hover:opacity-100"><Icon name="Trash2" size={12} /></button>
          </div>
        ))}
      </div>
    </>
  );
};
