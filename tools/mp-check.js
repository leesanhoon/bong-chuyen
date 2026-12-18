// node tools/mp-check.js [baseUrl] — 2 trình duyệt thật: A tạo phòng, B vào bằng link, chọn ô khác đội, A bắt đầu.
// Kiểm: cả hai thấy cùng phòng, trạng thái về đều, mỗi người điều khiển đúng nhân vật của mình, chụp ảnh 1920x1080.
const { chromium } = require(process.env.PW || 'playwright-core');
const path = require('path');
const base = process.argv[2] || 'http://127.0.0.1:8190/';
const out = path.join(__dirname, '..', 'evidence');
(async () => {
  const exe = require('fs').readdirSync(process.env.HOME + '/.cache/ms-playwright').find(d => d.startsWith('chromium-'));
  const b = await chromium.launch({ executablePath: process.env.HOME + '/.cache/ms-playwright/' + exe + '/chrome-linux64/chrome', args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const errs = [];
  async function mk(name) {
    const c = await b.newContext({ viewport: { width: 1920, height: 1080 } }); const p = await c.newPage(); p.setDefaultTimeout(120000);
    p.on('pageerror', e => errs.push(name + ': ' + e.message)); p.on('console', m => { if (m.type() === 'error') errs.push(name + ': ' + m.text()); });
    return p;
  }
  const A = await mk('A'), B = await mk('B');
  await A.goto(base, { timeout: 120000 }); await A.fill('#nm', 'Ninh'); await A.click('[data-a=create]');
  await A.waitForSelector('.lobby h3 b'); const code = await A.textContent('.lobby h3 b');
  console.log('phòng', code);
  // chủ phòng: 2 người mỗi đội, tự chọn đội
  await A.click('[data-set=n][data-v="2"]'); await A.waitForTimeout(300);
  await B.goto(base + '?p=' + code, { timeout: 120000, waitUntil: 'domcontentloaded' }); await B.fill('#nm', 'Hoon'); await B.click('[data-a=join]');
  await B.waitForSelector('.lobby .slot'); await B.waitForTimeout(300);
  await B.click('[data-slot="3"]'); await A.waitForTimeout(500); // B sang đội Đỏ, ô 2 (Bên phải)
  const seenByA = await A.$$eval('.slot', els => els.map(e => e.textContent));
  console.log('A thấy ô:', seenByA.join(' | '));
  await A.screenshot({ path: out + '/mp-lobby.png' });
  await A.click('[data-a=start]');
  await A.waitForFunction(() => game.scene === 'play'); await B.waitForFunction(() => game.scene === 'play');
  const meA = await A.evaluate(() => game.me), meB = await B.evaluate(() => game.me);
  console.log('ô của A', meA, 'ô của B', meB);
  // B giữ phím D 1 giây: nhân vật B phải chạy, nhân vật A đứng (A không bấm gì)
  await A.waitForTimeout(800);
  const p0 = await B.evaluate(() => game.sim.players.map(p => [p.x, p.z]));
  await B.keyboard.down('KeyD'); await B.waitForTimeout(1000); await B.keyboard.up('KeyD'); await B.waitForTimeout(300);
  const p1 = await A.evaluate(() => game.sim.players.map(p => [p.x, p.z]));
  console.log('B dịch chuyển (thấy từ A):', (p1[meB][0] - p0[meB][0]).toFixed(2), 'm theo x');
  // chơi một lúc cho trận chạy: A bấm chuột liên tục ở giữa màn
  for (let i = 0; i < 20; i++) { await A.mouse.click(960, 700); await A.waitForTimeout(250); }
  const sA = await A.evaluate(() => [game.sim.score.join('-'), game.sim.phase, game.net.code]);
  const sB = await B.evaluate(() => [game.sim.score.join('-'), game.sim.phase, game.net.code]);
  console.log('A:', sA, 'B:', sB);
  await A.screenshot({ path: out + '/mp-A.png' }); await B.screenshot({ path: out + '/mp-B.png' });
  // B rớt mạng rồi vào lại: phải lấy lại đúng ô
  await B.evaluate(() => game.net.ws.close()); await B.waitForTimeout(2500);
  console.log('B sau khi nối lại: ô', await B.evaluate(() => game.me), 'trạng thái', await B.evaluate(() => game.net.ws && game.net.ws.readyState));
  console.log('lỗi:', errs.length ? errs : 'không có');
  await b.close();
})();
