import { useEffect, useMemo, useRef, useState } from "react";
import axios from "axios";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useStore, setState, getState, resetDoc, log, runtime } from "@/cad/store";
import { API, authHeaders, saveCloud } from "@/cad/io";
import { commandNames } from "@/cad/engine";
import { LTYPES, drawEntity, makeView } from "@/cad/render2d";
import { entBox } from "@/cad/geom";
import { plot, renderSheet } from "@/cad/plot";
import { PAPERS, SCALES, FIELDS, scaleLabel, sheetOf, fitScale, placement } from "@/cad/sheet";
import { FORMS, fromForm } from "@/cad/symbols";
import { placeSymbol } from "@/cad/commandsIso";
import { setEntities } from "@/cad/store";
import { Icon } from "./Icon";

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
  const del = (n) => {
    if (n === "0" || doc.entities.some((e) => e.layer === n)) return log("0 katmanı veya nesne içeren katmanlar silinemez", "err");
    setDoc({ layers: doc.layers.filter((l) => l.name !== n), currentLayer: doc.currentLayer === n ? "0" : doc.currentLayer });
  };
  const S = doc.settings;
  const setS = (k, v) => setDoc({ settings: { ...S, [k]: +v || S[k] } });
  return (
    <DialogContent className={`${DLG} max-w-[760px]`} data-testid="katman-yoneticisi-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Katman Özellikleri Yöneticisi</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Geçerli katman: {doc.currentLayer}</DialogDescription></DialogHeader>
      <div className="overflow-hidden rounded border border-[#2F3746]">
        <table className="w-full text-[11.5px]">
          <thead className="bg-[#151820] text-[10.5px] uppercase tracking-wider text-[#6B7585]">
            <tr>{["", "Ad", "Açık", "Kilit", "Renk", "Çizgi tipi", "Kalınlık", "Nesne", ""].map((h, i) => <th key={i} className="px-2 py-1.5 text-left font-semibold">{h}</th>)}</tr>
          </thead>
          <tbody>
            {doc.layers.map((l) => (
              <tr key={l.name} className="border-t border-[#262C38] hover:bg-[#202632]" data-testid={`layer-row-${l.name}`}>
                <td className="px-2"><button onClick={() => setDoc({ currentLayer: l.name })} data-testid={`layer-current-${l.name}`} className={doc.currentLayer === l.name ? "text-[#00E676]" : "text-[#3E485C] hover:text-[#00E676]"}><Icon name="Check" size={14} /></button></td>
                <td className="px-2 py-1">{l.name}</td>
                <td className="px-2"><button data-testid={`layer-on-${l.name}`} onClick={() => upd(l.name, { on: !l.on })} className={l.on ? "text-[#FFD60A]" : "text-[#5E6877]"}><Icon name={l.on ? "Lightbulb" : "LightbulbOff"} size={14} /></button></td>
                <td className="px-2"><button data-testid={`layer-lock-${l.name}`} onClick={() => upd(l.name, { locked: !l.locked })} className={l.locked ? "text-[#FF9F0A]" : "text-[#5E6877]"}><Icon name={l.locked ? "Lock" : "LockOpen"} size={14} /></button></td>
                <td className="px-2"><input type="color" data-testid={`layer-color-${l.name}`} value={l.color} onChange={(e) => upd(l.name, { color: e.target.value })} className="h-5 w-8 cursor-pointer border-0 bg-transparent" /></td>
                <td className="px-2"><select value={l.ltype} data-testid={`layer-ltype-${l.name}`} onChange={(e) => upd(l.name, { ltype: e.target.value })} className="rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{LTYPES.map((t) => <option key={t}>{t}</option>)}</select></td>
                <td className="px-2"><select value={l.lw || 0} data-testid={`layer-lw-${l.name}`} onChange={(e) => upd(l.name, { lw: +e.target.value })} className="rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{[0, 0.13, 0.18, 0.25, 0.35, 0.5, 0.7, 1, 1.4, 2].map((w) => <option key={w} value={w}>{w ? `${w} mm` : "Varsayılan"}</option>)}</select></td>
                <td className="px-2 font-mono text-[#8C97A7]">{doc.entities.filter((e) => e.layer === l.name).length}</td>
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
    if (getState().dirty && !window.confirm("Kaydedilmemiş değişiklikler kaybolacak. Proje açılsın mı?")) return;
    const r = await axios.get(`${API}/projects/${p.id}`, { headers: await authHeaders() });
    resetDoc({ ...r.data.doc, name: r.data.name, cloudId: r.data.id });
    setState({ dialog: null, zoomFit2d: Date.now(), zoomFit3d: Date.now() });
    log(`"${r.data.name}" buluttan açıldı`, "result");
  };
  const remove = async (p) => {
    if (!window.confirm(`"${p.name}" silinsin mi?`)) return;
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
      {!signedIn ? (
        <div className="rounded border border-[#2F3746] bg-[#151820] p-4 text-[12px]" data-testid="projects-signin-required">
          {runtime.authEnabled ? <>Projeleri buluta kaydetmek için sağ üstten <b className="text-[#00E5FF]">Google ile giriş</b> yapın. Giriş yapmadan da çalışabilirsiniz: </> : <>Bu kurulumda bulut kaydı açık değil. </>}Dosya → Farklı Kaydet ile .ocad dosyası indirilir, çizim tarayıcıda otomatik saklanır.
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
                <div className="flex-1"><div className="text-[#E6EDF3]">{p.name}</div><div className="font-mono text-[10px] text-[#6B7585]">{new Date(p.updated_at).toLocaleString("tr-TR")}</div></div>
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
  const doc = useStore((s) => s.doc);
  const cv = useRef(null);
  const sheet = sheetOf(doc);
  const upd = (patch) => setState((s) => ({ doc: { ...s.doc, sheet: { ...sheetOf(s.doc), title: s.doc.sheet?.title, ...patch } }, dirty: true }));
  // Opening the dialog fixes the proposed scale and issue date, so the model view sizes its annotations accordingly.
  useEffect(() => { if (!doc.sheet?.scale) { const d = new Date(); upd({ date: doc.sheet?.date || `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}` }); } }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = cv.current;
      if (!live || !c) return;
      const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, ctx = c.getContext("2d");
      c.width = w * r; c.height = h * r; ctx.scale(r, r);
      renderSheet(ctx, w, h, doc);
    };
    draw(); document.fonts.load("10px osifont").then(draw);
    return () => { live = false; };
  }, [doc]);
  const Sel = ({ k, label, options, parse = (x) => x }) => (
    <label className="flex flex-col gap-1 text-[11px] text-[#8C97A7]">{label}
      <select data-testid={`plot-${k}`} value={sheet[k]} onChange={(e) => upd({ [k]: parse(e.target.value) })} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
  const ok = placement(doc, sheet).fits;
  return (
    <DialogContent className={`${DLG} max-h-[94vh] max-w-[1080px] overflow-y-auto`} data-testid="plot-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Sayfa Yapısı, Antet ve Çizdir</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">ISO 5457 kâğıt ve çerçeve, ISO 7200 antet, ISO 5455 ölçekler</DialogDescription></DialogHeader>
      <div className="grid grid-cols-[1fr_380px] gap-4">
        <div>
          <canvas ref={cv} className="h-[460px] w-full rounded border border-[#2F3746]" data-testid="plot-preview" />
          {!ok && <div className="mt-2 rounded border border-[#FFB300]/40 bg-[#FFB300]/10 px-2 py-1 text-[11.5px] text-[#FFB300]" data-testid="plot-warning">Çizim bu ölçekte kâğıda sığmıyor veya antetle çakışıyor.</div>}
        </div>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            {Sel({ k: "paper", label: "Kâğıt", options: PAPERS.map((p) => [p, p]) })}
            {Sel({ k: "orient", label: "Yön", options: [["landscape", "Yatay"], ["portrait", "Dikey"]] })}
            {Sel({ k: "scale", label: "Ölçek", options: SCALES.map((s) => [s, scaleLabel(s)]), parse: Number })}
            <button data-testid="plot-fit" onClick={() => upd({ scale: fitScale(doc, sheet) })} className="mt-[18px] h-7 rounded border border-[#3E485C] text-[11.5px] hover:border-[#00E5FF]">En uygun ölçek</button>
            {Sel({ k: "projection", label: "İzdüşüm", options: [[1, "Birinci açı (Avrupa)"], [3, "Üçüncü açı (ABD)"]], parse: Number })}
            <label className="mt-[22px] flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid="plot-mono" checked={sheet.mono} onChange={(e) => upd({ mono: e.target.checked })} /> Siyah beyaz bas</label>
          </div>
          <div className="grid grid-cols-2 gap-x-2 gap-y-1.5 border-t border-[#2F3746] pt-2">
            {FIELDS.map(([k, l]) => (
              <label key={k} className="flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">{l}
                <input data-testid={`plot-${k}`} value={doc.sheet?.[k] ?? sheet[k] ?? ""} onChange={(e) => upd({ [k]: e.target.value })} className={inputCls} />
              </label>
            ))}
          </div>
          <div className="flex gap-2 pt-1">
            <button data-testid="plot-pdf" onClick={() => plot("PDF")} className="h-8 flex-1 rounded bg-[#00E5FF] text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff]">PDF kaydet</button>
            <button data-testid="plot-png" onClick={() => plot("PNG")} className="h-8 flex-1 rounded border border-[#3E485C] text-[12px] hover:border-[#00E5FF]">PNG kaydet</button>
          </div>
        </div>
      </div>
    </DialogContent>
  );
};

const SymbolPreview = ({ sym }) => {
  const cv = useRef(null);
  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = cv.current;
      if (!live || !c) return;
      const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, ctx = c.getContext("2d"), doc = getState().doc;
      c.width = w * r; c.height = h * r; ctx.scale(r, r);
      ctx.fillStyle = "#0B0D10"; ctx.fillRect(0, 0, w, h);
      if (!sym) return;
      const e = { type: "sym", th: 2.5, layer: "0", p: [0, 0], q: sym.kind === "cut" ? [60, 0] : [18, 14], ...sym }, b = entBox(e);
      drawEntity(ctx, makeView((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, Math.min((w - 40) / (b[2] - b[0]), (h - 30) / (b[3] - b[1]), 9), w, h), doc, e, { color: "#E6EDF3", dash: sym.kind === "cut" ? [18, 4, 4, 4] : [], width: 1.3 });
    };
    draw(); document.fonts.load("10px osifont").then(draw);
    return () => { live = false; };
  }, [sym]);
  return <canvas ref={cv} className="h-[170px] w-full rounded border border-[#2F3746]" data-testid="sym-preview" />;
};

const SymbolDialog = () => {
  const { symKind: kind, symId } = getState(), F = FORMS[kind];
  const [form, setForm] = useState(() => { const e = getState().doc.entities.find((x) => x.id === symId); return { ...F.init, ...(e ? e.form || Object.fromEntries(F.fields.map(([k]) => [k, e[k]])) : {}) }; });
  const built = fromForm(kind, form), set = (k, v) => setForm((f) => ({ ...f, [k]: v }));
  const sym = useMemo(() => { const b = fromForm(kind, form); return b.error ? null : { kind, ...b }; }, [kind, form]);
  const ok = () => {
    if (!sym) return;
    if (!symId) return placeSymbol(sym);
    setEntities((l) => l.map((e) => (e.id === symId ? { ...e, ...sym } : e)));
    close();
  };
  const grid = { 1: "grid-cols-1", 2: "grid-cols-2", 5: "grid-cols-[1.5fr_1fr_1fr_1.5fr_1.3fr]" }[F.cols];
  return (
    <DialogContent className={`${DLG} ${F.cols === 5 ? "max-w-[860px]" : "max-w-[460px]"}`} data-testid="symbol-modal" onKeyDown={(e) => e.key === "Enter" && e.target.tagName === "INPUT" && ok()}>
      <DialogHeader><DialogTitle className="text-[14px] text-white">{F.title}</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">{symId ? "Değerleri değiştirip kaydedin." : "Değerleri girin, sonra çizimde yerini gösterin."}</DialogDescription></DialogHeader>
      <SymbolPreview sym={sym} />
      <div className={`grid gap-2 ${grid}`}>
        {F.fields.map(([k, label, type, options]) => (
          <label key={k} className={`flex gap-1 text-[11px] text-[#8C97A7] ${type === "check" ? "items-center pt-4" : "flex-col"}`}>
            {type === "check" && <input type="checkbox" data-testid={`sym-${k}`} checked={!!form[k]} onChange={(e) => set(k, e.target.checked)} />}
            {label}
            {type === "select" && <select data-testid={`sym-${k}`} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>}
            {type === "text" && <input data-testid={`sym-${k}`} value={form[k] || ""} onChange={(e) => set(k, e.target.value)} className={inputCls} />}
          </label>
        ))}
      </div>
      {built.error && <div className="text-[11.5px] text-[#FFB300]" data-testid="sym-error">{built.error}</div>}
      <button data-testid="sym-ok" disabled={!sym} onClick={ok} className="h-8 rounded bg-[#00E5FF] text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff] disabled:opacity-40">{symId ? "Kaydet" : "Çizime yerleştir"}</button>
    </DialogContent>
  );
};

const DimStyleDialog = () => {
  const S = useStore((s) => s.doc.settings);
  const set = (k, v) => setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, [k]: v } }, dirty: true }));
  const F = ({ k, label, options, parse = Number }) => (
    <label className="flex flex-col gap-1 text-[11px] text-[#8C97A7]">{label}
      <select data-testid={`dimstyle-${k}`} value={S[k] ?? options[0][0]} onChange={(e) => set(k, parse(e.target.value))} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
    </label>
  );
  const heights = [2.5, 3.5, 5, 7, 10].map((h) => [h, `${String(h).replace(".", ",")} mm`]);
  const extra = (v) => (heights.some(([h]) => h === v) ? heights : [[v, `${v} mm`], ...heights]);
  return (
    <DialogContent className={`${DLG} max-w-[420px]`} data-testid="dimstyle-modal">
      <DialogHeader><DialogTitle className="text-[14px] text-white">Ölçü Stili (ISO 129-1)</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Yükseklikler kâğıt üzerindeki değerlerdir (ISO 3098) ve yeni nesnelerde geçerlidir.</DialogDescription></DialogHeader>
      <div className="grid grid-cols-2 gap-3">
        {F({ k: "dimtxt", label: "Ölçü ve sembol yazısı", options: extra(S.dimtxt) })}
        {F({ k: "textH", label: "Metin yüksekliği", options: extra(S.textH) })}
        {F({ k: "dimprec", label: "Ondalık basamak", options: [2, 0, 1, 3, 4].map((n) => [n, n]) })}
        {F({ k: "dimdsep", label: "Ondalık işareti", options: [[",", "Virgül (ISO)"], [".", "Nokta"]], parse: String })}
      </div>
    </DialogContent>
  );
};

