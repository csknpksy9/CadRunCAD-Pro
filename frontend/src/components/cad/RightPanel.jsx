import { idSet, layerCounts } from "@/cad/lookup";
import { useState } from "react";
import { useStore, getState, setState, setEntities, setFeatures, commit, log } from "@/cad/store";
import { respond } from "@/cad/engine";
import { FEATURES, paramsOf } from "@/cad/commands3d";
import { HATCH_NAMES, entArea, entLength, fmt, isClosed } from "@/cad/geom";
import { parseTol, tolText } from "@/cad/dims";
import { ltypesOf } from "@/cad/render2d";
import { sizesOf, measured } from "@/cad/drive";
import { applyValue, shownValue } from "@/cad/commandsValue";
import { setDyn, valueOf } from "@/cad/dyn";
import { KINDS } from "@/cad/constrain";
import { dropCon } from "@/cad/commandsCon";
import { Icon } from "./Icon";

const H = ({ children }) => <div className="border-b border-[#2B3240] bg-[#151820] px-3 py-1.5 text-[10.5px] font-bold uppercase tracking-wider text-[#6B7585]">{children}</div>;
const Row = ({ k, children }) => (
  <div className="grid grid-cols-[96px_1fr] items-center gap-2 px-3 py-[3px]">
    <span className="truncate text-[11px] text-[#8C97A7]">{k}</span>
    <div className="min-w-0 text-[11.5px] text-[#E6EDF3]">{children}</div>
  </div>
);
const NumIn = ({ value, onChange, testid }) => (
  <input data-testid={testid} defaultValue={typeof value === "number" ? +value.toFixed(4) : value} key={String(value)}
    onBlur={(e) => { const v = e.target.value; if (String(v) !== String(value)) onChange(v); }}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    className="h-[22px] w-full rounded border border-[#2F3746] bg-[#0F1217] px-1.5 font-mono text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]" />
);

const ENT_FIELDS = { circle: [["r", "Yarıçap"]], arc: [["r", "Yarıçap"]], text: [["h", "Yükseklik"], ["text", "Metin"]], ellipse: [["rx", "Yarıçap X"], ["ry", "Yarıçap Y"]], dim: [["pre", "Ön ek (örn. 4×)"], ["text", "Metin (<> = ölçü)"], ["tol", "Tolerans"], ["suf", "Son ek"], ["prec", "Ondalık"]], hatch: [["pattern", "Desen"], ["scale", "Aralık (mm)"], ["angle", "Ek açı°"]] };
const TYPE_TR = { line: "Çizgi", polyline: "Çoklu çizgi", circle: "Daire", arc: "Yay", ellipse: "Elips", spline: "Spline", point: "Nokta", text: "Metin", hatch: "Tarama", dim: "Ölçü", leader: "Kılavuz", sym: "Teknik resim sembolü", insert: "Blok", table: "Tablo", xline: "Yapı çizgisi", ray: "Işın", viewport: "Görünüm penceresi", image: "Resim", attdef: "Öznitelik tanımı", wipeout: "Örtü" };
const inCls = "h-[22px] w-full rounded border border-[#2F3746] bg-[#0F1217] text-[11px] outline-none";

