import React from 'react'
import { useParams } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Loader2, UserCheck, UserPlus, Users } from 'lucide-react'
import { useAuthStore } from '@/stores/authStore'
import { workspaceService } from '@/services/workspaceService'
import { WorkspaceMembersTab } from '@/components/workspace/WorkspaceMembersTab'
import type { WorkspaceResponse } from '@/types/workspace'

export function MembersPage() {
  const user = useAuthStore((state) => state.user)
  const { workspaceSlug } = useParams<{ workspaceSlug?: string }>()

  const { data: myWorkspaces = [], isLoading } = useQuery<WorkspaceResponse[]>({
    queryKey: ['my-workspaces'],
    queryFn: async () => {
      const res = await workspaceService.getMyWorkspaces()
      return (res as any)?.data || res || []
    },
  })

  const activeWorkspace =
    myWorkspaces.find((w) => w.slug === workspaceSlug) || myWorkspaces[0] || null

  const canManageWorkspace = Boolean(
    activeWorkspace?.role === 'OWNER' ||
      activeWorkspace?.role === 'ADMIN' ||
      (user?.id && activeWorkspace?.ownerId === user.id),
  )

  const handleFocusInvite = () => {
    const input = document.getElementById('workspace-invite-input') as HTMLInputElement | null
    if (input) {
      input.scrollIntoView({ behavior: 'smooth', block: 'center' })
      input.focus()
      return
    }
    const section = document.getElementById('workspace-invite-section')
    section?.scrollIntoView({ behavior: 'smooth', block: 'center' })
  }

  return (
    <div className="flex flex-col gap-6 max-w-4xl mx-auto pb-12 animate-in fade-in duration-200">
      <div className="flex items-center justify-between flex-wrap gap-4">
        <div>
          <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">
            Thành viên nhóm
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Quản lý lời mời, vai trò và quyền hạn trong không gian làm việc Tasko.
          </p>
        </div>
        {activeWorkspace && canManageWorkspace && (
          <button
            type="button"
            onClick={handleFocusInvite}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-sm font-medium shadow-xs cursor-pointer transition-colors"
          >
            <UserPlus className="w-4 h-4" />
            <span>Mời thành viên</span>
          </button>
        )}
      </div>

      {isLoading ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 flex items-center justify-center gap-2.5 text-xs font-medium text-slate-500 shadow-2xs">
          <Loader2 className="w-4 h-4 animate-spin text-indigo-600" />
          <span>Đang tải danh sách thành viên...</span>
        </div>
      ) : !activeWorkspace ? (
        <div className="bg-white rounded-2xl border border-slate-200/80 p-10 flex flex-col items-center justify-center gap-2 text-center shadow-2xs">
          <div className="w-10 h-10 rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center">
            <Users className="w-5 h-5" />
          </div>
          <p className="text-sm font-semibold text-slate-700">
            Chưa có Không gian làm việc nào
          </p>
          <p className="text-xs text-slate-400">
            Bạn chưa tham gia không gian làm việc nào để quản lý thành viên.
          </p>
        </div>
      ) : (
        <>
          <WorkspaceMembersTab workspace={activeWorkspace} canManage={canManageWorkspace} />

          {canManageWorkspace && (
            <div className="p-5 rounded-xl border border-dashed border-slate-200 bg-slate-50/60 flex items-center justify-between flex-wrap gap-4">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-lg bg-indigo-100/70 text-indigo-600 flex items-center justify-center">
                  <UserCheck className="w-5 h-5" />
                </div>
                <div>
                  <p className="text-xs font-semibold text-slate-800">
                    Mời thêm đồng đội vào Không gian làm việc
                  </p>
                  <p className="text-[11px] text-slate-500">
                    Tìm kiếm theo email hoặc họ tên để thêm thành viên và phân quyền ngay.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleFocusInvite}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
              >
                <UserPlus className="w-3.5 h-3.5 text-indigo-600" />
                <span>Gửi lời mời</span>
              </button>
            </div>
          )}
        </>
      )}
    </div>
  )
}

export default MembersPage
