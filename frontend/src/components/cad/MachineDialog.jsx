// Machine element calculations: values on the left, answer on the right as they are typed.
import { useMemo, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState, useStore } from "@/cad/store";
import { download } from "@/cad/io";
import { GROUPS, MACH, choices, fresh, say, shown, solve } from "@/cad/machcalc";
import { MODELS } from "@/cad/machmodel";
import { isProject } from "@/cad/machasm";
import { build3d, canDraw, inModel, makeFlat, makeSheets } from "@/cad/commandsProj";
import { reportHtml } from "@/cad/machreport";
import { material, materialNames } from "@/cad/materials";
import { canJoin, forget, isBlank, keep, placeOf, sendFit } from "@/cad/commandsMach";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const SMALL = "h-7 rounded border border-[#2F3746] px-2.5 text-[11.5px] text-[#C9D1D9] hover:border-[#00E5FF]";
const dot = (s) => s.replace(/,/g, "."), comma = (v) => String(v ?? "").replace(".", ",");
const Num = ({ id, value, onSet }) => <input data-testid={id} inputMode="decimal" value={comma(value)} onChange={(e) => onSet(dot(e.target.value))} className={`${inputCls} font-mono`} />;
const Wide = ({ w, ...p }) => <span className={w}><select {...p} className={inputCls} /></span>;
const kept = {}; // what was typed in each calculation, until the program is closed

const Rows = ({ f, rows, onSet }) => {
  const put = (i, k, x) => onSet(rows.map((r, j) => (j === i ? { ...r, [k]: x } : r)));
  return (
    <div className="mt-2"><div className="mb-1 flex items-center text-[11px] text-[#8C97A7]">{f.l}<button data-testid={`mach-add-${f.k}`} className="ml-auto text-[#00E5FF]" onClick={() => onSet([...rows, { ...(rows.at(-1) || Object.fromEntries(f.cols.map(([k, , d]) => [k, d]))) }])}>+ satır</button></div>
      <table className="w-full table-fixed text-[11px]"><thead><tr className="text-left text-[#8C97A7]">{f.cols.map((c) => <th key={c[0]} className="pb-0.5 font-normal leading-tight">{c[1]}</th>)}<th className="w-5" /></tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i}>{f.cols.map(([k, l, , t]) => <td key={k} className="pb-1 pr-1">{t === "bool" ? <input type="checkbox" aria-label={l} data-testid={`mach-${f.k}-${i}-${k}`} checked={!!+r[k]} onChange={(e) => put(i, k, +e.target.checked)} /> : t ? <input aria-label={l} data-testid={`mach-${f.k}-${i}-${k}`} value={r[k] || ""} onChange={(e) => put(i, k, e.target.value)} className={`${inputCls} px-1 font-mono`} /> : <input aria-label={l} data-testid={`mach-${f.k}-${i}-${k}`} inputMode="decimal" value={comma(r[k])} onChange={(e) => put(i, k, dot(e.target.value))} className={`${inputCls} px-1 font-mono`} />}</td>)}
          <td><button aria-label="Satırı sil" data-testid={`mach-del-${f.k}-${i}`} disabled={rows.length < 2} onClick={() => onSet(rows.filter((_, j) => j !== i))} className="text-[#8C97A7] hover:text-[#FF6B6B] disabled:opacity-30"><Icon name="X" size={12} /></button></td></tr>)}</tbody></table></div>
  );
};

