// The CAM side of the right panel: machine, setups with their operations, and the values of what is chosen.
import { useStore, getState, setState } from "@/cad/store";
import { run } from "@/cad/engine";
import { MATERIALS } from "@/cad/featuredefs";
import { refName } from "@/cad/solid";
import { isSolid } from "@/cad/featuredefs";
import { CUT, MACHINES, OPS, POSTS, autoValues, camOf, dropSetup, fitsOp, mapOp, mapSetup, minutes, opName, toolName } from "@/cad/cam";
import { selCam, setCam, setupNow } from "@/cad/commandsCam";
import { uid } from "@/cad/geom";
import { OP_COLORS } from "./camScene";
import { Icon } from "./Icon";
import { NumIn, Row, inCls } from "./PanelBits";

const Head = ({ children }) => <div className="border-b border-[#2B3240] bg-[#151820] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#6B7585]">{children}</div>;
const toNum = (v) => { const t = String(v).trim().replace(",", "."); return t === "" ? undefined : Number.isFinite(+t) ? +t : null; };
// A number that may be left to the program: empty shows what will be used
const Num = ({ id, value, auto, none, def, onChange }) => (
  <input data-testid={id} key={`${value}|${auto}`} defaultValue={value ?? (def !== undefined && auto === undefined && none === undefined ? def : "")} placeholder={auto !== undefined ? `${String(auto).replace(".", ",")} (otomatik)` : none}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={(e) => { const v = toNum(e.target.value); if (v === null) { e.target.value = value ?? ""; return; } if (v !== value && !(v === def && value === undefined)) onChange(v); }}
    className="h-[22px] w-full rounded border border-[#2F3746] bg-[#0F1217] px-1.5 font-mono text-[11px] text-[#E6EDF3] outline-none placeholder:text-[#5E8FC4] focus:border-[#00E5FF]" />
);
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

