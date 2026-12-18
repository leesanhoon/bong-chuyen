const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHS });
  const pg = await b.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await pg.goto(process.argv[2] + '?manual=1&scene=play&seed=3&touch=1'); await pg.waitForTimeout(1000);
  const r = await pg.evaluate(() => { game.autoplay = true; const t0 = performance.now(); for (let i = 0; i < 3600; i++) game.step(1, false); const up = (performance.now() - t0) / 3600; game.step(1, true); return { updateMs: +up.toFixed(3), gl: GFX3.info() }; });
  console.log(JSON.stringify(r)); await b.close();
})();
