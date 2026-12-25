// The company logo: choose, see and remove it, wherever a title block is filled in.
import { useState } from "react";
import { log } from "@/cad/store";
import { pickFile, readLogo } from "@/cad/io";
import { Icon } from "./Icon";

const BTN = "flex h-7 items-center justify-center gap-1 rounded border border-[#3E485C] px-2 text-[11.5px] hover:border-[#00E5FF]";
// → [ask, bad]: opens the file dialog and hands the picture over; what went wrong stays readable
export function useLogo(onLogo) {
  const [bad, setBad] = useState(null);
  const ask = async () => {
    const f = await pickFile("image/*");
    if (!f) return;
    try { const logo = await readLogo(f); setBad(null); onLogo(logo); } catch (e) { log(`Logo okunamadı: ${e.message}`, "err"); setBad(`Logo okunamadı: ${e.message}`); }
  };
  return [ask, bad];
}
export const LogoPick = ({ id, logo, ask, bad, onRemove }) => (
  <div>
    <div className="flex items-center gap-2">
      <button type="button" data-testid={id} className={BTN} onClick={ask}><Icon name="Image" size={13} />{logo ? "Logoyu değiştir" : "Firma logosu ekle"}</button>
      {logo && <><img src={logo.src} alt="Logo" data-testid={`${id}-shown`} className="h-7 max-w-[90px] rounded bg-white object-contain p-0.5" /><button type="button" data-testid={`${id}-remove`} className={BTN} onClick={onRemove}>Kaldır</button></>}
    </div>
    {bad && <p className="mt-1 text-[11px] text-[#FFB4B4]" data-testid={`${id}-bad`}>{bad}</p>}
  </div>
);
