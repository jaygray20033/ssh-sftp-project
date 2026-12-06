# Kiến trúc / Architecture

## Tổng quan

```text
 Trình duyệt (React, xterm.js)
        │  HTTPS / WSS
        ▼
 Nginx (container `web`)  ── phục vụ SPA, proxy /api và WebSocket
        │  HTTP (mạng nội bộ compose)
        ▼
 API (container `api`, Node + Express)
   ├── PostgreSQL (container `db`): người dùng, host (đã mã hóa), nhật ký phiên
   └── SSH/SFTP (ssh2) ───────────▶ Máy chủ đích của người dùng
```

- Chỉ `web` mở cổng ra ngoài; `api` và `db` nằm trong mạng nội bộ của compose.
- Backend được tổ chức theo module (`route → controller → service → repository`), xem `backend/src/modules/`
  (hiện có: `auth`, `user`, `hosts`, `health`, `sessions` (nhật ký + ghi phiên), `snippets`, `sftp`,
  `terminal`, `plugins`, `metrics` (collector + API M03), `alerts` (luật + sự kiện M05), `notifications` (kênh Telegram/Webhook/Email M06), `system` (xem process/service/container M08), `log-stream` (live log WS M09), `http-monitors` (website & SSL M10), `prometheus` (Prometheus `/metrics` M11), `projects` + `deployments` + `webhooks` (triển khai web D01–D09), `generator` (nhận diện stack, sinh CI/CD, GitHub PR & BYOK AI C01–C08), `workflows` (tự động hoá trọn gói A→Z: Git/ZIP → nhận diện stack → sinh CI/CD → deploy release → Nginx/SSL → giám sát & cảnh báo), `audit` (vai trò & nhật ký audit X02), `nginx` (Nginx & Certbot X03), `cron` (crontab X04), `provision` (khởi tạo server X05)).
- Frontend theo trang (`index.tsx`, `store.ts` cho state UI, `hooks.ts` cho TanStack Query).

## Luồng terminal (task B05–B06, F04)

1. Client gọi `POST /terminal/tickets {hostId}` (Bearer) → nhận ticket một lần, TTL 30 giây.
2. Client mở `wss://.../api/v1/terminal/ws?ticket=...` (JWT không bao giờ đặt lên URL).
3. API kiểm tra ticket, `Origin`, quyền sở hữu host; giải mã credential trong bộ nhớ; xác minh host key; mở `ssh2` shell.
4. Dữ liệu hai chiều theo giao thức JSON (`input`, `resize`, `data`, `closed`...).

## Luồng metrics (task M01–M02, không cần agent)

```text
 Job chu kỳ (METRICS_INTERVAL_SEC, mặc định 60s) trong modules/metrics/metrics.collector.ts
        │  chọn host đã tin cậy host key (hostKeyFingerprint ≠ null)
        │  tối đa 5 host đồng thời, timeout 10s/host
        ▼
 SshService.connect (SSRF guard + xác minh host key)
        ▼
 execStream: MỘT lệnh cố định đọc /proc/stat (2 mẫu cách 1s), /proc/meminfo,
             df -P /, /proc/loadavg, /proc/uptime, /proc/net/dev
        ▼
 metrics.parser.ts (hàm thuần, có test): CPU%, RAM MB, disk %, load, uptime, net bytes
        ▼
 Lưu 1 dòng vào bảng host_metrics (ok=true; lỗi → ok=false)
        ▼
 Cập nhật HostHealthStore (up/down) — không cần TCP probe lại
        ▼
 API đọc host_metrics (lọc theo chủ sở hữu, downsample ≤ 300 điểm)
   ├── GET /hosts/:id/metrics?range=1h|6h|24h|7d
   ├── GET /hosts/:id/metrics/latest
   └── GET /metrics/overview
        ▼
 FE: trang chi tiết host (/hosts/:hostId) + thẻ Giám sát ở Dashboard, tự refresh 30s
```

- Dữ liệu quá hạn (`METRICS_RETENTION_DAYS`, mặc định 14) bị xoá bởi job chạy mỗi giờ
  (`metrics.job.ts`, cùng mẫu với job xoá nhật ký phiên).
