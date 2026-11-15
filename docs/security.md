# Bảo mật / Security

> Bản nháp; hoàn thiện ở task I03.

## Mô hình tin cậy

| Thành phần | Tin cậy? | Ghi chú |
| --- | --- | --- |
| Trình duyệt người dùng | Có (của chính họ) | Access token trong bộ nhớ, refresh token ở cookie `httpOnly` |
| API + DB | Có (do chủ hệ thống vận hành) | Quản trị viên server có thể truy cập DB và khóa mã hóa |
| Máy chủ SSH đích | Không mặc định | Xác minh host key (SHA256 fingerprint) |
| Mạng | Không | Dùng HTTPS/WSS |

## Credential (đã làm)

- Mật khẩu/khóa riêng của host: mã hóa AES-256-GCM bằng `ENCRYPTION_KEY` (`backend/src/common/services/crypto.service.ts`), định dạng `v1:<iv>:<tag>:<cipher>`.
- API chỉ trả cờ `hasSecret`/`hasPassphrase` (`host.mapper.ts`, có test); `secret` không bao giờ được trả lại.
- Mọi truy vấn host lọc theo `userId`; host của người khác trả 404. Xoá host là xoá cứng (không giữ credential trong bản ghi xoá mềm).
- Đổi hostname/port của host sẽ xoá host key đã tin cậy.
- Logger che các trường `secret`, `passphrase`, `password`, `token`.
- Mất `ENCRYPTION_KEY` = mất khả năng giải mã host đã lưu. Sao lưu khóa riêng với DB.

## Nhật ký phiên (B07 — không ghi nội dung)

- `session_logs` chỉ chứa metadata: host, thời gian bắt đầu/kết thúc, IP client, lý do đóng. **Không ghi** phím gõ hay output.
- Xoá theo `SESSION_LOG_RETENTION_DAYS` (mặc định 90 ngày) bằng job chạy mỗi giờ.

## Ghi phiên phát lại (B11 — opt-in, CẢNH BÁO)

- Mỗi host có cờ `recordSessions` (**mặc định `false`**). Chỉ bật khi người dùng hiểu rủi ro — UI phải cảnh báo rõ.
- Khi bật: toàn bộ **output** của phiên terminal được ghi dạng asciicast v2 vào `RECORDINGS_DIR`
  (`backend/.env`, mặc định `recordings/`), tải về qua `GET /sessions/:id/recording` (chỉ chủ host).
- **Ghi chứa mật khẩu**: output hiển thị mọi thứ người dùng gõ — kể cả mật khẩu khi `sudo`, khi gõ `mysql -p...`,
  khi trình chỉnh sửa hiện dữ liệu nhạy cảm. File `.cast` là **plaintext**.
- Giới hạn: `RECORDING_MAX_SIZE_MB` (mặc định 20MB — dừng ghi khi quá) và `RECORDING_RETENTION_DAYS`
  (mặc định 7 ngày, job xoá file cũ chạy mỗi giờ cùng job xoá `session_logs`).
- Khuyến nghị khi triển khai: để `recordSessions=false` mặc định; nếu bật, đặt `RECORDING_RETENTION_DAYS` nhỏ
  và mount `RECORDINGS_DIR` vào volume riêng với permission chặt; cân nhắc mã hoá volume (LUKS).

## Threat model: chạy lệnh từ xa (Q01)

Phạm vi: mọi hành động khiến ShellDeck chạy lệnh trên máy chủ SSH của người dùng
(thu metrics M02, chạy snippet, deploy D03, health check D07, xem process M08).

### Ai được chạy gì, trên đâu

