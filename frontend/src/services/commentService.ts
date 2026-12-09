import { api } from '@/lib/api'
import {
  normalizePaginatedPayload,
  type PaginatedResponse,
  type PaginationParams,
} from '@/types/api'
import type {
  TaskCommentItem,
  CreateCommentPayload,
  UpdateCommentPayload,
} from '@/types/collaboration'

export interface CommentQueryParams extends PaginationParams {
  sortOrder?: 'ASC' | 'DESC'
}

export const commentService = {
  /**
   * Lấy danh sách bình luận có phân trang (hỗ trợ cả payload mảng cũ lẫn { data, meta })
   */
  async getCommentsPaginated(
    projectIdOrKey: string,
    taskId: string,
    params?: CommentQueryParams,
  ): Promise<PaginatedResponse<TaskCommentItem>> {
    const query = new URLSearchParams()
    if (params?.page !== undefined) query.set('page', String(params.page))
    if (params?.limit !== undefined) query.set('limit', String(params.limit))
    if (params?.sortOrder) query.set('sortOrder', params.sortOrder)
    const qs = query.toString() ? `?${query.toString()}` : ''

    const res = await api.get<TaskCommentItem[] | PaginatedResponse<TaskCommentItem>>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/comments${qs}`,
    )
    return normalizePaginatedPayload(res, params?.limit ?? 20)
  },

  /**
   * Lấy danh sách bình luận của một task (tương thích ngược trả về mảng)
   */
  async getComments(projectIdOrKey: string, taskId: string): Promise<TaskCommentItem[]> {
    const res = await api.get<TaskCommentItem[] | PaginatedResponse<TaskCommentItem>>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/comments`,
    )
    return normalizePaginatedPayload(res, 20).data
  },

  /**
   * Tạo bình luận mới trong task
   */
  async createComment(
    projectIdOrKey: string,
    taskId: string,
    payload: CreateCommentPayload,
  ): Promise<TaskCommentItem> {
    return api.post<TaskCommentItem>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/comments`,
      payload,
    )
  },

  /**
   * Chỉnh sửa bình luận (chỉ tác giả)
   */
  async updateComment(
    projectIdOrKey: string,
    taskId: string,
    commentId: string,
    payload: UpdateCommentPayload,
  ): Promise<TaskCommentItem> {
    return api.patch<TaskCommentItem>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/comments/${commentId}`,
      payload,
    )
  },

  /**
   * Xóa mềm bình luận (tác giả hoặc Project Owner / Workspace Admin)
   */
  async deleteComment(
    projectIdOrKey: string,
    taskId: string,
    commentId: string,
  ): Promise<void> {
    await api.delete(`/projects/${projectIdOrKey}/tasks/${taskId}/comments/${commentId}`)
  },
}
