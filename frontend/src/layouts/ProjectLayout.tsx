import React, { useState, useEffect } from 'react'
import { Outlet, useSearchParams, useParams } from 'react-router-dom'
import { Star, Share2 } from 'lucide-react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import ProjectTabBar from '@/components/project/ProjectTabBar'
import { ProjectMembersModal } from '@/components/project/ProjectMembersModal'
import { ErrorBoundary } from '@/components/common/ErrorBoundary'
import { useAuthStore } from '@/stores/authStore'
import { projectService, type StarredProjectItem } from '@/services/projectService'
import type { Project } from '@/types/workspace'

export function ProjectLayout() {
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false)
  const queryClient = useQueryClient()
  const { projectKey } = useParams<{ workspaceSlug?: string; projectKey?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const projectParam = projectKey || searchParams.get('project') || searchParams.get('projectId')
  const { user } = useAuthStore()

  // Tải chi tiết Dự án sử dụng useQuery để tự động đồng bộ khi cập nhật settings.views
  const { data: project = null } = useQuery<Project | null>({
    queryKey: ['project', projectParam],
    queryFn: async () => {
      if (!projectParam) return null
      const data = await projectService.getProjectById(projectParam)
      // Nếu URL vẫn đang dùng projectId=UUID cũ, tự động chuẩn hóa sang ?project=KEY đẹp như Jira
      if (data.key && searchParams.get('projectId')) {
        const newParams = new URLSearchParams(searchParams)
        newParams.delete('projectId')
        newParams.set('project', data.key)
        setSearchParams(newParams, { replace: true })
      }
      return data
    },
    enabled: !!projectParam,
  })

  const { data: starredProjects = [] } = useQuery<StarredProjectItem[]>({
    queryKey: ['starred-projects'],
    queryFn: async () => (await projectService.getStarredProjects?.()) ?? [],
    enabled: !!user,
  })

  const isFavorite = Boolean(
    project?.id && starredProjects.some((item) => item.id === project.id),
  )

  useEffect(() => {
    const handleStarredUpdated = () => {
      queryClient.invalidateQueries({ queryKey: ['starred-projects'] })
    }
    window.addEventListener('starred-projects-updated', handleStarredUpdated)
    return () => {
      window.removeEventListener('starred-projects-updated', handleStarredUpdated)
    }
  }, [queryClient])

  const { mutate: toggleStar, isPending: isTogglingStar } = useMutation({
    mutationFn: async (targetId: string) => {
      if (!projectService.toggleStarProject) {
        throw new Error('Star service unavailable')
      }
      return projectService.toggleStarProject(targetId)
    },
    onMutate: async (targetId: string) => {
      await queryClient.cancelQueries({ queryKey: ['starred-projects'] })
      const previous = queryClient.getQueryData<StarredProjectItem[]>(['starred-projects'])
      if (project && previous) {
        const exists = previous.some((item) => item.id === project.id)
        const next: StarredProjectItem[] = exists
          ? previous.filter((item) => item.id !== project.id)
          : [
              {
                id: project.id,
                key: project.key,
                name: project.name,
                color: project.color || 'bg-indigo-600',
                workspaceSlug: '',
                workspaceName: '',
                starredAt: new Date().toISOString(),
              },
              ...previous,
            ]
        queryClient.setQueryData(['starred-projects'], next)
      }
      return { previous }
    },
    onError: (_err, _targetId, context) => {
      if (context?.previous) {
        queryClient.setQueryData(['starred-projects'], context.previous)
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['starred-projects'] })
      window.dispatchEvent(new CustomEvent('starred-projects-updated'))
    },
  })

  // Lấy danh sách thành viên thực tế của dự án để hiển thị avatar trên Header
  const { data: members = [] } = useQuery({
    queryKey: ['project-members', project?.id],
    queryFn: () => projectService.getProjectMembers(project!.id),
    enabled: !!project?.id,
  })

  const userInitials = user?.full_name ? user.full_name.slice(0, 2).toUpperCase() : 'U'
  const displayName = project?.name || 'Website Redesign'
  const displayKey = project?.key || 'WR-2024'

  return (
    <div className="flex flex-col h-full w-full">
      {/* 1. Header dự án cố định trên đầu (Sticky / Fixed when scrolling) */}
      <div className="shrink-0 pb-2 flex flex-col gap-3">
        <div className="flex items-center justify-between flex-wrap gap-4 p-4 sm:p-6 sm:pb-0">
          {/* Tên dự án, icon yêu thích, mã dự án */}
          <div className="flex items-center gap-2.5">
            <h1 className="text-lg sm:text-xl font-bold text-slate-900 tracking-tight">
              {displayName}
            </h1>
            <button
              type="button"
              onClick={() => project?.id && toggleStar(project.id)}
              disabled={!project?.id || isTogglingStar}
              className="p-1 rounded-md hover:bg-slate-100 text-slate-400 hover:text-amber-500 transition-colors cursor-pointer disabled:opacity-50"
              title={isFavorite ? 'Bỏ đánh dấu yêu thích' : 'Đánh dấu dự án yêu thích'}
              aria-label="Đánh dấu dự án yêu thích"
            >
              <Star
                className={`w-4 h-4 transition-colors ${
                  isFavorite ? 'fill-amber-400 text-amber-500' : 'text-slate-400'
                }`}
              />
            </button>
            <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-500 font-mono text-[11px] font-semibold tracking-wider">
              {displayKey}
            </span>
          </div>

          {/* Danh sách thành viên & nút Chia sẻ (Chuẩn Linear secondary action) */}
          <div className="flex items-center gap-3">
            {/* Cụm avatar thành viên (tối đa 4 avatar + badge số dư) */}
            <div
              onClick={() => setIsMembersModalOpen(true)}
              className="flex items-center -space-x-1.5 cursor-pointer hover:opacity-90 transition-opacity"
              title="Quản lý thành viên dự án"
              role="button"
              tabIndex={0}
              onKeyDown={(e) => e.key === 'Enter' && setIsMembersModalOpen(true)}
            >
              {members.length > 0 ? (
                <>
                  {members.slice(0, 4).map((m) =>
                    m.user.avatarUrl ? (
                      <img
                        key={m.id}
                        src={m.user.avatarUrl}
                        alt={m.user.fullName}
                        className="w-7 h-7 rounded-full object-cover ring-2 ring-white shadow-2xs"
                        title={`${m.user.fullName} (${m.role.name})`}
                      />
                    ) : (
                      <div
                        key={m.id}
                        className="w-7 h-7 rounded-full bg-indigo-600 text-white font-semibold text-xs flex items-center justify-center ring-2 ring-white shadow-2xs"
                        title={`${m.user.fullName} (${m.role.name})`}
                      >
                        {m.user.fullName ? m.user.fullName.slice(0, 2).toUpperCase() : 'U'}
                      </div>
                    ),
                  )}
                  {members.length > 4 && (
                    <div className="w-7 h-7 rounded-full bg-slate-100 text-slate-600 font-semibold text-[11px] flex items-center justify-center ring-2 ring-white shadow-2xs">
                      +{members.length - 4}
                    </div>
                  )}
                </>
              ) : (
                <div
                  className="w-7 h-7 rounded-full bg-indigo-600 text-white font-semibold text-xs flex items-center justify-center ring-2 ring-white shadow-2xs"
                  title={user?.full_name || 'Bạn'}
                >
                  {userInitials}
                </div>
              )}
            </div>

            {/* Nút Chia sẻ / Quản lý thành viên */}
            <button
              type="button"
              onClick={() => setIsMembersModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-slate-200/90 bg-white text-slate-700 text-xs font-semibold hover:bg-slate-50 shadow-2xs transition-all cursor-pointer"
            >
              <Share2 className="w-3.5 h-3.5 text-slate-500" />
              <span>Chia sẻ</span>
            </button>
          </div>
        </div>

        {/* Thanh Tab chuyển đổi chế độ xem: gắn key={projectParam} để mỗi dự án luôn unmount & render độc lập */}
        <ProjectTabBar key={projectParam} project={project} />
      </div>

      {/* 2. Vùng nội dung cuộn bên dưới: Thay đổi linh hoạt theo Tab đang chọn */}
      <div className="flex-1 overflow-y-auto pt-3 min-h-0 flex flex-col p-4 sm:p-6">
        <ErrorBoundary
          resetKey={projectParam || 'project'}
          title="Không thể hiển thị góc nhìn dự án"
          description="Góc nhìn hiện tại gặp lỗi bất ngờ. Bạn có thể thử lại hoặc chuyển sang tab khác."
        >
          <Outlet />
        </ErrorBoundary>
      </div>

      {/* 3. Modal Quản lý thành viên Project */}
      {project && (
        <ProjectMembersModal
          isOpen={isMembersModalOpen}
          onClose={() => setIsMembersModalOpen(false)}
          projectId={project.id}
          workspaceId={project.workspaceId}
        />
      )}
    </div>
  )
}

export default ProjectLayout
