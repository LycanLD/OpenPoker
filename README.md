# Texas Hold'em Poker — Multiplayer + Bot AI + 30s Turn Timer

Ứng dụng web chơi Texas Hold'em Poker nhiều người chơi cùng bạn bè (2–6 người, không cần đăng nhập), lưu trạng thái phòng in-memory trên RAM, tích hợp Bot AI và đồng hồ đếm ngược 30 giây chuẩn từ Server.

## Tính năng nổi bật
- **Sảnh chờ nhanh**: Nhập tên hiển thị -> Tạo phòng (mã 6 ký tự) hoặc nhập mã phòng để vào bàn.
- **Đầy đủ luật Texas Hold'em**: Xoay Dealer (kể cả luật Heads-Up 2 người), SB/BB, Pre-flop → Flop → Turn → River → Showdown (`pokersolver`), xử lý chuẩn Main Pot & Side Pot khi nhiều người All-In.
- **Bot AI (`/server/botAI.js`)**: Chủ phòng có thể thêm/xóa Bot trực tiếp trên bàn; độ trễ tự nhiên 1.2s–2.5s (rút còn 0.5s khi tất cả người chơi thật đã Fold); đánh giá bài Pre-flop & Post-flop kèm 10% xác suất Bluff nhẹ.
- **Đồng hồ đếm ngược 30 giây**: Server là nguồn thời gian chuẩn, tự động Check/Fold khi hết giờ và luôn gọi `clearTimeout` an toàn.
- **Bảo mật bài tẩy & Reconnect**: Server chỉ gửi 2 lá bài tẩy về đúng `socket.id` của chủ sở hữu; tự động lưu phiên vào `localStorage` để vào lại đúng ghế khi tải lại trang hoặc ẩn tab điện thoại.

## Chạy ở môi trường Development
```bash
npm run install:all
# Terminal 1 — Backend (http://localhost:3001)
npm run dev:server
# Terminal 2 — Frontend (http://localhost:5173)
npm run dev:client
```

## Chạy Unit Tests Backend
```bash
npm test
```

## Build & Deploy miễn phí lên Render.com (Single Port)
1. Kết nối repository lên Render.com dạng **Web Service** (Node).
2. **Build Command**: `npm run build`
3. **Start Command**: `npm start`

Server Node.js sẽ tự động phục vụ file tĩnh từ `/client/dist` cùng Socket.IO trên duy nhất một `PORT`.
