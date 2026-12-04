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
  `terminal`, `plugins`, `metrics` (collector + API M03), `alerts` (luật + sự kiện M05), `notifications` (kênh Telegram/Webhook/Email M06), `system` (xem process/service/container M08), `log-stream` (live log WS M09), `http-monitors` (website & SSL M10), `prometheus` (Prometheus `/metrics` M11)).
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

## English summary

Browser → Nginx (SPA + reverse proxy, WebSocket aware) → API → PostgreSQL and target SSH servers. Only `web` is published; `api` and `db` stay on the internal compose network. Terminal sessions are authenticated with a short-lived, single-use WebSocket ticket; credentials are decrypted in memory right before connecting. A periodic job collects host metrics over SSH (one fixed command + a pure parser), stores one row per host per cycle in `host_metrics`, and updates the in-memory health store; expired samples are purged hourly.
