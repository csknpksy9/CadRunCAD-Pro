// Dialogs of CAM: tools, machine, program text, setup sheet, tolerances.
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState, useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { download } from "@/cad/io";
import { Crib, LIBRARY, POSTS, TOOL_FIELDS, TOOL_KINDS, camOf, minutes, opName, postName, ready, toolName } from "@/cad/cam";
import { keepTools, ownTools, program, savePart, selCam, setCam } from "@/cad/commandsCam";
import { WAYS, newRules, rulesOf } from "@/cad/tbm";
import { uid } from "@/cad/geom";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const PLAIN = "h-8 rounded border border-[#3E485C] px-3 text-[12px] text-[#C9D1D9] hover:border-[#00E5FF]";
const num = (v) => { const t = String(v).trim().replace(",", "."); return t === "" ? undefined : Number.isFinite(+t) ? +t : null; };
const Cell = ({ id, value, onChange, w = 58, text }) => <input data-testid={id} key={String(value)} defaultValue={value ?? ""} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={(e) => { const v = text ? e.target.value.trim() || undefined : num(e.target.value); if (v === null) e.target.value = value ?? ""; else if (v !== value) onChange(v); }} style={{ width: w }} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] px-1 font-mono text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]" />;
const TH = ({ children }) => <th className="px-1 py-1 text-left font-normal text-[#8C97A7]">{children}</th>;

const Tools = () => {
  const cam = useStore((s) => camOf(s.doc)), [kind, setKind] = useState("flat"), [msg, setMsg] = useState(null), used = new Set(cam.setups.flatMap((s) => s.ops.map((o) => o.tool)));
  const up = (id, p) => { if (p.n !== undefined && (!Number.isInteger(p.n) || p.n < 1 || cam.tools.some((t) => t.id !== id && t.n === p.n))) return setMsg("Takım numarası tam sayı olmalı ve başka bir takımda kullanılmamalı"); setMsg(null); setCam((c) => ({ ...c, tools: c.tools.map((t) => (t.id === id ? { ...t, ...p } : t)) })); };
  const add = (t) => setCam((c) => { const crib = new Crib(c.tools); const n = Math.max(0, ...c.tools.map((q) => q.n)) + 1; return t.d === undefined && !TOOL_KINDS[t.k].turn ? c : { ...c, tools: [...crib.tools, { ...t, id: uid("tl"), n }] }; });
  const lib = [...ownTools().map((t) => ({ ...t, own: 1 })), ...LIBRARY].filter((t) => t.k === kind);
  return (
    <DialogContent className={`${DLG} max-w-[860px]`} data-testid="camtools-modal">
      <Head title="Takım listesi">Bu dosyada kullanılan takımlar. Numaralar programa T olarak yazılır; tezgahtaki takım yerleriyle aynı olmalıdır.</Head>
      <div className="max-h-[300px] overflow-y-auto rounded border border-[#2F3746]">
        <table className="w-full text-[11px]"><thead><tr><TH>T</TH><TH>Tür</TH><TH>Ad</TH><TH>Ölçüler (mm)</TH><TH>Kesici</TH><TH /></tr></thead><tbody>
          {cam.tools.map((t) => (
            <tr key={t.id} className="border-t border-[#232936]" data-testid={`camtool-${t.n}`}>
              <td className="px-1 py-0.5"><Cell id={`camtool-n-${t.n}`} value={t.n} w={34} onChange={(n) => n && up(t.id, { n })} /></td>
              <td className="px-1">{TOOL_KINDS[t.k]?.l}</td>
              <td className="px-1"><Cell value={t.name || toolName(t)} w={190} text onChange={(name) => up(t.id, { name: name === toolName({ ...t, name: undefined }) ? undefined : name })} /></td>
              <td className="px-1"><span className="flex flex-wrap gap-1">{TOOL_KINDS[t.k]?.f.map((f) => <label key={f} className="flex items-center gap-1 text-[10px] text-[#8C97A7]">{TOOL_FIELDS[f]}<Cell id={`camtool-${f}-${t.n}`} value={t[f]} w={44} onChange={(v) => up(t.id, { [f]: v })} /></label>)}</span></td>
              <td className="px-1"><select value={t.mat || "carb"} onChange={(e) => up(t.id, { mat: e.target.value })} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] text-[11px]"><option value="carb">Karbür</option><option value="hss">HSS</option></select></td>
              <td className="px-1"><button title={used.has(t.id) ? "Bir işlemde kullanılıyor" : "Sil"} disabled={used.has(t.id)} onClick={() => setCam((c) => ({ ...c, tools: c.tools.filter((q) => q.id !== t.id) }))} className="text-[#8C97A7] hover:text-[#FF6B6B] disabled:opacity-25"><Icon name="Trash2" size={13} /></button></td>
            </tr>
          ))}
          {!cam.tools.length && <tr><td colSpan={6} className="p-3 text-[#8C97A7]">Henüz takım yok. İşlem planı gereken takımları kendisi ekler; aşağıdan da ekleyebilirsiniz.</td></tr>}
        </tbody></table>
      </div>
      {msg && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]">{msg}</p>}
      <div className="flex items-start gap-2 text-[11px]">
        <select data-testid="camtools-kind" value={kind} onChange={(e) => setKind(e.target.value)} className={`${inputCls} max-w-[190px]`}>{Object.entries(TOOL_KINDS).map(([k, d]) => <option key={k} value={k}>{d.l}</option>)}</select>
        <div className="flex max-h-[84px] flex-1 flex-wrap gap-1 overflow-y-auto">
          {lib.map((t, i) => <button key={i} data-testid={`camtools-add-${i}`} onClick={() => { const { own, ...q } = t; add(q); }} className="rounded border border-[#2F3746] px-1.5 py-0.5 text-[#9CCBFF] hover:border-[#00E5FF]">+ {toolName(t)}{t.own ? " ★" : ""}</button>)}
          <button data-testid="camtools-add-new" onClick={() => add({ mat: "carb", ...(lib[0] || (kind === "drill" ? { k: "drill", d: 8, ang: 118, l: 48, mat: "hss" } : { k: kind, d: 10, l: 40 })), own: undefined, name: undefined })} className="rounded border border-[#5AB0FF]/50 px-1.5 py-0.5 text-[#5AB0FF]">+ Yeni (ölçüsünü yazın)</button>
        </div>
      </div>
      <div className="flex gap-2"><button className={MAIN} onClick={() => setState({ dialog: null })}>Tamam</button><button data-testid="camtools-keep" className={PLAIN} disabled={!cam.tools.length} onClick={() => { const L = ownTools(), key = (t) => toolName(t), have = new Set(L.map(key)); setMsg(keepTools([...L, ...cam.tools.filter((t) => !have.has(key(t)))]) ? null : "Tarayıcı belleği dolu; kaydedilemedi"); }}>Bu listeyi kitaplığıma kaydet (★)</button></div>
    </DialogContent>
  );
};

