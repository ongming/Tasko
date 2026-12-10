import { io, type Socket } from 'socket.io-client'
import { useAuthStore } from '@/stores/authStore'
import { getActiveWorkspaceSlugFromUrl } from '@/lib/api'
import type { NotificationItem } from '@/types/notification'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1'
const SOCKET_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '')
const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

let socketInstance: Socket | null = null
let authSubscribed = false
let lastConnectedToken: string | null = null
const joinedProjectCounts = new Map<string, number>()
const resolvedProjectUuidMap = new Map<string, string>()

function isUuid(value: string): boolean {
  return UUID_REGEX.test(value)
}

function emitJoinProject(socket: Socket, projectIdOrKey: string) {
  const workspaceSlug = getActiveWorkspaceSlugFromUrl()
  socket.emit(
    'project:join',
    {
      projectId: projectIdOrKey,
      ...(workspaceSlug ? { workspaceSlug } : {}),
    },
    (ack?: { ok?: boolean; projectId?: string }) => {
      if (ack?.ok && ack.projectId) {
        resolvedProjectUuidMap.set(projectIdOrKey, ack.projectId)
      }
    },
  )
}

function ensureAuthSubscription() {
  if (authSubscribed || typeof window === 'undefined') return
  authSubscribed = true

  useAuthStore.subscribe((state, prevState) => {
    const userChanged = state.user?.id !== prevState.user?.id
    const tokenChanged = state.accessToken !== prevState.accessToken
    if (
      !tokenChanged &&
      state.isAuthenticated === prevState.isAuthenticated &&
      !userChanged
    ) {
      return
    }
    if (!state.isAuthenticated || userChanged) {
      joinedProjectCounts.clear()
      resolvedProjectUuidMap.clear()
      lastConnectedToken = null
    }
    if (!socketInstance) return

    if (state.accessToken && state.isAuthenticated) {
      const needsReauth =
        socketInstance.connected &&
        lastConnectedToken !== null &&
        lastConnectedToken !== state.accessToken
      socketInstance.auth = { token: state.accessToken }
      lastConnectedToken = state.accessToken
      if (needsReauth) {
        // Tái kết nối sạch để handshake dùng Access Token mới sau Silent Refresh
        socketInstance.disconnect()
        socketInstance.connect()
      } else if (!socketInstance.connected) {
        socketInstance.connect()
      }
    } else if (socketInstance.connected) {
      socketInstance.disconnect()
    }
  })
}

export function getRealtimeSocket(): Socket | null {
  if (typeof window === 'undefined') return null
  const { accessToken, isAuthenticated } = useAuthStore.getState()
  if (!accessToken || !isAuthenticated) return null

  ensureAuthSubscription()

  if (!socketInstance) {
    lastConnectedToken = accessToken
    socketInstance = io(`${SOCKET_ORIGIN}/realtime`, {
      auth: { token: accessToken },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
    })

    socketInstance.on('connect', () => {
      joinedProjectCounts.forEach((count, key) => {
        if (count > 0 && socketInstance) {
          emitJoinProject(socketInstance, key)
        }
      })
    })
  } else {
    const tokenChanged = lastConnectedToken !== null && lastConnectedToken !== accessToken
    socketInstance.auth = { token: accessToken }
    lastConnectedToken = accessToken
    if (tokenChanged && socketInstance.connected) {
      socketInstance.disconnect()
      socketInstance.connect()
    } else if (!socketInstance.connected) {
      socketInstance.connect()
    }
  }

  return socketInstance
}

export interface ProjectRealtimeEventPayload {
  projectId?: string
  taskId?: string
  sprintId?: string
  commentId?: string
  attachmentId?: string
  action?: string
  actorId?: string
  rebalanced?: boolean
  task?: any
}

export interface ProjectRealtimeHandlers {
  onTaskChange?: (payload: ProjectRealtimeEventPayload) => void
  onSprintChange?: (payload: ProjectRealtimeEventPayload) => void
  onCommentChange?: (payload: ProjectRealtimeEventPayload) => void
  onAttachmentChange?: (payload: ProjectRealtimeEventPayload) => void
}

export function subscribeProjectRealtime(
  projectIdOrKey: string,
  handlers: ProjectRealtimeHandlers,
): () => void {
  const socket = getRealtimeSocket()
  if (!socket || !projectIdOrKey) {
    return () => {}
  }

  if (isUuid(projectIdOrKey)) {
    resolvedProjectUuidMap.set(projectIdOrKey, projectIdOrKey)
  }

  const prevCount = joinedProjectCounts.get(projectIdOrKey) || 0
  joinedProjectCounts.set(projectIdOrKey, prevCount + 1)
  if (prevCount === 0) {
    emitJoinProject(socket, projectIdOrKey)
  }

  // Lọc chặt theo projectId để ngăn sự kiện của dự án khác lọt vào khi người dùng chuyển dự án nhanh
  const matchesProject = (payload: ProjectRealtimeEventPayload): boolean => {
    if (!payload?.projectId) return true
    const expectedUuid = isUuid(projectIdOrKey)
      ? projectIdOrKey
      : resolvedProjectUuidMap.get(projectIdOrKey)
    if (!expectedUuid) return true
    return payload.projectId === expectedUuid
  }

  const handleTask = (payload: ProjectRealtimeEventPayload) => {
    if (matchesProject(payload)) handlers.onTaskChange?.(payload)
  }
  const handleSprint = (payload: ProjectRealtimeEventPayload) => {
    if (matchesProject(payload)) handlers.onSprintChange?.(payload)
  }
  const handleComment = (payload: ProjectRealtimeEventPayload) => {
    if (matchesProject(payload)) handlers.onCommentChange?.(payload)
  }
  const handleAttachment = (payload: ProjectRealtimeEventPayload) => {
    if (matchesProject(payload)) handlers.onAttachmentChange?.(payload)
  }

  socket.on('task:created', handleTask)
  socket.on('task:updated', handleTask)
  socket.on('task:moved', handleTask)
  socket.on('task:deleted', handleTask)
  socket.on('sprint:updated', handleSprint)
  socket.on('comment:updated', handleComment)
  socket.on('attachment:updated', handleAttachment)

  return () => {
    socket.off('task:created', handleTask)
    socket.off('task:updated', handleTask)
    socket.off('task:moved', handleTask)
    socket.off('task:deleted', handleTask)
    socket.off('sprint:updated', handleSprint)
    socket.off('comment:updated', handleComment)
    socket.off('attachment:updated', handleAttachment)

    const current = joinedProjectCounts.get(projectIdOrKey) || 1
    if (current <= 1) {
      joinedProjectCounts.delete(projectIdOrKey)
      const resolvedId = resolvedProjectUuidMap.get(projectIdOrKey)
      resolvedProjectUuidMap.delete(projectIdOrKey)
      const workspaceSlug = getActiveWorkspaceSlugFromUrl()
      socket.emit('project:leave', {
        projectId: resolvedId || projectIdOrKey,
        ...(workspaceSlug ? { workspaceSlug } : {}),
      })
    } else {
      joinedProjectCounts.set(projectIdOrKey, current - 1)
    }
  }
}

export function subscribeUserNotifications(
  onNotification: (notification: NotificationItem) => void,
): () => void {
  const socket = getRealtimeSocket()
  if (!socket) return () => {}

  const handler = (payload: { notification?: NotificationItem }) => {
    if (payload?.notification) {
      onNotification(payload.notification)
    }
  }

  socket.on('notification:new', handler)
  return () => {
    socket.off('notification:new', handler)
  }
}
