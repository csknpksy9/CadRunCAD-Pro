import { useEffect, useRef } from "react";
import { useStore, setState } from "@/cad/store";
import { answerValue, closeValue } from "@/cad/commandsValue";

// The value of a dimension, written over it on the drawing.
export const ValueBox = ({ box, me }) => {
  const ve = useStore((s) => s.valueEdit), input = useRef(null);
  const key = ve?.key, given = useRef(null); // the box that was given up: leaving it must not apply its text
  useEffect(() => { if (key) { input.current?.focus(); input.current?.select(); } }, [key]);
  if (!ve || (ve.view && ve.view !== me.current)) return null;
  const focusCanvas = () => document.querySelector('[data-testid="cmd-input"]')?.focus();
  return (
    <div ref={box} className="absolute z-20 flex flex-col items-center gap-1" data-testid="value-box">
      <div className="flex items-center rounded border border-[#0A84FF] bg-[#0F1217] shadow-lg">
        <input ref={input} key={key} defaultValue={ve.value} data-testid="value-input" aria-label="Ölçü değeri"
          className={`h-[28px] w-[96px] bg-transparent px-2 text-center font-mono text-[13px] outline-none ${ve.error ? "text-[#FF8A8A]" : "text-white"}`}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === "Enter") { e.preventDefault(); answerValue(ve.d, e.currentTarget.value, ve.value); if (!input.current) focusCanvas(); }
            if (e.key === "Escape") { given.current = key; closeValue(); focusCanvas(); }
          }}
          onBlur={(e) => { if (given.current !== key && e.relatedTarget?.dataset?.testid !== "value-text") { if (ve.error) closeValue(); else answerValue(ve.d, e.currentTarget.value, ve.value); } }} />
        {ve.d.id && <button data-testid="value-text" title="Ölçü yazısını düzenle" onClick={() => setState({ valueEdit: null, dialog: "text", editId: ve.d.id, textDraft: null })} className="h-[28px] border-l border-[#2F3746] px-2 text-[11px] text-[#8C97A7] hover:text-[#00E5FF]">Yazı</button>}
      </div>
      {ve.error && <div className="max-w-[260px] rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="value-error">{ve.error}</div>}
    </div>
  );
};
