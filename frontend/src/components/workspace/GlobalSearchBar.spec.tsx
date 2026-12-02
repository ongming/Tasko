import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { GlobalSearchBar } from './GlobalSearchBar'
import { workspaceService } from '@/services/workspaceService'

const mockNavigate = vi.fn()
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual<typeof import('react-router-dom')>('react-router-dom')
  return {
    ...actual,
    useNavigate: () => mockNavigate,
  }
})

vi.mock('@/services/workspaceService', () => ({
  workspaceService: {
    searchGlobal: vi.fn(),
  },
}))

describe('GlobalSearchBar - Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(workspaceService.searchGlobal).mockResolvedValue({
      tasks: [
        {
          id: 'task-1',
          taskKey: 'DADDK-1',
          title: 'Thiết kế API tìm kiếm',
          projectKey: 'DADDK',
          projectName: 'Dự án Đa dụng',
          workspaceSlug: 'hay-lam-nha',
          workspaceName: 'hay lắm nha',
          status: { name: 'Đang làm', category: 'IN_PROGRESS', color: '#4f46e5' },
          type: { name: 'Task', icon: 'CheckSquare', color: '#3b82f6' },
        },
      ],
      projects: [
        {
          id: 'proj-1',
          key: 'DADDK',
          name: 'Dự án Đa dụng',
          color: 'bg-indigo-600',
          workspaceSlug: 'hay-lam-nha',
          workspaceName: 'hay lắm nha',
        },
      ],
      members: [
        {
          userId: 'user-1',
          fullName: 'Nguyễn Minh',
          email: 'minh@example.com',
          avatarUrl: null,
          role: 'OWNER',
          workspaceSlug: 'hay-lam-nha',
          workspaceName: 'hay lắm nha',
        },
      ],
    })
  })

  it('hỗ trợ phím tắt Ctrl+K, tìm trên tất cả workspace kể cả từ /workspace/overview và điều hướng đúng', async () => {
    render(
      <MemoryRouter initialEntries={['/workspace/overview']}>
        <Routes>
          <Route path="/workspace/overview" element={<GlobalSearchBar />} />
        </Routes>
      </MemoryRouter>,
    )

    const input = screen.getByLabelText('Tìm kiếm toàn hệ thống') as HTMLInputElement

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true })
    expect(document.activeElement).toBe(input)

    fireEvent.change(input, { target: { value: 'DADDK' } })

    await waitFor(
      () => {
        expect(workspaceService.searchGlobal).toHaveBeenCalledWith('DADDK')
      },
      { timeout: 1500 },
    )

    await waitFor(() => {
      expect(screen.getByText('Công việc')).toBeInTheDocument()
      expect(screen.getByText('Thiết kế API tìm kiếm')).toBeInTheDocument()
      expect(screen.getByText('Dự án')).toBeInTheDocument()
      expect(screen.getByText('Dự án Đa dụng')).toBeInTheDocument()
      expect(screen.getByText('Thành viên')).toBeInTheDocument()
      expect(screen.getByText('Nguyễn Minh')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByText('Thiết kế API tìm kiếm'))
    expect(mockNavigate).toHaveBeenCalledWith('/hay-lam-nha/DADDK/board?taskId=task-1')
  })
})
