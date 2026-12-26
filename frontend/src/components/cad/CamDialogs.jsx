// Dialogs of CAM: tools, machine, program text, setup sheet, tolerances.
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState, useStore } from "@/cad/store";
import { run } from "@/cad/engine";
import { download } from "@/cad/io";
import { MACHINES, POSTS, camOf, minutes, opName, postName, ready, toolName } from "@/cad/cam";
import { program, savePart, selCam, setCam } from "@/cad/commandsCam";
import { WAYS, newRules, rulesOf } from "@/cad/tbm";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { MAKES } from "@/cad/camtools";
import { Tools } from "./CamTools";

const PLAIN = "h-8 rounded border border-[#3E485C] px-3 text-[12px] text-[#C9D1D9] hover:border-[#00E5FF]";
const num = (v) => { const t = String(v).trim().replace(",", "."); return t === "" ? undefined : Number.isFinite(+t) ? +t : null; };
const Cell = ({ id, value, onChange, w = 58, text }) => <input data-testid={id} key={String(value)} defaultValue={value ?? ""} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()} onBlur={(e) => { const v = text ? e.target.value.trim() || undefined : num(e.target.value); if (v === null) e.target.value = value ?? ""; else if (v !== value) onChange(v); }} style={{ width: w }} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] px-1 font-mono text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]" />;
const TH = ({ children }) => <th className="px-1 py-1 text-left font-normal text-[#8C97A7]">{children}</th>;

