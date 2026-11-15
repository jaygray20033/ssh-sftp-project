# Security Policy / Chính sách bảo mật

> EN below. Tiếng Việt ở trên.

## Báo cáo lỗ hổng / Reporting a vulnerability

**Đừng mở issue công khai cho lỗ hổng bảo mật.**

Vui lòng dùng [GitHub Security Advisories → "Report a vulnerability"](../../security/advisories/new)
của repository này. Nếu không khả dụng, liên hệ người bảo trì trực tiếp
(địa chỉ nằm trên trang GitHub của người bảo trì, `<TODO: sửa OWNER/EMAIL>`).

Thông tin cần có:

- Mô tả lỗ hổng và tác động (thấp/trung bình/nghiêm trọng).
- Bước tái hiện tối thiểu hoặc PoC.
- Phiên bản/commit bị ảnh hưởng.

Chúng tôi cam kết phản hồi trong vòng **72 giờ** và công bố bản sửa kèm ghi nhận tên
người báo cáo (nếu bạn muốn).

## Phạm vi / Scope

Bao gồm: API backend, frontend web, gateway WebSocket, script deploy trong `infra/`.

Không bao gồm: lỗ hổng của phần mềm bên thứ ba riêng lẻ (báo thẳng cho upstream),
tấn công yêu cầu truy cập vật lý hoặc social engineering.

## Nguyên tắc bảo mật của ShellDeck

- Secret (mật khẩu, private key, token) luôn mã hoá AES-256-GCM; API chỉ trả cờ `has*`.
- Host key SSH được xác minh bằng fingerprint SHA256; không tin tưởng mặc định.
- Guard chống SSRF cho mọi địa chỉ do người dùng chỉ định.
- Không ghi nội dung gõ phím vào log; bản ghi phiên là opt-in và có cảnh báo.
- Chi tiết: [docs/security.md](../docs/security.md).

---

# EN

Please do not open public issues for security vulnerabilities. Use GitHub Security
Advisories ("Report a vulnerability") instead. Include a description, impact,
minimal reproduction steps, and the affected version/commit. We aim to respond
within 72 hours and will credit you in the fix announcement if you wish.

Security principles: secrets are always AES-256-GCM encrypted and never returned
by the API; SSH host keys are verified by fingerprint; SSRF guard on every
user-controlled address; no keystroke logging. See docs/security.md for details.
