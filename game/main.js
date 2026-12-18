// Bóng Chuyền 3D — vòng lặp, giao diện 2D, điều khiển, âm thanh.
(function () {
  'use strict';
  var VB = window.VB, G3 = window.GFX3;
  var cv = document.getElementById('hud'), ctx = cv.getContext('2d'), gl = document.getElementById('gl');
  var Q = new URLSearchParams(location.search), MANUAL = Q.get('manual') === '1';
  var FONT = '"Be Vietnam Pro",sans-serif';
  var W = 800, H = 600, DPR = 1, U = 1;
  G3.init(gl);

  var store = (function () { try { return JSON.parse(localStorage.getItem('bongchuyen') || '{}'); } catch (e) { return {}; } })();
  function save() { try { localStorage.setItem('bongchuyen', JSON.stringify(store)); } catch (e) {} }
  store.diff = store.diff || 'normal'; store.format = store.format || 'quick'; store.wins = store.wins || {}; store.plays = store.plays || 0;

  var game = { scene: 'title', sim: null, t: 0, keys: {}, pad: { on: false, id: null, ox: 0, oy: 0, x: 0, y: 0 }, btn: {}, buttons: [], pops: [], hype: 0, shake: 0, paused: false, endT: 0, snap: true, help: 0 };
  window.game = game;
  var IS_TOUCH = ('ontouchstart' in window) || navigator.maxTouchPoints > 0;
  if (Q.get('touch') === '1') IS_TOUCH = true;

  function resize() {
    W = window.innerWidth; H = window.innerHeight; DPR = Math.min(window.devicePixelRatio || 1, 2);
    cv.width = W * DPR; cv.height = H * DPR; cv.style.width = W + 'px'; cv.style.height = H + 'px';
    gl.style.width = W + 'px'; gl.style.height = H + 'px';
    G3.resize(W, H); U = Math.min(W, H) / 400;
  }
  window.addEventListener('resize', resize); resize();

  // ---------- âm thanh ----------
  var AC = null;
  function audio() { if (AC || store.muted) return; try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) {} }
  function tone(f, d, type, vol, slide, delay) {
    if (!AC || store.muted) return; var t0 = AC.currentTime + (delay || 0), o = AC.createOscillator(), g = AC.createGain();
    o.type = type || 'sine'; o.frequency.setValueAtTime(f, t0); if (slide) o.frequency.exponentialRampToValueAtTime(slide, t0 + d);
    g.gain.setValueAtTime(vol || 0.1, t0); g.gain.exponentialRampToValueAtTime(0.0001, t0 + d); o.connect(g); g.connect(AC.destination); o.start(t0); o.stop(t0 + d + 0.03);
  }
  function noise(d, vol, freq, delay) {
    if (!AC || store.muted) return; var n = AC.sampleRate * d | 0, b = AC.createBuffer(1, n, AC.sampleRate), x = b.getChannelData(0);
    for (var i = 0; i < n; i++) x[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 2);
    var s = AC.createBufferSource(), g = AC.createGain(), f = AC.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq || 900; f.Q.value = 0.7;
    g.gain.value = vol || 0.3; s.buffer = b; s.connect(f); f.connect(g); g.connect(AC.destination); s.start(AC.currentTime + (delay || 0));
  }
  var SFX = {
    bump: function () { tone(180, 0.12, 'triangle', 0.25, 120); noise(0.06, 0.25, 700); },
    set: function () { tone(320, 0.1, 'triangle', 0.18, 260); noise(0.04, 0.15, 1400); },
    spike: function () { noise(0.16, 0.7, 1800); tone(110, 0.18, 'square', 0.12, 60); },
    block: function () { noise(0.12, 0.6, 600); tone(90, 0.2, 'square', 0.15, 50); },
    land: function () { noise(0.1, 0.35, 400); },
    whistle: function () { tone(2600, 0.32, 'sine', 0.06); tone(2680, 0.32, 'sine', 0.04); },
    cheer: function (big) { noise(big ? 1.6 : 0.9, big ? 0.22 : 0.12, 1100); noise(big ? 1.4 : 0.8, 0.1, 2400, 0.1); },
    groan: function () { tone(200, 0.6, 'sawtooth', 0.03, 140); noise(0.6, 0.06, 500); },
    tick: function () { tone(880, 0.05, 'square', 0.05); },
    win: function () { [523, 659, 784, 1047].forEach(function (f, i) { tone(f, 0.25, 'triangle', 0.12, 0, i * 0.12); }); },
    lose: function () { [392, 330, 262].forEach(function (f, i) { tone(f, 0.3, 'triangle', 0.1, 0, i * 0.16); }); }
  };

  // ---------- điều khiển ----------
  var MOVE = { KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd' };
  var pending = { act: false, tip: false };
  window.addEventListener('keydown', function (e) {
    audio();
    if (MOVE[e.code]) { game.keys[MOVE[e.code]] = true; e.preventDefault(); }
    if (e.repeat) return;
    press(e.code);
    if (e.code === 'Space' || e.code.indexOf('Arrow') === 0) e.preventDefault();
  });
  window.addEventListener('keyup', function (e) { if (MOVE[e.code]) game.keys[MOVE[e.code]] = false; });
  function press(code) {
    if (game.scene === 'play') {
      if (code === 'KeyP' || code === 'Escape') { game.paused = !game.paused; return; }
      if (game.paused) { if (code === 'Enter' || code === 'Space') game.paused = false; if (code === 'KeyQ') toTitle(); return; }
      if (code === 'KeyH') game.help = game.help > 0 ? 0 : 99;
    } else if (game.scene === 'title') {
      if (code === 'Digit1') setDiff('easy'); if (code === 'Digit2') setDiff('normal'); if (code === 'Digit3') setDiff('hard');
      if (code === 'KeyF') store.format = store.format === 'quick' ? 'bo3' : 'quick', save();
      if (code === 'Enter' || code === 'Space') startMatch();
    } else if (game.scene === 'over' && game.t - game.endT > 1) {
      if (code === 'Enter' || code === 'Space' || code === 'KeyR') startMatch();
      if (code === 'Escape') toTitle();
    }
    if (code === 'Mouse0' && game.scene === 'play' && !game.paused) pending.act = true;
    if (code === 'Mouse2' && game.scene === 'play' && !game.paused) pending.tip = true;
    if (code === 'KeyN') { store.muted = !store.muted; save(); if (!store.muted) audio(); }
  }
  game.press = press;
  game.hold = function (code, on) { if (MOVE[code]) game.keys[MOVE[code]] = on; };
  function setDiff(d) { store.diff = d; save(); SFX.tick(); }

  function hitBtn(p) {
    for (var i = game.buttons.length - 1; i >= 0; i--) { var b = game.buttons[i]; if (Math.hypot(p.x - b.x, p.y - b.y) <= b.r || (b.w && p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h)) return b; }
    return null;
  }
  function ptPos(e) { return { x: e.clientX, y: e.clientY }; }
  cv.addEventListener('pointerdown', function (e) {
    audio(); var p = ptPos(e); e.preventDefault();
    if (e.pointerType === 'touch') IS_TOUCH = true;
    var b = hitBtn(p);
    if (b) { if (b.fn) b.fn(); if (b.id) game.btn[b.id] = e.pointerId; return; }
    if (game.scene === 'play' && !game.paused && IS_TOUCH && p.x < W * 0.55 && !game.pad.on) {
      game.pad = { on: true, id: e.pointerId, ox: p.x, oy: p.y, x: p.x, y: p.y };
      cv.setPointerCapture && cv.setPointerCapture(e.pointerId);
    } else if (game.scene === 'play' && !IS_TOUCH && !game.paused) { if (e.button === 2) pending.tip = true; else pending.act = true; }
  });
  cv.addEventListener('pointermove', function (e) { if (e.pointerType === 'mouse') { game.mouse = { x: e.clientX, y: e.clientY }; } });
  cv.addEventListener('pointermove', function (e) { if (game.pad.on && e.pointerId === game.pad.id) { game.pad.x = e.clientX; game.pad.y = e.clientY; } });
  function up(e) { if (game.pad.on && e.pointerId === game.pad.id) game.pad.on = false; for (var k in game.btn) if (game.btn[k] === e.pointerId) delete game.btn[k]; }
  cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('blur', function () { game.keys = {}; game.pad.on = false; if (game.scene === 'play') game.paused = true; });

  game.mouse = null;
  // điểm chuột chỉ trên sân đối thủ (toạ độ luật); null nếu chuột không ở sân đối thủ
  function mouseAim() {
    if (!game.mouse || IS_TOUCH) return null;
    var p = G3.unproject(game.mouse.x, game.mouse.y);
    if (!p || p.z > -0.3) return null;
    return { x: Math.max(-4.3, Math.min(4.3, p.x)), z: Math.max(-8.8, Math.min(-0.6, p.z)) };
  }
  function aimView(sim) {
    if (game.scene !== 'play' || game.paused || IS_TOUCH) return null;
    var hk = sim.hint(); if (hk !== 'serve' && hk !== 'spike') return null;
    var a = mouseAim(); if (!a) return null;
    return { x: a.x, z: a.z, on: true };
  }
  function input() {
    var mx = (game.keys.r ? 1 : 0) - (game.keys.l ? 1 : 0), mz = (game.keys.d ? 1 : 0) - (game.keys.u ? 1 : 0);
    if (game.pad.on) {
      var dx = game.pad.x - game.pad.ox, dy = game.pad.y - game.pad.oy, R = 46 * U, d = Math.hypot(dx, dy);
      if (d > R) { game.pad.ox = game.pad.x - dx / d * R; game.pad.oy = game.pad.y - dy / d * R; dx = dx / d * R; dy = dy / d * R; d = R; }
      if (d > 6 * U) { mx = dx / R; mz = dy / R; }
    }
    var o = { mx: mx, mz: mz, act: pending.act, tip: pending.tip, aim: mouseAim() };
    pending.act = pending.tip = false;
    return o;
  }

  // ---------- cảnh ----------
  function startMatch() {
    var seed = Q.get('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
    game.sim = new VB.Sim({ diff: store.diff, format: store.format, seed: seed });
    game.scene = 'play'; game.paused = false; game.pops = []; game.snap = true; game.hype = 0; game.banner = null;
    game.help = store.plays < 2 ? 10 : 0;
    store.plays++; save();
    SFX.whistle();
  }
  function toTitle() { game.scene = 'title'; game.demo = new VB.Sim({ diff: 'normal', seed: 7 }); game.snap = true; }
  game.demo = new VB.Sim({ diff: 'normal', seed: 7 });

  // máy tự chơi cho màn tiêu đề
  function demoInput(sim) {
    var me = sim.pl(0, sim.ctrl), b = sim.ball, pl = sim.plan, inp = { mx: 0, mz: 0, act: false };
    function go(x, z) { var dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > 0.1) { inp.mx = dx / d; inp.mz = dz / d; } }
    if (sim.phase === 'serve' && sim.serveTeam === 0 && b.held && sim.phaseT > 1 && sim.meter > 0.66 && sim.meter < 0.78) inp.act = true;
    if (sim.phase === 'rally' && pl) {
      if (pl.team === 0 && pl.idx === sim.ctrl && pl.kind !== 'spike') { go(pl.x, pl.z); if (pl.tc - sim.t < 0.1 && !sim.buf) inp.act = true; }
      else if (pl.team === 0 && pl.kind === 'spike') { go(pl.x, sim.t < pl.jumpAt - 0.5 ? pl.z + 1.5 : pl.z + 0.3); if (sim.t >= pl.jumpAt) inp.act = true; }
      else if (pl.team === 1 && pl.kind === 'spike') { go(pl.x, 0.55); var at = sim.pl(1, pl.idx); if (at.air && sim.t - at.jumpT > 0.12) inp.act = true; }
    }
    return inp;
  }

  // ---------- sự kiện ----------
  var KIND_TXT = { dig: ['ĐỠ ĐẸP!', 'ĐỠ ĐƯỢC', 'CỨU BÓNG!'], spike: 'ĐẬP!', tip: 'BỎ NHỎ!', block: 'CHẮN!' };
  var REASON = { kill: 'Đập ăn điểm', ace: 'Phát bóng ăn điểm', block: 'Chắn bóng ăn điểm', out: 'Bóng ra ngoài', drop: 'Bóng chạm sân', in: 'Bóng chạm sân', net: 'Bóng vào lưới' };
  function pop(text, x, y, z, col, big) {
    var q = G3.project(x, y, z); game.pops.push({ text: text, x: q.x, y: q.y, t: 0, T: big ? 1.3 : 0.9, col: col || '#fff', big: big });
  }
  function handle(ev, sim, live) {
    if (!live) return;
    if (ev.type === 'touch') {
      if (ev.kind === 'spike') { SFX.spike(); game.shake = Math.max(game.shake, ev.team === 0 ? 0.18 : 0.28); if (ev.team === 0 && ev.q > 0.5) pop(ev.q > 0.85 ? 'ĐẬP CỰC MẠNH!' : 'ĐẬP!', ev.x, ev.y + 0.6, ev.z, '#ffd23f', ev.q > 0.85); }
      else if (ev.kind === 'tip') { SFX.set(); if (ev.team === 0) pop('BỎ NHỎ!', ev.x, ev.y + 0.6, ev.z, '#9cff57'); }
      else if (ev.kind === 'set') SFX.set();
      else if (ev.kind === 'block') { }
      else { SFX.bump(); if (ev.team === 0 && ev.human) pop(ev.q > 0.8 ? 'HOÀN HẢO' : ev.q > 0.5 ? 'TỐT' : ev.q > 0.2 ? 'TẠM' : 'HỎNG', ev.x, ev.y + 1, ev.z, ev.q > 0.8 ? '#6dff8a' : ev.q > 0.5 ? '#ffffff' : ev.q > 0.2 ? '#ffd23f' : '#ff6b6b'); }
    }
    if (ev.type === 'block') { SFX.block(); game.shake = 0.3; pop(ev.team === 0 ? 'CHẮN!' : 'BỊ CHẮN!', ev.x, ev.y + 0.6, 0, ev.team === 0 ? '#6dff8a' : '#ff6b6b', true); }
    if (ev.type === 'net') { SFX.land(); }
    if (ev.type === 'land') SFX.land();
    if (ev.type === 'whiff') pop('TRƯỢT', sim.pl(0, sim.ctrl).x, 2.4, sim.pl(0, sim.ctrl).z, '#ff9a9a');
    if (ev.type === 'serve' && ev.team === 0) {
      var t = { ace: ['PHÁT MẠNH!', '#6dff8a'], soft: ['PHÁT AN TOÀN', '#ffffff'], net: ['VÀO LƯỚI!', '#ff6b6b'], long: ['QUÁ MẠNH!', '#ff6b6b'] }[ev.quality];
      var s = sim.pl(0, VB.SV); pop(t[0], s.x, 2.6, s.z, t[1]); SFX.bump();
    } else if (ev.type === 'serve') SFX.bump();
    if (ev.type === 'point') {
      SFX.whistle(); var mine = ev.team === 0;
      setTimeout(function () { if (mine) SFX.cheer(ev.reason === 'kill' || ev.reason === 'ace' || ev.reason === 'block'); else SFX.groan(); }, 150);
      game.hype = mine ? 1 : 0.3;
      game.banner = { text: mine ? 'ĐIỂM CHO BẠN' : 'ĐIỂM CHO MÁY', sub: REASON[ev.reason] || '', col: mine ? '#4f8dff' : '#ff5a5a', t: 0 };
      if (ev.setPoint) game.banner.sub2 = 'THẮNG SET';
    }
    if (ev.type === 'set') { game.banner = { text: ev.match ? (ev.team === 0 ? 'BẠN THẮNG TRẬN!' : 'MÁY THẮNG TRẬN') : (ev.team === 0 ? 'BẠN THẮNG SET!' : 'MÁY THẮNG SET'), sub: 'Set ' + ev.sets[0] + ' - ' + ev.sets[1], col: ev.team === 0 ? '#4f8dff' : '#ff5a5a', t: 0, big: true }; }
    if (ev.type === 'match') {
      game.scene = 'over'; game.endT = game.t; var won = ev.team === 0;
      if (won) { store.wins[store.diff] = (store.wins[store.diff] || 0) + 1; SFX.win(); } else SFX.lose();
      save();
    }
  }

  // ---------- cập nhật ----------
  function update(dt) {
    game.t += dt;
    if (game.shake > 0) game.shake = Math.max(0, game.shake - dt * 1.2);
    if (game.hype > 0) game.hype = Math.max(0, game.hype - dt * 0.4);
    if (game.help > 0 && game.help < 90) game.help -= dt;
    for (var i = game.pops.length - 1; i >= 0; i--) { game.pops[i].t += dt; if (game.pops[i].t > game.pops[i].T) game.pops.splice(i, 1); }
    if (game.banner) { game.banner.t += dt; if (game.banner.t > (game.banner.big ? 2.8 : 1.9)) game.banner = null; }
    var sim = game.scene === 'title' ? game.demo : game.sim;
    if (!sim) return;
    if (game.scene === 'play' && game.paused) return;
    var inp = game.scene === 'title' ? demoInput(sim) : game.scene === 'play' ? (game.autoplay ? demoInput(sim) : input()) : {};
    sim.step(dt, inp);
    for (var j = 0; j < sim.events.length; j++) handle(sim.events[j], sim, game.scene !== 'title');
    sim.events.length = 0;
    if (game.scene === 'title' && sim.status === 'over') game.demo = new VB.Sim({ diff: 'normal', seed: (Math.random() * 1e6) | 0 });
  }

  // ---------- vẽ HUD ----------
  function txt(s, x, y, size, col, align, weight, stroke) {
    ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.16); ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
    ctx.fillStyle = col || '#fff'; ctx.fillText(s, x, y);
  }
  function rrect(x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function button(x, y, w, h, label, fn, active, sub) {
    rrect(x, y, w, h, Math.min(14, h / 2.5) * 1, active ? '#ffd23f' : 'rgba(14,20,36,0.82)', active ? null : 'rgba(255,255,255,0.25)');
    txt(label, x + w / 2, y + h / 2 - (sub ? h * 0.13 : 0), Math.min(h * 0.38, 22 * U), active ? '#1a1306' : '#fff');
    if (sub) txt(sub, x + w / 2, y + h * 0.72, Math.min(h * 0.22, 12 * U), active ? '#3b2c08' : 'rgba(255,255,255,0.65)', 'center', 600);
    game.buttons.push({ x: x, y: y, w: w, h: h, fn: fn });
  }

  function drawScore(sim) {
    var s = 1, w = Math.min(340 * U, W - 20), h = 46 * U, x = (W - w) / 2, y = 10 * U + (window.SAFE_TOP || 0);
    rrect(x, y, w, h, 12 * U, 'rgba(10,14,26,0.85)');
    rrect(x + 4 * U, y + 4 * U, w * 0.36, h - 8 * U, 9 * U, '#2f6fe4'); rrect(x + w - 4 * U - w * 0.36, y + 4 * U, w * 0.36, h - 8 * U, 9 * U, '#e23b3b');
    txt('BẠN', x + 4 * U + w * 0.13, y + h / 2, 15 * U, '#fff'); txt('MÁY', x + w - 4 * U - w * 0.13, y + h / 2, 15 * U, '#fff');
    txt(sim.score[0], x + 4 * U + w * 0.29, y + h / 2, 24 * U, '#ffd23f', 'center', 800); txt(sim.score[1], x + w - 4 * U - w * 0.29, y + h / 2, 24 * U, '#ffd23f', 'center', 800);
    txt('SET ' + (sim.setNo + 1), x + w / 2, y + h * 0.33, 11 * U, 'rgba(255,255,255,0.7)', 'center', 700);
    txt(sim.sets[0] + ' - ' + sim.sets[1], x + w / 2, y + h * 0.68, 14 * U, '#fff', 'center', 800);
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(sim.serveTeam === 0 ? x + 4 * U + w * 0.36 + 9 * U : x + w - 4 * U - w * 0.36 - 9 * U, y + h / 2, 3.5 * U, 0, 7); ctx.fill();
    var tg = sim.setTarget(); txt('Tới ' + tg + ' điểm, cách 2', W / 2, y + h + 10 * U, 10 * U, 'rgba(255,255,255,0.6)', 'center', 600);
  }
  var HINT_PC = {
    serve: 'Rê chuột vào sân đối thủ để chọn chỗ phát • CLICK TRÁI khi thanh lực vào vùng xanh',
    dig: 'WASD chạy vào vòng tròn • CLICK TRÁI khi bóng xuống ngang hông',
    out: 'Bóng sắp ra ngoài — đứng yên cũng được điểm!',
    spike: 'Chạy tới vòng vàng • rê chuột chọn chỗ đập • CLICK TRÁI bật nhảy đập • CLICK PHẢI bỏ nhỏ',
    free: 'Bóng chạm thứ 3: chạy vào vòng, CLICK TRÁI đẩy bóng sang',
    block: 'Đối thủ sắp đập: đứng trước người đập, CLICK TRÁI nhảy chắn',
    wait: 'Đối thủ phát bóng…', ready: ''
  };
  var HINT_TOUCH = {
    serve: 'Bấm ĐẬP khi thanh lực vào vùng xanh • kéo cần để nhắm',
    dig: 'Kéo cần chạy vào vòng • bấm ĐỠ khi bóng xuống ngang hông',
    out: 'Bóng sắp ra ngoài — đứng yên cũng được điểm!',
    spike: 'Chạy tới vòng vàng • bấm ĐẬP để bật nhảy • BỎ NHỎ để thả nhẹ',
    free: 'Chạy vào vòng, bấm ĐỠ đẩy bóng sang',
    block: 'Đứng trước người đập, bấm CHẮN để nhảy chắn',
    wait: 'Đối thủ phát bóng…', ready: ''
  };
  function drawPlay(sim) {
    drawScore(sim);
    // thanh lực phát bóng
    if (sim.phase === 'serve' && sim.serveTeam === 0 && sim.ball.held) {
      var bw = Math.min(300 * U, W * 0.7), bh = 18 * U, bx = (W - bw) / 2, by = H * 0.62;
      rrect(bx - 4, by - 4, bw + 8, bh + 8, 10, 'rgba(10,14,26,0.85)');
      ctx.fillStyle = '#ff5a5a'; ctx.fillRect(bx, by, bw * 0.33, bh);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(bx + bw * 0.33, by, bw * 0.31, bh);
      ctx.fillStyle = '#6dff8a'; ctx.fillRect(bx + bw * 0.64, by, bw * 0.16, bh);
      ctx.fillStyle = '#ffd23f'; ctx.fillRect(bx + bw * 0.8, by, bw * 0.13, bh);
      ctx.fillStyle = '#ff5a5a'; ctx.fillRect(bx + bw * 0.93, by, bw * 0.07, bh);
      var mx = bx + bw * sim.meter; ctx.fillStyle = '#fff'; ctx.fillRect(mx - 3, by - 6, 6, bh + 12);
      txt('LỰC PHÁT BÓNG', W / 2, by - 16 * U, 12 * U, '#fff', 'center', 800, 'rgba(0,0,0,0.6)');
    }
    // chữ nổi
    for (var i = 0; i < game.pops.length; i++) {
      var p = game.pops[i], k = p.t / p.T, sz = (p.big ? 30 : 20) * U * (k < 0.15 ? 0.6 + k / 0.15 * 0.4 : 1);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1;
      txt(p.text, p.x, p.y - k * 40 * U, sz, p.col, 'center', 800, 'rgba(0,0,0,0.75)');
      ctx.globalAlpha = 1;
    }
    // băng rôn điểm
    if (game.banner) {
      var b = game.banner, a = Math.min(1, b.t * 5, ((b.big ? 2.8 : 1.9) - b.t) * 4), bh2 = (b.big ? 92 : 64) * U, y = H * 0.3;
      ctx.globalAlpha = Math.max(0, a);
      var grd = ctx.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.2, b.col); grd.addColorStop(0.8, b.col); grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd; ctx.fillRect(0, y - bh2 / 2, W, bh2);
      txt(b.text, W / 2 + (1 - Math.min(1, b.t * 4)) * 80, y - bh2 * 0.12, (b.big ? 36 : 26) * U, '#fff', 'center', 800, 'rgba(0,0,0,0.35)');
      txt(b.sub + (b.sub2 ? '  •  ' + b.sub2 : ''), W / 2, y + bh2 * 0.28, 13 * U, 'rgba(255,255,255,0.92)', 'center', 700);
      ctx.globalAlpha = 1;
    }
    // gợi ý
    var hk = sim.hint(), H_ = IS_TOUCH ? HINT_TOUCH : HINT_PC, hs = H_[hk] || '';
    if (hs && sim.phase !== 'dead') {
      var hy = IS_TOUCH ? H - 150 * U : H - 34 * U;
      ctx.font = '700 ' + 13 * U + 'px ' + FONT; var tw = Math.min(W - 20, ctx.measureText(hs).width + 30 * U);
      rrect((W - tw) / 2, hy - 15 * U, tw, 30 * U, 15 * U, 'rgba(10,14,26,0.72)');
      txt(hs, W / 2, hy, Math.min(13 * U, (W - 30) / hs.length * 1.9), hk === 'block' ? '#ffb4b4' : hk === 'spike' ? '#ffd23f' : '#fff', 'center', 700);
    }
    // nút cảm ứng
    if (IS_TOUCH) {
      var big = 52 * U, sm = 34 * U, cx = W - 78 * U, cy = H - 84 * U, lbl = hk === 'block' ? 'CHẮN' : hk === 'spike' ? 'ĐẬP' : hk === 'serve' ? 'PHÁT' : 'ĐỠ';
      ctx.fillStyle = game.btn.act ? 'rgba(255,210,63,0.95)' : 'rgba(255,210,63,0.78)'; ctx.beginPath(); ctx.arc(cx, cy, big, 0, 7); ctx.fill();
      ctx.lineWidth = 3; ctx.strokeStyle = 'rgba(255,255,255,0.8)'; ctx.stroke();
      txt(lbl, cx, cy, 20 * U, '#1a1306', 'center', 800);
      game.buttons.push({ x: cx, y: cy, r: big * 1.15, id: 'act', fn: function () { pending.act = true; } });
      var tx = cx - 92 * U, ty = cy + 18 * U;
      ctx.fillStyle = 'rgba(14,20,36,0.75)'; ctx.beginPath(); ctx.arc(tx, ty, sm, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.5)'; ctx.stroke();
      txt('BỎ NHỎ', tx, ty, 11 * U, '#9cff57', 'center', 800);
      game.buttons.push({ x: tx, y: ty, r: sm * 1.1, id: 'tip', fn: function () { pending.tip = true; } });
      // cần gạt
      var px = game.pad.on ? game.pad.ox : 92 * U, py = game.pad.on ? game.pad.oy : H - 96 * U;
      ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(px, py, 46 * U, 0, 7); ctx.fill(); ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.stroke();
      var kx = game.pad.on ? game.pad.x : px, ky = game.pad.on ? game.pad.y : py, dd = Math.hypot(kx - px, ky - py);
      if (dd > 46 * U) { kx = px + (kx - px) / dd * 46 * U; ky = py + (ky - py) / dd * 46 * U; }
      ctx.fillStyle = 'rgba(255,255,255,0.6)'; ctx.beginPath(); ctx.arc(kx, ky, 20 * U, 0, 7); ctx.fill();
    }
    // nút tạm dừng
    var pz = 36 * U; rrect(W - pz - 10 * U, 10 * U, pz, pz, 9 * U, 'rgba(10,14,26,0.7)');
    ctx.fillStyle = '#fff'; ctx.fillRect(W - pz - 10 * U + pz * 0.33, 10 * U + pz * 0.28, pz * 0.12, pz * 0.44); ctx.fillRect(W - pz - 10 * U + pz * 0.55, 10 * U + pz * 0.28, pz * 0.12, pz * 0.44);
    game.buttons.push({ x: W - pz - 10 * U, y: 10 * U, w: pz, h: pz, fn: function () { game.paused = !game.paused; } });
    if (!IS_TOUCH) txt(store.diff === 'easy' ? 'DỄ' : store.diff === 'hard' ? 'KHÓ' : 'VỪA', 14 * U, 22 * U, 12 * U, 'rgba(255,255,255,0.7)', 'left', 800);
    if (game.help > 0 && sim.phase === 'serve') drawHelp();
    if (game.paused) drawPause();
  }
  function drawHelp() {
    var lines = IS_TOUCH ? ['Kéo cần bên trái để chạy', 'Nút vàng: phát / đỡ / đập / chắn', 'Vòng trắng = chỗ bóng rơi', 'Vòng vàng = chỗ bật nhảy đập']
      : ['WASD: chạy', 'Chuột trái: phát / đỡ / đập / chắn', 'Rê chuột vào sân đối thủ: chọn chỗ đập, phát', 'Chuột phải: bỏ nhỏ  •  Esc: tạm dừng', 'Vòng trắng = chỗ bóng rơi, vòng vàng = chỗ đập'];
    var w = Math.min(300 * U, W - 20), h = (lines.length * 18 + 20) * U, x = 10 * U, y = 70 * U;
    if (IS_TOUCH || W < 700) x = (W - w) / 2;
    ctx.globalAlpha = Math.min(1, game.help);
    rrect(x, y, w, h, 12 * U, 'rgba(10,14,26,0.8)');
    lines.forEach(function (l, i) { txt(l, x + 12 * U, y + 19 * U + i * 18 * U, 10.5 * U, i === 1 ? '#ffd23f' : '#fff', 'left', 600); });
    ctx.globalAlpha = 1;
  }
  function drawPause() {
    ctx.fillStyle = 'rgba(8,10,20,0.72)'; ctx.fillRect(0, 0, W, H);
    txt('TẠM DỪNG', W / 2, H * 0.33, 34 * U, '#fff', 'center', 800);
    var bw = Math.min(240 * U, W * 0.7), bh = 48 * U;
    button((W - bw) / 2, H * 0.45, bw, bh, 'Chơi tiếp', function () { game.paused = false; }, true);
    button((W - bw) / 2, H * 0.45 + bh + 12 * U, bw, bh, store.muted ? 'Bật tiếng' : 'Tắt tiếng', function () { store.muted = !store.muted; save(); audio(); });
    button((W - bw) / 2, H * 0.45 + 2 * (bh + 12 * U), bw, bh, 'Về màn chính', toTitle);
  }
  function speaker(cx, cy, s, muted) {
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.moveTo(cx - s * 0.5, cy - s * 0.18); ctx.lineTo(cx - s * 0.22, cy - s * 0.18); ctx.lineTo(cx + s * 0.08, cy - s * 0.45); ctx.lineTo(cx + s * 0.08, cy + s * 0.45); ctx.lineTo(cx - s * 0.22, cy + s * 0.18); ctx.lineTo(cx - s * 0.5, cy + s * 0.18); ctx.fill();
    ctx.strokeStyle = muted ? '#ff6b6b' : '#fff'; ctx.lineWidth = Math.max(2, s * 0.1); ctx.beginPath();
    if (muted) { ctx.moveTo(cx + s * 0.22, cy - s * 0.2); ctx.lineTo(cx + s * 0.55, cy + s * 0.2); ctx.moveTo(cx + s * 0.55, cy - s * 0.2); ctx.lineTo(cx + s * 0.22, cy + s * 0.2); }
    else { ctx.arc(cx + s * 0.1, cy, s * 0.3, -0.8, 0.8); ctx.moveTo(cx + s * 0.1 + s * 0.5 * Math.cos(-0.8), cy + s * 0.5 * Math.sin(-0.8)); ctx.arc(cx + s * 0.1, cy, s * 0.5, -0.8, 0.8); }
    ctx.stroke();
  }
  function drawTitle() {
    var grd = ctx.createLinearGradient(0, 0, 0, H); grd.addColorStop(0, 'rgba(8,12,26,0.25)'); grd.addColorStop(0.5, 'rgba(8,12,26,0.55)'); grd.addColorStop(1, 'rgba(8,12,26,0.9)');
    ctx.fillStyle = grd; ctx.fillRect(0, 0, W, H);
    var ty = H * 0.15, ts = Math.min(56 * U, W / 8.5);
    txt('BÓNG CHUYỀN', W / 2, ty, ts, '#ffd23f', 'center', 800, '#1a1306');
    txt('3D • 4 ĐẤU 4', W / 2, ty + ts * 0.72, 15 * U, '#fff', 'center', 800, 'rgba(0,0,0,0.5)');
    var bw = Math.min(100 * U, (W - 60) / 3), bh = 50 * U, gap = 10 * U, y = Math.max(ty + ts * 0.72 + 50 * U, H * 0.36), x0 = W / 2 - (bw * 3 + gap * 2) / 2;
    txt('ĐỘ KHÓ', W / 2, y - 18 * U, 12 * U, 'rgba(255,255,255,0.75)', 'center', 800);
    [['easy', 'DỄ'], ['normal', 'VỪA'], ['hard', 'KHÓ']].forEach(function (d, i) {
      var wn = store.wins[d[0]] || 0;
      button(x0 + i * (bw + gap), y, bw, bh, d[1], function () { setDiff(d[0]); }, store.diff === d[0], wn ? 'đã thắng ' + wn : ' ');
    });
    var fy = y + bh + 34 * U, fw = bw * 1.5 + gap / 2;
    txt('THỂ THỨC', W / 2, fy - 14 * U, 12 * U, 'rgba(255,255,255,0.75)', 'center', 800);
    button(W / 2 - fw - gap / 2, fy, fw, 44 * U, '1 set 15 điểm', function () { store.format = 'quick'; save(); SFX.tick(); }, store.format === 'quick');
    button(W / 2 + gap / 2, fy, fw, 44 * U, '3 set (25-25-15)', function () { store.format = 'bo3'; save(); SFX.tick(); }, store.format === 'bo3');
    var sw = Math.min(240 * U, W * 0.8), sy = fy + 44 * U + 22 * U;
    var pulse = 1 + Math.sin(game.t * 4) * 0.025;
    ctx.save(); ctx.translate(W / 2, sy + 30 * U); ctx.scale(pulse, pulse); ctx.translate(-W / 2, -(sy + 30 * U));
    rrect((W - sw) / 2, sy, sw, 56 * U, 28 * U, '#ffd23f'); txt('VÀO TRẬN', W / 2, sy + 28 * U, 22 * U, '#1a1306', 'center', 800);
    ctx.restore();
    game.buttons.push({ x: (W - sw) / 2, y: sy, w: sw, h: 56 * U, fn: startMatch });
    txt(IS_TOUCH ? 'Kéo cần bên trái để chạy, nút vàng để đỡ, đập, chắn' : 'WASD để chạy • chuột trái để đỡ, đập, chắn • rê chuột để nhắm chỗ đập', W / 2, Math.min(H - 14 * U, sy + 76 * U), 11 * U, 'rgba(255,255,255,0.7)', 'center', 600);
    // tắt tiếng
    var mz = 34 * U; rrect(W - mz - 10 * U, 10 * U, mz, mz, 9 * U, 'rgba(10,14,26,0.7)'); speaker(W - mz / 2 - 10 * U, 10 * U + mz / 2, mz * 0.5, store.muted);
    game.buttons.push({ x: W - mz - 10 * U, y: 10 * U, w: mz, h: mz, fn: function () { store.muted = !store.muted; save(); audio(); } });
  }
  function drawOver(sim) {
    var won = sim.winner === 0, k = Math.min(1, (game.t - game.endT) * 2);
    ctx.fillStyle = 'rgba(8,10,20,' + 0.6 * k + ')'; ctx.fillRect(0, 0, W, H);
    var w = Math.min(380 * U, W - 24), h = 330 * U, x = (W - w) / 2, y = H * 0.5 - h / 2 + (1 - k) * 40;
    ctx.globalAlpha = k;
    rrect(x, y, w, h, 18 * U, 'rgba(14,20,36,0.96)', won ? '#ffd23f' : '#ff5a5a');
    txt(won ? 'CHIẾN THẮNG!' : 'THUA RỒI', W / 2, y + 40 * U, 32 * U, won ? '#ffd23f' : '#ff8a8a', 'center', 800);
    txt((store.diff === 'easy' ? 'Dễ' : store.diff === 'hard' ? 'Khó' : 'Vừa') + ' • ' + (store.format === 'bo3' ? '3 set' : '1 set'), W / 2, y + 70 * U, 12 * U, 'rgba(255,255,255,0.7)', 'center', 600);
    var sc = sim.setScores.map(function (s) { return s[0] + '-' + s[1]; }).join('   ');
    txt(sc, W / 2, y + 104 * U, 26 * U, '#fff', 'center', 800);
    var st = sim.stats, rows = [['Đập ăn điểm', st.kills], ['Chắn ăn điểm', st.blocks], ['Phát bóng ăn điểm', st.aces], ['Lần đỡ bóng', st.digs]];
    rows.forEach(function (r, i) { txt(r[0], x + 30 * U, y + 144 * U + i * 26 * U, 14 * U, 'rgba(255,255,255,0.8)', 'left', 600); txt(String(r[1]), x + w - 30 * U, y + 144 * U + i * 26 * U, 16 * U, '#ffd23f', 'right', 800); });
    var bw = (w - 50 * U) / 2;
    if (game.t - game.endT > 1) {
      button(x + 20 * U, y + h - 64 * U, bw, 46 * U, 'Đấu lại', startMatch, true);
      button(x + 30 * U + bw, y + h - 64 * U, bw, 46 * U, 'Màn chính', toTitle);
    }
    ctx.globalAlpha = 1;
    if (won) confettiDraw();
  }
  var conf = [];
  function confettiDraw() {
    if (conf.length < 120) for (var i = 0; i < 4; i++) conf.push({ x: Math.random() * W, y: -10, vy: 80 + Math.random() * 120, vx: (Math.random() - 0.5) * 60, r: Math.random() * 6, c: ['#ffd23f', '#4f8dff', '#ff5a5a', '#6dff8a', '#fff'][i % 5] });
    for (i = conf.length - 1; i >= 0; i--) { var c = conf[i]; c.y += c.vy / 60; c.x += c.vx / 60; c.r += 0.1; ctx.fillStyle = c.c; ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.r); ctx.fillRect(-4 * U, -2 * U, 8 * U, 4 * U); ctx.restore(); if (c.y > H + 10) conf.splice(i, 1); }
  }

  function render(dt) {
    var sim = game.scene === 'title' ? game.demo : game.sim;
    G3.draw(sim, { shake: game.shake, hype: game.hype, snap: game.snap, aim: sim ? aimView(sim) : null }, dt, game.t);
    cv.style.cursor = game.scene === 'play' && !game.paused ? 'crosshair' : 'default'; game.snap = false;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H); game.buttons = [];
    if (game.scene === 'title') drawTitle();
    else if (game.scene === 'play') drawPlay(sim);
    else if (game.scene === 'over') { drawPlay(sim); game.buttons = []; drawOver(sim); }
  }

  // ---------- vòng lặp ----------
  var DT = 1 / 60, last = 0;
  function frame(now) {
    var clk = window.GAME_CLOCK ? window.GAME_CLOCK.now() * 1000 : now;
    if (!last) last = clk;
    var d = Math.min(0.1, (clk - last) / 1000); last = clk;
    // chia khung thành các lát ≤ 1/60s cộng đúng bằng thời gian thực (mượt trên màn 90/120Hz)
    var n = Math.ceil(d / DT - 1e-6); if (n > 0) { var hh = d / n; for (var i = 0; i < n; i++) update(hh); }
    render(d);
    requestAnimationFrame(frame);
  }
  var pend = 0; game.step = function (n, draw) { n = n || 1; for (var i = 0; i < n; i++) update(DT); pend += n * DT; if (draw !== false) { render(Math.min(pend, 0.25)); pend = 0; } };
  game.start = startMatch;
  if (Q.get('scene') === 'play') startMatch();
  if (!MANUAL) requestAnimationFrame(frame); else render(DT);
})();
