import { renderHook } from '@testing-library/react'
import { describe, it, expect } from 'vitest'
import { useProjectPermissions } from './useProjectPermissions'
import type { Project } from '@/types/workspace'

describe('useProjectPermissions', () => {
  it('cấp quyền chính xác cho MEMBER: sửa/tạo task nhưng không cấu hình dự án hay quản lý sprint', () => {
    const memberProject: Project = {
      id: 'proj-1',
      name: 'Demo',
      color: 'bg-indigo-600',
      currentUserRole: 'MEMBER',
      currentUserPermissions: ['TASK_WRITE', 'COLLAB_AND_AI_USE', 'PROJECT_VIEW_ONLY'],
    }

    const { result } = renderHook(() => useProjectPermissions(memberProject))

    expect(result.current.canViewProject).toBe(true)
    expect(result.current.canWriteTask).toBe(true)
    expect(result.current.canUseCollabAndAi).toBe(true)
    expect(result.current.canManageSprint).toBe(false)
    expect(result.current.canConfigureProject).toBe(false)
    expect(result.current.canManageProject).toBe(false)
    expect(result.current.isReadOnlyViewer).toBe(false)

    // MEMBER chỉ xóa được task do chính mình tạo
    expect(result.current.canDeleteTask('user-1', 'user-1')).toBe(true)
    expect(result.current.canDeleteTask('user-2', 'user-1')).toBe(false)
  })

  it('cấp quyền đầy đủ cho OWNER và chỉ đọc cho VIEWER', () => {
    const ownerProject: Project = {
      id: 'proj-1',
      name: 'Demo',
      color: 'bg-indigo-600',
      currentUserRole: 'OWNER',
      currentUserPermissions: [
        'PROJECT_CONFIGURE',
        'PROJECT_MANAGE',
        'SPRINT_MANAGE',
        'TASK_WRITE',
        'COLLAB_AND_AI_USE',
        'PROJECT_VIEW_ONLY',
      ],
    }

    const { result: ownerRes } = renderHook(() => useProjectPermissions(ownerProject))
    expect(ownerRes.current.canConfigureProject).toBe(true)
    expect(ownerRes.current.canManageSprint).toBe(true)
    expect(ownerRes.current.canDeleteTask('user-2', 'user-1')).toBe(true)

    const viewerProject: Project = {
      id: 'proj-1',
      name: 'Demo',
      color: 'bg-indigo-600',
      currentUserRole: 'VIEWER',
      currentUserPermissions: ['PROJECT_VIEW_ONLY'],
    }

    const { result: viewerRes } = renderHook(() => useProjectPermissions(viewerProject))
    expect(viewerRes.current.isReadOnlyViewer).toBe(true)
    expect(viewerRes.current.canWriteTask).toBe(false)
    expect(viewerRes.current.canUseCollabAndAi).toBe(false)
    expect(viewerRes.current.canDeleteTask('user-1', 'user-1')).toBe(false)
  })
})
