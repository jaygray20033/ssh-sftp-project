# Changelog

Định dạng theo [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), phiên bản theo [SemVer](https://semver.org/).

## [Unreleased]

### Added

- Khung monorepo: `backend/` (Express 5, TypeORM, PostgreSQL), `frontend/` (React 19, Vite, Tailwind 4), `infra/` (docker + nginx), `docs/`.
- Backend: đăng ký/đăng nhập, Google OAuth (tuỳ chọn), 2FA, email, rate limit, Swagger `/docs`.
- Backend: `CryptoService` (AES-256-GCM) và module `hosts` (CRUD, secret được mã hoá, không bao giờ trả về).
- Frontend: đăng nhập/đăng ký/2FA/cài đặt và trang Hosts.
- `infra/docker/docker-compose.yml` (`db`, `api`, `web`) và `docker-compose.dev.yml` (PostgreSQL + SSH thử).
- CI (lint, type-check, test, build, Docker build) và workflow release lên GHCR.
- LICENSE (MIT), README song ngữ, CONTRIBUTING, SECURITY, issue/PR template.
- Hệ thống plugin: plugin JavaScript đặt trong `PLUGINS_DIR` (khai báo `shelldeck-plugin.json`) với ba hook
  `onSessionStart` / `onSessionEnd` / `registerRoutes`, plugin lỗi bị bỏ qua kèm log chứ không làm sập server;
  plugin mẫu `plugins/example-webhook` và hướng dẫn `docs/plugin-guide.md`. Docker mount `plugins/` vào `/app/plugins`.
- Nhật ký phiên SSH (`session_logs`): chỉ metadata (host, thời gian, IP, lý do đóng), xoá theo retention 90 ngày;
  trang Settings có tab "Phiên SSH" xem 10 phiên gần nhất.
- Ghi phiên phát lại (opt-in từng host, cờ `recordSessions`): asciicast v2 lưu `RECORDINGS_DIR`,
  giới hạn kích thước + retention 7 ngày, tải về qua `GET /sessions/:id/recording`, UI cảnh báo rủi ro mật khẩu.
- Snippets: CRUD kho lệnh dùng nhanh, unique theo `(userId, name)`, tìm kiếm theo tag, command ≤ 4KB.
- Kiểm tra sức khoẻ host: TCP probe định kỳ (`HOST_HEALTH_CHECK_INTERVAL_SEC`), trạng thái up/down/unknown
  hiển thị trên card host; nút Kiểm tra chạy SSH test + hộp thoại tin tưởng host key.
- Thu metrics qua SSH không cần agent (M01/M02): bảng `host_metrics` (CPU/RAM/disk/load/uptime/net),
  collector chạy một lệnh cố định trên host đã tin cậy host key, tối đa 5 host đồng thời, timeout 10s;
  parser thuần có test; job xoá dữ liệu quá hạn mỗi giờ (`METRICS_RETENTION_DAYS` mặc định 14).
  API + biểu đồ (M03/M04) đang phát triển.
- Tiện ích dùng chung (Q03): `shell-quote` (quote an toàn cho POSIX shell), `mask-secrets` (che secret trong log),
  `ssh-exec-stream` (exec SSH có timeout + abort), đều có test.
- Threat model "chạy lệnh từ xa" trong `docs/security.md` (Q01): ai chạy gì, giới hạn, rủi ro ↔ task.