// The shaft as it is typed: steps, bearings, loads; drawn over the charts with the same length scale
const W = 440, PAD = 44, INNER = W - PAD - 10;
const ShaftPicture = ({ v }) => {
  const S = v.seg.map((s) => ({ ...s, L: +s.L || 0, d: +s.d || 0 })), L = S.reduce((q, s) => q + s.L, 0), D = Math.max(...S.map((s) => s.d)), k = INNER / L, x = (q) => PAD + q * k, h = (d) => (d / D) * 40;
  if (!(L > 0 && D > 0)) return null;
  let at = 0;
  return (
    <svg viewBox={`0 0 ${W} 96`} className="w-full" data-testid="mach-shaft-picture" role="img" aria-label="Milin kademeleri, yatakları ve yükleri">
      {S.map((s, i) => { const x0 = x(at); at += s.L; return <g key={i}><rect x={x0} y={56 - h(s.d) / 2} width={s.L * k} height={h(s.d)} fill="#2B3444" stroke="#8C97A7" strokeWidth="0.8" />{!!+s.key && <rect x={x0 + s.L * k * 0.2} y={56 - h(s.d) / 2 + 1} width={s.L * k * 0.6} height={3} fill="#0F1217" />}<text x={x0 + (s.L * k) / 2} y={59} textAnchor="middle" fontSize="8" fill="#C9D1D9">Ø{comma(s.d)}</text></g>; })}
      <line x1={PAD - 4} x2={W - 6} y1="56" y2="56" stroke="#5E6877" strokeWidth="0.5" strokeDasharray="8 2 2 2" />
      {[["A", v.xA], ["B", v.xB]].map(([n, q]) => <g key={n} fill="#7fb0a0"><path d={`M${x(+q)} 79l-5 8h10z`} /><text x={x(+q) + 8} y="88" fontSize="9">{n}</text></g>)}
      {v.loads.map((q, i) => <g key={i} stroke="#ffb300" fill="#ffb300">{(+q.Fy || +q.Fz) ? <><line x1={x(+q.x)} x2={x(+q.x)} y1="10" y2="30" /><path d={`M${x(+q.x)} 34l-3-6h6z`} stroke="none" /></> : null}<text x={x(+q.x) + 4} y="14" fontSize="8" stroke="none">{[+q.Fy || +q.Fz ? `${say(Math.hypot(+q.Fy, +q.Fz))} N` : "", +q.T ? `${comma(q.T)} N·m` : ""].filter(Boolean).join(", ")}</text></g>)}
    </svg>
  );
};
const Chart = ({ c }) => {
  const [on, setOn] = useState(null), X = c.pts.map((p) => p[0]), Y = c.pts.map((p) => p[1]), x0 = Math.min(...X), x1 = Math.max(...X), lo = Math.min(0, c.min ?? 0, ...Y), hi = Math.max(0, c.max ?? 0, ...Y), H = 84, sx = (v) => PAD + ((v - x0) / (x1 - x0 || 1)) * INNER, sy = (v) => 8 + (1 - (v - lo) / (hi - lo || 1)) * (H - 22);
  const move = (e) => { const b = e.currentTarget.getBoundingClientRect(), q = x0 + ((((e.clientX - b.left) / b.width) * W - PAD) / INNER) * (x1 - x0); setOn(c.pts.reduce((m, p) => (Math.abs(p[0] - q) < Math.abs(m[0] - q) ? p : m))); };
  const peak = c.pts.reduce((m, p) => (Math.abs(p[1]) > Math.abs(m[1]) ? p : m)), p = on || peak;
  return (
    <div className="mt-2"><div className="flex text-[11px] text-[#8C97A7]"><span>{c.title}</span><span className="ml-auto font-mono text-[#C9D1D9]">{say(p[1])} {c.unit} <span className="text-[#8C97A7]">({c.xl || "x mm"} = {say(p[0])}{on ? "" : ", en büyük"})</span></span></div>
      <svg viewBox={`0 0 ${W} ${H}`} className="w-full" onPointerMove={move} onPointerLeave={() => setOn(null)} role="img" aria-label={`${c.title}, en büyük ${say(peak[1])} ${c.unit}`}>
        {[lo, hi].filter((v, i, a) => a.indexOf(v) === i).map((v) => <g key={v}><line x1={PAD} x2={W - 10} y1={sy(v)} y2={sy(v)} stroke="#2F3746" strokeWidth="0.6" /><text x={PAD - 4} y={sy(v) + 3} textAnchor="end" fontSize="8.5" fill="#8C97A7">{say(v, 3)}</text></g>)}
        <line x1={PAD} x2={W - 10} y1={sy(0)} y2={sy(0)} stroke="#5E6877" strokeWidth="0.8" />
        <polyline points={c.pts.map((q) => `${sx(q[0]).toFixed(1)},${sy(q[1]).toFixed(1)}`).join(" ")} fill="none" stroke="#4fa3ff" strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx={sx(p[0])} cy={sy(p[1])} r="3" fill="#4fa3ff" stroke="#1A1E27" strokeWidth="1.5" />
        <text x={PAD} y={H - 2} fontSize="8.5" fill="#8C97A7">{say(x0)}</text><text x={W - 10} y={H - 2} textAnchor="end" fontSize="8.5" fill="#8C97A7">{say(x1)}</text>
      </svg></div>
  );
};

