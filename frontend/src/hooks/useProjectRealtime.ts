import { useEffect, useRef } from 'react'
import { useAuthStore } from '@/stores/authStore'
import {
  subscribeProjectRealtime,
  type ProjectRealtimeEventPayload,
} from '@/lib/socket'

export interface UseProjectRealtimeOptions {
  onTaskChange?: (payload: ProjectRealtimeEventPayload) => void
  onSprintChange?: (payload: ProjectRealtimeEventPayload) => void
  onCommentChange?: (payload: ProjectRealtimeEventPayload) => void
  onAttachmentChange?: (payload: ProjectRealtimeEventPayload) => void
  ignoreSelf?: boolean
  /**
   * Gộp các sự kiện liên tiếp cùng kênh trong khoảng thời gian ngắn (ms)
   * để tránh bão refetch khi AI Confirm hoặc bulk operation tạo nhiều task cùng lúc.
   */
  debounceMs?: number
}

type ChannelKey = 'task' | 'sprint' | 'comment' | 'attachment'

export function useProjectRealtime(
  projectIdOrKey: string | undefined | null,
  options: UseProjectRealtimeOptions,
) {
  const currentUserId = useAuthStore((s) => s.user?.id)
  const accessToken = useAuthStore((s) => s.accessToken)
  const optionsRef = useRef(options)
  optionsRef.current = options

  useEffect(() => {
    if (!projectIdOrKey || !accessToken) return

    const timers = new Map<ChannelKey, ReturnType<typeof setTimeout>>()

    const shouldHandle = (payload: ProjectRealtimeEventPayload) => {
      if (
        optionsRef.current.ignoreSelf === true &&
        currentUserId &&
        payload?.actorId === currentUserId
      ) {
        return false
      }
      return true
    }

    const dispatchChannel = (
      channel: ChannelKey,
      payload: ProjectRealtimeEventPayload,
      cb?: (payload: ProjectRealtimeEventPayload) => void,
    ) => {
      if (!cb || !shouldHandle(payload)) return
      const delay = optionsRef.current.debounceMs ?? 0
      if (delay <= 0) {
        cb(payload)
        return
      }
      const existing = timers.get(channel)
      if (existing) clearTimeout(existing)
      timers.set(
        channel,
        setTimeout(() => {
          timers.delete(channel)
          cb(payload)
        }, delay),
      )
    }

    const unsubscribe = subscribeProjectRealtime(projectIdOrKey, {
      onTaskChange: (payload) =>
        dispatchChannel('task', payload, optionsRef.current.onTaskChange),
      onSprintChange: (payload) =>
        dispatchChannel('sprint', payload, optionsRef.current.onSprintChange),
      onCommentChange: (payload) =>
        dispatchChannel('comment', payload, optionsRef.current.onCommentChange),
      onAttachmentChange: (payload) =>
        dispatchChannel('attachment', payload, optionsRef.current.onAttachmentChange),
    })

    return () => {
      timers.forEach((timer) => clearTimeout(timer))
      timers.clear()
      unsubscribe()
    }
  }, [projectIdOrKey, accessToken, currentUserId])
}
