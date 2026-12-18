# Tasko Frontend (React + Vite SPA)

Ứng dụng giao diện người dùng cho hệ thống quản lý dự án và công việc **Tasko**, xây dựng trên **React 19**, **TypeScript**, **Vite**, **Tailwind CSS**, **TanStack Query**, **Zustand** và **Socket.IO Client**.

---

## 1. Các phân hệ giao diện chính (`src/`)

- **Public & Legal:** Trang giới thiệu (`/`), Chính sách bảo mật (`/privacy`), Điều khoản dịch vụ (`/terms`) kèm cấu hình SEO (`robots.txt`, `sitemap.xml`, `site.webmanifest`, `useDocumentMeta`).
- **Xác thực (`pages/auth/`):** Đăng nhập Local & Google OAuth (`@react-oauth/google`), Đăng ký, Xác thực Email, Quên mật khẩu & Đặt lại mật khẩu với OTP.
- **Workspace (`pages/workspace/`):** Dashboard tổng quan cá nhân, danh sách dự án, Wizard tạo dự án (Scrum/Kanban/Scrumban + AI Project Setup), quản lý thành viên & cài đặt Workspace, tìm kiếm toàn cục (`Ctrl+K`).
- **Project Views (`pages/project/`):**
  - `KanbanBoardView`: Kéo thả công việc (`@dnd-kit`) và kiểm tra luồng chuyển trạng thái (`Workflow`).
  - `BacklogView`: Quản lý Backlog và vòng đời Sprint (Planned / Active / Completed).
  - `ControlBoardView`: Trung tâm chỉ huy tiến độ Scrum/Kanban/Scrumban.
  - `ListView`, `CalendarView`, `GanttView`, `ProjectSettingsPage`.
- **Cộng tác & AI (`components/project/`):** Chi tiết Task (bình luận, tệp đính kèm), `AiDocumentAnalyzerModal` trích xuất Task từ tài liệu, `NotificationBell` & đồng bộ realtime qua `useProjectRealtime`.

---

## 2. Cài đặt & Chạy cục bộ

```bash
npm ci
cp .env.example .env
```

Biến môi trường trong [`.env.example`](.env.example):
```env
VITE_API_URL=http://localhost:3000/api/v1
VITE_GOOGLE_CLIENT_ID=your-google-oauth-client-id.apps.googleusercontent.com
```

Chạy server phát triển:
```bash
npm run dev
```

---

## 3. Các lệnh kiểm thử & chất lượng mã nguồn

```bash
npx tsc --noEmit      # Kiểm tra kiểu TypeScript nghiêm ngặt
npm run lint          # Chạy Oxlint trên src/
npm run test          # Chạy Unit & Component Tests (Vitest + Testing Library)
npm run test:cov      # Chạy test + xuất báo cáo V8 Coverage vào coverage/
npm run build         # Biên dịch production bundle vào dist/
```

---

## 4. CI/CD & Production

- **CI Pipeline ([`.github/workflows/ci.yml`](.github/workflows/ci.yml)):** Chạy `tsc --noEmit`, `npm run lint`, `npm run test:cov`, `npm audit --omit=dev --audit-level=high`, `gitleaks` secret scan và `npm run build`.
- **Production Hosting:** Triển khai trên **Vercel** tại `https://tasko.page` (cấu hình SPA rewrite & cache header tại [`vercel.json`](vercel.json)).
