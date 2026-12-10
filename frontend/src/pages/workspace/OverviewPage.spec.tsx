import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { OverviewPage } from './OverviewPage'
import { workspaceService } from '@/services/workspaceService'
import { taskService } from '@/services/taskService'
import { useAuthStore } from '@/stores/authStore'

vi.mock('@/services/workspaceService', () => ({
  workspaceService: {
    getMyWorkspaces: vi.fn(),
    getOverview: vi.fn(),
    create: vi.fn(),
  },
}))

vi.mock('@/services/taskService', () => ({
  taskService: {
    createProjectTask: vi.fn(),
    moveProjectTask: vi.fn(),
  },
}))

describe('OverviewPage - Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      user: { id: 'u-1', full_name: 'Minh Nguyen', email: 'minh@tasko.vn' } as any,
    })

    vi.mocked(workspaceService.getMyWorkspaces).mockResolvedValue([
      { id: 'ws-1', name: 'Team Alpha', slug: 'team-alpha' },
    ] as any)

    vi.mocked(workspaceService.getOverview).mockResolvedValue({
      workspace: { id: 'ws-1', name: 'Team Alpha', slug: 'team-alpha' },
      stats: {
        activeProjects: {
          count: 2,
          scrumCount: 1,
          scrumbanCount: 1,
          kanbanCount: 0,
          detail: '1 Scrum · 1 Scrumban',
          methodLabel: '5 công việc',
        },
        tasksToday: {
          count: 2,
          dueTodayCount: 1,
          highPriorityCount: 1,
          overdueCount: 0,
        },
        sprintProgress: {
          sprintName: 'Sprint 3',
          percent: 50,
          currentPoints: 5,
          totalPoints: 10,
          completedTasks: 1,
          totalTasks: 2,
          daysLeft: 4,
          hasActiveSprint: true,
          activeSprintCount: 2,
        },
        workspaceMembers: {
          count: 1,
          avatars: [{ id: 'u-1', name: 'Minh Nguyen', initials: 'MI', bg: 'bg-indigo-600' }],
        },
      },
      projects: [
        {
          id: 'p-1',
          code: 'TC',
          sprint: 'Sprint 3',
          statusTag: 'Scrum',
          statusColor: 'indigo',
          title: 'Tasko Core',
          description: '',
          progress: 50,
          tasksCount: 2,
          doneCount: 1,
          bugsCount: 0,
          lead: { name: 'Minh Nguyen', initials: 'MI', bg: 'bg-indigo-600' },
          boardRoute: '/team-alpha/TC/board',
        },
      ],
      myTasks: [
        {
          id: 'task-today',
          key: 'TC-1',
          title: 'Hoàn thiện trang Tổng quan',
          project: 'Tasko Core',
          projectId: 'p-1',
          boardRoute: '/team-alpha/TC/board?taskId=task-today',
          doneStatusId: 'st-done',
          todoStatusId: 'st-todo',
          priority: 'high',
          dueTime: 'Hôm nay',
          assignee: { name: 'Minh Nguyen', initials: 'MI', bg: 'bg-indigo-600' },
          completed: false,
          category: 'today',
        },
        {
          id: 'task-upcoming',
          key: 'TC-2',
          title: 'Tối ưu truy vấn báo cáo',
          project: 'Tasko Core',
          projectId: 'p-1',
          boardRoute: '/team-alpha/TC/board?taskId=task-upcoming',
          doneStatusId: 'st-done',
          todoStatusId: 'st-todo',
          priority: 'medium',
          dueTime: 'Chưa đặt hạn',
          assignee: { name: 'Minh Nguyen', initials: 'MI', bg: 'bg-indigo-600' },
          completed: false,
          category: 'upcoming',
        },
      ],
      velocity: [
        { day: 'T2', tasks: 1 },
        { day: 'T3', tasks: 0 },
        { day: 'T4', tasks: 2, isPeak: true },
        { day: 'T5', tasks: 1 },
        { day: 'H.nay', tasks: 1, isToday: true },
      ],
      teamMembers: [
        {
          id: 'u-1',
          name: 'Minh Nguyen',
          email: 'minh@tasko.vn',
          role: 'Chủ sở hữu',
          initials: 'MI',
          bg: 'bg-indigo-600',
        },
      ],
    })
  })

  it('tải toàn bộ Overview trong 1 API getOverview, phân tách tab Hôm nay & Sắp tới và hiển thị đúng Scrumban', async () => {
    render(
      <MemoryRouter initialEntries={['/team-alpha/overview']}>
        <Routes>
          <Route path="/:workspaceSlug/overview" element={<OverviewPage />} />
        </Routes>
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(workspaceService.getOverview).toHaveBeenCalledTimes(1)
      expect(screen.getAllByText('Tasko Core').length).toBeGreaterThan(0)
      expect(screen.getByText('Hoàn thiện trang Tổng quan')).toBeInTheDocument()
      expect(screen.getAllByText('Minh Nguyen').length).toBeGreaterThan(0)
      expect(screen.getByText(/Tiến độ Sprint 3 \(\+1\)/i)).toBeInTheDocument()
      expect(screen.getByText('1 Scrum · 1 Scrumban')).toBeInTheDocument()
      expect(screen.getByText('1 hạn hôm nay')).toBeInTheDocument()
    })

    // Task chưa đặt hạn nằm riêng ở tab Sắp tới, không bị trộn vào Hôm nay
    expect(screen.queryByText('Tối ưu truy vấn báo cáo')).not.toBeInTheDocument()
    fireEvent.click(screen.getByRole('button', { name: /Sắp tới \(1\)/i }))
    expect(screen.getByText('Tối ưu truy vấn báo cáo')).toBeInTheDocument()

    expect(screen.queryByText(/Hoạt động gần đây/i)).not.toBeInTheDocument()
  })
})
