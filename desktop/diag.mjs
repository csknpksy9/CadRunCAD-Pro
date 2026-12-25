import { spawn, execFileSync } from "node:child_process";
import fs from "node:fs"; import path from "node:path"; import os from "node:os";
import puppeteer from "puppeteer-core";
const exe = process.argv[2], sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const until = async (f, ms = 60000) => { for (const e = Date.now() + ms; Date.now() < e; await sleep(300)) { const v = await f().catch(() => null); if (v) return v; } return null; };
const PS = `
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
  public static void Answer(IntPtr h, string file) { var e = Box(h); if (e != IntPtr.Zero && file != "") SendMessage(e, 0x000C, IntPtr.Zero, file); var ok = GetDlgItem(h, 1); if (ok == IntPtr.Zero) ok = GetDlgItem(h, 6); PostMessage(ok, 0x00F5, IntPtr.Zero, IntPtr.Zero); }
}
"@
$end = (Get-Date).AddSeconds(15); $seen = 0
while ((Get-Date) -lt $end) { $h = [Dlg]::Find(); if ($h -ne [IntPtr]::Zero) { Start-Sleep -Milliseconds 700; Write-Output ("pencere: " + [Dlg]::Say($h)); [Dlg]::Answer($h, $(if ($seen) { "" } else { $env:DIALOG_FILE })); $seen++; $end = (Get-Date).AddSeconds(4); Start-Sleep -Milliseconds 900 }; Start-Sleep -Milliseconds 200 }
Write-Output "pencere sayisi $seen"`;
const answer = (file) => new Promise((res) => { const p = spawn("pwsh", ["-NoProfile", "-EncodedCommand", Buffer.from(PS, "utf16le").toString("base64")], { env: { ...process.env, DIALOG_FILE: file }, stdio: ["ignore", "inherit", "inherit"] }); p.once("exit", res); });
const desk = execFileSync("pwsh", ["-NoProfile", "-c", "[Environment]::GetFolderPath('Desktop')"]).toString().trim();
async function round(label, env) {
  console.log(`\n===== ${label}`);
  const proc = spawn(exe, [], { env: { ...process.env, CADRUN_DEBUG_PORT: "9222", ...env }, stdio: "inherit" });
  const b = await until(() => puppeteer.connect({ browserURL: "http://127.0.0.1:9222", defaultViewport: null }), 120000);
  const page = await until(async () => (await b.pages()).find((p) => p.url().startsWith("http://127.0.0.1")));
  await page.waitForSelector("[data-testid=start-part]"); await until(() => page.evaluate(() => !!window.pywebview?.api?.save_file));
  await page.click("[data-testid=start-part]"); await sleep(500);
  const cmd = async (...L) => { for (const l of L) { await page.click("[data-testid=cmd-input]"); await page.keyboard.type(l); await page.keyboard.press("Enter"); await sleep(300); } };
  const tail = async () => (await page.evaluate(() => document.body.innerText)).split("\n").filter((x) => /kaydedil|hata|STEP|iptal|yazılam/i.test(x)).slice(-4);
  await cmd("BOX", "0,0,0", "60", "40", "20"); await until(async () => (await page.evaluate(() => document.body.innerText)).includes("48000"));
  for (const f of [path.join(desk, "TUTUCU_CENE.step"), path.join(desk, "TUTUCU_CENE.step"), path.join(desk, "TUTUCU ÇENE ŞĞİ"), "yalin.step"]) {
    const before = Date.now(); console.log("--", f);
    await Promise.all([answer(f), cmd("STEP")]); await sleep(1500);
    console.log(await tail());
    for (const d of [desk, path.dirname(exe), os.homedir(), path.join(os.homedir(), "Documents"), path.join(os.homedir(), "Downloads")]) if (fs.existsSync(d)) for (const n of fs.readdirSync(d)) if (/step|tmp|TUTUCU|yalin/i.test(n)) { const s = fs.statSync(path.join(d, n)); if (s.isFile() && s.mtimeMs > before - 1000) console.log(d, n, s.size, "bayt"); }
  }
  proc.kill(); await Promise.race([b.disconnect(), sleep(1000)]); await sleep(2500);
}
await round("olağan", {});
const odd = path.join(os.tmpdir(), "Çağrı ŞĞİ"); fs.mkdirSync(odd, { recursive: true });
await round("Türkçe harfli geçici klasör", { TEMP: odd, TMP: odd });
process.exit(0);
