// A technical drawing of the 3D model: paper, title block, scale and views, with the sheet as it will be.
import { useEffect, useMemo, useRef, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { commit, getState, setState, useStore } from "@/cad/store";
import { PAPERS, SCALES, scaleLabel } from "@/cad/sheet";
import { VIEW_NAMES, drawingSheet, offSheet, viewEntities } from "@/cad/views";
import { leftText, newName, openDrawing, projectViews } from "@/cad/commandsView";
import { proposals } from "@/cad/commandsStandards";
import { newItems, speaks, turnedAlong } from "@/cad/pmiview";
import { layoutSheet, layoutsOf, modelName, pack } from "@/cad/spaces";
import { materialNames } from "@/cad/materials";
import { facts, followed, given } from "@/cad/modeldata";
import { fieldsOf, keepTemplate, template } from "@/cad/titleblock";
import { sizeText, valueOf } from "@/cad/sheettpl";
import { loaded } from "@/cad/pictures";
import { renderSheet } from "@/cad/plot";
import { uid } from "@/cad/geom";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";
import { LogoPick, useLogo } from "./LogoPick";
import { SheetPick } from "./SheetPick";
import { TitleBlockEditor } from "./TitleBlockEditor";

const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
// The name of a machine element says more than "Parça1"
const nameFrom = (doc) => (doc.mech?.length === 1 ? doc.mech[0].name : "");
const Lab = ({ label, children }) => <label className="flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7]">{label}{children}</label>;
const Pick = ({ id, value, options, onChange }) => <select data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
const Tick = ({ id, on, set, children }) => <label className="flex items-center gap-1.5 text-[11.5px]"><input type="checkbox" data-testid={id} checked={on} onChange={(e) => set(e.target.checked)} />{children}</label>;

export const DrawingDialog = () => {
  const doc = useStore((s) => s.doc), bodies = useStore((s) => s.bodies), [editing, setEditing] = useState(false), cv = useRef(null);
  const [o, setO] = useState(() => ({ id: uid("L"), name: doc.part && !layoutsOf(doc).some((l) => l.name === modelName(doc)) ? modelName(doc) : newName(doc), part: doc.part, front: "front", turns: 0, scale: null, hidden: true, smooth: true, centers: true, items: true, rest: null }));
  const [sheet, setSheet] = useState(() => {
    // what the title block of the assembly says of itself does not go for a part of it
    const { scale, sheetNo, ...all } = doc.sheet || {}, { title, number, subtitle, ref, ...page } = all, own = doc.part ? page : all, name = modelName(doc), mine = template(), now = facts(doc, getState().bodies), part = name && (doc.part || !/^(Çizim|cizim|Parça|Montaj|Resim)\d*$/i.test(name)) ? name : nameFrom(doc);
    return { paper: "A3", orient: "landscape", projection: 1, mono: true, frame: true, docType: "Teknik resim", lang: "tr", rev: "A", tol: "ISO 2768-m", ...mine, ...now, ...Object.fromEntries(Object.entries(own).filter(([k, v]) => v !== "" && v != null && v !== own.from?.[k])), from: now, title: own.title || part, sheetNo: "1/1", date: today() };
  });
  const [views, setViews] = useState(() => ["front", "top", sheet.projection === 3 ? "right" : "left", "iso"]);
  const [got, setGot] = useState(null), [error, setError] = useState(null);
  // the model is still being built when the window opens at once
  useEffect(() => { const now = facts(doc, bodies); if (Object.keys(now).length) setSheet((x) => ({ ...x, ...followed(x, now) })); }, [doc, bodies]);
  // a material chosen here goes to the model, and the mass follows from it
  const setMaterial = (material) => setSheet((x) => {
    const mats = given(doc, bodies, material), now = mats && facts({ ...doc, mats }, bodies);
    return now ? { ...x, ...followed({ ...x, material: x.from?.material ?? "" }, now), material } : { ...x, material };
  });
  const put = (p) => setO((x) => ({ ...x, ...p })), upd = (p) => setSheet((x) => ({ ...x, ...p })), { part, front, turns, hidden, smooth } = o, list = views.join();
  useEffect(() => {
    let live = true;
    setGot(null); setError(null);
    projectViews(list.split(","), { part, front, turns, hidden, smooth }).then((v) => live && setGot(v)).catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [list, part, front, turns, hidden, smooth]);
  // a turned part gets its remaining sizes too, unless the person chose otherwise
  const likely = useMemo(() => proposals().filter((q) => q.sure).length, [doc, bodies]); // eslint-disable-line react-hooks/exhaustive-deps
  const front3 = got?.find((v) => v.id === "front"), says = speaks(doc), turned = useMemo(() => !!front3 && turnedAlong(viewEntities("front", front3, [0, 0], [], 1, 1)) >= 0, [front3]), rest = o.rest ?? turned;
  const made = useMemo(() => { if (!got) return null; const base = pack(doc), M = { pmi: doc.pmi, info: doc.info, marks: doc.marks, threads: true, bodies }, r = drawingSheet({ ...o, sheet }, got, base, (o.items && (says || got.some((v) => v.threads?.length))) || rest ? newItems(o.items ? M : { bodies }, got, sheet, doc.settings.dimtxt, { rest }) : null); if (o.items) r.layout.items ||= { seen: [] }; else delete r.layout.items; const d = { ...base, layouts: [r.layout] }; return { ...r, doc: d, tight: !r.fits && offSheet(r.layout.entities, layoutSheet(d, r.layout)) }; }, [doc, got, o, sheet, bodies, rest, says]);
  useEffect(() => {
    let live = true;
    const draw = () => {
      const c = cv.current;
      if (!live || !c) return;
      const r = window.devicePixelRatio || 1, w = c.clientWidth, h = c.clientHeight, ctx = c.getContext("2d");
      c.width = w * r; c.height = h * r; ctx.scale(r, r);
      if (made) renderSheet(ctx, w, h, made.doc, layoutSheet(made.doc, made.layout), made.layout);
      else { ctx.fillStyle = "#3A3F4B"; ctx.fillRect(0, 0, w, h); }
    };
    draw(); if (sheet.logo) loaded([sheet.logo.src]).then(draw); document.fonts.load("10px osifont").then(draw);
    return () => { live = false; };
  }, [made, editing]); // eslint-disable-line react-hooks/exhaustive-deps
  const flip = (v) => setViews((L) => (L.includes(v) ? L.filter((x) => x !== v) : [...L, v]));
  const project = (p) => { upd({ projection: p }); setViews((L) => { const a = p === 3 ? "left" : "right", b = p === 3 ? "right" : "left"; return L.includes(a) && !L.includes(b) ? L.map((x) => (x === a ? b : x)) : L; }); };
  const [askLogo, badLogo] = useLogo((logo) => upd({ logo, frame: true }));
  const pickSheet = (tpl) => { upd({ tpl, ...(tpl ? { frame: true } : {}) }); if (tpl?.projection && tpl.projection !== sheet.projection) project(tpl.projection); };
  const taken = layoutsOf(doc).some((l) => l.name === o.name.trim());
  const create = () => {
    keepTemplate(sheet);
    const mats = given(doc, bodies, sheet.material);
    if (mats) commit((d) => ({ ...d, mats }));
    openDrawing({ ...made.layout, name: o.name.trim() || made.layout.name });
  };
  if (editing) return <DialogContent className={`${DLG} max-w-[1000px]`} onEscapeKeyDown={(e) => { e.preventDefault(); setEditing(false); }} onPointerDownOutside={(e) => e.preventDefault()}><TitleBlockEditor sheet={{ ...sheet, scale: made?.scale || 1 }} onCancel={() => setEditing(false)} onDone={(p) => { upd({ ...p, frame: true }); setEditing(false); }} /></DialogContent>;
  return (
    <DialogContent className={`${DLG} max-w-[1140px]`} data-testid="drawing-modal">
      <Head title="Teknik Resim">Görünüşler ayrı bir paftaya konur, model ve taslak yerinde kalır. Buradaki her şey sonradan da değiştirilebilir.</Head>
      <div className="grid grid-cols-[1fr_430px] gap-4">
        <div className="min-w-0">
          <div className="relative">
            <canvas ref={cv} className="h-[480px] w-full rounded border border-[#2F3746]" data-testid="drawing-preview" />
            {!got && !error && <div className="absolute inset-0 grid place-items-center text-[12px] text-[#D1D7E0]" data-testid="drawing-busy">Görünüşler hesaplanıyor...</div>}
          </div>
          {error && <p className="mt-2 rounded bg-[#3A1518] px-2 py-1 text-[11.5px] text-[#FFB4B4]" data-testid="drawing-error">Görünüş alınamadı: {error}</p>}
          {made?.tight && <p className="mt-2 rounded border border-[#FFB300]/40 bg-[#FFB300]/10 px-2 py-1 text-[11.5px] text-[#FFB300]" data-testid="drawing-warning">Görünüşler bu ölçekte paftaya sığmıyor. Daha büyük kâğıt, daha küçük ölçek ya da daha az görünüş seçin.</p>}
          {o.items && made?.left?.length > 0 && <p className="mt-2 rounded border border-[#FFB300]/40 bg-[#FFB300]/10 px-2 py-1 text-[11.5px] text-[#FFB300]" data-testid="drawing-left">{leftText(made.left.length)}</p>}
          {o.items && made?.noRoom && <p className="mt-2 rounded border border-[#FFB300]/40 bg-[#FFB300]/10 px-2 py-1 text-[11.5px] text-[#FFB300]" data-testid="drawing-noroom">Parça notları için paftada boş yer yok. Daha büyük kâğıt seçin.</p>}
        </div>
        <div className="space-y-3">
          <SheetPick id="drawing-tpl" tpl={sheet.tpl} projection={sheet.projection} onPick={pickSheet} />
          <div className="grid grid-cols-3 gap-2">
            <Lab label="Pafta adı"><input data-testid="drawing-name" value={o.name} onChange={(e) => put({ name: e.target.value })} className={inputCls} /></Lab>
            {sheet.tpl ? <Lab label="Kâğıt"><p data-testid="drawing-size" className="flex h-7 items-center text-[11.5px] text-[#D1D7E0]">{sizeText(sheet.tpl)}</p></Lab> : <Lab label="Kâğıt"><Pick id="drawing-paper" value={sheet.paper} options={PAPERS.map((p) => [p, p])} onChange={(v) => upd({ paper: v })} /></Lab>}
            {!sheet.tpl && <Lab label="Yön"><Pick id="drawing-orient" value={sheet.orient} options={[["landscape", "Yatay"], ["portrait", "Dikey"]]} onChange={(v) => upd({ orient: v })} /></Lab>}
            <Lab label="Ölçek"><Pick id="drawing-scale" value={o.scale || ""} options={[["", made && !o.scale ? `Otomatik (${scaleLabel(made.scale)})` : "Otomatik"], ...SCALES.map((s) => [s, scaleLabel(s)])]} onChange={(v) => put({ scale: v ? +v : null })} /></Lab>
            <Lab label="İzdüşüm"><Pick id="drawing-projection" value={sheet.projection} options={[[1, "Birinci açı"], [3, "Üçüncü açı"]]} onChange={(v) => project(+v)} /></Lab>
            <div className="mt-[18px]"><Tick id="drawing-frame" on={sheet.frame !== false} set={(v) => upd({ frame: v })}>Çerçeve ve antet</Tick></div>
          </div>
          <div className="border-t border-[#2F3746] pt-2">
            <div className="mb-1.5 grid grid-cols-[1fr_auto] items-end gap-2">
              <Lab label="Modelin ön yüzü"><Pick id="drawing-front" value={o.front} options={["front", "back", "left", "right", "top", "bottom"].map((v) => [v, `${VIEW_NAMES[v]} taraf`])} onChange={(v) => put({ front: v })} /></Lab>
              <button data-testid="drawing-turn" onClick={() => put({ turns: (o.turns + 1) % 4 })} title="Ön görünüşü 90° döndür" className="flex h-7 items-center gap-1 rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF]"><Icon name="RotateCw" size={13} />90° döndür</button>
            </div>
            <div className="flex flex-wrap gap-x-3 gap-y-1">
              {Object.entries(VIEW_NAMES).map(([v, l]) => <label key={v} className="flex items-center gap-1.5 text-[11.5px]"><input type="checkbox" data-testid={`drawing-view-${v}`} disabled={v === "front"} checked={views.includes(v)} onChange={() => flip(v)} />{l}</label>)}
            </div>
            <div className="mt-1.5 flex flex-wrap gap-x-3 gap-y-1 text-[#B8C2CF]">
              <Tick id="drawing-hidden" on={o.hidden} set={(v) => put({ hidden: v })}>Görünmeyen kenarlar</Tick>
              <Tick id="drawing-centers" on={o.centers} set={(v) => put({ centers: v })}>Eksen çizgileri</Tick>
              <Tick id="drawing-smooth" on={o.smooth} set={(v) => put({ smooth: v })}>Teğet kenarlar (ince)</Tick>
            </div>
            <div className="mt-1.5 flex flex-col gap-y-1 text-[#B8C2CF]">
              <Tick id="drawing-items" on={o.items} set={(v) => put({ items: v })}>Modeldeki ölçü, tolerans ve notları getir</Tick>
              {likely > 0 && <button data-testid="drawing-standards" onClick={() => setState({ dialog: null, stdPanel: true, lookPanel: null, mode: "3d" })} className="self-start text-left text-[11px] text-[#FFB300] hover:underline">{`Standart ölçülere uyan ${likely} yer daha var. Önce onları inceleyin`}</button>}
              <Tick id="drawing-rest" on={rest} set={(v) => put({ rest: v })}>Kalan ölçüleri de ekle (ön görünüş)</Tick>
            </div>
          </div>
          <div className="border-t border-[#2F3746] pt-2">
            <div className="mb-1 flex items-center justify-between"><p className="text-[11px] text-[#D1D7E0]">Antet bilgileri</p>{!sheet.tpl && <button data-testid="drawing-tb" onClick={() => setEditing(true)} className="flex h-6 items-center gap-1 rounded border border-[#3E485C] px-2 text-[11px] hover:border-[#00E5FF]"><Icon name="PanelBottom" size={12} />Anteti düzenle (firma, alan boyutları)</button>}</div>
            {(!sheet.tpl || sheet.tpl.logo) && <div className="mb-2"><LogoPick id="drawing-logo" logo={sheet.logo} ask={askLogo} bad={badLogo} onRemove={() => upd({ logo: undefined })} /></div>}
            <div className="grid max-h-[214px] grid-cols-3 gap-x-2 gap-y-1.5 overflow-y-auto pr-1">
              <datalist id="drawing-mats">{materialNames(doc).map((m) => <option key={m} value={m} />)}</datalist>
              {fieldsOf(sheet).map(([k, l]) => <Lab key={k} label={l}><input data-testid={`drawing-f-${k}`} value={valueOf(sheet, k) ?? ""} list={k === "material" ? "drawing-mats" : undefined} onChange={(e) => (k === "material" ? setMaterial(e.target.value) : upd({ [k]: e.target.value }))} className={inputCls} /></Lab>)}
            </div>
          </div>
          <div className="flex justify-end"><button data-testid="drawing-create" disabled={!made || taken} onClick={create} className={MAIN}>{taken ? "Bu adda bir pafta var" : "Paftayı oluştur"}</button></div>
        </div>
      </div>
    </DialogContent>
  );
};
