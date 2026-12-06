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
- API metrics (M03): `GET /hosts/:id/metrics?range=1h|6h|24h|7d` (downsample ≤ 300 điểm, bucket toàn mẫu lỗi → `null`),
  `GET /hosts/:id/metrics/latest`, `GET /metrics/overview`; mọi route lọc theo chủ sở hữu (user khác → 404),
  `range` validate bằng zod, có Swagger + test IDOR/downsample.
- Giao diện metrics (M04): trang chi tiết host `/hosts/:hostId` với 5 biểu đồ (CPU/RAM/ổ đĩa/load/mạng) và chọn range,
  thẻ "Giám sát" trên card host, section tổng quan ở Dashboard; trạng thái loading/error/empty rõ ràng,
  tự refresh mỗi 30 giây (`refetchInterval`).
- Tiện ích dùng chung (Q03): `shell-quote` (quote an toàn cho POSIX shell), `mask-secrets` (che secret trong log),
  `ssh-exec-stream` (exec SSH có timeout + abort), đều có test.
- Threat model "chạy lệnh từ xa" trong `docs/security.md` (Q01): ai chạy gì, giới hạn, rủi ro ↔ task.
- Luật cảnh báo và sự kiện cảnh báo (M05): bảng `alert_rules` và `alert_events`, máy trạng thái đánh giá sau mỗi chu kỳ thu metrics (`forSeconds`, `cooldownSec`), API CRUD `/alert-rules` và phân trang `/alert-events`.
- Kênh thông báo (M06): bảng `notification_channels` mã hoá AES-256-GCM, hỗ trợ Telegram Bot API, Webhook ký HMAC `X-ShellDeck-Signature` qua SSRF guard (timeout 5s, retry tối đa 3 lần với backoff) và Email; nút "Gửi thử" và trang `/alerts`, không bao giờ trả lại token/secret.
- Hook plugin cảnh báo (M07): thêm `onHostDown`, `onHostUp`, `onAlert` (chỉ truyền trường không nhạy cảm, đóng băng object), cập nhật `plugins/example-webhook` và `docs/plugin-guide.md`.
- Xem hệ thống chỉ đọc (M08) và xem log trực tiếp (M09): endpoint whitelist lệnh cố định (`ps`, `ss -ltn`, `docker ps`, `systemctl is-active` với regex tên unit chặt) + WebSocket `/api/v1/logs/ws` dùng ticket một lần (kiểm tra whitelist thư mục, chặn `..` và symlink thoát thư mục qua `readlink -f`, giới hạn thời gian và tốc độ dòng), tab "Hệ thống" và "Xem log" trong trang host.
- Giám sát HTTP & hạn SSL (M10): bảng `http_monitors`, kiểm tra qua SSRF guard ghim IP, đọc hạn chứng chỉ TLS, tự động cảnh báo khi down/chậm/SSL < 14 ngày và trang giao diện `/websites`.
- Endpoint `/metrics` kiểu Prometheus (M11): dùng `prom-client` xuất số phiên SSH đang mở, số deploy, lỗi theo loại và histogram độ trễ HTTP; mặc định tắt (`PROMETHEUS_METRICS_ENABLED=false`), bảo vệ bằng `METRICS_TOKEN` hoặc giới hạn mạng nội bộ.
- Triển khai ứng dụng web không cần agent (D01–D10): bảng `projects`, `deployments`, `deployment_steps`; 5 preset (`node-pm2`, `docker-compose`, `static-nginx`, `nextjs`, `php-laravel`); validate nghiêm ngặt tránh injection; biến môi trường `.env` mã hoá AES-256-GCM truyền qua SSH `stdin` (không lộ lên `ps`) và tự che trong log; kiến trúc `releases/<timestamp>` + `shared/` + symlink `current`, giữ `keepReleases` bản mới nhất; kiểm tra `healthCheckUrl` sau deploy kèm tự động rollback; sinh Deploy Key `ed25519` trực tiếp trên host đích; webhook GitHub HMAC-SHA256 chống replay; stream/replay log deploy qua WebSocket và trang giao diện `/projects`.
- Tự sinh CI/CD & hạ tầng (C01–C08): bộ nhận diện stack thuần `stack-detector.ts` (Express, NestJS, Next.js, Vite/React, Laravel, FastAPI/Django/Flask, Static) quét từ manifest hoặc qua SFTP dự án; 7 mẫu Handlebars trong `backend/src/assets/templates/generator/` (`.github/workflows/ci.yml`, `deploy.yml`, `.gitlab-ci.yml`, `Dockerfile` multi-stage, `docker-compose.yml`, Nginx + HTTPS, PM2); tuỳ chọn deploy gọi ngược ShellDeck Webhook ký HMAC kèm nút ping thử; GitHub OAuth phạm vi tối thiểu tạo nhánh `shelldeck/ci-setup` & mở Pull Request kèm so sánh diff không tự ý ghi đè; trợ lý BYOK AI mặc định tắt, hiển thị manifest đã lược bí mật và bắt buộc qua bộ kiểm tra cú pháp YAML/Dockerfile; kiểm tra tự động 56 tổ hợp ma trận kèm `actionlint` + `hadolint` trên CI và Wizard 3 bước `/generator`.
- Tiện ích mở rộng quản trị máy chủ (X01–X05): chạy snippet song song trên nhiều host (`POST /snippets/:id/run`, giới hạn số host & thời gian, yêu cầu xác nhận, cắt gọn output); phân quyền `admin | operator | viewer` (viewer chỉ đọc metrics/log, chặn deploy/terminal) và bảng `audit_logs` ghi mọi thao tác nhạy cảm; quản lý cấu hình Nginx có kiểm tra `nginx -t` tự động hoàn tác khi lỗi kèm cấp/gia hạn Let's Encrypt (`certbot`); quản lý Crontab có kiểm tra biểu thức cron 5 trường; khởi tạo server mới có kiểm tra pre-flight, chạy từng bước và chế độ `dry-run`.
- Workflow Tự động hoá trọn gói A→Z (`/workflows`): điều phối khép kín 8 giai đoạn tái sử dụng được — nhận nguồn từ link GitHub/Git hoặc tải trực tiếp thư mục/gói `.zip` từ trình duyệt → tự quét quy ước thư mục Backend/Frontend trên VPS (đọc chỉ-đọc `PM2`, `Nginx`, phân vùng đĩa) và hỗ trợ tách đôi đường dẫn BE/FE tĩnh kèm cấp quyền SELinux → tự nhận diện Stack (bao gồm monorepo `pnpm` & `docker-compose.prod.yml` lồng trong `infra/`) → sinh bộ CI/CD & tuỳ chọn mở PR GitHub → build production & phát hành release nguyên tử (tự né cổng bận, chặn đè thư mục dự án cũ, tự rollback khi lỗi) → cấu hình Nginx Reverse Proxy + SSL Let's Encrypt → tự thiết lập giám sát HTTP/SSL và 4 luật cảnh báo tài nguyên Host (`CPU/RAM/Disk/Down`) → bắn thông báo tổng kết đa kênh.
