# ShellDeck — TODO nâng cấp (Monitoring · Deploy · CI/CD)

File này nối tiếp `docs/TODO.md` (S/B/F/I đã xong MVP). Đặt tại `docs/TODO-UPGRADE.md`.

Cách dùng với Claude Code:

> Đọc CLAUDE.md và docs/TODO-UPGRADE.md. Làm task **M02** đúng phạm vi, chạy lint/type-check/test,
> tick các mục đã đạt và commit theo Conventional Commits.

Ký hiệu: **P0** = làm trước / bắt buộc cho bản nâng cấp, **P1** = nên có, **P2** = nếu còn thời gian.
Mã task: `M` monitoring · `D` deploy · `C` sinh CI/CD · `X` mở rộng · `Q` chất lượng/tài liệu.

## Thứ tự và phụ thuộc

```
Pha 1 (Monitoring):  M01 → M02 → M03 → M04
                     M02 → M05 → M06 → M07
                     M02 → M08, M09 (P1) · M10 (P1) · M11 (P2)
Pha 2 (Deploy):      Q01 → D01 → D02 → D03 → D04 → D05
                     D03 → D06 → D07 · D02 → D08 · D03 → D09 · D02..D07 → D10
Pha 3 (CI/CD):       C01 → C02 → C03 → C04 → C05
                     C03 + D09 → C05 · C06, C07 (P2)
Mở rộng:             X01–X05 (sau khi xong Pha 2)
Q02–Q05 làm xuyên suốt, chốt cuối mỗi pha.
```

Gợi ý lịch: Pha 1 ≈ 1 tuần · Pha 2 ≈ 1–2 tuần · Pha 3 ≈ 1 tuần · Q chốt cuối.
Nếu thời gian gấp: **Pha 1 + C01–C05** là lựa chọn ít rủi ro nhất mà vẫn nổi bật.

## Nguyên tắc chung (áp dụng cho MỌI task bên dưới)

- Mọi lệnh chạy trên server người dùng **bắt buộc đi qua `SshService`** (đã có SSRF guard + xác minh host key). Không tạo đường kết nối thứ hai.
- Không nối chuỗi input người dùng vào lệnh shell. Dùng whitelist, hàm quote (`shell-quote`/tự viết có test) hoặc truyền qua biến môi trường.
- Mọi secret (env var, token, deploy key) mã hoá bằng `CryptoService`; **không bao giờ trả secret qua API**, chỉ trả `hasXxx`.
- Log/response phải **che (mask) giá trị secret**; có test chứng minh.
- Mỗi lệnh từ xa có timeout; mỗi thao tác tốn tài nguyên có rate limit.
- Mọi truy vấn lọc theo `req.user!.id`; tài nguyên của người khác trả 404.
- Mỗi migration có `revert` sạch; mỗi module mới mount trong `modules/index.ts` sau `authenticate` và đăng ký schema OpenAPI trong `src/docs`.
- Mỗi module mới theo mẫu `route → controller → service → repository → dto (zod)`; FE theo mẫu `pages/<tên>/{index.tsx, store.ts, hooks.ts}` + `lib/services/<tên>.service.ts`.
- Biến môi trường mới khai báo trong `env.ts` (zod) **và** `.env.example`, có giá trị mặc định hợp lý.

---

## Q — Nền tảng chung (làm sớm)

### Q01 (P0) Threat model cho "chạy lệnh từ xa"
- [x] Viết mục mới trong `docs/security.md`: ai được chạy gì, trên đâu, giới hạn gì (timeout, độ dài lệnh, số deploy đồng thời).
- [x] Liệt kê rủi ro: command injection, lộ secret trong log, webhook giả mạo, replay, deploy chồng chéo, SSRF qua URL health check.
- [x] Quyết định: deploy key **sinh trên host đích**, private key không rời khỏi host (xem D08).
- **Nghiệm thu:** tài liệu được review; mỗi rủi ro có task xử lý tương ứng (ghi mã task bên cạnh).
- *Ghi chú: bảng "Rủi ro → task xử lý" gồm thêm 2 rủi ro tự thấy (lệnh quá dài/treo, private key deploy rò rỉ).*

