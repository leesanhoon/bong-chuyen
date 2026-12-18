// node tools/shots.js <baseUrl> <outDir> [w h]
const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const base = process.argv[2], out = process.argv[3], w = +(process.argv[4] || 1920), h = +(process.argv[5] || 1080), tag = w + 'x' + h;
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHS });
  const errs = [];
  const pg = await b.newPage({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: w < h, isMobile: w < h });
  pg.on('pageerror', e => errs.push(e.message)); pg.on('console', m => { if (m.type() === 'error') errs.push(m.text()); });
  await pg.goto(base + '?manual=1' + (w < h ? '&touch=1' : ''), { timeout: 90000 }); await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(() => game.step(200, true)); await pg.screenshot({ path: out + '/title-' + tag + '.png', timeout: 180000 });
  await pg.goto(base + '?manual=1&scene=play&seed=5' + (w < h ? '&touch=1' : ''), { timeout: 90000 }); await pg.evaluate(() => document.fonts.ready);
  await pg.evaluate(() => game.step(40, true)); await pg.screenshot({ path: out + '/serve-' + tag + '.png', timeout: 180000 });
  game_shots: {
    // tự chơi, chụp khi bóng đang ở sân mình (vòng tròn) và khi chuẩn bị đập
    const want = ['dig', 'spike', 'block'];
    for (const k of want) {
      const r = await pg.evaluate((k) => {
        game.autoplay = true; const ap = GFX3.project(2.6, 0, -6.2); game.mouse = { x: ap.x, y: ap.y };
        for (let i = 0; i < 60 * 90; i++) {
          game.step(1, i % 6 === 0);
          const s = game.sim, pl = s.plan;
          if (!pl || s.phase !== 'rally') continue;
          if (k === 'dig' && pl.team === 0 && pl.kind === 'dig' && pl.tc - s.t < 0.45 && pl.tc - s.t > 0.3) break;
          if (k === 'spike' && pl.team === 0 && pl.kind === 'spike' && s.pl(0, pl.idx).air && s.ball.y > 2.6 && s.ball.vy < 0) break;
          if (k === 'block' && pl.team === 1 && pl.kind === 'spike' && s.pl(1, pl.idx).air && s.ball.y > 2.8 && s.ball.vy < 0) break;
        }
        game.step(1, true); return game.sim.score.join('-');
      }, k);
      console.log(k, r);
      await pg.screenshot({ path: out + '/' + k + '-' + tag + '.png', timeout: 180000 });
    }
  }
  const r2 = await pg.evaluate(() => { for (let i = 0; i < 60 * 600 && game.scene === 'play'; i++) game.step(1, false); game.step(80, true); return { scene: game.scene, score: game.sim.setScores, info: GFX3.info() }; });
  console.log('end', JSON.stringify(r2));
  await pg.screenshot({ path: out + '/over-' + tag + '.png', timeout: 180000 });
  console.log('errors', JSON.stringify(errs));
  await b.close();
})();
