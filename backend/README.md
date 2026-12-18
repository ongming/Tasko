# Tasko Backend (NestJS API & Realtime Server)

Dịch vụ Backend cho hệ thống quản lý dự án và công việc **Tasko**, xây dựng trên **NestJS 12**, **TypeORM**, **PostgreSQL** và **Socket.IO**.

---

## 1. Kiến trúc Module (`src/modules/`)

| Module | Chức năng chính |
| :--- | :--- |
| `auth` | Đăng ký, xác thực Email, Đăng nhập Local/Google OAuth, JWT Access + Refresh Token Rotation, Quên/Đặt lại mật khẩu. |
| `rbac` | Phân quyền 2 cấp (Workspace & Project), 10 mã quyền (`RbacSeederService`), `RbacPermissionGuard`, `ProjectAccessResolver`. |
| `workspaces` | Tạo/cập nhật/xóa Workspace, quản lý thành viên, tổng quan Dashboard & tìm kiếm toàn cục. |
| `projects` | Tạo/cấu hình Project (Scrum/Kanban/Scrumban), Status, WorkType, Workflow Transition, Label, CustomField, StarredProject. |
| `sprints` | Lập kế hoạch, khởi chạy, hoàn thành Sprint & chuyển Task dở dang về Backlog/Sprint khác. |
| `tasks` | CRUD Task, subtask, module, kéo thả vị trí (Lexorank/fractional), bộ lọc & phân trang, Activity log. |
| `collaboration` | Bình luận Task (`TaskComment`) và tệp đính kèm (`TaskAttachment` lưu trên Cloudinary). |
| `ai-document` | Trích xuất nội dung `.pdf/.docx/.md/.txt` (`DocumentParserService`) và sinh đề xuất bằng **Google Gemini** (`GeminiAiService`). |
| `notifications` | Thông báo trong ứng dụng & Cron Job nhắc hạn công việc qua Brevo SMTP (`MailModule`). |
| `realtime` | WebSocket Gateway (`/realtime`) xác thực JWT và phát sự kiện realtime theo từng room dự án/người dùng. |

---

## 2. Cài đặt & Chạy cục bộ

```bash
npm ci
cp .env.example .env
```

Cập nhật các biến môi trường bắt buộc trong `.env` (tham khảo [`.env.example`](.env.example)):
- `DATABASE_URL`, `PORT`
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
- `FRONTEND_URL`, `APP_URL`
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`
- `SMTP_*`, `CLOUDINARY_*`, `GEMINI_API_KEY`

Khởi tạo cơ sở dữ liệu và chạy server:
```bash
npm run db:bootstrap
npm run migration:run
npm run start:dev
```

Healthcheck endpoint: `GET /api/v1/health`

---

## 3. Các lệnh kiểm thử & chất lượng mã nguồn

```bash
npm run lint          # Chạy Oxlint (--type-aware src/ test/)
npm run format        # Định dạng mã nguồn bằng Prettier
npm run test          # Chạy toàn bộ Unit Test (Vitest)
npm run test:cov      # Chạy Unit Test + xuất báo cáo V8 Coverage vào coverage/
npm run test:e2e      # Chạy End-to-End Test
npm run build         # Biên dịch TypeScript sang dist/
```

---

## 4. Đóng gói Docker & Triển khai CI/CD

Workflow [`.github/workflows/deploy.yml`](.github/workflows/deploy.yml) thực hiện tự động khi push lên nhánh `main`:
1. `Run linter` (`npm run lint`)
2. `Run unit tests with coverage` (`npm run test:cov`)
3. `Audit production dependencies` (`npm audit --omit=dev --audit-level=high`)
4. `Secret scan (gitleaks)` (`./gitleaks git --no-banner --redact --verbose .`)
5. `Build NestJS app` (`npm run build`)
6. Build Docker image từ [`Dockerfile`](Dockerfile) và đẩy lên **GHCR (`ghcr.io`)**
7. SSH triển khai lên **Azure VPS** (`/opt/tasko`) và xác minh `/api/v1/health` trả HTTP 200.
