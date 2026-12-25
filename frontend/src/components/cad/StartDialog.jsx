// The first window: what to start with, the files used last, and work that was left unsaved by a crash.
import { useEffect, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { log, setState, tabDoc, useStore } from "@/cad/store";
import { drawOf, forget, openLeft, startNew } from "@/cad/session";
import { fetchGiven, openFiles } from "@/cad/io";
import { run } from "@/cad/engine";
import { DLG, Head } from "./DraftDialogs";
import { Icon } from "./Icon";
import { Logo } from "./Logo";

const KINDS = [
  ["part", "Parça", "Box", "Tek bir 3B parça tasarla"],
  ["asm", "Montaj", "Boxes", "Parçaları bir araya getir"],
  ["sheet", "Teknik Resim", "FileText", "Antetli pafta, görünüşler"],
  ["flat", "2B Çizim", "PencilRuler", "Çizgi, ölçü, yazı"],
];
const when = (t) => new Date(t).toLocaleString("tr-TR", { day: "numeric", month: "long", hour: "2-digit", minute: "2-digit" });
const say = (e) => log(`Açılamadı: ${e.message}`, "err");
const ROW = "flex w-full items-center gap-3 rounded border border-[#2F3746] bg-[#151820] px-3 py-2 text-left text-[12px] hover:border-[#00E5FF]";
const Title = ({ children }) => <div className="mb-1.5 text-[11px] font-semibold uppercase tracking-wide text-[#8C97A7]">{children}</div>;

const Left = ({ r }) => {
  const [sure, setSure] = useState(false);
  return (
    <div className="flex items-center gap-3 rounded border border-[#FF9F0A]/50 bg-[#FF9F0A]/10 px-3 py-2 text-[12px]" data-testid="left-row">
      <Icon name="History" size={16} className="shrink-0 text-[#FF9F0A]" />
      <span className="min-w-0 flex-1"><b className="block truncate font-medium text-white">{r.name}</b><span className="text-[11px] text-[#8C97A7]">{r.old ? "Önceki sürümün sakladığı son çizim" : `Kaydedilmemiş, ${when(r.when)}`}</span></span>
      {sure ? <>
        <span className="text-[11px] text-[#FF6B6B]">Kalıcı olarak silinsin mi?</span>
        <button data-testid="left-drop-yes" onClick={() => forget(r).catch(say)} className="rounded border border-[#FF6B6B]/60 px-2.5 py-1 text-[#FF6B6B] hover:bg-[#FF6B6B]/15">Sil</button>
        <button onClick={() => setSure(false)} className="px-1 hover:text-white">Vazgeç</button>
      </> : <>
        <button data-testid="left-open" onClick={() => openLeft(r).catch(say)} className="rounded border border-[#FF9F0A]/60 px-2.5 py-1 text-[#FF9F0A] hover:bg-[#FF9F0A]/15">Kurtar</button>
        <button data-testid="left-drop" onClick={() => setSure(true)} className="px-1 text-[#8C97A7] hover:text-white">Sil</button>
      </>}
    </div>
  );
};

export const StartDialog = () => {
  const left = useStore((s) => s.left), tabs = useStore((s) => s.tabs);
  const [recent, setRecent] = useState([]), [sheet, setSheet] = useState(false);
  useEffect(() => {
    const load = () => window.pywebview?.api?.recent?.().then(setRecent).catch(() => {});
    load();
    window.addEventListener("pywebviewready", load);
    return () => window.removeEventListener("pywebviewready", load);
  }, []);
  const openRecent = async (r) => {
    try {
      const got = await window.pywebview.api.open_recent(r.path);
      if (!got) throw new Error(`${r.name} artık yerinde değil`);
      setState({ dialog: null });
      openFiles(await fetchGiven([got]), true);
    } catch (e) { say(e); }
  };
  const models = tabs.filter((t) => tabDoc(t.id)?.features.length);
  return (
    <DialogContent className={`${DLG} max-w-[760px]`} data-testid="start-modal">
      <div className="flex items-end gap-3 text-[#F4F6F8]"><Logo size={34} /><span data-testid="start-version" className="pb-0.5 text-[11px] text-[#8C97A7]">Sürüm {process.env.REACT_APP_VERSION}</span></div>
      <Head title="Ne yapmak istiyorsunuz?">{sheet ? "Teknik resim neden yapılsın?" : "Yeni bir çalışma başlatın ya da kayıtlı bir dosya açın."}</Head>
      {sheet ? (
        <div className="flex flex-col gap-2">
          {models.map((t) => <button key={t.id} data-testid="start-sheet-model" className={ROW} onClick={() => drawOf(t.id)}><Icon name="Box" size={18} className="text-[#00E5FF]" />Açık modelden: {tabDoc(t.id).name}</button>)}
          <button data-testid="start-sheet-empty" className={ROW} onClick={() => startNew("sheet")}><Icon name="FileText" size={18} className="text-[#00E5FF]" />Boş pafta</button>
          {!models.length && <p className="text-[11.5px] text-[#8C97A7]">Bir modelin görünüşlerini çıkarmak için önce modeli açın, sonra Teknik Resim sekmesine geçin.</p>}
          <button data-testid="start-back" className="self-start px-1 text-[12px] text-[#8C97A7] hover:text-white" onClick={() => setSheet(false)}>← Geri</button>
        </div>
      ) : <>
        <div className="grid grid-cols-4 gap-3">
          {KINDS.map(([k, l, icon, d]) => (
            <button key={k} data-testid={`start-${k}`} onClick={() => (k === "sheet" ? setSheet(true) : startNew(k))} className="flex flex-col items-center gap-2 rounded border border-[#2F3746] bg-[#151820] px-2 py-5 text-center hover:border-[#00E5FF] hover:bg-[#00E5FF]/5">
              <Icon name={icon} size={34} className="text-[#00E5FF]" /><b className="text-[12.5px] font-semibold text-white">{l}</b><span className="text-[11px] text-[#8C97A7]">{d}</span>
            </button>
          ))}
        </div>
        <button data-testid="start-open" onClick={() => run("OPEN")} className={ROW}><Icon name="FolderOpen" size={18} className="text-[#00E5FF]" /><span><b className="font-semibold text-white">Dosya Aç...</b> <span className="text-[#8C97A7]">CADRUN, DWG, DXF, STEP, SolidWorks, CATIA, NX, PDF</span></span></button>
        {left.length > 0 && <div data-testid="start-left"><Title>Kaydedilmeden kalan çalışmalar</Title><div className="flex max-h-[170px] flex-col gap-1.5 overflow-y-auto">{left.map((r) => <Left key={r.key} r={r} />)}</div></div>}
        {recent.length > 0 && <div data-testid="start-recent"><Title>Son dosyalar</Title><div className="flex max-h-[190px] flex-col overflow-y-auto">
          {recent.map((r) => <button key={r.path} title={r.path} onClick={() => openRecent(r)} className="flex items-baseline gap-3 rounded px-2 py-1 text-left text-[12px] hover:bg-[#2B3240]"><span className="shrink-0 text-white">{r.name}</span><span className="min-w-0 flex-1 truncate text-[11px] text-[#8C97A7]">{r.folder}</span><span className="shrink-0 text-[11px] text-[#8C97A7]">{when(r.when)}</span></button>)}
        </div></div>}
      </>}
    </DialogContent>
  );
};
