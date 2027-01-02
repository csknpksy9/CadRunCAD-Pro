// Holding of parts: further clampings for what one can not reach, the way a clamping is held, and the fixture that is made for it.
import axios from "axios";
import { register as add, run } from "./engine";
import { getState, log, setState } from "./store";
import { API } from "./io";
import { word } from "@/i18n";
import { camOf, dropSetup, featureText, fitsMachine, mapOp, mapSetup, newOp, newSetup, opName, OPS, otherMaterial } from "./cam";
import { holding as above, newTool, sentTool, TOOL_KINDS, toolName } from "./camtools";
import { fromBehind, here, keepMade, leftTo, makePlan, needsDriven, planAgain, sameDoc, selCam, step, current, sent, setCam, setupHere, setupNow, shapes, why } from "./commandsCam";
import { DEEP, longer, stouter, unreached } from "./toolfit";
import { given, putAside, putBack } from "./passes";
import { asked, early, kN, lighter, limitOf, MAY, mm, parted } from "./flex";
import { standingAfter } from "./turnleft";
import { chain, followers, groupsOf, nearChuck, onlyLeft, turnText, unfinished } from "./camleft";
import { GRIPS, f2, hardest, holdName, holding, isJaw, orderOf, pickOf } from "./fixture";
import { listOf, openCalc } from "./commandsMach";
import { partName } from "./partname";

const register = (name, fn, o) => add(name, (api) => { if (getState().ribbon !== "cam" || getState().mode !== "3d") setState({ mode: "3d", ribbon: "cam" }); return fn(api); }, o);
const doc = () => getState().doc, cam = () => camOf(doc()), post = async (what, body) => (await axios.post(`${API}/cam/${what}`, { features: shapes(), mach: cam().mach, wide: cam().vise || undefined, ...body })).data;
const steel = (c) => !/alüminyum|pirinç|bakır|titanyum|ti-|plastik|paslanmaz/i.test(c.mat || ""); // what a magnet holds
const mainOf = (id) => { const L = cam().setups, s = L.find((q) => q.id === id); return L.find((q) => q.id === s?.on) || s; };
const legsOf = (id) => cam().setups.filter((q) => q.id === id || q.on === id);
// The force of a clamping: of its own operations, or of the ones before when it has none yet
export const forceOf = (id) => { const own = hardest(legsOf(id), cam()); return own.F ? own : hardest(cam().setups, cam()); };
export const checkOf = (h, F, H) => holding({ ...h, H }, F || 1, {});
const kept = ({ k, a, h, d, c, C, at, o, raw, area, w, grip, dc }) => Object.fromEntries(Object.entries({ k, a, h, d, c, C, at, o, raw, area, w, grip, dc }).filter(([, v]) => v !== undefined));
// The setup is turned so that the jaws of a vise close along Y, its solid jaw along X
const turnedBy = (h) => { if (!isJaw(h.k)) return undefined; const r = ((((h.a || 0) - 90) % 180) + 180) % 180; return +(r > 90 ? r - 180 : r).toFixed(3) || undefined; };

register("CAMSECOND", async () => {
  const s = setupHere();
  if (!s) return;
  try {
    if (!chain(cam(), s.id).some((q) => q.ops.length)) await makePlan(mainOf(s.id).id);
    log("Bağlamalarda işlenemeyen yüzeyler aranıyor...");
    const { last, ...r } = await leftover(s.id);
    if (!r.left.length) return log("Bu bağlamalarla parçanın bütün yüzeylerine ulaşılıyor; başka bağlama gerekmiyor", "result");
    log(`${r.left.length} yüzeye bu bağlamalarla ulaşılamıyor`, "result");
    if (!r.ways.length) return log(r.hidden ? "Kalan yüzeylere hiçbir yönden düz takımla ulaşılamıyor; tel erozyon, dalma erozyon ya da alttan kesen takım gerekir" : "Kalan yüzeyler için uygun bir bağlama yönü bulunamadı", "warn");
    setState({ dialog: "camsecond", camSecond: { ...r, from: last.id } });
  } catch (e) { log(`İkinci bağlama aranamadı: ${why(e)}`, "err"); }
}, { alias: ["IKINCIBAGLAMA", "SONRAKIBAGLAMA"], mode: "3d" });

