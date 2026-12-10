import { useState, useEffect } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Plus, ArrowRight, FolderKanban, Loader2 } from 'lucide-react'
import { canCreateWorkspaceProject, type Project } from '@/types/workspace'
import { projectService } from '@/services/projectService'
import { workspaceService } from '@/services/workspaceService'

export function ProjectsPage() {
  const { workspaceSlug } = useParams<{ workspaceSlug?: string }>()
  const [projects, setProjects] = useState<Project[]>([])
  const [canCreateProject, setCanCreateProject] = useState(false)
  const [isLoading, setIsLoading] = useState(true)

  useEffect(() => {
    let isMounted = true

    async function loadProjects() {
      try {
        setIsLoading(true)
        // 1. Lấy workspace của user theo slug hoặc mặc định
        const workspaces = await workspaceService.getMyWorkspaces()
        const currentWorkspace = workspaceSlug
          ? workspaces?.find((w) => w.slug === workspaceSlug) || workspaces?.[0]
          : workspaces?.[0]
        const currentWorkspaceId = currentWorkspace?.id

        if (isMounted) {
          setCanCreateProject(canCreateWorkspaceProject(currentWorkspace))
        }

        // 2. Tải danh sách dự án
        const data = await projectService.getProjects(currentWorkspaceId)
        if (isMounted) {
          setProjects(data || [])
        }
      } catch {
        if (isMounted) {
          setProjects([])
        }
      } finally {
        if (isMounted) {
          setIsLoading(false)
        }
      }
    }

    loadProjects()

    return () => {
      isMounted = false
    }
  }, [workspaceSlug])

  return (
    <div className="flex flex-col gap-6 max-w-7xl mx-auto p-4 sm:p-6">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Danh sách dự án
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý tất cả dự án Agile và phân quyền trong workspace của bạn.
          </p>
        </div>
        {canCreateProject && (
          <Link
            to={`/${workspaceSlug || 'workspace'}/projects/new`}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Tạo dự án mới</span>
          </Link>
        )}
      </div>

      {isLoading ? (
        <div className="py-20 flex flex-col items-center justify-center text-slate-400 gap-2">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-600" />
          <span className="text-xs">Đang tải danh sách dự án...</span>
        </div>
      ) : projects.length === 0 ? (
        <div className="bg-white rounded-lg border border-slate-200 p-12 flex flex-col items-center justify-center text-center">
          <div className="w-11 h-11 rounded-lg bg-slate-100 text-slate-500 flex items-center justify-center mb-3.5">
            <FolderKanban className="w-5 h-5" />
          </div>
          <h2 className="text-base font-bold text-slate-800">Chưa có dự án nào</h2>
          <p className="text-xs sm:text-sm text-slate-500 max-w-md mt-1 mb-5">
            {canCreateProject
              ? 'Bắt đầu bằng cách tạo dự án đầu tiên để quản lý các đầu việc, bảng Kanban, chu kỳ Sprint và phân quyền thành viên.'
              : 'Bạn chưa được thêm vào dự án nào trong không gian làm việc này. Vui lòng liên hệ Quản trị viên để được phân công.'}
          </p>
          {canCreateProject && (
            <Link
              to={`/${workspaceSlug || 'workspace'}/projects/new`}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-xs sm:text-sm font-semibold transition-colors"
            >
              <Plus className="w-4 h-4" />
              <span>Tạo dự án mới</span>
            </Link>
          )}
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {projects.map((proj) => (
            <div
              key={proj.id}
              className="bg-white p-5 rounded-lg border border-slate-200 hover:border-slate-300 hover:shadow-xs transition-all flex flex-col justify-between"
            >
              <div>
                <div className="flex items-center justify-between mb-3">
                  <span className={`w-3 h-3 rounded-full ${proj.color || 'bg-indigo-600'}`} />
                  <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-slate-100 text-slate-600">
                    {proj.key}
                  </span>
                </div>
                <h3 className="text-lg font-bold text-slate-900">{proj.name}</h3>
                <p className="text-xs text-slate-500 mt-1 line-clamp-2">
                  {proj.description || 'Dự án quản lý công việc và quy trình Agile'}
                </p>
              </div>

              <div className="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                <span className="text-xs font-semibold text-slate-600">
                  {proj.tasks || 0} công việc
                </span>
                <Link
                  to={`/${workspaceSlug || 'workspace'}/${proj.key || proj.id}/board`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-700"
                >
                  <span>Mở Board</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  )
}

export default ProjectsPage