### Q02 (P0) CI cho chính ShellDeck
- [x] Thư mục `.github/` chưa có trong bản zip hiện tại dù README nhắc tới: tạo `.github/workflows/ci.yml` (lint, type-check, test, build cho backend và frontend; cache pnpm).
- [x] Thêm `.github/CONTRIBUTING.md`, `SECURITY.md`, issue/PR template nếu còn thiếu (đúng như README mô tả).
- **Nghiệm thu:** push lên GitHub, badge CI trong README xanh (sửa `OWNER`).
- *Ghi chú: workflow dùng Node 22 + `pnpm/action-setup` (đọc `packageManager`), cache theo lockfile từng thư mục; SECURITY.md có placeholder `<TODO: OWNER/EMAIL>` cho kênh liên hệ.*

### Q03 (P1) Tiện ích dùng chung
- [x] `common/utils/shell-quote.ts` (+ test: dấu nháy, khoảng trắng, ký tự đặc biệt, newline, unicode).
- [x] `common/utils/mask-secrets.ts`: che danh sách giá trị secret trong chuỗi (+ test).
- [x] `common/utils/ssh-exec-stream.ts`: chạy lệnh, trả stdout/stderr theo luồng, có timeout và abort.
- **Nghiệm thu:** test qua; dùng lại được ở M và D.
- *Ghi chú: `ssh-exec-stream` đã được dùng ngay ở M02 (`metrics.collector.ts`).*

### Q04 (P0) Cập nhật tài liệu sau mỗi pha
- [x] `docs/architecture.md`: module mới, sơ đồ luồng metrics và luồng deploy.
- [x] `docs/deploy.md`, `docs/security.md`, `docs/plugin-guide.md` (hook mới), `docs/CHANGELOG.md`, README mục Tính năng.
- **Nghiệm thu:** không còn mô tả lỗi thời; `grep` tên module mới có trong docs.
- *Ghi chú: luồng deploy chưa có nên chưa vẽ (D03 mới vẽ); `plugin-guide.md` chưa cần đổi (hook M07 chưa làm); README cập nhật cả 2 ngôn ngữ, metrics ghi `[~]` vì API/UI (M03–M04) chưa xong.*

### Q05 (P1) Kiểm tra giấy phép phụ thuộc mới
- [x] Mỗi thư viện thêm vào (recharts, template engine, prom-client, ...) cập nhật `docs/THIRD_PARTY_LICENSES.md`.
- **Nghiệm thu:** không có giấy phép xung đột với MIT.
- *Ghi chú: batch Q01–Q03 + M01/M02 không thêm dependency nào (3 tiện ích tự viết); sẽ cập nhật lại khi cài recharts (M04) v.v.*

---

## M — Monitoring

### M01 (P0) Entity `HostMetric` và dọn dữ liệu cũ
- [x] `databases/entities/host-metric.entity.ts` (bảng `host_metrics`): `hostId` (FK, CASCADE), `collectedAt` timestamp, `cpuPercent` real, `memUsedMb` int, `memTotalMb` int, `diskUsedPercent` real, `load1/load5/load15` real, `uptimeSec` bigint, `netRxBytes/netTxBytes` bigint nullable, `ok` boolean.
- [x] Index `(hostId, collectedAt DESC)`.
- [x] Biến môi trường: `METRICS_ENABLED` (mặc định `true`), `METRICS_INTERVAL_SEC` (mặc định 60, tối thiểu 15), `METRICS_RETENTION_DAYS` (mặc định 14).
- [x] Migration `AddHostMetricsTable`; job dọn dữ liệu quá hạn chạy mỗi giờ (theo mẫu `session-log.job.ts`).
- **Nghiệm thu:** `migration:run` / `revert` sạch; job xoá đúng bản ghi cũ (có test).
- *Ghi chú: biến môi trường khai báo trong `env.ts` (zod) và `.env.example`; test job dùng fake timers (chạy ngay + tick giờ + stop).*

