// The tools of CAM: the list of the document, the library, and the editor that draws a tool from its sizes while they are typed.
import { useEffect, useRef, useState } from "react";
import { DialogContent } from "@/components/ui/dialog";
import { setState, useStore } from "@/cad/store";
import { OPS, autoValues, camOf, fitsOp } from "@/cad/cam";
import { GROUPS, INSERTS, LIBRARY, MAKES, NEW_FORM, TOOL_FIELDS, TOOL_KINDS, cutting, faulty, freshTool, holdFields, holding, kindOf, mm, newTool, nextNo, toolName, widest } from "@/cad/camtools";
import { insertOf } from "@/cad/camsim";
import { keepTools, ownTools, setCam } from "@/cad/commandsCam";
import { DLG, Head, MAIN, inputCls } from "./DraftDialogs";
import { Icon } from "./Icon";

const PLAIN = "h-7 rounded border border-[#3E485C] px-2.5 text-[11.5px] text-[#C9D1D9] hover:border-[#00E5FF] disabled:opacity-40";
const toNum = (v) => { const t = String(v).trim().replace(",", "."); return t === "" ? undefined : Number.isFinite(+t) ? +t : null; };
const Num = ({ id, value, none, onChange, onFocus, w = 78 }) => {
  const [text, setText] = useState(value ?? ""), typing = useRef(false);
  useEffect(() => { if (!typing.current) setText(value === undefined || value === null ? "" : String(value).replace(".", ",")); }, [value]);
  return <input data-testid={id} value={text} placeholder={none} onFocus={() => { typing.current = true; onFocus?.(); }} onBlur={() => { typing.current = false; if (toNum(text) === null) setText(value ?? ""); }} onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
    onChange={(e) => { setText(e.target.value); const v = toNum(e.target.value); if (v !== null) onChange(v); }} style={{ width: w }} className={`h-6 rounded border bg-[#0F1217] px-1.5 font-mono text-[11px] text-[#E6EDF3] outline-none placeholder:text-[#5E8FC4] focus:border-[#00E5FF] ${toNum(text) === null ? "border-[#FF6B6B]" : "border-[#2F3746]"}`} />;
};
const Field = ({ l, children }) => <label className="flex items-center justify-between gap-2 text-[11px] text-[#8C97A7]"><span>{l}</span>{children}</label>;
const Box = ({ title, children, tid }) => <div className="rounded border border-[#2F3746] p-2" data-testid={tid}><p className="mb-1.5 text-[10.5px] font-bold uppercase tracking-wide text-[#6B7585]">{title}</p>{children}</div>;