// What all the clampings of a part leave, and the ways to go on
async function leftover(id) {
  step("İşlenmemiş yüzeyler aranıyor");
  const c = cam(), me = chain(c, id)[0], all = c.setups.filter((q) => !q.on && (q.bodies || []).join() === (me.bodies || []).join() && fitsMachine(c, q));
  return { ...(await post("remain", { groups: groupsOf(c, all, sent), steel: steel(c) })), last: all[all.length - 1] };
}
const MOST = 4; // clampings of a part that a plan makes by itself
// After the plan of a clamping: the ones after it are planned again, and where the part is still not finished, the next one is added and
// planned too. Each step begins with a stop of the program, as the part is turned over by hand.
export async function further(sid) {
  const s = cam().setups.find((q) => q.id === sid), at = here(), same = () => { sameDoc(); if (at !== here()) throw new Error("Plan hesaplanırken başka bir sekmeye geçildi, bu yüzden durdu. O sekmeye dönüp İşlem Planı'nı yeniden çalıştırın; kaldığı yerden sürer"); };
  if (!s || s.on || s.sub || cam().single || !s.ops.length) return;
  const long = await leaveLong(sid, same), gone = (await leaveNear(sid, same)) || long ? followers(cam(), sid) : []; // clampings of an older plan would not know of it
  same();
  if (gone.length) { setCam((c) => gone.reduce((x, q) => dropSetup(x, q.id), c)); log(`${gone.map((q) => q.name).join(", ")} bu işlemlerle yeniden oluşturuluyor; Ctrl+Z eskisini geri getirir`, "warn"); }
  for (const q of followers(cam(), sid)) { await makePlan(q.id); same(); }
  const faces = (q) => `${JSON.stringify(q.dir?.f ? [q.dir.f, q.dir.i || 0] : q.dir || { std: "XY" })}|${q.flip ? 1 : 0}`; // which side of the part looks up
  let left = Infinity, added = null;
  for (;;) {
    const r = await leftover(sid);
    same();
    const n = r.left.length, L = chain(cam(), r.last.id), seen = new Set(L.map(faces)), fresh = r.ways.filter((q) => !seen.has(faces(q.setup))), w = fresh.find((q) => q.need > 0 && pickOf(q.holds, 1) >= 0);
    if (added && n >= left) { setCam((c) => dropSetup(c, added.id)); log(`${n} yüzey ${added.name} ile de işlenemiyor; ${added.name} kaldırıldı`, "warn"); break; }
    if (!n) { log(r.last.from ? `Parça ${chain(cam(), r.last.id).length} bağlamada bitiyor; her bağlama arasında program durur` : "Parça tek bağlamada bitiyor", "result"); break; }
    if (!w || L.length >= MOST) {
      log(r.same.length ? `${n} yüzey için işlem oluşmadı; ${r.same.length} tanesine bu bağlamalarda yandan ya da eğik bir yönden ulaşılabilir: Frezeleme Yönü ya da Eğik Düzlem ekleyin` : r.hidden >= n ? `${n} yüzeye hiçbir yönden düz takımla ulaşılamıyor; tel erozyon, dalma erozyon ya da alttan kesen takım gerekir` : fresh.length && !fresh.some((q) => pickOf(q.holds, 1) >= 0) ? `${n} yüzey işlenmedi: parçayı ikinci bağlamada tutacak yer kalmıyor. Parçada bir tutma payı bırakın` : `${n} yüzey bu bağlamalarla bitmiyor; İkinci Bağlama komutuyla kalan yönlere bakın`, "warn");
      break;
    }
    left = n; added = null;
    const F = forceOf(r.last.id).F, order = orderOf(w.holds, F).map((i) => w.holds[i]).filter((q, i, L) => !i || !(q.cover?.length > (L[0].cover?.length || 0)));
    let h = order[0], next = await clampOn(w, h, r.last.id);
    same(); await current(); same();
    for (const q of clashes(next.id) ? order.slice(1, 4) : []) { // a tool that hits what holds the part gives no program: another way to hold it
      const before = cam(), first = next;
      setCam((c) => dropSetup(c, first.id));
      next = await clampOn(w, q, r.last.id);
      same(); await current(); same();
      if (!clashes(next.id)) { log(`${next.name}: ${holdName(h)} takıma çarpıyordu, ${holdName(q)} seçildi`, "warn"); h = q; break; }
      setCam(() => before); next = first;
    }
    if (!legsOf(next.id).some((q) => q.ops.length)) { setCam((c) => dropSetup(c, next.id)); log(`${n} yüzeye bu bağlamalarla ulaşılamıyor; ${next.name} için takım yolu bulunamadı, eklenmedi`, "warn"); break; }
    added = next;
    log(`DİKKAT: parça tek bağlamada bitmiyor (${n} yüzey kalıyor). ${next.name} eklendi: ${holdName(h)}, ${w.flip ? "parça ters çevrilir" : "parça yan yatırılır"}. ${turnText(cam(), next)}`, "warn");
    if (h.special) log(`${next.name} parçaya özel aparat ister; Bağlama Kalıbı komutu onu çizer`, "result");
  }
  settleAll(sid);
  selCam(sid);
}
// A place that no tool of one clamping got to is done once another clamping has made it
function settleAll(sid) {
  const L = [cam().setups.find((q) => q.id === sid), ...followers(cam(), sid)].filter(Boolean), ids = new Set(L.map((q) => q.id)), made = new Set(cam().setups.filter((q) => ids.has(q.id) || ids.has(q.on)).flatMap((q) => q.ops.filter((o) => o.cycle !== "spot").flatMap((o) => (o.refs || []).map(key))));
  setCam((x) => ({ ...x, setups: x.setups.map((q) => (!(ids.has(q.id) || ids.has(q.on)) || !q.left?.length ? q : { ...q, left: q.left.filter((w) => !w.refs?.length || !w.refs.every((f) => made.has(key(f)))) })) }));
}
const key = (q) => `${q.f}|${q.i || 0}`, MILLED = ["pocket", "step", "top", "window", "surface"];
// A plan that starts over: what was left to a clamping that is gone comes back
export function anew(sid) {
  setCam(putAside);
  const c = cam(), s = mainOf(sid);
  if (s?.later && (c.single || !followers(c, s.id).length)) setCam((x) => ({ ...x, setups: x.setups.filter((q) => !(q.on === s.id && q.auto)).map((q) => (q.id === s.id ? { ...q, later: undefined, ops: [] } : q)) }));
}
// Deep holes and pockets along the axis that the opposite end reaches with a much shorter tool belong to the second clamping: from the
// front they would take a tool too long to be made, or a slender one that hardly cuts.
const bar = (f) => (f?.hl > 60 ? f.hl / f.hd / 4 : 0); // a thin holder that goes down into the part with the tool
export const reachOf = (r) => (r.fit?.why ? Infinity : r.k === "hole" ? Math.max((r.fit?.drill?.ld || 0) / DEEP, bar(r.fit?.drill)) : Math.max(r.fit?.clear?.ld || 0, r.fit?.wall?.ld || 0) / DEEP); // over 1: longer than it should be
async function leaveLong(sid, same) {
  const s = cam().setups.find((q) => q.id === sid), R = () => getState().camFound, Z = R()[sid]?.frame?.n;
  if (s.kind !== "turn" || s.from || s.later || !Z) return;
  const axial = (id) => { const n = R()[id]?.frame?.n; return n && n[0] * Z[0] + n[1] * Z[1] + n[2] * Z[2] > 1 - 1e-6; }, T = cam().setups.filter((q) => q.on === sid && q.auto && axial(q.id));
  const rows = [s, ...T].flatMap((t) => (R()[t.id] || []).filter((r) => ["hole", "pocket", "step", "window"].includes(r.k) && r.refs?.length && reachOf(r) > 1));
  if (!rows.length) return;
  const back = await fromBehind(s, T.length > 0);
  same();
  const go = rows.filter((r) => { const q = r.refs.map((f) => back.find((w) => w.refs?.some((v) => key(v) === key(f)))); return q.some(Boolean) && q.every((w) => !w || reachOf(w) < Infinity) && [r.k === "hole" ? 0 : 1.001, (r.k === "hole" ? 0.97 : 0.7) * reachOf(r)].some((most) => Math.max(...q.filter(Boolean).map(reachOf)) < most); });
  const seen = new Set(back.flatMap((w) => w.refs || []).map(key)), later = go.flatMap((r) => r.refs).filter((q, i, L) => seen.has(key(q)) && L.findIndex((w) => key(w) === key(q)) === i).map((q) => ({ ...q, long: 1 }));
  if (!later.length) return;
  const again = new Set([sid, ...T.map((t) => t.id)]), used = new Set(cam().setups.filter((q) => !again.has(q.id)).flatMap((q) => q.ops.map((o) => o.tool)));
  setCam((x) => ({ ...x, tools: x.tools.filter((t) => !t.auto || used.has(t.id)), setups: x.setups.map((q) => (q.id === sid ? { ...q, later, ops: q.ops.filter((o) => x.tools.some((t) => t.id === o.tool && (!t.auto || used.has(t.id)))) } : T.some((t) => t.id === q.id) ? { ...q, ops: [] } : q)) })); // the long tools were only for these places
  log(`${go.length} derin yer ikinci bağlamaya bırakıldı: bu uçtan takım çok uzun kalıyor, karşı uçtan kısa takımla işlenir`, "result");
  await makePlan(sid);
  same();
  return true;
}
// On a lathe the milling near the chuck waits for the second clamping, where it looks away from the jaws: no tool comes near them, and
// the end that carries the part stays solid while the rest is cut. Only what the next clamping does reach is left to it.
async function leaveNear(sid, same) {
  const s = cam().setups.find((q) => q.id === sid);
  if (s.kind !== "turn" || s.from || s.later?.some((q) => !q.long)) return;
  const T = cam().setups.filter((q) => q.on === sid && q.auto && q.ops.length), Z = getState().camFound[sid]?.frame?.n, along = (t) => { const n = getState().camFound[t.id]?.frame?.n; return n && Z ? Math.abs(n[0] * Z[0] + n[1] * Z[1] + n[2] * Z[2]) : 1; };
  const rows = T.filter((t) => along(t) < 0.9).flatMap((t) => (getState().camFound[t.id] || []).filter((r) => (r.k === "hole" || MILLED.includes(r.k)) && r.refs?.length && r.refs.every((q) => q.f)).map((r) => ({ r, t })));
  if (!rows.length) return;
  const { ops, ...setup } = sent(s, cam()), { at, length } = await post("spans", { setup, sets: rows.map((q) => q.r.refs) });
  same();
  const near = nearChuck(rows, at, length), c = cam(), groups = (later) => groupsOf({ ...c, setups: c.setups.map((q) => (q.id === sid ? { ...q, later } : q)) }, [{ ...s, later }], sent);
  if (!near.length) return;
  const today = await post("remain", { groups: groups(undefined), steel: steel(c) });
  same();
  let why_ = today.ways.some((w) => w.need > 0 && pickOf(w.holds, 1) >= 0) || new Set(near.filter((q) => MILLED.includes(q.r.k)).flatMap((q) => q.r.refs.map(key))).size >= 3;
  if (!why_) { await current(); same(); why_ = near.some(({ t }) => Object.values(getState().camRes[t.id]?.ops || {}).some((o) => o.clash)); } // one slot alone is worth no clamping unless a tool hits the jaws
  if (!why_) return;
  const all = near.flatMap((q) => q.r.refs).filter((q, i, L) => L.findIndex((w) => key(w) === key(q)) === i), r = await post("remain", { groups: groups(all), steel: steel(c) }), w = r.ways.find((q) => q.need > 0 && pickOf(q.holds, 1) >= 0);
  same();
  if (!w) return;
  const h = w.holds[pickOf(w.holds, forceOf(sid).F)], free = new Set(w.faces.filter((_, i) => !(h.cover || []).includes(i)).map((q) => key(q.ref))), go = near.filter((q) => q.r.refs.every((f) => free.has(key(f)))), on = new Set(go.flatMap((q) => q.r.refs.map(key))), later = all.filter((q) => on.has(key(q)));
  if (!later.length) return;
  setCam((x) => mapSetup(x, sid, (q) => ({ ...q, later: [...(q.later || []), ...later] })));
  log(`Aynaya yakın ${later.length} yüzeyin frezelenmesi ikinci bağlamaya bırakıldı: takım ayaklara yaklaşmaz, parça da burada dolu kalıp esnemez`, "result");
  await planAgain(sid, [...new Set(go.map((q) => q.t.id))]);
  return true;
}

