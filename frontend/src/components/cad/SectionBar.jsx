// Moves the plane that cuts the picture of the model open.
import { setState, useStore } from "@/cad/store";
import { STD_FRAMES } from "@/cad/solid";
import { NumIn } from "./PanelBits";

export const SectionBar = () => {
  const q = useStore((s) => s.section), bodies = useStore((s) => s.bodies);
  if (!q || !bodies.length) return null;
  const lo = [0, 1, 2].map((i) => Math.min(...bodies.map((b) => b.bbox[i]))), hi = [0, 1, 2].map((i) => Math.max(...bodies.map((b) => b.bbox[i + 3]))), mid = lo.map((v, i) => (v + hi[i]) / 2);
  // how far the model reaches along the normal of the plane
  const W = [0, 1, 2, 3, 4, 5, 6, 7].map((k) => [0, 1, 2].reduce((s, i) => s + ((k >> i) & 1 ? hi[i] : lo[i]) * q.F.n[i] - q.F.o[i] * q.F.n[i], 0)), a = Math.min(...W), b = Math.max(...W);
  const put = (x) => setState((s) => ({ section: { ...s.section, ...x } })), btn = "rounded border border-[#2B3240] px-1.5 py-0.5 hover:border-[#00E5FF] hover:text-white";
  return (
    <div className="absolute left-1/2 top-10 flex -translate-x-1/2 items-center gap-2 rounded border border-[#2B3240] bg-[#171B23]/95 px-2 py-1 text-[11px] text-[#C9D1D9]" data-testid="section-bar">
      <span className="text-[#D08A4A]">Kesit</span>
      {[["YZ", "Sağ"], ["XZ", "Ön"], ["XY", "Üst"]].map(([k, l]) => <button key={k} data-testid={`section-${k}`} className={btn} onClick={() => put({ F: { ...STD_FRAMES[k], o: mid }, d: 0 })}>{l}</button>)}
      <input type="range" data-testid="section-range" min={a} max={b} step={(b - a) / 200 || 1} value={q.d} onChange={(e) => put({ d: +e.target.value })} className="w-40" />
      <span className="w-16"><NumIn testid="section-d" value={q.d} onChange={(v) => { const x = +String(v).replace(",", "."); if (!Number.isFinite(x)) return false; put({ d: x }); return undefined; }} /></span>
      <button className={btn} data-testid="section-flip" onClick={() => put({ flip: !q.flip })}>Ters çevir</button>
      <button className={btn} data-testid="section-close" onClick={() => setState({ section: null })}>Kapat</button>
    </div>
  );
};
