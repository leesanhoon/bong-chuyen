// node tools/mp-debug.js <base> — B giữ D, đo vị trí ô của B theo thời gian (ở cả A và B) + số lần gửi
const { chromium } = require(process.env.PW || 'playwright-core');
const base = process.argv[2];
(async () => {
  const exe = require('fs').readdirSync(process.env.HOME + '/.cache/ms-playwright').find(d => d.startsWith('chromium-'));
  const b = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/' + exe + '/chrome-linux64/chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  async function mk() { const c = await b.newContext({ viewport: { width: 1280, height: 720 } }); const p = await c.newPage(); p.setDefaultTimeout(120000); return p; }
  const A = await mk(), B = await mk();
  await A.goto(base, { timeout: 120000 }); await A.fill('#nm', 'Ninh'); await A.click('[data-a=create]');
  await A.waitForSelector('.lobby h3 b'); const code = await A.textContent('.lobby h3 b');
  await A.click('[data-set=n][data-v="2"]'); await A.waitForTimeout(300);
  await B.goto(base + '?p=' + code, { timeout: 120000, waitUntil: 'domcontentloaded' }); await B.fill('#nm', 'Hoon'); await B.click('[data-a=join]');
  await B.waitForSelector('.lobby .slot'); await B.click('[data-slot="3"]'); await A.waitForTimeout(500);
  await A.click('[data-a=start]'); await B.waitForFunction(() => game.scene === 'play');
  await B.evaluate(() => { window._sent = 0; const o = game.net.ws.send.bind(game.net.ws); game.net.ws.send = (d) => { window._sent++; window._last = d; o(d); }; window._fr = 0; (function f() { window._fr++; requestAnimationFrame(f); })(); });
  const me = await B.evaluate(() => game.me);
  await B.keyboard.down('KeyD');
  for (let i = 0; i < 6; i++) {
    await B.waitForTimeout(500);
    const r = await B.evaluate((me) => ({ x: game.sim.players[me].x.toFixed(2), ph: game.sim.phase, keys: JSON.stringify(game.keys), sent: window._sent, fr: window._fr, last: window._last }), me);
    const ax = await A.evaluate((me) => game.sim.players[me].x.toFixed(2), me);
    console.log(JSON.stringify(r), 'A thấy x=', ax);
  }
  await B.keyboard.up('KeyD');
  await b.close();
})();
