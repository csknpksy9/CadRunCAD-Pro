const { film } = require('./lib');
film('v26', async (h) => { const { t, esc, S, say, p } = h;
  await h.load('mil.cadrun'); await h.id('area-cam'); await h.iso(3); await h.rec();
  await say('Çok görevli tezgah: Integrex tipi'); await t('CAMMACHINE'); await S(900); await h.shot('26-t0'); const b = p.locator('[data-testid=cammachine-modal] >> text=/Integrex|Çok görevli|çok işlevli/i').first(); console.log(await b.innerText().catch((e) => 'none')); await b.click().catch(() => {}); await S(500); await h.box('26-tezgah', '[data-testid=cammachine-modal]'); await h.on('[data-testid=cammachine-modal] >> text=Tamam'); await S(400);
  await say('Torna bağlaması ve işlem planı'); await t('CAMTURN', ''); await h.idle(); await h.plan(); await S(3000); await h.idle(); await h.wait(async () => !await p.$('[data-testid=cam-busy]'), 150000); await S(1500); console.log(await h.log(8));
  await say('CAMSUB: parçayı ikinci iş miline aktar'); await t('CAMSUB'); await S(3500); await h.idle(); console.log(await h.log(4)); await h.shot('26-aktar');
  await say('Simülasyon'); await t('CAMSIM'); await S(7000); await h.shot('26-sim');
});
