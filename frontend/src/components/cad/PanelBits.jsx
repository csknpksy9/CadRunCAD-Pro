export const inCls = "h-[22px] w-full rounded border border-[#2F3746] bg-[#0F1217] text-[11px] outline-none";
export const Row = ({ k, children }) => (
  <div className="grid grid-cols-[96px_1fr] items-center gap-2 px-3 py-[3px]">
    <span className="truncate text-[11px] text-[#8C97A7]" title={k}>{k}</span>
    <div className="min-w-0 text-[11.5px] text-[#E6EDF3]">{children}</div>
  </div>
);
export const NumIn = ({ value, onChange, testid }) => (
  <input data-testid={testid} defaultValue={typeof value === "number" ? +value.toFixed(4) : value} key={String(value)}
    onBlur={(e) => { const v = e.target.value; if (String(v) !== String(value) && onChange(v) === false) e.target.value = value; }}
    onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    className="h-[22px] w-full rounded border border-[#2F3746] bg-[#0F1217] px-1.5 font-mono text-[11px] text-[#E6EDF3] outline-none focus:border-[#00E5FF]" />
);