- Môi trường: `METRICS_ENABLED` (true), `METRICS_INTERVAL_SEC` (60, tối thiểu 15), `METRICS_RETENTION_DAYS` (14).

## Luồng deploy (task D01–D10)

```text
 UI (POST /projects/:id/deploy) hoặc GitHub Push (POST /webhooks/github/:projectId, HMAC X-Hub-Signature-256)
        │  khoá theo projectId (deploy đồng thời thứ 2 → 409)
        ▼
 DeployRunner ──▶ SshService.connect (SSRF guard + xác minh host key)
        │
        ├── 1. clone: git clone/fetch vào <deployPath>/repo → xuất sạch sang releases/<timestamp>
        ├── 2. shared: ghi shared/.env qua SSH stdin (umask 077, không lộ vào ps), symlink .env + uploads
        ├── 3. install & 4. build: thực thi trong releases/<timestamp> (log đi qua maskSecrets)
        ├── 5. release: đổi nguyên tử symlink current → releases/<timestamp>
        ├── 6. restart: chạy startCommand trong current/
        └── 7. health_check: gọi healthCheckUrl qua SSRF guard (tối đa N lần);
               lỗi + autoRollback=true → tự chuyển current về release trước (status = rolled_back);
               đạt → xoá release cũ vượt quá keepReleases (status = success)
        ▼
 DeployLogHub phát trực tiếp các bước & log (WS /api/v1/deployments/:id/logs?ticket=..., có replay bộ đệm)
 và lưu logExcerpt ≤ 200 KB (cắt đầu giữ đuôi) vào bảng deployments.
```

## Luồng Workflow Automation trọn gói (`/workflows`)

```text
 Nguồn dự án: (A) Git Repo URL + Branch  HOẶC  (B) Tải file .zip / chọn cả thư mục local (JSZip loại bỏ node_modules/.git/.env)
        │  khoá theo workflowId (409 nếu đang chạy)
        ▼
 WorkflowOrchestrator (8 bước tuần tự, lưu trạng thái từng bước vào automation_workflow_runs)
        ├── 1. source_prepare: clone nông Git HOẶC tải .zip qua SFTP (kiểm tra magic bytes PK + chống Zip Slip `..`),
        │      commit vào Git cục bộ `file://<deployPath>/source-repo` để dùng chung cơ chế releases + rollback
        ├── 2. provision_check: (tuỳ chọn) cài đặt gói nền / Docker / Nginx qua ProvisionService
        ├── 3. detect_stack: đọc manifest qua SFTP → detectStack() → suy ra preset, cổng, lệnh build/start → tạo/đồng bộ Project
        ├── 4. generate_cicd: render bộ workflow CI/CD + Dockerfile + Compose + Nginx + PM2 đã kiểm định (+ mở PR GitHub tuỳ chọn)
        ├── 5. deploy_release: gọi DeployRunner phát hành vào releases/<timestamp>, stream log trực tiếp qua WebSocket
        ├── 6. configure_nginx: (tuỳ chọn) sinh cấu hình reverse proxy / SPA static + `nginx -t` tự khôi phục + cấp SSL Certbot
        ├── 7. setup_monitoring: tự gắn HttpMonitor (HTTP + hạn SSL) và 4 AlertRule tài nguyên máy chủ (CPU, RAM, Disk, Host Down)
        └── 8. notify_summary: bắn thông báo hoàn tất/lỗi qua Telegram / Webhook HMAC / Email + ghi nhật ký audit_logs
```

## English summary

Browser → Nginx (SPA + reverse proxy, WebSocket aware) → API → PostgreSQL and target SSH servers. Only `web` is published; `api` and `db` stay on the internal compose network. Terminal sessions are authenticated with a short-lived, single-use WebSocket ticket; credentials are decrypted in memory right before connecting. A periodic job collects host metrics over SSH (one fixed command + a pure parser), stores one row per host per cycle in `host_metrics`, and updates the in-memory health store; expired samples are purged hourly.
