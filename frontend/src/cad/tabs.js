// Which work area and which tabs of the ribbon are shown. ribbonTabs: { tab: true | false } for those the user changed, kept in the browser.
import { AREAS, TABS_OFF, areaBy } from "./areas";
import { RIBBON } from "./menus";
import { getState, goSpace, log, setState } from "./store";
import { isActive, register, run } from "./engine";
import { modelEnts } from "./spaces";

const KEY = "ocad.tabs", ALL = "ocad.alltabs";
const read = (k) => { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } };
const keep = (k, v) => { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* not kept, still shown now */ } };
export const tabOn = (k, own = getState().ribbonTabs) => own[k] ?? !TABS_OFF.has(k);
export function setTab(k, on) {
  const own = { ...getState().ribbonTabs, [k]: on };
  setState({ ribbonTabs: own });
  keep(KEY, own);
}
// Every tab and menu side by side, for those who want no areas
export function setAllTabs(on) { setState({ allTabs: on }); keep(ALL, on); }
export const tabsOf = ({ area, allTabs }) => (allTabs ? Object.keys(RIBBON).filter((k) => k !== "taslak") : areaBy(area).tabs);
export const shownTabs = (s) => [...(s.sketch ? ["taslak"] : []), ...tabsOf(s).filter((k) => k === s.ribbon || k === areaBy(s.area).tabs[0] || tabOn(k, s.ribbonTabs))];

export function openTab(k) {
  setState({ ribbon: k, mode: RIBBON[k].d3 ? "3d" : "2d", ...(RIBBON[k].d3 ? { ghost: null } : {}) });
  if (k === "teknik" && !isActive()) run("DRAWINGTAB");
}
// Into a work area, back to the tab that was open there last
export function goArea(id) {
  const s = getState(), a = areaBy(id), last = s.areaTabs[id];
  if (id === s.area && s.ribbon !== "taslak") return;
  setState({ area: id });
  // from a sheet to the drawing itself, unless everything was drawn on the sheet
  if (id === "2d" && s.doc.space?.kind === "layout" && modelEnts(s.doc).length) goSpace(null);
  openTab(id !== "resim" && last && tabOn(last) ? last : a.tabs[0]);
}

const own = read(KEY);
if (own && typeof own === "object") setState({ ribbonTabs: own });
if (read(ALL) === true) setState({ allTabs: true });
register("WORKSPACE", function* () {
  const r = yield { kind: "keyword", msg: "Çalışma alanı", options: AREAS.map((a, i) => ({ key: String(i + 1), label: a.label })) };
  if (r.type === "keyword") { const a = AREAS[+r.key - 1]; goArea(a.id); log(`${a.label}: ${a.tip}`); }
}, { alias: ["CALISMAALANI", "WSCURRENT"] });
