// Property panel of a feature and the model tree.
import { useCallback, useState } from "react";
import { useStore, getState, setState, setFeatures, commit, log, tab3d } from "@/cad/store";
import { respond, fits, run } from "@/cad/engine";
import { FEATURES, labelOf, paramsOf } from "@/cad/commands3d";
import { NOBODY, REFGEO, SOLID, isSolid, screwed, treeRef } from "@/cad/featuredefs";
import { densityOf, materialNames } from "@/cad/materials";
import { PLANES, dependents, evalFormula, isFormula, moveFeature, namesOf, needs, readValue, refName, removeFeature, sameRef } from "@/cad/solid";
import { openSketch } from "@/cad/commandsSketch";
import { editFeature } from "@/cad/editmodel";
import { dropPart, enterPart, insertPart, leavePart, paintPart, renamePart } from "@/cad/commandsAsm";
import { everyFeature, isComponent, partColor } from "@/cad/parts";
import { ONE } from "@/cad/mates";
import { fmt } from "@/cad/geom";
import { profName } from "@/cad/profiles";
import { Icon } from "./Icon";
import { NumIn, Row, inCls } from "./PanelBits";

const patch = (id, f) => setFeatures((l) => l.map((x) => (x.id === id ? { ...x, params: f(x.params) } : x)));

