// The question before a drawing with unsaved changes is closed.
import { Dialog, DialogContent } from "@/components/ui/dialog";
import { useStore } from "@/cad/store";
import { DLG, Head } from "./DraftDialogs";

const BTN = "h-8 rounded px-4 text-[12px]";
export const SaveAsk = () => {
  const ask = useStore((s) => s.leaving);
  if (!ask) return null;
  const { names, answer } = ask, one = names.length === 1;
  return (
    <Dialog open onOpenChange={(o) => !o && answer("stay")}>
      <DialogContent className={`${DLG} max-w-[480px]`} data-testid="save-ask">
        <Head title={one ? `"${names[0]}" kaydedilsin mi?` : `${names.length} çizim kaydedilsin mi?`}>Son kayıttan sonra yapılan değişiklikler var. Kaydetmeden kapatırsanız bu değişiklikler silinir.</Head>
        {!one && <ul className="max-h-[160px] overflow-y-auto rounded border border-[#2F3746] bg-[#151820] px-3 py-2 text-[12px]">{names.map((n, i) => <li key={i}>{n}</li>)}</ul>}
        <div className="flex justify-end gap-2">
          <button data-testid="ask-stay" onClick={() => answer("stay")} className={`${BTN} border border-[#3E485C] hover:border-[#00E5FF]`}>Vazgeç</button>
          <button data-testid="ask-drop" onClick={() => answer("drop")} className={`${BTN} border border-[#3E485C] hover:border-[#FF6B6B] hover:text-[#FF6B6B]`}>Kaydetmeden kapat</button>
          <button data-testid="ask-save" autoFocus onClick={() => answer("save")} className={`${BTN} bg-[#00E5FF] font-semibold text-[#0B0D10] hover:bg-[#5cefff]`}>{one ? "Kaydet" : "Hepsini kaydet"}</button>
        </div>
      </DialogContent>
    </Dialog>
  );
};
