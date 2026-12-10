import { renderHook } from '@testing-library/react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useProjectRealtime } from './useProjectRealtime'
import { useAuthStore } from '@/stores/authStore'
import * as socketModule from '@/lib/socket'

vi.mock('@/lib/socket', () => ({
  subscribeProjectRealtime: vi.fn(),
}))

describe('useProjectRealtime', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    useAuthStore.setState({
      user: { id: 'user-self', full_name: 'Self User', email: 'self@tasko.vn' } as any,
      accessToken: 'jwt-token-123',
      isAuthenticated: true,
    })
  })

  it('bỏ qua event do chính mình tạo và kích hoạt callback khi người khác cập nhật', () => {
    let capturedHandlers: socketModule.ProjectRealtimeHandlers = {}
    const unsubscribeMock = vi.fn()

    vi.mocked(socketModule.subscribeProjectRealtime).mockImplementation((_id, handlers) => {
      capturedHandlers = handlers
      return unsubscribeMock
    })

    const onTaskChange = vi.fn()
    const onSprintChange = vi.fn()
    const onCommentChange = vi.fn()

    const { unmount } = renderHook(() =>
      useProjectRealtime('proj-1', {
        onTaskChange,
        onSprintChange,
        onCommentChange,
      }),
    )

    expect(socketModule.subscribeProjectRealtime).toHaveBeenCalledWith('proj-1', expect.any(Object))

    // Mặc định đồng bộ cả khi cùng user mở 2 tab (actorId === user-self)
    capturedHandlers.onTaskChange?.({ projectId: 'proj-1', actorId: 'user-self' })
    expect(onTaskChange).toHaveBeenCalledTimes(1)

    // Sự kiện do user khác gây ra -> kích hoạt callback
    capturedHandlers.onTaskChange?.({ projectId: 'proj-1', actorId: 'user-other' })
    capturedHandlers.onSprintChange?.({ projectId: 'proj-1', actorId: 'user-other' })
    capturedHandlers.onCommentChange?.({ projectId: 'proj-1', taskId: 't-1', actorId: 'user-other' })

    expect(onTaskChange).toHaveBeenCalledTimes(2)
    expect(onSprintChange).toHaveBeenCalledTimes(1)
    expect(onCommentChange).toHaveBeenCalledTimes(1)

    unmount()
    expect(unsubscribeMock).toHaveBeenCalledTimes(1)
  })

  it('gom (debounce) chuỗi sự kiện dồn dập thành 1 lần gọi callback khi cấu hình debounceMs', () => {
    vi.useFakeTimers()
    try {
      let capturedHandlers: socketModule.ProjectRealtimeHandlers = {}
      const unsubscribeMock = vi.fn()

      vi.mocked(socketModule.subscribeProjectRealtime).mockImplementation((_id, handlers) => {
        capturedHandlers = handlers
        return unsubscribeMock
      })

      const onTaskChange = vi.fn()
      const { unmount } = renderHook(() =>
        useProjectRealtime('proj-1', {
          debounceMs: 250,
          onTaskChange,
        }),
      )

      for (let i = 0; i < 6; i += 1) {
        capturedHandlers.onTaskChange?.({ projectId: 'proj-1', taskId: `t-${i}`, actorId: 'user-other' })
      }
      expect(onTaskChange).not.toHaveBeenCalled()

      vi.advanceTimersByTime(250)
      expect(onTaskChange).toHaveBeenCalledTimes(1)

      unmount()
      expect(unsubscribeMock).toHaveBeenCalledTimes(1)
    } finally {
      vi.useRealTimers()
    }
  })
})
