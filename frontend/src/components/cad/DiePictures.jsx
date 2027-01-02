// The part that a die is made for, the strip with its stations and the section of a bending die, in the window of the calculation
import { HOLD_NAMES } from "@/cad/fixture";
import { run } from "@/cad/engine";
import { setState } from "@/cad/store";
import { readInto } from "@/cad/commandsDie";
import { boxOfPts, moved, points } from "@/cad/dieshape";

const pathOf = (loop) => `M${points(loop, 6).map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join("L")}Z`;
const size = (v) => String(+v.toFixed(2)).replace(".", ",");
const SMALL = "h-6 shrink-0 rounded border border-[#00E5FF] px-2 text-[11px] text-white", reread = (kind, id, dir) => { readInto(kind, id, dir); setState({ dialog: null }); run("DIEREAD"); };
export const PartField = ({ part, id, kind }) => {
  if (part.mould || part.blow) { const b = part.box; return <div className="mb-2 rounded border border-[#2F3746] bg-[#151820] p-2" data-testid="die-part"><div className="flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[#C9D1D9]" title={part.name}>{part.name}<span className="text-[#8C97A7]"> · {size(b[3] - b[0])} × {size(part.blow ? b[5] - b[2] : b[4] - b[1])} × {size(part.blow ? b[4] : b[5] - b[2])} mm</span></span><button data-testid="die-read" title={part.blow ? "3B modeldeki içi boş parça; ağzı, et kalınlığı ve hacmi okunur" : "3B modeldeki plastik parça; açılma yönü, et kalınlığı ve itici yerleri okunur"} className={SMALL} onClick={() => reread(kind, id)}>Modelden oku</button></div>
    <label className="mt-1.5 flex items-center gap-2 text-[#8C97A7]"><span className="flex-1">{part.blow ? "Ağzın baktığı yön" : "Açılma yönü"} (değişince yeniden okunur)</span><select data-testid="die-way" value={part.way || "z"} onChange={(e) => reread(kind, id, e.target.value)} className="h-6 rounded border border-[#2F3746] bg-[#0F1115] px-1 text-white">{["z", "-z", "x", "-x", "y", "-y"].map((k) => <option key={k} value={k}>{k.toUpperCase()}</option>)}</select></label></div>; }
  if (part.cup || part.rim) return <div className="mb-2 flex items-center gap-2 rounded border border-[#2F3746] bg-[#151820] p-2" data-testid="die-part"><span className="min-w-0 flex-1 truncate text-[#C9D1D9]" title={part.name}>{part.name}</span><button data-testid="die-read" title={part.rim ? "3B modeldeki flanşlı parça; flanşın çevresi ve gövdesi okunur" : "3B modeldeki silindirik kap; ölçüleri aşağıya yazılır"} className={SMALL} onClick={() => reread(kind, id)}>Modelden oku</button></div>;
  if (part.own) return <div className="mb-2 flex items-center gap-2 rounded border border-[#2F3746] bg-[#151820] p-2" data-testid="die-part"><svg viewBox={`${part.box[0]} ${-part.box[3]} ${part.box[2] - part.box[0]} ${part.box[3] - part.box[1]}`} className="h-[72px] w-[110px] shrink-0" aria-hidden="true"><path d={part.own.map(pathOf).join("")} fill="#2B3444" fillRule="evenodd" stroke="#8FB7E0" strokeWidth="1.5" vectorEffect="non-scaling-stroke" /></svg><span className="min-w-0 flex-1 text-[#C9D1D9]"><span className="block truncate" title={part.name}>{part.name}</span><span className="block text-[#8C97A7]">{HOLD_NAMES[part.k]}</span><span className="block text-[#8C97A7]">{part.size.map(size).join(" × ")} mm</span></span></div>;
  const b = boxOfPts(points(part.loops[0], 6)), w = b[2] - b[0], h = b[3] - b[1], m = Math.max(w, h) * 0.06;
  return (
    <div className="mb-2 rounded border border-[#2F3746] bg-[#151820] p-2" data-testid="die-part">
      <svg viewBox={`${b[0] - m} ${-b[3] - m} ${w + 2 * m} ${h + 2 * m}`} className="h-[96px] w-full" role="img" aria-label={`Parça ${size(w)} × ${size(h)} mm`}><path d={part.loops.map(pathOf).join("")} fill="#2B3444" fillRule="evenodd" stroke="#8FB7E0" strokeWidth="1.2" vectorEffect="non-scaling-stroke" />{(part.folds || []).map((q, i) => <g key={i}><path d={`M${q.p1[0]} ${-q.p1[1]}L${q.p2[0]} ${-q.p2[1]}`} stroke="#ffb300" strokeDasharray="5 3" vectorEffect="non-scaling-stroke" /><text x={(q.p1[0] * 3 + q.p2[0]) / 4 + m * 0.2} y={-(q.p1[1] * 3 + q.p2[1]) / 4} fontSize={m * 1.7} fill="#ffb300">{i + 1}</text></g>)}</svg>
      <div className="mt-1 flex items-center gap-2"><span className="min-w-0 flex-1 truncate text-[#C9D1D9]" title={part.name}>{part.name}<span className="text-[#8C97A7]"> · {size(w)} × {size(h)} mm, {part.loops.length - 1} delik</span></span>
        <button data-testid="die-read" title={["diebend", "diehem", "diecurl", "dieprog"].includes(kind) ? "3B modeldeki bükümlü sac parça" : kind === "powder" ? "3B modeldeki toz metal parça; basamakları ve delikleri okunur" : ["extrusion", "porthole"].includes(kind) ? "3B modeldeki profil ya da 2B çizimde seçili kapalı çizgiler" : "3B modeldeki sac parça ya da 2B çizimde seçili kapalı çizgiler"} className={SMALL} onClick={() => reread(kind, id)}>Modelden oku</button></div>
    </div>
  );
};
// The ways the part can lie on the strip, side by side, with the share of the sheet that becomes part
export const LayOptions = ({ all, onPick }) => (
  <div className="mb-3" data-testid="die-lays"><div className="mb-1 text-[11px] text-[#8C97A7]">Parçanın bantta duruşu ve malzemeden yararlanma</div>
    <div className="flex flex-wrap gap-1.5">{all.map((q) => <button key={q.key} type="button" data-testid={`die-lay-${q.key}`} disabled={!!q.bad} aria-pressed={!!q.on} onClick={() => onPick(q)} className={`max-w-[190px] rounded border px-2 py-1 text-left leading-tight ${q.on ? "border-[#00E5FF] text-white" : q.bad ? "border-dashed border-[#2F3746] text-[#8C97A7]" : "border-[#2F3746] text-[#C9D1D9] hover:border-[#00E5FF]"}`}><span className="block text-[11px]">{q.l}</span>{q.use > 0 && <span className="block font-mono text-[13px]">{`% ${size(q.use)}`}</span>}<span className="block text-[10.5px] text-[#8C97A7]">{q.t}</span></button>)}</div>
  </div>
);
export const StripPicture = ({ s }) => {
  const { lay, N, at, stop, side, pilots, xm, LP, WP, cop } = s, set = (loop, i) => pathOf(moved(loop, lay.th, [lay.o[0] + i * lay.step, lay.o[1]])), X0 = Math.min(xm - LP / 2, -lay.step), X1 = Math.max(xm + LP / 2, (N + 1) * lay.step + lay.w / 2), cuts = side ? side.K : [], half = lay.B / 2, edge = (q) => { const k = cuts.find((c) => c.s === q); return k ? [[X0, q * (half + side.trim)], [k.x0, q * (half + side.trim)], [k.x0, q * half], [X1, q * half]] : [[X0, q * half], [X1, q * half]]; }, m = (X1 - X0) * 0.03, u = (X1 - X0) / 440, fine = { vectorEffect: "non-scaling-stroke" };
  const gone = []; for (let i = 0; i <= N + 1; i++) { if (i >= N) gone.push([set(at.outer, i), i === N]); if (s.both && i === N) at.holes.forEach((h) => gone.push([set(h.loop, i), true])); at.holes.forEach((h) => { if (i >= h.st && i < N) gone.push([set(h.loop, i), i === h.st]); }); }
  return (
    <div className="mb-3" data-testid="die-strip"><div className="text-[11px] text-[#8C97A7]">Bant yerleşimi ve istasyonlar (besleme soldan sağa)</div>
      <svg viewBox={`${X0 - m} ${-WP / 2 - m} ${X1 - X0 + 2 * m} ${WP + 2 * m}`} className="max-h-[230px] w-full" role="img" aria-label={`Bant ${size(lay.B + (side ? side.trim * cuts.length : 0))} mm, adım ${size(lay.step)} mm, ${N + 1} istasyon`}>
        <rect x={xm - LP / 2} y={-WP / 2} width={LP} height={WP} fill="none" stroke="#5E6877" strokeDasharray="6 4" {...fine} />
        <path d={`M${[...edge(1), ...edge(-1).reverse()].map(([x, y]) => `${x} ${-y}`).join("L")}Z`} fill="#2B3444" stroke="#8C97A7" {...fine} />
        {gone.map(([d, now], i) => <path key={i} d={d} fill={now ? "#1F5F7A" : "#0F1217"} stroke={now ? "#00E5FF" : "#5E6877"} {...fine} />)}
        {stop && <circle cx={stop.x} cy={-stop.y} r={stop.rh} fill="#ffb300" />}
        {cuts.map((k) => <g key={k.s}><path d={pathOf(k.loop)} fill="#1F5F7A" stroke="#00E5FF" {...fine} /><rect x={k.x} y={k.s > 0 ? -half - side.wide : half} width={14} height={side.wide} fill="#ffb300" /></g>)}
        {(s.guides || []).map((p, i) => <circle key={`g${i}`} cx={p.x} cy={-p.y} r={p.r} fill="#ffb300" />)}
        {pilots.map((p, i) => <circle key={i} cx={p.c[0]} cy={-p.c[1]} r={p.d / 2} fill="#7fb0a0" />)}
        <path d={`M${cop[0] - 6 * u} ${-cop[1]}h${12 * u}M${cop[0]} ${-cop[1] - 6 * u}v${12 * u}`} stroke="#FF6B6B" strokeWidth="1.6" {...fine} />
      </svg>
      <div className="flex flex-wrap gap-x-4 text-[11px] text-[#8C97A7]">{[["#00E5FF", "Bu vuruşta kesilen"], ["#ffb300", side ? "Yan çakı dayaması" : s.guides ? "Dayama ve kılavuz pimleri" : "Dayama pimi"], ...(pilots.length ? [["#7fb0a0", "Arama pimi"]] : []), ["#FF6B6B", "Basınç merkezi (sap)"], ["#5E6877", s.guides ? "Kesme plakası" : "Dişi plaka"]].map(([c, l]) => <span key={l} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>)}</div>
    </div>
  );
};
// Section across a bending die, closed, with the sheet as it lies before the stroke
export const BendPicture = ({ s }) => {
  const { U, g, S, extra, wp, Hp, P } = s, one = U && g.one, h = U ? extra.H : g.T, X = U ? g.xo + extra.Tj : g.Xd, fine = { vectorEffect: "non-scaling-stroke", strokeWidth: 1.2 }, tan = U ? 0 : Math.tan(g.h), base = U ? extra.tp + S : h - g.deep + S, top = base + Hp, m = X * 0.05;
  const poly = (Q) => `M${Q.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join("L")}Z`, both = (Q) => [...Q, ...[...Q].reverse().map(([x, y]) => [-x, y])];
  // the bent sheet, from one leg round to the other
  const R = (r, c, a0, a1) => Array.from({ length: 9 }, (_, i) => { const a = a0 + ((a1 - a0) * i) / 8; return [c[0] + r * Math.sin(a), c[1] - r * Math.cos(a)]; }), legs = U ? g.legs.map((q) => q[1]) : g.tip, flat = one ? P[0] : 0;
  const side = (r, L, i) => { const c = U ? [g.w / 2 - g.r1, base + g.r1] : [0, base + g.r1], a1 = U ? Math.PI / 2 : Math.PI / 2 - g.h, Q = R(r, c, 0, a1), e = Q.at(-1), l = U ? L - S - g.r1 : L - a1 * (g.r1 + 0.44 * S); return [...Q, [e[0] + l * Math.cos(a1), e[1] + l * Math.sin(a1)]].map(([x, y]) => [i * x, y]); };
  const sheet = one ? [[flat, base], ...side(g.r1, legs[0], 1), ...[...side(g.r1 + S, legs[0], 1)].reverse(), [flat, base - S]] : [...[...side(g.r1, legs[0], -1)].reverse(), ...side(g.r1, legs[1], 1), ...[...side(g.r1 + S, legs[1], 1)].reverse(), ...side(g.r1 + S, legs[0], -1)];
  const high = Math.max(top, h + (extra?.heel || 0), ...sheet.map((q) => q[1])), wide = Math.max(X, -P[0], P[2], ...sheet.map((q) => Math.abs(q[0]))), V = `${-wide - m} ${-high - m} ${2 * wide + 2 * m} ${high + 2 * m}`, w2 = wp / 2;
  const lower = U ? [-1, 1].map((i) => (one && i < 0 ? [[g.xo, 0], [g.xo + extra.Tj, 0], [g.xo + extra.Tj, h + extra.heel], [g.xo, h + extra.heel]] : [[g.xo, 0], [g.xo + extra.Tj, 0], [g.xo + extra.Tj, h], [g.xo + g.rm, h], [g.xo + g.rm * 0.3, h - g.rm * 0.3], [g.xo, h - g.rm]]).map(([x, y]) => [i * x, y])) : [both([[X, 0], [X, h], [g.W / 2 + g.rm * 0.2, h], [g.W / 2 - g.rm * 0.2 * tan, h - g.rm * 0.2], ...[...R(g.r1 + S, [0, base + g.r1], 0, Math.PI / 2 - g.h)].reverse()])];
  const punch = one ? [[-g.back, base], ...R(g.r1, [g.w / 2 - g.r1, base + g.r1], 0, Math.PI / 2), [g.w / 2, top], [-g.back, top]] : U ? both([[w2, top], [w2, base + g.r1], ...[...R(g.r1, [g.w / 2 - g.r1, base + g.r1], 0, Math.PI / 2)].reverse()]) : both([[w2, top], [w2, base + w2 / tan - (g.r1 / Math.sin(g.h) - g.r1)], ...[...R(g.r1, [0, base + g.r1], 0, Math.PI / 2 - g.h)].reverse()]);
  const key = [["#5E6877", one ? "Bükme çenesi ve karşı dayama" : U ? "Çeneler" : "V kalıp"], ["#3E6F8E", "Zımba"], ...(U ? [["#5B7F6B", "Karşı baskı"]] : []), ["#ffb300", "Bükülen parça"], ["#8C97A7", "Vuruştan önce sac"]];
  return (
    <div className="mb-3" data-testid="die-section"><div className="text-[11px] text-[#8C97A7]">Kalıp kesiti, kapalı</div>
      <svg viewBox={V} className="max-h-[230px] w-full" role="img" aria-label={one ? "L bükme kalıbının kesiti" : U ? "U bükme kalıbının kesiti" : "V bükme kalıbının kesiti"}>
        {lower.map((Q, i) => <path key={i} d={poly(Q)} fill="#2B3444" stroke="#5E6877" {...fine} />)}
        {U && <path d={poly(both([[g.xo, 0], [g.xo, extra.tp]]))} fill="#2F4338" stroke="#5B7F6B" {...fine} />}
        <path d={poly(punch)} fill="#1F3A4C" stroke="#3E6F8E" {...fine} />
        <path d={poly(sheet)} fill="#ffb300" stroke="#ffb300" {...fine} />
        <path d={poly([[P[0], h], [P[2], h], [P[2], h + S], [P[0], h + S]])} fill="none" stroke="#8C97A7" strokeDasharray="5 3" {...fine} />
      </svg>
      <div className="flex flex-wrap gap-x-4 text-[11px] text-[#8C97A7]">{key.map(([c, l]) => <span key={l} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: c }} />{l}</span>)}</div>
    </div>
  );
};
// Any section that the calculation has drawn itself: { title, label, polys: [[corners, what]], key: [[what, text]] }
const PAINT = { a: ["#2B3444", "#5E6877"], s: ["#4A4034", "#A08050"], p: ["#1F3A4C", "#3E6F8E"], w: ["#ffb300", "#ffb300"], e: ["#2F4338", "#5B7F6B"], g: ["none", "#8C97A7"], n: ["#0F1217", "#5E6877"], m: ["#4B2E45", "#B07AA1"], u: ["#3A2F55", "#A78BDA"], d: ["#C9D1D9", "#C9D1D9"] };
export const FigurePicture = ({ s }) => {
  const b = boxOfPts(s.polys.flatMap(([P]) => P)), w = b[2] - b[0], h = b[3] - b[1], m = Math.max(w, h) * 0.03;
  return (
    <div className="mb-3" data-testid="die-figure"><div className="text-[11px] text-[#8C97A7]">{s.title}</div>
      <svg viewBox={`${b[0] - m} ${-b[3] - m} ${w + 2 * m} ${h + 2 * m}`} className="max-h-[230px] w-full" role="img" aria-label={s.label}>
        {s.polys.map(([P, k], i) => <path key={i} d={`M${P.map(([x, y]) => `${x.toFixed(2)} ${(-y).toFixed(2)}`).join("L")}Z`} fill={PAINT[k][0]} stroke={PAINT[k][1]} strokeDasharray={k === "g" ? "4 3" : undefined} vectorEffect="non-scaling-stroke" />)}
      </svg>
      <div className="flex flex-wrap gap-x-4 text-[11px] text-[#8C97A7]">{s.key.map(([k, l]) => <span key={k} className="flex items-center gap-1"><span className="inline-block h-2 w-2 rounded-full" style={{ background: PAINT[k][1] }} />{l}</span>)}</div>
    </div>
  );
};
