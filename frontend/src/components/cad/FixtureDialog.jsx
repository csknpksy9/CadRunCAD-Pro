// Further clampings and the ways of holding a part: what is left, which side to turn up, what holds it and whether that is strong enough
import { useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState, useStore } from "@/cad/store";
import { camOf } from "@/cad/cam";
import { addSecond, checkOf, forceOf, leaveBelow, setHold } from "@/cad/commandsFix";
import { run } from "@/cad/engine";
import { setCam } from "@/cad/commandsCam";
import { f2, holdText, isRound, isStrap, pickOf } from "@/cad/fixture";
import { DLG, Head, MAIN } from "./DraftDialogs";

const PLAIN = "h-8 rounded border border-[#3E485C] px-3 text-[12px] text-[#C9D1D9] hover:border-[#00E5FF]";
const B = "#8B6B4A", S = "#5E6F88", D = "#39424F", Y = "#D9A93A"; // part, jaws, table, clamps
const PICS = {
  vise: <><path d="M8 44h84v8H8z" fill={D} /><path d="M14 22h14v22H14zM72 22h14v22H72z" fill={S} /><path d="M28 10h44v28H28z" fill={B} /></>,
  soft: <><path d="M8 48h84v6H8z" fill={D} /><path d="M12 22h20q-6 9 6 14h10v12H12zM88 22H68q6 9 -6 14H52v12h36z" fill={S} /><path d="M33 8h34v14q6 8 -5 13H38q-11 -5 -5 -13z" fill={B} /></>,
  vise2: <><path d="M8 46h84v8H8z" fill={D} /><path d="M10 30h16v16H10zM34 30h12v16H34zM54 30h12v16H54zM74 30h16v16H74z" fill={S} /><path d="M6 12h88v22H6z" fill={B} /></>,
  side: <><path d="M4 46h92v8H4z" fill={D} /><path d="M26 38h12v8H26zM62 38h12v8H62z" fill={S} /><path d="M22 16h56v22H22z" fill={B} /><path d="M6 32h16v14H6zM78 32h16v14H78z" fill={Y} /></>,
  angle: <><path d="M6 48h88v6H6zM22 4h10v44H22zM22 48L8 48 22 24z" fill={D} /><path d="M32 6h22v42H32z" fill={B} /><path d="M54 12h8v7H54zM54 34h8v7H54zM62 14h12v3H62zM62 36h12v3H62z" fill={Y} /></>,
  frame: <><path d="M4 48h92v6H4z" fill={D} /><path d="M12 26h20q-6 7 6 10h10v12H12zM82 26H68q6 7 -6 10H52v12h30z" fill={S} /><path d="M33 12h34v14q6 7 -5 10H38q-11 -3 -5 -10z" fill={B} /><path d="M82 32h14v10H82z" fill={Y} /></>,
  nest: <><path d="M6 36h22v6h44v-6h22v16H6z" fill={S} /><path d="M29 26h42v15H29z" fill={B} /><path d="M14 20h22v5H14zM64 20h22v5H64zM19 12h4v24h-4zM77 12h4v24h-4z" fill={Y} /></>,
  clamp: <><path d="M6 42h88v10H6z" fill={D} /><path d="M26 28h48v14H26z" fill={B} /><path d="M12 22h22v5H12zM66 22h22v5H66zM17 14h4v28h-4zM79 14h4v28h-4z" fill={Y} /></>,
  vblock: <><path d="M22 52l0 -22 28 20 28 -20 0 22z" fill={S} /><circle cx="50" cy="28" r="15" fill={B} /><path d="M20 8h60v5H20z" fill={Y} /></>,
  vac: <><path d="M10 38h80v14H10z" fill={S} /><path d="M20 24h60v14H20z" fill={B} /><path d="M30 38v6M42 38v6M54 38v6M66 38v6" stroke="#4FC3F7" strokeWidth="2" /></>,
  mag: <><path d="M10 38h80v14H10z" fill={S} /><path d="M24 40v10M36 40v10M48 40v10M60 40v10M72 40v10" stroke="#FF6B6B" strokeWidth="3" /><path d="M20 22h60v16H20z" fill={B} /></>,
  chuck: <><circle cx="50" cy="30" r="25" fill={D} /><circle cx="50" cy="30" r="11" fill={B} /><path d="M45 5h10v14H45zM26 33l13 -5 3 7 -14 7zM74 33l-13 -5 -3 7 14 7z" fill={S} /></>,
  pie: <><path d="M51 29L51 4A26 26 0 0 1 73 43zM49 29L49 4A26 26 0 0 0 27 43zM50 31L72 45A26 26 0 0 1 28 45z" fill={S} /><circle cx="50" cy="30" r="12" fill={B} /></>,
  collet: <><path d="M6 10h34v40H6z" fill={D} /><path d="M40 16h16l6 7v14l-6 7H40z" fill={S} /><path d="M6 24h88v12H6z" fill={B} /></>,
  arbor: <><path d="M12 8h10v44H12z" fill={D} /><path d="M22 24h50v12H22z" fill={S} /><path d="M34 10h32v14H34zM34 36h32v14H34z" fill={B} /></>,
};
const kN = (v) => f2(v / 1000);
const Way = ({ h, F, on, onPick, best }) => {
  const q = checkOf(h, F, h.H), enough = q.have >= q.N, n = h.cover?.length || 0;
  return (
    <button data-testid={`hold-${h.k}`} aria-pressed={on} disabled={!h.ok} onClick={onPick} className={`flex w-full gap-2.5 rounded border p-2 text-left disabled:opacity-45 ${on ? "border-[#00E5FF] bg-[#00E5FF]/10" : "border-[#2F3746] hover:border-[#5E8FC4]"}`}>
      <svg width="68" height="40" viewBox="0 0 100 58" className="shrink-0" aria-hidden="true">{PICS[h.k]}</svg>
      <span className="min-w-0 flex-1 text-[11px] leading-snug text-[#8C97A7]">
        <span className="flex items-center gap-1.5"><b className="text-[12px] text-[#E6EDF3]">{h.name}</b>{best && h.ok && <span className="rounded bg-[#0F2A1A] px-1 text-[10px] text-[#7CE0A3]">önerilen</span>}{h.special && <span className="rounded bg-[#33290F] px-1 text-[10px] text-[#FFD27A]">parçaya özel</span>}</span>
        <span className="block">{isRound(h.k) ? `Ø${f2(h.w)}, tutulan boy ${f2(h.grip ?? h.h)} mm` : isStrap(h.k) ? `${h.C?.length || 2} pabuç` : h.w ? `Açıklık ${f2(h.w)} mm, tutulan yükseklik ${f2(h.h)} mm` : `Tutan alan ${f2(h.area / 100)} cm²`}</span>
        <span className={`block ${enough ? "" : "text-[#FFB4B4]"}`}>{`Gereken sıkma ${kN(q.N)} kN, eldeki ${kN(q.have)} kN`}</span>
        {n > 0 && <span className="block text-[#FFD27A]">{`${n} yüzü örter; onları önceki bağlamada işleyin`}</span>}
        {!h.ok && h.why && <span className="block text-[#FFB4B4]">{h.why}</span>}
      </span>
    </button>
  );
};
const Force = ({ q }) => (q.F > 0 ? <p className="text-[11px] text-[#8C97A7]">{`Hesapta en zorlu işlem: ${holdText(q)}. Emniyet 2,5; sürtünme 0,19. Mengene 30 kN, ayna 40 kN, yandan sıkma elemanı 12 kN sayıldı.`}</p> : null);