// ---------- how far the part gives way ----------
async function bend(s) {
  const c = cam(), q = asked(doc(), c, s, sent, getState().camRes[s.id]), { data } = await axios.post(`${API}/cam/flex`, { features: shapes(), ...q, tools: c.tools.map(sentTool), mach: c.mach });
  return data?.ops ? { ...data, N: q.N } : null;
}
// After a plan: operations that push the part too far away get lighter cuts, and what stays too much is said
// Milling tools that would rub with their shank or holder where they go: the plan makes a longer one, puts it into the library and uses it
export async function lengthen(sid) {
  const at = here(), s = mainOf(sid);
  if (!s) return;
  const told = new Set(), fresh = new Set();
  for (let round = 0; round < 3; round++) {
    await current();
    if (at !== here()) return;
    const ids = new Set([s, ...followers(cam(), s.id)].map((q) => q.id)), L = cam().setups.filter((q) => ids.has(q.id) || ids.has(q.on)).flatMap((q) => q.ops.map((o) => ({ q, o, short: getState().camRes[q.id]?.ops?.[o.id]?.short }))).filter((q) => q.short && !q.o.off);
    const jobs = new Map();
    for (const { o, short } of L) { const was = jobs.get(o.tool) || {}; jobs.set(o.tool, { shank: Math.max(was.shank || 0, short.shank || 0), holder: Math.max(was.holder || 0, short.holder || 0) }); }
    let did = 0;
    for (const [id, short] of jobs) {
      const t = cam().tools.find((q) => q.id === id), q = t && TOOL_KINDS[t.k] && !TOOL_KINDS[t.k].under ? longer(t, short, above(t)) || stouter(t, short, above(t)) : null, use = L.filter((w) => w.o.tool === id);
      if (!q) {
        if (t && !told.has(id)) {
          const text = `${toolName(t)}: ${opName(use[0].o)} işleminde ${short.holder > 0 ? "tutucusu" : "sapı"} parçaya ${mm(Math.max(short.shank, short.holder))} değiyor ve bunu önleyecek boyda bir takım çapına göre fazla ince kalıyor. İşlem kapatıldı; bu yeri başka yönden ya da ikinci bağlamada işleyin`;
          log(text, "warn");
          for (const w of use) setCam((c) => mapSetup(mapOp(c, w.q.id, w.o.id, (o) => ({ ...o, off: true, say: text })), w.q.id, (x) => ({ ...x, left: [...(x.left || []), { refs: w.o.refs || [], why: "plan", t: text }] })));
        }
        told.add(id); continue;
      }
      const { id: _i, n: _n, auto: _a, ...sizes } = q, made = newTool(cam().tools, sizes), on = new Set(use.map((w) => w.o.id));
      setCam((c) => { const setups = c.setups.map((w) => (w.ops.some((o) => on.has(o.id)) ? { ...w, ops: w.ops.map((o) => (on.has(o.id) ? { ...o, tool: made.id } : o)) } : w)), left = setups.some((w) => w.ops.some((o) => o.tool === id)); return { ...c, setups, tools: [...c.tools.filter((w) => left || w.id !== id), made] }; });
      if (q.d > t.d) log(`${toolName(t)} bu kadar uzun yapılamadığı için ${toolName(made)} kullanıldı; iç yuvarlaklarda en az R${f2(q.d / 2)} kalır. Daha küçük yuvarlak istenen yeri başka yönden işleyin`, "warn");
      else log(`${toolName(t)}: parçaya değmeden inmesi için ${mm(made.out)} dışarıda duran${made.ln ? `, ${mm(made.ln)} boyunlu` : ""} özel takım yapıldı ve plan onunla yenilendi`, "warn");
      did++; fresh.add(made.id);
    }
    if (!did) break;
  }
  if (fresh.size) keepMade(fresh);
}
export async function relieve(sid) {
  const s = mainOf(sid), at = here();
  if (!s || cam().stiff) return;
  const L = [s, ...followers(cam(), s.id)].filter((q) => !q.sub && legsOf(q.id).some((t) => t.ops.length)), found = {};
  await current();
  for (const q of L) {
    if (at !== here()) return;
    try {
      log(`${q.name}: kesme ve sıkma kuvvetinde parçanın ne kadar esnediği hesaplanıyor...`);
      step(`${q.name}: esneme hesaplanıyor`);
      const r = await bend(q);
      sameDoc();
      if (!r) return;
      if (at !== here()) return;
      const ops = {}, soon = early(legsOf(q.id), r);
      let less = 0;
      for (const id of soon) {
        setCam((c) => mapSetup(c, id, (x) => ({ ...x, whole: 1 })));
        for (const o of legsOf(q.id).find((t) => t.id === id).ops) if (r.ops[o.id]?.soon !== undefined) r.ops[o.id] = { ...r.ops[o.id], u: r.ops[o.id].soon, by: undefined };
      }
      if (soon.length) log(`${q.name}: ${soon.length} yönde duvarlar kabanın hemen ardından bitiriliyor; öbür yönler parçayı açtıktan sonra orası çok daha fazla esnerdi`, "result");
      for (const t of legsOf(q.id)) for (let o of t.ops) {
        const u = r.ops[o.id]?.u, time = getState().camRes[t.id]?.ops?.[o.id]?.time || 0, two = time > 3 && parted(o, r.ops[o.id]?.by); // not worth it for short ones
        if (two) {
          const { id, k, tool, ...p } = two.soft, own = newOp(k, { id: tool }, p);
          setCam((c) => mapSetup(c, t.id, (x) => ({ ...x, ops: x.ops.flatMap((y) => (y.id === o.id ? [two.firm, own] : [y])) })));
          ops[o.id] = { ...r.ops[o.id], u: two.u };
          o = own;
        }
        if (!(u >= 0)) continue;
        if (u > limitOf(o.k) * 1.001 && given(o)) log(`${t.name}, ${opName(o)}: parça ${mm(u)} esniyor; paso miktarını siz verdiğiniz için değiştirilmedi`, "warn");
        const w = lighter(o, cam().tools.find((x) => x.id === o.tool), cam(), u, time);
        if (w) { less++; setCam((c) => mapOp(c, t.id, o.id, (x) => ({ ...x, ...w.p }))); log(`${t.name}, ${opName(o)}: parça ${mm(u)} esniyordu; ${"ap" in w.p ? "paso derinliği" : "ilerleme"} azaltıldı, ${mm(w.u)} kaldı`, "warn"); }
        ops[o.id] = { at: r.ops[o.id]?.at, ...r.ops[o.id], u: w ? w.u : u };
      }
      const N = r.N && less ? asked(doc(), cam(), q, sent, getState().camRes[q.id]).N : r.N; // lighter cuts need less of the jaws
      found[q.id] = { ...r, ops, N, ...(r.squeeze > 0 ? { squeeze: (r.squeeze * N) / r.N } : {}) };
      if (found[q.id].squeeze > MAY.fine && q.hold.k === "chuck") found[q.id] = (await wider(q, found[q.id])) || found[q.id];
      if (at !== here()) return;
      tellBend(q, found[q.id], less);
    } catch (e) { log(`${q.name}: esneme hesaplanamadı: ${why(e)}`, "warn"); }
  }
  await current();
  if (at === here()) setState({ camFlex: found });
}
// The last look at a plan: nothing stays undone in silence. What no operation makes is written into the panel with its reason and a way out
export async function inspect(sid) {
  const s = mainOf(sid), at = here();
  if (!s) return;
  step("Yarım kalan yer aranıyor");
  await current();
  if (at !== here()) return;
  const ids = new Set([s, ...followers(cam(), s.id)].map((q) => q.id)), sets = cam().setups.filter((q) => ids.has(q.id) || ids.has(q.on));
  // what an earlier clamping has made is not missing in the one that sees it again
  const found = { ...getState().camFound };
  for (const t of sets) { const kept = await leftTo(t); if (kept && found[t.id]) found[t.id] = onlyLeft(cam(), t, [...found[t.id]], kept); }
  if (at !== here()) return;
  const L = unfinished(sets, found, getState().camRes);
  // a hole is drilled from the end where its drill stays shortest; where even that is long, it is said and not split
  const deep = new Map(sets.flatMap((t) => (getState().camFound[t.id] || []).filter((r) => r.k === "hole" && r.refs?.length && (r.fit?.depth || r.depth) > DEEP * r.d).map((r) => [`${t.id}|${key(r.refs[0])}`, r])));
  for (const t of sets) for (const o of t.ops) {
    const r = o.k === "drill" && !o.off && ["drill", "peck", "chip"].includes(o.cycle) && (o.refs || []).map((w) => deep.get(`${t.id}|${key(w)}`)).filter(Boolean).sort((a, b) => b.depth / b.d - a.depth / a.d)[0];
    if (!r) continue;
    const note = `Ø${String(+r.d.toFixed(3)).replace(".", ",")} delik en yakın taraftan da çapının ${String(+((r.fit?.depth || r.depth) / r.d).toFixed(1)).replace(".", ",")} katı derin: önce kısa matkapla kılavuz delik açın, sonra uzun matkap ya da namlu matkabı kullanın`;
    setCam((c) => mapOp(c, t.id, o.id, (x) => ({ ...x, say: note })));
    log(`${t.name}, ${opName(o)}: ${note}`, "warn");
  }
  const bent = getState().camFlex;
  for (const q of L) {
    const t = q.r ? (q.r.fit?.why ? unreached(q.r) : `${featureText(q.r)}: planda bunu işleyen işlem yok. Takım ya da yön uymadı; buraya elle işlem ekleyin ya da özel takım tanımlayın`) : `${opName(q.op)}: takım yolu çıkmadı, bu yer ölçüsüne gelmiyor. ${q.error}`, name = sets.find((w) => w.id === q.id).name;
    log(`${name}: ${t}`, "warn");
    setCam((c) => mapSetup(c, q.id, (x) => ({ ...x, left: [...(x.left || []), { refs: q.refs, why: "plan", t }] })));
  }
  const turned = sets.filter((q) => !q.on && q.kind === "turn"), ridge = turned.length ? standingAfter(cam(), turned, getState().camRes) : [];
  if (ridge.length) {
    const num = (v) => String(+v.toFixed(2)).replace(".", ","), top = Math.max(...ridge.map((q) => q[2]));
    log(`Dış yüzeyde ${ridge.length} yerde işlenmemiş kademe kalıyor, en çok ${num(top)} mm. Ön alından uzaklıkları: ${ridge.slice(0, 6).map((q) => `${num(Math.max(0, q[0]))} ile ${num(q[1])} mm arası`).join("; ")}. Oraya daha ince bir kanal kateri ya da başka uçlu bir kater seçin`, "warn");
  }
  const told = new Set();
  for (const t of sets.filter((q) => !q.on && !q.sub)) for (const r of await needsDriven(t)) {
    if (at !== here()) return;
    if (r.k === "top" || r.refs.some((w) => told.has(key(w)))) continue;
    r.refs.forEach((w) => told.add(key(w)));
    const note = `${featureText(r)}: tornalanamaz, canlı takımla frezelenir; seçili tezgahta canlı takım yok. Canlı takımlı bir torna seçin ya da burayı frezede işleyin`;
    log(`${t.name}: ${note}`, "warn");
    setCam((c) => mapSetup(c, t.id, (x) => ({ ...x, left: [...(x.left || []), { refs: r.refs, why: "plan", t: note }] })));
  }
  await current();
  if (at === here()) setState({ camFlex: bent }); // notes alone do not change how far the part gives way
}
// Three narrow jaws press a thin part out of round: wide ones in the shape of the part, where they fit and do press it less
async function wider(s, r) {
  const c = cam(), { ops, hold, ...setup } = sent(s, c), before = chain(c, s.id, true), at = here(), put = (h) => setCam((x) => mapSetup(x, s.id, (q) => ({ ...q, hold: h })));
  const faces = before.length ? (await post("remain", { groups: groupsOf(c, before, sent), options: false })).left.map((q) => q.ref) : undefined;
  const h = (await post("holds", { setup, faces, steel: steel(c) })).holds.find((q) => q.k === "pie" && q.ok);
  if (!h || at !== here()) return null;
  await current();
  const was = clashes(s.id);
  put(kept(h));
  await current();
  if (at !== here()) return null;
  const w = clashes(s.id) > was ? null : await bend(cam().setups.find((q) => q.id === s.id));
  if (at !== here()) return null;
  if (!w || !(w.squeeze < 0.8 * r.squeeze)) { put(s.hold); return null; }
  log(`${s.name}: dar ayaklar parçanın biçimini ${mm(r.squeeze)} bozuyordu; ${holdName(h)} seçildi, ${mm(w.squeeze)} kaldı`, "warn");
  return w;
}
function tellBend(s, r, less) {
  const L = legsOf(s.id).flatMap((t) => t.ops.map((o) => ({ t, o, u: r.ops[o.id]?.u }))).filter((q) => q.u >= 0), over = L.filter((q) => q.u > limitOf(q.o.k) * 1.001), top = L.reduce((a, q) => (q.u / limitOf(q.o.k) > (a ? a.u / limitOf(a.o.k) : -1) ? q : a), null);
  if (!top) return;
  if (over.length) log(`${s.name}: ${over.length} işlemde parça hâlâ fazla esniyor, en çok ${mm(Math.max(...over.map((q) => q.u)))} (${opName(top.o)}). Parçayı punta ya da sabit yatakla destekleyin, daha uzun tutun veya bu yeri başka bağlamada işleyin`, "err");
  else log(`${s.name}: esneme sınırların içinde${less ? ` (${less} işlemde kesme hafifletildi)` : ""}. En çok zorlanan: ${opName(top.o)}, ${mm(top.u)}`, "result");
  if (r.squeeze > MAY.fine) log(`${s.name}: gereken sıkma kuvveti (${kN(r.N)}) parçanın biçimini ${mm(r.squeeze)} bozuyor. Biçimli geniş ayak kullanın ya da paso derinliğini azaltıp daha az sıkın`, "err");
  if (r.full === false) log(`${s.name}: ikinci bağlamaya bırakılan yerler doldurulamadı; esneme parçanın bitmiş biçimiyle hesaplandı, gerçekte daha azdır`, "warn");
}
// The passes the user has set go back to the operations of the new plan
export function handGiven() {
  const { cam: c, lost, n } = putBack(cam());
  setCam(() => c);
  if (n) log(`Elle verilen pasolar korundu: ${n} işlem`, "result");
  lost.forEach((m) => log(`${m.su}, ${OPS[m.k]?.l || m.k}: elle verilen paso yeni planda yerini bulamadı, bu işlem artık yok`, "warn"));
}
// After a change of the passes by hand: how far the part gives way now, without asking for it
let again = null;
export function bendAgain(sid) {
  const m = mainOf(sid);
  if (!m || cam().stiff || !(getState().camFlex[m.id] || getState().camBend === m.id)) return;
  clearTimeout(again);
  setState({ camBend: m.id });
  const at = here(), mine = (again = setTimeout(async () => {
    let r = null;
    try { await current(); if (at === here() && mine === again) r = await bend(mainOf(m.id)); } catch (e) { if (mine === again) log(`Esneme hesaplanamadı: ${why(e)}`, "warn"); }
    if (mine !== again) return;
    again = null;
    setState((q) => ({ camBend: null, ...(r && at === here() ? { camFlex: { ...q.camFlex, [m.id]: r } } : {}) }));
  }, 900));
}
register("CAMFLEX", async () => {
  const s = setupHere(), m = s && mainOf(s.id);
  if (!m) return;
  try {
    if (!legsOf(m.id).some((q) => q.ops.length)) return log("Önce İşlem Planı'nı oluşturun", "warn");
    await current();
    log(`${m.name}: kesme ve sıkma kuvvetinde parçanın ne kadar esnediği hesaplanıyor...`);
    const at = here(), r = await bend(m);
    if (!r || at !== here()) return;
    setState((q) => ({ camFlex: { ...q.camFlex, [m.id]: r } }));
    tellBend(m, r, 0);
  } catch (e) { log(`Esneme hesaplanamadı: ${why(e)}`, "err"); }
}, { alias: ["ESNEME", "ESNEMEHESABI"], mode: "3d" });

