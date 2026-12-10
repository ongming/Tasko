import React from 'react'
import { useAuthStore } from '@/stores/authStore'
import type { OverviewStats } from '../../types/overview'

interface ExecutiveStatsRibbonProps {
  stats: OverviewStats
}

export const ExecutiveStatsRibbon: React.FC<ExecutiveStatsRibbonProps> = ({ stats }) => {
  const { user } = useAuthStore()
  const userInitials = user?.full_name ? user.full_name.slice(0, 2).toUpperCase() : 'U'

  return (
    <section
      aria-label="Chỉ số điều hành"
      className="bg-white rounded-xl border border-slate-200/80 shadow-2xs grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 divide-y sm:divide-y-0 sm:divide-x divide-slate-100 mt-4"
    >
      {/* 1. Dự án đang kích hoạt */}
      <div className="p-4 sm:px-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Dự án hoạt động</span>
          <span className="text-[11px] font-mono text-slate-400 tabular-nums">
            {stats.activeProjects.methodLabel}
          </span>
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">
            {stats.activeProjects.count}
          </span>
          <span className="text-xs text-slate-500 truncate">{stats.activeProjects.detail}</span>
        </div>
      </div>

      {/* 2. Việc của tôi chưa xong */}
      <div className="p-4 sm:px-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Việc của tôi</span>
          {stats.tasksToday.overdueCount > 0 ? (
            <span className="text-[11px] font-semibold text-rose-600 tabular-nums">
              {stats.tasksToday.overdueCount} quá hạn
            </span>
          ) : (
            <span className="text-[11px] font-medium text-emerald-600">Đúng tiến độ</span>
          )}
        </div>
        <div className="flex items-baseline justify-between gap-2">
          <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">
            {stats.tasksToday.count}
          </span>
          <span className="text-xs text-slate-500 tabular-nums truncate">
            {stats.tasksToday.dueTodayCount && stats.tasksToday.dueTodayCount > 0
              ? `${stats.tasksToday.dueTodayCount} hạn hôm nay`
              : stats.tasksToday.highPriorityCount > 0
                ? `${stats.tasksToday.highPriorityCount} ưu tiên cao`
                : 'Chưa hoàn thành'}
          </span>
        </div>
      </div>

      {/* 3. Tiến độ Sprint hoặc Công việc chung */}
      <div className="p-4 sm:px-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2 min-w-0">
          <span className="text-xs font-medium text-slate-500 truncate">
            Tiến độ {stats.sprintProgress.sprintName}
            {stats.sprintProgress.activeSprintCount && stats.sprintProgress.activeSprintCount > 1
              ? ` (+${stats.sprintProgress.activeSprintCount - 1})`
              : ''}
          </span>
          <span className="text-[11px] font-mono font-semibold text-slate-700 tabular-nums shrink-0">
            {stats.sprintProgress.hasActiveSprint
              ? `${stats.sprintProgress.currentPoints} / ${stats.sprintProgress.totalPoints} SP`
              : `${stats.sprintProgress.completedTasks ?? 0}/${stats.sprintProgress.totalTasks ?? 0} việc`}
          </span>
        </div>
        <div className="flex items-center gap-3">
          <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums shrink-0">
            {stats.sprintProgress.percent}%
          </span>
          <div className="flex-1 flex flex-col gap-1 min-w-0">
            <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
              <div
                className="bg-indigo-600 h-full rounded-full transition-all duration-300"
                style={{ width: `${stats.sprintProgress.percent}%` }}
              />
            </div>
            {stats.sprintProgress.daysLeft !== null && (
              <span
                className={`text-[11px] font-medium tabular-nums ${
                  stats.sprintProgress.daysLeft < 0 ? 'text-rose-600' : 'text-slate-500'
                }`}
              >
                {stats.sprintProgress.daysLeft < 0
                  ? `Quá hạn ${Math.abs(stats.sprintProgress.daysLeft)} ngày`
                  : stats.sprintProgress.daysLeft === 0
                    ? 'Hết hạn hôm nay'
                    : `Còn ${stats.sprintProgress.daysLeft} ngày`}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* 4. Thành viên Workspace */}
      <div className="p-4 sm:px-5 flex flex-col justify-between gap-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-slate-500">Thành viên Workspace</span>
          <span className="text-[11px] text-slate-400">Đang tham gia</span>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-2xl font-bold text-slate-900 tracking-tight tabular-nums">
            {stats.workspaceMembers.count}
          </span>
          <div className="flex -space-x-1.5 overflow-hidden items-center">
            {stats.workspaceMembers.avatars.length > 0 ? (
              <>
                {stats.workspaceMembers.avatars.map((av) => (
                  <div
                    key={av.id}
                    className={`inline-flex items-center justify-center w-6 h-6 rounded-full ${av.bg} text-white text-[10px] font-semibold ring-2 ring-white`}
                    title={av.name}
                  >
                    {av.initials}
                  </div>
                ))}
                {stats.workspaceMembers.count > stats.workspaceMembers.avatars.length && (
                  <div className="w-6 h-6 rounded-full bg-slate-100 text-slate-600 text-[10px] font-semibold flex items-center justify-center ring-2 ring-white">
                    +{stats.workspaceMembers.count - stats.workspaceMembers.avatars.length}
                  </div>
                )}
              </>
            ) : (
              <div
                className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-indigo-600 text-white text-[10px] font-semibold ring-2 ring-white"
                title={user?.full_name || 'Bạn'}
              >
                {userInitials}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