// The hand calculation beside a finished analysis of the drawing
const Against = ({ facts }) => {
  const results = useStore((s) => s.sim.results), studies = useStore((s) => s.doc.studies), L = (studies || []).map((s) => ({ s, q: results[s.id]?.r?.summary })).filter((x) => x.q?.vm != null);
  const row = (l, a, b, u) => <tr key={l} className="border-t border-[#232936]"><td className="py-0.5">{l}</td><td className="text-right font-mono">{say(a)}</td><td className="text-right font-mono">{say(b)}</td><td className="text-right font-mono">{a ? `%${say(((b - a) / a) * 100, 3)}` : "-"}</td><td className="pl-2 text-[#8C97A7]">{u}</td></tr>;
  return (
    <div className="mt-3 text-[11.5px]" data-testid="mach-against"><div className="text-[#8C97A7]">Simülasyonla karşılaştırma</div>
      {!L.length ? <div className="text-[#8C97A7]">Modeli kurup Simülasyon sekmesinde statik bir analiz çözünce sonucu burada elle hesapla yan yana görünür.</div> : L.map(({ s, q }) => <table key={s.id} className="mt-1 w-full"><thead><tr className="text-left text-[#8C97A7]"><th className="font-normal">{s.name}</th>{["Elle hesap", "Simülasyon", "Fark"].map((h) => <th key={h} className="text-right font-normal">{h}</th>)}<th /></tr></thead><tbody>{facts.stress != null && row("En büyük eşdeğer gerilme", facts.stress, q.vm, "MPa")}{facts.disp != null && q.disp != null && row("En büyük yer değiştirme", facts.disp, q.disp, "mm")}</tbody></table>)}
      {!!L.length && <div className="text-[11px] text-[#8C97A7]">Simülasyon köşe ve kama yuvalarındaki gerilme yığılmasını da içerir, elle hesaptaki değer çentiksizdir; gerilmede fark beklenir. Analizdeki yük ve mesnetler hesaptakiyle aynı olmalı.</div>}
    </div>
  );
};

