import { describe, it, expect, vi, beforeEach } from 'vitest'
import { useAuthStore } from '@/stores/authStore'

const listeners = new Map<string, Set<(...args: any[]) => void>>()
const mockSocket = {
  connected: true,
  auth: {} as Record<string, any>,
  on: vi.fn((event: string, cb: (...args: any[]) => void) => {
    const set = listeners.get(event) ?? new Set()
    set.add(cb)
    listeners.set(event, set)
  }),
  off: vi.fn((event: string, cb: (...args: any[]) => void) => {
    listeners.get(event)?.delete(cb)
  }),
  emit: vi.fn((_event: string, _payload?: any, ack?: (res: any) => void) => {
    if (typeof ack === 'function') {
      ack({ ok: true, projectId: '11111111-1111-4111-8111-111111111111' })
    }
  }),
  connect: vi.fn(() => {
    mockSocket.connected = true
  }),
  disconnect: vi.fn(() => {
    mockSocket.connected = false
  }),
}

vi.mock('socket.io-client', () => ({
  io: vi.fn(() => mockSocket),
}))

import { subscribeProjectRealtime } from './socket'

function emitServerEvent(event: string, payload: any) {
  listeners.get(event)?.forEach((cb) => cb(payload))
}

describe('socket.ts - Realtime Project Filtering & Token Refresh', () => {
  beforeEach(() => {
    vi.clearAllMocks()
    listeners.clear()
    mockSocket.connected = true
    useAuthStore.setState({
      user: { id: 'user-1', full_name: 'Tester', email: 't@tasko.vn' } as any,
      accessToken: 'token-v1',
      isAuthenticated: true,
    })
  })

  it('lọc đúng sự kiện theo projectId (UUID) và bỏ qua sự kiện từ dự án khác', () => {
    const onTaskChange = vi.fn()
    const targetProjectUuid = '11111111-1111-4111-8111-111111111111'
    const otherProjectUuid = '22222222-2222-4222-8222-222222222222'

    const unsubscribe = subscribeProjectRealtime(targetProjectUuid, { onTaskChange })

    // Sự kiện của dự án khác -> bị chặn
    emitServerEvent('task:updated', { projectId: otherProjectUuid, taskId: 't-other' })
    expect(onTaskChange).not.toHaveBeenCalled()

    // Sự kiện đúng dự án -> được chuyển tiếp
    emitServerEvent('task:updated', { projectId: targetProjectUuid, taskId: 't-match' })
    expect(onTaskChange).toHaveBeenCalledTimes(1)
    expect(onTaskChange).toHaveBeenCalledWith({
      projectId: targetProjectUuid,
      taskId: 't-match',
    })

    unsubscribe()
  })

  it('tự động ánh xạ projectKey -> UUID qua ack của project:join để lọc sự kiện chéo dự án', () => {
    const onTaskChange = vi.fn()
    const unsubscribe = subscribeProjectRealtime('TASKO', { onTaskChange })

    // Ack mock trả về projectId = 11111111-1111-4111-8111-111111111111
    emitServerEvent('task:created', {
      projectId: '99999999-9999-4999-8999-999999999999',
      taskId: 't-foreign',
    })
    expect(onTaskChange).not.toHaveBeenCalled()

    emitServerEvent('task:created', {
      projectId: '11111111-1111-4111-8111-111111111111',
      taskId: 't-valid',
    })
    expect(onTaskChange).toHaveBeenCalledTimes(1)

    unsubscribe()
  })
})