### M02 (P0) Bộ thu metrics qua SSH (không cần agent)
- [x] `modules/metrics/metrics.collector.ts`: một lệnh duy nhất lấy `/proc/stat` (2 mẫu cách nhau ~1 giây), `/proc/meminfo`, `df -P /`, `/proc/loadavg`, `/proc/uptime`, `/proc/net/dev`.
- [x] Parser thuần (hàm riêng, test với mẫu output thật, kể cả output lỗi/thiếu/không phải Linux).
- [x] Chỉ thu cho host đã **tin cậy host key** (`hostKeyFingerprint` có giá trị); host chưa tin cậy bị bỏ qua, không lỗi.
- [x] Giới hạn đồng thời (ví dụ 5 host cùng lúc), timeout mỗi host 10 giây, host lỗi ghi `ok=false`.
- [x] `startJob()` theo mẫu `HostHealthService.startJob()`, gọi `stop` khi shutdown.
- [x] Tái sử dụng kết quả: thu metrics thành công thì cập nhật `HostHealthStore` (up), không probe TCP trùng.
- **Nghiệm thu:** chạy với SSH server thử (`dev/dev`, cổng 2222) ra số liệu hợp lý; tắt SSH server thì host chuyển `down` sau chu kỳ kế.
- *Ghi chú: lệnh thu là chuỗi cố định (không có input người dùng → không có injection); exec dùng `ssh-exec-stream` (Q03) timeout 10s; job đăng ký trong `index.ts` và dừng khi shutdown. Nghiệm thu E2E: sshd thử 2222 + postgres tạm, DB có dòng `ok=true` với số liệu thật, tắt sshd → `ok=false` + host `down`.*

### M03 (P0) API metrics
- [x] `GET /hosts/:id/metrics?range=1h|6h|24h|7d` — trả chuỗi thời gian đã **downsample** (tối đa ~300 điểm).
- [x] `GET /hosts/:id/metrics/latest` — điểm mới nhất + trạng thái.
- [x] `GET /metrics/overview` — tóm tắt mọi host của user (cho Dashboard).
- [x] Mọi route lọc theo chủ sở hữu; validate `range` bằng zod.
- [x] Test: user B không đọc được metrics của host user A; downsample đúng số điểm.
- **Nghiệm thu:** gọi qua Swagger ra dữ liệu đúng; response không chứa thông tin nhạy cảm.
- *Ghi chú: `metrics.downsample.ts` chia bucket đều theo khoảng thời gian thực (tối đa 300, `MAX_METRIC_POINTS`), chỉ lấy trung bình các mẫu `ok=true`; bucket toàn mẫu lỗi → `null` + `ok:false`. Overview dùng `DISTINCT ON (host_id)` trong một query. Ownership qua `HostService.getOwnedHost` → user khác nhận 404. Test mới: `metrics.downsample.test.ts` (6) + `metrics.service.test.ts` (7), backend 157/157 pass. E2E với sshd thử 2222: `range=1h` trả số liệu thật, chèn 600 mẫu → đúng 300 điểm (`samples=604`), `range=2h` → 422, latest `up`, overview `total=1 up=1` + topCpu/topDisk; user B metrics/latest → 404, overview `total=0`; JSON không chứa `encryptedSecret`/`v1:`; tắt sshd → latest `down`, overview `up=0 down=1 topCpu=null`; Swagger `/docs/json` có 3 path + schema `MetricPoint`.*

