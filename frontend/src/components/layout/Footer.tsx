import React from 'react'

export function Footer() {
  return (
    <footer className="bg-white border-t border-slate-200/80 py-8">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
        <p>© 2026 Tasko. Nền tảng quản trị dự án Agile.</p>
        <nav className="flex items-center gap-5" aria-label="Liên kết chân trang">
          <a href="#features" className="hover:text-slate-900 transition-colors">
            Tính năng
          </a>
          <a href="#methodology" className="hover:text-slate-900 transition-colors">
            Phương pháp
          </a>
          <a href="#team" className="hover:text-slate-900 transition-colors">
            Đội ngũ
          </a>
        </nav>
      </div>
    </footer>
  )
}

export default Footer
