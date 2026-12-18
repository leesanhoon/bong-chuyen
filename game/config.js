// Số tinh chỉnh. Logic đọc TUNE.x.value.
(function (root) {
  var T = {
    gravity:  { value: 10.5, min: 6, max: 16, step: 0.1 },   // trọng lực bóng (m/s²)
    netH:     { value: 2.3, min: 2.0, max: 2.6, step: 0.01 }, // chiều cao lưới
    runSpeed: { value: 6.6, min: 3, max: 10, step: 0.1 },    // tốc độ chạy người chơi
    jumpH:    { value: 0.95, min: 0.5, max: 1.4, step: 0.05 }, // độ cao bật nhảy
    meterPeriod: { value: 1.5, min: 0.8, max: 3, step: 0.1 }, // chu kỳ thanh lực phát bóng (s)
    deadTime: { value: 2.1, min: 1, max: 4, step: 0.1 }       // nghỉ sau mỗi điểm
  };
  root.TUNE = T;
})(typeof window !== 'undefined' ? window : globalThis);
