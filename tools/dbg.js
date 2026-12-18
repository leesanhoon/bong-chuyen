const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader'], executablePath: process.env.CHS });
  const pg = await b.newPage({ viewport: { width: 1920, height: 1080 } }); const errs=[]; pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(process.argv[2] + '?manual=1&scene=play&seed=9');
  const r = await pg.evaluate(() => { const s = game.sim; game.step(5,false); const a = {phase:s.phase, st:s.serveTeam, held:s.ball.held, meter:s.meter}; game.press('Mouse0'); game.step(1,false); a.after={tossT:s.tossT, held:s.ball.held}; for(let i=0;i<60;i++)game.step(1,false); a.after2={phase:s.phase, ev:s.events.length}; return a; });
  console.log(JSON.stringify(r), errs); await b.close();
})();
