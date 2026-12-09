import { describe, it, expect, vi, beforeEach } from 'vitest'
import { api } from '@/lib/api'
import { taskService } from './taskService'
import { commentService } from './commentService'
import { attachmentService } from './attachmentService'
import { notificationService } from './notificationService'

vi.mock('@/lib/api', () => ({
  api: {
    get: vi.fn(),
    post: vi.fn(),
    patch: vi.fn(),
    delete: vi.fn(),
  },
}))

describe('Frontend Services - Pagination & Backward Compatibility', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  describe('taskService', () => {
    it('getProjectTasks tương thích ngược với payload mảng cũ', async () => {
      vi.mocked(api.get).mockResolvedValue([{ id: 't-1', title: 'Legacy Task' }])

      const res = await taskService.getProjectTasks('PROJ')
      expect(res).toHaveLength(1)
      expect(res[0].id).toBe('t-1')
    })

    it('getProjectTasks fetch trang 1 (limit=100), sau đó fetch các trang còn lại song song và khử trùng theo id', async () => {
      vi.mocked(api.get)
        .mockResolvedValueOnce({
          data: [
            { id: 't-1', title: 'Task 1' },
            { id: 't-2', title: 'Task 2' },
          ],
          meta: { total: 4, page: 1, limit: 100, totalPages: 3 },
        })
        .mockResolvedValueOnce({
          data: [
            { id: 't-2', title: 'Task 2' }, // trùng do lệch offset khi có task mới
            { id: 't-3', title: 'Task 3' },
          ],
          meta: { total: 4, page: 2, limit: 100, totalPages: 3 },
        })
        .mockResolvedValueOnce({
          data: [{ id: 't-4', title: 'Task 4' }],
          meta: { total: 4, page: 3, limit: 100, totalPages: 3 },
        })

      const res = await taskService.getProjectTasks('PROJ', { sprintId: 'sp-1' })

      expect(api.get).toHaveBeenCalledTimes(3)
      expect(api.get).toHaveBeenNthCalledWith(
        1,
        expect.stringContaining('limit=100'),
      )
      expect(api.get).toHaveBeenNthCalledWith(
        2,
        expect.stringContaining('page=2'),
      )
      expect(api.get).toHaveBeenNthCalledWith(
        3,
        expect.stringContaining('page=3'),
      )
      expect(res.map((t) => t.id)).toEqual(['t-1', 't-2', 't-3', 't-4'])
    })

    it('getProjectTasks ném lỗi nếu trang 1 hoặc trang tiếp theo lỗi (không trả [] im lặng)', async () => {
      vi.mocked(api.get)
        .mockResolvedValueOnce({
          data: [{ id: 't-1', title: 'Task 1' }],
          meta: { total: 2, page: 1, limit: 100, totalPages: 2 },
        })
        .mockRejectedValueOnce(new Error('Network timeout on page 2'))

      await expect(taskService.getProjectTasks('PROJ')).rejects.toThrow(
        'Network timeout on page 2',
      )
    })

    it('getProjectTasksPaginated trả về data + meta và tương thích payload mảng cũ', async () => {
      vi.mocked(api.get).mockResolvedValueOnce({
        data: [{ id: 't-10', title: 'Page 2 Task' }],
        meta: { total: 21, page: 2, limit: 20, totalPages: 2 },
      })

      const paginated = await (taskService as any).getProjectTasksPaginated('PROJ', {
        page: 2,
        limit: 20,
      })
      expect(paginated.data).toHaveLength(1)
      expect(paginated.meta).toEqual({ total: 21, page: 2, limit: 20, totalPages: 2 })

      vi.mocked(api.get).mockResolvedValueOnce([{ id: 't-1', title: 'Array Task' }])
      const legacy = await (taskService as any).getProjectTasksPaginated('PROJ')
      expect(legacy.data).toHaveLength(1)
      expect(legacy.meta.total).toBe(1)
    })
  })

  describe('commentService & attachmentService & notificationService', () => {
    it('commentService.getCommentsPaginated truyền page, limit, sortOrder và tương thích mảng cũ', async () => {
      vi.mocked(api.get).mockResolvedValueOnce({
        data: [{ id: 'c-1', content: 'Hi' }],
        meta: { total: 15, page: 1, limit: 10, totalPages: 2 },
      })

      const res = await (commentService as any).getCommentsPaginated('PROJ', 't-1', {
        page: 1,
        limit: 10,
        sortOrder: 'DESC',
      })
      expect(api.get).toHaveBeenCalledWith(
        expect.stringContaining('/projects/PROJ/tasks/t-1/comments?'),
      )
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('sortOrder=DESC'))
      expect(res.meta.totalPages).toBe(2)

      vi.mocked(api.get).mockResolvedValueOnce([{ id: 'c-legacy' }])
      const legacy = await commentService.getComments('PROJ', 't-1')
      expect(legacy).toEqual([{ id: 'c-legacy' }])
    })

    it('attachmentService.getAttachmentsPaginated truyền page, limit và tương thích mảng cũ', async () => {
      vi.mocked(api.get).mockResolvedValueOnce({
        data: [{ id: 'a-1', fileName: 'a.pdf' }],
        meta: { total: 11, page: 2, limit: 10, totalPages: 2 },
      })

      const res = await (attachmentService as any).getAttachmentsPaginated('PROJ', 't-1', {
        page: 2,
        limit: 10,
      })
      expect(api.get).toHaveBeenCalledWith(expect.stringContaining('page=2'))
      expect(res.meta.total).toBe(11)

      vi.mocked(api.get).mockResolvedValueOnce({ data: [{ id: 'a-2' }], meta: { total: 1, page: 1, limit: 20, totalPages: 1 } })
      const list = await attachmentService.getAttachments('PROJ', 't-1')
      expect(list).toEqual([{ id: 'a-2' }])
    })

    it('notificationService.getNotifications chuẩn hóa { data, meta } với unreadCount trong meta', async () => {
      vi.mocked(api.get).mockResolvedValueOnce({
        data: [{ id: 'n-1', title: 'Test', isRead: false }],
        meta: { total: 30, page: 2, limit: 15, totalPages: 2, unreadCount: 7 },
      })

      const res = await notificationService.getNotifications({ page: 2, limit: 15 } as any)
      expect(api.get).toHaveBeenCalledWith('/notifications?page=2&limit=15')
      expect(res.items).toHaveLength(1)
      expect(res.unreadCount).toBe(7)
      expect((res as any).meta.totalPages).toBe(2)
    })
  })
})