const NOTES = {
  fanuc: "M6 ile takım değişimi, G43 boy telafisi, G81/G83/G73/G84/G85 çevrimleri.", siemens: "CYCLE81/82/83/84/85 ve MCALL çevrimleri, G54 sıfır kaydı, .mpf dosyası. Daha eski 802 serisinde T adları ve çevrim değerleri farklı olabilir.",
  mazak: "Mazatrol kumandanın EIA/ISO programı olarak yazılır; kumandada EIA programı olarak açılır. Doğrudan Mazatrol (diyalog) dosyası için Mazatrol dosyası (.PBQ) seçin.", heidenhain: "Klartext (.h) freze programı: TOOL CALL, L, CC/C, CYCL DEF 200/201/203/207, eğik yüzler için PLANE SPATIAL. Torna çıktısı yoktur.",
  iso: "Çoğu kumandanın anladığı genel G-kodu.", linuxcnc: "LinuxCNC (.ngc).", pbq: "Mazatrol Smooth Ez torna kumandasının kendi program dosyası: KNR, CBK, T.KNL ve T.MKP birimleri. Diş, kesme, iç kanal ve canlı takım henüz yazılamıyor. Tezgahta denenmedi; kumandada takım yolu kontrolünü mutlaka çalıştırın.", grbl: "GRBL: çevrim ve telafi kullanılmaz, yalnızca freze.", mazatrol: "Torna işlemlerini Mazatrol birimleri olarak sıralar (BAR, GRV, DRL, THR, MDR). Kumandada elle girmek içindir; tezgaha dosya olarak yüklenmez.",
};
// as in backend/cam/post.py
const LIVE = { fanuc: ["M45", "M13 S{s}", "M15", "M46"], mazak: ["M200", "M203 S{s}", "M205", "M202"], siemens: ["SPOS=0", "S2={s} M2=3", "M2=5", ""], iso: ["M45", "M13 S{s}", "M15", "M46"] };
// A small picture of what moves: the part (brown), the tool (yellow), the turning axes (blue)
const Spin = ({ x, y, r = 9, l }) => <g><path d={`M${x - r} ${y}a${r} ${r * 0.55} 0 1 1 ${r} ${r * 0.55}`} fill="none" stroke="#4FC3F7" strokeWidth="1.4" /><path d={`M${x} ${y + r * 0.55}l5 -3.4v6z`} fill="#4FC3F7" /><text x={x + r + 3} y={y + 3} fontSize="9" fill="#4FC3F7">{l}</text></g>;
const Cutter = ({ x, y, a = 0 }) => <g transform={`translate(${x} ${y}) rotate(${a})`}><rect x="-7" y="-26" width="14" height="13" fill="#4A5567" /><rect x="-3" y="-13" width="6" height="13" fill="#D9A93A" /></g>;
const MachinePic = ({ k }) => (
  <svg width="100%" height="66" viewBox="0 0 150 66">
    {k[0] === "m" && k !== "mt" ? <>
      <rect x="22" y="54" width="92" height="6" fill="#39424F" />{k === "m3" && <><rect x="48" y="38" width="40" height="16" fill="#8B6B4A" /><Cutter x={68} y={38} /></>}
      {k === "m4" && <><rect x="24" y="30" width="12" height="24" fill="#4A5567" /><rect x="36" y="36" width="48" height="13" fill="#8B6B4A" /><Cutter x={62} y={36} /><Spin x={100} y={42} l="A" /></>}
      {k === "m5" && <><g transform="rotate(-14 68 50)"><rect x="42" y="47" width="52" height="5" fill="#4A5567" /><rect x="52" y="33" width="32" height="14" fill="#8B6B4A" /></g><Cutter x={64} y={35} /><Spin x={104} y={44} l="A" /><Spin x={30} y={42} r={8} l="C" /></>}
    </> : <>
      <rect x="6" y="16" width="16" height="36" fill="#4A5567" /><rect x="22" y="22" width="6" height="24" fill="#39424F" /><rect x="28" y="26" width="42" height="16" fill="#8B6B4A" /><rect x="70" y="29" width="20" height="10" fill="#8B6B4A" /><line x1="2" x2="104" y1="34" y2="34" stroke="#5E8FC4" strokeDasharray="7 2 2 2" strokeWidth="0.7" />
      {k === "t2" && <path d="M72 26l10 -3v-14h-14v14z" fill="#D9A93A" />}{k !== "t2" && <Spin x={104} y={34} r={8} l="C" />}
      {k === "tc" && <Cutter x={52} y={26} />}{k === "ty" && <><Cutter x={52} y={26} /><path d="M66 12l12 -6" stroke="#4FC3F7" strokeWidth="1.4" /><text x="80" y="9" fontSize="9" fill="#4FC3F7">Y</text></>}
      {k === "mt" && <><Cutter x={70} y={27} a={38} /><Spin x={112} y={12} r={8} l="B" /></>}
    </>}
  </svg>
);
const Machine = () => {
  const cam = camOf(useStore((s) => s.doc)), M = cam.mach || {}, set = (p) => setCam((c) => ({ ...c, mach: { ...c.mach, ...p } })), prog = (p) => setCam((c) => ({ ...c, prog: { ...c.prog, ...p } }));
  const kind = MACHINES[M.kind] || {}, turnish = kind.turn || (!M.kind && cam.setups.some((s) => s.kind === "turn"));
  const F = ({ l, children }) => <label className="flex items-center justify-between gap-2 text-[11.5px] text-[#8C97A7]">{l}{children}</label>;
  return (
    <DialogContent className={`${DLG} max-w-[820px]`} data-testid="cammachine-modal">
      <Head title="Tezgah ve kumanda">Tezgah türü hangi yönlerin ve işlemlerin yapılabileceğini, kumanda programın yazımını belirler.</Head>
      <div className="grid grid-cols-4 gap-1.5" data-testid="cammachine-kinds">
        {Object.entries(MACHINES).map(([k, m]) => <button key={k} data-testid={`cammachine-${k}`} aria-pressed={M.kind === k} onClick={() => set({ kind: k })} className={`flex flex-col gap-1 rounded border p-2 text-left ${M.kind === k ? "border-[#00E5FF] bg-[#00E5FF]/10" : "border-[#2F3746] hover:border-[#5E8FC4]"}`}><MachinePic k={k} /><b className="text-[11.5px] text-[#E6EDF3]">{m.l}</b><span className="text-[10.5px] leading-snug text-[#8C97A7]">{m.t}</span></button>)}
      </div>
      {!M.kind && <p className="rounded bg-[#33290F] px-2 py-1 text-[11px] text-[#FFD27A]">Tezgah türü seçilmedi. Seçince eksenlerin yetip yetmediği denetlenir ve başka yönler plana kendiliğinden eklenir.</p>}
      <div className="grid max-h-[300px] grid-cols-2 gap-x-6 gap-y-2 overflow-y-auto pr-1">
        <F l="Kumanda"><select data-testid="cammachine-post" value={cam.post} onChange={(e) => setCam((c) => ({ ...c, post: e.target.value }))} className={`${inputCls} max-w-[230px]`}>{POSTS.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></F>
        <p className="rounded bg-[#10161F] px-2 py-1 text-[11px] text-[#9CCBFF]">{NOTES[cam.post]}</p>
        {M.kind === "m4" && <F l="Döner eksen"><select data-testid="cammachine-ax" value={M.ax || "A"} onChange={(e) => set({ ax: e.target.value })} className={`${inputCls} max-w-[190px]`}><option value="A">A (X çevresinde)</option><option value="B">B (Y çevresinde)</option></select></F>}
        {M.kind === "m4" && <F l="Eksen merkezi, sıfırdan X / Y / Z"><span className="flex gap-1">{["cx", "cy", "cz"].map((k) => <Cell key={k} value={M[k]} w={50} onChange={(v) => set({ [k]: v })} />)}</span></F>}
        {M.kind === "m4" && <F l="Tabla ters yöne döner"><input type="checkbox" checked={!!M.rev} onChange={(e) => set({ rev: e.target.checked || undefined })} /></F>}
        {M.kind === "mt" && <F l="B ekseni sınırı, en az / en çok°"><span className="flex gap-1"><Cell id="cammachine-bmin" value={M.bmin ?? -30} w={56} onChange={(v) => set({ bmin: v })} /><Cell id="cammachine-bmax" value={M.bmax ?? 210} w={56} onChange={(v) => set({ bmax: v })} /></span></F>}
        {kind.live && <F l="Canlı takım devri sınırı (boş: freze devri)"><Cell id="cammachine-lmax" value={M.lmax} w={90} onChange={(v) => set({ lmax: v })} /></F>}
        {kind.turn && !["heidenhain", "grbl", "mazatrol", "pbq"].includes(cam.post) && <F l="Takım çağırma ({t}: 6, {tt}: 06)"><Cell id="cammachine-tcode" text value={M.tcode ?? (M.kind === "mt" ? "T{t} M6" : "T{tt}{tt}")} w={130} onChange={(v) => set({ tcode: v })} /></F>}
        {["fanuc", "mazak", "iso"].includes(cam.post) && turnish && <F l="Kaba G71, diş G76 çevrimiyle"><input type="checkbox" data-testid="cammachine-cycles" checked={!!cam.prog?.cycles} onChange={(e) => prog({ cycles: e.target.checked || undefined })} /></F>}
        <F l="En yüksek freze devri (d/dk)"><Cell id="cammachine-smax" value={M.smax} w={90} onChange={(v) => v > 0 && set({ smax: v })} /></F>
        <F l="En yüksek kesme ilerlemesi (mm/dk)"><Cell value={M.fmax} w={90} onChange={(v) => v > 0 && set({ fmax: v })} /></F>
        <F l="En yüksek torna devri (d/dk)"><Cell value={M.tmax} w={90} onChange={(v) => v > 0 && set({ tmax: v })} /></F>
        <F l="Program numarası (O)"><Cell id="cammachine-no" value={cam.prog?.no} w={90} onChange={(v) => v > 0 && prog({ no: Math.round(v) })} /></F>
        <F l="Satır numaraları (N10, N20…)"><input type="checkbox" checked={!!cam.prog?.numbers} onChange={(e) => prog({ numbers: e.target.checked || undefined })} /></F>
        {(kind.live || (!M.kind && turnish)) && LIVE[cam.post] && <div className="space-y-1 rounded border border-[#2F3746] p-2" data-testid="cammachine-live">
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
  const q = useStore((s) => s.camCode) || {}, cam = camOf(useStore((s) => s.doc)), [i, setI] = useState(0), f = q.files?.[Math.min(i, (q.files?.length || 1) - 1)];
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
const LIVE_OPS = new Set(["drill", "rotary", "rline"]); // on a lathe with a driven tool
export function sheetHTML(doc, cam, RES) {
  const used = new Set(cam.setups.flatMap((s) => s.ops.filter((o) => !o.off).map((o) => o.tool))), tr = (L, c = "td") => `<tr>${L.map((x) => `<${c}>${esc(x)}</${c}>`).join("")}</tr>`, d1 = (v) => (+v).toFixed(2).replace(".", ",");
  const setups = cam.setups.map((s) => {
    const r = RES[s.id], b = r?.box, turn = s.kind === "turn", rows = s.ops.filter((o) => !o.off).map((o, i) => { const q = ready(o, cam), t = cam.tools.find((x) => x.id === o.tool), m = r?.ops?.[o.id]; return tr([i + 1, opName(o), t ? `T${t.n} ${toolName(t)}` : "", turn && !LIVE_OPS.has(o.k) && o.k !== "tdrill" && q.vc ? `Vc ${q.vc} m/dk` : `S ${q.s}`, `${q.f} ${turn && !LIVE_OPS.has(o.k) ? "mm/dev" : "mm/dk"}`, m?.time ? minutes(m.time) : "", [m?.error, o.note].filter(Boolean).join(". ")]); }).join("");
    return `<h2>${esc(s.name)} (${turn ? "torna" : s.on ? "freze, eğik düzlem" : "freze"}${s.on ? "" : `, G${s.wcs || 54}`})</h2>${b ? `<p>Ham parça: ${turn ? `Ø${d1(b[3] - b[0])} × ${d1(b[5] - b[2])}` : `${d1(b[3] - b[0])} × ${d1(b[4] - b[1])} × ${d1(b[5] - b[2])}`} mm. Sıfır noktasından hama: ${turn ? "" : `X ${d1(b[0])} … ${d1(b[3])}, Y ${d1(b[1])} … ${d1(b[4])}, `}Z ${d1(b[2])} … ${d1(b[5])}. Toplam süre: ${minutes(s.ops.reduce((a, o) => a + ((!o.off && r.ops[o.id]?.time) || 0), 0))} (takım değişimi hariç).</p>` : ""}<table>${tr(["No", "İşlem", "Takım", "Devir", "İlerleme", "Süre", "Not"], "th")}${rows}</table>`;
  }).join("");
  const tools = cam.tools.filter((t) => used.has(t.id)).sort((a, b) => a.n - b.n).map((t) => tr([`T${t.n}`, toolName(t), t.d ? `Ø${d1(t.d)}` : "", t.l ? d1(t.l) : "", (MAKES.find((m) => m[0] === (t.mat || "carb")) || MAKES[0])[1]])).join("");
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
      {q?.done ? <p className="rounded bg-[#0F2A1A] px-2 py-1 text-[11.5px] text-[#7CE0A3]" data-testid="camtbm-done">Plan bu toleranslarla yapıldı: {q.done} işlem. Yollar kendiliğinden hesaplanır.</p> : null}
      <div className="flex gap-2">{q?.done ? <button data-testid="camtbm-ok" className={MAIN} onClick={() => setState({ dialog: null })}>Tamam</button> : null}<button data-testid="camtbm-run" className={q?.done ? PLAIN : MAIN} onClick={() => { setState({ dialog: null }); if (q) selCam(q.setup); run("CAMTBM"); }} disabled={!q?.table.length}>{q?.done ? "Yeniden yap" : "Planı toleranslara göre yap"}</button><button className={PLAIN} onClick={() => setState({ dialog: "camtbmset" })}>Aralıkları ayarla</button></div>
    </DialogContent>
  );
};
const TbmSet = () => {
  const cam = camOf(useStore((s) => s.doc)), R = rulesOf(cam), set = (p) => setCam((c) => ({ ...c, tbm: { ...rulesOf(c), ...p } })), row = (k, i, p) => set({ [k]: R[k].map((r, j) => (j === i ? { ...r, ...p } : r)) });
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
