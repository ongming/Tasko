import { api } from '@/lib/api'
import {
  mergeUniqueById,
  normalizePaginatedPayload,
  type PaginatedResponse,
} from '@/types/api'
import type {
  Task,
  TaskItem,
  CreateTaskPayload,
  UpdateTaskPayload,
  MoveTaskPayload,
  TaskFilterParams,
} from '@/types/task'

export type { CreateTaskPayload, TaskFilterParams }

function buildTaskQueryString(params?: TaskFilterParams): string {
  const query = new URLSearchParams()
  if (params?.sprintId) query.set('sprintId', params.sprintId)
  if (params?.isBacklog !== undefined) query.set('isBacklog', String(params.isBacklog))
  if (params?.excludeModules !== undefined) query.set('excludeModules', String(params.excludeModules))
  if (params?.search) query.set('search', params.search)
  if (params?.statusId) query.set('statusId', params.statusId)
  if (params?.workTypeId) query.set('workTypeId', params.workTypeId)
  if (params?.moduleId) query.set('moduleId', params.moduleId)
  if (params?.labelId) query.set('labelId', params.labelId)
  if (params?.assigneeId) query.set('assigneeId', params.assigneeId)
  if (params?.priority) query.set('priority', params.priority)
  if (params?.sortBy) query.set('sortBy', params.sortBy)
  if (params?.sortOrder) query.set('sortOrder', params.sortOrder)
  if (params?.page !== undefined) query.set('page', String(params.page))
  if (params?.limit !== undefined) query.set('limit', String(params.limit))
  return query.toString() ? `?${query.toString()}` : ''
}

export const taskService = {
  /**
   * Lấy danh sách task có phân trang (hỗ trợ cả payload mảng cũ lẫn { data, meta })
   */
  async getProjectTasksPaginated(
    projectIdOrKey: string,
    params?: TaskFilterParams,
  ): Promise<PaginatedResponse<TaskItem>> {
    const qs = buildTaskQueryString(params)
    const res = await api.get<TaskItem[] | PaginatedResponse<TaskItem>>(
      `/projects/${projectIdOrKey}/tasks${qs}`,
    )
    return normalizePaginatedPayload(res, params?.limit ?? 50)
  },

  /**
   * Lấy đầy đủ danh sách task cho Board / Backlog / Gantt / Calendar:
   * Fetch trang 1 (limit=100), sau đó fetch song song các trang còn lại và khử trùng theo id.
   * Không nuốt lỗi: nếu bất kỳ trang nào lỗi sẽ ném lỗi để UI xử lý.
   */
  async getProjectTasks(
    projectIdOrKey: string,
    params?: TaskFilterParams,
  ): Promise<TaskItem[]> {
    const firstLimit = params?.limit ?? 100
    const firstQs = buildTaskQueryString({ ...params, page: 1, limit: firstLimit })
    const firstRes = await api.get<TaskItem[] | PaginatedResponse<TaskItem>>(
      `/projects/${projectIdOrKey}/tasks${firstQs}`,
    )

    if (Array.isArray(firstRes)) {
      return firstRes
    }

    const firstPage = normalizePaginatedPayload(firstRes, firstLimit)
    let allTasks = [...firstPage.data]

    if (firstPage.meta.totalPages > 1) {
      const remainingPages: number[] = []
      for (let p = 2; p <= firstPage.meta.totalPages; p += 1) {
        remainingPages.push(p)
      }

      const restResponses = await Promise.all(
        remainingPages.map((page) => {
          const qs = buildTaskQueryString({ ...params, page, limit: firstPage.meta.limit || firstLimit })
          return api.get<TaskItem[] | PaginatedResponse<TaskItem>>(
            `/projects/${projectIdOrKey}/tasks${qs}`,
          )
        }),
      )

      for (const pageRes of restResponses) {
        const normalized = normalizePaginatedPayload(pageRes, firstLimit)
        allTasks = mergeUniqueById(allTasks, normalized.data)
      }
    }

    return allTasks
  },

  /**
   * Tạo task mới trong dự án (Backlog hoặc Sprint)
   */
  async createProjectTask(
    projectIdOrKey: string,
    payload: CreateTaskPayload,
  ): Promise<TaskItem> {
    return api.post<TaskItem>(`/projects/${projectIdOrKey}/tasks`, payload)
  },

  /**
   * Lấy chi tiết một task
   */
  async getTaskById(projectIdOrKey: string, taskId: string): Promise<TaskItem> {
    return api.get<TaskItem>(`/projects/${projectIdOrKey}/tasks/${taskId}`)
  },

  /**
   * Cập nhật thông tin task
   */
  async updateProjectTask(
    projectIdOrKey: string,
    taskId: string,
    payload: UpdateTaskPayload,
  ): Promise<TaskItem> {
    return api.patch<TaskItem>(`/projects/${projectIdOrKey}/tasks/${taskId}`, payload)
  },

  /**
   * Di chuyển task (đổi sprint, đổi status, đổi vị trí)
   */
  async moveProjectTask(
    projectIdOrKey: string,
    taskId: string,
    payload: MoveTaskPayload,
  ): Promise<TaskItem> {
    return api.patch<TaskItem>(`/projects/${projectIdOrKey}/tasks/${taskId}/move`, payload)
  },

  /**
   * Xóa task
   */
  async deleteProjectTask(projectIdOrKey: string, taskId: string): Promise<void> {
    await api.delete(`/projects/${projectIdOrKey}/tasks/${taskId}`)
  },

  // ==========================================
  // LEGACY FALLBACK METHODS (Cho các component cũ)
  // ==========================================
  getTasks: async (projectId?: string): Promise<Task[]> => {
    try {
      const endpoint = projectId ? `/tasks?projectId=${projectId}` : '/tasks'
      const response = await api.get<Task[]>(endpoint)
      return response || []
    } catch {
      return []
    }
  },

  createTask: async (payload: { title: string; projectId?: string; status?: string }): Promise<Task> => {
    return {
      id: `TSK-${Math.floor(100 + Math.random() * 900)}`,
      title: payload.title,
      status: payload.status || 'Backlog',
      statusColor: 'bg-slate-100 text-slate-700',
      tag: 'Chung',
      dueDate: 'Hôm nay',
      points: 1,
      assignees: [],
      isDone: false,
    }
  },

  updateTaskStatus: async (_taskId: string, _status: string): Promise<{ success: boolean }> => {
    return { success: true }
  },

  toggleTask: async (_taskId: string, _isDone: boolean): Promise<{ success: boolean }> => {
    return { success: true }
  },
}
