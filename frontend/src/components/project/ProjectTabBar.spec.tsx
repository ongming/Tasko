import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, it, expect } from 'vitest'
import { ProjectTabBar } from './ProjectTabBar'
import type { Project } from '@/types/workspace'

const renderTabBar = (project: Project) => {
  const client = new QueryClient()
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/ws-a/TASKO/board']}>
        <Routes>
          <Route
            path="/:workspaceSlug/:projectKey/*"
            element={<ProjectTabBar project={project} />}
          />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

describe('ProjectTabBar - RBAC visibility', () => {
  it('ẩn nút Cài đặt và nút Thêm chế độ xem đối với MEMBER', () => {
    renderTabBar({
      id: 'proj-1',
      name: 'Tasko',
      key: 'TASKO',
      color: 'bg-indigo-600',
      currentUserRole: 'MEMBER',
      currentUserPermissions: ['TASK_WRITE', 'COLLAB_AND_AI_USE', 'PROJECT_VIEW_ONLY'],
    })

    expect(screen.getByText('Bảng')).toBeInTheDocument()
    expect(screen.queryByText('Cài đặt')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Thêm chế độ xem' })).not.toBeInTheDocument()
  })

  it('hiển thị nút Cài đặt và nút Thêm chế độ xem đối với OWNER', () => {
    renderTabBar({
      id: 'proj-1',
      name: 'Tasko',
      key: 'TASKO',
      color: 'bg-indigo-600',
      currentUserRole: 'OWNER',
      currentUserPermissions: ['PROJECT_CONFIGURE', 'PROJECT_VIEW_ONLY'],
    })

    expect(screen.getByText('Cài đặt')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Thêm chế độ xem' })).toBeInTheDocument()
  })
})

describe('ProjectTabBar - Methodology visibility', () => {
  it('ẩn tab Backlog đối với dự án KANBAN ngay cả khi settings.views chứa backlog', () => {
    renderTabBar({
      id: 'proj-1',
      name: 'Tasko',
      key: 'TASKO',
      color: 'bg-indigo-600',
      methodology: 'KANBAN',
      settings: { method_id: 'scrum', views: ['control', 'board', 'backlog'] },
      currentUserRole: 'OWNER',
      currentUserPermissions: ['PROJECT_CONFIGURE', 'PROJECT_VIEW_ONLY'],
    })

    expect(screen.getByText('Bảng')).toBeInTheDocument()
    expect(screen.queryByText('Backlog')).not.toBeInTheDocument()
  })

  it('hiển thị tab Backlog đối với dự án SCRUM và SCRUMBAN', () => {
    const { unmount } = renderTabBar({
      id: 'proj-2',
      name: 'Scrum Project',
      key: 'SCRM',
      color: 'bg-indigo-600',
      methodology: 'SCRUM',
      currentUserRole: 'MEMBER',
      currentUserPermissions: ['PROJECT_VIEW_ONLY'],
    })
    expect(screen.getByText('Backlog')).toBeInTheDocument()
    unmount()

    renderTabBar({
      id: 'proj-3',
      name: 'Scrumban Project',
      key: 'SCBN',
      color: 'bg-indigo-600',
      methodology: 'SCRUMBAN',
      currentUserRole: 'MEMBER',
      currentUserPermissions: ['PROJECT_VIEW_ONLY'],
    })
    expect(screen.getByText('Backlog')).toBeInTheDocument()
  })
})