const Second = () => {
  const q = useStore((s) => s.camSecond), cam = camOf(useStore((s) => s.doc)), [i, setI] = useState(0), way = q.ways[i], F = forceOf(q.from), best = Math.max(0, pickOf(way.holds, F.F)), [k, setK] = useState(best), h = way.holds[k], [build, setBuild] = useState(true);
  const go = (n) => { setI(n); setK(Math.max(0, pickOf(q.ways[n].holds, F.F))); }, before = cam.setups.find((s) => s.id === q.from);
  return (
    <DialogContent className={`${DLG} max-w-[760px]`} data-testid="camsecond-modal">
      <Head title="İkinci bağlama">{`${q.left.length} yüzeye bu bağlamalarla ulaşılamıyor. Parçayı nasıl çevireceğinizi ve neyle tutacağınızı seçin; kalan işlemler kendiliğinden planlanır.`}</Head>
      <div className="grid gap-4 md:grid-cols-[230px_1fr]">
        <div className="flex flex-col gap-1.5" data-testid="camsecond-ways">
          <div className="text-[11px] text-[#8C97A7]">Parçanın duruşu</div>
          {q.ways.map((w, n) => <button key={n} data-testid={`camsecond-way-${n}`} aria-pressed={n === i} onClick={() => go(n)} className={`rounded border p-2 text-left ${n === i ? "border-[#00E5FF] bg-[#00E5FF]/10" : "border-[#2F3746] hover:border-[#5E8FC4]"}`}><b className="block text-[12px] text-[#E6EDF3]">{w.flip ? "Ters çevir" : "Yan yatır"}</b><span className="text-[11px] text-[#8C97A7]">{`Kalan ${q.left.length} yüzeyden ${w.faces.length} tanesi işlenir`}{w.holds.some((x) => x.ok) ? "" : ", tutacak yer yok"}</span></button>)}
          {way.faces.length < q.left.length && <p className="text-[11px] text-[#FFD27A]">Kalanlar için bu komutu yeniden çalıştırın; üçüncü bağlama önerilir.</p>}
          {q.same.length > 0 && <p className="text-[11px] text-[#8C97A7]" data-testid="camsecond-same">{`${q.same.length} yüzey ${before?.name} içinde başka yönden de işlenebilir: Eğik Düzlem / Frezeleme Yönü.`}</p>}
          {q.hidden > 0 && <p className="text-[11px] text-[#FFD27A]">{`${q.hidden} yüzeye hiçbir yönden düz takımla ulaşılamıyor.`}</p>}
        </div>
        <div className="flex max-h-[360px] flex-col gap-1.5 overflow-y-auto pr-1">
          <div className="text-[11px] text-[#8C97A7]">Bağlama</div>
          {way.holds.map((x, n) => <Way key={x.k} h={x} best={n === best} F={F.F} on={n === k} onPick={() => setK(n)} />)}
          {!way.holds.length && <p className="text-[12px] text-[#FFD27A]" data-testid="camsecond-none">Bu duruşta tutulacak yüzey kalmıyor. Parçada bir tutma payı bırakın ya da başka duruş seçin.</p>}
        </div>
      </div>
      <Force q={F} />
      {h?.special && <label className="flex items-center gap-2 text-[11.5px]"><input type="checkbox" data-testid="camsecond-build" checked={build} onChange={(e) => setBuild(e.target.checked)} />Plandan sonra bağlama kalıbını da hazırla (3B montaj ve teknik resim)</label>}
      <div className="flex gap-2"><button data-testid="camsecond-ok" className={`${MAIN} disabled:opacity-40`} disabled={!h?.ok} onClick={() => addSecond(way, h, h.special && build)}>Bağlamayı ekle ve planla</button><button className={PLAIN} onClick={() => setState({ dialog: null })}>Gerek yok</button></div>
    </DialogContent>
  );
};
const HoldOf = () => {
  const q = useStore((s) => s.camHold), { vise, setups } = camOf(useStore((x) => x.doc)), s = setups.find((x) => x.id === q.id), F = forceOf(q.id), best = Math.max(0, pickOf(q.holds, F.F)), [k, setK] = useState(s?.hold ? Math.max(0, q.holds.findIndex((h) => h.k === s.hold.k)) : best), h = q.holds[k], [high, setHigh] = useState(""), [wide, setWide] = useState(s?.hold?.dc ? String(s.hold.dc) : "");
  const most = h?.h, own = +String(high).replace(",", "."), dc = +String(wide).replace(",", "."), jaws = ["chuck", "pie"].includes(h?.k), wrong = (jaws && wide !== "" && !(dc >= 50 && dc <= 2000)) || (high !== "" && !(own >= 3 && own <= most));
  const [open, setOpen] = useState(vise ? String(vise) : ""), again = () => { const v = +String(open).replace(",", "."), to = v >= 30 && v <= 3000 ? v : undefined; if (to !== vise) { setCam((c) => ({ ...c, vise: to })); run("CAMHOLD"); } };
  if (!s) return null;
  return (
    <DialogContent className={`${DLG} max-w-[520px]`} data-testid="camhold-modal">
      <Head title={`Bağlama şekli: ${s.name}`}>Seçilen bağlama simülasyonda görünür; takım ona değerse uyarılır.</Head>
      <div className="flex max-h-[380px] flex-col gap-1.5 overflow-y-auto pr-1">{q.holds.map((x, n) => <Way key={x.k} h={x} best={n === best} F={F.F} on={n === k} onPick={() => { setK(n); setHigh(""); }} />)}</div>
      {!q.holds.length && <div className="rounded bg-[#33290F] p-2 text-[12px] text-[#FFD27A]" data-testid="camhold-none">{q.first && s.stock?.k !== "body" ? <>Hamın altında tutulacak pay yok; çene bitecek yan yüzeyleri örter.<button data-testid="camhold-low" className="mt-1.5 block rounded border border-[#FFD27A]/60 px-2 py-0.5 hover:bg-[#FFD27A]/15" onClick={() => leaveBelow(s.id)}>Altta 8 mm pay bırak</button></> : "Bu duruşta tutulacak yüzey kalmıyor. Parçada bir tutma payı bırakın ya da başka duruş seçin."}</div>}
      {h && !["clamp", "vac", "mag", "vblock"].includes(h.k) && most > 3 && <label className="flex items-center gap-2 text-[11.5px]">Tutulan yükseklik<input data-testid="camhold-h" value={high} placeholder={f2(most)} onChange={(e) => setHigh(e.target.value)} className={`h-6 w-20 rounded border bg-[#0F1217] px-1 font-mono text-[11px] text-[#E6EDF3] outline-none ${wrong ? "border-[#FF6B6B]" : "border-[#2F3746]"}`} />{`mm (3 ile ${f2(most)} arası)`}</label>}
      {jaws && <label className="flex items-center gap-2 text-[11.5px]">Ayna çapı<input data-testid="camhold-dc" value={wide} placeholder="200" onChange={(e) => setWide(e.target.value)} className="h-6 w-20 rounded border border-[#2F3746] bg-[#0F1217] px-1 font-mono text-[11px] text-[#E6EDF3] outline-none" />mm</label>}
      {h?.low > 0 && s.kind !== "turn" && <p className="text-[11px] text-[#8C97A7]" data-testid="camhold-below">{`Hamın altında ${f2(h.low)} mm pay bırakılır; bağlama yalnız bu payı tutar.`}</p>}
      {h?.low > 0 && s.kind === "turn" && <p className="text-[11px] text-[#8C97A7]" data-testid="camhold-bar">{`Parçanın arkasında ${f2(h.low)} mm çubuk kalır; bağlama yalnız bu payı tutar.`}</p>}
      {q.holds.some((x) => x.k.startsWith("vise")) && <label className="flex items-center gap-2 text-[11.5px]">Mengenenizin açıklığı<input data-testid="camhold-open" value={open} placeholder="200" onChange={(e) => setOpen(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") again(); }} onBlur={again} className="h-6 w-20 rounded border border-[#2F3746] bg-[#0F1217] px-1 font-mono text-[11px] text-[#E6EDF3] outline-none" />mm</label>}
      <Force q={F} />
      <div className="flex gap-2"><button data-testid="camhold-ok" className={`${MAIN} disabled:opacity-40`} disabled={!h?.ok || wrong} onClick={() => setHold(s.id, { ...h, ...(high ? { h: own, grip: Math.min(h.grip ?? own, own) } : {}), ...(jaws && wide ? { dc } : {}) })}>Bu bağlamayı kullan</button>{s.hold && <button data-testid="camhold-off" className={PLAIN} onClick={() => setHold(s.id, null)}>Bağlamayı kaldır</button>}</div>
    </DialogContent>
  );
};
const Hold = () => { const q = useStore((s) => s.camHold); return <HoldOf key={`${q.id}|${q.holds.map((h) => `${h.k}${h.ok ? 1 : 0}`)}`} />; }; // another opening of the vise: another choice
export const HOLDS = { camsecond: Second, camhold: Hold };
