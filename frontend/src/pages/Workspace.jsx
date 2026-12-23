import { useEffect } from "react";
import { Link } from "react-router-dom";
import { AuthBridge, AuthButtons } from "@/components/auth/AuthControls";
import { MenuBar } from "@/components/cad/MenuBar";
import { Ribbon } from "@/components/cad/Ribbon";
import { ToolPalette } from "@/components/cad/ToolPalette";
import { Canvas2D } from "@/components/cad/Canvas2D";
import { PredictBar } from "@/components/cad/PredictBar";
import { Viewport3D } from "@/components/cad/Viewport3D";
import { CommandLine } from "@/components/cad/CommandLine";
import { StatusBar } from "@/components/cad/StatusBar";
import { RightPanel } from "@/components/cad/RightPanel";
import { Dialogs } from "@/components/cad/Dialogs";
import { Icon } from "@/components/cad/Icon";
import { SketchBar } from "@/components/cad/SketchBar";
import { useStore, getState, setState, setSheet, runtime, goSpace, subscribe, resetDoc, log, switchTab, newTab, closeTab } from "@/cad/store";
import { activeLayout, activeVp, layoutsOf, layoutSheet, pack, patchVp } from "@/cad/spaces";
import { loadAutosave, storeAutosave } from "@/cad/autosave";
import { dropCon } from "@/cad/commandsCon";
import { PALETTE_MODIFY } from "@/cad/menus";
import { PAPERS, SCALES, scaleLabel } from "@/cad/sheet";
import { dropFeature } from "@/components/cad/FeaturePanel";
import { run, cancel, isActive } from "@/cad/engine";
import { watchXrefs } from "@/cad/xrefs";
import { loadSet } from "@/cad/sheetset";
import { openFiles } from "@/cad/io";
import "@/cad/commandsApp";

const HeaderRight = () => (
  <>
    <button onClick={() => run("EXPORTSTEP")} data-testid="export-step-btn" className="flex h-[22px] items-center gap-1 rounded bg-[#00E5FF] px-2.5 text-[11px] font-semibold text-[#0B0D10] transition-colors hover:bg-[#5cefff]">
      <Icon name="PackageCheck" size={13} /> STEP
    </button>
    <button onClick={() => run("PROJECTS")} data-testid="header-projects-btn" className="flex h-[22px] items-center gap-1 rounded border border-[#3E485C] px-2 text-[11px] hover:border-[#00E5FF] hover:text-[#00E5FF]">
      <Icon name="Cloud" size={13} /> Projelerim
    </button>
    <Link to="/native" data-testid="header-native-link" className="flex h-[22px] items-center gap-1 rounded border border-[#3E485C] px-2 text-[11px] hover:border-[#00E5FF] hover:text-[#00E5FF]">
      <Icon name="Cpu" size={13} /> Native
    </Link>
    <AuthButtons />
  </>
);

const DocTitle = () => {
  const name = useStore((s) => s.doc.name);
  const dirty = useStore((s) => s.dirty);
  const cloud = useStore((s) => s.doc.cloudId);
  return <span className="font-mono text-[11px] text-[#8C97A7]" data-testid="doc-title">{name}{dirty ? "*" : ""}{cloud ? " ☁" : ""}</span>;
};

