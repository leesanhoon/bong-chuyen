// node tools/live-check.js <url>  — mở trang bình thường, bấm Vào trận, chơi bằng phím vài giây
const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'].concat(process.env.MAP ? ['--host-resolver-rules=' + process.env.MAP] : []), executablePath: process.env.CHS });
  const pg = await b.newPage({ viewport: { width: 1920, height: 1080 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto(process.argv[2], { timeout: 90000 }); await pg.waitForTimeout(1500);
  await pg.keyboard.press('Enter'); await pg.waitForTimeout(1500);
  const s0 = await pg.evaluate(() => ({ scene: game.scene, phase: game.sim.phase }));
  await pg.keyboard.press('Space'); // tung bóng phát
  await pg.keyboard.down('ArrowLeft'); await pg.waitForTimeout(800); await pg.keyboard.up('ArrowLeft');
  await pg.waitForTimeout(3000);
  const s1 = await pg.evaluate(() => ({ scene: game.scene, phase: game.sim.phase, t: +game.sim.t.toFixed(1), score: game.sim.score, rally: game.sim.rally, fonts: [...document.fonts].filter(f => f.status === 'loaded').length }));
  await pg.screenshot({ path: process.argv[3] || 'live.png' });
  console.log(JSON.stringify({ s0, s1, errs })); await b.close();
})();