// ---------- drawing ----------
const W = 250, H = 330, INK = "#C9D1D9", DIM = "#00E5FF";
export const ToolDrawing = ({ t, hot, w = W, h = H, plain }) => {
  const turn = TOOL_KINDS[t.k]?.turn;
  if (turn) return <TurnDrawing t={t} hot={hot} w={w} h={h} />;
  const C = cutting(t), rest = holding(t), top = rest[rest.length - 1][2], R = Math.max(widest(t), ...rest.map((q) => q[0])), wide = widest(t), end = C[C.length - 1][1];
  // the cutting part is what matters: the picture ends a little above it when the rest is much longer
  const upto = plain ? Math.min(top, end * 1.6 + 2) : Math.min(top, Math.max(end * 2.6, rest[rest.length - 1][1] + 6)), s = Math.min((h - 60) / upto, (w - (plain ? 10 : 110)) / (2 * (plain ? wide : Math.min(R, wide * 3)))), cx = w / 2 - (plain ? 0 : 14), y = (z) => h - 34 - z * s, x = (r) => cx + r * s;
  const both = (P) => [...P.map(([r, z]) => [x(r), y(z)]), ...[...P].reverse().map(([r, z]) => [x(-r), y(z)])].map((p) => p.map((v) => v.toFixed(2)).join()).join(" "), vert = (z0, z1, at, f, l) => ({ z0, z1, at, f, l });
  const D = [], F = TOOL_KINDS[t.k].f, has = (f) => F.includes(f);
  if (has("l")) D.push(vert(0, end, 0, "l", mm(t.l)));
  if (has("w") && t.w) D.push(vert(0, +t.w, 1, "w", mm(t.w)));
  if (has("l1") && t.l1) D.push(vert(0, +t.l1, 1, "l1", mm(t.l1)));
  if (t.out > 0) D.push(vert(0, Math.min(upto, +t.out), 1, "out", mm(t.out)));
  const dia = t.k === "round" ? +t.d1 : has("d") && +t.d > 0 ? +t.d : 2 * wide;
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} data-testid={plain ? undefined : "camtool-drawing"}>
      <defs><clipPath id={`cut-${w}`}><rect x="0" y="6" width={w} height={h} /></clipPath></defs>
      <g clipPath={`url(#cut-${w})`}>
        {rest.map(([r, z0, z1], i) => <rect key={i} x={x(-r)} width={2 * r * s} y={y(z1)} height={(z1 - z0) * s} fill={i === rest.length - 1 ? "#39424F" : "#69768A"} stroke={INK} strokeWidth="0.7" />)}
        <polygon points={both(C)} fill="#D9A93A" stroke="#FFE3A0" strokeWidth="0.9" />
        {!plain && +t.helix > 0 && Array.from({ length: Math.max(1, +t.z || 2) }, (_, i) => { const lead = (2 * Math.PI * wide) / Math.tan((Math.min(80, t.helix) * Math.PI) / 180), P = []; for (let k = 0; k <= 60; k++) { const z = (end * k) / 60, a = (2 * Math.PI * z) / lead + (i * 2 * Math.PI) / (+t.z || 2); if (Math.cos(a) > 0) P.push(`${P.length && P.on ? "L" : "M"}${x(wide * Math.sin(a) * (cuttingR(C, z) / wide)).toFixed(1)} ${y(z).toFixed(1)}`); P.on = Math.cos(a) > 0; } return <path key={i} d={P.join("")} fill="none" stroke="#7A5A10" strokeWidth="0.9" />; })}
      </g>
      <line x1={cx} x2={cx} y1={2} y2={h - 24} stroke="#5E8FC4" strokeDasharray="9 3 2 3" strokeWidth="0.6" />
      {!plain && <>
        <g stroke={["d", "d1"].includes(hot) ? DIM : "#7E8A9C"} strokeWidth="0.8"><line x1={x(-dia / 2)} x2={x(dia / 2)} y1={h - 18} y2={h - 18} markerStart="url(#ar)" markerEnd="url(#ar)" /><line x1={x(-dia / 2)} x2={x(-dia / 2)} y1={y(0) + 3} y2={h - 14} /><line x1={x(dia / 2)} x2={x(dia / 2)} y1={y(0) + 3} y2={h - 14} /></g>
        <text x={cx} y={h - 4} textAnchor="middle" fontSize="11" fill={["d", "d1"].includes(hot) ? DIM : INK}>Ø{mm(dia)}</text>
        {D.map((q) => { const X = w - 12 - q.at * 26, c = hot === q.f ? DIM : "#7E8A9C"; return <g key={q.f} stroke={c} strokeWidth="0.8"><line x1={X} x2={X} y1={y(q.z0)} y2={Math.max(8, y(q.z1))} markerStart="url(#ar)" markerEnd="url(#ar)" /><line x1={x(wide * 0.5)} x2={X + 4} y1={y(q.z1)} y2={y(q.z1)} strokeDasharray="2 2" /><line x1={cx} x2={X + 4} y1={y(q.z0)} y2={y(q.z0)} strokeDasharray="2 2" /><text x={X - 4} y={(y(q.z0) + Math.max(8, y(q.z1))) / 2} transform={`rotate(-90 ${X - 4} ${(y(q.z0) + Math.max(8, y(q.z1))) / 2})`} textAnchor="middle" fontSize="11" stroke="none" fill={hot === q.f ? DIM : INK}>{q.l}</text></g>; })}
        {["rc", "ang", "taper", "kr"].filter((f) => has(f) && t[f] !== undefined).map((f, i) => <text key={f} x={8} y={h - 60 - 14 * i} fontSize="11" fill={hot === f ? DIM : INK}>{f === "rc" ? `R${mm(t.rc)}` : `${{ ang: "∠", taper: "yan ", kr: "Kr " }[f]}${mm(t[f])}°`}</text>)}
        <defs><marker id="ar" viewBox="0 0 8 8" refX="4" refY="4" markerWidth="5" markerHeight="5" orient="auto-start-reverse"><circle cx="4" cy="4" r="2.4" fill="#7E8A9C" /></marker></defs>
      </>}
    </svg>
  );
};
const cuttingR = (C, z) => { for (let i = 1; i < C.length; i++) if (z <= C[i][1] + 1e-9 && C[i][1] > C[i - 1][1]) return C[i - 1][0] + ((C[i][0] - C[i - 1][0]) * (z - C[i - 1][1])) / (C[i][1] - C[i - 1][1]); return C[C.length - 1][0]; };
// A turning tool: the insert over the profile that it cuts, seen as on the machine (axis to the right)
const TurnDrawing = ({ t, hot, w, h }) => {
  const inside = t.k === "tid" || t.k === "gin", s = t.k === "tod" || t.k === "tid" ? Math.min(9, 60 / Math.max(+t.rc || 0.4, 1.2), 90 / (+t.le || 11)) : 9, len = t.k === "tod" || t.k === "tid" ? Math.max(6, +t.le || 11) : 14, S = insertOf(t, { inside }) || [], sg = inside ? -1 : 1, x0 = w * 0.38, y0 = inside ? h * 0.34 : h * 0.72, X = (z) => x0 + z * s, Y = (r) => y0 - r * s;
  let P = S;
  if (["tod", "tid"].includes(t.k) && S.length > 2 && t.ang > 0) { // the real length of the edges, closed as the insert is
    const a = S[1], b = S[S.length - 2], A = S[0], B = S[S.length - 1], u = (p, q) => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return [p[0] + ((q[0] - p[0]) * len) / l, p[1] + ((q[1] - p[1]) * len) / l]; }, p = u(a, A), q = u(b, B);
    P = [p, ...S.slice(1, -1), q, ...(["T", "W"].includes(t.ins) ? [] : [[p[0] + q[0] - (a[0] + b[0]) / 2, p[1] + q[1] - (a[1] + b[1]) / 2]])];
  } else if (t.ins === "R" || (["tod", "tid"].includes(t.k) && !(t.ang > 0))) P = Array.from({ length: 40 }, (_, i) => { const r = +t.rc || 4, a = (i / 40) * 2 * Math.PI; return [r + r * Math.cos(a), sg * (r + r * Math.sin(a))]; });
  else P = S.map(([z, r]) => [Math.abs(r) > 20 ? (z / Math.abs(r)) * 20 : z, Math.sign(r) * Math.min(Math.abs(r), 20)]);
  if (t.k === "gface") { const q = +t.w || 3, l = (+t.dep || 10) + 4; P = [[0, 0], [0, q], [l, q * 0.9], [l, q * 0.1]]; }
  const lab = [t.k !== "thread" && ["rc", `R${mm(t.rc || 0)}`], ["tod", "tid"].includes(t.k) && t.ang > 0 && ["ang", `Uç ${mm(t.ang)}°`], ["tod", "tid"].includes(t.k) && t.ang > 0 && ["lead", `Yaklaşma (KAPR) ${mm(90 + (+t.lead || 0))}°`], t.w && ["w", `Genişlik ${mm(t.w)}`], t.dep && ["dep", `Derinlik ≤ ${mm(t.dep)}`], t.k === "thread" && ["ang", `Diş ${t.ang || 60}°`], inside && t.d && ["d", `Bara Ø${mm(t.d)}`]].filter(Boolean);
  return (
    <svg width={w} height={h} data-testid="camtool-drawing">
      {t.k === "gface" ? <rect x={0} y={h * 0.4} width={x0} height={h * 0.5} fill="#27303D" /> : <><rect x={0} y={inside ? 0 : y0} width={w * 0.9} height={inside ? y0 : h - y0 - 30} fill="#27303D" /><line x1={0} x2={w * 0.9} y1={y0} y2={y0} stroke="#69768A" /></>}
      {!inside && t.k !== "gface" && <text x={6} y={y0 + 16} fontSize="10" fill="#8C97A7">parça</text>}{inside && <text x={6} y={14} fontSize="10" fill="#8C97A7">parça</text>}
      <polygon points={P.map(([z, r]) => `${X(z).toFixed(1)},${Y(r).toFixed(1)}`).join(" ")} fill="#D9A93A" stroke="#FFE3A0" strokeWidth="0.9" strokeLinejoin="round" />
      <line x1={X(0) - 8} x2={X(0) + 8} y1={Y(0)} y2={Y(0)} stroke="#FF5A5A" /><line x1={X(0)} x2={X(0)} y1={Y(0) - 8} y2={Y(0) + 8} stroke="#FF5A5A" />
      <g stroke="#5E8FC4"><line x1={w * 0.62} x2={w * 0.42} y1={h - 14} y2={h - 14} /><path d={`M${w * 0.42} ${h - 14}l7 -3.5v7z`} fill="#5E8FC4" /></g><text x={w * 0.64} y={h - 10} fontSize="10" fill="#8C97A7">aynaya doğru</text>
      {lab.map(([f, l], i) => <text key={f} x={w - 6} y={(inside ? h * 0.72 : 16) + 14 * i} textAnchor="end" fontSize="11" fill={hot === f ? DIM : INK}>{l}</text>)}
    </svg>
  );
};