### M04 (P0) Giao diện metrics
- [x] Cài `recharts`; component biểu đồ CPU, RAM, Disk, Load, Network (đa trục thời gian, chọn range).
- [x] Trang chi tiết host `pages/hosts/:id` (hoặc drawer): trạng thái, uptime, các biểu đồ, nút "Làm mới".
- [x] Dashboard: thẻ tổng quan (số host up/down, host dùng CPU/Disk cao nhất) lấy từ `/metrics/overview`.
- [x] Trạng thái rỗng/lỗi/đang tải rõ ràng; tự refresh (TanStack Query `refetchInterval`).
- **Nghiệm thu:** mở host thấy biểu đồ cập nhật theo chu kỳ; host `down` hiển thị đúng.
- *Ghi chú: `recharts@3.11.0`; trang chi tiết ở `pages/hosts/detail/` (route `/hosts/:hostId`), 5 biểu đồ (CPU, RAM, ổ đĩa, load, mạng) + chọn range 1h/6h/24h/7d, nút "Giám sát" trên `HostCard`. Mạng hiển thị KB/s tính từ chênh lệch bộ đếm cumulative (không hiện số thô). Dashboard thêm section "Giám sát" 4 thẻ từ `/metrics/overview`, giữ 4 thẻ cũ. Loading/error/empty có nhãn tiếng Việt; `refetchInterval` 30 giây ở cả trang host và dashboard. Frontend lint + build sạch (`recharts` đã ghi vào THIRD_PARTY_LICENSES).*

### M05 (P0) Luật cảnh báo (alert rules)
- [ ] Entity `AlertRule` (`hostId` hoặc null = mọi host, `metric` enum `cpu|mem|disk|load|down`, `operator`, `threshold`, `forSeconds`, `cooldownSec`, `enabled`) và `AlertEvent` (`ruleId`, `hostId`, `state` `firing|resolved`, `value`, `startedAt`, `resolvedAt`).
- [ ] Bộ đánh giá luật chạy sau mỗi chu kỳ thu: chỉ `firing` khi vượt ngưỡng liên tục ≥ `forSeconds`; `resolved` khi hết vượt; tôn trọng cooldown (không spam).
- [ ] CRUD `/alert-rules`, `GET /alert-events` (phân trang).
- [ ] Test máy trạng thái (vượt ngưỡng thoáng qua không báo, kéo dài mới báo, hồi phục, cooldown).
- **Nghiệm thu:** ép disk ngưỡng thấp → sinh `AlertEvent firing`; hạ ngưỡng → `resolved`.

### M06 (P0) Kênh thông báo
- [ ] Entity `NotificationChannel`: `type` `telegram|webhook|email`, `config` mã hoá (bot token, chat id, URL, secret ký HMAC), `enabled`.
- [ ] Gửi qua Telegram Bot API, webhook (ký `X-ShellDeck-Signature`), email (tái sử dụng dịch vụ email sẵn có).
- [ ] Webhook URL đi qua SSRF guard; timeout 5 giây; retry tối đa 3 lần với backoff.
- [ ] Nút "Gửi thử" trong UI; không bao giờ hiện lại token đã lưu.
- [ ] Test: payload đúng, chữ ký đúng, URL nội bộ bị chặn, lỗi một kênh không làm hỏng kênh khác.
- **Nghiệm thu:** tạo cảnh báo thật → nhận tin Telegram/email/webhook.

### M07 (P1) Hook plugin cho cảnh báo
- [ ] Thêm `onHostDown`, `onHostUp`, `onAlert` vào `PLUGIN_HOOKS` và type context trong `plugin.types.ts` (chỉ field không nhạy cảm: `hostLabel`, `metric`, `value`, `state`, thời điểm; **không** IP, credential).
- [ ] Gọi hook khi trạng thái host đổi và khi alert đổi trạng thái; plugin lỗi không làm sập luồng chính.
- [ ] Cập nhật `plugins/example-webhook` và `docs/plugin-guide.md`; test như `example-plugin.test.ts`.
- **Nghiệm thu:** plugin mẫu nhận được sự kiện khi host down.

### M08 (P1) Xem process / service / container (chỉ đọc)
- [ ] Endpoint whitelist lệnh cố định: top process (`ps`), trạng thái service (`systemctl is-active <unit>`), `docker ps`, cổng đang nghe (`ss -ltn`).
- [ ] Tham số (tên unit) validate bằng regex chặt; không cho lệnh tuỳ ý.
- [ ] FE: tab "Hệ thống" trong trang host.
- **Nghiệm thu:** liệt kê đúng trên SSH server thử; tên unit chứa ký tự lạ bị từ chối.