const NOTES = {
  fanuc: "M6 ile takım değişimi, G43 boy telafisi, G81/G83/G73/G84/G85 çevrimleri.", siemens: "CYCLE81/82/83/84/85 ve MCALL çevrimleri, G54 sıfır kaydı, .mpf dosyası. Daha eski 802 serisinde T adları ve çevrim değerleri farklı olabilir.",
  mazak: "Mazatrol kumandanın EIA/ISO programı olarak yazılır; kumandada EIA programı olarak açılır. Doğrudan Mazatrol (diyalog) dosyası için Mazatrol dosyası (.PBQ) seçin.", heidenhain: "Klartext (.h) freze programı: TOOL CALL, L, CC/C, CYCL DEF 200/201/203/207, eğik yüzler için PLANE SPATIAL. Torna çıktısı yoktur.",
  iso: "Çoğu kumandanın anladığı genel G-kodu.", linuxcnc: "LinuxCNC (.ngc).", pbq: "Mazatrol Smooth Ez torna kumandasının kendi program dosyası: KNR, CBK, T.KNL ve T.MKP birimleri. Diş, kesme, iç kanal ve canlı takım henüz yazılamıyor. Tezgahta denenmedi; kumandada takım yolu kontrolünü mutlaka çalıştırın.", grbl: "GRBL: çevrim ve telafi kullanılmaz, yalnızca freze.", mazatrol: "Torna işlemlerini Mazatrol birimleri olarak sıralar (BAR, GRV, DRL, THR, MDR). Kumandada elle girmek içindir; tezgaha dosya olarak yüklenmez.",
};
// as in backend/cam/post.py
const LIVE = { fanuc: ["M45", "M13 S{s}", "M15", "M46"], mazak: ["M200", "M203 S{s}", "M205", "M202"], siemens: ["SPOS=0", "S2={s} M2=3", "M2=5", ""], iso: ["M45", "M13 S{s}", "M15", "M46"] };
const Machine = () => {
  const cam = useStore((s) => camOf(s.doc)), M = cam.mach || {}, set = (p) => setCam((c) => ({ ...c, mach: { ...c.mach, ...p } })), prog = (p) => setCam((c) => ({ ...c, prog: { ...c.prog, ...p } }));
  const F = ({ l, children }) => <label className="flex items-center justify-between gap-2 text-[11.5px] text-[#8C97A7]">{l}{children}</label>;
  return (
    <DialogContent className={`${DLG} max-w-[470px]`} data-testid="cammachine-modal">
      <Head title="Tezgah ve kumanda">Kumanda programın yazımını, sınırlar otomatik devir ve ilerlemeyi belirler.</Head>
      <div className="space-y-2">
        <F l="Kumanda"><select data-testid="cammachine-post" value={cam.post} onChange={(e) => setCam((c) => ({ ...c, post: e.target.value }))} className={`${inputCls} max-w-[230px]`}>{POSTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
        <p className="rounded bg-[#10161F] px-2 py-1 text-[11px] text-[#9CCBFF]">{NOTES[cam.post]}</p>
        <F l="En yüksek freze devri (d/dk)"><Cell id="cammachine-smax" value={M.smax} w={90} onChange={(v) => v > 0 && set({ smax: v })} /></F>
        <F l="En yüksek kesme ilerlemesi (mm/dk)"><Cell value={M.fmax} w={90} onChange={(v) => v > 0 && set({ fmax: v })} /></F>
        <F l="En yüksek torna devri (d/dk)"><Cell value={M.tmax} w={90} onChange={(v) => v > 0 && set({ tmax: v })} /></F>
        <F l="Program numarası (O)"><Cell id="cammachine-no" value={cam.prog?.no} w={90} onChange={(v) => v > 0 && prog({ no: Math.round(v) })} /></F>
        <F l="Satır numaraları (N10, N20…)"><input type="checkbox" checked={!!cam.prog?.numbers} onChange={(e) => prog({ numbers: e.target.checked || undefined })} /></F>
        {cam.setups.some((s) => s.kind === "turn") && LIVE[cam.post] && <div className="space-y-1 rounded border border-[#2F3746] p-2" data-testid="cammachine-live">
          <p className="text-[11px] text-[#8C97A7]">Canlı takım kodları tezgah üreticisine göre değişir. Tezgahınızın kitabındakileri yazın; {"{s}"} devrin yeridir.</p>
          {[["on", "C eksenini aç"], ["cw", "Takımı döndür"], ["stop", "Takımı durdur"], ["off", "C eksenini kapat"]].map(([k, l], i) => <F key={k} l={l}><Cell id={`cammachine-live-${k}`} text value={M.live?.[k] ?? LIVE[cam.post][i]} w={150} onChange={(v) => set({ live: { ...M.live, [k]: v } })} /></F>)}
        </div>}
        {cam.post === "pbq" && <F l="Malzemenin kumandadaki adı"><Cell id="cammachine-mazmat" text value={M.mazmat} w={110} onChange={(v) => set({ mazmat: v })} /></F>}
        {cam.post === "siemens" && <F l="Takımı adıyla çağır (T=&quot;…&quot;)"><input type="checkbox" checked={!!cam.prog?.byname} onChange={(e) => prog({ byname: e.target.checked || undefined })} /></F>}
      </div>
      <button className={MAIN} onClick={() => setState({ dialog: null })}>Tamam</button>
    </DialogContent>
  );
};

const Code = () => {
  const q = useStore((s) => s.camCode) || {}, cam = useStore((s) => camOf(s.doc)), [i, setI] = useState(0), f = q.files?.[Math.min(i, (q.files?.length || 1) - 1)];
  const again = (post) => { setCam((c) => ({ ...c, post })); setState({ camCode: { busy: true } }); program(); };
  return (
    <DialogContent className={`${DLG} max-w-[760px]`} data-testid="camcode-modal">
      {q.shown ? <Head title={q.shown}>Kumandada kaydedilmiş Mazatrol programı, ekrandaki birim ve sütun adlarıyla. ♦ kumandanın kendisinin doldurduğu alandır.</Head> : <Head title="Tezgah programı">Programı ilk çalıştırmada parçasız ve havada, tek satır (single block) ile deneyin. Takım boylarını ve sıfır noktasını tezgahta ayarlayın.</Head>}
      <div className="flex items-center gap-2 text-[11.5px]">
        {!q.shown && <select data-testid="camcode-post" value={cam.post} onChange={(e) => again(e.target.value)} className={`${inputCls} max-w-[220px]`}>{POSTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select>}
        {q.files?.length > 1 && q.files.map((x, k) => <button key={x.name} onClick={() => setI(k)} className={`rounded px-2 py-1 ${x === f ? "bg-[#00E5FF]/15 text-[#00E5FF]" : "text-[#C9D1D9]"}`}>{x.name}</button>)}
        {f && <span className="ml-auto text-[#8C97A7]" data-testid="camcode-lines">{f.name}, {f.text.trim().split("\n").length} satır</span>}
      </div>
      {q.busy && <p className="py-10 text-center text-[12px] text-[#8C97A7]">Program yazılıyor…</p>}
      {q.error && <p className="rounded bg-[#3A1518] px-2 py-2 text-[12px] text-[#FFB4B4]" data-testid="camcode-error">{q.error}</p>}
      {q.error && cam.post === "pbq" && <button data-testid="camcode-machine" className={`${PLAIN} self-start`} onClick={() => setState({ dialog: "cammachine" })}>Tezgah penceresini aç</button>}
      {f && <pre data-testid="camcode-text" className="h-[380px] select-text overflow-auto rounded border border-[#2F3746] bg-[#0B0E13] p-2 font-mono text-[11.5px] leading-[1.45] text-[#B8E0C8]">{f.text.length > 400000 ? `${f.text.slice(0, 400000)}\n… (dosyada tamamı var)` : f.text}</pre>}
      {q.notes?.map((n) => <p key={n} className="rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]">{n}</p>)}
      {f && <div className="flex gap-2"><button data-testid="camcode-save" className={MAIN} onClick={() => savePart(f)}>{q.shown ? "Metin olarak indir" : "Dosyayı indir"}</button>{q.files.length > 1 && <button className={PLAIN} onClick={async () => { for (const x of q.files) await savePart(x); }}>Hepsini indir</button>}<button className={PLAIN} onClick={() => navigator.clipboard?.writeText(f.text)}>Kopyala</button></div>}
    </DialogContent>
  );
};

const esc = (t) => String(t ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
export function sheetHTML(doc, cam, RES) {
  const used = new Set(cam.setups.flatMap((s) => s.ops.filter((o) => !o.off).map((o) => o.tool))), tr = (L, c = "td") => `<tr>${L.map((x) => `<${c}>${esc(x)}</${c}>`).join("")}</tr>`, d1 = (v) => (+v).toFixed(2).replace(".", ",");
  const setups = cam.setups.map((s) => {
    const r = RES[s.id], b = r?.box, turn = s.kind === "turn", rows = s.ops.filter((o) => !o.off).map((o, i) => { const q = ready(o, cam), t = cam.tools.find((x) => x.id === o.tool), m = r?.ops?.[o.id]; return tr([i + 1, opName(o), t ? `T${t.n} ${toolName(t)}` : "", turn && !["tdrill", "drill"].includes(o.k) && q.vc ? `Vc ${q.vc} m/dk` : `S ${q.s}`, `${q.f} ${turn && o.k !== "drill" ? "mm/dev" : "mm/dk"}`, m?.time ? minutes(m.time) : "", [m?.error, o.note].filter(Boolean).join(". ")]); }).join("");
    return `<h2>${esc(s.name)} (${turn ? "torna" : s.on ? "freze, eğik düzlem" : "freze"}${s.on ? "" : `, G${s.wcs || 54}`})</h2>${b ? `<p>Ham parça: ${turn ? `Ø${d1(b[3] - b[0])} × ${d1(b[5] - b[2])}` : `${d1(b[3] - b[0])} × ${d1(b[4] - b[1])} × ${d1(b[5] - b[2])}`} mm. Sıfır noktasından hama: ${turn ? "" : `X ${d1(b[0])} … ${d1(b[3])}, Y ${d1(b[1])} … ${d1(b[4])}, `}Z ${d1(b[2])} … ${d1(b[5])}. Toplam süre: ${minutes(s.ops.reduce((a, o) => a + ((!o.off && r.ops[o.id]?.time) || 0), 0))} (takım değişimi hariç).</p>` : ""}<table>${tr(["No", "İşlem", "Takım", "Devir", "İlerleme", "Süre", "Not"], "th")}${rows}</table>`;
  }).join("");
  const tools = cam.tools.filter((t) => used.has(t.id)).sort((a, b) => a.n - b.n).map((t) => tr([`T${t.n}`, toolName(t), t.d ? `Ø${d1(t.d)}` : "", t.l ? d1(t.l) : "", t.mat === "hss" ? "HSS" : "Karbür"])).join("");
  return `<!DOCTYPE html><html lang="tr"><head><meta charset="utf-8"><title>${esc(doc.name)} ayar sayfası</title><style>body{font:13px sans-serif;margin:24px;color:#111}h1{font-size:18px}h2{font-size:14px;margin-top:22px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #999;padding:3px 6px;text-align:left}th{background:#eee}</style></head><body><h1>${esc(doc.name)}: ayar sayfası</h1><p>Kumanda: ${esc(postName(cam.post))}. Malzeme: ${esc(cam.mat)}. ${new Date().toLocaleDateString("tr-TR")}</p><h2>Takımlar</h2><table>${tr(["No", "Takım", "Çap", "Kesme boyu", "Kesici"], "th")}${tools}</table>${setups}</body></html>`;
}
const Sheet = () => {
  const doc = useStore((s) => s.doc), html = sheetHTML(doc, camOf(doc), useStore((s) => s.camRes));
  return (
    <DialogContent className={`${DLG} max-w-[860px]`} data-testid="camsheet-modal">
      <Head title="Ayar sayfası">Tezgahın başında gerekenler: takımlar, ham parça, sıfır noktası ve işlem sırası.</Head>
      <iframe title="Ayar sayfası" tabIndex={-1} id="camsheet-frame" srcDoc={html} className="h-[430px] w-full rounded bg-white" />
      <div className="flex gap-2"><button className={MAIN} onClick={() => document.getElementById("camsheet-frame").contentWindow.print()}>Yazdır</button><button data-testid="camsheet-save" className={PLAIN} onClick={() => download(html, `${doc.name}_ayar.html`, "text/html")}>Dosya olarak indir</button></div>
    </DialogContent>
  );
};

const Tbm = () => {
  const q = useStore((s) => s.camTbm), pmi = useStore((s) => s.doc.pmi);
  return (
    <DialogContent className={`${DLG} max-w-[640px]`} data-testid="camtbm-modal">
      <Head title="Toleransa göre işleme">Modeldeki toleranslar ve yüzey pürüzlülükleri, seçilen işleme yöntemiyle birlikte.</Head>
      {q?.table.length ? <table className="w-full text-[11.5px]"><thead><tr><TH>Yer</TH><TH>Tolerans</TH><TH>İşleme</TH></tr></thead><tbody>{q.table.map((t, i) => <tr key={i} className="border-t border-[#232936]"><td className="px-1 py-1">{t.what}</td><td className="px-1 font-mono">{t.tol}</td><td className="px-1 text-[#9CCBFF]">{t.way}</td></tr>)}</tbody></table>
        : <p className="text-[12px] text-[#8C97A7]" data-testid="camtbm-none">{pmi?.length ? "Bu bağlamadan işlenen yerlerde tolerans bulunmadı." : "Modelde tolerans yok. Önce modele toleranslı ölçü veya yüzey pürüzlülüğü verin."}</p>}
      {q?.left > 0 && <p className="rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]">{q.left} tolerans bu bağlamada karşılık bulmadı. Onları ölçerek denetleyin.</p>}
      <div className="flex gap-2"><button data-testid="camtbm-run" className={MAIN} onClick={() => { setState({ dialog: null }); if (q) selCam(q.setup); run("CAMTBM"); }} disabled={!q?.table.length}>Planı toleranslara göre yap</button><button className={PLAIN} onClick={() => setState({ dialog: "camtbmset" })}>Aralıkları ayarla</button></div>
    </DialogContent>
  );
};
const TbmSet = () => {
  const cam = useStore((s) => camOf(s.doc)), R = rulesOf(cam), set = (p) => setCam((c) => ({ ...c, tbm: { ...rulesOf(c), ...p } })), row = (k, i, p) => set({ [k]: R[k].map((r, j) => (j === i ? { ...r, ...p } : r)) });
  return (
    <DialogContent className={`${DLG} max-w-[560px]`} data-testid="camtbmset-modal">
      <Head title="Tolerans aralıkları">Delikte toleransın genişliği (üst ile alt sapmanın farkı) ilk uyan satırın yöntemini seçer. Değerler başlangıç içindir; kendi tezgahınızın hassasiyetine göre değiştirin.</Head>
      <label className="flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid="camtbm-mid" checked={!!R.mid} onChange={(e) => set({ mid: e.target.checked ? 1 : 0 })} />Toleransın ortasına işle</label>
      <table className="text-[11.5px]"><thead><tr><TH>Tolerans genişliği ≤</TH><TH>Çap en az</TH><TH>Çap en çok</TH><TH>Yöntem</TH><TH /></tr></thead><tbody>{R.holes.map((r, i) => (
        <tr key={i}><td className="px-1 py-0.5"><Cell id={`camtbm-to-${i}`} value={r.to} w={90} onChange={(v) => v > 0 && row("holes", i, { to: v })} /></td><td className="px-1"><Cell value={r.d0} onChange={(v) => row("holes", i, { d0: v || 0 })} /></td><td className="px-1"><Cell value={r.d1} onChange={(v) => v > 0 && row("holes", i, { d1: v })} /></td>
          <td className="px-1"><select data-testid={`camtbm-way-${i}`} value={r.way} onChange={(e) => row("holes", i, { way: e.target.value })} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{WAYS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></td><td><button title="Satırı sil" onClick={() => set({ holes: R.holes.filter((_, j) => j !== i) })} className="px-1 text-[#8C97A7] hover:text-[#FF6B6B]">×</button></td></tr>
      ))}</tbody></table>
      <label className="flex items-center gap-2 text-[11.5px]">Konum veya diklik toleransı şundan dar olan delik baralanır (mm)<Cell id="camtbm-pos" value={R.pos} onChange={(v) => v > 0 && set({ pos: v })} /></label>
      <button className="self-start text-[11px] text-[#5AB0FF]" onClick={() => set({ holes: [{ to: 0.02, d0: 0, d1: 200, way: "bore" }, ...R.holes] })}>+ Satır ekle</button>
      <table className="text-[11.5px]"><thead><tr><TH>Duvarda Ra (µm) ≤</TH><TH>Boş paso</TH><TH>İlerleme %</TH></tr></thead><tbody>{R.finish.map((r, i) => <tr key={i}><td className="px-1 py-0.5"><Cell value={r.to} w={90} onChange={(v) => v > 0 && row("finish", i, { to: v })} /></td><td className="px-1"><Cell value={r.spring} onChange={(v) => row("finish", i, { spring: Math.max(0, Math.round(v || 0)) })} /></td><td className="px-1"><Cell value={r.f} onChange={(v) => v > 0 && row("finish", i, { f: v })} /></td></tr>)}</tbody></table>
      <div className="flex gap-2"><button className={MAIN} onClick={() => setState({ dialog: null })}>Tamam</button><button className={PLAIN} onClick={() => set(newRules())}>Baştaki değerler</button></div>
    </DialogContent>
  );
};
const ALL = { camtools: Tools, cammachine: Machine, camcode: Code, camsheet: Sheet, camtbm: Tbm, camtbmset: TbmSet };
export const CamDialog = ({ d }) => { const C = ALL[d]; return C ? <C /> : null; };