const Value = ({ f, def }) => {
  const doc = useStore((s) => s.doc), box = def.in ? f.params[def.in] || {} : f.params, v = box[def.k] ?? def.d, set = (x) => void patch(f.id, (p) => {
    const next = def.in ? { ...p, [def.in]: { ...p[def.in], [def.k]: x } } : { ...p, [def.k]: x };
    return f.type === "hole" && (def.k === "size" || (def.k === "kind" && next.size)) ? screwed(next) : next;
  });
  const id = `feature-param-${def.k}`, prompt = useStore((s) => s.prompt), picking = useStore((s) => s.repickFor);
  if (def.t === "prof") return <button data-testid={id} onClick={() => setState({ profFor: f.id, dialog: "profiles" })} className="w-full truncate rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-left text-[11px] text-[#5AB0FF] hover:bg-[#5AB0FF]/15">{profName(v, doc)}</button>;
  if (def.t === "sel") return <select data-testid={id} value={v} onChange={(e) => set(e.target.value)} className={inCls}>{def.o.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>;
  if (def.t === "bool") return <input type="checkbox" data-testid={id} checked={!!v} onChange={(e) => set(e.target.checked ? 1 : 0)} />;
  if (def.t === "at") return <NumIn testid={id} value={+(f.params.m || ONE)[def.k].toFixed(4)} onChange={(raw) => { const x = +String(raw).replace(",", "."); if (raw === "" || isNaN(x)) return false; return void patch(f.id, (p) => ({ ...p, m: (p.m || ONE).map((q, i) => (i === def.k ? x : q)) })); }} />;
  if (def.t === "table") return <button data-testid={id} onClick={() => setState({ table3d: { id: f.id, type: f.type, name: f.name, params: f.params, keys: def.with ? SOLID[f.type].params.filter((d) => d.t === "table").map((d) => d.k) : [def.k] }, dialog: "grid" })} className="w-full rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-left text-[11px] text-[#5AB0FF] hover:bg-[#5AB0FF]/15">{(v || []).length} satır, tabloyu aç</button>;
  if (def.t === "regions") return <Regions f={f} />;
  if (def.t === "areas") return (
    <div className="flex flex-col gap-0.5" data-testid={id}>
      <span className="text-[11px] text-[#9CCBFF]">{v?.length ? `${v.length} bölge seçili` : def.none}</span>
      <span className="flex gap-2 text-[10.5px] text-[#5E8FC4]"><button data-testid={`${id}-pick`} className="hover:text-[#00E5FF]" onClick={() => { setState({ repickFor: { id: f.id, def } }); run("REPICK"); }}>Bölge seç</button>{v?.length > 0 && <button data-testid={`${id}-all`} className="hover:text-[#00E5FF]" onClick={() => set(undefined)}>Hepsi</button>}</span>
    </div>
  );
  if (["ref", "refs", "feats"].includes(def.t)) {
    const list = def.t === "ref" ? (v ? [v] : []) : v || [], wrap = (x) => (def.id ? { sketch: x } : x), on = prompt?.kind === "pick" && picking?.id === f.id && picking.def.k === def.k;
    const name = (x) => (def.t === "feats" ? doc.features.find((q) => q.id === x)?.name || "?" : refName(wrap(x), doc));
    return (
      <div className="flex flex-col gap-0.5" data-testid={id}>
        {list.slice(0, 12).map((x, i) => (
          <span key={i} className="flex items-center justify-between rounded bg-[#0F1217] px-1.5 py-[1px] text-[11px] text-[#9CCBFF]" onMouseEnter={() => (x.e || x.f) && setState({ hover3d: { ref: x } })} onMouseLeave={() => setState({ hover3d: null })}>
            <span className="truncate">{name(x)}</span>
            {def.t !== "ref" && list.length > 1 && <button title="Çıkar" onClick={() => set(list.filter((_, j) => j !== i))} className="pl-1 text-[#5E6877] hover:text-[#FF6B6B]">×</button>}
          </span>
        ))}
        {list.length > 12 && <span className="text-[10.5px] text-[#8C97A7]">ve {list.length - 12} tane daha</span>}
        {!list.length && <span className="text-[11px] text-[#8C97A7]">{def.t === "feats" && f.params.target ? "Bütün gövde" : def.none || "Seçilmedi"}</span>}
        <button data-testid={`${id}-pick`} onClick={() => { setState({ repickFor: { id: f.id, def } }); run("REPICK"); }} className={`self-start text-[10.5px] ${on ? "text-[#00E5FF]" : "text-[#5E8FC4] hover:text-[#00E5FF]"}`}>{on ? "Modelde seçin…" : def.t === "ref" ? "Değiştir" : "Seçimi değiştir"}</button>
      </div>
    );
  }
  const put = (raw) => {
    const x = readValue(raw, getState().doc), val = x == null ? null : evalFormula(x, namesOf(getState().doc));
    const no = (t) => { log(t, "err"); return false; };
    if (x == null) return no(`"${raw}" anlaşılamadı. Bir sayı veya PARAMETERS tablosundaki adlarla bir formül yazın (örn. en/2).`);
    if (def.t === "len" && !(val > 0)) return no(`${def.l} sıfırdan büyük olmalı`);
    return set(x);
  };
  const val = isFormula(v) ? evalFormula(v, namesOf(doc)) : null;
  return <><NumIn testid={id} value={v} onChange={put} />{isFormula(v) && <span className="text-[10.5px] text-[#8C97A7]">{val == null ? "hesaplanamıyor" : `= ${fmt(val, 4)}`}</span>}</>;
};

// v: mm³ times g/cm³, that is milligrams
const massText = (v) => (v >= 1e6 ? `${fmt(v / 1e6, 3)} kg` : `${fmt(v / 1000, 2)} g`);

// Several bodies of one component taken together
const wholeOf = (L) => {
  const sum = (k) => L.reduce((s, b) => s + b[k], 0), volume = sum("volume");
  return { many: true, id: "", volume, area: sum("area"), solid: L.every((b) => b.solid), cog: volume ? [0, 1, 2].map((i) => L.reduce((s, b) => s + b.cog[i] * b.volume, 0) / volume) : null, bbox: [0, 1, 2, 3, 4, 5].map((i) => (i < 3 ? Math.min : Math.max)(...L.map((b) => b.bbox[i]))) };
};

export const FeatureProps = ({ f }) => {
  const mats = useStore((s) => s.doc.mats), bodies = useStore((s) => s.bodies), owners = useStore((s) => s.owners), errors = useStore((s) => s.buildErrors), features = useStore((s) => s.doc.features);
  const mine = isComponent(f) ? bodies.filter((b) => b.id.split("/")[0] === f.id) : [], one = f.type !== "mate" && bodies.find((b) => b.id === (owners[f.id] || f.params.target || f.id));
  const body = mine.length > 1 ? wholeOf(mine) : one, src = body?.src || body?.id, density = densityOf(getState().doc, mats?.[src]), errs = errors.filter((x) => x.id === f.id), solid = isSolid(f);
  const upd = (k, v) => patch(f.id, (p) => ({ ...p, [k]: isNaN(+v) || v === "" ? v : +v }));
  const sketch = f.type === "sketch" ? f : features.find((x) => x.id === (f.params.sketch || f.params.sketches?.[0]));
  return (
    <div className="py-1" data-testid="feature-props">
      <Row k="Ad"><NumIn testid="feature-name-input" value={f.name} onChange={(v) => v.trim() && setFeatures((l) => l.map((x) => (x.id === f.id ? { ...x, name: v.trim() } : x)))} /></Row>
      <Row k="Tür">{labelOf(f)}</Row>
      {errs.map((err, i) => <div key={i} className={`mx-3 my-1 rounded border px-2 py-1 text-[11px] ${err.warn ? "border-[#FFB300]/40 bg-[#FFB300]/10 text-[#FFD27A]" : "border-[#FF6B6B]/40 bg-[#FF6B6B]/10 text-[#FF8A8A]"}`} data-testid="feature-error">{err.message}</div>)}
      {isComponent(f) && <PartRows f={f} />}
      {sketch && <Row k=""><button data-testid="feature-edit-sketch" onClick={() => openSketch(sketch.id)} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[11px] text-[#5AB0FF] hover:bg-[#5AB0FF]/15">{f === sketch ? "Taslağı düzenle" : `${sketch.name} taslağını düzenle`}</button></Row>}
      {!isComponent(f) && f.type !== "mate" && <Row k=""><button data-testid="feature-edit-model" onClick={() => editFeature(f.id)} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[11px] text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Ölçüleri model üzerinde düzenle</button></Row>}
      {solid ? SOLID[f.type].params.filter((d) => !d.when || d.when(f.params)).map((d) => <Row key={d.k} k={d.l}><Value f={f} def={d} /></Row>) : <>
        {f.params.target && <Row k="Hedef">{features.find((x) => x.id === f.params.target)?.name}</Row>}
        {f.params.tools && <Row k="Araçlar">{f.params.tools.map((t) => features.find((x) => x.id === t)?.name).join(", ")}</Row>}
        {f.params.profiles && <Row k="Profil">{f.params.link ? "2B çizimdeki şekiller (çizimle birlikte değişir)" : `${f.params.profiles.length} kapalı profil`}</Row>}
        {f.params.format && <Row k="Biçim">{f.params.format}{f.params.triangles ? ` · ${f.params.triangles} üçgen` : ""}</Row>}
        {paramsOf(f.type).map(([k, label, def]) => <Row key={k} k={label}><NumIn testid={`feature-param-${k}`} value={f.params[k] ?? def} onChange={(v) => upd(k, v)} /></Row>)}
      </>}
      {REFGEO.has(f.type) && <RefInfo f={f} />}
      {["member", "subs"].includes(f.type) && <Row k="Parçalar"><span data-testid="member-sum">{(() => { const L = bodies.filter((b) => b.cut && (b.id === f.id || b.id.startsWith(`${f.id}.`))); return `${L.length} adet, toplam ${fmt(L.reduce((s, b) => s + b.cut.l, 0) / 1000, 3)} m`; })()}</span></Row>}
      {body && !NOBODY.has(f.type) && (
        <div className="mt-1 border-t border-[#2B3240] pt-1" data-testid="body-info">
          <Row k="Hacim">{fmt(body.volume, 2)} mm³</Row>
          <Row k="Yüzey alanı">{fmt(body.area, 2)} mm²</Row>
          <Row k="Boyutlar">{fmt(body.bbox[3] - body.bbox[0], 2)} × {fmt(body.bbox[4] - body.bbox[1], 2)} × {fmt(body.bbox[5] - body.bbox[2], 2)}</Row>
          {body.cog && <Row k="Ağırlık merkezi">{body.cog.map((v) => fmt(v, 2)).join(", ")}</Row>}
          {!body.many && <Row k="Malzeme"><select data-testid="body-material" value={mats?.[src] || ""} onChange={(e) => commit((d) => ({ ...d, mats: { ...d.mats, [src]: e.target.value } }))} className={inCls}><option value="">Seçilmedi</option>{materialNames(getState().doc).map((k) => <option key={k} value={k}>{k} ({fmt(densityOf(getState().doc, k) || 0, 2)} g/cm³)</option>)}</select></Row>}
          {density > 0 && <Row k="Kütle"><span data-testid="body-mass">{massText(body.volume * density)}</span></Row>}
          <Row k="Geometri">{body.solid ? "Katı (B-rep)" : "Yüzey/kabuk"}</Row>
        </div>
      )}
    </div>
  );
};

// What the program found for a reference feature
const RefInfo = ({ f }) => {
  const q = useStore((s) => s.refs3d[f.id]);
  if (!q) return null;
  return <>{q.p && <Row k="Konum"><span data-testid="ref-place">{q.p.map((v) => fmt(v, 3)).join(", ")}</span></Row>}{q.size && <><Row k="Boyutlar"><span data-testid="ref-size">{q.size.map((v) => fmt(v, 3)).join(" × ")}</span></Row><Row k="Kutu hacmi">{fmt(q.size[0] * q.size[1] * q.size[2], 2)} mm³</Row></>}</>;
};
// The regions that crossing bodies enclose; those without a mark are left out
const Regions = ({ f }) => {
  const at = useStore((s) => s.refs3d[f.id]?.at) || [], same = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])) < 1e-3;
  if (!at.length) return <span className="text-[11px] text-[#8C97A7]">Hesaplanıyor</span>;
  return <div className="flex flex-col gap-0.5" data-testid="feature-param-drop">{at.map((q, i) => <label key={i} className="flex items-center gap-1.5 text-[11px]"><input type="checkbox" data-testid={`region-${i}`} checked={!q.out} onChange={() => patch(f.id, (p) => ({ ...p, drop: q.out ? (p.drop || []).filter((d) => !same(d, q.p)) : [...(p.drop || []), q.p] }))} />{i + 1}. bölge, {fmt(q.v, 1)} mm³</label>)}</div>;
};