const num = (v) => +String(v).replace(",", ".");
const EntityProps = () => {
  const sel = useStore((s) => s.selection);
  const doc = useStore((s) => s.doc);
  if (!sel.length) return <div className="px-3 py-3 text-[11px] text-[#5E6877]" data-testid="props-empty">Seçim yok. Nesne seçmek için tıklayın veya pencere çizin.</div>;
  const ents = doc.entities.filter((e) => idSet(sel).has(e.id));
  const e = ents[0];
  if (!e) return null;
  const upd = (patch) => setEntities((l) => l.map((x) => (idSet(sel).has(x.id) ? { ...x, ...patch } : x)));
  const one = ents.length === 1;
  return (
    <div className="py-1" data-testid="props-panel">
      <Row k="Tür">{one ? TYPE_TR[e.type] || e.type : `${ents.length} nesne`}</Row>
      <Row k="Katman">
        <select data-testid="props-layer" value={e.layer} onChange={(ev) => upd({ layer: ev.target.value })} className="h-[22px] w-full rounded border border-[#2F3746] bg-[#0F1217] text-[11px] outline-none">
          {doc.layers.map((l) => <option key={l.name}>{l.name}</option>)}
        </select>
      </Row>
      <Row k="Renk">
        <div className="flex items-center gap-1.5">
          <input type="color" data-testid="props-color" value={e.color && e.color !== "BYLAYER" ? e.color : doc.layers.find((l) => l.name === e.layer)?.color || "#ffffff"} onChange={(ev) => upd({ color: ev.target.value })} className="h-5 w-7 cursor-pointer border-0 bg-transparent" />
          <button onClick={() => upd({ color: "BYLAYER" })} className="text-[10px] text-[#8C97A7] hover:text-[#00E5FF]" data-testid="props-color-bylayer">KatmanaGöre</button>
        </div>
      </Row>
      <Row k="Çizgi tipi">
        <select data-testid="props-ltype" value={e.ltype || "BYLAYER"} onChange={(ev) => upd({ ltype: ev.target.value === "BYLAYER" ? undefined : ev.target.value })} className={inCls}>
          {["BYLAYER", ...ltypesOf(doc)].map((l) => <option key={l} value={l}>{l === "BYLAYER" ? "KatmanaGöre" : l}</option>)}
        </select>
      </Row>
      <Row k="Kalınlık">
        <select data-testid="props-lw" value={e.lw || 0} onChange={(ev) => upd({ lw: +ev.target.value || undefined })} className={inCls}>
          {[0, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2].map((w) => <option key={w} value={w}>{w ? `${w} mm` : "KatmanaGöre"}</option>)}
        </select>
      </Row>
      <Row k="Çizgi tipi ölç."><NumIn testid="props-lts" value={e.lts || 1} onChange={(v) => upd({ lts: num(v) > 0 && num(v) !== 1 ? num(v) : undefined })} /></Row>
      <Row k="Saydamlık %"><NumIn testid="props-tr" value={e.tr || 0} onChange={(v) => upd({ tr: Math.max(0, Math.min(90, num(v) || 0)) || undefined })} /></Row>
      {one && ["dim", "leader"].includes(e.type) && <Row k="Ölçü stili"><select data-testid="props-ds" value={e.ds || ""} onChange={(ev) => upd(ev.target.value ? { ds: ev.target.value, th: undefined } : { ds: undefined, th: doc.settings.dimtxt })} className={inCls}>{["", ...Object.keys(doc.dimstyles || {})].map((n) => <option key={n} value={n}>{n || "Standart"}</option>)}</select></Row>}
      {one && e.type === "text" && <Row k="Yazı stili"><select data-testid="props-st" value={e.st || ""} onChange={(ev) => upd({ st: ev.target.value || undefined })} className={inCls}>{["", ...Object.keys(doc.styles || {})].map((n) => <option key={n} value={n}>{n || "Standart"}</option>)}</select></Row>}
      {one && e.type === "viewport" && <>
        <Row k="Ölçek 1:"><NumIn testid="props-vpscale" value={1 / e.scale} onChange={(v) => num(v) > 0 && !e.locked && upd({ scale: 1 / num(v), auto: false })} /></Row>
        <Row k="Kilitli"><input type="checkbox" data-testid="props-vplock" checked={!!e.locked} onChange={(ev) => upd({ locked: ev.target.checked || undefined, auto: false })} /></Row>
        <Row k="Açık"><input type="checkbox" checked={e.on !== false} onChange={(ev) => upd({ on: ev.target.checked ? undefined : false, auto: false })} /></Row>
        <Row k="Donuk katman">{(e.frozen || []).join(", ") || "yok"}</Row>
      </>}
      {one && e.type === "insert" && <Row k="Blok">{e.name}{doc.blocks[e.name]?.xref ? " (dış referans)" : ""}</Row>}
      {one && e.type === "insert" && (doc.blocks[e.name]?.dyn || []).map((q) => {
        const v = valueOf(e, q), set = (x) => setEntities((l) => l.map((o) => (o.id === e.id ? setDyn(o, q, x) : o)));
        return <Row key={q.name} k={q.name}>{q.k === "vis" || q.list ? <select data-testid={`props-dyn-${q.name}`} value={v} onChange={(ev) => set(q.list ? +ev.target.value : ev.target.value)} className={inCls}>{(q.list ? [...new Set([v, ...q.list])] : q.states.map((s) => s.n)).map((n) => <option key={n} value={n}>{n}</option>)}</select>
          : q.k === "flip" ? <input type="checkbox" data-testid={`props-dyn-${q.name}`} checked={v} onChange={(ev) => set(ev.target.checked)} /> : <NumIn testid={`props-dyn-${q.name}`} value={v} onChange={(x) => !isNaN(num(x)) && set(num(x))} />}</Row>;
      })}
      {one && e.type === "insert" && Object.entries(e.attrs || {}).map(([k, v]) => <Row key={k} k={k}><NumIn testid={`props-attr-${k}`} value={v} onChange={(x) => upd({ attrs: { ...e.attrs, [k]: x } })} /></Row>)}
      {one && e.type === "dim" && <Row k="Ölçü değeri"><NumIn testid="props-value" value={shownValue(e)} onChange={(v) => applyValue(e, v)} /></Row>}
      {one && ["line", "polyline", "ellipse", "spline", "insert", "image"].includes(e.type) && sizesOf(e).slice(0, 12).map((d, i) => <Row key={i} k={d.box ? (d.rotated === "h" ? "Genişlik" : "Yükseklik") : d.kind === "radius" ? `Yarıçap ${i + 1}` : e.type === "line" ? "Uzunluk" : e.type === "ellipse" ? `Eksen ${i + 1}` : `Kenar ${i + 1}`}><NumIn testid={`props-size-${i}`} value={measured(d)} onChange={(v) => applyValue(d, v)} /></Row>)}
      {one && (ENT_FIELDS[e.type] || []).map(([k, label]) => (
        <Row key={k} k={label}><NumIn testid={`props-${k}`} value={k === "tol" ? tolText(e.tol) : k === "angle" ? +(((e.angle || 0) * 180) / Math.PI).toFixed(3) : e[k] ?? ""} onChange={(v) => {
          if (k === "r") return applyValue({ ...sizesOf(e)[0], kind: "radius" }, v);
          if (k === "tol") { const tol = parseTol(v); if (tol === undefined) return log(`Tolerans anlaşılamadı: "${v}". Örnekler: H7, H7!, ±0,1, +0,2/-0,1, lim +0,2/-0,1, [], ()`, "err"); return upd({ tol: tol || undefined }); }
          if (k === "angle") return upd({ angle: ((+v || 0) * Math.PI) / 180 });
          if (k === "pattern" && !HATCH_NAMES.includes(v.toUpperCase())) return log(`Desenler: ${HATCH_NAMES.join(", ")}`, "err");
          if (k === "pattern") return upd({ pattern: v.toUpperCase() });
          if (k === "prec") return upd({ prec: v === "" ? undefined : Math.max(0, Math.min(6, Math.round(+v) || 0)) });
          upd({ [k]: ["text", "pattern", "pre", "suf"].includes(k) ? v : num(v) || e[k] });
        }} /></Row>
      ))}
      {one && (e.type === "circle" || e.type === "arc") && <Row k="Merkez">{fmt(e.c[0], 3)}, {fmt(e.c[1], 3)}</Row>}
      {one && e.par && <Row k="Formül"><NumIn testid="props-par" value={`${e.par.name}=${e.par.expr}`} onChange={(v) => applyValue(e, v)} /></Row>}
      {one && (doc.cons || []).filter((o) => o.a.some((r) => r[0] === e.id)).slice(0, 30).map((o) => (
        <Row key={o.id} k="Kısıt"><div className="flex items-center justify-between"><button data-testid={`props-con-${o.k}`} title="Çizimde göster" onClick={() => setState({ conSel: o.id })} className="hover:text-[#00E5FF]">{KINDS[o.conc ? "conc" : o.k].l}</button><button data-testid={`props-con-drop-${o.k}`} title="Kısıtı sil" onClick={() => dropCon(o.id)} className="text-[#8C97A7] hover:text-[#FF6B6B]"><Icon name="Trash2" size={12} /></button></div></Row>
      ))}
      {one && isClosed(e) && <Row k="Alan">{fmt(entArea(e), 3)} mm²</Row>}
      {one && ["polyline", "spline", "circle", "arc", "ellipse"].includes(e.type) && <Row k="Uzunluk">{fmt(entLength(e), 3)}</Row>}
    </div>
  );
};

