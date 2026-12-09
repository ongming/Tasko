import { api } from '@/lib/api'
import {
  normalizePaginatedPayload,
  type PaginatedResponse,
  type PaginationParams,
} from '@/types/api'
import type { TaskAttachmentItem } from '@/types/collaboration'

export const MAX_ATTACHMENT_SIZE_BYTES = 10 * 1024 * 1024 // 10 MB

const ALLOWED_EXTENSIONS = new Set([
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.doc',
  '.docx',
  '.xls',
  '.xlsx',
  '.ppt',
  '.pptx',
  '.txt',
  '.md',
  '.csv',
  '.zip',
])

export function validateAttachmentFile(file: File): string | null {
  if (!file) {
    return 'Vui lòng chọn tệp đính kèm.'
  }

  if (file.size <= 0) {
    return 'Tệp tải lên đang trống (0 bytes).'
  }

  if (file.size > MAX_ATTACHMENT_SIZE_BYTES) {
    return 'Kích thước tệp vượt quá giới hạn tối đa 10 MB.'
  }

  const dotIdx = file.name.lastIndexOf('.')
  const ext = dotIdx >= 0 ? file.name.slice(dotIdx).toLowerCase() : ''

  if (!ext || !ALLOWED_EXTENSIONS.has(ext)) {
    return 'Định dạng tệp không được hỗ trợ. Chỉ chấp nhận ảnh (JPG, PNG, WEBP, GIF), tài liệu (PDF, DOC/DOCX, XLS/XLSX, PPT/PPTX, TXT, MD, CSV) và ZIP.'
  }

  return null
}

export const attachmentService = {
  /**
   * Lấy danh sách tệp đính kèm có phân trang (hỗ trợ cả payload mảng cũ lẫn { data, meta })
   */
  async getAttachmentsPaginated(
    projectIdOrKey: string,
    taskId: string,
    params?: PaginationParams,
  ): Promise<PaginatedResponse<TaskAttachmentItem>> {
    const query = new URLSearchParams()
    if (params?.page !== undefined) query.set('page', String(params.page))
    if (params?.limit !== undefined) query.set('limit', String(params.limit))
    const qs = query.toString() ? `?${query.toString()}` : ''

    const res = await api.get<TaskAttachmentItem[] | PaginatedResponse<TaskAttachmentItem>>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/attachments${qs}`,
    )
    return normalizePaginatedPayload(res, params?.limit ?? 20)
  },

  /**
   * Lấy danh sách tệp đính kèm của một task (tương thích ngược trả về mảng)
   */
  async getAttachments(
    projectIdOrKey: string,
    taskId: string,
  ): Promise<TaskAttachmentItem[]> {
    const res = await api.get<TaskAttachmentItem[] | PaginatedResponse<TaskAttachmentItem>>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/attachments`,
    )
    return normalizePaginatedPayload(res, 20).data
  },

  /**
   * Tải tệp đính kèm mới lên task (multipart/form-data)
   */
  async uploadAttachment(
    projectIdOrKey: string,
    taskId: string,
    file: File,
  ): Promise<TaskAttachmentItem> {
    const formData = new FormData()
    formData.append('file', file)
    return api.post<TaskAttachmentItem>(
      `/projects/${projectIdOrKey}/tasks/${taskId}/attachments`,
      formData,
    )
  },

  /**
   * Xóa tệp đính kèm khỏi task
   */
  async deleteAttachment(
    projectIdOrKey: string,
    taskId: string,
    attachmentId: string,
  ): Promise<void> {
    await api.delete(
      `/projects/${projectIdOrKey}/tasks/${taskId}/attachments/${attachmentId}`,
    )
  },
}
