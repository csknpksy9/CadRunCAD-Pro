// The CAM side of the right panel: machine, setups with their operations, and the values of what is chosen.
import { Fragment, useEffect, useLayoutEffect, useRef, useState } from "react";
import { turnText } from "@/cad/camleft";
import { useStore, getState, setState } from "@/cad/store";
import { run } from "@/cad/engine";
import { MATERIALS } from "@/cad/featuredefs";
import { refName } from "@/cad/solid";
import { isSolid } from "@/cad/featuredefs";
import { CUT, MACHINES, OPS, POSTS, autoValues, camOf, dropSetup, fitsOp, leftOut, machining, mapOp, otherMaterial, holders, mapSetup, minutes, opName, toolName } from "@/cad/cam";
import { haltPlan, leftText, matText, selCam, setCam, setupNow } from "@/cad/commandsCam";
import { holdName, clashText, f2 } from "@/cad/fixture";
import { limitOf, mm } from "@/cad/flex";
import { bendAgain, checkOf, forceOf } from "@/cad/commandsFix";
import { FINE, added, byHand, byPass, stepped, total } from "@/cad/passes";
import { uid } from "@/cad/geom";
import { TOUCH } from "@/cad/touch";
import { OP_COLORS } from "./camScene";
import { Icon } from "./Icon";
import { ThreadPick } from "./ThreadPick";
import { threadOf, threadOp } from "@/cad/threads";
import { NumIn, Row, inCls } from "./PanelBits";

