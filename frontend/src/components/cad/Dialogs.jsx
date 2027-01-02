import { MANUALS, openManual } from "../../cad/manual";
import { ExportDialog } from "@/components/cad/ExportDialog";
import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { LangDialog } from "./LangDialog";
import { ReportDialog } from "./ReportDialog";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { layerCounts } from "@/cad/lookup";
import { useStore, setState, getState, commit, resetDoc, log, runtime, newTab, untouched } from "@/cad/store";
import { namedLayer } from "@/cad/madeby";
import { API, authHeaders, saveCloud } from "@/cad/io";
import { commandNames } from "@/cad/engine";
import { ltypeLabel, ltypesOf, drawEntity, makeView } from "@/cad/render2d";
import { TextDialog, StyleDialog, DimStyleDialog, HatchDialog, SettingsDialog, QSelectDialog, AttrDialog } from "./DraftDialogs";
import { activeLayout, layoutSheet, layoutsOf } from "@/cad/spaces";
import { hasViews, offSheet, sheetFit } from "@/cad/views";
import { setSheet } from "@/cad/store";
import { entBox } from "@/cad/geom";
import { plot, renderSheet } from "@/cad/plot";
import { PAPERS, SCALES, scaleLabel, fitScale, placement } from "@/cad/sheet";
import { FORMS, formOf, fromForm } from "@/cad/symbols";
import { DrawingDialog } from "./DrawingDialog";
import { PartDrawingsDialog } from "./PartDrawingsDialog";
import { SymbolPreview } from "./SymbolPreview";
import { GuessDialog } from "./GuessDialog";
import { GenTolDialog } from "./GenTolDialog";
import { takeOff } from "@/cad/commandsCallout";
import { LogoPick, useLogo } from "./LogoPick";
import { TitleBlockEditor } from "./TitleBlockEditor";
import { fieldsOf, keepTemplate, template } from "@/cad/titleblock";
import { sizeText, valueOf } from "@/cad/sheettpl";
import { SheetPick } from "./SheetPick";
import { facts, given } from "@/cad/modeldata";
import { materialNames } from "@/cad/materials";
import { loaded } from "@/cad/pictures";
import { SheetSetDialog } from "./SheetSetDialog";
import { ParamDialog } from "./ParamDialog";
import { MaterialDialog, StudyDialog } from "./SimDialogs";
import { ConfigDialog } from "./ConfigDialog";
import { GridDialog } from "./GridDialog";
import { SectionDialog } from "./SectionDialog";
import { LookDialog } from "./LookDialog";
import { CostDialog } from "./CostDialog";
import { MachineDialog } from "./MachineDialog";
import { ProjectsGallery } from "./ProjectsGallery";
import { StartDialog } from "./StartDialog";
import { ProfileDialog } from "./ProfileDialog";
import { CamDialog } from "./CamDialogs";
import { placeSymbol } from "@/cad/commandsIso";
import { placePmi } from "@/cad/commandsPmi";
import { setEntities } from "@/cad/store";
import { Icon } from "./Icon";
import { Logo } from "./Logo";
import { lang, locale, tr } from "@/i18n";

const DLG = "border border-[#2F3746] bg-[#1A1E27] text-[#D1D7E0] sm:rounded-md";
const close = () => setState({ dialog: null });