const OpProps = ({ cam, setup, op, res }) => {
  const D = OPS[op.k], tool = cam.tools.find((t) => t.id === op.tool), auto = autoValues(op, tool, cam), set = (p) => setCam((c) => mapOp(c, setup.id, op.id, (o) => { const q = { ...o, ...p }; Object.keys(p).forEach((k) => p[k] === undefined && delete q[k]); return q; }));
  const depth = res?.moves && !D.turn ? setupTop(setup) - Math.min(...res.moves.filter((m) => m[0] !== "comp").map((m) => m[3])) : 0;
  return (
    <div className="py-1" data-testid="cam-op-props">
      <Row k="Ad"><NumIn testid="cam-op-name" value={opName(op)} onChange={(v) => set({ name: v.trim() || undefined })} /></Row>
      <Row k="Takım"><select data-testid="cam-op-tool" value={op.tool || ""} onChange={(e) => (e.target.value === "+" ? setState({ dialog: "camtools", camTool: op.tool }) : set({ tool: e.target.value }))} className={inCls}>
        {!tool && <option value="">Seçin</option>}
        {cam.tools.filter((t) => fitsOp(op.k, t) || t.id === op.tool).map((t) => <option key={t.id} value={t.id}>{`T${t.n} ${toolName(t)}`}</option>)}
        <option value="+">Takımı düzenle veya ekle…</option>
      </select></Row>
      {D.p.filter((d) => !d.when || d.when(op)).map((d) => (
        <Row key={d.k} k={d.l}>
          {d.t === "refs" ? <Refs def={d} value={op[d.k]} /> : d.t === "sel" ? <Sel id={`cam-op-${d.k}`} value={op[d.k] || d.d} options={d.o} onChange={(v) => set({ [d.k]: v })} /> : d.t === "bool" ? <Tick id={`cam-op-${d.k}`} value={op[d.k]} onChange={(v) => set({ [d.k]: v })} /> : <Num id={`cam-op-${d.k}`} value={op[d.k]} auto={d.t === "auto" ? auto[d.k] : undefined} none={d.none} def={d.d} onChange={(v) => set({ [d.k]: v })} />}
        </Row>
      ))}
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
      <Row k="Soğutma"><Sel id="cam-op-cool" value={op.cool || "flood"} options={[["flood", "Sıvı (M8)"], ["mist", "Buğu (M7)"], ["off", "Kapalı"]]} onChange={(v) => set({ cool: v })} /></Row>
      {op.note && <p className="px-3 py-1 text-[11px] text-[#9CCBFF]" data-testid="cam-op-note">Tolerans: {op.note}</p>}
      {res?.error && <p className="mx-3 my-1 rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-op-error">{res.error}</p>}
      {res?.notes?.map((n) => <p key={n} className="mx-3 my-1 rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]">{n}</p>)}
      {tool?.l > 0 && depth > tool.l + 0.01 && <p className="mx-3 my-1 rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-op-short">Takımın kesme boyu {tool.l} mm, inilen derinlik {depth.toFixed(1).replace(".", ",")} mm. Takım boyunu denetleyin; tutucu parçaya değebilir.</p>}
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
      {solids.length > 1 && <Row k="Parça"><Sel id="cam-setup-body" value={s.bodies?.[0] || ""} options={[["", "Bütün gövdeler"], ...solids.map((q) => [q.id, name(q.id)])]} onChange={(v) => set({ bodies: v ? [v] : undefined })} /></Row>}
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
      {res?.open && <p className="mx-3 my-1 rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]" data-testid="cam-setup-open">Model kapalı bir katı değil (açık yüzeyler veya delikli örgü). Yollar hesaplanır; içi dolu sayılamayan yerleri denetleyin.</p>}
      {res?.error && <p className="mx-3 my-1 rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="cam-setup-error">{res.error}</p>}
    </div>
  );
};

const Mini = ({ id, icon, title, onClick }) => <button data-testid={id} title={title} onClick={(e) => { e.stopPropagation(); onClick(); }} className="text-[#5E6877] hover:text-[#00E5FF]"><Icon name={icon} size={12} /></button>;
const SetupTree = ({ cam, s, res, sel }) => {
  const ops = (f) => setCam((c) => mapSetup(c, s.id, (x) => ({ ...x, ops: f(x.ops) }))), swap = (i, j) => ops((L) => { if (j < 0 || j >= L.length) return L; const N = [...L]; [N[i], N[j]] = [N[j], N[i]]; return N; });
  const on = sel?.setup === s.id && !sel.op, time = s.ops.reduce((t, o) => t + ((!o.off && res?.ops?.[o.id]?.time) || 0), 0);
  return (
    <div className="border-b border-[#232936] py-0.5">
      <div data-testid={`cam-setup-${s.name}`} onClick={() => selCam(s.id)} className={`group flex cursor-pointer items-center gap-1.5 px-3 py-[3px] text-[11.5px] font-semibold ${on ? "bg-[#00E5FF]/10 text-[#00E5FF]" : "text-[#E6EDF3] hover:bg-[#232936]"}`}>
        {s.on && <span className="w-2" />}<Icon name={s.on ? "Rotate3d" : s.kind === "turn" ? "Cylinder" : "Box"} size={13} /><span className="flex-1 truncate">{s.name}</span>
        {time > 0 && <span className="font-mono text-[10px] font-normal text-[#8C97A7]">{minutes(time)}</span>}
        <span className="hidden gap-1 group-hover:flex"><Mini id="cam-setup-drop" icon="Trash2" title="Bağlamayı sil" onClick={() => { setCam((c) => dropSetup(c, s.id)); setState({ camSel: null }); }} /></span>
      </div>
      {s.ops.map((o, i) => {
        const r = res?.ops?.[o.id], t = cam.tools.find((x) => x.id === o.tool), here = sel?.op === o.id;
        return (
          <div key={o.id} data-testid={`cam-op-row-${i}`} onClick={() => selCam(s.id, here ? null : o.id)} className={`group flex cursor-pointer items-center gap-1.5 py-[2px] pl-5 pr-3 text-[11px] ${here ? "bg-[#00E5FF]/10 text-[#00E5FF]" : "text-[#C9D1D9] hover:bg-[#232936]"} ${o.off ? "opacity-45" : ""}`}>
            <input type="checkbox" title="İşlem açık" checked={!o.off} onClick={(e) => e.stopPropagation()} onChange={(e) => ops((L) => L.map((x) => (x.id === o.id ? { ...x, off: e.target.checked ? undefined : 1 } : x)))} className="h-3 w-3" />
            <span className="h-2 w-2 shrink-0 rounded-full" style={{ background: OP_COLORS[i % OP_COLORS.length] }} /><Icon name={OPS[o.k].icon} size={12} className="shrink-0" />
            <span className="flex-1 truncate" title={`${opName(o)}, ${toolName(t)}`}>{opName(o)}</span>
            {r?.error ? <span title={r.error} className="text-[#FF6B6B]"><Icon name="TriangleAlert" size={12} /></span> : r?.notes?.length ? <span title={r.notes.join("\n")} className="text-[#FFD27A]"><Icon name="CircleAlert" size={12} /></span> : null}
            <span className="font-mono text-[10px] text-[#6B7585] group-hover:hidden">{t ? `T${t.n}` : "?"}</span>
            <span className="hidden gap-1 group-hover:flex"><Mini id={`cam-op-up-${i}`} icon="ArrowUp" title="Yukarı" onClick={() => swap(i, i - 1)} /><Mini id={`cam-op-down-${i}`} icon="ArrowDown" title="Aşağı" onClick={() => swap(i, i + 1)} /><Mini id={`cam-op-copy-${i}`} icon="Copy" title="Kopyala" onClick={() => ops((L) => [...L.slice(0, i + 1), { ...o, id: uid("op") }, ...L.slice(i + 1)])} /><Mini id={`cam-op-drop-${i}`} icon="Trash2" title="Sil" onClick={() => { ops((L) => L.filter((x) => x.id !== o.id)); if (here) selCam(s.id); }} /></span>
          </div>
        );
      })}
    </div>
  );
};

export const CamPanel = () => {
  const doc = useStore((s) => s.doc), RES = useStore((s) => s.camRes), sel = useStore((s) => s.camSel), busy = useStore((s) => s.camBusy), show = useStore((s) => s.camShow), cam = camOf(doc), s = setupNow(), op = s?.ops.find((o) => o.id === sel?.op);
  const model = doc.features.some(isSolid) || getState().bodies.length > 0;
  return (
    <div data-testid="cam-panel">
      <Head>Tezgah</Head>
      <div className="py-1">
        <Row k="Tezgah türü"><Sel id="cam-machine" value={cam.mach?.kind || ""} options={[...(cam.mach?.kind ? [] : [["", "Seçilmedi"]]), ...Object.entries(MACHINES).map(([k, m]) => [k, m.l])]} onChange={(kind) => setCam((c) => ({ ...c, mach: { ...c.mach, kind } }))} /></Row>
        <Row k="Kumanda"><Sel id="cam-post" value={cam.post} options={POSTS} onChange={(post) => setCam((c) => ({ ...c, post }))} /></Row>
        <Row k="Malzeme"><Sel id="cam-mat" value={cam.mat} options={[...new Set([...Object.keys(CUT), ...(cam.mat in MATERIALS ? [cam.mat] : [])])].map((m) => [m, m])} onChange={(mat) => setCam((c) => ({ ...c, mat }))} /></Row>
      </div>
      <Head><span className="flex items-center justify-between">İşlemler{busy && <span className="font-normal normal-case text-[#FFD27A]" data-testid="cam-busy">hesaplanıyor…</span>}</span></Head>
      {!cam.setups.length && <p className="px-3 py-3 text-[11px] text-[#8C97A7]" data-testid="cam-empty">{model ? "Freze veya torna bağlaması ekleyin. Ardından “İşlem Planı” işlemleri kendiliğinden oluşturur." : "Önce bir katı model çizin veya açın."}{model && <span className="mt-2 flex gap-2"><button data-testid="cam-add-mill" onClick={() => run("CAMSETUP")} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Freze bağlaması</button><button data-testid="cam-add-turn" onClick={() => run("CAMTURN")} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Torna bağlaması</button></span>}</p>}
      {cam.setups.map((q) => <SetupTree key={q.id} cam={cam} s={q} res={RES[q.id]} sel={{ setup: s?.id, op: op?.id }} />)}
      {cam.setups.length > 0 && <div className="flex gap-3 px-3 py-1 text-[10.5px] text-[#8C97A7]">{[["paths", "Yollar"], ["rapid", "Hızlılar"], ["stock", "Ham parça"]].map(([k, l]) => <label key={k} className="flex items-center gap-1"><input type="checkbox" data-testid={`cam-show-${k}`} checked={!!show[k]} onChange={(e) => setState({ camShow: { ...show, [k]: e.target.checked } })} className="h-3 w-3" />{l}</label>)}</div>}
      {op ? <><Head>{OPS[op.k].l}</Head><OpProps key={op.id} cam={cam} setup={s} op={op} res={RES[s.id]?.ops?.[op.id]} /></> : s ? <><Head>{s.name}</Head><SetupProps key={s.id} cam={cam} s={s} res={RES[s.id]} /></> : null}
    </div>
  );
};