const FeatureProps = ({ f }) => {
  const bodies = useStore((s) => s.bodies);
  const errors = useStore((s) => s.buildErrors);
  const features = useStore((s) => s.doc.features);
  const body = bodies.find((b) => b.id === (f.params.target || f.id));
  const err = errors.find((x) => x.id === f.id);
  const upd = (k, v) => setFeatures((l) => l.map((x) => (x.id === f.id ? { ...x, params: { ...x.params, [k]: isNaN(+v) || v === "" ? v : +v } } : x)));
  return (
    <div className="py-1" data-testid="feature-props">
      <Row k="Ad"><NumIn testid="feature-name-input" value={f.name} onChange={(v) => setFeatures((l) => l.map((x) => (x.id === f.id ? { ...x, name: v } : x)))} /></Row>
      <Row k="Tür">{FEATURES[f.type]?.label}</Row>
      {f.params.target && <Row k="Hedef">{features.find((x) => x.id === f.params.target)?.name}</Row>}
      {f.params.tools && <Row k="Araçlar">{f.params.tools.map((t) => features.find((x) => x.id === t)?.name).join(", ")}</Row>}
      {f.params.profiles && <Row k="Profil">{f.params.profiles.length} kapalı profil</Row>}
      {f.params.format && <Row k="Biçim">{f.params.format}{f.params.triangles ? ` · ${f.params.triangles} üçgen` : ""}</Row>}
      {paramsOf(f.type).map(([k, label, def]) => (
        <Row key={k} k={label}><NumIn testid={`feature-param-${k}`} value={f.params[k] ?? def} onChange={(v) => upd(k, v)} /></Row>
      ))}
      {err && <div className="mx-3 my-1 rounded border border-[#FF6B6B]/40 bg-[#FF6B6B]/10 px-2 py-1 text-[11px] text-[#FF8A8A]" data-testid="feature-error">{err.message}</div>}
      {body && (
        <div className="mt-1 border-t border-[#2B3240] pt-1" data-testid="body-info">
          <Row k="Hacim">{fmt(body.volume, 2)} mm³</Row>
          <Row k="Yüzey alanı">{fmt(body.area, 2)} mm²</Row>
          <Row k="Boyutlar">{fmt(body.bbox[3] - body.bbox[0], 2)} × {fmt(body.bbox[4] - body.bbox[1], 2)} × {fmt(body.bbox[5] - body.bbox[2], 2)}</Row>
          <Row k="Geometri">{body.solid ? "Katı (B-rep)" : "Yüzey/kabuk"}</Row>
        </div>
      )}
    </div>
  );
};