const Head = ({ children }) => <div className="border-b border-[#2B3240] bg-[#151820] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#6B7585]">{children}</div>;
const toNum = (v) => { const t = String(v).trim().replace(",", "."); return t === "" ? undefined : Number.isFinite(+t) ? +t : null; };
// A number that may be left to the program: empty shows what will be used. What is being typed stays as it is while the paths or the
// bending are worked out again; Enter or leaving the box takes it over, Esc drops it
const Num = ({ id, value, auto, none, def, onChange, box }) => {
  const [text, setText] = useState(null), had = value ?? (def !== undefined && auto === undefined && none === undefined ? def : ""), from = String(value ?? auto ?? had).replace(".", ","), off = useRef(false), own = useRef(null), el = box || own, fresh = useRef(false), pick = useRef(false);
  useLayoutEffect(() => { if (pick.current && text !== null) { pick.current = false; el.current?.select(); } }); // all of it is marked, so that the first digit replaces it
  useEffect(() => { if (text !== null) { pick.current = true; setText(from); } }, [value]); // eslint-disable-line react-hooks/exhaustive-deps
  const done = () => {
    const v = off.current || text === null || text === from ? value : toNum(text);
    off.current = false; setText(null);
    if (v !== null && v !== value && !(v === def && value === undefined)) onChange(v);
  };
  return (
    <input ref={el} data-testid={id} type="text" inputMode="decimal" autoComplete="off" value={text ?? String(had).replace(".", ",")} placeholder={auto !== undefined ? `${String(auto).replace(".", ",")} (otomatik)` : none}
      onFocus={() => { fresh.current = pick.current = true; setText(from); }} onMouseUp={(e) => { if (fresh.current) e.preventDefault(); fresh.current = false; }} onChange={(e) => setText(e.target.value)} onBlur={done}
      onKeyDown={(e) => { if (e.key === "Escape") off.current = true; if (e.key === "Enter" || e.key === "Escape") { e.stopPropagation(); e.currentTarget.blur(); } }}
      className="h-[22px] w-full min-w-[3rem] rounded border border-[#2F3746] bg-[#0F1217] px-1.5 font-mono text-[11px] text-[#E6EDF3] outline-none placeholder:text-[#5E8FC4] focus:border-[#00E5FF]" />
  );
};
// The same with a button on each side and the arrow keys: a hundredth of a millimetre more or less, ten of them with Shift
const btnCls = "flex h-[22px] w-6 shrink-0 items-center justify-center rounded border border-[#2F3746] text-[13px] leading-none text-[#C5CDD9] hover:border-[#00E5FF]";
const stay = (e) => e.preventDefault(); // the box keeps what is being typed: leaving it here would move the panel under the button
const Hundredths = ({ id, value, auto, none, def, onChange }) => {
  const box = useRef(null), go = (n) => { onChange(stepped(toNum(box.current?.value ?? "") ?? value ?? auto ?? def ?? 0, n)); if (!TOUCH) box.current?.focus(); }; // a number typed next belongs in the box, not in the command line
  return (
    <div className="flex items-center gap-1" onKeyDown={(e) => { const n = { ArrowUp: 1, ArrowDown: -1 }[e.key]; if (n) { e.preventDefault(); const t = toNum(e.target.value ?? ""); onChange(stepped(t ?? value ?? auto ?? def ?? 0, n * (e.shiftKey ? 10 : 1))); } }}>
      <button type="button" data-testid={`${id}-less`} title="0,01 mm azalt" className={btnCls} onMouseDown={stay} onClick={() => go(-1)}>−</button>
      <Num id={id} box={box} value={value} auto={auto} none={none} def={def} onChange={onChange} />
      <button type="button" data-testid={`${id}-more`} title="0,01 mm artır" className={btnCls} onMouseDown={stay} onClick={() => go(1)}>+</button>
    </div>
  );
};
// Passes one by one, each as deep as the user wants
const PassList = ({ op, auto, set }) => {
  const L = op.aps, fine = FINE.includes(op.k), put = (aps) => set({ aps: aps.length ? aps : undefined });
  if (!L) return <Row k="Paso paso"><button type="button" data-testid="cam-op-aps-on" className="h-[22px] w-full rounded border border-[#2F3746] text-[11px] text-[#C5CDD9] hover:border-[#00E5FF]" onClick={() => put([stepped(op.ap ?? auto.ap ?? (fine ? 0.2 : op.k === "thread" ? 0.25 : 1), 0)])}>Her pasoyu ayrı ver</button></Row>;
  return (
    <div data-testid="cam-op-aps">
      {L.map((v, i) => (
        <Row key={i} k={`${i + 1}. paso`}>
          <div className="flex items-center gap-1">
            <Hundredths id={`cam-op-aps-${i}`} value={v} onChange={(x) => x > 0 && put(L.map((q, j) => (j === i ? x : q)))} />
            <button type="button" data-testid={`cam-op-aps-${i}-off`} title="Bu pasoyu çıkar" className={btnCls} onClick={() => put(L.filter((_, j) => j !== i))}>×</button>
          </div>
        </Row>
      ))}
      <Row k=""><button type="button" data-testid="cam-op-aps-add" className="h-[22px] w-full rounded border border-[#2F3746] text-[11px] text-[#C5CDD9] hover:border-[#00E5FF]" onClick={() => put(added(L))}>Paso ekle</button></Row>
      <p className="px-3 pb-1 text-[10.5px] text-[#6B7585]">{fine ? `Toplam ${String(total(L)).replace(".", ",")} mm; son geçiş ölçüyü verir.` : "Derinlik daha çoksa ilk değer başta yinelenir."}</p>
    </div>
  );
};
const Sel = ({ id, value, options, onChange }) => <select data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} className={inCls}>{options.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
const Tick = ({ id, value, onChange }) => <input type="checkbox" data-testid={id} checked={!!value} onChange={(e) => onChange(e.target.checked ? 1 : undefined)} />;

const Refs = ({ def, value = [] }) => {
  const doc = useStore((s) => s.doc), on = useStore((s) => s.prompt?.kind === "pick" && s.activeCmd === "CAMREPICK" && s.camPick?.k === def.k);
  return (
    <div className="flex items-center justify-between gap-1 text-[11px]">
      <span className="truncate text-[#9CCBFF]" title={value.map((x) => refName(def.id ? { sketch: x } : x, doc)).join(", ")}>{value.length ? `${value.length} seçili` : def.none || "yok"}</span>
      <span className="flex gap-1.5 text-[10.5px] text-[#5E8FC4]">
        <button data-testid={`cam-pick-${def.k}`} className={on ? "text-[#00E5FF]" : "hover:text-[#00E5FF]"} onClick={() => { setState({ camPick: def }); run("CAMREPICK"); }}>{on ? "Seçin…" : "Değiştir"}</button>
        {value.length > 0 && <button title="Seçimi göster" className="hover:text-[#00E5FF]" onClick={() => setState({ pick3d: value.map((x) => ({ ref: def.id ? { sketch: x } : x })) })}>Göster</button>}
      </span>
    </div>
  );
};

const STEPS = ["ap", "ae", "last", "q", "allow", "allowz"];
const OpProps = ({ cam, setup, op, res }) => {
  const bent = useStore((s) => s.camFlex[setup.on || setup.id]?.ops[op.id]?.u);
  const D = OPS[op.k], tool = cam.tools.find((t) => t.id === op.tool), auto = autoValues(op, tool, cam), set = (p) => { setCam((c) => mapOp(c, setup.id, op.id, (o) => byHand(o, p))); if (STEPS.some((k) => k in p) || "aps" in p || "f" in p) bendAgain(setup.id); };
  const bending = useStore((s) => s.camBend === (setup.on || setup.id));
  const depth = res?.moves && !D.turn ? setupTop(setup) - Math.min(...res.moves.filter((m) => m[0] !== "comp").map((m) => m[3])) : 0;
  return (
    <div className="py-1" data-testid="cam-op-props">
      <Row k="Ad"><NumIn testid="cam-op-name" value={opName(op)} onChange={(v) => set({ name: v.trim() || undefined })} /></Row>
      <Row k="Takım"><select data-testid="cam-op-tool" value={op.tool || ""} onChange={(e) => (e.target.value === "+" ? setState({ dialog: "camtools", camTool: op.tool }) : set({ tool: e.target.value }))} className={inCls}>
        {!tool && <option value="">Seçin</option>}
        {cam.tools.filter((t) => fitsOp(op.k, t) || t.id === op.tool).map((t) => <option key={t.id} value={t.id}>{`T${t.n} ${toolName(t)}`}</option>)}
        <option value="+">Takımı düzenle veya ekle…</option>
      </select></Row>
      {D.p.filter((d) => (!d.when || d.when(op)) && !(op.aps && d.k === "ap")).map((d) => (
        <Row key={d.k} k={d.l}>
          {d.t === "refs" ? <Refs def={d} value={op[d.k]} /> : d.t === "sel" ? <Sel id={`cam-op-${d.k}`} value={op[d.k] || d.d} options={d.o} onChange={(v) => set({ [d.k]: v })} /> : d.t === "thread" ? <ThreadPick id={`cam-op-${d.k}`} value={op.std} none="Elle" onChange={(v) => { const t = threadOf(v), same = t && cam.tools.find((q) => q.k === "thread" && (q.ang || 60) === t.a && Math.abs(q.pitch - t.P) < 2e-3); set(t ? { ...threadOp(t, op.k === "threadmill" || op.inside), ...(op.k === "threadmill" ? { h: undefined, t: undefined, g: undefined } : same ? { tool: same.id } : {}) } : { std: undefined, a: undefined, h: undefined, t: undefined, g: undefined }); }} /> : d.t === "bool" ? <Tick id={`cam-op-${d.k}`} value={op[d.k]} onChange={(v) => set({ [d.k]: v })} /> : STEPS.includes(d.k) ? <Hundredths id={`cam-op-${d.k}`} value={op[d.k]} auto={d.t === "auto" ? auto[d.k] : undefined} none={d.none} def={d.d} onChange={(v) => set({ [d.k]: v })} /> : <Num id={`cam-op-${d.k}`} value={op[d.k]} auto={d.t === "auto" ? auto[d.k] : undefined} none={d.none} def={d.d} onChange={(v) => set({ [d.k]: v })} />}
        </Row>
      ))}
      {byPass(op.k) && <PassList op={op} auto={auto} set={set} />}
      <div className="mt-1 border-t border-[#2B3240] pt-1" />
      {D.turn && !["tdrill", "drill", "rotary", "rline"].includes(op.k) ? <>
        {op.k !== "thread" && <Row k="Kesme hızı m/dk"><Num id="cam-op-vc" value={op.vc} auto={auto.vc} onChange={(v) => set({ vc: v })} /></Row>}
        <Row k={op.k === "thread" ? "Devir d/dk" : "Sabit devir"}><Num id="cam-op-s" value={op.s} auto={op.k === "thread" ? auto.s : undefined} none="kullanma" onChange={(v) => set({ s: v })} /></Row>
        {op.k !== "thread" && <Row k="İlerleme mm/dev"><Num id="cam-op-f" value={op.f} auto={auto.f} onChange={(v) => set({ f: v })} /></Row>}
      </> : <>
        <Row k="Devir d/dk"><Num id="cam-op-s" value={op.s} auto={auto.s} onChange={(v) => set({ s: v })} /></Row>
        <Row k={op.k === "tdrill" ? "İlerleme mm/dev" : "İlerleme mm/dk"}><Num id="cam-op-f" value={op.f} auto={auto.f} onChange={(v) => set({ f: v })} /></Row>
        {auto.fz !== undefined && <Row k="Dalma mm/dk"><Num id="cam-op-fz" value={op.fz} auto={auto.fz} onChange={(v) => set({ fz: v })} /></Row>}
      </>}
      <Row k="Soğutma"><Sel id="cam-op-cool" value={op.cool || "flood"} options={[["flood", "Sıvı (M8)"], ["mist", "Buğu (M7)"], ["off", "Yok"]]} onChange={(v) => set({ cool: v })} /></Row>
      {op.say && <p className="px-3 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-op-say">{op.say}</p>}
      {op.note && <p className="px-3 py-1 text-[11px] text-[#9CCBFF]" data-testid="cam-op-note">Tolerans: {op.note}</p>}
      {res?.error && <p className="mx-3 my-1 rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-op-error">{res.error}</p>}
      {res?.clash && <p className="mx-3 my-1 rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-op-clash">{clashText(res.clash)}</p>}
      {res?.notes?.map((n) => <p key={n} className="mx-3 my-1 rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]">{n}</p>)}
      {tool?.l > 0 && depth > tool.l + 0.01 && <p className="mx-3 my-1 rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-op-short">Takımın kesme boyu {tool.l} mm, inilen derinlik {depth.toFixed(1).replace(".", ",")} mm. Takım boyunu denetleyin; tutucu parçaya değebilir.</p>}
      {bending && <Row k="Esneme"><span className="text-[11px] text-[#9CCBFF]">hesaplanıyor…</span></Row>}
      {!bending && bent >= 0 && <Row k="Esneme"><span className={`text-[11px] ${bent > limitOf(op.k) * 1.001 ? "text-[#FFB4B4]" : ""}`} data-testid="cam-op-flex">{`${mm(bent)}, sınır ${mm(limitOf(op.k))}`}</span></Row>}
      {res?.time > 0 && <Row k="Süre">{minutes(res.time)}, kesme yolu {(res.cut / 1000).toFixed(2).replace(".", ",")} m</Row>}
    </div>
  );
};
const setupTop = (setup) => getState().camRes[setup.id]?.box?.[5] ?? 0;

const Corner = ({ org, onChange }) => (
  <div className="grid w-[66px] grid-cols-3 gap-[3px]" data-testid="cam-org-xy">
    {[1, 0, -1].flatMap((y) => [-1, 0, 1].map((x) => { const on = !org.model && (org.x ?? -1) === x && (org.y ?? -1) === y; return <button key={`${x}${y}`} data-testid={`cam-org-${x}-${y}`} title="Sıfır noktası" onClick={() => onChange({ x, y, model: undefined })} className={`h-[18px] rounded-sm border ${on ? "border-[#00E5FF] bg-[#00E5FF]" : "border-[#3E485C] bg-[#0F1217] hover:border-[#00E5FF]"}`} />; }))}
  </div>
);
// How the setup is held, whether that is strong enough, and the ways to a fixture and to a further clamping
const HoldRows = ({ s, res }) => {
  const h = s.hold, F = h && forceOf(s.id), q = h && F.F > 0 && checkOf(h, F.F, res?.part ? res.part[5] - res.part[2] : h.h), link = "text-[10.5px] text-[#5E8FC4] hover:text-[#00E5FF]";
  return <>
    {s.from && <Row k="Önceki bağlama"><span className="text-[11px] text-[#9CCBFF]" data-testid="cam-setup-from">{camOf(getState().doc).setups.find((x) => x.id === s.from)?.name || "silindi"}</span></Row>}
    <Row k="Bağlama şekli"><div className="flex items-center justify-between gap-1 text-[11px]"><span className="truncate text-[#9CCBFF]" data-testid="cam-setup-hold">{h ? `${holdName(h)}${h.h > 0 ? `, ${f2(h.h)} mm` : ""}` : "seçilmedi"}</span><button data-testid="cam-hold-pick" className={link} onClick={() => run("CAMHOLD")}>{h ? "Değiştir" : "Seç"}</button></div></Row>
    {q && <Row k="Sıkma kuvveti"><span className={`text-[11px] ${q.have >= q.N ? "" : "text-[#FFB4B4]"}`} data-testid="cam-hold-force">{`gereken ${f2(q.N / 1000)} kN, eldeki ${f2(q.have / 1000)} kN`}</span></Row>}
    <div className="flex gap-3 px-3 py-1">{["soft", "nest", "frame", "chuck", "pie"].includes(h?.k) && !h.raw && <button data-testid="cam-fixture" className={link} onClick={() => run("CAMFIXTURE")}>Bağlama kalıbını hazırla</button>}<button data-testid="cam-second" className={link} onClick={() => run("CAMSECOND")}>İkinci bağlama öner</button></div>
  </>;
};
const SetupProps = ({ cam, s, res }) => {
  const doc = useStore((q) => q.doc), bodies = useStore((q) => q.bodies), set = (p) => setCam((c) => mapSetup(c, s.id, (x) => ({ ...x, ...p }))), stock = (p) => set({ stock: { ...s.stock, ...p } }), org = (p) => set({ org: { ...s.org, ...p } }), st = s.stock || {}, turn = s.kind === "turn", b = res?.box;
  const own = !s.on, solids = bodies.filter((q) => q.solid !== false), name = (id) => doc.features.find((f) => f.id === id.split(/[./]/)[0])?.name || id;
  return (
    <div className="py-1" data-testid="cam-setup-props">
      <Row k="Ad"><NumIn testid="cam-setup-name" value={s.name} onChange={(v) => (v.trim() ? set({ name: v.trim() }) : false)} /></Row>
      <Row k={turn ? "Dönme ekseni" : "Takım yönü"}><div className="flex items-center justify-between text-[11px]"><span className="truncate text-[#9CCBFF]">{turn && s.dir?.std === "XY" ? "Z ekseni" : refName(s.dir, doc)}</span><button data-testid="cam-setup-dir" className="text-[10.5px] text-[#5E8FC4] hover:text-[#00E5FF]" onClick={() => run("CAMAXIS")}>Değiştir</button></div></Row>
      <Row k="Ters çevir"><Tick id="cam-setup-flip" value={s.flip} onChange={(v) => set({ flip: v || 0 })} /></Row>
      {!turn && <Row k="X yönü döndür°"><Num id="cam-setup-rot" value={s.rot} def={0} onChange={(v) => set({ rot: v })} /></Row>}
      {s.on && <Row k="Bağlama"><span className="text-[11px] text-[#9CCBFF]" data-testid="cam-setup-on">{cam.setups.find((q) => q.id === s.on)?.name} ile aynı</span></Row>}
      {s.sub && <Row k="Parçayı veren"><span className="text-[11px] text-[#9CCBFF]" data-testid="cam-setup-sub">{cam.setups.find((q) => q.id === s.sub)?.name}, aynı program</span></Row>}
      {solids.length > 1 && <Row k="Parça"><Sel id="cam-setup-body" value={s.bodies?.[0] || ""} options={[["", holders(doc, []).size ? "Aparat dışındaki gövdeler" : "Bütün gövdeler"], ...solids.map((q) => [q.id, name(q.id)])]} onChange={(v) => set({ bodies: v ? [v] : undefined })} /></Row>}
      {own && <Row k="Ham parça"><Sel id="cam-stock-k" value={st.k} options={[...(turn ? [] : [["box", "Dikdörtgen blok"]]), ["cyl", "Silindir (çubuk)"], ...(turn ? [] : [["body", "Modeldeki gövde"]])]} onChange={(k) => stock({ k, ...(k === "body" ? { body: solids.find((q) => !(s.bodies || []).includes(q.id))?.id } : {}) })} /></Row>}
      {st.k === "body" && <Row k="Ham gövde"><Sel id="cam-stock-body" value={st.body || ""} options={solids.map((q) => [q.id, name(q.id)])} onChange={(v) => stock({ body: v })} /></Row>}
      {own && st.k !== "body" && <Row k={turn ? "Yarıçapta pay" : "Yanlarda pay"}><Num id="cam-stock-side" value={st.side} def={2} onChange={(v) => stock({ side: v })} /></Row>}
      {st.k === "cyl" && <Row k="Ham çap"><Num id="cam-stock-d" value={st.d} none="paydan" onChange={(v) => stock({ d: v })} /></Row>}
      {st.k === "box" && <><Row k="Ham en (X)"><Num id="cam-stock-x" value={st.x} none="paydan" onChange={(v) => stock({ x: v })} /></Row><Row k="Ham boy (Y)"><Num id="cam-stock-y" value={st.y} none="paydan" onChange={(v) => stock({ y: v })} /></Row></>}
      {own && st.k !== "body" && <><Row k={turn ? "Alında pay" : "Üstte pay"}><Num id="cam-stock-top" value={st.top} def={1} onChange={(v) => stock({ top: v })} /></Row><Row k={turn ? "Arkada (ayna)" : "Altta pay"}><Num id="cam-stock-low" value={st.low} def={0} onChange={(v) => stock({ low: v })} /></Row></>}
      {turn && <Row k="Hamdaki delik çapı"><Num id="cam-stock-hole" value={st.hole} none="yok" onChange={(v) => stock({ hole: v })} /></Row>}
      {own && b && <Row k="Ham ölçü">{turn ? `Ø${(b[3] - b[0]).toFixed(2)} × ${(b[5] - b[2]).toFixed(2)}` : `${(b[3] - b[0]).toFixed(2)} × ${(b[4] - b[1]).toFixed(2)} × ${(b[5] - b[2]).toFixed(2)}`}</Row>}
      {own && !turn && <Row k="Sıfır noktası XY"><Corner org={s.org || {}} onChange={org} /></Row>}
      {own && <Row k="Sıfır noktası Z"><Sel id="cam-org-z" value={s.org?.model ? "model" : s.org?.z || "part"} options={[["part", turn ? "Parçanın alnı" : "Parçanın üstü"], ["stock", turn ? "Hamın alnı" : "Hamın üstü"], ["partlow", turn ? "Parçanın arkası" : "Parçanın altı"], ...(turn ? [] : [["mid", "Hamın ortası (döner tabla)"]]), ["bottom", turn ? "Hamın arkası" : "Hamın altı"], ["model", "Modelin sıfırı"]]} onChange={(v) => org(v === "model" ? { model: 1 } : { z: v, model: undefined })} /></Row>}
      {(turn ? [["dz", "Z kaydırma"]] : [["dx", "X kaydırma"], ["dy", "Y kaydırma"], ["dz", "Z kaydırma"]]).map(([k, l]) => <Row key={k} k={l}><Num id={`cam-org-${k}`} value={s.org?.[k]} def={0} onChange={(v) => org({ [k]: v })} /></Row>)}
      {own && <Row k="Sıfır kaydı"><Sel id="cam-setup-wcs" value={String(s.wcs || 54)} options={["54", "55", "56", "57", "58", "59"].map((g, i) => [g, `G${g} (preset ${i + 1})`])} onChange={(v) => set({ wcs: +v })} /></Row>}
      <Row k="Güvenli yükseklik"><Num id="cam-setup-clear" value={s.clear} def={10} onChange={(v) => set({ clear: v })} /></Row>
      {!turn && <Row k="Yasak bölge"><div className="flex items-center justify-between text-[11px]"><span className="text-[#9CCBFF]">{s.avoid?.length ? `${s.avoid.length} taslak` : "yok"}</span><button data-testid="cam-setup-avoid" className="text-[10.5px] text-[#5E8FC4] hover:text-[#00E5FF]" onClick={() => run("CAMAVOID")}>Seç</button></div></Row>}
      {own && <HoldRows s={s} res={res} />}
      {res?.open && <p className="mx-3 my-1 rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-setup-open">Model kapalı bir katı değil (açık yüzeyler veya delikli örgü). Yollar hesaplanır; içi dolu sayılamayan yerleri denetleyin.</p>}
      {res?.error && <p className="mx-3 my-1 rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-setup-error">{res.error}</p>}
    </div>
  );
};

const Mini = ({ id, icon, title, onClick }) => <button data-testid={id} title={title} onClick={(e) => { e.stopPropagation(); onClick(); }} className="text-[#5E6877] hover:text-[#00E5FF]"><Icon name={icon} size={12} /></button>;
// Said where the control is chosen and over the program: the file would lack the milling
export const LeftOut = ({ cam, onPick }) => (leftOut(cam).length ? (
  <div className="mx-3 my-1 rounded border border-[#FFB74D]/50 bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-left-out">{leftText(cam)}.
    <button data-testid="cam-use-eia" onClick={() => onPick("mazak")} className="mt-1 block rounded border border-[#FFD27A]/60 px-2 py-0.5 hover:bg-[#FFD27A]/15">Mazak (EIA/ISO) seç</button>
  </div>
) : null);
// Between two clampings: the program stops until the part is turned over
const Halt = ({ cam, s }) => <div className="mx-3 my-1 rounded border border-[#FF6B6B]/60 bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-halt"><b className="block">{`DURAK: ${s.name} için parçayı çevirin`}</b>{turnText(cam, s)}.</div>;
// list: the operations of this part of the clamping with their places in the setup; last: cutting off, after what is milled
const SetupTree = ({ cam, s, res, sel, list, last }) => {
  const bent = useStore((q) => q.camFlex[s.on || s.id]?.ops), far = (o) => bent?.[o.id]?.u > limitOf(o.k) * 1.001;
  const ops = (f) => setCam((c) => mapSetup(c, s.id, (x) => ({ ...x, ops: f(x.ops) }))), swap = (i, j) => ops((L) => { if (j < 0 || j >= L.length) return L; const N = [...L]; [N[i], N[j]] = [N[j], N[i]]; return N; });
  const on = sel?.setup === s.id && !sel.op, time = list.reduce((t, [o]) => t + ((!o.off && res?.ops?.[o.id]?.time) || 0), 0);
  return (
    <div className="border-b border-[#232936] py-0.5">
      {last ? <div data-testid="cam-op-last" className="px-3 pt-[3px] text-[10.5px] text-[#8C97A7]">{s.name}, en son</div> : <div data-testid={`cam-setup-${s.name}`} onClick={() => selCam(s.id)} className={`group flex cursor-pointer items-center gap-1.5 px-3 py-[3px] text-[11.5px] font-semibold ${on ? "bg-[#00E5FF]/10 text-[#00E5FF]" : "text-[#E6EDF3] hover:bg-[#232936]"}`}>
        {s.on && <span className="w-2" />}<Icon name={s.on ? "Rotate3d" : s.kind === "turn" ? "Cylinder" : "Box"} size={13} /><span className="flex-1 truncate">{s.name}</span>
        {time > 0 && <span className="font-mono text-[10px] font-normal text-[#8C97A7]">{minutes(time)}</span>}
        <span className="hidden gap-1 group-hover:flex"><Mini id="cam-setup-drop" icon="Trash2" title="Bağlamayı sil" onClick={() => { setCam((c) => dropSetup(c, s.id)); setState({ camSel: null }); }} /></span>
      </div>}
      {!last && s.left?.length > 0 && <details data-testid={`cam-unreached-${s.name}`} className="mx-3 my-1 rounded border border-[#FFB74D]/50 bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]"><summary className="cursor-pointer">Takımın ulaşamadığı yer: {s.left.length}</summary>{s.left.map((q, i) => <p key={i} className="mt-1 cursor-pointer hover:underline" title="Modelde göster" onClick={() => setState({ pick3d: q.refs.map((ref) => ({ ref, flat: true, round: true })) })}>{q.t}</p>)}</details>}
      {list.map(([o, i], n) => {
        const r = res?.ops?.[o.id], t = cam.tools.find((x) => x.id === o.tool), here = sel?.op === o.id;
        return (
          <div key={o.id} data-testid={`cam-op-row-${i}`} onClick={() => selCam(s.id, here ? null : o.id)} className={`group flex cursor-pointer items-center gap-1.5 py-[2px] pl-5 pr-3 text-[11px] ${here ? "bg-[#00E5FF]/10 text-[#00E5FF]" : "text-[#C9D1D9] hover:bg-[#232936]"} ${o.off ? "opacity-45" : ""}`}>
            <input type="checkbox" title="İşlem açık" checked={!o.off} onClick={(e) => e.stopPropagation()} onChange={(e) => ops((L) => L.map((x) => (x.id === o.id ? { ...x, off: e.target.checked ? undefined : 1 } : x)))} className="h-3 w-3" />
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: OP_COLORS[i % OP_COLORS.length] }} /><Icon name={OPS[o.k].icon} size={12} className="shrink-0" />
            <span className="flex-1 truncate" title={`${opName(o)}, ${toolName(t)}`}>{opName(o)}</span>
            {r?.error || r?.clash ? <span title={r.error || clashText(r.clash)} className="text-[#FF6B6B]"><Icon name="TriangleAlert" size={12} /></span> : far(o) ? <span title={`Parça bu işlemde ${mm(bent[o.id].u)} esniyor`} data-testid="cam-op-bends" className="text-[#FFD27A]"><Icon name="TriangleAlert" size={12} /></span> : r?.notes?.length ? <span title={r.notes.join("\n")} className="text-[#FFD27A]"><Icon name="CircleAlert" size={12} /></span> : null}
            <span className="font-mono text-[10px] text-[#6B7585] group-hover:hidden">{t ? `T${t.n}` : "?"}</span>
            <span className="hidden gap-1 group-hover:flex"><Mini id={`cam-op-up-${i}`} icon="ArrowUp" title="Yukarı" onClick={() => swap(i, list[n - 1]?.[1] ?? -1)} /><Mini id={`cam-op-down-${i}`} icon="ArrowDown" title="Aşağı" onClick={() => swap(i, list[n + 1]?.[1] ?? -1)} /><Mini id={`cam-op-copy-${i}`} icon="Copy" title="Kopyala" onClick={() => ops((L) => [...L.slice(0, i + 1), { ...o, id: uid("op") }, ...L.slice(i + 1)])} /><Mini id={`cam-op-drop-${i}`} icon="Trash2" title="Sil" onClick={() => { ops((L) => L.filter((x) => x.id !== o.id)); if (here) selCam(s.id); }} /></span>
          </div>
        );
      })}
    </div>
  );
};

