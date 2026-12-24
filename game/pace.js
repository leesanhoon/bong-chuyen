// Tự chỉnh độ nét theo tốc độ thật của máy. Dùng chung cho các game three.js của Hoon.
// const pace = PACE({ get: () => R.getPixelRatio(), set: (k) => { R.setPixelRatio(k); resize(); } }); mỗi khung: pace.tick(dtThật)
(function (root) {
  root.PACE = function (o) {
    const max = o.max || o.get(), min = Math.min(max, o.min || 0.6), low = o.low || 50, high = o.high || 57;
    let t = 0, n = 0, bad = 0, good = 0, skip = 2, hold = 0, wait = 8, trial = null, jam = 0;
    const P = { fps: 0, log: [] };
    const go = (k, why) => { k = Math.max(min, Math.min(max, k)); P.log.push([why, +k.toFixed(2)]); if (P.log.length > 40) P.log.shift(); o.set(k); skip = 0.5; bad = good = 0; };
    P.reset = () => { t = n = bad = good = 0; skip = Math.max(skip, 0.5); trial = null; };
    P.tick = function (dt) {
      if (!(dt > 0)) return; if (dt > 0.5) { P.reset(); if (++jam >= 4 && o.get() > min + 0.01) { jam = 0; go(min, 'quá chậm'); } return; } jam = 0; // một khung dài là vừa chuyển tab; nhiều khung liền là máy quá yếu
      if (skip > 0) { skip -= dt; return; }
      t += dt; n++; if (t < 1) return; const f = P.fps = n / t, k = o.get(); hold = Math.max(0, hold - t); t = n = 0;
      if (trial) { const q = trial; trial = null;
        if (q.up) { if (f < low) { wait = Math.min(120, wait * 2); return go(q.k, 'nét lại thì chậm, trả về'); } }
        else if (f < q.f * 1.06) { hold = 30; return go(q.k, 'giảm không ích gì, trả về'); } } // nghẽn ở chỗ khác hoặc máy khóa 30 hình/giây
      if (f < low) { good = 0; if (++bad >= 2 && hold <= 0 && k > min + 0.01) { trial = { f, k }; go(k * (f < 30 ? 0.7 : 0.84), 'giảm'); } }
      else { bad = 0; good = f >= high ? good + 1 : 0; if (good >= wait && k < max - 0.01) { trial = { up: true, k }; go(k * 1.15, 'tăng'); } }
    };
    return P;
  };
  if (typeof module !== 'undefined') module.exports = root.PACE;
})(typeof window !== 'undefined' ? window : globalThis);
