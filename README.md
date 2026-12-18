# Bóng Chuyền 3D

Game bóng chuyền 3D chơi cùng bạn bè trên trình duyệt máy tính: https://bongchuyen.tanninh.id.vn

- Mỗi người điều khiển **một** cầu thủ. Chủ phòng chọn 1 đến 4 người mỗi đội; ô không ai ngồi do máy chơi.
- Hai cách xếp đội: tự chọn đội (bạn bè đấu nhau, có thể lẫn máy) hoặc cả nhóm chung đội Xanh đấu đội máy.
- Tạo phòng → gửi link `?p=MÃ` cho bạn bè → mỗi người bấm vào một ô → chủ phòng bấm Bắt đầu. Rớt mạng thì máy chơi thay, vào lại lấy lại đúng ô.
- Chơi một mình: chọn số người, chọn ô, các ô còn lại do máy chơi (không cần mạng).

- WASD: chạy • chuột trái: phát, đỡ, bật nhảy đập, nhảy chắn • rê chuột vào sân đối thủ: chọn chỗ đập/phát • chuột phải: bỏ nhỏ • Esc: menu • N: tắt tiếng
- Vòng trắng = chỗ bóng rơi, vòng vàng = chỗ bật nhảy đập. Thanh lực phát bóng: bấm khi vào vùng xanh.
- Ba độ khó (Dễ/Vừa/Khó), trận 1 set 15 điểm hoặc 3 set (25-25-15).

Mã: `game/` (three.js, không cần build, GitHub Pages). `game/logic.js` là luật thuần, chạy cả trên trình duyệt lẫn máy chủ.

Máy chủ phòng: `server/server.js` (Node + ws), chạy luật cho mỗi phòng 60 bước/giây, gửi trạng thái 20 lần/giây.
- Chạy: `npm install && npm run server` (cổng 8106). Trên máy Hoon: `systemctl --user status bongchuyen-ws`, ra ngoài qua tunnel `bongchuyen-ws.tanninh.id.vn`.
- Trình duyệt tự nối `wss://bongchuyen-ws.tanninh.id.vn/ws` khi chạy trên tên miền thật, còn lại `ws://<host>:8106/ws` (đổi bằng `?ws=`).

Kiểm thử: `node tools/sim-test.js` (bot đóng vai người ở mọi ô, 1v1→4v4, 192 trận) • `node tools/mp-check.js` (2 trình duyệt thật vào cùng phòng).
