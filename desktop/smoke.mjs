// Drives the packaged program through its WebView: draw, build a solid, save files, restart, close with unsaved work, recover it after a crash.
// Usage: node smoke.mjs <path to program> <output folder>      (needs puppeteer-core)
import { execFileSync, spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import puppeteer from "puppeteer-core";

const [exe, outArg] = process.argv.slice(2);
const out = path.resolve(outArg);
fs.mkdirSync(out, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const check = (ok, what) => { if (!ok) throw new Error(`FAILED: ${what}`); console.log(`ok   ${what}`); };
async function until(fn, what, ms = 60000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(300)) { const v = await fn().catch(() => null); if (v) return v; }
  throw new Error(`TIMEOUT: ${what}`);
}

async function start(...files) {
  const t0 = Date.now();
  const proc = spawn(exe, files, { env: { ...process.env, CADRUN_DEBUG_PORT: "9222", CADRUN_TEST_SAVE_DIR: out }, stdio: "inherit" });
  const browser = await until(() => puppeteer.connect({ browserURL: "http://127.0.0.1:9222", defaultViewport: null }), "program window", 120000);
  const page = await until(async () => (await browser.pages()).find((p) => p.url().startsWith("http://127.0.0.1")), "program page");
  await page.waitForSelector("[data-testid=cmd-input]", { timeout: 60000 });
  await until(() => page.evaluate(() => !!window.pywebview?.api?.save_file), "desktop bridge");
  console.log(`started in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { proc, browser, page };
}
const text = (page) => page.evaluate(() => document.body.innerText);
// Closes the window as a user would (taskkill without /F sends WM_CLOSE). Closing the page over the debug port instead never returns.
// With unsaved work the program asks first: answer is the button to press there.
const closeWindow = (proc) => execFileSync("taskkill", ["/PID", String(proc.pid)], { stdio: "inherit" });
async function stop({ proc, browser, page }, answer) {
  const done = new Promise((r) => proc.once("exit", r));
  if (answer) {
    closeWindow(proc);
    await page.waitForSelector(`[data-testid=${answer}]`, { timeout: 10000 });
    check(proc.exitCode === null, "closing with unsaved work asks first");
    page.click(`[data-testid=${answer}]`).catch(() => {}); // the page may be gone before the click is answered
    await Promise.race([done, sleep(1500)]);
  }
  await browser.disconnect();
  if (!answer) closeWindow(proc);
  const t0 = Date.now();
  const closed = await Promise.race([done.then(() => true), sleep(20000)]);
  console.log(`closed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (!closed) proc.kill();
  check(closed, "program ends when its window is closed");
  await sleep(1000);
}

// Answers the real "open file" window of Windows: types the path and presses Open, or presses Cancel.
const DIALOG = `
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class Dlg {
  delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr FindWindowEx(IntPtr h, IntPtr after, string cls, string text);
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  static IntPtr Box(IntPtr h) { return FindWindowEx(FindWindowEx(FindWindowEx(h, IntPtr.Zero, "ComboBoxEx32", null), IntPtr.Zero, "ComboBox", null), IntPtr.Zero, "Edit", null); }
  public static IntPtr Find() {
    IntPtr got = IntPtr.Zero;
    EnumWindows((h, l) => { var s = new StringBuilder(64); GetClassName(h, s, 64); if (s.ToString() == "#32770" && IsWindowVisible(h) && Box(h) != IntPtr.Zero) got = h; return got == IntPtr.Zero; }, IntPtr.Zero);
    return got;
  }
  public static void Answer(IntPtr h, string file) {
    if (file != "") SendMessage(Box(h), 0x000C, IntPtr.Zero, file);
    PostMessage(GetDlgItem(h, file != "" ? 1 : 2), 0x00F5, IntPtr.Zero, IntPtr.Zero);
  }
}
"@
for ($i = 0; $i -lt 100; $i++) {
  $h = [Dlg]::Find()
  if ($h -ne [IntPtr]::Zero) { Start-Sleep -Milliseconds 700; [Dlg]::Answer($h, $env:DIALOG_FILE); for ($k = 0; $k -lt 50; $k++) { if ([Dlg]::Find() -eq [IntPtr]::Zero) { exit 0 }; Start-Sleep -Milliseconds 100 }; exit 4 }
  Start-Sleep -Milliseconds 200
}
exit 3`;
const answerDialog = (file = "") => new Promise((res) => {
  const p = spawn("pwsh", ["-NoProfile", "-EncodedCommand", Buffer.from(DIALOG, "utf16le").toString("base64")], { env: { ...process.env, DIALOG_FILE: file }, stdio: ["ignore", "inherit", "ignore"] });
  p.once("exit", (code) => res({ 0: "answered", 3: "no dialog", 4: "dialog stays open" }[code] || `code ${code}`));
});

const whole = (step) => { const t = fs.readFileSync(step, "latin1").trim(); return t.startsWith("ISO-10303-21;") && t.endsWith("END-ISO-10303-21;"); };

let app = await start();
try {
  const { page } = app;
  const external = new Set();
  page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && u.hostname !== "127.0.0.1") external.add(u.host); });
  await page.reload();
  await page.waitForSelector("[data-testid=cmd-input]");
  await page.waitForSelector("[data-testid=start-flat]", { timeout: 10000 });
  await page.screenshot({ path: path.join(out, "start.png") });
  const { version } = JSON.parse(fs.readFileSync(path.join(import.meta.dirname, "..", "frontend", "package.json"), "utf8"));
  check((await page.$eval("[data-testid=start-version]", (e) => e.textContent)) === `Sürüm ${version}`, `the program shows its version ${version}`);
  await page.click("[data-testid=start-flat]"); await sleep(300);
  check(true, "the program asks what to start with");
  const cmd = async (...lines) => { for (const l of lines) { await page.click("[data-testid=cmd-input]"); await page.keyboard.type(l); await page.keyboard.press("Enter"); await sleep(250); } };
  await cmd("REC", "0,0", "100,50", "DXF");
  await until(async () => fs.readdirSync(out).some((f) => f.endsWith(".dxf")), "DXF file");
  check(fs.readFileSync(path.join(out, fs.readdirSync(out).find((f) => f.endsWith(".dxf"))), "latin1").includes("POLYLINE"), "DXF saved with the rectangle");
  await cmd("DLI", "0,0", "100,0", "50,-20");
  await page.waitForSelector("[data-testid=value-input]", { timeout: 5000 });
  await page.keyboard.type("140"); await page.keyboard.press("Enter"); await sleep(300);
  await cmd("EXPORTDWG");
  const dwg = await until(async () => fs.readdirSync(out).find((f) => f.endsWith(".dwg")), "DWG file");
  check(fs.readFileSync(path.join(out, dwg), "latin1").startsWith("AC10"), "DWG saved");
  const [opened] = await Promise.all([answerDialog(path.join(out, dwg)), cmd("IMPORT")]);
  check(opened === "answered", `the file window of Windows for IMPORT: ${opened}`);
  await until(async () => /4 nesne/.test(await text(page)), "DWG read back");
  check(true, "a changed dimension, DWG saved and read back (4 objects)");
  await cmd("U");
  await cmd("BOX", "0,0,0", "60", "40", "20");
  await until(async () => (await text(page)).includes("48000 mm³"), "solid volume");
  check(true, "3D engine built a 60×40×20 box (48000 mm³)");
  await cmd("EXPORT3MF");
  await until(async () => fs.readdirSync(out).some((f) => f.endsWith(".3mf")), "3MF file");
  check(true, "3MF saved");
  for (const l of ["tr", "en", "de", "es"]) { const r = await page.evaluate((k) => window.pywebview.api.open_manual(k), l); check(r.path && fs.readFileSync(r.path).subarray(0, 5).toString() === "%PDF-", `user manual found (${l})`); }
  await cmd("STEP");
  const step = await until(async () => fs.readdirSync(out).find((f) => f.endsWith(".step")), "STEP file");
  check(whole(path.join(out, step)), "STEP saved");
  await page.click("[data-testid=tree-plane-XY]"); await cmd("TASLAK"); await sleep(800);
  await cmd("REC", "200,0", "240,30", "EXTRUDE", "10");
  await until(async () => (await text(page)).includes("12000 mm³"), "sketch and extrusion");
  check(true, "a sketch on a plane extruded to 40×30×10 (12000 mm³)");
  await cmd("CAMSETUP", "", "CAMPLAN");
  await until(async () => (await text(page)).includes("işlem oluşturuldu"), "CAM plan");
  await cmd("CAMPOST");
  const code = await until(() => page.evaluate(() => document.querySelector("[data-testid=camcode-text]")?.innerText), "CAM program");
  check(/G43 H1 Z/.test(code) && /M30/.test(code), `CAM program written (${code.trim().split("\n").length} lines)`);
  await page.screenshot({ path: path.join(out, "cam.png") });
  await page.keyboard.press("Escape"); await sleep(300);
  const surface = await page.evaluate(async () => {
    const body = { features: [{ id: "s", type: "sphere", params: { r: 10, x: 0, y: 0, z: 0 } }], setup: { id: "a", kind: "mill" }, ops: [{ id: "o", k: "parallel", tool: "t", ae: 1, f: 500, s: 5000 }], tools: [{ id: "t", k: "ball", d: 6 }] };
    const r = await (await fetch("/api/cam/paths", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    return r.ops?.o?.moves?.length || JSON.stringify(r).slice(0, 300);
  });
  check(surface > 100, `surface finishing path (${surface})`);
  const sag = await page.evaluate(async () => {
    const ask = async (path, body) => (await fetch(`/api/cae/${path}`, body && { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).json();
    const line = (id, x1, y1, x2, y2) => ({ id, t: "line", p1: [x1, y1], p2: [x2, y2] });
    const features = [
      { id: "s", type: "sketch", params: { plane: { std: "XY" }, curves: [line("a", 0, 0, 100, 0), line("b", 100, 0, 100, 10), line("c", 100, 10, 0, 10), line("d", 0, 10, 0, 0)] } },
      { id: "e", type: "extrude", params: { sketch: "s", h: 10, op: "new" } }];
    const face = (f) => [{ f, i: 0, n: 1 }];
    const bar = { bodies: { e: { E: 210000, nu: 0.3, rho: 7.85, sy: 250, su: 400, el: 20 } }, mesh: { level: "coarse", curved: 1 }, fixtures: [{ id: "x", name: "x", kind: "fixed", refs: face("e/s/d") }] };
    const push = (v) => ({ loads: [{ id: "y", name: "y", kind: "force", refs: face("e/s/b"), v, how: "dir", dir: { axis: "Z" } }] });
    const flat = [features[0], { ...features[1], params: { ...features[1].params, h: 2 } }];
    const solve = async (study, model = features) => {
      const { job } = await ask("run", { features: model, study: { ...bar, ...study } });
      for (let i = 0; i < 480; i++) {
        const j = await ask(`job/${job}`);
        if (j.state === "done") return j.result.summary;
        if (j.state !== "waiting" && j.state !== "running") return { text: j.text };
        await new Promise((r) => setTimeout(r, 250));
      }
      return { text: "no answer" };
    };
    return [await solve({ type: "static", mesh: { level: "medium", curved: 1 }, ...push(100) }), await solve({ type: "static", shell: 1, ...push(0.8) }, flat), await solve({ type: "static", opts: { plastic: 1, steps: 2 }, ...push(550) }), await solve({ type: "drop", fixtures: [], loads: [], opts: { way: "-x", how: "speed", speed: 1 } })];
  });
  const told = (q) => q.text || JSON.stringify([q.disp, q.peeq, q.touch]);
  check(Math.abs(sag[0].disp - 0.1905) < 0.004, `strength analysis of a cantilever, by hand 0.1905 mm: ${told(sag[0])}`); // F l³ / 3 E I
  check(Math.abs(sag[1].disp - 0.1905) < 0.006, `a thin strip as a shell, by hand 0.1905 mm: ${told(sag[1])}`);
  check(sag[2].peeq > 0, `metal that yields: ${told(sag[2])}`);
  check(Math.abs(sag[3].touch - 0.0387) < 0.004, `a bar against a wall, by hand 0.0387 ms: ${told(sag[3])}`); // 2 l / c
  check(external.size === 0, `no outside connections (${[...external]})`);
  await cmd("2D", "EXPORTPDF");
  await until(async () => fs.readdirSync(out).some((f) => f.endsWith(".pdf")), "PDF file");
  check(true, "PDF saved");
  await cmd("VIEWBASE");
  await page.waitForSelector("[data-testid=drawing-create]:not([disabled])", { timeout: 60000 });
  // the company logo through the real file window: cancelled first, then chosen
  const logo = path.join(out, "Firma logosu ığş.png");
  fs.copyFileSync(path.join(out, "start.png"), logo);
  for (const f of ["", logo]) {
    const [told] = await Promise.all([answerDialog(f), page.click("[data-testid=drawing-logo]")]);
    check(told === "answered", `the file window of Windows for the logo${f ? "" : ", cancelled"}: ${told}`);
  }
  await page.waitForSelector("[data-testid=drawing-logo-shown]", { timeout: 15000 });
  check(true, "a logo with Turkish letters in its name is on the title block");
  await sleep(500);
  await page.screenshot({ path: path.join(out, "logo.png") });
  await page.click("[data-testid=drawing-create]");
  await until(async () => (await text(page)).includes('"Resim1" paftası hazır'), "drawing sheet");
  check(true, "a technical drawing of the solid on its own sheet");
  await sleep(1500);
  await page.screenshot({ path: path.join(out, "window.png") });
  const pdfs = () => fs.readdirSync(out).filter((f) => f.endsWith(".pdf"));
  for (const f of pdfs()) fs.rmSync(path.join(out, f)); // the next one may have the same name
  await cmd("EXPORTPDF");
  const withLogo = await until(async () => pdfs()[0], "PDF of the drawing");
  check(fs.readFileSync(path.join(out, withLogo), "latin1").includes("/Subtype /Image"), "the logo is in the PDF");
  // saved where the user says, then again in the same place, and closed without a question
  const own = () => fs.readdirSync(out).find((f) => f.endsWith(".cadrun"));
  await page.keyboard.down("Control"); await page.keyboard.press("s"); await page.keyboard.up("Control");
  const file = path.join(out, await until(async () => own(), "saved drawing")), size = fs.statSync(file).size;
  await until(async () => !(await page.$eval("[data-testid=doc-title]", (e) => e.textContent)).includes("*"), "no unsaved changes after saving");
  await cmd("2D", "LINE", "0,0", "77,77", "", "QSAVE");
  await until(async () => fs.statSync(file).size !== size, "saved again in the same file");
  check(JSON.parse(fs.readFileSync(file, "utf8")).features.length > 0 && fs.readdirSync(out).filter((f) => f.endsWith(".cadrun")).length === 1, "drawing saved, and saved again in its own place");
  await stop(app);
  const fresh = async (what) => { await app.page.waitForSelector("[data-testid=start-modal]"); await sleep(2500); check(!(await text(app.page)).includes("Kutu1"), `${what}: the start screen, no old drawing`); };
  const leftover = () => app.page.$$eval("[data-testid=left-row]", (l) => l.length);
  app = await start();
  await fresh("after a restart");
  check((await leftover()) === 0, "nothing to recover after saving");
  check((await text(app.page)).includes(path.basename(file)), "the saved file is in the list of recent files");
  await app.page.screenshot({ path: path.join(out, "restart.png") });
  await app.page.click("[data-testid=start-recent] button");
  await until(async () => (await text(app.page)).includes("Kutu1"), "recent file opened");
  check(true, "the saved file opens from the start screen");
  const line = async () => { for (const l of ["2D", "LINE", "0,0", "33,44", ""]) { await app.page.click("[data-testid=cmd-input]"); await app.page.keyboard.type(l); await app.page.keyboard.press("Enter"); await sleep(250); } await sleep(1500); };
  await line();
  await stop(app, "ask-drop");
  app = await start();
  await fresh("after closing without saving");
  check((await leftover()) === 0, "work thrown away on purpose does not come back");
  // a crash: the work is offered, not opened
  await app.page.click("[data-testid=start-flat]"); await line();
  app.browser.disconnect().catch(() => {}); execFileSync("taskkill", ["/F", "/T", "/PID", String(app.proc.pid)], { stdio: "inherit" }); await sleep(2000);
  app = await start();
  await until(async () => (await leftover()) === 1, "unsaved work offered after a crash", 15000);
  await app.page.screenshot({ path: path.join(out, "crash.png") });
  await app.page.click("[data-testid=left-open]");
  await until(async () => (await text(app.page)).includes("kurtarıldı"), "work recovered");
  check(true, "work left by a crash is offered and recovered");
  await stop(app, "ask-save");
  const last = JSON.parse(fs.readFileSync(file, "utf8")); // the recovered drawing has the same name, and the test's "dialog" does not ask
  check(last.entities.length === 1 && !last.features.length, "saved from the question before closing");
  // closing time varies between runs, so close and open a few more times
  for (let i = 0; i < 3; i++) { app = await start(); await stop(app); }
  app = await start();
  await fresh("after quick restarts");
  // "open with": the file opens instead of the start screen
  await stop(app, (await app.page.$eval("[data-testid=doc-title]", (e) => e.textContent)).includes("*") ? "ask-drop" : undefined);
  app = await start(path.join(out, fs.readdirSync(out).find((f) => f.endsWith(".step"))));
  await until(async () => (await text(app.page)).includes("1 gövde"), "STEP file the program was started with");
  check(true, "a STEP file given at the start is opened");
  await stop(app, (await app.page.$eval("[data-testid=doc-title]", (e) => e.textContent)).includes("*") ? "ask-drop" : undefined);
  app = await start(path.join(out, fs.readdirSync(out).find((f) => f.endsWith(".pdf"))));
  await until(async () => /\.pdf açıldı/.test(await text(app.page)), "PDF file the program was started with");
  check(true, "a PDF given at the start is opened as a drawing");
  // a part whose name has letters that a web header cannot hold
  await stop(app, (await app.page.$eval("[data-testid=doc-title]", (e) => e.textContent)).includes("*") ? "ask-drop" : undefined);
  const part = path.join(out, "Şase ığİ.cadrun");
  fs.writeFileSync(part, JSON.stringify({ app: "CADRUN", version: 1, name: "Şase ığİ", entities: [], blocks: {}, features: [{ id: "b", type: "box", name: "Çene", params: { l: 60, w: 40, h: 20 }, suppressed: false }] }));
  app = await start(part);
  await until(async () => (await text(app.page)).includes("Şase ığİ.cadrun açıldı"), "part with a Turkish name");
  await app.page.click("[data-testid=cmd-input]"); await app.page.keyboard.type("STEP"); await app.page.keyboard.press("Enter");
  await until(async () => whole(path.join(out, "Şase_ığİ.step")), "STEP file with a Turkish name", 20000);
  check(true, "STEP saved under a Turkish name");
  const data = path.join(import.meta.dirname, "..", "backend", "tests", "data");
  for (const f of ["plaka.sldprt", "pim.prt"]) {
    await stop(app, (await app.page.$eval("[data-testid=doc-title]", (e) => e.textContent)).includes("*") ? "ask-drop" : undefined);
    app = await start(path.join(data, f));
    await until(async () => (await text(app.page)).includes(`${f.split(".")[0]} oluşturuldu`), `${f} the program was started with`);
    check(true, `${f} is opened`);
  }
} finally {
  app.proc.kill();
  await Promise.race([app.browser.disconnect(), sleep(3000)]);
}
process.exit(0);
