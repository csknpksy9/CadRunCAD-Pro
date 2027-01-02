// Records the program while it is used: stills for the book and a captioned film. One script per chapter.
const { chromium } = require('playwright'), fs = require('fs'), { execFileSync } = require('child_process');
const NAMES = {"govde": "Gövde", "pim": "Pim", "mil": "Mil", "kutu": "Kutu", "huni": "Huni", "kapak": "Kapak", "plaka": "Plaka", "kol": "Kol"};
const ROOT = __dirname, W = 1440, H = 810;
exports.D = `${ROOT}/dosya/`;
exports.film = async (name, body, o = {}) => {
  const b = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--force-color-profile=srgb'] });
  const c = await b.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1.4, locale: 'tr-TR', timezoneId: 'Europe/Istanbul', acceptDownloads: true });
  const p = await c.newPage(), S = (ms) => p.waitForTimeout(ms), dir = `${ROOT}/raw/${name}`, frames = [], caps = [], fast = [];
  p.on('pageerror', (e) => console.log('PAGEERR', e.message.slice(0, 200)));
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  await c.addInitScript(() => { addEventListener('DOMContentLoaded', () => {
    const m = document.createElement('div'); m.id = 'mk-cur'; m.style.cssText = 'position:fixed;left:0;top:0;z-index:2147483647;pointer-events:none;width:26px;height:26px;transform:translate(-99px,-99px)';
    m.innerHTML = '<svg width="26" height="26" viewBox="0 0 26 26"><path d="M3 2l17 9-7.5 2L8 21z" fill="#fff" stroke="#000" stroke-width="1.6"/></svg>'; document.documentElement.appendChild(m);
    addEventListener('mousemove', (e) => { m.style.transform = `translate(${e.clientX - 3}px,${e.clientY - 2}px)`; }, true);
    addEventListener('mousedown', (e) => { const r = document.createElement('div'); r.className = 'mk-rip'; r.style.cssText = `position:fixed;left:${e.clientX - 17}px;top:${e.clientY - 17}px;width:34px;height:34px;border:3px solid #FFD60A;border-radius:50%;z-index:2147483646;pointer-events:none`; document.documentElement.appendChild(r); setTimeout(() => r.remove(), 450); }, true);
  }); });
  await p.goto('http://localhost:8001/', { timeout: 120000 }); await p.waitForSelector('[data-testid=cmd-input]'); await S(600);
  const now = () => Date.now() / 1000, cdp = await c.newCDPSession(p);
  let off = null, n = 0, on = false;
  cdp.on('Page.screencastFrame', ({ data, metadata, sessionId }) => { cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => {}); if (!on) return; const f = `${dir}/${String(n++).padStart(5, '0')}.jpg`; fs.writeFileSync(f, Buffer.from(data, 'base64')); frames.push([metadata.timestamp, f]); });
  const cur = [700, 400];
  const go = async (x, y) => { const d = Math.hypot(x - cur[0], y - cur[1]), k = Math.max(2, Math.min(14, Math.round(d / 40))); await p.mouse.move(x, y, { steps: k }); cur[0] = x; cur[1] = y; await S(90); };
  const center = async (s) => { const l = p.locator(s).first(); await l.scrollIntoViewIfNeeded({ timeout: 6000 }); const r = await l.boundingBox(); return [r.x + r.width / 2, r.y + r.height / 2]; };
  const h = { b, p, S, go, cur,
    rec: async () => { on = true; await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 88, maxWidth: 1280, maxHeight: 720 }); await S(200); },
    say: async (t) => { caps.push([now(), t]); await S(250); },
    click: async (x, y, mod) => { await go(x, y); if (mod) await p.keyboard.down(mod); await p.mouse.click(x, y); if (mod) await p.keyboard.up(mod); await S(300); },
    on: async (s) => { const [x, y] = await center(s); await h.click(x, y); },
    id: (s) => h.on(`[data-testid="${s}"]`),
    btn: (t, w = '') => h.on(`${w} button:has-text("${t}")`),
    cmd: async (...L) => { for (const l of L) { await p.click('[data-testid=cmd-input]'); if (l !== '') await p.keyboard.type(String(l), { delay: 35 }); await S(120); await p.keyboard.press('Enter'); await S(300); } },
    log: async (k = 4) => (await p.evaluate(() => document.querySelector('[data-testid=command-line]')?.innerText || '')).split('\n').filter(Boolean).slice(-k).join(' | ').slice(-420),
    t: async (...L) => { await h.cmd(...L); console.log(`[${name}]`, L.join(' ; ').slice(0, 90), '=>', (await h.log(3)).slice(-240)); },
    esc: async () => { await p.keyboard.press('Escape'); await S(150); },
    // waits for the engine; that time is squeezed in the film
    idle: async (ms = 240000) => { const a = now(); await S(500); for (const e = Date.now() + ms; Date.now() < e; await S(250)) if (!await p.$('[data-testid=status-building]')) break; await S(350); fast.push([a + 0.3, now()]); },
    wait: async (f, ms = 240000) => { const a = now(); let ok = false; for (const e = Date.now() + ms; Date.now() < e; await S(300)) if ((ok = await f())) break; fast.push([a + 0.3, now()]); if (!ok) console.log(`[${name}] TIMEOUT`, String(f).slice(0, 80)); await S(300); return ok; },
    saw: (re, ms) => h.wait(async () => re.test(await h.log(6)), ms),
    see: (s, ms) => h.wait(async () => await p.locator(s).first().isVisible().catch(() => false), ms),
    clean: async (f) => { await p.addStyleTag({ content: '#mk-cur,.mk-rip{visibility:hidden}' }).then(async (st) => { await f(); await st.evaluate((e) => e.remove()); }); },
    shot: async (k, clip) => { if (o.noshot) return; await h.clean(() => p.screenshot({ path: `${ROOT}/img/${k}.jpg`, type: 'jpeg', quality: 88, ...(clip ? { clip } : {}) })); console.log(`[${name}] shot`, k); },
    box: async (k, s = '[role=dialog]', pad = 8) => { const r = await p.locator(s).first().boundingBox(); const x = Math.max(0, r.x - pad), y = Math.max(0, r.y - pad); await h.shot(k, { x, y, width: Math.min(W - x, r.width + 2 * pad), height: Math.min(H - y, r.height + 2 * pad) }); },
    marks: async (L) => p.evaluate((L) => L.forEach(([x, y], i) => { const d = document.createElement('div'); d.className = 'mk'; d.textContent = i + 1; d.style.cssText = `position:fixed;left:${x - 13}px;top:${y - 13}px;width:26px;height:26px;border-radius:50%;background:#FF2D55;color:#fff;font:700 15px/26px sans-serif;text-align:center;z-index:99999;box-shadow:0 0 0 2px #fff`; document.body.appendChild(d); }), L),
    unmark: () => p.evaluate(() => document.querySelectorAll('.mk').forEach((e) => e.remove())),
    // 2D: drawing coordinates to the screen
    cal: async () => { const co = async (x, y) => { await p.mouse.move(x, y); await S(150); return (await p.textContent('[data-testid=status-coords]')).split(',').map((v) => parseFloat(v)); }, a = await co(301, 303), z = await co(903, 603); h.m = { k: (z[0] - a[0]) / 602, ky: (z[1] - a[1]) / 300, x: a[0], y: a[1] }; },
    sc: (x, y) => [301 + (x - h.m.x) / h.m.k, 303 + (y - h.m.y) / h.m.ky],
    at: async (x, y, mod) => h.click(...h.sc(x, y), mod),
    fit: async () => { await h.cmd('ZE'); await S(300); await h.cal(); },
    // 3D: the screen place of a model point, through the camera of the view
    xyz: (x, y, z) => p.evaluate(([x, y, z]) => { const [c, r] = window.__cam, v = c.position.clone().set(x, y, z).project(c), b = r.domElement.getBoundingClientRect(); return [b.left + (v.x + 1) / 2 * b.width, b.top + (1 - v.y) / 2 * b.height]; }, [x, y, z]),
    pick: async (x, y, z, mod) => h.click(...await h.xyz(x, y, z), mod),
    save: async (f) => { const [d] = await Promise.all([p.waitForEvent('download'), h.cmd('SAVEAS')]); await d.saveAs(exports.D + f); const j = JSON.parse(fs.readFileSync(exports.D + f, 'utf8')); j.name = NAMES[f.split('.')[0]] || j.name; fs.writeFileSync(exports.D + f, JSON.stringify(j)); console.log(`[${name}] saved`, f); },
    load: async (f) => { if (!await p.$('[data-testid=start-open]')) { const [x] = await Promise.all([p.waitForEvent('filechooser'), h.cmd('OPEN')]); await x.setFiles(exports.D + f); } else { const [x] = await Promise.all([p.waitForEvent('filechooser'), h.id('start-open')]); await x.setFiles(exports.D + f); } await S(1200); await h.idle(); },
    drag: async (x0, y0, x1, y1, o = {}) => { await go(x0, y0); await p.mouse.down(o); for (let i = 1; i <= 18; i++) { await p.mouse.move(x0 + (x1 - x0) * i / 18, y0 + (y1 - y0) * i / 18); await S(35); } await p.mouse.up(o); cur[0] = x1; cur[1] = y1; await S(300); },
    turn: (dx, dy) => h.drag(250, 560, 250 + dx, 560 + dy),
    zoom: async (k, x = 560, y = 430) => { await go(x, y); for (let i = 0; i < Math.abs(k); i++) { await p.mouse.wheel(0, k > 0 ? -120 : 120); await S(140); } await S(400); },
    iso: async (k = 3) => { await h.cmd('ISO', 'ZE'); await S(800); if (k) await h.zoom(k, 570, 440); },
    plan: async () => { await h.cmd('CAMPLAN'); await S(1500); let q = 0, t0 = Date.now(); while (q < 10 && Date.now() - t0 < 300000) { q = await p.$('[data-testid=cam-busy],[data-testid=cam-step-stop]') ? 0 : q + 1; await S(500); } await h.idle(); },
    text: () => p.evaluate(() => document.body.innerText),
    hold: async (ms) => S(ms),
  };
  let bad = null;
  try { await body(h); } catch (e) { bad = e; console.log(`[${name}] ERR`, e.message.slice(0, 500)); await p.screenshot({ path: `${ROOT}/raw/${name}-err.jpg`, type: 'jpeg' }).catch(() => {}); console.log((await h.log(6).catch(() => ''))); }
  const end = now(); on = false; await cdp.send('Page.stopScreencast').catch(() => {}); await b.close();
  fs.writeFileSync(`${dir}/cut.json`, JSON.stringify({ frames, caps, fast, end })); if (bad) process.exitCode = 1;
  return h;
};
