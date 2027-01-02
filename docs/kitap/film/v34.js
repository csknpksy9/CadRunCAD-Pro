const { film } = require('./lib');
film('v34', async (h) => { const { t, S, esc, say, p } = h;
  await h.load('govde2.cadrun'); await h.id('area-cam'); await t('CAMMACHINE'); await S(600); await h.on('[data-testid=cammachine-modal] >> text=3 eksen freze'); await h.on('[data-testid=cammachine-modal] >> text=Tamam'); await h.iso(3); await h.rec();
  await say('Bu gövdenin altında da bir yuva var: tek bağlamada bitmez'); await h.turn(0, -300); await S(900); await h.iso(3);
  await say('Seçimi kendin yapmak için ikinci bağlama kutusunu kapat'); await t('CAMSETUP', ''); await h.idle(); await h.id('cam-auto-second'); await S(900); await h.shot('34-kutu'); await say('Birinci bağlama ve işlem planı'); await h.plan(); await S(800); await h.idle(); console.log(await h.log(3));
  await say('CAMSECOND: hangi yüzeylere ulaşılamıyor, parça nasıl tutulur?'); await t('CAMSECOND'); await p.waitForSelector('[data-testid=camsecond-modal]', { timeout: 100000 }); await S(1500); await h.box('34-secenek', '[data-testid=camsecond-modal]'); await S(1200);
  const soft = p.locator('[data-testid=hold-soft]:not([disabled])'); console.log('soft', await soft.count());
  if (await soft.count()) { await say('Biçimli yumuşak çene seç, kalan işlemler planlansın'); await h.id('hold-soft'); await S(900); const b = p.locator('[data-testid=camsecond-build]'); if (await b.count() && await b.isChecked()) await h.id('camsecond-build'); }
  await h.id('camsecond-ok'); await S(1500); await h.idle(); await h.saw(/değmiyor|çarpıyor/, 100000); console.log(await h.log(6)); await S(900); await h.shot('34-plan');
  await say('Simülasyon öncekinin bıraktığı parçayla başlar'); await t('CAMSIM'); await S(7000); await h.shot('34-sim'); await S(1500); await esc();
  await say('CAMFIXTURE: çenelerin kalıbı parçanın biçiminden çizilir'); await t('CAMFIXTURE'); await S(3000); await h.shot('34-kalip0'); await h.id('mach-build').catch((e) => console.log('nobuild')); await S(2500); await h.idle(); await h.iso(3); console.log(await h.log(4)); await S(900); await h.shot('34-kalip'); await h.turn(160, 40); await S(900);
});