const ModelTree = () => {
  const features = useStore((s) => s.doc.features);
  const sel = useStore((s) => s.selectedFeature);
  const errors = useStore((s) => s.buildErrors);
  const prompt = useStore((s) => s.prompt);
  const click = (f) => {
    if (prompt?.kind === "body") return respond({ type: "body", id: f.params.target || f.id });
    setState({ selectedFeature: f.id, selectedBody: f.params.target || f.id, mode: "3d" });
  };
  if (!features.length) return <div className="px-3 py-3 text-[11px] text-[#5E6877]" data-testid="tree-empty">Henüz özellik yok. 3B sekmesinden kutu ekleyin veya 2B profili EXTRUDE edin.</div>;
  return (
    <div className="py-1" data-testid="model-tree">
      {features.map((f, i) => (
        <div key={f.id} data-testid={`tree-item-${i}`} onClick={() => click(f)}
          className={`group flex cursor-pointer items-center gap-2 px-3 py-[3px] text-[11.5px] transition-colors ${sel === f.id ? "bg-[#00E5FF]/15 text-white" : "text-[#C9D1D9] hover:bg-[#232936]"} ${f.suppressed ? "opacity-45" : ""}`}>
          <span className="w-4 font-mono text-[10px] text-[#5E6877]">{i + 1}</span>
          <Icon name={FEATURES[f.type]?.modifier ? "Wrench" : f.type === "mesh" ? "Triangle" : "Box"} size={13} className={errors.find((e) => e.id === f.id) ? "text-[#FF6B6B]" : "text-[#64D2FF]"} />
          <span className="flex-1 truncate">{f.name}</span>
          <button title="Bastır / etkinleştir" data-testid={`tree-suppress-${i}`} onClick={(e) => { e.stopPropagation(); setFeatures((l) => l.map((x) => (x.id === f.id ? { ...x, suppressed: !x.suppressed } : x))); }} className="opacity-0 transition-opacity hover:text-[#FFB300] group-hover:opacity-100">
            <Icon name={f.suppressed ? "EyeOff" : "Eye"} size={13} />
          </button>
          <button title="Sil" data-testid={`tree-delete-${i}`} onClick={(e) => { e.stopPropagation(); commit((d) => ({ ...d, features: d.features.filter((x) => x.id !== f.id && x.params.target !== f.id) })); setState({ selectedFeature: null }); }} className="opacity-0 transition-opacity hover:text-[#FF6B6B] group-hover:opacity-100">
            <Icon name="Trash2" size={13} />
          </button>
        </div>
      ))}
    </div>
  );
};