function useGlobalKeys() {
  useEffect(() => {
    const onKey = (e) => {
      const inField = ["INPUT", "TEXTAREA", "SELECT"].includes(e.target.tagName) && !(e.target.dataset.testid === "cmd-input" && !e.target.value && (e.ctrlKey || e.metaKey) && "zy".includes(e.key.toLowerCase()));
      const F = { F3: "osnap", F7: "grid", F8: "ortho", F9: "snap", F10: "polar", F11: "otrack", F12: "dyn" };
      if (F[e.key]) { e.preventDefault(); const k = F[e.key]; setState({ [k]: !getState()[k] }); log(`<${k.toUpperCase()} ${getState()[k] ? "açık" : "kapalı"}>`); return; }
      if (e.key === "F1") { e.preventDefault(); return run("HELP"); }
      if (e.key === "Escape") { if (isActive()) cancel(); else { runtime.view2d?.dropWindow?.(); setState({ selection: [], selectedBody: null, hlBodies: [], conSel: null, selPmi: null, edit3d: null, pick3d: [], selectedFeature: getState().mode === "3d" ? null : getState().selectedFeature }); } return; }
      if (inField) return;
      const mod = e.ctrlKey || e.metaKey;
      if (e.key === "Delete" && getState().conSel && !isActive()) return dropCon(getState().conSel);
      if (e.key === "Delete" && getState().selection.length && !isActive()) { return run("ERASE"); }
      if (e.key === "Delete" && getState().mode === "3d" && getState().selPmi && !isActive()) return run("PMIDELETE");
      if (e.key === "Delete" && getState().mode === "3d" && getState().selectedFeature && !isActive()) return dropFeature(getState().selectedFeature);
      if (!mod) return;
      const map = { z: "U", y: "REDO", s: "QSAVE", a: "SELECTALL", n: "NEW", o: "OPEN", c: e.shiftKey ? "COPYBASE" : "COPYCLIP", x: "CUTCLIP", v: "PASTECLIP", p: "PLOT" };
      const c = map[e.key.toLowerCase()];
      if (getState().mode === "3d" && "cxvp".includes(e.key.toLowerCase())) return;
      if (c) { e.preventDefault(); if (c !== "U" && c !== "REDO") cancel(true); run(c); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
}

// Files dropped on the window, and files the desktop program was started with
function useDroppedFiles() {
  useEffect(() => {
    const files = (e) => [...(e.dataTransfer?.types || [])].includes("Files");
    const over = (e) => { if (files(e)) { e.preventDefault(); e.dataTransfer.dropEffect = "copy"; } };
    const drop = (e) => { if (!files(e)) return; e.preventDefault(); const F = [...e.dataTransfer.files], d = getState().doc; if (F.length) openFiles(F, !d.entities.length && !d.features.length); };
    const started = async () => {
      const list = (await window.pywebview?.api?.start_files?.()) || [];
      const F = list.map(({ name, data }) => new File([Uint8Array.from(atob(data), (c) => c.charCodeAt(0))], name));
      if (!F.length) return;
      await runtime.restored;
      const d = getState().doc;
      if (d.entities.length || d.features.length) { newTab(); log("Önceki çizim öbür sekmede duruyor. Kapatmadan önce kaydedin.", "warn"); }
      openFiles(F, true);
    };
    window.addEventListener("dragover", over); window.addEventListener("drop", drop);
    // the bridge to the desktop program is there before its functions are
    if (window.pywebview?.api?.start_files) started();
    else window.addEventListener("pywebviewready", started);
    return () => { window.removeEventListener("dragover", over); window.removeEventListener("drop", drop); window.removeEventListener("pywebviewready", started); };
  }, []);
}

function useAutosave() {
  useEffect(() => {
    let t, last, off = () => {};
    const start = getState().doc;
    runtime.restored = loadAutosave().then((saved) => {
      if (saved?.entities && getState().doc === start) { resetDoc(saved); setState({ zoomFit2d: Date.now() }); log("Önceki oturumdaki çizim geri yüklendi (tarayıcı kaydı).", "info"); }
    }).catch(() => { /* corrupted autosave is ignored */ }).finally(() => {
      off = subscribe(() => {
        const d = getState().doc;
        if (d === last) return;
        last = d;
        clearTimeout(t);
        t = setTimeout(() => storeAutosave(pack(getState().doc)), 800);
      });
    });
    return () => { clearTimeout(t); off(); };
  }, []);
}

const DocTabs = () => {
  const tabs = useStore((s) => s.tabs);
  const active = useStore((s) => s.activeTab);
  const name = useStore((s) => s.doc.name);
  return (
    <div className="flex h-[26px] items-end gap-0.5 border-b border-[#2B3240] bg-[#161A21] px-1" data-testid="doc-tabs">
      {tabs.map((t, i) => (
        <div key={t.id} data-testid={`doc-tab-${i}`} onClick={() => switchTab(t.id)}
          className={`group flex h-[23px] cursor-pointer items-center gap-2 rounded-t px-3 text-[11px] ${t.id === active ? "bg-[#0B0D10] text-[#E6EDF3]" : "bg-[#1E222B] text-[#8C97A7] hover:text-white"}`}>
          <span>{t.id === active ? name : t.name}</span>
          {tabs.length > 1 && <button data-testid={`doc-tab-close-${i}`} onClick={(e) => { e.stopPropagation(); closeTab(t.id); }} className="text-[#5E6877] hover:text-[#FF6B6B]">×</button>}
        </div>
      ))}
      <button data-testid="doc-tab-new" onClick={newTab} className="mb-0.5 px-2 text-[14px] text-[#8C97A7] hover:text-[#00E5FF]" title="Yeni çizim">+</button>
    </div>
  );
};

const SMALL = "h-[18px] rounded border border-[#2F3746] bg-[#0F1217] text-[10.5px] text-[#C9D1D9]";
const SpaceTabs = () => {
  const doc = useStore((s) => s.doc);
  const sp = doc.space, vp = activeVp(doc), layout = activeLayout(doc);
  if (sp?.kind === "block") {
    return (
      <div className="flex h-[24px] items-center gap-2 border-t border-[#2B3240] bg-[#1d2a22] px-2 text-[11px]" data-testid="block-bar">
        <span className="text-[#30D158]">Blok düzenleniyor: {sp.name}</span>
        <button data-testid="block-param" onClick={() => run("BPARAMETER")} className="rounded border border-[#00B8D9]/50 px-2 text-[#5CD8EE] hover:bg-[#00B8D9]/15">Parametre ekle</button>
        <button data-testid="block-close" onClick={() => run("BCLOSE")} className="rounded border border-[#30D158]/50 px-2 text-[#30D158] hover:bg-[#30D158]/15">Kaydet ve kapat</button>
      </div>
    );
  }
  if (sp?.kind === "sketch") return <SketchBar />;
  const tab = (key, label, on, go, more = {}) => (
    <button key={key} data-testid={`space-tab-${key}`} onClick={go} {...more}
      className={`h-[20px] shrink-0 rounded-b px-3 text-[11px] ${on ? "bg-[#0B0D10] text-[#00E5FF]" : "text-[#8C97A7] hover:text-white"}`}>{label}</button>
  );
  return (
    <div className="flex h-[22px] items-start gap-0.5 overflow-x-auto border-t border-[#2B3240] bg-[#161A21] px-2" data-testid="space-tabs">
      {tab("model", "Model", !sp, () => goSpace(null))}
      {layoutsOf(doc).map((l, i) => tab(i ? `layout-${i + 1}` : "layout", l.name, layout?.id === l.id, () => goSpace({ kind: "layout", id: l.id }), { title: "Adını değiştirmek için çift tıklayın", onDoubleClick: () => run("LAYOUTRENAME") }))}
      <button data-testid="space-tab-new" onClick={() => run("LAYOUTNEW")} title="Yeni pafta" className="px-2 text-[14px] leading-[18px] text-[#8C97A7] hover:text-[#00E5FF]">+</button>
      {layout && (
        <span className="ml-2 flex shrink-0 items-center gap-2 text-[10.5px] text-[#8C97A7]">
          <select data-testid="layout-paper-select" value={layoutSheet(doc, layout).paper} onChange={(e) => setSheet({ paper: e.target.value })} className={SMALL}>
            {[...new Set([...PAPERS, layoutSheet(doc, layout).paper])].map((p) => <option key={p}>{p}</option>)}
          </select>
          <button data-testid="space-titleblock" onClick={() => run("PLOT")} className="hover:text-[#00E5FF]" title="Kâğıt, çerçeve, ölçek ve antet bilgileri">Antet ve çerçeve...</button>
          <button data-testid="space-paper-toggle" onClick={() => run(vp ? "PSPACE" : "MSPACE")} className="hover:text-[#00E5FF]" title="Kâğıtta çalış veya görünüm penceresinden modele gir">{vp ? "MODEL (pencere içi)" : "KÂĞIT"}</button>
          {vp && <>
            <select data-testid="vp-scale" value={vp.scale} disabled={vp.locked} onChange={(e) => setState((s) => ({ doc: patchVp(s.doc, { scale: +e.target.value }), dirty: true }))} className={SMALL}>
              {(SCALES.includes(vp.scale) ? SCALES : [vp.scale, ...SCALES]).map((x) => <option key={x} value={x}>{SCALES.includes(x) ? scaleLabel(x) : `1:${(1 / x).toFixed(2)}`}</option>)}
            </select>
            <button data-testid="vp-lock" onClick={() => setState((s) => ({ doc: patchVp(s.doc, { locked: !vp.locked }), dirty: true }))} className={vp.locked ? "text-[#FF9F0A]" : "hover:text-white"}><Icon name={vp.locked ? "Lock" : "LockOpen"} size={12} /></button>
          </>}
        </span>
      )}
    </div>
  );
};

export default function Workspace() {
  const result = useStore((s) => !!s.sim.view);
  const mode = useStore((s) => s.mode), turning = useStore((s) => s.turning);
  const vports = useStore((s) => s.vports);
  const space = useStore((s) => s.space);
  useGlobalKeys();
  useAutosave();
  useDroppedFiles();
  useEffect(() => watchXrefs(), []);
  useEffect(() => { loadSet(); }, []);
  return (
    <div className="flex h-screen w-screen flex-col overflow-hidden bg-[#0B0D10] text-[#E6EDF3]" data-testid="workspace">
      <AuthBridge />
      <MenuBar right={<><DocTitle /><HeaderRight /></>} />
      <Ribbon />
      <div className="flex min-h-0 flex-1">
        <ToolPalette />
        <div className="relative flex min-w-0 flex-1 flex-col">
          <DocTabs />
          <div className="relative min-h-0 flex-1">
          <div className={`absolute inset-0 flex gap-[3px] bg-[#2B3240] ${mode === "2d" ? "" : "invisible"}`}>
            <div className="relative min-w-0 flex-1"><Canvas2D /></div>
            {vports === 2 && space === "model" && <div className="relative min-w-0 flex-1" data-testid="viewport-2"><Canvas2D /></div>}
          </div>
          <div className={`absolute inset-0 ${mode === "3d" || turning ? "" : "invisible"}`}><Viewport3D /></div>
          <div className={`pointer-events-none absolute left-3 top-2 font-mono text-[10.5px] text-[#5E6877] ${mode === "3d" && result ? "invisible" : ""}`} data-testid="viewport-label">
            [{mode === "2d" ? "Üst" : "Özel"}][{mode === "2d" ? "2B Tel Kafes" : "3B Model"}]
          </div>
          </div>
          {mode === "2d" && <SpaceTabs />}
        </div>
        {mode === "2d" && <ToolPalette list={PALETTE_MODIFY} side="right" />}
        <RightPanel />
      </div>
      <PredictBar />
      <CommandLine />
      <StatusBar />
      <Dialogs />
    </div>
  );
}
