// Dialogs of the drafting side: text, styles, hatch, drafting settings, quick select, attributes.
import { useEffect, useRef, useState } from "react";
import { DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { useStore, setState, getState, setEntities, commit, log, selectable } from "@/cad/store";
import { HATCH_NAMES, bbox, samplePts, byGap, deg, rad, uid, entLength, entArea, isClosed } from "@/cad/geom";
import { ARROWS } from "@/cad/dims";
import { FONTS } from "@/cad/font";
import { FIELD_NAMES } from "@/cad/fields";
import { codes } from "@/cad/commands2d";
import { attdefs } from "@/cad/commandsDraft";
import { ltypesOf, drawEntity, makeView } from "@/cad/render2d";
import { RICH_COLORS, escapeRich, plainRich } from "@/cad/richtext";

export const DLG = "border border-[#2F3746] bg-[#1A1E27] text-[#D1D7E0] sm:rounded-md max-h-[92vh] overflow-y-auto";
export const inputCls = "h-7 w-full rounded border border-[#2F3746] bg-[#0F1217] px-2 text-[11.5px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]";
export const MAIN = "h-8 rounded bg-[#00E5FF] px-4 text-[12px] font-semibold text-[#0B0D10] hover:bg-[#5cefff] disabled:opacity-40";
const PLAIN = "h-7 rounded border border-[#3E485C] px-3 text-[11.5px] hover:border-[#00E5FF]";
const close = () => setState({ dialog: null, editId: null, textDraft: null });
const L = ({ label, children, className = "" }) => <label className={`flex flex-col gap-1 text-[11px] text-[#8C97A7] ${className}`}>{label}{children}</label>;
const Pick = ({ id, value, options, onChange }) => <select data-testid={id} value={value} onChange={(e) => onChange(e.target.value)} className={inputCls}>{options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>;
const In = ({ id, ...p }) => <input data-testid={id} className={inputCls} {...p} />;
const Check = ({ id, label, value, onChange }) => <label className="flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid={id} checked={!!value} onChange={(e) => onChange(e.target.checked)} />{label}</label>;
export const Head = ({ title, children }) => <DialogHeader><DialogTitle className="text-[14px] text-white">{title}</DialogTitle><DialogDescription className="text-[11px] text-[#8C97A7]">{children}</DialogDescription></DialogHeader>;
const numOf = (s) => +String(s).replace(",", ".");

const SYMBOLS = ["Ø", "±", "°", "×", "²", "³", "µ", "∠", "⊥", "∥", "≤", "≥", "≈"];
// The paragraph as it will stand on the drawing
const RichPreview = ({ f, wf }) => {
  const cv = useRef(null);
  useEffect(() => {
    const c = cv.current, W = 520, H = 96, d = window.devicePixelRatio || 1, ctx = c.getContext("2d"), e = { type: "text", rich: true, p: [0, 0], rot: 0, h: numOf(f.h) || 2.5, wrap: numOf(f.wrap) || undefined, align: f.align, st: f.st, text: codes(f.text), color: "#E6EDF3", layer: "0" };
    c.width = W * d; c.height = H * d; ctx.setTransform(d, 0, 0, d, 0, 0); ctx.clearRect(0, 0, W, H);
    if (!f.text.trim()) return;
    const b = bbox(samplePts(e)), k = Math.min(18 / e.h, (W - 24) / Math.max(b[2] - b[0], 1e-6), (H - 16) / Math.max(b[3] - b[1], 1e-6));
    drawEntity(ctx, makeView((b[0] + b[2]) / 2, (b[1] + b[3]) / 2, k, W, H), getState().doc, e);
  }, [f, wf]);
  return <canvas ref={cv} data-testid="text-preview" style={{ width: 520, height: 96 }} className="rounded border border-[#2F3746] bg-[#0B0D10]" />;
};
const FORMATS = [["bold", "K", "Kalın", "font-bold"], ["italic", "T", "İtalik", "italic"], ["under", "A", "Altı çizili", "underline"], ["over", "Ü", "Üstü çizili", "overline"], ["strike", "S", "Ortası çizili", "line-through"], ["stack", "½", "Seçili a/b yazısını kesir yapar, a^b üst ve alt sapma olur", ""]];
export const TextDialog = () => {
  const { editId, textDraft } = getState(), doc = getState().doc;
  const e = editId ? doc.entities.find((x) => x.id === editId) : textDraft;
  const [f, setF] = useState(() => ({ text: e ? String(e.type === "attdef" ? e.def : e.type === "dim" ? e.text ?? "<>" : e.text) : "", h: e?.h, wrap: e?.wrap ? +e.wrap.toFixed(2) : "", rot: +deg(e?.rot || 0).toFixed(3), align: e?.align || "left", st: e?.st || "", rich: !!e?.rich }));
  if (!e) return null;
  const isText = e.type === "text" || e.type === "attdef", set = (k, v) => setF((x) => ({ ...x, [k]: v }));
  const ok = () => {
    const text = codes(f.text).replace(/\s+$/, "");
    if (!text && !editId) return close();
    const h = numOf(f.h), n = { ...e, text: e.type === "dim" && (!text || text === "<>") ? undefined : text };
    if (e.type === "attdef") Object.assign(n, { text: undefined, def: text });
    if (isText) Object.assign(n, { h: h > 0 ? h : e.h, wrap: numOf(f.wrap) > 0 ? numOf(f.wrap) : undefined, rot: rad(numOf(f.rot) || 0), align: f.align === "left" ? undefined : f.align, st: f.st || undefined, rich: f.rich || undefined });
    setEntities((l) => (editId ? l.map((x) => (x.id === editId ? n : x)) : [...l, { layer: doc.currentLayer, color: doc.curColor || "BYLAYER", ...n, id: uid() }]));
    close();
  };
  const put = (s) => { const t = document.querySelector("[data-testid=text-body]"), a = t?.selectionStart ?? f.text.length, b = t?.selectionEnd ?? a; set("text", f.text.slice(0, a) + s + f.text.slice(b)); setTimeout(() => { t?.focus(); t?.setSelectionRange(a + s.length, a + s.length); }, 0); };
  // puts codes around the selected words; the first use turns the text into a formatted one
  const format = (kind, v) => {
    const t = document.querySelector("[data-testid=text-body]"), esc = f.rich ? (s) => s : escapeRich, a = t?.selectionStart ?? 0, b = t?.selectionEnd ?? f.text.length, whole = a === b, pre = whole ? "" : esc(f.text.slice(0, a)), mid = esc(whole ? f.text : f.text.slice(a, b)), post = whole ? "" : esc(f.text.slice(b));
    const font = { "Liberation Sans": "Arial", "Liberation Serif": "Times New Roman" }[doc.styles?.[f.st]?.font] || "ISOCPEUR";
    const n = kind === "stack" ? (/[/^#]/.test(mid) ? `\\S${mid};` : null) : `{${{ bold: `\\f${font}|b1|i0;`, italic: `\\f${font}|b0|i1;`, under: "\\L", over: "\\O", strike: "\\K", color: `\\C${v};`, size: `\\H${v}x;` }[kind]}${mid}}`;
    if (!n) return log("Kesir için önce 1/2, +0,1^-0,2 veya 3#4 gibi bir yazı seçin", "warn");
    setF((x) => ({ ...x, rich: true, text: pre + n + post }));
    setTimeout(() => { t?.focus(); t?.setSelectionRange(pre.length, pre.length + n.length); }, 0);
  };
  const sel = "h-6 rounded border border-[#2F3746] bg-[#0F1217] text-[11px]";
  return (
    <DialogContent className={`${DLG} max-w-[560px]`} data-testid="text-modal" onKeyDown={(k) => { k.stopPropagation(); if (k.key === "Enter" && k.ctrlKey) ok(); }}>
      <Head title={editId ? "Metni düzenle" : "Çok satırlı metin"}>{e.type === "dim" ? "<> ölçülen değerin yeridir. " : ""}Ctrl+Enter ile tamamlanır. %%c Ø, %%d °, %%p ± olarak yazılır.</Head>
      <textarea data-testid="text-body" autoFocus rows={6} value={f.text} onChange={(x) => set("text", x.target.value)} className="w-full rounded border border-[#2F3746] bg-[#0F1217] p-2 text-[13px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]" style={{ fontFamily: "osifont, sans-serif" }} />
      {e.type === "text" && (
        <div className="flex flex-wrap items-center gap-1" onMouseDown={(k) => k.target.tagName === "BUTTON" && k.preventDefault()}>
          {FORMATS.map(([k, t, tip, cls]) => <button key={k} data-testid={`text-${k}`} title={tip} onClick={() => format(k)} className={`h-6 min-w-6 rounded border border-[#2F3746] px-1.5 text-[12px] hover:border-[#00E5FF] ${cls}`}>{t}</button>)}
          <select data-testid="text-color" value="" title="Seçili yazının rengi" onChange={(x) => format("color", x.target.value)} className={sel}><option value="">Renk…</option>{RICH_COLORS.map(([n, l]) => <option key={n} value={n}>{l}</option>)}</select>
          <select data-testid="text-size" value="" title="Seçili yazının boyu" onChange={(x) => format("size", x.target.value)} className={sel}><option value="">Boy…</option>{["0.5", "0.7", "1.4", "2"].map((n) => <option key={n} value={n}>{n.replace(".", ",")} kat</option>)}</select>
          {f.rich && <button data-testid="text-plain" onClick={() => setF((x) => ({ ...x, rich: false, text: plainRich(x.text) }))} className="h-6 rounded border border-[#2F3746] px-1.5 text-[11px] hover:border-[#00E5FF]">Biçimi temizle</button>}
        </div>
      )}
      {f.rich && <RichPreview f={f} />}
      <div className="flex flex-wrap items-center gap-1">
        {SYMBOLS.map((s) => <button key={s} onClick={() => put(s)} className="h-6 min-w-6 rounded border border-[#2F3746] px-1.5 text-[12px] hover:border-[#00E5FF]">{s}</button>)}
        {isText && <select data-testid="text-field" value="" onChange={(x) => x.target.value && put(`%<${x.target.value}>%`)} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] text-[11px]"><option value="">Alan ekle…</option>{FIELD_NAMES.filter(([k]) => k !== "alan" && k !== "uzunluk").map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
      </div>
      {isText && (
        <div className="grid grid-cols-5 gap-2">
          <L label="Yükseklik"><In id="text-h" value={f.h} onChange={(x) => set("h", x.target.value)} /></L>
          <L label="Satır genişliği"><In id="text-wrap" value={f.wrap} placeholder="sınırsız" onChange={(x) => set("wrap", x.target.value)} /></L>
          <L label="Açı (°)"><In id="text-rot" value={f.rot} onChange={(x) => set("rot", x.target.value)} /></L>
          <L label="Hiza"><Pick id="text-align" value={f.align} onChange={(v) => set("align", v)} options={[["left", "Sol"], ["center", "Orta"], ["right", "Sağ"]]} /></L>
          <L label="Stil"><Pick id="text-style" value={f.st} onChange={(v) => set("st", v)} options={[["", "Standart"], ...Object.keys(doc.styles || {}).map((n) => [n, n])]} /></L>
        </div>
      )}
      <div className="flex gap-2"><button data-testid="text-ok" onClick={ok} className={MAIN}>Tamam</button><button onClick={close} className={PLAIN}>Vazgeç</button></div>
    </DialogContent>
  );
};

// A named set of values with new, delete and make-current; used by text and dimension styles.
function useStyles(key, curKey, first) {
  const doc = useStore((s) => s.doc), list = doc[key] || {}, cur = doc[curKey] || "";
  const upd = (patch) => commit((d) => ({ ...d, ...patch(d) }));
  return {
    list, cur, use: (n) => upd(() => ({ [curKey]: n || null })),
    set: (n, p) => upd((d) => ({ [key]: { ...d[key], [n]: { ...d[key][n], ...p } } })),
    add: (n) => n && !list[n] && upd((d) => ({ [key]: { ...d[key], [n]: { ...(d[key]?.[cur] || first(d)) } }, [curKey]: n })),
    del: (n) => {
      const k = key === "styles" ? "st" : "ds", all = [doc.entities, doc.model || [], ...(doc.layouts || []).map((x) => x.entities || []), ...Object.values(doc.blocks).map((b) => b.entities)];
      if (all.some((l) => l.some((e) => e[k] === n))) return log(`"${n}" stili kullanılıyor, silinemez`, "err");
      return upd((d) => { const { [n]: _, ...rest } = d[key]; return { [key]: rest, [curKey]: d[curKey] === n ? null : d[curKey] }; });
    },
  };
}
const StyleBar = ({ S, base }) => {
  const [name, setName] = useState("");
  return (
    <div className="flex items-end gap-2">
      <L label="Geçerli stil" className="flex-1"><Pick id="style-current" value={S.cur} onChange={S.use} options={[["", base], ...Object.keys(S.list).map((n) => [n, n])]} /></L>
      <L label="Yeni stil adı" className="flex-1"><In id="style-name" value={name} onChange={(e) => setName(e.target.value)} /></L>
      <button data-testid="style-add" className={PLAIN} onClick={() => { S.add(name.trim()); setName(""); }}>Ekle</button>
      <button data-testid="style-delete" className={PLAIN} disabled={!S.cur} onClick={() => S.del(S.cur)}>Sil</button>
    </div>
  );
};
const LateIn = ({ id, value, onChange, ...p }) => <input key={String(value)} data-testid={id} defaultValue={value ?? ""} onBlur={(e) => e.target.value !== String(value ?? "") && onChange(e.target.value)} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} className={inputCls} {...p} />;

export const StyleDialog = () => {
  const S = useStyles("styles", "curStyle", () => ({ font: "osifont", wf: 1, ob: 0, h: 0 })), s = S.list[S.cur];
  return (
    <DialogContent className={`${DLG} max-w-[540px]`} data-testid="style-modal">
      <Head title="Yazı stilleri">Stili değiştirmek, onu kullanan bütün metinleri değiştirir.</Head>
      <StyleBar S={S} base="Standart (osifont, ISO 3098)" />
      {s && <>
        <div className="grid grid-cols-4 gap-2">
          <L label="Yazı tipi" className="col-span-2"><Pick id="style-font" value={s.font} onChange={(v) => S.set(S.cur, { font: v })} options={Object.entries(FONTS).map(([k, f]) => [k, f.label])} /></L>
          <L label="Genişlik oranı"><LateIn id="style-wf" value={s.wf} onChange={(v) => numOf(v) > 0 && S.set(S.cur, { wf: numOf(v) })} /></L>
          <L label="Eğim (°)"><LateIn id="style-ob" value={+deg(s.ob || 0).toFixed(2)} onChange={(v) => Math.abs(numOf(v)) < 80 && S.set(S.cur, { ob: rad(numOf(v)) })} /></L>
          <L label="Sabit yükseklik (0: sorulur)" className="col-span-2"><LateIn id="style-h" value={s.h || 0} onChange={(v) => S.set(S.cur, { h: numOf(v) || 0 })} /></L>
        </div>
        <div className="overflow-hidden rounded border border-[#2F3746] bg-[#0B0D10] p-3 text-[22px] text-white" data-testid="style-sample"><span style={{ fontFamily: `"${s.font}"`, display: "inline-block", transformOrigin: "left", transform: `scaleX(${s.wf}) skewX(${-deg(s.ob || 0)}deg)` }}>AaBbÇçĞğİı 0123 Ø25 ±0,1</span></div>
      </>}
    </DialogContent>
  );
};

export const DimStyleDialog = () => {
  const doc = useStore((s) => s.doc), S = useStyles("dimstyles", "curDim", (d) => ({ th: d.settings.dimtxt, prec: d.settings.dimprec, dsep: d.settings.dimdsep }));
  const named = S.list[S.cur], G = doc.settings, v = named || { th: G.dimtxt, prec: G.dimprec, dsep: G.dimdsep };
  const plain = { th: "dimtxt", prec: "dimprec", dsep: "dimdsep" };
  const set = (k, x) => (named ? S.set(S.cur, { [k]: x }) : setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, [plain[k]]: x } }, dirty: true })));
  const heights = [2.5, 3.5, 5, 7, 10].map((h) => [h, `${String(h).replace(".", ",")} mm`]), hs = (x) => (heights.some(([h]) => h === x) ? heights : [[x, `${x} mm`], ...heights]);
  const N = (k, label, def) => <L label={label}><LateIn id={`dimstyle-${k}`} value={v[k] ?? ""} placeholder={String(def).replace(".", ",")} onChange={(x) => set(k, x.trim() === "" ? undefined : numOf(x))} /></L>;
  return (
    <DialogContent className={`${DLG} max-w-[600px]`} data-testid="dimstyle-modal">
      <Head title="Ölçü stili (ISO 129-1)">Yükseklikler kâğıt üzerindeki değerlerdir (ISO 3098). Adlı bir stil değişince onu kullanan ölçüler de değişir.</Head>
      <StyleBar S={S} base="Standart (ISO)" />
      <div className="grid grid-cols-3 gap-3">
        <L label="Ölçü ve sembol yazısı"><Pick id="dimstyle-dimtxt" value={v.th} onChange={(x) => set("th", +x)} options={hs(v.th)} /></L>
        <L label="Ondalık basamak"><Pick id="dimstyle-dimprec" value={v.prec ?? 2} onChange={(x) => set("prec", +x)} options={[0, 1, 2, 3, 4].map((n) => [n, n])} /></L>
        <L label="Ondalık işareti"><Pick id="dimstyle-dimdsep" value={v.dsep || ","} onChange={(x) => set("dsep", x)} options={[[",", "Virgül (ISO)"], [".", "Nokta"]]} /></L>
        {named ? <>
          <L label="Ok"><Pick id="dimstyle-arrow" value={v.arrow || ""} onChange={(x) => set("arrow", x || undefined)} options={ARROWS} /></L>
          <L label="Metnin yeri"><Pick id="dimstyle-tad" value={v.tad || "above"} onChange={(x) => set("tad", x === "above" ? undefined : x)} options={[["above", "Çizginin üstünde (ISO)"], ["center", "Çizginin ortasında"]]} /></L>
          {N("lfac", "Uzunluk çarpanı", 1)}
          {N("exo", "Uzatma çizgisi boşluğu (mm)", v.th * 0.25)}{N("exe", "Uzatma çizgisi taşması (mm)", v.th * 0.8)}
          <L label="Son ek"><LateIn id="dimstyle-suf" value={v.suf || ""} onChange={(x) => set("suf", x || undefined)} /></L>
          <Check id="dimstyle-zeros" label="Sondaki sıfırlar yazılsın" value={v.zeros} onChange={(x) => set("zeros", x || undefined)} />
        </> : <L label="Metin yüksekliği"><Pick id="dimstyle-textH" value={G.textH} onChange={(x) => setState((s) => ({ doc: { ...s.doc, settings: { ...s.doc.settings, textH: +x } }, dirty: true }))} options={hs(G.textH)} /></L>}
      </div>
      {!named && <div className="text-[11px] text-[#8C97A7]">Ok biçimi, çarpan ve son ek gibi ayarlar için yeni bir stil ekleyin.</div>}
    </DialogContent>
  );
};

