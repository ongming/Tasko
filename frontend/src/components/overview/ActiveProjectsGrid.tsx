import React from 'react'
import { Link } from 'react-router-dom'
import { Bug, ChevronRight, PlusCircle, FolderKanban } from 'lucide-react'
import type { ProjectSummary } from '../../types/overview'

interface ActiveProjectsGridProps {
  projects: ProjectSummary[]
  createProjectRoute?: string
  canCreateProject?: boolean
}

export const ActiveProjectsGrid: React.FC<ActiveProjectsGridProps> = ({
  projects,
  createProjectRoute = '/workspace/projects/new',
  canCreateProject = true,
}) => {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-bold text-slate-900 tracking-tight">
            Dự án đang hoạt động
          </h2>
          <p className="text-xs text-slate-500">
            Theo dõi nhanh tiến độ và truy cập bảng công việc
          </p>
        </div>
        {canCreateProject && (
          <Link
            to={createProjectRoute}
            className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-1 shrink-0 transition-colors"
          >
            <PlusCircle className="w-3.5 h-3.5" />
            <span>Dự án mới</span>
          </Link>
        )}
      </div>

      {projects.length === 0 ? (
        <div className="bg-white rounded-xl p-7 border border-slate-200/80 shadow-2xs flex flex-col items-center justify-center text-center">
          <div className="w-10 h-10 rounded-xl bg-slate-100 flex items-center justify-center text-slate-400 mb-2.5">
            <FolderKanban className="w-5 h-5" />
          </div>
          <h3 className="text-sm font-bold text-slate-800">Chưa có dự án nào</h3>
          <p className="text-xs text-slate-500 max-w-sm mt-1 mb-4">
            {canCreateProject
              ? 'Tạo dự án đầu tiên để tổ chức công việc, phân công thành viên và theo dõi tiến độ.'
              : 'Bạn chưa tham gia dự án nào trong không gian làm việc này.'}
          </p>
          {canCreateProject && (
            <Link
              to={createProjectRoute}
              className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-2xs transition-colors"
            >
              <PlusCircle className="w-4 h-4" />
              <span>Tạo dự án mới</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
          {projects.map((proj) => {
            const badgeStyles =
              proj.statusColor === 'emerald'
                ? 'bg-emerald-50 text-emerald-700 border-emerald-200/70'
                : proj.statusColor === 'indigo'
                  ? 'bg-indigo-50 text-indigo-700 border-indigo-200/70'
                  : 'bg-purple-50 text-purple-700 border-purple-200/70'

            const progressBg =
              proj.statusColor === 'emerald'
                ? 'bg-emerald-600'
                : proj.statusColor === 'indigo'
                  ? 'bg-indigo-600'
                  : 'bg-purple-600'

            return (
              <div
                key={proj.id}
                className="bg-white rounded-xl p-4 border border-slate-200/80 shadow-2xs flex flex-col justify-between gap-3 hover:border-slate-300 hover:shadow-xs transition-all"
              >
                <div className="flex flex-col gap-2 min-w-0">
                  {/* Hàng 1: Key dự án + 1 nhãn phương pháp (không lặp chữ) */}
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span
                        className={`w-2 h-2 rounded-full shrink-0 ${proj.lead.bg}`}
                        aria-hidden="true"
                      />
                      <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 whitespace-nowrap shrink-0">
                        {proj.code}
                      </span>
                      <span className="text-[11px] text-slate-400 truncate">
                        {proj.sprint}
                      </span>
                    </div>
                    <span
                      className={`text-[11px] px-2 py-0.5 rounded-full font-semibold border whitespace-nowrap shrink-0 ${badgeStyles}`}
                    >
                      {proj.statusTag}
                    </span>
                  </div>

                  {/* Hàng 2: Tên & mô tả thực tế */}
                  <div className="min-w-0">
                    <Link
                      to={proj.boardRoute}
                      className="text-sm font-bold text-slate-900 hover:text-indigo-600 transition-colors line-clamp-1 block"
                    >
                      {proj.title}
                    </Link>
                    {proj.description && (
                      <p className="text-xs text-slate-500 line-clamp-1 mt-0.5">
                        {proj.description}
                      </p>
                    )}
                  </div>

                  {/* Hàng 3: Tiến độ gọn */}
                  <div className="flex flex-col gap-1.5 pt-1">
                    <div className="flex items-center justify-between text-[11px]">
                      <span className="text-slate-500 tabular-nums">
                        {proj.doneCount}/{proj.tasksCount} việc hoàn thành
                      </span>
                      <div className="flex items-center gap-2">
                        {proj.bugsCount > 0 && (
                          <span className="inline-flex items-center gap-1 text-rose-600 font-semibold tabular-nums">
                            <Bug className="w-3 h-3" />
                            <span>{proj.bugsCount}</span>
                          </span>
                        )}
                        <span className="font-semibold text-slate-800 tabular-nums">
                          {proj.progress}%
                        </span>
                      </div>
                    </div>
                    <div className="w-full bg-slate-100 rounded-full h-1.5 overflow-hidden">
                      <div
                        className={`h-full rounded-full transition-all duration-300 ${progressBg}`}
                        style={{ width: `${proj.progress}%` }}
                      />
                    </div>
                  </div>
                </div>

                {/* Footer: Chủ dự án & Mở Board tách biệt rõ ràng */}
                <div className="pt-2.5 border-t border-slate-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className={`w-5 h-5 rounded-full ${proj.lead.bg} text-white text-[9px] font-semibold flex items-center justify-center shrink-0`}
                    >
                      {proj.lead.initials}
                    </div>
                    <span className="text-xs text-slate-600 font-medium truncate">
                      {proj.lead.name}
                    </span>
                  </div>

                  <Link
                    to={proj.boardRoute}
                    className="text-xs font-semibold text-indigo-600 hover:text-indigo-700 inline-flex items-center gap-0.5 whitespace-nowrap shrink-0 transition-colors"
                  >
                    <span>Mở Board</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
