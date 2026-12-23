// The analyses of the model: materials, supports, loads, contact, mesh and options of the open one, how far it is, and what came out.
import { useState } from "react";
import { commit, getState, log, setState, useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { evalFormula, isFormula, namesOf, readValue, refName } from "@/cad/solid";
import { FIXES, LEVELS, LOADS, OPTS, PAIR, TYPES, bodiesIn, canEnter, defOf, heldBy, loadFits, missing, patchStudy, studiesOf } from "@/cad/studies";
import { activeStudy, dropItem, dropStudy, isStale, meshOf, openResult, setItem, setSim, stopRun } from "@/cad/commandsSim";
import { materialNames } from "@/cad/materials";
import { headline, itemText } from "@/cad/simreport";
import { show, shown } from "@/cad/results";
import { fmt } from "@/cad/geom";
import { NumIn, Row, inCls } from "./PanelBits";
import { Icon } from "./Icon";

const LINK = "text-[10.5px] text-[#5E8FC4] hover:text-[#00E5FF]", TINT = { fixtures: "text-[#30D158]", loads: "text-[#FF5FA2]", pairs: "text-[#B98CFF]" };
// A row whose name needs more room
const Wide = ({ k, children }) => <div className="grid grid-cols-[150px_1fr] items-baseline gap-2 px-3 py-[3px]"><span className="text-[11px] leading-tight text-[#8C97A7]">{k}</span><div className="min-w-0 text-[11.5px] text-[#E6EDF3]">{children}</div></div>;
const Part = ({ id, title, n, extra, children, open = true }) => {
  const [on, setOn] = useState(open);
  return (
    <div className="border-t border-[#2B3240]">
      <div className="flex items-center gap-1.5 px-3 py-1 text-[11px] font-semibold text-[#C9D1D9]">
        <button data-testid={`sim-part-${id}`} onClick={() => setOn(!on)} className="flex flex-1 items-center gap-1 text-left"><Icon name={on ? "ChevronDown" : "ChevronRight"} size={12} />{title}{n != null && <span className="font-mono text-[10px] font-normal text-[#5E6877]">{n}</span>}</button>{extra}
      </div>
      {on && <div className="pb-1.5">{children}</div>}
    </div>
  );
};
// A number or formula
const Num = ({ id, v, onSet, empty }) => {
  const doc = useStore((s) => s.doc);
  const put = (raw) => {
    if (empty && String(raw).trim() === "") return void onSet("");
    const x = readValue(raw, getState().doc);
    if (x == null) { log(`"${raw}" anlaşılamadı. Bir sayı veya parametre adlarıyla bir formül yazın`, "err"); return false; }
    return void onSet(x);
  };
  return <><NumIn testid={id} value={v ?? ""} onChange={put} />{isFormula(v) && <span className="text-[10.5px] text-[#8C97A7]">= {fmt(evalFormula(v, namesOf(doc)) ?? NaN, 4)}</span>}</>;
};
const Field = ({ s, list, it, def, id, set }) => {
  const doc = useStore((q) => q.doc), wait = useStore((q) => q.sim.pickFor), prompt = useStore((q) => q.prompt), v = it[def.k] ?? def.d;
  const again = () => { setSim({ pickFor: { list, id: it.id, def } }); run("SIMREPICK"); }, on = prompt?.kind === "pick" && wait?.id === it.id && wait.def.k === def.k;
  if (def.t === "sel") return <select data-testid={id} value={String(v)} onChange={(e) => set({ [def.k]: e.target.value })} className={inCls}>{def.o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  if (def.t === "bool") return <input type="checkbox" data-testid={id} checked={!!v} onChange={(e) => set({ [def.k]: e.target.checked ? 1 : 0 })} />;
  if (def.t === "heat") return <select data-testid={id} value={v || ""} onChange={(e) => set({ [def.k]: e.target.value || undefined })} className={inCls}><option value="">Yok</option>{studiesOf(doc).filter((q) => q.type === "thermal").map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}</select>;
  if (def.t === "dir") return (
    <div data-testid={id}>
      <select data-testid={`${id}-sel`} value={v ? v.axis || "ref" : ""} onChange={(e) => (e.target.value === "pick" ? again() : set({ [def.k]: e.target.value ? { axis: e.target.value } : undefined }))} className={inCls}>
        {(!v || def.none) && <option value="">{def.none || "Seçilmedi"}</option>}{["X", "Y", "Z"].map((a) => <option key={a} value={a}>{a} ekseni</option>)}{v && !v.axis && <option value="ref">{refName(v, doc)}</option>}<option value="pick">Modelden seç…</option>
      </select>{on && <span className="text-[10.5px] text-[#00E5FF]">Modelde seçin…</span>}
    </div>
  );
  if (def.t === "refs") return (
    <div className="flex flex-col gap-0.5" data-testid={id}>
      {(v || []).slice(0, 8).map((x, i) => <span key={i} onMouseEnter={() => setState({ hover3d: { ref: x } })} onMouseLeave={() => setState({ hover3d: null })} className="flex items-center justify-between rounded bg-[#0F1217] px-1.5 py-[1px] text-[11px] text-[#9CCBFF]"><span className="truncate">{refName(x, doc)}</span>{v.length > 1 && <button title="Çıkar" onClick={() => set({ [def.k]: v.filter((_, j) => j !== i) })} className="pl-1 text-[#5E6877] hover:text-[#FF6B6B]">×</button>}</span>)}
      {v?.length > 8 && <span className="text-[10.5px] text-[#8C97A7]">ve {v.length - 8} tane daha</span>}
      {!v?.length && <span className="text-[11px] text-[#8C97A7]">{def.none || "Seçilmedi"}</span>}
      <button data-testid={`${id}-pick`} onClick={again} className={`self-start ${on ? "text-[10.5px] text-[#00E5FF]" : LINK}`}>{on ? "Modelde seçin…" : "Seçimi değiştir"}</button>
    </div>
  );
  return <Num id={id} v={v} empty={def.t === "opt"} onSet={(x) => set({ [def.k]: x })} />;
};

const Items = ({ s, list }) => {
  const doc = useStore((q) => q.doc), sel = useStore((q) => q.sim.item), L = s[list].filter((q) => list !== "loads" || loadFits(s.type, q.kind));
  return L.map((it) => {
    const D = defOf(list, it), on = sel?.id === it.id, set = (p) => setItem(s, list, it.id, p);
    return (
      <div key={it.id} data-testid={`sim-item-${it.name}`} className={on ? "my-0.5 border-l-2 border-[#00E5FF] bg-[#00E5FF]/5" : ""}>
        <div onClick={() => setSim({ item: on ? null : { list, id: it.id } })} className={`group flex cursor-pointer items-center gap-2 px-3 py-[3px] text-[11.5px] ${on ? "text-white" : "text-[#C9D1D9] hover:bg-[#232936]"} ${it.skip ? "opacity-45" : ""}`}>
          <Icon name={D.icon || "Link2"} size={13} className={TINT[list]} />
          <span className="shrink-0">{it.name}</span>{!on && <span className="flex-1 truncate text-[10.5px] text-[#5E6877]">{itemText(doc, list, it)}</span>}{on && <span className="flex-1" />}
          <button title={it.skip ? "Hesaba kat" : "Hesaba katma"} data-testid={`sim-skip-${it.name}`} onClick={(e) => { e.stopPropagation(); set({ skip: it.skip ? undefined : 1 }); }} className="opacity-0 hover:text-[#FFB300] group-hover:opacity-100"><Icon name={it.skip ? "EyeOff" : "Eye"} size={13} /></button>
          <button title="Sil" data-testid={`sim-drop-${it.name}`} onClick={(e) => { e.stopPropagation(); dropItem(s, list, it.id); }} className="opacity-0 hover:text-[#FF6B6B] group-hover:opacity-100"><Icon name="Trash2" size={13} /></button>
        </div>
        {on && <div className="pb-1">
          <Row k="Ad"><NumIn testid="sim-item-name" value={it.name} onChange={(n) => (n.trim() ? set({ name: n.trim() }) : false)} /></Row>
          {D.params.filter((d) => !d.when || d.when(it)).map((d) => <Row key={d.k} k={d.l}><Field s={s} list={list} it={it} def={d} id={`sim-${d.k}`} set={set} /></Row>)}
          {D.tip && <p className="px-3 text-[10.5px] leading-snug text-[#8C97A7]">{D.tip}</p>}
        </div>}
      </div>
    );
  });
};
// Buttons that start the command of each kind
const Adders = ({ kinds, defs, id }) => (
  <select data-testid={`sim-add-${id}`} value="" onChange={(e) => e.target.value && run(e.target.value)} className="h-[20px] w-[72px] rounded border border-[#2F3746] bg-[#0F1217] text-[10.5px] font-normal text-[#5AB0FF] outline-none"><option value="">Ekle…</option>{kinds.map((k) => <option key={k} value={defs[k].cmd}>{defs[k].label}</option>)}</select>
);

const Outcome = ({ s }) => {
  const got = useStore((q) => q.sim.results[s.id]), net = useStore((q) => q.sim.results[meshOf(s.id)]), old = useStore((q) => isStale(q, s)), bodies = useStore((q) => q.bodies), view = useStore((q) => q.sim.view);
  if (!got || view?.id === meshOf(s.id)) return net ? <Part id="out" title="Ağ" extra={got && <button data-testid="sim-back" className={`${LINK} font-normal`} onClick={() => openResult(s.id)}>Sonuca dön</button>}><Facts r={net.r} />{view?.id !== meshOf(s.id) && <button className={`${LINK} px-3`} onClick={() => openResult(meshOf(s.id))}>Ağı göster</button>}</Part> : null;
  const { r } = got, q = r.summary, bad = (q.fos != null && q.fos < 1) || q.reached === false;
  const verdict = q.reached === false ? "Bu yükün tamamını taşıyamıyor." : bad ? "Malzeme bu yükte dayanım sınırını aşıyor." : q.peeq > 0 ? "Kopmuyor, ama malzeme akıyor ve şekli kalıcı olarak bozuluyor." : q.fos < 1.5 ? "Dayanıyor, ama emniyet payı 1,5'in altında." : "En yüksek gerilme dayanım sınırının altında.";
  return (
    <Part id="out" title="Sonuç" extra={<span className="flex gap-2 font-normal">{view?.id !== s.id && <button data-testid="sim-open" className={LINK} onClick={() => openResult(s.id)}>Göster</button>}<button data-testid="sim-report" className={LINK} onClick={() => run("SIMREPORT")}>Rapor</button></span>}>
      <div className={old ? "opacity-60" : ""} data-testid="sim-outcome">
        {old && <p className="mx-3 mb-1 rounded bg-[#FFB300]/10 px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="sim-stale">Model veya analiz değişti; bu sonuç eski duruma ait.</p>}
        {headline(r).map(([l, v, u]) => <Wide key={l} k={l}><span className="font-mono">{v}</span> {u}</Wide>)}
        {q.fos != null && <p className={`mx-3 my-1 rounded px-2 py-1 text-[11px] ${bad ? "bg-[#FF6B6B]/10 text-[#FF8A8A]" : q.fos < 1.5 || q.peeq > 0 ? "bg-[#FFB300]/10 text-[#FFD27A]" : "bg-[#30D158]/10 text-[#7EE2A0]"}`} data-testid="sim-verdict">{verdict}</p>}
        {r.type === "modal" && r.frames.map((f, i) => <button key={i} data-testid={`sim-mode-${i}`} onClick={() => openResult(s.id, { frame: i, anim: true })} className="flex w-full justify-between px-3 py-[2px] text-[11.5px] hover:bg-[#232936]"><span>{i + 1}. biçim</span><span className="font-mono">{show(f.value)} Hz</span></button>)}
        {r.type === "buckling" && r.frames.map((f, i) => <button key={i} onClick={() => openResult(s.id, { frame: i, anim: true })} className="flex w-full justify-between px-3 py-[2px] text-[11.5px] hover:bg-[#232936]"><span>{i + 1}. biçim</span><span className="font-mono">yükün {show(f.value)} katı</span></button>)}
        {q.bodies?.length > 1 && q.bodies.map((b) => <Wide key={b.id} k={bodies.find((x) => x.id === b.id)?.name || b.id}><span className="font-mono">{show(b.vm)} MPa{b.fos != null ? ` · ${shown("fos", b.fos)}` : ""}</span></Wide>)}
        {q.reactions?.map((x) => <Wide key={x.id} k={`${x.name} tepkisi`}><span className="font-mono" title="X, Y, Z (N)">{x.f.map((v) => show(Math.abs(v) < 2e-4 * Math.hypot(...x.f) ? 0 : v, 3)).join(" / ")} N</span></Wide>)}
        {q.error != null && <Wide k="Ağ hatası"><span title="Yumuşatılmış ve ham gerilmeler arasındaki fark. Küçük olması ağın yeterince ince olduğunu gösterir">yaklaşık %{show(q.error * 100, 2)}</span></Wide>}
        {q.rounds && <Wide k="Ağ turları"><span className="font-mono">{q.rounds.map((x) => show(x.vm, 3)).join(" → ")} MPa</span></Wide>}
        {(r.notes || []).map((n) => <p key={n} className="mx-3 my-1 rounded bg-[#FFB300]/10 px-2 py-1 text-[11px] leading-snug text-[#FFD27A]" data-testid="sim-note">{n}</p>)}
        <Facts r={r} />
      </div>
    </Part>
  );
};
const Facts = ({ r }) => <><Wide k="Eleman / düğüm"><span className="font-mono">{r.summary.elements.toLocaleString("tr")} / {r.summary.nodes.toLocaleString("tr")}</span></Wide>{r.summary.poor > 0 && <Wide k="Bozuk eleman">{r.summary.poor}</Wide>}<Wide k="Hesap süresi">{show(r.seconds, 3)} s</Wide></>;

export const StudyPanel = () => {
  const doc = useStore((s) => s.doc), bodies = useStore((s) => s.bodies), s = useStore(activeStudy), jobs = useStore((q) => q.sim.jobs), failed = useStore((q) => q.sim.failed), L = studiesOf(doc);
  if (!s) return <div className="px-3 py-2 text-[11px] text-[#8C97A7]" data-testid="sim-empty">Henüz analiz yok. <button data-testid="sim-new" onClick={() => run("SIMNEW")} className="text-[#5AB0FF] hover:text-[#00E5FF]">Yeni analiz aç</button></div>;
  const set = (p) => commit((d) => patchStudy(d, s.id, (q) => ({ ...q, ...p }))), mesh = (p) => set({ mesh: { ...s.mesh, ...p } }), job = jobs[s.id], solids = bodies.filter((b) => canEnter(s, b)), here = bodiesIn(doc, bodies, s), need = missing(doc, bodies, s), names = materialNames(doc);
  const give = (list, m) => commit((d) => ({ ...d, mats: { ...d.mats, ...Object.fromEntries(list.map((b) => [b.src || b.id, m])) } }));
  return (
    <div data-testid="study-panel">
      <div className="flex items-center gap-1.5 px-3 py-1.5">
        <select data-testid="sim-study" value={s.id} onChange={(e) => (e.target.value === "new" ? run("SIMNEW") : setSim({ active: e.target.value, item: null, view: null }))} className={inCls}>{L.map((q) => <option key={q.id} value={q.id}>{q.name}</option>)}<option value="new">Yeni analiz…</option></select>
        <button title="Analizi sil" data-testid="sim-drop-study" onClick={() => dropStudy(s.id)} className="text-[#8C97A7] hover:text-[#FF6B6B]"><Icon name="Trash2" size={13} /></button>
      </div>
      <Row k="Ad"><NumIn testid="sim-name" value={s.name} onChange={(n) => (n.trim() ? set({ name: n.trim() }) : false)} /></Row>
      <Row k="Tür"><select data-testid="sim-type" value={s.type} onChange={(e) => set({ type: e.target.value, opts: {} })} className={inCls}>{Object.entries(TYPES).map(([k, t]) => <option key={k} value={k}>{t.label}</option>)}</select></Row>
      {job ? (
        <div className="mx-3 my-1.5" data-testid="sim-running">
          <div className="h-1.5 overflow-hidden rounded bg-[#0F1217]"><div className="h-full bg-[#00E5FF] transition-[width]" style={{ width: `${Math.round((job.part || 0) * 100)}%` }} /></div>
          <div className="mt-1 flex justify-between text-[11px] text-[#8C97A7]"><span>{job.text}</span><button data-testid="sim-stop" onClick={() => stopRun(s.id)} className="text-[#FF8A8A] hover:text-[#FF6B6B]">Durdur</button></div>
        </div>
      ) : (
        <div className="flex gap-2 px-3 py-1.5">
          <button data-testid="sim-run" onClick={() => run("SIMRUN")} className="h-7 flex-1 rounded bg-[#00E5FF] text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">Çöz</button>
          <button data-testid="sim-mesh" onClick={() => run("SIMMESH")} className="h-7 rounded border border-[#2F3746] px-3 text-[11.5px] hover:border-[#00E5FF]">Ağı gör</button>
        </div>
      )}
      {!job && need.length > 0 && <p className="px-3 pb-1 text-[11px] text-[#FFD27A]" data-testid="sim-need">Eksik: {need.join(", ").toLocaleLowerCase("tr")}</p>}
      {failed[s.id] && !job && <p className="mx-3 mb-1.5 rounded border border-[#FF6B6B]/40 bg-[#FF6B6B]/10 px-2 py-1 text-[11px] leading-snug text-[#FF8A8A]" data-testid="sim-failed">{failed[s.id]}</p>}
      <Outcome key={`o${s.id}`} s={s} />
      <Part id="mats" title="Malzemeler" n={`${here.length}/${solids.length} gövde`} extra={<button data-testid="sim-mats" className={`${LINK} font-normal`} onClick={() => run("SIMMATERIAL")}>Değerler</button>}>
        {solids.length > 1 && <Row k="Hepsi"><select data-testid="sim-mat-all" value="" onChange={(e) => e.target.value && give(here.map((q) => q.b), e.target.value)} className={inCls}><option value="">Hepsine ver…</option>{names.map((n) => <option key={n}>{n}</option>)}</select></Row>}
        {solids.slice(0, 60).map((b) => { const off = s.off?.includes(b.id), m = doc.mats?.[b.src || b.id] || ""; return (
          <div key={b.id} className={`grid grid-cols-[16px_84px_1fr] items-center gap-1 px-3 py-[3px] ${off ? "opacity-50" : ""}`}>
            <input type="checkbox" title="Analize girsin" data-testid={`sim-in-${b.name}`} checked={!off} onChange={() => set({ off: off ? s.off.filter((x) => x !== b.id) : [...(s.off || []), b.id] })} />
            <span className="truncate text-[11px] text-[#8C97A7]" title={b.name}>{b.name}</span>
            <select data-testid={`sim-mat-${b.name}`} value={m} onChange={(e) => give([b], e.target.value)} className={`${inCls} ${!m && !off ? "border-[#FFB300]/70 text-[#FFD27A]" : ""}`}><option value="">Seçin…</option>{names.map((n) => <option key={n}>{n}</option>)}</select>
          </div>
        ); })}
      </Part>
      {heldBy(s.type) && <Part id="fix" title="Mesnetler" n={s.fixtures.length || null} extra={<Adders id="fix" defs={FIXES} kinds={Object.keys(FIXES)} />}><Items s={s} list="fixtures" /></Part>}
      {s.type !== "drop" && <Part id="loads" title={s.type === "thermal" ? "Isı" : s.type === "modal" ? "Eklenen kütleler" : "Yükler"} n={s.loads.filter((q) => loadFits(s.type, q.kind)).length || null} extra={<Adders id="load" defs={LOADS} kinds={s.type === "modal" ? ["mass"] : Object.keys(LOADS).filter((k) => loadFits(s.type, k))} />}><Items s={s} list="loads" /></Part>}
      {(solids.length > 1 || s.pairs.length > 0) && s.type !== "drop" && !s.opts.shell && <Part id="contact" title="Parçalar arası" n={s.pairs.length || null} extra={<button data-testid="sim-add-pair" className={`${LINK} font-normal`} onClick={() => run("SIMCONTACT")}>Yüz seç</button>}>
        <Row k="Değen yüzler"><select data-testid="sim-contact" value={s.contact} onChange={(e) => set({ contact: e.target.value })} className={inCls}>{PAIR.params[1].o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Row>
        {s.contact === "contact" && s.type === "static" && <Row k="Sürtünme katsayısı"><Num id="sim-mu" v={s.mu ?? 0} onSet={(x) => set({ mu: x })} /></Row>}
        <Items s={s} list="pairs" />
      </Part>}
      <Part id="mesh" title="Ağ" extra={<button data-testid="sim-add-refine" className={`${LINK} font-normal`} onClick={() => run("SIMREFINE")}>Yerel ağ</button>}>
        <Row k="Sıklık"><select data-testid="sim-level" value={s.mesh.level} onChange={(e) => mesh({ level: e.target.value, ...(e.target.value === "size" && !s.mesh.size ? { size: +Math.max(0.1, ...(solids.length ? [Math.cbrt(solids.reduce((q, b) => q + b.volume, 0) / 2000)] : [])).toPrecision(2) } : {}) })} className={inCls}>{LEVELS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Row>
        {s.mesh.level === "size" && <Row k="Eleman boyu (mm)"><Num id="sim-size" v={s.mesh.size} onSet={(x) => mesh({ size: x })} /></Row>}
        {(s.mesh.refine || []).map((r, i) => { const to = (p) => mesh({ refine: s.mesh.refine.map((q) => (q.id === r.id ? { ...q, ...p } : q)) }); return (
          <div key={r.id} onMouseEnter={() => setSim({ item: { list: "refine", id: r.id } })} onMouseLeave={() => setSim({ item: null })} className="grid grid-cols-[96px_1fr_16px] items-center gap-2 px-3 py-[3px] text-[11px] text-[#8C97A7]"><button className="truncate text-left hover:text-[#00E5FF]" title="Yerleri yeniden seç" onClick={() => { setSim({ pickFor: { list: "refine", id: r.id, def: { k: "refs", l: "Yüz veya kenarlar", t: "refs", acc: ["face", "edge"] } } }); run("SIMREPICK"); }}>{r.refs.length} yerde (mm)</button><Num id={`sim-refine-${i}`} v={r.size} onSet={(x) => to({ size: x })} /><button title="Kaldır" onClick={() => mesh({ refine: s.mesh.refine.filter((q) => q.id !== r.id) })} className="hover:text-[#FF6B6B]"><Icon name="Trash2" size={12} /></button></div>
        ); })}
        <Row k="Eğri elemanlar"><input type="checkbox" data-testid="sim-curved" checked={!!(s.mesh.curved ?? 1)} onChange={(e) => mesh({ curved: e.target.checked ? 1 : 0 })} /></Row>
      </Part>
      <Part id="opts" title="Seçenekler">
        {OPTS[s.type].filter((d) => !d.when || d.when(s.opts)).map((d) => <Row key={d.k} k={d.l}><Field s={s} it={{ ...s.opts, id: "opts" }} def={d} id={`sim-opt-${d.k}`} set={(p) => set({ opts: { ...s.opts, ...p } })} /></Row>)}
      </Part>
    </div>
  );
};
