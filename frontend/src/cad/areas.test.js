// Work areas: each shows only its own tabs and menus, and nothing the program can do is lost
import { AREAS, areaOfTab, itemsOf, menusOf } from "./areas";
import { MENUS, RIBBON, toolsOf } from "./menus";
import { getState, resetDoc, newDoc, setState } from "./store";
import { goArea, openTab, setAllTabs, setTab, shownTabs } from "./tabs";
import { run } from "./engine";
import * as Icons from "lucide-react";
import "./commandsApp";

const shown = () => { const s = getState(); return shownTabs({ ...s, sketch: s.doc.space?.kind === "sketch" }); };
const commandsIn = (tabs) => tabs.flatMap((k) => RIBBON[k].panels.flatMap(toolsOf).map(([c]) => c.split(" ")[0]));
beforeEach(() => { resetDoc(newDoc()); setAllTabs(false); setState({ ribbon: "giris", area: "2d", areaTabs: {}, ribbonTabs: {}, mode: "2d" }); });

test("every tab and every menu has a work area", () => {
  const tabs = new Set(AREAS.flatMap((a) => a.tabs));
  expect(Object.keys(RIBBON).filter((k) => k !== "taslak" && !tabs.has(k))).toEqual([]);
  expect([...tabs].filter((k) => !RIBBON[k])).toEqual([]);
  const seen = new Set(AREAS.flatMap((a) => menusOf(MENUS, { area: a.id }).map((m) => m.id)));
  expect(MENUS.map((m) => m.id).filter((k) => !seen.has(k))).toEqual([]);
  expect(AREAS.flatMap((a) => a.menus).filter((k) => !MENUS.some((m) => m.id === k))).toEqual([]);
  expect(AREAS.filter((a) => !Icons[a.icon]).map((a) => a.id)).toEqual([]);
});
test("every command of the menus is still in a menu or a tab of some area", () => {
  const have = new Set(commandsIn(AREAS.flatMap((a) => a.tabs)));
  for (const a of AREAS) for (const m of menusOf(MENUS, { area: a.id })) for (const mode of ["2d", "3d"]) for (const i of itemsOf(m, mode)) if (i.c) have.add(i.c);
  expect([...new Set(MENUS.flatMap((m) => m.items).filter((i) => i.c && !have.has(i.c)).map((i) => i.c))]).toEqual([]);
});
test("an area shows its own tabs only, and few of them", () => {
  for (const a of AREAS) { goArea(a.id); expect(getState().area).toBe(a.id); expect(getState().ribbon).toBe(a.tabs[0]); expect(shown().every((k) => a.tabs.includes(k))).toBe(true); expect(shown().length).toBeLessThanOrEqual(7); }
  goArea("2d"); expect(getState().mode).toBe("2d"); expect(shown()).toEqual(["giris", "ekle", "olculendirme", "parametrik", "gorunum", "cikti"]);
  goArea("cae"); expect(getState().mode).toBe("3d"); expect(shown()).toEqual(["makine", "hazirlik", "sim", "hesapla"]);
});
test("the area follows the work, a shared tab does not lead away, and the last tab comes back", () => {
  expect(areaOfTab("sim", "2d")).toBe("cae");
  expect(areaOfTab("hesapla", "cae")).toBe("cae");
  expect(areaOfTab("hesapla", "3d")).toBe("3d");
  expect(areaOfTab("taslak", "cam")).toBe("cam");
  run("3D"); expect(getState().area).toBe("3d");
  openTab("yuzey"); goArea("cae"); goArea("3d"); expect(getState().ribbon).toBe("yuzey");
  goArea("resim"); openTab("giris"); expect(getState().area).toBe("resim");
  run("2D"); expect(getState().area).toBe("2d");
});
test("a hidden tab shows while it is used, and all tabs can be shown at once", () => {
  openTab("kalip"); expect(shown()).toContain("kalip");
  openTab("3b"); expect(shown()).not.toContain("kalip");
  setTab("kalip", true); expect(shown()).toContain("kalip");
  setAllTabs(true); expect(shown()).toContain("giris"); expect(shown()).toContain("cam");
  expect(menusOf(MENUS, getState()).length).toBe(MENUS.length);
});
test("menus carry no separators at their ends or in pairs", () => {
  for (const m of MENUS) for (const mode of ["2d", "3d"]) { const L = itemsOf(m, mode); expect(L[0]).not.toBe("-"); expect(L[L.length - 1]).not.toBe("-"); expect(L.some((x, i) => x === "-" && L[i + 1] === "-")).toBe(false); }
});
