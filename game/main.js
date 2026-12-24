// Bóng Chuyền 3D — vòng lặp, sảnh chờ, chơi qua mạng, giao diện trong trận, âm thanh.
// Mỗi người điều khiển đúng MỘT nhân vật (ô). Ô trống do máy chơi.
(function () {
  'use strict';
  var VB = window.VB, G3 = window.GFX3;
  var cv = document.getElementById('hud'), ctx = cv.getContext('2d'), gl = document.getElementById('gl'), ui = document.getElementById('ui');
  var Q = new URLSearchParams(location.search), MANUAL = Q.get('manual') === '1';
  var FONT = '"Be Vietnam Pro",sans-serif';
  var W = 800, H = 600, DPR = 1, U = 1;
  var WS_URL = Q.get('ws') || (location.hostname === 'bongchuyen.tanninh.id.vn' ? 'wss://bongchuyen-ws.tanninh.id.vn/ws' : 'ws://' + (location.hostname || '127.0.0.1') + ':8106/ws');
  G3.init(gl);

  var store = (function () { try { return JSON.parse(localStorage.getItem('bongchuyen') || '{}'); } catch (e) { return {}; } })();
  function save() { try { localStorage.setItem('bongchuyen', JSON.stringify(store)); } catch (e) {} }
  if (!store.id) { store.id = Array.from(crypto.getRandomValues(new Uint8Array(8)), function (x) { return x.toString(16).padStart(2, '0'); }).join(''); }
  store.name = store.name || ''; store.plays = store.plays || 0;
  store.solo = store.solo || { n: 4, mode: 'coop', diff: 'normal', format: 'quick', slot: 0 };
  save();

  // scene: menu | lobby | play | over
  var game = { scene: 'menu', sim: null, me: -1, t: 0, keys: {}, pops: [], hype: 0, shake: 0, paused: false, endT: 0, snap: true, help: 0, online: false, room: null, mouse: null };
  window.game = game;
  game.demo = new VB.Sim({ n: 4, diff: 'normal', seed: 7 });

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

  // ---------- điều khiển: WASD + chuột ----------
  var MOVE = { KeyA: 'l', KeyD: 'r', KeyW: 'u', KeyS: 'd' };
  var pending = { act: false, tip: false };
  function typing(e) { var t = e.target; return t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA'); }
  window.addEventListener('keydown', function (e) {
    if (typing(e)) return;
    audio();
    if (MOVE[e.code]) { game.keys[MOVE[e.code]] = true; e.preventDefault(); }
    if (e.repeat) return;
    press(e.code);
  });
  window.addEventListener('keyup', function (e) { if (MOVE[e.code]) game.keys[MOVE[e.code]] = false; });
  function press(code) {
    if (game.scene === 'play') {
      if (code === 'Escape' || code === 'KeyP') { game.paused = !game.paused; return; }
      if (game.paused) return;
      if (code === 'KeyH') game.help = game.help > 0 ? 0 : 99;
      if (code === 'Mouse0') pending.act = true;
      if (code === 'Mouse2') pending.tip = true;
    }
    if (code === 'KeyN') { store.muted = !store.muted; save(); if (!store.muted) audio(); }
  }
  game.press = press;
  game.hold = function (code, on) { if (MOVE[code]) game.keys[MOVE[code]] = on; };

  var buttons = [];
  function hitBtn(p) { for (var i = buttons.length - 1; i >= 0; i--) { var b = buttons[i]; if (p.x >= b.x && p.x <= b.x + b.w && p.y >= b.y && p.y <= b.y + b.h) return b; } return null; }
  cv.addEventListener('pointerdown', function (e) {
    audio(); e.preventDefault();
    var b = hitBtn({ x: e.clientX, y: e.clientY });
    if (b) { b.fn(); return; }
    if (game.scene === 'play' && !game.paused) press(e.button === 2 ? 'Mouse2' : 'Mouse0');
  });
  cv.addEventListener('pointermove', function (e) { game.mouse = { x: e.clientX, y: e.clientY }; });
  cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
  window.addEventListener('blur', function () { game.keys = {}; if (game.scene === 'play' && !game.online) game.paused = true; });

  function myPlayer() { return game.sim && game.me >= 0 ? game.sim.players[game.me] : null; }
  // điểm chuột trên sân đối thủ (toạ độ thế giới), null nếu chuột không nằm trên sân đối thủ
  function mouseAim() {
    var me = myPlayer(); if (!game.mouse || !me) return null;
    var p = G3.unproject(game.mouse.x, game.mouse.y); if (!p) return null;
    var os = VB.sgn(1 - me.team);
    if (p.z * os < 0.3) return null;
    return { x: Math.max(-4.3, Math.min(4.3, p.x)), z: os * Math.max(0.6, Math.min(8.8, Math.abs(p.z))) };
  }
  function aimView(sim) {
    if (game.scene !== 'play' || game.paused || game.me < 0) return null;
    var hk = sim.hint(game.me); if (hk !== 'serve' && hk !== 'spike') return null;
    var a = mouseAim(); return a ? { x: a.x, z: a.z, on: true } : null;
  }
  // WASD theo hướng máy quay: W luôn là chạy về phía lưới
  function input() {
    var me = myPlayer(), F = me && me.team === 1 ? -1 : 1;
    var kx = (game.keys.r ? 1 : 0) - (game.keys.l ? 1 : 0), kz = (game.keys.d ? 1 : 0) - (game.keys.u ? 1 : 0);
    var o = { mx: kx * F, mz: kz * F, act: pending.act, tip: pending.tip, aim: mouseAim() };
    pending.act = pending.tip = false;
    return o;
  }

  // ---------- chơi một mình (máy chơi các ô còn lại) ----------
  function startSolo() {
    var s = store.solo, seed = Q.get('seed') ? +Q.get('seed') : (Math.random() * 1e9) | 0;
    var slot = Math.min(s.slot, (s.mode === 'coop' ? s.n : 2 * s.n) - 1);
    game.online = false; game.room = null; game.me = slot;
    game.sim = new VB.Sim({ n: s.n, humans: [slot], diff: s.diff, format: s.format, seed: seed });
    beginPlay();
  }
  function beginPlay() {
    game.scene = 'play'; game.paused = false; game.pops = []; game.snap = true; game.hype = 0; game.banner = null;
    game.help = store.plays < 3 ? 12 : 0; store.plays++; save();
    hideUI(); SFX.whistle();
  }
  game.start = function (opts) { if (opts) Object.assign(store.solo, opts); startSolo(); };

  // ---------- chơi qua mạng ----------
  var net = { ws: null, code: null, wantCode: null, retry: 0, lastSnapAt: 0, sentAt: 0, last: null, ping: 0 };
  function connect(onOpen) {
    if (net.ws && net.ws.readyState <= 1) { if (net.ws.readyState === 1) onOpen(); else net.ws.addEventListener('open', onOpen, { once: true }); return; }
    var ws = new WebSocket(WS_URL); net.ws = ws;
    ws.addEventListener('open', function () { net.retry = 0; onOpen(); });
    ws.addEventListener('message', function (e) { var m; try { m = JSON.parse(e.data); } catch (x) { return; } onNet(m); });
    ws.addEventListener('close', function () {
      if (net.ws !== ws) return; net.ws = null;
      if (game.online && net.code) { // tự nối lại
        setStatus('Mất kết nối, đang nối lại…');
        setTimeout(function () { if (game.online) joinRoom(net.code); }, Math.min(5000, 600 * ++net.retry));
      }
    });
    ws.addEventListener('error', function () { if (!game.online) setStatus('Không nối được máy chủ phòng. Thử lại sau ít phút.'); });
  }
  function sendNet(o) { if (net.ws && net.ws.readyState === 1) net.ws.send(JSON.stringify(o)); }
  function askName() {
    var el = document.getElementById('nm'); var v = el ? el.value.trim() : store.name;
    if (!v) { setStatus('Nhập tên của bạn trước đã'); if (el) el.focus(); return null; }
    store.name = v.slice(0, 16); save(); return store.name;
  }
  function createRoom() { var n = askName(); if (!n) return; game.online = true; connect(function () { sendNet({ t: 'create', id: store.id, name: n }); }); }
  function joinRoom(code) {
    var n = store.name || askName(); if (!n) return;
    code = String(code || '').trim().toUpperCase(); if (!/^[A-Z0-9]{6}$/.test(code)) { setStatus('Mã phòng gồm 6 ký tự'); return; }
    game.online = true; net.wantCode = code;
    connect(function () { sendNet({ t: 'join', id: store.id, name: n, code: code }); });
  }
  function leaveRoom() {
    game.online = false; net.code = null; game.room = null;
    if (net.ws) try { net.ws.close(); } catch (e) {}
    net.ws = null; history.replaceState(null, '', location.pathname); toMenu();
  }
  function mySlotInRoom(r) { var m = r && r.members.filter(function (x) { return x.id === store.id; })[0]; return m ? m.slot : -1; }
  function onNet(m) {
    if (m.t === 'hello') { net.code = m.code; if (location.search.indexOf(m.code) < 0) history.replaceState(null, '', '?p=' + m.code); }
    else if (m.t === 'err') { setStatus(m.msg); if (!net.code) game.online = false; }
    else if (m.t === 'room') {
      game.room = m.room;
      if (m.room.state !== 'play' && (game.scene === 'play' || game.scene === 'over')) { if (game.scene === 'play') { game.scene = 'over'; game.endT = game.t; } }
      if (game.scene === 'menu' || game.scene === 'lobby') showLobby();
      else if (game.scene === 'over') renderOverButtons();
    }
    else if (m.t === 'start') {
      var r = m.room; game.room = r; game.me = mySlotInRoom(r);
      game.sim = new VB.Sim({ n: r.settings.n, humans: r.members.filter(function (x) { return x.slot >= 0; }).map(function (x) { return x.slot; }), diff: r.settings.diff, format: r.settings.format });
      game.sim.events.length = 0; net.last = null;
      beginPlay();
    }
    else if (m.t === 's' && game.sim && game.online) {
      game.sim.applySnap(m.s); net.lastSnapAt = performance.now();
      for (var i = 0; i < m.ev.length; i++) handle(m.ev[i], game.sim, true);
    }
  }
  // gửi thao tác lên máy chủ: ngay khi có thay đổi, và đều đặn 10 lần/giây
  function netInput() {
    var o = input(), now = performance.now(), l = net.last;
    var changed = !l || o.act || o.tip || o.mx !== l.mx || o.mz !== l.mz || (o.aim ? 1 : 0) !== (l.aim ? 1 : 0) || (o.aim && l.aim && Math.hypot(o.aim.x - l.aim.x, o.aim.z - l.aim.z) > 0.25);
    if (changed || now - net.sentAt > 100) { sendNet({ t: 'in', mx: o.mx, mz: o.mz, act: o.act, tip: o.tip, aim: o.aim ? { x: +o.aim.x.toFixed(2), z: +o.aim.z.toFixed(2) } : null }); net.sentAt = now; net.last = o; }
    // dự đoán nhân vật mình chạy ngay trên máy mình cho đỡ trễ
    var me = myPlayer();
    if (me && !me.air && game.sim.phase !== 'dead') { me.x += o.mx * 6.6 / 60 * 0.5; me.z += o.mz * 6.6 / 60 * 0.5; }
  }

  // ---------- sự kiện trong trận ----------
  var REASON = { kill: 'Đập ăn điểm', ace: 'Phát bóng ăn điểm', block: 'Chắn bóng ăn điểm', out: 'Bóng ra ngoài', drop: 'Bóng chạm sân', in: 'Bóng chạm sân', net: 'Bóng vào lưới' };
  var TEAM_TXT = ['XANH', 'ĐỎ'], TEAM_COL = ['#4f8dff', '#ff5a5a'];
  function myTeam() { var me = myPlayer(); return me ? me.team : 0; }
  function nameOf(slot) {
    if (game.online && game.room) { var m = game.room.members.filter(function (x) { return x.slot === slot; })[0]; if (m) return m.name; }
    if (!game.online && slot === game.me) return store.name || 'Bạn';
    return null;
  }
  function pop(text, x, y, z, col, big) { var q = G3.project(x, y, z); game.pops.push({ text: text, x: q.x, y: q.y, t: 0, T: big ? 1.3 : 0.9, col: col || '#fff', big: big }); }
  function handle(ev, sim, live) {
    if (!live) return;
    var mine = ev.slot === game.me, mt = myTeam();
    if (ev.type === 'touch') {
      if (ev.kind === 'spike') { SFX.spike(); game.shake = Math.max(game.shake, ev.team === mt ? 0.18 : 0.28); if (ev.human && ev.q > 0.5) pop((mine ? '' : (nameOf(ev.slot) || '') + ': ') + (ev.q > 0.85 ? 'ĐẬP CỰC MẠNH!' : 'ĐẬP!'), ev.x, ev.y + 0.6, ev.z, '#ffd23f', ev.q > 0.85 && mine); }
      else if (ev.kind === 'tip') { SFX.set(); if (ev.human) pop('BỎ NHỎ!', ev.x, ev.y + 0.6, ev.z, '#9cff57'); }
      else if (ev.kind === 'set') SFX.set();
      else if (ev.kind !== 'block') { SFX.bump(); if (mine) pop(ev.q > 0.8 ? 'HOÀN HẢO' : ev.q > 0.5 ? 'TỐT' : ev.q > 0.2 ? 'TẠM' : 'HỎNG', ev.x, ev.y + 1, ev.z, ev.q > 0.8 ? '#6dff8a' : ev.q > 0.5 ? '#ffffff' : ev.q > 0.2 ? '#ffd23f' : '#ff6b6b'); }
    }
    if (ev.type === 'block') { SFX.block(); game.shake = 0.3; pop(ev.team === mt ? 'CHẮN!' : 'BỊ CHẮN!', ev.x, ev.y + 0.6, 0, ev.team === mt ? '#6dff8a' : '#ff6b6b', true); }
    if (ev.type === 'net' || ev.type === 'land') SFX.land();
    if (ev.type === 'whiff' && mine) { var me = myPlayer(); if (me) pop('TRƯỢT', me.x, 2.4, me.z, '#ff9a9a'); }
    if (ev.type === 'serve') {
      SFX.bump();
      if (mine) { var t = { ace: ['PHÁT MẠNH!', '#6dff8a'], soft: ['PHÁT AN TOÀN', '#ffffff'], net: ['VÀO LƯỚI!', '#ff6b6b'], long: ['QUÁ MẠNH!', '#ff6b6b'] }[ev.quality]; var s = sim.players[ev.slot]; pop(t[0], s.x, 2.6, s.z, t[1]); }
    }
    if (ev.type === 'point') {
      SFX.whistle(); var good = ev.team === mt;
      setTimeout(function () { if (good) SFX.cheer(ev.reason === 'kill' || ev.reason === 'ace' || ev.reason === 'block'); else SFX.groan(); }, 150);
      game.hype = good ? 1 : 0.3;
      game.banner = { text: 'ĐIỂM CHO ĐỘI ' + TEAM_TXT[ev.team], sub: REASON[ev.reason] || '', col: TEAM_COL[ev.team], t: 0 };
      if (ev.setPoint) game.banner.sub2 = 'THẮNG SET';
    }
    if (ev.type === 'set') game.banner = { text: 'ĐỘI ' + TEAM_TXT[ev.team] + (ev.match ? ' THẮNG TRẬN!' : ' THẮNG SET!'), sub: 'Set ' + ev.sets[0] + ' - ' + ev.sets[1], col: TEAM_COL[ev.team], t: 0, big: true };
    if (ev.type === 'match') {
      game.scene = 'over'; game.endT = game.t;
      if (game.me < 0 || ev.team === mt) SFX.win(); else SFX.lose();
      renderOverButtons();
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
    if (game.scene === 'menu' || game.scene === 'lobby') {
      var d = game.demo; d.step(dt, {}); d.events.length = 0;
      if (d.status === 'over') game.demo = new VB.Sim({ n: 4, diff: 'normal', seed: (Math.random() * 1e6) | 0 });
      return;
    }
    var sim = game.sim; if (!sim) return;
    if (game.online) {
      if (game.scene === 'play') netInput();
      // giữa hai lần nhận trạng thái: cho bóng bay tiếp theo vật lý để hình mượt
      var b = sim.ball; if (!b.held) { b.x += b.vx * dt; b.z += b.vz * dt; b.y = Math.max(VB.R, b.y + b.vy * dt); b.vy -= sim.g * dt; b.spin += dt * Math.hypot(b.vx, b.vz) * 3; }
      sim.players.forEach(function (p) { p.actT += dt; });
      return;
    }
    if (game.scene === 'play' && game.paused) return;
    var inp = {}; if (game.scene === 'play' && game.me >= 0) inp[game.me] = game.autoplay ? autoInput(sim, game.me) : input();
    sim.step(dt, inp);
    for (var j = 0; j < sim.events.length; j++) handle(sim.events[j], sim, true);
    sim.events.length = 0;
  }
  // tự chơi (dùng khi kiểm thử)
  function autoInput(sim, slot) {
    var me = sim.players[slot], b = sim.ball, pl = sim.plan, sg = VB.sgn(me.team), inp = { mx: 0, mz: 0, act: false, aim: game.autoAim || null };
    function go(x, z) { var dx = x - me.x, dz = z - me.z, d = Math.hypot(dx, dz); if (d > 0.1) { inp.mx = dx / d; inp.mz = dz / d; } }
    var hk = sim.hint(slot);
    if (hk === 'serve' && b.held && sim.phaseT > 1 && sim.meter > 0.66 && sim.meter < 0.78) inp.act = true;
    if (sim.phase === 'rally' && pl) {
      if (sim.isAttacker(me)) { if (pl.kind === 'spike') { go(pl.x, sim.t < pl.jumpAt - 0.5 ? pl.z + sg * 1.5 : pl.z + sg * 0.3); if (sim.t >= pl.jumpAt) inp.act = true; } }
      else if (pl.team === me.team && pl.idx === me.idx) { go(pl.x, pl.z); if (pl.tc - sim.t < 0.1 && me.buf <= 0) inp.act = true; }
      else if (hk === 'block' && pl.kind === 'spike') { go(pl.x, sg * 0.55); var at = sim.pl(pl.team, pl.idx); if (at.air && sim.t - at.jumpT > 0.12) inp.act = true; }
      else { var f = sim.formation(me.team)[me.idx], w = VB.W(me.team, f[0], f[1]); go(w.x, w.z); }
    }
    return inp;
  }

  // ---------- vẽ HUD trong trận ----------
  function txt(s, x, y, size, col, align, weight, stroke) {
    ctx.font = (weight || 800) + ' ' + size + 'px ' + FONT; ctx.textAlign = align || 'center'; ctx.textBaseline = 'middle';
    if (stroke) { ctx.lineJoin = 'round'; ctx.lineWidth = Math.max(3, size * 0.16); ctx.strokeStyle = stroke; ctx.strokeText(s, x, y); }
    ctx.fillStyle = col || '#fff'; ctx.fillText(s, x, y);
  }
  function rrect(x, y, w, h, r, fill, stroke) {
    ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
    if (fill) { ctx.fillStyle = fill; ctx.fill(); } if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 2; ctx.stroke(); }
  }
  function drawScore(sim) {
    var w = Math.min(340 * U, W - 20), h = 46 * U, x = (W - w) / 2, y = 10 * U;
    rrect(x, y, w, h, 12 * U, 'rgba(10,14,26,0.85)');
    rrect(x + 4 * U, y + 4 * U, w * 0.36, h - 8 * U, 9 * U, '#2f6fe4'); rrect(x + w - 4 * U - w * 0.36, y + 4 * U, w * 0.36, h - 8 * U, 9 * U, '#e23b3b');
    var mt = myTeam(), coop = game.online ? game.room && game.room.settings.mode === 'coop' : store.solo.mode === 'coop';
    var l0 = coop ? (mt === 0 ? 'ĐỘI MÌNH' : 'XANH') : 'XANH', l1 = coop ? 'MÁY' : 'ĐỎ';
    txt(l0, x + 4 * U + w * 0.13, y + h / 2, 13 * U, '#fff'); txt(l1, x + w - 4 * U - w * 0.13, y + h / 2, 13 * U, '#fff');
    txt(sim.score[0], x + 4 * U + w * 0.29, y + h / 2, 24 * U, '#ffd23f'); txt(sim.score[1], x + w - 4 * U - w * 0.29, y + h / 2, 24 * U, '#ffd23f');
    txt('SET ' + (sim.setNo + 1), x + w / 2, y + h * 0.33, 11 * U, 'rgba(255,255,255,0.7)', 'center', 700);
    txt(sim.sets[0] + ' - ' + sim.sets[1], x + w / 2, y + h * 0.68, 14 * U, '#fff');
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.arc(sim.serveTeam === 0 ? x + 4 * U + w * 0.36 + 9 * U : x + w - 4 * U - w * 0.36 - 9 * U, y + h / 2, 3.5 * U, 0, 7); ctx.fill();
    txt('Tới ' + sim.setTarget() + ' điểm, cách 2', W / 2, y + h + 10 * U, 10 * U, 'rgba(255,255,255,0.6)', 'center', 600);
  }
  var HINT = {
    serve: 'Rê chuột vào sân đối thủ để chọn chỗ phát • CLICK TRÁI khi thanh lực vào vùng xanh',
    dig: 'WASD chạy vào vòng tròn • CLICK TRÁI khi bóng xuống ngang hông',
    set: 'Chạm thứ 2: chạy vào vòng tròn • CLICK TRÁI chuyền bóng lên cho đồng đội đập',
    out: 'Bóng sắp ra ngoài — đứng yên cũng được điểm!',
    spike: 'Chạy tới vòng vàng • rê chuột chọn chỗ đập • CLICK TRÁI bật nhảy đập • CLICK PHẢI bỏ nhỏ',
    free: 'Chạm thứ 3: chạy vào vòng, CLICK TRÁI đẩy bóng sang',
    block: 'Đối thủ sắp đập: đứng trước người đập, CLICK TRÁI nhảy chắn',
    wait: 'Đối thủ phát bóng…'
  };
  function drawNames(sim) {
    // tên người thật trên đầu nhân vật của họ
    for (var i = 0; i < sim.players.length; i++) {
      if (i === game.me) continue; var nm = nameOf(i); if (!nm) continue;
      var p = sim.players[i], q = G3.project(p.x, p.y + 2.45, p.z); if (!q.vis) continue;
      txt(nm, q.x, q.y, 11 * U, p.team === 0 ? '#a9c7ff' : '#ffb4b4', 'center', 800, 'rgba(0,0,0,0.7)');
    }
  }
  function drawPlay(sim) {
    drawNames(sim);
    drawScore(sim);
    var me = myPlayer();
    if (sim.phase === 'serve' && me && sim.server() === me && sim.ball.held) {
      var bw = Math.min(300 * U, W * 0.5), bh = 16 * U, bx = (W - bw) / 2, by = H - 92 * U;
      rrect(bx - 4, by - 4, bw + 8, bh + 8, 10, 'rgba(10,14,26,0.85)');
      [[0, 0.33, '#ff5a5a'], [0.33, 0.31, '#ffd23f'], [0.64, 0.16, '#6dff8a'], [0.8, 0.13, '#ffd23f'], [0.93, 0.07, '#ff5a5a']].forEach(function (z) { ctx.fillStyle = z[2]; ctx.fillRect(bx + bw * z[0], by, bw * z[1], bh); });
      ctx.fillStyle = '#fff'; ctx.fillRect(bx + bw * sim.meter - 3, by - 6, 6, bh + 12);
      txt('LỰC PHÁT BÓNG', W / 2, by - 14 * U, 11 * U, '#fff', 'center', 800, 'rgba(0,0,0,0.6)');
    }
    for (var i = 0; i < game.pops.length; i++) {
      var p = game.pops[i], k = p.t / p.T, sz = (p.big ? 30 : 20) * U * (k < 0.15 ? 0.6 + k / 0.15 * 0.4 : 1);
      ctx.globalAlpha = k > 0.7 ? (1 - k) / 0.3 : 1; txt(p.text, p.x, p.y - k * 40 * U, sz, p.col, 'center', 800, 'rgba(0,0,0,0.75)'); ctx.globalAlpha = 1;
    }
    if (game.banner) {
      var b = game.banner, a = Math.min(1, b.t * 5, ((b.big ? 2.8 : 1.9) - b.t) * 4), bh2 = (b.big ? 92 : 64) * U, y = H * 0.3;
      ctx.globalAlpha = Math.max(0, a);
      var grd = ctx.createLinearGradient(0, 0, W, 0); grd.addColorStop(0, 'rgba(0,0,0,0)'); grd.addColorStop(0.2, b.col); grd.addColorStop(0.8, b.col); grd.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = grd; ctx.fillRect(0, y - bh2 / 2, W, bh2);
      txt(b.text, W / 2, y - bh2 * 0.12, (b.big ? 36 : 26) * U, '#fff', 'center', 800, 'rgba(0,0,0,0.35)');
      txt(b.sub + (b.sub2 ? '  •  ' + b.sub2 : ''), W / 2, y + bh2 * 0.28, 13 * U, 'rgba(255,255,255,0.92)', 'center', 700);
      ctx.globalAlpha = 1;
    }
    var hk = game.me >= 0 ? sim.hint(game.me) : '', hs = HINT[hk] || '';
    if (game.me < 0) hs = 'Bạn đang xem trận này. Trận sau hãy chọn một ô trong sảnh chờ để vào chơi.';
    if (hs && sim.phase !== 'dead') {
      var hy = H - 34 * U; ctx.font = '700 ' + 13 * U + 'px ' + FONT; var tw = Math.min(W - 20, ctx.measureText(hs).width + 30 * U);
      rrect((W - tw) / 2, hy - 15 * U, tw, 30 * U, 15 * U, 'rgba(10,14,26,0.72)');
      txt(hs, W / 2, hy, 13 * U, hk === 'block' ? '#ffb4b4' : hk === 'spike' ? '#ffd23f' : '#fff', 'center', 700);
    }
    // góc trái: vai của mình, phòng
    if (me) {
      var role = VB.ROLE[sim.n][me.idx];
      txt('Bạn: ' + role + ' • đội ' + (me.team === 0 ? 'Xanh' : 'Đỏ'), 14 * U, 22 * U, 11 * U, me.team === 0 ? '#a9c7ff' : '#ffb4b4', 'left', 800);
    }
    if (game.online && net.code) txt('Phòng ' + net.code + (net.ws && net.ws.readyState === 1 ? '' : ' • đang nối lại…'), 14 * U, 38 * U, 10 * U, 'rgba(255,255,255,0.6)', 'left', 700);
    var pz = 32 * U; rrect(W - pz - 10 * U, 10 * U, pz, pz, 9 * U, 'rgba(10,14,26,0.7)');
    ctx.fillStyle = '#fff'; ctx.fillRect(W - pz - 10 * U + pz * 0.33, 10 * U + pz * 0.28, pz * 0.12, pz * 0.44); ctx.fillRect(W - pz - 10 * U + pz * 0.55, 10 * U + pz * 0.28, pz * 0.12, pz * 0.44);
    buttons.push({ x: W - pz - 10 * U, y: 10 * U, w: pz, h: pz, fn: function () { game.paused = !game.paused; } });
    if (game.help > 0 && sim.phase === 'serve') drawHelp();
    if (game.paused) drawPause();
  }
  function drawHelp() {
    var lines = ['WASD: chạy (W là chạy về phía lưới)', 'Chuột trái: phát / đỡ / chuyền / đập / chắn', 'Rê chuột vào sân đối thủ: chọn chỗ đập, phát', 'Chuột phải: bỏ nhỏ  •  Esc: menu', 'Vòng trắng = chỗ bóng rơi, vòng vàng = chỗ đập'];
    var w = Math.min(310 * U, W - 20), h = (lines.length * 18 + 20) * U, x = 10 * U, y = 54 * U;
    ctx.globalAlpha = Math.min(1, game.help);
    rrect(x, y, w, h, 12 * U, 'rgba(10,14,26,0.8)');
    lines.forEach(function (l, i) { txt(l, x + 12 * U, y + 19 * U + i * 18 * U, 10.5 * U, i === 1 ? '#ffd23f' : '#fff', 'left', 600); });
    ctx.globalAlpha = 1;
  }
  function cbutton(x, y, w, h, label, fn, active) {
    rrect(x, y, w, h, 12, active ? '#ffd23f' : 'rgba(14,20,36,0.85)', active ? null : 'rgba(255,255,255,0.25)');
    txt(label, x + w / 2, y + h / 2, Math.min(h * 0.38, 20 * U), active ? '#1a1306' : '#fff');
    buttons.push({ x: x, y: y, w: w, h: h, fn: fn });
  }
  function drawPause() {
    ctx.fillStyle = 'rgba(8,10,20,0.72)'; ctx.fillRect(0, 0, W, H);
    txt(game.online ? 'MENU' : 'TẠM DỪNG', W / 2, H * 0.33, 34 * U, '#fff');
    if (game.online) txt('Trận vẫn đang chạy cho mọi người', W / 2, H * 0.33 + 30 * U, 12 * U, 'rgba(255,255,255,0.7)', 'center', 600);
    var bw = Math.min(240 * U, W * 0.7), bh = 46 * U, y = H * 0.45;
    cbutton((W - bw) / 2, y, bw, bh, game.online ? 'Quay lại trận' : 'Chơi tiếp', function () { game.paused = false; }, true);
    cbutton((W - bw) / 2, y + bh + 12 * U, bw, bh, store.muted ? 'Bật tiếng' : 'Tắt tiếng', function () { store.muted = !store.muted; save(); audio(); });
    if (game.online && game.room && game.room.host === store.id) cbutton((W - bw) / 2, y + 2 * (bh + 12 * U), bw, bh, 'Dừng trận, về sảnh chờ', function () { sendNet({ t: 'stop' }); });
    else cbutton((W - bw) / 2, y + 2 * (bh + 12 * U), bw, bh, game.online ? 'Rời phòng' : 'Về màn chính', game.online ? leaveRoom : toMenu);
  }
  function drawOver(sim) {
    var mt = myTeam(), won = game.me >= 0 && sim.winner === mt, k = Math.min(1, (game.t - game.endT) * 2);
    ctx.fillStyle = 'rgba(8,10,20,' + 0.6 * k + ')'; ctx.fillRect(0, 0, W, H);
    var w = Math.min(420 * U, W - 24), h = 300 * U, x = (W - w) / 2, y = H * 0.42 - h / 2;
    ctx.globalAlpha = k;
    rrect(x, y, w, h, 18 * U, 'rgba(14,20,36,0.96)', TEAM_COL[Math.max(0, sim.winner)]);
    txt(game.me < 0 ? 'ĐỘI ' + TEAM_TXT[sim.winner] + ' THẮNG' : won ? 'CHIẾN THẮNG!' : 'THUA RỒI', W / 2, y + 40 * U, 30 * U, won || game.me < 0 ? '#ffd23f' : '#ff8a8a');
    txt(sim.setScores.map(function (s) { return s[0] + '-' + s[1]; }).join('   '), W / 2, y + 80 * U, 24 * U, '#fff');
    var rows = [['Đập ăn điểm', 'kills'], ['Chắn ăn điểm', 'blocks'], ['Phát bóng ăn điểm', 'aces'], ['Lần đỡ bóng', 'digs']];
    txt('XANH', x + w - 110 * U, y + 112 * U, 11 * U, '#a9c7ff'); txt('ĐỎ', x + w - 40 * U, y + 112 * U, 11 * U, '#ffb4b4');
    rows.forEach(function (r, i) {
      var yy = y + 136 * U + i * 24 * U;
      txt(r[0], x + 26 * U, yy, 13 * U, 'rgba(255,255,255,0.8)', 'left', 600);
      txt(String(sim.stats[0][r[1]]), x + w - 110 * U, yy, 15 * U, '#ffd23f'); txt(String(sim.stats[1][r[1]]), x + w - 40 * U, yy, 15 * U, '#ffd23f');
    });
    ctx.globalAlpha = 1;
  }
  function renderOverButtons() {
    if (game.scene !== 'over') return;
    var host = game.online && game.room && game.room.host === store.id;
    var html = '<div class="over-actions">';
    if (!game.online) html += '<button class="primary" data-a="again">Đấu lại</button><button data-a="menu">Màn chính</button>';
    else html += '<button class="primary" data-a="lobby">Về sảnh chờ' + (host ? '' : ' (chờ chủ phòng bắt đầu)') + '</button><button data-a="leave">Rời phòng</button>';
    html += '</div>';
    ui.innerHTML = html; ui.className = 'over';
    ui.onclick = function (e) {
      var a = e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return;
      if (a === 'again') startSolo(); else if (a === 'menu') toMenu(); else if (a === 'lobby') showLobby(); else if (a === 'leave') leaveRoom();
    };
  }

  // ---------- màn chính & sảnh chờ (HTML) ----------
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]; }); }
  function hideUI() { ui.innerHTML = ''; ui.className = 'hidden'; ui.onclick = null; }
  function setStatus(s) { var el = document.getElementById('status'); if (el) el.textContent = s; }
  function toMenu() {
    game.scene = 'menu'; game.sim = null; game.me = -1; game.snap = true; game.paused = false;
    ui.className = 'menu';
    ui.innerHTML =
      '<div class="card">' +
      '<h2>BÓNG CHUYỀN <span>3D</span></h2>' +
      '<p class="sub">Mỗi người điều khiển một cầu thủ. Từ 1 đấu 1 tới 4 đấu 4, ô trống do máy chơi.</p>' +
      '<label class="lbl" for="nm">Tên của bạn</label>' +
      '<input id="nm" maxlength="16" placeholder="Ví dụ: Ninh" value="' + esc(store.name) + '">' +
      '<div class="row"><button class="primary" data-a="create">Tạo phòng chơi cùng bạn bè</button></div>' +
      '<div class="row join"><input id="code" maxlength="6" placeholder="Mã phòng" autocomplete="off"><button data-a="join">Vào phòng</button></div>' +
      '<div class="row"><button data-a="solo">Chơi một mình với máy</button></div>' +
      '<p id="status" class="status" role="status"></p>' +
      '<p class="keys">WASD chạy • chuột trái đỡ, chuyền, đập, chắn • rê chuột chọn chỗ đập • chuột phải bỏ nhỏ</p>' +
      '</div>';
    ui.onclick = function (e) {
      var a = e.target.getAttribute && e.target.getAttribute('data-a'); if (!a) return; audio();
      if (a === 'create') createRoom();
      else if (a === 'join') { if (askName()) joinRoom(document.getElementById('code').value); }
      else if (a === 'solo') { var n = document.getElementById('nm').value.trim(); if (n) { store.name = n.slice(0, 16); save(); } showSoloLobby(); }
    };
    document.getElementById('code').addEventListener('keydown', function (e) { if (e.key === 'Enter' && askName()) joinRoom(e.target.value); });
  }

  // bảng ô: mỗi đội một cột, mỗi ô là một vai; bấm ô để ngồi
  function slotsHTML(st, members, meId) {
    var cols = st.mode === 'coop' ? [0] : [0, 1], h = '<div class="teams' + (cols.length === 1 ? ' one' : '') + '">';
    cols.forEach(function (t) {
      h += '<div class="team t' + t + '"><div class="tname">' + (st.mode === 'coop' ? 'Đội của nhóm (Xanh)' : t === 0 ? 'Đội Xanh' : 'Đội Đỏ') + '</div>';
      for (var i = 0; i < st.n; i++) {
        var slot = t * st.n + i, m = members.filter(function (x) { return x.slot === slot; })[0];
        var who = m ? esc(m.name) + (m.id === meId ? ' (bạn)' : '') + (m.online === false ? ' • rớt mạng' : '') : 'Máy chơi';
        h += '<button class="slot' + (m ? ' taken' : '') + (m && m.id === meId ? ' me' : '') + '" data-slot="' + slot + '"' + (m && m.id !== meId ? ' disabled' : '') + '>' +
          '<span class="role">' + VB.ROLE[st.n][i] + '</span><span class="who">' + who + '</span></button>';
      }
      h += '</div>';
    });
    if (st.mode === 'coop') h += '<div class="team t1 cpu"><div class="tname">Đội Máy (Đỏ)</div><p>' + st.n + ' cầu thủ do máy điều khiển</p></div>';
    return h + '</div>';
  }
  function settingsHTML(st, canEdit) {
    function seg(key, opts) {
      return '<div class="seg">' + opts.map(function (o) { return '<button data-set="' + key + '" data-v="' + o[0] + '" class="' + (String(st[key]) === String(o[0]) ? 'on' : '') + '"' + (canEdit ? '' : ' disabled') + '>' + o[1] + '</button>'; }).join('') + '</div>';
    }
    return '<div class="settings">' +
      '<div class="set"><span>Số người mỗi đội</span>' + seg('n', [[1, '1'], [2, '2'], [3, '3'], [4, '4']]) + '</div>' +
      '<div class="set"><span>Cách xếp đội</span>' + seg('mode', [['vs', 'Tự chọn đội (bạn bè đấu nhau)'], ['coop', 'Cả nhóm chung đội đấu máy']]) + '</div>' +
      '<div class="set"><span>Máy chơi mức</span>' + seg('diff', [['easy', 'Dễ'], ['normal', 'Vừa'], ['hard', 'Khó']]) + '</div>' +
      '<div class="set"><span>Thể thức</span>' + seg('format', [['quick', '1 set 15 điểm'], ['bo3', '3 set (25-25-15)']]) + '</div>' +
      '</div>';
  }
  function showLobby() {
    var r = game.room; if (!r) return;
    game.scene = 'lobby'; game.sim = null; game.me = -1; game.paused = false;
    var host = r.host === store.id, link = location.origin + location.pathname + '?p=' + r.code;
    ui.className = 'lobby';
    ui.innerHTML = '<div class="card wide">' +
      '<div class="lhead"><h3>Phòng <b>' + r.code + '</b></h3>' +
      '<div class="share"><input readonly value="' + esc(link) + '" id="link"><button data-a="copy">Chép link mời</button></div></div>' +
      settingsHTML(r.settings, host) +
      '<p class="tip">Bấm vào một ô để ngồi vào vị trí đó. Ô ghi "Máy chơi" sẽ do máy điều khiển.' + (host ? '' : ' Chỉ chủ phòng đổi được cài đặt.') + '</p>' +
      slotsHTML(r.settings, r.members, store.id) +
      '<div class="watch">' + r.members.filter(function (m) { return m.slot < 0; }).map(function (m) { return '<span>' + esc(m.name) + ' đang xem</span>'; }).join('') + '</div>' +
      '<div class="row end"><button data-a="leave">Rời phòng</button><button data-slot="-1">Chỉ xem</button>' +
      (host ? '<button class="primary" data-a="start">Bắt đầu trận</button>' : '<span class="waiting">Chờ chủ phòng bắt đầu…</span>') + '</div>' +
      '<p id="status" class="status" role="status"></p></div>';
    ui.onclick = function (e) {
      var el = e.target.closest ? e.target.closest('button') : e.target; if (!el) return; audio();
      var a = el.getAttribute('data-a'), sl = el.getAttribute('data-slot'), sk = el.getAttribute('data-set');
      if (sl !== null) { sendNet({ t: 'slot', slot: +sl }); SFX.tick(); }
      else if (sk) { var v = el.getAttribute('data-v'), o = {}; o[sk] = sk === 'n' ? +v : v; sendNet({ t: 'settings', settings: o }); SFX.tick(); }
      else if (a === 'start') sendNet({ t: 'start' });
      else if (a === 'leave') leaveRoom();
      else if (a === 'copy') { var li = document.getElementById('link'); li.select(); (navigator.clipboard ? navigator.clipboard.writeText(li.value) : Promise.reject()).then(function () { setStatus('Đã chép link, gửi cho bạn bè để vào phòng.'); }, function () { document.execCommand('copy'); setStatus('Đã chép link.'); }); }
    };
  }
  function showSoloLobby() {
    var st = store.solo; game.scene = 'lobby'; game.online = false;
    var me = { id: 'me', name: store.name || 'Bạn', slot: Math.min(st.slot, (st.mode === 'coop' ? st.n : 2 * st.n) - 1) };
    ui.className = 'lobby';
    ui.innerHTML = '<div class="card wide"><div class="lhead"><h3>Chơi một mình</h3></div>' +
      settingsHTML(st, true).replace('Tự chọn đội (bạn bè đấu nhau)', 'Mình vào đội Xanh hoặc Đỏ').replace('Cả nhóm chung đội đấu máy', 'Mình ở đội Xanh') +
      '<p class="tip">Bấm vào ô bạn muốn chơi. Các ô còn lại do máy điều khiển.</p>' +
      slotsHTML(st, [me], 'me') +
      '<div class="row end"><button data-a="back">Quay lại</button><button class="primary" data-a="go">Vào trận</button></div></div>';
    ui.onclick = function (e) {
      var el = e.target.closest ? e.target.closest('button') : e.target; if (!el) return; audio();
      var a = el.getAttribute('data-a'), sl = el.getAttribute('data-slot'), sk = el.getAttribute('data-set');
      if (sl !== null && +sl >= 0) { st.slot = +sl; save(); showSoloLobby(); SFX.tick(); }
      else if (sk) { var v = el.getAttribute('data-v'); st[sk] = sk === 'n' ? +v : v; st.slot = Math.min(st.slot, (st.mode === 'coop' ? st.n : 2 * st.n) - 1); save(); showSoloLobby(); SFX.tick(); }
      else if (a === 'go') startSolo();
      else if (a === 'back') toMenu();
    };
  }

  function render(dt) {
    buttons = [];
    var sim = game.scene === 'menu' || game.scene === 'lobby' ? game.demo : game.sim;
    if (!sim) sim = game.demo;
    G3.draw(sim, { me: sim === game.demo ? -1 : game.me, shake: game.shake, hype: game.hype, snap: game.snap, aim: sim === game.demo ? null : aimView(sim) }, dt, game.t);
    cv.style.cursor = game.scene === 'play' && !game.paused ? 'crosshair' : 'default'; game.snap = false;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0); ctx.clearRect(0, 0, W, H);
    if (game.scene === 'play') drawPlay(sim);
    else if (game.scene === 'over') { drawPlay(sim); buttons = []; drawOver(sim); }
  }

  // ---------- vòng lặp ----------
  var DT = 1 / 60, last = 0;
  function frame(now) {
    var clk = window.GAME_CLOCK ? window.GAME_CLOCK.now() * 1000 : now;
    if (!last) last = clk;
    G3.pace((clk - last) / 1000); var d = Math.min(0.1, (clk - last) / 1000); last = clk;
    var n = Math.ceil(d / DT - 1e-6); if (n > 0) { var hh = d / n; for (var i = 0; i < n; i++) update(hh); }
    render(d);
    requestAnimationFrame(frame);
  }
  var pend = 0; game.step = function (n, draw) { n = n || 1; for (var i = 0; i < n; i++) update(DT); pend += n * DT; if (draw !== false) { render(Math.min(pend, 0.25)); pend = 0; } };
  game.net = net; game.joinRoom = joinRoom; game.createRoom = createRoom; game.sendNet = sendNet;

  toMenu();
  if (Q.get('p')) { if (store.name) joinRoom(Q.get('p')); else { document.getElementById('code').value = Q.get('p').toUpperCase(); setStatus('Nhập tên rồi bấm "Vào phòng"'); document.getElementById('nm').focus(); } }
  else if (Q.get('scene') === 'play') startSolo();
  if (!MANUAL) requestAnimationFrame(frame); else render(DT);
})();
