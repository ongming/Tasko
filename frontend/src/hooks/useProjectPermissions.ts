import { useMemo } from 'react'
import type { Project, ProjectAccessRole } from '@/types/workspace'

const ALL_PROJECT_PERMISSIONS = [
  'PROJECT_CONFIGURE',
  'PROJECT_MANAGE',
  'SPRINT_MANAGE',
  'TASK_WRITE',
  'COLLAB_AND_AI_USE',
  'PROJECT_VIEW_ONLY',
] as const

const ROLE_DEFAULT_PERMISSIONS: Record<ProjectAccessRole, readonly string[]> = {
  WORKSPACE_ADMIN: ALL_PROJECT_PERMISSIONS,
  OWNER: ALL_PROJECT_PERMISSIONS,
  MEMBER: ['TASK_WRITE', 'COLLAB_AND_AI_USE', 'PROJECT_VIEW_ONLY'],
  VIEWER: ['PROJECT_VIEW_ONLY'],
}

export interface ProjectPermissionsResult {
  role: ProjectAccessRole | null
  permissions: string[]
  isReadOnlyViewer: boolean
  canViewProject: boolean
  canWriteTask: boolean
  canUseCollabAndAi: boolean
  canManageSprint: boolean
  canConfigureProject: boolean
  canManageProject: boolean
  canDeleteTask: (reporterId?: string | null, currentUserId?: string | null) => boolean
}

/**
 * Suy xuất tập quyền thực tế của người dùng hiện tại trong một Dự án.
 * Nếu đối tượng project chưa đính kèm RBAC metadata (ví dụ mock trong unit test cũ),
 * mặc định cho phép để giữ tương thích ngược.
 */
export function useProjectPermissions(project?: Project | null): ProjectPermissionsResult {
  return useMemo(() => {
    const role = project?.currentUserRole ?? null
    const hasExplicitPerms = Array.isArray(project?.currentUserPermissions)
    const hasExplicitRole = Boolean(role)

    if (!hasExplicitPerms && !hasExplicitRole) {
      return {
        role: null,
        permissions: [...ALL_PROJECT_PERMISSIONS],
        isReadOnlyViewer: false,
        canViewProject: true,
        canWriteTask: true,
        canUseCollabAndAi: true,
        canManageSprint: true,
        canConfigureProject: true,
        canManageProject: true,
        canDeleteTask: () => true,
      }
    }

    const perms = hasExplicitPerms
      ? project!.currentUserPermissions!
      : [...(ROLE_DEFAULT_PERMISSIONS[role!] || [])]
    const permSet = new Set(perms)

    const canManageProject = permSet.has('PROJECT_MANAGE')
    const canWriteTask = permSet.has('TASK_WRITE')
    const canManageSprint = permSet.has('SPRINT_MANAGE')
    const canConfigureProject = permSet.has('PROJECT_CONFIGURE')
    const canUseCollabAndAi = permSet.has('COLLAB_AND_AI_USE')
    const canViewProject = permSet.has('PROJECT_VIEW_ONLY') || perms.length > 0
    const isAdminOrOwner = role === 'WORKSPACE_ADMIN' || role === 'OWNER' || canManageProject

    return {
      role,
      permissions: perms,
      isReadOnlyViewer: !canWriteTask && !canManageProject && !canConfigureProject,
      canViewProject,
      canWriteTask,
      canUseCollabAndAi,
      canManageSprint,
      canConfigureProject,
      canManageProject,
      canDeleteTask: (reporterId?: string | null, currentUserId?: string | null) => {
        if (!canWriteTask) return false
        if (isAdminOrOwner) return true
        return Boolean(reporterId && currentUserId && reporterId === currentUserId)
      },
    }
  }, [project?.currentUserRole, project?.currentUserPermissions])
}
