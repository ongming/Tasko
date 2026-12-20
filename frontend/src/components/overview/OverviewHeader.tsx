import React from 'react'
import { Link } from 'react-router-dom'
import { Calendar, ArrowUpRight, Plus } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'

interface OverviewHeaderProps {
  onOpenCreateTask: () => void
  boardRoute?: string
  hasProjects?: boolean
  canCreateTask?: boolean
}

export const OverviewHeader: React.FC<OverviewHeaderProps> = ({
  onOpenCreateTask,
  boardRoute = '/workspace/projects',
  hasProjects = false,
  canCreateTask,
}) => {
  const showCreateTask = canCreateTask ?? hasProjects
  const { user } = useAuthStore()

  const getGreeting = () => {
    const hour = new Date().getHours()
    if (hour < 12) return 'Chào buổi sáng'
    if (hour < 18) return 'Chào buổi chiều'
    return 'Chào buổi tối'
  }

  const currentDateStr = new Intl.DateTimeFormat('vi-VN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date())

  return (
    <header className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2">
      <div className="flex flex-col gap-1">
        <h1 className="text-xl sm:text-2xl font-bold text-slate-900 tracking-tight">
          {getGreeting()}, {user?.full_name || 'bạn'}
        </h1>
        <p className="text-xs sm:text-sm text-slate-500 flex items-center gap-1.5 flex-wrap">
          <Calendar className="w-3.5 h-3.5 text-slate-400 shrink-0" />
          <span className="capitalize">{currentDateStr}</span>
          <span>·</span>
          <span>Tổng quan công việc và dự án trong Không gian làm việc.</span>
        </p>
      </div>

      <div className="flex items-center gap-2.5 flex-wrap">
        <Link
          to={boardRoute}
          className="inline-flex items-center gap-1.5 h-8.5 px-3 bg-white text-slate-700 font-medium text-xs sm:text-sm rounded-md border border-slate-200 hover:bg-slate-50 hover:text-slate-900 transition-colors"
        >
          <span>{hasProjects ? 'Mở dự án gần nhất' : 'Danh sách dự án'}</span>
          <ArrowUpRight className="w-4 h-4 text-slate-400" />
        </Link>
        {showCreateTask && (
          <button
            type="button"
            onClick={onOpenCreateTask}
            className="inline-flex items-center gap-1.5 h-8.5 px-3.5 bg-indigo-600 text-white font-medium text-xs sm:text-sm rounded-md hover:bg-indigo-700 transition-colors active:scale-[0.98] cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo công việc mới</span>
          </button>
        )}
      </div>
    </header>
  )
}
