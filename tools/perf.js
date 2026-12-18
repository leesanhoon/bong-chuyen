const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHS });
  for (const [w,h,q] of [[1920,1080,''],[640,360,''],[640,360,'&render=cheap']]) {
    const pg = await b.newPage({ viewport: { width: w, height: h } });
    await pg.goto(process.argv[2] + '?scene=play&seed=3' + q); await pg.waitForTimeout(1500);
    const r = await pg.evaluate(() => new Promise(res => { let n = 0, t0 = performance.now(), s0 = game.sim.t; (function f() { if (++n < 60) requestAnimationFrame(f); else res({ fps: +(60000 / (performance.now() - t0)).toFixed(1), simPerSec: +((game.sim.t - s0) / ((performance.now() - t0) / 1000)).toFixed(2) }); })(); }));
    console.log(w, h, q, JSON.stringify(r)); await pg.close();
  }
  await b.close();
})();
