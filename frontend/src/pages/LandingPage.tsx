import { useState } from "react";
import { Link } from "react-router-dom";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import Logo from "@/components/Logo";
import { useDocumentMeta } from "@/hooks/useDocumentMeta";
import minhImg from "@/assets/imgs/Minh.jpg";
import khoaImg from "@/assets/imgs/Khoa.jpg";
import heroBoardPreview from "@/assets/imgs/hero-board-preview.png";
import methodologyBacklogPreview from "@/assets/imgs/methodology-backlog-preview.png";
import {
  ArrowRight,
  ArrowUpRight,
  Lock,
  Layers,
  Sliders,
  Bot,
  MessageSquare,
  Boxes,
  Shuffle,
  Check,
  FileText,
  Sparkles,
  CheckSquare,
  Mail,
} from "lucide-react";

type MethodKey = "Scrum" | "Kanban" | "Scrumban";

const METHOD_CONTENT: Record<
  MethodKey,
  {
    description: string;
    points: string[];
    preview: string;
    previewAlt: string;
  }
> = {
  Scrum: {
    description:
      "Lập kế hoạch theo từng chu kỳ Sprint cố định, quản lý kho Backlog tập trung và theo dõi vận tốc hoàn thành của đội ngũ.",
    points: [
      "Backlog, lập kế hoạch và đóng mở Sprint rõ ràng",
      "Giới hạn một Sprint đang chạy cho mỗi dự án để giữ tập trung",
      "Tự động chuyển công việc chưa hoàn tất sang Sprint kế tiếp hoặc Backlog",
    ],
    preview: methodologyBacklogPreview,
    previewAlt: "Giao diện Backlog và Kế hoạch Sprint trên Tasko",
  },
  Kanban: {
    description:
      "Trực quan hóa luồng công việc liên tục qua các cột trạng thái, kiểm soát giới hạn WIP và kéo thả mượt mà theo thời gian thực.",
    points: [
      "Bảng Kanban kéo thả linh hoạt với giới hạn WIP cho từng cột",
      "Tùy chỉnh quy trình trạng thái và điều kiện chuyển bước theo dự án",
      "Đồng bộ tức thì qua WebSocket cho toàn bộ thành viên đang mở bảng",
    ],
    preview: heroBoardPreview,
    previewAlt: "Giao diện bảng Kanban thực tế trên Tasko",
  },
  Scrumban: {
    description:
      "Kết hợp nhịp làm việc theo Sprint của Scrum với bảng luồng liên tục và biểu đồ Gantt của Kanban cho các đội phát triển linh hoạt.",
    points: [
      "Kết hợp Kho Backlog, Bảng Kanban, Lịch và Biểu đồ Gantt trong cùng dự án",
      "Lọc công việc theo Sprint, người thực hiện, độ ưu tiên và loại công việc",
      "Chuyển đổi phương pháp quản lý bất cứ lúc nào mà không mất dữ liệu",
    ],
    preview: methodologyBacklogPreview,
    previewAlt: "Giao diện kết hợp Backlog và Sprint trên Tasko",
  },
};

const FEATURES = [
  {
    icon: Layers,
    title: "Đa phương pháp quản lý",
    description:
      "Vận hành Scrum, Kanban hoặc Scrumban trên cùng một nền tảng với bộ công cụ đồng nhất.",
  },
  {
    icon: Sliders,
    title: "Control Board",
    description:
      "Theo dõi tổng quan tiến độ, phân bổ khối lượng công việc và cấu hình dự án trên một màn hình.",
  },
  {
    icon: Bot,
    title: "Trợ lý AI Gemini",
    description:
      "Phân tích tài liệu đặc tả (.pdf, .docx, .md, .txt) để đề xuất cấu trúc dự án và danh sách task.",
  },
  {
    icon: MessageSquare,
    title: "Cộng tác thời gian thực",
    description:
      "Đồng bộ bảng công việc, bình luận, tệp đính kèm và thông báo chuông tức thì qua WebSocket.",
  },
  {
    icon: Boxes,
    title: "Phân cấp Module & Lộ trình",
    description:
      "Tổ chức công việc theo Module, Subtask và theo dõi tiến độ trực quan trên Lịch & Biểu đồ Gantt.",
  },
  {
    icon: Shuffle,
    title: "Phân quyền RBAC 2 cấp",
    description:
      "Kiểm soát truy cập chặt chẽ giữa Không gian làm việc và từng Dự án với vai trò Owner, Member, Viewer.",
  },
];