async function clampOn(way, h, from) {
  const { kind, stock, ...rest } = way.setup, rot = turnedBy(h), s = { ...newSetup(cam(), kind), ...rest, stock, ...(rot ? { rot } : {}), ...(way.walls ? { walls: 1 } : {}), from, hold: kept(h) };
  setCam((c) => ({ ...c, setups: [...c.setups, s] }));
  selCam(s.id);
  await makePlan(s.id);
  return s;
}

// Adds the clamping that was chosen in the dialog, with its operations; build: also opens the fixture that is made for the part
export async function addSecond(way, h, build) {
  const q = getState().camSecond;
  setState({ dialog: null });
  try {
    const s = await clampOn(way, h, q.from);
    log(`${s.name} eklendi: ${h.name}${way.flip ? ", parça ters çevrilir" : ", parça yan yatırılır"}. ${turnText(cam(), s)}`, "warn");
    await current();
    const bad = clashes(s.id);
    const blind = unseen(s.id);
    if (blind) log(`${blind} işlemde takımın bağlamaya çarpması denetlenmez (5 eksen, döner eksen, tornada canlı takım); simülasyonda gözle bakın`, "warn");
    if (bad || !blind) log(bad ? `${s.name}: ${bad} işlemde takım bağlamaya çarpıyor. Bağlama Şekli ile yüksekliği azaltın ya da başka bağlama seçin` : `${s.name}: takım yolları bağlamaya değmiyor`, bad ? "err" : "result");
    if (build) await openFixture(s.id);
  } catch (e) { log(`Bağlama eklenemedi: ${why(e)}`, "err"); }
}
// Leaning and turning tools are not compared with what holds the part (struck() in backend/cam/job.py)
const unseen = (id) => { const L = legsOf(id), turn = L[0]?.kind === "turn"; return L.flatMap((s) => s.ops).filter((o) => !o.off && (["five", "rotary", "rline"].includes(o.k) || (turn && !OPS[o.k]?.turn))).length; };
export const clashes = (id) => { const R = getState().camRes; return legsOf(id).flatMap((s) => Object.values(R[s.id]?.ops || {})).filter((o) => o.clash).length; };

