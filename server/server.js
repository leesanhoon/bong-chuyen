'use strict';
// Máy chủ phòng Bóng Chuyền 3D: node server/server.js [--port 8106]
// Máy chủ chạy luật (logic.js) cho mỗi phòng, nhận thao tác của từng người, gửi trạng thái 20 lần/giây.
const http = require('http');
const crypto = require('crypto');
const { WebSocketServer } = require('ws');
require('../game/config.js');
const VB = require('../game/logic.js');

const PORT = Number(process.argv[process.argv.indexOf('--port') + 1]) || Number(process.env.PORT) || 8106;
const TICK = 1 / 60, SEND_EVERY = 3; // 60 bước/giây, gửi 20 lần/giây
const ALLOWED_ORIGIN = /^https?:\/\/(bongchuyen\.tanninh\.id\.vn|127\.0\.0\.1(:\d+)?|localhost(:\d+)?)$/;
const rooms = new Map();

function code6() { const A = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; let s; do { s = ''; for (let i = 0; i < 6; i++) s += A[crypto.randomInt(A.length)]; } while (rooms.has(s)); return s; }
function cleanName(s) { return String(s || '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, 16) || 'Người chơi'; }
function send(ws, o) { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); }

class Room {
  constructor(hostId) {
    this.code = code6(); this.hostId = hostId; this.created = Date.now(); this.active = Date.now();
    this.settings = { n: 4, mode: 'vs', diff: 'normal', format: 'quick' }; // mode: vs = tự chọn đội, coop = cả nhóm chung đội Xanh đấu máy
    this.members = new Map(); // id -> { id, name, ws, slot (-1 = xem), online }
    this.sim = null; this.state = 'lobby'; this.inputs = {}; this.timer = null; this.tick = 0; this.events = [];
  }
  maxSlots() { return this.settings.mode === 'coop' ? this.settings.n : this.settings.n * 2; }
  slotOk(slot) { return Number.isInteger(slot) && slot >= 0 && slot < this.maxSlots(); }
  slotTaken(slot, except) { for (const m of this.members.values()) if (m.slot === slot && m.id !== except) return true; return false; }
  // slot trong phòng (0..2n-1) -> slot của sim: đội = floor(slot / n)
  freeSlot() { for (let s = 0; s < this.maxSlots(); s++) if (!this.slotTaken(s)) return s; return -1; }
  humans() { return [...this.members.values()].filter(m => m.slot >= 0).map(m => m.slot); }
  view() {
    return {
      code: this.code, host: this.hostId, state: this.state, settings: this.settings,
      members: [...this.members.values()].map(m => ({ id: m.id, name: m.name, slot: m.slot, online: m.online }))
    };
  }
  broadcast(o) { const s = JSON.stringify(o); for (const m of this.members.values()) if (m.ws && m.ws.readyState === 1) m.ws.send(s); }
  lobby() { this.broadcast({ t: 'room', room: this.view() }); }
  start() {
    const st = this.settings;
    this.sim = new VB.Sim({ n: st.n, humans: this.humans(), diff: st.diff, format: st.format, seed: crypto.randomInt(1, 2 ** 31) });
    this.sim.events.length = 0;
    this.state = 'play'; this.inputs = {}; this.tick = 0; this.events = [];
    this.broadcast({ t: 'start', room: this.view() });
    clearInterval(this.timer);
    this.timer = setInterval(() => this.step(), TICK * 1000);
  }
  step() {
    const sim = this.sim; if (!sim) return;
    const inp = {};
    for (const [slot, v] of Object.entries(this.inputs)) { inp[slot] = { mx: v.mx, mz: v.mz, aim: v.aim, act: v.act, tip: v.tip }; v.act = v.tip = false; }
    sim.step(TICK, inp);
    for (const e of sim.events) this.events.push(e);
    sim.events.length = 0;
    if (++this.tick % SEND_EVERY === 0 || this.events.length) {
      this.broadcast({ t: 's', s: sim.snap(), ev: this.events });
      this.events = [];
    }
    if (sim.status === 'over') { clearInterval(this.timer); this.timer = null; this.state = 'over'; setTimeout(() => this.lobby(), 200); }
    // không còn ai online: dừng trận
    if (this.tick % 120 === 0 && ![...this.members.values()].some(m => m.online)) { clearInterval(this.timer); this.timer = null; this.state = 'lobby'; }
  }
  setHumans() { if (this.sim) this.sim.setHumans(this.humans()); }
}

const server = http.createServer((req, res) => {
  const p = req.url.split('?')[0];
  if (p === '/api/health') { res.writeHead(200, { 'content-type': 'application/json', 'access-control-allow-origin': '*' }); return res.end(JSON.stringify({ ok: true, rooms: rooms.size })); }
  if (p.startsWith('/api/room/')) {
    const r = rooms.get(p.slice(10).toUpperCase());
    res.writeHead(r ? 200 : 404, { 'content-type': 'application/json', 'access-control-allow-origin': '*' });
    return res.end(JSON.stringify(r ? { ok: true, code: r.code, state: r.state, settings: r.settings, players: r.members.size } : { ok: false }));
  }
  res.writeHead(404); res.end('404');
});

const wss = new WebSocketServer({ server, path: '/ws', maxPayload: 4096 });
wss.on('connection', (ws, req) => {
  const origin = req.headers.origin || '';
  if (origin && !ALLOWED_ORIGIN.test(origin)) { ws.close(1008, 'origin'); return; }
  let me = null, room = null, msgs = 0;
  const rate = setInterval(() => { msgs = 0; }, 1000);
  ws.on('message', (data) => {
    if (++msgs > 90) return; // chống spam
    let m; try { m = JSON.parse(data); } catch { return; }
    if (m.t === 'create' || m.t === 'join') {
      const id = /^[a-z0-9]{8,32}$/.test(m.id) ? m.id : crypto.randomBytes(8).toString('hex');
      if (m.t === 'create') { room = new Room(id); rooms.set(room.code, room); }
      else {
        room = rooms.get(String(m.code || '').toUpperCase());
        if (!room) return send(ws, { t: 'err', msg: 'Không tìm thấy phòng ' + String(m.code || '').toUpperCase() });
      }
      me = room.members.get(id);
      if (me) { if (me.ws && me.ws !== ws) try { me.ws.close(4000, 'replaced'); } catch {} me.ws = ws; me.online = true; me.name = cleanName(m.name) || me.name; }
      else {
        if (room.members.size >= 12) return send(ws, { t: 'err', msg: 'Phòng đã đầy' });
        me = { id, name: cleanName(m.name), ws, slot: -1, online: true };
        // vào giữa trận thì xem; ở sảnh thì tự ngồi ô trống đầu tiên
        if (room.state !== 'play') me.slot = room.freeSlot();
        room.members.set(id, me);
      }
      room.active = Date.now();
      send(ws, { t: 'hello', id, code: room.code });
      room.lobby();
      if (room.state === 'play') send(ws, { t: 'start', room: room.view() });
      return;
    }
    if (!room || !me) return;
    room.active = Date.now();
    const isHost = me.id === room.hostId;
    if (m.t === 'in' && room.state === 'play' && me.slot >= 0) {
      const cur = room.inputs[me.slot] || (room.inputs[me.slot] = { mx: 0, mz: 0, act: false, tip: false, aim: null });
      cur.mx = Math.max(-1, Math.min(1, +m.mx || 0)); cur.mz = Math.max(-1, Math.min(1, +m.mz || 0));
      if (m.aim && isFinite(m.aim.x) && isFinite(m.aim.z)) cur.aim = { x: +m.aim.x, z: +m.aim.z }; else if (m.aim === null) cur.aim = null;
      if (m.act) cur.act = true; if (m.tip) cur.tip = true;
      return;
    }
    if (m.t === 'slot' && room.state !== 'play') {
      const s = m.slot === -1 ? -1 : m.slot | 0;
      if (s === -1 || (room.slotOk(s) && !room.slotTaken(s, me.id))) { me.slot = s; room.lobby(); }
      return;
    }
    if (m.t === 'settings' && isHost && room.state !== 'play') {
      const st = room.settings, v = m.settings || {};
      if ([1, 2, 3, 4].includes(v.n)) st.n = v.n;
      if (['vs', 'coop'].includes(v.mode)) st.mode = v.mode;
      if (['easy', 'normal', 'hard'].includes(v.diff)) st.diff = v.diff;
      if (['quick', 'bo3'].includes(v.format)) st.format = v.format;
      // xếp lại người đang ngồi ô không còn hợp lệ
      const keep = new Set();
      for (const x of room.members.values()) { if (x.slot >= 0 && (!room.slotOk(x.slot) || keep.has(x.slot))) x.slot = -1; if (x.slot >= 0) keep.add(x.slot); }
      for (const x of room.members.values()) if (x.slot === -1 && x.online) { const f = room.freeSlot(); if (f >= 0) x.slot = f; }
      room.lobby(); return;
    }
    if (m.t === 'start' && isHost && room.state !== 'play') {
      if (!room.humans().length) return send(ws, { t: 'err', msg: 'Cần ít nhất một người ngồi vào ô' });
      room.start(); return;
    }
    if (m.t === 'stop' && isHost && room.state === 'play') { clearInterval(room.timer); room.timer = null; room.state = 'lobby'; room.sim = null; room.lobby(); return; }
    if (m.t === 'ping') return send(ws, { t: 'pong', c: m.c });
  });
  ws.on('close', () => {
    clearInterval(rate);
    if (!room || !me || me.ws !== ws) return;
    me.online = false; me.ws = null;
    // đang đấu mà rớt mạng: ô của người đó chuyển cho máy chơi, vào lại thì lấy lại ô
    if (room.state === 'play') { delete room.inputs[me.slot]; const keep = me.slot; me.slot = -1; room.setHumans(); me.slot = keep; me.away = true; }
    // chủ phòng rời: chuyển quyền cho người còn online
    if (me.id === room.hostId) { const nx = [...room.members.values()].find(x => x.online); if (nx) room.hostId = nx.id; }
    room.lobby();
  });
});

// vào lại giữa trận: lấy lại ô cũ
const origJoin = Room.prototype.lobby;
Room.prototype.lobby = function () {
  if (this.state === 'play') { let ch = false; for (const m of this.members.values()) if (m.away && m.online) { m.away = false; ch = true; } if (ch) this.setHumans(); }
  return origJoin.call(this);
};
// humans() chỉ tính người đang online
Room.prototype.humans = function () { return [...this.members.values()].filter(m => m.slot >= 0 && m.online).map(m => m.slot); };

setInterval(() => {
  for (const [c, r] of rooms) {
    const anyone = [...r.members.values()].some(m => m.online);
    if (!anyone && Date.now() - r.active > 30 * 60e3) { clearInterval(r.timer); rooms.delete(c); }
  }
}, 60e3).unref();

server.listen(PORT, '127.0.0.1', () => console.log('bongchuyen rooms on', PORT));
module.exports = { server, rooms };