| Chủ thể | Chạy gì | Trên đâu | Giới hạn |
| --- | --- | --- | --- |
| Người dùng (qua UI) | Snippet đã lưu | Host của chính họ | Command ≤ 4KB (B10); backend không tự chạy |
| Người dùng (qua UI) | Terminal tương tác | Host của chính họ | ≤ `MAX_SESSIONS_PER_USER` phiên; idle timeout 30 phút |
| Hệ thống (job) | Lệnh thu metrics **cố định** (M02) | Host đã tin cậy host key | Timeout 10s; ≤ 5 host đồng thời; chu kỳ ≥ 15s |
| Hệ thống (pipeline) | Các bước deploy theo preset (D03) | Host của project | Mỗi bước có timeout riêng; **một** deploy mỗi project đồng thời |
| Webhook bên ngoài | Khởi động deploy (D09) | — | HMAC-SHA256 `timingSafeEqual`, chống replay, rate limit riêng |

Nguyên tắc: **mọi** kết nối đi qua `SshService` (SSRF guard + xác minh host key);
không bao giờ nối chuỗi input người dùng vào lệnh shell — whitelist, hàm quote
(`common/utils/shell-quote.ts`, Q03) hoặc truyền qua biến môi trường.

### Rủi ro → task xử lý

| Rủi ro | Mô tả | Task xử lý |
| --- | --- | --- |
| Command injection | Input người dùng (tên branch, unit name, đường dẫn) chèn lệnh shell | D02 (validate nghiêm ngặt), D03 (whitelist lệnh + `shell-quote` Q03), M08/M09 (regex chặt), M02 (lệnh cố định) |
| Lộ secret trong log | Env var deploy, token webhook, mật khẩu xuất hiện trong log deploy | D03 (`mask-secrets` Q03 + log qua mask), D01 (env mã hoá), quy tắc logger redact sẵn có |
| Webhook giả mạo | Kẻ khác gửi request mạo GitHub để kích hoạt deploy | D09 (HMAC `X-Hub-Signature-256` + `timingSafeEqual`, luôn trả mã trung tính) |
| Replay | Webhook/đặc thù tái phát lại bắt được | D09 (đánh dấu `X-GitHub-Delivery` đã thấy), B06 (ticket WS một lần, TTL 30s) |
| Deploy chồng chéo | Hai deploy cùng lúc phá thư mục release | D03 (khoá: deploy thứ hai nhận 409/xếp hàng), D06 (release bất biến + symlink) |
| SSRF qua URL health check | `healthCheckUrl` trỏ vào nội bộ (169.254.169.254, metadata…) | D07 (SSF guard resolve IP trước khi gọi), M06/M10 (webhook/HTTP monitor qua guard), B04 (guard có sẵn) |
| Command quá dài / treo | Lệnh khổng lồ hoặc treo vĩnh viễn chiếm tài nguyên | M02 (timeout 10s), D03 (timeout từng bước + độ dài command giới hạn), M09 (giới hạn thời gian stream) |
| Private key deploy rò rỉ | Key gửi từ API xuống host bị đánh cắp trên đường/ trong DB | D08 (key sinh **trên host đích**, private key không bao giờ rời host, không lưu DB) |

### Quyết định thiết kế (D08)

Deploy key **được sinh trên chính host đích** (`ssh-keygen -t ed25519` chạy qua SSH),
API chỉ nhận và hiển thị **public key** để dán vào GitHub (Deploy keys, read-only).
Private key không bao giờ rời host, không qua DB, không qua API — mất host = mất key
không ảnh hưởng các host khác.

### Nghiệm thu

- [x] Mục được review; mỗi rủi ro đã ghi mã task tương ứng (bảng trên).

## Dự kiến (xem TODO)

- Giải mã chỉ trong bộ nhớ ngay trước khi kết nối (B05); ticket WebSocket dùng một lần TTL 30 giây (B06); SSRF guard (B04).

## Rủi ro còn lại

- Quản trị viên server có thể đọc credential (cùng nắm DB và khóa).
- Ghi phiên (nếu bật) có thể chứa mật khẩu gõ vào — file `.cast` plaintext, chỉ giới hạn thời gian giữ.