// ---------- the outline of an own cutter ----------
const Outline = ({ t, up }) => {
  const P = t.pts || NEW_FORM, set = (i, p) => up({ pts: P.map((q, k) => (k === i ? { ...q, ...p } : q)) });
  return (
    <Box title="Kesici profili (uçtan yukarı)" tid="camtool-form">
      <p className="mb-1 text-[10.5px] text-[#8C97A7]">Her satır profilin bir köşesidir: o yükseklikteki çap ve köşenin yuvarlatması. Yukarıda daralan profil alttan kesme (T-kanal gibi) takımı olur.</p>
      <table className="text-[11px]"><thead><tr className="text-left text-[#8C97A7]"><th className="pr-2 font-normal">#</th><th className="pr-2 font-normal">Çap</th><th className="pr-2 font-normal">Yükseklik</th><th className="pr-2 font-normal">Köşe R</th><th /></tr></thead><tbody>{P.map((p, i) => (
        <tr key={i}><td className="pr-2 text-[#8C97A7]">{i + 1}</td>{["d", "z", "r"].map((f) => <td key={f} className="py-0.5 pr-1"><Num id={`camtool-pt-${f}-${i}`} value={p[f]} w={62} none={f === "r" ? "keskin" : "0"} onChange={(v) => set(i, { [f]: f === "r" ? v : v ?? 0 })} /></td>)}
          <td className="whitespace-nowrap"><button title="Araya köşe ekle" data-testid={`camtool-pt-add-${i}`} className="px-1 text-[#5AB0FF]" onClick={() => { const n = P[i + 1] || { d: p.d, z: +p.z + 5 }; up({ pts: [...P.slice(0, i + 1), { d: (+p.d + +n.d) / 2, z: P[i + 1] ? (+p.z + +n.z) / 2 : n.z }, ...P.slice(i + 1)] }); }}>+</button>{i > 0 && P.length > 3 && <button title="Köşeyi sil" className="px-1 text-[#8C97A7] hover:text-[#FF6B6B]" onClick={() => up({ pts: P.filter((_, k) => k !== i) })}>×</button>}</td></tr>
      ))}</tbody></table>
    </Box>
  );
};
const undercut = (t) => { if (t.k !== "form") return t; const P = cutting(t), wide = P.some((p, i) => i && p[0] < P[i - 1][0] - 1e-6); return { ...t, under: wide ? 1 : undefined }; };

