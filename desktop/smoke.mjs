// Drives the packaged program through its WebView: draw, build a solid, save files, restart, find the drawing again.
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
  const proc = spawn(exe, files, { env: { ...process.env, KADRANCAD_DEBUG_PORT: "9222", KADRANCAD_TEST_SAVE_DIR: out }, stdio: "inherit" });
  const browser = await until(() => puppeteer.connect({ browserURL: "http://127.0.0.1:9222", defaultViewport: null }), "program window", 120000);
  const page = await until(async () => (await browser.pages()).find((p) => p.url().startsWith("http://127.0.0.1")), "program page");
  await page.waitForSelector("[data-testid=cmd-input]", { timeout: 60000 });
  await until(() => page.evaluate(() => !!window.pywebview?.api?.save_file), "desktop bridge");
  console.log(`started in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return { proc, browser, page };
}
const text = (page) => page.evaluate(() => document.body.innerText);
// Closes the window as a user would (taskkill without /F sends WM_CLOSE). Closing the page over the debug port instead never returns.
async function stop({ proc, browser }) {
  const done = new Promise((r) => proc.once("exit", r));
  await browser.disconnect();
  execFileSync("taskkill", ["/PID", String(proc.pid)], { stdio: "inherit" });
  const t0 = Date.now();
  const closed = await Promise.race([done.then(() => true), sleep(20000)]);
  console.log(`closed in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  if (!closed) proc.kill();
  check(closed, "program ends when its window is closed");
  await sleep(1000);
}

let app = await start();
try {
  const { page } = app;
  const external = new Set();
  page.on("request", (r) => { const u = new URL(r.url()); if (u.protocol.startsWith("http") && u.hostname !== "127.0.0.1") external.add(u.host); });
  await page.reload();
  await page.waitForSelector("[data-testid=cmd-input]");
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
  const [chooser] = await Promise.all([page.waitForFileChooser({ timeout: 20000 }), cmd("IMPORT")]);
  await chooser.accept([path.join(out, dwg)]);
  await until(async () => /4 nesne/.test(await text(page)), "DWG read back");
  check(true, "a changed dimension, DWG saved and read back (4 objects)");
  await cmd("U");
  await cmd("BOX", "0,0,0", "60", "40", "20");
  await until(async () => (await text(page)).includes("48000 mm³"), "solid volume");
  check(true, "3D engine built a 60×40×20 box (48000 mm³)");
  await cmd("EXPORT3MF");
  await until(async () => fs.readdirSync(out).some((f) => f.endsWith(".3mf")), "3MF file");
  check(true, "3MF saved");
  await cmd("STEP");
  const step = await until(async () => fs.readdirSync(out).find((f) => f.endsWith(".step")), "STEP file");
  check(fs.readFileSync(path.join(out, step), "latin1").startsWith("ISO-10303-21"), "STEP saved");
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
  await page.click("[data-testid=drawing-create]");
  await until(async () => (await text(page)).includes('"Resim1" paftası hazır'), "drawing sheet");
  check(true, "a technical drawing of the solid on its own sheet");
  await sleep(1500);
  await page.screenshot({ path: path.join(out, "window.png") });
  await stop(app);
  app = await start();
  await until(async () => (await text(app.page)).includes("Kutu1"), "autosaved drawing after restart");
  check(true, "drawing is still there after a restart");
  // closing time varies between runs, so close and open a few more times
  for (let i = 0; i < 3; i++) { await stop(app); app = await start(); }
  await until(async () => (await text(app.page)).includes("Kutu1"), "autosaved drawing after quick restarts");
  check(true, "drawing is still there after quick restarts");
  // "open with": the file opens beside the drawing that was left there
  await stop(app);
  app = await start(path.join(out, fs.readdirSync(out).find((f) => f.endsWith(".step"))));
  await until(async () => /öbür sekmede/.test(await text(app.page)) && (await text(app.page)).includes("48000 mm³"), "STEP file the program was started with");
  check(true, "a STEP file given at the start is opened");
  await stop(app);
  app = await start(path.join(out, fs.readdirSync(out).find((f) => f.endsWith(".pdf"))));
  await until(async () => /\.pdf açıldı/.test(await text(app.page)), "PDF file the program was started with");
  check(true, "a PDF given at the start is opened as a drawing");
  const data = path.join(import.meta.dirname, "..", "backend", "tests", "data");
  for (const f of ["plaka.sldprt", "pim.prt"]) {
    await stop(app);
    app = await start(path.join(data, f));
    await until(async () => (await text(app.page)).includes(`${f.split(".")[0]} oluşturuldu`), `${f} the program was started with`);
    check(true, `${f} is opened`);
  }
} finally {
  app.proc.kill();
  await Promise.race([app.browser.disconnect(), sleep(3000)]);
}
process.exit(0);
