import React from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft, Mail } from 'lucide-react'

export interface LegalSection {
  id: string
  title: string
  content: React.ReactNode
}

export interface LegalDocumentLayoutProps {
  title: string
  summary: string
  updatedAt: string
  sections: LegalSection[]
  activeDoc: 'privacy' | 'terms'
}

export function LegalDocumentLayout({
  title,
  summary,
  updatedAt,
  sections,
  activeDoc,
}: LegalDocumentLayoutProps) {
  return (
    <div className="bg-white">
      {/* Header khu vực tài liệu */}
      <div className="border-b border-slate-200/80 bg-slate-50/70">
        <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-indigo-600 transition-colors mb-5"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span>Về trang chủ Tasko</span>
          </Link>

          <h1 className="text-3xl sm:text-4xl font-bold text-slate-950 tracking-[-0.025em] leading-tight">
            {title}
          </h1>

          <p className="mt-3 text-sm sm:text-base text-slate-600 max-w-[68ch] leading-relaxed">
            {summary}
          </p>

          <div className="mt-5 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-slate-500">
            <span>Cập nhật lần cuối: {updatedAt}</span>
            <span>Áp dụng cho: https://tasko.page</span>
          </div>
        </div>
      </div>

      {/* Nội dung 2 cột: Mục lục (sticky) + Văn bản đọc */}
      <div className="max-w-5xl mx-auto px-4 sm:px-6 lg:px-8 py-10 sm:py-14">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-start">
          {/* Mục lục bên trái */}
          <aside className="lg:col-span-4 lg:sticky lg:top-24 h-fit self-start">
            <nav aria-label="Mục lục tài liệu" className="border-l border-slate-200 pl-4 space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500 mb-3">
                Nội dung chính
              </p>
              {sections.map((section) => (
                <a
                  key={section.id}
                  href={`#${section.id}`}
                  className="block text-sm text-slate-600 hover:text-indigo-600 py-1 transition-colors leading-snug"
                >
                  {section.title}
                </a>
              ))}
            </nav>

            <div className="mt-8 pt-6 border-t border-slate-200/80 space-y-2.5">
              <p className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Tài liệu liên quan
              </p>
              <div className="flex flex-col gap-1.5 text-sm">
                <Link
                  to="/privacy"
                  className={
                    activeDoc === 'privacy'
                      ? 'font-semibold text-indigo-600'
                      : 'text-slate-600 hover:text-slate-950 transition-colors'
                  }
                >
                  Chính sách bảo mật
                </Link>
                <Link
                  to="/terms"
                  className={
                    activeDoc === 'terms'
                      ? 'font-semibold text-indigo-600'
                      : 'text-slate-600 hover:text-slate-950 transition-colors'
                  }
                >
                  Điều khoản dịch vụ
                </Link>
              </div>
            </div>
          </aside>

          {/* Văn bản chính */}
          <article className="lg:col-span-8 max-w-[68ch] text-sm sm:text-[15px] text-slate-700 leading-[1.75]">
            {sections.map((section, idx) => (
              <section
                key={section.id}
                id={section.id}
                className={idx === 0 ? 'scroll-mt-24' : 'mt-10 scroll-mt-24'}
              >
                <h2 className="text-lg sm:text-xl font-bold text-slate-950 tracking-tight mb-3">
                  {section.title}
                </h2>
                <div className="space-y-3">{section.content}</div>
              </section>
            ))}

            {/* Khối liên hệ cuối trang */}
            <div className="mt-12 pt-8 border-t border-slate-200/80">
              <h2 className="text-base font-bold text-slate-950 mb-2">
                Liên hệ hỗ trợ về quyền riêng tư &amp; pháp lý
              </h2>
              <p className="text-sm text-slate-600 mb-3">
                Nếu bạn có câu hỏi hoặc yêu cầu trích xuất, chỉnh sửa, xóa dữ liệu tài khoản, vui lòng liên hệ đội ngũ Tasko qua email:
              </p>
              <a
                href="mailto:tasko3636@gmail.com"
                className="inline-flex items-center gap-2 text-sm font-semibold text-indigo-600 hover:text-indigo-700 transition-colors"
              >
                <Mail className="w-4 h-4" />
                <span>tasko3636@gmail.com</span>
              </a>
            </div>
          </article>
        </div>
      </div>
    </div>
  )
}

export default LegalDocumentLayout
