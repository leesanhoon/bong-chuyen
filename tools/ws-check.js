// node tools/ws-check.js [wsUrl] — 2 người chơi giả (không vẽ hình) qua máy chủ phòng thật.
const WebSocket = require('ws');
const url = process.argv[2] || 'ws://127.0.0.1:8106/ws';
const H = { headers: { origin: 'https://bongchuyen.tanninh.id.vn' } };
function client(id, name) {
  const ws = new WebSocket(url, H); const c = { ws, id, msgs: [], last: null, room: null, n: 0 };
  ws.on('message', d => { const m = JSON.parse(d); if (m.t === 's') { c.last = m.s; c.n++; } else c.msgs.push(m); if (m.room) c.room = m.room; });
  c.send = o => ws.send(JSON.stringify(o)); c.open = new Promise(r => ws.on('open', r)); return c;
}
const wait = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const A = client('aaaaaaaa1', 'Ninh'), B = client('bbbbbbbb2', 'Hoon');
  await A.open; A.send({ t: 'create', id: A.id, name: 'Ninh' }); await wait(400);
  const code = A.msgs.find(m => m.t === 'hello').code;
  A.send({ t: 'settings', settings: { n: 2, mode: 'vs' } }); await wait(200);
  await B.open; B.send({ t: 'join', id: B.id, name: 'Hoon', code }); await wait(400);
  B.send({ t: 'slot', slot: 3 }); await wait(300);
  console.log('phòng', code, 'ô:', A.room.members.map(m => m.name + '=' + m.slot).join(', '));
  A.send({ t: 'start' }); await wait(2500);
  const x0 = B.last.p[3][0];
  const t0 = Date.now(); while (Date.now() - t0 < 1000) { B.send({ t: 'in', mx: -1, mz: 0 }); await wait(100); }
  B.send({ t: 'in', mx: 0, mz: 0 }); await wait(400);
  console.log('B chạy 1 giây: x', x0, '→', B.last.p[3][0], '(A thấy', A.last.p[3][0] + ')');
  console.log('trạng thái nhận trong ~4.5s: A', A.n, 'B', B.n, '• tỉ số', A.last.sc.join('-'), '• pha', A.last.ph);
  // đo độ trễ khứ hồi
  const ts = Date.now(); A.send({ t: 'ping', c: ts }); await new Promise(r => { const iv = setInterval(() => { if (A.msgs.find(m => m.t === 'pong')) { clearInterval(iv); r(); } }, 5); });
  console.log('độ trễ khứ hồi', Date.now() - ts, 'ms');
  A.ws.close(); B.ws.close();
})();
