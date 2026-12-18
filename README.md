# Bóng Chuyền 3D

Game bóng chuyền 3D 6 đấu 6 chơi trên trình duyệt máy tính: https://bongchuyen.tanninh.id.vn

- Phím mũi tên / WASD: chạy • SPACE: phát, đỡ, bật nhảy đập, nhảy chắn • J: bỏ nhỏ • P: tạm dừng • N: tắt tiếng
- Vòng trắng = chỗ bóng rơi, vòng vàng = chỗ bật nhảy đập. Thanh lực phát bóng: bấm khi vào vùng xanh.
- Ba độ khó (Dễ/Vừa/Khó), trận 1 set 15 điểm hoặc 3 set (25-25-15).

Mã: `game/` (three.js, không cần build). `game/logic.js` là luật thuần, chạy được trong node: `node tools/sim-test.js` (bot đấu 108 trận).