// What holds the block in the first clamping of a milled part: the plan picks it where the user has not. Blocks that no vise takes lie on the
// table, and a way that a tool runs into is left for the next one.
export async function holdFirst(sid) {
  const s = cam().setups.find((q) => q.id === sid);
  if (!s || s.kind === "turn" || s.hold || s.free || s.on || s.from || s.sub || !s.ops.length) return;
  step("Bağlama şekli seçiliyor");
  const c = cam(), { ops, ...setup } = sent(s, c), at = here(), { holds } = await post("holds", { setup, steel: steel(c) }), F = forceOf(sid).F, order = orderOf(holds, F);
  sameDoc();
  if (at !== here()) return;
  const put = (h) => setCam((x) => mapSetup(x, sid, (q) => ({ ...q, hold: h && kept(h), stock: h?.low ? { ...s.stock, low: h.low } : s.stock }))), vise = holds.find((h) => h.k === "vise");
  for (const i of order.slice(0, 4)) {
    const h = holds[i];
    put(h);
    await current();
    sameDoc();
    if (at !== here()) return;
    if (clashes(sid)) continue;
    const q = checkOf(h, F, h.H);
    log(`${s.name}: ${holdName(h)} seçildi${vise && !vise.ok ? `, mengene ${f2(vise.w)} mm açılmaz` : ""}. Gereken sıkma ${kN(q.N)}, eldeki ${kN(q.have)}${h.low ? `. Hamın altında ${f2(h.low)} mm pay bırakıldı` : ""}. Bağlama Şekli ile değiştirebilirsiniz`, q.have >= q.N ? "result" : "warn");
    return;
  }
  put(undefined);
  await current();
  if (order.length) log(`${s.name}: takım, denenen bağlamalara çarpıyor; Bağlama Şekli ile siz seçin`, "warn");
}

