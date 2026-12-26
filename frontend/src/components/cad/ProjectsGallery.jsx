// "Projelerim": machines and drives that the program designs from a calculation, and the ones already in the drawing.
import { DialogContent } from "@/components/ui/dialog";
import { useStore } from "@/cad/store";
import { MACH } from "@/cad/machcalc";
import { GALLERY, build3d, canDraw, inModel, makeFlat, makeSheets } from "@/cad/commandsProj";
import { openCalc } from "@/cad/commandsMach";
import { PICS } from "@/cad/projpics";
import { DLG, Head } from "./DraftDialogs";
import { Icon } from "./Icon";

const SMALL = "h-7 rounded border border-[#2F3746] px-2.5 text-[11.5px] text-[#C9D1D9] hover:border-[#00E5FF]";
const Card = ({ k }) => (
  <button data-testid={`gallery-${k}`} onClick={() => openCalc(k)} className="flex flex-col items-center gap-1 rounded border border-[#2F3746] bg-[#151820] p-2 text-[11.5px] text-[#E6EDF3] hover:border-[#00E5FF]">
    {PICS[k] ? <svg viewBox="-4 -4 308 208" className="h-[92px] w-full" aria-hidden="true"><path d={PICS[k]} fill="none" stroke="#8FB7E0" strokeWidth="1.4" strokeLinejoin="round" /></svg> : <span className="flex h-[92px] items-center text-[#8FB7E0]"><Icon name={MACH[k].icon} size={52} /></span>}
    {MACH[k].label}
  </button>
);
export const ProjectsGallery = () => {
  const doc = useStore((s) => s.doc), own = (doc.mech || []).filter((e) => canDraw(e.kind));
  return (
    <DialogContent className={`${DLG} max-w-[900px]`} data-testid="gallery-modal">
      <Head title="Projelerim: makineler ve tahrikler">Bir proje seçin, değerlerini yazın. Hesaptan 3B montaj, 2B çizim ve toleranslı teknik resim kurulur.</Head>
      {!!own.length && <div data-testid="gallery-own"><div className="mb-1 text-[11px] text-[#8C97A7]">Bu çizimdekiler</div>
        {own.map((e) => <div key={e.id} className="mb-1 flex flex-wrap items-center gap-2 rounded border border-[#2F3746] px-2 py-1 text-[12px]"><Icon name={MACH[e.kind].icon} size={16} className="text-[#64D2FF]" /><span className="flex-1 text-[#E6EDF3]">{e.name}</span>
          <button className={SMALL} data-testid={`own-edit-${e.id}`} onClick={() => openCalc(e.kind, e.id)}>Değerleri</button>
          <button className={SMALL} onClick={() => build3d(e)}>{inModel(e, doc) ? "3B güncelle" : "3B kur"}</button>
          <button className={SMALL} onClick={() => makeFlat(e)}>2B çizim</button>
          <button className={SMALL} onClick={() => makeSheets(e)}>Teknik resim</button></div>)}</div>}
      {GALLERY.map(([t, L]) => <div key={t}><div className="mb-1 text-[11px] text-[#8C97A7]">{t}</div><div className="grid grid-cols-2 gap-2 sm:grid-cols-4">{L.map((k) => <Card key={k} k={k} />)}</div></div>)}
      <div className="text-[11px] text-[#8C97A7]">Kaldırma makineleri ön tasarımdır; yapılmadan önce yetkili bir mühendisin standartlara göre hesaplayıp onaylaması gerekir.</div>
    </DialogContent>
  );
};
