import { renderHook, waitFor, act } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useKanbanBoard } from './useKanbanBoard'
import { projectService } from '@/services/projectService'
import { sprintService } from '@/services/sprintService'
import { taskService } from '@/services/taskService'

vi.mock('@/services/projectService', () => ({
  projectService: {
    getProjectById: vi.fn(),
    getProjectStatuses: vi.fn(),
    getProjectMembers: vi.fn(),
    getProjectWorkTypes: vi.fn(),
  },
}))

vi.mock('@/services/sprintService', () => ({
  sprintService: {
    getSprints: vi.fn(),
  },
}))

vi.mock('@/services/taskService', () => ({
  taskService: {
    getProjectTasks: vi.fn(),
    createProjectTask: vi.fn(),
    moveProjectTask: vi.fn(),
  },
}))

describe('useKanbanBoard - Custom Hook Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(projectService.getProjectById).mockResolvedValue({
      id: 'p1',
      name: 'Kanban Proj',
      key: 'KAN',
      settings: { method_id: 'kanban' },
    } as any)
    vi.mocked(projectService.getProjectStatuses).mockResolvedValue([
      { id: 'st-todo', name: 'Cần Làm', category: 'TODO' },
      { id: 'st-done', name: 'Hoàn Thành', category: 'DONE' },
    ] as any)
    vi.mocked(sprintService.getSprints).mockResolvedValue([])
    vi.mocked(projectService.getProjectMembers).mockResolvedValue([])
    vi.mocked(projectService.getProjectWorkTypes).mockResolvedValue([])
    vi.mocked(taskService.getProjectTasks).mockResolvedValue([
      { id: 't1', title: 'Task 1', taskKey: 'KAN-1', statusId: 'st-todo', priority: 'MEDIUM' },
    ] as any)
  })

  it('loads columns and tasks and distributes them into displayedColumns', async () => {
    const { result } = renderHook(() => useKanbanBoard('KAN'))

    await waitFor(() => {
      expect(result.current.columns).toHaveLength(2)
      expect(result.current.allTasks).toHaveLength(1)
    })

    expect(result.current.displayedColumns[0].tasks).toHaveLength(1)
    expect(result.current.displayedColumns[1].tasks).toHaveLength(0)
  })

  it('filters tasks by search query', async () => {
    const { result } = renderHook(() => useKanbanBoard('KAN'))

    await waitFor(() => {
      expect(result.current.allTasks).toHaveLength(1)
    })

    act(() => {
      result.current.setFilters({ search: 'non-existent' })
    })

    expect(result.current.filteredTasks).toHaveLength(0)
    expect(result.current.displayedColumns[0].tasks).toHaveLength(0)
  })

  it('calls moveProjectTask immediately when dropping a task onto another column', async () => {
    vi.mocked(taskService.moveProjectTask).mockResolvedValue({
      id: 't1',
      statusId: 'st-done',
      position: 1000,
    } as any)

    const { result } = renderHook(() => useKanbanBoard('KAN'))

    await waitFor(() => {
      expect(result.current.allTasks).toHaveLength(1)
    })

    act(() => {
      result.current.dragDrop.handleDragStart({
        active: { id: 't1', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
      } as any)
    })

    await act(async () => {
      await result.current.dragDrop.handleDragEnd({
        active: { id: 't1', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
        over: { id: 'st-done', data: { current: {} }, rect: { initial: null, translated: null } } as any,
      } as any)
    })

    expect(taskService.moveProjectTask).toHaveBeenCalledWith('KAN', 't1', {
      statusId: 'st-done',
      position: 1000,
    })
  })

  it('rolls back and sets errorMessage when moveProjectTask fails with strict workflow 400 error', async () => {
    vi.mocked(taskService.moveProjectTask).mockRejectedValue(
      new Error("Không thể chuyển trạng thái từ 'Hoàn Thành' sang 'Cần Làm' theo quy trình của dự án"),
    )

    const { result } = renderHook(() => useKanbanBoard('KAN'))

    await waitFor(() => {
      expect(result.current.allTasks).toHaveLength(1)
    })

    act(() => {
      result.current.dragDrop.handleDragStart({
        active: { id: 't1', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
      } as any)
    })

    await act(async () => {
      await result.current.dragDrop.handleDragEnd({
        active: { id: 't1', data: { current: {} }, rect: { current: { initial: null, translated: null } } },
        over: { id: 'st-done', data: { current: {} }, rect: { initial: null, translated: null } } as any,
      } as any)
    })

    await waitFor(() => {
      expect(result.current.errorMessage).toContain('Không thể chuyển trạng thái')
    })
    expect(result.current.displayedColumns[0].tasks).toHaveLength(1)
    expect(result.current.displayedColumns[1].tasks).toHaveLength(0)
  })

  it('tải danh sách Module cho Scrum Board độc lập với Sprint và không gọi thừa loadInitialData khi đổi Sprint', async () => {
    vi.mocked(projectService.getProjectById).mockResolvedValue({
      id: 'p-scrum',
      name: 'Scrum Proj',
      key: 'SCR',
      methodology: 'SCRUM',
      settings: { method_id: 'scrum' },
    } as any)
    vi.mocked(sprintService.getSprints).mockResolvedValue([
      { id: 'sp-1', name: 'Sprint 1', status: 'ACTIVE' },
      { id: 'sp-2', name: 'Sprint 2', status: 'COMPLETED' },
    ] as any)
    vi.mocked(projectService.getProjectWorkTypes).mockResolvedValue([
      { id: 'wt-task', name: 'Task', isModule: false },
      { id: 'wt-mod', name: 'Module', isModule: true },
    ] as any)
    vi.mocked(taskService.getProjectTasks).mockImplementation(async (_proj, params) => {
      if (params?.workTypeId === 'wt-mod') {
        return [
          {
            id: 'mod-1',
            title: 'Module Auth',
            taskKey: 'SCR-1',
            statusId: 'st-todo',
            sprintId: null,
            type: { id: 'wt-mod', name: 'Module', isModule: true },
          },
        ] as any
      }
      return [
        {
          id: 't-in-sp',
          title: 'Login API',
          taskKey: 'SCR-2',
          statusId: 'st-todo',
          sprintId: params?.sprintId || 'sp-1',
          moduleId: 'mod-1',
          type: { id: 'wt-task', name: 'Task', isModule: false },
        },
        {
          id: 't-other',
          title: 'Other Task',
          taskKey: 'SCR-3',
          statusId: 'st-todo',
          sprintId: params?.sprintId || 'sp-1',
          moduleId: null,
          type: { id: 'wt-task', name: 'Task', isModule: false },
        },
      ] as any
    })

    const { result } = renderHook(() => useKanbanBoard('SCR'))

    await waitFor(() => {
      expect(result.current.modules).toHaveLength(1)
      expect(result.current.executionTasks).toHaveLength(2)
    })

    expect(result.current.modules[0].id).toBe('mod-1')

    // Lọc theo moduleId phải hoạt động ngay trên Scrum Board
    act(() => {
      result.current.setFilters({ moduleId: 'mod-1' })
    })
    expect(result.current.filteredTasks).toHaveLength(1)
    expect(result.current.filteredTasks[0].id).toBe('t-in-sp')

    // Đổi Sprint không được gọi lại getProjectById (không reload thừa metadata)
    const initialProjectCalls = vi.mocked(projectService.getProjectById).mock.calls.length
    act(() => {
      result.current.setSelectedSprintId('sp-2')
    })
    await waitFor(() => {
      expect(taskService.getProjectTasks).toHaveBeenCalledWith('SCR', { sprintId: 'sp-2' })
    })
    expect(projectService.getProjectById).toHaveBeenCalledTimes(initialProjectCalls)
  })
})