const HELP = [
  ["Çiz", "LINE (L), PLINE (PL), CIRCLE (C) [3P/2P/TTR], ARC (A), RECTANG (REC), POLYGON (POL), ELLIPSE (EL), SPLINE (SPL), POINT (PO), HATCH (H), BOUNDARY (BO), TEXT (DT), MTEXT (MT/T), XLINE (XL), RAY, DONUT (DO), REVCLOUD, DIVIDE (DIV), MEASURE (ME), TABLE (TB)"],
  ["Değiştir", "MOVE (M), COPY (CO), ROTATE (RO), SCALE (SC), MIRROR (MI), ERASE (E), OOPS, OFFSET (O), TRIM (TR), EXTEND (EX), FILLET (F), CHAMFER (CHA), ARRAY (AR), EXPLODE (X), JOIN (J), BREAK (BR), BREAKATPOINT, STRETCH (S), LENGTHEN (LEN), ALIGN (AL), PEDIT (PE), REVERSE, DRAWORDER (DR), OVERKILL, MATCHPROP (MA), TEXTEDIT (ED), TABLEDIT · seçili nesnenin mavi tutamaçlarına tıklayarak uzatma"],
  ["Blok/Grup", "BLOCK (B), INSERT (I), BURST, PURGE (PU), GROUP (G), UNGROUP · Pano: COPYCLIP (Ctrl+C), CUTCLIP (Ctrl+X), COPYBASE, PASTECLIP (Ctrl+V), PASTEORIG"],
  ["Katman", "LAYER (LA), LAYMCH, LAYMCUR, LAYISO, LAYUNISO, LAYOFF, LAYON, LAYLCK, LAYULK, LAYMRG, LAYDEL"],
  ["Ölçü", "DIMLINEAR (DLI), DIMALIGNED (DAL), DIMRADIUS (DRA), DIMDIAMETER (DDI), DIMANGULAR (DAN), DIMORDINATE (DOR), DIMCONTINUE (DCO), DIMBASELINE (DBA), DIMCENTER (DCE), DIMSTYLE (D), LEADER (LE)"],
  ["Teknik resim", "DIMTOL (boyut toleransı ve geçme), FITS (ISO 286 sorgusu), TOLERANCE (TOL, geometrik tolerans), DATUM, ROUGHNESS (yüzey), WELD (KAYNAK), EDGE (kenar), THREAD (diş), BALLOON (poz), PARTSLIST (parça listesi), SECTIONMARK (kesit çizgisi), BREAKLINE (kırılma)"],
  ["Görünüşler", "VIEWBASE (3B modelden ön, üst, yan ve izometrik görünüş), SECTIONVIEW (kesit), DETAILVIEW (detay), VIEWUPDATE (model değişince güncelle)"],
  ["Çıktı", "PLOT (Ctrl+P: kâğıt A4-A0, ölçek, antet), EXPORTPDF, EXPORTPNG, EXPORTSVG, LAYOUT (pafta), MODELSPACE, VPORTS (çoklu görünüm), ZOOMIN/ZOOMOUT, LWDISPLAY"],
  ["3B", "BOX, CYLINDER, SPHERE, CONE, TORUS, WEDGE, EXTRUDE (EXT), REVOLVE (REV), UNION (UNI), SUBTRACT (SU), INTERSECT (IN), FILLETEDGE, CHAMFEREDGE, HOLE, SHELL, PATTERN3D, MOVE3D, ROTATE3D, MIRROR3D, MASSPROP"],
  ["Dosya", "NEW, OPEN, QSAVE, SAVEAS, PROJECTS, IMPORT, EXPORTSTEP (STEP), EXPORTDXF (DXF), EXPORTSTL (STL), EXPORTIGES"],
  ["Görünüm", "ZOOM (Z) [E], ZE, 2D, 3D, TOP/FRONT/RIGHT/ISO, VSWIRE, VSSHADED, VSEDGES, LAYER (LA)"],
  ["Koordinat", "x,y mutlak · @dx,dy göreli · @mesafe<açı kutupsal · x,y,z 3B · sayı = imleç yönünde mesafe"],
  ["Tuşlar", "Enter/Boşluk/Sağ tık: onayla veya son komutu tekrarla · Esc: iptal · F3 OSNAP · F7 GRID · F8 ORTHO · F9 SNAP · F10 POLAR · Ctrl+Z/Y · Del · Orta tuş: kaydır · Tekerlek: zoom"],
];
const HelpDialog = () => (
  <DialogContent className={`${DLG} max-w-[760px]`} data-testid="help-modal">
    <DialogHeader><DialogTitle className="text-[14px] text-white">Komut Başvurusu</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">{commandNames().length} komut · AutoCAD adları ve kısa yolları geçerlidir</DialogDescription></DialogHeader>
    <div className="space-y-2 text-[12px]">
      {HELP.map(([k, v]) => <div key={k} className="grid grid-cols-[90px_1fr] gap-3"><b className="text-[#00E5FF]">{k}</b><span className="font-mono text-[11.5px] leading-relaxed text-[#C9D1D9]">{v}</span></div>)}
    </div>
  </DialogContent>
);
const AboutDialog = () => (
  <DialogContent className={`${DLG} max-w-[480px]`} data-testid="about-modal">
    <DialogHeader><DialogTitle className="text-[14px] text-white">OpenCAD Pro</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">Web CAD Studio · OpenCASCADE B-rep çekirdeği</DialogDescription></DialogHeader>
    <p className="text-[12px] leading-relaxed text-[#C9D1D9]">2B çizim tarayıcıda, 3B katı modelleme OpenCASCADE ile sunucuda yapılır. STEP çıktısı gerçek B-rep geometri içerir. Native masaüstü sürümünün kaynağı <a href="/native" className="text-[#00E5FF] underline">/native</a> sayfasındadır. Özgür yazılımdır; GNU GPL sürüm 3 veya sonrası ile dağıtılır.</p>
  </DialogContent>
);

export const Dialogs = () => {
  const d = useStore((s) => s.dialog);
  return (
    <Dialog open={!!d} onOpenChange={(o) => !o && close()}>
      {d === "layers" && <LayerDialog />}
      {d === "projects" && <ProjectsDialog />}
      {d === "plot" && <PlotDialog />}
      {d === "symbol" && <SymbolDialog />}
      {d === "dimstyle" && <DimStyleDialog />}
      {d === "help" && <HelpDialog />}
      {d === "about" && <AboutDialog />}
    </Dialog>
  );
};
