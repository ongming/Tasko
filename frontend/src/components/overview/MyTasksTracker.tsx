import React from 'react'
import { Link } from 'react-router-dom'
import { Clock, ArrowRight, CheckCircle2 } from 'lucide-react'
import type { MyTaskItem, TaskCategory } from '../../types/overview'

interface MyTasksTrackerProps {
  tasks: MyTaskItem[]
  activeTab: TaskCategory
  tabCounts: {
    today: number
    in_progress: number
    overdue: number
    upcoming: number
    completed: number
  }
  onTabChange: (tab: TaskCategory) => void
  onToggleTask: (taskId: string) => void
  projectsRoute?: string
}

export const MyTasksTracker: React.FC<MyTasksTrackerProps> = ({
  tasks,
  activeTab,
  tabCounts,
  onTabChange,
  onToggleTask,
  projectsRoute = '/workspace/projects',
}) => {
  return (
    <div className="bg-white rounded-lg border border-slate-200 overflow-hidden flex flex-col">
      {/* Widget Header & Filter Tabs */}
      <div className="p-4 sm:p-5 pb-3 flex flex-col xl:flex-row xl:items-center justify-between gap-3 border-b border-slate-100">
        <div>
          <h2 className="text-base sm:text-lg font-bold text-slate-900 tracking-tight">
            Công việc của tôi
          </h2>
          <p className="text-xs text-slate-500">
            Nhiệm vụ trực tiếp giao phó và ưu tiên cá nhân
          </p>
        </div>

        {/* Tab buttons */}
        <div className="flex flex-wrap items-center gap-1 bg-slate-100 p-0.5 rounded-md w-fit">
          <button
            type="button"
            onClick={() => onTabChange('today')}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'today'
                ? 'bg-white text-indigo-600 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Hôm nay ({tabCounts.today})
          </button>

          <button
            type="button"
            onClick={() => onTabChange('in_progress')}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'in_progress'
                ? 'bg-white text-indigo-600 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đang làm ({tabCounts.in_progress})
          </button>

          <button
            type="button"
            onClick={() => onTabChange('overdue')}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap flex items-center gap-1 transition-colors ${
              activeTab === 'overdue'
                ? 'bg-white text-red-600 font-semibold shadow-2xs'
                : 'text-red-600 hover:bg-red-50'
            }`}
          >
            <span>Quá hạn</span>
            {tabCounts.overdue > 0 && (
              <span className="bg-red-600 text-white text-[10px] px-1 rounded font-bold tabular-nums">
                {tabCounts.overdue}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => onTabChange('upcoming')}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap transition-colors ${
              activeTab === 'upcoming'
                ? 'bg-white text-indigo-600 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Sắp tới ({tabCounts.upcoming})
          </button>

          <button
            type="button"
            onClick={() => onTabChange('completed')}
            className={`px-2.5 py-1 rounded text-xs font-medium whitespace-nowrap hidden sm:inline-block transition-colors ${
              activeTab === 'completed'
                ? 'bg-white text-emerald-600 font-semibold shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Đã xong ({tabCounts.completed})
          </button>
        </div>
      </div>

      {/* Tasks List */}
      <div className="divide-y divide-slate-100 max-h-[360px] overflow-y-auto">
        {tasks.length === 0 ? (
          <div className="flex flex-col items-center justify-center py-8 px-6 text-center text-slate-400">
            <CheckCircle2 className="w-8 h-8 text-slate-300 mb-2" />
            <p className="text-xs font-semibold text-slate-600">Không có công việc nào trong mục này</p>
            <p className="text-[11px] text-slate-400 mt-0.5">Tất cả mục tiêu đã được giải quyết hoặc chưa được chỉ định.</p>
          </div>
        ) : (
          tasks.map((task) => (
            <div
              key={task.id}
              className="group px-4 sm:px-5 py-2.5 flex items-center justify-between gap-3 hover:bg-slate-50/70 transition-colors"
            >
              <div className="flex items-center gap-2.5 min-w-0 flex-1">
                <input
                  type="checkbox"
                  checked={task.completed}
                  onChange={() => onToggleTask(task.id)}
                  className="w-4 h-4 rounded text-indigo-600 focus:ring-indigo-500 accent-indigo-600 cursor-pointer shrink-0"
                  aria-label={`Hoàn thành ${task.title}`}
                />
                <span className="font-mono text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium shrink-0">
                  {task.key}
                </span>
                <Link
                  to={task.boardRoute}
                  className={`text-sm truncate font-medium group-hover:text-indigo-600 transition-colors ${
                    task.completed ? 'line-through text-slate-400' : 'text-slate-800'
                  }`}
                >
                  {task.title}
                </Link>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <span className="hidden sm:inline-block text-[11px] px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-medium max-w-[120px] truncate">
                  {task.project}
                </span>

                {task.priority === 'high' && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-rose-50 text-rose-700 font-semibold border border-rose-200/70">
                    Cao
                  </span>
                )}
                {task.priority === 'medium' && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-semibold border border-amber-200/70">
                    Vừa
                  </span>
                )}
                {task.priority === 'low' && (
                  <span className="text-[11px] px-1.5 py-0.5 rounded bg-slate-100 text-slate-600 font-medium">
                    Thấp
                  </span>
                )}

                <span className="text-xs text-slate-500 flex items-center gap-1 font-medium tabular-nums whitespace-nowrap">
                  <Clock className="w-3.5 h-3.5 text-slate-400" /> {task.dueTime}
                </span>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Footer */}
      <div className="p-3 bg-slate-50/60 border-t border-slate-100 flex items-center justify-between text-xs">
        <span className="text-slate-500 pl-2">
          Hiển thị {tasks.length} công việc
        </span>
        <Link
          to={projectsRoute}
          className="text-indigo-600 hover:text-indigo-700 font-semibold flex items-center gap-1 transition-colors pr-2"
        >
          <span>Xem tất cả dự án</span>
          <ArrowRight className="w-3.5 h-3.5" />
        </Link>
      </div>
    </div>
  )
}