// What a plan that is being made is at, for how long, and a way to stop it
const Plan = () => {
  const q = useStore((s) => s.camStep), [, tick] = useState(0);
  useEffect(() => { if (!q) return; const t = setInterval(() => tick((n) => n + 1), 1000); return () => clearInterval(t); }, [!q]);
  if (!q) return null;
  const s = Math.max(0, Math.round((Date.now() - q.t0) / 1000));
  return <div className="mx-3 my-1 rounded border border-[#4FC3F7]/50 bg-[#10283A] px-2 py-1.5 text-[11px] text-[#B3E5FC]" data-testid="cam-step" role="status">
    <div className="flex items-center justify-between font-semibold"><span>İşlem planı hazırlanıyor</span><span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, "0")}</span></div>
    <div className="flex items-center justify-between gap-2"><span>{q.text}</span><button data-testid="cam-step-stop" className="shrink-0 rounded border border-[#4FC3F7]/50 px-2 py-0.5 hover:bg-[#4FC3F7]/20" onClick={haltPlan}>Durdur</button></div>
  </div>;
};
export const CamPanel = () => {
  const doc = useStore((s) => s.doc), RES = useStore((s) => s.camRes), sel = useStore((s) => s.camSel), busy = useStore((s) => s.camBusy), show = useStore((s) => s.camShow), cam = camOf(doc), s = setupNow(), op = s?.ops.find((o) => o.id === sel?.op);
  const bodies = useStore((q) => q.bodies), other = otherMaterial(doc, bodies, s);
  const model = doc.features.some(isSolid) || getState().bodies.length > 0;
  return (
    <div data-testid="cam-panel">
      <Head>Tezgah</Head>
      <div className="py-1">
        <Row k="Tezgah türü"><Sel id="cam-machine" value={cam.mach?.kind || ""} options={[...(cam.mach?.kind ? [] : [["", "Seçilmedi"]]), ...Object.entries(MACHINES).map(([k, m]) => [k, m.l])]} onChange={(kind) => setCam((c) => ({ ...c, planFor: c.setups.some((q) => q.ops.length) ? c.planFor ?? (c.mach?.kind || "") : undefined, mach: { ...c.mach, kind } }))} /></Row>
        {cam.planFor !== undefined && cam.planFor !== (cam.mach?.kind || "") && cam.setups.some((q) => q.ops.length) && <div className="mx-3 my-1 rounded border border-[#FF6B6B]/60 bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-old-plan">{"Bu plan başka bir tezgah seçiliyken yapıldı; yarık, delik ve kanallar eksik olabilir. İşlem Planı'nı yeniden çalıştırın."}</div>}
        <Row k="Kumanda"><Sel id="cam-post" value={cam.post} options={POSTS} onChange={(post) => setCam((c) => ({ ...c, post }))} /></Row>
        <LeftOut cam={cam} onPick={(post) => setCam((c) => ({ ...c, post }))} />
        <Row k="Malzeme"><Sel id="cam-mat" value={cam.mat} options={[...new Set([...Object.keys(CUT), ...(cam.mat in MATERIALS ? [cam.mat] : [])])].map((m) => [m, m])} onChange={(mat) => setCam((c) => ({ ...c, mat }))} /></Row>
        {other && <div className="mx-3 my-1 rounded border border-[#FFB74D]/50 bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-mat-other">{matText(other, cam.mat)}.{other.use && <button data-testid="cam-mat-use" onClick={() => setCam((c) => ({ ...c, mat: other.use }))} className="mt-1 block rounded border border-[#FFD27A]/60 px-2 py-0.5 hover:bg-[#FFD27A]/15">{other.use} seç</button>}</div>}
      </div>
      <Plan />
      <Head><span className="flex items-center justify-between">İşlemler{busy && <span className="font-normal normal-case text-[#FFD27A]" data-testid="cam-busy">hesaplanıyor…</span>}</span></Head>
      {!cam.setups.length && <p className="px-3 py-3 text-[11px] text-[#8C97A7]" data-testid="cam-empty">{model ? "Freze veya torna bağlaması ekleyin. Ardından “İşlem Planı” işlemleri kendiliğinden oluşturur." : "Önce bir katı model çizin veya açın."}{model && <span className="mt-2 flex gap-2"><button data-testid="cam-add-mill" onClick={() => run("CAMSETUP")} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Freze bağlaması</button><button data-testid="cam-add-turn" onClick={() => run("CAMTURN")} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Torna bağlaması</button></span>}</p>}
      {cam.setups.filter((q) => !q.on).map((m) => <Fragment key={m.id}>{m.from && <Halt cam={cam} s={m} />}{machining(cam, m.id).map((q) => <SetupTree key={q.s.id + (q.last ? "/last" : q.fine ? "/fine" : "")} cam={cam} s={q.s} list={q.ops} last={q.last} res={RES[q.s.id]} sel={{ setup: s?.id, op: op?.id }} />)}</Fragment>)}
      {cam.setups.length > 0 && <label className="flex items-center gap-1.5 px-3 py-1 text-[10.5px] text-[#8C97A7]"><input type="checkbox" data-testid="cam-auto-second" checked={!cam.single} onChange={(e) => setCam((c) => ({ ...c, single: e.target.checked ? undefined : 1 }))} className="h-3 w-3" />Parça tek bağlamada bitmezse ikincisini plana ekle</label>}
      {cam.setups.length > 0 && <label className="flex items-center gap-1.5 px-3 py-1 text-[10.5px] text-[#8C97A7]"><input type="checkbox" data-testid="cam-auto-flex" checked={!cam.stiff} onChange={(e) => setCam((c) => ({ ...c, stiff: e.target.checked ? undefined : 1 }))} className="h-3 w-3" />Planda parçanın esnemesini hesapla, fazlaysa pasoyu azalt</label>}
      {cam.setups.length > 0 && <div className="flex gap-3 px-3 py-1 text-[10.5px] text-[#8C97A7]">{[["paths", "Yollar"], ["rapid", "Hızlılar"], ["stock", "Ham parça"], ["hold", "Bağlama"]].map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" data-testid={`cam-show-${k}`} checked={show[k] ?? true} onChange={(e) => setState({ camShow: { ...show, [k]: e.target.checked } })} className="h-3 w-3" />{l}</label>)}</div>}
      {op ? <><Head>{OPS[op.k].l}</Head><OpProps key={op.id} cam={cam} setup={s} op={op} res={RES[s.id]?.ops?.[op.id]} /></> : s ? <><Head>{s.name}</Head><SetupProps key={s.id} cam={cam} s={s} res={RES[s.id]} /></> : null}
    </div>
  );
};
