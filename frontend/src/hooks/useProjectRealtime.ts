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
}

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

    const shouldHandle = (payload: ProjectRealtimeEventPayload) => {
      if (optionsRef.current.ignoreSelf === true && currentUserId && payload?.actorId === currentUserId) {
        return false
      }
      return true
    }

    return subscribeProjectRealtime(projectIdOrKey, {
      onTaskChange: (payload) => {
        if (shouldHandle(payload)) optionsRef.current.onTaskChange?.(payload)
      },
      onSprintChange: (payload) => {
        if (shouldHandle(payload)) optionsRef.current.onSprintChange?.(payload)
      },
      onCommentChange: (payload) => {
        if (shouldHandle(payload)) optionsRef.current.onCommentChange?.(payload)
      },
      onAttachmentChange: (payload) => {
        if (shouldHandle(payload)) optionsRef.current.onAttachmentChange?.(payload)
      },
    })
  }, [projectIdOrKey, accessToken, currentUserId])
}
