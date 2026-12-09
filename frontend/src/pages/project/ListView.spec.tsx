import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ListView } from './ListView'
import { taskService } from '@/services/taskService'
import { projectService } from '@/services/projectService'
import { sprintService } from '@/services/sprintService'

vi.mock('@/services/taskService', () => ({
  taskService: {
    getProjectTasks: vi.fn(),
    getProjectTasksPaginated: vi.fn(),
    createProjectTask: vi.fn(),
  },
}))

vi.mock('@/services/projectService', () => ({
  projectService: {
    getProjectById: vi.fn(),
    getProjectStatuses: vi.fn(),
  },
}))

vi.mock('@/services/sprintService', () => ({
  sprintService: {
    getSprints: vi.fn(),
  },
}))

vi.mock('@/hooks/useProjectRealtime', () => ({
  useProjectRealtime: vi.fn(),
}))

describe('ListView - Pagination Bar', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(projectService.getProjectById).mockResolvedValue({
      id: 'proj-1',
      name: 'Tasko',
      key: 'TASKO',
      color: 'bg-indigo-600',
      methodology: 'KANBAN',
      currentUserRole: 'OWNER',
      currentUserPermissions: ['PROJECT_VIEW_ONLY', 'TASK_WRITE'],
    } as any)
    vi.mocked(projectService.getProjectStatuses).mockResolvedValue([
      { id: 'st-1', projectId: 'proj-1', name: 'To Do', category: 'TODO', color: '#94a3b8', position: 0 },
    ] as any)
    vi.mocked(sprintService.getSprints).mockResolvedValue([])
  })

  it('hiển thị thanh phân trang Trang 1 / 2 và chuyển sang Trang 2 khi bấm Sau', async () => {
    vi.mocked((taskService as any).getProjectTasksPaginated)
      .mockResolvedValueOnce({
        data: [
          {
            id: 't-1',
            taskKey: 'TASKO-1',
            title: 'Task Trang 1',
            statusId: 'st-1',
            priority: 'MEDIUM',
            position: 1000,
          },
        ],
        meta: { total: 40, page: 1, limit: 25, totalPages: 2 },
      })
      .mockResolvedValueOnce({
        data: [
          {
            id: 't-26',
            taskKey: 'TASKO-26',
            title: 'Task Trang 2',
            statusId: 'st-1',
            priority: 'HIGH',
            position: 2000,
          },
        ],
        meta: { total: 40, page: 2, limit: 25, totalPages: 2 },
      })

    render(
      <MemoryRouter initialEntries={['/ws/TASKO/list']}>
        <Routes>
          <Route path="/:workspaceSlug/:projectKey/list" element={<ListView />} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('Task Trang 1')).toBeInTheDocument()
      expect(screen.getByText(/Trang 1 \/ 2/i)).toBeInTheDocument()
    })

    const nextBtn = screen.getByRole('button', { name: /Sau/i })
    fireEvent.click(nextBtn)

    await waitFor(() => {
      expect(screen.getByText('Task Trang 2')).toBeInTheDocument()
      expect(screen.getByText(/Trang 2 \/ 2/i)).toBeInTheDocument()
    })
  })
})