### M09 (P1) Xem log trực tiếp
- [ ] WS (dùng lại cơ chế ticket của terminal) stream `journalctl -u <unit> -f` hoặc `tail -f <file>`.
- [ ] Whitelist: unit theo regex, file chỉ trong thư mục cho phép (`/var/log`, thư mục project); chặn `..` và symlink thoát thư mục.
- [ ] Giới hạn thời gian stream và tốc độ dòng; ngắt khi client đóng.
- **Nghiệm thu:** xem được log nginx/pm2; đường dẫn ngoài whitelist bị từ chối.

### M10 (P1) Giám sát HTTP và hạn SSL
- [ ] Entity `HttpMonitor` (`url`, `intervalSec`, `expectedStatus`, `timeoutMs`); thu `statusCode`, `responseMs`, `sslExpiresAt`.
- [ ] URL đi qua SSRF guard (resolve IP rồi mới gọi).
- [ ] Cảnh báo khi down, chậm, hoặc SSL còn < 14 ngày (tái dùng M05/M06).
- [ ] FE: trang "Website" với trạng thái, thời gian phản hồi, hạn SSL.
- **Nghiệm thu:** theo dõi 1 website thật; trỏ URL nội bộ bị chặn khi `ALLOW_PRIVATE_HOSTS=false`.

### M11 (P2) Endpoint `/metrics` kiểu Prometheus
- [ ] `prom-client`: số phiên SSH đang mở, số deploy, lỗi theo loại, độ trễ HTTP.
- [ ] Bảo vệ bằng token riêng (`METRICS_TOKEN`) hoặc chỉ cho mạng nội bộ; mặc định tắt.
- **Nghiệm thu:** Prometheus scrape được; không lộ khi không có token.

---

## D — Deploy code web

### D01 (P0) Entity `Project`, `Deployment`, `DeploymentStep`
- [ ] `Project` (bảng `projects`): `name`, `hostId` (FK), `repoUrl`, `branch`, `deployPath`, `preset` enum, `buildCommand`, `startCommand`, `healthCheckUrl` nullable, `keepReleases` int mặc định 5, `webhookSecret` (mã hoá), `encryptedEnv` text (JSON env var, mã hoá), `userId`.
- [ ] `Deployment`: `projectId`, `status` `queued|running|success|failed|cancelled|rolled_back`, `commitSha`, `triggeredBy` `manual|webhook`, `startedAt`, `finishedAt`, `logExcerpt` (giới hạn kích thước).
- [ ] `DeploymentStep`: `deploymentId`, `name`, `status`, `exitCode`, `durationMs`, `order`.
- [ ] Unique `(userId, name)`; index `(projectId, startedAt DESC)`; migration + revert.
- **Nghiệm thu:** migration chạy/hoàn tác sạch; xoá host thì xử lý project đúng (ràng buộc rõ ràng, có test).

### D02 (P0) CRUD Project + validate nghiêm ngặt
- [ ] `/projects` CRUD theo mẫu `hosts`; response không có `encryptedEnv`, `webhookSecret` (chỉ `hasEnv`, `envKeys`).
- [ ] Validate: `deployPath` tuyệt đối, không chứa `..`, ký tự an toàn; `repoUrl` chỉ `https://` hoặc `git@`; `branch` theo regex ref hợp lệ; command tối đa độ dài, cấm xuống dòng.
- [ ] Env var: tên theo `^[A-Z_][A-Z0-9_]*$`, giá trị mã hoá; sửa không gửi giá trị thì giữ bản cũ.
- [ ] Test: IDOR (user B truy cập project của A → 404), payload injection bị từ chối.
- **Nghiệm thu:** thao tác qua Swagger; DB thấy `encrypted_env` bắt đầu bằng `v1:`.

