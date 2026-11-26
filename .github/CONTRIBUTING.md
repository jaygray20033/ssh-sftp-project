# Contributing to ShellDeck / Đóng góp cho ShellDeck

> EN below. Tiếng Việt ở trên.

Cảm ơn bạn muốn đóng góp! Đây là dự án môn học mã nguồn mở — mọi PR đều được hoan nghênh.

## Cách bắt đầu

1. Fork repo, clone về máy, đọc [docs/development.md](../docs/development.md) để dựng môi trường (Docker compose có sẵn DB dev + SSH server thử).
2. Chọn một mục trong `docs/TODO.md` hoặc `docs/TODO-UPGRADE.md` (các task P0 trước, P1, P2 sau).
3. Tạo branch: `feat/<tên-task>` hoặc `fix/<mô-tả>`.

## Quy ước khi code

- Package manager: **pnpm** (không dùng npm/yarn).
- Backend (Node 22 + Express + TypeORM): mỗi module theo mẫu `route → controller → service → repository → dto (zod)`; mẫu chuấn là `backend/src/modules/hosts/`.
- Frontend (React 19 + Vite): mỗi trang theo mẫu `pages/<tên>/{index.tsx, store.ts, hooks.ts}`; mẫu chuấn là `frontend/src/pages/monitors/`.
- Code và comment bằng tiếng Anh; giao diện người dùng bằng tiếng Việt; tài liệu song ngữ (Việt trên).
- Bảo mật: đọc [SECURITY.md](SECURITY.md) và quy tắc bắt buộc trong [docs/CLAUDE.md](../docs/CLAUDE.md) — không bao giờ trả secret qua API, không ghi secret vào log, mọi truy vấn lọc theo `userId`.
- Dependency mới: chỉ dùng giấy phép MIT / Apache-2.0 / BSD / ISC, ghi vào `docs/THIRD_PARTY_LICENSES.md`.

## Trước khi gửi PR

```bash
cd backend  && pnpm lint && pnpm type-check && pnpm test && pnpm build
cd frontend && pnpm lint && pnpm build
```

- Viết test cho logic mới (mô hình hiện có: vitest, service + parser đều có test).
- Commit theo Conventional Commits: `feat(hosts): ...`, `fix(terminal): ...`, `docs: ...`, `chore: ...`. Mỗi task một commit.
- PR mô tả rõ: làm gì, tại sao, đã nghiệm thu thế nào (mục "Nghiệm thu" trong TODO).

## Báo lỗi

Mở issue với template Bug Report: bước tái hiện, kỳ vọng vs thực tế, log liên quan (bỏ secret!).

---

# EN

Thanks for contributing! This is an open-source course project — every PR is welcome.

1. Fork, clone, and set up with [docs/development.md](../docs/development.md).
2. Pick a task from `docs/TODO.md` or `docs/TODO-UPGRADE.md` (P0 first).
3. Branch naming: `feat/<task>` or `fix/<topic>`.

Conventions: pnpm only; follow the module/page patterns in `docs/CLAUDE.md`; code/comments in English, UI strings in Vietnamese; secrets never leave the encrypted store; new dependencies must be MIT/Apache-2.0/BSD/ISC.

Before opening a PR: `pnpm lint && pnpm type-check && pnpm test && pnpm build` (backend) and `pnpm lint && pnpm build` (frontend). Commit with Conventional Commits, one task per commit.