register("CAMHOLD", async () => {
  const now = setupHere(), s = now && mainOf(now.id);
  if (!s) return;
  try {
    const c = cam(), { ops, hold, ...setup } = sent(s, c), before = chain(c, s.id, true);
    let faces;
    if (before.length) faces = (await post("remain", { groups: groupsOf(c, before, sent), options: false })).left.map((q) => q.ref);
    const { holds } = await post("holds", { setup, faces, steel: steel(c) });
    setState({ dialog: "camhold", camHold: { id: s.id, holds, first: !faces } });
  } catch (e) { log(`Bağlama şekilleri bulunamadı: ${why(e)}`, "err"); }
}, { alias: ["BAGLAMASEKLI"], mode: "3d" });
export function setHold(id, h) {
  const s0 = cam().setups.find((s) => s.id === id);
  setCam((c) => mapSetup(c, id, (s) => { const rot = h && !h.raw ? turnedBy(h) : undefined; return { ...s, hold: h ? kept(h) : undefined, free: h ? undefined : 1, ...(rot !== undefined ? { rot } : {}), ...(h?.low ? { stock: { ...s.stock, low: h.low } } : {}) }; }));
  setState({ dialog: null });
  if (h?.low && s0?.kind !== "turn") log(`Hamın altında ${f2(h.low)} mm pay bırakıldı; bağlama yalnız bu payı tutar, pay ikinci bağlamada alınır`, "result");
  else if (h?.low) log(`Çubuk parçanın arkasında ${f2(h.low)} mm sayıldı; ayak ya da pens parçayı değil bu payı tutar`, "result");
}
// A raw stock with something below the part to hold it by
export const leaveBelow = (id, low = 8) => { setCam((c) => mapSetup(c, id, (s) => ({ ...s, stock: { ...s.stock, low } }))); setState({ dialog: null }); log(`Hamın altında ${low} mm pay bırakıldı; bu pay ikinci bağlamada alınır`, "result"); run("CAMHOLD"); };