### D03 (P0) Bộ chạy pipeline deploy
- [ ] `modules/deployments/deploy.runner.ts`: chạy tuần tự các bước qua `SshService.exec` (clone/fetch → install → build → release → restart → health check); mỗi bước có timeout riêng và ghi `DeploymentStep`.
- [ ] Khoá: mỗi project chỉ **một** deploy chạy cùng lúc (request thứ hai nhận 409 hoặc xếp hàng).
- [ ] Env var truyền qua kênh an toàn (không in ra command line, không lọt vào `ps`); log đi qua `mask-secrets`.
- [ ] Huỷ deploy (`POST /deployments/:id/cancel`) dừng lệnh đang chạy, trạng thái `cancelled`.
- [ ] Khi API khởi động lại, deploy `running` bị bỏ dở được đánh dấu `failed` (có job dọn).
- [ ] Test (mock SshService): thứ tự bước, lỗi giữa chừng dừng đúng, khoá chồng chéo, mask secret.
- **Nghiệm thu:** deploy một app mẫu lên SSH server thử thành công; bước lỗi dừng pipeline và báo đúng bước.

### D04 (P0) Stream log deploy thời gian thực
- [ ] WS `deployments/:id/logs` dùng ticket một lần như terminal; chỉ chủ project được nghe.
- [ ] Gửi dòng log theo từng bước; client vào muộn nhận lại phần đã chạy (replay từ bộ đệm).
- [ ] Lưu `logExcerpt` giới hạn (ví dụ 200 KB), cắt đầu giữ đuôi; ghi rõ khi bị cắt.
- **Nghiệm thu:** thấy log chảy trực tiếp; F5 giữa chừng vẫn xem lại được.

### D05 (P1) Preset theo loại project
- [ ] Preset: `node-pm2`, `docker-compose`, `static-nginx`, `nextjs`, `php-laravel` — mỗi preset là dữ liệu (các bước + lệnh mặc định), có thể chỉnh sau khi chọn.
- [ ] `GET /projects/presets` trả danh sách và mô tả; test snapshot lệnh sinh ra.
- **Nghiệm thu:** chọn preset là có sẵn lệnh hợp lý; chỉnh tay vẫn được.

### D06 (P1) Release + rollback
- [ ] Cấu trúc `deployPath/releases/<timestamp>` + symlink `current`; giữ `keepReleases` bản mới nhất, xoá bản cũ.
- [ ] `POST /projects/:id/rollback` đổi symlink về release trước đó rồi restart.
- [ ] Thư mục dùng chung (`shared/`: `.env`, `uploads`) link vào mỗi release.
- [ ] Test (mock): dọn đúng số release, rollback đúng bản.
- **Nghiệm thu:** deploy 3 lần rồi rollback về bản 2 chạy đúng.

### D07 (P1) Health check sau deploy + tự rollback
- [ ] Sau restart, gọi `healthCheckUrl` (qua SSRF guard hoặc `curl` từ chính host đích) tối đa N lần; không đạt thì đánh dấu thất bại.
- [ ] Tuỳ chọn `autoRollback`: thất bại thì tự về release trước, trạng thái `rolled_back`.
- **Nghiệm thu:** deploy bản cố tình lỗi → tự rollback, app cũ vẫn chạy.

### D08 (P0) Deploy key
- [ ] `POST /projects/:id/deploy-key`: chạy `ssh-keygen -t ed25519` **trên host đích**, trả về **chỉ public key** để dán vào GitHub (Deploy keys, read-only).
- [ ] Private key không bao giờ rời host; không lưu trong DB.
- [ ] Nút "Kiểm tra truy cập repo" (`git ls-remote`) hiển thị kết quả đã phân loại lỗi.
- **Nghiệm thu:** repo private clone được bằng deploy key; DB và API không chứa private key.

