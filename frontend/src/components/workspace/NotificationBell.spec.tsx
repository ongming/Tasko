import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { NotificationBell } from './NotificationBell'
import { notificationService } from '@/services/notificationService'

vi.mock('@/services/notificationService', () => ({
  notificationService: {
    getNotifications: vi.fn(),
    markAsRead: vi.fn().mockResolvedValue({}),
    markAllAsRead: vi.fn().mockResolvedValue({ success: true }),
    checkDueSoon: vi.fn(),
  },
}))

describe('NotificationBell - Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(notificationService.getNotifications).mockResolvedValue({
      unreadCount: 1,
      items: [
        {
          id: 'n-1',
          userId: 'u-1',
          type: 'DUE_SOON',
          title: 'Sắp hết hạn: DADDK-1',
          message: 'Công việc "tassk1" sẽ đến hạn vào ngày mai.',
          isRead: false,
          createdAt: new Date().toISOString(),
          data: { workspaceSlug: 'ws', projectKey: 'DADDK', taskId: 't-1' },
        },
        {
          id: 'n-2',
          userId: 'u-1',
          type: 'ASSIGNED',
          title: 'Được giao việc: DADDK-2',
          message: 'Bạn vừa được giao công việc mới.',
          isRead: true,
          createdAt: new Date().toISOString(),
        },
      ],
    })
  })

  it('hiển thị badge số chưa đọc, mở popup và đánh dấu tất cả đã đọc', async () => {
    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    )

    await waitFor(() => {
      expect(screen.getByText('1')).toBeInTheDocument()
    })

    fireEvent.click(screen.getByRole('button', { name: 'Xem thông báo' }))

    await waitFor(() => {
      expect(screen.getByText('Sắp hết hạn: DADDK-1')).toBeInTheDocument()
      expect(screen.getByText('Được giao việc: DADDK-2')).toBeInTheDocument()
    })

    // Lọc tab Chưa đọc
    fireEvent.click(screen.getByRole('button', { name: /Chưa đọc/i }))
    expect(screen.getByText('Sắp hết hạn: DADDK-1')).toBeInTheDocument()
    expect(screen.queryByText('Được giao việc: DADDK-2')).not.toBeInTheDocument()

    // Đọc tất cả
    fireEvent.click(screen.getByRole('button', { name: /Đọc tất cả/i }))
    await waitFor(() => {
      expect(notificationService.markAllAsRead).toHaveBeenCalled()
    })
  })

  it('nút Kiểm tra hạn gọi checkDueSoon(true) và hiển thị kết quả gửi email', async () => {
    vi.mocked(notificationService.checkDueSoon).mockResolvedValue({
      checkedCount: 2,
      notifiedCount: 1,
      emailedUsers: 1,
      failedEmails: 0,
      errors: [],
    })

    render(
      <MemoryRouter>
        <NotificationBell />
      </MemoryRouter>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Xem thông báo' }))
    const checkBtn = await screen.findByRole('button', { name: /Kiểm tra hạn/i })
    fireEvent.click(checkBtn)

    await waitFor(() => {
      expect(notificationService.checkDueSoon).toHaveBeenCalledWith(true)
      expect(screen.getByText(/Đã kiểm tra 2 việc, gửi 1 email nhắc hạn/i)).toBeInTheDocument()
    })
  })

  describe('Pagination (Xem thêm & meta.unreadCount)', () => {
    it('hiển thị nút Xem thêm khi còn trang tiếp theo và nối dữ liệu khi bấm', async () => {
      vi.mocked(notificationService.getNotifications).mockImplementation(async (arg?: any) => {
        const reqPage = typeof arg === 'object' && arg?.page ? arg.page : 1
        if (reqPage === 1) {
          return {
            unreadCount: 5,
            items: [
              {
                id: 'n-1',
                userId: 'u-1',
                type: 'ASSIGNED',
                title: 'Thông báo trang 1',
                message: 'Nội dung 1',
                isRead: false,
                createdAt: new Date().toISOString(),
              },
            ],
            meta: { total: 2, page: 1, limit: 1, totalPages: 2, unreadCount: 5 },
          } as any
        }
        return {
          unreadCount: 5,
          items: [
            {
              id: 'n-2',
              userId: 'u-1',
              type: 'COMMENTED',
              title: 'Thông báo trang 2',
              message: 'Nội dung 2',
              isRead: true,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { total: 2, page: 2, limit: 1, totalPages: 2, unreadCount: 5 },
        } as any
      })

      render(
        <MemoryRouter>
          <NotificationBell />
        </MemoryRouter>,
      )

      await waitFor(() => {
        expect(screen.getByText('5')).toBeInTheDocument()
      })

      fireEvent.click(screen.getByRole('button', { name: 'Xem thông báo' }))

      await waitFor(() => {
        expect(screen.getByText('Thông báo trang 1')).toBeInTheDocument()
      })

      const loadMoreBtn = await screen.findByRole('button', { name: /Xem thêm/i })
      fireEvent.click(loadMoreBtn)

      await waitFor(() => {
        expect(screen.getByText('Thông báo trang 2')).toBeInTheDocument()
      })
      expect(screen.getByText('Thông báo trang 1')).toBeInTheDocument()
    })

    it('không ghi đè mất các trang đã Xem thêm khi đóng/mở lại chuông (refresh-head)', async () => {
      let page1Calls = 0
      vi.mocked(notificationService.getNotifications).mockImplementation(async (arg?: any) => {
        const reqPage = typeof arg === 'object' && arg?.page ? arg.page : 1
        if (reqPage === 1) {
          page1Calls += 1
          return {
            unreadCount: page1Calls >= 3 ? 6 : 5,
            items:
              page1Calls >= 3
                ? [
                    {
                      id: 'n-0',
                      userId: 'u-1',
                      type: 'DUE_SOON',
                      title: 'Thông báo mới nhất',
                      message: 'Mới đẩy lên đầu',
                      isRead: false,
                      createdAt: new Date().toISOString(),
                    },
                    {
                      id: 'n-1',
                      userId: 'u-1',
                      type: 'ASSIGNED',
                      title: 'Thông báo trang 1',
                      message: 'Nội dung 1',
                      isRead: false,
                      createdAt: new Date().toISOString(),
                    },
                  ]
                : [
                    {
                      id: 'n-1',
                      userId: 'u-1',
                      type: 'ASSIGNED',
                      title: 'Thông báo trang 1',
                      message: 'Nội dung 1',
                      isRead: false,
                      createdAt: new Date().toISOString(),
                    },
                  ],
            meta: { total: 2, page: 1, limit: 1, totalPages: 2, unreadCount: 5 },
          } as any
        }
        return {
          unreadCount: 5,
          items: [
            {
              id: 'n-2',
              userId: 'u-1',
              type: 'COMMENTED',
              title: 'Thông báo trang 2',
              message: 'Nội dung 2',
              isRead: true,
              createdAt: new Date().toISOString(),
            },
          ],
          meta: { total: 2, page: 2, limit: 1, totalPages: 2, unreadCount: 5 },
        } as any
      })

      render(
        <MemoryRouter>
          <NotificationBell />
        </MemoryRouter>,
      )

      const bellBtn = screen.getByRole('button', { name: 'Xem thông báo' })
      fireEvent.click(bellBtn)
      await screen.findByText('Thông báo trang 1')

      // Tải thêm trang 2
      fireEvent.click(await screen.findByRole('button', { name: /Xem thêm/i }))
      await screen.findByText('Thông báo trang 2')

      // Đóng rồi mở lại (kích hoạt refresh-head giống polling ngầm)
      fireEvent.click(bellBtn)
      fireEvent.click(bellBtn)

      await waitFor(() => {
        expect(screen.getByText('Thông báo mới nhất')).toBeInTheDocument()
      })
      // Trang 2 vẫn được giữ nguyên, không bị ghi đè mất
      expect(screen.getByText('Thông báo trang 1')).toBeInTheDocument()
      expect(screen.getByText('Thông báo trang 2')).toBeInTheDocument()
    })
  })
})
