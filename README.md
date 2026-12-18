# Tasko — Enterprise Project & Task Management Platform

> **Đề tài Tiểu luận Chuyên ngành (HCM-UTE — Khoa Công nghệ Thông tin, Bộ môn Công nghệ Phần mềm):**  
> *Phân tích, thiết kế và xây dựng hệ thống quản lý dự án và công việc cho doanh nghiệp (Hệ thống Tasko)*  
> - **Nhóm thực hiện:** Nhóm 03 — Nguyễn Đăng Khoa (`23110242`) & Nguyễn Đình Quang Minh (`23110264`)  
> - **Giảng viên hướng dẫn:** PGS. TS. Hoàng Văn Dũng  
> - **Môi trường Production:** [https://tasko.page](https://tasko.page) · API Healthcheck: `https://api.tasko.page/api/v1/health`

---

## 1. Tổng quan & Kiến trúc hệ thống

Tasko được thiết kế theo mô hình **Client–Server** kết hợp kiến trúc **Modular Monolith + Layered Architecture** (`Controller -> Service -> Repository`) ở phía Backend và **Feature-based SPA** ở phía Frontend. Hệ thống hỗ trợ đồng thời 3 phương pháp quản lý Agile (**Scrum**, **Kanban**, **Scrumban**) trên cùng một kho dữ liệu:

- **Tài khoản & Bảo mật:** Đăng ký/xác thực Email, Google OAuth 2.0, JWT Access Token + HttpOnly Rotating Refresh Token (có cơ chế Token Reuse Detection), phân quyền **RBAC 2 cấp** (Workspace & Project với 10 quyền chi tiết).
- **Quản lý Không gian & Dự án:** Workspace đa thành viên, khởi tạo dự án theo phương pháp Scrum / Kanban / Scrumban, cấu hình Status (WIP limit), WorkType, Workflow Transition, Label, Custom Field.
- **Chu kỳ Sprint & Công việc:** Backlog, lập kế hoạch/khởi chạy/hoàn thành Sprint, Board Kanban, List View, Calendar View, Gantt View, Control Board.
- **Cộng tác & Realtime:** Bình luận, tệp đính kèm (Cloudinary), thông báo nhắc hạn tự động (Schedule + Brevo SMTP), đồng bộ tức thời qua **Socket.IO** (`/realtime`).
- **Tích hợp AI (Google Gemini):** Trích xuất Task từ tài liệu `.pdf`, `.docx`, `.md`, `.txt` (`AiDocumentController`) và gợi ý cấu trúc dự án (`AiProjectSetupController`).

```text
Browser (https://tasko.page) ──(HTTPS + WSS /realtime)──▶ Azure VPS (Docker Compose)
   │                                                            │
Vercel (React 19 + Vite SPA)                     NestJS 12 Backend (ghcr.io)
                                                        │
                              ┌─────────────────────────┼─────────────────────────┐
                              ▼                         ▼                         ▼
                   PostgreSQL (TypeORM)        Google OAuth & Gemini      Cloudinary / Brevo SMTP
```

---

## 2. Cấu trúc thư mục

| Thư mục / Tệp | Mô tả |
| :--- | :--- |
| `frontend/` | Ứng dụng Web SPA (React 19, Vite, TypeScript, Tailwind CSS, TanStack Query, Zustand, Socket.IO Client). |
| `backend/` | Máy chủ API & WebSocket (NestJS 12, TypeORM, PostgreSQL, Socket.IO, Vitest, Oxlint). |
| `docs/diagrams/` | Bộ sơ đồ UML chuẩn hóa theo mã nguồn (Class Diagram & Sequence Diagram bằng Mermaid). |
| `TESTS.md` | Tài liệu mô tả danh sách kịch bản kiểm thử tự động. |
| `.github/workflows/` | Pipeline CI cho monorepo; pipeline build/deploy độc lập nằm tại `backend/.github/workflows/deploy.yml` và `frontend/.github/workflows/ci.yml`. |

---

## 3. Hướng dẫn cài đặt & chạy cục bộ

### Yêu cầu môi trường
- **Node.js** `>= 22.x` và **npm**
- **PostgreSQL** `>= 15` (cục bộ hoặc Neon/cloud PostgreSQL)
- **Docker** (tùy chọn nếu chạy container Backend)

### Bước 1: Cấu hình & chạy Backend
```bash
cd backend
cp .env.example .env
# Điền DATABASE_URL, JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, GOOGLE_CLIENT_ID...
npm ci
npm run db:bootstrap
npm run start:dev
```
Chi tiết xem tại [backend/README.md](backend/README.md).

### Bước 2: Cấu hình & chạy Frontend
```bash
cd frontend
cp .env.example .env
# Điền VITE_API_URL=http://localhost:3000/api/v1 và VITE_GOOGLE_CLIENT_ID
npm ci
npm run dev
```
Chi tiết xem tại [frontend/README.md](frontend/README.md).

---

## 4. Kiểm thử, Chất lượng mã nguồn & Bảo mật

### Backend (`backend/`)
```bash
npm run lint        # Oxlint (--type-aware)
npm run test        # Vitest unit tests
npm run test:cov    # Vitest + báo cáo V8 Coverage
npm run test:e2e    # E2E tests
npm run build       # Biên dịch NestJS
```

### Frontend (`frontend/`)
```bash
npx tsc --noEmit    # Kiểm tra kiểu TypeScript nghiêm ngặt
npm run lint        # Oxlint kiểm tra mã nguồn src/
npm run test        # Vitest unit & component tests
npm run test:cov    # Vitest + báo cáo V8 Coverage
npm run build       # Build production bundle
```

### Quét lỗ hổng & Secret
```bash
# Kiểm tra lỗ hổng thư viện runtime
npm audit --omit=dev --audit-level=high

# Quét secret bằng Gitleaks (trong CI dùng trực tiếp binary gitleaks)
gitleaks git --no-banner --redact --verbose .
```

---

## 5. CI/CD & Triển khai Production

- **Backend (`backend/.github/workflows/deploy.yml`):** Tự động chạy `lint` -> `test:cov` -> `npm audit` -> `gitleaks` -> `build` -> Build & Push Docker image lên **GitHub Container Registry (`ghcr.io`)** -> SSH vào **Azure VPS** (`/opt/tasko`) để `docker compose pull` và kiểm tra `/api/v1/health`.
- **Frontend (`frontend/.github/workflows/ci.yml` + Vercel):** Tự động chạy `tsc --noEmit` -> `lint` -> `test:cov` -> `npm audit` -> `gitleaks` -> `build`, đồng thời triển khai Production lên **Vercel** tại domain `https://tasko.page`.