### D09 (P1) Webhook tự động deploy (GitHub push)
- [ ] `POST /webhooks/github/:projectId` (không cần JWT): xác thực `X-Hub-Signature-256` bằng HMAC-SHA256 với `webhookSecret`, so sánh `timingSafeEqual`.
- [ ] Chỉ deploy khi push đúng `branch` của project; bỏ qua event khác; chống replay bằng `X-GitHub-Delivery` đã thấy.
- [ ] Rate limit riêng; luôn trả mã trung tính khi chữ ký sai (không lộ project tồn tại hay không).
- [ ] Test: chữ ký sai/thiếu → 401; replay → bỏ qua; sai branch → bỏ qua; đúng → tạo deployment `triggeredBy=webhook`.
- **Nghiệm thu:** push lên GitHub thật kích hoạt deploy.

### D10 (P0) Giao diện Deploy
- [ ] Trang `Projects`: danh sách, trạng thái deploy gần nhất, nút Deploy / Rollback.
- [ ] Form tạo/sửa project (chọn host, preset, env var dạng bảng key-value, che giá trị đã lưu).
- [ ] Màn hình deploy: các bước, thanh tiến trình, log trực tiếp (xterm hoặc khung log), nút Huỷ.
- [ ] Lịch sử deploy: ai, commit nào, trạng thái, thời lượng; xem lại log cũ.
- [ ] Thêm mục "Projects" vào `AppLayout`.
- **Nghiệm thu:** từ tạo project đến deploy và rollback thực hiện hoàn toàn trên UI.

---

## C — Tự sinh CI/CD

### C01 (P0) Bộ nhận diện stack
- [ ] `modules/generator/stack-detector.ts` — hàm thuần: nhận danh sách file và nội dung vài file chính (`package.json`, `Dockerfile`, `docker-compose.yml`, `composer.json`, `requirements.txt`, `pnpm-lock.yaml`/`yarn.lock`/`package-lock.json`).
- [ ] Trả về: ngôn ngữ, framework (Express, NestJS, Next.js, Vite/React, Laravel, ...), package manager, Node version (từ `engines`/`.nvmrc`), script build/test/start, có Docker hay không.
- [ ] Test với mẫu fixture của từng loại project.
- **Nghiệm thu:** nhận diện đúng ≥ 5 loại project mẫu; input lạ trả `unknown` chứ không lỗi.

### C02 (P0) Mẫu sinh file
- [ ] Chọn engine template (Handlebars/EJS), thêm vào `THIRD_PARTY_LICENSES.md`.
- [ ] Template: `.github/workflows/ci.yml`, `.github/workflows/deploy.yml`, `.gitlab-ci.yml`, `Dockerfile` (multi-stage), `docker-compose.yml`, cấu hình Nginx (reverse proxy + HTTPS), `ecosystem.config.js` (pm2).
- [ ] Template lưu thành file riêng trong `backend/src/assets/templates/generator/` (không nhúng chuỗi trong code).
- **Nghiệm thu:** render ra file hợp lệ cho từng stack ở C01.

### C03 (P0) API preview
- [ ] `POST /generator/preview` nhận `{ stack, options }` (provider `github|gitlab`, kiểu deploy `ssh|shelldeck-webhook`, Node version, branch, bật cache/test) → trả `files: [{ path, content }]`.
- [ ] `POST /generator/detect` nhận danh sách file/manifest → trả stack (có thể lấy file từ host qua SFTP theo `projectId` — dùng lại `SftpService`).
- [ ] Giới hạn kích thước input; **không** nhận hay trả secret; chỉ sinh placeholder `${{ secrets.X }}`.
- [ ] Test: YAML sinh ra parse được (dùng thư viện `yaml`), không chứa secret thật, đúng cấu trúc job.
- **Nghiệm thu:** gọi preview ra đủ file cho từng tuỳ chọn.

### C04 (P0) Wizard giao diện
- [ ] Wizard 3 bước: Chọn project/nguồn → Xác nhận stack & tuỳ chọn → Xem trước file.
- [ ] Xem trước có tab từng file, nút Copy, Tải từng file, **Tải ZIP** (dùng `jszip` hoặc tạo ZIP phía server).
- [ ] Cho chỉnh stack nếu nhận diện sai trước khi sinh.
- [ ] Danh sách "secrets cần thêm vào GitHub/GitLab" hiển thị kèm file sinh ra.
- **Nghiệm thu:** từ một project thật sinh được bộ file, dán vào repo và pipeline chạy.