const CAPABILITY_PILLARS = [
  {
    metric: "Scrum · Kanban · Scrumban",
    label: "Chuyển đổi linh hoạt không mất dữ liệu",
  },
  {
    metric: "WebSocket Realtime",
    label: "Đồng bộ bảng, bình luận và thông báo tức thì",
  },
  {
    metric: "RBAC 2 cấp + JWT",
    label: "Kiểm soát quyền truy cập ở tầng Backend",
  },
  {
    metric: "Gemini AI",
    label: "Bóc tách tài liệu thành cấu trúc công việc",
  },
];

function GithubIcon({ className = "w-4 h-4" }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path
        fillRule="evenodd"
        clipRule="evenodd"
        d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
      />
    </svg>
  );
}

function LinkedinIcon({ className = "w-4 h-4" }) {
  return (
    <svg className={className} fill="currentColor" viewBox="0 0 24 24" aria-hidden="true">
      <path d="M19 3a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h14m-.5 15.5v-5.3a3.26 3.26 0 0 0-3.26-3.26c-.85 0-1.84.52-2.28 1.3v-1.11h-2.79v8.37h2.79v-4.93c0-.77.62-1.4 1.39-1.4a1.4 1.4 0 0 1 1.4 1.4v4.93h2.75M6.46 8.76a1.48 1.48 0 1 0-.01-2.96 1.48 1.48 0 0 0 .01 2.96M7.86 18.5V10.13H5.07v8.37h2.79z" />
    </svg>
  );
}

const REVEAL_EASE: [number, number, number, number] = [0.22, 1, 0.36, 1];
const VIEWPORT_ONCE = { once: true, amount: 0.15 } as const;

