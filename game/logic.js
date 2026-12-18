// Bóng Chuyền 3D — luật & mô phỏng (không đụng DOM, chạy được trong node và trên máy chủ phòng).
// Toạ độ: x ngang sân (-4.5..4.5), z dọc sân, lưới ở z=0. Đội 0 (xanh) ở z>0, đội 1 (đỏ) ở z<0. y hướng lên.
// Mỗi nhân vật là một "ô" (slot = team * n + idx). Ô có người thật thì người đó điều khiển, ô trống do máy chơi.
(function (root) {
  'use strict';
  var TUNE = root.TUNE || {};
  function tv(k, d) { return TUNE[k] ? TUNE[k].value : d; }

  function RNG(seed) {
    var s = (seed >>> 0) || 1;
    var f = function () { s ^= s << 13; s >>>= 0; s ^= s >>> 17; s ^= s << 5; s >>>= 0; return s / 4294967296; };
    return f;
  }
  var CX = 4.5, CZ = 9, R = 0.11, BODY_G = 22, REACH = 2.25;
  var DIFF = {
    easy:   { cpuSpeed: 4.3, react: 0.34, digP: 0.5,  blockErr: 1.0,  blockReact: 0.2,  spike: 12.5, err: 0.2,  reach: 1.6,  window: 0.34, serveFault: 0.2,  setErr: 0.45, aceServe: 0.15, mateDig: 0.62 },
    normal: { cpuSpeed: 5.1, react: 0.2,  digP: 0.56, blockErr: 0.6,  blockReact: 0.12, spike: 17.5, err: 0.11, reach: 1.32, window: 0.26, serveFault: 0.11, setErr: 0.32, aceServe: 0.3,  mateDig: 0.45 },
    hard:   { cpuSpeed: 5.9, react: 0.12, digP: 0.72, blockErr: 0.32, blockReact: 0.07, spike: 19.5, err: 0.06, reach: 1.12, window: 0.2,  serveFault: 0.07, setErr: 0.2,  aceServe: 0.45, mateDig: 0.3 }
  };
  // Đội hình theo số người mỗi đội. Toạ độ riêng của đội: [x tính từ bên trái đội đó, khoảng cách tới lưới]
  var FS = {
    4: { home: [[-2.5, 3.0], [0.8, 1.3], [2.5, 3.0], [0, 6.8]], def: [[-2.3, 0.8], [0.4, 0.8], [2.7, 5.0], [-1.4, 6.9]],
         recv: [[-2.4, 4.4], [0.9, 1.2], [2.4, 4.4], [0, 7.3]], atk: [[-3.3, 3.6], [0.6, 1.0], [3.3, 3.6], [0, 6.6]] },
    3: { home: [[-2.4, 4.4], [0.7, 1.4], [2.4, 4.4]], def: [[-2.5, 4.8], [0.4, 0.8], [2.5, 4.8]],
         recv: [[-2.4, 5.4], [0.9, 1.3], [2.4, 5.4]], atk: [[-3.3, 3.6], [0.6, 1.0], [3.3, 3.6]] },
    2: { home: [[-2.1, 4.6], [2.1, 4.6]], def: [[-2.1, 5.2], [2.1, 5.2]], recv: [[-2.2, 5.6], [2.2, 5.6]], atk: [[-2.4, 3.6], [2.4, 3.6]] },
    1: { home: [[0, 5]], def: [[0, 5.4]], recv: [[0, 5.6]], atk: [[0, 3.6]] }
  };
  var ROLE = { 4: ['Chủ công trái', 'Chuyền hai', 'Chủ công phải', 'Phòng thủ sau'], 3: ['Chủ công trái', 'Chuyền hai', 'Chủ công phải'], 2: ['Bên trái', 'Bên phải'], 1: ['Một mình'] };
  var NAMES = ['Đội Xanh', 'Đội Đỏ'];
  function sgn(team) { return team === 0 ? 1 : -1; }
  function W(team, lx, d) { var s = sgn(team); return { x: s * lx, z: s * d }; }
  function clamp(v, a, b) { return v < a ? a : v > b ? b : v; }

  // opts: { n: 1..4 người mỗi đội, humans: [slot,...], diff, format, seed }
  function Sim(opts) {
    opts = opts || {};
    this.diff = DIFF[opts.diff] ? opts.diff : 'normal';
    this.D = DIFF[this.diff];
    this.format = opts.format === 'bo3' ? 'bo3' : 'quick';
    this.rng = RNG(opts.seed || 12345);
    this.g = tv('gravity', 10.5); this.netH = tv('netH', 2.3);
    this.n = clamp(opts.n | 0 || 4, 1, 4); this.F = FS[this.n];
    this.SET = this.n >= 3 ? 1 : -1;
    this.FRONT = this.n >= 3 ? [0, 1, 2] : this.n === 2 ? [0, 1] : [0];
    this.t = 0; this.events = [];
    this.score = [0, 0]; this.sets = [0, 0]; this.setNo = 0; this.setScores = [];
    this.players = [];
    for (var team = 0; team < 2; team++) for (var i = 0; i < this.n; i++) {
      var w = W(team, this.F.home[i][0], this.F.home[i][1]);
      this.players.push({ team: team, idx: i, slot: team * this.n + i, x: w.x, z: w.z, y: 0, vy: 0, air: false, face: team === 0 ? 0 : Math.PI,
        act: '', actT: 0, run: 0, jumpT: 0, human: false, buf: 0, tipBuf: false, lock: 0, aim: null });
    }
    this.setHumans(opts.humans || []);
    this.ball = { x: 0, y: 1, z: 6, vx: 0, vy: 0, vz: 0, spike: false, held: true, spin: 0, fault: false, hits: 0 };
    this.serveTeam = 0; this.srv = [this.n - 1, this.n - 1]; this.plan = null; this.blk = null;
    this.touches = [0, 0]; this.lastTeam = -1; this.lastIdx = -1; this.lastKind = '';
    this.nextAtk = [0, 0]; this.rally = 0;
    this.meter = 0; this.status = 'play'; this.winner = -1;
    this.stats = [0, 1].map(function () { return { kills: 0, blocks: 0, aces: 0, digs: 0, errors: 0, points: 0 }; });
    this.startServe();
  }
  var P = Sim.prototype;
  P.pl = function (team, idx) { return this.players[team * this.n + idx]; };
  P.bySlot = function (slot) { return this.players[slot]; };
  P.setHumans = function (slots) {
    var self = this;
    this.players.forEach(function (p) { p.human = slots.indexOf(p.slot) >= 0; });
    this.hasHuman = [0, 1].map(function (t) { return self.players.some(function (p) { return p.team === t && p.human; }); });
  };
  P.ev = function (o) { this.events.push(o); };
  P.setTarget = function () { return this.format === 'bo3' ? (this.setNo === 2 ? 15 : 25) : 15; };
  P.setsNeeded = function () { return this.format === 'bo3' ? 2 : 1; };
  P.otherAtk = function (idx) { return this.n >= 3 ? (idx === 0 ? 2 : 0) : this.n === 2 ? 1 - idx : 0; };
  P.server = function () { return this.pl(this.serveTeam, this.srv[this.serveTeam]); };

  // ---------- quỹ đạo ----------
  P.launchApex = function (tx, ty, tz, H) {
    var b = this.ball, g = this.g;
    H = Math.max(H, b.y + 0.25, ty + 0.25);
    var vy = Math.sqrt(2 * g * (H - b.y)), T = vy / g + Math.sqrt(2 * (H - ty) / g);
    b.vx = (tx - b.x) / T; b.vz = (tz - b.z) / T; b.vy = vy; return T;
  };
  P.launchFast = function (tx, ty, tz, speed, noClear) {
    var b = this.ball, g = this.g, D = Math.hypot(tx - b.x, tz - b.z, ty - b.y), T = D / speed, vy, vz;
    for (var k = 0; k < 16; k++) {
      vy = (ty - b.y + 0.5 * g * T * T) / T; vz = (tz - b.z) / T;
      if (noClear || Math.abs(vz) < 1e-6) break;
      var tn = -b.z / vz;
      if (tn > 0 && tn < T) { var yn = b.y + vy * tn - 0.5 * g * tn * tn; if (yn < this.netH + 0.2) { T *= 1.09; continue; } }
      break;
    }
    b.vx = (tx - b.x) / T; b.vz = vz; b.vy = vy; return T;
  };
  P.atHeight = function (h) {
    var b = this.ball, g = this.g, disc = b.vy * b.vy + 2 * g * (b.y - h);
    if (disc < 0) return null;
    var t = (b.vy + Math.sqrt(disc)) / g;
    if (t < 0) return null;
    return { x: b.x + b.vx * t, z: b.z + b.vz * t, t: t, h: h };
  };
  P.apex = function () { var b = this.ball; return b.vy > 0 ? b.y + b.vy * b.vy / (2 * this.g) : b.y; };

  // ---------- phát bóng ----------
  P.startServe = function () {
    this.phase = 'serve'; this.phaseT = 0; this.tossT = 0; this.plan = null; this.blk = null;
    this.players.forEach(function (p) { p.buf = 0; p.lock = 0; });
    var sv = this.server();
    this.touches = [0, 0]; this.lastTeam = this.serveTeam; this.lastIdx = sv.idx; this.rally = 0; this.lastKind = 'serve';
    var b = this.ball; b.held = true; b.vx = b.vy = b.vz = 0; b.spike = false; b.fault = false;
    var w = W(this.serveTeam, 2.2, 9.9);
    sv.x = w.x; sv.z = w.z; sv.act = 'hold'; sv.actT = 0;
    this.cpuServeAt = 1.1 + this.rng() * 0.6;
    this.ev({ type: 'serveReady', team: this.serveTeam, slot: sv.slot });
  };
  // aimX: x thế giới ; aimD: độ sâu tính từ lưới vào sân đối thủ (0 = tự chọn)
  P.toss = function (power, aimX, aimD) {
    var s = this.server(), b = this.ball;
    this.tossT = 0.46; this.tossPow = power; this.tossAim = aimX; this.tossD = aimD || 0;
    b.held = false; b.x = s.x; b.z = s.z - sgn(this.serveTeam) * 0.35; b.y = 1.5; b.vx = 0; b.vz = 0; b.vy = 4.4;
    s.act = 'toss'; s.actT = 0;
  };
  P.hitServe = function () {
    var team = this.serveTeam, s = sgn(team), p = this.server(), m = this.tossPow, aim = this.tossAim, out, d = this.tossD;
    if (m < 0.33) out = 'net'; else if (m > 0.93) out = 'long'; else if (m >= 0.64 && m <= 0.8) out = 'ace'; else out = 'soft';
    var tz;
    if (out === 'net') this.launchFast(aim * 0.5, 1.5, 0, 13, true);
    else if (out === 'long') { tz = -s * (10.3 + this.rng() * 0.8); this.launchApex(aim, R, tz, 4.4); }
    else if (out === 'ace') { tz = -s * (d ? clamp(d, 4, 8.6) + (this.rng() - 0.5) * 0.6 : 6.6 + this.rng() * 1.8); this.launchFast(aim + (d ? (this.rng() - 0.5) * 0.6 : 0), R, tz, 15.5 + this.rng() * 1.5); }
    else { tz = -s * (d ? d + (this.rng() - 0.5) * 2 : 4.5 + this.rng() * 2.5); this.launchApex(aim * 0.8 + (d ? (this.rng() - 0.5) * 1.5 : 0), R, tz, 4.6 + this.rng() * 0.8); }
    p.act = 'serve'; p.actT = 0;
    this.phase = 'rally'; this.lastTeam = team; this.lastIdx = p.idx; this.lastKind = 'serve'; this.ball.spike = out === 'ace';
    this.ev({ type: 'serve', team: team, slot: p.slot, quality: out, human: p.human });
    this.plan_();
  };

  // ---------- chọn người chạm bóng tiếp ----------
  P.plan_ = function () {
    this.plan = null; this.blk = null;
    var b = this.ball, L = this.atHeight(R), n = this.n;
    if (!L) return;
    var side = L.z > 0 ? 0 : 1;
    var touchNo = side === this.lastTeam ? this.touches[side] + 1 : 1;
    if (touchNo > 3) return;
    var apex = this.apex(), kind, hC;
    if (touchNo === 1) { kind = 'dig'; hC = 0.9; }
    else if (touchNo === 2 && n === 1) { if (apex >= 3.25 && Math.abs(L.z) < 5) { kind = 'spike'; hC = 3.05; } else { kind = 'free'; hC = 1.1; } }
    else if (touchNo === 2) { kind = 'set'; hC = apex > 2.9 ? 2.35 : 0.9; }
    else if (apex >= 3.25 && Math.abs(L.z) < 5) { kind = 'spike'; hC = 3.05; }
    else { kind = 'free'; hC = 1.1; }
    var C = this.atHeight(hC) || this.atHeight(0.5) || L;
    var out = Math.abs(L.x) > CX + 0.3 || Math.abs(L.z) > CZ + 0.3;
    var exclude = side === this.lastTeam && n > 1 ? this.lastIdx : -1, idx = -1, best = 1e9, i, p;
    if (kind === 'set' && this.SET >= 0 && exclude !== this.SET) idx = this.SET;
    if (kind === 'spike' && this.nextAtk[side] !== exclude) idx = this.nextAtk[side];
    if (idx < 0) for (i = 0; i < n; i++) {
      if (i === exclude) continue; p = this.pl(side, i);
      var d = Math.hypot(p.x - C.x, p.z - C.z) + (i === this.SET && kind === 'dig' && !p.human ? 1.2 : 0) - (p.human ? 0.35 : 0);
      if (d < best) { best = d; idx = i; }
    }
    if (kind === 'spike' && Math.abs(C.z) > 4) kind = 'free';
    if (kind === 'set' && this.nextAtk[side] === idx) this.nextAtk[side] = this.otherAtk(idx);
    this.plan = { team: side, idx: idx, kind: kind, touchNo: touchNo, x: C.x, z: C.z, h: hC, t0: this.t, tc: this.t + C.t, out: out, failed: false, rolled: false, lx: L.x, lz: L.z, jumpAt: 0 };
    var pl = this.plan, D = this.D, tUp = Math.sqrt(2 * tv('jumpH', 0.95) / BODY_G), tgt = this.pl(side, idx);
    if (out && !this.hasHuman[side]) pl.failed = true; // đội toàn máy bỏ bóng ra ngoài
    if (kind === 'spike') pl.jumpAt = pl.tc - tUp + (tgt.human ? 0 : (this.rng() - 0.5) * 0.08);
    if (kind === 'spike') {
      // đội kia: người máy hàng trên gần chỗ đập nhất nhảy chắn (người thật tự bấm)
      var bt = 1 - side, ci = -1, cd = 1e9;
      for (i = 0; i < this.FRONT.length; i++) { p = this.pl(bt, this.FRONT[i]); var de = Math.abs(p.x - C.x); if (de < cd) { cd = de; ci = this.FRONT[i]; } }
      if (ci >= 0 && !this.pl(bt, ci).human && n > 1)
        this.blk = { team: bt, idx: ci, x: C.x + (this.rng() - 0.5) * 2 * D.blockErr, jumpAt: 0 };
    }
    this.ev({ type: 'plan', team: side, kind: kind, slot: tgt.slot });
  };

  // ---------- chạm bóng ----------
  P.touch = function (team, idx, kind, q) {
    if (team !== this.lastTeam) { this.touches[team] = 0; this.touches[1 - team] = 0; }
    if (kind !== 'block') this.touches[team]++;
    this.lastTeam = team; this.lastIdx = idx; this.lastKind = kind; this.rally++;
    var p = this.pl(team, idx); p.act = kind; p.actT = 0;
    this.ball.spike = kind === 'spike'; this.ball.hits++;
    this.ev({ type: 'touch', team: team, idx: idx, slot: p.slot, kind: kind, q: q, x: this.ball.x, y: this.ball.y, z: this.ball.z, human: p.human });
  };
  P.doDig = function (team, idx, q) {
    var s = sgn(team), rng = this.rng, dp = this.pl(team, idx), lx = s * dp.x, w;
    if (this.n === 1) w = W(team, clamp(lx, -2.5, 2.5), 1.8);          // một mình: tự đỡ lên gần lưới rồi tự đập
    else if (this.n === 2) w = W(team, -clamp(lx, -2, 2) * 0.5, 1.4);  // hai người: đỡ vào giữa cho bạn chuyền
    else w = W(team, 0.6, 1.1);
    var err = (1 - q) * 2.6, a = rng() * 6.283;
    this.touch(team, idx, 'dig', q);
    if (q < 0.12) {
      var ww = W(team, (rng() - 0.5) * 11, -2 + rng() * 11);
      this.launchApex(ww.x, R, ww.z, 3 + rng() * 3);
    } else this.launchApex(w.x + Math.cos(a) * err, R, w.z + Math.sin(a) * err * 0.7, 3.7 + rng() * 0.7 + q * 0.3);
    this.nextAtk[team] = this.n >= 3 ? (rng() < 0.5 ? 0 : 2) : idx;
    this.stats[team].digs++;
    this.plan_();
  };
  P.doSet = function (team, idx) {
    var rng = this.rng, b = this.ball, a = this.nextAtk[team];
    if (a === idx) { a = this.otherAtk(idx); this.nextAtk[team] = a; }
    var lxA = this.n >= 3 ? (a === 0 ? -3.0 : 3.0) : (sgn(team) * this.pl(team, a).x < 0 ? -2.4 : 2.4);
    var w = W(team, lxA, 0.9), e = this.D.setErr * (this.pl(team, a).human ? 0.6 : 1);
    if (b.y < 1.6) e *= 2;
    this.touch(team, idx, 'set', 1);
    var tx = clamp(w.x + (rng() - 0.5) * 2 * e, -4.1, 4.1), tz = w.z + (rng() - 0.5) * e * sgn(team);
    if (Math.abs(tz) < 0.45) tz = sgn(team) * 0.45;
    this.launchApex(tx, 3.05, tz, 4.5 + rng() * 0.3);
    this.plan_();
  };
  P.doFree = function (team, idx, q) {
    var rng = this.rng, w = W(1 - team, (rng() - 0.5) * 5, 5 + rng() * 2.5);
    this.touch(team, idx, 'free', q);
    this.launchApex(w.x, R, w.z, 4.4 + rng() * 0.6);
    this.plan_();
  };
  P.doSpike = function (team, idx, q, aim, tip) {
    var rng = this.rng, os = sgn(1 - team), b = this.ball, sp = this.pl(team, idx).human ? 17.5 : this.D.spike;
    this.touch(team, idx, tip ? 'tip' : 'spike', q);
    if (tip) {
      this.ball.spike = false;
      this.launchApex(clamp(aim.x, -3.8, 3.8) + (rng() - 0.5) * 1.2 * (1 - q), R, os * (1.6 + rng() * 1.6), b.y + 0.55);
    } else if (q < 0.18) {
      if (rng() < 0.5) this.launchFast(b.x + (rng() - 0.5) * 2, 1.3, 0, 12, true);
      else this.launchApex(aim.x + (rng() - 0.5) * 5, R, os * (8 + rng() * 4), b.y + 0.8);
    } else {
      var e = (1 - q) * 1.15, speed = sp * (0.72 + 0.28 * q) * (0.94 + rng() * 0.12);
      this.launchFast(aim.x + (rng() - 0.5) * 2 * e, R, aim.z + (rng() - 0.5) * 2 * e, speed);
    }
    this.plan_();
  };
  P.cpuSpikeAim = function (team) {
    var rng = this.rng, b = this.ball, side = b.x > 0 ? 1 : -1, r = rng(), lx, d, os = sgn(1 - team);
    if (r < 0.3) { lx = side * 3.6; d = 7.8; }
    else if (r < 0.6) { lx = -side * 3.2; d = 6.8; }
    else if (r < 0.8) { lx = (rng() - 0.5) * 3; d = 5.6; }
    else { lx = -side * 3.4; d = 3.4; }
    return { x: lx + (rng() - 0.5), z: os * (d + (rng() - 0.5)) };
  };
  // chỗ đập của người thật: điểm chuột trên sân đối thủ, nếu không có thì đập chéo sân
  P.humanAim = function (p) {
    var os = sgn(1 - p.team), b = this.ball, a = p.aim;
    if (a && a.z * os > 0.3) return { x: clamp(a.x, -4.2, 4.2), z: os * clamp(Math.abs(a.z), 1.2, 8.7) };
    return { x: b.x > 0.5 ? -2.9 : b.x < -0.5 ? 2.9 : 0, z: os * 6.6 };
  };

  // ---------- vòng lặp ----------
  P.jump = function (p, kind) {
    if (p.air) return;
    p.vy = Math.sqrt(2 * BODY_G * tv('jumpH', 0.95)); p.air = true; p.act = kind; p.actT = 0; p.jumpT = this.t;
    if (p.human) this.ev({ type: 'jump', kind: kind, slot: p.slot });
  };
  P.hand = function (p) { return { x: p.x, y: REACH + p.y, z: p.z - sgn(p.team) * 0.3 }; };
  P.formation = function (team) {
    var F = this.F;
    if (this.phase === 'serve') return this.serveTeam === team ? F.home : F.recv;
    if (this.phase !== 'rally') return F.home;
    var pl = this.plan;
    if (pl && pl.team === team) return F.atk;
    if (pl && pl.team !== team) return F.def;
    return F.home;
  };
  // người này đang là người đập kế tiếp của đội mình?
  P.isAttacker = function (p) {
    var pl = this.plan;
    return !!(pl && pl.team === p.team && this.phase === 'rally' && ((pl.kind === 'spike' && pl.idx === p.idx) || (pl.kind === 'set' && this.nextAtk[p.team] === p.idx && pl.idx !== p.idx)));
  };

  // inputs: { slot: { mx, mz, act, tip, aim:{x,z} } } — hướng chạy theo hệ thế giới, act/tip = vừa bấm
  P.step = function (dt, inputs) {
    inputs = inputs || {};
    if (this.status !== 'play') { this.stepBall(dt, false); return; }
    this.t += dt; this.phaseT += dt;
    var D = this.D, b = this.ball, i, p;
    this.meter = (function (x) { x = x % 2; return x < 1 ? x : 2 - x; })(this.phaseT / tv('meterPeriod', 1.5));

    // --- người thật bấm nút ---
    for (i = 0; i < this.players.length; i++) {
      p = this.players[i]; if (!p.human) continue;
      var inp = inputs[p.slot] || {};
      if (inp.aim !== undefined) p.aim = inp.aim;
      if (p.lock > 0) p.lock -= dt;
      if (p.buf > 0) { p.buf -= dt; if (p.buf <= 0) { if (!p.air) { p.lock = 0.28; p.act = 'dive'; p.actT = 0; } this.ev({ type: 'whiff', slot: p.slot }); } }
      if (!(inp.act || inp.tip)) continue;
      if (this.phase === 'serve' && p === this.server() && this.tossT <= 0 && b.held) {
        var os = sgn(1 - p.team), sa = p.aim && p.aim.z * os > 0.5 ? p.aim : null;
        this.toss(this.meter, sa ? clamp(sa.x, -4.1, 4.1) : (this.rng() - 0.5) * 2, sa ? clamp(Math.abs(sa.z), 2, 8.6) : 0);
      } else if (this.phase === 'rally') {
        var pl = this.plan;
        var mineSpike = this.isAttacker(p);
        var blocking = pl && pl.team !== p.team && (pl.kind === 'spike' || pl.kind === 'set') && Math.abs(p.z) < 2.4;
        var low = pl && pl.team === p.team && b.y < 2.3 && Math.hypot(b.x - p.x, b.z - p.z) < D.reach * 1.4;
        if (mineSpike && !p.air && !low) { this.jump(p, 'spikeUp'); p.tipBuf = !!inp.tip; }
        else if (blocking && !p.air) this.jump(p, 'block');
        else if (!p.air && p.lock <= 0) { p.buf = D.window; p.tipBuf = !!inp.tip; }
      }
    }

    // --- di chuyển ---
    var spd = tv('runSpeed', 6.6);
    for (i = 0; i < this.players.length; i++) {
      p = this.players[i];
      var tx, tz, speed, isSrv = this.phase === 'serve' && p === this.server();
      if (p.human) {
        var hi = inputs[p.slot] || {}, mx = hi.mx || 0, mz = hi.mz || 0, m = Math.hypot(mx, mz);
        if (m > 1) { mx /= m; mz /= m; }
        if (p.air || p.lock > 0 || (isSrv && this.tossT > 0)) { mx = 0; mz = 0; }
        if (isSrv) mz = 0;
        var sz = sgn(p.team);
        p.x = clamp(p.x + mx * spd * dt, -7, 7);
        var nz = p.z + mz * spd * dt, lim = isSrv ? 9.9 : 12;
        p.z = sz > 0 ? clamp(nz, 0.35, lim) : clamp(nz, -lim, -0.35);
        p.run = Math.hypot(mx, mz) * spd;
        if (m > 0.1) p.face = Math.atan2(mx, mz) + Math.PI;
      } else {
        var f = this.formation(p.team)[p.idx], w = W(p.team, f[0], f[1]);
        tx = w.x; tz = w.z; speed = this.hasHuman[p.team] ? 5.4 : D.cpuSpeed;
        var pl2 = this.plan;
        if (isSrv) { tx = p.x; tz = p.z; }
        if (pl2 && pl2.team === p.team && pl2.idx === p.idx && !pl2.failed && this.phase === 'rally') {
          if (this.hasHuman[p.team] || this.t - pl2.t0 > D.react) {
            tx = pl2.x; tz = pl2.z;
            if (pl2.kind === 'spike') {
              tz = pl2.z + sgn(p.team) * 0.3;
              if (this.t < pl2.jumpAt - 0.5) tz += sgn(p.team) * 1.4; // lùi lấy đà
              speed = Math.max(speed, 6.2);
            }
          } else { tx = p.x; tz = p.z; }
        }
        if (pl2 && pl2.team === p.team && pl2.kind === 'set' && this.nextAtk[p.team] === p.idx && pl2.idx !== p.idx) {
          var aw = this.n >= 3 ? W(p.team, p.idx === 0 ? -3.4 : 3.4, 3.4) : W(p.team, clamp(sgn(p.team) * p.x, -3, 3), 3.4); tx = aw.x; tz = aw.z;
        }
        var cb = this.blk;
        if (cb && cb.team === p.team && cb.idx === p.idx) { tx = cb.x; tz = sgn(p.team) * 0.55; speed = Math.max(speed, 5); }
        var dx = tx - p.x, dz = tz - p.z, dd = Math.hypot(dx, dz);
        if (p.air) dd = 0;
        if (dd > 0.03) {
          var st = Math.min(dd, speed * dt); p.x += dx / dd * st; p.z += dz / dd * st; p.run = st / dt;
          p.face = Math.atan2(dx, dz) + Math.PI;
        } else p.run = 0;
        if (dd < 0.3 && this.phase === 'rally') p.face = Math.atan2(b.x - p.x, b.z - p.z) + Math.PI;
      }
      if (p.air) { p.y += p.vy * dt; p.vy -= BODY_G * dt; if (p.y <= 0) { p.y = 0; p.vy = 0; p.air = false; if (p.act !== 'cheer') p.act = ''; } }
      p.actT += dt;
    }

    // --- phát bóng ---
    if (this.phase === 'serve') {
      var sv = this.server();
      if (this.tossT > 0) {
        this.tossT -= dt; this.stepBall(dt, false);
        if (this.tossT <= 0) this.hitServe();
      } else {
        b.x = sv.x + 0.25 * sgn(this.serveTeam); b.z = sv.z - sgn(this.serveTeam) * 0.3; b.y = 1.1;
        if (!sv.human && this.phaseT > this.cpuServeAt) {
          var r = this.rng(), pw;
          if (r < D.serveFault * (this.hasHuman[this.serveTeam] ? 0.5 : 1)) pw = this.rng() < 0.5 ? 0.15 : 0.97;
          else if (this.rng() < D.aceServe) pw = 0.7; else pw = 0.5;
          this.toss(pw, (this.rng() - 0.5) * 6.4);
        }
        // người thật không phát trong 12 giây: tự phát nhẹ cho khỏi treo trận
        if (sv.human && this.phaseT > 12) this.toss(0.5, (this.rng() - 0.5) * 3);
      }
      return;
    }
    if (this.phase === 'dead') {
      this.stepBall(dt, false); this.deadT -= dt;
      if (this.deadT <= 0) this.afterPoint();
      return;
    }

    // --- máy nhảy đập / chắn ---
    var pl3 = this.plan;
    if (pl3 && pl3.kind === 'spike' && !pl3.failed && this.t >= pl3.jumpAt) { var ap = this.pl(pl3.team, pl3.idx); if (!ap.human && !ap.air) this.jump(ap, 'spikeUp'); }
    var cb2 = this.blk;
    if (cb2 && pl3 && pl3.team !== cb2.team) {
      var hp = this.pl(pl3.team, pl3.idx);
      if (!cb2.jumpAt && hp.air && pl3.kind === 'spike') cb2.jumpAt = this.t + D.blockReact + this.rng() * 0.05;
      if (cb2.jumpAt && this.t >= cb2.jumpAt) { this.jump(this.pl(cb2.team, cb2.idx), 'block'); cb2.jumpAt = 1e9; }
    }

    this.stepBall(dt, true);
    if (this.phase === 'rally') this.checkContacts();
  };

  P.checkContacts = function () {
    var pl = this.plan, b = this.ball, D = this.D;
    if (!pl || pl.failed) return;
    var p = this.pl(pl.team, pl.idx), human = p.human;
    var d = Math.hypot(b.x - p.x, b.z - p.z);
    var lowBand = b.y > 0.15 && b.y < 2.1, reach = human ? D.reach * (b.spike ? 0.82 : 1) : (b.spike ? 1.9 : 1.35);
    if (pl.kind === 'spike' && p.air) {
      var h = this.hand(p), d3 = Math.hypot(b.x - h.x, b.y - h.y, b.z - h.z), prevD = pl.prevD == null ? 9 : pl.prevD, lim = human ? 1.05 : 0.9;
      pl.prevD = d3;
      // chạm ở điểm gần tay nhất (khoảng cách bắt đầu tăng lại hoặc đã rất sát)
      if (prevD < lim && (d3 >= prevD || d3 < 0.25 || p.vy < -3.5)) {
        d3 = Math.min(d3, prevD);
        var q = clamp(1 - d3 / lim, 0, 1);
        q = human ? Math.pow(q, 0.6) : 0.55 + this.rng() * 0.45;
        if (human) {
          var aim = this.humanAim(p);
          if (p.tipBuf) aim.z = sgn(1 - p.team) * Math.min(Math.abs(aim.z), 3);
          this.doSpike(pl.team, pl.idx, q, aim, p.tipBuf);
        } else if (this.rng() < D.err) { // máy đập hỏng
          this.touch(pl.team, pl.idx, 'spike', 0.1);
          if (this.rng() < 0.5) this.launchFast(b.x, 1.4, 0, 13, true);
          else this.launchFast((this.rng() < 0.5 ? -1 : 1) * 5.6, R, sgn(1 - pl.team) * (6 + this.rng() * 5), D.spike);
          this.plan_();
        } else {
          var tip = this.rng() < 0.14, a2 = this.cpuSpikeAim(pl.team);
          this.doSpike(pl.team, pl.idx, q, tip ? { x: a2.x, z: sgn(1 - pl.team) * 2.5 } : a2, tip);
        }
        return;
      }
    }
    if (pl.kind === 'set' && !human) {
      if (b.y < 3.0 && b.y > 0.4 && d < 1.25 && b.vy < 0) this.doSet(pl.team, pl.idx);
      return;
    }
    if (!lowBand || d > reach || (b.vy > 0 && b.y > 1.2)) return;
    if (human) {
      if (p.buf <= 0) return;
      p.buf = 0;
      var sp = Math.hypot(b.vx, b.vy, b.vz);
      var qh = 1 - 0.55 * Math.pow(d / reach, 2) - 0.45 * clamp((sp - 9) / 12, 0, 1) - 0.15 * clamp(Math.abs(b.y - 0.9), 0, 1) + (this.rng() - 0.5) * 0.15;
      qh = clamp(qh, 0.05, 1);
      if (pl.touchNo === 3 || pl.kind === 'free' || pl.kind === 'spike') this.doFree(pl.team, pl.idx, qh);
      else if (pl.kind === 'set') this.doSet(pl.team, pl.idx);
      else this.doDig(pl.team, pl.idx, qh);
      return;
    }
    // máy đỡ bóng
    if (!pl.rolled) {
      pl.rolled = true;
      var fast = Math.hypot(b.vx, b.vz) > 11, prob = fast ? D.digP : Math.min(0.97, D.digP + 0.25);
      if (this.hasHuman[pl.team]) prob = fast ? D.mateDig : 0.95;
      if (this.rng() > prob) { pl.failed = true; p.act = 'dive'; p.actT = 0; return; }
    }
    var qa = 0.4 + this.rng() * 0.55;
    if (pl.touchNo === 3 || pl.kind === 'free' || pl.kind === 'spike') this.doFree(pl.team, pl.idx, qa);
    else if (pl.kind === 'set') this.doSet(pl.team, pl.idx);
    else this.doDig(pl.team, pl.idx, qa);
  };

  P.stepBall = function (dt, live) {
    var b = this.ball;
    if (b.held) return;
    var pz = b.z, py = b.y;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; b.vy -= this.g * dt;
    b.spin += dt * Math.hypot(b.vx, b.vz) * 3;
    if (live && this.phase === 'rally' && (pz > 0) !== (b.z > 0)) {
      var f = pz / (pz - b.z), yc = py + (b.y - py) * f, xc = b.x - b.vx * dt * (1 - f);
      var into = b.z > 0 ? 0 : 1;
      if (Math.abs(xc) > CX + 0.1) b.fault = true;
      else if (yc - R < this.netH) {
        b.z = pz > 0 ? 0.14 : -0.14; b.vz = -b.vz * 0.18; b.vx *= 0.5; b.vy = Math.min(b.vy, 0) * 0.3;
        this.ev({ type: 'net', x: xc, y: yc }); this.plan = null; this.blk = null;
        return;
      } else if (b.spike) {
        for (var i = 0; i < this.n; i++) {
          var p = this.pl(into, i);
          if (!p.air || Math.abs(p.z) > 1.4) continue;
          var top = REACH + p.y + 0.22;
          if (Math.abs(xc - p.x) < 0.62 && yc < top) { this.block(into, i, xc, yc); return; }
        }
      }
    }
    if (b.y <= R) {
      b.y = R;
      if (live && this.phase === 'rally') this.land();
      b.vy = Math.abs(b.vy) * 0.45; b.vx *= 0.65; b.vz *= 0.65;
      if (b.vy < 0.6) b.vy = 0;
    }
  };
  P.block = function (team, idx, xc, yc) {
    var b = this.ball, s = sgn(team), soft = this.rng() < 0.4;
    b.x = xc; b.z = s * 0.15;
    this.touch(team, idx, 'block', 1);
    b.spike = false;
    var atkTeam = 1 - team;
    if (soft) { b.vx *= 0.2; b.vz = s * (1.6 + this.rng()); b.vy = 3.2 + this.rng(); this.touches[team] = 0; }
    else { b.vx *= 0.3; b.vz = -s * (2.5 + this.rng() * 2); b.vy = -2 - this.rng() * 2; this.touches[atkTeam] = 0; }
    this.ev({ type: 'block', team: team, slot: this.pl(team, idx).slot, soft: soft, x: xc, y: yc });
    this.plan_();
  };
  P.land = function () {
    var b = this.ball, side = b.z > 0 ? 0 : 1, inside = Math.abs(b.x) <= CX + R && Math.abs(b.z) <= CZ + R;
    var w, reason;
    if (b.fault) { w = 1 - this.lastTeam; reason = 'out'; }
    else if (inside) {
      w = 1 - side; reason = 'in';
      if (this.lastKind === 'serve' && this.lastTeam === w) reason = 'ace';
      else if (this.lastKind === 'block' && this.lastTeam === w) reason = 'block';
      else if ((this.lastKind === 'spike' || this.lastKind === 'tip') && this.lastTeam === w) reason = 'kill';
      else if (this.lastTeam === side && this.lastKind !== 'block') reason = 'drop';
    } else { w = this.lastTeam < 0 ? 1 - side : 1 - this.lastTeam; reason = 'out'; }
    this.ev({ type: 'land', x: b.x, z: b.z, inside: inside });
    this.point(w, reason);
  };
  P.point = function (w, reason) {
    this.phase = 'dead'; this.deadT = tv('deadTime', 2.1); this.plan = null; this.blk = null;
    this.players.forEach(function (p) { p.buf = 0; });
    this.score[w]++;
    var S = this.stats[w]; S.points++;
    if (reason === 'kill') S.kills++; if (reason === 'block') S.blocks++; if (reason === 'ace') S.aces++;
    if (reason === 'out' || reason === 'net') this.stats[1 - w].errors++;
    // đổi người phát khi giành lại quyền phát (xoay vòng)
    if (w !== this.serveTeam) this.srv[w] = (this.srv[w] + 1) % this.n;
    this.serveTeam = w;
    var tgt = this.setTarget(), setWon = this.score[w] >= tgt && this.score[w] - this.score[1 - w] >= 2;
    this.ev({ type: 'point', team: w, reason: reason, score: this.score.slice(), setPoint: setWon });
    for (var i = 0; i < this.n; i++) { var p = this.pl(w, i); p.act = 'cheer'; p.actT = 0; if (!p.air && this.rng() < 0.6) { p.vy = 4; p.air = true; } }
    this.pendingSet = setWon;
    if (setWon) {
      this.sets[w]++; this.setScores.push(this.score.slice());
      this.deadT += 1.2;
      if (this.sets[w] >= this.setsNeeded()) { this.winner = w; this.deadT += 0.6; }
      this.ev({ type: 'set', team: w, sets: this.sets.slice(), match: this.winner >= 0 });
    }
  };
  P.afterPoint = function () {
    if (this.winner >= 0) { this.status = 'over'; this.phase = 'over'; this.ev({ type: 'match', team: this.winner }); return; }
    if (this.pendingSet) { this.setNo++; this.score = [0, 0]; this.serveTeam = this.setNo % 2; this.pendingSet = false; }
    this.startServe();
  };
  // gợi ý cho giao diện của người điều khiển ô `slot`
  P.hint = function (slot) {
    var me = this.players[slot]; if (!me) return '';
    var pl = this.plan;
    if (this.phase === 'serve') return this.server() === me ? (this.tossT > 0 ? '' : 'serve') : this.serveTeam !== me.team ? 'wait' : '';
    if (this.phase !== 'rally' || !pl) return '';
    if (pl.team === me.team) {
      if (this.isAttacker(me)) return 'spike';
      if (pl.idx !== me.idx) return '';
      if (pl.kind === 'dig') return pl.out ? 'out' : 'dig';
      if (pl.kind === 'set') return 'set';
      return 'free';
    }
    if ((pl.kind === 'spike' || pl.kind === 'set') && Math.abs(me.z) < 2.4) return 'block';
    return 'ready';
  };

  // ---------- đồng bộ qua mạng: máy chủ chạy Sim, người chơi chỉ nhận ảnh chụp trạng thái ----------
  function r2(v) { return Math.round(v * 100) / 100; }
  P.snap = function () {
    var pl = this.plan, b = this.ball;
    return {
      t: r2(this.t), ph: this.phase, phT: r2(this.phaseT), m: r2(this.meter), tt: r2(this.tossT), st: this.serveTeam, srv: this.srv.slice(),
      sc: this.score, se: this.sets, sn: this.setNo, ss: this.setScores, w: this.winner, stt: this.status, na: this.nextAtk,
      b: [r2(b.x), r2(b.y), r2(b.z), r2(b.vx), r2(b.vy), r2(b.vz), b.spike ? 1 : 0, b.held ? 1 : 0, r2(b.spin)],
      pl: pl ? [pl.team, pl.idx, pl.kind, r2(pl.x), r2(pl.z), r2(pl.tc), pl.out ? 1 : 0, r2(pl.lx), r2(pl.lz), r2(pl.jumpAt), pl.touchNo] : null,
      p: this.players.map(function (p) { return [r2(p.x), r2(p.y), r2(p.z), r2(p.face), p.act, r2(p.actT), p.air ? 1 : 0, r2(p.run), p.buf > 0 ? 1 : 0]; }),
      stats: this.stats
    };
  };
  P.applySnap = function (s) {
    this.t = s.t; this.phase = s.ph; this.phaseT = s.phT; this.meter = s.m; this.tossT = s.tt; this.serveTeam = s.st; this.srv = s.srv;
    this.score = s.sc; this.sets = s.se; this.setNo = s.sn; this.setScores = s.ss; this.winner = s.w; this.status = s.stt; this.nextAtk = s.na; this.stats = s.stats;
    var b = this.ball, a = s.b; b.x = a[0]; b.y = a[1]; b.z = a[2]; b.vx = a[3]; b.vy = a[4]; b.vz = a[5]; b.spike = !!a[6]; b.held = !!a[7]; b.spin = a[8];
    var q = s.pl; this.plan = q ? { team: q[0], idx: q[1], kind: q[2], x: q[3], z: q[4], tc: q[5], out: !!q[6], lx: q[7], lz: q[8], jumpAt: q[9], touchNo: q[10] } : null;
    for (var i = 0; i < this.players.length && i < s.p.length; i++) {
      var p = this.players[i], v = s.p[i];
      p.x = v[0]; p.y = v[1]; p.z = v[2]; p.face = v[3]; p.act = v[4]; p.actT = v[5]; p.air = !!v[6]; p.run = v[7]; p.buf = v[8] ? 1 : 0;
    }
  };

  root.VB = { Sim: Sim, DIFF: DIFF, NAMES: NAMES, ROLE: ROLE, FS: FS, CX: CX, CZ: CZ, R: R, REACH: REACH, W: W, sgn: sgn };
  if (typeof module !== 'undefined' && module.exports) module.exports = root.VB;
})(typeof window !== 'undefined' ? window : globalThis);
