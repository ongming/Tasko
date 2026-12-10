import { api } from '@/lib/api'
import type {
  CreateWorkspacePayload,
  WorkspaceResponse,
  WorkspaceSearchResult,
} from '@/types/workspace'
import type { WorkspaceMemberItem } from '@/types/member'
import type { WorkspaceOverviewResponse } from '@/types/overview'

export const workspaceService = {
  /**
   * Tạo không gian làm việc mới và lưu vào cơ sở dữ liệu
   */
  create: (payload: CreateWorkspacePayload) =>
    api.post<WorkspaceResponse>('/workspaces', payload),

  /**
   * Lấy danh sách tất cả các workspace mà người dùng hiện tại tham gia
   */
  getMyWorkspaces: () =>
    api.get<WorkspaceResponse[]>('/workspaces'),

  /**
   * Lấy chi tiết một workspace theo slug
   */
  getBySlug: (slug: string) =>
    api.get<WorkspaceResponse>(`/workspaces/${encodeURIComponent(slug)}`),

  /**
   * Tìm kiếm toàn cục trên tất cả Workspace mà người dùng tham gia
   */
  searchGlobal: (q: string) =>
    api.get<WorkspaceSearchResult>(
      `/workspaces/search?q=${encodeURIComponent(q)}`
    ),

  /**
   * Tìm kiếm toàn cục theo Workspace (dự án, công việc, thành viên)
   */
  search: (slug: string, q: string) =>
    api.get<WorkspaceSearchResult>(
      `/workspaces/${encodeURIComponent(slug)}/search?q=${encodeURIComponent(q)}`
    ),

  /**
   * Lấy dữ liệu tổng hợp trang Tổng quan (KPI, dự án, công việc cá nhân, năng suất 5 ngày) trong 1 request
   */
  getOverview: (wsId: string, tzOffsetMinutes?: number) => {
    const offset =
      typeof tzOffsetMinutes === 'number' ? tzOffsetMinutes : -new Date().getTimezoneOffset()
    return api.get<WorkspaceOverviewResponse>(
      `/workspaces/${encodeURIComponent(wsId)}/overview?tzOffsetMinutes=${encodeURIComponent(String(offset))}`,
    )
  },

  /**
   * Lấy danh sách thành viên của workspace
   */
  getMembers: (wsId: string) =>
    api.get<WorkspaceMemberItem[]>(`/workspaces/${encodeURIComponent(wsId)}/members`),

  /**
   * Cập nhật thông tin workspace (tên, mô tả)
   */
  update: (wsId: string, payload: { name?: string; description?: string }) =>
    api.patch<WorkspaceResponse>(`/workspaces/${encodeURIComponent(wsId)}`, payload),

  /**
   * Xóa vĩnh viễn workspace (chỉ chủ sở hữu)
   */
  remove: (wsId: string) =>
    api.delete<{ success: boolean; message: string }>(`/workspaces/${encodeURIComponent(wsId)}`),

  /**
   * Thêm thành viên mới vào workspace bằng email và roleId
   */
  addMember: (wsId: string, payload: { email: string; roleId: string }) =>
    api.post<WorkspaceMemberItem>(`/workspaces/${encodeURIComponent(wsId)}/members`, payload),

  /**
   * Cập nhật vai trò thành viên trong workspace
   */
  updateMemberRole: (wsId: string, userId: string, payload: { roleId: string }) =>
    api.patch<WorkspaceMemberItem>(
      `/workspaces/${encodeURIComponent(wsId)}/members/${encodeURIComponent(userId)}/role`,
      payload
    ),

  /**
   * Xóa thành viên khỏi workspace
   */
  removeMember: (wsId: string, userId: string) =>
    api.delete<{ success: boolean; message: string }>(
      `/workspaces/${encodeURIComponent(wsId)}/members/${encodeURIComponent(userId)}`
    ),
}

export default workspaceService
