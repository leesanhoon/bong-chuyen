// Bot mô phỏng trận trong node: node tools/sim-test.js
global.window = undefined;
require('../game/config.js'); require('../game/logic.js');
var VB = globalThis.VB;

function bot(sim, skill, rng) {
  var me = sim.pl(0, sim.ctrl), b = sim.ball, pl = sim.plan, inp = { mx: 0, mz: 0, act: false };
  function go(x, z) { var dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > 0.08) { inp.mx = dx / d; inp.mz = dz / d; if (d < 0.3) { inp.mx *= d / 0.3; inp.mz *= d / 0.3; } } }
  if (sim.phase === 'serve' && sim.serveTeam === 0 && b.held && sim.phaseT > 0.7) {
    var m = sim.meter; if (m > 0.62 && m < 0.8 && rng() < 0.2 + skill * 0.6) inp.act = true; else if (sim.phaseT > 4) inp.act = true;
  }
  if (sim.phase === 'rally' && pl) {
    if (pl.team === 0 && pl.idx === sim.ctrl && pl.kind !== 'spike') {
      if (sim.t - pl.t0 < 0.42 - 0.25 * skill) return inp; // thời gian phản xạ của người
      go(pl.x + (rng() - 0.5) * (1 - skill), pl.z + (rng() - 0.5) * (1 - skill));
      var tl = pl.tc - sim.t; if (tl < sim.D.window * 0.5 + (rng() - 0.5) * 0.25 * (1 - skill) && !sim.buf && sim.lock <= 0) inp.act = true;
    } else if (pl.team === 0 && (pl.kind === 'spike' || pl.kind === 'set')) {
      var tz = pl.kind === 'spike' ? pl.z + 0.3 : 3.4;
      go(pl.kind === 'spike' ? pl.x : me.x, sim.t < pl.jumpAt - 0.5 && pl.kind === 'spike' ? tz + 1.2 : tz);
      if (pl.kind === 'spike' && sim.t >= pl.jumpAt + (rng() - 0.5) * 0.2 * (1 - skill)) { inp.act = true; inp.mx = rng() < 0.5 ? -1 : 1; }
    } else if (pl.team === 1 && (pl.kind === 'spike' || pl.kind === 'set')) {
      go(pl.kind === 'spike' ? pl.x : me.x, 0.55);
      if (pl.kind === 'spike') { var at = sim.pl(1, pl.idx); if (at.air && sim.t - at.jumpT > 0.12 + (rng() - 0.5) * 0.2 * (1 - skill)) inp.act = true; }
    }
  }
  return inp;
}

function run(diff, skill, seed, fmt) {
  var sim = new VB.Sim({ diff: diff, seed: seed, format: fmt || 'quick' }), rng = (function (s) { return function () { s = (s * 16807) % 2147483647; return s / 2147483647; }; })(seed * 7 + 3);
  var reasons = {}, rallies = [], errs = 0, t = 0, kinds = {};
  while (sim.status === 'play' && t < 60 * 60 * 30) {
    var inp = bot(sim, skill, rng); sim.step(1 / 60, inp); t++;
    for (var i = 0; i < sim.events.length; i++) {
      var e = sim.events[i];
      if (e.type === 'point') { var k = e.team + ':' + e.reason; reasons[k] = (reasons[k] || 0) + 1; rallies.push(sim.rally); }
      if (e.type === 'touch') kinds[e.team + e.kind] = (kinds[e.team + e.kind] || 0) + 1;
    }
    sim.events.length = 0;
    var b = sim.ball; if (!isFinite(b.x + b.y + b.z) || Math.abs(b.x) > 60 || Math.abs(b.z) > 60) { errs++; break; }
  }
  return { win: sim.winner === 0, sets: sim.setScores, reasons: reasons, avgRally: rallies.reduce(function (a, b) { return a + b; }, 0) / rallies.length, mins: t / 3600, errs: errs, kinds: kinds, status: sim.status };
}

var out = [];
['easy', 'normal', 'hard'].forEach(function (d) {
  [0.25, 0.6, 0.95].forEach(function (sk) {
    var wins = 0, n = 12, rl = 0, bad = 0, m = 0, agg = {};
    for (var s = 1; s <= n; s++) { var r = run(d, sk, s * 101 + 7); if (r.win) wins++; rl += r.avgRally; bad += r.errs + (r.status !== 'over'); m += r.mins; for (var k in r.reasons) agg[k] = (agg[k] || 0) + r.reasons[k]; }
    out.push(d + ' skill' + sk + ': thắng ' + wins + '/' + n + ', chạm/điểm ' + (rl / n).toFixed(1) + ', phút/trận ' + (m / n).toFixed(1) + ', lỗi ' + bad + ' | ' + JSON.stringify(agg));
  });
});
console.log(out.join('\n'));
if (process.argv[2]) console.log(JSON.stringify(run('normal', 0.6, 5)));
