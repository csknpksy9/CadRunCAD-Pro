import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import puppeteer from "puppeteer-core";
const exe = process.argv[2], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 60000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(300)) { const v = await f().catch(() => null); if (v) return v; } return null; };
const PS = `
Add-Type -AssemblyName System.Windows.Forms
Add-Type @"
using System; using System.Text; using System.Runtime.InteropServices;
public class Dlg {
  public delegate bool Each(IntPtr h, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumWindows(Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool EnumChildWindows(IntPtr p, Each f, IntPtr l);
  [DllImport("user32.dll")] static extern bool IsWindowVisible(IntPtr h);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetClassName(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern int GetWindowText(IntPtr h, StringBuilder s, int n);
  [DllImport("user32.dll")] static extern IntPtr GetDlgItem(IntPtr h, int id);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, string l);
  [DllImport("user32.dll", CharSet = CharSet.Unicode)] static extern IntPtr SendMessage(IntPtr h, uint m, IntPtr w, StringBuilder l);
  [DllImport("user32.dll")] static extern bool PostMessage(IntPtr h, uint m, IntPtr w, IntPtr l);
  static string Cls(IntPtr h) { var s = new StringBuilder(64); GetClassName(h, s, 64); return s.ToString(); }
  static IntPtr Box(IntPtr h) { IntPtr e = IntPtr.Zero; EnumChildWindows(h, (c, l) => { if (Cls(c) == "Edit" && IsWindowVisible(c) && e == IntPtr.Zero) e = c; return true; }, IntPtr.Zero); return e; }
  public static IntPtr Find() { IntPtr got = IntPtr.Zero; EnumWindows((h, l) => { if (Cls(h) == "#32770" && IsWindowVisible(h)) got = h; return got == IntPtr.Zero; }, IntPtr.Zero); return got; }
  public static string Say(IntPtr h) { var a = new StringBuilder(200); GetWindowText(h, a, 200); var b = new StringBuilder(300); var e = Box(h); if (e != IntPtr.Zero) SendMessage(e, 0x000D, (IntPtr)300, b); return a + " | " + b; }
  [DllImport("user32.dll")] public static extern bool SetForegroundWindow(IntPtr h);
}
"@
$end = (Get-Date).AddSeconds(15); $seen = 0
while ((Get-Date) -lt $end) { $h = [Dlg]::Find(); if ($h -ne [IntPtr]::Zero) { Start-Sleep -Milliseconds 700; Write-Output ("pencere: " + [Dlg]::Say($h)); [Dlg]::SetForegroundWindow($h) | Out-Null; Start-Sleep -Milliseconds 200; if ($seen) { [Windows.Forms.SendKeys]::SendWait("%y") } else { Set-Clipboard $env:DIALOG_FILE; [Windows.Forms.SendKeys]::SendWait("%n^a^v"); Start-Sleep -Milliseconds 300; Write-Output ("yazilan: " + [Dlg]::Say($h)); [Windows.Forms.SendKeys]::SendWait("{ENTER}") }; $seen++; if ($seen -gt 4) { break }; $end = (Get-Date).AddSeconds(4); Start-Sleep -Milliseconds 900 }; Start-Sleep -Milliseconds 200 }
Write-Output "pencere sayisi $seen"`;
const answer = (file) => new Promise((res) => { const p = spawn("pwsh", ["-NoProfile", "-EncodedCommand", Buffer.from(PS, "utf16le").toString("base64")], { env: { ...process.env, DIALOG_FILE: file }, stdio: ["ignore", "inherit", "inherit"] }); p.once("exit", res); });
// a bar with a pocket whose edge is a row of touching arcs
const line = (id, p1, p2) => ({ id, type: "line", layer: "0", color: "BYLAYER", p1, p2 }), seg = (p1, p2) => ({ t: "line", p1, p2 });
const arcs = Array.from({ length: 10 }, (_, i) => ({ id: `a${i}`, type: "arc", layer: "0", color: "BYLAYER", c: [-20, 10 + 6 * i], r: 3, a0: 1.5 * Math.PI, a1: Math.PI / 2 }));
const bar = { app: "CADRUN", version: 1, name: "DENEME CENE", entities: [], blocks: {}, features: [
  { id: "bar", type: "extrude", name: "Extrude1", params: { h: 80, z: 0, taper: 0, symmetric: 0, op: "add", profiles: [{ kind: "path", segs: [seg([30, 30], [0, 30]), seg([0, 30], [0, 0]), seg([0, 0], [30, 0]), seg([30, 0], [30, 30])] }] }, suppressed: false },
  { id: "sk", type: "sketch", name: "Taslak1", params: { plane: { f: "bar/x1", i: 0, n: 1, p: [15, 30, 40] }, ents: [...arcs, line("l1", [-20, 67], [-5, 67]), line("l2", [-5, 67], [-5, 7]), line("l3", [-5, 7], [-20, 7])] }, suppressed: false },
  { id: "cut", type: "extrude", name: "Kesme1", params: { sketch: "sk", op: "cut", end: "blind", h: 5, flip: 0 }, suppressed: false }] };
