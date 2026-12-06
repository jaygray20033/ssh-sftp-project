# ShellDeck

[![CI](https://github.com/OWNER/shelldeck/actions/workflows/ci.yml/badge.svg)](https://github.com/OWNER/shelldeck/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

**Tiếng Việt** · [English](#english)

ShellDeck là ứng dụng web mã nguồn mở để dùng **SSH và SFTP ngay trong trình duyệt**, thay thế cho bộ đôi PuTTY + WinSCP. Bạn tự triển khai (self-host) bằng Docker, lưu danh sách máy chủ của mình, mở nhiều terminal và quản lý file trên cùng một giao diện.

> **Trạng thái:** khung dự án đã có tài khoản (đăng ký, đăng nhập, 2FA, Google tuỳ chọn), quản lý hosts với credential mã hoá, terminal SSH nhiều tab với xác minh host key, SFTP, nhật ký phiên + ghi phiên phát lại (opt-in), snippets, kiểm tra sức khoẻ host, thu metrics qua SSH + API/biểu đồ giám sát, Docker + Nginx, CI. Tính năng deploy đang được phát triển.

## ShellDeck là gì / không là gì

| Là | Không là |
| --- | --- |
| Công cụ SSH/SFTP trên web, tự triển khai, mã nguồn mở (MIT) | Dịch vụ đám mây do chúng tôi vận hành |
| Lưu thông tin đăng nhập máy chủ đã **mã hóa** (AES-256-GCM) | Nơi lưu mật khẩu/khóa của bạn dưới dạng văn bản thường |
| Có nhật ký phiên (ai, máy nào, khi nào) | Công cụ ghi lại nội dung bạn gõ (mặc định không ghi) |

## Tính năng

- [x] Tài khoản: đăng ký, đăng nhập, xác minh email, quên mật khẩu, 2FA, Google OAuth (tuỳ chọn)
- [x] Quản lý máy chủ (hosts): mật khẩu hoặc khóa riêng, mã hóa khi lưu, không bao giờ trả secret qua API
- [x] Terminal SSH nhiều tab (xterm.js + WebSocket), xác minh host key
- [x] SFTP: duyệt, tải lên, tải xuống, đổi tên, xóa
- [x] Nhật ký phiên SSH (mặc định không ghi nội dung gõ)
- [x] Ghi phiên phát lại (asciicast, opt-in cho từng host, có cảnh báo rủi ro)
- [x] Snippets: kho lệnh dùng nhanh, tìm kiếm theo tag
- [x] Kiểm tra sức khoẻ host tự động (TCP probe, hiển thị trạng thái up/down)
- [x] Giám sát tài nguyên (CPU/RAM/disk/load qua SSH, không cần agent) — API metrics (range 1h/6h/24h/7d, downsample) + trang chi tiết host và thẻ tổng quan ở Dashboard (M03–M04)
- [x] Cảnh báo & Kênh thông báo: luật cảnh báo (`forSeconds`, `cooldownSec`), gửi qua Telegram Bot, Webhook ký HMAC `X-ShellDeck-Signature` (SSRF guard, retry backoff) và Email (M05–M06)
- [x] Giám sát tiến trình/dịch vụ/Docker chỉ đọc, xem log trực tiếp qua WebSocket (chặn `..` & symlink thoát thư mục), theo dõi website HTTP/hạn SSL và endpoint Prometheus `/metrics` (M08–M11)
- [x] Triển khai ứng dụng web (Deploy D01–D10): quản lý Projects theo preset, biến `.env` mã hoá truyền qua SSH `stdin`, cấu trúc `releases/` + symlink `current` + `shared/`, tự động rollback khi health check lỗi, sinh Deploy Key trực tiếp trên host đích, tự động deploy từ GitHub Webhook và xem log deploy trực tiếp qua WebSocket
- [x] Tự sinh CI/CD & hạ tầng (C01–C08): nhận diện stack tự động (hoặc quét qua SFTP), sinh GitHub Actions / GitLab CI (hỗ trợ gọi ngược ShellDeck Webhook HMAC không cần lưu SSH key), Dockerfile multi-stage, Docker Compose, Nginx + HTTPS, PM2; tải trọn bộ ZIP, mở Pull Request trực tiếp lên GitHub kèm xem diff và tuỳ chọn gợi ý bằng AI (BYOK, mặc định tắt)
- [x] Quản trị mở rộng & phân quyền (X01–X05): chạy snippet song song trên nhiều host có xác nhận, vai trò `admin | operator | viewer` kèm nhật ký `audit_logs`, trình sửa cấu hình Nginx có `nginx -t` tự khôi phục khi lỗi + cấp/gia hạn Let's Encrypt, quản lý Crontab và khởi tạo máy chủ mới (pre-flight + dry-run)
- [x] Workflow Tự động hoá trọn gói A→Z (`/workflows`): nhập link GitHub hoặc đẩy trực tiếp thư mục/file `.zip` từ máy tính → tự nhận diện stack → sinh bộ CI/CD → build & deploy production → cấu hình Nginx/SSL → tự bật giám sát Website/SSL + luật cảnh báo CPU/RAM/Disk/Down và báo cáo qua Telegram/Webhook/Email
- [x] Hệ thống plugin: hook phiên SSH, trạng thái host (`onHostDown`/`onHostUp`), cảnh báo (`onAlert`) và route riêng, plugin mẫu trong `plugins/` — xem [docs/plugin-guide.md](docs/plugin-guide.md)

### Chặn kết nối nội bộ (SSRF guard)

Mặc định API **từ chối** các đích SSH nội bộ: loopback (`127.0.0.1`, `::1`), dải riêng (`10/8`, `172.16/12`, `192.168/16`),
link-local (kể cả `169.254.169.254` — metadata endpoint của cloud), `fc00::/7`, `0.0.0.0`. Lý do: ngăn SSRF.
Nếu bạn **self-host trong LAN** và muốn kết nối tới các máy nội bộ, đặt trong `.env`:

```env
ALLOW_PRIVATE_HOSTS=true
# Hoặc chặt hơn: chỉ cho phép một danh sách máy cụ thể
ALLOWED_HOSTS=server1.lan,192.168.1.10
```

Chế độ dev (`docker-compose.dev.yml`) dùng SSH server ở `127.0.0.1:2222` nên cần `ALLOW_PRIVATE_HOSTS=true` trong `backend/.env`.

## Bắt đầu nhanh (Docker)

Yêu cầu: Docker và Docker Compose v2 (hoặc Podman).

```bash
git clone https://github.com/OWNER/shelldeck.git
cd shelldeck/infra/docker
cp .env.example .env
# Điền các secret trong .env (lệnh sinh nằm trong comment của file)
docker compose up -d --build
```

Mở <http://localhost>. API health: <http://localhost/api/v1/health>. Migration chạy tự động khi `api` khởi động.

## Phát triển

```bash
(cd infra/docker && docker compose -f docker-compose.dev.yml up -d)   # PostgreSQL + SSH server thử (2222, dev/dev)
cd backend  && cp .env.example .env && pnpm install && pnpm migration:run && pnpm dev   # :8080, Swagger /docs
cd frontend && cp .env.example .env && pnpm install && pnpm dev                          # :3000
```

Chi tiết: [docs/development.md](docs/development.md). Đóng góp: [.github/CONTRIBUTING.md](.github/CONTRIBUTING.md).

## Cấu trúc

```text
backend/   Node 22 · Express 5 · TypeORM · PostgreSQL
frontend/  React 19 · Vite · Tailwind 4 · Zustand · TanStack Query
infra/     docker/ (compose, Dockerfile, .env.example) · nginx/ (web.conf, host.conf)
plugins/   plugin mẫu (example-webhook) — thư mục nạp qua PLUGINS_DIR
docs/      kiến trúc, triển khai, bảo mật, quyền riêng tư, hệ plugin, giấy phép bên thứ ba
.github/   CI, release, issue/PR template, CONTRIBUTING, SECURITY
```

Xem [docs/architecture.md](docs/architecture.md), [docs/deploy.md](docs/deploy.md), [docs/security.md](docs/security.md), [docs/privacy.md](docs/privacy.md).

## Giấy phép

[MIT](LICENSE). Thư viện bên thứ ba: [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).

---

## English

ShellDeck is an open-source web app for **SSH and SFTP in your browser**, a self-hosted alternative to PuTTY + WinSCP. Save your servers, open several terminals and manage files from one interface.

> **Status:** the skeleton ships accounts (register, login, 2FA, optional Google), host management with encrypted credentials, SSH terminals with host-key verification, SFTP, session audit logs + opt-in session recordings, snippets, automatic host health checks, agent-less metrics collection over SSH with a metrics API and charts, Docker + Nginx and CI. Deploy features are in progress.

### What it is / is not

| Is | Is not |
| --- | --- |
| A self-hosted, open-source (MIT) web SSH/SFTP tool | A cloud service run by us |
| Stores host credentials **encrypted** (AES-256-GCM) | A place that keeps your passwords/keys in plain text |
| Keeps a session log (who, which host, when) | A keystroke recorder (nothing typed is logged by default) |

### Quick start (Docker)

```bash
git clone https://github.com/OWNER/shelldeck.git
cd shelldeck/infra/docker
cp .env.example .env      # fill in the secrets (generation commands are in the file)
docker compose up -d --build
```

Open <http://localhost>. API health: <http://localhost/api/v1/health>.

### Development

See [docs/development.md](docs/development.md) and [CONTRIBUTING](.github/CONTRIBUTING.md).

### Private-network guard (SSRF)

By default the API **rejects** private SSH targets: loopback (`127.0.0.1`, `::1`), private ranges
(`10/8`, `172.16/12`, `192.168/16`), link-local (including `169.254.169.254` — the cloud metadata endpoint),
`fc00::/7`, `0.0.0.0`. This prevents SSRF. If you **self-host inside a LAN** and need to reach local machines,
set in your `.env`:

```env
ALLOW_PRIVATE_HOSTS=true
# Or stricter: only allow specific hosts
ALLOWED_HOSTS=server1.lan,192.168.1.10
```

The dev compose (`docker-compose.dev.yml`) runs an SSH server on `127.0.0.1:2222`, so `ALLOW_PRIVATE_HOSTS=true`
is required in `backend/.env` while developing.

### License

[MIT](LICENSE). Third-party notices: [docs/THIRD_PARTY_LICENSES.md](docs/THIRD_PARTY_LICENSES.md).