// ---------- cutting values ----------
const Values = ({ t, up, cam, hot }) => {
  const turn = TOOL_KINDS[t.k].turn, k = kindOf(t), hole = ["drill", "spot", "tap", "ream", "bore"].includes(k), op = { k: turn ? { tid: "bore", cutoff: "partoff", groove: "groove", gin: "groove", gface: "fgroove", thread: "thread" }[t.k] || "trough" : hole ? "drill" : Object.keys(OPS).find((q) => !OPS[q].turn && q !== "face" && fitsOp(q, t)) || "rough", cycle: { spot: "spot", tap: "tap", ream: "ream", bore: "bore" }[k] };
  const bare = autoValues(op, { ...t, vc: undefined, fz: undefined, fn: undefined, ap: undefined, ae: undefined }, cam), a = autoValues(op, t, cam), d = t.k === "form" ? 2 * widest(t) : +t.d || 10, vcNow = turn ? a.vc : (Math.PI * d * a.s) / 1000, vc0 = turn ? bare.vc : (Math.PI * d * bare.s) / 1000, perTurn = turn || (hole && k !== "tap"), r = (v, n = 2) => (Number.isFinite(v) ? String(+v.toFixed(n)).replace(".", ",") : "");
  const row = (f, l, none) => <Field l={l}><Num id={`camtool-${f}`} value={t[f]} none={none} onFocus={() => hot(f)} onChange={(v) => up({ [f]: v })} /></Field>;
  return (
    <Box title={`Kesme değerleri (${cam.mat})`} tid="camtool-values">
      <div className="grid grid-cols-2 gap-x-4 gap-y-1">
        {row("vc", "Kesme hızı (m/dk)", r(vc0, 0))}
        {k !== "tap" && k !== "thread" && (perTurn ? row("fn", "İlerleme (mm/dev)", r(turn ? bare.f : bare.f / bare.s, 3)) : row("fz", "Diş başına (mm)", r(bare.f / bare.s / (+t.z || 2), 3)))}
        {!hole && k !== "thread" && row("ap", turn ? "Paso (yarıçapta)" : "Paso derinliği", r(bare.ap))}
        {!hole && !turn && row("ae", "Yana paso", r(bare.ae))}
      </div>
      <p className="mt-1.5 text-[11px] text-[#9CCBFF]" data-testid="camtool-sf">{turn ? `Vc ${r(vcNow, 0)} m/dk${a.f && t.k !== "thread" ? `, f ${r(a.f, 3)} mm/dev` : ""}` : `S ${a.s} d/dk, F ${r(a.f, 0)} mm/dk (Vc ${r(vcNow, 0)} m/dk)`}{!turn && a.s >= (cam.mach?.smax || 8000) ? ", tezgahın en yüksek devrinde" : ""}</p>
      <p className="mt-0.5 text-[10.5px] text-[#6B7585]">Boş alanda malzemeye göre başlangıç değeri kullanılır. Yazdığınız değer bu takımın bütün işlemlerine geçer; işlemde ayrıca değiştirebilirsiniz.</p>
    </Box>
  );
};

