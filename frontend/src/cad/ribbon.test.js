// The ribbon: every tool exists, no list repeats one, and nothing that a tab offered before the drop-down lists is lost
import * as Icons from "lucide-react";
import { MENUS, RIBBON, toolsOf } from "./menus";
import { resolveName } from "./engine";
import "./commandsApp";

const all = Object.entries(RIBBON).flatMap(([k, r]) => r.panels.flatMap((p) => p.tools.map((t) => [k, p, t])));
const has = (tab) => new Set(RIBBON[tab].panels.flatMap(toolsOf).map(([c]) => c));

test("every button and every line of a list runs a command and has a picture", () => {
  const bad = [];
  for (const [k, p] of all) for (const [c, l, icon] of toolsOf(p)) if (!resolveName(c.split(" ")[0]) || !l || !Icons[icon]) bad.push([k, c, icon]);
  for (const [k, , t] of all) if (!Icons[t[2]] || (!t[0] && !t[4])) bad.push([k, t[1]]);
  expect(bad).toEqual([]);
});
test("a list has more than one tool, each once, and holds the tool of its own button", () => {
  const bad = [];
  for (const [k, , [c, l, , , list]] of all) if (list) { const s = list.filter((x) => x !== "-").map((x) => x[0]); if (s.length < 2 || new Set(s).size !== s.length || (c && !s.includes(c))) bad.push([k, l]); }
  for (const [k, r] of Object.entries(RIBBON)) for (const p of r.panels) { const s = p.tools.map((t) => t[0] + t[1]); if (new Set(s).size !== s.length) bad.push([k, p.title]); }
  expect(bad).toEqual([]);
});
test("Unsurlar holds the tools of the SolidWorks tab", () => {
  const want = "EXTRUDE REVOLVE SWEEP LOFT BOUNDARYBOSS EXTRUDECUT HOLE ADVANCEDHOLE THREAD3D STUD REVOLVECUT SWEEPCUT LOFTCUT BOUNDARYCUT FILLETEDGE CHAMFEREDGE LINEARPATTERN CIRCULARPATTERN MIRRORFEATURE CURVEPATTERN POINTPATTERN TABLEPATTERN FILLPATTERN VARIABLEPATTERN RIB DRAFT SHELL WRAP INTERSECTREGIONS PLANE REFAXIS CSYS REFPOINT CENTEROFMASS BOUNDINGBOX MATEREFERENCE SPLITLINE PROJECTCURVE COMPOSITECURVE CURVEXYZ CURVEREFPOINTS HELIX SPIRAL INSTANT3D".split(" ");
  expect(want.filter((c) => !has("unsur").has(c))).toEqual([]);
});
test("no two menus of the menu bar name a missing command", () => {
  expect(MENUS.flatMap((m) => m.items).filter((i) => i.c && !resolveName(i.c.split(" ")[0])).map((i) => i.c)).toEqual([]);
});
