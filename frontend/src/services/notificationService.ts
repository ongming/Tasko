import { api } from '@/lib/api'
import type { PaginatedResponse, PaginationMeta } from '@/types/api'
import type { NotificationItem, NotificationListResponse } from '@/types/notification'

export interface NotificationQueryParams {
  unreadOnly?: boolean
  page?: number
  limit?: number
}

export const notificationService = {
  async getNotifications(
    paramsOrUnreadOnly: boolean | NotificationQueryParams = false,
  ): Promise<NotificationListResponse> {
    const params: NotificationQueryParams =
      typeof paramsOrUnreadOnly === 'boolean'
        ? { unreadOnly: paramsOrUnreadOnly }
        : paramsOrUnreadOnly

    const query = new URLSearchParams()
    if (params.unreadOnly) query.set('unreadOnly', 'true')
    if (params.page !== undefined) query.set('page', String(params.page))
    if (params.limit !== undefined) query.set('limit', String(params.limit))
    const qs = query.toString() ? `?${query.toString()}` : ''

    const res = await api.get<
      | NotificationListResponse
      | PaginatedResponse<NotificationItem, PaginationMeta & { unreadCount?: number }>
    >(`/notifications${qs}`)

    if (res && 'data' in res && Array.isArray(res.data)) {
      return {
        items: res.data,
        unreadCount: res.meta?.unreadCount ?? 0,
        meta: res.meta,
      }
    }

    const legacy = res as NotificationListResponse | undefined
    return {
      items: Array.isArray(legacy?.items) ? legacy.items : [],
      unreadCount: typeof legacy?.unreadCount === 'number' ? legacy.unreadCount : 0,
      meta: legacy?.meta,
    }
  },

  async markAsRead(id: string): Promise<NotificationItem> {
    return api.patch<NotificationItem>(`/notifications/${id}/read`)
  },

  async markAllAsRead(): Promise<{ success: boolean }> {
    return api.patch<{ success: boolean }>('/notifications/read-all')
  },

  async checkDueSoon(force = false): Promise<{
    checkedCount: number
    notifiedCount: number
    emailedUsers: number
    failedEmails: number
    errors: string[]
  }> {
    const qs = force ? '?force=true' : ''
    return api.post(`/notifications/check-due-soon${qs}`)
  },
}