export const HatchDialog = () => {
  const id = useStore((s) => s.editId), e = useStore((s) => s.doc.entities.find((x) => x.id === s.editId)), [q, setQ] = useState("");
  if (!e) return null;
  const upd = (p) => setEntities((l) => l.map((x) => (x.id === id ? { ...x, ...p } : x))), names = HATCH_NAMES.filter((n) => n.includes(q.toUpperCase()));
  return (
    <DialogContent className={`${DLG} max-w-[460px]`} data-testid="hatch-modal">
      <Head title={e.grad ? "Geçişli dolgu" : "Tarama"}>Değişiklikler çizimde hemen görünür.</Head>
      {e.grad ? (
        <div className="grid grid-cols-3 gap-3">
          <L label="Renk 1"><input type="color" data-testid="hatch-c1" value={e.grad.c1} onChange={(x) => upd({ grad: { ...e.grad, c1: x.target.value } })} className="h-7 w-full bg-transparent" /></L>
          <L label="Renk 2"><input type="color" data-testid="hatch-c2" value={e.grad.c2} onChange={(x) => upd({ grad: { ...e.grad, c2: x.target.value } })} className="h-7 w-full bg-transparent" /></L>
          <L label="Açı (°)"><LateIn id="hatch-ga" value={+deg(e.grad.a || 0).toFixed(2)} onChange={(v) => upd({ grad: { ...e.grad, a: rad(numOf(v) || 0) } })} /></L>
        </div>
      ) : <>
        <In id="hatch-find" placeholder={`${HATCH_NAMES.length} desen içinde ara`} value={q} onChange={(x) => setQ(x.target.value)} />
        <div className="grid max-h-[200px] grid-cols-3 gap-1 overflow-y-auto">
          {names.map((n) => <button key={n} data-testid={`hatch-p-${n}`} onClick={() => upd({ pattern: n, pat: undefined, scale: byGap({ pattern: n }) === byGap(e) ? e.scale : byGap({ pattern: n }) ? 2 : 1 })} className={`truncate rounded border px-1.5 py-1 text-left font-mono text-[10.5px] ${e.pattern === n ? "border-[#00E5FF] text-[#00E5FF]" : "border-[#2F3746] hover:border-[#00E5FF]"}`}>{n}</button>)}
        </div>
        {e.pattern !== "SOLID" && <div className="grid grid-cols-2 gap-3">
          <L label={byGap(e) ? "Çizgi aralığı (mm)" : "Desen ölçeği"}><LateIn id="hatch-scale" value={e.scale} onChange={(v) => numOf(v) > 0 && upd({ scale: numOf(v) })} /></L>
          <L label="Ek açı (°)"><LateIn id="hatch-angle" value={+deg(e.angle || 0).toFixed(3)} onChange={(v) => upd({ angle: rad(numOf(v) || 0) })} /></L>
        </div>}
      </>}
      <button data-testid="hatch-ok" onClick={close} className={MAIN}>Tamam</button>
    </DialogContent>
  );
};

