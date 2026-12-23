// Over the 3D view while a result is open: what is shown, the scale of its colours, and curves over time or frequency.
import { useState } from "react";
import { useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { closeResult, isStale, setSim, setView } from "@/cad/commandsSim";
import { FIELDS, LOW_IS_BAD, at, autoScale, dispOf, fieldsOf, follows, frameName, ramp, scaleOf, show, shown } from "@/cad/results";
import { download } from "@/cad/io";
import { NumIn } from "./PanelBits";
import { Icon } from "./Icon";

const num = (t) => { const v = +String(t).trim().replace(/\./g, (m, i, q) => (q.includes(",") ? "" : m)).replace(",", "."); return String(t).trim() === "" || !Number.isFinite(v) ? null : v; };
const SEL = "h-[22px] rounded border border-[#2F3746] bg-[#0F1217] px-1 text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]";
const Btn = ({ id, on, icon, title, onClick }) => <button data-testid={id} title={title} data-active={!!on} onClick={onClick} className="flex h-[22px] w-[24px] items-center justify-center rounded border border-[#2F3746] text-[#C9D1D9] hover:border-[#00E5FF] data-[active=true]:border-[#00E5FF] data-[active=true]:bg-[#00E5FF]/20 data-[active=true]:text-[#00E5FF]"><Icon name={icon} size={13} /></button>;

const Legend = ({ r, v }) => {
  const sc = scaleOf(r, v.key, v.frame, v), n = Math.min(v.bands || 12, 12), C = ramp(v.ramp, v.bands || 60, LOW_IS_BAD.has(v.key)), [label, unit] = FIELDS[v.key], own = v.lo != null || v.hi != null;
  const plain = r.type === "modal" || r.type === "buckling", end = (k) => <span className="block w-[74px]"><NumIn testid={`legend-${k}`} value={shown(v.key, sc[k])} onChange={(t) => { const x = num(t); if (x == null || (k === "lo" ? x >= sc.hi : x <= sc.lo)) return false; setView({ [k]: x }); return undefined; }} /></span>;
  return (
    <div className="absolute left-3 top-16 rounded border border-[#2B3240] bg-[#171B23]/90 px-2.5 py-2 text-[11px] text-[#E6EDF3]" data-testid="result-legend">
      <div className="mb-1.5 max-w-[150px] font-semibold leading-tight">{label}{!plain && unit && <span className="font-normal text-[#8C97A7]"> ({unit})</span>}</div>
      {plain ? <p className="max-w-[150px] leading-snug text-[#8C97A7]">Yalnızca biçim gösterilir. Boyu gerçek bir yer değiştirme değildir.</p> : (
        <div className="flex gap-2">
          <div className="flex w-[18px] flex-col-reverse overflow-hidden rounded-sm" style={{ height: 228 }}>{C.map((c, i) => <span key={i} className="flex-1" style={{ background: `rgb(${c.join()})` }} />)}</div>
          <div className="flex flex-col justify-between font-mono" style={{ height: 228 }}>
            {end("hi")}{Array.from({ length: n / 2 - 1 }, (_, i) => <span key={i} className="pl-1.5">{shown(v.key, at(1 - (2 * (i + 1)) / n, sc))}</span>)}{end("lo")}
          </div>
        </div>
      )}
      {own && <button data-testid="legend-auto" className="mt-1 text-[10.5px] text-[#5AB0FF] hover:text-[#00E5FF]" onClick={() => setView({ lo: null, hi: null })}>Kendiliğinden ölçekle</button>}
    </div>
  );
};

const W = 330, H = 150, PAD = { l: 44, r: 12, t: 8, b: 22 };
const steps = (lo, hi, n) => { const raw = (hi - lo) / n || 1, e = 10 ** Math.floor(Math.log10(raw)), s = [1, 2, 5, 10].find((k) => k * e >= raw) * e, out = []; for (let v = Math.ceil(lo / s) * s; v <= hi + s * 1e-6; v += s) out.push(+v.toPrecision(8)); return out; };
const CURVES = {
  thermal: { title: "Sıcaklık (°C), zamana (s) göre", x: "s", y: "°C", head: ["Süre (s)", "En yüksek (°C)", "En düşük (°C)"] },
  harmonic: { title: "En büyük yer değiştirme (mm), frekansa (Hz) göre", x: "Hz", y: "mm", head: ["Frekans (Hz)", "En büyük yer değiştirme (mm)"] },
  drop: { title: "Çarpma kuvveti (N), zamana (ms) göre", x: "ms", y: "N", head: ["Süre (ms)", "Kuvvet (N)"] },
};
const Curve = ({ r, name }) => {
  const [i, setI] = useState(null), { x, y, y2 } = r.curve, heat = r.type === "thermal", T = CURVES[r.type], all = y2 ? [...y, ...y2] : y, lo = heat ? Math.min(...all) : 0, hi = Math.max(...all), sx = (v) => PAD.l + ((v - x[0]) / (x[x.length - 1] - x[0] || 1)) * (W - PAD.l - PAD.r), sy = (v) => H - PAD.b - ((v - lo) / (hi - lo || 1)) * (H - PAD.t - PAD.b), path = (L) => L.map((v, k) => `${k ? "L" : "M"}${sx(x[k]).toFixed(1)},${sy(v).toFixed(1)}`).join("");
  const near = (e) => { const b = e.currentTarget.getBoundingClientRect(), t = ((e.clientX - b.left) / b.width) * W; let k = 0; x.forEach((v, j) => { if (Math.abs(sx(v) - t) < Math.abs(sx(x[k]) - t)) k = j; }); setI(k); };
  const peak = y.indexOf(Math.max(...y)), k = i ?? (heat ? x.length - 1 : peak), head = T.head;
  return (
    <div className="absolute bottom-8 right-3 rounded border border-[#2B3240] bg-[#171B23]/95 px-2 pb-1 pt-1.5 text-[11px] text-[#C9D1D9]" data-testid="result-curve">
      <div className="flex items-center justify-between gap-3 px-1"><span className="font-semibold text-[#E6EDF3]">{T.title}</span><button title="Sayıları tablo olarak indir (CSV)" data-testid="curve-csv" onClick={() => download(`\ufeff${[head, ...x.map((v, j) => [v, y[j], ...(y2 ? [y2[j]] : [])])].map((q) => q.join(";").replace(/\./g, ",")).join("\r\n")}`, `${name}.csv`, "text/csv")} className="hover:text-[#00E5FF]"><Icon name="Download" size={13} /></button></div>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} onMouseMove={near} onMouseLeave={() => setI(null)}>
        {steps(lo, hi, 4).map((v) => <g key={v}><line x1={PAD.l} x2={W - PAD.r} y1={sy(v)} y2={sy(v)} stroke="#2B3240" /><text x={PAD.l - 5} y={sy(v) + 3} textAnchor="end" fontSize="9.5" fill="#8C97A7">{show(v, 3)}</text></g>)}
        {steps(x[0], x[x.length - 1], 5).map((v) => <text key={v} x={sx(v)} y={H - 7} textAnchor="middle" fontSize="9.5" fill="#8C97A7">{show(v, 3)}</text>)}
        {y2 && <path d={path(y2)} fill="none" stroke="#3987e5" strokeWidth="2" strokeLinejoin="round" />}
        <path d={path(y)} fill="none" stroke={heat ? "#d95926" : "#3987e5"} strokeWidth="2" strokeLinejoin="round" />
        <line x1={sx(x[k])} x2={sx(x[k])} y1={PAD.t} y2={H - PAD.b} stroke="#8C97A7" strokeDasharray="3 3" />
        {[y, y2].map((L, j) => L && <circle key={j} cx={sx(x[k])} cy={sy(L[k])} r="4" fill={j || !heat ? "#3987e5" : "#d95926"} stroke="#171B23" strokeWidth="2" />)}
      </svg>
      <div className="flex gap-3 px-1 pb-1 font-mono" data-testid="curve-read"><span>{show(x[k])} {T.x}</span>{heat ? <><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#d95926]" />en yüksek {show(y[k])}</span><span className="flex items-center gap-1"><i className="h-2 w-2 rounded-full bg-[#3987e5]" />en düşük {show(y2[k])}</span></> : <span>{show(y[k])} {T.y}</span>}</div>
    </div>
  );
};

export const ResultBar = () => {
  const v = useStore((s) => s.sim.view), got = useStore((s) => s.ribbon !== "cam" && s.sim.view && s.sim.results[s.sim.view.id]), doc = useStore((s) => s.doc), probes = useStore((s) => s.sim.probes.length), study = doc.studies?.find((q) => q.id === v?.study);
  const old = useStore((s) => { const w = s.sim.view, q = w && s.doc.studies?.find((x) => x.id === w.study); return !!q && isStale(s, q, w.id); });
  if (!v || !got) return null;
  const { r } = got, keys = fieldsOf(r), u = dispOf(r, v.frame), auto = u ? autoScale(r, v.frame) : 0;
  return (
    <>
      <div className="absolute left-3 top-2 flex max-w-[calc(100%-130px)] flex-wrap items-center gap-1.5 rounded border border-[#2B3240] bg-[#171B23]/95 px-2 py-1 text-[11px] text-[#C9D1D9]" data-testid="result-bar">
        <span className="max-w-[150px] truncate font-semibold text-[#00E5FF]">{study?.name || "Sonuç"}{r.type === "mesh" ? ": ağ" : ""}</span>
        {keys.length > 0 && <select data-testid="result-field" className={SEL} value={v.key} onChange={(e) => setView({ key: e.target.value, lo: null, hi: null })}>{keys.map((k) => <option key={k} value={k}>{FIELDS[k][0]}</option>)}</select>}
        {r.frames.length > 0 && <select data-testid="result-frame" className={SEL} value={v.frame} onChange={(e) => setView({ frame: +e.target.value, scale: null, anim: follows(r) ? false : v.anim })}>{r.frames.map((f, i) => <option key={i} value={i}>{frameName(r.type, f, i)}</option>)}</select>}
        {u && <span className="flex items-center gap-1" title="Yer değiştirme görünsün diye kaç kat büyütülüyor. 1: gerçek, 0: kapalı"><span className="text-[#8C97A7]">Büyütme</span><span className="w-[58px]"><NumIn testid="result-scale" value={show(v.scale ?? auto, 3)} onChange={(t) => { const x = num(t); if (x == null || x < 0) return false; setView({ scale: x }); return undefined; }} /></span>{v.scale != null && <button title="Kendiliğinden" onClick={() => setView({ scale: null })} className="text-[#8C97A7] hover:text-[#00E5FF]"><Icon name="RotateCcw" size={12} /></button>}</span>}
        {(u || r.frames.length > 1) && <Btn id="result-anim" on={v.anim} icon={v.anim ? "Pause" : "Play"} title="Canlandır" onClick={() => setView({ anim: !v.anim })} />}
        <Btn id="result-mesh" on={v.mesh} icon="Grid3x3" title="Ağ çizgileri" onClick={() => setView({ mesh: !v.mesh })} />
        {v.key && <>
          <Btn id="result-bands" on={v.bands} icon="Rows4" title="Renkleri bantlara ayır / yumuşat" onClick={() => setView({ bands: v.bands ? 0 : 12 })} />
          <Btn id="result-ramp" on={v.ramp === "even"} icon="Contrast" title="Renk körlüğüne ve siyah beyaz baskıya uygun renkler" onClick={() => setView({ ramp: v.ramp === "even" ? "classic" : "even" })} />
          <Btn id="result-ends" on={v.ends} icon="Tag" title="En çok ve en az değer etiketleri" onClick={() => setView({ ends: !v.ends })} />
          <Btn id="result-probe" icon="Pipette" title="Tıklanan noktadaki değeri oku" onClick={() => run("SIMPROBE")} />
          {probes > 0 && <Btn id="result-unprobe" icon="Eraser" title="Okunan değerleri temizle" onClick={() => setSim({ probes: [] })} />}
        </>}
        <Btn id="result-section" icon="SquareSplitHorizontal" title="Kesit" onClick={() => run("SECTION3D")} />
        <button data-testid="result-close" onClick={closeResult} className="flex h-[22px] items-center rounded border border-[#2F3746] px-1.5 hover:border-[#00E5FF]">Modele dön</button>
        {old && <span className="rounded bg-[#FFB300]/15 px-1.5 py-0.5 text-[#FFD27A]" data-testid="result-stale">Model sonradan değişti; yeniden çözün</span>}
      </div>
      {v.key && <Legend r={r} v={v} />}
      {r.curve && <Curve r={r} name={study?.name || "sonuc"} />}
    </>
  );
};