const PartRows = ({ f }) => {
  const doc = useStore((s) => s.doc), free = useStore((s) => s.freedom), p = doc.parts?.[f.params.part], n = everyFeature(doc).filter((x) => isComponent(x) && x.params.part === f.params.part).length;
  if (!p) return null;
  return (
    <>
      <Row k="Parça"><NumIn testid="part-name" value={p.name} onChange={(v) => renamePart(f.params.part, v)} /></Row>
      <Row k="Adet">{n}</Row>
      {p.conf?.rows.length > 1 && <Row k="Çeşit"><select data-testid="part-variant" value={f.params.cfg || ""} onChange={(e) => patch(f.id, (q) => { const { cfg, ...r } = q; return e.target.value ? { ...r, cfg: e.target.value } : r; })} className={inCls}><option value="">Parçada açık olan ({p.conf.rows.find((r) => r.id === p.conf.on)?.name})</option>{p.conf.rows.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</select></Row>}
      <Row k="Renk"><input type="color" data-testid="part-color" value={partColor(doc, f.params.part)} onChange={(e) => paintPart(f.params.part, e.target.value)} className="h-5 w-7 cursor-pointer border-0 bg-transparent" /></Row>
      <Row k=""><button data-testid="part-open" onClick={() => enterPart(f.params.part)} className="rounded border border-[#5AB0FF]/50 px-2 py-0.5 text-[11px] text-[#5AB0FF] hover:bg-[#5AB0FF]/15">Parçayı aç</button></Row>
      {free?.has(f.id) && <Row k="Hareket"><span data-testid="part-freedom">{f.params.fixed ? "Sabit" : free.get(f.id) ? `${free.get(f.id)} yönde serbest` : "Tam yerleşmiş"}</span></Row>}
    </>
  );
};

// The parts of the document, whether they are placed or not
export const PartList = () => {
  const doc = useStore((s) => s.doc), P = Object.entries(doc.parts || {}), all = everyFeature(doc);
  if (!P.length) return null;
  return (
    <div className="py-1" data-testid="part-list">
      {P.map(([id, p]) => {
        const n = all.filter((f) => isComponent(f) && f.params.part === id).length;
        return (
          <div key={id} data-testid={`part-${p.name}`} onDoubleClick={() => enterPart(id)} className={`group flex items-center gap-2 px-3 py-[3px] text-[11.5px] ${doc.part === id ? "text-[#00E5FF]" : "text-[#C9D1D9] hover:bg-[#232936]"}`}>
            <span className="h-3 w-3 rounded-sm border border-[#3E485C]" style={{ background: partColor(doc, id) }} />
            <span className="flex-1 truncate">{p.name}</span>
            <span className="font-mono text-[10px] text-[#5E6877]">{n}×</span>
            <button title="Montaja bir tane ekle" data-testid={`part-add-${p.name}`} onClick={() => insertPart(id)} className="text-[#8C97A7] hover:text-[#00E5FF]"><Icon name="Plus" size={13} /></button>
            <button title="Parçayı aç" onClick={() => enterPart(id)} className="text-[#8C97A7] hover:text-[#00E5FF]"><Icon name="PencilLine" size={13} /></button>
            {!n && <button title="Belgeden çıkar" onClick={() => dropPart(id)} className="text-[#8C97A7] hover:text-[#FF6B6B]"><Icon name="Trash2" size={13} /></button>}
          </div>
        );
      })}
    </div>
  );
};

// Deletes a feature with everything that stands on it; one undo brings it all back.
export function dropFeature(id) {
  const r = removeFeature(getState().doc, id);
  commit(() => r.doc);
  setState({ selectedFeature: null, selectedBody: null, pick3d: [] });
  log(`${r.gone.map((f) => f.name).join(", ")} silindi${r.gone.length > 1 ? " (birbirine bağlı oldukları için birlikte). Geri almak için Ctrl+Z" : ""}`, "result");
}

const ICON = { mesh: "Triangle", imported: "PackageOpen", boolean: "SquaresUnite", cylinder: "Cylinder", sphere: "Globe", cone: "Cone", torus: "Donut" };
export const ModelTree = () => {
  const features = useStore((s) => s.doc.features), rollback = useStore((s) => s.doc.rollback), sel = useStore((s) => s.selectedFeature), errors = useStore((s) => s.buildErrors), prompt = useStore((s) => s.prompt), picks = useStore((s) => s.pick3d), free = useStore((s) => s.freedom), part = useStore((s) => s.doc.part && s.doc.parts[s.doc.part].name);
  const show = useCallback((el) => { el?.scrollIntoView?.({ block: "nearest" }); }, []);
  const [drag, setDrag] = useState(null), end = rollback ? features.findIndex((f) => f.id === rollback) : -1;
  const answer = (q) => {
    if (!fits(q, prompt.accept)) return log("Bu, istenen türden bir seçim değil", "warn");
    if (!prompt.multi) return respond({ type: "pick", picks: [q] });
    return setState((s) => ({ pick3d: s.pick3d.some((x) => sameRef(x.ref, q.ref) && x.ref.feature === q.ref.feature) ? s.pick3d.filter((x) => !(sameRef(x.ref, q.ref) && x.ref.feature === q.ref.feature)) : [...s.pick3d, q] }));
  };
  const click = (f) => {
    if (prompt?.kind === "body") return respond({ type: "body", id: getState().owners[f.id] || f.params.target || f.id });
    if (prompt?.kind === "pick") return answer({ ref: treeRef(f, prompt.accept) });
    setState({ selectedFeature: f.id, selectedBody: null, pick3d: ["plane", "csys"].includes(f.type) ? [{ ref: { plane: f.id } }] : f.type === "mate" ? [{ ref: f.params.a }, { ref: f.params.b }].filter((q) => q.ref) : [], ...(getState().doc.space?.kind === "sketch" ? {} : { mode: "3d", ribbon: tab3d() }) });
  };
  const roll = (id) => commit((d) => ({ ...d, rollback: id && d.features[d.features.length - 1].id !== id ? id : null }));
  const drop = (i) => {
    const r = drag && moveFeature(features, drag, i);
    setDrag(null);
    if (typeof r === "string") return log(r, "err");
    if (r && r.some((f, k) => f !== features[k])) commit((d) => ({ ...d, features: r }));
  };
  const chosen = (ref) => picks.some((q) => sameRef(q.ref, ref));
  const small = "opacity-0 transition-opacity group-hover:opacity-100";
  return (
    <div className="py-1" data-testid="model-tree">
      {part && <div className="mx-3 mb-1 flex items-center justify-between gap-2 rounded border border-[#30D158]/40 bg-[#30D158]/10 px-2 py-1 text-[11px] text-[#30D158]" data-testid="open-part"><span className="truncate">Parça: {part}</span><button data-testid="part-close" onClick={leavePart} className="shrink-0 rounded border border-[#30D158]/60 px-2 hover:bg-[#30D158]/20">Montaja dön</button></div>}
      {Object.entries(PLANES).map(([k, n]) => (
        <div key={k} data-testid={`tree-plane-${k}`} onClick={() => (prompt?.kind === "pick" ? answer({ ref: { std: k }, flat: true }) : setState({ pick3d: [{ ref: { std: k }, flat: true }], selectedFeature: null, selectedBody: null, mode: "3d", ribbon: tab3d() }))}
          className={`flex cursor-pointer items-center gap-2 px-3 py-[2px] text-[11px] ${chosen({ std: k }) ? "bg-[#00E5FF]/15 text-white" : "text-[#8C97A7] hover:bg-[#232936]"}`}>
          <span className="w-4" /><Icon name="Square" size={12} /><span>{n}</span>
        </div>
      ))}
      {!features.length && <div className="px-3 py-2 text-[11px] text-[#5E6877]" data-testid="tree-empty">Henüz özellik yok. Bir düzlem seçip Taslak düğmesine basın.</div>}
      {features.map((f, i) => {
        const err = errors.find((e) => e.id === f.id), after = end >= 0 && i > end, used = f.type === "sketch" && features.some((x) => x.id !== f.id && needs(x, features).includes(f.id));
        return (
          <div key={f.id} ref={sel === f.id ? show : undefined} data-testid={`tree-item-${i}`} draggable onDragStart={() => setDrag(f.id)} onDragOver={(e) => e.preventDefault()} onDrop={() => drop(i)} onClick={() => click(f)} onDoubleClick={() => (f.type === "sketch" ? openSketch(f.id) : isComponent(f) ? enterPart(f.params.part) : f.type !== "mate" && editFeature(f.id))} title={err?.message || (dependents(f.id, features).length ? `Buna bağlı: ${dependents(f.id, features).map((x) => x.name).join(", ")}` : undefined)}
            className={`group flex cursor-pointer items-center gap-2 px-3 py-[3px] text-[11.5px] transition-colors ${sel === f.id || picks.some((q) => q.ref.feature === f.id || q.ref.sketch === f.id || q.ref.plane === f.id || q.ref.ax === f.id || q.ref.pt === f.id) ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"} ${f.suppressed || after ? "opacity-45" : ""}`}>
            <span className="w-4 font-mono text-[10px] text-[#5E6877]">{i + 1}</span>
            <Icon name={(isSolid(f) && SOLID[f.type].icon) || ICON[f.type] || (FEATURES[f.type]?.modifier ? "Wrench" : "Box")} size={13} className={err ? (err.warn ? "text-[#FFB300]" : "text-[#FF6B6B]") : used ? "text-[#5E6877]" : "text-[#64D2FF]"} />
            <span className="flex-1 truncate">{f.name}{isComponent(f) && <span className="pl-1 text-[10px] text-[#8C97A7]" data-testid={`tree-free-${i}`} title={f.params.fixed ? "Yerinde sabit" : free?.get(f.id) ? "Hâlâ oynayabilir" : "Tam yerleşmiş"}>{f.params.fixed ? "(s)" : free?.get(f.id) ? "(−)" : ""}</span>}</span>
            <button title={rollback === f.id ? "Listenin sonuna dön" : "Modeli buraya kadar geri sar"} data-testid={`tree-roll-${i}`} onClick={(e) => { e.stopPropagation(); roll(rollback === f.id ? null : f.id); }} className={`${rollback === f.id ? "text-[#FFB300]" : `${small} hover:text-[#FFB300]`}`}><Icon name="ListEnd" size={13} /></button>
            <button title="Bastır / etkinleştir" data-testid={`tree-suppress-${i}`} onClick={(e) => { e.stopPropagation(); setFeatures((l) => l.map((x) => (x.id === f.id ? { ...x, suppressed: !x.suppressed } : x))); }} className={`${small} hover:text-[#FFB300]`}><Icon name={f.suppressed ? "EyeOff" : "Eye"} size={13} /></button>
            <button title="Sil" data-testid={`tree-delete-${i}`} onClick={(e) => { e.stopPropagation(); dropFeature(f.id); }} className={`${small} hover:text-[#FF6B6B]`}><Icon name="Trash2" size={13} /></button>
          </div>
        );
      })}
      {features.length > 0 && <div className="h-2" onDragOver={(e) => e.preventDefault()} onDrop={() => drop(features.length)} />}
      {end >= 0 && <button data-testid="tree-roll-end" onClick={() => roll(null)} className="mx-3 my-1 rounded border border-[#FFB300]/50 px-2 text-[11px] text-[#FFB300] hover:bg-[#FFB300]/15">Geri sarıldı: sona dön</button>}
    </div>
  );
};