export async function openFixture(id) {
  const s = mainOf(id || setupNow()?.id);
  if (!s?.hold || !["soft", "nest", "frame", "chuck", "pie"].includes(s.hold.k)) return log("Bu bağlama standart parçalarla yapılır. Parçaya özel aparat için Bağlama Şekli'nden biçimli çene, yuvalı plaka ya da iki parçalı kalıp seçin", "warn");
  try {
    const c = cam(), { ops, ...setup } = sent(s, c), part = await post("fixture", { setup }), F = Math.max(1, Math.round(forceOf(s.id).F)), name = `${word("Bağlama kalıbı")}, ${partName(doc()) || doc().name || "Parça"} ${s.name}`;
    const own = otherMaterial(doc(), getState().bodies, s)?.name || c.mat, old = listOf().find((e) => e.kind === "fixture" && e.name === name);
    openCalc("fixture", old?.id || null, { name, v: { part: { ...part, name: partName(doc()) || doc().name || "Parça" }, F, mat: own, have: (GRIPS[s.hold.k] || 30000) / 1000 } });
  } catch (e) { log(`Bağlama aparatı hazırlanamadı: ${why(e)}`, "err"); }
}
register("CAMFIXTURE", async () => {
  const s = setupHere();
  if (s) await openFixture(s.id);
}, { alias: ["BAGLAMAKALIBI", "FIXTURE"], mode: "3d" });

