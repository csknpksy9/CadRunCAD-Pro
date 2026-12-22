// Controls of the CAM simulation over the 3D view.
import { runtime, setState, useStore } from "@/cad/store";
import { minutes } from "@/cad/cam";
import { OP_COLORS } from "./camScene";
import { Icon } from "./Icon";

const mm = (v) => v.toFixed(2).replace(".", ",");
const B = ({ id, icon, title, onClick, on }) => <button data-testid={id} title={title} onClick={onClick} className={`rounded p-1 hover:bg-[#343D4E] ${on ? "text-[#00E5FF]" : "text-[#C9D1D9]"}`}><Icon name={icon} size={15} /></button>;
export const CamBar = () => {
  const sim = useStore((s) => (s.ribbon === "cam" ? s.camSim : null)), q = useStore((s) => s.camInfo);
  if (!sim) return null;
  const go = runtime.camSim, put = (p) => setState((s) => ({ camSim: { ...s.camSim, ...p } })), f = q ? q.now / (q.total || 1) : 0;
  return (
    <div className="absolute bottom-8 left-1/2 w-[620px] max-w-[94%] -translate-x-1/2 rounded border border-[#2B3240] bg-[#171B23]/95 px-3 py-2 text-[11px] text-[#C9D1D9]" data-testid="cam-bar">
      <div className="relative">
        <div className="mb-0.5 flex h-1.5 overflow-hidden rounded">{(q?.marks || []).map((m, i, L) => <span key={m.id} title={m.name} style={{ width: `${((L[i + 1]?.at ?? 1) - m.at) * 100}%`, background: OP_COLORS[m.n % OP_COLORS.length] }} />)}</div>
        <input type="range" data-testid="cam-seek" min={0} max={1000} value={Math.round(f * 1000)} onChange={(e) => { put({ playing: false }); go.seek(+e.target.value / 1000); }} className="w-full" />
      </div>
      <div className="flex items-center gap-1">
        <B id="cam-first" icon="SkipBack" title="Başa dön" onClick={() => { put({ playing: false }); go.seek(0); }} />
        <B id="cam-prev-op" icon="ChevronsLeft" title="Önceki işlem" onClick={() => { put({ playing: false }); go.op(-1); }} />
        <B id="cam-prev" icon="ChevronLeft" title="Bir hareket geri" onClick={() => { put({ playing: false }); go.move(-1); }} />
        <B id="cam-play" icon={sim.playing ? "Pause" : "Play"} title={sim.playing ? "Durdur" : "Oynat"} on onClick={() => { if (!sim.playing && q?.done) go.seek(0); put({ playing: !sim.playing }); }} />
        <B id="cam-next" icon="ChevronRight" title="Bir hareket ileri" onClick={() => { put({ playing: false }); go.move(1); }} />
        <B id="cam-next-op" icon="ChevronsRight" title="İşlemin sonu" onClick={() => { put({ playing: false }); go.op(1); }} />
        <B id="cam-last" icon="SkipForward" title="Sona git" onClick={() => { put({ playing: false }); go.end(); }} />
        <label className="ml-1 flex items-center gap-1 text-[10.5px] text-[#8C97A7]">Hız<select data-testid="cam-speed" value={sim.speed} onChange={(e) => put({ speed: +e.target.value })} className="h-[20px] rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{[1, 5, 20, 60, 200, 1000].map((v) => <option key={v} value={v}>{v}×</option>)}</select></label>
        {!q?.turn && <button data-testid="cam-compare" title="Kesilmiş ham parçayı modelle karşılaştırır" onClick={() => go.compare()} className="ml-1 rounded border border-[#2B3240] px-1.5 py-0.5 hover:border-[#00E5FF]">Modelle karşılaştır</button>}
        <span className="ml-auto truncate font-mono text-[10.5px]" data-testid="cam-time">{q ? `${minutes(q.now)} / ${minutes(q.total)}` : ""}</span>
        <B id="cam-close" icon="X" title="Simülasyonu kapat" onClick={() => setState({ camSim: null, camInfo: null })} />
      </div>
      {q && <div className="mt-0.5 flex justify-between gap-3 text-[10.5px] text-[#8C97A7]"><span className="truncate" data-testid="cam-now">{q.name}{q.of ? `, hareket ${q.move + 1}/${q.of}` : ""}</span>{q.pos && <span className="shrink-0 font-mono">{q.turn ? `X${mm(q.pos[0] * 2)} Z${mm(q.pos[2])}` : `X${mm(q.pos[0])} Y${mm(q.pos[1])} Z${mm(q.pos[2])}`}</span>}</div>}
      {q?.bad?.length > 0 && <p className="mt-1 rounded bg-[#3A1518] px-2 py-0.5 text-[#FFB4B4]" data-testid="cam-hits">Hızlı hareket malzemeye giriyor: {q.bad.map((b) => `${b.name} (${mm(b.deep)} mm)`).join(", ")}</p>}
      {q?.compared && <p className="mt-1 rounded bg-[#10261A] px-2 py-0.5" data-testid="cam-compared"><span className="text-[#6FD79A]">yeşil: ölçüsünde</span> · <span className="text-[#7FB2FF]">mavi: malzeme kaldı (en çok {mm(q.compared.left)} mm)</span> · {q.compared.gouge > 0.05 ? <span className="text-[#FF8A8A]">kırmızı: parçaya girildi (en çok {mm(q.compared.gouge)} mm)</span> : "parçaya girilmedi"}</p>}
    </div>
  );
};