### C05 (P1) Workflow deploy gọi ngược ShellDeck
- [ ] Tuỳ chọn "deploy qua ShellDeck": workflow gọi webhook D09 (có chữ ký HMAC) thay vì giữ SSH key trong GitHub Secrets.
- [ ] Hướng dẫn từng bước trong UI (đặt secret, test webhook).
- **Nghiệm thu:** CI xanh → ShellDeck tự deploy; hướng dẫn đúng khi làm theo.

### C06 (P2) Commit / tạo PR thẳng vào repo
- [ ] GitHub OAuth App (scope tối thiểu), token mã hoá; sinh nhánh `shelldeck/ci-setup` và mở PR chứa các file.
- [ ] Không ghi đè file đã có; nếu trùng thì hiển thị diff để người dùng chọn.
- **Nghiệm thu:** PR được tạo trên repo thử; thu hồi token xoá sạch dữ liệu.

### C07 (P2) Gợi ý bằng AI (tuỳ chọn, tự mang API key)
- [ ] Mặc định **tắt**; người dùng tự nhập API key (mã hoá) hoặc chạy hoàn toàn offline bằng template.
- [ ] Chỉ gửi manifest đã lược (không gửi `.env`, không gửi secret); hiển thị chính xác dữ liệu sẽ gửi trước khi gọi.
- [ ] Kết quả AI luôn đi qua bước validate YAML/lint trước khi hiển thị.
- **Nghiệm thu:** bật/tắt hoạt động đúng; không có request ra ngoài khi tắt (có test).

### C08 (P1) Kiểm tra file sinh ra
- [ ] Test tự động: mọi tổ hợp (stack × provider × kiểu deploy) render ra YAML/Dockerfile hợp lệ; lint bằng `actionlint`/`hadolint` ở CI nếu khả thi.
- **Nghiệm thu:** CI của ShellDeck fail nếu template sinh ra file lỗi.

---

## X — Mở rộng (chọn thêm nếu còn thời gian)

### X01 (P1) Chạy snippet trên nhiều host cùng lúc
- [ ] Chọn nhiều host + một snippet → chạy song song, kết quả theo từng host (exit code, output cắt gọn).
- [ ] Giới hạn số host và thời gian; yêu cầu xác nhận trước khi chạy; ghi audit.

### X02 (P1) Vai trò và nhật ký audit
- [ ] Vai trò `admin | operator | viewer` (viewer chỉ xem metrics/log, không deploy/terminal).
- [ ] Bảng `audit_logs` ghi mọi hành động nhạy cảm (deploy, rollback, đổi env, chạy snippet nhiều host, thêm kênh thông báo).

### X03 (P2) Quản lý Nginx và HTTPS
- [ ] Trình sửa cấu hình Nginx có `nginx -t` trước khi áp dụng và tự khôi phục khi lỗi.
- [ ] Nút cấp chứng chỉ Let's Encrypt (certbot) và gia hạn.

### X04 (P2) Quản lý cron job
- [ ] Liệt kê/thêm/sửa/xoá crontab của user trên host; validate biểu thức cron.

### X05 (P2) Script khởi tạo server mới
- [ ] Bộ script provision có kiểm tra trước (cài Docker, Nginx, firewall cơ bản), chạy từng bước có log, cho phép dry-run.

---

## Nghiệm thu toàn bộ bản nâng cấp

- [ ] Một kịch bản demo trọn vẹn: thêm host → xem metrics → đặt cảnh báo → tạo project từ preset → deploy → push GitHub tự deploy → deploy lỗi tự rollback → sinh CI/CD cho project khác.
- [ ] `pnpm lint`, `pnpm type-check`, `pnpm test` (backend) và `pnpm build` (frontend) đều qua.
- [ ] Quét secret trước khi release: không có giá trị thật trong repo, `.env.example`, log, fixture test.
- [ ] Tài liệu (Q04), CHANGELOG và slide/báo cáo cập nhật phần tính năng mới.
