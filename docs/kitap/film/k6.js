const { film } = require('./lib');
film('k6', async (h) => { const { t, S, p } = h;
  await h.load('kap.cadrun'); await h.iso(3);
  await t('DIEBOXOPEN'); await p.waitForSelector('[data-testid=machine-modal]'); await S(2500); console.log((await p.innerText('[data-testid=machine-modal]')).replace(/\n+/g, ' | ').split('Kap').slice(-4).join('Kap').slice(0, 3500)); console.log((await p.locator('[data-testid=machine-modal] input').evaluateAll((L) => L.map((e) => e.value))).join('|')); await h.box('k6-hesap', '[data-testid=machine-modal]');
  await h.id('mach-build'); await S(1500); await h.idle(); await h.wait(async () => !await p.$('[data-testid=machine-modal]'), 200000); await S(1500); await h.idle(); await h.iso(3); await S(900); await h.shot('k6-kalip'); console.log(await h.log(5));
});
