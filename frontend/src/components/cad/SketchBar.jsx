// The strip under an open sketch: how far it is defined, whether its outline is closed, and the way out.
import { useMemo } from "react";
import { useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { freedom } from "@/cad/constrain";
import { areasOf, sketchData } from "@/cad/solid";
import { sketchOf } from "@/cad/spaces";

const Btn = ({ id, cmd, children, strong }) => <button data-testid={id} onClick={() => run(cmd)} className={`rounded border px-2 ${strong ? "border-[#30D158]/60 text-[#30D158] hover:bg-[#30D158]/15" : "border-[#3E485C] text-[#C9D1D9] hover:border-[#00E5FF] hover:text-[#00E5FF]"}`}>{children}</button>;

export const SketchBar = () => {
  const doc = useStore((s) => s.doc), ents = doc.entities, cons = doc.cons, params = doc.params;
  const { free, areas, any } = useMemo(() => {
    const real = ents.filter((e) => !e.org);
    let n = 0;
    try { n = real.length ? freedom({ entities: ents, cons, params }) : null; } catch (e) { n = null; }
    return { free: n, areas: areasOf(ents).length, any: sketchData(ents).curves.length > 0 };
  }, [ents, cons, params]);
  return (
    <div className="flex h-[26px] items-center gap-3 border-t border-[#2B3240] bg-[#1b2433] px-2 text-[11px]" data-testid="sketch-bar">
      <span className="text-[#5AB0FF]">Taslak: {sketchOf(doc, doc.space.id)?.name}</span>
      {free != null && <span data-testid="sketch-freedom" className={free ? "text-[#FFB300]" : "text-[#30D158]"}>{free ? `${free} serbestlik kaldı` : "Tam tanımlı"}</span>}
      {any && <span data-testid="sketch-areas" className={areas ? "text-[#8C97A7]" : "text-[#FF8A8A]"}>{areas ? `${areas} kapalı profil` : "Profil kapalı değil"}</span>}
      <span className="flex-1" />
      <Btn id="sketch-convert" cmd="CONVERTEDGES">Model kenarını al</Btn>
      <Btn id="sketch-construction" cmd="CONSTRUCTION">Konstrüksiyon</Btn>
      <Btn id="sketch-extrude" cmd="EXTRUDE">Extrude</Btn>
      <Btn id="sketch-cut" cmd="EXTRUDECUT">Kes</Btn>
      <Btn id="sketch-close" cmd="SKETCHCLOSE" strong>Taslağı bitir</Btn>
    </div>
  );
};
