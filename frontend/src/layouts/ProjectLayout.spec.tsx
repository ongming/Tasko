import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { ProjectLayout } from './ProjectLayout'
import { projectService } from '@/services/projectService'
import { WorkspaceSidebar } from '@/components/workspace/WorkspaceSidebar'
import { workspaceService } from '@/services/workspaceService'

vi.mock('@/services/projectService', () => ({
  projectService: {
    getProjectById: vi.fn(),
    getProjects: vi.fn().mockResolvedValue([]),
    getStarredProjects: vi.fn(),
    toggleStarProject: vi.fn(),
  },
}))

vi.mock('@/services/workspaceService', () => ({
  workspaceService: {
    getMyWorkspaces: vi.fn().mockResolvedValue([
      { id: 'ws-1', name: 'Workspace A', slug: 'ws-a', role: 'OWNER' },
    ]),
    create: vi.fn(),
  },
}))

vi.mock('@/stores/authStore', () => ({
  useAuthStore: () => ({
    user: { id: 'user-1', fullName: 'Minh Nguyen', email: 'minh@example.com' },
  }),
}))

vi.mock('@/components/project/ProjectTabBar', () => ({
  default: () => <div data-testid="project-tab-bar" />,
}))

vi.mock('@/components/project/ProjectMembersModal', () => ({
  ProjectMembersModal: () => null,
}))

vi.mock('@/components/workspace/CreateWorkspaceModal', () => ({
  default: () => null,
}))

describe('Starred Projects Sync (ProjectLayout & WorkspaceSidebar)', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(projectService.getProjectById).mockResolvedValue({
      id: 'proj-1',
      name: 'Dự án Tasko',
      key: 'TASKO',
      color: 'bg-indigo-600',
      workspaceId: 'ws-1',
      ownerId: 'user-1',
    } as any)
    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Workspace A', slug: 'ws-a', role: 'OWNER' } as any,
    ])
    vi.mocked(projectService.getProjects).mockResolvedValue([])
  })

  it('bật/tắt sao ở ProjectLayout gọi API và đồng bộ sang popup Đã đánh dấu sao của WorkspaceSidebar', async () => {
    let starred = false
    vi.mocked(projectService.getStarredProjects).mockImplementation(async () =>
      starred
        ? [
            {
              id: 'proj-1',
              key: 'TASKO',
              name: 'Dự án Tasko',
              color: 'bg-indigo-600',
              workspaceSlug: 'ws-a',
              workspaceName: 'Workspace A',
              starredAt: new Date().toISOString(),
            },
          ]
        : [],
    )
    vi.mocked(projectService.toggleStarProject).mockImplementation(async () => {
      starred = !starred
      return { projectId: 'proj-1', starred }
    })

    const queryClient = new QueryClient({
      defaultOptions: { queries: { retry: false } },
    })

    render(
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={['/ws-a/TASKO/board']}>
          <Routes>
            <Route
              path="/:workspaceSlug/:projectKey/*"
              element={
                <>
                  <WorkspaceSidebar />
                  <ProjectLayout />
                </>
              }
            />
          </Routes>
        </MemoryRouter>
      </QueryClientProvider>,
    )

    const starButton = await screen.findByRole('button', {
      name: 'Đánh dấu dự án yêu thích',
    })
    await waitFor(() => {
      expect(starButton).not.toBeDisabled()
    })
    fireEvent.click(starButton)

    await waitFor(() => {
      expect(projectService.toggleStarProject).toHaveBeenCalledWith('proj-1')
    })

    // Mở popup "Đã đánh dấu sao" trên WorkspaceSidebar
    fireEvent.click(screen.getByRole('button', { name: /Đã đánh dấu sao/i }))

    await waitFor(() => {
      expect(screen.getByText('TASKO • Workspace A')).toBeInTheDocument()
    })

    // Bỏ sao trực tiếp trong popup và kiểm tra gọi lại API
    const unstarBtn = screen.getByTitle('Bỏ đánh dấu sao')
    fireEvent.click(unstarBtn)

    await waitFor(() => {
      expect(projectService.toggleStarProject).toHaveBeenCalledTimes(2)
      expect(screen.queryByText('TASKO • Workspace A')).not.toBeInTheDocument()
    })
  })
})
