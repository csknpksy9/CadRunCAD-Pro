// The title block as the person wants it: what each cell shows, how large it is, the company and its logo.
import { useEffect, useMemo, useRef, useState } from "react";
import { log } from "@/cad/store";
import { drawTitleBlock, sheetGeom } from "@/cad/sheet";
import { CONTENTS, ISO, LABELS, MIN, addRow, borderAt, isOwn, keepTemplate, moveBorder, removed, resized, setCell, setSide, sizeOf, split, template } from "@/cad/titleblock";
import { loaded } from "@/cad/pictures";
import { pickFile, readLogo } from "@/cad/io";
import { uid } from "@/cad/geom";
import { Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const BTN = "flex h-7 items-center justify-center gap-1 rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF] disabled:opacity-40 disabled:hover:border-[#3E485C]";
const Lab = ({ label, children, className = "" }) => <label className={`flex flex-col gap-0.5 text-[10.5px] text-[#8C97A7] ${className}`}>{label}{children}</label>;
// A number that is taken when it is finished, not while it is typed
const Num = ({ id, value, onDone, ...p }) => {
  const [t, setT] = useState(null), done = () => { const v = +String(t).replace(",", "."); if (t !== null && Number.isFinite(v) && v > 0) onDone(v); setT(null); };
  return <input data-testid={id} className={inputCls} value={t ?? String(value).replace(".", ",")} onChange={(e) => setT(e.target.value)} onBlur={done} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); done(); } }} {...p} />;
};
const PAD = 14;