const LayersQuick = () => {
  const doc = useStore((s) => s.doc);
  const upd = (name, patch) => setState((s) => ({ doc: { ...s.doc, layers: s.doc.layers.map((l) => (l.name === name ? { ...l, ...patch } : l)) } }));
  return (
    <div className="py-1" data-testid="layers-quick">
      {doc.layers.map((l) => (
        <div key={l.name} className={`flex items-center gap-2 px-3 py-[3px] text-[11.5px] ${doc.currentLayer === l.name ? "text-[#00E5FF]" : "text-[#C9D1D9]"}`}>
          <button onClick={() => upd(l.name, { on: !l.on })} data-testid={`layer-quick-on-${l.name}`} className={l.on ? "text-[#FFD60A]" : "text-[#5E6877]"}><Icon name={l.on ? "Lightbulb" : "LightbulbOff"} size={13} /></button>
          <button title="Dondur / çöz" onClick={() => l.name !== doc.currentLayer && upd(l.name, { frozen: !l.frozen })} className={l.frozen ? "text-[#64D2FF]" : "text-[#3E485C]"}><Icon name="Snowflake" size={13} /></button>
          <button onClick={() => upd(l.name, { locked: !l.locked })} className={l.locked ? "text-[#FF9F0A]" : "text-[#5E6877]"}><Icon name={l.locked ? "Lock" : "LockOpen"} size={13} /></button>
          <span className="h-3 w-3 rounded-sm border border-[#3E485C]" style={{ background: l.color }} />
          <button className="flex-1 truncate text-left" onClick={() => setState((s) => ({ doc: { ...s.doc, currentLayer: l.name } }))}>{l.name}</button>
          <span className="font-mono text-[10px] text-[#5E6877]">{layerCounts(doc.entities).get(l.name) || 0}</span>
        </div>
      ))}
    </div>
  );
};

export const RightPanel = () => {
  const mode = useStore((s) => s.mode);
  const selF = useStore((s) => s.selectedFeature);
  const features = useStore((s) => s.doc.features);
  const [collapsed, setCollapsed] = useState(false);
  const f = features.find((x) => x.id === selF);
  if (collapsed) return <button onClick={() => setCollapsed(false)} data-testid="right-panel-expand" className="w-[22px] border-l border-[#2B3240] bg-[#1A1E27] text-[#8C97A7] hover:text-[#00E5FF]"><Icon name="ChevronLeft" size={14} /></button>;
  return (
    <div className="z-10 flex w-[300px] flex-col overflow-hidden border-l border-[#2B3240] bg-[#1A1E27] text-[#D1D7E0]" data-testid="right-panel">
      <div className="flex items-center justify-between border-b border-[#2B3240] px-3 py-1.5">
        <span className="text-[11px] font-semibold text-[#E6EDF3]">Özellikler</span>
        <button onClick={() => setCollapsed(true)} className="text-[#5E6877] hover:text-white" data-testid="right-panel-collapse"><Icon name="ChevronRight" size={14} /></button>
      </div>
      <div className="flex-1 overflow-y-auto">
        {mode === "3d" && f ? <><H>Özellik: {f.name}</H><FeatureProps f={f} /></> : <><H>Seçili nesne</H><EntityProps /></>}
        <H>Model Ağacı ({features.length})</H>
        <ModelTree />
        <H>Katmanlar</H>
        <LayersQuick />
      </div>
    </div>
  );
};

export { getState };