const LayerDialog = () => {
  const doc = useStore((s) => s.doc);
  const [name, setName] = useState("");
  const upd = (n, patch) => setState((s) => ({ doc: { ...s.doc, layers: s.doc.layers.map((l) => (l.name === n ? { ...l, ...patch } : l)) } }));
  const setDoc = (patch) => setState((s) => ({ doc: { ...s.doc, ...patch } }));
  const addLayer = () => {
    const n = name.trim() || `Katman${doc.layers.length}`;
    if (doc.layers.some((l) => l.name === n)) return;
    setDoc({ layers: [...doc.layers, { name: n, color: "#ffffff", ltype: "Continuous", on: true, locked: false }], currentLayer: n });
    setName("");
  };
  const every = (d, f) => ({ entities: f(d.entities), ...(d.model ? { model: f(d.model) } : {}), ...(d.layouts ? { layouts: d.layouts.map((x) => (x.entities ? { ...x, entities: f(x.entities) } : x)) } : {}), blocks: Object.fromEntries(Object.entries(d.blocks).map(([k, b]) => [k, { ...b, entities: f(b.entities) }])) });
  const rename = (a, b) => {
    if (!b || a === b) return;
    if (doc.layers.some((l) => l.name === b)) return log(`"${b}" katmanı zaten var`, "err");
    setState((s) => ({ doc: { ...s.doc, ...every(s.doc, (l) => l.map((e) => (e.layer === a ? { ...e, layer: b } : e))), layers: s.doc.layers.map((l) => (l.name === a ? { ...l, name: b } : l)), currentLayer: s.doc.currentLayer === a ? b : s.doc.currentLayer }, dirty: true }));
  };
  const del = (n) => {
    let used = false; every(doc, (l) => { used = used || l.some((e) => e.layer === n); return l; });
    if (n === "0" || used) return log("0 katmanı veya nesne içeren katmanlar silinemez", "err");
    setDoc({ layers: doc.layers.filter((l) => l.name !== n), currentLayer: doc.currentLayer === n ? "0" : doc.currentLayer });
  };
  const S = doc.settings;
  const setS = (k, v) => setDoc({ settings: { ...S, [k]: +v || S[k] } });
  return (
    <DialogContent className={`${DLG} max-h-[92vh] max-w-[940px] overflow-y-auto`} data-testid="katman-yoneticisi-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Katman Özellikleri Yöneticisi</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Geçerli katman: <span translate={namedLayer(doc.currentLayer)}>{doc.currentLayer}</span></DialogDescription></DialogHeader>
      <div className="overflow-hidden rounded border border-[#2F3746]">
        <table className="w-full text-[11.5px]">
          <thead className="bg-[#151820] text-[10.5px] uppercase tracking-wider text-[#6B7585]">
            <tr>{["", "Ad", "Görünür", "Dondur", "Kilit", "Yazdır", "Renk", "Çizgi tipi", "Kalınlık", "Saydam %", "Nesne", ""].map((h, i) => <th key={i} className="px-2 py-1.5 text-left font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {doc.layers.map((l) => (
              <tr key={l.name} className="border-t border-[#262C38] hover:bg-[#202632]" data-testid={`layer-row-${l.name}`}>
                <td className="px-2"><button onClick={() => setDoc({ currentLayer: l.name })} data-testid={`layer-current-${l.name}`} className={doc.currentLayer === l.name ? "text-[#00E676]" : "text-[#3E485C] hover:text-[#00E676]"}><Icon name="Check" size={14} /></button></td>
                <td className="px-2 py-1">{l.name === "0" ? "0" : <input data-testid={`layer-name-${l.name}`} defaultValue={l.name} onBlur={(e) => rename(l.name, e.target.value.trim())} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className="w-32 rounded border border-transparent bg-transparent px-1 hover:border-[#2F3746] focus:border-[#00E5FF] focus:outline-none" />}</td>
                <td className="px-2"><button data-testid={`layer-on-${l.name}`} onClick={() => upd(l.name, { on: !l.on })} className={l.on ? "text-[#FFD60A]" : "text-[#5E6877]"}><Icon name={l.on ? "Lightbulb" : "LightbulbOff"} size={14} /></button></td>
                <td className="px-2"><button data-testid={`layer-freeze-${l.name}`} disabled={l.name === doc.currentLayer} onClick={() => upd(l.name, { frozen: !l.frozen })} className={l.frozen ? "text-[#64D2FF]" : "text-[#5E6877] disabled:opacity-30"}><Icon name="Snowflake" size={14} /></button></td>
                <td className="px-2"><button data-testid={`layer-lock-${l.name}`} onClick={() => upd(l.name, { locked: !l.locked })} className={l.locked ? "text-[#FF9F0A]" : "text-[#5E6877]"}><Icon name={l.locked ? "Lock" : "LockOpen"} size={14} /></button></td>
                <td className="px-2"><button data-testid={`layer-plot-${l.name}`} onClick={() => upd(l.name, { plot: l.plot === false })} className={l.plot === false ? "text-[#FF6B6B]" : "text-[#5E6877]"}><Icon name="Printer" size={14} /></button></td>
                <td className="px-2"><input type="color" data-testid={`layer-color-${l.name}`} value={l.color} onChange={(e) => upd(l.name, { color: e.target.value })} className="h-5 w-8 cursor-pointer border-0 bg-transparent" /></td>
                <td className="px-2"><select value={l.ltype} data-testid={`layer-ltype-${l.name}`} onChange={(e) => upd(l.name, { ltype: e.target.value })} className="rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{ltypesOf(doc).map((t) => <option key={t} value={t}>{ltypeLabel(t)}</option>)}</select></td>
                <td className="px-2"><select value={l.lw || 0} data-testid={`layer-lw-${l.name}`} onChange={(e) => upd(l.name, { lw: +e.target.value })} className="rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{[0, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2].map((w) => <option key={w} value={w}>{w ? `${w} mm` : "Varsayılan"}</option>)}</select></td>
                <td className="px-2"><input data-testid={`layer-tr-${l.name}`} defaultValue={l.tr || 0} onBlur={(e) => upd(l.name, { tr: Math.max(0, Math.min(90, +e.target.value || 0)) || undefined })} className="w-10 rounded border border-[#2F3746] bg-[#0F1217] px-1 text-[11px]" /></td>
                <td className="px-2 font-mono text-[#8C97A7]">{layerCounts(doc.entities).get(l.name) || 0}</td>
                <td className="px-2"><button onClick={() => del(l.name)} data-testid={`layer-delete-${l.name}`} className="text-[#5E6877] hover:text-[#FF6B6B]"><Icon name="Trash2" size={13} /></button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <div className="flex items-center gap-2">
        <input data-testid="layer-new-name" value={name} onChange={(e) => setName(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addLayer()} placeholder="Yeni katman adı" className="h-7 flex-1 rounded border border-[#2F3746] bg-[#0F1217] px-2 text-[12px] outline-none focus:border-[#00E5FF]" />
        <button data-testid="layer-add-button" onClick={addLayer} className="h-7 rounded bg-[#00E5FF] px-3 text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">Katman Ekle</button>
      </div>
      <div className="grid grid-cols-4 gap-3 border-t border-[#2F3746] pt-3 text-[11px]">
        {[["dimtxt", "Ölçü metni yüksekliği"], ["textH", "Metin yüksekliği"], ["hatchScale", "Tarama aralığı"], ["chamferD", "Pah mesafesi"]].map(([k, l]) => (
          <label key={k} className="flex flex-col gap-1 text-[#8C97A7]">{l}
            <input data-testid={`setting-${k}`} defaultValue={S[k]} onBlur={(e) => setS(k, e.target.value)} className="h-7 rounded border border-[#2F3746] bg-[#0F1217] px-2 font-mono text-[#E6EDF3] outline-none focus:border-[#00E5FF]" />
          </label>
        ))}
      </div>
    </DialogContent>
  );
};

const ProjectsDialog = () => {
  const [items, setItems] = useState(null);
  const [err, setErr] = useState(null);
  const [name, setName] = useState(getState().doc.name);
  const signedIn = runtime.signedIn;
  const load = async () => {
    try { setItems((await axios.get(`${API}/projects`, { headers: await authHeaders() })).data); }
    catch (e) { setErr(e.response?.status === 401 ? "Oturum süresi doldu, yeniden giriş yapın." : e.message); }
  };
  useEffect(() => { if (signedIn) load(); }, [signedIn]);
  const open = async (p) => {
    const r = await axios.get(`${API}/projects/${p.id}`, { headers: await authHeaders() });
    if (!untouched()) newTab();
    resetDoc({ ...r.data.doc, name: r.data.name, cloudId: r.data.id });
    setState({ dialog: null, zoomFit2d: Date.now(), zoomFit3d: Date.now() });
    log(`"${r.data.name}" buluttan açıldı`, "result");
  };
  const remove = async (p) => {
    if (!window.confirm(tr(`"${p.name}" silinsin mi?`))) return;
    await axios.delete(`${API}/projects/${p.id}`, { headers: await authHeaders() });
    if (getState().doc.cloudId === p.id) setState((s) => ({ doc: { ...s.doc, cloudId: null } }));
    load();
  };
  const save = async (asNew) => {
    if (asNew) setState((s) => ({ doc: { ...s.doc, cloudId: null } }));
    try { await saveCloud(name.trim() || "Çizim"); load(); } catch (e) { setErr(e.message); }
  };
  return (
    <DialogContent className={`${DLG} max-w-[680px]`} data-testid="projelerim-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Projelerim</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Bulut projeleriniz yalnızca size görünür.</DialogDescription></DialogHeader>
      <button data-testid="projects-gallery" onClick={() => setState({ dialog: "gallery" })} className="flex items-center gap-2 rounded border border-[#2F3746] bg-[#151820] px-3 py-2 text-left text-[12px] hover:border-[#00E5FF]"><Icon name="LayoutGrid" size={16} className="text-[#64D2FF]" /><span><span className="text-[#E6EDF3]">Makine projeleri</span><span className="ml-2 text-[11px] text-[#8C97A7]">Mengene, vinçler, dişli ve kayış tahrikleri, kaplinler: hesaptan tasarım ve teknik resim</span></span></button>
      {!signedIn ? (
        <div className="rounded border border-[#2F3746] bg-[#151820] p-4 text-[12px]" data-testid="projects-signin-required">
          {runtime.authEnabled ? <>Projeleri buluta kaydetmek için sağ üstten <b className="text-[#00E5FF]">Google ile giriş</b> yapın. Giriş yapmadan da çalışabilirsiniz: </> : <>Bu kurulumda bulut kaydı açık değil. </>}Dosya → Farklı Kaydet ile .cadrun dosyası kaydedilir. Kaydedilmemiş çalışma program kapanırsa kurtarılmak üzere saklanır.
        </div>
      ) : (
        <>
          <div className="flex items-center gap-2">
            <input data-testid="project-name-input" value={name} onChange={(e) => setName(e.target.value)} className="h-7 flex-1 rounded border border-[#2F3746] bg-[#0F1217] px-2 text-[12px] outline-none focus:border-[#00E5FF]" />
            <button data-testid="project-save-button" onClick={() => save(false)} className="h-7 rounded bg-[#00E5FF] px-3 text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">{getState().doc.cloudId ? "Güncelle" : "Kaydet"}</button>
            {getState().doc.cloudId && <button data-testid="project-save-new-button" onClick={() => save(true)} className="h-7 rounded border border-[#3E485C] px-3 text-[12px] hover:border-[#00E5FF]">Yeni olarak kaydet</button>}
          </div>
          {err && <div className="text-[11px] text-[#FF6B6B]" data-testid="projects-error">{err}</div>}
          <div className="max-h-[340px] overflow-y-auto rounded border border-[#2F3746]" data-testid="projects-list">
            {items === null ? <div className="p-4 text-[12px] text-[#8C97A7]">Yükleniyor…</div> : !items.length ? <div className="p-4 text-[12px] text-[#8C97A7]" data-testid="projects-empty">Henüz kayıtlı proje yok.</div> : items.map((p) => (
              <div key={p.id} className="flex items-center gap-3 border-b border-[#262C38] px-3 py-2 text-[12px] hover:bg-[#202632]" data-testid={`project-row-${p.id}`}>
                <Icon name="FileBox" size={16} className="text-[#64D2FF]" />
                <div className="flex-1"><div className="text-[#E6EDF3]" translate="no">{p.name}</div><div className="font-mono text-[10px] text-[#6B7585]">{new Date(p.updated_at).toLocaleString(locale())}</div></div>
                <button data-testid={`project-open-${p.id}`} onClick={() => open(p)} className="rounded border border-[#3E485C] px-2 py-0.5 text-[11px] hover:border-[#00E5FF] hover:text-[#00E5FF]">Aç</button>
                <button data-testid={`project-delete-${p.id}`} onClick={() => remove(p)} className="text-[#5E6877] hover:text-[#FF6B6B]"><Icon name="Trash2" size={14} /></button>
              </div>
            ))}
          </div>
        </>
      )}
    </DialogContent>
  );
};

const inputCls = "h-7 w-full rounded border border-[#2F3746] bg-[#0F1217] px-2 text-[11.5px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]";
const PlotDialog = () => {
  const doc = useStore((s) => s.doc), bodies = useStore((s) => s.bodies), direct = useStore((s) => s.titleEdit), [editing, setEditing] = useState(() => !!direct && !layoutSheet(doc, activeLayout(doc) || layoutsOf(doc)[0]).tpl);
  useEffect(() => () => setState({ titleEdit: false }), []);
  const cv = useRef(null);
  const layout = activeLayout(doc) || layoutsOf(doc)[0], first = layout.id === layoutsOf(doc)[0].id, own = first ? doc.sheet : { ...doc.sheet, ...layout.sheet }, sheet = layoutSheet(doc, layout);
  // the proposed scale is fixed with the first change
  const upd = (patch) => setSheet({ ...(own?.scale ? {} : { scale: sheet.scale }), ...patch });
  // Opening the dialog fixes the proposed scale and issue date, so the model view sizes its annotations accordingly.
  useEffect(() => { if (!own?.scale) { const d = new Date(), mine = Object.fromEntries(["owner", "company", "logo", "tb", "dept", "creator", "approver", "tol"].map((k) => [k, template()[k]]).filter(([k, v]) => v && own?.[k] == null)); upd({ ...mine, date: own?.date || `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = cv.current;
      if (!live || !c) return;
      const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, ctx = c.getContext("2d");
      c.width = w * r; c.height = h * r; ctx.scale(r, r);
      renderSheet(ctx, w, h, doc, layoutSheet(doc, layout), layout);
    };
    draw(); if (sheet.logo) loaded([sheet.logo.src]).then(draw); document.fonts.load("10px osifont").then(draw);
    return () => { live = false; };
  }, [doc, layout, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const now = facts(doc, bodies), behind = Object.keys(now).some((k) => (sheet[k] ?? "") !== now[k]);
  const setMaterial = (material) => { const mats = given(doc, bodies, material); if (mats) { commit((d) => ({ ...d, mats })); const q = facts({ ...doc, mats }, bodies); upd({ ...q, from: q, material }); } else upd({ material }); };
  const setLogo = (logo) => { upd(logo ? { logo, frame: true } : { logo }); keepTemplate({ logo }, ["logo"]); }, [askLogo, badLogo] = useLogo(setLogo);
  // a changed general tolerance holds for later sheets too
  const setField = (k, v) => { upd({ [k]: v }); if (sheet.tpl?.start?.[k]) keepTemplate({ [k]: v }, [k]); };
  const pickSheet = (tpl) => { upd({ tpl, ...(tpl ? { frame: true } : {}), ...(tpl?.projection && !views ? { projection: tpl.projection } : {}) }); keepTemplate({ tpl }, ["tpl"]); };
  const Sel = ({ k, label, options, parse = (x) => x }) => (
    <label className="flex flex-col gap-1 text-[11px] text-[#8C97A7]">{label}
      <select data-testid={`plot-${k}`} value={sheet[k]} onChange={(e) => upd({ [k]: parse(e.target.value) })} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
  const auto = !layout.entities && !doc.space ? true : (doc.space?.kind === "layout" ? doc.entities : layout.entities || []).some((e) => e.auto), views = doc.space?.kind === "layout" && hasViews(doc.entities), ok = views ? !offSheet(doc.entities, sheet) : !auto || placement(doc, sheet).fits;
  const leave = () => (direct ? setState({ dialog: null }) : setEditing(false));
  if (editing) return <DialogContent className={`${DLG} max-h-[94vh] max-w-[1000px] overflow-y-auto`} onEscapeKeyDown={(e) => { e.preventDefault(); leave(); }} onPointerDownOutside={(e) => e.preventDefault()}><TitleBlockEditor sheet={sheet} onCancel={leave} onDone={(p) => { upd({ ...p, frame: true }); leave(); }} /></DialogContent>;
  return (
    <DialogContent className={`${DLG} max-h-[94vh] max-w-[1080px] overflow-y-auto`} data-testid="plot-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Sayfa Yapısı, Antet ve Çizdir: {layout.name}</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">ISO 5457 kâğıt ve çerçeve, ISO 7200 antet, ISO 5455 ölçekler</DialogDescription></DialogHeader>
      <div className="grid grid-cols-[1fr_380px] gap-4">
        <div>
          <canvas ref={cv} className="h-[460px] w-full rounded border border-[#2F3746]" data-testid="plot-preview" />
          {!ok && <div className="mt-2 rounded border border-[#FFB300]/40 bg-[#FFB300]/10 px-2 py-1 text-[11.5px] text-[#FFB300]" data-testid="plot-warning">Çizim bu ölçekte kâğıda sığmıyor veya antetle çakışıyor.</div>}
        </div>
        <div className="space-y-3">
          <SheetPick id="plot-tpl" tpl={sheet.tpl} projection={sheet.projection} onPick={pickSheet} />
          <div className="grid grid-cols-2 gap-2">
            {sheet.tpl ? <p data-testid="plot-size" className="col-span-2 text-[11.5px] text-[#D1D7E0]">{`Kâğıt: ${sizeText(sheet.tpl)}`}</p> : <>
              {Sel({ k: "paper", label: "Kâğıt", options: [...PAPERS, ...(PAPERS.includes(sheet.paper) ? [] : [sheet.paper])].map((p) => [p, p]) })}
              {Sel({ k: "orient", label: "Yön", options: [["landscape", "Yatay"], ["portrait", "Dikey"]] })}
            </>}
            {Sel({ k: "scale", label: "Ölçek", options: SCALES.map((s) => [s, scaleLabel(s)]), parse: Number })}
            <button data-testid="plot-fit" onClick={() => upd({ scale: views ? sheetFit(doc.entities, sheet) : fitScale(doc, sheet) })} className="mt-[18px] h-7 rounded border border-[#3E485C] text-[11.5px] hover:border-[#00E5FF]">En uygun ölçek</button>
            {Sel({ k: "projection", label: "İzdüşüm", options: [[1, "Birinci açı (Avrupa)"], [3, "Üçüncü açı (ABD)"]], parse: Number })}
            <label className="mt-[22px] flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid="plot-mono" checked={sheet.mono} onChange={(e) => upd({ mono: e.target.checked })} /> Siyah beyaz bas</label>
            <label className="flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid="plot-frame" checked={sheet.frame !== false} onChange={(e) => upd({ frame: e.target.checked })} /> Çerçeve ve antet</label>
          </div>
          <div className="flex flex-wrap items-start gap-2 border-t border-[#2F3746] pt-2">
            {(!sheet.tpl || sheet.tpl.logo) && <LogoPick id="plot-logo" logo={sheet.logo} ask={askLogo} bad={badLogo} onRemove={() => setLogo(undefined)} />}
            {!sheet.tpl && <button data-testid="plot-tb" onClick={() => setEditing(true)} className="h-7 flex-1 whitespace-nowrap rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF]">Anteti düzenle</button>}
            {behind && <button data-testid="plot-facts" onClick={() => upd({ ...now, from: now })} title="Malzeme, kütle ve ölçüleri modelden yeniden al" className="h-7 rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF]">Modelden al</button>}
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5">
            <datalist id="plot-mats">{materialNames(doc).map((m) => <option key={m} value={m} />)}</datalist>
            {fieldsOf(sheet).map(([k, l]) => (
              <label key={k} className="flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">{l}
                <input data-testid={`plot-${k}`} value={own?.[k] ?? valueOf(sheet, k) ?? ""} list={k === "material" ? "plot-mats" : undefined} onChange={(e) => (k === "material" ? setMaterial(e.target.value) : setField(k, e.target.value))} className={inputCls} />
              </label>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <button data-testid="plot-pdf" onClick={() => plot("PDF")} className="h-8 flex-1 rounded bg-[#00E5FF] text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">PDF kaydet</button>
            {layoutsOf(doc).length > 1 && <button data-testid="plot-all" onClick={() => plot("PDF", true)} className="h-8 flex-1 rounded border border-[#3E485C] text-[12px] hover:border-[#00E5FF]">Tüm paftalar tek PDF</button>}
            <button data-testid="plot-png" onClick={() => plot("PNG")} className="h-8 flex-1 rounded border border-[#3E485C] text-[12px] hover:border-[#00E5FF]">PNG kaydet</button>
          </div>
        </div>
      </div>
    </DialogContent>
  );
};

const SymbolDialog = () => {
  const { symKind: kind, symId, sym3d, symGt } = getState(), at = sym3d ? null : symGt ?? null, F = FORMS[kind];
  const [form, setForm] = useState(() => { const own = (sym3d ? getState().doc.pmi || [] : getState().doc.entities).find((x) => x.id === symId), e = at == null ? own : own?.gt?.[at]; return { ...F.init, ...sym3d, ...(e ? e.form || (e.rows && formOf(e)) || Object.fromEntries(F.fields.map(([k]) => [k, e[k]])) : {}) }; });
  const built = fromForm(kind, form), set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const sym = useMemo(() => { const b = fromForm(kind, form); return b.error ? null : { kind, ...b }; }, [kind, form]);
  const ok = () => {
    if (!sym) return;
    if (sym3d) return placePmi(sym, symId);
    if (!symId) return placeSymbol(sym);
    const { kind: _, ...own } = sym; setEntities((l) => l.map((e) => (e.id !== symId ? e : at == null ? { ...e, ...sym } : { ...e, gt: e.gt.map((g, i) => (i === at ? { ...g, ...own } : g)) })));
    close();
  };
  const grid = { 1: "grid-cols-1", 2: "grid-cols-2", 5: "grid-cols-[1.5fr_1fr_1fr_1.5fr_1.3fr]" }[F.cols];
  return (
    <DialogContent className={`${DLG} ${F.cols === 5 ? "max-w-[860px]" : "max-w-[460px]"}`} data-testid="symbol-modal" onKeyDown={(e) => e.key === "Enter" && e.target.tagName === "INPUT" && ok()}>
      <DialogHeader><DialogTitle className="text-[14px] text-white">{F.title}</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">{symId ? "Değerleri değiştirip kaydedin." : `Değerleri girin, sonra ${sym3d ? "modelde" : "çizimde"} yerini gösterin.`}</DialogDescription></DialogHeader>
      <SymbolPreview sym={sym} />
      <div className={`grid gap-2 ${grid}`}>
        {F.fields.filter(([k]) => !(sym3d && k === "datum")).map(([k, label, type, options]) => (
          <label key={k} className={`flex gap-1 text-[11px] text-[#8C97A7] ${type === "check" ? "items-center pt-4" : "flex-col"}`}>
            {type === "check" && <input type="checkbox" data-testid={`sym-${k}`} checked={!!form[k]} onChange={(e) => set(k, e.target.checked)} />}
            {label}
            {type === "select" && <select data-testid={`sym-${k}`} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
            {type === "text" && <input data-testid={`sym-${k}`} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} className={inputCls} />}
          </label>
        ))}
      </div>
      {built.error && <div className="text-[11.5px] text-[#FFB300]" data-testid="sym-error">{built.error}</div>}
      {at != null && (
        <div className="flex gap-2">
          <button data-testid="sym-takeoff" onClick={() => { takeOff(symId, at); close(); }} className="h-8 flex-1 rounded border border-[#3E485C] text-[12px] hover:border-[#00E5FF]">Ölçüden ayır</button>
          <button data-testid="sym-drop" onClick={() => { setEntities((l) => l.map((e) => { if (e.id !== symId) return e; const gt = e.gt.filter((_, i) => i !== at), { gt: _, ...bare } = e; return gt.length ? { ...e, gt } : bare; })); close(); }} className="h-8 flex-1 rounded border border-[#3E485C] text-[12px] hover:border-[#00E5FF]">Çerçeveyi sil</button>
        </div>
      )}
      <button data-testid="sym-ok" disabled={!sym} onClick={ok} className="h-8 rounded bg-[#00E5FF] text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff] disabled:opacity-40">{symId ? "Kaydet" : sym3d ? "Modele yerleştir" : "Çizime yerleştir"}</button>
    </DialogContent>
  );
};

const HELP = [
  ["Çiz", "LINE (L), PLINE (PL: yay, genişlik), CIRCLE (C: 2P, 3P, TTR, 3 teğet), ARC (A), RECTANG (REC: pah, kavis, döndür), POLYGON (POL), ELLIPSE (EL: yay da), SPLINE (SPL: uydurma ve kontrol noktalı), BLEND, MLINE (ML), SKETCH, POINT (PO), XLINE (XL), RAY, DONUT (DO), SOLID (SO), REVCLOUD, DIVIDE (DIV), MEASURE (ME), BOUNDARY (BO), REGION"],
  ["Tarama", "HATCH (H), GRADIENT (GD), HATCHEDIT (HE), HATCHSEPARATE, HATCHBOUNDARY, DRAWORDER (DR), WIPEOUT"],
  ["Çalışma alanı", "Üstteki büyük düğmeler: 2B Çizim, 3B ve Yüzey, Teknik Resim, Analiz (CAE), Üretim (CAM). Her alan yalnızca kendi sekmelerini ve menülerini gösterir. WORKSPACE (CALISMAALANI) komutu da alanı değiştirir. Sekmeler düğmesinden az kullanılan sekmeleri açabilir veya bütün alanları bir arada gösterebilirsiniz."],
  ["Metin", "TEXT (DT), MTEXT (T), TEXTEDIT (ED), STYLE (ST), FIELD, ARCTEXT, TCASE, TCOUNT, TXT2MTXT, FIND, SCALETEXT, JUSTIFYTEXT, TABLE (TB), TABLEDIT, TABLEMODIFY, TABLEIMPORT, DATAEXTRACTION"],
  ["Değiştir", "MOVE (M), COPY (CO), ROTATE (RO), SCALE (SC), MIRROR (MI), MOCORO, ERASE (E), OOPS, OFFSET (O), TRIM (TR), EXTEND (EX), FILLET (F), CHAMFER (CHA), ARRAY (AR: dikdörtgen, polar, yol), EXPLODE (X), JOIN (J), BREAK (BR), BREAKATPOINT, STRETCH (S), LENGTHEN (LEN), ALIGN (AL), PEDIT (PE), SPLINEDIT (SPE), REVERSE, OVERKILL, MATCHPROP (MA), CHPROP, SETBYLAYER · seçili nesnenin mavi tutamaçlarına tıklayarak uzatma"],
  ["Bölge", "REGION, REGIONUNION, REGIONSUBTRACT, REGIONINTERSECT, REGIONPROPS (alan, ağırlık merkezi, atalet)"],
  ["Seçim", "Seçim sorulurken W, C, WP, CP, F, ALL, L, P, R, A yazılabilir · Shift çıkarır · Ctrl üst üste nesneleri gezer · QSELECT (FILTER), SELECTSIMILAR, GROUP (G), UNGROUP, HIDEOBJECTS, ISOLATEOBJECTS, UNISOLATEOBJECTS"],
  ["Blok", "BLOCK (B), INSERT (I), BEDIT (BE), BCLOSE, BPARAMETER, BVALUE, BPARAMDEL, RESETBLOCK, ATTDEF (ATT), EATTEDIT, WBLOCK (W), INSERTFILE, BURST, NCOPY, XREF (XR), XATTACH, XCLIP, IMAGEATTACH, IMAGERELINK, BASE, PURGE (PU) · Pano: COPYCLIP, CUTCLIP, COPYBASE, PASTECLIP, PASTEBLOCK, PASTEORIG"],
  ["Katman", "LAYER (LA), LAYMCH, LAYMCUR, LAYISO, LAYUNISO, LAYOFF, LAYON, LAYFRZ, LAYTHW, LAYLCK, LAYULK, LAYMRG, LAYDEL, LAYWALK, LAYERSTATE, COPYTOLAYER, LINETYPE (LT), LTSCALE (LTS)"],
  ["Ölçüyle boyutlandırma", "Ölçüye çift tıklayın ya da bir şekli seçip üzerindeki mavi sayıya tıklayın, yeni değeri yazıp Enter'a basın: şekil o ölçüye gelir. Komutu DIMVALUE (DV). Yeni ölçüde kutunun kendiliğinden açılması DIMASK ile kapatılır."],
  ["Parametrik", "AUTOCONSTRAIN, CONSTRAINTINFER, GEOMCONSTRAINT (GCON), GCCOINCIDENT, GCCOLLINEAR, GCCONCENTRIC, GCFIX, GCPARALLEL, GCPERPENDICULAR, GCHORIZONTAL, GCVERTICAL, GCTANGENT, GCSMOOTH, GCSYMMETRIC, GCEQUAL, GCREGULAR, DCLINEAR, DCALIGNED, DCRADIUS, DCDIAMETER, DCANGULAR, DCCONVERT, PARAMETERS (PAR), CONSTRAINTBAR (CBAR), DELCONSTRAINT (DELCON)"],
  ["Ölçü", "DIM, DIMLINEAR (DLI), DIMALIGNED (DAL), DIMRADIUS (DRA), DIMDIAMETER (DDI), DIMANGULAR (DAN), DIMCHAMFER (pah), DIMARC, DIMJOGGED, DIMORDINATE (DOR), DIMCONTINUE (DCO), DIMBASELINE (DBA), QDIM, DIMCENTER (DCE), DIMSPACE, DIMBREAK, DIMEDIT (DED), DIMTEDIT, DIMREASSOCIATE, DIMSTYLE (D), LEADER (LE)"],
  ["Teknik resim", "DIMTOL (boyut toleransı ve geçme), FITS (ISO 286 sorgusu), TOLERANCE (TOL, geometrik tolerans), DATUM, ROUGHNESS (yüzey), WELD (KAYNAK), EDGE (kenar), THREAD (diş), BALLOON (poz), PARTSLIST (parça listesi), SECTIONMARK (kesit çizgisi), BREAKLINE (kırılma)"],
  ["Görünüşler", "VIEWBASE (3B modelden ayrı paftada teknik resim: kâğıt, antet, ölçek ve görünüş seçimi), PARTDRAWINGS (PARCARESIMLERI: montajdaki ya da kalıptaki bütün parçaların ölçülü resimleri, tek PDF ya da ayrı dosyalar), VIEWADD (paftaya görünüş ekle), SECTIONVIEW (tam kesit), SECTIONHALF (yarım), SECTIONSTEP (kademeli), SECTIONALIGNED (döndürülmüş), SECTIONLOCAL (kısmi), SECTIONSLICE (profil kesiti), SECTIONQUARTER (çeyreği açık izometrik), SECTIONEDIT (kesilmeyecek parçalar ve kesit ayarları), DETAILVIEW (detay), VIEWUPDATE (görünüşleri güncelle; pafta açılırken kendiliğinden de yapılır)"],
  ["Çıktı", "SHEETSET (SSM: pafta seti), SHEETLIST, PLOT (Ctrl+P: kâğıt A4-A0, ölçek, antet), EXPORTPDF, EXPORTPNG, EXPORTSVG, PUBLISH (tüm paftalar)"],
  ["Pafta", "LAYOUT, LAYOUTNEW, LAYOUTCOPY, LAYOUTRENAME, LAYOUTDELETE, MVIEW (MV: 1-4 pencere, çokgen, nesne), VPSCALE, VPLOCK, VPCLIP, VPLAYER (pencerede dondur), VPONOFF, MSPACE, PSPACE, CHSPACE, MODELSPACE · pencereye çift tık içine girer, dışına çift tık çıkar"],
  ["3B taslak", "SKETCH3D (TASLAK, SK: düzlem veya düz yüz seçip çizim yapma; düz bir yüz seçiliyken bir çizim komutu, EXTRUDE veya KES de o yüzde yeni taslak açar), SKETCHEDIT, SKETCHCLOSE, parçaya veya ağaçtaki özelliğe çift tıklama (ölçülerini model üzerinde değiştirme), CONVERTEDGES (model kenarını taslağa alma), CONSTRUCTION (yardımcı çizgi), PLANE (yeni düzlem), PARAMETERS (ölçü adları ve formüller) · taslağa çift tık açar"],
  ["Montaj", "ASSEMBLY (MONTAJ: modeli montajın ilk parçası yapar), NEWPART (YENIPARCA), INSERTPART (PARCAEKLE: kopya veya dosyadan), EDITPART / CLOSEPART (parçayı aç / montaja dön; bileşene çift tıklamak da açar), MATE (ILISKI: çakışık, eş merkezli, mesafe, açı, paralel, dik, teğet, kilitle; yüz, kenar, köşe veya düzlem), DRAGPART (PARCATASI: fareyle taşı, Shift ile döndür; komutsuz Alt+sürükle), FIXCOMPONENT (SABITLE), COMPONENTPATTERN, COMPONENTMIRROR (BILESENAYNALA: ters el veya simetrik konum), INTERFERE (GIRISIM), EXPLODEVIEW (PATLAT), ASMLIST (parça sayıları ve kütle), PARTSLIST (2B parça listesi tablosu)"],
  ["3B", "BOX, CYLINDER, SPHERE, CONE, TORUS, WEDGE, EXTRUDE (EXT), REVOLVE (REV), UNION (UNI), SUBTRACT (SU), INTERSECT (IN), EXTRUDECUT, REVOLVECUT, SWEEP, SWEEPCUT, LOFT, LOFTCUT, RIB, HELIX, SPRING, FILLETEDGE, CHAMFEREDGE, HOLE, SHELL, DRAFT, MOVEFACE (yüzü it/çek), DELETEFACE, SPLITBODY, SCALEBODY, LINEARPATTERN, CIRCULARPATTERN, CURVEPATTERN, POINTPATTERN, MIRRORFEATURE, MEASURE3D, SECTION3D, PATTERN3D, MOVE3D, ROTATE3D, MIRROR3D, MASSPROP"],
  ["Mesh", "MESHMAKE (gövdeden mesh), MESHINFO (denetle), MESHREPAIR (onar), MESHREDUCE (sadeleştir), MESHREFINE (sıklaştır), MESHSMOOTH (yumuşat), MESHTEXTURE (doku), MESHCUT (kes), MESHSCALE, MESHMERGE, MESHPARTS, MESHSECTION (kesit taslağı), MESHSOLID (katıya çevir)"],
  ["Resim", "VSREAL (gerçekçi görünüş), APPEARANCE (gövdenin veya seçili yüzün malzemesi ve rengi), SCENE (arka plan, zemin, ışık), RENDER3D (yüksek çözünürlüklü resim), IMAGE3D (görünüşü ölçüleriyle resim olarak kaydet)"],
  ["Elle çizim", "INK (MUREKKEP: elle çizilen çizgi, daire, yay, elips, dikdörtgen ve eğri düzeltilir, karalama siler) · PREDICT (komut tahmini: sıradaki olası komutlar)"],
  ["3B ölçü (MBD)", "PMIAUTO (otomatik), PMIDIM (3B ölçü), PMIDATUM (referans), PMIGTOL (geometrik tolerans), PMIROUGH (yüzey), PMIEDIT (çift tık), PMIDELETE, PMISHOW · yazıları fareyle sürükleyin · MARKUP (görünüşün üzerine not ve çizim)"],
  ["Modelden resme", "MODELITEMS (modeldeki ölçü, tolerans, sembol ve notları açık paftaya alır; yeni teknik resimde kendiliğinden gelir), TOLERANCEAUTO (görünüşte seçilen yere uyan geometrik tolerans ve referansı), PMIGTOLAUTO (aynısı 3B modelde), STANDARDS (ölçüsü standarda uyan yerleri bulur: vida yuvası, segman ve O-ring kanalı, kama yuvası, rulman yeri), PMINOTE (yüzeye not), PMIWELD (3B kaynak sembolü), PARTNOTE (parçanın genel notu)"],
  ["Doğrudan", "ROUNDSIZE (çap değiştir), DELETEHOLE (delik sil), COPYBODY (gövde kopyala), MOVEFACE, REPLACEFACE, DELETEFACE"],
  ["Hesapla", "MASSPROP, SECTIONPROP, SENSOR, CHECK3D, DFMCHECK, THICKNESSANALYSIS, DRAFTANALYSIS, DESIGNSTUDY, COSTING (MALIYET: imalat maliyeti ve karbon ayak izi; CAM planı varsa süreler, takım değişimi ve takım aşınması plandan gelir)"],
  ["Referans", "PLANE (düzlem: türü seçtiklerinizden anlaşılır; yüz + kenar açılı, yüz + nokta paralel, üç nokta, iki yüz ortası), PLANEANGLE (açılı), PLANEOFFSET, PLANE3P, PLANEPARALLEL, PLANENORMAL (eğriye dik), PLANETANGENT (silindire teğet), PLANEMID, SKETCHANGLE (açılı düzlem kurup taslak açma), REFAXIS (eksen), CSYS (koordinat sistemi), REFPOINT (nokta), CENTEROFMASS (kütle merkezi), BOUNDINGBOX (sınırlandırıcı kutu), MATEREFERENCE (montaj ilişkisi referansı) · eğriler: PROJECTCURVE (yansıt), COMPOSITECURVE (kompozit), CURVEXYZ, CURVEREFPOINTS, HELIX, SPIRAL"],
  ["Unsur", "DOME (kubbe), WRAP (sarma), THREAD3D (gerçek diş), FLEX (esnetme), MOUNTBOSS (vida göbeği), LIP (dudak, oluk), FILLPATTERN (doldurma deseni), SPLITLINE (ayırma çizgisi), DELETEBODY, PATH3D (3B çizgi), BOUNDARYBOSS / BOUNDARYCUT (sınır), INTERSECTREGIONS (kesişme), ADVANCEDHOLE (gelişmiş delik), STUD (saplama), TABLEPATTERN (tablo ile), VARIABLEPATTERN (değişken çoğaltma), INSTANT3D (Anında3B) · taslakta SLOT (kanal), SKETCHTEXT (yazı)"],
  ["Yüzey", "SURFEXTRUDE, SURFREVOLVE, SURFSWEEP, SURFLOFT, SURFPLANAR (düzlemsel yüzey), SURFPATCH (YAMA: kenar halkasını kapatır), SURFOFFSET, SURFTRIM (tıklanan taraf kalır; katıyı da yüzeyle böler), SURFRULED (cetvel yüzey), SURFEXTEND (yüzeyi uzatma), MIDSURFACE (orta yüzey), REPLACEFACE (yüzü değiştirme), MOLDSPLIT (kalıp), MOLDCORE (maça), SURFKNIT (dikme; kapanınca katı olur), THICKEN (KALINLASTIR) · LOFT kılavuz eğri de sorar"],
  ["Sac ve çeşitler", "SHEETBASE (SAC: kapalı taslak düz, açık taslak bükümlü sac), SHEETFLANGE (SACBUK: kenar bükme), SHEETHEM (kıvırma), SHEETBEND (taslaktan büküm), SHEETJOG (basamak), SHEETCORNER (köşe kapatma), SHEETCONVERT (katıyı saca çevirme), SHEETFORM (SEKILLENDIR: kabartma, panjur, köprü, boyunlu delik, kendi biçiminiz), SHEETRELIEF (KOSEBOSALT), SHEETLOFT (LOFTBUKUM: iki taslak arasında sac), SHEETTAB (SEKME: saca ekleme), SHEETMITER (CEVRESELFLANS: komşu kenarlarda L, C, Z veya çizilen profil), SHEETSWEPT (SUPURMEFLANS), SHEETCROSS (CAPRAZKIRMA), SHEETWELD (KAYNAKLIKOSE), SHEETBREAK (KOSEKIR), SHEETNOTCH (BUKUMCENTIGI), SHEETGUSSET (BAYRAK), SHEETTABSLOT (SEKMEYUVA), SHEETVENT (MENFEZ), SHEETNORMALCUT (NORMALKESME), SHEETUNFOLD (KATLARIAC) ve SHEETFOLD (KATLA: bükümü açıp kesip geri bükme), SHEETRIP (AYRIMHATTI), SHEETINSERTBENDS (BUKUMEKLE), SHEETNOBENDS (BUKUMYOK), SHEETBENDTABLE (BUKUMTABLOSU), SHEETKFACTOR (KKATSAYISI), SHEETFLAT (ACINIM: 2B çizime veya modelde), CONFIGS (CESITLER: aynı parçanın farklı ölçüleri)"],
  ["Profil", "PROFILE (PROFIL: hazır veya kendi profilinizi taslak çizgileri ve kenarlar boyunca ya da tek boy olarak yerleştirir), PROFILENEW (PROFILOLUSTUR: kapalı bir şekli profil olarak kaydeder), PROFILESECTION (PROFILKESIT: kesiti çizime koyar), PROFILKIRP, SECONDARYMEMBER (ara eleman), BASEPLATE (bağlantı levhası), ENDCAP (UCKAPAGI), GUSSET (BERKITME), CUTLIST (KESIMLISTESI)"],
  ["Makine", "MACHINE (MAKINE: hesaplar) · MILHESABI, KAMAHESABI, RULMAN, SIKIGECME, ISOGECME, CIVATAHESABI, CIVATAGRUBU, KAYNAKHESABI, SEGMAN, DISLI, KAYIS, ZINCIR, HAREKETVIDASI, BASMAYAYI, CEKMEYAYI, BURULMAYAYI, BURKULMAHESABI, MOHR · Diğer hesaplar: Makine Elemanları sekmesindeki açılır listelerde (kaplin, kavrama, fren, volan, konik dişli, sonsuz vida, kaynak, yorulma, vinç...)"],
  ["Sac Metal", "DIECUT (KESMEKALIBI: açık modeldeki sac parçayı ya da 2B çizimde seçili kapalı çizgileri okur; banda yerleştirir, kesme kuvvetini, boşluğu, presi ve plakaları hesaplar, 3B kalıbı ve teknik resimlerini kurar) · DIESIDE (YANCAKILIKALIP: adımı dayama pimi yerine yan çakı sağlar) · DIEOPEN (KESMEKALIBIHESABI: değerlerle açar) · DIECOMP (KOMBINEKALIP: delikleri ve çevreyi tek vuruşta kesen kalıp; alt çakı, yaylı sıyırıcı ve itici ile) · DIECOMPOPEN (KOMBINEKALIPHESABI) · DIEFINE (HASSASKESMEKALIBI: kenarı bütün kalınlıkta düz çıkan parçalar için ringzackeli, karşı zımbalı kalıbı hesaplar ve kurar) · DIEFINEOPEN (HASSASKESMEKALIBIHESABI) · DIEBEND (BUKMEKALIBI: bükümlü parçanın bükümlerini okur; tek büküm için V, karşılıklı iki büküm için karşı baskılı U kalıbını hesaplar ve kurar) · DIEBENDL (LBUKMEKALIBI: tek 90° bükümü karşı dayamalı kalıpta yandan büker) · DIEHEM (KIVIRMAKALIBI: üst üste katlanan kenarı iki istasyonda yatırır ve ezer; ilk 90° büküm L kalıbında) · DIEHEMOPEN (KIVIRMAKALIBIHESABI) · DIECURL (YUVARLAMAKALIBI: menteşe gözü gibi yuvarlatılan kenarı sarar; ucun ilk 90° bükümü L kalıbında) · DIECURLOPEN (YUVARLAMAKALIBIHESABI) · DIEDRAW (CEKMEKALIBI: silindirik kabı modelden okur; açınımını, çekme sayısını, kuvvetleri ve seçilen çekmenin pot çemberli kalıbını hesaplar ve kurar) · DIEDRAWOPEN (CEKMEKALIBIHESABI) · DIERIM (FLANSKESMEKALIBI: çekilmiş parçanın flanşındaki fazlalığı ölçüsüne kesen kalıbı hesaplar ve kurar) · DIERIMOPEN (FLANSKESMEKALIBIHESABI) · DIEPROG (BUKMELIADIMLIKALIP: delme, çentik, bükme ve ayırmayı tek kalıpta, istasyon istasyon yapar) · DIEPROGOPEN (BUKMELIADIMLIKALIPHESABI) · DIEPULL (CEKMELIADIMLIKALIP: silindirik kabı banttan koparmadan çeker, deler ve ayırır; vuruşta bir ya da iki kap) · DIEPULLOPEN (CEKMELIADIMLIKALIPHESABI) · DIEBOX (KAREKAPKALIBI: flanşlı kare ya da dikdörtgen kabı banttan koparmadan tek çekmede yapar, deler ve ayırır) · DIEBOXOPEN (KAREKAPKALIBIHESABI) · DIEBENDOPEN (BUKMEKALIBIHESABI)"],
  ["Plastik", "MOULD (ENJEKSIYONKALIBI: plastik parçayı okur; açılma yönünü, ayırma yüzeyini ve et kalınlığını bulur; soğuma süresini, kapama ve itme kuvvetini hesaplar, 1, 2 ya da 4 gözlü iki plakalı kalıbı lokmaları, iticileri ve soğutmasıyla kurar) · MOULDOPEN (ENJEKSIYONKALIBIHESABI: değerlerle açar) · MOULDPRESS (SIKISTIRMAKALIBI: ısıyla sertleşen plastikler için toz boşluklu, ısıtmalı kalıbı kurar) · MOULDTRANSFER (TRANSFERKALIBI: aynı parçayı potalı kalıpla kurar) · MOULDPRESSOPEN (SIKISTIRMAKALIBIHESABI: değerlerle açar) · MOULDBLOW (SISIRMEKALIBI: şişe ve bidonu okur; hortumu, çapak yuvasını, kapama kuvvetini ve soğumayı hesaplar, iki yarım şişirme kalıbını kurar) · MOULDBLOWOPEN (SISIRMEKALIBIHESABI: değerlerle açar) · MOULDVACUUM (VAKUMKALIBI: ince duvarlı kabı okur; levhayı, vakum deliklerini, ısıtma ve soğuma süresini, suyu hesaplar, dişi ya da erkek vakum kalıbını kutusu ve çerçevesiyle kurar) · MOULDVACUUMOPEN (VAKUMKALIBIHESABI: değerlerle açar)"],
  ["Metal döküm", "DIECAST (BASINCLIDOKUMKALIBI: alüminyum ya da magnezyum parçayı okur; dolum süresini, yolluk ağzını, dağıtıcıyı, taşma ceplerini, piston çapını, kapama ve itme kuvvetini hesaplar, soğuk kamaralı döküm kalıbını kurar) · DIECASTHOT (ZAMAKKALIBI: çinko parça için sıcak kamaralı kalıbı yolluk burcu ve suyla soğuyan yolluk konisiyle kurar) · DIECASTOPEN (BASINCLIDOKUMKALIBIHESABI: değerlerle açar) · DIEGRAVITY (KOKILKALIBI: alüminyum parça için yolluğu, ağzı, besleyicileri ve katılaşmayı hesaplar, ayakta duran iki parçalı kokili kurar) · DIEGRAVITYOPEN (KOKILKALIBIHESABI: değerlerle açar) · DIETILT (DEVIRMELIKALIP: alüminyum parça için döküm potasını, besleyici ağzı, devirme süresini ve adımlarını hesaplar, yatarken doldurulup dikilen kalıbı kurar) · DIETILTOPEN (DEVIRMELIKALIPHESABI: değerlerle açar) · DIELOWPRESSURE (ALCAKBASINCKALIBI: alüminyum parça için basınçları, alttaki yolluğu, katılaşmayı ve çevrimi hesaplar, fırının üstünde çalışan kalıbı kurar) · DIELOWPRESSUREOPEN (ALCAKBASINCKALIBIHESABI: değerlerle açar)"],
  ["Ekstrüzyon Kalıpları", "DIEEXTRUDE (EKSTRUZYONKALIBI: alüminyum profilin kesitini okur; presi, açıklık sayısını, kuvveti ve yatak boylarını hesaplar, kalıbı destek, yastık ve bilezikle kurar) · DIEEXTRUDEOPEN (EKSTRUZYONKALIBIHESABI: değerlerle açar) · DIEPORTHOLE (KOPRULUKALIP: boru, kutu ve içi boş profiller için portları, köprüleri, kaynak odasını ve maçayı hesaplar, iki parçalı kalıbı kurar) · DIEPORTHOLEOPEN (KOPRULUKALIPHESABI: değerlerle açar)"],
  ["Toz Metal", "DIEPOWDER (TOZKALIBI: toz metal parçayı okur; basıncı, dolum derinliğini, presi ve kalıp bileziğini hesaplar, zımbaları ve maça milleriyle kalıbı kurar) · DIEPOWDEROPEN (TOZKALIBIHESABI: değerlerle açar)"],
  ["Dövme", "DIEFORGE (DOVMEKALIBI: dövme parçayı okur; çapak köprüsünü, çapak odasını, dövme kuvvetini, presi ve takozu hesaplar, iki lokmalı sütunlu dövme kalıbını kurar) · DIEFORGEOPEN (DOVMEKALIBIHESABI: değerlerle açar) · DIETRIM (CAPAKKALIBI: dövme parçanın çapağını kesen kalıbı hesaplar ve kurar) · DIETRIMOPEN (CAPAKKALIBIHESABI: değerlerle açar) · DIEPIERCE (ZARDELMEKALIBI: dövme parçanın deliklerinde kalan zarı çıkaran kalıbı hesaplar ve kurar) · DIEPIERCEOPEN (ZARDELMEKALIBIHESABI: değerlerle açar)"],
  ["Projelerim", "MACHPROJECTS (MAKINEPROJELERI: mengene, vinçler, palanga, çekme vinci, asansör kasnağı, konik dişli, sonsuz vida, kayış tahriki, kaplinler, volan) · hesap penceresinde 3B montajı kur, 2B çizim ve Teknik resim · MACHDRAWING (OTOMATIKRESIM), MACHFLAT (PROJE2B): son hesabın teknik resmi ve 2B çizimi · KEYSEAT (KAMAYUVASI: mile veya göbeğe DIN 6885 yuvası), MACHTOL (TOLERANSAKTAR: modeldeki geçmeleri çizim ölçülerine yazar)"],
  ["Analiz", "SIMNEW (ANALIZ), SIMMATERIAL (MALZEME) · mesnet: ANKASTRE, KIZAK, MENTESE, VERILENYER, YAYLIMESNET · yük: KUVVET, BASINC, TORK, UZAKYUK, YATAKYUKU, YERCEKIMI, MERKEZKAC, SICAKLIKYUKU, DAGITILMISKUTLE · ısı: SICAKLIK, TASINIM, ISINIM, ISIAKISI, ISIGUCU · TEMAS (sürtünme katsayısıyla), YERELAG, AGOR (ağı gör), COZ, SONUC, CANLANDIR, DEGEROKU, KESIT3B, ANALIZRAPORU · kalıcı şekil değiştirme, büyük yer değiştirme ve kabuk: analiz panelinde Seçenekler · hazırlık: GEOMETRIDENETLE, SADELESTIR, YUZBOL"],
  ["Dosya", "NEW (YENI: yeni parça, montaj, teknik resim, 2B çizim ve son dosyalar), CLOSE (KAPAT), OPEN, QSAVE, SAVEAS, PROJECTS, IMPORT, EXPORTDWG (DWG), EXPORTDXF (DXF), EXPORTSTEP (STEP: 3B ölçü, tolerans ve renklerle), EXPORTSTL (STL), EXPORTIGES, EXPORT (biçim ve sürüm seçerek kaydet: DWG, DXF R12-2018, DWT, PLT, SVG, BREP, 3MF, OBJ, PLY, GLB, USD) · dosyaları pencereye sürükleyip bırakabilirsiniz"],
  ["Görünüm", "ZOOM (Z: kapsam, önceki, nesne, merkez, ölçek), VIEW (kayıtlı), UCS, VPORTS, LWDISPLAY, 2D, 3D, TOP/FRONT/RIGHT/ISO, VSWIRE, VSSHADED, VSEDGES, LAYER (LA)"],
  ["Koordinat", "x,y mutlak · @dx,dy göreli · @mesafe<açı kutupsal · x,y,z 3B · sayı = imleç yönünde mesafe · =12/7 hesap · <30 açı kilidi · FROM, M2P, END, MID, CEN, INT, TAN, PER... bir kezlik kenetleme · 'ZOOM gibi ' ile başlayan komut çalışan komutu bozmaz"],
  ["Araçlar", "DIST (DI), AREA (AA), ID, LIST (LI), CAL, UNITS, LIMITS, DSETTINGS (DS), PTYPE, AUDIT, SCRIPT, REPORT (SORUNBILDIR)"],
  ["Tuşlar", "Enter/Boşluk/Sağ tık: onayla veya son komutu tekrarla · Esc: iptal · F3 OSNAP · F7 GRID (3B'de koordinat oklarıyla birlikte) · F8 ORTHO · F9 SNAP · F10 POLAR · F11 OTRACK · F12 DYN · Ctrl+Z/Y · Del · Orta tuş: kaydır · Tekerlek: zoom"],
];
const HelpDialog = () => (
  <DialogContent className={`${DLG} max-w-[760px]`} data-testid="help-modal">
    <DialogHeader><DialogTitle className="text-[14px] text-white">Komut Başvurusu</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">{commandNames().length} komut · AutoCAD adları ve kısa yolları geçerlidir</DialogDescription></DialogHeader>
    <div className="space-y-2 text-[12px]">
      {HELP.map(([k, v]) => <div key={k} className="grid grid-cols-[90px_1fr] gap-3"><b className="text-[#00E5FF]">{k}</b><span className="font-mono text-[11.5px] leading-relaxed text-[#C9D1D9]">{v}</span></div>)}
    </div>
  </DialogContent>
);
const ManualDialog = () => (
  <DialogContent className={`${DLG} max-w-[420px]`} data-testid="manual-modal">
    <DialogHeader><DialogTitle className="text-[14px] text-white">Kullanım Kılavuzu</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Türkçesi bütün modülleri anlatan, resimli ve videolu eğitim kitabıdır; öteki diller daha kısadır. PDF olarak açılır, yalnız videolar internet ister.</DialogDescription></DialogHeader>
    <div className="grid grid-cols-2 gap-2">
      {[...MANUALS].sort((a, b) => (b[0] === lang()) - (a[0] === lang())).map(([k, l, about]) => (
        <button key={k} data-testid={`manual-${k}`} lang={k} translate="no" onClick={async () => { if (await openManual(k)) setState({ dialog: null }); }} className="rounded border border-[#2D3440] bg-[#151A21] px-3 py-2.5 text-left hover:border-[#00E5FF] focus-visible:border-[#00E5FF] focus-visible:outline-none">
          <span className="block text-[13px] text-white">{l}</span><span className="block text-[11px] text-[#8C97A7]">{about}</span>
        </button>
      ))}
    </div>
  </DialogContent>
);
const AboutDialog = () => (
  <DialogContent className={`${DLG} max-w-[480px]`} data-testid="about-modal">
    <DialogHeader><DialogTitle className="text-white"><Logo size={30} /></DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]" data-testid="about-version">Sürüm {process.env.REACT_APP_VERSION} · OpenCASCADE B-rep çekirdeği</DialogDescription></DialogHeader>
    <p className="text-[12px] leading-relaxed text-[#C9D1D9]">2B çizim tarayıcıda, 3B katı modelleme OpenCASCADE ile sunucuda yapılır. STEP çıktısı gerçek B-rep geometri içerir. Özgür yazılımdır; GNU GPL sürüm 3 veya sonrası ile dağıtılır.</p>
  </DialogContent>
);

export const Dialogs = () => {
  const d = useStore((s) => s.dialog);
  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && setState({ dialog: null, editId: null, textDraft: null, symGt: null })}>
      {d === "start" && <StartDialog />}
      {d === "layers" && <LayerDialog />}
      {d === "projects" && <ProjectsDialog />}
      {d === "plot" && <PlotDialog />}
      {d === "symbol" && <SymbolDialog />}
      {d === "gentol" && <GenTolDialog />}
      {d === "guess" && <GuessDialog />}
      {d === "dimstyle" && <DimStyleDialog />}
      {d === "text" && <TextDialog />}
      {d === "style" && <StyleDialog />}
      {d === "hatch" && <HatchDialog />}
      {d === "dsettings" && <SettingsDialog />}
      {d === "qselect" && <QSelectDialog />}
      {d === "attrs" && <AttrDialog />}
      {d === "drawing" && <DrawingDialog />}
      {d === "partDrawings" && <PartDrawingsDialog />}
      {d === "sheetset" && <SheetSetDialog />}
      {d === "params" && <ParamDialog />}
      {d === "profiles" && <ProfileDialog />}
      {d === "study" && <StudyDialog />}
      {d === "materials" && <MaterialDialog />}
      {d === "export" && <ExportDialog />}
      {d === "configs" && <ConfigDialog />}
      {d === "cost" && <CostDialog />}
      {d === "look" && <LookDialog />}
      {d === "lang" && <LangDialog />}
      {d === "grid" && <GridDialog />}
      {d === "section" && <SectionDialog />}
      {d === "machine" && <MachineDialog />}
      {d === "gallery" && <ProjectsGallery />}
      <CamDialog d={d} />
      {d === "help" && <HelpDialog />}
      {d === "manual" && <ManualDialog />}
      {d === "report" && <ReportDialog />}
      {d === "about" && <AboutDialog />}
    </Dialog>
  );
};
