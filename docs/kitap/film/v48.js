const { film } = require('./lib'), { die } = require('./die');
film('v48', async (h) => { const { t, S, say, p } = h;
  await h.load('ubraket.cadrun'); await h.iso(3); await h.id('ribbon-tab-kalip'); await die(h, null, 'DIEBEND', 'x48k', null); await h.rec(); await S(500);
  await say('Açık montaj: bükme kalıbı. Parça Resimleri düğmesi'); await t('PARTDRAWINGS'); await p.waitForSelector('[data-testid=partdraw-start]'); await S(1500); await h.box('48-liste'); console.log((await p.innerText('[role=dialog]')).replace(/\n+/g, ' | ').slice(0, 1500));
  await say('Aynı parça bir kez çizilir. Standart parçalar seçili değildir'); await S(1500);
  await say('Başlat: her parçaya ayrı, ölçülü pafta'); const a = Date.now(); await h.id('partdraw-start'); await h.wait(async () => !/Durdur/.test(await p.evaluate(() => document.querySelector('[role=dialog]')?.innerText || '')), 200000); await S(1500); await h.box('48-bitti'); await S(1200);
  await say('Paftaları aç: her parçanın sekmesi altta durur'); await h.id('partdraw-open'); await S(2500); await h.idle(); await S(1500); await t('ZE'); await S(900); console.log(await h.log(3), (await p.evaluate(() => [...document.querySelectorAll('[data-testid^=layout-tab],[data-testid*=layout]')].map((e) => e.innerText).join('|'))).slice(0, 400)); await h.shot('48-pafta'); await S(1200);
});