export const MachineDialog = () => {
  const open = useStore((s) => s.mach) || { kind: "shaft" }, doc = useStore((s) => s.doc), entry = (doc.mech || []).find((e) => e.id === open.id);
  const start = (kind, id) => { const e = (doc.mech || []).find((q) => q.id === id); return { kind, id: e?.id || null, name: e?.name || "", v: { ...fresh(kind), ...(e?.v || kept[kind]) }, at: e?.at || [0, 0, 0] }; };
  const [s, set] = useState(() => start(entry?.kind || open.kind, open.id)), [tab, setTab] = useState("res"), D = MACH[s.kind], saved = (doc.mech || []).find((e) => e.id === s.id);
  const put = (k, x) => set((q) => { const v = { ...q.v, [k]: x }; if (!q.id) kept[q.kind] = v; return { ...q, v }; });
  const go = (kind, id = null, more) => { const n = start(kind, id); if (more) Object.assign(n, more(n)); set(n); setTab("res"); };
  const got = useMemo(() => { try { return { r: solve(s.kind, s.v, (n) => material(doc, n)) }; } catch (e) { return { error: e.message }; } }, [s.kind, s.v, doc]), r = got.r;
  const entryNow = () => ({ ...saved, id: s.id, kind: s.kind, name: s.name, v: s.v, at: s.at.map((q) => +q || 0) });
  const save = () => { const e = keep(entryNow()); set((q) => ({ ...q, id: e.id, name: e.name })); }, act = (f) => { try { f(entryNow(), where); } catch (e) { setState({ dialog: "machine" }); set((q) => ({ ...q, bad: e.message })); } };
  const send = (q) => go(q.to, null, (n) => (q.rows ? { v: { ...n.v, loads: gearLoads(n.v, q.rows) } } : handed(q, { ...n.v, ...q.v }))), canBuild = r && (MODELS[s.kind] ? r.out !== null : isProject(s.kind) && !!r.out), there = canBuild && inModel(saved, doc), changed = saved && JSON.stringify([saved.v, saved.name, saved.at]) !== JSON.stringify([s.v, s.name, s.at.map((q) => +q || 0)]);
  const asks = canBuild && !there && !isBlank(doc), joins = canJoin(entryNow(), doc), where = !asks || there ? undefined : joins && s.where ? s.where : placeOf(entryNow(), doc);
  // what a shaft asks for takes its place on that shaft: q.mid is the middle of the seat, measured from the start of the shaft
  function handed(q, v) {
    let long = 0; try { const o = solve(q.to, v, (n) => material(doc, n)).out; long = q.to === "key" ? o.L : o.B; } catch (e) { /* the dialog tells what is wrong */ }
    return q.mid == null ? { v } : { v, at: [+((+s.at[0] || 0) + q.mid - long / 2).toFixed(3), s.at[1], s.at[2]] };
  }
  const all = r?.rows.filter((q) => q[3] != null) || [], bad = all.filter((q) => !q[3]).length;
  return (
    <DialogContent className={`${DLG} max-w-[1080px]`} data-testid="machine-modal" onKeyDown={(e) => e.stopPropagation()}>
      <Head title="Makine Elemanları">Değerleri yazdıkça sonuç yenilenir. Tasarım hesabıdır; standardın tam denetiminin yerine geçmez.</Head>
      <div className="flex flex-wrap items-center gap-2 text-[11.5px]">
        <Wide w="w-52" data-testid="mach-kind" aria-label="Hesap" value={s.kind} onChange={(e) => go(e.target.value)}>{Object.entries(GROUPS).map(([g, l]) => <optgroup key={g} label={l}>{Object.entries(MACH).filter(([, m]) => m.group === g).map(([k, m]) => <option key={k} value={k}>{m.label}</option>)}</optgroup>)}</Wide>
        {!!doc.mech?.length && <Wide w="w-52" data-testid="mach-saved" aria-label="Kayıtlı hesaplar" value={s.id || ""} onChange={(e) => { const m = doc.mech.find((q) => q.id === e.target.value); go(m?.kind || s.kind, m?.id); }}><option value="">Yeni hesap</option>{doc.mech.map((m) => <option key={m.id} value={m.id}>{m.name}{m.name === MACH[m.kind].label ? "" : ` (${MACH[m.kind].label})`}</option>)}</Wide>}
        <span className="w-44"><input data-testid="mach-name" aria-label="Hesabın adı" placeholder="Hesabın adı" value={s.name} onChange={(e) => set({ ...s, name: e.target.value })} className={inputCls} /></span>
        <button data-testid="mach-save" className={SMALL} onClick={save}>{saved ? (changed ? "Değişikliği kaydet" : "Kayıtlı") : "Çizimle kaydet"}</button>
        {saved && <button data-testid="mach-forget" className={SMALL} onClick={() => { forget(s.id); go(s.kind); }}>Kaydı sil</button>}
      </div>
      <div className="grid gap-5 md:grid-cols-[320px_1fr]">
        <div className="text-[11.5px]" data-testid="mach-inputs">
          {D.inputs.filter((f) => shown(f, s.v)).map((f) => (f.t === "rows" ? <Rows key={f.k} f={f} rows={s.v[f.k]} onSet={(x) => put(f.k, x)} /> : (
            <label key={f.k} className="mb-1 flex items-center gap-2"><span className="flex-1 leading-tight text-[#8C97A7]">{f.l}</span>
              {f.t === "bool" ? <span className="w-[156px] shrink-0"><input type="checkbox" data-testid={`mach-${f.k}`} checked={!!+s.v[f.k]} onChange={(e) => put(f.k, +e.target.checked)} /></span>
                : f.t === "num" ? <><span className="w-24 shrink-0"><Num id={`mach-${f.k}`} value={s.v[f.k]} onSet={(x) => put(f.k, x)} /></span><span className="w-[52px] shrink-0 text-[#5E6877]">{f.u}</span></>
                  : <Wide w="w-[156px] shrink-0" data-testid={`mach-${f.k}`} value={s.v[f.k]} onChange={(e) => put(f.k, e.target.value)}>{(f.t === "mat" ? [...(f.none === 0 ? [] : [["", "Elle yazacağım"]]), ...materialNames(doc).map((n) => [n, n])] : choices(f, s.v)).map(([k, l]) => <option key={k} value={k}>{l}</option>)}</Wide>}</label>)))}
          <button data-testid="mach-reset" className="mt-1 text-[11px] text-[#8C97A7] hover:text-white" onClick={() => { delete kept[s.kind]; set({ ...s, v: fresh(s.kind) }); }}>Başlangıç değerlerine dön</button>
        </div>
        <div className="min-w-0 text-[11.5px]">
          {D.note && <div className="mb-2 text-[#8C97A7]">{D.note}</div>}
          {(got.error || s.bad) && <div className="text-[12px] text-[#FF6B6B]" data-testid="mach-error">{got.error || s.bad}</div>}
          {r && <>
            {!!all.length && <div data-testid="mach-verdict" className={`mb-2 flex items-center gap-1.5 text-[12.5px] ${bad ? "text-[#FF6B6B]" : "text-[#4cd07d]"}`}><Icon name={bad ? "TriangleAlert" : "Check"} size={14} />{bad ? `${all.length} denetimin ${bad} tanesi sağlanmıyor` : all.length > 1 ? `${all.length} denetimin hepsi sağlanıyor` : "Denetim sağlanıyor"}</div>}
            <div className="mb-2 flex gap-1">{[["res", "Sonuç"], ["steps", "Hesap adımları"], ...(r.table ? [["table", "Seçenekler"]] : [])].map(([k, l]) => <button key={k} data-testid={`mach-tab-${k}`} onClick={() => setTab(k)} className={`h-7 rounded border px-2.5 ${tab === k ? "border-[#00E5FF] text-white" : "border-[#2F3746] text-[#8C97A7]"}`}>{l}</button>)}</div>
            {tab === "res" && <>
              <table className="w-full" data-testid="mach-results"><tbody>{r.rows.map(([l, x, u, ok]) => <tr key={l} className="border-t border-[#232936]"><td className="w-[42%] py-1 pr-2 text-[#8C97A7]">{l}</td><td className="whitespace-nowrap py-1 pr-2 text-right font-mono text-[12.5px] text-white">{say(x)}</td><td className="py-1 text-[#8C97A7]">{u}</td><td className={`w-[84px] py-1 text-right ${ok ? "text-[#4cd07d]" : "text-[#FF6B6B]"}`}>{ok === true ? "uygun" : ok === false ? "uygun değil" : ""}</td></tr>)}</tbody></table>
              {r.warn.map((w) => <div key={w} className="mt-1.5 text-[#FFB300]" data-testid="mach-warn">{w}</div>)}
              {s.kind === "shaft" && <ShaftPicture v={s.v} />}
              {r.charts?.map((c) => <Chart key={c.title} c={c} />)}
              {r.facts && <Against facts={r.facts} />}
            </>}
            {tab === "steps" && <table className="w-full" data-testid="mach-steps"><tbody>{r.steps.map(([l, f, x]) => <tr key={l} className="border-t border-[#232936] align-top"><td className="w-[24%] py-1 pr-2 text-[#8C97A7]">{l}</td><td className="py-1 pr-2 font-mono text-[11px]">{f}</td><td className="py-1 text-right font-mono text-[11px] text-white">{x}</td></tr>)}<tr className="border-t border-[#232936]"><td className="py-1 text-[#8C97A7]">Kaynak</td><td colSpan={2} className="py-1">{D.src}</td></tr></tbody></table>}
            {tab === "table" && r.table && <table className="w-full" data-testid="mach-table"><thead><tr className="text-left text-[#8C97A7]">{r.table.head.map((h) => <th key={h} className="font-normal">{h}</th>)}</tr></thead><tbody>{r.table.rows.map((q) => <tr key={q[0]} className="border-t border-[#232936]">{q.map((c, i) => <td key={i} className={`py-0.5 font-mono ${c === "uygun" ? "text-[#4cd07d]" : ""}`}>{c}</td>)}</tr>)}</tbody></table>}
          </>}
        </div>
      </div>
      {r && <div className="flex flex-wrap items-center gap-2 border-t border-[#2F3746] pt-3 text-[11.5px]">
        {r.send?.map((q) => <button key={q.l} data-testid={`mach-send-${q.to}`} className={SMALL} onClick={() => send(q)}>{q.l}</button>)}
        {r.fits?.map((q) => <button key={q.l + q.code} data-testid={`mach-fit-${q.hole ? "hole" : "shaft"}`} title="3B görünümde yüzü, 2B çizimde ölçüyü seçersiniz" className={SMALL} onClick={() => sendFit(q)}>{q.l} {q.code} yaz</button>)}
        <button data-testid="mach-report" className={SMALL} onClick={() => { const name = s.name || D.label; download(new Blob([reportHtml({ kind: s.kind, name, v: s.v, r, drawing: doc.name })], { type: "text/html" }), `${name}.html`, "text/html"); }}>Raporu kaydet</button>
        {canBuild && <div className="ml-auto flex flex-wrap items-center gap-1.5">{asks && <Wide w="w-36" data-testid="mach-where" aria-label="Nereye kurulsun" title={joins ? "" : "Açık çizimde tek parça var; proje ona eklenemez"} value={where} onChange={(e) => set({ ...s, where: e.target.value })}><option value="new">Yeni sekmeye</option><option value="here" disabled={!joins}>Açık çizime ekle</option></Wide>}<span className="text-[#8C97A7]">Yeri X Y Z</span>{[0, 1, 2].map((i) => <span key={i} className="w-14"><Num id={`mach-at-${i}`} value={s.at[i]} onSet={(x) => set({ ...s, at: s.at.map((q, j) => (j === i ? x : q)) })} /></span>)}{canDraw(s.kind) && <><button data-testid="mach-flat" title="Görünüşler, ölçüler ve toleranslar 2B çizim alanına gerçek ölçüde konur" className={SMALL} onClick={() => act(makeFlat)}>2B çizim</button><button data-testid="mach-sheets" title="Ölçülü, toleranslı ve geometrik toleranslı paftalar; projelerde montaj resmi ve parça listesiyle" className={SMALL} onClick={() => act(makeSheets)}>Teknik resim</button></>}<button data-testid="mach-build" title={there ? "Bu modelde elle değiştirdiğiniz ölçüler hesaptaki değerlere döner" : ""} className={MAIN} onClick={() => act(build3d)}>{there ? "Modeli güncelle" : isProject(s.kind) ? "3B montajı kur" : "3B modeli kur"}</button></div>}
      </div>}
    </DialogContent>
  );
};
// The gear pushes the shaft in the middle between its bearings; the torque leaves at the last step
const gearLoads = (v, { Ft, Fr, T }) => { const L = v.seg.reduce((q, x) => q + +x.L, 0), x = (+v.xA + +v.xB) / 2; return [{ x: +x.toFixed(1), Fy: +Fr.toFixed(0), Fz: +Ft.toFixed(0), T: +T.toFixed(2), m: 0 }, { x: +(L - v.seg.at(-1).L / 2).toFixed(1), Fy: 0, Fz: 0, T: -+T.toFixed(2), m: 0 }]; };
