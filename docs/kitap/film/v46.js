const { film } = require('./lib');
film('v46', async (h) => { const { t, S, say, p } = h; const T = async () => console.log('>>', (await p.evaluate(() => document.querySelector('[data-testid=cam-op-props]').innerText.replace(/\n/g, ' '))).slice(-330), JSON.stringify(await p.locator('[data-testid^=cam-op-aps-]').evaluateAll((a) => a.map((e) => e.dataset.testid + '=' + (e.value || '')))));
  const calm = async () => { await S(700); await h.idle(); await h.wait(async () => !await p.$('[data-testid=cam-busy]') && !await p.$('[data-testid=cam-step-stop]'), 90000); await S(500); };
  await h.load('govde.cadrun'); await h.id('area-cam'); await h.iso(3); await t('CAMMACHINE'); await S(900); await h.on('[data-testid=cammachine-modal] >> text=3 eksen freze'); await h.on('[data-testid=cammachine-modal] >> text=Tamam'); await S(400); await t('CAMSETUP', ''); await h.idle(); await S(700); await h.rec(); await S(600);
  await say('İşlem Planı: kutuda adım ve geçen süre, istersen Durdur'); await t('CAMPLAN'); await p.waitForSelector('[data-testid=cam-step-stop]'); await S(1200); await h.shot('46-adim'); await calm(); await S(3500); await calm();
  await say('Kaba boşaltmayı seç: paso değerinin yanında − ve + var'); await h.id('cam-op-row-1'); await S(900); await T();
  await say('Her pasoyu ayrı ver: liste açılır'); await h.id('cam-op-aps-on'); await calm(); await T();
  await say('Paso ekle: 8, sonra 3 ve 1 mm'); for (const v of ['3', '1']) { await h.id('cam-op-aps-add'); await S(600); const f = p.locator('input[data-testid^=cam-op-aps-]').last(); await f.fill(v); await f.press('Enter'); await calm(); await T(); }
  await p.locator('[data-testid=cam-op-aps-add]').scrollIntoViewIfNeeded(); await S(900); await T(); await h.shot('46-liste'); await h.box('46-kutu', '[data-testid=cam-op-props]');
  await say('Takım yolu yeni derinliklere göre kendiliğinden yenilendi'); await S(1800); console.log(await h.log(6));
});
