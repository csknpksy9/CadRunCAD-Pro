// Chooses what bodies look like and the light and background they are shown in; also the progress of a picture.
import { useState } from "react";
import { setState, useStore } from "@/cad/store";
import { LOOKS, SCENES, facesChosen, lookTargets, paintOf, sceneOf, setLook, setPaint, setScene } from "@/cad/looks";
import { Icon } from "./Icon";

const ball = (c, metal, rough) => `radial-gradient(circle at 35% 30%, ${metal ? "#fff" : rough < 0.4 ? "#ffffffcc" : "#ffffff55"} 0%, ${c} ${metal ? 38 : 45}%, #00000088 120%)`;
const Slider = ({ l, k, q, min, max, step, unit = "" }) => (
  <label className="flex items-center gap-2 py-0.5 text-[11px] text-[#C9D1D9]"><span className="w-20 text-[#8C97A7]">{l}</span><input type="range" data-testid={`scene-${k}`} min={min} max={max} step={step} value={q[k]} onChange={(e) => setScene({ [k]: +e.target.value })} className="min-w-0 flex-1" /><span className="w-9 text-right font-mono">{q[k]}{unit}</span></label>
);
export const LookPanel = () => {
  const what = useStore((s) => s.lookPanel), doc = useStore((s) => s.doc), going = useStore((s) => s.rendering), visual = useStore((s) => s.visual);
  const key = useStore((s) => (s.lookPanel === "look" ? lookTargets(s).join("|") : "")), ids = key ? key.split("|") : [], q = sceneOf(doc);
  const picks = useStore((s) => s.pick3d), faces = facesChosen({ pick3d: picks }), [whole, setWhole] = useState(false), byFace = faces.length > 0 && !whole, now = byFace ? paintOf(doc, faces[0]) : doc.looks?.[ids[0]];
  const name = (id) => doc.features.find((f) => f.id === id)?.name || id;
  const use = (v) => { if (byFace) setPaint(faces, v); else if (ids.length) setLook(ids, v); };
  return (
    <>
      {going != null && <div className="absolute inset-x-0 top-1/2 mx-auto flex w-72 items-center gap-3 rounded border border-[#2B3240] bg-[#171B23]/95 px-3 py-2 text-[12px] text-white" data-testid="render-progress"><span>Resim oluşuyor</span><div className="h-1.5 flex-1 rounded bg-[#2B3240]"><div className="h-full rounded bg-[#00E5FF]" style={{ width: `${going * 100}%` }} /></div><button data-testid="render-stop" onClick={() => setState({ renderStop: true })} className="text-[#FFB300]">Durdur</button></div>}
      {what && going == null && (
        <div className="absolute left-3 top-9 w-[250px] rounded border border-[#2B3240] bg-[#171B23]/95 p-2 text-[11.5px] text-[#D1D7E0] shadow-xl" data-testid="look-panel">
          <div className="mb-1.5 flex items-center gap-2">
            {[["look", "Malzeme ve Renk"], ["scene", "Sahne ve Işık"]].map(([k, l]) => <button key={k} data-testid={`look-tab-${k}`} onClick={() => setState({ lookPanel: k })} className={what === k ? "font-semibold text-[#00E5FF]" : "text-[#8C97A7] hover:text-white"}>{l}</button>)}
            <button className="ml-auto text-[#8C97A7] hover:text-white" data-testid="look-close" onClick={() => setState({ lookPanel: null })}><Icon name="X" size={13} /></button>
          </div>
          {what === "look" && <>
            <div className="mb-1.5 text-[11px] text-[#8C97A7]" data-testid="look-target">{byFace ? `${faces.length} yüz seçili` : ids.length ? ids.map(name).join(", ") : "Önce modelde bir gövdeye veya yüze tıklayın"}</div>
            {faces.length > 0 && <div className="mb-1.5 flex gap-1">{[[false, "Yalnız seçili yüz"], [true, "Bütün gövde"]].map(([v, l]) => <button key={l} data-testid={v ? "look-whole" : "look-face"} onClick={() => setWhole(v)} className={`flex-1 rounded border py-0.5 text-[11px] ${whole === v ? "border-[#00E5FF] text-white" : "border-[#2F3746] text-[#8C97A7]"}`}>{l}</button>)}</div>}
            <div className="grid grid-cols-5 gap-1.5">
              {Object.entries(LOOKS).map(([k, [l, c, m, r]]) => <button key={k} title={l} data-testid={`look-${k}`} disabled={!ids.length} onClick={() => use({ k })} className={`h-10 rounded border-2 disabled:opacity-40 ${now?.k === k ? "border-[#00E5FF]" : "border-transparent hover:border-[#3E485C]"}`}><span className="mx-auto block h-8 w-8 rounded-full" style={{ background: ball(c, m, r) }} /></button>)}
            </div>
            <div className="mt-2 flex items-center gap-2">
              <span className="flex-1 truncate">{now ? LOOKS[now.k]?.[0] : "Seçilmedi"}</span>
              {now && LOOKS[now.k]?.[4]?.free && <input type="color" title="Renk" data-testid="look-color" value={now.color || LOOKS[now.k][1]} onChange={(e) => use({ k: now.k, color: e.target.value })} className="h-6 w-9 rounded border border-[#2B3240] bg-transparent" />}
              {now && <button data-testid="look-clear" onClick={() => use(null)} className="text-[#8C97A7] hover:text-white">Kaldır</button>}
            </div>
            {visual !== "real" && <button data-testid="look-real" onClick={() => setState({ visual: "real" })} className="mt-1.5 w-full rounded border border-[#2F3746] py-1 hover:border-[#00E5FF]">Gerçekçi görünüşe geç</button>}
          </>}
          {what === "scene" && <>
            <div className="mb-1.5 flex flex-wrap gap-1">
              {Object.entries(SCENES).map(([k, [l, a, b]]) => <button key={k} title={l} data-testid={`scene-bg-${k}`} onClick={() => setScene({ bg: k })} className={`h-7 w-10 rounded border-2 ${q.bg === k ? "border-[#00E5FF]" : "border-[#2B3240]"}`} style={{ background: `linear-gradient(${a}, ${b})` }} />)}
              <input type="color" title="Kendi renginiz" data-testid="scene-bg-own" value={SCENES[q.bg] ? "#ffffff" : q.bg} onChange={(e) => setScene({ bg: e.target.value })} className="h-7 w-8 rounded border border-[#2B3240] bg-transparent" />
            </div>
            <Slider l="Işık gücü" k="light" q={q} min={0.2} max={2.5} step={0.05} /><Slider l="Işık yönü" k="az" q={q} min={-180} max={180} step={5} unit="°" /><Slider l="Yüksekliği" k="el" q={q} min={10} max={90} step={5} unit="°" />
            <label className="flex items-center gap-2 pt-1"><input type="checkbox" data-testid="scene-shadow" checked={!!q.shadow} onChange={(e) => setScene({ shadow: e.target.checked ? 1 : 0 })} />Gölge</label>
            <label className="flex items-center gap-2 pt-0.5"><input type="checkbox" data-testid="scene-floor" checked={!!q.floor} onChange={(e) => setScene({ floor: e.target.checked ? 1 : 0 })} />Zemine gölge düşsün</label>
          </>}
        </div>
      )}
    </>
  );
};
