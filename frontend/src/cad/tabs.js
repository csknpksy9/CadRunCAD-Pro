// Which tabs of the ribbon are shown: { tab: true | false } for those the user changed, kept in the browser.
import { TABS_OFF } from "./menus";
import { getState, setState } from "./store";

const KEY = "ocad.tabs";
export const tabOn = (k, own = getState().ribbonTabs) => own[k] ?? !TABS_OFF.has(k);
export function setTab(k, on) {
  const own = { ...getState().ribbonTabs, [k]: on };
  setState({ ribbonTabs: own });
  try { localStorage.setItem(KEY, JSON.stringify(own)); } catch (e) { /* not kept, still shown now */ }
}
try { const own = JSON.parse(localStorage.getItem(KEY)); if (own && typeof own === "object") setState({ ribbonTabs: own }); } catch (e) { /* the usual tabs */ }
