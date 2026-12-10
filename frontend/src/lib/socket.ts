import { io, type Socket } from 'socket.io-client'
import { useAuthStore } from '@/stores/authStore'
import { getActiveWorkspaceSlugFromUrl } from '@/lib/api'
import type { NotificationItem } from '@/types/notification'

const API_BASE_URL = import.meta.env.VITE_API_URL || 'http://localhost:3000/api/v1'
const SOCKET_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '')

let socketInstance: Socket | null = null
let authSubscribed = false
const joinedProjectCounts = new Map<string, number>()

function ensureAuthSubscription() {
  if (authSubscribed || typeof window === 'undefined') return
  authSubscribed = true

  useAuthStore.subscribe((state, prevState) => {
    const userChanged = state.user?.id !== prevState.user?.id
    if (
      state.accessToken === prevState.accessToken &&
      state.isAuthenticated === prevState.isAuthenticated &&
      !userChanged
    ) {
      return
    }
    if (!state.isAuthenticated || userChanged) {
      joinedProjectCounts.clear()
    }
    if (!socketInstance) return

    if (state.accessToken && state.isAuthenticated) {
      socketInstance.auth = { token: state.accessToken }
      if (!socketInstance.connected) {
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
    socketInstance = io(`${SOCKET_ORIGIN}/realtime`, {
      auth: { token: accessToken },
      withCredentials: true,
      transports: ['websocket', 'polling'],
      autoConnect: true,
    })

    socketInstance.on('connect', () => {
      const workspaceSlug = getActiveWorkspaceSlugFromUrl()
      joinedProjectCounts.forEach((count, key) => {
        if (count > 0) {
          socketInstance?.emit('project:join', {
            projectId: key,
            ...(workspaceSlug ? { workspaceSlug } : {}),
          })
        }
      })
    })
  } else {
    socketInstance.auth = { token: accessToken }
    if (!socketInstance.connected) {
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

  const prevCount = joinedProjectCounts.get(projectIdOrKey) || 0
  joinedProjectCounts.set(projectIdOrKey, prevCount + 1)
  if (prevCount === 0) {
    const workspaceSlug = getActiveWorkspaceSlugFromUrl()
    socket.emit('project:join', {
      projectId: projectIdOrKey,
      ...(workspaceSlug ? { workspaceSlug } : {}),
    })
  }

  const handleTask = (payload: ProjectRealtimeEventPayload) => handlers.onTaskChange?.(payload)
  const handleSprint = (payload: ProjectRealtimeEventPayload) => handlers.onSprintChange?.(payload)
  const handleComment = (payload: ProjectRealtimeEventPayload) => handlers.onCommentChange?.(payload)
  const handleAttachment = (payload: ProjectRealtimeEventPayload) =>
    handlers.onAttachmentChange?.(payload)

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
      const workspaceSlug = getActiveWorkspaceSlugFromUrl()
      socket.emit('project:leave', {
        projectId: projectIdOrKey,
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