const SNAPS = [["end", "Uç nokta (END)"], ["mid", "Orta nokta (MID)"], ["cen", "Merkez (CEN)"], ["gcen", "Geometrik merkez (GCE)"], ["node", "Düğüm (NOD)"], ["quad", "Çeyrek (QUA)"], ["int", "Kesişim (INT)"], ["ext", "Uzantı (EXT)"], ["ins", "Ekleme (INS)"], ["perp", "Dik (PER)"], ["tan", "Teğet (TAN)"], ["near", "En yakın (NEA)"], ["par", "Paralel (PAR)"]];
export const SettingsDialog = () => {
  const s = useStore((x) => x), snaps = s.snaps;
  return (
    <DialogContent className={`${DLG} max-w-[520px]`} data-testid="dsettings-modal">
      <Head title="Çizim ayarları">Bir noktayı bir kez başka kenetlemeyle almak için komut içinde END, MID, TAN gibi kısaltmasını yazın.</Head>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1.5">
        <Check id="ds-osnap" label="Nesne kenetleme (F3)" value={s.osnap} onChange={(v) => setState({ osnap: v })} />
        <Check id="ds-otrack" label="Nesne izleme (F11)" value={s.otrack} onChange={(v) => setState({ otrack: v })} />
      </div>
      <div className="grid grid-cols-2 gap-x-4 gap-y-1 rounded border border-[#2F3746] p-2">
        {SNAPS.map(([k, l]) => <Check key={k} id={`ds-snap-${k}`} label={l} value={snaps[k]} onChange={(v) => setState({ snaps: { ...getState().snaps, [k]: v } })} />)}
        <div className="col-span-2 flex gap-2 pt-1"><button className={PLAIN} onClick={() => setState({ snaps: Object.fromEntries(SNAPS.map(([k]) => [k, true])) })}>Tümünü seç</button><button className={PLAIN} onClick={() => setState({ snaps: Object.fromEntries(SNAPS.map(([k]) => [k, false])) })}>Temizle</button></div>
      </div>
      <div className="grid grid-cols-3 gap-3">
        <L label="Polar açı adımı (F10)"><Pick id="ds-polar" value={s.polarInc} onChange={(v) => setState({ polarInc: +v })} options={[90, 45, 30, 22.5, 18, 15, 10, 5].map((a) => [a, `${String(a).replace(".", ",")}°`])} /></L>
        <L label="Kenetleme adımı (F9, 0: ızgara)"><LateIn id="ds-step" value={s.snapStep || 0} onChange={(v) => setState({ snapStep: numOf(v) || 0 })} /></L>
        <Check id="ds-dyn" label="İmleç yanında değer (F12)" value={s.dyn} onChange={(v) => setState({ dyn: v })} />
      </div>
    </DialogContent>
  );
};