export const TitleBlockEditor = ({ sheet: given, onDone, onCancel }) => {
  const [sheet, setSheet] = useState(given), [sel, setSel] = useState(null), [past, setPast] = useState([]), [hot, setHot] = useState(null), [keepIt, setKeepIt] = useState(true), [seen, setSeen] = useState(0);
  const cv = useRef(null), box = useRef(null), drag = useRef(null), [wide, setWide] = useState(860);
  const tb = sheet.tb?.cells?.length ? sheet.tb : ISO, cell = tb.cells.find((c) => c.id === sel), frame = sheetGeom(sheet).frame;
  const k = Math.min((wide - 2 * PAD) / tb.w, 300 / tb.h), H = tb.h * k + 2 * PAD, ox = (wide - tb.w * k) / 2;
  const put = (patch, step = true) => { if (step) setPast((L) => [...L.slice(-60), sheet]); setSheet((s) => ({ ...s, ...patch })); };
  const shape = (t, step) => t !== tb && put({ tb: t }, step);
  const undo = () => { if (past.length) { setSheet(past[past.length - 1]); setPast(past.slice(0, -1)); } };
  useEffect(() => { const w = new ResizeObserver(([b]) => setWide(Math.round(b.contentRect.width))); w.observe(box.current); return () => w.disconnect(); }, []);
  const logo = sheet.logo?.src;
  useEffect(() => { let live = true; if (logo) loaded([logo]).then(() => live && setSeen((n) => n + 1)); return () => { live = false; }; }, [logo]);
  useEffect(() => { document.fonts.load("10px osifont").then(() => setSeen((n) => n + 1)); }, []);
  const shown = useMemo(() => ({ ...sheet, tb }), [sheet, tb]);
  useEffect(() => {
    const c = cv.current; if (!c) return;
    const r = window.devicePixelRatio || 1, ctx = c.getContext("2d");
    c.width = wide * r; c.height = H * r; ctx.scale(r, r);
    ctx.fillStyle = "#3A3F4B"; ctx.fillRect(0, 0, wide, H);
    ctx.save(); ctx.translate(ox, PAD); ctx.scale(k, k);
    drawTitleBlock(ctx, shown, { tb, x: 0, y: 0 });
    if (cell) { ctx.fillStyle = "rgba(0,140,255,0.16)"; ctx.fillRect(cell.x, cell.y, cell.w, cell.h); ctx.strokeStyle = "#0090ff"; ctx.lineWidth = 2 / k; ctx.strokeRect(cell.x, cell.y, cell.w, cell.h); }
    if (hot) { ctx.strokeStyle = "#FF6A00"; ctx.lineWidth = 3 / k; ctx.beginPath(); if (hot.axis === "x") { ctx.moveTo(hot.at, hot.from); ctx.lineTo(hot.at, hot.to); } else { ctx.moveTo(hot.from, hot.at); ctx.lineTo(hot.to, hot.at); } ctx.stroke(); }
    ctx.restore();
  }, [shown, tb, cell, hot, wide, H, k, ox, seen]);
  const at = (e) => { const r = cv.current.getBoundingClientRect(); return [(e.clientX - r.left - ox) / k, (e.clientY - r.top - PAD) / k]; };
  const down = (e) => {
    const p = at(e), b = borderAt(tb, p, 5 / k);
    if (b) { cv.current.setPointerCapture(e.pointerId); setPast((L) => [...L.slice(-60), sheet]); drag.current = { b, tb, x: e.clientX, y: e.clientY, k }; return setHot(b); }
    const c = tb.cells.find((q) => p[0] >= q.x && p[0] <= q.x + q.w && p[1] >= q.y && p[1] <= q.y + q.h);
    setSel(c?.id || null);
  };
  const move = (e) => {
    const g = drag.current;
    if (!g) return setHot(borderAt(tb, at(e), 5 / k));
    // half millimetres, or level with another border
    const { b } = g, raw = (b.axis === "x" ? e.clientX - g.x : e.clientY - g.y) / g.k, [q, s] = b.axis === "x" ? ["x", "w"] : ["y", "h"];
    const level = e.altKey ? undefined : g.tb.cells.filter((c) => !b.before.includes(c.id) && !b.after.includes(c.id)).flatMap((c) => [c[q], c[q] + c[s]]).find((v) => Math.abs(v - b.at) > 0.01 && Math.abs(v - b.at - raw) < 4 / g.k);
    shape(moveBorder(g.tb, b, level !== undefined ? level - b.at : Math.round(raw * 2) / 2), false);
    setHot(null);
  };
  const up = () => { drag.current = null; setHot(null); };
  const content = (v) => shape(setCell(tb, sel, { key: v === "own" ? uid("f_") : v, label: v === "own" ? "Yeni alan" : undefined, size: undefined, text: undefined }));
  const pickLogo = async () => {
    const f = await pickFile("image/*"); if (!f) return;
    try { put({ logo: await readLogo(f) }); } catch (e) { log(`Logo okunamadı: ${e.message}`, "err"); setBad(`Logo okunamadı: ${e.message}`); }
  };
  const [bad, setBad] = useState(null);
  const own = template(), saved = own.tb || own.logo || own.company, tooBig = tb.w > frame.w + 0.01 || tb.h > frame.h * 0.8;
  const done = () => { if (keepIt && !keepTemplate(shown, ["owner", "company", "logo", "tb"])) log("Antet sonraki çizimler için saklanamadı: tarayıcının yeri dolu", "warn"); onDone({ owner: sheet.owner, company: sheet.company, logo: sheet.logo, tb: tb === ISO ? undefined : tb, ...Object.fromEntries(Object.entries(sheet).filter(([q]) => isOwn(q))) }); };
  return (
    <div className="min-w-0 space-y-3" data-testid="tb-editor" onKeyDown={(e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z" && !/INPUT|TEXTAREA/.test(e.target.tagName)) { e.preventDefault(); undo(); } }}>
      <Head title="Anteti Düzenle">Alanların sınırlarını sürükleyerek boyutlarını değiştirin. İçeriğini değiştirmek istediğiniz alana tıklayın.</Head>
      <div ref={box} className="min-w-0 overflow-hidden"><canvas ref={cv} data-testid="tb-canvas" style={{ width: wide, height: H, cursor: hot ? (hot.axis === "x" ? "col-resize" : "row-resize") : "default", touchAction: "none" }} className="rounded border border-[#2F3746]" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerLeave={() => !drag.current && setHot(null)} /></div>
      {tooBig && <p className="rounded border border-[#FFB300]/40 bg-[#FFB300]/10 px-2 py-1 text-[11.5px] text-[#FFB300]" data-testid="tb-toobig">Antet bu kâğıdın çerçevesinden büyük; paftada sığacak kadar küçültülür.</p>}
      <div className="grid grid-cols-3 gap-4">
        <div className="space-y-2" data-testid="tb-cell">
          <p className="text-[11px] text-[#D1D7E0]">{cell ? "Seçili alan" : "Alan seçilmedi"}</p>
          {cell && <>
            <Lab label="Gösterdiği bilgi"><select data-testid="tb-content" className={inputCls} value={isOwn(cell.key) ? "own" : cell.key} onChange={(e) => content(e.target.value)}>{CONTENTS.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></Lab>
            <div className="grid grid-cols-3 gap-2">
              <Lab label="Genişlik mm"><Num id="tb-w" value={cell.w} onDone={(v) => shape(setSide(tb, sel, "w", v))} /></Lab>
              <Lab label="Yükseklik mm"><Num id="tb-h" value={cell.h} onDone={(v) => shape(setSide(tb, sel, "h", v))} /></Lab>
              <Lab label="Yazı mm"><Num id="tb-size" value={sizeOf(cell)} onDone={(v) => shape(setCell(tb, sel, { size: Math.min(20, Math.max(1.2, v)) }))} /></Lab>
            </div>
            {!["logo", "projection"].includes(cell.key) && <Lab label="Alanın adı"><input data-testid="tb-label" className={inputCls} value={cell.label ?? LABELS[cell.key] ?? ""} onChange={(e) => shape(setCell(tb, sel, { label: e.target.value }))} /></Lab>}
            {isOwn(cell.key) && <Lab label="Değeri (bu çizimde)"><input data-testid="tb-value" className={inputCls} value={sheet[cell.key] ?? ""} onChange={(e) => put({ [cell.key]: e.target.value })} /></Lab>}
            {cell.key === "text" && <Lab label="Yazı"><textarea data-testid="tb-text" rows={2} className={`${inputCls} h-auto py-1`} value={cell.text ?? ""} onChange={(e) => shape(setCell(tb, sel, { text: e.target.value }))} /></Lab>}
            <div className="flex flex-wrap gap-2">
              <button data-testid="tb-split-w" className={BTN} disabled={cell.w < 2 * MIN} onClick={() => { const r = split(tb, sel, "w"); shape(r.tb); setSel(r.id); }}><Icon name="Columns2" size={13} />Yana böl</button>
              <button data-testid="tb-split-h" className={BTN} disabled={cell.h < 2 * MIN} onClick={() => { const r = split(tb, sel, "h"); shape(r.tb); setSel(r.id); }}><Icon name="Rows2" size={13} />Alta böl</button>
              <button data-testid="tb-remove" className={BTN} onClick={() => { shape(removed(tb, sel)); setSel(null); }}><Icon name="Trash2" size={13} />Alanı sil</button>
            </div>
          </>}
        </div>
        <div className="space-y-2">
          <p className="text-[11px] text-[#D1D7E0]">Firma</p>
          <Lab label="Firma adı (yasal sahip)"><input data-testid="tb-owner" className={inputCls} value={sheet.owner ?? ""} onChange={(e) => put({ owner: e.target.value })} /></Lab>
          <Lab label="Firma bilgisi (adres, telefon, web; her satır ayrı)"><textarea data-testid="tb-company" rows={3} className={`${inputCls} h-auto py-1`} value={sheet.company ?? ""} onChange={(e) => put({ company: e.target.value })} /></Lab>
          <div className="flex items-center gap-2">
            <button data-testid="tb-logo" className={BTN} onClick={pickLogo}><Icon name="Image" size={13} />{sheet.logo ? "Logoyu değiştir" : "Logo ekle"}</button>
            {sheet.logo && <><img src={sheet.logo.src} alt="Logo" data-testid="tb-logo-shown" className="h-7 max-w-[90px] rounded bg-white object-contain p-0.5" /><button data-testid="tb-logo-remove" className={BTN} onClick={() => put({ logo: undefined })}>Kaldır</button></>}
          </div>
          {bad && <p className="text-[11px] text-[#FFB4B4]">{bad}</p>}
          <p className="text-[10.5px] text-[#8C97A7]">Logo ve firma bilgisi yasal sahip alanında görünür. Kendi alanlarında dursun isterseniz bir alanın bilgisini Logo ya da Firma bilgisi yapın.</p>
        </div>
        <div className="space-y-2">
          <p className="text-[11px] text-[#D1D7E0]">Antetin tamamı</p>
          <div className="grid grid-cols-2 gap-2">
            <Lab label="Genişlik mm"><Num id="tb-all-w" value={tb.w} onDone={(v) => shape(resized(tb, v, tb.h))} /></Lab>
            <Lab label="Yükseklik mm"><Num id="tb-all-h" value={tb.h} onDone={(v) => shape(resized(tb, tb.w, v))} /></Lab>
          </div>
          <div className="flex flex-wrap gap-2">
            <button data-testid="tb-row" className={BTN} onClick={() => { const r = addRow(tb); shape(r.tb); setSel(r.id); }}><Icon name="Plus" size={13} />Üste satır ekle</button>
            <button data-testid="tb-undo" className={BTN} disabled={!past.length} onClick={undo}><Icon name="Undo2" size={13} />Geri al</button>
            <button data-testid="tb-iso" className={BTN} onClick={() => { shape(ISO); setSel(null); }}>ISO düzenine dön</button>
            {saved && <button data-testid="tb-saved" className={BTN} onClick={() => { put(Object.fromEntries(["owner", "company", "logo", "tb"].filter((q) => own[q]).map((q) => [q, own[q]]))); setSel(null); }}>Kayıtlı anteti getir</button>}
          </div>
          <label className="flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid="tb-keep" checked={keepIt} onChange={(e) => setKeepIt(e.target.checked)} />Sonraki çizimlerde de bu antet gelsin</label>
        </div>
      </div>
      <div className="flex justify-end gap-2"><button data-testid="tb-cancel" className={`${BTN} h-8 px-4`} onClick={onCancel}>Vazgeç</button><button data-testid="tb-done" className={MAIN} onClick={done}>Anteti uygula</button></div>
    </div>
  );
};
