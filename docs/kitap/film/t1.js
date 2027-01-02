const { film } = require('./lib'), fs = require('fs');
film('t1', async (h) => { const { t, esc, S, p } = h; let o = '';
  const vals = () => p.evaluate(() => { const r = document.querySelector('[data-testid=cam-op-props],[data-testid=cam-setup-props]'); return [...r.children].map((e) => { const i = e.querySelector('input,select'), l = e.innerText.split('\n')[0]; return i ? `${l} = ${i.tagName === 'SELECT' ? i.selectedOptions[0]?.text + ' {' + [...i.options].map((x) => x.text).join(' | ') + '}' : i.type === 'checkbox' ? i.checked : i.value || '(' + i.placeholder + ')'}` : e.innerText.replace(/\n/g, ' '); }).join('\n'); });
  await h.load('mil.cadrun'); await h.id('area-cam'); await h.iso(3);
  await t('CAMMACHINE'); await S(900); await h.on('[data-testid=cammachine-modal] >> text=2 eksen torna'); await S(500); await h.box('25-tezgah', '[data-testid=cammachine-modal]'); o += await p.locator('[data-testid=cammachine-modal]').innerText(); await h.on('[data-testid=cammachine-modal] >> text=Tamam'); await S(400);
  await t('CAMTURN', ''); await h.idle(); o += '\n== SETUP\n' + await vals();
  await h.plan(); await S(3500); await h.idle(); o += '\n' + await h.log(8);
  for (let i = 0; i < 4; i++) { await h.id('cam-op-row-' + i); await S(700); o += `\n== OP ${i}\n` + await vals(); if (i === 1) await h.shot('25-kaba'); if (i === 1) { const r = await p.locator('[data-testid=cam-op-props]').boundingBox(); await h.shot('25-ayar', { x: r.x, y: r.y, width: r.width, height: Math.min(r.height, 810 - r.y) }); } }
  await t('CAMTHREAD'); await S(400); for (let i = 0; i < 8 && !/Komut:\s*$/.test(await h.log(1)); i++) { o += '\n? ' + await h.log(1); await h.cmd(''); } await h.idle(); await S(800); o += '\n== THREAD\n' + await vals();
  await esc(); await t('CAMPOST'); await S(2500); o += '\n== GCODE\n' + await p.evaluate(() => { const d = document.querySelector('[role=dialog]'); return d ? d.innerText + '\n' + [...d.querySelectorAll('textarea,pre')].map((e) => e.value || e.innerText).join('\n') : 'yok'; }); await h.shot('25-gkod');
  fs.writeFileSync('/tmp/t1.txt', o);
});