// ---------- editor ----------
const Editor = ({ t, cam, onChange, extra }) => {
  const [hot, setHot] = useState(null), D = TOOL_KINDS[t.k], up = (p) => { const q = { ...t, ...p }; Object.keys(p).forEach((k) => p[k] === undefined && delete q[k]); onChange(undercut(q)); }, bad = faulty(t);
  const F = (f) => f === "left" ? <Field key={f} l="Sol diş"><input type="checkbox" checked={!!t.left} onChange={(e) => up({ left: e.target.checked ? 1 : undefined })} /></Field>
    : f === "kw" ? <Field key={f} l="Kater kesiti (mm)"><select value={t.kw || "25x25"} onChange={(e) => up({ kw: e.target.value })} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{["12x12", "16x16", "20x20", "25x25", "32x25", "32x32"].map((q) => <option key={q}>{q}</option>)}</select></Field>
    : <Field key={f} l={f === "d" && ["tid", "gin"].includes(t.k) ? "Bara çapı" : f === "ds" && t.k === "sdrill" ? "İkinci çap" : f === "l1" && t.k === "sdrill" ? "Kademe boyu" : f === "d1" && t.k === "round" ? "Uçtaki çap" : f === "rc" && t.k === "round" ? "Yuvarlatma R" : f === "ang" && t.ins ? "Uç açısı°" : TOOL_FIELDS[f]}><Num id={`camtool-${f}`} value={t[f]} none={{ kr: "90", b: "kendiliğinden" }[f]} onFocus={() => setHot(f)} onChange={(v) => up({ [f]: v })} /></Field>;
  return (
    <div className="flex min-w-0 flex-1 gap-3">
      <div className="flex w-[250px] shrink-0 flex-col rounded border border-[#2F3746] bg-[#0B0E13]"><ToolDrawing t={t} hot={hot} />{bad && <p className="m-2 rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="camtool-bad">{bad}</p>}</div>
      <div className="flex max-h-[470px] min-w-0 flex-1 flex-col gap-2 overflow-y-auto pr-1">
        <div className="grid grid-cols-2 gap-x-4 gap-y-1">
          <Field l="Tür"><select data-testid="camtool-kind" value={t.k} onChange={(e) => { const q = freshTool(e.target.value), keep = {}; for (const f of ["id", "n", "mat"]) if (t[f] !== undefined) keep[f] = t[f]; if (t.d && q.d && !TOOL_KINDS[q.k].own && !["tap", "ftap", "sdrill", "center"].includes(q.k)) { const s = t.d / q.d; for (const f of ["d", "l", "w", "dn", "rc", "tip"]) if (q[f] !== undefined && !(f === "rc" && q.k === "round")) q[f] = +(q[f] * s).toFixed(2); } onChange(undercut({ ...q, ...keep })); }} className="h-6 max-w-[185px] rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{GROUPS.map(([g, l]) => <optgroup key={g} label={l}>{Object.entries(TOOL_KINDS).filter(([, q]) => q.g === g).map(([k, q]) => <option key={k} value={k}>{q.l}</option>)}</optgroup>)}</select></Field>
          <Field l="Kesici malzemesi"><select data-testid="camtool-mat" value={t.mat || "carb"} onChange={(e) => up({ mat: e.target.value })} className="h-6 rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{MAKES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></Field>
          <Field l="Ad"><input data-testid="camtool-name" value={t.name || ""} placeholder={toolName({ ...t, name: undefined })} onChange={(e) => up({ name: e.target.value || undefined })} className="h-6 w-[185px] rounded border border-[#2F3746] bg-[#0F1217] px-1.5 text-[11px] text-[#E6EDF3] outline-none placeholder:text-[#5E8FC4] focus:border-[#00E5FF]" /></Field>
          {extra}
        </div>
        {D.own && <Outline t={t} up={up} />}
        <Box title="Kesici ölçüleri (mm)"><div className="grid grid-cols-2 gap-x-4 gap-y-1">
          {D.ins && <Field l="Uç şekli (ISO)"><select data-testid="camtool-ins" value={t.ins || "X"} onChange={(e) => { const [, ang, lead] = INSERTS[e.target.value]; up({ ins: e.target.value, ...(ang !== null ? { ang, lead } : {}), ...(e.target.value === "R" ? { rc: Math.max(+t.rc || 0, 3) } : t.ins === "R" ? { rc: 0.8 } : {}) }); }} className="h-6 max-w-[150px] rounded border border-[#2F3746] bg-[#0F1217] text-[11px]">{Object.entries(INSERTS).map(([k, [l]]) => <option key={k} value={k}>{l}</option>)}</select></Field>}
          {D.f.filter((f) => f !== "b").map(F)}
        </div></Box>
        {!D.turn && <Box title="Boyun, sap ve tutucu"><div className="grid grid-cols-2 gap-x-4 gap-y-1">{holdFields(t).map(F)}</div><p className="mt-1 text-[10.5px] text-[#6B7585]">Tutucudan çıkma yazılırsa boyun, sap ve tutucunun parçaya değip değmediği de denetlenir.</p></Box>}
        {D.turn && cam.mach?.kind === "mt" && <Box title="Çok görevli tezgah">{F("b")}</Box>}
        <Values t={t} up={up} cam={cam} hot={setHot} />
      </div>
    </div>
  );
};

export const Tools = () => {
  const cam = camOf(useStore((s) => s.doc)), at = useStore((s) => s.camTool), [tab, setTab] = useState(cam.tools.length ? "doc" : "lib"), [id, setId] = useState(at || cam.tools[0]?.id), [draft, setDraft] = useState(null), [kind, setKind] = useState("all"), [find, setFind] = useState(""), [own, setOwn] = useState(ownTools), [msg, setMsg] = useState(null);
  const used = new Set(cam.setups.flatMap((s) => s.ops.map((o) => o.tool))), mine = cam.tools.find((t) => t.id === id), t = draft || (tab === "doc" ? mine : null);
  const put = (q) => { setMsg(null); if (tab === "doc" && mine && q.id === mine.id) { if (faulty(q)) return setDraft(q); setDraft(null); setCam((c) => ({ ...c, tools: c.tools.map((x) => (x.id === q.id ? q : x)) })); } else setDraft(q); };
  const add = (q) => { const { id: _i, n: _n, own: _o, ...r } = q, bad = faulty(r); if (bad) return setMsg(bad); const nt = newTool(cam.tools, r); setCam((c) => ({ ...c, tools: [...c.tools, nt] })); setDraft(null); setId(nt.id); setTab("doc"); };
  const keep = (L) => { if (keepTools(L)) { setOwn(ownTools()); setMsg(null); } else setMsg("Tarayıcı belleği dolu; kaydedilemedi"); };
  const no = (n) => { if (!Number.isInteger(n) || n < 1 || cam.tools.some((q) => q.id !== id && q.n === n)) return setMsg("Takım numarası tam sayı olmalı ve başka bir takımda kullanılmamalı"); put({ ...t, n }); };
  const word = (s) => s.toLocaleLowerCase("tr").replace(/ø/g, ""), rows = [...own.map((q, i) => ({ ...q, own: i + 1 })), ...LIBRARY].filter((q) => (kind === "all" || (kind === "own" ? q.own : q.k === kind || TOOL_KINDS[q.k]?.g === kind)) && word(find).split(/\s+/).every((w) => !w || word(toolName(q)).includes(w)));
  const list = tab === "doc" ? cam.tools : rows, Tab = ({ k, children }) => <button data-testid={`camtools-tab-${k}`} onClick={() => { setTab(k); setDraft(null); }} className={`flex-1 rounded px-2 py-1 text-[11.5px] ${tab === k ? "bg-[#00E5FF]/15 text-[#00E5FF]" : "text-[#C9D1D9] hover:bg-[#1B2130]"}`}>{children}</button>;
  return (
    <DialogContent className={`${DLG} max-w-[1080px]`} data-testid="camtools-modal">
      <Head title="Takımlar">Takımı kitaplıktan ekleyin veya kendiniz tasarlayın. Numaralar programa T olarak yazılır; tezgahtaki yerleriyle aynı olmalıdır.</Head>
      <div className="flex gap-3">
        <div className="flex w-[255px] shrink-0 flex-col gap-1.5">
          <div className="flex gap-1"><Tab k="doc">Bu dosyada ({cam.tools.length})</Tab><Tab k="lib">Kitaplık</Tab></div>
          {tab === "lib" && <div className="flex gap-1">
            <select data-testid="camtools-kind" value={kind} onChange={(e) => setKind(e.target.value)} className={`${inputCls} min-w-0 flex-1`}><option value="all">Bütün türler</option><option value="own">Kendi takımlarım ★</option>{GROUPS.map(([g, l]) => <optgroup key={g} label={l}><option value={g}>{l}: hepsi</option>{Object.entries(TOOL_KINDS).filter(([, q]) => q.g === g).map(([k, q]) => <option key={k} value={k}>{q.l}</option>)}</optgroup>)}</select>
            <input data-testid="camtools-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Ara: 12" className={inputCls} style={{ width: 80, flex: "none" }} />
          </div>}
          <div className="h-[400px] overflow-y-auto rounded border border-[#2F3746]" data-testid="camtools-list">
            {list.map((q, i) => { const on = tab === "doc" ? q.id === id : draft && draft.from === `${q.own || ""}${toolName(q)}`; return (
              <div key={q.id || i} role="button" tabIndex={0} data-testid={tab === "doc" ? `camtool-${q.n}` : `camtools-lib-${i}`} onClick={() => { setMsg(null); if (tab === "doc") { setId(q.id); setDraft(null); } else setDraft({ ...q, own: undefined, from: `${q.own || ""}${toolName(q)}` }); }} onDoubleClick={() => tab === "lib" && add(q)} className={`flex cursor-pointer items-center gap-1.5 border-b border-[#1E2532] px-1.5 py-0.5 text-[11px] ${on ? "bg-[#00E5FF]/10 text-[#00E5FF]" : "hover:bg-[#1B2130]"}`}>
                {TOOL_KINDS[q.k]?.turn ? <Icon name="Triangle" size={18} className="mx-1 shrink-0 text-[#D9A93A]" /> : <span className="h-[30px] w-[26px] shrink-0 overflow-hidden"><Mini t={q} /></span>}
                {tab === "doc" && <b className="w-6 shrink-0 font-mono">T{q.n}</b>}<span className="min-w-0 flex-1 truncate" title={toolName(q)}>{toolName(q)}{q.own ? " ★" : ""}</span>
                {tab === "doc" ? <button title={used.has(q.id) ? "Bir işlemde kullanılıyor" : "Sil"} disabled={used.has(q.id)} onClick={(e) => { e.stopPropagation(); setCam((c) => ({ ...c, tools: c.tools.filter((x) => x.id !== q.id) })); }} className="text-[#8C97A7] hover:text-[#FF6B6B] disabled:opacity-20"><Icon name="Trash2" size={12} /></button>
                  : q.own ? <button title="Kitaplığımdan sil" onClick={(e) => { e.stopPropagation(); keep(own.filter((_, k) => k !== q.own - 1)); }} className="text-[#8C97A7] hover:text-[#FF6B6B]"><Icon name="Trash2" size={12} /></button> : null}
              </div>); })}
            {!list.length && <p className="p-3 text-[11px] text-[#8C97A7]">{tab === "doc" ? "Henüz takım yok. Kitaplıktan ekleyin veya Yeni takım ile tasarlayın. İşlem planı da gereken takımları kendisi ekler." : "Bu aramaya uyan takım yok."}</p>}
          </div>
          <button data-testid="camtools-new" className={PLAIN} onClick={() => { setTab("lib"); setDraft({ ...freshTool(TOOL_KINDS[kind] ? kind : "flat"), from: "new" }); }}>+ Yeni takım tasarla</button>
        </div>
        {t ? <Editor t={t} cam={cam} onChange={put} extra={tab === "doc" ? <Field l="Takım numarası (T)"><Num id="camtool-n" value={t.n} onChange={(n) => n !== undefined && no(n)} /></Field> : <Field l="Alacağı numara"><b className="font-mono text-[11px] text-[#C9D1D9]">T{nextNo(cam.tools)}</b></Field>} /> : <p className="flex flex-1 items-center justify-center text-[12px] text-[#8C97A7]">Soldan bir takım seçin; ölçüleri ve çizimi burada açılır.</p>}
      </div>
      {msg && <p className="rounded bg-[#3A1518] px-2 py-1 text-[11px] text-[#FFB4B4]" data-testid="camtools-msg">{msg}</p>}
      <div className="flex gap-2">
        {tab === "lib" && t && <button data-testid="camtools-add" className={MAIN} disabled={!!faulty(t)} onClick={() => { const { from, ...q } = t; add(q); }}>Bu dosyaya ekle</button>}
        <button className={tab === "lib" && t ? PLAIN : MAIN} data-testid="camtools-ok" onClick={() => setState({ dialog: null, camTool: null })}>Tamam</button>
        {t && <button data-testid="camtools-copy" className={PLAIN} onClick={() => { const { from, id: _i, n: _n, ...q } = t; if (tab === "doc") { setTab("lib"); setDraft({ ...q, name: undefined, from: "new" }); } else setDraft({ ...q, from: "new" }); }}>Kopyasından yeni</button>}
        {t && <button data-testid="camtools-keep" className={PLAIN} disabled={!!faulty(t)} onClick={() => { const { id: _i, n: _n, from, own: _o, ...q } = t, name = toolName(q); keep([...own.filter((x) => toolName(x) !== name), q]); }}>Kitaplığıma kaydet ★</button>}
        <span className="ml-auto self-center text-[10.5px] text-[#6B7585]">{tab === "lib" ? "Çift tıklamak hemen ekler" : "Ölçü değişince yollar kendiliğinden yenilenir"}</span>
      </div>
    </DialogContent>
  );
};
const Mini = ({ t }) => { const C = cutting(t), r = widest(t), z = Math.min(C[C.length - 1][1], r * 5), s = Math.min(24 / (2 * r), 28 / z), P = C.map(([a, b]) => [a, Math.min(b, z)]), q = (a, b) => `${(13 + a * s).toFixed(1)},${(29 - b * s).toFixed(1)}`; return <svg width="26" height="30"><polygon points={[...P.map(([a, b]) => q(a, b)), ...[...P].reverse().map(([a, b]) => q(-a, b))].join(" ")} fill="#D9A93A" /></svg>; };