const barFile = path.join(os.tmpdir(), "DENEME CENE.cadrun"); fs.writeFileSync(barFile, JSON.stringify(bar)); if (process.argv[3]) process.exit(0);
const desk = execFileSync("pwsh", ["-NoProfile", "-c", "[Environment]::GetFolderPath('Desktop')"]).toString().trim();
async function round(label, env) {
  console.log(`\n===== ${label}`);
  const proc = spawn(exe, [barFile], { env: { ...process.env, CADRUN_DEBUG_PORT: "9222", ...env }, stdio: "inherit" });
  const b = await until(() => puppeteer.connect({ browserURL: "http://127.0.0.1:9222", defaultViewport: null }), 120000);
  const page = await until(async () => (await b.pages()).find((p) => p.url().startsWith("http://127.0.0.1")));
  await page.waitForSelector("[data-testid=cmd-input]"); await until(() => page.evaluate(() => !!window.pywebview?.api?.save_file)); await sleep(3000);
  const cmd = async (...L) => { for (const l of L) { await page.click("[data-testid=cmd-input]"); await page.keyboard.type(l); await page.keyboard.press("Enter"); await sleep(300); } };
  const tail = async () => (await page.evaluate(() => document.body.innerText)).split("\n").filter((x) => /kaydedil|hata|STEP|iptal|yazılam/i.test(x)).slice(-4);
  console.log((await page.evaluate(() => document.body.innerText)).split("\n").filter((x) => /DENEME|Kesme|mm³/.test(x)));
  for (const f of [path.join(desk, "TUTUCU_CENE.step"), path.join(desk, "TUTUCU_CENE.step"), path.join(desk, "TUTUCU ÇENE ŞĞİ"), "yalin.step"]) {
    const before = Date.now(); console.log("--", f);
    await Promise.all([answer(f), cmd("STEP")]); await sleep(1500);
    console.log(await tail());
    for (const d of [desk, path.dirname(exe), os.homedir(), path.join(os.homedir(), "Documents"), path.join(os.homedir(), "Downloads")]) if (fs.existsSync(d)) for (const n of fs.readdirSync(d)) if (/step|tmp|TUTUCU|yalin/i.test(n)) { const s = fs.statSync(path.join(d, n)); if (s.isFile()) console.log(d, n, s.size, "bayt", s.mtimeMs > before - 1000 ? "yeni" : "eski", fs.readFileSync(path.join(d, n), "latin1").slice(-20).trim()); }
  }
  proc.kill(); await Promise.race([b.disconnect(), sleep(1000)]); await sleep(2500);
}
await round("olağan", {});
const odd = path.join(os.tmpdir(), "Çağrı ŞĞİ"); fs.mkdirSync(odd, { recursive: true });
await round("Türkçe harfli geçici klasör", { TEMP: odd, TMP: odd });
process.exit(0);