export function LandingPage() {
  useDocumentMeta({
    title: "Tasko — Nền tảng quản lý dự án & công việc Agile cho doanh nghiệp",
    description:
      "Tasko là nền tảng quản lý dự án và công việc Agile hỗ trợ Scrum, Kanban, Scrumban, Control Board, Biểu đồ Gantt, cộng tác thời gian thực WebSocket và Trợ lý AI Gemini.",
    canonicalPath: "/",
  });

  const [selectedMethod, setSelectedMethod] = useState<MethodKey>("Scrum");
  const activeMethod = METHOD_CONTENT[selectedMethod];

  return (
    <MotionConfig reducedMotion="user">
      {/* ==================== 1. HERO SECTION ==================== */}
      <section className="pt-14 pb-20 lg:pt-20 lg:pb-28 bg-white">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 14 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.45, ease: REVEAL_EASE }}
            className="text-center max-w-3xl mx-auto"
          >
            <h1 className="text-4xl sm:text-5xl lg:text-[56px] font-bold text-slate-950 tracking-[-0.03em] leading-[1.12]">
              Làm việc tập trung và rõ ràng hơn với Tasko
            </h1>

            <p className="text-slate-600 text-base sm:text-lg max-w-2xl mx-auto mt-5 leading-relaxed">
              Quản lý dự án Agile, kết nối đội ngũ theo thời gian thực và biến
              tài liệu đặc tả thành kế hoạch thực thi chỉ trong vài phút.
            </p>

            <div className="flex flex-wrap items-center justify-center gap-3 mt-8">
              <Link
                to="/register"
                className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-xs transition-colors"
              >
                <span>Bắt đầu miễn phí</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <a
                href="#features"
                className="inline-flex items-center justify-center px-5 py-2.5 rounded-lg bg-white hover:bg-slate-50 text-slate-700 font-semibold text-sm border border-slate-200/90 shadow-2xs transition-colors"
              >
                Khám phá tính năng
              </a>
            </div>
          </motion.div>

          {/* Product Window Frame */}
          <motion.div
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.55, delay: 0.12, ease: REVEAL_EASE }}
            className="max-w-5xl mx-auto mt-12 lg:mt-16"
          >
            <div className="bg-white rounded-2xl border border-slate-200/90 shadow-xl shadow-slate-900/5 overflow-hidden text-left">
              <div className="bg-slate-50 border-b border-slate-200/80 px-4 py-2.5 flex items-center justify-between">
                <div className="flex items-center gap-1.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300 inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300 inline-block" />
                  <span className="w-2.5 h-2.5 rounded-full bg-slate-300 inline-block" />
                </div>
                <Link
                  to="/workspace"
                  className="flex items-center gap-1.5 px-3 py-1 bg-white hover:bg-slate-50 border border-slate-200/80 rounded-md text-slate-500 hover:text-slate-900 max-w-xs w-full justify-center transition-colors"
                  title="Mở Không gian làm việc Workspace"
                >
                  <Lock className="w-3 h-3 text-slate-400 shrink-0" />
                  <span className="text-[11px] font-mono truncate">
                    tasko.page/web-production/DAPMK/board
                  </span>
                </Link>
                <div className="w-10" />
              </div>

              <div className="bg-white">
                <img
                  src={heroBoardPreview}
                  alt="Giao diện bảng Kanban thực tế trên Tasko"
                  fetchPriority="high"
                  decoding="async"
                  className="w-full h-auto block select-none"
                />
              </div>
            </div>
          </motion.div>
        </div>
      </section>

      {/* ==================== 2. FEATURES SECTION ==================== */}
      <section
        className="py-20 lg:py-24 bg-slate-50/70 border-y border-slate-200/70"
        id="features"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, ease: REVEAL_EASE }}
            className="max-w-2xl mb-12"
          >
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-950 tracking-[-0.025em] leading-tight">
              Mọi công cụ cần thiết để vận hành dự án gọn gàng
            </h2>
            <p className="text-slate-600 text-base mt-3 leading-relaxed">
              Từ lập kế hoạch Sprint, theo dõi tiến độ Kanban đến cộng tác thời
              gian thực và bóc tách tài liệu bằng AI.
            </p>
          </motion.div>

          {/* Architectural 1px Hairline Grid */}
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-px bg-slate-200/80 border border-slate-200/80 rounded-2xl overflow-hidden">
            {FEATURES.map((feature, idx) => {
              const Icon = feature.icon;
              return (
                <motion.div
                  key={feature.title}
                  initial={{ opacity: 0, y: 14 }}
                  whileInView={{ opacity: 1, y: 0 }}
                  viewport={VIEWPORT_ONCE}
                  transition={{ duration: 0.4, delay: idx * 0.05, ease: REVEAL_EASE }}
                  className="bg-white p-7 hover:bg-slate-50/60 transition-colors"
                >
                  <Icon className="w-5 h-5 text-slate-700 mb-4" strokeWidth={1.75} />
                  <h3 className="text-base font-semibold text-slate-900 mb-1.5">
                    {feature.title}
                  </h3>
                  <p className="text-sm text-slate-600 leading-relaxed">
                    {feature.description}
                  </p>
                </motion.div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ==================== 3. METHODOLOGY SECTION ==================== */}
      <section className="py-20 lg:py-28 bg-white" id="methodology">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.45, ease: REVEAL_EASE }}
              className="lg:col-span-7 order-2 lg:order-1"
            >
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-md shadow-slate-900/5 overflow-hidden">
                <AnimatePresence mode="wait">
                  <motion.img
                    key={selectedMethod}
                    src={activeMethod.preview}
                    alt={activeMethod.previewAlt}
                    loading="lazy"
                    decoding="async"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.2, ease: REVEAL_EASE }}
                    className="w-full h-auto block select-none"
                  />
                </AnimatePresence>
              </div>
            </motion.div>

            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.45, delay: 0.08, ease: REVEAL_EASE }}
              className="lg:col-span-5 order-1 lg:order-2"
            >
              <h2 className="text-3xl sm:text-4xl font-bold text-slate-950 tracking-[-0.025em] leading-tight">
                Scrum, Kanban, Scrumban — chọn đúng nhịp làm việc
              </h2>
              <p className="text-slate-600 text-base leading-relaxed mt-4 mb-6">
                {activeMethod.description}
              </p>

              <div
                role="tablist"
                aria-label="Phương pháp quản lý dự án"
                className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200/80 rounded-lg mb-7"
              >
                {(["Scrum", "Kanban", "Scrumban"] as MethodKey[]).map((method) => (
                  <button
                    key={method}
                    type="button"
                    role="tab"
                    aria-selected={selectedMethod === method}
                    onClick={() => setSelectedMethod(method)}
                    className={`px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all cursor-pointer ${
                      selectedMethod === method
                        ? "bg-white text-slate-900 shadow-2xs border border-slate-200/80"
                        : "text-slate-600 hover:text-slate-900 border border-transparent"
                    }`}
                  >
                    {method}
                  </button>
                ))}
              </div>

              <ul className="space-y-3">
                {activeMethod.points.map((point) => (
                  <li key={point} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="text-sm text-slate-700 leading-snug">
                      {point}
                    </span>
                  </li>
                ))}
              </ul>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ==================== 4. AI SPOTLIGHT SECTION ==================== */}
      <section className="py-20 lg:py-28 bg-slate-50/70 border-y border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-14 items-center">
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.45, ease: REVEAL_EASE }}
              className="lg:col-span-5"
            >
              <h2 className="text-3xl sm:text-4xl font-bold text-slate-950 tracking-[-0.025em] leading-tight">
                Biến tài liệu đặc tả thành danh sách công việc trong vài phút
              </h2>
              <p className="text-slate-600 text-base leading-relaxed mt-4 mb-6">
                Tải lên tệp đặc tả hoặc mô tả ngắn, Gemini AI tự động đề xuất
                công việc kèm độ ưu tiên, hạn chót và người phụ trách để bạn rà
                soát trước khi tạo.
              </p>

              <ul className="space-y-3 mb-8">
                {[
                  "Đọc trực tiếp tệp PDF, DOCX, Markdown và TXT",
                  "Chỉnh sửa từng dòng đề xuất trước khi lưu vào Sprint hoặc Backlog",
                  "Lưu lịch sử các lần phân tích để đối chiếu lại bất cứ lúc nào",
                ].map((item) => (
                  <li key={item} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <span className="text-sm text-slate-700 leading-snug">
                      {item}
                    </span>
                  </li>
                ))}
              </ul>

              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white font-semibold text-sm shadow-xs transition-colors"
              >
                <span>Trải nghiệm AI trên Tasko</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </motion.div>

            {/* Single Flat Split Showcase (No nested card-in-card) */}
            <motion.div
              initial={{ opacity: 0, y: 18 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={VIEWPORT_ONCE}
              transition={{ duration: 0.45, delay: 0.08, ease: REVEAL_EASE }}
              className="lg:col-span-7"
            >
              <div className="bg-white rounded-2xl border border-slate-200/90 shadow-md shadow-slate-900/5 overflow-hidden grid grid-cols-1 md:grid-cols-12 divide-y md:divide-y-0 md:divide-x divide-slate-200/80">
                <div className="md:col-span-5 p-6 bg-slate-50/50 flex flex-col justify-between">
                  <div>
                    <div className="w-9 h-9 rounded-lg bg-white border border-slate-200/80 text-slate-700 flex items-center justify-center mb-4">
                      <FileText className="w-4 h-4" />
                    </div>
                    <h3 className="text-sm font-semibold text-slate-900">
                      Đặc tả yêu cầu dự án
                    </h3>
                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                      spec-landing-cafeshop.pdf · 248 KB
                    </p>
                  </div>
                  <div className="mt-6 pt-4 border-t border-slate-200/70 flex items-center justify-between text-[11px] text-slate-500">
                    <span className="font-mono">PDF · DOCX · MD · TXT</span>
                    <Sparkles className="w-3.5 h-3.5 text-indigo-600" />
                  </div>
                </div>

                <div className="md:col-span-7 p-6 flex flex-col justify-between">
                  <div>
                    <div className="flex items-center justify-between mb-4">
                      <span className="text-xs font-semibold text-slate-900">
                        Đề xuất từ Gemini AI
                      </span>
                      <span className="text-[11px] font-mono text-indigo-600 font-semibold">
                        4 công việc
                      </span>
                    </div>

                    <div className="divide-y divide-slate-100">
                      {[
                        { key: "DAPMK-1", title: "Header, Footer và Layout", priority: "Cao" },
                        { key: "DAPMK-2", title: "Thu thập và thêm asset dự án", priority: "Trung bình" },
                        { key: "DAPMK-3", title: "Giao diện và tính năng Banner", priority: "Cao" },
                        { key: "DAPMK-4", title: "Kiểm thử dự án trên production", priority: "Thấp" },
                      ].map((row) => (
                        <div
                          key={row.key}
                          className="py-2.5 flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2 min-w-0">
                            <CheckSquare className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                            <span className="font-mono text-[11px] text-slate-400 shrink-0">
                              {row.key}
                            </span>
                            <span className="text-slate-800 font-medium truncate">
                              {row.title}
                            </span>
                          </div>
                          <span className="text-[11px] text-slate-500 shrink-0">
                            {row.priority}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <span className="text-[11px] text-slate-500">
                      Có thể chỉnh sửa trước khi lưu
                    </span>
                    <span className="text-xs font-semibold text-indigo-600">
                      Xác nhận tạo →
                    </span>
                  </div>
                </div>
              </div>
            </motion.div>
          </div>
        </div>
      </section>

      {/* ==================== 5. CAPABILITIES STRIP ==================== */}
      <section className="py-14 bg-white border-b border-slate-200/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80">
            {CAPABILITY_PILLARS.map((item, idx) => (
              <motion.div
                key={item.metric}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={VIEWPORT_ONCE}
                transition={{ duration: 0.38, delay: idx * 0.06, ease: REVEAL_EASE }}
                className="py-5 sm:py-2 sm:px-6 first:sm:pl-0 last:sm:pr-0"
              >
                <p className="text-sm font-bold text-slate-900 tracking-tight">
                  {item.metric}
                </p>
                <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                  {item.label}
                </p>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* ==================== 6. TEAM SECTION ==================== */}
      <section className="py-20 lg:py-24 bg-slate-50/70" id="team">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <motion.div
            initial={{ opacity: 0, y: 16 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, ease: REVEAL_EASE }}
            className="max-w-2xl mb-12"
          >
            <h2 className="text-3xl sm:text-4xl font-bold text-slate-950 tracking-[-0.025em]">
              Đội ngũ xây dựng Tasko
            </h2>
            <p className="text-slate-600 text-base mt-3 leading-relaxed">
              Định hướng kiến trúc hệ thống và trải nghiệm người dùng phía sau
              đề tài tiểu luận chuyên ngành.
            </p>
          </motion.div>

          <motion.div
            initial={{ opacity: 0, y: 18 }}
            whileInView={{ opacity: 1, y: 0 }}
            viewport={VIEWPORT_ONCE}
            transition={{ duration: 0.45, delay: 0.06, ease: REVEAL_EASE }}
            className="grid grid-cols-1 lg:grid-cols-2 gap-6"
          >
            {/* Member 1 */}
            <article className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col sm:flex-row">
              <div className="sm:w-48 h-64 sm:h-auto shrink-0 bg-slate-100 overflow-hidden">
                <img
                  alt="Nguyễn Đình Quang Minh"
                  src={minhImg}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover object-top"
                />
              </div>
              <div className="p-6 flex flex-col justify-between flex-1">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-base font-bold text-slate-900">
                      Nguyễn Đình Quang Minh
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      Frontend &amp; UX
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed mb-5">
                    “Trải nghiệm người dùng là linh hồn của phần mềm quản trị.
                    Từng thao tác kéo thả trên Kanban, từng trạng thái của
                    Control Board đều hướng tới cảm giác mượt mà và trực quan.”
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex flex-wrap gap-1.5">
                    {["React", "Tailwind CSS", "Zustand", "dnd-kit"].map((tech) => (
                      <span
                        key={tech}
                        className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium"
                      >
                        {tech}
                      </span>
                    ))}
                  </div>
                  <div className="flex items-center gap-3 text-slate-400">
                    <a
                      href="https://github.com/ongming"
                      target="_blank"
                      rel="noreferrer"
                      aria-label="GitHub Nguyễn Đình Quang Minh"
                      className="hover:text-slate-900 transition-colors"
                    >
                      <GithubIcon className="w-4 h-4" />
                    </a>
                    <a
                      href="https://www.linkedin.com/in/minh-nguy%E1%BB%85n-%C4%91%C3%ACnh-quang-932014425/"
                      target="_blank"
                      rel="noreferrer"
                      aria-label="LinkedIn Nguyễn Đình Quang Minh"
                      className="hover:text-slate-900 transition-colors"
                    >
                      <LinkedinIcon className="w-4 h-4" />
                    </a>
                    <a
                      href="mailto:contact@tasko.dev"
                      aria-label="Email Nguyễn Đình Quang Minh"
                      className="hover:text-slate-900 transition-colors"
                    >
                      <Mail className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            </article>

            {/* Member 2 */}
            <article className="bg-white rounded-2xl border border-slate-200/90 shadow-2xs overflow-hidden flex flex-col sm:flex-row">
              <div className="sm:w-48 h-64 sm:h-auto shrink-0 bg-slate-100 overflow-hidden">
                <img
                  alt="Nguyễn Đăng Khoa"
                  src={khoaImg}
                  loading="lazy"
                  decoding="async"
                  className="w-full h-full object-cover object-center"
                />
              </div>
              <div className="p-6 flex flex-col justify-between flex-1">
                <div>
                  <div className="flex items-center justify-between gap-2 mb-3">
                    <h3 className="text-base font-bold text-slate-900">
                      Nguyễn Đăng Khoa
                    </h3>
                    <span className="text-[11px] font-medium text-slate-500">
                      Backend &amp; System
                    </span>
                  </div>
                  <p className="text-sm text-slate-600 leading-relaxed mb-5">
                    “Tasko được xây dựng nhằm giải quyết bài toán chuyển đổi
                    linh hoạt giữa Scrum và Kanban. Từ kiến trúc Modular
                    Monolith đến trợ lý AI đều tối ưu cho độ tin cậy và mở rộng.”
                  </p>
                </div>
                <div className="pt-4 border-t border-slate-100 flex items-center justify-between gap-3 flex-wrap">
                  <div className="flex flex-wrap gap-1.5">
                    {["NestJS", "PostgreSQL", "TypeORM", "Gemini AI", "RBAC"].map(
                      (tech) => (
                        <span
                          key={tech}
                          className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[11px] font-medium"
                        >
                          {tech}
                        </span>
                      ),
                    )}
                  </div>
                  <div className="flex items-center gap-3 text-slate-400">
                    <a
                      href="https://github.com/NDKhoa30102005"
                      target="_blank"
                      rel="noreferrer"
                      aria-label="GitHub Nguyễn Đăng Khoa"
                      className="hover:text-slate-900 transition-colors"
                    >
                      <GithubIcon className="w-4 h-4" />
                    </a>
                    <a
                      href="https://linkedin.com"
                      target="_blank"
                      rel="noreferrer"
                      aria-label="LinkedIn Nguyễn Đăng Khoa"
                      className="hover:text-slate-900 transition-colors"
                    >
                      <LinkedinIcon className="w-4 h-4" />
                    </a>
                    <a
                      href="mailto:contact@tasko.dev"
                      aria-label="Email Nguyễn Đăng Khoa"
                      className="hover:text-slate-900 transition-colors"
                    >
                      <Mail className="w-4 h-4" />
                    </a>
                  </div>
                </div>
              </div>
            </article>
          </motion.div>
        </div>
      </section>

      {/* ==================== 7. PRE-FOOTER CTA ==================== */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 bg-white">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={VIEWPORT_ONCE}
          transition={{ duration: 0.45, ease: REVEAL_EASE }}
          className="bg-slate-950 text-white rounded-2xl border border-slate-800 p-8 sm:p-10 lg:p-12"
        >
          <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-8">
            <div className="max-w-xl">
              <div className="flex items-center gap-2.5 mb-4">
                <Logo className="w-7 h-7" />
                <span className="text-lg font-bold tracking-tight text-white">
                  Tasko
                </span>
              </div>
              <h2 className="text-2xl sm:text-3xl font-bold text-white tracking-[-0.02em]">
                Sẵn sàng tổ chức công việc gọn gàng hơn?
              </h2>
              <p className="text-slate-400 text-sm mt-2 leading-relaxed">
                Tạo không gian làm việc đầu tiên miễn phí và bắt đầu quản lý
                dự án cùng đội ngũ ngay hôm nay.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <Link
                to="/register"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-white hover:bg-slate-100 text-slate-950 font-semibold text-sm transition-colors"
              >
                <span>Bắt đầu ngay</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
              <Link
                to="/workspace"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-200 hover:text-white font-medium text-sm transition-colors"
              >
                <span>Vào Workspace</span>
                <ArrowUpRight className="w-4 h-4" />
              </Link>
            </div>
          </div>
        </motion.div>
      </section>
    </MotionConfig>
  );
}

export default LandingPage;