const TYPES = [["", "Tüm türler"], ["line", "Çizgi"], ["polyline", "Çoklu çizgi"], ["circle", "Daire"], ["arc", "Yay"], ["ellipse", "Elips"], ["spline", "Spline"], ["text", "Metin"], ["dim", "Ölçü"], ["leader", "Kılavuz"], ["hatch", "Tarama"], ["insert", "Blok"], ["table", "Tablo"], ["point", "Nokta"], ["sym", "Teknik resim sembolü"], ["image", "Resim"]];
export const QSelectDialog = () => {
  const doc = useStore((s) => s.doc), [f, setF] = useState({ type: "", prop: "layer", op: "=", v: doc.currentLayer, add: false }), set = (p) => setF((x) => ({ ...x, ...p }));
  const color = (e) => (e.color && e.color !== "BYLAYER" ? e.color : "BYLAYER");
  const PROPS = { layer: ["Katman", (e) => e.layer, doc.layers.map((l) => l.name)], color: ["Renk", color, [...new Set(["BYLAYER", ...doc.entities.map(color)])]], ltype: ["Çizgi tipi", (e) => e.ltype || "BYLAYER", ["BYLAYER", ...ltypesOf(doc)]], length: ["Uzunluk", (e) => (["line", "polyline", "arc", "circle", "ellipse", "spline"].includes(e.type) ? entLength(e) : NaN)], area: ["Alan", (e) => (isClosed(e) ? entArea(e) : NaN)], r: ["Yarıçap", (e) => e.r ?? NaN], h: ["Yazı yüksekliği", (e) => e.h ?? NaN], text: ["Metin içeriği", (e) => (e.text == null ? null : String(e.text))], name: ["Blok adı", (e) => (e.type === "insert" ? e.name : null), Object.keys(doc.blocks)], pattern: ["Tarama deseni", (e) => e.pattern ?? null] };
  const [, get, list] = PROPS[f.prop], isNum = ["length", "area", "r", "h"].includes(f.prop);
  const test = (e) => {
    if (f.type && e.type !== f.type) return false;
    if (f.op === "*") return true;
    const a = get(e);
    if (isNum) { const n = numOf(f.v); return !isNaN(a) && ({ "=": Math.abs(a - n) < 1e-4, "≠": Math.abs(a - n) >= 1e-4, ">": a > n, "<": a < n }[f.op]); }
    if (a == null) return false;
    const rx = new RegExp(`^${String(f.v).replace(/[.+^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*").replace(/\?/g, ".")}$`, "is"), m = rx.test(a);
    return f.op === "≠" ? !m : m;
  };
  const hits = selectable().filter(test);
  const ok = () => { const cur = getState().selection; setState({ selection: [...new Set([...(f.add ? cur : []), ...hits.map((e) => e.id)])], dialog: null }); log(`${hits.length} nesne seçildi`, "result"); };
  return (
    <DialogContent className={`${DLG} max-w-[460px]`} data-testid="qselect-modal">
      <Head title="Hızlı seçim">Metinlerde * ve ? joker olarak kullanılabilir.</Head>
      <div className="grid grid-cols-2 gap-3">
        <L label="Nesne türü"><Pick id="qs-type" value={f.type} onChange={(v) => set({ type: v })} options={TYPES} /></L>
        <L label="Özellik"><Pick id="qs-prop" value={f.prop} onChange={(v) => set({ prop: v, v: PROPS[v][2]?.[0] ?? "", op: f.op === "*" ? "*" : "=" })} options={Object.entries(PROPS).map(([k, p]) => [k, p[0]])} /></L>
        <L label="Karşılaştırma"><Pick id="qs-op" value={f.op} onChange={(v) => set({ op: v })} options={[["=", "Eşit"], ["≠", "Eşit değil"], ...(isNum ? [[">", "Büyük"], ["<", "Küçük"]] : []), ["*", "Hepsini seç"]]} /></L>
        <L label="Değer">{list ? <Pick id="qs-value" value={f.v} onChange={(v) => set({ v })} options={list.map((x) => [x, x])} /> : <In id="qs-value" value={f.v} onChange={(e) => set({ v: e.target.value })} />}</L>
      </div>
      <Check id="qs-add" label="Mevcut seçime ekle" value={f.add} onChange={(v) => set({ add: v })} />
      <button data-testid="qs-ok" disabled={!hits.length} onClick={ok} className={MAIN}>{hits.length} nesneyi seç</button>
    </DialogContent>
  );
};

export const AttrDialog = () => {
  const { editId } = getState(), e = getState().doc.entities.find((x) => x.id === editId), defs = e ? attdefs(e.name) : [], [v, setV] = useState(() => Object.fromEntries(defs.map((d) => [d.tag, e.attrs?.[d.tag] ?? d.def ?? ""])));
  const ok = () => { setEntities((l) => l.map((x) => (x.id === editId ? { ...x, attrs: { ...x.attrs, ...v } } : x))); close(); };
  return (
    <DialogContent className={`${DLG} max-w-[420px]`} data-testid="attrs-modal" onKeyDown={(k) => k.key === "Enter" && ok()}>
      <Head title={`Blok öznitelikleri: ${e?.name}`}>Değerler yalnızca bu kopyada değişir.</Head>
      {defs.map((d) => <L key={d.tag} label={`${d.prompt || d.tag}${d.inv ? " (görünmez)" : ""}`}><In id={`attr-${d.tag}`} value={v[d.tag]} onChange={(x) => setV({ ...v, [d.tag]: x.target.value })} /></L>)}
      <button data-testid="attrs-ok" onClick={ok} className={MAIN}>Tamam</button>
    </DialogContent>
  );
};
