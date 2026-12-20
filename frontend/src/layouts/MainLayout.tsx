import React from 'react'
import Header from '@/components/layout/Header'
import Footer from '@/components/layout/Footer'

export interface MainLayoutProps {
  children?: React.ReactNode;
}

export function MainLayout({ children }: MainLayoutProps) {
  return (
    <div className="min-h-screen w-full min-w-0 flex flex-col bg-white text-slate-900 selection:bg-indigo-500 selection:text-white">
      {/* Header dùng chung */}
      <Header />

      {/* Nội dung trang thay đổi linh hoạt */}
      <main className="flex-1 w-full min-w-0">
        {children}
      </main>

      {/* Footer dùng chung */}
      <Footer />
    </div>
  )
}

export default MainLayout
