// Kiểm điều khiển chuột: nhắm phát bóng và đập vào góc chọn bằng chuột
const { chromium } = require(process.env.PW || 'playwright-core');
(async () => {
  const b = await chromium.launch({ args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'], executablePath: process.env.CHS });
  const pg = await b.newPage({ viewport: { width: 1920, height: 1080 } }); const errs = [];
  pg.on('pageerror', e => errs.push(e.message));
  await pg.goto(process.argv[2] + '?manual=1&scene=play&seed=9'); await pg.evaluate(() => document.fonts.ready);
  const r = await pg.evaluate(() => {
    const out = {}, s = game.sim, EV = []; const oev = s.ev.bind(s); s.ev = function (o) { EV.push(o); oev(o); };
    game.step(5, true);
    // nhắm góc trái-sâu sân đối thủ
    function aimAt(x, z) { const p = GFX3.project(x, 0, z); game.mouse = { x: p.x, y: p.y }; return p; }
    aimAt(-3.5, -7.5);
    let i = 0; while (!(s.meter > 0.66 && s.meter < 0.78) && i++ < 400) game.step(1, false);
    game.press('Mouse0');
    let land = null; for (i = 0; i < 400 && !land; i++) { game.step(1, false); EV.splice(0).forEach(e => { if (e.type === 'land' || e.type === 'touch' && e.team === 1) land = land || { type: e.type, x: +s.ball.x.toFixed(1), z: +s.ball.z.toFixed(1) }; }); }
    out.serveAim = [-3.5, -7.5]; out.serveFirstContact = land;
    // đập: dùng tự chơi tới lúc mình chuẩn bị đập, rồi nhắm góc phải-ngắn và tự bật nhảy bằng chuột
    game.autoplay = false; const hits = []; EV.length = 0;
    for (let k = 0; k < 60 * 240 && hits.length < 6; k++) {
      const pl = s.plan, me = s.pl(0, s.ctrl), inp = {};
      if (s.phase === 'serve' && s.serveTeam === 0 && s.ball.held && s.meter > 0.5 && s.meter < 0.6) game.press('Mouse0');
      if (pl && s.phase === 'rally' && pl.team === 0 && pl.idx === s.ctrl && pl.kind !== 'spike') { const dx = pl.x - me.x, dz = pl.z - me.z; game.hold('KeyA', dx < -0.2); game.hold('KeyD', dx > 0.2); game.hold('KeyW', dz < -0.2); game.hold('KeyS', dz > 0.2); if (pl.tc - s.t < 0.1 && !s.buf) game.press('Mouse0'); }
      else if (pl && pl.team === 0 && pl.kind === 'spike' && pl.idx === s.ctrl) { const tz = s.t < pl.jumpAt - 0.5 ? pl.z + 1.5 : pl.z + 0.3, dx = pl.x - me.x, dz = tz - me.z; game.hold('KeyA', dx < -0.2); game.hold('KeyD', dx > 0.2); game.hold('KeyW', dz < -0.2); game.hold('KeyS', dz > 0.2); aimAt(3.4, -3.0); if (s.t >= pl.jumpAt) game.press('Mouse0'); }
      else ['KeyA', 'KeyD', 'KeyW', 'KeyS'].forEach(c => game.hold(c, false));
      game.step(1, false);
      EV.splice(0).forEach(e => { if (e.type === 'touch' && e.team === 0 && e.kind === 'spike' && e.q > 0.5) { const L = s.atHeight(0.11); if (L) hits.push([+L.x.toFixed(1), +L.z.toFixed(1), +e.q.toFixed(2)]); } });
      if (game.scene !== 'play') break;
    }
    out.spikeAim = [3.4, -3.0]; out.spikeLandings = hits; out.players = s.players.length;
    game.step(1, true);
    return out;
  });
  await pg.screenshot({ path: process.argv[3] || 'mouse.png' });
  console.log(JSON.stringify(r), errs); await b.close();
})();
