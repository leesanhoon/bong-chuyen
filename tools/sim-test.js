// node tools/sim-test.js — bot đóng vai người thật ở các ô; thử mọi cỡ đội 1..4 và nhiều cách xếp người.
require('../game/config.js'); const VB = require('../game/logic.js');

function botInput(sim, slot, skill, rnd) {
  const me = sim.bySlot(slot), b = sim.ball, pl = sim.plan, inp = { mx: 0, mz: 0, act: false, tip: false };
  const os = VB.sgn(1 - me.team), sg = VB.sgn(me.team);
  function go(x, z) { const dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > 0.08) { inp.mx = dx / d; inp.mz = dz / d; if (d < 0.3) { inp.mx *= d / 0.3; inp.mz *= d / 0.3; } } }
  const hk = sim.hint(slot);
  if (hk === 'serve' && b.held && sim.phaseT > 0.7) {
    const m = sim.meter; if (m > 0.62 && m < 0.8 && rnd() < 0.2 + skill * 0.6) { inp.act = true; inp.aim = { x: (rnd() - 0.5) * 7, z: os * (3 + rnd() * 5) }; } else if (sim.phaseT > 4) inp.act = true;
  }
  if (sim.phase === 'rally' && pl) {
    if (sim.isAttacker(me)) {
      const tz = pl.kind === 'spike' ? pl.z + sg * 0.3 : sg * 3.4;
      go(pl.kind === 'spike' ? pl.x : me.x, pl.kind === 'spike' && sim.t < pl.jumpAt - 0.5 ? tz + sg * 1.2 : tz);
      inp.aim = { x: (rnd() - 0.5) * 7, z: os * (2 + rnd() * 6) };
      if (pl.kind === 'spike' && sim.t >= pl.jumpAt + (rnd() - 0.5) * 0.2 * (1 - skill)) { inp.act = true; inp.tip = rnd() < 0.08; }
    } else if (pl.team === me.team && pl.idx === me.idx) {
      if (sim.t - pl.t0 < 0.42 - 0.25 * skill) return inp;
      go(pl.x + (rnd() - 0.5) * (1 - skill), pl.z + (rnd() - 0.5) * (1 - skill));
      const tl = pl.tc - sim.t; if (tl < sim.D.window * 0.5 + (rnd() - 0.5) * 0.25 * (1 - skill) && me.buf <= 0 && me.lock <= 0) inp.act = true;
    } else if (pl.team !== me.team && (pl.kind === 'spike' || pl.kind === 'set') && sim.FRONT.indexOf(me.idx) >= 0 && Math.abs(me.z) < 4.5) {
      go(pl.kind === 'spike' ? pl.x : me.x, sg * 0.55);
      if (pl.kind === 'spike') { const at = sim.pl(pl.team, pl.idx); if (at.air && sim.t - at.jumpT > 0.12 + (rnd() - 0.5) * 0.2 * (1 - skill)) inp.act = true; }
    } else { const f = sim.formation(me.team)[me.idx], w = VB.W(me.team, f[0], f[1]); go(w.x, w.z); }
  }
  return inp;
}

function runMatch(o) {
  const sim = new VB.Sim({ n: o.n, humans: o.humans, diff: o.diff, seed: o.seed, format: o.format || 'quick' });
  let rs = o.seed * 7919 + 13; const rnd = () => { rs ^= rs << 13; rs >>>= 0; rs ^= rs >>> 17; rs ^= rs << 5; rs >>>= 0; return rs / 4294967296; };
  const reasons = {}, touchesBy = {}; let frames = 0, rallies = 0, touches = 0;
  while (sim.status === 'play' && frames < 60 * 60 * 40) {
    const inputs = {};
    for (const s of o.humans) inputs[s] = botInput(sim, s, o.skill, rnd);
    sim.step(1 / 60, inputs); frames++;
    for (const e of sim.events) {
      if (e.type === 'point') { const k = e.team + ':' + e.reason; reasons[k] = (reasons[k] || 0) + 1; rallies++; }
      if (e.type === 'touch') { touches++; if (e.human) touchesBy[e.slot] = (touchesBy[e.slot] || 0) + 1; }
    }
    sim.events.length = 0;
    const b = sim.ball; if (!isFinite(b.x + b.y + b.z) || Math.abs(b.x) > 60 || Math.abs(b.z) > 60) throw new Error('bóng lỗi toạ độ');
  }
  const c = new VB.Sim({ n: o.n, humans: o.humans }); c.applySnap(JSON.parse(JSON.stringify(sim.snap())));
  if (Math.abs(c.ball.x - sim.ball.x) > 0.01 || c.score[0] !== sim.score[0]) throw new Error('ảnh chụp trạng thái không khớp');
  return { over: sim.status === 'over', winner: sim.winner, min: frames / 3600, perPoint: touches / Math.max(1, rallies), reasons, touchesBy };
}

const cases = [];
for (const n of [1, 2, 3, 4]) {
  cases.push({ name: `${n}v${n}: 1 người vs máy`, n, humans: [n - 1] });
  if (n >= 2) cases.push({ name: `${n}v${n}: cả nhóm chung đội vs máy`, n, humans: [...Array(n).keys()] });
  cases.push({ name: `${n}v${n}: 1 người mỗi bên`, n, humans: [0, n] });
  cases.push({ name: `${n}v${n}: đầy người cả hai bên`, n, humans: [...Array(2 * n).keys()] });
}
let fail = 0; const SK = +process.argv[2] || 0.7;
for (const c of cases) for (const diff of ['easy', 'normal', 'hard']) {
  const R = []; for (let seed = 1; seed <= 4; seed++) { try { R.push(runMatch({ ...c, diff, seed, skill: SK })); } catch (e) { fail++; console.log('LỖI', c.name, diff, seed, e.message); } }
  const ok = R.filter(r => r.over).length, w0 = R.filter(r => r.winner === 0).length;
  const touched = new Set(R.flatMap(r => Object.keys(r.touchesBy).map(Number)));
  const idle = c.humans.filter(s => !touched.has(s));
  if (ok < R.length || idle.length) fail++;
  console.log(`${c.name.padEnd(34)} ${diff.padEnd(6)} xong ${ok}/${R.length} • xanh thắng ${w0} • ${(R.reduce((a, r) => a + r.min, 0) / R.length).toFixed(1)} phút • chạm/điểm ${(R.reduce((a, r) => a + r.perPoint, 0) / R.length).toFixed(1)}${idle.length ? ' • Ô KHÔNG CHẠM BÓNG: ' + idle : ''}`);
}
console.log(fail ? 'CÓ ' + fail + ' LỖI' : 'TẤT CẢ ỔN');
process.exit(fail ? 1 : 0);
